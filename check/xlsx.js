'use strict';

var readXlsx = (function () {
  var MAX_FILE_BYTES = 2000000;
  var MAX_ENTRY_BYTES = 5000000;
  var MAX_ROWS = 2000;
  var MAX_COLS = 100;
  var MAX_CELL_TAGS = 250000;

  function xlsxError(code) {
    var e = new Error(code);
    e.code = code;
    e._known = true;
    return e;
  }

  function readU16(b, off) {
    return b[off] | (b[off + 1] << 8);
  }

  function readU32(b, off) {
    return (b[off] | (b[off + 1] << 8) | (b[off + 2] << 16) | (b[off + 3] << 24)) >>> 0;
  }

  function decodeXml(str) {
    if (!str || str.indexOf('&') === -1) return str || '';
    return str.replace(/&(?:#x([0-9a-fA-F]+)|#(\d+)|(lt|gt|quot|apos|amp));/g, function (full, hex, dec, named) {
      if (hex) {
        var cpHex = parseInt(hex, 16);
        return cpHex > 0 && cpHex <= 0x10FFFF ? String.fromCodePoint(cpHex) : '';
      }
      if (dec) {
        var cpDec = parseInt(dec, 10);
        return cpDec > 0 && cpDec <= 0x10FFFF ? String.fromCodePoint(cpDec) : '';
      }
      if (named === 'lt') return '<';
      if (named === 'gt') return '>';
      if (named === 'quot') return '"';
      if (named === 'apos') return "'";
      return '&';
    });
  }

  function getAttr(attrs, name) {
    var re = new RegExp('(?:^|\\s)' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')');
    var m = re.exec(attrs);
    if (!m) return null;
    return decodeXml(m[1] !== undefined ? m[1] : m[2]);
  }

  function getRelId(attrs) {
    var m = /(?:^|\s)(?:[A-Za-z0-9_.-]+:)?id\s*=\s*(?:"([^"]*)"|'([^']*)')/.exec(attrs);
    if (!m) return null;
    return decodeXml(m[1] !== undefined ? m[1] : m[2]);
  }

  function resolveZipPath(baseDir, target) {
    var raw = target.replace(/\\/g, '/');
    var combined = raw.charAt(0) === '/' ? raw.slice(1) : (baseDir + '/' + raw);
    var parts = combined.split('/');
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (!p || p === '.') continue;
      if (p === '..') out.pop();
      else out.push(p);
    }
    return out.join('/');
  }

  function inflateRaw(raw) {
    if (typeof DecompressionStream !== 'function') {
      return Promise.reject(xlsxError('no_excel_support'));
    }
    var ds;
    try {
      ds = new DecompressionStream('deflate-raw');
    } catch (e) {
      return Promise.reject(xlsxError('no_excel_support'));
    }
    var writer = ds.writable.getWriter();
    var reader = ds.readable.getReader();
    var writeErr = null;
    var writeDone = Promise.resolve()
      .then(function () { return writer.write(raw); })
      .then(function () { return writer.close(); })
      .catch(function (e) { writeErr = e || new Error('inflate'); });

    var chunks = [];
    var total = 0;
    function pump() {
      return reader.read().then(function (res) {
        if (res.done) {
          return writeDone.then(function () {
            if (writeErr) throw xlsxError('broken');
            var out = new Uint8Array(total);
            var off = 0;
            for (var i = 0; i < chunks.length; i++) {
              out.set(chunks[i], off);
              off += chunks[i].length;
            }
            return out;
          });
        }
        var chunk = res.value instanceof Uint8Array ? res.value : new Uint8Array(res.value);
        total += chunk.length;
        if (total > MAX_ENTRY_BYTES) {
          try { reader.cancel().catch(function () {}); } catch (_) {}
          throw xlsxError('too_large');
        }
        chunks.push(chunk);
        return pump();
      });
    }
    return pump().catch(function (e) {
      return writeDone.then(function () {
        if (e && e.code) throw e;
        throw xlsxError('broken');
      });
    });
  }

  function parseZipIndex(bytes) {
    if (bytes.length < 22) throw xlsxError('broken');
    var minOff = Math.max(0, bytes.length - 65557);
    var eocd = -1;
    for (var i = bytes.length - 22; i >= minOff; i--) {
      if (readU32(bytes, i) === 0x06054B50) {
        var cLen = readU16(bytes, i + 20);
        if (i + 22 + cLen <= bytes.length) {
          eocd = i;
          break;
        }
      }
    }
    if (eocd < 0) throw xlsxError('broken');
    var count = readU16(bytes, eocd + 10);
    var cdSize = readU32(bytes, eocd + 12);
    var cdOff = readU32(bytes, eocd + 16);
    if (cdOff === 0xFFFFFFFF || cdSize === 0xFFFFFFFF || cdOff + cdSize > eocd) {
      throw xlsxError('broken');
    }
    var utf8 = new TextDecoder('utf-8', { fatal: true });
    var map = {};
    var pos = cdOff;
    for (var n = 0; n < count; n++) {
      if (pos + 46 > cdOff + cdSize || readU32(bytes, pos) !== 0x02014B50) {
        throw xlsxError('broken');
      }
      var flags = readU16(bytes, pos + 8);
      if ((flags & 1) !== 0) throw xlsxError('old_excel');
      var method = readU16(bytes, pos + 10);
      var compSize = readU32(bytes, pos + 20);
      var uncompSize = readU32(bytes, pos + 24);
      var nameLen = readU16(bytes, pos + 28);
      var extraLen = readU16(bytes, pos + 30);
      var commentLen = readU16(bytes, pos + 32);
      var lfhOff = readU32(bytes, pos + 42);
      var nextPos = pos + 46 + nameLen + extraLen + commentLen;
      if (nextPos > cdOff + cdSize) throw xlsxError('broken');
      var name = utf8.decode(bytes.subarray(pos + 46, pos + 46 + nameLen)).replace(/^\/+/, '');
      map[name] = { method: method, compSize: compSize, uncompSize: uncompSize, lfhOff: lfhOff };
      pos = nextPos;
    }
    return map;
  }

  function findEntry(map, target) {
    if (Object.prototype.hasOwnProperty.call(map, target)) return map[target];
    var low = target.toLowerCase();
    var keys = Object.keys(map);
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].toLowerCase() === low) return map[keys[i]];
    }
    return null;
  }

  function extractXmlText(bytes, entry) {
    if (!entry) return Promise.reject(xlsxError('broken'));
    if (entry.uncompSize > MAX_ENTRY_BYTES) return Promise.reject(xlsxError('too_large'));
    var off = entry.lfhOff;
    if (off + 30 > bytes.length || readU32(bytes, off) !== 0x04034B50) {
      return Promise.reject(xlsxError('broken'));
    }
    var nLen = readU16(bytes, off + 26);
    var eLen = readU16(bytes, off + 28);
    var start = off + 30 + nLen + eLen;
    var end = start + entry.compSize;
    if (end > bytes.length) return Promise.reject(xlsxError('broken'));
    var slice = bytes.subarray(start, end);
    var p;
    if (entry.method === 0) {
      if (slice.length > MAX_ENTRY_BYTES) return Promise.reject(xlsxError('too_large'));
      p = Promise.resolve(slice);
    } else if (entry.method === 8) {
      p = inflateRaw(slice);
    } else {
      return Promise.reject(xlsxError('broken'));
    }
    return p.then(function (u8) {
      if (u8.length > MAX_ENTRY_BYTES) throw xlsxError('too_large');
      return new TextDecoder('utf-8', { fatal: true }).decode(u8);
    });
  }
  function parseWorkbook(wbXml, relsXml) {
    var sheetsMatch = /<(?:[A-Za-z0-9_.-]+:)?sheets\b[^>]*>([\s\S]*?)<\/(?:[A-Za-z0-9_.-]+:)?sheets>/.exec(wbXml);
    if (!sheetsMatch) throw xlsxError('no_sheet');
    var sheetBody = sheetsMatch[1];
    var sheetRe = /<(?:[A-Za-z0-9_.-]+:)?sheet\b([^>]*)\/?>/g;
    var sheets = [];
    var m;
    while ((m = sheetRe.exec(sheetBody)) !== null) {
      var nm = getAttr(m[1], 'name');
      var rid = getRelId(m[1]);
      if (nm !== null && rid !== null) sheets.push({ name: nm, rid: rid });
    }
    if (sheets.length === 0) throw xlsxError('no_sheet');

    var chosen = null;
    for (var i = 0; i < sheets.length; i++) {
      if (sheets[i].name === '損益計算書') { chosen = sheets[i]; break; }
    }
    if (!chosen) {
      var candidates = sheets.filter(function (s) {
        return s.name.indexOf('損益計算書') !== -1 && s.name.indexOf('貸借対照表') === -1;
      });
      if (candidates.length === 1) chosen = candidates[0];
    }
    if (!chosen && sheets.length === 1) {
      chosen = sheets[0];
    }
    if (!chosen) throw xlsxError('no_sheet');

    var relRe = /<(?:[A-Za-z0-9_.-]+:)?Relationship\b([^>]*)\/?>/g;
    var target = null;
    while ((m = relRe.exec(relsXml)) !== null) {
      var id = getAttr(m[1], 'Id');
      if (id === chosen.rid) {
        target = getAttr(m[1], 'Target');
        break;
      }
    }
    if (!target) throw xlsxError('broken');
    return resolveZipPath('xl', target);
  }

  function extractRunsText(xmlFragment) {
    var cleaned = xmlFragment.replace(/<(?:[A-Za-z0-9_.-]+:)?rPh\b[\s\S]*?<\/(?:[A-Za-z0-9_.-]+:)?rPh>/g, '');
    var tRe = /<(?:[A-Za-z0-9_.-]+:)?t\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:[A-Za-z0-9_.-]+:)?t>)/g;
    var parts = [];
    var tm;
    while ((tm = tRe.exec(cleaned)) !== null) {
      if (tm[1] !== undefined) parts.push(decodeXml(tm[1]));
    }
    return parts.join('');
  }

  function parseSharedStrings(xml) {
    if (!xml) return [];
    var list = [];
    var siRe = /<(?:[A-Za-z0-9_.-]+:)?si\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:[A-Za-z0-9_.-]+:)?si>)/g;
    var m;
    while ((m = siRe.exec(xml)) !== null) {
      list.push(m[1] === undefined ? '' : extractRunsText(m[1]));
    }
    return list;
  }

  function parseCellRef(ref) {
    if (!ref) return null;
    var m = /^([A-Za-z]+)(\d+)$/.exec(ref.trim());
    if (!m) return null;
    var letters = m[1].toUpperCase();
    var col = 0;
    for (var i = 0; i < letters.length; i++) {
      col = col * 26 + (letters.charCodeAt(i) - 64);
    }
    return { col: col - 1, row: parseInt(m[2], 10) - 1 };
  }

  function parseWorksheet(xml, sharedStrings) {
    var sd = /<(?:[A-Za-z0-9_.-]+:)?sheetData\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:[A-Za-z0-9_.-]+:)?sheetData>)/.exec(xml);
    if (!sd || sd[1] === undefined) return [];
    var body = sd[1];
    var grid = [];
    var rowRe = /<(?:[A-Za-z0-9_.-]+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:[A-Za-z0-9_.-]+:)?row>)/g;
    var nextRow = 0;
    var tagCount = 0;
    var rm;
    while ((rm = rowRe.exec(body)) !== null) {
      tagCount++;
      if (tagCount > MAX_CELL_TAGS) throw xlsxError('too_large');
      var rAttr = getAttr(rm[1], 'r');
      var rowIdx = (rAttr !== null && /^\d+$/.test(rAttr)) ? (parseInt(rAttr, 10) - 1) : nextRow;
      if (rowIdx < 0) rowIdx = nextRow;
      nextRow = rowIdx + 1;
      var rowContent = rm[2];
      if (!rowContent) continue;

      var cRe = /<(?:[A-Za-z0-9_.-]+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:[A-Za-z0-9_.-]+:)?c>)/g;
      var nextCol = 0;
      var cm;
      while ((cm = cRe.exec(rowContent)) !== null) {
        tagCount++;
        if (tagCount > MAX_CELL_TAGS) throw xlsxError('too_large');
        var cAttrs = cm[1];
        var cBody = cm[2] || '';
        var refObj = parseCellRef(getAttr(cAttrs, 'r'));
        var colIdx = refObj ? refObj.col : nextCol;
        var effRow = refObj && refObj.row >= 0 ? refObj.row : rowIdx;
        nextCol = colIdx + 1;
        if (!cBody) continue;

        var cType = getAttr(cAttrs, 't') || '';
        var val = '';
        if (cType === 'inlineStr') {
          var isMatch = /<(?:[A-Za-z0-9_.-]+:)?is\b[^>]*>([\s\S]*?)<\/(?:[A-Za-z0-9_.-]+:)?is>/.exec(cBody);
          val = isMatch ? extractRunsText(isMatch[1]) : '';
        } else {
          var vMatch = /<(?:[A-Za-z0-9_.-]+:)?v\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:[A-Za-z0-9_.-]+:)?v>)/.exec(cBody);
          if (!vMatch || vMatch[1] === undefined) continue;
          var rawV = decodeXml(vMatch[1]);
          if (cType === 's') {
            var sIdx = parseInt(rawV.trim(), 10);
            if (!isFinite(sIdx) || sIdx < 0 || sIdx >= sharedStrings.length) throw xlsxError('broken');
            val = sharedStrings[sIdx];
          } else if (cType === 'str' || cType === 'e') {
            val = rawV;
          } else if (cType === 'b') {
            val = rawV.trim() === '1' ? 'TRUE' : 'FALSE';
          } else {
            val = rawV.trim();
          }
        }

        if (val === '') continue;
        if (effRow >= MAX_ROWS || colIdx >= MAX_COLS) throw xlsxError('too_large');
        while (grid.length <= effRow) grid.push([]);
        var targetRow = grid[effRow];
        while (targetRow.length <= colIdx) targetRow.push('');
        targetRow[colIdx] = val;
      }
    }
    return grid;
  }

  function readXlsx(arrayBuffer) {
    return Promise.resolve().then(function () {
      var bytes = null;
      if (arrayBuffer instanceof Uint8Array) bytes = arrayBuffer;
      else if (arrayBuffer instanceof ArrayBuffer) bytes = new Uint8Array(arrayBuffer);
      else if (ArrayBuffer.isView(arrayBuffer)) bytes = new Uint8Array(arrayBuffer.buffer, arrayBuffer.byteOffset, arrayBuffer.byteLength);
      if (!bytes) throw xlsxError('broken');
      if (bytes.length === 0) throw xlsxError('empty_file');
      if (bytes.length > MAX_FILE_BYTES) throw xlsxError('too_large');
      if (bytes.length >= 4) {
        if (bytes[0] === 0xD0 && bytes[1] === 0xCF && bytes[2] === 0x11 && bytes[3] === 0xE0) throw xlsxError('old_excel');
        if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) throw xlsxError('not_table');
      }
      if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4B || bytes[2] !== 0x03 || bytes[3] !== 0x04) {
        throw xlsxError('broken');
      }
      if (typeof DecompressionStream !== 'function') {
        throw xlsxError('no_excel_support');
      }

      var entries = parseZipIndex(bytes);
      var wbEntry = findEntry(entries, 'xl/workbook.xml');
      var relsEntry = findEntry(entries, 'xl/_rels/workbook.xml.rels');
      if (!wbEntry || !relsEntry) throw xlsxError('broken');
      var ssEntry = findEntry(entries, 'xl/sharedStrings.xml');

      return Promise.all([
        extractXmlText(bytes, wbEntry),
        extractXmlText(bytes, relsEntry),
        ssEntry ? extractXmlText(bytes, ssEntry) : Promise.resolve(null)
      ]).then(function (parts) {
        var sheetPath = parseWorkbook(parts[0], parts[1]);
        var sheetEntry = findEntry(entries, sheetPath);
        if (!sheetEntry) throw xlsxError('broken');
        var sharedStrings = parseSharedStrings(parts[2]);
        return extractXmlText(bytes, sheetEntry).then(function (sheetXml) {
          return parseWorksheet(sheetXml, sharedStrings);
        });
      });
    }).catch(function (e) {
      if (e && e._known) throw e;
      throw xlsxError('broken');
    });
  }

  return readXlsx;
})();

readXlsx.readXlsx = readXlsx;
if (typeof module !== 'undefined') module.exports = readXlsx;
