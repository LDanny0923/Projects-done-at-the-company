const mammoth = require('mammoth');
const WordExtractor = require('word-extractor');

async function parseDoc(buffer, filename) {
  const ext = filename.split('.').pop().toLowerCase();

  if (ext === 'docx') {
    const result = await mammoth.extractRawText({ buffer });
    return result.value.trim();
  }

  if (ext === 'doc') {
    const extractor = new WordExtractor();
    const doc = await extractor.extract(buffer);
    return doc.getBody().trim();
  }

  throw new Error(`不支持的文件格式: .${ext}`);
}

module.exports = { parseDoc };
