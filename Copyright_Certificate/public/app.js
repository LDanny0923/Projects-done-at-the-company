const PDF_TEXT_URL = `${location.origin}/pdfjs/pdf.mjs`;
const PDF_WORKER_URL = `${location.origin}/pdfjs/pdf.worker.mjs`;
const DEFAULT_OCR_LANG = "chi_sim+eng";
const DEFAULT_PDF_OCR_PAGES = 10;
const DEFAULT_PDF_RENDER_SCALE = 4.0;
const MAX_PDF_RENDER_EDGE = 4800;
const SUPPORTED_EXTENSIONS = new Set([
  ".pdf",
  ".png",
  ".jpg",
  ".jpeg",
  ".bmp",
  ".tif",
  ".tiff",
  ".webp",
]);

// OCR 常见错误字符映射（用于登记号纠正）
const OCR_CORRECTION_MAP = {
  "崇": "皖",
  "宗": "皖",
  "崧": "皖",
  "崑": "皖",
  "崙": "皖",
  "崔": "皖",
};

const AUTHOR_LABELS = ["作者", "作者姓名", "作 者", "作者信息", "作者/著作权人", "发明人", "发 明 人"];
const COPYRIGHT_LABELS = [
  "著作权人",
  "著作權人",
  "著作权归属人",
  "权利人",
  "版权所有人",
  "著 作 权 人",
  "著作 权人",
  "著作权 人",
  "着作权人",
  "作者/著作权人",
  "专利权人",
  "专 利 权 人",
];
const STOP_LABELS = [
  "作者",
  "作者姓名",
  "著作权人",
  "著作權人",
  "权利人",
  "登记号",
  "登记编号",
  "证书号",
  "作品名称",
  "作品名称及类别",
  "作品类别",
  "国籍",
  "民族",
  "身份证",
  "证件号码",
  "创作完成日期",
  "首次发表日期",
  "登记日期",
  "发证日期",
  "专利权人",
  "专利号",
  "发明名称",
  "授权公告号",
];

const dom = {
  folderInput: document.querySelector("#folderInput"),
  fileInput: document.querySelector("#fileInput"),
  zipInput: document.querySelector("#zipInput"),
  folderInput2: document.querySelector("#folderInput2"),
  fileInput2: document.querySelector("#fileInput2"),
  zipInput2: document.querySelector("#zipInput2"),
  viewLanding: document.querySelector("#viewLanding"),
  viewWorkspace: document.querySelector("#viewWorkspace"),
  enableOcrInput: document.querySelector("#enableOcrInput"),
  preferFilenameInput: document.querySelector("#preferFilenameInput"),
  pdfOcrPagesInput: document.querySelector("#pdfOcrPagesInput"),
  startButton: document.querySelector("#startButton"),
  stopButton: document.querySelector("#stopButton"),
  exportButton: document.querySelector("#exportButton"),
  clearButton: document.querySelector("#clearButton"),
  totalCountText: document.querySelector("#totalCountText"),
  processedCountText: document.querySelector("#processedCountText"),
  successCountText: document.querySelector("#successCountText"),
  errorCountText: document.querySelector("#errorCountText"),
  summaryText: document.querySelector("#summaryText"),
  progressFill: document.querySelector("#progressFill"),
  logBox: document.querySelector("#logBox"),
  resultsBody: document.querySelector("#resultsBody"),
  runStateText: document.querySelector("#runStateText"),
  currentFileText: document.querySelector("#currentFileText"),
};

const state = {
  files: [],
  results: [],
  processedFiles: 0,
  successFiles: 0,
  errorFiles: 0,
  nextResultId: 1,
  running: false,
  stopRequested: false,
  worker: null,
  workerLang: "",
  pdfjsLib: null,
  registrationResultIndex: new Map(),
  folderResultIndex: new Map(),
  nameFrequency: new Map(),
  holderFrequency: new Map(),
  directoryFileCounts: new Map(),
  seenRegistrationNumbers: new Set(),
};

function getRelativeName(file) {
  return file.webkitRelativePath || file.name;
}

function getExtension(fileName) {
  const normalized = fileName.toLowerCase();
  const dotIndex = normalized.lastIndexOf(".");
  return dotIndex >= 0 ? normalized.slice(dotIndex) : "";
}

function stripExtension(fileName) {
  const dotIndex = fileName.lastIndexOf(".");
  return dotIndex >= 0 ? fileName.slice(0, dotIndex) : fileName;
}

function getDirectoryPath(fileName) {
  const normalized = String(fileName || "").replace(/\\/g, "/");
  const slashIndex = normalized.lastIndexOf("/");
  return slashIndex >= 0 ? normalized.slice(0, slashIndex) : "";
}

function log(message) {
  const timestamp = new Date().toLocaleTimeString("zh-CN", { hour12: false });
  const line = `[${timestamp}] ${message}`;
  dom.logBox.textContent = dom.logBox.textContent
    ? `${dom.logBox.textContent}\n${line}`
    : line;
  dom.logBox.scrollTop = dom.logBox.scrollHeight;
}

function resetLog() {
  dom.logBox.textContent = "";
}

function normalizeFullWidth(value) {
  return (value || "")
    .replace(/\u3000/g, " ")
    .replace(/[\uFF01-\uFF5E]/g, (char) =>
      String.fromCharCode(char.charCodeAt(0) - 0xfee0)
    );
}

