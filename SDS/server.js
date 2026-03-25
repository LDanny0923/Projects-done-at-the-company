const express = require('express');
const multer = require('multer');
const xlsx = require('xlsx');
const path = require('path');
const fs = require('fs');
const Anthropic = require('@anthropic-ai/sdk');
const { askClaude, generateSDS } = require('./sds-generator');
const { generatePDF } = require('./pdf-generator');

const app = express();
const upload = multer({ dest: 'uploads/' });

app.use(express.json());
app.use(express.static('public'));

if (!process.env.ANTHROPIC_AUTH_TOKEN) {
  console.warn('⚠️  警告：未检测到 ANTHROPIC_AUTH_TOKEN 环境变量，请先配置再启动服务');
}

const client = new Anthropic({
  apiKey: process.env.ANTHROPIC_AUTH_TOKEN,
  baseURL: process.env.ANTHROPIC_BASE_URL,
});

// 兼容旧 key（product_name）和新双语 key（product_name (产品名称)）
function getProductName(info) {
  if (info.product_name) return info.product_name;
  const key = Object.keys(info).find(k => k.startsWith('product_name'));
  return key ? info[key] : 'output';
}

// 同时生成 PDF + DOCX，返回两个文件名 { pdf, docx }
async function buildAndSaveBoth(client, productInfo) {
  const baseName = `SDS_${getProductName(productInfo).replace(/[^a-zA-Z0-9]/g, '_')}`;
  fs.mkdirSync('outputs', { recursive: true });

  // AI 只调用一次
  const sdsData = await askClaude(client, productInfo);

  // PDF
  const pdfBuf = await generatePDF(sdsData);
  const pdfFile = `${baseName}.pdf`;
  fs.writeFileSync(path.join('outputs', pdfFile), pdfBuf);

  // DOCX（直接用已有的 docx builder，传入已生成的 sdsData）
  const docxBuf = await generateSDS(client, productInfo, sdsData);
  const docxFile = `${baseName}.docx`;
  fs.writeFileSync(path.join('outputs', docxFile), docxBuf);

  return { pdf: pdfFile, docx: docxFile };
}

app.post('/api/generate', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Missing file' });

    const workbook = xlsx.readFile(req.file.path);
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = xlsx.utils.sheet_to_json(sheet);

    if (!rows.length) return res.status(400).json({ error: 'File is empty' });

    const results = [];
    for (const row of rows) {
      const files = await buildAndSaveBoth(client, row);
      results.push(files);
    }

    fs.unlinkSync(req.file.path);
    res.json({ success: true, files: results });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/generate-manual', async (req, res) => {
  try {
    const productInfo = req.body;
    if (!productInfo.product_name) return res.status(400).json({ error: 'Missing product_name' });

    const files = await buildAndSaveBoth(client, productInfo);
    res.json({ success: true, files: [files] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/preview', upload.single('file'), async (req, res) => {
  try {
    let rows = [];
    if (req.file) {
      const workbook = xlsx.readFile(req.file.path);
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      rows = xlsx.utils.sheet_to_json(sheet);
      fs.unlinkSync(req.file.path);
    } else {
      rows = [req.body];
    }
    if (!rows.length) return res.status(400).json({ error: '文件为空' });

    const previews = [];
    for (const row of rows) {
      const sdsData = await askClaude(client, row);
      previews.push(sdsData);
    }
    res.json({ success: true, previews });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/confirm', async (req, res) => {
  try {
    const { previews } = req.body;
    if (!previews || !previews.length) return res.status(400).json({ error: 'Missing data' });

    const results = [];
    for (const sdsData of previews) {
      const baseName = `SDS_${(sdsData.product_name || 'output').replace(/[^a-zA-Z0-9]/g, '_')}`;
      fs.mkdirSync('outputs', { recursive: true });

      const pdfBuf = await generatePDF(sdsData);
      const pdfFile = `${baseName}.pdf`;
      fs.writeFileSync(path.join('outputs', pdfFile), pdfBuf);

      const docxBuf = await generateSDS(client, null, sdsData);
      const docxFile = `${baseName}.docx`;
      fs.writeFileSync(path.join('outputs', docxFile), docxBuf);

      results.push({ pdf: pdfFile, docx: docxFile });
    }
    res.json({ success: true, files: results });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/download/:filename', (req, res) => {
  const filePath = path.join(__dirname, 'outputs', req.params.filename);
  if (!fs.existsSync(filePath)) return res.status(404).send('Not found');
  res.download(filePath);
});

app.get('/api/template', (req, res) => {
  res.download(path.join(__dirname, 'public', 'template.xlsx'), 'SDS_template.xlsx');
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`SDS Generator running at http://localhost:${PORT}`));
