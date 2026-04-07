const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
  AlignmentType, BorderStyle, WidthType, VerticalAlign, ShadingType,
  HeadingLevel
} = require('docx');

// Ask Claude to fill in all SDS fields based on product info
async function askClaude(client, productInfo) {
  // Build scenario-specific instructions
  const section2Mode = productInfo.section2_mode || 'ai';
  const section3Mode = productInfo.section3_mode || 'ai_research';

  let section2Instruction = '';
  if (section2Mode === 'supplier' && productInfo.section2_text) {
    section2Instruction = `
SECTION 2 SOURCE (use this supplier-provided content directly to fill hazard fields, translate/format as needed):
"""
${productInfo.section2_text}
"""`;
  } else if (productInfo.components_description) {
    section2Instruction = `
SECTION 2: Generate hazard information based on the following composition:
${productInfo.components_description}`;
  }

  let section3Instruction = '';
  if (section3Mode === 'supplier' && productInfo.section3_text) {
    section3Instruction = `
SECTION 3 SOURCE (use this supplier-provided composition table directly, extract component/percentage/CAS):
"""
${productInfo.section3_text}
"""`;
  } else if (section3Mode === 'info' && productInfo.components_description) {
    section3Instruction = `
SECTION 3: Use this composition info. Fill in CAS numbers based on your knowledge:
${productInfo.components_description}`;
  } else {
    section3Instruction = `
SECTION 3: Research and provide typical chemical composition for this product type based on its name and category.`;
  }

  let appearanceInstruction = '';
  if (productInfo.appearance_state || productInfo.appearance_color) {
    const state = productInfo.appearance_state || '';
    const color = productInfo.appearance_color || '';
    appearanceInstruction = `
SECTION 9 APPEARANCE: Use exactly these user-provided values:
- appearance field: "${state}${color ? ', ' + color : ''}"
- colour field: "${color || 'N/A'}"`;
  }

  const prompt = `You are an expert in chemical safety data sheets (SDS). Generate all required SDS fields in JSON format based on the product information and instructions below.

The input data may use non-standard field names, Chinese column names, or abbreviations. Intelligently interpret and map all provided data to the correct SDS fields.

PRODUCT INFORMATION:
${JSON.stringify(productInfo, null, 2)}
${section2Instruction}
${section3Instruction}
${appearanceInstruction}

Return a JSON object with these exact keys (use "N/A" if not applicable, never leave empty):
{
  "product_name": "full product name",
  "brand": "brand name",
  "issue_date": "YYYY-MM-DD",
  "company_name": "supplier company name",
  "company_address": "full address",
  "telephone": "phone number",
  "emergency_phone": "emergency phone",
  "hazard_classification": "classification per 29 CFR 1910.1200",
  "signal_word": "Warning or Danger",
  "hazard_statements": "H-codes and descriptions",
  "precautionary_statements": "P-codes and descriptions",
  "response": "response measures",
  "storage": "storage instructions",
  "disposal": "disposal instructions",
  "components": [{"no": "1", "component": "name", "percentage": "xx%", "cas": "xxx-xx-x"}],
  "skin_contact": "first aid for skin",
  "eyes_contact": "first aid for eyes",
  "inhalation": "first aid for inhalation",
  "ingestion": "first aid for ingestion",
  "extinguishing_agent": "fire extinguishing agents",
  "special_danger": "special fire hazards",
  "firefighting_precautions": "firefighting protective measures",
  "personal_precautions": "accidental release personal precautions",
  "environmental_precautions": "environmental precautions",
  "cleanup_methods": "containment and cleanup methods",
  "handling": "safe handling instructions",
  "storage_conditions": "storage conditions",
  "eye_protection": "eye/face protection",
  "skin_protection": "skin protection",
  "respiratory_protection": "respiratory protection",
  "appearance": "physical appearance",
  "colour": "color",
  "odour": "odor",
  "ph": "pH value",
  "boiling_point": "boiling point",
  "melting_point": "melting point",
  "flashpoint": "flash point",
  "density": "density",
  "stability": "stability info",
  "conditions_to_avoid": "conditions to avoid",
  "incompatible_materials": "incompatible materials",
  "acute_toxicity": "acute toxicity info",
  "irritation": "irritation info",
  "ecological_toxicity": "ecological toxicity",
  "disposal_method": "disposal method",
  "un_number": "UN number or None",
  "risk_classification": "risk classification",
  "transport_info": "transport information",
  "regulatory_info": "regulatory information"
}

Return ONLY valid JSON, no markdown, no explanation.`;

  const message = await client.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 4096,
    messages: [{ role: 'user', content: prompt }]
  });
  let text = message.content[0].text.trim();
  text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  return JSON.parse(text);
}

