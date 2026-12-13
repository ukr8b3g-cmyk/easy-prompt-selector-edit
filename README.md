[日本語](#日本語)

# Easy Prompt Selector Edit

A fork of [Easy Prompt Selector](https://github.com/blue-pen5805/sdweb-easy-prompt-selector) for Forge Neo and reForge. Add reusable tags to your prompt and edit their labels, text, and categories directly in txt2img.

## Screenshots

The included **Example** dictionary is shown in a standalone Gradio session with English labels.

**Select tags**

![Example dictionary in normal mode with its Lighting and Composition tag groups](docs/tag-selection-en.png)

**Edit a tag in place**

![Soft daylight selected, with its label and prompt text fields below the tag row in the Lighting group](docs/inline-tag-editor-en.png)

## Install

1. If you already use Easy Prompt Selector or Easy Prompt Selector Neo, disable the old extension in the **Extensions** tab. Keep its YAML files for migration.
2. Under **Extensions → Install from URL**, enter `https://github.com/ukr8b3g-cmyk/easy-prompt-selector-edit.git` and install.
3. Restart the WebUI. In **txt2img**, click **Select Tags** (タグを選択 in Japanese) and choose the included **Example** dictionary.

For a manual install, extract the [release source ZIP](https://github.com/ukr8b3g-cmyk/easy-prompt-selector-edit/releases/latest) into the WebUI's `extensions/` directory. Check that `style.css` and the `scripts/` folder are directly inside the extension folder.

To migrate your dictionaries, copy the old extension's `tags/*.yml` files into this extension's `tags/` folder, then click **↻** beside **Select Tags**. Before updating, back up your dictionaries, especially any with the same names as the bundled files below.

The release includes **Example** and three Japanese tag dictionaries: **人** (People), **人_顔** (Face and expressions), and **人_髪** (Hair).

## Use

- Click a tag to append it. Right-click to remove it. To send a tag to the negative prompt, use the negative prompt checkbox or hold Ctrl or Cmd.
- Clicking a category heading inserts a reference such as `@Example:Lighting@`. The extension chooses a tag from that category at generation time.
- Click **Edit**, then click a tag to open its fields under the row. Use **+ Tag** or **+ Category** to add items. You can also search, duplicate, move, and reorder entries before clicking **Save**.
- Use **Import YAML** to preview a pasted or uploaded dictionary before adding it to your draft. Use **Expand** when organising a large dictionary.
- Groups with several subcategories use the full available width. Their columns wrap on smaller screens.

The editor follows the WebUI's **Localization** setting. It uses Japanese when the WebUI is set to Japanese, and English for all other settings, including **None**. Tag labels and prompt text stay as written in the dictionary. Restart the WebUI after changing the localization.

Saving and restoring dictionaries require a local browser connection to the WebUI through `127.0.0.1` or `localhost`.

## Compatibility and license

Tested in Forge Neo, with dictionary operations also verified in isolated Gradio sessions using the Forge Neo 2, reForge, and reForge development environments.

The original project is [Easy Prompt Selector by blue-pen5805](https://github.com/blue-pen5805/sdweb-easy-prompt-selector). [Easy Prompt Selector Neo by mckey-dev](https://github.com/mckey-dev/easy_prompt_selector-neo) was a reference for Forge Neo compatibility. Distributed under the [MIT License](LICENSE) with the original copyright notice.

## 日本語

[English](#easy-prompt-selector-edit)

Forge Neo・reForge向けの [Easy Prompt Selector](https://github.com/blue-pen5805/sdweb-easy-prompt-selector) のフォークです。タグをボタンでプロンプトに追加し、表示名・挿入する文字列・分類をtxt2img上で編集できます。

### 画面例

同梱の **Example** 辞書を、分離したGradio環境で日本語表示にした画面です。

**通常のタグ選択**

![照明と構図の分類からタグを選べる通常画面](docs/tag-selection.png)

**タグを選んでその場で編集**

![Soft daylightを選ぶと、同じ分類のタグの行のすぐ下に表示名と挿入する文字列の編集欄が開く](docs/inline-tag-editor.png)

### 導入

1. Easy Prompt SelectorやEasy Prompt Selector Neoを使っている場合は、**Extensions**タブで旧版を無効にします。引き継ぐYAMLは保管してください。
2. **Extensions → Install from URL** に `https://github.com/ukr8b3g-cmyk/easy-prompt-selector-edit.git` を入力して導入します。
3. WebUIを再起動し、**txt2img** の［タグを選択］（英語表示では **Select Tags**）から、同梱の **Example** 辞書を開きます。

手動導入では、[リリースのソースZIP](https://github.com/ukr8b3g-cmyk/easy-prompt-selector-edit/releases/latest)をWebUIの `extensions/` に展開します。拡張フォルダーの直下に `style.css` と `scripts/` があることを確認してください。

既存の辞書を引き継ぐには、旧版の `tags/*.yml` をこの拡張の `tags/` にコピーし、［タグを選択］の横にある［↻］を押します。拡張を更新する前は、特に同梱ファイルと同名の辞書を別の場所に保存してください。

**Example** と、人物向けの **人**、**人_顔**、**人_髪** の3辞書を同梱しています。

### 使い方

- タグをクリックするとプロンプトに追加し、右クリックすると削除します。ネガティブ欄に入れるにはチェックボックスをオンにするか、CtrlまたはCmdを押しながらクリックします。
- 分類見出しをクリックすると `@Example:Lighting@` のような参照を挿入します。生成時にその分類からタグを抽選します。
- ［編集］を押してタグを選ぶと、その行のすぐ下に編集欄が開きます。［＋タグ］や［＋分類］で追加でき、検索・複製・移動・並べ替えをしたあと［保存］で確定します。
- ［YAML取込］では貼り付けた内容やファイルをプレビューして、下書きに反映できます。件数の多い辞書を整理する場合は［広く表示］を使えます。
- 「表情」のように小分類が多い分類は、利用できる横幅いっぱいに広がります。画面幅に合わせて列数が変わります。

編集画面はWebUIのロケール設定（**Localization**）に連動します。日本語設定では日本語、それ以外や **None** では英語です。辞書のタグ名や挿入文字列はそのまま表示します。ロケール変更後はWebUIを再起動してください。

辞書を保存・復元するときは、ブラウザーから `127.0.0.1` または `localhost` でWebUIを開いてください。

### 対応環境とライセンス

Forge Neo本体で動作確認済みです。Forge-Neo2、reForge、reForge開発版の環境では、分離したGradio画面で辞書操作を確認しました。

フォーク元は [blue-pen5805氏のEasy Prompt Selector](https://github.com/blue-pen5805/sdweb-easy-prompt-selector) です。Forge Neoへの対応では [mckey-dev氏のEasy Prompt Selector Neo](https://github.com/mckey-dev/easy_prompt_selector-neo) を参考にしました。元の著作権表示を保持し、[MITライセンス](LICENSE)で配布します。
