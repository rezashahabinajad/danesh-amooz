/* دانش‌آموز من — هسته مشترک ابزارهای پایه و تاریخ جلالی (v13.0.130 - فاز ۱ ریفکتور) */
(function (global) {
  'use strict';

  function safeSetLS(k, v) {
    try { localStorage.setItem(k, v); return true; } catch (_) { return false; }
  }

  function safeGetLS(k, fallback = null) {
    try {
      const v = localStorage.getItem(k);
      return v === null ? fallback : v;
    } catch (_) {
      return fallback;
    }
  }

  function fa(n) {
    return String(n ?? '').replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
  }

  function enDigits(v) {
    return String(v ?? '')
      .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  }

  function normalizeJalaliInput(v) {
    return enDigits(v).trim().replace(/[\.\-\s]+/g, '/').replace(/\/{2,}/g, '/');
  }

  function esc(s = '') {
    return String(s ?? '').replace(/[&<>"']/g, m => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#039;'
    }[m]));
  }

  function safeFileName(s) {
    return String(s || 'file').replace(/[\\/:*?"<>|]/g, '-').trim() || 'file';
  }

  function round2(n) {
    return Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
  }

  function localISODate(d = new Date()) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function addDaysISO(dateStr, days) {
    const d = new Date(dateStr + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() + Number(days));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  }

  function getDayOfWeekJalali(iso) {
    return iso ? (new Date(iso + 'T12:00:00Z').getUTCDay() + 1) % 7 : -1;
  }

  const _jalaliFmtIntl = (() => {
    try {
      return new Intl.DateTimeFormat('en-US-u-ca-persian', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        timeZone: 'UTC'
      });
    } catch (_) {
      return null;
    }
  })();

  const _jalaliIsoCache = new Map();

  function jalaliPartsFromISO(dateStr) {
    if (!dateStr || typeof dateStr !== 'string') return null;
    const key = dateStr.slice(0, 10);
    if (_jalaliIsoCache.has(key)) return _jalaliIsoCache.get(key);
    try {
      const [y, m, d] = key.split('-').map(Number);
      if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
      const dt = new Date(Date.UTC(y, m - 1, d, 12));
      if (Number.isNaN(dt.getTime()) || !_jalaliFmtIntl) return null;
      const p = _jalaliFmtIntl.formatToParts(dt);
      const res = {
        y: +p.find(x => x.type === 'year').value,
        m: +p.find(x => x.type === 'month').value,
        d: +p.find(x => x.type === 'day').value
      };
      if (_jalaliIsoCache.size > 1200) _jalaliIsoCache.clear();
      _jalaliIsoCache.set(key, res);
      return res;
    } catch (_) {
      return null;
    }
  }

  function getJalaliMonthDays(jy, jm) {
    const y = Number(jy), m = Number(jm);
    if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) return 30;
    if (m <= 6) return 31;
    if (m <= 11) return 30;
    const probe = new Date(Date.UTC(y + 622, 2, 19, 12));
    for (let off = -2; off <= 3; off++) {
      const dt = new Date(probe);
      dt.setUTCDate(probe.getUTCDate() + off);
      const iso = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
      const p = jalaliPartsFromISO(iso);
      if (p && p.y === y && p.m === 12 && p.d === 30) return 30;
    }
    return 29;
  }

  function formatJalaliDate(s) {
    const p = jalaliPartsFromISO(s);
    return p ? `${fa(p.y)}/${fa(String(p.m).padStart(2, '0'))}/${fa(String(p.d).padStart(2, '0'))}` : '—';
  }

  function formatAttendanceDate(s) {
    const p = jalaliPartsFromISO(s);
    return p ? `${fa(String(p.m).padStart(2, '0'))}/${fa(String(p.d).padStart(2, '0'))}` : '—';
  }

  function jalaliToISO(input) {
    const m = normalizeJalaliInput(input).match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
    if (!m) return null;
    const jy = +m[1], jm = +m[2], jd = +m[3];
    if (jy < 1300 || jy > 1500 || jm < 1 || jm > 12 || jd < 1) return null;
    const maxD = getJalaliMonthDays(jy, jm);
    if (jd > maxD) return null;
    const dayOfYear = (jm <= 6 ? (jm - 1) * 31 : 186 + (jm - 7) * 30) + (jd - 1);
    const approx = new Date(Date.UTC(jy + 621, 2, 21 + dayOfYear, 12));
    for (let off = 0; off <= 3; off++) {
      const deltas = off === 0 ? [0] : [off, -off];
      for (const delta of deltas) {
        const dt = new Date(approx);
        dt.setUTCDate(approx.getUTCDate() + delta);
        const iso = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
        const p = jalaliPartsFromISO(iso);
        if (p && p.y === jy && p.m === jm && p.d === jd) return iso;
      }
    }
    return null;
  }

  function getJalaliDayOfYear(m, d) {
    return m <= 6 ? (m - 1) * 31 + d : 186 + (m - 7) * 30 + d;
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function loadImgSafe(src) {
    return new Promise((resolve) => {
      if (!src) return resolve(null);
      const im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = () => resolve(im);
      im.onerror = () => resolve(null);
      im.src = src;
    });
  }

  function formatErrorFa(err, fallback = 'خطا در برقراری ارتباط') {
    if (!err) return fallback;
    if (err.faError) return String(err.faError);
    const msg = String(err.message || err || '').trim();
    if (err.name === 'AbortError' || /abort|timed?\s*out/i.test(msg)) {
      return 'پاسخ از سرور نرسید (تایم‌اوت اتصال — اینترنت یا VPN را بررسی کنید)';
    }
    if (/failed to fetch|networkerror|load failed|fetch failed/i.test(msg)) {
      return 'خطا در اتصال اینترنت یا دسترسی به سرور';
    }
    return msg || fallback;
  }

  const _hookBefore = Object.create(null);
  const _hookAfter = Object.create(null);
  const _hookFilter = Object.create(null);
  function _registerHook(map, name, id, fn) {
    if (!name || typeof fn !== 'function') return;
    if (!map[name]) map[name] = [];
    const key = String(id || '');
    if (key) {
      const idx = map[name].findIndex(x => x.id === key);
      if (idx !== -1) { map[name][idx].fn = fn; return; }
    }
    map[name].push({ id: key, fn });
  }
  const DamHooks = Object.freeze({
    before(name, id, fn) { _registerHook(_hookBefore, name, id, fn); },
    after(name, id, fn) { _registerHook(_hookAfter, name, id, fn); },
    runBefore(name, ...args) {
      const list = _hookBefore[name];
      if (!list || !list.length) return null;
      for (let i = 0; i < list.length; i++) {
        try {
          const r = list[i].fn(...args);
          if (r && r.cancel) return r;
        } catch (_) {}
      }
      return null;
    },
    async runBeforeAsync(name, ...args) {
      const list = _hookBefore[name];
      if (!list || !list.length) return null;
      for (let i = 0; i < list.length; i++) {
        try {
          const r = await list[i].fn(...args);
          if (r && r.cancel) return r;
        } catch (_) {}
      }
      return null;
    },
    emit(name, ...args) {
      const list = _hookAfter[name];
      if (!list || !list.length) return;
      for (let i = 0; i < list.length; i++) {
        try { list[i].fn(...args); } catch (_) {}
      }
    },
    async emitAsync(name, ...args) {
      const list = _hookAfter[name];
      if (!list || !list.length) return;
      for (let i = 0; i < list.length; i++) {
        try { await list[i].fn(...args); } catch (_) {}
      }
    },
    addFilter(name, id, fn) { _registerHook(_hookFilter, name, id, fn); },
    applyFilter(name, value, ...args) {
      let cur = value;
      const list = _hookFilter[name];
      if (!list || !list.length) return cur;
      for (let i = 0; i < list.length; i++) {
        try { cur = list[i].fn(cur, ...args); } catch (_) {}
      }
      return cur;
    }
  });

  const DamShared = Object.freeze({
    DamHooks,
    formatErrorFa,
    safeSetLS,
    safeGetLS,
    fa,
    toFa: fa,
    safeFa: fa,
    enDigits,
    toEnDigits: enDigits,
    normalizeJalaliInput,
    esc,
    safeEsc: esc,
    escHtml: esc,
    safeFileName,
    round2,
    localISODate,
    addDaysISO,
    getDayOfWeekJalali,
    jalaliPartsFromISO,
    getJalaliMonthDays,
    formatJalaliDate,
    formatAttendanceDate,
    jalaliToISO,
    getJalaliDayOfYear,
    drawRoundedRect,
    loadImgSafe
  });

  if (global) {
    global.DamShared = DamShared;
    Object.keys(DamShared).forEach((k) => {
      global[k] = DamShared[k];
    });
  }
})(typeof window !== 'undefined' ? window : globalThis);
