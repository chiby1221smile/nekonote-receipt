'use strict';

var CHECK_DATA = {
  rateVersion: '2026-r1',
  rateCheckedOn: '2026-12-24',
  taxVersion: '2026-t1',
  taxCheckedOn: '2026-12-23',
  nendo: 2026,
  salaryAdd: 100000,
  salaryMin: 550000,
  pensionMin: 600000,
  pensionMin65: 1250000,
  pensionDeduct65: 150000,
  dedMap: {
    '2026': { '2027': { '650000': 650000, '550000': 100000, '100000': 100000, '0': 0 } },
    '2027': { '2026': { '750000': 650000, '650000': 650000, '100000': 100000, '0': 0 } }
  },
  prefs: [
    { name: "北海道", checkedOn: "2026-12-24", iryo: { rate: 7.92, kin: 49048, byo: 0, cap: 670000 }, shien: { rate: 2.46, kin: 15153, byo: 0, cap: 260000 }, kaigo: { rate: 2.13, kin: 15210, byo: 0, cap: 170000 }, kodomo: { rate: 0.27, kin: 1664, byo: 0, cap: 30000 } },
    { name: "青森県", checkedOn: "2026-12-24", iryo: { rate: 7.03, kin: 43350, byo: 0, cap: 670000 }, shien: { rate: 3.07, kin: 18831, byo: 0, cap: 260000 }, kaigo: { rate: 2.99, kin: 21490, byo: 0, cap: 170000 }, kodomo: { rate: 0.3, kin: 1989, byo: 0, cap: 30000 } },
    { name: "岩手県", checkedOn: "2026-12-24", iryo: { rate: 5.68, kin: 35437, byo: 0, cap: 670000 }, shien: { rate: 2.81, kin: 17447, byo: 0, cap: 260000 }, kaigo: { rate: 2.43, kin: 17488, byo: 0, cap: 170000 }, kodomo: { rate: 0.28, kin: 1921, byo: 0, cap: 30000 } },
    { name: "宮城県", checkedOn: "2026-12-24", iryo: { rate: 7.63, kin: 47413, byo: 0, cap: 670000 }, shien: { rate: 2.99, kin: 18468, byo: 0, cap: 260000 }, kaigo: { rate: 2.39, kin: 17228, byo: 0, cap: 170000 }, kodomo: { rate: 0.27, kin: 1699, byo: 0, cap: 30000 } },
    { name: "秋田県", checkedOn: "2026-12-24", iryo: { rate: 5.6, kin: 35205, byo: 0, cap: 670000 }, shien: { rate: 3, kin: 18751, byo: 0, cap: 260000 }, kaigo: { rate: 2.55, kin: 18412, byo: 0, cap: 170000 }, kodomo: { rate: 0.27, kin: 2029, byo: 0, cap: 30000 } },
    { name: "山形県", checkedOn: "2026-12-24", iryo: { rate: 6.73, kin: 42388, byo: 0, cap: 670000 }, shien: { rate: 2.82, kin: 17663, byo: 0, cap: 260000 }, kaigo: { rate: 2.31, kin: 16710, byo: 0, cap: 170000 }, kodomo: { rate: 0.29, kin: 1952, byo: 0, cap: 30000 } },
    { name: "福島県", checkedOn: "2026-12-24", iryo: { rate: 5.84, kin: 36499, byo: 0, cap: 670000 }, shien: { rate: 2.84, kin: 17658, byo: 0, cap: 260000 }, kaigo: { rate: 2.31, kin: 16709, byo: 0, cap: 170000 }, kodomo: { rate: 0.31, kin: 2055, byo: 0, cap: 30000 } },
    { name: "茨城県", checkedOn: "2026-12-24", iryo: { rate: 6.15, kin: 38357, byo: 0, cap: 670000 }, shien: { rate: 3.26, kin: 20168, byo: 0, cap: 260000 }, kaigo: { rate: 2.65, kin: 19350, byo: 0, cap: 170000 }, kodomo: { rate: 0.26, kin: 1797, byo: 0, cap: 30000 } },
    { name: "栃木県", checkedOn: "2026-12-24", iryo: { rate: 7.01, kin: 43592, byo: 0, cap: 670000 }, shien: { rate: 2.93, kin: 18074, byo: 0, cap: 260000 }, kaigo: { rate: 2.42, kin: 17367, byo: 0, cap: 170000 }, kodomo: { rate: 0.31, kin: 1917, byo: 0, cap: 30000 } },
    { name: "群馬県", checkedOn: "2026-12-24", iryo: { rate: 7.16, kin: 44462, byo: 0, cap: 670000 }, shien: { rate: 2.98, kin: 18361, byo: 0, cap: 260000 }, kaigo: { rate: 2.56, kin: 18771, byo: 0, cap: 170000 }, kodomo: { rate: 0.27, kin: 1805, byo: 0, cap: 30000 } },
    { name: "埼玉県", checkedOn: "2026-12-24", iryo: { rate: 8.11, kin: 49305, byo: 0, cap: 670000 }, shien: { rate: 2.83, kin: 17074, byo: 0, cap: 260000 }, kaigo: { rate: 2.48, kin: 17565, byo: 0, cap: 170000 }, kodomo: { rate: 0.3, kin: 1936, byo: 0, cap: 30000 } },
    { name: "千葉県", checkedOn: "2026-12-24", iryo: { rate: 7.56, kin: 46657, byo: 0, cap: 670000 }, shien: { rate: 2.82, kin: 17313, byo: 0, cap: 260000 }, kaigo: { rate: 2.54, kin: 18381, byo: 0, cap: 170000 }, kodomo: { rate: 0.29, kin: 1820, byo: 0, cap: 30000 } },
    { name: "東京都", checkedOn: "2026-12-24", iryo: { rate: 7.9, kin: 49255, byo: 0, cap: 670000 }, shien: { rate: 3.01, kin: 18609, byo: 0, cap: 260000 }, kaigo: { rate: 2.56, kin: 18712, byo: 0, cap: 170000 }, kodomo: { rate: 0.31, kin: 2052, byo: 0, cap: 30000 } },
    { name: "神奈川県", checkedOn: "2026-12-24", iryo: { rate: 7.5, kin: 46667, byo: 0, cap: 670000 }, shien: { rate: 2.86, kin: 17706, byo: 0, cap: 260000 }, kaigo: { rate: 2.49, kin: 18219, byo: 0, cap: 170000 }, kodomo: { rate: 0.3, kin: 1958, byo: 0, cap: 30000 } },
    { name: "新潟県", checkedOn: "2026-12-24", iryo: { rate: 6.72, kin: 41440, byo: 0, cap: 670000 }, shien: { rate: 2.93, kin: 17960, byo: 0, cap: 260000 }, kaigo: { rate: 2.39, kin: 17043, byo: 0, cap: 170000 }, kodomo: { rate: 0.28, kin: 1805, byo: 0, cap: 30000 } },
    { name: "富山県", checkedOn: "2026-12-24", iryo: { rate: 7.42, kin: 45692, byo: 0, cap: 670000 }, shien: { rate: 2.71, kin: 16568, byo: 0, cap: 260000 }, kaigo: { rate: 2.49, kin: 17823, byo: 0, cap: 170000 }, kodomo: { rate: 0.31, kin: 2002, byo: 0, cap: 30000 } },
    { name: "石川県", checkedOn: "2026-12-24", iryo: { rate: 9.18, kin: 56598, byo: 0, cap: 670000 }, shien: { rate: 2.81, kin: 17215, byo: 0, cap: 260000 }, kaigo: { rate: 2.48, kin: 18122, byo: 0, cap: 170000 }, kodomo: { rate: 0.29, kin: 1877, byo: 0, cap: 30000 } },
    { name: "福井県", checkedOn: "2026-12-24", iryo: { rate: 6.14, kin: 38289, byo: 0, cap: 670000 }, shien: { rate: 2.8, kin: 17334, byo: 0, cap: 260000 }, kaigo: { rate: 2.46, kin: 18011, byo: 0, cap: 170000 }, kodomo: { rate: 0.15, kin: 1025, byo: 0, cap: 30000 } },
    { name: "山梨県", checkedOn: "2026-12-24", iryo: { rate: 7.01, kin: 43728, byo: 0, cap: 670000 }, shien: { rate: 2.88, kin: 17862, byo: 0, cap: 260000 }, kaigo: { rate: 2.42, kin: 17612, byo: 0, cap: 170000 }, kodomo: { rate: 0.28, kin: 1759, byo: 0, cap: 30000 } },
    { name: "長野県", checkedOn: "2026-12-24", iryo: { rate: 6.69, kin: 41574, byo: 0, cap: 670000 }, shien: { rate: 2.78, kin: 17145, byo: 0, cap: 260000 }, kaigo: { rate: 2.34, kin: 17086, byo: 0, cap: 170000 }, kodomo: { rate: 0.28, kin: 1737, byo: 0, cap: 30000 } },
    { name: "岐阜県", checkedOn: "2026-12-24", iryo: { rate: 7.76, kin: 48354, byo: 0, cap: 670000 }, shien: { rate: 2.8, kin: 17358, byo: 0, cap: 260000 }, kaigo: { rate: 2.32, kin: 16934, byo: 0, cap: 170000 }, kodomo: { rate: 0.3, kin: 2013, byo: 0, cap: 30000 } },
    { name: "静岡県", checkedOn: "2026-12-24", iryo: { rate: 8, kin: 49927, byo: 0, cap: 670000 }, shien: { rate: 2.81, kin: 17398, byo: 0, cap: 260000 }, kaigo: { rate: 2.33, kin: 16807, byo: 0, cap: 170000 }, kodomo: { rate: 0.31, kin: 2051, byo: 0, cap: 30000 } },
    { name: "愛知県", checkedOn: "2026-12-24", iryo: { rate: 8.29, kin: 50393, byo: 0, cap: 670000 }, shien: { rate: 2.8, kin: 16928, byo: 0, cap: 260000 }, kaigo: { rate: 2.44, kin: 17464, byo: 0, cap: 170000 }, kodomo: { rate: 0.29, kin: 1843, byo: 0, cap: 30000 } },
    { name: "三重県", checkedOn: "2026-12-24", iryo: { rate: 6.85, kin: 42070, byo: 0, cap: 670000 }, shien: { rate: 2.89, kin: 17634, byo: 0, cap: 260000 }, kaigo: { rate: 2.54, kin: 18560, byo: 0, cap: 170000 }, kodomo: { rate: 0.26, kin: 1703, byo: 0, cap: 30000 } },
    { name: "滋賀県", checkedOn: "2026-12-24", iryo: { rate: 7.71, kin: 47234, byo: 0, cap: 670000 }, shien: { rate: 2.82, kin: 17282, byo: 0, cap: 260000 }, kaigo: { rate: 2.41, kin: 17629, byo: 0, cap: 170000 }, kodomo: { rate: 0.27, kin: 1774, byo: 0, cap: 30000 } },
    { name: "京都府", checkedOn: "2026-12-24", iryo: { rate: 8.58, kin: 53497, byo: 0, cap: 670000 }, shien: { rate: 2.85, kin: 17664, byo: 0, cap: 260000 }, kaigo: { rate: 2.68, kin: 19581, byo: 0, cap: 170000 }, kodomo: { rate: 0.29, kin: 1893, byo: 0, cap: 30000 } },
    { name: "大阪府", checkedOn: "2026-12-24", iryo: { rate: 9.5, kin: 34990, byo: 33908, cap: 660000 }, shien: { rate: 3.06, kin: 11191, byo: 10845, cap: 260000 }, kaigo: { rate: 2.6, kin: 18682, byo: 0, cap: 170000 }, kodomo: { rate: 0.28, kin: 1841, byo: 0, cap: 30000 } },
    { name: "兵庫県", checkedOn: "2026-12-24", iryo: { rate: 7.61, kin: 46901, byo: 0, cap: 670000 }, shien: { rate: 3.14, kin: 19245, byo: 0, cap: 260000 }, kaigo: { rate: 2.79, kin: 20045, byo: 0, cap: 170000 }, kodomo: { rate: 0.3, kin: 1938, byo: 0, cap: 30000 } },
    { name: "奈良県", checkedOn: "2026-12-24", iryo: { rate: 7.64, kin: 27600, byo: 20000, cap: 660000 }, shien: { rate: 3.27, kin: 11500, byo: 8400, cap: 260000 }, kaigo: { rate: 3.03, kin: 16900, byo: 0, cap: 170000 }, kodomo: { rate: 0.31, kin: 1900, byo: 0, cap: 30000 } },
    { name: "和歌山県", checkedOn: "2026-12-24", iryo: { rate: 8.24, kin: 51105, byo: 0, cap: 670000 }, shien: { rate: 2.71, kin: 16720, byo: 0, cap: 260000 }, kaigo: { rate: 2.43, kin: 17643, byo: 0, cap: 170000 }, kodomo: { rate: 0.28, kin: 1871, byo: 0, cap: 30000 } },
    { name: "鳥取県", checkedOn: "2026-12-24", iryo: { rate: 7.15, kin: 44054, byo: 0, cap: 670000 }, shien: { rate: 2.94, kin: 17981, byo: 0, cap: 260000 }, kaigo: { rate: 2.59, kin: 19028, byo: 0, cap: 170000 }, kodomo: { rate: 0.28, kin: 1871, byo: 0, cap: 30000 } },
    { name: "島根県", checkedOn: "2026-12-24", iryo: { rate: 8.01, kin: 49853, byo: 0, cap: 670000 }, shien: { rate: 2.84, kin: 17541, byo: 0, cap: 260000 }, kaigo: { rate: 2.6, kin: 18500, byo: 0, cap: 170000 }, kodomo: { rate: 0.28, kin: 1831, byo: 0, cap: 30000 } },
    { name: "岡山県", checkedOn: "2026-12-24", iryo: { rate: 7.67, kin: 47820, byo: 0, cap: 670000 }, shien: { rate: 2.83, kin: 17546, byo: 0, cap: 260000 }, kaigo: { rate: 2.59, kin: 18893, byo: 0, cap: 170000 }, kodomo: { rate: 0.28, kin: 1873, byo: 0, cap: 30000 } },
    { name: "広島県", checkedOn: "2026-12-24", iryo: { rate: 8.48, kin: 52853, byo: 0, cap: 670000 }, shien: { rate: 2.81, kin: 17413, byo: 0, cap: 260000 }, kaigo: { rate: 2.53, kin: 18465, byo: 0, cap: 170000 }, kodomo: { rate: 0.29, kin: 1794, byo: 0, cap: 30000 } },
    { name: "山口県", checkedOn: "2026-12-24", iryo: { rate: 6.76, kin: 42087, byo: 0, cap: 670000 }, shien: { rate: 2.98, kin: 18431, byo: 0, cap: 260000 }, kaigo: { rate: 2.64, kin: 19011, byo: 0, cap: 170000 }, kodomo: { rate: 0.33, kin: 2189, byo: 0, cap: 30000 } },
    { name: "徳島県", checkedOn: "2026-12-24", iryo: { rate: 8.49, kin: 53095, byo: 0, cap: 670000 }, shien: { rate: 2.89, kin: 17979, byo: 0, cap: 260000 }, kaigo: { rate: 2.5, kin: 17855, byo: 0, cap: 170000 }, kodomo: { rate: 0.28, kin: 1851, byo: 0, cap: 30000 } },
    { name: "香川県", checkedOn: "2026-12-24", iryo: { rate: 8.92, kin: 54769, byo: 0, cap: 670000 }, shien: { rate: 2.82, kin: 17195, byo: 0, cap: 260000 }, kaigo: { rate: 2.5, kin: 18014, byo: 0, cap: 170000 }, kodomo: { rate: 0.29, kin: 1871, byo: 0, cap: 30000 } },
    { name: "愛媛県", checkedOn: "2026-12-24", iryo: { rate: 7.14, kin: 43997, byo: 0, cap: 670000 }, shien: { rate: 2.89, kin: 17683, byo: 0, cap: 260000 }, kaigo: { rate: 2.52, kin: 18448, byo: 0, cap: 170000 }, kodomo: { rate: 0.25, kin: 1642, byo: 0, cap: 30000 } },
    { name: "高知県", checkedOn: "2026-12-24", iryo: { rate: 7.69, kin: 47864, byo: 0, cap: 670000 }, shien: { rate: 2.78, kin: 17198, byo: 0, cap: 260000 }, kaigo: { rate: 2.22, kin: 16233, byo: 0, cap: 170000 }, kodomo: { rate: 0.27, kin: 1742, byo: 0, cap: 30000 } },
    { name: "福岡県", checkedOn: "2026-12-24", iryo: { rate: 7.68, kin: 47854, byo: 0, cap: 670000 }, shien: { rate: 2.97, kin: 18359, byo: 0, cap: 260000 }, kaigo: { rate: 2.46, kin: 17961, byo: 0, cap: 170000 }, kodomo: { rate: 0.28, kin: 1894, byo: 0, cap: 30000 } },
    { name: "佐賀県", checkedOn: "2026-12-24", iryo: { rate: 9.2, kin: 57325, byo: 0, cap: 670000 }, shien: { rate: 2.86, kin: 17683, byo: 0, cap: 260000 }, kaigo: { rate: 2.26, kin: 16547, byo: 0, cap: 170000 }, kodomo: { rate: 0.25, kin: 1666, byo: 0, cap: 30000 } },
    { name: "長崎県", checkedOn: "2026-12-24", iryo: { rate: 7.94, kin: 49045, byo: 0, cap: 670000 }, shien: { rate: 3.08, kin: 18901, byo: 0, cap: 260000 }, kaigo: { rate: 2.48, kin: 17752, byo: 0, cap: 170000 }, kodomo: { rate: 0.28, kin: 1933, byo: 0, cap: 30000 } },
    { name: "熊本県", checkedOn: "2026-12-24", iryo: { rate: 6.34, kin: 39485, byo: 0, cap: 670000 }, shien: { rate: 2.9, kin: 17956, byo: 0, cap: 260000 }, kaigo: { rate: 2.77, kin: 19964, byo: 0, cap: 170000 }, kodomo: { rate: 0.25, kin: 1552, byo: 0, cap: 30000 } },
    { name: "大分県", checkedOn: "2026-12-24", noData: "県が公表しているのは市町村標準保険税率（3方式）だけで、都道府県標準保険料率（2方式）が見つからない" },
    { name: "宮崎県", checkedOn: "2026-12-24", iryo: { rate: 7.83, kin: 48677, byo: 0, cap: 670000 }, shien: { rate: 2.82, kin: 17423, byo: 0, cap: 260000 }, kaigo: { rate: 2.49, kin: 17743, byo: 0, cap: 170000 }, kodomo: { rate: 0.82, kin: 1972, byo: 0, cap: 30000 } },
    { name: "鹿児島県", checkedOn: "2026-12-24", iryo: { rate: 7.43, kin: 46316, byo: 0, cap: 670000 }, shien: { rate: 2.91, kin: 18034, byo: 0, cap: 260000 }, kaigo: { rate: 2.43, kin: 17462, byo: 0, cap: 170000 }, kodomo: { rate: 0.29, kin: 1937, byo: 0, cap: 30000 } },
    { name: "沖縄県", checkedOn: "2026-12-24", iryo: { rate: 7.02, kin: 43739, byo: 0, cap: 670000 }, shien: { rate: 2.7, kin: 16740, byo: 0, cap: 260000 }, kaigo: { rate: 2.33, kin: 17055, byo: 0, cap: 170000 }, kodomo: { rate: 0.27, kin: 1957, byo: 0, cap: 30000 } }
  ],
  std: { base: 430000, per5: 310000, per2: 570000 },
  natCap: { iryo: 670000, shien: 260000, kaigo: 170000, kodomo: 30000 },
  kokuhoBase: 430000,
  rateMax: 30,
  years: {
    '2026': {
      deds: [650000, 550000, 100000, 0],
      basic: [
        { max: 4890000, amount: 1040000 },
        { max: 6550000, amount: 670000 },
        { max: 23500000, amount: 620000 },
        { max: 24000000, amount: 480000 },
        { max: 24500000, amount: 320000 },
        { max: 25000000, amount: 160000 }
      ],
      fukko: 1021
    },
    '2027': {
      deds: [750000, 650000, 100000, 0],
      basic: [
        { max: 4890000, amount: 1040000 },
        { max: 6550000, amount: 670000 },
        { max: 23500000, amount: 620000 },
        { max: 24000000, amount: 480000 },
        { max: 24500000, amount: 320000 },
        { max: 25000000, amount: 160000 }
      ],
      fukko: 1021
    }
  },
  taxTable: [
    { limit: 1950000, rate: 5, deduct: 0 },
    { limit: 3300000, rate: 10, deduct: 97500 },
    { limit: 6950000, rate: 20, deduct: 427500 },
    { limit: 9000000, rate: 23, deduct: 636000 },
    { limit: 18000000, rate: 33, deduct: 1536000 },
    { limit: 40000000, rate: 40, deduct: 2796000 },
    { limit: null, rate: 45, deduct: 4796000 }
  ],
  jumin: {
    free: 450000,
    basic: 430000,
    cityRate: 6,
    prefRate: 4,
    adjCity: 3,
    adjPref: 2,
    adjMax: 50000,
    adjLimit: 25000000,
    kintou: 5000
  },
  jigyo: {
    deduction: 2900000,
    rate: 5,
    choices: [5, 4, 3, 0]
  },
  yoteiMin: 150000,
  payMonths: {
    shotoku: [3],
    jumin: [6, 8, 10, 13],
    kokuho: [6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    jigyo: [8, 11],
    yotei: [7, 11]
  },
  review: {
    ratio: 2.5,
    diff: 10000,
    zeroRatio: 0.75
  }
};

if (typeof window !== 'undefined') window.CHECK_DATA = CHECK_DATA;
if (typeof module !== 'undefined') module.exports = CHECK_DATA;
