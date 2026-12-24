'use strict';

var STORAGE_KEY = 'receipt_check_v1';
// 購入者専用ページ（/my/）が、買った人だと確かめたときに付ける印。中身は期限の時刻
var PASS_KEY = 'nekonote_receipt_check_pass';
var PASS_MAX_MS = 31 * 24 * 60 * 60 * 1000;
var MAX_YEN = 1000000000;
var TOO_BIG = '金額が大きすぎます。桁を確かめてください';

var KUBUN_LIST = ['iryo', 'shien', 'kaigo', 'kodomo'];
var KUBUN_NAMES = {
  iryo: '医療分（医療給付費分・基礎賦課額）',
  shien: '支援金分（後期高齢者支援金等分）',
  kaigo: '介護分（介護納付金分）',
  kodomo: '子ども分（子ども・子育て支援金分）'
};
var FIELD_LIST = ['rate', 'kin', 'byo', 'cap'];
var FIELD_NAMES = {
  rate: '所得割',
  kin: '均等割',
  byo: '平等割',
  cap: '上限（賦課限度額）'
};
var DED_TEXT = {
  '750000': '75万円',
  '650000': '65万円',
  '550000': '55万円',
  '100000': '10万円'
};
var AGE_OPTS = [
  { value: 'u39', label: '39歳以下' },
  { value: 'mid', label: '40〜64歳' },
  { value: 'o65', label: '65歳以上' }
];
var JIGYO_OPTS = [
  { value: '5', label: '5%（多くの仕事）' },
  { value: '4', label: '4%（畜産・水産）' },
  { value: '3', label: '3%（あん摩・はり・柔道整復など）' },
  { value: '0', label: 'かからない（農業・文筆など）' }
];
var PICKER_TITLES = {
  ded: '青色申告特別控除',
  pref: 'お住まいの都道府県',
  num: '国保に入っている人数（自分も入れて）',
  age: 'あなたの年齢',
  kaigoNum: 'そのうち40〜64歳の人数（自分も含めて）',
  earners: 'そのうち、給与か年金がある人の数',
  jigyoRate: '個人事業税',
  upto: '何月までの分で計算するか'
};

var today = { y: 0, m: 1 };
var year = '';
var chosenYear = '';
var byYear = {};
var hasOther = false;
var pref = '';
var manual = false;
var manualRates = {};
var kept = { other: '', senju: '0' };
var pickVal = {
  ded: '650000',
  pref: '',
  num: '1',
  age: 'mid',
  kaigoNum: '1',
  earners: '1',
  jigyoRate: '5',
  upto: '12'
};
var uptoMax = 12;

var loss = false;
var profitYear = null;
var dragBase = null;
var preOpen = false;
var bandOpen = false;
var table = null;
var pendingTable = null;
var readSeq = 0;
var senjuFromTable = false;
var senjuEdited = false;

var activePickerId = null;
var activeOptIdx = 0;

function $(id) {
  return document.getElementById(id);
}

function dataReady() {
  return typeof CHECK_DATA !== 'undefined' && Boolean(CHECK_DATA && Array.isArray(CHECK_DATA.prefs) && CHECK_DATA.years && CHECK_DATA.std && CHECK_DATA.natCap);
}

function el(tag, cls, text) {
  var e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function makeBtn(cls, text, attr, val) {
  var b = el('button', cls, text);
  b.type = 'button';
  if (attr) b.setAttribute(attr, val === undefined ? '1' : val);
  return b;
}

function yaku(v) {
  if (v === 0) return '0円';
  var sign = v < 0 ? '−' : '';
  var sen = Math.round(Math.abs(v) / 1000);
  if (sen < 10) return '約' + sign + Math.max(1, sen) + '千円';
  return '約' + sign + (sen / 10).toLocaleString('ja-JP') + '万円';
}

function floorSen(v) {
  return Math.floor(v / 1000) * 1000;
}

function nokori(v) {
  if (v <= 0) return '0円';
  return v < 1000 ? '1,000円未満' : yaku(floorSen(v));
}

function normalizeNum(s) {
  return String(s === undefined || s === null ? '' : s)
    .replace(/[０-９．＋－]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
    .replace(/[,，\s\u3000円¥￥%％]/g, '')
    .replace(/^[−ー―‐▲△–]/, '-');
}

function parseNum(s, noMan) {
  var t = normalizeNum(s);
  if (!t) return null;
  if (!noMan) {
    var m = /^(-?)(\d+(?:\.\d+)?)万(\d{0,4})$/.exec(t);
    if (m && !(m[2].indexOf('.') >= 0 && m[3])) {
      var val = (m[1] ? -1 : 1) * Math.round(Number(m[2]) * 10000 + Number(m[3] || 0));
      return isFinite(val) ? (val === 0 ? 0 : val) : null;
    }
  }
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
  var n = Number(t);
  if (!isFinite(n)) return null;
  return n === 0 ? 0 : n;
}

function isTooBig(s) {
  var v = typeof s === 'number' ? s : parseNum(s);
  return v !== null && isFinite(v) && Math.abs(v) > MAX_YEN;
}

function moneyField(s) {
  var raw = String(s === undefined || s === null ? '' : s);
  var empty = raw.trim() === '';
  var v = empty ? 0 : parseNum(raw);
  var err = '';
  if (!empty && v === null) err = '数字で入れてください';
  else if (v !== null && Math.abs(v) > MAX_YEN) err = TOO_BIG;
  else if (v !== null && v < 0) err = '0以上で入れてください';
  return { v: err ? 0 : Math.round(v), empty: empty, err: err };
}

function profitState() {
  var box = $('profit');
  var raw = box ? box.value : '';
  var empty = raw.trim() === '';
  var v = empty ? null : parseNum(raw);
  var err = '';
  if (!empty && v === null) err = '利益の見込みを数字で入れてください';
  else if (v !== null && Math.abs(v) > MAX_YEN) err = TOO_BIG;
  if (v !== null && !err) {
    v = loss ? -Math.abs(Math.round(v)) : Math.round(v);
    if (v === 0) v = 0;
  }
  return { v: err ? null : v, empty: empty, err: err };
}

function fitScale() {
  if (typeof document === 'undefined' || !document.documentElement) return;
  var w = document.documentElement.clientWidth || 390;
  var r = Math.min(1, w / 390);
  if (document.documentElement.style && document.documentElement.style.setProperty) {
    document.documentElement.style.setProperty('--r', String(r));
  }
}

function updateToday() {
  var now = new Date();
  today = { y: now.getFullYear(), m: now.getMonth() + 1 };
}

function yearKeys() {
  return dataReady() ? Object.keys(CHECK_DATA.years).sort() : [];
}

function autoYear() {
  var keys = yearKeys();
  if (!keys.length) return '';
  var target = today.m <= 3 ? today.y - 1 : today.y;
  var best = keys[0];
  var bestDiff = Math.abs(Number(keys[0]) - target);
  for (var i = 1; i < keys.length; i++) {
    var diff = Math.abs(Number(keys[i]) - target);
    if (diff < bestDiff) {
      best = keys[i];
      bestDiff = diff;
    }
  }
  return best;
}

function findPrefRow(name) {
  if (!dataReady() || !name) return null;
  for (var i = 0; i < CHECK_DATA.prefs.length; i++) {
    if (CHECK_DATA.prefs[i].name === name) return CHECK_DATA.prefs[i];
  }
  return null;
}

function isUnifiedPref(row) {
  return Boolean(row && !row.noData && ((row.iryo && row.iryo.byo > 0) || (row.shien && row.shien.byo > 0)));
}

function defaultCapOf(row, k) {
  if (isUnifiedPref(row) && row[k] && typeof row[k].cap === 'number') return row[k].cap;
  return CHECK_DATA.natCap[k];
}

function manText(v) {
  return (v / 10000) + '万円';
}

function dedLabel(v, y) {
  if (v === 0) {
    var deds = CHECK_DATA.years[y] ? CHECK_DATA.years[y].deds : [];
    return deds.indexOf(750000) >= 0 ? 'なし（白色申告など）' : 'なし（白色申告）';
  }
  return DED_TEXT[String(v)] || manText(v);
}

function pickerOptions(id) {
  var i, list = [];
  if (id === 'ded') {
    var deds = (dataReady() && CHECK_DATA.years[year]) ? CHECK_DATA.years[year].deds : [650000, 550000, 100000, 0];
    for (i = 0; i < deds.length; i++) {
      list.push({ value: String(deds[i]), label: dedLabel(deds[i], year) });
    }
    return list;
  }
  if (id === 'pref') {
    list.push({ value: '', label: '選んでください' });
    if (dataReady()) {
      for (i = 0; i < CHECK_DATA.prefs.length; i++) {
        list.push({ value: CHECK_DATA.prefs[i].name, label: CHECK_DATA.prefs[i].name });
      }
    }
    return list;
  }
  if (id === 'num') {
    for (i = 1; i <= 8; i++) list.push({ value: String(i), label: i + '人' });
    return list;
  }
  if (id === 'age') return AGE_OPTS.slice();
  if (id === 'kaigoNum') {
    var n = Number(pickVal.num) || 1;
    var mid = pickVal.age === 'mid';
    if (n < 2) {
      var single = mid ? 1 : 0;
      return [{ value: String(single), label: single + '人' }];
    }
    var minK = mid ? 1 : 0;
    var maxK = mid ? n : n - 1;
    for (i = minK; i <= maxK; i++) list.push({ value: String(i), label: i + '人' });
    return list;
  }
  if (id === 'earners') {
    for (i = 0; i <= 8; i++) list.push({ value: String(i), label: i + '人' });
    return list;
  }
  if (id === 'jigyoRate') return JIGYO_OPTS.slice();
  if (id === 'upto') {
    for (i = 1; i <= uptoMax; i++) list.push({ value: String(i), label: i + '月' });
    return list;
  }
  return list;
}

function setPickerVal(id, val) {
  var s = String(val === undefined || val === null ? '' : val);
  pickVal[id] = s;
  var btn = $(id);
  if (!btn) return;
  var opts = pickerOptions(id);
  var label = s;
  for (var i = 0; i < opts.length; i++) {
    if (opts[i].value === s) {
      label = opts[i].label;
      break;
    }
  }
  btn.value = s;
  btn.setAttribute('data-val', s);
  btn.textContent = label;
}

function getPickerVal(id) {
  var btn = $(id);
  if (btn && btn.hasAttribute && btn.hasAttribute('data-val') && btn.value !== undefined && btn.value !== btn.getAttribute('data-val')) {
    setPickerVal(id, btn.value);
  }
  return pickVal[id];
}

function ageLabel() {
  var v = getPickerVal('age');
  for (var i = 0; i < AGE_OPTS.length; i++) {
    if (AGE_OPTS[i].value === v) return AGE_OPTS[i].label;
  }
  return AGE_OPTS[1].label;
}

function closePicker() {
  var bg = $('pickerBg');
  if (!bg || bg.hidden) return;
  var prevId = activePickerId;
  activePickerId = null;
  bg.hidden = true;
  if (document.body && document.body.classList) document.body.classList.remove('picker-open');
  if (prevId && $(prevId)) {
    $(prevId).setAttribute('aria-expanded', 'false');
    $(prevId).focus();
  }
}

function highlightPickerOpt(idx) {
  var list = $('pickerList');
  if (!list) return;
  var btns = list.querySelectorAll('.picker-opt');
  if (!btns.length) return;
  activeOptIdx = (idx + btns.length) % btns.length;
  for (var i = 0; i < btns.length; i++) {
    btns[i].classList.toggle('active', i === activeOptIdx);
  }
  btns[activeOptIdx].focus();
}

function choosePickerOpt(id, val) {
  if (id === 'upto') {
    if ($('resetDone')) $('resetDone').hidden = true;
    closePicker();
    changeMonths(Number(val));
    return;
  }
  setPickerVal(id, val);
  if (id === 'ded') {
    if (byYear[year]) byYear[year].ded = Number(val);
    if ($('dedNote')) $('dedNote').hidden = true;
  } else if (id === 'pref') {
    pref = val;
    if (!manual) fillRates();
  } else if (id === 'age') {
    syncKaigo(true);
  } else if (id === 'num') {
    syncKaigo(false);
  }
  if ($('resetDone')) $('resetDone').hidden = true;
  closePicker();
  if (id !== 'upto') saveSettings();
  render();
}

function openPicker(id) {
  var trigger = $(id);
  var bg = $('pickerBg');
  var list = $('pickerList');
  if (!trigger || !bg || !list) return;
  var opts = pickerOptions(id);
  if (!opts.length) return;
  activePickerId = id;
  var curVal = getPickerVal(id);
  $('pickerTitle').textContent = PICKER_TITLES[id] || '';
  list.textContent = '';
  activeOptIdx = 0;
  opts.forEach(function (opt, idx) {
    var li = el('li');
    var b = el('button', 'picker-opt', opt.label);
    b.type = 'button';
    b.setAttribute('role', 'option');
    b.setAttribute('data-opt', opt.value);
    var sel = opt.value === curVal;
    b.setAttribute('aria-selected', String(sel));
    if (sel) activeOptIdx = idx;
    b.addEventListener('click', function () {
      choosePickerOpt(id, opt.value);
    });
    li.appendChild(b);
    list.appendChild(li);
  });
  trigger.setAttribute('aria-expanded', 'true');
  bg.hidden = false;
  if (document.body && document.body.classList) document.body.classList.add('picker-open');
  highlightPickerOpt(activeOptIdx);
}

function emptyManualRates() {
  var o = {};
  KUBUN_LIST.forEach(function (k) {
    o[k] = { rate: '', kin: '', byo: '', cap: '' };
  });
  return o;
}

function defaultSettings() {
  var by = {};
  yearKeys().forEach(function (y) {
    by[y] = { ded: null, paid: '350,000', paidYotei: '0' };
  });
  return {
    rateVersion: dataReady() ? CHECK_DATA.rateVersion : '',
    taxVersion: dataReady() ? CHECK_DATA.taxVersion : '',
    year: '',
    n: '1',
    jigyoRate: '5',
    kaigoNum: '1',
    age: 'mid',
    byYear: by,
    senju: '0',
    hasOther: false,
    other: '',
    earners: '1',
    pref: '',
    manual: false,
    manualRates: emptyManualRates()
  };
}

function rateError(f, raw) {
  var s = String(raw === undefined || raw === null ? '' : raw);
  if (s.trim() === '') return '';
  if (f === 'rate' && /[,，]/.test(s)) return '所得割の小数点はピリオド（.）で入れてください';
  var v = parseNum(s, f === 'rate');
  if (v === null) return FIELD_NAMES[f] + 'は数字で入れてください';
  if (f !== 'rate' && Math.abs(v) > MAX_YEN) return TOO_BIG;
  if (v < 0) return FIELD_NAMES[f] + 'は0以上で入れてください';
  if (f === 'rate' && v > CHECK_DATA.rateMax) return FIELD_NAMES[f] + 'は' + CHECK_DATA.rateMax + '%以下で入れてください';
  if (f === 'cap' && v > 0 && v < 10000) return '上限は万円ではなく円で入れてください（例：660,000）';
  return '';
}

function dedOf(y) {
  var conf = CHECK_DATA.years[y];
  var deds = conf ? conf.deds : [650000, 550000, 100000, 0];
  var curChosen = byYear[y] ? byYear[y].ded : null;
  if (curChosen !== null && curChosen !== undefined && deds.indexOf(curChosen) >= 0) {
    return { v: curChosen, from: null };
  }
  var keys = yearKeys();
  var otherY = null;
  for (var i = 0; i < keys.length; i++) {
    if (keys[i] !== y && byYear[keys[i]] && byYear[keys[i]].ded !== null && byYear[keys[i]].ded !== undefined) {
      otherY = keys[i];
      break;
    }
  }
  if (otherY !== null) {
    var src = byYear[otherY].ded;
    var mapTable = CHECK_DATA.dedMap && CHECK_DATA.dedMap[otherY] && CHECK_DATA.dedMap[otherY][y];
    var mapped = (mapTable && mapTable[String(src)] !== undefined)
      ? mapTable[String(src)]
      : (deds.indexOf(src) >= 0 ? src : 650000);
    return { v: mapped, from: mapped !== src ? src : null };
  }
  var defVal = deds.indexOf(650000) >= 0 ? 650000 : deds[0];
  return { v: defVal, from: null };
}

function fillDed() {
  if (!dataReady() || !year) return;
  var d = dedOf(year);
  setPickerVal('ded', String(d.v));
  if ($('dedNote')) {
    $('dedNote').hidden = d.from === null;
    $('dedNote').textContent = d.from === null ? '' : year + '年分には' + manText(d.from) + 'の控除がないので、' + manText(d.v) + 'で計算しています';
  }
  document.querySelectorAll('[data-year]').forEach(function (b) {
    b.setAttribute('aria-pressed', String(b.getAttribute('data-year') === year));
  });
  document.querySelectorAll('[data-taxyear]').forEach(function (e) {
    e.textContent = year + '年';
  });
}

function syncKaigo(reset) {
  var n = Number(getPickerVal('num')) || 1;
  var mid = getPickerVal('age') === 'mid';
  var minK = mid ? 1 : 0;
  var maxK = mid ? n : n - 1;
  var cur = Number(getPickerVal('kaigoNum'));
  var next = (reset || n < 2 || isNaN(cur)) ? minK : Math.min(maxK, Math.max(minK, cur));
  setPickerVal('kaigoNum', String(next));
  if ($('kaigoRow')) $('kaigoRow').hidden = n < 2;
}

function showYearFields() {
  if (!byYear[year]) return;
  if ($('paid')) $('paid').value = byYear[year].paid;
  if ($('paidYotei')) $('paidYotei').value = byYear[year].paidYotei;
}

function showHouseFields() {
  if ($('houseFields')) $('houseFields').hidden = !hasOther;
  document.querySelectorAll('[data-other]').forEach(function (b) {
    b.setAttribute('aria-pressed', String((b.getAttribute('data-other') === '1') === hasOther));
  });
}

function keepValues() {
  if (byYear[year]) {
    ['paid', 'paidYotei'].forEach(function (id) {
      var box = $(id);
      if (box && !moneyField(box.value).err) byYear[year][id] = box.value;
    });
  }
  if ($('other') && !moneyField($('other').value).err) kept.other = $('other').value;
  if (!senjuFromTable && $('senju') && !moneyField($('senju').value).err) kept.senju = $('senju').value;
  if (manual) {
    KUBUN_LIST.forEach(function (k) {
      FIELD_LIST.forEach(function (f) {
        var box = $('r_' + k + '_' + f);
        if (box && !rateError(f, box.value)) manualRates[k][f] = box.value;
      });
    });
  }
}

function saveSettings() {
  if (!dataReady()) return;
  keepValues();
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
      rateVersion: CHECK_DATA.rateVersion,
      taxVersion: CHECK_DATA.taxVersion,
      year: chosenYear,
      n: getPickerVal('num'),
      jigyoRate: getPickerVal('jigyoRate'),
      kaigoNum: getPickerVal('kaigoNum'),
      age: getPickerVal('age'),
      byYear: byYear,
      senju: kept.senju,
      hasOther: hasOther,
      other: kept.other,
      earners: getPickerVal('earners'),
      pref: pref,
      manual: manual,
      manualRates: manualRates
    }));
  } catch (e) {}
}