function compactText(value) {
  return normalizeFullWidth(value)
    .replace(/\r/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function normalizeMultilineText(value) {
  return compactText(value)
    .replace(/[：﹕]/g, ":")
    .replace(/[（【〔［]/g, "(")
    .replace(/[）】〕］]/g, ")")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[、]/g, ",")
    .replace(/[—–－]/g, "-")
    .replace(/\u00A0/g, " ");
}

function compactLine(value) {
  return normalizeMultilineText(value).replace(/\s+/g, "");
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function sanitizeCandidate(value) {
  if (!value) {
    return "";
  }

  return value
    .replace(/^[：:;；,.，。/\\\-\s]+/, "")
    .replace(/[;；,，。.\s]+$/g, "")
    .replace(/^[""”’’’]+|[""”’’’]+$/g, "")
    .replace(/\s*\d{17}[\dXx]\s*$/, "")   // 剥离尾部18位身份证号
    .replace(/\s*\d{15}\s*$/, "")          // 剥离尾部15位身份证号
    .trim();
}

function normalizeChineseSpacing(value) {
  return value
    .replace(/([\u4e00-\u9fa5])\s+(?=[\u4e00-\u9fa5])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function truncateAtKnownLabels(value) {
  const compactValue = compactLine(value);
  let endIndex = value.length;

  for (const label of STOP_LABELS) {
    const compactLabel = compactLine(label);
    const hitIndex = compactValue.indexOf(compactLabel);
    if (hitIndex <= 0) {
      continue;
    }

    const rawIndex = approximateRawIndex(value, hitIndex);
    if (rawIndex > 0 && rawIndex < endIndex) {
      endIndex = rawIndex;
    }
  }

  // 截断"著作权人"的 OCR 误识别变体（单字符替换导致不在 STOP_LABELS 中）
  // 覆盖常见替换：著→着/获/菊，作→作/昨/你，权→权/杈/介，人→人/入
  const copyrightLabelVariants = /[著着获菊][作昨你][权杈介][人入]/;
  const variantMatch = copyrightLabelVariants.exec(compactValue);
  if (variantMatch && variantMatch.index > 0) {
    const rawIndex = approximateRawIndex(value, variantMatch.index);
    if (rawIndex > 0 && rawIndex < endIndex) {
      endIndex = rawIndex;
    }
  }

  return value.slice(0, endIndex);
}

function approximateRawIndex(rawText, compactIndex) {
  let compactCounter = 0;
  for (let index = 0; index < rawText.length; index += 1) {
    if (/\s/.test(rawText[index])) {
      continue;
    }
    if (compactCounter === compactIndex) {
      return index;
    }
    compactCounter += 1;
  }
  return rawText.length;
}

function removeLeadingLabelNoise(value, labels) {
  let result = value;
  for (const label of labels) {
    const pattern = new RegExp(`^${Array.from(label.replace(/\s+/g, ""))
      .map((char) => escapeRegex(char))
      .join("\\s*")}\\s*[:：]?`, "i");
    result = result.replace(pattern, "");
  }
  return result.replace(/^(姓名|名称)\s*[:：]?/i, "");
}

function isGarbageText(value) {
  if (!value || value.length < 3) {
    return false;
  }

  // 检测过多的特殊字符（括号、方括号、星号、百分号等）
  const specialChars = (value.match(/[\[\](){}*#%@$&]/g) || []).length;
  if (specialChars >= 3) {
    return true;
  }

  // 检测混乱的字符组合：大写字母+数字+特殊符号混杂
  if (/[A-Z]{3,}.*\d{3,}.*[\[\]()]/i.test(value)) {
    return true;
  }

  // 检测连续的无意义字符组合
  if (/[a-z]{8,}/i.test(value) && !/^[a-z\s]+$/i.test(value)) {
    return true;
  }

  // 检测过多数字（超过30%）
  const digitCount = (value.match(/\d/g) || []).length;
  if (digitCount > 0 && digitCount / value.length > 0.3) {
    return true;
  }

  // 检测特定的乱码模式
  if (/THAIE|SHALE|dekkrkk|342421/i.test(value)) {
    return true;
  }

  return false;
}

function cleanupNameCandidate(value, labels) {
  const cleaned = stripTrailingNameNoise(extractPrimaryNameValue(
    normalizeChineseSpacing(
      sanitizeCandidate(trimNameNoise(truncateAtKnownLabels(removeLeadingLabelNoise(value, labels))))
    )
  ));

  if (!cleaned) {
    return "";
  }

  if (/^(无|暂无|未填写|未知)$/i.test(cleaned)) {
    return "";
  }

  // 拒绝乱码
  if (isGarbageText(cleaned)) {
    return "";
  }

  return cleaned.length > 80 ? cleaned.slice(0, 80) : cleaned;
}

function isShortChineseName(value) {
  return /^[\u4e00-\u9fa5·•]{2,4}$/.test(value || "");
}

function getNameDistance(left, right) {
  if (!left || !right || left.length !== right.length) {
    return Number.POSITIVE_INFINITY;
  }

  let distance = 0;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) {
      distance += 1;
    }
  }
  return distance;
}

function normalizeNameWithHistory(value) {
  if (!isShortChineseName(value)) {
    return value;
  }

  let bestName = value;
  let bestCount = state.nameFrequency.get(value) || 0;

  for (const [candidate, count] of state.nameFrequency.entries()) {
    if (!isShortChineseName(candidate)) {
      continue;
    }

    const distance = getNameDistance(value, candidate);
    if (distance > 1) {
      continue;
    }

    if (count > bestCount && count >= 2) {
      bestName = candidate;
      bestCount = count;
    }
  }

  return bestName;
}

function reconcilePersonNames(author, copyrightHolder) {
  let normalizedAuthor = normalizeNameWithHistory(author);
  let normalizedHolder = normalizeNameWithHistory(copyrightHolder);
  const authorCount = state.nameFrequency.get(normalizedAuthor) || 0;
  const holderCount = state.nameFrequency.get(normalizedHolder) || 0;

  // 如果作者有值但著作权人为空，且作者是个人姓名，则著作权人默认为作者
  if (normalizedAuthor && !normalizedHolder && isShortChineseName(normalizedAuthor)) {
    normalizedHolder = normalizedAuthor;
  }

  // 如果著作权人有值但作者为空，则作者默认为著作权人（软件/发明专利等无独立作者字段的证书）
  if (normalizedHolder && !normalizedAuthor) {
    normalizedAuthor = normalizedHolder;
  }

  if (
    isShortChineseName(normalizedAuthor) &&
    isShortChineseName(normalizedHolder) &&
    normalizedAuthor.length === normalizedHolder.length &&
    normalizedAuthor.slice(0, 2) === normalizedHolder.slice(0, 2) &&
    getNameDistance(normalizedAuthor, normalizedHolder) === 1
  ) {
    normalizedHolder = normalizedAuthor;
  }

  if (
    isShortChineseName(normalizedAuthor) &&
    isShortChineseName(normalizedHolder) &&
    normalizedAuthor.startsWith(normalizedHolder) &&
    normalizedAuthor.length === normalizedHolder.length + 1
  ) {
    normalizedAuthor = normalizedHolder;
  }

  if (
    isShortChineseName(normalizedHolder) &&
    isShortChineseName(normalizedAuthor) &&
    normalizedHolder.startsWith(normalizedAuthor) &&
    normalizedHolder.length === normalizedAuthor.length + 1
  ) {
    normalizedHolder = normalizedAuthor;
  }

  if (
    isShortChineseName(normalizedAuthor) &&
    isShortChineseName(normalizedHolder) &&
    normalizedAuthor.length === normalizedHolder.length &&
    getNameDistance(normalizedAuthor, normalizedHolder) <= 2 &&
    authorCount >= 2 &&
    holderCount === 0
  ) {
    normalizedHolder = normalizedAuthor;
  }

  if (
    isShortChineseName(normalizedHolder) &&
    isShortChineseName(normalizedAuthor) &&
    normalizedAuthor.length === normalizedHolder.length &&
    getNameDistance(normalizedAuthor, normalizedHolder) <= 2 &&
    holderCount >= 2 &&
    authorCount === 0
  ) {
    normalizedAuthor = normalizedHolder;
  }

  return {
    author: normalizedAuthor,
    copyrightHolder: normalizedHolder,
  };
}

function normalizeHolderWithHistory(value) {
  if (!value || value.length < 4) {
    return value;
  }

  let bestValue = value;
  let bestCount = state.holderFrequency.get(value) || 0;

  for (const [candidate, count] of state.holderFrequency.entries()) {
    if (candidate.length !== value.length || count < 2) {
      continue;
    }
    if (!candidate.endsWith("有限公司") || !value.endsWith("有限公司")) {
      continue;
    }
    if (getNameDistance(candidate, value) > 1) {
      continue;
    }
    if (count > bestCount) {
      bestValue = candidate;
      bestCount = count;
    }
  }

  return bestValue;
}

function rememberResultNames(result) {
  for (const value of [result.author, result.copyrightHolder]) {
    if (!isShortChineseName(value)) {
      if (typeof value === "string" && value.endsWith("有限公司")) {
        state.holderFrequency.set(value, (state.holderFrequency.get(value) || 0) + 1);
      }
      continue;
    }
    state.nameFrequency.set(value, (state.nameFrequency.get(value) || 0) + 1);
  }
}

function stripTrailingNameNoise(value) {
  if (!value) {
    return "";
  }

  let normalized = value.trim();
  if (
    /^[\u4e00-\u9fa5·•]{2,12}[上下左右中东西南北甲乙丙丁戊己庚辛壬癸四]$/.test(normalized)
  ) {
    normalized = normalized.slice(0, -1);
  }

  return normalized.trim();
}

function extractPrimaryNameValue(value) {
  if (!value) {
    return "";
  }

  let normalized = value
    .replace(/\s*([/|｜;；])\s*/g, "$1")
    .replace(/\s*([,:：])\s*/g, "$1")
    .trim();

  const hardStops = [
    /\s+[A-Z][A-Z0-9._-]{1,}[:：]/,
    /[;；|｜](?![\u4e00-\u9fa5·•])/,
    /(?:登记号|登记编号|登记日期|发证日期|作品名称|作品类别|证书号|国籍|民族|身份证|身份证号|住址|地址|电话|手机号|专利号|授权公告号)/i,
    /\s+\d{17}[\dXx]/,   // 身份证号（18位）直接跟在名字后
    /\s+\d{15}(?!\d)/,   // 身份证号（15位旧版）
  ];

  let endIndex = normalized.length;
  for (const pattern of hardStops) {
    const match = pattern.exec(normalized);
    if (match && match.index > 0) {
      endIndex = Math.min(endIndex, match.index);
    }
  }
  normalized = normalized.slice(0, endIndex).trim();

  if (/^[A-Za-z][A-Za-z\s.'-]{1,60}$/.test(normalized)) {
    return normalized.replace(/\s{2,}/g, " ").trim();
  }

  if (/[\u4e00-\u9fa5]/.test(normalized)) {
    normalized = normalized.replace(/\s+(?=[A-Za-z0-9])/g, " ");

    const chineseLead = normalized.match(
      /^[\u4e00-\u9fa5]{2,40}(?:[·•][\u4e00-\u9fa5]{1,20})*(?:[、/;；][\u4e00-\u9fa5]{2,40}(?:[·•][\u4e00-\u9fa5]{1,20})*)*/
    );
    if (chineseLead) {
      return chineseLead[0];
    }

    const firstSegment = normalized.split(/\s+/)[0];
    if (/^[\u4e00-\u9fa5]{2,40}(?:[·•][\u4e00-\u9fa5]{1,20})*$/.test(firstSegment)) {
      return firstSegment;
    }
  }

  return normalized
    .replace(/[,:：;；|｜]+$/g, "")
    .trim();
}

function trimNameNoise(value) {
  const patterns = [
    /\s+(?:登记号|登记编号|登记日期|发证日期|作品名称|作品类别|证书号|国籍|民族|身份证|身份证号|住址|地址|电话|手机号)/i,
    /\s+[A-Z]{2,}[:：]/,
    /\s+\d{4}[年\-\/]/,
    /\s+\d{17}[\dXx]/,   // 身份证号（18位）
    /\s+\d{15}(?!\d)/,   // 身份证号（15位旧版）
  ];

  let endIndex = value.length;
  for (const pattern of patterns) {
    const match = pattern.exec(value);
    if (match && match.index > 0) {
      endIndex = Math.min(endIndex, match.index);
    }
  }

  return value.slice(0, endIndex).trim();
}

function scoreNameCandidate(value) {
  let score = 0;
  const chineseCount = (value.match(/[\u4e00-\u9fa5]/g) || []).length;
  const latinCount = (value.match(/[A-Za-z]/g) || []).length;
  const digitCount = (value.match(/\d/g) || []).length;
  const separatorCount = (value.match(/[:：;；|]/g) || []).length;
  const specialCharCount = (value.match(/[\[\](){}*#%@$&]/g) || []).length;

  score += chineseCount * 3 + Math.min(latinCount, 8);
  score -= digitCount * 4;
  score -= separatorCount * 10;
  score -= specialCharCount * 15;

  if (value.length >= 2 && value.length <= 40) {
    score += 12;
  } else {
    score -= Math.abs(value.length - 16);
  }

  if (/(登记号|登记编号|登记日期|发证日期|作品名称|作品类别|证书号|国籍|民族|身份证|住址|地址|电话)/i.test(value)) {
    score -= 30;
  }

  // 严厉惩罚乱码特征
  if (isGarbageText(value)) {
    score -= 1000;
  }

  return score;
}

function isNameContinuationLine(compactText) {
  if (!compactText) return false;
  // 必须是纯中文姓名（分号分隔），允许以分号开头（如证书中第二行 ";何梓行;华鑫;武汉纺织大学"）
  if (!/^[;；]?[\u4e00-\u9fa5]{2,}(?:[;；][\u4e00-\u9fa5]{2,})*$/.test(compactText)) return false;
  // 不能以已知字段标签开头
  const allLabels = [...AUTHOR_LABELS, ...COPYRIGHT_LABELS, ...STOP_LABELS];
  for (const label of allLabels) {
    if (compactText.startsWith(compactLine(label))) return false;
  }
  return true;
}

function findLabeledValue(lines, labels) {
  const compactLabels = labels.map((label) => compactLine(label));
  let bestCandidate = "";
  let bestScore = Number.NEGATIVE_INFINITY;

  for (let index = 0; index < lines.length; index += 1) {
    const rawLine = normalizeMultilineText(lines[index]);
    const compactCurrent = compactLine(rawLine);

    for (let labelIndex = 0; labelIndex < compactLabels.length; labelIndex += 1) {
      const compactLabel = compactLabels[labelIndex];
      const hitIndex = compactCurrent.indexOf(compactLabel);
      if (hitIndex === -1) {
        continue;
      }

      // 要求标签后紧跟分隔符（冒号/空格/行尾），避免匹配正文句子中偶然出现的标签词
      // 例如：「专利权人变更等法律信息…」中的「专利权人」不应被识别为字段标签
      const charAfterLabel = compactCurrent[hitIndex + compactLabel.length];
      if (charAfterLabel && /[\u4e00-\u9fa5]/.test(charAfterLabel)) {
        continue;
      }

      const rawStartIndex = approximateRawIndex(rawLine, hitIndex + compactLabel.length);
      const fragments = [rawLine.slice(rawStartIndex)];

      if (!sanitizeCandidate(fragments[0])) {
        const nextLines = lines.slice(index + 1, index + 3).map((line) => normalizeMultilineText(line));
        fragments.push(...nextLines);
      } else {
        // 只有当标签行值本身已是分号分隔的多人列表时，才检查续行
        // 避免把日期、水印等单行文字误判为续行（如"四日"被接在"胡朝兰上"后面）
        if (/[;；]/.test(fragments[0])) {
          for (let k = index + 1; k <= index + 2 && k < lines.length; k++) {
            const nextLine = normalizeMultilineText(lines[k]);
            if (isNameContinuationLine(compactLine(nextLine))) {
              // 续行可能本身以分号开头（如 ";何梓行;华鑫;武汉纺织大学"），先去掉头部分号再拼接
              const trimmedLine = nextLine.replace(/^[;；\s]+/, "");
              fragments.push(";" + trimmedLine);
            } else {
              break;
            }
          }
        }
      }

      const candidate = cleanupNameCandidate(fragments.join(" "), labels);
      if (candidate) {
        const score = scoreNameCandidate(candidate);
        if (score > bestScore) {
          bestCandidate = candidate;
          bestScore = score;
        }
      }
    }
  }

  // 如果没有找到，尝试模糊匹配（针对OCR错误）
  if (!bestCandidate) {
    for (let index = 0; index < lines.length; index += 1) {
      const rawLine = normalizeMultilineText(lines[index]);
      const compactCurrent = compactLine(rawLine);

      // 模糊匹配"作者"（可能被识别为"作音"、"作看"等）
      if (labels.includes("作者") || labels.includes("作者姓名")) {
        if (/作[者音看昔]/i.test(compactCurrent)) {
          const match = rawLine.match(/作[者音看昔]\s*[:：]?\s*(.+)/i);
          if (match) {
            const candidate = cleanupNameCandidate(match[1], labels);
            if (candidate) {
              const score = scoreNameCandidate(candidate);
              if (score > bestScore) {
                bestCandidate = candidate;
                bestScore = score;
              }
            }
          }
        }
      }

      // 模糊匹配"著作权人"（可能被识别为"着作权人"、"著作杈人"等）
      if (labels.includes("著作权人") || labels.includes("著作權人")) {
        if (/[著着][作昨][权杈權][人入]/i.test(compactCurrent)) {
          const match = rawLine.match(/[著着][作昨][权杈權][人入]\s*[:：]?\s*(.+)/i);
          if (match) {
            const candidate = cleanupNameCandidate(match[1], labels);
            if (candidate) {
              const score = scoreNameCandidate(candidate);
              if (score > bestScore) {
                bestCandidate = candidate;
                bestScore = score;
              }
            }
          }
        }
      }
    }
  }

  return bestCandidate;
}

function normalizeRegistrationCandidate(value) {
  let processed = sanitizeCandidate(
    truncateAtKnownLabels(compactLine(value))
      .replace(/[（）]/g, (char) => (char === "（" ? "(" : ")"))
      .replace(/[—–－_]/g, "-")
      .replace(/。/g, "")
      .toUpperCase()
  );

  // 修正 OCR 常见错误字符（仅针对登记号）
  for (const [wrong, right] of Object.entries(OCR_CORRECTION_MAP)) {
    processed = processed.replaceAll(wrong, right);
  }

  return stripRegistrationNoise(processed);
}

function stripRegistrationNoise(value) {
  if (!value) {
    return "";
  }

  let normalized = value
    .replace(/[（）]/g, (char) => (char === "（" ? "(" : ")"))
    .replace(/[—–－_]/g, "-")
    .replace(/\s+/g, "")
    .toUpperCase();

  // 软件著作权登记号格式：20XXSR\d+，截断后面多余的汉字（如"根据"）
  const swMatch = normalized.match(/^(20\d{2}SR\d+)/);
  if (swMatch?.[1]) {
    return swMatch[1];
  }

  // 修正常见的OCR错误：BEEFE、BEEF、BEE、BEFE 等都是"黔作登字"的误识别
  normalized = normalized
    .replace(/^[吟岑]\s*作登字/u, "黔作登字")
    .replace(/^BEEFE?-(?=\d{4}-[A-Z]-\d{5,})/u, "黔作登字-")
    .replace(/^BEEF-(?=\d{4}-[A-Z]-\d{5,})/u, "黔作登字-")
    .replace(/^BEE-(?=\d{4}-[A-Z]-\d{5,})/u, "黔作登字-")
    .replace(/^BEFE-(?=\d{4}-[A-Z]-\d{5,})/u, "黔作登字-")
    .replace(/^BEF-(?=\d{4}-[A-Z]-\d{5,})/u, "黔作登字-")
    .replace(/^([^\u4e00-\u9fa5]{1,20})([\u4e00-\u9fa5]{1,4}作登字-\d{4}-[A-Z]-\d{5,})$/u, "$2");

  const keywordIndex = normalized.indexOf("作登字");
  if (keywordIndex > 0) {
    const startIndex = Math.max(0, keywordIndex - 4);
    const candidate = normalized.slice(startIndex);
    const leadingMatch = candidate.match(/[\u4e00-\u9fa5]{1,4}作登字(?:-\d{4}|\(\d{4}\))-[A-Z]-\d{5,}/u);
    if (leadingMatch?.[0]) {
      normalized = leadingMatch[0];
    }
  }

  const provinceMatch = normalized.match(
    /([京津沪渝冀豫云辽黑湘皖鲁新苏浙赣鄂桂甘晋蒙陕吉闽贵粤青藏川宁琼黔]作登字(?:-\d{4}|\(\d{4}\))-[A-Z]-\d{5,})/u
  );
  if (provinceMatch?.[1]) {
    normalized = provinceMatch[1];
  }

  const canonicalPatterns = [
    /([A-Z\u4E00-\u9FA5]{1,8}作登字(?:-\d{4}|\(\d{4}\))-[A-Z]-\d{5,})/,
    /([A-Z\u4E00-\u9FA5]{1,8}作登字(?:-\d{4}|\(\d{4}\))[A-Z]-\d{5,})/,
    /([A-Z\u4E00-\u9FA5]{1,8}作登字-[A-Z]-\d{5,})/,
  ];

  for (const pattern of canonicalPatterns) {
    const match = normalized.match(pattern);
    if (match?.[1]) {
      normalized = match[1];
      break;
    }
  }

  if (!normalized.includes("作登字")) {
    const truncated = normalized.match(/(.+?[A-Z]-\d{5,})/);
    if (truncated?.[1]) {
      normalized = truncated[1];
    }
  }

  normalized = normalized.replace(/[上下左右中东西南北甲乙丙丁戊己庚辛壬癸四页]+$/g, "");

  // 修正登记号长度：标准格式应该是20个字符（如：皖作登字-2021-F-00163913）
  // 如果是21个字符且符合格式，截断最后一个数字
  const standardMatch = normalized.match(/^([\u4e00-\u9fa5]{1,4}作登字-\d{4}-[A-Z]-)(\d{8})(\d)$/);
  if (standardMatch && normalized.length === 21) {
    normalized = standardMatch[1] + standardMatch[2];
  }

  return normalized;
}

function matchRegistrationNumber(value) {
  const normalizedText = normalizeMultilineText(value);
  const compactValue = compactLine(normalizedText).toUpperCase();

  // 专利号优先：ZL XXXX X XXXXXXX.X（发明/实用新型/外观设计专利证书）
  // 必须放在最前面，避免被「证书号」等通用模式误匹配
  const patentMatch = compactValue.match(/(ZL\d{11,12}\.[\dX])/i);
  if (patentMatch?.[1]) {
    const raw = patentMatch[1].toUpperCase();
    const m12 = raw.match(/^ZL(\d{4})(\d)(\d{7})(\.[\dX])$/i);
    const m11 = raw.match(/^ZL(\d{4})(\d)(\d{6})(\.[\dX])$/i);
    if (m12) return `ZL ${m12[1]} ${m12[2]} ${m12[3]}${m12[4]}`;
    if (m11) return `ZL ${m11[1]} ${m11[2]} ${m11[3]}${m11[4]}`;
    return raw;
  }

  const patterns = [
    // 优先匹配"登记号"（排除"证书号"，避免右上角证书号被先匹配）
    /(?:登记号|登记编号|登记号码|作品登记号|软著登记号)[:：]?([A-Z0-9()\u4E00-\u9FA5-]{8,})/,
    /([A-Z\u4E00-\u9FA5]{0,8}作登字-\d{4}-[A-Z]-\d{4,})/,
    /([A-Z\u4E00-\u9FA5]{0,8}作登字\(\d{4}\)-[A-Z]-\d{4,})/,
    /([A-Z\u4E00-\u9FA5]{0,8}作登字(?:-\d{4}|\(\d{4}\))?-?[A-Z]-\d{4,})/,
    // "证书号"作为兜底（低优先级）
    /(?:证书号)[:：]?([A-Z0-9()\u4E00-\u9FA5-]{8,})/,
  ];

  for (const pattern of patterns) {
    const match = compactValue.match(pattern);
    if (match?.[1]) {
      return normalizeRegistrationCandidate(match[1]);
    }
  }

  const loosePatterns = [
    /([A-Z\u4E00-\u9FA5]{0,8}作登字[-(（]?\d{4}[)）-]?[A-Z]-?\d{4,})/,
    // 兜底：OCR 把登记编号标签误读为 BIERS 等，后跟 XXXX-YYYYXNNNNNNN 格式
    /(?:BIERS|RIFBT|BIER)[:：]\s*([A-Z]{2,8}-\d{4}[A-Z]\d{7,})/i,
  ];

  for (const pattern of loosePatterns) {
    const match = compactValue.match(pattern);
    if (match?.[1]) {
      return normalizeRegistrationCandidate(match[1]);
    }
  }

  return "";
}

function countFoundFields(fields) {
  return [fields.author, fields.copyrightHolder, fields.registrationNumber].filter(Boolean).length;
}

function choosePreferredRegistrationNumber(textRegistration, fileRegistration) {
  if (fileRegistration) {
    return fileRegistration;
  }
  return textRegistration;
}

function extractFields(text, fileName, preferFilename) {
  const normalized = normalizeMultilineText(text);
  const lines = normalized
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  let authorCandidate = findLabeledValue(lines, AUTHOR_LABELS);
  let copyrightHolderCandidate = findLabeledValue(lines, COPYRIGHT_LABELS);

  // 如果找到"作者/著作权人"标签，两者使用相同的值
  const combinedLabel = lines.find(line => /作者\s*[/／]\s*著作权人/i.test(line));
  if (combinedLabel && !authorCandidate && !copyrightHolderCandidate) {
    const match = combinedLabel.match(/作者\s*[/／]\s*著作权人\s*[:：]?\s*(.+)/i);
    if (match) {
      const name = cleanupNameCandidate(match[1], ["作者/著作权人"]);
      authorCandidate = name;
      copyrightHolderCandidate = name;
    }
  }

  // 无标签文字层兜底：处理PDF标签为图片、值为文本的情况
  // 作者和著作权人可能在同一行（pdfjs按y坐标合并）
  const authorIdRe = /([\u4e00-\u9fa5]{2,6})\([\d*]{6,18}[Xx]?\)/;
  const companyRe = /([\u4e00-\u9fa5][\u4e00-\u9fa5\w]{1,30}(?:有限公司|股份公司|集团公司|合伙企业|工作室|学校|研究院|研究所|协会))/;
  if (!authorCandidate) {
    for (const line of lines) {
      const m = line.match(authorIdRe);
      if (m) {
        authorCandidate = m[1];
        // 同行可能还有著作权人（去掉作者部分后继续找公司）
        if (!copyrightHolderCandidate) {
          const rest = line.replace(authorIdRe, " ").trim();
          const c = rest.match(companyRe);
          if (c) copyrightHolderCandidate = c[1];
        }
        break;
      }
    }
  }
  if (!copyrightHolderCandidate) {
    for (const line of lines) {
      if (line.match(authorIdRe)) continue; // 跳过作者行
      const c = line.match(companyRe);
      if (c) {
        copyrightHolderCandidate = c[1];
        break;
      }
    }
  }

  const reconciledNames = reconcilePersonNames(authorCandidate, copyrightHolderCandidate);
  let author = reconciledNames.author;
  let copyrightHolder = normalizeHolderWithHistory(reconciledNames.copyrightHolder);

  // 兜底：字段为空时从"由 XXX 申请"提取名字
  if (!author || !copyrightHolder) {
    for (const line of lines) {
      const m = line.match(/由\s*[^\u4e00-\u9fa5\w]*([\u4e00-\u9fa5]{2,6})\s*[,，]?\s*申请/)
              || line.match(/由\s*([\u4e00-\u9fa5]{2,6})\s*申请/);
      if (m) {
        if (!author) author = m[1];
        if (!copyrightHolder) copyrightHolder = m[1];
        break;
      }
    }
  }

  const textRegistration = matchRegistrationNumber(normalized);
  const fileRegistration = preferFilename
    ? matchRegistrationNumber(stripExtension(fileName))
    : "";
  let registrationNumber = choosePreferredRegistrationNumber(textRegistration, fileRegistration);

  // 修正 OCR 乱读的登记号格式：RIFBT-2022F00028162 → 皖作登字-2022-F-00028162
  if (registrationNumber && !registrationNumber.includes("作登字")) {
    // 补全缺失的横杠：XXXX-2022F00028162 → XXXX-2022-F-00028162
    registrationNumber = registrationNumber.replace(
      /^([A-Z\u4e00-\u9fa5]{1,8}-)(\d{4})([A-Z])(\d{7,})$/,
      "$1$2-$3-$4"
    );
    // 从文本中的版权中心名称推断省份
    const provinceMap = {
      "安徽": "皖", "北京": "京", "上海": "沪", "重庆": "渝",
      "广东": "粤", "浙江": "浙", "江苏": "苏", "湖北": "鄂",
      "湖南": "湘", "四川": "川", "贵州": "黔", "云南": "云",
      "福建": "闽", "山东": "鲁", "河南": "豫", "河北": "冀",
      "陕西": "陕", "山西": "晋", "辽宁": "辽", "吉林": "吉",
      "黑龙江": "黑", "江西": "赣", "广西": "桂", "海南": "琼",
      "甘肃": "甘", "青海": "青", "新疆": "新", "西藏": "藏",
      "内蒙古": "蒙", "宁夏": "宁", "天津": "津",
    };
    for (const [name, abbr] of Object.entries(provinceMap)) {
      if (normalized.includes(name)) {
        registrationNumber = registrationNumber.replace(
          /^[A-Z]{2,8}-/,
          `${abbr}作登字-`
        );
        break;
      }
    }
  }

  // 调试日志
  if (!author || !copyrightHolder || !registrationNumber) {
    console.log(`[调试] ${fileName}`);
    console.log(`  作者: ${author || '未找到'}`);
    console.log(`  著作权人: ${copyrightHolder || '未找到'}`);
    console.log(`  登记号: ${registrationNumber || '未找到'}`);
    console.log('  authorCandidate:', authorCandidate || '未找到');
    console.log('  copyrightHolderCandidate:', copyrightHolderCandidate || '未找到');
    console.log('  文本行数:', lines.length);
    console.log('  前20行文本:');
    lines.slice(0, 20).forEach((line, i) => {
      console.log(`    ${i + 1}: ${line}`);
    });
    if (lines.length > 20) {
      console.log(`    ... 还有 ${lines.length - 20} 行`);
    }
  }

  return {
    author,
    copyrightHolder,
    registrationNumber,
  };
}

function chooseBetterExtraction(currentBest, nextCandidate) {
  if (!currentBest) {
    return nextCandidate;
  }

  const currentCount = countFoundFields(currentBest.fields);
  const nextCount = countFoundFields(nextCandidate.fields);
  if (nextCount > currentCount) {
    return nextCandidate;
  }

  if (nextCount === currentCount && (nextCandidate.text?.length || 0) > (currentBest.text?.length || 0)) {
    return nextCandidate;
  }

  return currentBest;
}

function getPdfOcrPageLimit(totalPages) {
  const rawValue = Number(dom.pdfOcrPagesInput?.value || DEFAULT_PDF_OCR_PAGES);
  const safeValue = Number.isFinite(rawValue) ? Math.round(rawValue) : DEFAULT_PDF_OCR_PAGES;
  return Math.max(1, Math.min(totalPages, safeValue));
}

function buildPdfOcrPagePlan(totalPages, maxPages) {
  const target = Math.min(totalPages, maxPages);
  if (totalPages <= target) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }

  const pages = new Set([1, totalPages]);
  const step = (totalPages - 1) / Math.max(1, target - 1);

  for (let index = 0; index < target; index += 1) {
    const pageNumber = Math.min(totalPages, Math.max(1, Math.round(1 + step * index)));
    pages.add(pageNumber);
  }

  return Array.from(pages)
    .sort((left, right) => left - right)
    .slice(0, target);
}

function getRenderScale(page) {
  const viewport = page.getViewport({ scale: 1 });
  const scaledEdge = Math.max(viewport.width, viewport.height) * DEFAULT_PDF_RENDER_SCALE;
  if (scaledEdge <= MAX_PDF_RENDER_EDGE) {
    return DEFAULT_PDF_RENDER_SCALE;
  }
  return Math.max(1.8, MAX_PDF_RENDER_EDGE / Math.max(viewport.width, viewport.height));
}

async function ensurePdfJs() {
  if (state.pdfjsLib) {
    return state.pdfjsLib;
  }
  state.pdfjsLib = await import(PDF_TEXT_URL);
  state.pdfjsLib.GlobalWorkerOptions.workerSrc = PDF_WORKER_URL;
  return state.pdfjsLib;
}

async function ensureExcelJs() {
  if (window.ExcelJS) {
    return window.ExcelJS;
  }

  await new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "/exceljs.min.js";
    script.onload = resolve;
    script.onerror = () => reject(new Error("ExcelJS 加载失败"));
    document.head.appendChild(script);
  });

  if (!window.ExcelJS) {
    throw new Error("ExcelJS 未正确加载");
  }

  return window.ExcelJS;
}

function ensureJsZip() {
  if (window.JSZip) {
    return window.JSZip;
  }
  throw new Error("JSZip 未正确加载");
}

function getMimeTypeByExtension(extension) {
  switch (extension) {
    case ".pdf":
      return "application/pdf";
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".bmp":
      return "image/bmp";
    case ".tif":
    case ".tiff":
      return "image/tiff";
    case ".webp":
      return "image/webp";
    default:
      return "";
  }
}

async function loadFilesFromZip(zipFile) {
  const JSZip = ensureJsZip();
  const buffer = await zipFile.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer, {
    decodeFileName: function(bytes) {
      // 尝试使用 UTF-8 解码，如果失败则使用 GBK
      try {
        return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      } catch (e) {
        // 如果 UTF-8 解码失败，尝试 GBK（中文 Windows 常用编码）
        try {
          return new TextDecoder('gbk').decode(bytes);
        } catch (e2) {
          // 如果都失败，使用默认解码
          return new TextDecoder().decode(bytes);
        }
      }
    }
  });

  const entryNames = Object.keys(zip.files || {}).filter((name) => {
    const entry = zip.files[name];
    if (!entry || entry.dir) {
      return false;
    }
    const ext = getExtension(name);
    return SUPPORTED_EXTENSIONS.has(ext);
  });

  const files = [];
  for (const entryName of entryNames) {
    const ext = getExtension(entryName);
    const blob = await zip.files[entryName].async("blob");
    files.push(
      new File([blob], entryName, {
        type: getMimeTypeByExtension(ext),
        lastModified: Date.now(),
      })
    );
  }

  return files;
}

async function ensureWorker() {
  const lang = DEFAULT_OCR_LANG;
  if (state.worker && state.workerLang === lang) {
    return state.worker;
  }

  if (state.worker) {
    await state.worker.terminate();
  }

  log(`初始化 OCR 语言包: ${lang}`);
  state.worker = await Tesseract.createWorker(lang, 1, {
    workerPath: `${location.origin}/worker.min.js`,
    corePath: `${location.origin}/tesseract-core-simd-lstm.wasm.js`,
  });
  state.workerLang = lang;

  if (typeof state.worker.setParameters === "function") {
    await state.worker.setParameters({
      preserve_interword_spaces: "1",
      user_defined_dpi: "300",
      tessedit_pageseg_mode: "6",
    });
  }

  return state.worker;
}

async function terminateWorker() {
  if (!state.worker) {
    return;
  }
  await state.worker.terminate();
  state.worker = null;
  state.workerLang = "";
}

async function recognizeImage(source, fileLabel) {
  const worker = await ensureWorker();
  dom.runStateText.textContent = `OCR 中: ${fileLabel}`;
  // Canvas 直接传入 Tesseract 时走 ImageData 路径，与 File 路径行为有差异
  // 先转成 Blob（PNG），统一走 File-like 路径，OCR 效果更稳定
  let input = source;
  if (source instanceof HTMLCanvasElement) {
    input = await new Promise((resolve) => source.toBlob(resolve, "image/png"));
  }
  const result = await worker.recognize(input);
  return result?.data?.text || "";
}

function disposeCanvas(canvas) {
  if (!canvas) {
    return;
  }
  canvas.width = 1;
  canvas.height = 1;
}

async function renderPdfPageToCanvas(page) {
  const scale = getRenderScale(page);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));

  const context = canvas.getContext("2d", { alpha: false });
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: context, viewport }).promise;
  return canvas;
}

function preprocessCanvasForOcr(sourceCanvas) {
  const canvas = document.createElement("canvas");
  canvas.width = sourceCanvas.width;
  canvas.height = sourceCanvas.height;

  const context = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(sourceCanvas, 0, 0);

  const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = imageData;
  const grayValues = new Uint8ClampedArray(canvas.width * canvas.height);

  let min = 255;
  let max = 0;
  let sum = 0;

  for (let sourceIndex = 0, pixelIndex = 0; sourceIndex < data.length; sourceIndex += 4, pixelIndex += 1) {
    const gray = Math.round(
      data[sourceIndex] * 0.299 +
      data[sourceIndex + 1] * 0.587 +
      data[sourceIndex + 2] * 0.114
    );
    grayValues[pixelIndex] = gray;
    min = Math.min(min, gray);
    max = Math.max(max, gray);
    sum += gray;
  }

  const contrastSpan = Math.max(1, max - min);
  const mean = sum / grayValues.length;
  const threshold = Math.min(235, Math.max(150, mean * 0.94));

  for (let sourceIndex = 0, pixelIndex = 0; sourceIndex < data.length; sourceIndex += 4, pixelIndex += 1) {
    const stretched = ((grayValues[pixelIndex] - min) * 255) / contrastSpan;
    const boosted = Math.max(0, Math.min(255, (stretched - 128) * 1.35 + 128));
    const cleaned = boosted > threshold ? 255 : Math.round(boosted);

    data[sourceIndex] = cleaned;
    data[sourceIndex + 1] = cleaned;
    data[sourceIndex + 2] = cleaned;
    data[sourceIndex + 3] = 255;
  }

  context.putImageData(imageData, 0, 0);
  return canvas;
}

async function extractPdfTextLayer(page) {
  const textContent = await page.getTextContent();
  const fragments = textContent.items
    .map((item) => ({
      text: item.str || "",
      x: Number(item.transform?.[4] || 0),
      y: Number(item.transform?.[5] || 0),
      width: Number(item.width || 0),
      height: Math.abs(Number(item.height || item.transform?.[0] || 12)),
    }))
    .filter((item) => item.text.trim());

  if (!fragments.length) {
    return "";
  }

  fragments.sort((left, right) => {
    if (Math.abs(right.y - left.y) > 3) {
      return right.y - left.y;
    }
    return left.x - right.x;
  });

  const lines = [];
  for (const fragment of fragments) {
    const tolerance = Math.max(2.5, fragment.height * 0.35);
    const existingLine = lines.find((line) => Math.abs(line.y - fragment.y) <= tolerance);
    if (existingLine) {
      existingLine.items.push(fragment);
    } else {
      lines.push({ y: fragment.y, items: [fragment] });
    }
  }

  lines.sort((left, right) => right.y - left.y);

  return lines
    .map((line) =>
      line.items
        .sort((left, right) => left.x - right.x)
        .reduce((result, item, index, items) => {
          if (index === 0) {
            return item.text;
          }

          const previous = items[index - 1];
          const previousRight = previous.x + (previous.width || previous.text.length * previous.height * 0.5);
          const gap = item.x - previousRight;
          const separator = gap > Math.max(4, item.height * 0.22) ? " " : "";
          return `${result}${separator}${item.text}`;
        }, "")
        .trim()
    )
    .filter(Boolean)
    .join("\n");
}

async function extractTextFromPdf(file) {
  const pdfjsLib = await ensurePdfJs();
  const fileName = getRelativeName(file);
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
  const pdf = await loadingTask.promise;
  const preferFilename = dom.preferFilenameInput.checked;

  log(`PDF 载入完成: ${fileName}，共 ${pdf.numPages} 页`);

  const textChunks = [];
  let best = {
    text: "",
    fields: extractFields("", fileName, preferFilename),
    source: "PDF 未命中",
  };

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    if (state.stopRequested) {
      throw new Error("任务已停止");
    }

    dom.runStateText.textContent = `解析 PDF: ${fileName} 第 ${pageNumber} 页`;
    const page = await pdf.getPage(pageNumber);
    const textLayer = await extractPdfTextLayer(page);

    if (!textLayer) {
      continue;
    }

    textChunks.push(`[第${pageNumber}页 文本层]\n${textLayer}`);
    const currentText = textChunks.join("\n");
    const currentFields = extractFields(currentText, fileName, preferFilename);
    best = chooseBetterExtraction(best, {
      text: currentText,
      fields: currentFields,
      source: "PDF 文本层",
    });

    if (countFoundFields(currentFields) === 3) {
      log(`PDF 文本层已抽齐字段: ${fileName}`);
      return {
        text: currentText,
        source: "PDF 文本层",
      };
    }
  }

  const textFieldCount = countFoundFields(best.fields);
  if (!dom.enableOcrInput.checked) {
    return {
      text: best.text,
      source: best.text ? "PDF 文本层" : "PDF 无文本层",
    };
  }

  const maxPages = getPdfOcrPageLimit(pdf.numPages);
  const pagePlan = buildPdfOcrPagePlan(pdf.numPages, maxPages);
  const ocrChunks = [];

  if (textFieldCount > 0) {
    log(`PDF 文本层命中 ${textFieldCount}/3，开始补 OCR: ${fileName}`);
  } else {
    log(`PDF 文本层未命中字段，开始 OCR: ${fileName}`);
  }

  if (pdf.numPages > pagePlan.length) {
    log(`PDF OCR 只扫描 ${pagePlan.length}/${pdf.numPages} 页: ${fileName}`);
  }

  for (const pageNumber of pagePlan) {
    if (state.stopRequested) {
      throw new Error("任务已停止");
    }

    const page = await pdf.getPage(pageNumber);
    const rawCanvas = await renderPdfPageToCanvas(page);

    try {
      // PDF 渲染质量已足够高（4x scale），直接用 rawCanvas 避免预处理失真
      const ocrText = await recognizeImage(rawCanvas, `${fileName} 第 ${pageNumber} 页`);
      if (!ocrText.trim()) {
        continue;
      }

      ocrChunks.push(`[第${pageNumber}页 OCR]\n${ocrText}`);
      const mergedText = [...textChunks, ...ocrChunks].join("\n");
      const mergedFields = extractFields(mergedText, fileName, preferFilename);
      const foundCount = countFoundFields(mergedFields);

      best = chooseBetterExtraction(best, {
        text: mergedText,
        fields: mergedFields,
        source: `PDF 文本层 + OCR(${ocrChunks.length}页)`,
      });

      log(`PDF OCR 页 ${pageNumber} 完成，当前命中 ${foundCount}/3: ${fileName}`);
      if (foundCount === 3) {
        break;
      }
    } finally {
      disposeCanvas(rawCanvas);
    }
  }

  return {
    text: best.text,
    source: best.source,
  };
}

