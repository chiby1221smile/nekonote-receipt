'use strict';

function calcAll(input, data) {
  var d = data || (typeof CHECK_DATA !== 'undefined' ? CHECK_DATA : (typeof require === 'function' ? require('./rates.js') : null));
  if (!d) return null;

  var x = input || {};
  function v(a, def) { return (a === undefined || a === null) ? def : a; }

  var yearStr = String(v(x.year, d.nendo));
  var yearConf = (d.years && d.years[yearStr]) || (d.years && d.years[String(d.nendo)]);
  if (!yearConf) return null;

  var P = Math.round(v(x.P, 0));
  var D = v(x.D, yearConf.deds[0]);
  var n = v(x.n, 1);
  var kaigo = v(x.kaigo, true);
  var S = v(x.S, 0);
  var W = v(x.W, 0);
  var Y = v(x.Y, 0);
  var O = v(x.O, 0);
  var G = v(x.G, 0);
  var jigyoRate = v(x.jigyoRate, d.jigyo.rate);
  var kaigoNum = v(x.kaigoNum, kaigo ? 1 : 0);
  var std = v(x.std, d.std);

  var R;
  if (x.rates === undefined) {
    var defPref = null;
    for (var pi = 0; pi < d.prefs.length; pi++) {
      if (d.prefs[pi].name === '大阪府') { defPref = d.prefs[pi]; break; }
    }
    R = defPref;
  } else {
    R = x.rates;
  }

  var prefRow = null;
  if (x.pref && Array.isArray(d.prefs)) {
    for (var fi = 0; fi < d.prefs.length; fi++) {
      if (d.prefs[fi].name === x.pref) { prefRow = d.prefs[fi]; break; }
    }
  }

  var judgeBase = std.base + Math.max(G - 1, 0) * d.salaryAdd;
  var kubuns = ['iryo', 'shien', 'kaigo', 'kodomo'];

  function num(a) { return typeof a === 'number' && isFinite(a) && a >= 0; }
  function capOf(k) {
    var c = R && R[k] ? R[k].cap : null;
    if (c === undefined || c === null || c === '') {
      if (prefRow && prefRow[k] && num(prefRow[k].cap)) return prefRow[k].cap;
      return d.natCap[k];
    }
    return c;
  }

  var ratesOK = Boolean(R) && kubuns.every(function (k) {
    if (k === 'kaigo' && kaigoNum < 1) return true;
    var r = R[k];
    return Boolean(r) && num(r.rate) && r.rate <= d.rateMax && num(r.kin) && num(r.byo) && num(capOf(k));
  });

  function levelOf(jVal) {
    if (jVal <= judgeBase) return 7;
    if (jVal <= judgeBase + std.per5 * n) return 5;
    if (jVal <= judgeBase + std.per2 * n) return 2;
    return 0;
  }

  function kokuhoOf(profit) {
    if (!ratesOK) return null;
    var inc = Math.max(0, profit - D);
    var lv = levelOf(inc + W + O);
    var f10 = lv === 7 ? 3 : lv === 5 ? 5 : lv === 2 ? 8 : 10;
    var kBase = Math.max(0, inc - d.kokuhoBase);
    var sum = 0;
    kubuns.forEach(function (k) {
      if (k === 'kaigo' && kaigoNum < 1) return;
      var r = R[k];
      var kin = r.kin * (k === 'kaigo' ? kaigoNum : n);
      var own = (k === 'kaigo' && !kaigo) ? 0 : kBase;
      var yen = Math.floor((own * Math.round(r.rate * 100) + (kin + r.byo) * f10 * 1000) / 10000);
      sum += Math.min(yen, capOf(k));
    });
    return sum;
  }

  var I = Math.max(0, P - D);
  var J = I + W + O;
  var kokuho = kokuhoOf(P);

  var lines = [
    [7, judgeBase],
    [5, judgeBase + std.per5 * n],
    [2, judgeBase + std.per2 * n]
  ].map(function (a) {
    var profitLine = a[1] + D - W - O;
    var within = J <= a[1];
    var reachable = W + O <= a[1];
    return {
      rate: a[0],
      judgeLine: a[1],
      profitLine: profitLine,
      within: within,
      reachable: reachable,
      remain: within ? profitLine - P : 0,
      over: within || !reachable ? 0 : Math.max(0, P - profitLine),
      increase: ratesOK && reachable ? kokuhoOf(profitLine + 1) - kokuhoOf(profitLine) : null
    };
  });

  var basic = 0;
  for (var bi = 0; bi < yearConf.basic.length; bi++) {
    if (I <= yearConf.basic[bi].max) {
      basic = yearConf.basic[bi].amount;
      break;
    }
  }
  var t = Math.floor(Math.max(0, I - basic - S) / 1000) * 1000;
  var br = d.taxTable[d.taxTable.length - 1];
  for (var ti = 0; ti < d.taxTable.length; ti++) {
    if (d.taxTable[ti].limit === null || t < d.taxTable[ti].limit) {
      br = d.taxTable[ti];
      break;
    }
  }
  var baseTax = (t / 100) * br.rate - br.deduct;
  var shotoku = Math.floor((baseTax * yearConf.fukko) / 100000) * 100;

  var jm = d.jumin;
  var jb = Math.floor(Math.max(0, I - jm.basic - S) / 1000) * 1000;
  var adj = I <= jm.adjLimit ? Math.min(jm.adjMax, jb) : 0;
  var juminCity = Math.floor(((jb / 100) * jm.cityRate - (adj / 100) * jm.adjCity) / 100) * 100;
  var juminPref = Math.floor(((jb / 100) * jm.prefRate - (adj / 100) * jm.adjPref) / 100) * 100;
  var jumin = I <= jm.free ? 0 : juminCity + juminPref + jm.kintou;

  var pb = Math.floor(Math.max(0, P - d.jigyo.deduction) / 1000) * 1000;
  var jigyo = Math.floor(((pb / 100) * jigyoRate) / 100) * 100;
  var yotei = shotoku >= d.yoteiMin ? Math.floor(shotoku / 3 / 100) * 100 : 0;

  var map = {};
  function add(m, name, yen) {
    if (yen <= 0) return;
    if (!map[m]) map[m] = { m: m, total: 0, items: [] };
    map[m].total += yen;
    map[m].items.push({ name: name, yen: yen });
  }
  function split(months, name, yen) {
    var each = Math.floor(yen / months.length);
    var rem = yen - each * months.length;
    months.forEach(function (m, idx) {
      add(m, name, each + (idx === 0 ? rem : 0));
    });
  }

  var shotoku3 = Math.max(0, shotoku - Y);
  split(d.payMonths.shotoku, '所得税', shotoku3);
  split(d.payMonths.jumin, '住民税', jumin);
  if (ratesOK) split(d.payMonths.kokuho, '国保', kokuho);
  split(d.payMonths.jigyo, '個人事業税', jigyo);
  d.payMonths.yotei.forEach(function (m) { add(m, '予定納税', yotei); });

  var schedule = Object.keys(map).map(Number).sort(function (a, b) { return a - b; }).map(function (k) { return map[k]; });
  var total = ratesOK ? shotoku3 + jumin + kokuho + jigyo + yotei * d.payMonths.yotei.length : null;

  var payYear = Number(yearStr) + 1;
  var today = x.today;
  var cur = (today && isFinite(payYear) && today.y >= payYear) ? (today.y - payYear) * 12 + today.m : 1;

  var rest = { total: 0, kokuho: 0, shotoku3: 0, jumin: 0, jigyo: 0, yotei: 0 };
  var keys = { '国保': 'kokuho', '所得税': 'shotoku3', '住民税': 'jumin', '個人事業税': 'jigyo', '予定納税': 'yotei' };
  var thisMonth = null;
  schedule.forEach(function (s) {
    if (s.m < cur) return;
    if (cur >= 2 && s.m === cur) thisMonth = s.total;
    rest.total += s.total;
    s.items.forEach(function (item) { rest[keys[item.name]] += item.yen; });
  });
  if (!ratesOK) { rest.total = null; rest.kokuho = null; }

  var st = thisMonth !== null ? cur + 1 : cur;
  var paid = 0;
  var need = null;
  schedule.forEach(function (s) {
    if (s.m < st) return;
    paid += s.total;
    need = Math.max(need || 0, paid / Math.min(12, s.m - st + 1));
  });
  var perMonth = (total === null || need === null) ? null : Math.ceil(need / 1000) * 1000;
  function ym(m) { return { y: payYear + Math.floor((m - 1) / 12), m: (m - 1) % 12 + 1 }; }
  var lastMonth = schedule.length ? schedule[schedule.length - 1].m : null;

  return {
    I: I, J: J, level: levelOf(J), ratesOK: ratesOK, kokuho: kokuho, lines: lines,
    shotoku: shotoku, shotoku3: shotoku3, jumin: jumin, jigyo: jigyo, yotei: yotei,
    total: total, perMonth: perMonth, schedule: schedule,
    cur: cur, thisMonth: thisMonth, rest: rest,
    saveFrom: perMonth === null ? null : ym(st),
    saveTo: perMonth === null ? null : ym(Math.min(st + 11, lastMonth))
  };
}

calcAll.calcAll = calcAll;
if (typeof module !== 'undefined') module.exports = calcAll;