function fillRates() {
  var row = findPrefRow(pref);
  var hasPrefData = Boolean(row && !row.noData);
  KUBUN_LIST.forEach(function (k) {
    FIELD_LIST.forEach(function (f) {
      var box = $('r_' + k + '_' + f);
      var span = $('v_' + k + '_' + f);
      if (box) {
        var val = manual
          ? (manualRates[k] ? manualRates[k][f] : '')
          : (hasPrefData ? (f === 'rate' ? row[k][f].toFixed(2) : row[k][f].toLocaleString('ja-JP')) : '');
        box.value = val;
      }
      if (span) {
        span.textContent = hasPrefData
          ? (f === 'rate' ? row[k][f].toFixed(2) : row[k][f].toLocaleString('ja-JP'))
          : '';
      }
    });
  });
}

function applySettings(s) {
  chosenYear = (s.year && CHECK_DATA.years[s.year]) ? s.year : '';
  year = chosenYear || autoYear();
  byYear = JSON.parse(JSON.stringify(s.byYear));
  hasOther = s.hasOther === true;
  manualRates = JSON.parse(JSON.stringify(s.manualRates));
  kept = {
    other: typeof s.other === 'string' ? s.other : '',
    senju: typeof s.senju === 'string' ? s.senju : '0'
  };
  pref = typeof s.pref === 'string' ? s.pref : '';
  manual = s.manual === true;
  senjuFromTable = false;
  senjuEdited = false;

  setPickerVal('pref', pref);
  setPickerVal('num', s.n || '1');
  setPickerVal('age', s.age || 'mid');
  setPickerVal('earners', s.earners === undefined ? '1' : s.earners);
  setPickerVal('jigyoRate', s.jigyoRate || '5');
  syncKaigo(true);
  if (s.kaigoNum !== undefined) {
    setPickerVal('kaigoNum', s.kaigoNum);
    syncKaigo(false);
  }
  fillDed();
  showYearFields();
  showHouseFields();
  if ($('other')) $('other').value = kept.other;
  if ($('senju')) $('senju').value = kept.senju;
  fillRates();
}

function loadSettings() {
  if (!dataReady()) return;
  updateToday();
  if ($('verNote')) {
    $('verNote').hidden = true;
    $('verNote').textContent = '';
  }
  var raw = null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch (e) {
    raw = null;
  }
  if (!raw) {
    applySettings(defaultSettings());
    return;
  }
  var s;
  try {
    s = JSON.parse(raw);
  } catch (e) {
    applySettings(defaultSettings());
    return;
  }
  if (!s || typeof s !== 'object' || Array.isArray(s)) {
    applySettings(defaultSettings());
    return;
  }
  if ((s.rateVersion !== undefined && typeof s.rateVersion !== 'string') ||
      (s.taxVersion !== undefined && typeof s.taxVersion !== 'string') ||
      typeof s.n !== 'string' || !/^[1-8]$/.test(s.n) ||
      (s.age !== 'u39' && s.age !== 'mid' && s.age !== 'o65') ||
      typeof s.hasOther !== 'boolean' ||
      typeof s.other !== 'string' || (s.other.trim() !== '' && Boolean(moneyField(s.other).err)) ||
      typeof s.earners !== 'string' || !/^[0-8]$/.test(s.earners) ||
      typeof s.senju !== 'string' || Boolean(moneyField(s.senju).err) ||
      typeof s.manual !== 'boolean' ||
      !s.byYear || typeof s.byYear !== 'object' || Array.isArray(s.byYear) ||
      !s.manualRates || typeof s.manualRates !== 'object' || Array.isArray(s.manualRates)) {
    applySettings(defaultSettings());
    return;
  }

  var cleanByYear = {};
  var yList = yearKeys();
  for (var yi = 0; yi < yList.length; yi++) {
    var yKey = yList[yi];
    var entry = s.byYear[yKey];
    if (entry === undefined) {
      cleanByYear[yKey] = { ded: null, paid: '350,000', paidYotei: '0' };
    } else {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry) ||
          typeof entry.paid !== 'string' || Boolean(moneyField(entry.paid).err) ||
          typeof entry.paidYotei !== 'string' || Boolean(moneyField(entry.paidYotei).err)) {
        applySettings(defaultSettings());
        return;
      }
      var validDed = (typeof entry.ded === 'number' && CHECK_DATA.years[yKey].deds.indexOf(entry.ded) >= 0) ? entry.ded : null;
      cleanByYear[yKey] = { ded: validDed, paid: entry.paid, paidYotei: entry.paidYotei };
    }
  }

  var cleanManualRates = {};
  for (var ki = 0; ki < KUBUN_LIST.length; ki++) {
    var k = KUBUN_LIST[ki];
    var srcK = s.manualRates[k];
    if (srcK === undefined) {
      cleanManualRates[k] = { rate: '', kin: '', byo: '', cap: '' };
    } else {
      if (!srcK || typeof srcK !== 'object' || Array.isArray(srcK)) {
        applySettings(defaultSettings());
        return;
      }
      cleanManualRates[k] = {};
      for (var fi = 0; fi < FIELD_LIST.length; fi++) {
        var f = FIELD_LIST[fi];
        var cell = srcK[f];
        if (cell === undefined) {
          cleanManualRates[k][f] = '';
        } else if (typeof cell !== 'string' || Boolean(rateError(f, cell))) {
          applySettings(defaultSettings());
          return;
        } else {
          cleanManualRates[k][f] = cell;
        }
      }
    }
  }

  var nNum = Number(s.n);
  var mid = s.age === 'mid';
  var minK = mid ? 1 : 0;
  var maxK = mid ? nNum : nNum - 1;
  var cleanKaigo = (typeof s.kaigoNum === 'string' && /^\d+$/.test(s.kaigoNum) && Number(s.kaigoNum) >= minK && Number(s.kaigoNum) <= maxK)
    ? String(Number(s.kaigoNum))
    : String(minK);
  var cleanJigyo = (typeof s.jigyoRate === 'string' && ['5', '4', '3', '0'].indexOf(s.jigyoRate) >= 0) ? s.jigyoRate : '5';
  var cleanYear = (typeof s.year === 'string' && s.year !== '' && Boolean(CHECK_DATA.years[s.year])) ? s.year : '';
  var cleanPref = (typeof s.pref === 'string' && Boolean(findPrefRow(s.pref))) ? s.pref : '';

  var clean = {
    rateVersion: CHECK_DATA.rateVersion,
    taxVersion: CHECK_DATA.taxVersion,
    year: cleanYear,
    n: s.n,
    jigyoRate: cleanJigyo,
    kaigoNum: cleanKaigo,
    age: s.age,
    byYear: cleanByYear,
    senju: s.senju,
    hasOther: s.hasOther,
    other: s.other,
    earners: s.earners,
    pref: cleanPref,
    manual: s.manual,
    manualRates: cleanManualRates
  };

  var rateChanged = typeof s.rateVersion === 'string' && s.rateVersion !== CHECK_DATA.rateVersion;
  var taxChanged = typeof s.taxVersion === 'string' && s.taxVersion !== CHECK_DATA.taxVersion;
  applySettings(clean);
  if (rateChanged && $('verNote')) {
    $('verNote').textContent = clean.manual
      ? '新しい通知書が届いたら、数字を直してください'
      : '料率と基準を新しい年度のものにしました';
    $('verNote').hidden = false;
  }
  if (rateChanged || taxChanged) {
    saveSettings();
  }
}

