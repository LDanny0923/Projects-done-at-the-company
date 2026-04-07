const puppeteer = require('puppeteer');
const path = require('path');
const fs = require('fs');

const WINDOWS_BROWSER_PATHS = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
];

function findBrowser() {
  // 非 Windows（如 Zeabur Linux 容器）：用 puppeteer 自带的 Chromium
  if (process.platform !== 'win32') return puppeteer.executablePath();
  // Windows：优先用本机 Chrome/Edge
  for (const p of WINDOWS_BROWSER_PATHS) {
    if (fs.existsSync(p)) return p;
  }
  // Windows 没有本机浏览器时也用内置 Chromium
  return puppeteer.executablePath();
}

function buildHTML(d) {
  const components = Array.isArray(d.components) ? d.components : [];
  const compRows = components.map((c, i) => `
    <tr>
      <td>${c.no || i + 1}</td>
      <td>${c.component || ''}</td>
      <td>${c.percentage || ''}</td>
      <td>${c.cas || ''}</td>
    </tr>`).join('');

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Times New Roman', serif; font-size: 11pt; color: #000; background: #fff; }
  .page { width: 100%; max-width: 190mm; margin: 0 auto; padding: 10mm 10mm; }
  h1 { text-align: center; font-size: 16pt; font-weight: bold; margin-bottom: 2pt; }
  h2 { text-align: center; font-size: 16pt; font-weight: bold; margin-bottom: 4pt; }
  .issue-date { text-align: right; font-size: 11pt; margin-bottom: 8pt; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 6pt; }
  td, th { border: 1px solid #000; padding: 3pt 4pt; font-size: 11pt; vertical-align: top; }
  .header-row td { background: #d9d9d9; font-weight: bold; }
  .comp-header th { background: #d9d9d9; font-weight: bold; text-align: left; }
  .bold { font-weight: bold; }
  .tworow-label { font-weight: bold; width: 32%; }
  p { margin: 1pt 0; }
  .section-cell { padding: 4pt 6pt; }
  .section-cell p { margin: 2pt 0; }
  @media print {
    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .page { padding: 0; max-width: 100%; }
  }
</style>
</head>
<body>
<div class="page">
  <h1>${d.product_name || ''}</h1>
  <h2>Safety Data Sheet</h2>
  <div class="issue-date">Issue Date: ${d.issue_date || ''}</div>

  <!-- Section 1 -->
  <table>
    <tr class="header-row"><td>1. Identification of the substance/mixture and of the company/undertaking</td></tr>
    <tr><td class="section-cell">
      <p class="bold">Product identifier：</p>
      <p>Name of the item: ${d.product_name || ''}</p>
      <p>Name of Brand：${d.brand || ''}</p>
      <br>
      <p class="bold">Recommended use of the product and restrictions on use</p>
      <p>Relevant identified uses：${d.recommended_use || 'Painting.'}</p>
      <br>
      <p class="bold">Details of the supplier of the Safety Data Sheet</p>
      <p>Name of the company：${d.company_name || ''}</p>
      <p>Address of the company：${d.company_address || ''}</p>
      <p>Telephone number：${d.telephone || ''}</p>
      <br>
      <p class="bold">Emergency phone number</p>
      <p>Emergency phone number：${d.emergency_phone || ''}</p>
    </td></tr>
  </table>

  <!-- Section 2 -->
  <table>
    <tr class="header-row"><td>2. Hazards Identification</td></tr>
    <tr><td class="section-cell">
      <p class="bold">Hazard classification according to 29 CFR 1910.1200: ${d.hazard_classification || ''}</p>
      <p>Signal word: ${d.signal_word || ''}</p>
      <p>Hazard statements: ${d.hazard_statements || ''}</p>
      <p>Precautionary statements: ${d.precautionary_statements || ''}</p>
      <p>Response：${d.response || ''}</p>
      <p>Storage: ${d.storage || ''}</p>
      <p>Disposal: ${d.disposal || ''}</p>
    </td></tr>
  </table>

  <!-- Section 3 -->
  <table>
    <tr class="header-row"><td>3. Composition/information on ingredients</td></tr>
    <tr><td class="section-cell">
      <table>
        <thead class="comp-header">
          <tr><th>No.</th><th>Component</th><th>Percentage by weight</th><th>CAS#</th></tr>
        </thead>
        <tbody>${compRows}</tbody>
      </table>
    </td></tr>
  </table>

  <!-- Section 4 -->
  <table>
    <tr class="header-row"><td>4. First aid measures</td></tr>
    <tr><td class="section-cell">
      <p>Skin contact: ${d.skin_contact || ''}</p>
      <p>Eyes contact: ${d.eyes_contact || ''}</p>
      <p>Inhalation: ${d.inhalation || ''}</p>
      <p>Ingestion: ${d.ingestion || ''}</p>
    </td></tr>
  </table>

  <!-- Section 5 -->
  <table>
    <tr class="header-row"><td>5. Firefighting measures</td></tr>
    <tr><td class="section-cell">
      <p>Extinguishing agent: ${d.extinguishing_agent || ''}</p>
      <p>Special danger: ${d.special_danger || ''}</p>
      <p>Fire-fighting precautions and Protective measures: ${d.firefighting_precautions || ''}</p>
    </td></tr>
  </table>

  <!-- Section 6 -->
  <table>
    <tr class="header-row"><td>6. Accidental release measures</td></tr>
    <tr><td class="section-cell">
      <p>Personal precautions: ${d.personal_precautions || ''}</p>
      <p>Environmental precautions: ${d.environmental_precautions || ''}</p>
      <p>Methods and materials for containment and cleaning up: ${d.cleanup_methods || ''}</p>
    </td></tr>
  </table>

  <!-- Section 7 -->
  <table>
    <tr class="header-row"><td>7. Handling and storage</td></tr>
    <tr><td class="section-cell">
      <p>Handling: ${d.handling || ''}</p>
      <p>Storage: ${d.storage_conditions || ''}</p>
    </td></tr>
  </table>

  <!-- Section 8 -->
  <table>
    <tr class="header-row"><td>8. Exposure controls/personal protection</td></tr>
    <tr><td class="section-cell">
      <p>Eye/face protection: ${d.eye_protection || ''}</p>
      <p>Skin protection: ${d.skin_protection || ''}</p>
      <p>Respiratory protection: ${d.respiratory_protection || ''}</p>
    </td></tr>
  </table>

  <!-- Section 9 -->
  <table>
    <tr class="header-row"><td colspan="2">9. Physical and chemical properties</td></tr>
    <tr><td class="tworow-label">Appearance:</td><td>${d.appearance || 'N/A'}</td></tr>
    <tr><td class="tworow-label">Colour:</td><td>${d.colour || 'N/A'}</td></tr>
    <tr><td class="tworow-label">Odour:</td><td>${d.odour || 'N/A'}</td></tr>
    <tr><td class="tworow-label">PH:</td><td>${d.ph || 'N/A'}</td></tr>
    <tr><td class="tworow-label">Boiling point/range:</td><td>${d.boiling_point || 'N/A'}</td></tr>
    <tr><td class="tworow-label">Melting point/range:</td><td>${d.melting_point || 'N/A'}</td></tr>
    <tr><td class="tworow-label">Flashpoint:</td><td>${d.flashpoint || 'N/A'}</td></tr>
    <tr><td class="tworow-label">Density:</td><td>${d.density || 'N/A'}</td></tr>
  </table>

  <!-- Section 10 -->
  <table>
    <tr class="header-row"><td>10. Stability and reactivity</td></tr>
    <tr><td class="section-cell">
      <p>Stability: ${d.stability || ''}</p>
      <p>Conditions to Avoid: ${d.conditions_to_avoid || ''}</p>
      <p>Incompatible materials: ${d.incompatible_materials || ''}</p>
    </td></tr>
  </table>

  <!-- Section 11 -->
  <table>
    <tr class="header-row"><td>11. Toxicological information</td></tr>
    <tr><td class="section-cell">
      <p>Acute Toxicity: ${d.acute_toxicity || ''}</p>
      <p>Irritation: ${d.irritation || ''}</p>
    </td></tr>
  </table>

  <!-- Section 12 -->
  <table>
    <tr class="header-row"><td>12. Ecological information</td></tr>
    <tr><td class="section-cell">
      <p>Ecological toxicity: ${d.ecological_toxicity || ''}</p>
    </td></tr>
  </table>

  <!-- Section 13 -->
  <table>
    <tr class="header-row"><td>13. Disposal considerations</td></tr>
    <tr><td class="section-cell">
      <p>Disposal method: ${d.disposal_method || ''}</p>
    </td></tr>
  </table>

  <!-- Section 14 -->
  <table>
    <tr class="header-row"><td>14. Transport information</td></tr>
    <tr><td class="section-cell">
      <p>UN number: ${d.un_number || ''}</p>
      <p>Risk classification: ${d.risk_classification || ''}</p>
      <p>${d.transport_info || ''}</p>
    </td></tr>
  </table>

  <!-- Section 15 -->
  <table>
    <tr class="header-row"><td>15. Regulatory information</td></tr>
    <tr><td class="section-cell">
      <p>${d.regulatory_info || ''}</p>
    </td></tr>
  </table>

  <!-- Section 16 -->
  <table>
    <tr class="header-row"><td>16. Other information</td></tr>
    <tr><td class="section-cell">
      <p>References: Quality department.</p>
      <p>Disclaimer: The information in this Safety Data Sheet (SDS) was obtained from sources which we believe are reliable; however, the information is provided without any representation of warranty, expressed or implied, regarding the accuracy or correctness.</p>
    </td></tr>
  </table>
</div>
</body>
</html>`;
}

async function generatePDF(sdsData) {
  const executablePath = findBrowser();
  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });
  try {
    const page = await browser.newPage();
    await page.setContent(buildHTML(sdsData), { waitUntil: 'networkidle0' });
    const pdf = await page.pdf({
      format: 'Letter',
      printBackground: true,
      margin: { top: '15mm', right: '12mm', bottom: '15mm', left: '12mm' }
    });
    return pdf;
  } finally {
    await browser.close();
  }
}

module.exports = { generatePDF };
