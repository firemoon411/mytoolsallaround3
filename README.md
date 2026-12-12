# mytoolsallaround3 · 常用功能集合 3（文件处理 + 其他）

在线访问：https://firemoon411.github.io/mytoolsallaround3/

文档与文字工具（原来和图片工具放在同一个网站，后来拆分出来）。纯静态页面（HTML + CSS + JavaScript），无需安装或构建，所有处理都在浏览器本地完成，文件不会上传。

- 本地使用：直接用浏览器打开 `index.html`（翻译、文字识别需要通过网址访问，本地双击打开时浏览器可能禁止加载模型）。
- 在线访问：在仓库 Settings → Pages 中开启 GitHub Pages（分支选 `main`，目录选 `/ (root)`）。

- 图片处理工具在 [mytoolsallaround1](https://github.com/firemoon411/mytoolsallaround1)（在线访问：https://firemoon411.github.io/mytoolsallaround1/）
- 视频处理工具在 [mytoolsallaround2](https://github.com/firemoon411/mytoolsallaround2)（在线访问：https://firemoon411.github.io/mytoolsallaround2/）

### 目录结构

```
index.html       页面框架（顶栏 + 侧边导航 + 内容区）
css/style.css    样式
js/modules.js    模块与功能注册表（新增功能改这里）
js/app.js        导航与路由
js/tools/        各个功能的代码（每个功能一个文件）
css/tools/       各个功能的样式（image-crop.css、video-crop.css 是多个功能共用的通用样式）
vendor/          第三方运行库与 AI 模型（见 vendor/README.md）
```

### 当前模块

- 📁 文件处理
  - PDF 转 Word：浏览器本地把 PDF 转成 .docx，尽量保留段落、字号、粗体/斜体、颜色、缩进对齐和图片；扫描件等没有文字层的页面整页作为图片放入；也可选「每页转成图片」（运行库 pdf.js 在 `vendor/pdfjs/`，约 5 MB，用到时才加载）
- 🧰 其他
  - 文字翻译：中文 / 英语 / 日语 / 韩语互译，可自动识别原文语言，可勾选多种目标语言一次翻好，原文和译文都能朗读（Mozilla Firefox 离线翻译模型，由 Bergamot 在浏览器后台线程运行，放在 `vendor/bergamot/`，每个方向约 36 MB，用到哪个方向才下载并缓存；中日、中韩、日韩经英语中转；朗读用浏览器/系统自带语音）
  - 图片文字识别：上传、拖入或 Ctrl+V 粘贴图片，识别其中的文字（可选识别语言：中文简繁 / 英文 / 日文，或韩文），原图上用框标出每一行（把握不大的标橙色），可按原图分行或合并成段落，复制或下载 TXT；可旋转横躺的图片（PaddleOCR PP-OCRv5 模型，放在 `vendor/ppocr-v5/`，约 21 MB，韩文识别模型另需约 13 MB，首次下载后缓存在浏览器）

新增功能：在 `js/modules.js` 对应模块的 `tools` 数组中添加一项，提供 `id`、`name`、`desc` 和 `render(container)` 即可。较大的功能单独放一个文件 `js/tools/<名字>.js`，在 `index.html` 里 `js/modules.js` 之后、`js/app.js` 之前引入。

每次修改 CSS/JS 后，把 `index.html` 里引用文件后面的 `?v=数字` 加 1，避免浏览器用旧缓存导致页面显示异常。
