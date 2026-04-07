# 版权证书识别工具

本地运行的版权证书信息识别工具，支持批量处理 PDF / PNG / JPG / ZIP，自动提取**作者**、**著作权人**、**登记号**，导出 Excel。

## 技术栈

- **前端**：原生 HTML + JavaScript（无框架）
- **OCR**：Tesseract.js v5（首次使用时从 CDN 自动下载中文语言包）
- **PDF 渲染**：PDF.js v5
- **Excel 导出**：ExcelJS
- **服务器**：Node.js 内置 http 模块

## 本地启动

```bash
node server.js
# 访问 http://127.0.0.1:4173
```

## Zeabur 部署

直接连接本仓库的 `Copyright_Certificate` 子目录，Zeabur 会自动检测 Node.js 并运行 `node server.js`。

## 注意

- 首次使用 OCR 功能时会从 CDN 下载约 11MB 的中文语言包，需要网络连接
- 语言包下载后缓存在浏览器 IndexedDB，后续离线可用
