# SDS AI 自动生成工具

上传产品信息 CSV/Excel，AI 自动生成符合 **29 CFR 1910.1200** 标准的安全数据表（SDS），同时输出 `.docx` 和 `.pdf` 两种格式。

## 功能

- 上传 CSV/Excel → 批量生成多份 SDS 文档
- 手动填表 → 单份快速生成
- 自动生成 16 个标准章节（GHS/OSHA 合规）
- 同时输出 Word（.docx）和 PDF 两种格式

## 技术栈

- Node.js + Express（服务器）
- Gemini 2.0 Flash API（AI 生成内容）
- docx（生成 Word 文档）
- puppeteer（生成 PDF）
- xlsx（解析 CSV/Excel）

## 部署（Zeabur）

服务已部署于：**https://ludannitest.zeabur.app**

在 Zeabur 控制台「环境变量」中需配置：

| 变量名 | 说明 |
|--------|------|
| `GEMINI_API_KEY` | Google Gemini API Key（AIza...） |

## 本地启动

```bash
npm install
node server.js
```

访问 http://localhost:3000

## 使用流程

1. 下载 CSV 模板，填写产品信息
2. 上传文件，点击「生成 SDS 文档」
3. 下载生成的 `.docx` / `.pdf` 文件

## CSV 字段说明

| 字段 | 说明 |
|------|------|
| product_name | 产品全名 |
| brand | 品牌名 |
| company_name | 供应商公司名 |
| company_address | 公司地址 |
| telephone | 联系电话 |
| emergency_phone | 紧急联系电话 |
| issue_date | 发布日期（YYYY-MM-DD）|
| hazard_class | 危险分类描述 |
| components_description | 成分描述 |
| recommended_use | 推荐用途 |

## 目录结构

```
SDS/
├── server.js            # Express 服务器，处理文件上传和 API 路由
├── sds-generator.js     # 调用 Gemini AI 生成 SDS 内容，并构建 Word 文档
├── pdf-generator.js     # 将 AI 生成内容渲染为 PDF（使用 Puppeteer）
├── package.json         # 项目依赖和启动脚本
├── zbpack.json          # Zeabur 部署配置（指定 Node.js 运行时）
├── public/
│   ├── index.html       # 前端页面（用户操作界面）
│   └── template.csv     # 提供给用户下载的 CSV 填写模板
├── installer/
│   └── SDS.vbs          # 客户端安装脚本（双击后在桌面创建快捷方式并打开网页）
├── outputs/             # 生成的文档存放目录（运行时自动创建）
└── start.bat            # Windows 本地启动脚本
```
