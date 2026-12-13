"""Local Easy Prompt Selector YAML dictionaries. No Forge imports."""

import hashlib
import json
import os
import re
import tempfile
from pathlib import Path, PureWindowsPath
from threading import RLock

import yaml

japanese = False


def t(ja, en):
    return ja if japanese else en


class _Loader(yaml.SafeLoader):
    def compose_node(self, parent, index):
        if self.check_event(yaml.AliasEvent) or self.peek_event().anchor:
            raise _error(self.peek_event(), t("アンカーとエイリアスは使用できません。", "YAML anchors and aliases are not supported."))
        return super().compose_node(parent, index)


def _error(node, message):
    mark = node.start_mark
    return ValueError(t(f"{mark.line + 1} 行 {mark.column + 1} 列　{message}", f"Line {mark.line + 1}, column {mark.column + 1}: {message}"))


def _string(node):
    if not isinstance(node, yaml.ScalarNode) or node.tag != "tag:yaml.org,2002:str":
        raise _error(node, t("文字列が必要です。数値や on、off などは引用符で囲んでください。", "Expected text. Quote numbers and words such as on or off."))
    if not node.value.strip():
        raise _error(node, t("空の名前やタグは使えません。", "Names and tags cannot be blank."))
    return node.value


def _read(node):
    if isinstance(node, yaml.SequenceNode) and node.tag == "tag:yaml.org,2002:seq":
        return [_string(item) for item in node.value]
    if isinstance(node, yaml.MappingNode) and node.tag == "tag:yaml.org,2002:map":
        result = {}
        for key, child in node.value:
            name = _string(key)
            if name in result:
                raise _error(key, t(f"「{name}」が重複しています。", f"Duplicate name: {name}."))
            result[name] = _read(child)
        return result
    return _string(node)


def _parse(text):
    if not isinstance(text, str):
        raise ValueError(t("YAML を入力してください。", "Enter YAML content."))
    try:
        node = yaml.compose(text, Loader=_Loader)
        if node is None:
            raise ValueError(t("YAML が空です。", "The YAML is empty."))
        data = _read(node)
        if isinstance(data, str):
            raise _error(node, t("辞書またはリストを指定してください。", "Use a mapping or a list."))
        return node, data
    except yaml.MarkedYAMLError as exc:
        mark = exc.problem_mark or exc.context_mark
        where = t(f"{mark.line + 1} 行 {mark.column + 1} 列　", f"Line {mark.line + 1}, column {mark.column + 1}: ") if mark else ""
        raise ValueError(t(f"{where}YAML の書式を確認してください。{exc.problem}", f"{where}Invalid YAML: {exc.problem}")) from exc
    except (yaml.YAMLError, RecursionError) as exc:
        raise ValueError(t("YAML の文字や階層を確認してください。", "Check the YAML characters and nesting.")) from exc


def _tree(data):
    if isinstance(data, list):
        return [dict(name=s, value=s, seq=True) for s in data]
    return [dict(name=k, value=v if isinstance(v, str) else _tree(v)) for k, v in data.items()]


def _values(tree):
    if not isinstance(tree, list) or not all(isinstance(t, dict) for t in tree):
        raise ValueError(t("タグ一覧の形式を確認してください。", "Check the tag list format."))
    if not tree:
        raise ValueError(t("空の分類があります。タグを追加するか分類を削除してください。", "A category is empty. Add a tag or remove the category."))
    for t in tree:
        if not isinstance(t.get("name"), str) or not t["name"].strip():
            raise ValueError(t("表示名を入力してください。", "Enter a label."))
    if all(t.get("seq") and t["name"] == t.get("value") for t in tree):
        return [t["name"] for t in tree]
    result = {}
    for t in tree:
        name, value = t["name"], t.get("value")
        if name in result:
            raise ValueError(t(f"「{name}」が重複しています。表示名を変更してください。", f"Rename the duplicate label: {name}."))
        if isinstance(value, str):
            if not value.strip():
                raise ValueError(t(f"「{name}」の挿入文字列を入力してください。", f"Enter prompt text for {name}."))
            result[name] = value
        else:
            result[name] = _values(value)
    return result


def _edits(node, data, edits):
    """Keep untouched comments, whitespace and quotes when the structure permits it."""
    if isinstance(node, yaml.ScalarNode) and isinstance(data, str):
        if node.value != data:
            edits.append((node.start_mark.index, node.end_mark.index, json.dumps(data, ensure_ascii=False)))
        return True
    if isinstance(node, yaml.SequenceNode) and isinstance(data, list) and len(node.value) == len(data):
        old = {item.value for item in node.value}
        if any(item.value != value and value in old for item, value in zip(node.value, data)):
            return False
        return all(_edits(n, v, edits) for n, v in zip(node.value, data))
    if isinstance(node, yaml.MappingNode) and isinstance(data, dict) and len(node.value) == len(data):
        old_names = {key.value for key, _ in node.value}
        for (k, v), (name, value) in zip(node.value, data.items()):
            if k.value != name and name in old_names:
                return False  # A reorder would detach comments from their original entries.
            if not _edits(k, name, edits) or not _edits(v, value, edits):
                return False
        return True
    return False