async function extractTextFromImage(file) {
  const text = await recognizeImage(file, getRelativeName(file));
  return { text, source: "图片 OCR" };
}

function setFiles(fileList) {
  const filtered = Array.from(fileList).filter((file) =>
    SUPPORTED_EXTENSIONS.has(getExtension(file.name))
  );
  const directoryFileCounts = new Map();

  filtered.forEach((file) => {
    const directoryPath = getDirectoryPath(getRelativeName(file));
    if (!directoryPath) {
      return;
    }
    directoryFileCounts.set(directoryPath, (directoryFileCounts.get(directoryPath) || 0) + 1);
  });

  state.files = filtered;
  state.directoryFileCounts = directoryFileCounts;
  dom.totalCountText.textContent = String(filtered.length);
  dom.summaryText.textContent = filtered.length
    ? `已载入 ${filtered.length} 个待处理文件`
    : "没有可识别的文件";
  log(`载入文件 ${filtered.length} 个`);
}

function createResultRecord(fileName, fields, source, status) {
  return {
    id: state.nextResultId++,
    fileName,
    author: fields.author,
    copyrightHolder: fields.copyrightHolder,
    registrationNumber: fields.registrationNumber,
    source,
    status,
  };
}

function resolveExistingResultIndex(fileName, registrationNumber) {
  if (registrationNumber && state.registrationResultIndex.has(registrationNumber)) {
    return state.registrationResultIndex.get(registrationNumber);
  }

  const directoryPath = getDirectoryPath(fileName);
  const directoryFileCount = state.directoryFileCounts.get(directoryPath) || 0;
  if (directoryPath && directoryFileCount > 0 && directoryFileCount <= 2 && state.folderResultIndex.has(directoryPath)) {
    return state.folderResultIndex.get(directoryPath);
  }

  return -1;
}

