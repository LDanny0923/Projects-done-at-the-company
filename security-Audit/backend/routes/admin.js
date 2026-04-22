const express = require('express');
const multer = require('multer');
const router = express.Router();
const docStore = require('../services/docStore');
const auditStandards = require('../knowledge/auditStandards');

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 100 * 1024 * 1024 } });

function adminAuth(req, res, next) {
  const auth = req.headers['authorization'] || '';
  const token = auth.replace('Bearer ', '');
  if (token !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: '需要管理员密码' });
  }
  next();
}

// 上传文档
router.post('/upload-doc', adminAuth, upload.single('file'), async (req, res, next) => {
  try {
    const { category, ipName } = req.body;
    if (!req.file) return res.status(400).json({ error: '未上传文件' });
    if (!['ip_analysis', 'audit_standard'].includes(category)) {
      return res.status(400).json({ error: 'category 必须为 ip_analysis 或 audit_standard' });
    }

    // multer 在 Windows 上将中文文件名以 latin1 编码，需手动转回 UTF-8
    const filename = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
    const ext = filename.split('.').pop().toLowerCase();
    if (!['docx', 'doc'].includes(ext)) {
      return res.status(400).json({ error: '仅支持 .docx 和 .doc 文件' });
    }

    const folder = category === 'ip_analysis' ? 'ip-analysis' : 'audit-standards';
    const key = `${folder}/${filename}`;

    await docStore.uploadDoc(key, req.file.buffer, req.file.mimetype);

    // 如果是审核标准，重新加载缓存
    if (category === 'audit_standard') {
      await auditStandards.reload();
    }

    res.json({ success: true, key, message: `文档 "${filename}" 上传成功` });
  } catch (err) {
    next(err);
  }
});

// 列出所有文档
router.get('/list-docs', adminAuth, async (req, res, next) => {
  try {
    const [ipDocs, standardDocs] = await Promise.all([
      docStore.listDocs('ip-analysis/'),
      docStore.listDocs('audit-standards/'),
    ]);
    res.json({
      ip_analysis: ipDocs,
      audit_standards: standardDocs,
    });
  } catch (err) {
    next(err);
  }
});

// 删除文档
router.delete('/delete-doc', adminAuth, async (req, res, next) => {
  try {
    const { key } = req.body;
    if (!key) return res.status(400).json({ error: '缺少 key' });
    await docStore.deleteDoc(key);
    res.json({ success: true, message: `文档 "${key}" 已删除` });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