function cell(text, opts = {}) {
  const { bold = false, shade = null, width = 9360, align = AlignmentType.LEFT } = opts;
  const border = { style: BorderStyle.SINGLE, size: 4, color: '000000' };
  const borders = { top: border, bottom: border, left: border, right: border };
  return new TableCell({
    borders,
    width: { size: width, type: WidthType.DXA },
    shading: shade ? { fill: shade, type: ShadingType.CLEAR } : undefined,
    margins: { top: 80, bottom: 80, left: 120, right: 120 },
    verticalAlign: VerticalAlign.TOP,
    children: [new Paragraph({
      alignment: align,
      children: [new TextRun({ text: String(text || 'N/A'), bold, font: 'Times New Roman', size: 24 })]
    })]
  });
}

function headerRow(text) {
  const border = { style: BorderStyle.SINGLE, size: 4, color: '000000' };
  const borders = { top: border, bottom: border, left: border, right: border };
  return new TableRow({
    children: [new TableCell({
      borders,
      width: { size: 9360, type: WidthType.DXA },
      shading: { fill: 'D9D9D9', type: ShadingType.CLEAR },
      margins: { top: 80, bottom: 80, left: 120, right: 120 },
      children: [new Paragraph({
        children: [new TextRun({ text, bold: true, font: 'Times New Roman', size: 24 })]
      })]
    })]
  });
}

function twoColRow(label, value) {
  const border = { style: BorderStyle.SINGLE, size: 4, color: '000000' };
  const borders = { top: border, bottom: border, left: border, right: border };
  return new TableRow({
    children: [
      new TableCell({
        borders,
        width: { size: 3000, type: WidthType.DXA },
        margins: { top: 80, bottom: 80, left: 120, right: 120 },
        children: [new Paragraph({ children: [new TextRun({ text: label, bold: true, font: 'Times New Roman', size: 24 })] })]
      }),
      new TableCell({
        borders,
        width: { size: 6360, type: WidthType.DXA },
        margins: { top: 80, bottom: 80, left: 120, right: 120 },
        children: [new Paragraph({ children: [new TextRun({ text: String(value || 'N/A'), font: 'Times New Roman', size: 24 })] })]
      })
    ]
  });
}

function para(text, opts = {}) {
  const { bold = false, size = 24, align = AlignmentType.LEFT } = opts;
  return new Paragraph({
    alignment: align,
    children: [new TextRun({ text: String(text || ''), bold, font: 'Times New Roman', size })]
  });
}

