"""Easy Prompt Selector Edit — Forge host bridge and generation hook."""

import importlib.util
import ipaddress
import json
import logging
import random
import re
from pathlib import Path
from threading import RLock
from urllib.parse import urlsplit

import gradio as gr
from modules import extensions, script_callbacks, scripts, shared

ROOT = Path(__file__).resolve().parent.parent
_spec = importlib.util.spec_from_file_location("eps_edit_store", ROOT / "eps_edit_store.py")
_module = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_module)
_store = _module.Store(ROOT / "tags")
_lock = RLock()
_log = logging.getLogger("Easy Prompt Selector Edit")
_originals = {"sdweb-easy-prompt-selector", "easy_prompt_selector-neo"}
_template = re.compile(r"@(?:(\d+)(?:-(\d+))?\$\$)?([^@>\r\n]+?)@")


def _conflict():
    return any(ext.name.lower() in _originals for ext in extensions.active())


def _local(host):
    if host == "localhost":
        return True
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        return False
    return (getattr(address, "ipv4_mapped", None) or address).is_loopback


def _japanese():
    locale = str(getattr(shared.opts, "localization", "")).strip().casefold()
    return bool(re.match(r"^(?:(?:ja|japanese)(?:$|[-_. (])|日本語)", locale))


def _dispatch(payload: str, request: gr.Request):
    reply = {"id": None}
    try:
        message = json.loads(payload)
        if not isinstance(message, dict):
            raise ValueError(_module.t("リクエストの形式が正しくありません。", "Invalid request format."))
        reply["id"] = message.get("id")
        if _conflict():
            raise ValueError(_module.t("既存の Easy Prompt Selector を無効にして WebUI を再起動してください。", "Disable the old Easy Prompt Selector and restart the WebUI."))
        if message.get("op") in ("save", "restore"):
            origin = request.headers.get("origin")
            if not _local(request.client.host) or (origin and not _local(urlsplit(origin).hostname)):
                raise ValueError(_module.t("辞書の保存と復元は localhost から操作してください。", "Use localhost to save or restore dictionaries."))
        with _lock:
            reply["data"] = _store.handle(message)
    except ValueError as error:
        reply["error"] = str(error)
    except Exception:
        _log.exception("Dictionary operation failed")
        reply["error"] = _module.t("辞書を処理できませんでした。WebUI のログを確認してください。", "Could not process the dictionary. Check the WebUI log.")
    return json.dumps(reply, ensure_ascii=False)


def _settings():
    opts = shared.opts
    default = getattr(opts, "eps_neo_enable_save_raw_prompt_to_pnginfo", getattr(opts, "eps_enable_save_raw_prompt_to_pnginfo", False))
    label = "展開前のプロンプトを PNG 情報に保存する" if _japanese() else "Save the unexpanded prompt in PNG info"
    opts.add_option(
        "eps_edit_save_raw_prompt",
        shared.OptionInfo(default, label, section=("eps_edit", "Easy Prompt Selector Edit")),
    )


script_callbacks.on_ui_settings(_settings)


def _choose(tags, path, rng):
    value = tags
    for key in path.split(":"):
        value = value[key]
    while isinstance(value, (dict, list)):
        value = rng.choice(tuple(value.values()) if isinstance(value, dict) else value)
    return value


def replace_template(tags, prompt, seed):
    """Keep matching draws in positive, negative and Hires prompts without reseeding Forge."""
    rng = random.Random(seed)
    # Bound multiplicative expansion of pasted references, not the input prompt.
    remaining = 65536

    def expand(text, parents):
        def substitute(match):
            nonlocal remaining
            first, last, path = match.groups()
            if path in parents or len(parents) >= 100:
                raise ValueError("cyclic or deeply nested reference")
            low = int(first or 1)
            high = int(last or low)
            if max(low, high) > remaining:
                raise ValueError("excessive number of draws")
            count = rng.randint(min(low, high), max(low, high))
            remaining -= count
            results = []
            for _ in range(count):
                try:
                    value = _choose(tags, path, rng)
                except (KeyError, IndexError, TypeError):
                    _log.warning("Unresolved selector reference %r", path)
                    return match.group()
                remaining -= len(value)
                if remaining < 0:
                    raise ValueError("excessive expansion")
                results.append(expand(value, parents + (path,)) if "@" in value else value)
            return ", ".join(results)

        return _template.sub(substitute, text)

    try:
        return expand(prompt, ())
    except ValueError as error:
        _log.warning("Selector kept the original prompt (%s)", error)
        return prompt


class Script(scripts.Script):
    create_group = False

    def title(self):
        return "Easy Prompt Selector Edit"

    def show(self, is_img2img):
        return scripts.AlwaysVisible

    def ui(self, is_img2img):
        if is_img2img:
            return None
        _module.japanese = _japanese()
        language = "epse-lang-ja" if _module.japanese else "epse-lang-en"
        # Mounted but hidden by CSS. Do not include editor data in generation args.
        with gr.Group(elem_id="epse-bridge", elem_classes=[language]):
            source = gr.Textbox(elem_id="epse-request", show_label=False, interactive=True)
            submit = gr.Button("Easy Prompt Selector Edit", elem_id="epse-submit")
            result = gr.Textbox(elem_id="epse-response", show_label=False, interactive=False)
        privacy = {"api_visibility": "private"} if int(gr.__version__.split(".")[0]) >= 6 else {"api_name": False}
        submit.click(fn=_dispatch, inputs=[source], outputs=[result], show_progress="hidden", queue=False, **privacy)
        return []

    def process(self, p, *args):
        fields = (
            ("prompt", "all_prompts", "Input Prompt"),
            ("negative_prompt", "all_negative_prompts", "Input NegativePrompt"),
            ("hr_prompt", "all_hr_prompts", "Input Prompt(Hires)"),
            ("hr_negative_prompt", "all_hr_negative_prompts", "Input NegativePrompt(Hires)"),
        )
        tags = None
        seeds = {}
        for raw_key, batch_key, metadata in fields:
            batch = getattr(p, batch_key, None)
            if not isinstance(batch, list):
                continue
            for i, prompt in enumerate(batch):
                if not isinstance(prompt, str) or not _template.search(prompt):
                    continue
                if tags is None:
                    if _conflict():
                        return
                    with _lock:
                        tags = _store.tags()
                if i not in seeds:
                    seeds[i] = random.SystemRandom().getrandbits(64)
                batch[i] = replace_template(tags, prompt, seeds[i])
                if i == 0 and getattr(shared.opts, "eps_edit_save_raw_prompt", False):
                    raw = getattr(p, raw_key, None)
                    if isinstance(raw, list) and raw:
                        raw = raw[0]
                    p.extra_generation_params[metadata] = (raw or prompt).replace("\n", " ")