function trackResultIndexes(resultIndex, fileName, registrationNumber) {
  const directoryPath = getDirectoryPath(fileName);
  const directoryFileCount = state.directoryFileCounts.get(directoryPath) || 0;
  if (directoryPath && directoryFileCount > 0 && directoryFileCount <= 2) {
    state.folderResultIndex.set(directoryPath, resultIndex);
  }

  if (registrationNumber) {
    state.registrationResultIndex.set(registrationNumber, resultIndex);
  }
}

function getResultDetailScore(result) {
  return (
    (result.author?.length || 0) +
    (result.copyrightHolder?.length || 0) +
    (result.registrationNumber?.length || 0)
  );
}

function shouldPreferResult(nextResult, currentResult) {
  const currentCount = countFoundFields(currentResult);
  const nextCount = countFoundFields(nextResult);

  if (nextCount !== currentCount) {
    return nextCount > currentCount;
  }

  return getResultDetailScore(nextResult) > getResultDetailScore(currentResult);
}

function mergeDuplicateResult(existingResult, nextResult) {
  const merged = {
    ...existingResult,
    author: existingResult.author || nextResult.author,
    copyrightHolder: existingResult.copyrightHolder || nextResult.copyrightHolder,
    registrationNumber: existingResult.registrationNumber || nextResult.registrationNumber,
  };

  if (shouldPreferResult(nextResult, existingResult)) {
    merged.fileName = nextResult.fileName;
    merged.source = nextResult.source;
  }

  merged.status = countFoundFields(merged) > 0 ? "成功" : existingResult.status;
  return merged;
}

