const docStore = require('../services/docStore');
const { parseDoc } = require('../services/docParser');

// 缓存：{ filename: text }
let cache = {};
let loaded = false;

async function load() {
  console.log('正在加载审核标准文档...');
  try {
    const docs = await docStore.listDocs('audit-standards/');
    if (!docs.length) {
      console.warn('⚠️  暂无审核标准文档，请通过管理后台上传');
      loaded = true;
      return;
    }
    const results = await Promise.allSettled(
      docs.map(async doc => {
        const buffer = await docStore.getDoc(doc.key);
        const text = await parseDoc(buffer, doc.name);
        cache[doc.name] = text;
        console.log(`  ✓ ${doc.name} (${Math.round(text.length / 1000)}k 字符)`);
      })
    );
    const failed = results.filter(r => r.status === 'rejected');
    if (failed.length) {
      failed.forEach(r => console.error('  ✗ 加载失败:', r.reason.message));
    }
  } catch (err) {
    console.warn('⚠️  加载审核标准文档失败，将以无标准模式启动:', err.message);
  }
  loaded = true;
}

async function reload() {
  cache = {};
  loaded = false;
  await load();
}

function getText() {
  if (!loaded) return '';
  const texts = Object.entries(cache).map(([name, text]) => `=== ${name} ===\n${text}`);
  return texts.join('\n\n');
}

function getNames() {
  return Object.keys(cache);
}

module.exports = { load, reload, getText, getNames };
