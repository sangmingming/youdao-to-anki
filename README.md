# 有道词典 → Anki

一个 Chrome 扩展（Manifest V3）：在有道词典搜索结果页一键将单词（音标、释义、例句）加入 Anki，基于 [AnkiConnect](https://foosoft.net/projects/anki-connect)。

## 功能

- 在有道词典（`youdao.com`、`www.youdao.com`、`dict.youdao.com`）查词页面注入「加入 Anki」按钮
  - 三个域名都必须覆盖：有道是 Vue SPA，首页搜词走 `history.pushState` 不重载文档，内容脚本需要在首页就常驻，才能接住后续的 URL 变化
  - 按钮用美式音标（按「美」标签取），并按「词性 + 释义」「英文 + 中文」成对入库
- 自动抓取单词的音标、释义和例句
- 通过 AnkiConnect 将卡片写入指定牌组
- 弹出设置页：自定义目标牌组名称、自定义 AnkiConnect 端口、测试连接

## AnkiConnect 端口

默认端口是 `8765`（AnkiConnect 出厂默认值）。如果你在 AnkiConnect 插件设置里改过端口：

1. 点击扩展图标，在「AnkiConnect 端口」里填新端口，点「保存设置」
2. 点「测试 AnkiConnect 连接」，确认显示「✓ 已连接 AnkiConnect（API v6，http://127.0.0.1:你的端口）」

端口只接受 1-65535 的整数，填了非法值会自动回落到 8765。

> `manifest.json` 里的 `host_permissions` 用的是 `http://127.0.0.1/*` 和 `http://localhost/*`。
> 按 Chrome 的 match pattern 规则，省略端口即匹配所有端口，所以运行时改端口不需要再动 manifest。
> 代价是 Chrome 会显示「读取和更改 127.0.0.1 上的所有数据」的权限提示——范围仅限本机回环地址。

## 安装

1. 在 Anki 中安装 AnkiConnect 插件（插件代码 `2055492159`），并保持 Anki 运行
2. 打开 Chrome，进入 `chrome://extensions/`
3. 开启右上角「开发者模式」
4. 点击「加载已解压的扩展程序」，选择本仓库目录
5. 点击扩展图标，设置目标牌组名称和 AnkiConnect 端口，并测试连接

## 使用

在有道词典查询任意单词，点击结果页中的「加入 Anki」按钮即可。

## 项目结构

| 文件 | 说明 |
| --- | --- |
| `manifest.json` | 扩展清单（MV3） |
| `content.js` | 内容脚本：抓取单词信息并注入按钮 |
| `content.css` | 注入按钮的样式 |
| `background.js` | Service Worker：与 AnkiConnect 通信 |
| `popup.html` / `popup.js` | 设置弹窗：牌组配置与连接测试 |

## License

MIT