function didResultChange(previousResult, nextResult) {
  return (
    previousResult.author !== nextResult.author ||
    previousResult.copyrightHolder !== nextResult.copyrightHolder ||
    previousResult.registrationNumber !== nextResult.registrationNumber ||
    previousResult.source !== nextResult.source ||
    previousResult.status !== nextResult.status
  );
}

function clearResults() {
  state.results = [];
  state.processedFiles = 0;
  state.successFiles = 0;
  state.errorFiles = 0;
  state.nextResultId = 1;
  state.registrationResultIndex.clear();
  state.folderResultIndex.clear();
  state.nameFrequency.clear();
  state.holderFrequency.clear();
  state.seenRegistrationNumbers.clear();
  dom.resultsBody.innerHTML = `
    <tr class="empty-row">
      <td colspan="4">结果会在这里持续追加。</td>
    </tr>
  `;
  dom.exportButton.disabled = true;
  dom.processedCountText.textContent = "0";
  dom.successCountText.textContent = "0";
  dom.errorCountText.textContent = "0";
  dom.progressFill.style.width = "0%";
  dom.currentFileText.textContent = "未开始";
  dom.runStateText.textContent = "空闲";
}

function renderResultRow(result) {
  if (dom.resultsBody.querySelector(".empty-row")) {
    dom.resultsBody.innerHTML = "";
  }

  let row = dom.resultsBody.querySelector(`tr[data-result-id="${result.id}"]`);
  if (!row) {
    row = document.createElement("tr");
    row.dataset.resultId = String(result.id);
    dom.resultsBody.prepend(row);
  }

  row.innerHTML = `
    <td>${escapeHtml(result.fileName)}</td>
    <td>${escapeHtml(result.author || "")}</td>
    <td>${escapeHtml(result.copyrightHolder || "")}</td>
    <td>${escapeHtml(result.registrationNumber || "")}</td>
  `;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function updateCounters() {
  const processed = state.processedFiles;
  const success = state.successFiles;
  const error = state.errorFiles;
  dom.processedCountText.textContent = String(processed);
  dom.successCountText.textContent = String(success);
  dom.errorCountText.textContent = String(error);

  const total = state.files.length || 1;
  const ratio = Math.min(100, Math.round((processed / total) * 100));
  dom.progressFill.style.width = `${ratio}%`;
  dom.exportButton.disabled = state.results.length === 0;
  dom.summaryText.textContent = state.running
    ? `进行中: ${processed}/${state.files.length}`
    : processed
      ? `已完成 ${processed}/${state.files.length}`
      : "尚未选择文件";
}

async function exportExcel() {
  if (!state.results.length) {
    log("没有可导出的结果");
    return;
  }

  log("开始导出 Excel...");
  try {
    log("正在加载 ExcelJS 库...");
    const ExcelJS = await ensureExcelJs();
    log("ExcelJS 库加载成功");
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Codex Local Recognizer";
    workbook.created = new Date();

    const worksheet = workbook.addWorksheet("识别结果", {
      views: [{ state: "frozen", ySplit: 4 }],
    });

    const exportTime = new Date().toLocaleString("zh-CN", { hour12: false });
    const successCount = state.results.filter((item) => item.status === "成功").length;

    worksheet.mergeCells("A1:D1");
    const titleCell = worksheet.getCell("A1");
    titleCell.value = "版权证书识别结果";
    titleCell.font = {
      name: "Microsoft YaHei UI",
      size: 18,
      bold: true,
      color: { argb: "FFFFFFFF" },
    };
    titleCell.alignment = { horizontal: "center", vertical: "middle" };
    titleCell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF0F766E" },
    };
    worksheet.getRow(1).height = 28;

    worksheet.mergeCells("A2:D2");
    const metaCell = worksheet.getCell("A2");
    metaCell.value = `导出时间：${exportTime}    总文件数：${state.results.length}    成功抽取：${successCount}`;
    metaCell.font = {
      name: "Microsoft YaHei UI",
      size: 10,
      color: { argb: "FF5B4636" },
    };
    metaCell.alignment = { vertical: "middle" };
    metaCell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFF4EFE7" },
    };
    worksheet.getRow(2).height = 20;

    const headerRowIndex = 4;
    const headerRow = worksheet.getRow(headerRowIndex);
    headerRow.values = ["文件路径", "作者", "著作权人", "登记号"];
    headerRow.height = 22;

    headerRow.eachCell((cell) => {
      cell.font = {
        name: "Microsoft YaHei UI",
        size: 11,
        bold: true,
        color: { argb: "FFFFFFFF" },
      };
      cell.alignment = { horizontal: "center", vertical: "middle" };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF155E75" },
      };
      cell.border = {
        top: { style: "thin", color: { argb: "FFD6D3D1" } },
        left: { style: "thin", color: { argb: "FFD6D3D1" } },
        bottom: { style: "thin", color: { argb: "FFD6D3D1" } },
        right: { style: "thin", color: { argb: "FFD6D3D1" } },
      };
    });

    state.results.forEach((item, index) => {
      const row = worksheet.getRow(headerRowIndex + 1 + index);
      row.values = [item.fileName, item.author, item.copyrightHolder, item.registrationNumber];
      row.height = 20;

      const isEven = index % 2 === 0;
      row.eachCell((cell, columnNumber) => {
        cell.font = {
          name: "Microsoft YaHei UI",
          size: 10,
          color: { argb: "FF241911" },
        };
        cell.alignment = {
          vertical: "top",
          horizontal: columnNumber === 1 ? "left" : "center",
          wrapText: true,
        };
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: isEven ? "FFFFFBF7" : "FFF7F0E6" },
        };
        cell.border = {
          top: { style: "thin", color: { argb: "FFE7E5E4" } },
          left: { style: "thin", color: { argb: "FFE7E5E4" } },
          bottom: { style: "thin", color: { argb: "FFE7E5E4" } },
          right: { style: "thin", color: { argb: "FFE7E5E4" } },
        };
      });
    });

    worksheet.columns = [
      { width: 64 },
      { width: 20 },
      { width: 24 },
      { width: 24 },
    ];

    worksheet.autoFilter = {
      from: { row: headerRowIndex, column: 1 },
      to: { row: headerRowIndex, column: 4 },
    };

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `copyright_extract_${Date.now()}.xlsx`;
    link.click();
    URL.revokeObjectURL(url);
    log("Excel 导出完成");
  } catch (error) {
    console.error("导出错误详情:", error);
    log(`导出失败: ${error.message || error}`);
  }
}

