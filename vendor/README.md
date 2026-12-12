# 第三方文件（vendor）

这些文件直接放在本站，供「PDF 转 Word」「文字翻译」「图片文字识别」在浏览器本地运行，不依赖国外 CDN。

| 目录 | 来源 | 许可 |
| --- | --- | --- |
| `pdf-lib/pdf-lib.min.js` | npm `pdf-lib@1.17.1` 的 `dist/pdf-lib.min.js`（去掉了末尾的 sourceMappingURL 注释）（「PDF 拆分」复制页面生成新 PDF 用） | MIT（见该目录 LICENSE.md） |
| `onnxruntime-web/` | npm `onnxruntime-web@1.31.1` 的 `dist/ort.wasm.min.js`、`ort-wasm-simd-threaded.mjs/.wasm` | MIT |
| `docx/docx-preview.min.js` | npm `docx-preview@0.4.1` 的 `dist/docx-preview.min.js`（「PDF 转 Word」预览结果用） | Apache-2.0 |
| `docx/jszip.min.js` | npm `jszip@3.10.2` 的 `dist/jszip.min.js`（「PDF 转 Word」生成 .docx 用，也是 docx-preview 依赖） | MIT |
| `pdfjs/` | npm `pdfjs-dist@6.5.438` 的 `build/pdf.min.mjs`、`build/pdf.worker.min.mjs`，以及 `cmaps/`（中文等字体编码表）、`standard_fonts/`、`iccs/`、`wasm/`（JPEG2000 / JBIG2 图片解码，不含 quickjs）（「PDF 转 Word」读取 PDF 用；生成 .docx 用 `docx/jszip.min.js`，预览用 `docx/docx-preview.min.js`） | Apache-2.0（见该目录 LICENSE，wasm 各自的许可见 `wasm/LICENSE_*`） |
| `ppocr-v5/` | npm `pdfmarkdown-ppocrv5-models@1.0.0`：PaddleOCR **PP-OCRv5 mobile** 文字检测模型（`.ort`）、识别模型（`.onnx`，中英日、简繁体）和字典，原样未改（「图片文字识别」用，引擎代码在 `js/tools/ppocr-engine.js`，由 `onnxruntime-web/` 运行） | Apache-2.0（见该目录 LICENSE） |
| `ppocr-v5/korean_PP-OCRv5_rec_mobile.onnx`、`ppocr-v5/ppocrv5_korean_dict.txt` | PaddleOCR **korean_PP-OCRv5 mobile** 韩文识别模型：RapidOCR 转换的 ONNX（npm `@deepailab/ocr-recognizer-ko@3.10.0`，原样未改，SHA-256 `cd6e2ea5…773c9b`）；字典取自模型内嵌的字符表，开头加了一行占位（CTC 空白），使行号与模型输出对应（「图片文字识别」选韩文时用） | Apache-2.0（见该目录 LICENSE） |
| `bergamot/translator-worker.js`、`bergamot-translator-worker.js/.wasm` | npm `@browsermt/bergamot-translator@0.4.9` 的 `worker/` 目录（Bergamot 翻译引擎，「文字翻译」用，在 Web Worker 里运行） | MPL-2.0（见该目录 LICENSE） |
| `bergamot/models/` | Mozilla Firefox Translations 翻译模型：中↔英、日↔英、韩↔英共 6 个方向（gzip 原样，来源见该目录 LICENSE），浏览器下载后用 DecompressionStream 解压 | MPL-2.0 |
