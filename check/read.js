'use strict';

var decodeText, parseDelimited, findMonthHeader, readTable, readPasted, estimateProfit, findMarks;

(function () {
  var MAX_PASTE_ROWS = 2000;
  var MAX_PASTE_COLS = 100;
  var MAX_ABS_AMOUNT = 1000000000;
  var HEADER_SCAN_ROWS = 30;
  var ENG_MONTHS = {
    jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
    jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12
  };

  function toUint8(bytes) {
    if (bytes instanceof Uint8Array) return bytes;
    if (bytes instanceof ArrayBuffer) return new Uint8Array(bytes);
    if (ArrayBuffer.isView(bytes)) return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return null;
  }

  function normText(s) {
    return String(s === undefined || s === null ? '' : s)
      .normalize('NFKC')
      .replace(/[\s\u3000]+/g, '');
  }

  function excelSerialToYMD(serial) {
    if (serial < 61 || serial > 80000) return null;
    var z = serial - 25569 + 719468;
    var era = Math.floor(z / 146097);
    var doe = z - era * 146097;
    var yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
    var y = yoe + era * 400;
    var doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
    var mp = Math.floor((5 * doy + 2) / 153);
    var d = doy - Math.floor((153 * mp + 2) / 5) + 1;
    var m = mp + (mp < 10 ? 3 : -9);
    if (m <= 2) y += 1;
    return { y: y, m: m, d: d };
  }

  function parseMonthCell(raw, fromExcel) {
    var s = normText(raw);
    if (!s) return null;
    var m;
    m = /^([1-9]|1[0-2])月(?:度)?$/.exec(s);
    if (m) return { month: Number(m[1]), year: null, serial: false };

    m = /^(\d{4})([-/])(0?[1-9]|1[0-2])(?:\2(?:0?1))?$/.exec(s);
    if (m) {
      var y1 = Number(m[1]);
      if (y1 >= 1900 && y1 <= 2100) return { month: Number(m[3]), year: y1, serial: false };
    }

    m = /^(\d{4})年(0?[1-9]|1[0-2])月(?:度)?$/.exec(s);
    if (m) {
      var y2 = Number(m[1]);
      if (y2 >= 1900 && y2 <= 2100) return { month: Number(m[2]), year: y2, serial: false };
    }

    m = /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)-(\d{2})$/i.exec(s);
    if (m) {
      return { month: ENG_MONTHS[m[1].toLowerCase()], year: 2000 + Number(m[2]), serial: false };
    }

    if (fromExcel && /^\d{5}$/.test(s)) {
      var ymd = excelSerialToYMD(Number(s));
      if (ymd && ymd.d === 1 && ymd.y >= 1990 && ymd.y <= 2100) {
        return { month: ymd.m, year: ymd.y, serial: true };
      }
    }
    return null;
  }

  function parseAmountCell(raw) {
    var s = String(raw === undefined || raw === null ? '' : raw)
      .replace(/[０-９．（）＋ｅＥ]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
      .replace(/[,，\s\u3000円¥￥%％]/g, '');
    var pm = /^\(([+]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\)$/.exec(s);
    if (pm) {
      s = '-' + pm[1].replace(/^\+/, '');
    } else {
      s = s.replace(/^[−－ー―‐▲△–]/, '-').replace(/^\+/, '');
    }
    if (s === '' || s === '-') return { ok: true, value: 0 };
    if (!/^-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(s)) {
      return { ok: false, code: 'bad_number' };
    }
    var n = Number(s);
    if (!isFinite(n)) return { ok: false, code: 'too_big' };
    var rounded = Math.round(n);
    if (rounded === 0) rounded = 0;
    if (Math.abs(rounded) > MAX_ABS_AMOUNT) return { ok: false, code: 'too_big' };
    return { ok: true, value: rounded };
  }

  decodeText = function decodeText(bytes) {
    var u8 = toUint8(bytes);
    if (!u8) return null;
    if (u8.length >= 4) {
      if (u8[0] === 0x50 && u8[1] === 0x4B && u8[2] === 0x03 && u8[3] === 0x04) return null;
      if (u8[0] === 0xD0 && u8[1] === 0xCF && u8[2] === 0x11 && u8[3] === 0xE0) return null;
      if (u8[0] === 0x25 && u8[1] === 0x50 && u8[2] === 0x44 && u8[3] === 0x46) return null;
    }
    var hasBom = u8.length >= 3 && u8[0] === 0xEF && u8[1] === 0xBB && u8[2] === 0xBF;
    var body = hasBom ? u8.subarray(3) : u8;
    var str = null;
    try {
      str = new TextDecoder('utf-8', { fatal: true }).decode(body);
    } catch (_) {
      if (hasBom) return null;
      try {
        str = new TextDecoder('shift_jis', { fatal: true }).decode(body);
      } catch (_2) {
        return null;
      }
    }
    if (str.indexOf('\0') !== -1) return null;
    return str;
  };

  parseDelimited = function parseDelimited(text) {
    var s = String(text === undefined || text === null ? '' : text);
    if (s.charCodeAt(0) === 0xFEFF) s = s.slice(1);
    if (s === '') return [];
    if (s.length > 2000000) {
      var over = [];
      for (var oi = 0; oi <= MAX_PASTE_ROWS; oi++) over.push(['']);
      return over;
    }
    var sep = s.indexOf('\t') !== -1 ? '\t' : ',';
    var rows = [];
    var row = [];
    var cell = '';
    var inQuote = false;
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      if (inQuote) {
        if (ch === '"') {
          if (s.charAt(i + 1) === '"') { cell += '"'; i++; }
          else { inQuote = false; }
        } else if (ch === '\r') {
          cell += '\n';
          if (s.charAt(i + 1) === '\n') i++;
        } else {
          cell += ch;
        }
      } else if (ch === '"' && cell === '') {
        inQuote = true;
      } else if (ch === sep) {
        if (row.length <= MAX_PASTE_COLS) row.push(cell);
        cell = '';
      } else if (ch === '\r' || ch === '\n') {
        if (ch === '\r' && s.charAt(i + 1) === '\n') i++;
        if (row.length <= MAX_PASTE_COLS) row.push(cell);
        cell = '';
        rows.push(row);
        row = [];
        if (rows.length > MAX_PASTE_ROWS) return rows;
      } else {
        cell += ch;
      }
    }
    if (cell !== '' || row.length > 0) {
      if (row.length <= MAX_PASTE_COLS) row.push(cell);
      rows.push(row);
    }
    if (rows.length === 1 && rows[0].length === 1 && rows[0][0] === '') return [];
    return rows;
  };
  findMonthHeader = function findMonthHeader(rows, fromExcel) {
    if (!Array.isArray(rows) || rows.length === 0) return null;
    var isExcel = Boolean(fromExcel);
    var scanEnd = Math.min(rows.length, HEADER_SCAN_ROWS);
    var bestRow = -1;
    var bestRun = null;
    var bestAllRuns = null;

    for (var r = 0; r < scanEnd; r++) {
      var line = rows[r];
      if (!Array.isArray(line)) continue;
      var cells = [];
      for (var c = 0; c < line.length; c++) {
        var pm = parseMonthCell(line[c], isExcel);
        if (pm) cells.push({ col: c, month: pm.month, year: pm.year, serial: pm.serial });
      }
      if (cells.length < 2) continue;

      var runs = [];
      var cur = [cells[0]];
      for (var k = 1; k < cells.length; k++) {
        var prev = cur[cur.length - 1];
        var next = cells[k];
        var serialAdj = !next.serial || next.col === prev.col + 1;
        if (next.serial === prev.serial && serialAdj && next.month === prev.month + 1) {
          cur.push(next);
        } else {
          if (cur.length >= 2 || !cur[0].serial) runs.push(cur);
          cur = [next];
        }
      }
      if (cur.length >= 2 || !cur[0].serial) runs.push(cur);

      var longest = null;
      for (var ri = 0; ri < runs.length; ri++) {
        if (runs[ri].length >= 2 && (!longest || runs[ri].length > longest.length)) {
          longest = runs[ri];
        }
      }
      if (!longest) continue;

      if (longest.length === 12) {
        bestRow = r;
        bestRun = longest;
        bestAllRuns = runs;
        break;
      }
      if (!bestRun || longest.length > bestRun.length) {
        bestRow = r;
        bestRun = longest;
        bestAllRuns = runs;
      }
    }

    if (!bestRun) return null;

    var monthCols = [null, null, null, null, null, null, null, null, null, null, null, null];
    var runCols = {};
    for (var i = 0; i < bestRun.length; i++) {
      monthCols[bestRun[i].month - 1] = bestRun[i].col;
      runCols[bestRun[i].col] = true;
    }

    var mixedYear = false;
    var hasAnyYear = false;
    var firstYear = null;
    for (var j = 0; j < bestAllRuns.length; j++) {
      var grp = bestAllRuns[j];
      for (var g = 0; g < grp.length; g++) {
        if (grp[g].year !== null) {
          hasAnyYear = true;
          if (firstYear === null) firstYear = grp[g].year;
          else if (grp[g].year !== firstYear) mixedYear = true;
        }
      }
    }
    if (hasAnyYear) {
      for (var bi = 0; bi < bestRun.length; bi++) {
        if (bestRun[bi].year === null || bestRun[bi].year !== firstYear) mixedYear = true;
      }
    }

    var year = null;
    if (!mixedYear) {
      if (hasAnyYear) {
        year = firstYear;
      } else {
        var periodRe = /期間:[^(]*\((\d{4})\/\d{1,2}\/\d{1,2}[~〜]\d{4}\/\d{1,2}\/\d{1,2}\)/;
        for (var up = 0; up < bestRow; up++) {
          var upRow = rows[up];
          if (!Array.isArray(upRow)) continue;
          var joined = upRow.map(normText).join('');
          var ym = periodRe.exec(joined);
          if (ym) { year = Number(ym[1]); break; }
        }
      }
    }

    var hdrLine = rows[bestRow];
    var totalCol = null;
    var maxMonthCol = bestRun[bestRun.length - 1].col;
    for (var tc = maxMonthCol + 1; tc < hdrLine.length; tc++) {
      var tn = normText(hdrLine[tc]);
      if (tn === '合計' || tn === '期間累計' || tn === '期間残高') {
        totalCol = tc;
        break;
      }
    }

    return {
      row: bestRow,
      monthCols: monthCols,
      totalCol: totalCol,
      year: mixedYear ? null : year,
      mixedYear: mixedYear
    };
  };

  function parseRowMonths(row, monthCols) {
    var out = [null, null, null, null, null, null, null, null, null, null, null, null];
    for (var m = 0; m < 12; m++) {
      var c = monthCols[m];
      if (c === null) continue;
      var res = parseAmountCell(row[c]);
      if (!res.ok) return { ok: false, code: res.code };
      out[m] = res.value;
    }
    return { ok: true, values: out };
  }

  function rowHasName(row, nameColEnd, target) {
    for (var c = 0; c < nameColEnd; c++) {
      if (normText(row[c]) === target) return true;
    }
    return false;
  }

  function monthCellsAllEmpty(row, monthCols) {
    for (var m = 0; m < 12; m++) {
      var c = monthCols[m];
      if (c !== null && normText(row[c]) !== '') return false;
    }
    return true;
  }
  readTable = function readTable(rows, fromExcel) {
    if (!Array.isArray(rows) || rows.length === 0) return { ok: false, code: 'empty_file' };
    if (rows.length > MAX_PASTE_ROWS) return { ok: false, code: 'too_large' };
    var hasAnyText = false;
    for (var ri = 0; ri < rows.length; ri++) {
      var rLine = rows[ri];
      if (!Array.isArray(rLine)) continue;
      if (rLine.length > MAX_PASTE_COLS) return { ok: false, code: 'too_large' };
      if (!hasAnyText) {
        for (var ci = 0; ci < rLine.length; ci++) {
          if (normText(rLine[ci]) !== '') { hasAnyText = true; break; }
        }
      }
    }
    if (!hasAnyText) return { ok: false, code: 'empty_file' };

    var hdr = findMonthHeader(rows, fromExcel);
    if (!hdr) return { ok: false, code: 'no_months' };
    if (hdr.mixedYear) return { ok: false, code: 'mixed_year' };

    var firstMonthCol = null;
    for (var mi = 0; mi < 12; mi++) {
      if (hdr.monthCols[mi] !== null && (firstMonthCol === null || hdr.monthCols[mi] < firstMonthCol)) {
        firstMonthCol = hdr.monthCols[mi];
      }
    }
    if (firstMonthCol === null || firstMonthCol < 1) return { ok: false, code: 'wrong_table' };

    function findRow(target) {
      for (var r = hdr.row + 1; r < rows.length; r++) {
        if (Array.isArray(rows[r]) && rowHasName(rows[r], firstMonthCol, target)) return r;
      }
      return -1;
    }

    var kind = null;
    var salesIdx = -1, costsIdx = -1, profitIdx = -1;

    var mfS = findRow('売上高合計'), mfC = findRow('経費合計'), mfP = findRow('控除前所得金額');
    if (mfS >= 0 && mfC >= 0 && mfP >= 0) {
      kind = 'mf'; salesIdx = mfS; costsIdx = mfC; profitIdx = mfP;
    } else {
      var frS = findRow('収入金額計'), frC = findRow('経費計');
      var frP1 = findRow('控除前所得金額'), frP2 = findRow('控除前の所得金額'), frP3 = findRow('所得金額');
      var frP = frP1 >= 0 ? frP1 : (frP2 >= 0 ? frP2 : frP3);
      if (frS >= 0 && frC >= 0 && frP >= 0) {
        kind = 'freee'; salesIdx = frS; costsIdx = frC; profitIdx = frP;
      } else {
        var yaS = findRow('[売上]'), yaC = findRow('[経費]'), yaP = findRow('[控除前の所得金額]');
        if (yaS >= 0 && yaC >= 0 && yaP >= 0) {
          kind = 'yayoi'; salesIdx = yaS; costsIdx = yaC; profitIdx = yaP;
        }
      }
    }
    if (!kind) return { ok: false, code: 'wrong_table' };

    var sRes = parseRowMonths(rows[salesIdx], hdr.monthCols);
    if (!sRes.ok) return sRes;
    var cRes = parseRowMonths(rows[costsIdx], hdr.monthCols);
    if (!cRes.ok) return cRes;
    var pRes = parseRowMonths(rows[profitIdx], hdr.monthCols);
    if (!pRes.ok) return pRes;

    var salesAll = null, costsAll = null, profitAll = null;
    if (hdr.totalCol !== null) {
      var sa = parseAmountCell(rows[salesIdx][hdr.totalCol]);
      if (!sa.ok) return sa;
      var ca = parseAmountCell(rows[costsIdx][hdr.totalCol]);
      if (!ca.ok) return ca;
      var pa = parseAmountCell(rows[profitIdx][hdr.totalCol]);
      if (!pa.ok) return pa;
      salesAll = sa.value;
      costsAll = ca.value;
      profitAll = pa.value;
    }

    var allZero = true;
    for (var zi = 0; zi < 12; zi++) {
      if ((sRes.values[zi] !== null && sRes.values[zi] !== 0) ||
          (cRes.values[zi] !== null && cRes.values[zi] !== 0)) {
        allZero = false;
        break;
      }
    }
    if (allZero && hdr.totalCol !== null && (salesAll !== 0 || costsAll !== 0)) {
      allZero = false;
    }
    if (allZero) return { ok: false, code: 'empty_table' };

    var senju = null;
    var senjuIdx = findRow('専従者給与');
    if (senjuIdx >= 0) {
      var sjRes = parseRowMonths(rows[senjuIdx], hdr.monthCols);
      if (!sjRes.ok) return sjRes;
      if (hdr.totalCol !== null) {
        var sja = parseAmountCell(rows[senjuIdx][hdr.totalCol]);
        if (!sja.ok) return sja;
      }
      var hasSenjuVal = sjRes.values.some(function (v) { return v !== null && v !== 0; });
      if (hasSenjuVal) senju = sjRes.values;
    }

    var items = [];
    var sectionOk = true;

    if (kind === 'mf') {
      var mfSec = -1;
      for (var mr = hdr.row + 1; mr < costsIdx; mr++) {
        var mRow = rows[mr] || [];
        if (normText(mRow[0]) !== '経費') continue;
        var restEmpty = true;
        for (var mc = 1; mc < firstMonthCol; mc++) {
          if (normText(mRow[mc]) !== '') { restEmpty = false; break; }
        }
        if (restEmpty && monthCellsAllEmpty(mRow, hdr.monthCols)) { mfSec = mr; break; }
      }
      if (mfSec < 0) {
        sectionOk = false;
      } else {
        var cands = [];
        var hasParent = {};
        for (var mr2 = mfSec + 1; mr2 < costsIdx; mr2++) {
          var mRow2 = rows[mr2] || [];
          var rawB = firstMonthCol >= 2 ? String(mRow2[1] === undefined ? '' : mRow2[1]).trim() : '';
          var keyB = normText(rawB);
          if (!keyB) continue;
          var hasC = firstMonthCol >= 3 && normText(mRow2[2]) !== '';
          if (!hasC) hasParent[keyB] = true;
          cands.push({ row: mRow2, name: rawB, key: keyB, hasC: hasC });
        }
        var byKey = {};
        for (var ki = 0; ki < cands.length; ki++) {
          var cd = cands[ki];
          if (cd.hasC && hasParent[cd.key]) continue;
          var mrRes = parseRowMonths(cd.row, hdr.monthCols);
          if (!mrRes.ok) return mrRes;
          if (hdr.totalCol !== null) {
            var mta = parseAmountCell(cd.row[hdr.totalCol]);
            if (!mta.ok) return mta;
          }
          if (!byKey[cd.key]) {
            var copyVals = mrRes.values.slice();
            byKey[cd.key] = { name: cd.name, values: copyVals };
            items.push(byKey[cd.key]);
          } else {
            for (var mm = 0; mm < 12; mm++) {
              if (mrRes.values[mm] !== null) {
                byKey[cd.key].values[mm] += mrRes.values[mm];
                if (Math.abs(byKey[cd.key].values[mm]) > MAX_ABS_AMOUNT) {
                  return { ok: false, code: 'too_big' };
                }
              }
            }
          }
        }
      }
    } else if (kind === 'freee') {
      var frSec = -1;
      for (var fr = hdr.row + 1; fr < costsIdx; fr++) {
        var fRow = rows[fr] || [];
        var nonEmp = [];
        for (var fc = 0; fc < firstMonthCol; fc++) {
          var fn = normText(fRow[fc]);
          if (fn) nonEmp.push(fn);
        }
        if (nonEmp.length === 1 && nonEmp[0] === '経費' && monthCellsAllEmpty(fRow, hdr.monthCols)) {
          frSec = fr;
          break;
        }
      }
      var frStart = hdr.row + 1;
      if (frSec >= 0) {
        frStart = frSec + 1;
      } else {
        for (var upR = costsIdx - 1; upR > hdr.row; upR--) {
          var uRow = rows[upR] || [];
          var endsKei = false;
          for (var uc = firstMonthCol - 1; uc >= 0; uc--) {
            var un = normText(uRow[uc]);
            if (un) { endsKei = un.slice(-1) === '計'; break; }
          }
          if (endsKei) { frStart = upR + 1; break; }
        }
      }
      for (var fr2 = frStart; fr2 < costsIdx; fr2++) {
        var fRow2 = rows[fr2] || [];
        var rightRaw = '';
        for (var fc2 = firstMonthCol - 1; fc2 >= 0; fc2--) {
          if (normText(fRow2[fc2]) !== '') {
            rightRaw = String(fRow2[fc2]).trim();
            break;
          }
        }
        var rightNorm = normText(rightRaw);
        if (!rightNorm || rightNorm.slice(-1) === '計') continue;
        if (monthCellsAllEmpty(fRow2, hdr.monthCols)) continue;
        var frRes = parseRowMonths(fRow2, hdr.monthCols);
        if (!frRes.ok) return frRes;
        if (hdr.totalCol !== null) {
          var fta = parseAmountCell(fRow2[hdr.totalCol]);
          if (!fta.ok) return fta;
        }
        items.push({ name: rightRaw, values: frRes.values });
      }
    } else {
      for (var yr = costsIdx + 1; yr < rows.length; yr++) {
        var yRow = rows[yr] || [];
        var hitBracket = false;
        for (var yc = 0; yc < firstMonthCol; yc++) {
          if (normText(yRow[yc]).charAt(0) === '[') { hitBracket = true; break; }
        }
        if (hitBracket) break;
        var rawA = String(yRow[0] === undefined ? '' : yRow[0]).trim();
        if (normText(rawA) === '') {
          if (!monthCellsAllEmpty(yRow, hdr.monthCols)) sectionOk = false;
          continue;
        }
        var yrRes = parseRowMonths(yRow, hdr.monthCols);
        if (!yrRes.ok) return yrRes;
        if (hdr.totalCol !== null) {
          var yta = parseAmountCell(yRow[hdr.totalCol]);
          if (!yta.ok) return yta;
        }
        items.push({ name: rawA, values: yrRes.values });
      }
    }

    var itemsOk = sectionOk;
    for (var cm = 0; cm < 12 && itemsOk; cm++) {
      if (hdr.monthCols[cm] === null) continue;
      var mSum = 0;
      for (var ii = 0; ii < items.length; ii++) mSum += items[ii].values[cm];
      if (mSum !== cRes.values[cm]) itemsOk = false;
    }

    return {
      ok: true,
      kind: kind,
      year: hdr.year,
      sales: sRes.values,
      costs: cRes.values,
      profit: pRes.values,
      profitAll: profitAll,
      items: items,
      itemsOk: itemsOk,
      senju: senju
    };
  };
  // 会計ソフトの画面からコピーした表を、「名前＋月ごとの金額」の行に並べ直す。
  // 画面からコピーすると、名前と金額が別の行に分かれる（マネーフォワード）、
  // 1マスずつ別の行になる（freee）、見出しの行だけ1列ずれる（弥生）。
  // 金額の数が見出しの列の数と合わない行が1つでもあれば、読み違えないように null を返す。
  function reflowPasted(text) {
    var tokens = [];
    var lines = String(text).split(/\r\n|\r|\n/);
    for (var li = 0; li < lines.length; li++) {
      var parts = lines[li].split('\t');
      for (var pi = 0; pi < parts.length; pi++) {
        if (normText(parts[pi]) !== '') tokens.push({ text: parts[pi].trim(), line: li });
      }
    }

    var start = -1;
    var count = 0;
    for (var i = 0; i < tokens.length && count < 12; i++) {
      var first = parseMonthCell(tokens[i].text, false);
      if (!first) continue;
      var n = 1;
      while (i + n < tokens.length) {
        var nx = parseMonthCell(tokens[i + n].text, false);
        if (!nx || nx.month !== first.month + n) break;
        n++;
      }
      if (n >= 2 && n > count) { start = i; count = n; }
      i += n - 1;
    }
    if (start < 0) return null;

    var pos = start + count;
    while (pos < tokens.length && /^(?:決算整理|合計|期間累計|期間残高)$/.test(normText(tokens[pos].text))) pos++;
    var head = tokens.slice(start, pos).map(function (t) { return t.text; });

    function isAmount(t) {
      return /^[−－ー―‐–-]$/.test(t) || (/[0-9０-９]/.test(t) && parseAmountCell(t).ok);
    }

    var found = [];
    var names = [];
    while (pos < tokens.length) {
      if (!isAmount(tokens[pos].text)) {
        names.push(tokens[pos]);
        pos++;
        continue;
      }
      var amounts = [];
      var amountLine = tokens[pos].line;
      while (pos < tokens.length && isAmount(tokens[pos].text)) {
        amounts.push(tokens[pos].text);
        pos++;
      }
      if (names.length === 0 || amounts.length !== head.length) return null;
      var own = names.pop();
      for (var h = 0; h < names.length; h++) found.push({ name: names[h].text, amounts: null });
      names = [];
      found.push({ name: own.text, amounts: amounts, sameLine: own.line === amountLine });
      if (/^\[?(?:控除前の?)?所得金額\]?$/.test(normText(own.text))) break;
    }

    function indexOfName(name) {
      for (var f = 0; f < found.length; f++) {
        if (found[f].amounts && normText(found[f].name) === name) return f;
      }
      return -1;
    }
    var blanks = head.map(function () { return ''; });
    var costsAt = indexOfName('経費合計');
    if (costsAt < 0) {
      return [[''].concat(head)].concat(found.map(function (r) {
        return [r.name].concat(r.amounts || blanks);
      }));
    }

    // マネーフォワード：ファイルと同じ「区分・勘定科目・補助科目」の3列にそろえる。
    // 補助科目を開いた画面では、勘定科目は名前だけの行、補助科目は名前と金額が同じ行になる
    var itemsFrom = indexOfName('売上総利益') + 1;
    var hasSplit = false;
    for (var s1 = itemsFrom; s1 < costsAt; s1++) {
      if (found[s1].amounts && !found[s1].sameLine) hasSplit = true;
    }
    var out = [['', '', ''].concat(head)];
    for (var r1 = 0; r1 < found.length; r1++) {
      var rec = found[r1];
      if (itemsFrom > 0 && r1 === itemsFrom) out.push(['経費', '', ''].concat(blanks));
      if (!rec.amounts) continue;
      if (itemsFrom > 0 && r1 >= itemsFrom && r1 < costsAt) {
        var isSub = hasSplit && rec.sameLine;
        out.push(['', isSub ? '' : rec.name, isSub ? rec.name : ''].concat(rec.amounts));
      } else {
        out.push([rec.name, '', ''].concat(rec.amounts));
      }
    }
    return out;
  }

  readPasted = function readPasted(text) {
    var direct = readTable(parseDelimited(text), false);
    if (direct.ok || (direct.code !== 'no_months' && direct.code !== 'wrong_table')) return direct;
    var rows = reflowPasted(text);
    if (!rows) return direct;
    var again = readTable(rows, false);
    return (again.ok || again.code === 'empty_table') ? again : direct;
  };

  estimateProfit = function estimateProfit(table, today, months) {
    var hasYear = table && table.year !== null && table.year !== undefined;
    var limit = (today && hasYear && table.year >= today.y) ? Math.max(1, today.m - 1) : 12;

    var last = 0;
    for (var m = 12; m >= 1; m--) {
      var sv = table.sales[m - 1];
      var cv = table.costs[m - 1];
      if ((sv !== null && sv !== 0) || (cv !== null && cv !== 0)) {
        last = m;
        break;
      }
    }

    var usableRaw = Math.min(limit, last);
    var usable = Math.max(1, usableRaw);
    var maxMonth = (today && hasYear && table.year >= today.y) ? Math.min(last, today.m) : last;
    if (maxMonth < 1) maxMonth = 1;

    var chosen;
    if (months !== undefined && months !== null) {
      chosen = Number(months);
    } else {
      chosen = 0;
      for (var sm = usable; sm >= 1; sm--) {
        if (table.sales[sm - 1] !== null && table.sales[sm - 1] !== 0) {
          chosen = sm;
          break;
        }
      }
      if (chosen === 0) chosen = usable;
    }

    var sum = 0;
    var hasMissing = false;
    var firstPresent = null;
    var lastPresent = null;
    for (var i = 1; i <= chosen; i++) {
      var pv = table.profit[i - 1];
      if (pv === null || pv === undefined) {
        hasMissing = true;
      } else {
        sum += pv;
        if (firstPresent === null) firstPresent = i;
        lastPresent = i;
      }
    }

    var adj = 0;
    if (table.profitAll !== null && table.profitAll !== undefined) {
      var allSum = 0;
      for (var ai = 0; ai < 12; ai++) {
        if (table.profit[ai] !== null && table.profit[ai] !== undefined) {
          allSum += table.profit[ai];
        }
      }
      adj = table.profitAll - allSum;
    }

    var land = Math.round((sum / chosen) * 12) + adj;
    if (land === 0) land = 0;
    var gap = (hasMissing && firstPresent !== null) ? { from: firstPresent, to: lastPresent } : null;

    return {
      months: chosen,
      maxMonth: maxMonth,
      usable: usable,
      sum: sum,
      adj: adj,
      land: land,
      gap: gap
    };
  };

  findMarks = function findMarks(items, months, sales, usable, data) {
    var d = data || (typeof CHECK_DATA !== 'undefined' ? CHECK_DATA : (typeof require === 'function' ? require('./rates.js') : null));
    var rev = d && d.review;
    if (!rev) return [];

    var marks = [];
    var uEnd = (usable === undefined || usable === null) ? months : usable;
    if (Array.isArray(sales)) {
      var sLim = Math.min(uEnd, sales.length);
      for (var s = 1; s <= sLim; s++) {
        if (sales[s - 1] === 0) {
          marks.push({ row: -1, month: s, type: 'zero', value: 0 });
        }
      }
    }

    if (Array.isArray(items)) {
      items.forEach(function (item, row) {
        var vals = Array.isArray(item) ? item[1] : (item && item.values);
        if (!Array.isArray(vals)) return;
        var mLim = Math.min(months, vals.length);
        var present = [];
        for (var m = 1; m <= mLim; m++) {
          var v = vals[m - 1];
          if (v !== null && v !== undefined) present.push({ month: m, val: v });
        }
        var len = present.length;
        if (len <= 1) return;
        var anyNonZero = false;
        for (var nz = 0; nz < len; nz++) {
          if (present[nz].val !== 0) { anyNonZero = true; break; }
        }
        if (!anyNonZero) return;

        var zeros = 0;
        var filled = 0;
        while (zeros < len && present[len - 1 - zeros].val === 0) zeros++;
        while (zeros + filled < len && present[len - 1 - zeros - filled].val !== 0) filled++;
        var runIdx = (zeros >= 2 && filled >= 3) ? (len - zeros) : len;
        if (runIdx < len) {
          marks.push({ row: row, month: present[runIdx].month, type: 'run', value: 0 });
        }

        for (var idx = 0; idx < len; idx++) {
          var curVal = present[idx].val;
          var curMonth = present[idx].month;
          var otherSum = 0;
          var otherNonZero = 0;
          for (var oi = 0; oi < len; oi++) {
            if (oi === idx) continue;
            otherSum += present[oi].val;
            if (present[oi].val !== 0) otherNonZero++;
          }
          var otherCount = len - 1;
          var avg = otherSum / otherCount;
          if (curVal < 0) {
            marks.push({ row: row, month: curMonth, type: 'minus', value: curVal });
          } else if (curVal === 0 && idx < runIdx && avg > 0 && otherNonZero >= otherCount * rev.zeroRatio) {
            marks.push({ row: row, month: curMonth, type: 'zero', value: 0 });
          } else if (avg > 0 && curVal >= avg * rev.ratio && (curVal - avg) >= rev.diff) {
            marks.push({ row: row, month: curMonth, type: 'spike', value: curVal });
          }
        }
      });
    }

    return marks.sort(function (a, b) {
      return a.month - b.month || a.row - b.row;
    });
  };
})();

if (typeof module !== 'undefined') {
  module.exports = {
    decodeText: decodeText,
    parseDelimited: parseDelimited,
    findMonthHeader: findMonthHeader,
    readTable: readTable,
    readPasted: readPasted,
    estimateProfit: estimateProfit,
    findMarks: findMarks
  };
}