function setRunning(running) {
  state.running = running;
  dom.startButton.disabled = running || state.files.length === 0;
  dom.stopButton.disabled = !running;
  dom.folderInput.disabled = running;
  dom.fileInput.disabled = running;
  dom.zipInput.disabled = running;
  dom.enableOcrInput.disabled = running;
  dom.preferFilenameInput.disabled = running;
  dom.pdfOcrPagesInput.disabled = running;
  dom.runStateText.textContent = running ? "执行中" : "空闲";
}

async function handleFile(file) {
  const fileName = getRelativeName(file);
  const extension = getExtension(file.name);
  dom.currentFileText.textContent = fileName;
  log(`开始处理: ${fileName}`);

  try {
    const extracted =
      extension === ".pdf" ? await extractTextFromPdf(file) : await extractTextFromImage(file);

    const fields = extractFields(
      extracted.text || "",
      fileName,
      dom.preferFilenameInput.checked
    );

    const foundCount = countFoundFields(fields);
    const status = foundCount > 0 ? "成功" : "空结果";

    // 检查登记号是否已存在（去重）
    if (fields.registrationNumber && state.seenRegistrationNumbers.has(fields.registrationNumber)) {
      log(`跳过重复: ${fileName} | 登记号 ${fields.registrationNumber} 已存在`);
      return;
    }

    const result = {
      fileName,
      author: fields.author,
      copyrightHolder: fields.copyrightHolder,
      registrationNumber: fields.registrationNumber,
      source: extracted.source,
      status,
    };

    // 记录登记号
    if (fields.registrationNumber) {
      state.seenRegistrationNumbers.add(fields.registrationNumber);
    }

    state.results.push(result);
    renderResultRow(result);
    updateCounters();
    log(`${status}: ${fileName} | ${extracted.source} | 命中 ${foundCount}/3`);
  } catch (error) {
    const result = {
      fileName,
      author: "",
      copyrightHolder: "",
      registrationNumber: "",
      source: "异常",
      status: "失败",
    };
    state.results.push(result);
    renderResultRow(result);
    updateCounters();
    log(`失败: ${fileName} -> ${error.message || error}`);
  }
}

