const xlsx = require('xlsx');
const path = require('path');

const wb = xlsx.utils.book_new();

// 列定义：[字段名, 中文说明, 填写说明, 示例值, 列宽]
const columns = [
  ['product_name',          '产品名称（前台标题）',   '必填 · 从系统「安审-认证线上申请」获取产品标题',                          '9 Pieces Golf Ball Line Marker Alignment Tool Kit', 42],
  ['brand',                 '品牌名称',               '必填 · 品牌英文名',                                                        'Weysat', 18],
  ['company_name',          '账号公司名称',            '必填 · 账号注册公司的英文名称',                                            'Example Co. Ltd', 28],
  ['company_address',       '账号公司地址',            '必填 · 账号注册公司的英文地址',                                            'Room 606, No. 27, Guangjin Road, Dalang Town, Dongguan City, Guangdong, China', 52],
  ['telephone',             '联系电话',               '必填 · 账号公司电话（紧急电话如相同可留空自动同步）',                      '19966180956', 20],
  ['emergency_phone',       '紧急联系电话',            '选填 · 留空则自动使用联系电话',                                            '19966180956', 20],
  ['issue_date',            '发布日期',               '必填 · 格式 YYYY-MM-DD',                                                   '2025-01-01', 16],
  ['recommended_use',       '产品用途',               '选填 · 一句话或关键词描述，留空AI自动推断',                                'Painting and marking', 24],
  ['appearance_state',      '外观状态',               '选填 · 从下方选项填写：Solid / Liquid / Powder / Cream / Gel / Gas / Aerosol，留空AI判断', 'Solid', 20],
  ['appearance_color',      '颜色',                   '选填 · 单色写英文颜色（如 Red），多色写 Colorful，透明写 Colorless',       'Colorful', 18],
  ['hazard_class',          '危险等级',               '选填 · 参考29 CFR 1910.1200，如 Flammable liquid Category 3，留空AI根据成分推断', '', 30],
  ['section2_mode',         '第二部分来源',            '必填 · 填 ai（AI根据成分生成）或 supplier（有供应商SDS报告）',             'ai', 16],
  ['section2_text',         '供应商SDS第二部分原文',   '条件填 · section2_mode=supplier时填入，粘贴供应商SDS第二部分危险识别内容', '', 40],
  ['section3_mode',         '第三部分来源',            '必填 · 填 ai_research（AI自行检索）/ info（有成分信息）/ supplier（有SDS报告）', 'info', 20],
  ['section3_text',         '供应商SDS第三部分原文',   '条件填 · section3_mode=supplier时填入，粘贴供应商成分表内容',              '', 40],
  ['components_description','成分描述',               '条件填 · section3_mode=info时填入，描述成分及大致比例，AI自动匹配CAS号',  'Red pigment 5%, Blue pigment 45%, Yellow pigment 20%', 48],
];

const headerRow    = columns.map(c => c[0]);
const cnRow        = columns.map(c => c[1]);
const hintRow      = columns.map(c => c[2]);
const exampleRow   = columns.map(c => c[3]);

const ws = xlsx.utils.aoa_to_sheet([headerRow, cnRow, hintRow, exampleRow]);

// 列宽
ws['!cols'] = columns.map(c => ({ wch: c[4] }));

// 行高（hint行稍高）
ws['!rows'] = [
  { hpx: 20 },  // 字段名
  { hpx: 20 },  // 中文名
  { hpx: 36 },  // 说明（可能换行）
  { hpx: 20 },  // 示例
];

// 冻结前两行（字段名+中文名），方便填写时对照
ws['!freeze'] = { xSplit: 0, ySplit: 2 };

xlsx.utils.book_append_sheet(wb, ws, 'SDS模板');

const outPath = path.join(__dirname, 'public', 'template.xlsx');
xlsx.writeFile(wb, outPath);
console.log('Template generated:', outPath);