def _render(text, data):
    if text:
        node, _ = _parse(text)
        edits = []
        if _edits(node, data, edits):
            candidate = text
            for start, end, replacement in reversed(edits):
                candidate = candidate[:start] + replacement + candidate[end:]
            try:
                if _tree(_parse(candidate)[1]) == _tree(data):
                    return candidate
            except ValueError:
                pass
        if re.search(r"(?m)(?:^|\s)#", text):
            raise ValueError(t("コメントの位置を保持できません。別名で保存するか、YAML 全体を編集してください。", "Comment placement cannot be preserved. Save under a new name or edit the full YAML."))
    output = yaml.safe_dump(data, allow_unicode=True, sort_keys=False, width=float("inf"))
    if "\r\n" in text:
        output = output.replace("\n", "\r\n")
    return ("\ufeff" if text.startswith("\ufeff") else "") + output


def _atomic_write(path, content):
    fd, filename = tempfile.mkstemp(dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(content)
            f.flush()
            os.fsync(f.fileno())
        os.replace(filename, path)
    finally:
        Path(filename).unlink(missing_ok=True)


def _digest(content):
    return hashlib.sha256(content).hexdigest()


def _reserved(name):
    if hasattr(os.path, "isreserved"):
        return os.path.isreserved(name)
    return PureWindowsPath(name).is_reserved()


class Store:
    def __init__(self, root: Path):
        self.root = Path(root).absolute()
        self.backups = self.root.parent / "eps_edit_backups"
        self.lock = RLock()
        self.cache = {}

    def _index(self):
        if self.root.resolve() != self.root:
            raise ValueError(t("辞書フォルダーのリンクを確認してください。", "Check the dictionary folder link."))
        self.root.mkdir(parents=True, exist_ok=True)
        paths = {}
        for path in sorted(self.root.rglob("*.yml")):
            if path.resolve() != path or not path.is_file():
                continue
            paths.setdefault(path.stem, []).append(path)
        return paths

    def _load(self, path):
        content = path.read_bytes()
        digest = _digest(content)
        cached = self.cache.get(path)
        if cached and cached[0]["hash"] == digest:
            return cached
        text = content.decode("utf-8")
        _, data = _parse(text)
        result = dict(text=text, hash=digest, tree=_tree(data)), data
        self.cache[path] = result
        return result

    def _all(self):
        tags, errors = {}, []
        for name, paths in self._index().items():
            if len(paths) > 1:
                errors.append(t(f"{name}.yml のファイル名が重複しています。", f"Duplicate dictionary filename: {name}.yml."))
                continue
            try:
                tags[name] = self._load(paths[0])[1]
            except (ValueError, OSError, RecursionError) as exc:
                errors.append(f"{name}.yml: {exc}")
        return tags, errors

    def tags(self):
        with self.lock:
            return self._all()[0]

    def handle(self, req: dict) -> dict:
        op = req.get("op")
        if op == "parse":
            return dict(tree=_tree(_parse(req.get("text"))[1]))
        with self.lock:
            if op == "list":
                tags, errors = self._all()
                return dict(names=list(tags), errors=errors)
            name = req.get("name")
            if not isinstance(name, str) or not name.strip():
                raise ValueError(t("辞書名を入力してください。", "Enter a dictionary name."))
            paths = self._index().get(name, [])
            if len(paths) > 1:
                raise ValueError(t("辞書名が重複しています。", "The dictionary name is duplicated."))
            if paths:
                path = paths[0]
            elif op == "save" and req.get("hash") == "":
                if (re.search(r'[/\\:*?"<>|@\x00-\x1f]', name) or name.endswith((" ", "."))
                        or name.startswith(".") or _reserved(name + ".yml")):
                    raise ValueError(t("辞書名に使用できない文字が含まれています。", "The dictionary name contains unsupported characters."))
                path = self.root / (name + ".yml")
                if path.exists() or path.is_symlink():
                    raise ValueError(t("同じ名前の辞書があります。", "A dictionary with that name already exists."))
            else:
                raise ValueError(t("辞書が見つかりません。再読み込みしてください。", "Dictionary not found. Reload the dictionaries."))
            if op == "load":
                return self._load(path)[0]
            if op not in ("save", "restore"):
                raise ValueError(t("未対応の操作です。", "Unsupported operation."))
            old = path.read_bytes() if paths else None
            if req.get("hash") != (_digest(old) if old is not None else ""):
                raise ValueError(t("辞書が更新されています。再読み込みするか別名で保存してください。", "This dictionary has changed. Reload it or save under a new name."))
            if self.backups.resolve() != self.backups:
                raise ValueError(t("バックアップ先を確認してください。", "Check the backup location."))
            backup = self.backups / (name + ".bak")
            if backup.is_symlink():
                raise ValueError(t("バックアップ先を確認してください。", "Check the backup location."))
            if op == "restore":
                if not backup.is_file():
                    raise ValueError(t("復元できるバックアップがありません。", "No backup is available to restore."))
                content = backup.read_bytes()
                _parse(content.decode("utf-8"))
            else:
                data = _values(req.get("tree"))
                source = req.get("raw") or (old or b"").decode("utf-8")
                output = _render(source, data)
                if _tree(_parse(output)[1]) != _tree(data):
                    raise ValueError(t("保存内容が一致しません。", "The saved content does not match."))
                content = output.encode("utf-8")
            if content != old:
                if (path.read_bytes() if path.exists() else None) != old:
                    raise ValueError(t("辞書が更新されています。再読み込みしてください。", "This dictionary has changed. Reload it."))
                if old is not None:
                    self.backups.mkdir(exist_ok=True)
                    _atomic_write(backup, old)
                _atomic_write(path, content)
            return self._load(path)[0]
