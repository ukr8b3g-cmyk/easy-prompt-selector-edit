// Easy Prompt Selector Edit. Use host theme tokens, independent of Gradio button markup.
(() => {
    "use strict";
    const byId = id => gradioApp().getElementById(id);
    const el = (tag, cls = "", text = "") => {
        const node = document.createElement(tag);
        node.className = cls;
        node.textContent = text;
        return node;
    };
    const button = (text, fn, cls = "") => {
        const b = el("button", cls, text);
        b.type = "button";
        b.onclick = fn;
        return b;
    };
    const field = (label, value = "", multiline = false) => {
        const input = el(multiline ? "textarea" : "input");
        input.placeholder = label;
        input.setAttribute("aria-label", label);
        input.value = value;
        return input;
    };
    function select(label, options, initial, change) {
        const node = el("select");
        node.setAttribute("aria-label", label);
        for (const [id, title] of options) node.add(new Option(title, id));
        node.value = initial;
        node.onchange = () => change(node.value);
        return node;
    }
    const group = item => Array.isArray(item.value);
    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
    function mount() {
        const anchor = byId("txt2img_toprow") || byId("txt2img_prompt_container");
        const tools = byId("txt2img_actions_column") || byId("txt2img_tools") || byId("txt2img_prompt_container");
        if (!anchor || !tools || !byId("epse-submit") || byId("epse-panel")) return;
        const panel = el("section", "epse");
        panel.id = "epse-panel";
        panel.hidden = true;
        anchor.after(panel);
        const controls = el("div", "epse epse-controls");
        const toggle = button("タグを選択", () => {
            panel.hidden = !panel.hidden;
            toggle.setAttribute("aria-expanded", String(!panel.hidden));
            if (!panel.hidden && !loaded && !busy) reload();
        }, "epse-open");
        const refresh = button("↻", () => { panel.hidden = false; reload(); });
        refresh.title = "辞書を再読み込み";
        refresh.setAttribute("aria-label", refresh.title);
        controls.append(toggle, refresh);
        tools.append(controls);
        const bar = el("div", "epse-bar"), message = el("div", "epse-message");
        const layout = el("div", "epse-layout"), grid = el("div", "epse-grid");
        const editor = el("div", "epse-editor"), nav = el("div", "epse-nav");
        message.setAttribute("role", "status");
        layout.append(nav, grid, editor);
        panel.append(bar, message, layout);
        let names = [], name = "", tree = [], hash = "", original = "", raw, errors = [];
        let loaded = false, busy = false, editing = false, wide = false, negative = false;
        let query = "", multi = false, drag = null, importBox, addForm, addTrigger;
        const selected = new Set(), history = [], redo = [];
        const dirty = () => JSON.stringify(tree) !== original || raw !== undefined;
        const tell = text => { message.textContent = text; };
        const state = () => ({tree: structuredClone(tree), raw});
        const remember = () => {
            history.push(state());
            redo.length = 0;
        };
        function undo(from, to) {
            if (!from.length) return;
            to.push(state());
            ({tree, raw} = from.pop());
            selected.clear();
            render();
        }
        function mutate(fn, focus) {
            remember();
            fn();
            selected.clear();
            if (focus) selected.add(focus);
            render();
            if (focus) reveal(focus);
        }
        async function request(op, params = {}) {
            const id = Date.now() + "-" + Math.random();
            const input = byId("epse-request").querySelector("textarea,input");
            input.value = JSON.stringify({op, id, ...params});
            updateInput(input);
            await sleep(35);
            byId("epse-submit").click();
            const deadline = Date.now() + 30000;
            while (Date.now() < deadline) {
                await sleep(55);
                const value = byId("epse-response").querySelector("textarea,input")?.value;
                if (!value) continue;
                let result;
                try { result = JSON.parse(value); } catch { continue; }
                if (result.id !== id) continue;
                if (result.error) throw Error(result.error);
                return result.data;
            }
            throw Error("応答がありません。再読み込みで保存状態を確認してください。");
        }
        async function run(task) {
            if (busy) return;
            busy = panel.inert = refresh.disabled = true;
            tell("読み込み中…");
            try { await task(); }
            catch (e) { tell(e.message); }
            finally { busy = panel.inert = refresh.disabled = false; }
        }
        function accept(key, data) {
            name = key;
            if (name && !names.includes(name)) names.push(name);
            tree = data.tree;
            original = JSON.stringify(tree);
            hash = data.hash;
            raw = undefined;
            loaded = true;
            leave();
            tell(errors.join(" / "));
        }
        function reload(key = name) {
            if (editing && dirty() && !confirm("未保存の変更を破棄して読み込みますか？")) return render();
            run(async () => {
                const list = await request("list");
                names = list.names;
                errors = list.errors || [];
                if (!names.includes(key)) key = names[0] || "";
                accept(key, key ? await request("load", {name:key}) : {tree:[], hash:""});
            });
        }
        function leave() {
            editing = wide = multi = false;
            query = "";
            history.length = redo.length = 0;
            selected.clear();
            importBox?.remove();
            importBox = null;
            render();
        }
        function cancel() {
            if (dirty() && !confirm("未保存の変更を破棄しますか？")) return;
            tree = JSON.parse(original);
            raw = undefined;
            leave();
            tell("");
        }
        function save(asNew = false) {
            if (addForm?.isConnected) {
                addForm.querySelector("[role=status]").textContent = "追加するか、入力を取り消してから保存してください。";
                addForm.querySelector("input").focus();
                return;
            }
            const key = asNew || !name ? prompt("新しい辞書名（拡張子なし）")?.trim() : name;
            if (!key) return;
            if (asNew && names.includes(key)) return tell("同じ名前の辞書があります。");
            run(async () => {
                const data = await request("save", {name:key, hash:asNew ? "" : hash, tree, raw});
                accept(key, data);
                tell(key + " を保存しました。");
            });
        }
        function restore() {
            if (!name || !confirm(name + " を前回の保存前に戻しますか？ 下書きは破棄されます。")) return;
            run(async () => {
                accept(name, await request("restore", {name, hash}));
                tell("復元しました。");
            });
        }
        function insert(e, value, remove) {
            e.preventDefault();
            if (editing) return;
            const neg = negative || e.ctrlKey || e.metaKey;
            const input = byId(neg ? "txt2img_neg_prompt" : "txt2img_prompt")?.querySelector("textarea");
            if (!input) return tell("プロンプト欄が見つかりません。");
            const text = input.value;
            if (remove) {
                const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
                const match = new RegExp("(^|,)\\s*" + escaped + "(?=\\s*(,|$))").exec(text);
                if (!match) return;
                const tail = text.slice(match.index + match[0].length);
                input.value = text.slice(0, match.index) + (match.index ? tail : tail.replace(/^\s*,\s*/, ""));
            } else {
                input.value = text.trim() ? text + (text.trimEnd().endsWith(",") ? " " : ", ") + value : value;
            }
            updateInput(input);
        }
        function entries(items = tree, path = []) {
            return items.flatMap(item => [{item, items, path}, ...(group(item) ? entries(item.value, [...path,item.name]) : [])]);
        }
        const nodes = new Map();
        function reveal(item) {
            nodes.get(item)?.scrollIntoView({block:"nearest"});
        }
        function closeAdd(restoreFocus = false) {
            addForm?.remove();
            addForm = null;
            addTrigger?.setAttribute("aria-expanded", "false");
            if (restoreFocus) addTrigger?.focus();
            addTrigger = null;
        }
        function addButton(items, category = false, cls = "") {
            const trigger = button(category ? "＋分類" : "＋タグ", () => {
                if (addTrigger === trigger && addForm?.isConnected) {
                    addForm.querySelector("input").focus();
                    return;
                }
                closeAdd();
                const form = addForm = el("div", "epse-add-form");
                addTrigger = trigger;
                form.setAttribute("role", "group");
                form.setAttribute("aria-label", category ? "分類を追加" : "タグを追加");
                const titleInput = field(category ? "分類名" : "タグの表示名");
                const valueInput = category ? null : field("挿入する文字列（空欄なら表示名）", "", true);
                const hint = el("div", "epse-add-message");
                hint.setAttribute("role", "status");
                function commit() {
                    const title = titleInput.value.trim();
                    if (!title || items.some(item => item.name === title) || (category && /[:@]/.test(title))) {
                        hint.textContent = !title ? "名前を入力してください。"
                            : items.some(item => item.name === title) ? "同じ名前があります。"
                            : "分類名に : と @ は使えません。";
                        titleInput.focus();
                        return;
                    }
                    const value = valueInput?.value;
                    const item = {name:title, value:category ? [] : value?.trim() ? value : title};
                    if (!category && items.length && items.every(entry => entry.seq)) item.seq = true;
                    closeAdd();
                    query = "";
                    multi = false;
                    mutate(() => items.push(item));
                    nodes.get(item)?.focus({preventScroll:true});
                    reveal(item);
                }
                form.append(titleInput);
                if (valueInput) form.append(valueInput);
                form.append(button("追加", commit, "epse-accent"), button("取り消し", () => closeAdd(true)), hint);
                titleInput.addEventListener("keydown", e => {
                    if (e.key !== "Enter" || e.isComposing) return;
                    e.preventDefault();
                    e.stopPropagation();
                    commit();
                });
                trigger.after(form);
                trigger.setAttribute("aria-expanded", "true");
                titleInput.focus({preventScroll:true});
                form.scrollIntoView({block:"nearest"});
            }, cls);
            trigger.setAttribute("aria-expanded", "false");
            return trigger;
        }
        function move(moving, target, before) {
            if (!moving.length || moving.includes(before)) return;
            const source = entries().filter(e => moving.includes(e.item));
            if (source.some(({item}) => group(item) && (item.value === target ||
                entries(item.value).some(e => e.items === target || e.item.value === target || moving.includes(e.item))))) {
                return tell("親子を同時に移動したり、自分の中に移動したりできません。");
            }
            const all = target.filter(i => !moving.includes(i)).concat(moving);
            if (new Set(all.map(i => i.name)).size !== all.length && !all.every(i => i.seq)) return tell("移動先に同じ名前があります。");
            query = "";
            mutate(() => {
                source.forEach(({item, items}) => items.splice(items.indexOf(item), 1));
                target.splice(before ? target.indexOf(before) : target.length, 0, ...moving);
            }, moving[0]);
        }
        function drop(node, items, before) {
            node.ondragover = e => {
                if (!drag) return;
                e.preventDefault();
                e.stopPropagation();
                node.classList.add("epse-drop");
            };
            node.ondragleave = () => node.classList.remove("epse-drop");
            node.ondrop = e => {
                e.preventDefault();
                e.stopPropagation();
                node.classList.remove("epse-drop");
                if (drag) move(drag, items, before);
                drag = null;
            };
        }
        function inspector() {
            editor.replaceChildren();
            if (!editing || !selected.size) return;
            const all = entries();
            const picked = all.filter(e => selected.has(e.item));
            if (!picked.length) return;
            const moving = picked.map(e => e.item);
            const {item, items, path} = picked[0];
            const index = items.indexOf(item);
            if (picked.length === 1) {
                editor.append(el("strong", "", path.join(" › ") || name));
                const title = field(group(item) ? "分類名" : "表示名", item.name);
                const value = group(item) ? null : field("挿入する文字列", item.value, true);
                const oldPath = [name,...path,item.name].join(":");
                let started = false;
                const change = () => {
                    if (!started) { remember(); started = true; }
                    item.name = title.value;
                    if (value) item.value = value.value;
                    const node = nodes.get(item);
                    if (node) node.textContent = item.name || "（名前なし）";
                    if (!item.name.trim() || items.some(i => i !== item && i.name === item.name)) tell("空欄や重複した名前を修正してください。");
                    else if (!value && oldPath !== [...[name,...path],item.name].join(":")) tell("旧参照 @" + oldPath + "@ を使ったプロンプトは更新が必要です。");
                    else if (item.seq && item.name !== item.value) tell("表示名と値が異なるため、この一覧を対応表として保存します。");
                    else tell("");
                    status();
                };
                title.oninput = change;
                editor.append(title);
                if (value) {
                    value.oninput = change;
                    editor.append(value);
                }
                editor.append(button("完了", () => { selected.clear(); render(); nodes.get(item)?.focus(); }, "epse-accent"));
                if (!query) {
                    if (index) editor.append(button("前へ", () => move(moving,items,items[index-1])));
                    if (index < items.length-1) editor.append(button("後ろへ", () => move(moving,items,items[index+2])));
                }
                editor.append(button("複製", () => {
                    const copy = structuredClone(item);
                    copy.name += " コピー";
                    while (items.some(i => i.name === copy.name)) copy.name += "′";
                    mutate(() => items.splice(index+1,0,copy),copy);
                }));
                if (group(item)) {
                    editor.append(addButton(item.value,true),button("分類を解除", () => {
                        const rest = items.filter(i => i !== item).concat(item.value);
                        if (new Set(rest.map(i => i.name)).size !== rest.length) return tell("同名の項目があります。");
                        mutate(() => items.splice(index,1,...item.value));
                    }));
                }
            } else editor.append(el("strong", "", picked.length + "件選択中"));
            const destinations = [tree], options = [["","移動先…"],["0","分類の外"]];
            for (const e of all.filter(e => group(e.item))) {
                destinations.push(e.item.value);
                options.push([String(destinations.length-1),[...e.path,e.item.name].join(" › ")]);
            }
            editor.append(select("移動先", options, "", i => { if (i) move(moving,destinations[i]); }),
                button("削除", () => {
                    const count = moving.reduce((n,i) => n+(group(i) ? entries(i.value).filter(e => !group(e.item) && !selected.has(e.item)).length : 1),0);
                    if (confirm("選択した項目を削除しますか？ 分類内を含むタグ " + count + " 件")) {
                        mutate(() => picked.forEach(e => e.items.splice(e.items.indexOf(e.item),1)));
                    }
                }, "epse-danger"));
        }
        function draw() {
            if (addForm && grid.contains(addForm)) closeAdd();
            nodes.clear();
            grid.replaceChildren();
            nav.replaceChildren();
            editor.remove();
            const needle = query.trim().toLowerCase();
            function fill(items, parent, path, showAll = false) {
                for (const item of items) {
                    const isGroup = group(item);
                    const matches = showAll || !needle || (item.name + " " + (isGroup ? "" : item.value)).toLowerCase().includes(needle);
                    if (!matches && !isGroup) continue;
                    const full = [...path,item.name];
                    const value = isGroup ? "@" + full.join(":") + "@" : item.value;
                    const b = button(item.name || "（名前なし）", e => {
                        if (!editing) return insert(e,value,false);
                        if (multi || e.ctrlKey || e.metaKey) {
                            if (selected.has(item)) selected.delete(item);
                            else selected.add(item);
                        } else {
                            selected.clear();
                            selected.add(item);
                        }
                        draw();
                        nodes.get(item)?.focus({preventScroll:true});
                        if (selected.has(item)) editor.scrollIntoView({block:"nearest"});
                    }, isGroup ? "epse-head" : "epse-tag");
                    b.title = item.name + "  ·  " + value;
                    b.oncontextmenu = e => insert(e,value,true);
                    nodes.set(item,b);
                    if (editing) {
                        b.setAttribute("aria-pressed", String(selected.has(item)));
                        if (!needle) {
                            b.draggable = true;
                            b.ondragstart = e => {
                                drag = selected.has(item) ? entries().filter(x => selected.has(x.item)).map(x => x.item) : [item];
                                e.dataTransfer.setData("text/plain", item.name);
                            };
                            b.ondragend = () => { drag = null; };
                            drop(b,items,item);
                        }
                    }
                    if (!isGroup) { parent.append(b); continue; }
                    const box = el("div","epse-group"), children = el("div","epse-children");
                    fill(item.value,children,full,matches);
                    if (!matches && !children.childElementCount) continue;
                    if (editing && !needle) {
                        const plus = addButton(item.value,false,"epse-add");
                        children.append(plus);
                        drop(children,item.value);
                    }
                    box.append(b,children);
                    parent.append(box);
                    if (wide) nav.append(button(full.slice(1).join(" › ") + " (" + item.value.length + ")", () => reveal(item)));
                }
            }
            fill(tree,grid,[name]);
            if (!grid.childElementCount) grid.append(el("span","",needle ? "一致するタグがありません" : "タグがありません"));
            if (editing && !needle) drop(grid,tree);
            else grid.ondrop = grid.ondragover = null;
            inspector();
            if (editor.childElementCount) {
                const item = [...selected].find(item => nodes.get(item)?.isConnected);
                const anchor = nodes.get(item);
                if (!anchor) {
                    grid.prepend(editor);
                } else if (group(item)) {
                    anchor.nextElementSibling.prepend(editor);
                } else {
                    // Keep the other tags in this row above the editor.
                    const top = anchor.offsetTop;
                    let end = anchor;
                    while (end.nextElementSibling?.offsetTop === top) end = end.nextElementSibling;
                    end.after(editor);
                }
            }
        }
        function status() {
            const flag = bar.querySelector(".epse-flag");
            if (flag) flag.textContent = dirty() ? "未保存" : "編集中";
            const undoButton = bar.querySelector(".epse-undo"), redoButton = bar.querySelector(".epse-redo");
            if (undoButton) undoButton.disabled = !history.length;
            if (redoButton) redoButton.disabled = !redo.length;
        }
        function render() {
            closeAdd();
            panel.classList.toggle("epse-wide", wide);
            bar.replaceChildren();
            const dict = select("辞書",names.map(n => [n,n]),name,reload);
            dict.className = "epse-dict";
            bar.append(dict);
            if (!editing) {
                const label = el("label");
                const check = el("input");
                check.type = "checkbox";
                check.checked = negative;
                check.onchange = () => { negative = check.checked; };
                label.append(check,"ネガティブプロンプトに入力");
                bar.append(label,button("編集", () => { editing = true; tell(""); render(); }));
            } else {
                const search = field("タグを検索", query);
                search.type = "search";
                search.oninput = () => { query = search.value; draw(); };
                const many = button("複数選択", () => { multi = !multi; selected.clear(); render(); });
                many.setAttribute("aria-pressed", String(multi));
                bar.append(search,addButton(tree),addButton(tree,true),many,
                    button("YAML取込", showImport),button(wide ? "閉じる" : "広く表示", () => { wide = !wide; render(); }),
                    button("元に戻す",()=>undo(history,redo),"epse-undo"),button("やり直す",()=>undo(redo,history),"epse-redo"),
                    select("その他",[["","その他"],["copy","別名で保存"],["new","新規辞書"],["restore","前回の保存前に戻す"]],"",op => {
                        render();
                        if (op === "copy") save(true);
                        if (op === "restore") restore();
                        if (op === "new" && (!dirty() || confirm("下書きを破棄しますか？"))) {
                            accept("",{tree:[],hash:""});
                            editing = true;
                            render();
                        }
                    }),el("span","epse-flag"),button("キャンセル",cancel),button("保存",()=>save(),"epse-accent"));
                status();
            }
            draw();
        }
        function showImport() {
            if (importBox) return;
            const box = importBox = el("div","epse-import");
            const text = field("YAMLを貼り付け", "", true);
            const file = el("input");
            file.type = "file";
            file.accept = ".yml,.yaml";
            const preview = el("div","epse-children");
            const target = selected.size === 1 ? [...selected][0] : null;
            const options = [["new","新規辞書"],["add","末尾に追加"],["replace","辞書全体を置換"]];
            if (target && group(target)) options.push(["group",target.name + " に追加"]);
            let parsed;
            const invalidate = () => { parsed = null; preview.replaceChildren(); apply.disabled = true; };
            const mode = select("取込方法",options,"new",invalidate);
            file.onchange = async () => { if (file.files[0]) { text.value = await file.files[0].text(); invalidate(); } };
            text.oninput = invalidate;
            const close = () => { box.remove(); importBox = null; bar.inert = layout.inert = false; tell(""); };
            const apply = button("下書きに反映", () => {
                if (!parsed) return;
                const op = mode.value;
                const dest = op === "group" ? target.value : tree;
                if (op === "add" || op === "group") {
                    const clash = parsed.find(i => dest.some(d => d.name === i.name));
                    if (clash) return tell("名前が重複しています。変更して再確認してください。 " + clash.name);
                }
                if (op === "new") {
                    if (dirty() && !confirm("現在の下書きを破棄して新規辞書を作りますか？")) return;
                    name = hash = "";
                    original = "[]";
                    tree = [];
                    history.length = redo.length = 0;
                }
                close();
                query = "";
                mutate(() => {
                    if (op === "new" || op === "replace") { tree = parsed; raw = text.value; }
                    else dest.push(...parsed);
                });
            },"epse-accent");
            invalidate();
            box.append(file,mode,text,button("プレビュー", () => run(async () => {
                invalidate();
                parsed = (await request("parse",{text:text.value})).tree;
                const show = items => items.forEach(i => {
                    const b = button(i.name,null,group(i) ? "epse-head" : "epse-tag");
                    b.title = group(i) ? i.name : i.value;
                    preview.append(b);
                    if (group(i)) show(i.value);
                });
                show(parsed);
                apply.disabled = false;
                tell("取込予定 " + entries(parsed).filter(e => !group(e.item)).length + " タグ" +
                    (mode.value === "replace" ? "（現在の辞書を置換）" : ""));
            })),apply,button("閉じる",close),preview);
            bar.inert = layout.inert = true;
            message.after(box);
            text.focus();
        }
        panel.addEventListener("keydown", e => {
            if (!editing) return;
            e.stopPropagation();
            if (e.key === "Escape" && !e.isComposing) {
                if (importBox) importBox.querySelectorAll("button")[2].click();
                else if (addForm?.isConnected) { e.preventDefault(); closeAdd(true); }
                else if (selected.size) { selected.clear(); draw(); }
                else if (wide) { wide = false; render(); }
            }
        });
        window.addEventListener("beforeunload", e => {
            if (editing && dirty()) { e.preventDefault(); e.returnValue = ""; }
        });
    }
    onUiLoaded(mount);
    if (typeof onAfterUiUpdate === "function") onAfterUiUpdate(mount);
})();
