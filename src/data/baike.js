// 百科数据：Baike.vue 展示、Quiz.vue 出题共用

export const personalInfo = [
  ['昵称', '小周'],
  ['生日', '2005-03-22'],
  ['星座', '白羊座'],
  ['血型', '-'],
  ['身高', '165 cm'],
  ['出生地', '中国 江苏'],
]

export const memberInfo = [
  ['加入时间', '2023-05-02'],
  ['加入所属', 'SNH48 十八期生'],
  ['升格时间', '2023-08-18（当日S队公演宣布）'],
  ['最终所属', 'SNH48 S队（TEAM SII）'],
  ['所属公司', '上海丝芭文化传媒集团有限公司'],
  ['Catch Phrase', '这是新月，这是满月，这是——“周童玥”！'],
  ['应援色', '💛 黄色'],
]

// team: 'sii' 为 Team SII 公演，'other' 为新生 / 企划公演
export const stages = [
  { name: 'Team SII《48Hz》公演', period: '2026.10.10 - ', team: 'sii', current: true },
  { name: '2026全新公演企划《1&1 Anyone》公演', period: '2026.05.04 - 2026.06.12', team: 'other' },
  { name: 'Team SII《INTO THE LIGHT》公演', period: '2025.08.16 - 2026.10.02', team: 'sii' },
  { name: 'Team SII《幻镜-C版》公演', period: '2025.02.23 - 2025.07.27', team: 'sii' },
  { name: '《代号XII 2.0》新生公演', period: '2024.05.05 - 2025.03.12', team: 'other' },
  { name: 'Team SII《幻镜-B版》公演', period: '2023.05.26 - 2025.02.16', team: 'sii' },
  { name: '《命运的X号》新生公演', period: '2023.05.02 - 2024.04.24', team: 'other' },
]

export const awards = [
  { year: '2026', title: 'SNH48 GROUP 年度青春盛典', rank: 'No.41', note: '年度梦想成员奖' },
  { year: '2025', title: 'SNH48 GROUP 年度青春盛典', rank: 'No.47', note: '年度梦想成员奖' },
  { year: '2024', title: 'SNH48 GROUP 年度青春盛典', rank: 'No.53', note: '', quiz: false },
]
