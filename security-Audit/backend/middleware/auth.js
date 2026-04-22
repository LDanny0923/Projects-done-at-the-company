const EXTENSION_SECRET = process.env.EXTENSION_SECRET;

module.exports = function auth(req, res, next) {
  if (!EXTENSION_SECRET) return next(); // 未配置时跳过（本地开发）
  const secret = req.headers['x-extension-secret'];
  if (secret !== EXTENSION_SECRET) {
    return res.status(401).json({ error: '未授权' });
  }
  next();
};