async function generateSDS(client, productInfo, prefilledData = null) {
  const d = prefilledData || await askClaude(client, productInfo);

  const border = { style: BorderStyle.SINGLE, size: 4, color: '000000' };
  const borders = { top: border, bottom: border, left: border, right: border };

  // Components table rows
  const compHeader = new TableRow({
    children: [
      cell('No.', { bold: true, width: 800, shade: 'D9D9D9' }),
      cell('Component', { bold: true, width: 4560, shade: 'D9D9D9' }),
      cell('Percentage by weight', { bold: true, width: 2000, shade: 'D9D9D9' }),
      cell('CAS#', { bold: true, width: 2000, shade: 'D9D9D9' })
    ]
  });

  const components = Array.isArray(d.components) ? d.components : [];
  const compRows = components.map(c => new TableRow({
    children: [
      cell(c.no, { width: 800 }),
      cell(c.component, { width: 4560 }),
      cell(c.percentage, { width: 2000 }),
      cell(c.cas, { width: 2000 })
    ]
  }));

  const doc = new Document({
    sections: [{
      properties: {
        page: {
          size: { width: 12240, height: 15840 },
          margin: { top: 720, right: 720, bottom: 720, left: 720 }
        }
      },
      children: [
        // Title
        para(d.product_name, { bold: true, size: 44, align: AlignmentType.CENTER }),
        para('Safety Data Sheet', { bold: true, size: 44, align: AlignmentType.CENTER }),
        para(`Issue Date: ${d.issue_date}`, { size: 24, align: AlignmentType.RIGHT }),
        para(''),

        // Section 1
        new Table({
          width: { size: 9360, type: WidthType.DXA },
          columnWidths: [9360],
          rows: [
            headerRow('1. Identification of the substance/mixture and of the company/undertaking'),
            new TableRow({ children: [new TableCell({
              borders,
              width: { size: 9360, type: WidthType.DXA },
              margins: { top: 80, bottom: 80, left: 120, right: 120 },
              children: [
                para('Product identifier：', { bold: true }),
                para(`Name of the item: ${d.product_name}`),
                para(`Name of Brand：${d.brand}`),
                para(''),
                para('Recommended use of the product and restrictions on use', { bold: true }),
                para('Relevant identified uses：Painting.'),
                para(''),
                para('Details of the supplier of the Safety Data Sheet', { bold: true }),
                para(`Name of the company：${d.company_name}`),
                para(`Address of the company：${d.company_address}`),
                para(`Telephone number：${d.telephone}`),
                para(''),
                para('Emergency phone number', { bold: true }),
                para(`Emergency phone number：${d.emergency_phone}`)
              ]
            })] })
          ]
        }),
        para(''),

        // Section 2
        new Table({
          width: { size: 9360, type: WidthType.DXA },
          columnWidths: [9360],
          rows: [
            headerRow('2. Hazards Identification'),
            new TableRow({ children: [new TableCell({
              borders,
              width: { size: 9360, type: WidthType.DXA },
              margins: { top: 80, bottom: 80, left: 120, right: 120 },
              children: [
                para(`Hazard classification according to 29 CFR 1910.1200: ${d.hazard_classification}`, { bold: true }),
                para(`Signal word: ${d.signal_word}`),
                para(`Hazard statements: ${d.hazard_statements}`),
                para(`Precautionary statements: ${d.precautionary_statements}`),
                para(`Response：${d.response}`),
                para(`Storage: ${d.storage}`),
                para(`Disposal: ${d.disposal}`)
              ]
            })] })
          ]
        }),
        para(''),

        // Section 3
        new Table({
          width: { size: 9360, type: WidthType.DXA },
          columnWidths: [9360],
          rows: [
            headerRow('3. Composition/information on ingredients'),
            new TableRow({ children: [new TableCell({
              borders,
              width: { size: 9360, type: WidthType.DXA },
              margins: { top: 80, bottom: 80, left: 120, right: 120 },
              children: [
                new Table({
                  width: { size: 9120, type: WidthType.DXA },
                  columnWidths: [800, 4560, 2000, 1760],
                  rows: [compHeader, ...compRows]
                })
              ]
            })] })
          ]
        }),
        para(''),

        // Section 4
        new Table({
          width: { size: 9360, type: WidthType.DXA },
          columnWidths: [9360],
          rows: [
            headerRow('4. First aid measures'),
            new TableRow({ children: [new TableCell({
              borders,
              width: { size: 9360, type: WidthType.DXA },
              margins: { top: 80, bottom: 80, left: 120, right: 120 },
              children: [
                para(`Skin contact: ${d.skin_contact}`),
                para(`Eyes contact: ${d.eyes_contact}`),
                para(`Inhalation: ${d.inhalation}`),
                para(`Ingestion: ${d.ingestion}`)
              ]
            })] })
          ]
        }),
        para(''),

        // Section 5
        new Table({
          width: { size: 9360, type: WidthType.DXA },
          columnWidths: [9360],
          rows: [
            headerRow('5. Firefighting measures'),
            new TableRow({ children: [new TableCell({
              borders,
              width: { size: 9360, type: WidthType.DXA },
              margins: { top: 80, bottom: 80, left: 120, right: 120 },
              children: [
                para(`Extinguishing agent: ${d.extinguishing_agent}`),
                para(`Special danger: ${d.special_danger}`),
                para(`Fire-fighting precautions and Protective measures: ${d.firefighting_precautions}`)
              ]
            })] })
          ]
        }),
        para(''),

        // Section 6
        new Table({
          width: { size: 9360, type: WidthType.DXA },
          columnWidths: [9360],
          rows: [
            headerRow('6. Accidental release measures'),
            new TableRow({ children: [new TableCell({
              borders,
              width: { size: 9360, type: WidthType.DXA },
              margins: { top: 80, bottom: 80, left: 120, right: 120 },
              children: [
                para(`Personal precautions: ${d.personal_precautions}`),
                para(`Environmental precautions: ${d.environmental_precautions}`),
                para(`Methods and materials for containment and cleaning up: ${d.cleanup_methods}`)
              ]
            })] })
          ]
        }),
        para(''),

        // Section 7
        new Table({
          width: { size: 9360, type: WidthType.DXA },
          columnWidths: [9360],
          rows: [
            headerRow('7. Handling and storage'),
            new TableRow({ children: [new TableCell({
              borders,
              width: { size: 9360, type: WidthType.DXA },
              margins: { top: 80, bottom: 80, left: 120, right: 120 },
              children: [
                para(`Handling: ${d.handling}`),
                para(`Storage: ${d.storage_conditions}`)
              ]
            })] })
          ]
        }),
        para(''),

        // Section 8
        new Table({
          width: { size: 9360, type: WidthType.DXA },
          columnWidths: [9360],
          rows: [
            headerRow('8. Exposure controls/personal protection'),
            new TableRow({ children: [new TableCell({
              borders,
              width: { size: 9360, type: WidthType.DXA },
              margins: { top: 80, bottom: 80, left: 120, right: 120 },
              children: [
                para(`Eye/face protection: ${d.eye_protection}`),
                para(`Skin protection: ${d.skin_protection}`),
                para(`Respiratory protection: ${d.respiratory_protection}`)
              ]
            })] })
          ]
        }),
        para(''),

        // Section 9
        new Table({
          width: { size: 9360, type: WidthType.DXA },
          columnWidths: [3000, 6360],
          rows: [
            new TableRow({ children: [new TableCell({
              borders, columnSpan: 2,
              width: { size: 9360, type: WidthType.DXA },
              shading: { fill: 'D9D9D9', type: ShadingType.CLEAR },
              margins: { top: 80, bottom: 80, left: 120, right: 120 },
              children: [para('9. Physical and chemical properties', { bold: true })]
            })] }),
            twoColRow('Appearance:', d.appearance),
            twoColRow('Colour:', d.colour),
            twoColRow('Odour:', d.odour),
            twoColRow('PH:', d.ph),
            twoColRow('Boiling point/range:', d.boiling_point),
            twoColRow('Melting point/range:', d.melting_point),
            twoColRow('Flashpoint:', d.flashpoint),
            twoColRow('Density:', d.density)
          ]
        }),
        para(''),

        // Section 10
        new Table({
          width: { size: 9360, type: WidthType.DXA },
          columnWidths: [9360],
          rows: [
            headerRow('10. Stability and reactivity'),
            new TableRow({ children: [new TableCell({
              borders,
              width: { size: 9360, type: WidthType.DXA },
              margins: { top: 80, bottom: 80, left: 120, right: 120 },
              children: [
                para(`Stability: ${d.stability}`),
                para(`Conditions to Avoid: ${d.conditions_to_avoid}`),
                para(`Incompatible materials: ${d.incompatible_materials}`)
              ]
            })] })
          ]
        }),
        para(''),

        // Section 11
        new Table({
          width: { size: 9360, type: WidthType.DXA },
          columnWidths: [9360],
          rows: [
            headerRow('11. Toxicological information'),
            new TableRow({ children: [new TableCell({
              borders,
              width: { size: 9360, type: WidthType.DXA },
              margins: { top: 80, bottom: 80, left: 120, right: 120 },
              children: [
                para(`Acute Toxicity: ${d.acute_toxicity}`),
                para(`Irritation: ${d.irritation}`)
              ]
            })] })
          ]
        }),
        para(''),

        // Section 12
        new Table({
          width: { size: 9360, type: WidthType.DXA },
          columnWidths: [9360],
          rows: [
            headerRow('12. Ecological information'),
            new TableRow({ children: [new TableCell({
              borders,
              width: { size: 9360, type: WidthType.DXA },
              margins: { top: 80, bottom: 80, left: 120, right: 120 },
              children: [para(`Ecological toxicity: ${d.ecological_toxicity}`)]
            })] })
          ]
        }),
        para(''),

        // Section 13
        new Table({
          width: { size: 9360, type: WidthType.DXA },
          columnWidths: [9360],
          rows: [
            headerRow('13. Disposal considerations'),
            new TableRow({ children: [new TableCell({
              borders,
              width: { size: 9360, type: WidthType.DXA },
              margins: { top: 80, bottom: 80, left: 120, right: 120 },
              children: [para(`Disposal method: ${d.disposal_method}`)]
            })] })
          ]
        }),
        para(''),

        // Section 14
        new Table({
          width: { size: 9360, type: WidthType.DXA },
          columnWidths: [9360],
          rows: [
            headerRow('14. Transport information'),
            new TableRow({ children: [new TableCell({
              borders,
              width: { size: 9360, type: WidthType.DXA },
              margins: { top: 80, bottom: 80, left: 120, right: 120 },
              children: [
                para(`UN number: ${d.un_number}`),
                para(`Risk classification: ${d.risk_classification}`),
                para(d.transport_info)
              ]
            })] })
          ]
        }),
        para(''),

        // Section 15
        new Table({
          width: { size: 9360, type: WidthType.DXA },
          columnWidths: [9360],
          rows: [
            headerRow('15. Regulatory information'),
            new TableRow({ children: [new TableCell({
              borders,
              width: { size: 9360, type: WidthType.DXA },
              margins: { top: 80, bottom: 80, left: 120, right: 120 },
              children: [para(d.regulatory_info)]
            })] })
          ]
        }),
        para(''),

        // Section 16
        new Table({
          width: { size: 9360, type: WidthType.DXA },
          columnWidths: [9360],
          rows: [
            headerRow('16. Other information'),
            new TableRow({ children: [new TableCell({
              borders,
              width: { size: 9360, type: WidthType.DXA },
              margins: { top: 80, bottom: 80, left: 120, right: 120 },
              children: [
                para('References: Quality department.'),
                para('Disclaimer: The information in this Safety Data Sheet (SDS) was obtained from sources which we believe are reliable; however, the information is provided without any representation of warranty, expressed or implied, regarding the accuracy or correctness.')
              ]
            })] })
          ]
        })
      ]
    }]
  });

  return await Packer.toBuffer(doc);
}

module.exports = { generateSDS, askClaude };
