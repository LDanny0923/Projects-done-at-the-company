const path = require('path');
const fs = require('fs');
const { parseDoc } = require('./docParser');

const DATA_FILE = path.join(__dirname, '..', '..', 'ip对应的数据.docx');

// { ipName: { pass: Set<string>, fail: Set<string> } }
let ipMap = {};
// { skuUpper: { ip: string, status: 'pass'|'fail' } }
let skuIndex = {};

const SKIP_LINES = new Set(['ip分析', '通过sku/id', '不通过sku/id']);

function isIdListLine(line) {
  // ID行：包含逗号分隔的字母数字组合，或纯数字ID
  return /^[A-Z0-9,，\s]+$/i.test(line) && (line.includes(',') || line.includes('，'));
}

function parseIpData(text) {
  const result = {};
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);

  let currentIp = null;
  // 每个IP下：第一个ID列表=通过，第二个=不通过
  let idListCount = 0;

  for (const line of lines) {
    if (SKIP_LINES.has(line.toLowerCase())) continue;

    if (isIdListLine(line)) {
      if (!currentIp) continue;
      const ids = line.split(/[,，\s]+/).map(s => s.trim().toUpperCase()).filter(s => s.length >= 4);
      const mode = idListCount === 0 ? 'pass' : 'fail';
      for (const id of ids) result[currentIp][mode].add(id);
      idListCount++;
    } else {
      // IP名称行
      currentIp = line;
      idListCount = 0;
      if (!result[currentIp]) result[currentIp] = { pass: new Set(), fail: new Set() };
    }
  }

  return result;
}

async function load() {
  if (!fs.existsSync(DATA_FILE)) return;
  const buffer = fs.readFileSync(DATA_FILE);
  const text = await parseDoc(buffer, 'ip对应的数据.docx');
  ipMap = parseIpData(text);

  skuIndex = {};
  for (const [ip, { pass, fail }] of Object.entries(ipMap)) {
    for (const sku of pass) skuIndex[sku] = { ip, status: 'pass' };
    for (const sku of fail) skuIndex[sku] = { ip, status: 'fail' };
  }
}

function lookupSku(sku) {
  return skuIndex[sku.trim().toUpperCase()] || null;
}

function getIpStats(ipName) {
  if (!ipName) return null;
  const key = Object.keys(ipMap).find(k =>
    k.toLowerCase().includes(ipName.toLowerCase()) ||
    ipName.toLowerCase().includes(k.toLowerCase())
  );
  if (!key) return null;
  const { pass, fail } = ipMap[key];
  return { ipName: key, passCount: pass.size, failCount: fail.size };
}

function getAllIpNames() {
  return Object.keys(ipMap);
}

module.exports = { load, lookupSku, getIpStats, getAllIpNames };