async function handleFileWithDedup(file) {
  const fileName = getRelativeName(file);
  const extension = getExtension(file.name);
  dom.currentFileText.textContent = fileName;
  log(`开始处理 ${fileName}`);

  try {
    const extracted =
      extension === ".pdf" ? await extractTextFromPdf(file) : await extractTextFromImage(file);

    const fields = extractFields(
      extracted.text || "",
      fileName,
      dom.preferFilenameInput.checked
    );

    const foundCount = countFoundFields(fields);
    const status = foundCount > 0 ? "成功" : "空结果";
    const result = createResultRecord(fileName, fields, extracted.source, status);

    state.processedFiles += 1;
    if (status === "成功") {
      state.successFiles += 1;
    } else {
      state.errorFiles += 1;
    }

    if (
      fields.registrationNumber &&
      state.registrationResultIndex.has(fields.registrationNumber)
    ) {
      const existingIndex = state.registrationResultIndex.get(fields.registrationNumber);
      const existingResult = state.results[existingIndex];
      const mergedResult = mergeDuplicateResult(existingResult, result);
      state.results[existingIndex] = mergedResult;
      renderResultRow(mergedResult);
      updateCounters();

      if (didResultChange(existingResult, mergedResult)) {
        log(
          `合并重复作品: ${fileName} | 登记号 ${fields.registrationNumber} | 命中 ${foundCount}/3`
        );
      } else {
        log(`不再重复展示: ${fileName} | 登记号 ${fields.registrationNumber}`);
      }
      return;
    }

    state.results.push(result);
    if (fields.registrationNumber) {
      state.registrationResultIndex.set(fields.registrationNumber, state.results.length - 1);
    }

    renderResultRow(result);
    updateCounters();
    log(`${status}: ${fileName} | ${extracted.source} | 命中 ${foundCount}/3`);
  } catch (error) {
    const result = createResultRecord(
      fileName,
      {
        author: "",
        copyrightHolder: "",
        registrationNumber: "",
      },
      "异常",
      "失败"
    );
    state.processedFiles += 1;
    state.errorFiles += 1;
    state.results.push(result);
    renderResultRow(result);
    updateCounters();
    log(`失败: ${fileName} -> ${error.message || error}`);
  }
}

