(function () {
  'use strict';

  var DASH = '—';
  var FULL_SPACE = String.fromCharCode(0x3000);
  var FULL_SLASH = String.fromCharCode(0xFF0F);
  var CELL_MAX = 200;
  var PDF_MIME = 'application/pdf';
  var IMAGE_MIMES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
  var EXT_MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif', pdf: PDF_MIME };
  var ERROR_KEYS = { file_type: 'demo_file_type', file_too_big: 'demo_file_too_big', pdf_pages_over: 'demo_pdf_pages_over', limit_day: 'demo_limit_day' };
  var SAMPLE_BUTTONS = [['demo-btn-cafe', 'cafe'], ['demo-btn-stationery', 'stationery'], ['demo-btn-pdf', 'pdf']];
  var OWN_BUTTONS = ['demo-btn-camera', 'demo-btn-photo', 'demo-btn-pdfpick'];
  var demoMemoryUses = 0;
  var ui = null;

  var host = (typeof window !== 'undefined') ? window : (typeof globalThis !== 'undefined' ? globalThis : {});

  function demoGetConfig() {
    if (typeof window !== 'undefined' && window.RECEIPT_DEMO_CONFIG) return window.RECEIPT_DEMO_CONFIG;
    if (typeof RECEIPT_DEMO_CONFIG !== 'undefined') return RECEIPT_DEMO_CONFIG;
    return {};
  }

  // ---- pure parts (tested in node without a document) ----

  function demoIntOrNull(v) {
    return (typeof v === 'number' && isFinite(v) && Math.floor(v) === v) ? v : null;
  }

  function demoPad2(n) {
    return (n < 10 ? '0' : '') + String(n);
  }

  function demoCleanText(v) {
    if (typeof v === 'string') return v.slice(0, CELL_MAX);
    if (typeof v === 'number' && isFinite(v)) return String(v).slice(0, CELL_MAX);
    return '';
  }

  function demoFillPlaceholder(text, value) {
    var v = (value === undefined || value === null) ? '' : String(value);
    return String(text).replace(/\{[^{}]*\}/g, function () { return v; });
  }

  function demoFormatDate(row, noYearText) {
    var r = (row && typeof row === 'object') ? row : {};
    var y = demoIntOrNull(r.year);
    var m = demoIntOrNull(r.month);
    var d = demoIntOrNull(r.day);
    if (m === null || d === null) return DASH;
    var md = demoPad2(m) + '/' + demoPad2(d);
    if (y === null) {
      return (typeof noYearText === 'string' && noYearText) ? (md + FULL_SPACE + noYearText) : md;
    }
    return String(y) + '/' + md;
  }

  function demoFormatAmount(n) {
    if (typeof n !== 'number' || !isFinite(n)) return DASH;
    var v = Math.round(n);
    if (Math.abs(v) > 1e15) return DASH;
    var s = String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (v < 0 ? '-' : '') + s;
  }

  function demoRowToCells(row, labels, texts) {
    var r = (row && typeof row === 'object') ? row : {};
    var t = (texts && typeof texts === 'object') ? texts : {};
    var l = Array.isArray(labels) ? labels : [];
    var reasons = Array.isArray(r.reasons) ? r.reasons : [];
    var parts = [];
    var flagged = false;
    var i;
    for (i = 0; i < reasons.length; i++) {
      var key = reasons[i];
      if (typeof key !== 'string' || !/^reason_[a-z_]+$/.test(key)) continue;
      flagged = true;
      var tk = 'demo_' + key;
      if (Object.prototype.hasOwnProperty.call(t, tk) && typeof t[tk] === 'string' && t[tk]) {
        parts.push(demoFillPlaceholder(t[tk], t.pages));
      }
    }
    var dash = function (s) { return s ? s : DASH; };
    var texts6 = [
      demoFormatDate(r, t.demo_no_year),
      dash(demoCleanText(r.store)),
      demoFormatAmount(r.amount),
      dash(demoCleanText(r.payment)),
      dash(demoCleanText(r.category)),
      parts.length ? parts.join(FULL_SLASH) : DASH
    ];
    var cells = [];
    for (i = 0; i < texts6.length; i++) {
      cells.push({ label: (typeof l[i] === 'string') ? l[i] : '', text: texts6[i] });
    }
    return { cells: cells, flagged: flagged };
  }

  function demoReadUses(storage, cfg) {
    var stored = 0;
    try {
      var raw = storage.getItem(cfg.STORAGE_KEY);
      if (typeof raw === 'string') {
        var obj = JSON.parse(raw);
        if (obj && typeof obj.n === 'number' && isFinite(obj.n) && obj.n >= 0 && Math.floor(obj.n) === obj.n) stored = obj.n;
      }
    } catch (e) {
      return demoMemoryUses;
    }
    return Math.max(stored, demoMemoryUses);
  }

  function demoAddUse(storage, cfg) {
    var next = demoReadUses(storage, cfg) + 1;
    try {
      storage.setItem(cfg.STORAGE_KEY, JSON.stringify({ n: next }));
    } catch (e) {
      demoMemoryUses = next;
    }
    return next;
  }

  function demoScale(w, h, maxLong, minShort) {
    var longSide = Math.max(w, h);
    var shortSide = Math.min(w, h);
    var scale = 1;
    if (longSide > maxLong) {
      scale = maxLong / longSide;
      if (shortSide * scale < minShort) {
        scale = Math.min(1, minShort / shortSide);
      }
    }
    return scale;
  }

  function demoMimeOfFile(file) {
    var t = (file && typeof file.type === 'string') ? file.type.toLowerCase() : '';
    if (t) {
      if (t === PDF_MIME || IMAGE_MIMES.indexOf(t) !== -1) return t;
      return '';
    }
    var name = (file && typeof file.name === 'string') ? file.name.toLowerCase() : '';
    var m = /\.([a-z0-9]+)$/.exec(name);
    return (m && Object.prototype.hasOwnProperty.call(EXT_MIME, m[1])) ? EXT_MIME[m[1]] : '';
  }

  function demoCheckFile(file, cfg) {
    var mime = demoMimeOfFile(file);
    if (!mime) return { ok: false, key: 'demo_file_type' };
    if (mime === PDF_MIME) {
      var limit = Number(cfg.PDF_MAX_MB);
      if (file && typeof file.size === 'number' && file.size > limit * 1024 * 1024) {
        return { ok: false, key: 'demo_file_too_big', limit: String(limit) + 'MB' };
      }
      return { ok: true, kind: 'pdf', mime: mime };
    }
    return { ok: true, kind: 'image', mime: mime };
  }

  function demoErrorToKey(error) {
    if (typeof error === 'string' && Object.prototype.hasOwnProperty.call(ERROR_KEYS, error)) return ERROR_KEYS[error];
    return 'demo_error';
  }

  function demoBuildBody(mimeType, base64) {
    return JSON.stringify({ v: 1, mimeType: mimeType, data: base64 });
  }

  // ---- parts that touch the page ----

  function demoById(id) {
    return document.getElementById(id);
  }

  function demoGetStorage() {
    try {
      if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    } catch (e) { }
    return {
      getItem: function () { throw new Error('unavailable'); },
      setItem: function () { throw new Error('unavailable'); }
    };
  }

  function demoSetState(state) {
    if (ui && ui.app) ui.app.setAttribute('data-state', state);
  }

  function demoLimitReached() {
    return ui.uses >= Number(ui.cfg.MAX_USES);
  }

  function demoRefreshButtons() {
    var i;
    var btn;
    for (i = 0; i < SAMPLE_BUTTONS.length; i++) {
      btn = demoById(SAMPLE_BUTTONS[i][0]);
      if (btn) btn.disabled = ui.busy || !ui.samples[SAMPLE_BUTTONS[i][1]];
    }
    var limit = demoLimitReached();
    for (i = 0; i < OWN_BUTTONS.length; i++) {
      btn = demoById(OWN_BUTTONS[i]);
      if (btn) btn.disabled = ui.busy || limit;
    }
  }

  function demoSetBusy(flag) {
    if (!ui) return;
    ui.busy = !!flag;
    ui.app.setAttribute('aria-busy', ui.busy ? 'true' : 'false');
    demoRefreshButtons();
  }

  function demoRenderCount() {
    var el = demoById('demo-count');
    if (!el) return;
    var left = Math.max(0, Number(ui.cfg.MAX_USES) - ui.uses);
    el.textContent = demoFillPlaceholder(ui.texts.demo_own_count || '', left);
  }

  function demoResetInputs() {
    var a = demoById('demo-file-photo');
    var b = demoById('demo-file-pdf');
    var c = demoById('demo-file-camera');
    try {
      if (a) a.value = '';
      if (b) b.value = '';
      if (c) c.value = '';
    } catch (e) { }
  }

  // Touch devices (pointer: coarse) get the camera button as the main button; others keep the old layout.
  function demoApplyCameraLayout() {
    var coarse = false;
    try {
      coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    } catch (e) {
      coarse = false;
    }
    var camera = demoById('demo-btn-camera');
    if (!coarse || !camera) return;
    camera.hidden = false;
    var ids = ['demo-btn-photo', 'demo-btn-pdfpick'];
    for (var i = 0; i < ids.length; i++) {
      var b = demoById(ids[i]);
      if (b) b.classList.remove('demo-btn-main');
    }
  }

  function demoClearMessage() {
    var msg = demoById('demo-msg');
    if (!msg) return;
    while (msg.firstChild) msg.removeChild(msg.firstChild);
  }

  function demoFillNode(node, value) {
    if (node.nodeType === 3) {
      node.nodeValue = demoFillPlaceholder(node.nodeValue, value);
      return;
    }
    for (var c = node.firstChild; c; c = c.nextSibling) demoFillNode(c, value);
  }

  function demoShowMessage(key, value) {
    var msg = demoById('demo-msg');
    if (!msg) return;
    demoClearMessage();
    var src = document.querySelector('#demo-templates [data-demo-text="' + key + '"]');
    if (!src) return;
    var node = src.cloneNode(true);
    node.removeAttribute('data-demo-text');
    if (value !== undefined && value !== null) demoFillNode(node, value);
    msg.appendChild(node);
  }

  function demoHideResult() {
    var result = demoById('demo-result');
    var table = demoById('demo-table');
    if (result) result.hidden = true;
    if (table) {
      var body = table.getElementsByTagName('tbody')[0];
      while (body && body.firstChild) body.removeChild(body.firstChild);
    }
  }

  function demoShowResult(rows, missingPagesText, sampleKey) {
    var result = demoById('demo-result');
    var table = demoById('demo-table');
    if (!result || !table || !Array.isArray(rows)) return;
    var body = table.getElementsByTagName('tbody')[0];
    while (body.firstChild) body.removeChild(body.firstChild);
    var texts = {};
    var k;
    for (k in ui.texts) {
      if (Object.prototype.hasOwnProperty.call(ui.texts, k)) texts[k] = ui.texts[k];
    }
    texts.pages = (typeof missingPagesText === 'string') ? missingPagesText : '';
    var anyFlag = false;
    var i;
    var j;
    for (i = 0; i < rows.length; i++) {
      var made = demoRowToCells(rows[i], ui.labels, texts);
      var tr = document.createElement('tr');
      if (made.flagged) {
        tr.className = 'demo-flag';
        anyFlag = true;
      }
      for (j = 0; j < made.cells.length; j++) {
        var td = document.createElement('td');
        td.setAttribute('data-label', made.cells[j].label);
        td.textContent = made.cells[j].text;
        tr.appendChild(td);
      }
      body.appendChild(tr);
    }
    var check = demoById('demo-check');
    if (check) check.hidden = !anyFlag;
    var note = demoById('demo-sample-note');
    if (note) note.hidden = !sampleKey;
    for (i = 0; i < SAMPLE_BUTTONS.length; i++) {
      var img = demoById('demo-img-' + SAMPLE_BUTTONS[i][1]);
      if (img) img.hidden = (SAMPLE_BUTTONS[i][1] !== sampleKey);
    }
    result.hidden = false;
  }

  function demoShowSample(key) {
    if (!ui || ui.busy) return;
    var sample = ui.samples[key];
    if (!sample || !Array.isArray(sample.rows)) return;
    demoClearMessage();
    demoShowResult(sample.rows, sample.missingPagesText, key);
    demoSetState('sample');
    if (ui.endpoint && demoLimitReached()) demoShowMessage('demo_limit_browser');
  }

  function demoFail(key, value) {
    demoHideResult();
    demoSetState(key === 'demo_limit_day' ? 'limit-day' : 'error');
    demoShowMessage(key, value);
  }

  function demoSafe(fn) {
    return function () {
      try {
        return fn.apply(null, arguments);
      } catch (e) {
        demoSetBusy(false);
        demoResetInputs();
        demoFail('demo_error');
        return undefined;
      }
    };
  }

  function demoReadAsBase64(blob, cb) {
    try {
      var reader = new FileReader();
      reader.onload = function () {
        var s = (typeof reader.result === 'string') ? reader.result : '';
        var i = s.indexOf(',');
        cb(i >= 0 ? s.slice(i + 1) : '');
      };
      reader.onerror = function () { cb(''); };
      reader.readAsDataURL(blob);
    } catch (e) {
      cb('');
    }
  }

  function demoRawPayload(file, mime, maxMb, cb) {
    if (typeof file.size === 'number' && file.size > maxMb * 1024 * 1024) {
      cb({ ok: false, key: 'demo_file_too_big', limit: String(maxMb) + 'MB' });
      return;
    }
    demoReadAsBase64(file, demoSafe(function (b64) {
      if (!b64) {
        cb({ ok: false, key: 'demo_error' });
        return;
      }
      cb({ ok: true, mime: mime, data: b64 });
    }));
  }

  function demoDecodeImage(file, cb) {
    if (typeof createImageBitmap !== 'function') {
      cb(null);
      return;
    }
    var first;
    try {
      first = createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch (e1) {
      first = Promise.reject(e1);
    }
    first.then(function (bmp) {
      cb(bmp);
    }, function () {
      var second;
      try {
        second = createImageBitmap(file);
      } catch (e2) {
        second = Promise.reject(e2);
      }
      second.then(function (bmp2) {
        cb(bmp2);
      }, function () {
        cb(null);
      });
    });
  }

  function demoPrepareImage(file, mime, cb) {
    var maxMb = Number(ui.cfg.IMAGE_MAX_MB);
    var maxBytes = maxMb * 1024 * 1024;
    var limitLabel = String(maxMb) + 'MB';
    demoDecodeImage(file, demoSafe(function (bmp) {
      if (!bmp || !(bmp.width > 0) || !(bmp.height > 0)) {
        if (bmp && typeof bmp.close === 'function') bmp.close();
        demoRawPayload(file, mime, maxMb, cb);
        return;
      }
      var scale = demoScale(bmp.width, bmp.height, Number(ui.cfg.IMAGE_LONG_SIDE_PX), Number(ui.cfg.IMAGE_MIN_SHORT_SIDE_PX));
      var dw = Math.max(1, Math.round(bmp.width * scale));
      var dh = Math.max(1, Math.round(bmp.height * scale));
      var canvas = document.createElement('canvas');
      var ctx = null;
      try {
        canvas.width = dw;
        canvas.height = dh;
        ctx = canvas.getContext('2d');
      } catch (e3) {
        ctx = null;
      }
      if (!ctx) {
        if (typeof bmp.close === 'function') bmp.close();
        demoRawPayload(file, mime, maxMb, cb);
        return;
      }
      try {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, dw, dh);
        ctx.drawImage(bmp, 0, 0, dw, dh);
      } catch (e4) {
        if (typeof bmp.close === 'function') bmp.close();
        canvas.width = 0;
        canvas.height = 0;
        demoRawPayload(file, mime, maxMb, cb);
        return;
      }
      if (typeof bmp.close === 'function') bmp.close();
      var quality = Number(ui.cfg.JPEG_QUALITY);

      var fromDataUrl = function () {
        var url = '';
        try {
          url = canvas.toDataURL('image/jpeg', quality);
        } catch (e5) {
          url = '';
        }
        canvas.width = 0;
        canvas.height = 0;
        var i = url.indexOf(',');
        var b64 = i >= 0 ? url.slice(i + 1) : '';
        if (!b64) {
          demoRawPayload(file, mime, maxMb, cb);
          return;
        }
        if (Math.floor(b64.length * 3 / 4) > maxBytes) {
          cb({ ok: false, key: 'demo_file_too_big', limit: limitLabel });
          return;
        }
        cb({ ok: true, mime: 'image/jpeg', data: b64 });
      };

      if (typeof canvas.toBlob === 'function') {
        canvas.toBlob(demoSafe(function (blob) {
          if (!blob) {
            fromDataUrl();
            return;
          }
          canvas.width = 0;
          canvas.height = 0;
          if (blob.size > maxBytes) {
            cb({ ok: false, key: 'demo_file_too_big', limit: limitLabel });
            return;
          }
          demoReadAsBase64(blob, demoSafe(function (b64) {
            if (!b64) {
              cb({ ok: false, key: 'demo_error' });
              return;
            }
            cb({ ok: true, mime: 'image/jpeg', data: b64 });
          }));
        }), 'image/jpeg', quality);
        return;
      }
      fromDataUrl();
    }));
  }

  function demoSend(body, cb) {
    var finished = false;
    var ctrl = (typeof AbortController === 'function') ? new AbortController() : null;
    var timeoutMs = Number(ui.cfg.TIMEOUT_MS);
    if (!(timeoutMs > 0)) timeoutMs = 150000;
    var timer = null;
    var finish = function (reply) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      cb(reply);
    };
    timer = setTimeout(function () {
      if (ctrl) {
        try { ctrl.abort(); } catch (e) { }
      }
      finish(null);
    }, timeoutMs);
    var opts = {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: body,
      credentials: 'omit'
    };
    if (ctrl) opts.signal = ctrl.signal;
    fetch(ui.endpoint, opts).then(function (res) {
      return res.text();
    }).then(function (text) {
      var parsed = null;
      try {
        parsed = JSON.parse(text);
      } catch (e) {
        parsed = null;
      }
      finish(parsed);
    }).catch(function () {
      finish(null);
    });
  }

  function demoOnReply(reply) {
    if (!reply || typeof reply !== 'object' || (reply.ok !== true && reply.ok !== false)) {
      demoFail('demo_error');
      return;
    }
    if (reply.ok === false) {
      var key = demoErrorToKey(reply.error);
      var value;
      if (key === 'demo_file_too_big') {
        value = String(typeof reply.limitMb === 'number' ? reply.limitMb : ui.cfg.IMAGE_MAX_MB) + 'MB';
      } else if (key === 'demo_pdf_pages_over') {
        value = (typeof reply.limitPages === 'number') ? reply.limitPages : '';
      }
      demoFail(key, value);
      return;
    }
    var rows = Array.isArray(reply.rows) ? reply.rows : [];
    if (reply.isReceipt === false || rows.length === 0) {
      demoFail('demo_not_receipt');
      return;
    }
    ui.uses = demoAddUse(ui.storage, ui.cfg);
    demoShowResult(rows, reply.missingPagesText, '');
    demoSetState('result');
    demoRenderCount();
    demoRefreshButtons();
    if (demoLimitReached()) {
      demoSetState('limit-browser');
      demoShowMessage('demo_limit_browser');
    } else {
      demoClearMessage();
    }
  }

  function demoOnFile(file) {
    if (!ui || ui.busy || !file) {
      demoResetInputs();
      return;
    }
    demoHideResult();
    demoClearMessage();
    var chk = demoCheckFile(file, ui.cfg);
    if (!chk.ok) {
      demoResetInputs();
      demoFail(chk.key, chk.limit);
      return;
    }
    demoSetBusy(true);
    demoSetState('reading');
    demoShowMessage('demo_reading');
    var prepared = demoSafe(function (res) {
      demoResetInputs();
      if (!res || !res.ok) {
        demoSetBusy(false);
        demoFail((res && res.key) ? res.key : 'demo_error', res ? res.limit : undefined);
        return;
      }
      demoSend(demoBuildBody(res.mime, res.data), demoSafe(function (reply) {
        demoSetBusy(false);
        demoOnReply(reply);
      }));
    });
    if (chk.kind === 'pdf') {
      demoRawPayload(file, chk.mime, Number(ui.cfg.PDF_MAX_MB), prepared);
    } else {
      demoPrepareImage(file, chk.mime, prepared);
    }
  }

  function demoInit() {
    var section = demoById('demo-section');
    var app = demoById('demo-app');
    if (!section || !app) return;
    if (typeof window === 'undefined' || !window.RECEIPT_DEMO_CONFIG || !window.RECEIPT_DEMO_SAMPLES) return;
    var cfg = demoGetConfig();
    ui = {
      cfg: cfg,
      samples: window.RECEIPT_DEMO_SAMPLES,
      app: app,
      busy: false,
      endpoint: (typeof cfg.ENDPOINT === 'string') ? cfg.ENDPOINT : '',
      storage: demoGetStorage(),
      uses: 0,
      texts: {},
      labels: []
    };
    var items = document.querySelectorAll('#demo-templates [data-demo-text]');
    var i;
    for (i = 0; i < items.length; i++) {
      ui.texts[items[i].getAttribute('data-demo-text')] = (items[i].textContent || '').replace(/\s+/g, ' ').trim();
    }
    var cols = document.querySelectorAll('#demo-table th[data-demo-col]');
    for (i = 0; i < cols.length; i++) {
      ui.labels.push((cols[i].textContent || '').trim());
    }

    var bindSample = function (id, key) {
      var btn = demoById(id);
      if (btn) btn.addEventListener('click', function () { demoShowSample(key); });
    };
    for (i = 0; i < SAMPLE_BUTTONS.length; i++) bindSample(SAMPLE_BUTTONS[i][0], SAMPLE_BUTTONS[i][1]);

    var own = demoById('demo-own');
    if (!ui.endpoint) {
      demoSetState('no-endpoint');
    } else {
      ui.uses = demoReadUses(ui.storage, cfg);
      if (own) own.hidden = false;
      demoApplyCameraLayout();
      demoRenderCount();
      var bindOwn = function (btnId, inputId) {
        var btn = demoById(btnId);
        var input = demoById(inputId);
        if (!btn || !input) return;
        btn.addEventListener('click', function () {
          if (!ui.busy && !demoLimitReached()) input.click();
        });
        input.addEventListener('change', function () {
          var file = (input.files && input.files[0]) ? input.files[0] : null;
          if (file) {
            demoOnFile(file);
          } else {
            demoResetInputs();
          }
        });
      };
      bindOwn('demo-btn-camera', 'demo-file-camera');
      bindOwn('demo-btn-photo', 'demo-file-photo');
      bindOwn('demo-btn-pdfpick', 'demo-file-pdf');
      if (demoLimitReached()) {
        demoSetState('limit-browser');
        demoShowMessage('demo_limit_browser');
      } else {
        demoSetState('idle');
      }
    }
    demoRefreshButtons();
    section.hidden = false;
  }

  host.RECEIPT_DEMO_LIB = {
    demoFormatDate: demoFormatDate,
    demoFormatAmount: demoFormatAmount,
    demoRowToCells: demoRowToCells,
    demoReadUses: demoReadUses,
    demoAddUse: demoAddUse,
    demoScale: demoScale,
    demoCheckFile: demoCheckFile,
    demoErrorToKey: demoErrorToKey,
    demoBuildBody: demoBuildBody,
    demoApplyCameraLayout: demoApplyCameraLayout
  };

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', demoInit);
    } else {
      demoInit();
    }
  }
}());