function resetSettings() {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch (e) {}
  if ($('verNote')) {
    $('verNote').hidden = true;
    $('verNote').textContent = '';
  }
  var keepTableSenju = Boolean(table && senjuFromTable && table.senjuYen !== undefined);
  applySettings(defaultSettings());
  if (keepTableSenju && $('senju')) {
    $('senju').value = table.senjuYen.toLocaleString('ja-JP');
    senjuFromTable = true;
  }
  dragBase = null;
  if ($('resetAsk')) $('resetAsk').hidden = true;
  if ($('resetDone')) $('resetDone').hidden = false;
  render();
}

function switchYear(next) {
  var y = String(next === undefined || next === null ? '' : next);
  if (!dataReady() || !CHECK_DATA.years[y]) return;
  keepValues();
  chosenYear = y;
  if (y !== year) {
    year = y;
    dragBase = null;
    showYearFields();
    fillDed();
  }
  if ($('resetDone')) $('resetDone').hidden = true;
  saveSettings();
  render();
}

function ratesFor(prefArg, manualArg, manualRatesArg) {
  var pName = prefArg === undefined ? pref : prefArg;
  var isMan = manualArg === undefined ? manual : Boolean(manualArg);
  var mRates = manualRatesArg === undefined ? manualRates : manualRatesArg;
  var row = findPrefRow(pName);
  var out = {};
  KUBUN_LIST.forEach(function (k) {
    if (!isMan) {
      if (row && !row.noData && row[k]) {
        out[k] = { rate: row[k].rate, kin: row[k].kin, byo: row[k].byo, cap: row[k].cap };
      } else {
        out[k] = { rate: null, kin: null, byo: null, cap: null };
      }
      return;
    }
    out[k] = {};
    FIELD_LIST.forEach(function (f) {
      var raw = (mRates && mRates[k] && mRates[k][f] !== undefined && mRates[k][f] !== null) ? String(mRates[k][f]) : '';
      if (raw.trim() === '') {
        out[k][f] = f === 'cap' ? defaultCapOf(row, k) : null;
      } else if (rateError(f, raw)) {
        out[k][f] = NaN;
      } else {
        out[k][f] = parseNum(raw, f === 'rate');
      }
    });
  });
  return out;
}

function useManual(on) {
  var next = (on === undefined || (typeof on === 'object' && on !== null)) ? true : Boolean(on);
  if (manual && !next) {
    keepValues();
    manual = false;
    fillRates();
  } else if (!manual && next) {
    keepValues();
    manual = true;
    fillRates();
  } else {
    fillRates();
  }
  if ($('resetDone')) $('resetDone').hidden = true;
  saveSettings();
  render();
}

function readSheet() {
  var row = findPrefRow(pref);
  var hasPrefData = Boolean(row && !row.noData);
  var n = Number(getPickerVal('num')) || 1;
  var kaigoNum = n < 2 ? (getPickerVal('age') === 'mid' ? 1 : 0) : (Number(getPickerVal('kaigoNum')) || 0);
  var domManual = {};
  var errors = false;
  var missing = 0;
  var fixed = 0;
  var fixedOK = true;

  KUBUN_LIST.forEach(function (k) {
    var used = k !== 'kaigo' || kaigoNum >= 1;
    var msgs = [];
    domManual[k] = {};
    FIELD_LIST.forEach(function (f) {
      var box = $('r_' + k + '_' + f);
      var span = $('v_' + k + '_' + f);
      var raw = box ? box.value : (manualRates[k] ? manualRates[k][f] : '');
      domManual[k][f] = raw;
      var bad = (manual && used) ? rateError(f, raw) : '';
      var lack = manual && used && f !== 'cap' && raw.trim() === '';
      if (bad) {
        msgs.push(bad);
        errors = true;
      }
      if (lack) missing++;
      if (box) {
        box.hidden = !manual;
        box.readOnly = !manual;
        box.classList.toggle('lack', lack);
        box.setAttribute('aria-invalid', String(Boolean(bad)));
        box.placeholder = (manual && f === 'cap') ? defaultCapOf(row, k).toLocaleString('ja-JP') : '';
      }
      if (span) {
        span.hidden = manual || !hasPrefData;
        if (!manual && hasPrefData) {
          span.textContent = f === 'rate' ? row[k][f].toFixed(2) : row[k][f].toLocaleString('ja-JP');
        }
      }
    });
    var errCell = $('e_' + k);
    if (errCell) {
      errCell.textContent = msgs.join('／');
      if (errCell.parentNode) errCell.parentNode.hidden = !msgs.length;
    }
  });

  var rates = ratesFor(pref, manual, domManual);
  if (manual && errors) {
    rates.iryo.rate = NaN;
  }

  KUBUN_LIST.forEach(function (k) {
    var used = k !== 'kaigo' || kaigoNum >= 1;
    if (!used) return;
    var kin = rates[k].kin;
    var byo = rates[k].byo;
    if (errors || kin === null || byo === null || isNaN(kin) || isNaN(byo)) {
      fixedOK = false;
    } else {
      fixed += kin * (k === 'kaigo' ? kaigoNum : n) + byo;
    }
  });

  var state = manual
    ? (errors ? 'error' : (missing ? 'missing' : 'ok'))
    : (!pref ? 'nopref' : (!hasPrefData ? 'nodata' : 'ok'));

  if ($('fixedSum')) $('fixedSum').textContent = fixedOK ? Math.round(fixed).toLocaleString('ja-JP') + '円' : '料率を入れると出ます';
  if ($('sheetBox')) $('sheetBox').hidden = !manual && !hasPrefData;
  if ($('toManual')) $('toManual').hidden = manual;
  if ($('toPref')) $('toPref').hidden = !manual;
  if ($('byoNote')) $('byoNote').hidden = !manual;
  if ($('capNote')) $('capNote').hidden = !manual;
  if ($('kidNote')) $('kidNote').hidden = !manual;
  if ($('missNote')) {
    $('missNote').hidden = !(manual && missing > 0);
    $('missNote').textContent = (manual && missing > 0) ? 'あと' + missing + 'つ入れると金額が出ます' : '';
  }
  if ($('prefNote')) $('prefNote').hidden = state !== 'nodata';

  return { rates: rates, state: state, missing: missing };
}

function rateNote(sheet) {
  if (sheet.state === 'nopref') return { text: '都道府県を選ぶと金額が出ます', btn: '都道府県を選ぶ', attr: 'data-pick', val: 'pref' };
  if (sheet.state === 'nodata') return { text: 'この県の料率は準備中です。通知書の数字を入れると金額が出ます', btn: '通知書の数字を入れる', attr: 'data-manual', val: '1' };
  if (sheet.state === 'error') return { text: '国保の料率に誤りがあります', btn: '開く', attr: 'data-sheet', val: '1' };
  return { text: '通知書の数字を、あと' + sheet.missing + 'つ入れると金額が出ます', btn: '入れる', attr: 'data-manual', val: '1' };
}

function readSettings(sheetArg) {
  var sheet = sheetArg || readSheet();
  syncKaigo(false);
  var f = {};
  ['paid', 'paidYotei', 'senju', 'other'].forEach(function (id) {
    var box = $(id);
    f[id] = moneyField(box ? box.value : '');
    var bad = Boolean(f[id].err && (id !== 'other' || hasOther));
    if (box) box.setAttribute('aria-invalid', String(bad));
    var errEl = $('err_' + id);
    if (errEl) {
      errEl.hidden = !bad;
      errEl.textContent = bad ? f[id].err : '';
    }
  });
  var n = Number(getPickerVal('num')) || 1;
  var mid = getPickerVal('age') === 'mid';
  var kaigoNum = n < 2 ? (mid ? 1 : 0) : Number(getPickerVal('kaigoNum'));
  var otherFilled = hasOther && !f.other.empty;
  return {
    f: f,
    otherMissing: hasOther && f.other.empty,
    input: {
      D: dedOf(year).v,
      n: n,
      kaigo: mid,
      S: f.paid.v,
      W: f.senju.v,
      Y: f.paidYotei.v,
      rates: sheet.rates,
      pref: pref,
      std: CHECK_DATA.std,
      O: otherFilled ? f.other.v : 0,
      G: otherFilled ? Number(getPickerVal('earners')) : 0,
      jigyoRate: Number(getPickerVal('jigyoRate')),
      kaigoNum: kaigoNum,
      today: today,
      year: Number(year)
    }
  };
}

function fieldName(id) {
  var map = {
    profit: year + '年の利益の見込み',
    paid: year + '年に払った国保と年金の合計',
    paidYotei: year + '年に払った予定納税',
    senju: '軽減の判定に足す専従者給与',
    other: 'その所得の合計金額'
  };
  return map[id] || '';
}

function renderBottomNote() {
  if (!$('noteMain') || !dataReady()) return;
  var row = findPrefRow(pref);
  var known = !manual && Boolean(row && !row.noData);
  var nendo = CHECK_DATA.nendo;
  $('noteMain').textContent = nendo + '年度の基準' +
    (manual ? 'と自分で入れた料率' : (known ? 'と' + pref + 'の料率' : '')) +
    'を使った目安です。実際の金額は、お住まいの自治体・家族・ほかの所得や控除で変わります。';
}

