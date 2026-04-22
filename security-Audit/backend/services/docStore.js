const fs = require('fs');
const path = require('path');

const BASE_DIR = path.join(__dirname, '..', 'docs');

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

async function uploadDoc(key, buffer, mimetype) {
  const filePath = path.join(BASE_DIR, key);
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, buffer);
}

async function getDoc(key) {
  const filePath = path.join(BASE_DIR, key);
  return fs.readFileSync(filePath);
}

async function listDocs(prefix) {
  const dir = path.join(BASE_DIR, prefix);
  ensureDir(dir);
  const files = fs.readdirSync(dir);
  return files
    .filter(f => ['.docx', '.doc'].includes(path.extname(f).toLowerCase()))
    .map(f => {
      const filePath = path.join(dir, f);
      const stat = fs.statSync(filePath);
      const key = prefix + f;
      return {
        key,
        name: f,
        size: stat.size,
        lastModified: stat.mtime,
      };
    });
}

async function deleteDoc(key) {
  const filePath = path.join(BASE_DIR, key);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
}

module.exports = { uploadDoc, getDoc, listDocs, deleteDoc };