async function handleFileWithDedupV2(file) {
  const fileName = getRelativeName(file);
  const extension = getExtension(file.name);
  dom.currentFileText.textContent = fileName;
  log(`开始处理: ${fileName}`);

  try {
    const extracted =
      extension === ".pdf" ? await extractTextFromPdf(file) : await extractTextFromImage(file);

    const fields = extractFields(
      extracted.text || "",
      fileName,
      dom.preferFilenameInput.checked
    );

    const foundCount = countFoundFields(fields);
    const status = foundCount > 0 ? "成功" : "空结果";
    const result = createResultRecord(fileName, fields, extracted.source, status);

    state.processedFiles += 1;
    if (status === "成功") {
      state.successFiles += 1;
    } else {
      state.errorFiles += 1;
    }

    const existingIndex = resolveExistingResultIndex(fileName, fields.registrationNumber);
    if (existingIndex >= 0) {
      const existingResult = state.results[existingIndex];
      const mergedResult = mergeDuplicateResult(existingResult, result);
      state.results[existingIndex] = mergedResult;
      trackResultIndexes(existingIndex, mergedResult.fileName, mergedResult.registrationNumber);
      rememberResultNames(mergedResult);
      renderResultRow(mergedResult);
      updateCounters();

      if (didResultChange(existingResult, mergedResult)) {
        log(`合并重复作品: ${fileName} | 命中 ${foundCount}/3`);
      } else {
        log(`不再重复展示: ${fileName}`);
      }
      return;
    }

    state.results.push(result);
    trackResultIndexes(state.results.length - 1, fileName, fields.registrationNumber);
    rememberResultNames(result);
    renderResultRow(result);
    updateCounters();
    log(`${status}: ${fileName} | ${extracted.source} | 命中 ${foundCount}/3`);
  } catch (error) {
    const result = createResultRecord(
      fileName,
      {
        author: "",
        copyrightHolder: "",
        registrationNumber: "",
      },
      "异常",
      "失败"
    );

    state.processedFiles += 1;
    state.errorFiles += 1;
    state.results.push(result);
    trackResultIndexes(state.results.length - 1, fileName, "");
    renderResultRow(result);
    updateCounters();
    log(`失败: ${fileName} -> ${error.message || error}`);
  }
}

async function startRun() {
  if (!state.files.length || state.running) {
    return;
  }

  state.stopRequested = false;
  resetLog();
  clearResults();
  setRunning(true);
  log(`任务开始，共 ${state.files.length} 个文件`);

  try {
    for (const file of state.files) {
      if (state.stopRequested) {
        log("收到停止指令，任务已中断。");
        break;
      }
      await handleFileWithDedupV2(file);
    }
  } finally {
    setRunning(false);
    dom.currentFileText.textContent = state.stopRequested ? "已停止" : "已完成";
    dom.runStateText.textContent = state.stopRequested ? "已停止" : "已完成";
    await terminateWorker();
    updateCounters();
    if (state.results.length > 0) {
      dom.exportButton.disabled = false;
      dom.exportButton.classList.remove("hidden");
    }
  }
}

function showWorkspace() {
  dom.viewLanding.classList.add("hidden");
  dom.viewWorkspace.classList.remove("hidden");
}

function showLanding() {
  dom.viewWorkspace.classList.add("hidden");
  dom.viewLanding.classList.remove("hidden");
}

function handleFolderChange(event) {
  state.stopRequested = true; state.running = false;
  clearResults();
  setFiles(event.target.files || []);
  if (state.files.length > 0) { showWorkspace(); void startRun(); }
}

function handleFileChange(event) {
  state.stopRequested = true; state.running = false;
  clearResults();
  setFiles(event.target.files || []);
  if (state.files.length > 0) { showWorkspace(); void startRun(); }
}

async function handleZipChange(event) {
  const zipFile = event.target.files?.[0];
  state.stopRequested = true; state.running = false;
  clearResults();
  if (!zipFile) return;

  resetLog();
  log(`载入 ZIP: ${zipFile.name}`);
  dom.runStateText.textContent = "解压中";
  dom.currentFileText.textContent = zipFile.name;

  try {
    const files = await loadFilesFromZip(zipFile);
    setFiles(files);
    dom.summaryText.textContent = state.files.length
      ? `已从 ZIP 解压 ${state.files.length} 个可识别文件`
      : "ZIP 中没有可识别文件";
    if (state.files.length > 0) { showWorkspace(); void startRun(); }
  } catch (error) {
    state.files = [];
    state.directoryFileCounts.clear();
    dom.totalCountText.textContent = "0";
    dom.summaryText.textContent = "ZIP 解压失败";
    dom.startButton.disabled = true;
    log(`ZIP 解压失败: ${error.message || error}`);
  } finally {
    dom.runStateText.textContent = "空闲";
    dom.currentFileText.textContent = "未开始";
  }
}

dom.folderInput.addEventListener("change", handleFolderChange);
dom.folderInput2.addEventListener("change", handleFolderChange);

dom.fileInput.addEventListener("change", async (event) => {
  const files = Array.from(event.target.files || []);
  const zips = files.filter(f => getExtension(f.name) === ".zip");
  const others = files.filter(f => getExtension(f.name) !== ".zip");

  state.stopRequested = true; state.running = false;
  clearResults();
  resetLog();

  if (zips.length > 0) {
    // 有 ZIP，逐个解压合并
    dom.runStateText.textContent = "解压中";
    let allFiles = [...others.filter(f => SUPPORTED_EXTENSIONS.has(getExtension(f.name)))];
    for (const zip of zips) {
      log(`载入 ZIP: ${zip.name}`);
      dom.currentFileText.textContent = zip.name;
      try {
        const extracted = await loadFilesFromZip(zip);
        allFiles = allFiles.concat(extracted);
      } catch (e) {
        log(`ZIP 解压失败: ${e.message || e}`);
      }
    }
    setFiles(allFiles);
    dom.runStateText.textContent = "空闲";
    dom.currentFileText.textContent = "未开始";
  } else {
    setFiles(files);
  }

  if (state.files.length > 0) { showWorkspace(); void startRun(); }
});
dom.fileInput2.addEventListener("change", handleFileChange);

dom.zipInput.addEventListener("change", handleZipChange);
dom.zipInput2.addEventListener("change", handleZipChange);

// 拖放处理
const dropZone = document.querySelector("#dropZone");

dropZone.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropZone.classList.add("drag-over");
});

dropZone.addEventListener("dragleave", () => {
  dropZone.classList.remove("drag-over");
});

dropZone.addEventListener("drop", async (e) => {
  e.preventDefault();
  dropZone.classList.remove("drag-over");
  state.stopRequested = true; state.running = false;

  const items = Array.from(e.dataTransfer.items || []);
  const allFiles = [];

  async function readEntry(entry) {
    if (entry.isFile) {
      return new Promise(resolve => entry.file(f => resolve([f])));
    } else if (entry.isDirectory) {
      return new Promise(resolve => {
        const reader = entry.createReader();
        const results = [];
        function readBatch() {
          reader.readEntries(async (entries) => {
            if (!entries.length) return resolve(results);
            for (const e of entries) {
              const files = await readEntry(e);
              results.push(...files);
            }
            readBatch();
          });
        }
        readBatch();
      });
    }
    return [];
  }

  clearResults();
  resetLog();

  for (const item of items) {
    if (item.kind !== "file") continue;
    const entry = item.webkitGetAsEntry?.();
    if (entry) {
      const files = await readEntry(entry);
      allFiles.push(...files);
    }
  }

  // 分离 ZIP 和普通文件
  const zips = allFiles.filter(f => getExtension(f.name) === ".zip");
  const others = allFiles.filter(f => SUPPORTED_EXTENSIONS.has(getExtension(f.name)));
  let finalFiles = [...others];

  for (const zip of zips) {
    log(`载入 ZIP: ${zip.name}`);
    try {
      const extracted = await loadFilesFromZip(zip);
      finalFiles = finalFiles.concat(extracted);
    } catch (err) {
      log(`ZIP 解压失败: ${err.message || err}`);
    }
  }

  setFiles(finalFiles);
  if (state.files.length > 0) { showWorkspace(); void startRun(); }
});

dom.startButton.addEventListener("click", () => {
  void startRun();
});

dom.stopButton.addEventListener("click", () => {
  state.stopRequested = true;
  dom.runStateText.textContent = "停止中";
});

dom.exportButton.addEventListener("click", () => {
  void exportExcel();
});

dom.clearButton.addEventListener("click", async () => {
  state.stopRequested = true;
  state.running = false;
  await terminateWorker();
  clearResults();
  resetLog();
  state.files = [];
  state.directoryFileCounts.clear();
  dom.totalCountText.textContent = "0";
  dom.summaryText.textContent = "尚未选择文件";
  dom.startButton.disabled = true;
  dom.folderInput.value = "";
  dom.fileInput.value = "";
  dom.zipInput.value = "";
  dom.folderInput2.value = "";
  dom.fileInput2.value = "";
  dom.zipInput2.value = "";
  showLanding();
});

document.querySelector("#backButton").addEventListener("click", async () => {
  state.stopRequested = true;
  await terminateWorker();
  clearResults();
  resetLog();
  state.files = [];
  state.directoryFileCounts.clear();
  dom.totalCountText.textContent = "0";
  dom.summaryText.textContent = "尚未选择文件";
  dom.folderInput.value = "";
  dom.fileInput.value = "";
  dom.zipInput.value = "";
  dom.folderInput2.value = "";
  dom.fileInput2.value = "";
  dom.zipInput2.value = "";
  dom.exportButton.classList.add("hidden");
  dom.exportButton.disabled = true;
  showLanding();
});

clearResults();
dom.startButton.disabled = true;