function renderUsing(sheet) {
  var row = findPrefRow(pref);
  var known = !manual && Boolean(row && !row.noData);
  var unified = isUnifiedPref(row);
  var nendo = CHECK_DATA.nendo;
  var using = manual
    ? (sheet.state === 'ok' ? '自分で入れた料率で計算' : (sheet.state === 'missing' ? '国保の料率はまだ入っていません' : ''))
    : (!known ? '' : (unified ? pref + ' ' + nendo + '年度の料率で計算' : pref + 'の標準の料率（' + nendo + '年度）で計算'));

  $('using').hidden = !using;
  $('using').textContent = using;
  $('usingErr').hidden = sheet.state !== 'error';
  $('nendoNote').textContent = (Number(year) + 1) + '年度の料率と基準が決まるまでは、' + nendo + '年度のもので計算しています';

  var sub = $('usingSub');
  var showSub = known && !unified;
  sub.hidden = !showSub;
  sub.textContent = '';
  if (showSub) {
    if ((Number(getPickerVal('num')) || 1) >= 2) {
      sub.appendChild(document.createTextNode('家族がいる世帯では、実際より4割以上多く出ることがあります。通知書の数字を入れると、差が小さくなります'));
      sub.appendChild(makeBtn('link inline', '通知書の数字を入れる', 'data-manual', '1'));
    } else {
      sub.textContent = '市町村によって2割ほど違うことがあります';
    }
  }
}

var READ_ERRORS = {
  no_months: '月ごとの欄が見つかりませんでした。「損益計算書」の「月次推移表」を選んでください。',
  wrong_table: '売上・経費・利益の欄が見つかりませんでした。「損益計算書」の「月次推移表」を選んでください。',
  no_sheet: '「損益計算書」のシートが見つかりませんでした。「損益計算書」の「月次推移表」を選んでください。',
  empty_file: '表が入っていません。表を選ぶか、貼り付けてください。',
  empty_table: '表に金額が入っていません。金額が入っている表を選んでください。',
  bad_number: '表の中に読めない所がありました。会計ソフトから書き出したままの表を選んでください。',
  mixed_year: '表の中に読めない所がありました。会計ソフトから書き出したままの表を選んでください。',
  too_big: TOO_BIG,
  too_large: 'ファイルが大きすぎて読めません。「損益計算書」の「月次推移表」を選んでください。',
  broken: 'ファイルを読めませんでした。もう一度書き出すか、表の中身をコピーして貼り付けてください。',
  old_excel: 'この種類のファイルは読めません。CSV か Excel（.xlsx）のファイルを選んでください。',
  not_table: 'この種類のファイルは読めません。CSV か Excel（.xlsx）のファイルを選んでください。',
  no_excel_support: 'お使いのブラウザでは Excel のファイルを読めません。表の中身をコピーして貼り付けてください。'
};

function closeChoices() {
  if ($('readChoice')) $('readChoice').hidden = true;
  if ($('pasteBox')) $('pasteBox').hidden = true;
  if ($('askBox')) $('askBox').hidden = true;
  if ($('pasteArea')) $('pasteArea').value = '';
  if ($('readBtn')) $('readBtn').setAttribute('aria-expanded', 'false');
}

function beginRead() {
  readSeq += 1;
  pendingTable = null;
  table = null;
  if ($('readErr')) {
    $('readErr').hidden = true;
    $('readErr').textContent = '';
  }
  if ($('readInfo')) {
    $('readInfo').hidden = true;
    $('readInfo').textContent = '';
  }
  if ($('reviewLine')) $('reviewLine').hidden = true;
  if ($('monthBox')) $('monthBox').hidden = true;
  if ($('askBox')) $('askBox').hidden = true;
  if ($('review')) $('review').hidden = true;
  if ($('moreChecks')) $('moreChecks').hidden = true;
  if ($('checks')) $('checks').textContent = '';
  if ($('tbl')) $('tbl').textContent = '';
  if ($('tblBox')) $('tblBox').hidden = true;
  if ($('tblBtn')) $('tblBtn').setAttribute('aria-expanded', 'false');
  return readSeq;
}

function showReadError(code) {
  var msg = READ_ERRORS[code] || READ_ERRORS.broken;
  if ($('readErr')) {
    $('readErr').textContent = msg;
    $('readErr').hidden = false;
  }
}

function hasAmountUpTo(raw, months) {
  for (var i = 0; i < months; i++) {
    if ((raw.sales[i] !== null && raw.sales[i] !== 0) ||
        (raw.costs[i] !== null && raw.costs[i] !== 0)) {
      return true;
    }
  }
  return false;
}

function calcSenjuEst(raw, months) {
  if (!raw || !Array.isArray(raw.senju) || months < 1) return 0;
  var sum = 0;
  for (var i = 0; i < months; i++) {
    if (raw.senju[i] !== null && raw.senju[i] !== undefined) {
      sum += raw.senju[i];
    }
  }
  return sum > 0 ? Math.round((sum / months) * 12) : 0;
}

function renderReview(tbl, months, marks) {
  var list = Array.isArray(marks) ? marks : [];
  var items = (tbl && Array.isArray(tbl.items)) ? tbl.items : [];
  var checks = $('checks');
  $('reviewTitle').textContent = list.length > 0 ? '先に確かめたい月が' + list.length + '件あります' : '気になる月は見つかりませんでした';
  $('reviewLead').hidden = list.length === 0;
  $('moreChecks').hidden = list.length < 4;
  $('moreChecks').textContent = 'ほかの' + (list.length - 3) + '件を見る';
  if (checks) {
    checks.textContent = '';
    checks.hidden = list.length === 0;
    list.forEach(function (k) {
      var name = k.row === -1 ? '売上' : (items[k.row] ? items[k.row].name : '');
      var line;
      if (k.type === 'run') {
        line = k.month + '月から　' + name + 'が0円のまま';
      } else if (k.type === 'minus') {
        line = k.month + '月　' + name + 'がマイナス（' + yaku(k.value) + '）';
      } else if (k.type === 'spike') {
        line = k.month + '月　' + name + 'が急に増えた（' + yaku(k.value) + '）';
      } else {
        line = k.month + '月　' + name + 'が0円';
      }
      var item = el('li', '', line);
      item.hidden = checks.children.length >= 3;
      checks.appendChild(item);
    });
  }

  var tblWrap = $('tbl');
  if (!tblWrap || !tbl) return;
  tblWrap.textContent = '';
  var colMax = (table && table.raw === tbl && table.maxMonth) ? Math.max(table.maxMonth, months) : months;
  var cols = [];
  for (var m = 1; m <= colMax; m++) {
    if (tbl.sales && tbl.sales[m - 1] !== null && tbl.sales[m - 1] !== undefined) {
      cols.push(m);
    }
  }
  if (!cols.length) {
    for (var fb = 1; fb <= colMax; fb++) cols.push(fb);
  }

  var tableEl = el('table');
  var thead = el('thead');
  var headRow = el('tr');
  headRow.appendChild(el('th', '', '科目'));
  cols.forEach(function (mNum) {
    headRow.appendChild(el('th', '', mNum + '月'));
  });
  thead.appendChild(headRow);
  tableEl.appendChild(thead);

  var tbody = el('tbody');
  var rows = [{ rowIdx: -1, name: '売上', values: tbl.sales || [] }];
  items.forEach(function (it, idx) {
    rows.push({ rowIdx: idx, name: it.name, values: it.values || [] });
  });

  rows.forEach(function (rObj) {
    var tr = el('tr');
    tr.appendChild(el('th', '', rObj.name));
    cols.forEach(function (mNum) {
      var v = rObj.values[mNum - 1];
      var direct = null;
      var inRun = false;
      for (var mi = 0; mi < list.length; mi++) {
        var mk = list[mi];
        if (mk.row !== rObj.rowIdx) continue;
        if (mk.type !== 'run' && mk.month === mNum) direct = mk;
        if (mk.type === 'run' && v === 0 && mNum >= mk.month && mNum <= months) inRun = true;
      }
      var cls = direct
        ? (direct.type === 'minus' ? 'n' : (direct.type === 'spike' ? 'u' : 'z'))
        : (inRun ? 'z' : '');
      var txt = (v === null || v === undefined) ? '' : v.toLocaleString('ja-JP');
      var td = el('td', cls, txt);
      if (direct) {
        var tagText = direct.type === 'minus' ? 'マイナス' : (direct.type === 'spike' ? '急増' : '0円');
        td.appendChild(el('b', '', tagText));
      }
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
  tableEl.appendChild(tbody);
  tblWrap.appendChild(tableEl);
}

function askTableYear(tbl) {
  updateToday();
  pendingTable = tbl;
  if ($('readErr')) $('readErr').hidden = true;
  if ($('askThis')) $('askThis').textContent = today.y + '年（今年）の表';
  if ($('askLast')) $('askLast').textContent = (today.y - 1) + '年（去年）の表';
  if ($('askBox')) $('askBox').hidden = false;
}

function applyTable(tbl) {
  if (!tbl || !tbl.ok || !dataReady()) {
    showReadError((tbl && tbl.code) || 'broken');
    return;
  }
  updateToday();
  var est = estimateProfit(tbl, today);
  var noAmount = !hasAmountUpTo(tbl, est.months);
  var senjuEst = noAmount ? 0 : calcSenjuEst(tbl, est.months);
  if (!noAmount && (Math.abs(est.land) > MAX_YEN || Math.abs(senjuEst) > MAX_YEN)) {
    showReadError('too_big');
    return;
  }

  keepValues();
  closeChoices();
  if ($('readErr')) $('readErr').hidden = true;
  if ($('resetDone')) $('resetDone').hidden = true;

  var tblYearStr = String(tbl.year);
  var hasTargetYear = Boolean(tbl.year && CHECK_DATA.years[tblYearStr]);
  if (hasTargetYear && tblYearStr !== year) {
    year = tblYearStr;
    dragBase = null;
    showYearFields();
    fillDed();
  }
  var yearNote = (!tbl.year || hasTargetYear)
    ? ''
    : ('表は' + tbl.year + '年のものです。' + year + '年分の見込みとして入れました');

  uptoMax = est.maxMonth;
  var initNote = (!noAmount && est.months < est.usable)
    ? ((est.months + 1) + '月は売上が0円なので、' + est.months + '月までで計算しています')
    : '';

  table = {
    raw: tbl,
    forYear: year,
    months: est.months,
    maxMonth: est.maxMonth,
    usable: est.usable,
    sum: est.sum,
    adj: est.adj,
    land: est.land,
    gap: est.gap,
    noAmount: noAmount,
    yearNote: yearNote,
    note: initNote,
    senjuYen: (!noAmount && senjuEst > 0) ? senjuEst : undefined,
    markCount: 0
  };
  setPickerVal('upto', String(est.months));

  senjuEdited = false;
  if (!noAmount && senjuEst > 0) {
    if ($('senju')) $('senju').value = senjuEst.toLocaleString('ja-JP');
    senjuFromTable = true;
  } else if (senjuFromTable) {
    if ($('senju')) $('senju').value = kept.senju;
    senjuFromTable = false;
  }

  if (!noAmount && tbl.itemsOk) {
    var marks = findMarks(tbl.items, est.months, tbl.sales, est.usable, CHECK_DATA);
    table.markCount = marks.length;
    renderReview(tbl, est.months, marks);
  } else {
    renderReview(tbl, est.months, []);
  }

  if (!noAmount) {
    setProfit(est.land);
  } else {
    render();
  }
  scrollTop_('review');
}

function changeMonths(m) {
  if (!table || !table.raw || !dataReady()) return;
  var nextM = Math.round(Number(m));
  if (!isFinite(nextM) || nextM < 1) return;
  if (table.maxMonth && nextM > table.maxMonth) nextM = table.maxMonth;

  updateToday();
  var raw = table.raw;
  var est = estimateProfit(raw, today, nextM);
  var noAmount = !hasAmountUpTo(raw, est.months);
  var senjuEst = noAmount ? 0 : calcSenjuEst(raw, est.months);
  if (!noAmount && (Math.abs(est.land) > MAX_YEN || Math.abs(senjuEst) > MAX_YEN)) {
    showReadError('too_big');
    return;
  }

  if ($('readErr')) $('readErr').hidden = true;
  if ($('resetDone')) $('resetDone').hidden = true;

  table.months = est.months;
  table.usable = est.usable;
  table.sum = est.sum;
  table.adj = est.adj;
  table.land = est.land;
  table.gap = est.gap;
  table.noAmount = noAmount;
  table.note = (!noAmount && raw.sales[est.months - 1] === 0)
    ? (est.months + '月の売上が0円です。入力の途中なら、前の月までを選んでください')
    : '';
  setPickerVal('upto', String(est.months));

  if (!senjuEdited) {
    if (!noAmount && senjuEst > 0) {
      table.senjuYen = senjuEst;
      if ($('senju')) $('senju').value = senjuEst.toLocaleString('ja-JP');
      senjuFromTable = true;
    } else {
      table.senjuYen = undefined;
      if (senjuFromTable) {
        if ($('senju')) $('senju').value = kept.senju;
        senjuFromTable = false;
      }
    }
  }

  if (!noAmount && raw.itemsOk) {
    var marks = findMarks(raw.items, est.months, raw.sales, est.usable, CHECK_DATA);
    table.markCount = marks.length;
    renderReview(raw, est.months, marks);
  } else {
    table.markCount = 0;
    renderReview(raw, est.months, []);
  }

  if (!noAmount) {
    setProfit(est.land);
  } else {
    render();
  }
}

function handleParsedTable(res) {
  if (!res || !res.ok) {
    showReadError((res && res.code) || 'broken');
    return;
  }
  if (res.year === null || res.year === undefined) {
    askTableYear(res);
    return;
  }
  applyTable(res);
}

function readFileBytes(file) {
  if (file instanceof Uint8Array) return Promise.resolve(file);
  if (file instanceof ArrayBuffer) return Promise.resolve(new Uint8Array(file));
  if (ArrayBuffer.isView(file)) return Promise.resolve(new Uint8Array(file.buffer, file.byteOffset, file.byteLength));
  if (file && typeof file.arrayBuffer === 'function') {
    return Promise.resolve().then(function () { return file.arrayBuffer(); }).then(function (ab) {
      return ab instanceof Uint8Array ? ab : new Uint8Array(ab);
    });
  }
  if (typeof FileReader === 'function' && file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(new Uint8Array(reader.result)); };
      reader.onerror = function () { reject({ code: 'broken' }); };
      reader.readAsArrayBuffer(file);
    });
  }
  return Promise.reject({ code: 'broken' });
}

// 写真・動画・音声か。端末が種類の名前を付けないことがあるので、そのときはファイル名の終わりで見る
function isMediaFile(file) {
  var type = String(file.type || '');
  if (type) return /^(image|video|audio)\//.test(type);
  return /\.(jpe?g|png|gif|webp|bmp|heic|heif|avif|tiff?|mp4|mov|m4v|webm|3gp|avi|mkv|mp3|m4a|aac|wav|ogg)$/i.test(String(file.name || ''));
}

function onFile(file) {
  var seq = beginRead();
  function clearInput() {
    if ($('fileInput')) $('fileInput').value = '';
  }
  if (!file) {
    clearInput();
    showReadError('empty_file');
    return Promise.resolve();
  }
  // 選ぶ画面では種類を絞らない（スマホでCSVが灰色になるため）ので、写真などはここで断る
  if (isMediaFile(file)) {
    clearInput();
    showReadError('not_table');
    return Promise.resolve();
  }
  var knownLen = typeof file.size === 'number' ? file.size : (typeof file.byteLength === 'number' ? file.byteLength : null);
  if (knownLen !== null) {
    if (knownLen === 0) {
      clearInput();
      showReadError('empty_file');
      return Promise.resolve();
    }
    if (knownLen > 2000000) {
      clearInput();
      showReadError('too_large');
      return Promise.resolve();
    }
  }
  return readFileBytes(file).then(function (u8) {
    if (seq !== readSeq) return;
    if (!u8 || !(u8 instanceof Uint8Array)) {
      showReadError('broken');
      return;
    }
    if (u8.length === 0) {
      showReadError('empty_file');
      return;
    }
    if (u8.length > 2000000) {
      showReadError('too_large');
      return;
    }
    if (u8.length >= 4) {
      if (u8[0] === 0x50 && u8[1] === 0x4B && u8[2] === 0x03 && u8[3] === 0x04) {
        return readXlsx(u8).then(function (rows) {
          if (seq !== readSeq) return;
          handleParsedTable(readTable(rows, true));
        });
      }
      if (u8[0] === 0xD0 && u8[1] === 0xCF && u8[2] === 0x11 && u8[3] === 0xE0) {
        showReadError('old_excel');
        return;
      }
      if (u8[0] === 0x25 && u8[1] === 0x50 && u8[2] === 0x44 && u8[3] === 0x46) {
        showReadError('not_table');
        return;
      }
    }
    var text = decodeText(u8);
    if (text === null) {
      showReadError('broken');
      return;
    }
    if (/^[\s\u3000\uFEFF]*$/.test(text)) {
      showReadError('empty_file');
      return;
    }
    handleParsedTable(readTable(parseDelimited(text), false));
  }).catch(function (err) {
    if (seq !== readSeq) return;
    showReadError((err && typeof err.code === 'string') ? err.code : 'broken');
  }).then(function () {
    clearInput();
  });
}

function onPaste() {
  var seq = beginRead();
  var raw = $('pasteArea') ? String($('pasteArea').value || '') : '';
  if (raw.length > 200000) {
    showReadError('too_large');
    return;
  }
  if (/^[\s\u3000\uFEFF]*$/.test(raw)) {
    showReadError('empty_file');
    return;
  }
  try {
    var res = readPasted(raw);
    if (seq !== readSeq) return;
    handleParsedTable(res);
  } catch (err) {
    if (seq !== readSeq) return;
    showReadError((err && typeof err.code === 'string') ? err.code : 'broken');
  }
}

function renderRead(p, stale) {
  var t = table;
  var show = Boolean(t && t.forYear === year && !stale);
  var info = $('readInfo');
  if (!show) {
    if (info) {
      info.hidden = true;
      info.textContent = '';
    }
    if ($('reviewLine')) $('reviewLine').hidden = true;
    if ($('monthBox')) $('monthBox').hidden = true;
    if ($('review')) $('review').hidden = true;
    return;
  }

  info.hidden = false;
  info.textContent = '';

  if (t.noAmount) {
    if ($('monthBox')) $('monthBox').hidden = false;
    info.appendChild(el('p', '', t.months + '月までの分に金額が入っていません。金額がある月を選び直してください'));
    if (t.yearNote) info.appendChild(el('p', '', t.yearNote));
    if ($('reviewLine')) $('reviewLine').hidden = true;
    if ($('review')) $('review').hidden = true;
    return;
  }

  if (p.v !== t.land) {
    if ($('monthBox')) $('monthBox').hidden = true;
    info.appendChild(el('p', '', '自分で直した金額で計算しています'));
    info.appendChild(makeBtn('sub-btn', '表の見込み（' + yaku(t.land) + '）に戻す', 'data-restore', '1'));
  } else {
    if ($('monthBox')) $('monthBox').hidden = false;
    var mainLine;
    if (t.gap) {
      mainLine = 'この表は' + t.gap.from + '月〜' + t.gap.to + '月の分です。年末は' + yaku(t.land);
    } else if (t.months <= 11) {
      mainLine = t.months + '月までの利益' + yaku(t.sum) + '。このペースだと年末は' + yaku(t.land);
    } else {
      mainLine = '1年分の利益は' + yaku(t.land);
    }
    info.appendChild(el('p', '', mainLine));
    if (t.note) info.appendChild(el('p', '', t.note));
    if (t.yearNote) info.appendChild(el('p', '', t.yearNote));
  }

  if (!t.raw.itemsOk) {
    info.appendChild(el('p', '', '科目ごとの内訳は読み取れませんでした。利益の見込みは入れています'));
  }
  if (senjuFromTable && t.senjuYen) {
    info.appendChild(el('p', '', '表にある専従者給与 ' + yaku(t.senjuYen) + 'を、軽減の判定に足しました'));
    info.appendChild(makeBtn('sub-btn', '変更', 'data-go', 'senju'));
  }

  var showRev = Boolean(t.raw.itemsOk);
  if ($('review')) $('review').hidden = !showRev;
  $('reviewLine').hidden = !(showRev && t.markCount > 0);
  putText($('reviewLineText'), '見直したい月が' + t.markCount + '件あります（利益が変わることがあります）');
}

function render() {
  if (!dataReady()) {
    if ($('results')) $('results').hidden = true;
    if ($('otherMissing')) $('otherMissing').hidden = true;
    if ($('empty')) $('empty').hidden = false;
    if ($('emptyText')) $('emptyText').textContent = 'このページを読み込めませんでした。もう一度開き直してください';
    if ($('emptyGo')) $('emptyGo').hidden = true;
    return;
  }

  var p = profitState();
  var sheet = readSheet();
  var set = readSettings(sheet);
  renderBottomNote();

  $('profit').setAttribute('aria-invalid', String(Boolean(p.err)));
  $('err_profit').hidden = !p.err;
  $('err_profit').textContent = p.err;
  $('lossBtn').setAttribute('aria-pressed', String(loss));
  $('profitEcho').hidden = p.v === null;
  if (p.v !== null) {
    var echoVal = Math.abs(p.v) < 10000
      ? (p.v < 0 ? '−' : '') + Math.abs(p.v).toLocaleString('ja-JP') + '円'
      : yaku(p.v);
    $('profitEcho').textContent = '＝' + echoVal + (p.v < 0 ? '（赤字）' : '');
  }

  var stale = !p.empty && profitYear !== null && profitYear !== year;
  $('staleNote').hidden = !stale;
  $('staleNote').textContent = stale ? profitYear + '年分で入れた金額のままです。' + year + '年の見込みに直してください' : '';
  renderRead(p, stale);

  var stopAll = Boolean(p.err || p.empty || (hasOther && set.f.other.err) || set.f.senju.err);
  var bad = '';
  if (stopAll) {
    if (p.err) bad = 'profit';
    else if (p.empty) bad = 'empty';
    else if (hasOther && set.f.other.err) bad = 'other';
    else if (set.f.paid.err) bad = 'paid';
    else if (set.f.paidYotei.err) bad = 'paidYotei';
    else bad = 'senju';
  }

  $('empty').hidden = !bad;
  $('results').hidden = Boolean(bad);
  $('otherMissing').hidden = Boolean(bad) || !set.otherMissing;
  $('emptyText').textContent = !bad ? '' : (bad === 'empty' ? '利益の見込みを数字で入れてください' : '「' + fieldName(bad) + '」の数字を確かめてください');
  $('emptyGo').hidden = !bad || bad === 'empty';
  $('emptyGo').textContent = '直す欄へ';
  if (bad && bad !== 'empty') $('emptyGo').setAttribute('data-go', bad);
  else $('emptyGo').removeAttribute('data-go');
  if (bad) return;

  set.input.P = p.v;
  var r = calcAll(set.input, CHECK_DATA);
  var payBad = set.f.paid.err ? 'paid' : (set.f.paidYotei.err ? 'paidYotei' : '');
  renderUsing(sheet);
  renderHero(r, p.v, sheet, set.input, payBad);
  renderPay(r, sheet, set.input, payBad);
}

function renderHero(r, P, sheetArg, inputArg, payBadArg) {
  var sheet = sheetArg || readSheet();
  var set = inputArg ? null : readSettings(sheet);
  var input = inputArg || set.input;
  var payBad = payBadArg === undefined ? '' : payBadArg;

  var shown = r.lines.filter(function (l) { return l.reachable && (l.profitLine > 0 || l.within); });
  var next = null;
  var below = null;
  shown.forEach(function (l) {
    if (l.within) {
      if (!next) next = l;
    } else {
      below = l;
    }
  });
  var canCalc = Boolean(r.ratesOK && !payBad);

  renderMoney(r, P, sheet, payBad);

  $('heroTitle').textContent = next ? '【' + next.rate + '割軽減】の範囲です' : '国保の軽減対象外（通常の保険料）';

  renderBand(shown, next, P);

  // 主役（大きい字）をどちらのラインにするか
  var belowDiff = (below && canCalc) ? (burdenSen(r) - totalAt(input, floorSen(below.profitLine))) * 1000 : null;
  var belowNear = Boolean(below && (below.over <= 50000 || (belowDiff !== null && below.over <= belowDiff)));
  // 軽減が無く、一番上のラインから大きく超えている人はたたむ
  var far = Boolean(!next && below && below.over > 300000);
  var lead = '';
  if (next && next.remain === 0) lead = 'just';
  else if (next && next.remain <= 50000 && (!below || next.remain < below.over)) lead = 'next';
  else if (belowNear) lead = 'below';
  else if (next) lead = 'next';
  else if (below && !far) lead = 'below';
  if (far) lead = '';

  var big = $('heroBig');
  var sub = $('heroSub');
  big.textContent = '';
  sub.textContent = '';
  big.hidden = !lead;
  function bigParts(head, amount, tail) {
    big.appendChild(el('span', 'nb', head));
    if (amount) {
      big.appendChild(document.createTextNode(' '));
      big.appendChild(el('span', 'nb amt', amount));
    }
    if (tail) {
      big.appendChild(document.createTextNode(' '));
      big.appendChild(el('span', 'nb', tail));
    }
  }
  function subLine() {
    var p = el('p');
    Array.prototype.forEach.call(arguments, function (s, i) {
      if (i) p.appendChild(document.createTextNode(' '));
      p.appendChild(el('span', 'nb', s));
    });
    sub.appendChild(p);
  }
  function lineAt(l) {
    return l.rate + '割軽減の上限 ' + yaku(floorSen(l.profitLine));
  }
  if (lead === 'just') {
    bigParts(next.rate + '割軽減の上限', '', 'ちょうどです');
    big.className = 'hero-big just';
  } else {
    big.className = 'hero-big';
  }
  if (lead === 'next') {
    bigParts(next.rate + '割軽減の上限まで あと', nokori(next.remain), '');
  }
  if (lead === 'next' && next.remain > 50000 && next.increase !== null && next.increase > 0) {
    subLine('超えると割引が減り、', '国保が年 ' + yaku(next.increase) + '上がる目安');
  }
  if (lead === 'next' && below) {
    subLine('すぐ下の' + lineAt(below) + 'は', (below.over >= 500 ? yaku(below.over) : '少し') + ' 超えています');
  }
  if (lead === 'below') {
    bigParts(below.rate + '割軽減の上限を', below.over >= 500 ? yaku(below.over) : '少し', '超えています');
    if (next) subLine('次の' + lineAt(next) + 'まで', 'あと ' + nokori(next.remain));
    else if (belowNear) subLine('ここから先に、', '割引が減るラインはありません');
  }
  if (far) subLine(lineAt(below) + 'を', yaku(below.over) + ' 超えています');

  if (!far) bandOpen = false;
  $('lineBtn').hidden = !far;
  $('lineBtn').setAttribute('aria-expanded', String(far && bandOpen));
  $('lineBody').hidden = far && !bandOpen;

  var showTable = canCalc && !far && Boolean((next && next.remain <= 50000) || belowNear);
  renderCompare(r, P, input, below, next, lead, showTable);

  $('dragNote').hidden = dragBase === null;
  if (dragBase !== null) {
    var moved = P - dragBase;
    putText($('dragText'), '入れた利益 ' + yaku(dragBase) + 'から ' + (moved < 0 ? '−' : '＋') + (Math.abs(moved) / 10000).toLocaleString('ja-JP') + '万円');
    var dragDiff = $('dragDiff');
    dragDiff.hidden = !canCalc;
    if (canCalc) {
      var d = (senOf(P) - burdenSen(r)) - (senOf(dragBase) - totalAt(input, dragBase));
      putText(dragDiff, d === 0 ? '手元に残る目安は 変わりません' : '手元に残る目安は ' + yakuSen(Math.abs(d)) + ' ' + (d > 0 ? '多く' : '少なく') + 'なります');
    }
    $('dragBack').textContent = yaku(dragBase) + 'に戻す';
  }

  $('condText').textContent = (input.D ? '控除' + manText(input.D) : '控除なし') + '・' + input.n + '人' +
    (input.n >= 2 ? '（40〜64歳は' + input.kaigoNum + '人）' : '・' + ageLabel()) + 'で計算';
}

// 千円単位の整数。画面の引き算が必ず合うように、先に丸めてから引く
function senOf(yen) {
  return Math.round(yen / 1000);
}

function manNum(sen) {
  return (Math.abs(sen) / 10).toLocaleString('ja-JP', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

function cellNum(sen) {
  return (sen < 0 ? '−' : '') + manNum(sen);
}

function diffNum(sen) {
  return (sen > 0 ? '＋' : (sen < 0 ? '−' : '±')) + manNum(sen);
}

function totalAt(input, P) {
  var copy = {};
  Object.keys(input).forEach(function (k) { copy[k] = input[k]; });
  copy.P = P;
  return burdenSen(calcAll(copy, CHECK_DATA));
}

// その年の利益にかかる国保と税金（翌年の税金の前払い＝予定納税は入れない）。
// 内訳の行を足すと合計に合うように、項目ごとに千円に丸めてから足す
function burdenSen(r) {
  return senOf(r.kokuho) + senOf(r.shotoku) + senOf(r.jumin) + senOf(r.jigyo);
}

function yakuSen(sen) {
  return '約' + (sen < 0 ? '−' : '') + (Math.abs(sen) / 10).toLocaleString('ja-JP') + '万円';
}

// 主役：手元に残る目安（利益の見込み − 国保と税金）と内訳
function renderMoney(r, P, sheet, payBad) {
  var box = $('money');
  box.textContent = '';

  if (!r.ratesOK || payBad) {
    var note = payBad
      ? { text: '「' + fieldName(payBad) + '」の数字を確かめてください', btn: '直す欄へ', attr: 'data-go', val: payBad }
      : rateNote(sheet);
    var up = el('div', 'need-box');
    up.appendChild(el('p', '', note.text));
    up.appendChild(makeBtn('link', note.btn, note.attr, note.val));
    box.appendChild(up);
    return;
  }

  var profit = senOf(P);
  var cost = burdenSen(r);
  var keep = yakuSen(profit - cost);
  box.appendChild(el('p', keep.length >= 10 ? 'keep-big long' : 'keep-big', keep));

  var formula = el('p', 'formula');
  formula.appendChild(el('span', 'nb', '利益の見込み ' + yakuSen(profit)));
  formula.appendChild(document.createTextNode(' '));
  formula.appendChild(el('span', 'nb', '− 国保と税金 ' + yakuSen(cost)));
  box.appendChild(formula);

  var list = el('ul', 'items');
  [['国保', r.kokuho], ['所得税', r.shotoku], ['住民税', r.jumin], ['個人事業税', r.jigyo]].forEach(function (a) {
    if (senOf(a[1]) <= 0) return;
    var li = el('li');
    li.appendChild(el('span', '', a[0]));
    li.appendChild(el('span', 'nb', yakuSen(senOf(a[1]))));
    list.appendChild(li);
  });
  if (list.children.length) box.appendChild(list);

  if (r.yotei > 0) {
    var pre = el('div', 'yotei-box');
    var row = el('p', 'yotei-row');
    var name = el('span');
    name.appendChild(document.createTextNode('このほかに、'));
    name.appendChild(el('span', 'nb', '所得税の前払い（予定納税）'));
    row.appendChild(name);
    row.appendChild(el('span', 'nb', yakuSen(senOf(r.yotei * 2))));
    pre.appendChild(row);
    pre.appendChild(el('p', 'small', '次の年の税金の先払いなので、上の引き算には入れていません'));
    box.appendChild(pre);
  }

  box.appendChild(el('p', 'small', '国保と税金は、' + year + '年の利益にかかる1年分です。国民年金・消費税は入っていません'));
}

// 軽減の範囲の帯
function renderBand(shown, next, P) {
  var band = $('band');
  band.textContent = '';
  band.hidden = !shown.length;
  if (!shown.length) return;

  var first = shown[0].profitLine;
  var last = shown[shown.length - 1].profitLine;
  var gap = shown.length > 1 ? (last - first) / 2 : Math.max(first * 0.3, 200000);
  var lo = first - gap;
  var span = last + gap - lo;
  function pos(v) { return Math.min(100, Math.max(0, ((v - lo) / span) * 100)); }

  var at = pos(P);
  var label = P < 0 ? '赤字' : (senOf(P) / 10).toLocaleString('ja-JP') + '万円';
  var mark = el('div', 'band-mark');
  var left = at <= 60;
  var markText = el('span', left ? 'to-right' : 'to-left', left ? '▼ ' + label : label + ' ▼');
  markText.style.left = at + '%';
  mark.appendChild(markText);
  band.appendChild(mark);

  var bar = el('div', 'band-bar');
  var from = lo;
  var zones = shown.map(function (l) { return { line: l, to: l.profitLine }; });
  zones.push({ line: null, to: last + gap });
  zones.forEach(function (z) {
    var now = next ? z.line === next : z.line === null;
    var zone = el('div', now ? 'zone on' : 'zone');
    zone.style.width = ((z.to - from) / span) * 100 + '%';
    if (z.line) {
      zone.appendChild(el('span', '', z.line.rate + '割'));
      zone.appendChild(el('span', 'z-long', '軽減'));
    } else {
      zone.appendChild(el('span', 'z-long', '軽減'));
      zone.appendChild(el('span', '', 'なし'));
    }
    bar.appendChild(zone);
    from = z.to;
  });
  band.appendChild(bar);

  var nums = el('div', 'band-nums');
  shown.forEach(function (l) {
    var num = el('span', '', (floorSen(l.profitLine) / 10000).toLocaleString('ja-JP') + '万円');
    num.style.left = pos(l.profitLine) + '%';
    nums.appendChild(num);
  });
  band.appendChild(nums);
}

// きわどいときだけ出す比較（引き算の表）
function renderCompare(r, P, input, below, next, lead, show) {
  var box = $('compare');
  box.textContent = '';
  if (!show) return;

  var mode = 'before';
  if (((lead === 'next' || lead === 'just') && next.remain <= 50000) || !below) mode = 'after';

  function col(head, profit, t) {
    var p = senOf(profit);
    return { head: head, p: p, t: t, keep: p - t };
  }
  function manHead(yen) {
    return (yen < 0 ? '−' : '') + (Math.abs(senOf(yen)) / 10).toLocaleString('ja-JP') + '万円';
  }
  var nowWord = dragBase !== null ? '動かした' : '今の';
  var now = col([nowWord, manHead(P)], P, burdenSen(r));
  var cols = [now];
  var sentence = '';

  if (mode === 'before') {
    var limit = col(['上限の', manHead(floorSen(below.profitLine))], floorSen(below.profitLine), totalAt(input, floorSen(below.profitLine)));
    cols = [limit, now];
    var d1 = now.t - limit.t;
    var head1 = '上限（利益 約' + manHead(floorSen(below.profitLine)) + '）のとき';
    sentence = d1 === 0
      ? head1 + 'と、国保と税金は変わりません'
      : head1 + 'と比べて、国保と税金が 年 ' + yakuSen(Math.abs(d1)) + ' ' + (d1 > 0 ? '増えて' : '減って') + 'いる状態です';
  } else if (mode === 'after') {
    var overP = next.profitLine + 1000;
    var after = col(['上限を', '超えた直後'], overP, totalAt(input, overP));
    cols = [now, after];
    var d2 = after.t - now.t;
    var head2 = '利益が 約' + manHead(overP) + ' ';
    sentence = d2 === 0
      ? head2 + 'になっても、国保と税金は変わりません'
      : head2 + 'になると、国保と税金が 年 ' + yakuSen(Math.abs(d2)) + ' ' + (d2 > 0 ? '増えます' : '減ります');
  }
  if (sentence) {
    var leadP = el('p', 'cmp-lead');
    sentence.split(/(年 約[\d.,]+万円|約[\d.,]+万円|国保と税金が)/).forEach(function (s, i) {
      if (s) leadP.appendChild(i % 2 ? el('span', 'nb', s) : document.createTextNode(s));
    });
    box.appendChild(leadP);
  }

  var diff = null;
  if (cols.length === 2) {
    diff = { p: cols[1].p - cols[0].p, t: cols[1].t - cols[0].t, keep: cols[1].keep - cols[0].keep };
  }

  var tbl = el('table', 'cmp');
  var thead = el('thead');
  var hr = el('tr');
  hr.appendChild(el('th', 'cmp-unit', '（単位：万円）'));
  cols.forEach(function (c) {
    var th = el('th');
    th.appendChild(el('span', 'nb', c.head[0]));
    th.appendChild(el('br'));
    th.appendChild(el('span', 'nb', c.head[1]));
    hr.appendChild(th);
  });
  if (diff) hr.appendChild(el('th', '', '差'));
  thead.appendChild(hr);
  tbl.appendChild(thead);

  var tbody = el('tbody');
  [['利益', 'p', ''], ['− 国保と税金', 't', ''], ['＝ 手元に残る目安', 'keep', 'cmp-keep']].forEach(function (row) {
    var tr = el('tr', row[2]);
    tr.appendChild(el('th', '', row[0]));
    cols.forEach(function (c) { tr.appendChild(el('td', '', cellNum(c[row[1]]))); });
    if (diff) tr.appendChild(el('td', '', diffNum(diff[row[1]])));
    tbody.appendChild(tr);
  });
  tbl.appendChild(tbody);
  box.appendChild(tbl);
}

function stepProfit(step) {
  var cur = profitState().v;
  if (cur === null) return;
  if (dragBase === null) dragBase = cur;
  var v = cur + step;
  if (v < 0 && dragBase >= 0) v = 0;
  v = Math.max(-MAX_YEN, Math.min(MAX_YEN, v));
  if ($('readErr')) $('readErr').hidden = true;
  loss = v < 0;
  $('profit').value = Math.abs(v).toLocaleString('ja-JP');
  profitYear = year;
  if (v === dragBase) dragBase = null;
  render();
}

function scrollTop_(id) {
  var target = $(id);
  if (target && !target.hidden && typeof target.scrollIntoView === 'function') {
    target.scrollIntoView({ block: 'start' });
  }
}

function putText(e, text) {
  e.textContent = '';
  text.split(/(約−?[\d.,]+[億万千]*円)/).forEach(function (part, idx) {
    if (part) e.appendChild(idx % 2 ? el('span', 'nb', part) : document.createTextNode(part));
  });
  return e;
}

function itemName(n) {
  return n === '予定納税' ? '所得税の前払い（予定納税）' : n;
}

// 支払いの1年分（千円の単位）。項目ごとに丸めてから足す
function yearSen(r) {
  return senOf(r.kokuho) + senOf(r.shotoku3) + senOf(r.jumin) + senOf(r.jigyo) + senOf(r.yotei * 2);
}

function renderPay(r, sheetArg, inputArg, payBadArg) {
  var sheet = sheetArg || readSheet();
  var set = inputArg ? null : readSettings(sheet);
  var input = inputArg || set.input;
  var payBad = payBadArg === undefined ? '' : payBadArg;

  var payY = Number(year) + 1;
  var cur = r.cur;
  var n = input.n;
  var lastM = r.schedule.length ? r.schedule[r.schedule.length - 1].m : 0;
  var allPast = lastM > 0 && cur > lastM;
  var past = !allPast && r.schedule.some(function (s) { return s.m < cur; });
  var showTotal = Boolean(r.ratesOK && !payBad);
  var list = payBad ? [] : r.schedule;
  function ym(m) {
    return { y: payY + Math.floor((m - 1) / 12), m: ((m - 1) % 12) + 1 };
  }

  var from = ym(past ? cur : 3);
  $('payFrom').textContent = from.y + '年' + from.m + '月〜';
  $('payTo').textContent = (payY + 1) + '年3月';

  $('totalBox').hidden = !showTotal;
  $('needRate').hidden = showTotal;
  if (!showTotal) {
    var note = payBad
      ? { text: '「' + fieldName(payBad) + '」の数字を確かめてください', btn: '直す欄へ', attr: 'data-go', val: payBad }
      : rateNote(sheet);
    $('needText').textContent = note.text;
    var go = $('needGo');
    ['data-go', 'data-pick', 'data-manual', 'data-sheet'].forEach(function (a) { go.removeAttribute(a); });
    go.setAttribute(note.attr, note.val || '1');
    go.textContent = note.btn;
  }

  var total = $('total');
  var bd = $('breakdown');
  var box = $('save');
  total.textContent = '';
  bd.textContent = '';
  // 内訳は主役のカードにあるので、「これから払う分」を出すときだけ出す
  bd.hidden = !past;
  box.textContent = '';
  box.hidden = true;
  if (showTotal) {
    var src = past ? r.rest : r;
    if (past) {
      total.appendChild(el('small', 'nb', 'これから払う分'));
      total.appendChild(document.createTextNode(' '));
      total.appendChild(el('span', 'nb', yaku(r.rest.total)));
    } else {
      total.appendChild(el('small', 'nb', '1年分で'));
      total.appendChild(document.createTextNode(' '));
      total.appendChild(el('span', 'nb', yakuSen(yearSen(r))));
    }
    [
      ['国保', src.kokuho],
      ['所得税', src.shotoku3],
      ['住民税', src.jumin],
      ['個人事業税', src.jigyo],
      ['所得税の前払い（予定納税）', past ? r.rest.yotei : r.yotei * 2]
    ].filter(function (a) { return a[1] > 0; })
     .forEach(function (a, idx) {
       if (idx > 0) bd.appendChild(document.createTextNode(' ／ '));
       bd.appendChild(el('span', 'nb', a[0] + ' ' + yaku(a[1])));
     });

    var head = '';
    if (allPast) {
      head = 'この分の支払いの月は、すべて過ぎています';
    } else {
      var range = '';
      if (r.perMonth !== null) {
        var a = r.saveFrom;
        var b = r.saveTo;
        range = (a.y === b.y && a.m === b.m)
          ? a.y + '年' + a.m + '月に ' + yaku(r.perMonth)
          : a.y + '年' + a.m + '月〜' + (a.y === b.y ? '' : b.y + '年') + b.m + '月に 毎月 ' + yaku(r.perMonth);
      }
      if (r.thisMonth !== null) {
        head = '今月（' + ym(cur).m + '月）の支払い ' + yaku(r.thisMonth) + (range ? 'とは別に、' + range : 'が最後です');
      } else if (range) {
        head = '支払い用の取り分け目安：' + range;
      }
    }
    if (head) {
      box.hidden = false;
      box.appendChild(putText(el('span'), head));
      if (!allPast && r.perMonth !== null) {
        box.appendChild(el('span', 'save-sub', '別の口座などによけておくと、' + (r.shotoku3 > 0 && cur < 3 ? '3月の所得税から、' : '') + '下の一覧の支払いに足りる計算です'));
      }
      if (!allPast && cur <= 3) {
        box.appendChild(el('span', 'save-sub', payY + '年1〜3月に届いている前の年度の国保と住民税は、別に要ります'));
      }
    }
  }

  var anyMoney = showTotal || list.length > 0;
  $('totalNotes').hidden = !anyMoney || Boolean(payBad);
  $('moneyNotes').hidden = !anyMoney || Boolean(payBad);
  function setNote(id, show, textId, text) {
    $(id).hidden = !show;
    if (textId) putText($(textId), show ? text : '');
  }
  setNote('allYear', showTotal && past, 'allYear', '過ぎた月も入れた1年分の合計は ' + (showTotal ? yakuSen(yearSen(r)) : '') + 'です');
  setNote('otherNote', hasOther, 'otherNote', '自分の給与や年金、家族の収入にかかる国保と税金は入っていません。その分、実際は高くなります' + (n >= 2 && r.ratesOK ? '。家族の人数分の国保は入っています' : ''));
  setNote('yoteiNote', r.yotei > 0, 'yoteiNote', '所得税の前払い（予定納税 ' + yaku(r.yotei * 2) + '）は' + payY + '年分の前払いで、1年目だけ確定申告の分と重なります。払った分は、次の3月の所得税から引かれます（' + payY + '年の利益が大きく減るときは、減額の手続きもあります）');
  setNote('paidNote', r.I > CHECK_DATA.jumin.free, 'paidText', year + '年に払った国保と年金（' + yaku(input.S) + '）を税金の計算から引いています');
  setNote('yoteiPaidNote', r.shotoku > 0 || input.Y > 0, 'yoteiPaidText', year + '年に払った予定納税を' + yaku(input.Y) + 'として計算しています' +
    (input.Y > r.shotoku ? '。払った予定納税のほうが多いので、' + yaku(input.Y - r.shotoku) + 'は確定申告で戻る見込みです' : ''));
  var stdTaxMsg = '所得税と住民税は、配偶者控除・扶養控除がない場合の標準の金額です';
  $('stdTaxNote').textContent = stdTaxMsg;
  $('stdTaxNote').hidden = n < 2;

  var pre = [];
  if (n < 2) pre.push(stdTaxMsg);
  if (r.jigyo >= 1) pre.push('個人事業税は、仕事の種類によってかからないことがあります');
  if (n >= 2 && r.ratesOK) pre.push('お子さんがいる世帯は、国保がこれより低くなることがあります');
  $('preBtn').setAttribute('aria-expanded', String(preOpen));
  $('premise').hidden = !preOpen;
  $('premiseList').textContent = '';
  pre.forEach(function (t) { $('premiseList').appendChild(el('p', 'small', t)); });

  $('care').hidden = getPickerVal('age') !== 'o65' || Boolean(payBad);

  var mh = !list.length ? '' : (r.ratesOK ? '国保を払う月と回数は、市町村によって違います'
    : (cur <= 3 ? payY + '年1〜3月に届いている前の年度の国保と住民税は入っていません' : ''));
  $('monthsHead').textContent = mh;
  $('monthsHead').hidden = !mh;

  var ahead = list.filter(function (s) { return s.m >= cur; }).map(function (s) { return s.total; });
  var peak = ahead.length ? Math.max.apply(null, ahead) : 0;
  var hasPeak = ahead.length > 0 && (peak - Math.min.apply(null, ahead)) >= 1000;
  var ul = $('months');
  ul.textContent = '';
  list.forEach(function (s) {
    var d = ym(s.m);
    var isPast = s.m < cur;
    var top = !isPast && r.ratesOK && hasPeak && s.total === peak;
    var li = el('li', isPast ? 'past' : (top ? 'peak' : ''));
    var mHead = el('div', 'm-head');
    var left = el('span', '', d.y + '年' + d.m + '月');
    if (isPast) left.appendChild(el('span', 'tag', '過ぎた月'));
    if (top) left.appendChild(el('span', 'badge', 'いちばん多い月'));
    if (!r.ratesOK) left.appendChild(el('span', 'tag', '国保を除く'));
    mHead.appendChild(left);
    mHead.appendChild(el('span', '', yaku(s.total)));
    li.appendChild(mHead);
    li.appendChild(el('div', 'm-detail', s.items.map(function (i) { return itemName(i.name) + ' ' + yaku(i.yen); }).join('／')));
    if (s.m === 15) li.appendChild(el('div', 'm-note', payY + '年の利益にかかる所得税は入っていません'));
    ul.appendChild(li);
  });
}

function setProfit(v) {
  var empty = (v === '' || v === null || v === undefined);
  loss = !empty && v < 0;
  $('profit').value = empty ? '' : Math.abs(Math.round(v)).toLocaleString('ja-JP');
  profitYear = empty ? null : year;
  dragBase = null;
  render();
}

function toggleFold(id) {
  if (id === 'lineBody') {
    bandOpen = !bandOpen;
    render();
    return;
  }
  if (id === 'premise') {
    preOpen = !preOpen;
    render();
    return;
  }
  var box = $(id);
  if (!box) return;
  var nextOpen = Boolean(box.hidden);
  box.hidden = !nextOpen;
  var btn = document.querySelector('[data-fold="' + id + '"]');
  if (btn) btn.setAttribute('aria-expanded', String(nextOpen));
}

function scrollToEl(id) {
  var target = $(id);
  if (!target) return;
  if (typeof target.scrollIntoView === 'function') {
    target.scrollIntoView({ block: 'nearest' });
  }
}

function openFoldIfClosed(foldId) {
  var box = $(foldId);
  if (box && box.hidden) {
    box.hidden = false;
    var btn = document.querySelector('[data-fold="' + foldId + '"]');
    if (btn) btn.setAttribute('aria-expanded', 'true');
  }
}

function goTo(id) {
  var target = $(id);
  if (!target) return;
  for (var cur = target; cur && cur !== document.body; cur = cur.parentNode) {
    if (cur.id === 'detail' || cur.id === 'kSheet' || cur.id === 'tblBox' || cur.id === 'premise') {
      openFoldIfClosed(cur.id);
    }
  }
  scrollToEl(id);
  if (typeof target.focus === 'function') {
    target.focus();
  }
}

function openSheet() {
  openFoldIfClosed('kSheet');
  var body = $('rateBody');
  var firstBad = (manual && body) ? body.querySelector('input[aria-invalid="true"], input.lack') : null;
  if (firstBad && firstBad.id) {
    goTo(firstBad.id);
  } else if (manual && $('r_iryo_rate')) {
    goTo('r_iryo_rate');
  } else {
    scrollToEl('kSheetBtn');
  }
}

function openManual() {
  useManual(true);
  openSheet();
}

function buildYearBtns() {
  var wrap = $('yearBtns');
  if (!wrap || !dataReady()) return;
  wrap.textContent = '';
  yearKeys().forEach(function (y) {
    var b = el('button', '', y + '年分');
    b.type = 'button';
    b.setAttribute('data-year', y);
    b.setAttribute('aria-pressed', 'false');
    wrap.appendChild(b);
  });
}

function buildRateRows() {
  var tbody = $('rateBody');
  if (!tbody) return;
  tbody.textContent = '';
  var nendo = dataReady() ? CHECK_DATA.nendo : '';
  KUBUN_LIST.forEach(function (k) {
    var trHead = el('tr');
    var th = el('th', 'kubun', KUBUN_NAMES[k]);
    th.colSpan = 4;
    th.setAttribute('colspan', '4');
    trHead.appendChild(th);
    tbody.appendChild(trHead);

    if (k === 'kodomo') {
      var trKid = el('tr');
      trKid.id = 'kidNote';
      trKid.hidden = true;
      var tdKid = el('td', 'kid', nendo + '年度の通知書の数字を入れます（前の年度の通知書には「子ども分」がありません）');
      tdKid.colSpan = 4;
      tdKid.setAttribute('colspan', '4');
      trKid.appendChild(tdKid);
      tbody.appendChild(trKid);
    }

    var trIn = el('tr');
    FIELD_LIST.forEach(function (f) {
      var td = el('td');
      var inp = el('input');
      inp.type = 'text';
      inp.id = 'r_' + k + '_' + f;
      inp.setAttribute('inputmode', f === 'rate' ? 'decimal' : 'numeric');
      inp.setAttribute('autocomplete', 'off');
      inp.setAttribute('aria-label', KUBUN_NAMES[k] + 'の' + FIELD_NAMES[f]);
      var sp = el('span', 'sheet-val');
      sp.id = 'v_' + k + '_' + f;
      sp.hidden = true;
      td.appendChild(inp);
      td.appendChild(sp);
      trIn.appendChild(td);
    });
    tbody.appendChild(trIn);

    var trErr = el('tr');
    trErr.hidden = true;
    var tdErr = el('td', 'err');
    tdErr.id = 'e_' + k;
    tdErr.colSpan = 4;
    tdErr.setAttribute('colspan', '4');
    tdErr.setAttribute('role', 'alert');
    trErr.appendChild(tdErr);
    tbody.appendChild(trErr);
  });
}

function initStaticNotes() {
  if (!dataReady()) return;
  if ($('otherSubNote')) {
    $('otherSubNote').textContent = '給与の人は、年収ではなく、源泉徴収票の「給与所得控除後の金額」を入れます。65歳以上の人の年金は、所得から' +
      manText(CHECK_DATA.pensionDeduct65) + 'を引いて入れます';
  }
  if ($('earnersSubNote')) {
    $('earnersSubNote').textContent = '事業の売上だけの人は数えません。給与は年' + manText(CHECK_DATA.salaryMin) +
      '、年金は年' + manText(CHECK_DATA.pensionMin) + '（65歳以上は年' + manText(CHECK_DATA.pensionMin65) + '）を超える人だけ数えます';
  }
}

function hasPass() {
  var raw = null;
  try {
    raw = window.localStorage.getItem(PASS_KEY);
  } catch (e) {
    return false;
  }
  if (!raw || !/^\d{1,16}$/.test(raw)) return false;
  var left = Number(raw) - Date.now();
  return left > 0 && left <= PASS_MAX_MS;
}

function initApp() {
  var allowed = hasPass();
  if ($('gate')) $('gate').hidden = allowed;
  if ($('tool')) $('tool').hidden = !allowed;
  fitScale();
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('resize', fitScale);
  }
  if (!allowed) return;
  buildYearBtns();
  buildRateRows();
  initStaticNotes();

  ['ded', 'pref', 'num', 'age', 'kaigoNum', 'earners', 'jigyoRate', 'upto'].forEach(function (id) {
    var b = $(id);
    if (b) {
      b.addEventListener('click', function () { openPicker(id); });
    }
  });

  if ($('pickerClose')) $('pickerClose').addEventListener('click', closePicker);
  if ($('pickerBg')) {
    $('pickerBg').addEventListener('click', function (e) {
      if (e.target === $('pickerBg')) closePicker();
    });
  }
  document.addEventListener('keydown', function (e) {
    var bg = $('pickerBg');
    if (!bg || bg.hidden) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      highlightPickerOpt(activeOptIdx + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      highlightPickerOpt(activeOptIdx - 1);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closePicker();
    } else if ((e.key === 'Enter' || e.key === ' ') && e.target !== $('pickerClose')) {
      e.preventDefault();
      var btns = $('pickerList').querySelectorAll('.picker-opt');
      if (btns[activeOptIdx]) choosePickerOpt(activePickerId, btns[activeOptIdx].getAttribute('data-opt'));
    } else if (e.key === 'Tab') {
      var optBtns = $('pickerList').querySelectorAll('.picker-opt');
      var curOpt = optBtns[activeOptIdx] || optBtns[0];
      var closeBtn = $('pickerClose');
      if (e.target === closeBtn && curOpt) {
        e.preventDefault();
        curOpt.focus();
      } else if (closeBtn) {
        e.preventDefault();
        closeBtn.focus();
      }
    }
  });

  if ($('profit')) {
    $('profit').addEventListener('input', function () {
      if ($('readErr')) $('readErr').hidden = true;
      var minus = /^\s*[-−－ー―‐▲△–]+/;
      if (minus.test(this.value)) {
        loss = true;
        this.value = this.value.replace(minus, '');
      }
      profitYear = this.value.trim() === '' ? null : year;
      dragBase = null;
      render();
    });
    $('profit').addEventListener('change', function () {
      var minus = /^\s*[-−－ー―‐▲△–]+/;
      if (minus.test(this.value)) {
        loss = true;
        this.value = this.value.replace(minus, '');
      }
      var p = profitState();
      if (p.v !== null) this.value = Math.abs(p.v).toLocaleString('ja-JP');
      render();
    });
  }
  if ($('lossBtn')) {
    $('lossBtn').addEventListener('click', function () {
      loss = !loss;
      if ($('profit') && $('profit').value.trim() !== '') profitYear = year;
      dragBase = null;
      render();
    });
  }
  if ($('dragBack')) {
    $('dragBack').addEventListener('click', function () { setProfit(dragBase); });
  }
  if ($('readBtn')) {
    $('readBtn').addEventListener('click', function () {
      var open = $('readChoice') ? $('readChoice').hidden : false;
      closeChoices();
      if ($('readErr')) $('readErr').hidden = true;
      if ($('readChoice')) $('readChoice').hidden = !open;
      this.setAttribute('aria-expanded', String(open));
    });
  }
  if ($('readFileBtn')) {
    $('readFileBtn').addEventListener('click', function () {
      if ($('readErr')) $('readErr').hidden = true;
      if ($('askBox')) $('askBox').hidden = true;
      if ($('pasteBox')) $('pasteBox').hidden = true;
      if ($('fileInput')) $('fileInput').click();
    });
  }
  if ($('fileInput')) {
    $('fileInput').addEventListener('change', function () {
      var f = this.files && this.files[0];
      if (f) onFile(f);
    });
  }
  if ($('readPasteBtn')) {
    $('readPasteBtn').addEventListener('click', function () {
      if ($('readErr')) $('readErr').hidden = true;
      if ($('askBox')) $('askBox').hidden = true;
      if ($('pasteBox')) $('pasteBox').hidden = false;
      if ($('pasteArea')) $('pasteArea').focus();
    });
  }
  if ($('pasteGo')) {
    $('pasteGo').addEventListener('click', function () { onPaste(); });
  }
  if ($('pasteArea')) {
    $('pasteArea').addEventListener('input', function () {
      if ($('readErr')) $('readErr').hidden = true;
      if ($('askBox')) $('askBox').hidden = true;
    });
  }
  if ($('askThis')) {
    $('askThis').addEventListener('click', function () {
      if (!pendingTable) return;
      var t = pendingTable;
      pendingTable = null;
      t.year = today.y;
      applyTable(t);
    });
  }
  if ($('askLast')) {
    $('askLast').addEventListener('click', function () {
      if (!pendingTable) return;
      var t = pendingTable;
      pendingTable = null;
      t.year = today.y - 1;
      applyTable(t);
    });
  }
  if ($('toManual')) $('toManual').addEventListener('click', function () { useManual(true); });
  if ($('toPref')) $('toPref').addEventListener('click', function () { useManual(false); });
  if ($('resetBtn')) {
    $('resetBtn').addEventListener('click', function () {
      $('resetAsk').hidden = false;
      $('resetDone').hidden = true;
    });
  }
  if ($('resetNo')) $('resetNo').addEventListener('click', function () { $('resetAsk').hidden = true; });
  if ($('resetYes')) $('resetYes').addEventListener('click', function () { resetSettings(); });

  function onSettingInput(e) {
    var t = e.target;
    if (!t || !t.id) return;
    var id = t.id;
    if (id === 'profit' || id === 'pasteArea' || id === 'fileInput') return;
    if (id === 'senju') {
      senjuFromTable = false;
      senjuEdited = true;
    }
    if (e.type === 'change' && t.value.trim() !== '') {
      if (id === 'other' || id === 'paid' || id === 'paidYotei' || id === 'senju') {
        var mf = moneyField(t.value);
        if (!mf.err) t.value = mf.v.toLocaleString('ja-JP');
      } else if (/^r_/.test(id) && !/_rate$/.test(id)) {
        var fieldKey = id.split('_')[2];
        if (!rateError(fieldKey, t.value)) {
          var nv = parseNum(t.value);
          if (nv !== null) t.value = Math.round(nv).toLocaleString('ja-JP');
        }
      }
    }
    if ($('resetDone')) $('resetDone').hidden = true;
    saveSettings();
    render();
  }
  if ($('inputCard')) {
    $('inputCard').addEventListener('input', onSettingInput);
    $('inputCard').addEventListener('change', onSettingInput);
  }

  document.addEventListener('click', function (e) {
    for (var t = e.target; t && t !== document; t = t.parentNode) {
      if (!t.hasAttribute) continue;
      if (t.hasAttribute('data-fold')) { toggleFold(t.getAttribute('data-fold')); return; }
      if (t.hasAttribute('data-year')) { switchYear(t.getAttribute('data-year')); return; }
      if (t.hasAttribute('data-other')) {
        hasOther = t.getAttribute('data-other') === '1';
        showHouseFields();
        if ($('resetDone')) $('resetDone').hidden = true;
        saveSettings();
        render();
        return;
      }
      if (t.hasAttribute('data-sheet')) { openSheet(); return; }
      if (t.hasAttribute('data-manual')) { openManual(); return; }
      if (t.hasAttribute('data-pick')) {
        var pid = t.getAttribute('data-pick');
        goTo(pid);
        openPicker(pid);
        return;
      }
      if (t.hasAttribute('data-go')) { goTo(t.getAttribute('data-go')); return; }
      if (t.hasAttribute('data-restore')) { if (table) setProfit(table.land); return; }
      if (t.hasAttribute('data-step')) { stepProfit(Number(t.getAttribute('data-step'))); return; }
      if (t.id === 'toHero') { scrollTop_('hero'); return; }
      if (t.id === 'seeReview') { scrollTop_('review'); return; }
      if (t.id === 'moreChecks') {
        Array.prototype.forEach.call($('checks').children, function (li) { li.hidden = false; });
        t.hidden = true;
        return;
      }
    }
  });

  loadSettings();
  render();
}

initApp();
