/* دانش‌آموز من — ماژول مستقل کلاس مجازی، فریز ترم و ابزارهای هسته (v13.0.130 - فاز ب) */

/* === Module: v1050VirtualAttendanceModule === */
/* ==================== v13.0.130: کلاس مجازی حرفه‌ای (۳ لینک ثابت مجزا، زمان‌بندی تاریخ+ساعت، فامیل+نام الفبایی، بایگانی محلی IndexedDB، کار عملی فوری و رابط نرم) ==================== */
(function() {
  'use strict';

  const SB_DIRECT_URL = 'https://wazycdrhwlnoylfmsenx.supabase.co';
  const SB_PROXY_URL = 'https://danesh-ai-proxy.rezashahabi19-4f6.workers.dev/sb';
  const SB_URL = SB_PROXY_URL;

  const _nativeFetchV1399 = (typeof window !== 'undefined' && typeof window.fetch === 'function')
    ? window.fetch.bind(window)
    : (typeof globalThis !== 'undefined' && typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null);

  async function _timedFetchV13101(fn, targetUrl, opts, timeoutMs = 9000) {
    if (typeof AbortController === 'undefined' || (opts && opts.signal)) {
      return fn(targetUrl, opts);
    }
    const ctrl = new AbortController();
    const tid = setTimeout(() => { try { ctrl.abort(); } catch (_) {} }, timeoutMs);
    try {
      return await fn(targetUrl, { ...(opts || {}), signal: ctrl.signal });
    } finally {
      clearTimeout(tid);
    }
  }

  async function fetch(url, opts) {
    const uStr = String(url || '');
    const fn = _nativeFetchV1399 || globalThis.fetch;
    if (!uStr.startsWith(SB_PROXY_URL)) {
      const nonSbTimeout = /\/ai(?:\?|$)/.test(uStr) ? 45000 : 9000;
      return _timedFetchV13101(fn, url, opts, nonSbTimeout);
    }
    try {
      const res = await _timedFetchV13101(fn, uStr, opts, 9000);
      if (res && (res.status === 404 || res.status === 405 || res.status === 502)) {
        const directUrl = SB_DIRECT_URL + uStr.slice(SB_PROXY_URL.length);
        try { return await _timedFetchV13101(fn, directUrl, opts, 9000); } catch (_) { return res; }
      }
      return res;
    } catch (err) {
      const directUrl = SB_DIRECT_URL + uStr.slice(SB_PROXY_URL.length);
      return await _timedFetchV13101(fn, directUrl, opts, 9000);
    }
  }
  const SB_KEY = 'sb_publishable_SjneXL0bzHA-mXFfdQwklw_0x9fwo0N';

  function getTeacherSbHeaders(extra = {}) {
    let bearer = SB_KEY;
    try {
      const rawSess = localStorage.getItem('dam_sb_session_v983');
      if (rawSess) {
        const parsed = JSON.parse(rawSess);
        if (parsed && typeof parsed.access_token === 'string' && parsed.access_token.length > 20) {
          bearer = parsed.access_token;
        }
      }
    } catch (err) {
      console.warn('[VirtualClass] Unable to read Supabase session token:', err);
    }
    const extraHeaders = (extra === true)
      ? { 'Content-Type': 'application/json' }
      : ((extra && typeof extra === 'object') ? extra : {});
    return { 'apikey': SB_KEY, 'Authorization': `Bearer ${bearer}`, ...extraHeaders };
  }

  function getTeacherAiHeaders() {
    const hdrs = { 'Content-Type': 'application/json', 'X-AI-No-Training': 'true', 'X-Client-App': 'DaneshAmoozMan-v13' };
    try {
      let userKey = '';
      if (window.ExamApp && typeof window.ExamApp.getApiKey === 'function') {
        userKey = String(window.ExamApp.getApiKey() || '').trim();
      }
      if (!userKey) {
        const keyNames = ['danesh_gemini_api_key', 'danesh_unified_ai_key', 'gemini_api_key', 'dam_ai_key_v1'];
        for (const k of keyNames) {
          const v = String(localStorage.getItem(k) || '').trim();
          if (v && v.length > 15) { userKey = v; break; }
        }
      }
      if (userKey) hdrs['X-Forwarded-AI-Key'] = userKey;
    } catch (_) {}
    return hdrs;
  }
  const HW_RETENTION_MS = 24 * 60 * 60 * 1000;
  const ARCHIVE_DB_NAME = 'danesh_virtual_hw_archive_v1';
  const ARCHIVE_STORE = 'homeworks';

  let _saveTimer = null;
  function persistPhoneSafe() {
    clearTimeout(_saveTimer);
    _saveTimer = setTimeout(() => {
      try { if (typeof savePersistent === 'function') savePersistent(); } catch (_) {}
    }, 100);
  }

  // v13.0.130 (فاز ۲): صف همگام‌سازی آفلاین کلاس مجازی (ارسال خودکار با بازگشت اینترنت)
  const DamVirtualOutbox = (function () {
    const LS_KEY = 'dam_vc_outbox_v1';
    const MAX_ITEMS = 40;
    const MAX_BODY_CHARS = 60000;
    const TTL_MS = 6 * 3600 * 1000;
    const MAX_ATTEMPTS = 5;
    let _flushing = false;

    function _prune(arr) {
      const now = Date.now();
      return (Array.isArray(arr) ? arr : []).filter(it => {
        if (!it || !it.url) return false;
        const age = now - Number(it.createdAt || 0);
        if (age > TTL_MS) return false;
        if (Number(it.attempts || 0) >= MAX_ATTEMPTS) return false;
        return true;
      }).slice(-MAX_ITEMS);
    }

    function read() {
      try {
        const raw = localStorage.getItem(LS_KEY);
        const arr = raw ? JSON.parse(raw) : [];
        return _prune(arr);
      } catch (_) { return []; }
    }

    function write(arr) {
      const clean = _prune(arr);
      try {
        if (!clean.length) localStorage.removeItem(LS_KEY);
        else localStorage.setItem(LS_KEY, JSON.stringify(clean));
      } catch (_) {
        try { localStorage.removeItem(LS_KEY); } catch (_2) {}
      }
      updateUI();
    }

    function count() {
      return read().length;
    }

    function updateUI() {
      // v13.0.130: نوار صف معوق از بالای صفحه کلاس مجازی پنهان است و صف کاملاً بی‌صدا در پس‌زمینه عمل می‌کند
      try {
        const pill = document.getElementById('v1391OutboxPill');
        if (pill) pill.style.display = 'none';
      } catch (_) {}
    }

    function enqueue(item) {
      if (!item || !item.url) return;
      let bodyStr = typeof item.body === 'string' ? item.body : '';
      if (bodyStr.length > MAX_BODY_CHARS && String(item.dedupKey || '').startsWith('cfg:')) {
        try {
          const parsed = JSON.parse(bodyStr);
          if (Array.isArray(parsed) && parsed[0] && parsed[0].rep_payload) {
            delete parsed[0].rep_payload;
            bodyStr = JSON.stringify(parsed);
          }
        } catch (_) {}
      }
      if (bodyStr.length > MAX_BODY_CHARS) return;
      const list = read();
      const dk = String(item.dedupKey || '');
      const filtered = dk ? list.filter(x => x && x.dedupKey !== dk) : list;
      filtered.push({
        id: dk || ('ob_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)),
        dedupKey: dk,
        url: item.url,
        method: item.method || 'PATCH',
        prefer: item.prefer || 'return=minimal',
        body: bodyStr,
        label: item.label || 'همگام‌سازی',
        attempts: 0,
        createdAt: Date.now()
      });
      write(filtered);
    }

    async function flush(manual = false) {
      if (_flushing) return { sent: 0, remaining: count() };
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        if (manual && typeof toast === 'function') toast('⚠️ هنوز اینترنت متصل نیست؛ به محض اتصال ارسال می‌شود.');
        return { sent: 0, remaining: count() };
      }
      const list = read();
      if (!list.length) {
        write([]);
        return { sent: 0, remaining: 0 };
      }
      _flushing = true;
      let sent = 0;
      let failed4xx = 0;
      let last4xxStatus = 0;
      let last4xxLabel = '';
      const remaining = [];
      let abortedNetwork = false;
      try {
        for (let i = 0; i < list.length; i++) {
          const it = list[i];
          if (abortedNetwork) {
            remaining.push(it);
            continue;
          }
          try {
            const hdrs = getTeacherSbHeaders({ 'Content-Type': 'application/json', 'Prefer': it.prefer || 'return=minimal' });
            const res = await fetch(it.url, { method: it.method || 'PATCH', headers: hdrs, body: it.body });
            if (res && res.ok) {
              sent++;
            } else if (res && res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
              failed4xx++;
              last4xxStatus = res.status;
              last4xxLabel = it.label || 'همگام‌سازی';
              try { console.warn('[DamVirtualOutbox] 4xx rejected:', res.status, last4xxLabel, it.url); } catch (_) {}
              try {
                if (window.DamCrashLogger && typeof window.DamCrashLogger.log === 'function') {
                  window.DamCrashLogger.log('outbox_4xx', `${res.status} ${last4xxLabel}`);
                }
              } catch (_) {}
            } else {
              const nextAtt = Number(it.attempts || 0) + 1;
              if (nextAtt < MAX_ATTEMPTS) remaining.push({ ...it, attempts: nextAtt });
              abortedNetwork = true;
            }
          } catch (_) {
            const nextAtt = Number(it.attempts || 0) + 1;
            if (nextAtt < MAX_ATTEMPTS) remaining.push({ ...it, attempts: nextAtt });
            abortedNetwork = true;
          }
        }
        write(remaining);
        if (failed4xx > 0 && typeof toast === 'function') {
          toast(`⚠️ ${toFa(failed4xx)} مورد «${last4xxLabel}» توسط سرور رد شد (کد ${toFa(last4xxStatus)}). لطفاً بررسی یا دوباره تلاش کنید.`);
        } else if (manual && sent > 0 && typeof toast === 'function') {
          toast(`✅ ${toFa(sent)} مورد همگام‌سازی با سرور انجام شد.`);
        } else if (manual && remaining.length > 0 && typeof toast === 'function') {
          toast('⚠️ سرور هنوز در دسترس نیست؛ موارد در صف باقی ماندند.');
        }
      } finally {
        _flushing = false;
      }
      return { sent, failed4xx, remaining: remaining.length };
    }

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('online', () => { flush(false); });
    }
    function clear() { write([]); updateUI(); }
    return { enqueue, flush, count, read, write, clear, updateUI };
  })();

      function safeImgSrc(raw) {
    const s = String(raw || '').trim();
    if (/^data:image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(s)) return esc(s);
    if (/^https:\/\//i.test(s)) return esc(s);
    return '';
  }
  function isAudioDataUrl(raw) {
    return /^data:audio\//i.test(String(raw || '').trim());
  }
  function safeAudioSrc(raw) {
    const s = String(raw || '').trim();
    if (/^data:audio\/(?:webm|mp4|ogg|mpeg|aac|wav|x-m4a)(?:;[^;,]+)*;base64,[A-Za-z0-9+/=\s]+$/i.test(s)) return esc(s);
    return '';
  }
  function normName(s) {
    return String(s || '').normalize('NFKC').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[أإآ]/g, 'ا').replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  }
  function normCompact(s) { return normName(s).replace(/\s+/g, ''); }

  // ترتیب رسمی: اول فامیل بعد نام
  function formatLastFirstNameV1090(st) {
    const fn = String(st?.firstName || st?.name || '').trim();
    const ln = String(st?.lastName || st?.family || '').trim();
    return ln ? `${ln} ${fn}`.trim() : fn;
  }
  function sortStudentsFaLastFirst(arr) {
    return [...(arr || [])].sort((a, b) => {
      const la = String(a?.lastName || a?.family || '').trim();
      const lb = String(b?.lastName || b?.family || '').trim();
      const c1 = la.localeCompare(lb, 'fa');
      if (c1 !== 0) return c1;
      const fa = String(a?.firstName || a?.name || '').trim();
      const fb = String(b?.firstName || b?.name || '').trim();
      return fa.localeCompare(fb, 'fa');
    });
  }
  function studentMatchesName(st, rawName, stuId) {
    if (stuId && String(st.id) === String(stuId)) return true;
    const t = normCompact(rawName);
    if (!t) return false;
    const lf = normCompact(formatLastFirstNameV1090(st));
    const fl = normCompact(`${st?.firstName || st?.name || ''} ${st?.lastName || st?.family || ''}`);
    return t === lf || t === fl;
  }

  // عنوان کامل کلاس: مثلاً «کلاس نهم ب — درس پیام‌های آسمان»
  function formatFullClassTitleV1090(s, c) {
    if (!c) return 'کلاس مجازی';
    const g = String(c.grade || '').trim();
    const cn = String(c.name || '').trim();
    const sj = String(c.subject || '').trim();
    let base = (g && !cn.includes(g)) ? `کلاس ${g} ${cn}` : (cn.startsWith('کلاس') ? cn : `کلاس ${cn}`);
    if (sj) base += ` — درس ${sj}`;
    return base;
  }

  function todayIsoStr() {
    if (typeof localISODate === 'function') return localISODate();
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function fmtJalali(iso) { return typeof formatJalaliDate === 'function' ? formatJalaliDate(iso) : iso; }
  function fmtJalaliDT(iso) {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      const ds = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { day: '2-digit', month: 'long' }).format(d);
      const ts = toFa(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
      return `${ds} | ${ts}`;
    } catch (_) { return ''; }
  }

  function formatSecFaV13103(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return toFa(`${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`);
  }

  function extractAudioDurationLabelV13103(hashes, idx) {
    const arr = Array.isArray(hashes) ? hashes : [];
    const cand = (idx >= 0 && arr[idx]) ? String(arr[idx]) : '';
    let m = cand.match(/^aud_(\d+)s_/);
    if (!m) {
      for (const h of arr) {
        const hm = String(h || '').match(/^aud_(\d+)s_/);
        if (hm) { m = hm; break; }
      }
    }
    return m ? formatSecFaV13103(Number(m[1])) : '';
  }

  function buildHwAudioPlayerHtmlV13103(src, hashes, idx, maxW = 240) {
    const durLbl = extractAudioDurationLabelV13103(hashes, idx);
    const durBadge = durLbl
      ? `<span style="display:inline-block;font-size:10.5px;font-weight:800;color:#9A3412;background:#FFEDD5;border:1px solid #FDBA74;border-radius:999px;padding:1px 8px;margin-bottom:3px">🎙️ مدت واقعی: ${durLbl}</span>`
      : '';
    return `<div style="display:flex;flex-direction:column;align-items:flex-start;width:100%;max-width:${maxW}px">${durBadge}<audio controls preload="metadata" src="${safeAudioSrc(src)}" onloadedmetadata="if(this.duration===Infinity||this.duration>7200){try{this.currentTime=1e101;this.ontimeupdate=function(){this.ontimeupdate=null;this.currentTime=0;};}catch(_){}}" style="width:100%;height:36px"></audio></div>`;
  }

  function getSectionLiveStatusV13103(isOpen, startAt) {
    if (!isOpen) return { state: 'closed', icon: '🔴', cls: 'danger', label: '🔴 بسته است (لمس برای باز کردن)' };
    if (startAt) {
      const sMs = new Date(startAt).getTime();
      if (Number.isFinite(sMs) && Date.now() < sMs) {
        return { state: 'scheduled', icon: '⏳', cls: 'soft', label: `⏳ زمان‌بندی‌شده (شروع: ${fmtJalaliDT(startAt)}) — بستن` };
      }
    }
    return { state: 'open', icon: '🟢', cls: 'green', label: '🟢 باز است (لمس برای بستن)' };
  }
  function getActiveAppThemeIdV1091() {
    try {
      const cls = String(document.body?.className || '');
      const m = cls.match(/theme-([a-zA-Z0-9_-]+)/);
      if (m && m[1]) return m[1];
    } catch (_) {}
    return 'classic-orange';
  }

  function isoToJalaliPartsV1091(iso) {
    if (!iso) return { y: '', m: '', d: '', time: '' };
    try {
      const dt = new Date(iso);
      if (Number.isNaN(dt.getTime())) return { y: '', m: '', d: '', time: '' };
      const pad = n => String(n).padStart(2, '0');
      const dIso = `${dt.getFullYear()}-${pad(dt.getMonth()+1)}-${pad(dt.getDate())}`;
      const jStr = toEnDigitsV1091(fmtJalali(dIso));
      const parts = jStr.split('/').map(s => s.trim());
      return {
        y: parts[0] || '',
        m: parts[1] ? parts[1].padStart(2, '0') : '',
        d: parts[2] ? parts[2].padStart(2, '0') : '',
        time: `${pad(dt.getHours())}:${pad(dt.getMinutes())}`
      };
    } catch (_) { return { y: '', m: '', d: '', time: '' }; }
  }

  function toEnDigitsV1091(s) {
    return String(s ?? '').replace(/[۰-۹]/g, d => '0123456789'['۰۱۲۳۴۵۶۷۸۹'.indexOf(d)]).replace(/[٠-٩]/g, d => '0123456789'['٠١٢٣٤٥٦٧٨٩'.indexOf(d)]);
  }

  function jalaliPartsToIsoV1091(y, m, d, timeStr) {
    if (!y || !m || !d) return '';
    const jFormatted = `${y}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}`;
    const gDate = typeof jalaliToISO === 'function' ? jalaliToISO(jFormatted) : '';
    if (!gDate) return '';
    const tm = timeStr && /^\d{2}:\d{2}$/.test(timeStr) ? timeStr : '00:00';
    const dt = new Date(`${gDate}T${tm}:00`);
    return Number.isNaN(dt.getTime()) ? '' : dt.toISOString();
  }

  const FA_MONTHS_V1091 = [
    ['01','فروردین'],['02','اردیبهشت'],['03','خرداد'],['04','تیر'],
    ['05','مرداد'],['06','شهریور'],['07','مهر'],['08','آبان'],
    ['09','آذر'],['10','دی'],['11','بهمن'],['12','اسفند']
  ];


  function formatRemaining24h(expiresIso) {
    if (!expiresIso) return '';
    const diffMs = new Date(expiresIso).getTime() - Date.now();
    if (diffMs <= 0) return 'آماده پاک‌سازی خودکار از سرور';
    const totalMin = Math.ceil(diffMs / 60000);
    const hrs = Math.floor(totalMin / 60);
    const mins = totalMin % 60;
    return hrs > 0 ? `${toFa(hrs)} ساعت و ${toFa(mins)} دقیقه` : `${toFa(mins)} دقیقه`;
  }
  function decodeB64Url(str) {
    try {
      let s = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
      while (s.length % 4) s += '=';
      const bin = atob(s);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch (_) { return null; }
  }

  // ==================== مخزن مستقل IndexedDB برای بایگانی عکس‌های تکالیف روی گوشی ====================
  const V1090HwArchiveDB = {
    open() {
      return new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') return reject(new Error('No IndexedDB'));
        const req = indexedDB.open(ARCHIVE_DB_NAME, 1);
        req.onupgradeneeded = e => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(ARCHIVE_STORE)) {
            db.createObjectStore(ARCHIVE_STORE, { keyPath: 'archiveKey' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    },
    async saveHomework(record) {
      try {
        const d = await this.open();
        await new Promise((res, rej) => {
          const tx = d.transaction(ARCHIVE_STORE, 'readwrite');
          tx.objectStore(ARCHIVE_STORE).put(record);
          tx.oncomplete = res;
          tx.onerror = () => rej(tx.error);
        });
        d.close();
        return true;
      } catch (_) { return false; }
    },
    async listByClass(classCode) {
      try {
        const d = await this.open();
        const all = await new Promise((res, rej) => {
          const tx = d.transaction(ARCHIVE_STORE, 'readonly');
          const r = tx.objectStore(ARCHIVE_STORE).getAll();
          r.onsuccess = () => res(r.result || []);
          r.onerror = () => rej(r.error);
        });
        d.close();
        return all.filter(x => x && x.classCode === classCode).sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
      } catch (_) { return []; }
    },
    async getOne(archiveKey) {
      try {
        const d = await this.open();
        const item = await new Promise((res, rej) => {
          const tx = d.transaction(ARCHIVE_STORE, 'readonly');
          const r = tx.objectStore(ARCHIVE_STORE).get(archiveKey);
          r.onsuccess = () => res(r.result || null);
          r.onerror = () => rej(r.error);
        });
        d.close();
        return item;
      } catch (_) { return null; }
    },
    async removeOne(archiveKey) {
      try {
        const d = await this.open();
        await new Promise((res, rej) => {
          const tx = d.transaction(ARCHIVE_STORE, 'readwrite');
          tx.objectStore(ARCHIVE_STORE).delete(archiveKey);
          tx.oncomplete = res;
          tx.onerror = () => rej(tx.error);
        });
        d.close();
        return true;
      } catch (_) { return false; }
    }
  };

  function makeClassCode(c) {
    const raw = String(c?.id || Math.random()).replace(/[^a-zA-Z0-9]/g, '');
    let h = 2166136261;
    for (let i = 0; i < raw.length; i++) { h ^= raw.charCodeAt(i); h = Math.imul(h, 16777619); }
    return 'cls' + (h >>> 0).toString(36) + raw.slice(-4).toLowerCase();
  }

  function ensureClassVirtualAtt(c) {
    if (!c) return null;
    if (!c.virtualAttendance || typeof c.virtualAttendance !== 'object') {
      c.virtualAttendance = {
        classCode: makeClassCode(c),
        attIsOpen: true,
        hwIsOpen: false,
        regIsOpen: false,
        oncePerDay: true,
        lateAfterMin: 0,
        openedAt: new Date().toISOString(),
        attSchedule: { startAt: '', endAt: '' },
        hwSchedule: { startAt: '', endAt: '' },
        logs: {},
        hw: {
          currentId: 'hw_' + todayIsoStr(),
          title: 'تکلیف جلسه مجازی',
          maxPhotos: 0,
          _v1379UnlimMigrated: true,
          autoApprove: false,
          rewardType: 'positive',
          rewardScore: 20,
          dateISO: todayIsoStr(),
          submissions: [],
          history: {}
        }
      };
    }
    const va = c.virtualAttendance;
    if (!va.classCode) va.classCode = makeClassCode(c);
    if (typeof va.attIsOpen !== 'boolean') va.attIsOpen = va.activeMode ? (va.activeMode === 'attendance') : (va.isOpen !== false);
    if (typeof va.hwIsOpen !== 'boolean') va.hwIsOpen = va.activeMode === 'homework';
    if (typeof va.regIsOpen !== 'boolean') va.regIsOpen = va.activeMode === 'register';
    if (!va.attSchedule || typeof va.attSchedule !== 'object') va.attSchedule = { startAt: va.schedule?.startAt || '', endAt: va.schedule?.endAt || '' };
    if (!va.hwSchedule || typeof va.hwSchedule !== 'object') va.hwSchedule = { startAt: '', endAt: '' };
    if (!va.logs || typeof va.logs !== 'object') va.logs = {};
    if (!va.hw || typeof va.hw !== 'object') {
      va.hw = { currentId: 'hw_' + todayIsoStr(), title: 'تکلیف جلسه مجازی', maxPhotos: 0, _v1379UnlimMigrated: true, autoApprove: false, rewardType: 'positive', rewardScore: 20, dateISO: todayIsoStr(), submissions: [], history: {} };
    }
    if (!va.hw.history || typeof va.hw.history !== 'object') va.hw.history = {};
    if (!va.hw._v1379UnlimMigrated) {
      if (va.hw.maxPhotos === undefined || va.hw.maxPhotos === null || Number(va.hw.maxPhotos) === 10) va.hw.maxPhotos = 0;
      va.hw._v1379UnlimMigrated = true;
    }
    va.hw.rewardType = 'positive';
    if (!Number(va.hw.rewardScore)) va.hw.rewardScore = 20;
    if (typeof va.hw.presentOnly !== 'boolean') va.hw.presentOnly = false;
    if (!Number(va.hw.practicalTickTarget)) va.hw.practicalTickTarget = 5;
    if (!['photo', 'voice', 'both'].includes(va.hw.allowMode)) va.hw.allowMode = 'photo';
    if (!Number(va.hw.voiceMaxMin) || va.hw.voiceMaxMin < 1 || va.hw.voiceMaxMin > 10) va.hw.voiceMaxMin = 10;
    if (!va.onlineExam || typeof va.onlineExam !== 'object') {
      va.onlineExam = {
        examId: 'ex_' + todayIsoStr() + '_' + Math.random().toString(36).slice(2, 6),
        isOpen: false,
        title: 'آزمون آنلاین کلاس',
        introText: '',
        introImage: '',
        outroText: 'سپاس از شما؛ پاسخنامه شما با موفقیت ثبت شد.',
        textDir: 'rtl',
        durationMin: 20,
        startAt: '',
        noEntryAt: '',
        endMode: 'floating',
        gradingMode: 'auto',
        negativeMarking: 'none',
        resultVisibility: 'score',
        questionOrder: 'ordered',
        optionOrder: 'ordered',
        displayMode: 'all',
        accessPolicy: 'class_once',
        lockAfterSubmit: true,
        requireNationalId: false,
        guestFields: {
          fullName: 'required',
          fatherName: 'off',
          nationalId: 'off',
          schoolName: 'off',
          branchName: 'off',
          phone: 'off'
        },
        requirePledge: false,
        checkGps50m: false,
        entryPhoto: false,
        trackTabSwitch: true,
        maxTabSwitches: 0,
        endRating: false,
        questions: [],
        submissions: [],
        publishedAt: ''
      };
    }
    const oe = va.onlineExam;
    if (!oe.examId) oe.examId = 'ex_' + todayIsoStr();
    if (!Array.isArray(oe.questions)) oe.questions = [];
    if (!Array.isArray(oe.submissions)) oe.submissions = [];
    if (!Array.isArray(va.onlineExamHistory)) va.onlineExamHistory = [];
    if (!va.poll || typeof va.poll !== 'object') {
      va.poll = {
        pollId: 'pl_' + todayIsoStr() + '_' + Math.random().toString(36).slice(2, 6),
        dateIso: todayIsoStr(),
        question: '',
        options: [{ id: 'opt_1', text: '' }, { id: 'opt_2', text: '' }],
        isOpen: false,
        isAnonymous: false,
        allowMultiple: false,
        isQuiz: false,
        correctOptionId: '',
        quizExplanation: '',
        showLiveResults: true,
        allowChangeVote: true,
        startAt: '',
        endAt: '',
        votes: [],
        publishedAt: ''
      };
    }
    if (!va.poll.pollId) va.poll.pollId = 'pl_' + todayIsoStr() + '_' + Math.random().toString(36).slice(2, 6);
    if (!va.poll.dateIso) va.poll.dateIso = todayIsoStr();
    if (!Array.isArray(va.poll.options) || va.poll.options.length < 2) {
      va.poll.options = [{ id: 'opt_1', text: '' }, { id: 'opt_2', text: '' }];
    }
    if (!Array.isArray(va.poll.votes)) va.poll.votes = [];
    if (!Array.isArray(va.pollHistory)) va.pollHistory = [];
    if (!['rtl', 'ltr'].includes(oe.textDir)) oe.textDir = 'rtl';
    if (!['floating', 'fixed'].includes(oe.endMode)) oe.endMode = 'floating';
    if (!['auto', 'ai_assisted', 'manual'].includes(oe.gradingMode)) oe.gradingMode = 'auto';
    if (!['none', '3to1', '1to1'].includes(oe.negativeMarking)) oe.negativeMarking = 'none';
    if (!['none', 'score', 'full'].includes(oe.resultVisibility)) oe.resultVisibility = 'score';
    if (!['ordered', 'random'].includes(oe.questionOrder)) oe.questionOrder = 'ordered';
    if (!['ordered', 'random'].includes(oe.optionOrder)) oe.optionOrder = 'ordered';
    if (!['all', 'one_by_one'].includes(oe.displayMode)) oe.displayMode = 'all';
    if (!['class_once', 'open_once'].includes(oe.accessPolicy)) oe.accessPolicy = 'class_once';
    if (typeof oe.lockAfterSubmit !== 'boolean') oe.lockAfterSubmit = true;
    const defGf = { fullName: 'required', fatherName: 'off', nationalId: oe.requireNationalId ? 'required' : 'off', schoolName: 'off', branchName: 'off', phone: 'off' };
    if (!oe.guestFields || typeof oe.guestFields !== 'object') oe.guestFields = { ...defGf };
    else {
      Object.keys(defGf).forEach(k => {
        if (!['off', 'optional', 'required'].includes(oe.guestFields[k])) oe.guestFields[k] = defGf[k];
      });
    }
    return va;
  }

  function isVirtualSessionDateV1060(c, dateISO) {
    if (!c || !dateISO) return false;
    if (Array.isArray(c.virtualAttendance?.logs?.[dateISO]) && c.virtualAttendance.logs[dateISO].length > 0) return true;
    const dayAtt = c.attendance?.[dateISO];
    if (dayAtt && typeof dayAtt === 'object') {
      for (const k of Object.keys(dayAtt)) {
        if (dayAtt[k]?.source === 'virtual_attendance') return true;
      }
    }
    const note = String(c.sessionNotes?.[dateISO] || '');
    return note.includes('کلاس مجازی') || note.includes('جلسه مجازی');
  }

  function tagVirtualSessionNote(c, dateISO) {
    if (!c || !dateISO) return;
    if (!c.sessionNotes || typeof c.sessionNotes !== 'object') c.sessionNotes = {};
    const cur = String(c.sessionNotes[dateISO] || '').trim();
    if (!cur) c.sessionNotes[dateISO] = '📡 کلاس مجازی';
    else if (!cur.includes('مجازی')) c.sessionNotes[dateISO] = '📡 کلاس مجازی — ' + cur;
  }

  function enableClassPracticalSectionNow(c) {
    if (!c) return false;
    try {
      if (window.FlexibleGradingEngine && typeof window.FlexibleGradingEngine.ensureClassConfig === 'function') {
        const cfg = window.FlexibleGradingEngine.ensureClassConfig(c);
        const pracSec = cfg?.sections?.find(s => s && (s.key === 'practical' || s.type === 'system_practical'));
        if (pracSec) { pracSec.enabled = true; persistPhoneSafe(); return true; }
      }
    } catch (_) {}
    return false;
  }

  function syncVirtualLogsToClassAttendanceV1050(c, dateISO, markUncheckedAbsent = false) {
    if (!c || !dateISO) return { presentCount: 0, lateCount: 0, absentCount: 0 };
    const va = ensureClassVirtualAtt(c);
    const logs = Array.isArray(va.logs[dateISO]) ? va.logs[dateISO] : [];
    if (!c.attendance || typeof c.attendance !== 'object') c.attendance = {};
    if (!c.attendance[dateISO] || typeof c.attendance[dateISO] !== 'object') c.attendance[dateISO] = {};

    let presentCount = 0, lateCount = 0, absentCount = 0;
    sortStudentsFaLastFirst(c.students || []).forEach(st => {
      const hit = logs.find(l => studentMatchesName(st, l.studentName, l.studentId));
      const prev = c.attendance[dateISO][st.id] && typeof c.attendance[dateISO][st.id] === 'object' ? c.attendance[dateISO][st.id] : {};
      if (hit) {
        const stVal = hit.status === 'late' ? 'late' : 'present';
        c.attendance[dateISO][st.id] = { ...prev, status: stVal, virtualTime: hit.checkedTime || '', source: 'virtual_attendance' };
        if (stVal === 'late') lateCount++; else presentCount++;
      } else if (markUncheckedAbsent) {
        c.attendance[dateISO][st.id] = { ...prev, status: 'absent', source: 'virtual_attendance' };
        absentCount++;
      }
    });
    if (presentCount > 0 || lateCount > 0 || absentCount > 0) {
      tagVirtualSessionNote(c, dateISO);
      if (typeof window.learnClassPeriodFromAttendanceV13116 === 'function') {
        const earliestMs = typeof window.parseVirtualCheckedTimeMsV13117 === 'function'
          ? window.parseVirtualCheckedTimeMsV13117(dateISO, logs, c.attendance[dateISO])
          : undefined;
        window.learnClassPeriodFromAttendanceV13116(c, dateISO, earliestMs);
      }
    }
    return { presentCount, lateCount, absentCount };
  }

  function awardVirtualHomeworkPositiveV1060(c, st, hwId, hwTitle, dateISO) {
    if (!c || !st || !hwId) return false;
    const titleClean = String(hwTitle || 'تکلیف جلسه مجازی').trim();
    const dIso = dateISO || todayIsoStr();
    const b = typeof behaviorData === 'function' ? behaviorData(st) : (st.behaviors || (st.behaviors = { positives: [], negatives: [] }));
    if (!Array.isArray(b.positives)) b.positives = [];
    if (b.positives.some(p => p && p.source === 'virtual_homework' && p.hwId === hwId)) return false;
    const val = typeof getRules === 'function' ? getRules().positiveValue : 1;
    const realDateIso = (dIso && /^\d{4}-\d{2}-\d{2}$/.test(String(dIso))) ? (String(dIso) + 'T12:00:00.000Z') : new Date().toISOString();
    b.positives.push({
      id: typeof uid === 'function' ? uid() : ('vhw_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)),
      date: realDateIso, reason: `📡 تکلیف مجازی: ${titleClean}`, value: val, code: '',
      source: 'virtual_homework', hwId, hwDateISO: dIso
    });
    if (typeof evaluateAutoStatus === 'function') evaluateAutoStatus(c, st);
    return true;
  }

  function revokeVirtualHomeworkPositiveV1064(c, st, hwId, dateISO) {
    if (!c || !st || !hwId) return false;
    let changed = false;
    const b = typeof behaviorData === 'function' ? behaviorData(st) : st.behaviors;
    if (b && Array.isArray(b.positives)) {
      const before = b.positives.length;
      b.positives = b.positives.filter(p => !(p && p.source === 'virtual_homework' && p.hwId === hwId));
      if (b.positives.length !== before) { changed = true; if (typeof evaluateAutoStatus === 'function') evaluateAutoStatus(c, st); }
    }
    if (Array.isArray(c.practicalWorks)) {
      const pw = c.practicalWorks.find(w => w && w.id === ('pw_vhw_' + hwId));
      if (pw && pw.submissions && pw.submissions[st.id]) { delete pw.submissions[st.id]; changed = true; }
    }
    const dIso = dateISO || todayIsoStr();
    if (c.attendance?.[dIso]?.[st.id]?.hwGradeId === hwId) {
      delete c.attendance[dIso][st.id].score;
      delete c.attendance[dIso][st.id].hwGradeId;
      changed = true;
    }
    if (Array.isArray(st.practicalTicks)) {
      const bLen = st.practicalTicks.length;
      st.practicalTicks = st.practicalTicks.filter(t => !(t && t.hwId === hwId));
      if (st.practicalTicks.length !== bLen) changed = true;
    }
    return changed;
  }

  function detectDuplicatePhotoOwnersV1060(submissions) {
    const hashOwners = new Map();
    (submissions || []).forEach(sub => {
      if (sub.status === 'rejected') return;
      const ownerKey = String(sub.student_id || normCompact(sub.student_name));
      (Array.isArray(sub.photo_hashes) ? sub.photo_hashes : []).forEach(h => {
        if (!h) return;
        if (!hashOwners.has(h)) hashOwners.set(h, new Set());
        hashOwners.get(h).add(ownerKey);
      });
    });
    const dupSet = new Set();
    hashOwners.forEach((owners, h) => { if (owners.size > 1) dupSet.add(h); });
    return dupSet;
  }

  function parseBulkReceiptsV1050(rawText) {
    const matches = String(rawText || '').match(/VATT:[A-Za-z0-9_-]+/g) || [];
    const out = [];
    for (const tok of matches) {
      const obj = decodeB64Url(tok.slice(5));
      if (obj && obj.n) {
        out.push({
          studentId: String(obj.sid || ''), studentName: String(obj.n).trim(),
          checkedTime: String(obj.t || ''), status: obj.st === 'late' ? 'late' : 'present',
          trackingCode: String(obj.trk || ''), dateISO: String(obj.d || todayIsoStr())
        });
      }
    }
    return out;
  }

  const V1050VirtualAttendance = {
    sid: null,
    cid: null,
    selectedDate: todayIsoStr(),
    activeTab: 'attendance', // 'attendance' | 'homework' | 'register' | 'report'
    _liveHwByClass: {},
    _liveRegByClass: {},
    _liveDeviceLocksByClass: {},
    _serverAttDatesByClass: {},
    _hwHistoryIndexByClass: {},
    _examHistoryIndexByClass: {},
    selectedHwId: '',
    selectedExamId: '',
    selectedPollId: '',
    selectedRegDate: 'all',
    _pollHistoryIndexByClass: {},

    _pollTimer: null,

    computeTodayPresentIds(c) {
      if (!c) return [];
      const va = ensureClassVirtualAtt(c);
      const dIso = todayIsoStr();
      const dayAtt = c.attendance?.[dIso] || {};
      const vLogs = Array.isArray(va.logs?.[dIso]) ? va.logs[dIso] : [];
      const hasAnyAtt = Object.keys(dayAtt).length > 0 || vLogs.length > 0;
      if (!hasAnyAtt) return [];
      const out = [];
      (c.students || []).forEach(st => {
        const rec = dayAtt[st.id];
        if (rec && rec.status === 'absent') return;
        const inVirt = vLogs.some(l => studentMatchesName(st, l.studentName, l.studentId));
        if (inVirt || (rec && (rec.status === 'present' || rec.status === 'late')) || (Object.keys(dayAtt).length > 0 && !rec)) {
          out.push(String(st.id));
        }
      });
      return out;
    },

    syncExpiredSchedules(s, c) {
      if (!c) return false;
      const va = ensureClassVirtualAtt(c);
      const now = Date.now();
      let changed = false;
      if (va.attIsOpen && va.attSchedule?.endAt) {
        const endMs = new Date(va.attSchedule.endAt).getTime();
        if (endMs && !Number.isNaN(endMs) && now > endMs) {
          va.attIsOpen = false;
          changed = true;
        }
      }
      if (va.hwIsOpen && va.hwSchedule?.endAt) {
        const endMs = new Date(va.hwSchedule.endAt).getTime();
        if (endMs && !Number.isNaN(endMs) && now > endMs) {
          va.hwIsOpen = false;
          changed = true;
        }
      }
      let oeExpired = false;
      if (va.onlineExam && va.onlineExam.isOpen) {
        if (va.onlineExam.noEntryAt) {
          const nMs = new Date(va.onlineExam.noEntryAt).getTime();
          if (nMs && !Number.isNaN(nMs) && now > nMs) {
            va.onlineExam.isOpen = false;
            oeExpired = true;
            changed = true;
          }
        }
        if (va.onlineExam.isOpen && va.onlineExam.endMode === 'fixed' && va.onlineExam.startAt && Number(va.onlineExam.durationMin) > 0) {
          const fixedEndMs = new Date(va.onlineExam.startAt).getTime() + Number(va.onlineExam.durationMin) * 60000;
          if (Number.isFinite(fixedEndMs) && now >= fixedEndMs) {
            va.onlineExam.isOpen = false;
            oeExpired = true;
            changed = true;
          }
        }
      }
      let pollExpired = false;
      if (va.poll && va.poll.isOpen && va.poll.endAt) {
        const pEndMs = new Date(va.poll.endAt).getTime();
        if (pEndMs && !Number.isNaN(pEndMs) && now > pEndMs) {
          va.poll.isOpen = false;
          pollExpired = true;
          changed = true;
        }
      }
      if (changed) {
        persistPhoneSafe();
        if (s) this.publishConfigToSupabase(s, c, true);
        if (oeExpired && s && typeof this.publishOnlineExamToSupabase === 'function') {
          try { this.publishOnlineExamToSupabase(s, c, true); } catch (_) {}
        }
        if (pollExpired && s && typeof this.publishPollToSupabase === 'function') {
          try { this.publishPollToSupabase(s, c, true); } catch (_) {}
        }
      }
      return changed;
    },

    _isPolling: false,
    _wheelOpen: false,
    _wheelScrollTimers: {},
    _dateFetchSeq: 0,
    _isUserTypingInModal() {
      if (this._wheelOpen) return true;
      const sheet = document.getElementById('sheet');
      if (sheet && sheet.querySelector('.v1110-wheel-modal')) return true;
      const active = document.activeElement;
      if (!sheet || !active || !sheet.contains(active)) return false;
      const tag = String(active.tagName || '').toUpperCase();
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    },

    _isVirtualModalVisible() {
      const modalEl = document.getElementById('modal');
      if (!modalEl || !modalEl.classList.contains('show')) return false;
      const sheetEl = document.getElementById('sheet');
      if (!sheetEl) return false;
      return Boolean(sheetEl.querySelector('[data-v13102-vc-modal="1"]'));
    },

    _renderIfOpen(preserveScroll = true) {
      if (!this._isVirtualModalVisible()) {
        this.stopAutoPolling();
        return;
      }
      this.renderModal(preserveScroll);
    },

    startAutoPolling() {
      this.stopAutoPolling();
      this._pollTimer = setInterval(async () => {
        if (this._isPolling || this._wheelOpen || (this._mutatingUntil && Date.now() < this._mutatingUntil)) return;
        const modalEl = document.getElementById('modal');
        if (!modalEl || !modalEl.classList.contains('show')) {
          this.stopAutoPolling();
          return;
        }
        this._isPolling = true;
        try {
          if (DamVirtualOutbox.count() > 0 && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
            await DamVirtualOutbox.flush(false);
          }
          const { s, c } = this.getContext();
          if (!s || !c) return;
          const safeRender = () => { if (!this._isUserTypingInModal() && this._isVirtualModalVisible()) this.renderModal(true); };
          const expChanged = this.syncExpiredSchedules(s, c);
          if (expChanged) safeRender();
          const va = ensureClassVirtualAtt(c);
          if (this.activeTab === 'attendance') {
            const prevSig = JSON.stringify((va.logs[this.selectedDate] || []).map(x => (x.studentId || x.studentName || '') + ':' + (x.status || '')));
            await this.fetchLiveLogsFromSupabase(c, this.selectedDate, true);
            const nextSig = JSON.stringify((va.logs[this.selectedDate] || []).map(x => (x.studentId || x.studentName || '') + ':' + (x.status || '')));
            if (nextSig !== prevSig) safeRender();
          } else if (this.activeTab === 'homework') {
            const prevSig = JSON.stringify(this.getLiveHwSubs(c).map(x => (x.id || '') + ':' + (x.status || '')));
            await this.fetchHomeworkSubmissionsFromSupabase(c, true);
            const nextSig = JSON.stringify(this.getLiveHwSubs(c).map(x => (x.id || '') + ':' + (x.status || '')));
            if (nextSig !== prevSig) safeRender();
          } else if (this.activeTab === 'register') {
            const prevSig = JSON.stringify(this.getLiveRegs(c).map(x => (x.id || '') + ':' + (x.status || '')));
            await this.fetchRegistrationsFromSupabase(c, true);
            const nextSig = JSON.stringify(this.getLiveRegs(c).map(x => (x.id || '') + ':' + (x.status || '')));
            if (nextSig !== prevSig) safeRender();
          } else if (this.activeTab === 'exam') {
            const activeEx = this.getActiveViewedExam(c);
            const prevSig = JSON.stringify((activeEx?.submissions || []).map(x => (x.id || '') + ':' + (x.final_score ?? x.auto_score ?? '') + ':' + (x.status || '')));
            await this.fetchOnlineExamSubmissionsFromSupabase(c, true);
            const nextEx = this.getActiveViewedExam(c);
            const nextSig = JSON.stringify((nextEx?.submissions || []).map(x => (x.id || '') + ':' + (x.final_score ?? x.auto_score ?? '') + ':' + (x.status || '')));
            if (nextSig !== prevSig) safeRender();
          } else if (this.activeTab === 'poll') {
            const activePl = this.getActiveViewedPoll(c);
            const prevSig = JSON.stringify((activePl?.votes || []).map(v => (v.voter_key || '') + ':' + JSON.stringify(v.selected_options || [])));
            await this.fetchPollVotesFromSupabase(c, true);
            const nextPl = this.getActiveViewedPoll(c);
            const nextSig = JSON.stringify((nextPl?.votes || []).map(v => (v.voter_key || '') + ':' + JSON.stringify(v.selected_options || [])));
            if (nextSig !== prevSig) safeRender();
          } else if (this.activeTab === 'report') {
            const prevSig = JSON.stringify(va.deviceLocks || []);
            if (typeof this.fetchDeviceLocksFromSupabase === 'function') {
              await this.fetchDeviceLocksFromSupabase(c, true);
            }
            const nextSig = JSON.stringify(va.deviceLocks || []);
            if (nextSig !== prevSig) safeRender();
          }
        } finally {
          this._isPolling = false;
        }
      }, 5000);
    },

    stopAutoPolling() {
      if (this._pollTimer) { clearInterval(this._pollTimer); this._pollTimer = null; }
      this._clearWheelTimers();
      this._wheelOpen = false;
    },

    getContext() {
      const s = typeof findSchool === 'function' ? findSchool(this.sid) : null;
      const c = typeof findClass === 'function' ? findClass(this.sid, this.cid) : null;
      return { s, c };
    },

    getLiveHwSubs(c) {
      const va = ensureClassVirtualAtt(c);
      if (!va) return [];
      if (Array.isArray(va.hw.submissions) && va.hw.submissions.length > 0) {
        if (!Array.isArray(this._liveHwByClass[va.classCode])) this._liveHwByClass[va.classCode] = va.hw.submissions;
        va.hw.submissions = [];
      }
      return Array.isArray(this._liveHwByClass[va.classCode]) ? this._liveHwByClass[va.classCode] : [];
    },
    setLiveHwSubs(c, rows) {
      const va = ensureClassVirtualAtt(c);
      if (!va) return;
      this._liveHwByClass[va.classCode] = Array.isArray(rows) ? rows : [];
      va.hw.submissions = [];
    },
    getLiveRegs(c) {
      const va = ensureClassVirtualAtt(c);
      return va && Array.isArray(this._liveRegByClass[va.classCode]) ? this._liveRegByClass[va.classCode] : [];
    },
    setLiveRegs(c, rows) {
      const va = ensureClassVirtualAtt(c);
      if (va) this._liveRegByClass[va.classCode] = Array.isArray(rows) ? rows : [];
    },

    refreshBackgroundTodayList() {
      try {
        const ctl = document.getElementById('classTodayListContainer');
        if (ctl && ctl.style.display !== 'none' && typeof renderTodayListInner === 'function') {
          renderTodayListInner(this.sid, this.cid);
        }
      } catch (_) {}
    },

    // ۳ لینک ثابت و مجزا برای هر کلاس
    issuePreviewToken(classCode) {
      const code = String(classCode || '').trim();
      let token = '';
      try {
        if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
          const bytes = new Uint8Array(12);
          crypto.getRandomValues(bytes);
          token = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
        }
      } catch (_) {}
      if (!token) {
        token = (Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)).slice(0, 24);
      }
      try {
        const rec = { token, classCode: code, exp: Date.now() + 2 * 3600 * 1000 };
        if (typeof safeSetLS === 'function') safeSetLS('dam_teacher_preview_nonce_v1', JSON.stringify(rec));
        else localStorage.setItem('dam_teacher_preview_nonce_v1', JSON.stringify(rec));
      } catch (_) {}
      return token;
    },

    closeSectionPreview() {
      const ov = document.getElementById('damVcPreviewOverlay');
      if (ov) ov.remove();
    },

    async openSectionPreview(modeShort = 'att') {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      const va = ensureClassVirtualAtt(c);
      if (modeShort === 'exam') {
        const oe = va.onlineExam;
        if (!(oe?.questions || []).length) {
          if (typeof toast === 'function') toast('⚠️ ابتدا حداقل یک سؤال به آزمون اضافه کنید.');
          return;
        }
        if (typeof toast === 'function') toast('👁️ در حال آماده‌سازی پیش‌نمایش آزمون...');
        await this.publishOnlineExamToSupabase(s, c, true);
      } else {
        await this.publishConfigToSupabase(s, c, true);
      }
      const baseLink = this.buildShareLink(s, c, modeShort);
      const pt = this.issuePreviewToken(va.classCode);
      if (modeShort === 'rep') {
        try {
          const repPreviewRec = {
            token: pt,
            classCode: va.classCode,
            payload: this.buildStudentReportPayload(s, c),
            repNote: String(va.repNote || '').trim(),
            repDeviceLock: va.repDeviceLock !== false,
            exp: Date.now() + 2 * 3600 * 1000
          };
          if (typeof safeSetLS === 'function') safeSetLS('dam_teacher_preview_rep_v1', JSON.stringify(repPreviewRec));
          else localStorage.setItem('dam_teacher_preview_rep_v1', JSON.stringify(repPreviewRec));
        } catch (_) {}
      }
      const sep = baseLink.includes('?') ? '&' : '?';
      const link = `${baseLink}${sep}preview=1&pt=${encodeURIComponent(pt)}`;
      this.closeSectionPreview();
      if (modeShort === 'poll') {
        try {
          const orderedRoster = sortStudentsFaLastFirst(c.students || []).map(st => ({ id: String(st.id), n: formatLastFirstNameV1090(st) }));
          safeSetLS('dam_vc_preview_poll_' + va.classCode, JSON.stringify({
            class_code: va.classCode,
            poll_id: va.poll.pollId,
            school_name: s.name || 'دانش‌آموز من',
            class_name: c.name || 'کلاس',
            subject: c.subject || '',
            question: va.poll.question || 'سؤال نمونه نظرسنجی',
            options: (va.poll.options || []).filter(o => o && String(o.text || '').trim()),
            is_open: true,
            is_anonymous: !!va.poll.isAnonymous,
            allow_multiple: !!va.poll.allowMultiple,
            is_quiz: !!va.poll.isQuiz,
            correct_option_id: va.poll.correctOptionId || '',
            quiz_explanation: va.poll.quizExplanation || '',
            show_live_results: va.poll.showLiveResults !== false,
            allow_change_vote: va.poll.allowChangeVote !== false,
            roster: orderedRoster,
            votes: va.poll.votes || []
          }));
        } catch (_) {}
      }
      const modeNames = { att: 'حضور و غیاب', hw: 'ارسال تکلیف', exam: 'آزمون آنلاین', reg: 'ثبت‌نام آنلاین', rep: 'گزارش و کارنامه', poll: 'نظرسنجی کلاس' };
      const modeLbl = modeNames[modeShort] || 'کلاس مجازی';
      const ov = document.createElement('div');
      ov.id = 'damVcPreviewOverlay';
      ov.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#FFF7ED;display:flex;flex-direction:column;';
      ov.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;background:linear-gradient(135deg,#EA580C,#C2410C);color:#fff;box-shadow:0 2px 10px rgba(0,0,0,.15);flex-shrink:0">
          <div style="min-width:0;font-size:13px;font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">👁️ پیش‌نمایش زنده (${esc(modeLbl)})</div>
          <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
            <button type="button" id="damVcPreviewExtBtn" class="btn btn-sm" style="background:rgba(255,255,255,.18);color:#fff;border:1px solid rgba(255,255,255,.35);white-space:nowrap">↗️ مرورگر</button>
            <button type="button" id="damVcPreviewCloseBtn" class="btn btn-sm" style="background:#fff;color:#9A3412;font-weight:900;white-space:nowrap">✖️ بستن</button>
          </div>
        </div>
        <iframe src="${esc(link)}" style="flex:1;width:100%;height:100%;border:0;background:#FFF7ED"></iframe>
      `;
      document.body.appendChild(ov);
      const closeBtn = document.getElementById('damVcPreviewCloseBtn');
      if (closeBtn) closeBtn.onclick = () => this.closeSectionPreview();
      const extBtn = document.getElementById('damVcPreviewExtBtn');
      if (extBtn) extBtn.onclick = () => {
        const w = window.open(link, '_blank');
        if (!w && typeof toast === 'function') toast('⚠️ مرورگر پنجره جدید را مسدود کرد؛ از همین پیش‌نمایش داخلی استفاده کنید.');
      };
    },

    buildShareLink(s, c, modeShort = 'att') {
      const va = ensureClassVirtualAtt(c);
      const base = new URL('./att.html', window.location.href);
      base.searchParams.set('c', va.classCode);
      base.searchParams.set('m', modeShort);
      if (modeShort === 'hw' && va.hw?.allowMode && va.hw.allowMode !== 'photo') {
        base.searchParams.set('hm', va.hw.allowMode);
        base.searchParams.set('vm', String(Math.max(1, Math.min(10, Number(va.hw.voiceMaxMin) || 10))));
      }
      return base.toString();
    },

    buildStudentReportPayload(s, c) {
      if (!c) return null;
      const va = ensureClassVirtualAtt(c);
      const guideObj = typeof window.buildRealClassGradingGuideV1150 === 'function' ? window.buildRealClassGradingGuideV1150(c) : null;
      const totalMax = guideObj ? guideObj.totalMax : Math.max(1, Number(c?.gradingConfig?.totalMaxScore || c?.maxScore || 20));
      const pracEnabled = guideObj ? !!guideObj.pracEnabled : false;
      const termEnabled = guideObj ? !!guideObj.termEnabled : false;
      const contSec = Array.isArray(c?.gradingConfig?.sections) ? c.gradingConfig.sections.find(x => x && (x.key === 'continuous' || x.id === 'continuous')) : null;
      const contMaxCfg = Number(contSec?.maxScore || c?.contExamMax || totalMax);
      const termMaxCfg = guideObj && guideObj.termMax > 0 ? guideObj.termMax : Number(c?.termExamInputMax || totalMax);
      const studentsMap = {};
      let sumFinals = 0, cntFinals = 0, classMax = 0;

      const safeFmtDate = (raw) => {
        if (!raw) return '';
        const str = String(raw).trim();
        if (!str || str === '—' || str === '-') return '';
        if (/^1[34]\d{2}[\/\-]/.test(str)) return toFa(str);
        try {
          const out = fmtJalali(str);
          return (out && out !== '—' && out !== 'Invalid Date') ? out : '';
        } catch (_) { return ''; }
      };

      (c.students || []).forEach(st => {
        const sidStr = String(st.id);
        let finalScore = null, baseScore = null, contScore = null, termScore = null, pracScore = null, pracMax = 0;
        let behDelta = 0, behPosSum = 0, behNegSum = 0, behNoNegBonus = 0, behNetCnt = 0, behForgivenNeg = 0;
        try {
          if (window.CentralGradeEngine && typeof window.CentralGradeEngine.evaluateStudent === 'function') {
            const ev = window.CentralGradeEngine.evaluateStudent(c, st);
            if (ev) {
              const rawFinal = ev.finalScore ?? ev.totalScore ?? ev.provisionalScore;
              if (rawFinal !== null && rawFinal !== undefined && !isNaN(Number(rawFinal))) {
                finalScore = Math.max(0, Math.min(totalMax, Math.round(Number(rawFinal) * 100) / 100));
              }
              if (ev.academicScore !== null && ev.academicScore !== undefined && Number.isFinite(Number(ev.academicScore))) {
                baseScore = Math.round(Number(ev.academicScore) * 100) / 100;
              }
              const _cVal = (ev.continuous && ev.continuous.recorded && Number.isFinite(Number(ev.continuous.scaledToSectionMax)))
                ? Number(ev.continuous.scaledToSectionMax)
                : (Number.isFinite(Number(ev.continuousScore)) ? Number(ev.continuousScore) : null);
              if (_cVal !== null) contScore = Math.round(_cVal * 100) / 100;
              const _tVal = (ev.finalExam && ev.finalExam.recorded && Number.isFinite(Number(ev.finalExam.scaledToSectionMax)))
                ? Number(ev.finalExam.scaledToSectionMax)
                : (Number.isFinite(Number(ev.finalExamScore)) ? Number(ev.finalExamScore) : null);
              if (_tVal !== null) termScore = Math.round(_tVal * 100) / 100;
              if (ev.behavior) {
                behDelta = Math.round((Number(ev.behavior.effectiveGradeDelta) || 0) * 100) / 100;
                behPosSum = Math.round((Number(ev.behavior.posEffect ?? ev.behavior.posValueSum) || 0) * 100) / 100;
                behNegSum = Math.round((Number(ev.behavior.negEffect ?? ev.behavior.negValueSum) || 0) * 100) / 100;
                behNoNegBonus = Math.round((Number(ev.behavior.noNegBonus) || 0) * 100) / 100;
                behNetCnt = Number(ev.behavior.netCount) || 0;
                behForgivenNeg = Number(ev.behavior.forgivenNegCount) || 0;
              }
            }
          }
        } catch (_) {}

        try {
          if (window.CentralGradeEngine && typeof window.CentralGradeEngine.computePractical === 'function') {
            const pr = window.CentralGradeEngine.computePractical(c, st);
            if (pr && pr.maxScore > 0) {
              pracMax = Number(pr.maxScore) || 0;
              if (pr.score !== null && pr.score !== undefined && !isNaN(Number(pr.score))) {
                pracScore = Math.round(Number(pr.score) * 100) / 100;
              }
            }
          }
        } catch (_) {}

        if (finalScore !== null) {
          sumFinals += finalScore;
          cntFinals++;
          if (finalScore > classMax) classMax = finalScore;
        }

        let pCnt = 0, aCnt = 0, lCnt = 0, lMins = 0;
        const absentDates = [], lateDates = [];
        const attObj = c.attendance || {};
        const dailyScores = [];
        Object.keys(attObj).sort().forEach(dIso => {
          const rec = attObj[dIso]?.[st.id];
          if (!rec) return;
          const jDate = safeFmtDate(dIso);
          if (rec.status === 'absent') { aCnt++; if (jDate) absentDates.push(jDate); }
          else if (rec.status === 'late') {
            lCnt++;
            const dm = Math.max(0, Math.round(Number(rec.lateMinutes) || 0));
            lMins += dm;
            if (jDate) lateDates.push(dm > 0 ? `${jDate} (${dm} دقیقه)` : jDate);
          }
          else if (rec.status === 'present') { pCnt++; }
          if (rec.score !== undefined && rec.score !== null && rec.score !== '' && !isNaN(Number(rec.score))) {
            dailyScores.push({
              t: rec.note ? `ارزیابی کلاسی (${String(rec.note).slice(0, 28)})` : 'ارزیابی / پرسش کلاسی',
              s: Math.round(Number(rec.score) * 100) / 100,
              m: contMaxCfg,
              d: jDate,
              cat: '🗣️ کلاسی'
            });
          }
        });
        const attTotal = pCnt + aCnt + lCnt;
        const attRate = attTotal > 0 ? Math.round(((pCnt + lCnt) / attTotal) * 100) : 100;

        const posArr = Array.isArray(st.behavior?.positives) ? st.behavior.positives : [];
        const negArr = Array.isArray(st.behavior?.negatives) ? st.behavior.negatives : [];
        const _posDefV = Number(c?.gradingConfig?.behaviorConfig?.positiveValue ?? 0.25);
        const _negDefV = Number(c?.gradingConfig?.behaviorConfig?.negativeValue ?? 0.5);
        const behItems = [
          ...posArr.map(x => ({ t: '+', r: String(x.reason || x.note || 'مشارکت و فعالیت مثبت').slice(0, 65), d: safeFmtDate(x.date || x.dateISO || x.createdAt), v: Number.isFinite(Number(x.value)) ? Number(x.value) : _posDefV })),
          ...negArr.map(x => ({ t: '-', r: String(x.reason || x.note || 'مورد انضباطی / کلاسی').slice(0, 65), d: safeFmtDate(x.date || x.dateISO || x.createdAt), v: Number.isFinite(Number(x.value)) ? Number(x.value) : _negDefV }))
        ].slice(-20).reverse();

        const pTicksArr = pracEnabled && Array.isArray(st.practicalTicks) ? st.practicalTicks : [];
        const pTicks = pracEnabled ? pTicksArr.length : 0;
        const pTarget = pracEnabled ? Number(va.hw?.practicalTickTarget || 0) : 0;
        if (!pracEnabled) { pracMax = 0; pracScore = null; }
        const pracItems = [];
        if (pracEnabled) (Array.isArray(c.practicalWorks) ? c.practicalWorks : []).forEach(pw => {
          const sub = pw?.submissions?.[st.id];
          pracItems.push({
            t: String(pw.title || 'کار عملی').slice(0, 48),
            done: !!(sub && (sub.recorded || sub.score !== undefined)),
            s: sub && sub.score !== undefined && sub.score !== null ? Math.round(Number(sub.score) * 100) / 100 : null,
            m: Number(pw.maxScore || pracMax || 10),
            d: safeFmtDate(sub?.date || pw.date)
          });
        });
        pTicksArr.forEach(tk => {
          pracItems.push({
            t: String(tk.title || 'تکلیف / کار عملی تأییدشده').slice(0, 48),
            done: true,
            s: null,
            m: null,
            d: safeFmtDate(tk.dateISO || tk.date)
          });
        });

        const gradesList = [];
        const seenG = new Set();
        (Array.isArray(st.grades) ? st.grades : []).forEach(g => {
          if (!g || g.score === undefined || g.score === null || isNaN(Number(g.score))) return;
          const title = String(g.title || (g.gradeType === 'term_exam' ? 'امتحان پایانی ترم' : g.gradeType === 'practical' ? 'کار عملی' : 'ارزیابی مستمر')).slice(0, 52);
          const sc = Math.round(Number(g.score) * 100) / 100;
          const mx = Number(g.max || totalMax);
          const dt = safeFmtDate(g.date || g.dateISO || g.createdAt);
          const sig = `${title}|${sc}|${dt}`;
          if (!seenG.has(sig)) {
            seenG.add(sig);
            const gCat = g.gradeType === 'term_exam' ? '🎓 پایانی' : g.gradeType === 'practical' || g.gradeType === 'practical_work' ? '🛠️ عملی' : g.gradeType === 'cont_exam' ? '📝 کتبی مستمر' : '🗣️ کلاسی';
            gradesList.push({ t: title, s: sc, m: mx, d: dt, cat: gCat });
          }
        });
        dailyScores.forEach(dg => {
          const sig = `${dg.t}|${dg.s}|${dg.d}`;
          if (!seenG.has(sig)) {
            seenG.add(sig);
            gradesList.push(dg);
          }
        });
        if (c.termScores && c.termScores[st.id] !== undefined && c.termScores[st.id] !== null && c.termScores[st.id] !== '') {
          const tsVal = Number(c.termScores[st.id]);
          if (!isNaN(tsVal) && !gradesList.some(g => g.t.includes('پایانی'))) {
            gradesList.push({ t: 'امتحان پایانی ترم', s: Math.round(tsVal * 100) / 100, m: termMaxCfg, d: '' });
          }
        }

        // v13.0.130: تفکیک دقیق امتحانات مجازی (آنلاین) از حضوری و افزودن جزئیات کامل آزمون‌های آنلاین به کارنامه
        const normTxtCmp = (x) => String(x ?? '').normalize('NFKC').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/\s+/g, ' ').trim().toLowerCase();
        const stFullNorm = normTxtCmp(formatLastFirstNameV1090(st));
        const stAltNorm = normTxtCmp(`${st.name || ''} ${st.lastName || ''}`);
        const taggedGrades = gradesList.slice(-20).map(g => {
          const matchedRaw = Array.isArray(st.grades) ? st.grades.find(rg => rg && String(rg.title || '').trim() === String(g.t || '').trim()) : null;
          const isVirt = Boolean(g.isVirtual || g.onlineExamId || (matchedRaw && matchedRaw.onlineExamId) || /آنلاین|مجازی/.test(String(g.t || '')));
          return { ...g, isVirtual: isVirt };
        });

        const studentOnlineExams = [];
        const oeData = va.onlineExam || {};
        const oeQs = Array.isArray(oeData.questions) ? oeData.questions : [];
        const oeSubs = Array.isArray(oeData.submissions) ? oeData.submissions : [];
        const matchedSubs = oeSubs.filter(sub => {
          if (!sub) return false;
          if (sub.student_id && String(sub.student_id) === sidStr) return true;
          const sn = normTxtCmp(sub.student_name);
          return sn && (sn === stFullNorm || sn === stAltNorm);
        });
        matchedSubs.forEach(sub => {
          const subAns = sub.answers || {};
          const subMan = sub.manual_scores || {};
          const hasManQ = oeQs.some(q => !['mcq', 'multi', 'tf', 'dropdown'].includes(q.type)) || oeData.gradingMode === 'manual';
          const isFinalized = !hasManQ || sub.status === 'graded';
          const items = oeQs.map(q => {
            const given = subAns[q.id];
            const isObj = ['mcq', 'multi', 'tf', 'dropdown'].includes(q.type);
            const isEmpty = given === undefined || given === null || given === '' || (Array.isArray(given) && !given.length);
            let stCode = 'manual';
            let earned = subMan[q.id] !== undefined ? Number(subMan[q.id]) : null;
            if (isObj && oeData.gradingMode !== 'manual') {
              if (isEmpty) { stCode = 'blank'; earned = 0; }
              else {
                let ok = false;
                if (q.type === 'multi') {
                  const expSet = new Set((q.answers && q.answers.length ? q.answers : String(q.answer || '').split(',')).map(normTxtCmp).filter(Boolean));
                  const gotSet = new Set((Array.isArray(given) ? given : String(given).split(',')).map(normTxtCmp).filter(Boolean));
                  ok = expSet.size > 0 && expSet.size === gotSet.size && [...expSet].every(x => gotSet.has(x));
                } else if (q.type === 'tf') {
                  const nb = v => { const x = normTxtCmp(v); return ['true','درست','صحیح','بله','1'].includes(x) ? 'true' : (['false','نادرست','غلط','خیر','0'].includes(x) ? 'false' : x); };
                  ok = !!q.answer && nb(given) === nb(q.answer);
                } else {
                  ok = !!q.answer && normTxtCmp(given) === normTxtCmp(q.answer);
                }
                stCode = ok ? 'correct' : 'wrong';
                earned = ok ? (Number(q.score) || 0) : 0;
              }
            } else if (isEmpty) {
              stCode = 'blank';
              earned = earned ?? 0;
            }
            const givenStr = (typeof given === 'string' && given.startsWith('data:'))
              ? (given.startsWith('data:audio/') ? '🎙️ پاسخ صوتی' : '🖼️ پاسخ تصویری/تخته')
              : (Array.isArray(given) ? given.join(' ، ') : String(given ?? '').trim());
            const keyStr = q.type === 'tf'
              ? (String(q.answer).toLowerCase() === 'false' ? 'نادرست (غلط)' : (q.answer ? 'درست (صحیح)' : ''))
              : (q.type === 'multi' && q.answers?.length ? q.answers.join(' ، ') : String(q.answer || ''));
            return {
              q: String(q.text || '').slice(0, 220),
              given: givenStr.slice(0, 220),
              key: keyStr.slice(0, 220),
              st: stCode,
              sc: earned,
              max: Number(q.score) || 0
            };
          });
          studentOnlineExams.push({
            examId: sub.exam_id || oeData.examId || '',
            title: oeData.title || 'آزمون آنلاین',
            date: safeFmtDate(sub.submitted_at || sub.created_at || ''),
            status: isFinalized ? 'graded' : 'pending_manual',
            finalScore: Number(sub.final_score ?? sub.auto_score ?? 0),
            maxScore: Number(sub.max_score || 20),
            correct: Number(sub.correct_count || 0),
            wrong: Number(sub.wrong_count || 0),
            blank: Number(sub.blank_count || 0),
            showDetails: oeData.resultVisibility !== 'none',
            items
          });
        });

        studentsMap[sidStr] = {
          n: formatLastFirstNameV1090(st),
          finalScore,
          baseScore,
          maxScore: totalMax,
          contScore,
          contMax: contMaxCfg,
          termScore,
          termMax: termMaxCfg,
          pracScore,
          pracMax,
          pracTicks: pTicks,
          pracTarget: pTarget,
          pracItems: pracItems.slice(-10),
          att: (() => { const _ai = typeof window.calculateAttendanceGradeImpactV1376 === 'function' ? window.calculateAttendanceGradeImpactV1376(c, st) : { enabled: false, netImpact: 0, summary: '' }; return { p: pCnt, a: aCnt, l: lCnt, lm: lMins, total: attTotal, rate: attRate, absentDates: absentDates.slice(-10), lateDates: lateDates.slice(-8), gradeImpact: _ai.enabled && _ai.netImpact !== 0 ? { net: _ai.netImpact, txt: _ai.summary } : null }; })(),
          beh: { pos: posArr.length, neg: negArr.length, delta: behDelta, posSum: behPosSum, negSum: behNegSum, noNegBonus: behNoNegBonus, netCnt: behNetCnt, forgivenNeg: behForgivenNeg, items: behItems },
          grades: taggedGrades,
          onlineExams: studentOnlineExams
        };
      });

      const classAvg = cntFinals > 0 ? Math.max(0, Math.min(totalMax, Math.round((sumFinals / cntFinals) * 100) / 100)) : null;

      Object.values(studentsMap).forEach(st => {
        const strengths = [];
        const focus = [];
        const plan = [];
        const pct = st.finalScore !== null ? Math.round((st.finalScore / st.maxScore) * 100) : null;

        if (st.beh.neg === 0) strengths.push('انضباط کلاسی بسیار خوب و بدون هیچ مورد منفی');
        if (st.beh.pos >= 3) strengths.push(`مشارکت فعال در کلاس با ${toFa(st.beh.pos)} امتیاز مثبت`);
        if (st.att.a === 0 && st.att.total > 0) strengths.push(`حضور کامل و منظم در تمام ${toFa(st.att.total)} جلسه کلاس`);
        else if (st.att.rate >= 85 && st.att.total > 0) strengths.push(`نرخ حضور عالی (${toFa(st.att.rate)}٪) در کلاس`);
        if (st.finalScore !== null && classAvg !== null && st.finalScore >= classAvg) {
          strengths.push(`عملکرد بالاتر از میانگین کلاس (${toFa(st.finalScore)} در برابر میانگین ${toFa(classAvg)})`);
        }
        if (st.pracTarget > 0 && st.pracTicks >= st.pracTarget) {
          strengths.push(`تحویل کامل تمام ${toFa(st.pracTarget)} کار عملی تعیین‌شده`);
        }
        if (!strengths.length) strengths.push('حضور در مسیر یادگیری و امکان رشد سریع با برنامه‌ریزی منظم');

        if (st.finalScore !== null && classAvg !== null && st.finalScore < classAvg) {
          const gap = Math.round((classAvg - st.finalScore) * 100) / 100;
          focus.push(`فاصله ${toFa(gap)} نمره‌ای تا میانگین کلاس (${toFa(classAvg)}) — با تمرکز روی ارزیابی‌های آینده کاملاً قابل جبران است.`);
        }
        if (st.pracTarget > 0 && st.pracTicks < st.pracTarget) {
          const rem = st.pracTarget - st.pracTicks;
          const perTick = st.pracMax > 0 ? Math.round((st.pracMax / st.pracTarget) * 100) / 100 : 0;
          const gain = perTick > 0 ? Math.round(rem * perTick * 100) / 100 : 0;
          focus.push(gain > 0
            ? `${toFa(rem)} کار عملی باقی‌مانده دارید؛ تحویل هر مورد ${toFa(perTick)} نمره و در مجموع تا ${toFa(gain)} نمره به کارنامه شما اضافه می‌کند.`
            : `${toFa(rem)} مورد از کارهای عملی کلاسی هنوز تحویل داده نشده است.`);
        } else if (st.pracMax > 0 && (st.pracScore === null || st.pracScore < st.pracMax * 0.7)) {
          focus.push(`بخش کار عملی (${toFa(st.pracScore || 0)} از ${toFa(st.pracMax)}) بهترین فرصت برای بالا بردن سریع نمره کل شماست.`);
        }
        if (st.att.a > 0) {
          focus.push(`${toFa(st.att.a)} جلسه غیبت ثبت شده (${st.att.absentDates.slice(-3).join('، ') || 'اخیر'})؛ حتماً جزوه و تمرین آن جلسات را مرور کنید.`);
        }
        if (st.att.l >= 3) {
          focus.push(`${toFa(st.att.l)} جلسه تأخیر ثبت شده${st.att.lm > 0 ? ` (مجموع ${toFa(st.att.lm)} دقیقه)` : ''}؛ حضور به‌موقع در ابتدای کلاس به درک بهتر درس کمک زیادی می‌کند.`);
        }
        if (st.beh.neg > 0) {
          focus.push(`${toFa(st.beh.neg)} مورد منفی ثبت شده که با پاسخ‌گویی داوطلبانه و فعالیت کلاسی قابل جبران است.`);
        }
        if (st.grades.length >= 2) {
          const first = st.grades[0].s / (st.grades[0].m || 20);
          const last = st.grades[st.grades.length - 1].s / (st.grades[st.grades.length - 1].m || 20);
          if (last > first + 0.05) strengths.push('روند رو‌به‌رشد در آخرین ارزیابی‌ها نسبت به ابتدای ترم');
          else if (last < first - 0.08) focus.push('در آخرین ارزیابی افت جزئی دیده می‌شود؛ مرور منظم درس‌های اخیر پیشنهاد می‌شود.');
        }

        if (st.pracTarget > 0 && st.pracTicks < st.pracTarget) {
          plan.push(`تکمیل و تحویل ${toFa(Math.min(2, st.pracTarget - st.pracTicks))} کار عملی باقی‌مانده در هفته پیش‌رو`);
        } else {
          plan.push('مرور ۱۵ دقیقه‌ای درس هر جلسه در همان روز برای تثبیت حافظه');
        }
        if (st.att.a > 0) {
          plan.push('تکمیل جزوه و تمرین‌های جلسات غیبت و رفع اشکال با معلم');
        } else {
          plan.push('آمادگی برای پرسش کلاسی جلسه آینده جهت کسب امتیاز مثبت');
        }
        if (pct !== null && pct < 75) {
          plan.push('تمرین نمونه‌سؤال‌های امتحانی درس‌های قبلی برای جهش نمره مستمر');
        } else {
          plan.push('حفظ همین روند منظم و هدف‌گذاری برای کسب نمره کامل در امتحان پایانی');
        }

        const headline = pct === null
          ? 'پرونده شما فعال است؛ به محض ثبت ارزیابی‌ها تحلیل دقیق پیشرفت شما نمایش داده می‌شود.'
          : pct >= 85
            ? 'عملکرد تحصیلی بسیار درخشان است! با تداوم همین نظم، نتیجه پایانی فوق‌العاده‌ای خواهید گرفت.'
            : pct >= 70
              ? 'وضعیت کلی شما خوب و رو‌به‌جلو است؛ با تکمیل جزئیات زیر به راحتی وارد سطح عالی می‌شوید.'
              : (pracEnabled ? 'الان بهترین زمان برای یک جهش جدی است؛ با تمرکز روی کار عملی و مرور منظم می‌توانید نمره خود را سریع بالا ببرید.' : 'الان بهترین زمان برای یک جهش جدی است؛ با مرور منظم درس‌ها و آمادگی برای ارزیابی‌های آینده می‌توانید نمره خود را سریع بالا ببرید.');

        const parentTip = pct !== null && pct < 70
          ? (pracEnabled ? 'پیشنهاد به اولیا: همراهی روزانه ۲۰ دقیقه‌ای برای مرور درس‌ها و پیگیری تحویل کارهای عملی، بیشترین اثر سریع را روی رشد نمره خواهد داشت.' : 'پیشنهاد به اولیا: همراهی روزانه ۲۰ دقیقه‌ای برای مرور درس‌ها و آمادگی پیش از پرسش‌های کلاسی، بیشترین اثر سریع را روی رشد نمره خواهد داشت.')
          : st.att.a > 0
            ? 'پیشنهاد به اولیا: پیگیری منظم حضور در کلاس و جبران درس جلسات غیبت به تثبیت پیشرفت فرزندتان کمک می‌کند.'
            : 'پیشنهاد به اولیا: تشویق بابت نظم و تلاش فعلی، انگیزه دانش‌آموز را برای درخشش در امتحانات پایانی دوچندان می‌کند.';

        st.ai = { headline, strengths: strengths.slice(0, 4), focus: focus.slice(0, 4), plan: plan.slice(0, 3), parentTip };
      });

      return {
        updatedAt: new Date().toISOString(),
        termName: String((typeof db !== 'undefined' && db?.meta?.activeTermName) ? db.meta.activeTermName : 'ترم جاری'),
        totalMax,
        classAvg,
        classMax: cntFinals > 0 ? classMax : totalMax,
        note: String(va.repNote || '').trim(),
        deviceLock: va.repDeviceLock !== false,
        pracEnabled,
        termEnabled,
        gradingGuide: guideObj,
        students: studentsMap
      };
    },

    getLiveDeviceLocks(c) {
      const va = ensureClassVirtualAtt(c);
      return this._liveDeviceLocksByClass[va.classCode] || [];
    },

    async fetchDeviceLocksFromSupabase(c, silent = false) {
      const va = ensureClassVirtualAtt(c);
      try {
        const url = `${SB_URL}/rest/v1/virtual_student_devices?class_code=eq.${encodeURIComponent(va.classCode)}&order=locked_at.desc`;
        const res = await fetch(url, { headers: getTeacherSbHeaders({ 'Accept': 'application/json' }) });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const rows = await res.json();
        this._liveDeviceLocksByClass[va.classCode] = Array.isArray(rows) ? rows : [];
        if (!silent && typeof toast === 'function') toast(`📱 لیست گوشی‌های متصل‌شده بروزرسانی شد (${toFa(this._liveDeviceLocksByClass[va.classCode].length)} نفر).`);
        return this._liveDeviceLocksByClass[va.classCode];
      } catch (_) {
        if (!silent && typeof toast === 'function') toast('⚠️ دریافت لیست قفل گوشی‌ها ناموفق بود (مطمئن شوید کد SQL جدول قفل گوشی را در Supabase اجرا کرده‌اید).');
        return this.getLiveDeviceLocks(c);
      }
    },

    async unlockStudentDevice(studentId) {
      const { c } = this.getContext();
      if (!c) return;
      const va = ensureClassVirtualAtt(c);
      try {
        const url = `${SB_URL}/rest/v1/virtual_student_devices?class_code=eq.${encodeURIComponent(va.classCode)}&student_id=eq.${encodeURIComponent(String(studentId))}`;
        const res = await fetch(url, { method: 'DELETE', headers: getTeacherSbHeaders() });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        this._liveDeviceLocksByClass[va.classCode] = this.getLiveDeviceLocks(c).filter(x => String(x.student_id) !== String(studentId));
        this._renderIfOpen(true);
        if (typeof toast === 'function') toast('🔓 قفل گوشی این دانش‌آموز آزاد شد؛ می‌تواند با گوشی جدید وارد شود.');
      } catch (_) {
        if (typeof toast === 'function') toast('⚠️ خطا در آزادسازی قفل گوشی.');
      }
    },

    async unlockAllDevices() {
      const { c } = this.getContext();
      if (!c) return;
      const okUnlock = typeof window.damConfirmModal === 'function' ? await window.damConfirmModal('قفل گوشی تمام دانش‌آموزان این کلاس آزاد شود؟', { danger: true, title: '🔓 آزادسازی قفل گوشی‌ها', confirmText: 'آزادسازی قفل‌ها' }) : false;
      if (!okUnlock) return;
      const va = ensureClassVirtualAtt(c);
      try {
        const url = `${SB_URL}/rest/v1/virtual_student_devices?class_code=eq.${encodeURIComponent(va.classCode)}`;
        const res = await fetch(url, { method: 'DELETE', headers: getTeacherSbHeaders() });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        this._liveDeviceLocksByClass[va.classCode] = [];
        this._renderIfOpen(true);
        if (typeof toast === 'function') toast('🔓 قفل گوشی تمام دانش‌آموزان این کلاس آزاد شد.');
      } catch (_) {
        if (typeof toast === 'function') toast('⚠️ خطا در آزادسازی قفل‌ها.');
      }
    },

    _autoRepSyncTimer: null,
    syncOpenReportsNow(onlyCid = null) {
      clearTimeout(this._autoRepSyncTimer);
      if (window.__V1100_FROZEN_ACTIVE) return;
      try {
        if (typeof db === 'undefined' || !Array.isArray(db?.schools)) return;
        db.schools.forEach(s => {
          (s.classes || []).forEach(c => {
            if (onlyCid && String(c.id) !== String(onlyCid)) return;
            if (c?.virtualAttendance?.repIsOpen) {
              this.publishConfigToSupabase(s, c, true);
            }
          });
        });
      } catch (_) {}
    },

    scheduleAutoReportSync(onlyCid = null) {
      clearTimeout(this._autoRepSyncTimer);
      if (window.__V1100_FROZEN_ACTIVE) return;
      this._autoRepSyncTimer = setTimeout(() => {
        try {
          if (typeof db === 'undefined' || !Array.isArray(db?.schools)) return;
          db.schools.forEach(s => {
            (s.classes || []).forEach(c => {
              if (onlyCid && String(c.id) !== String(onlyCid)) return;
              if (c?.virtualAttendance?.repIsOpen) {
                this.publishConfigToSupabase(s, c, true);
              }
            });
          });
        } catch (_) {}
      }, 2200);
    },

    updateReportNote(val) {
      const { s, c } = this.getContext();
      if (!c) return;
      const va = ensureClassVirtualAtt(c);
      va.repNote = String(val || '').slice(0, 300);
      persistPhoneSafe();
      if (s && va.repIsOpen) this.publishConfigToSupabase(s, c, true);
    },

    async toggleReportDeviceLock() {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      const va = ensureClassVirtualAtt(c);
      va.repDeviceLock = (va.repDeviceLock === false) ? true : false;
      persistPhoneSafe();
      this.renderModal(true);
      if (typeof toast === 'function') {
        toast(va.repDeviceLock ? '🔒 قفل اختصاصی گوشی روشن شد.' : '🔓 قفل اختصاصی گوشی خاموش شد (مشاهده آزاد با انتخاب نام).');
      }
      await this.publishConfigToSupabase(s, c, true);
    },

    async publishReportNow() {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      const va = ensureClassVirtualAtt(c);
      va.repIsOpen = true;
      persistPhoneSafe();
      const ok = await this.publishConfigToSupabase(s, c, true);
      if (ok && typeof toast === 'function') toast('✅ آخرین نمرات، غیبت‌ها و وضعیت کلاس روی گزارش تصویری بروزرسانی شد.');
      else if (!ok && typeof toast === 'function') toast('⚠️ خطا در ارسال گزارش به سرور (کد SQL ستون‌های گزارش را بررسی کنید).');
      this._renderIfOpen(true);
    },

    async publishConfigToSupabase(s, c, silent = false) {
      const va = ensureClassVirtualAtt(c);
      const orderedStudents = sortStudentsFaLastFirst(c.students || []);
      const roster = orderedStudents.map(st => ({
        id: String(st.id),
        n: formatLastFirstNameV1090(st),
        fn: String(st.firstName || st.name || '').trim(),
        ln: String(st.lastName || st.family || '').trim()
      }));
      const row = {
        class_code: va.classCode,
        school_name: s?.name || 'دانش‌آموز من',
        theme_id: `${getActiveAppThemeIdV1091()}|hm=${va.hw?.allowMode || 'photo'}|vm=${Math.max(1, Math.min(10, Number(va.hw?.voiceMaxMin) || 10))}`,
        grade: c?.grade || '',
        class_name: c?.name || 'کلاس',
        subject: c?.subject || '',
        is_open: !!va.attIsOpen,
        active_mode: va.attIsOpen ? 'attendance' : va.hwIsOpen ? 'homework' : va.regIsOpen ? 'register' : va.repIsOpen ? 'report' : 'closed',
        att_is_open: !!va.attIsOpen,
        hw_is_open: !!va.hwIsOpen,
        reg_is_open: !!va.regIsOpen,
        rep_is_open: !!va.repIsOpen,
        rep_note: String(va.repNote || '').trim(),
        rep_payload: va.repIsOpen ? this.buildStudentReportPayload(s, c) : null,
        att_start_at: va.attSchedule?.startAt || null,
        att_end_at: va.attSchedule?.endAt || null,
        hw_start_at: va.hwSchedule?.startAt || null,
        hw_end_at: va.hwSchedule?.endAt || null,
        schedule_start_at: va.attSchedule?.startAt || null,
        schedule_end_at: va.attSchedule?.endAt || null,
        once_per_day: !!va.oncePerDay,
        late_after_min: Number(va.lateAfterMin) || 0,
        opened_at: va.openedAt || new Date().toISOString(),
        hw_id: va.hw.currentId || ('hw_' + todayIsoStr()),
        hw_title: va.hw.title || 'تکلیف جلسه مجازی',
        hw_max_photos: (va.hw.maxPhotos === undefined || va.hw.maxPhotos === null) ? 0 : Math.max(0, Number(va.hw.maxPhotos) || 0),
        hw_auto_approve: !!va.hw.autoApprove,
        hw_present_only: !!va.hw.presentOnly,
        present_ids: this.computeTodayPresentIds(c),
        roster,
        updated_at: new Date().toISOString()
      };
      const cfgUrl = `${SB_URL}/rest/v1/virtual_attendance_forms?on_conflict=class_code`;
      const cfgBody = JSON.stringify([row]);
      try {
        const res = await fetch(cfgUrl, {
          method: 'POST',
          headers: getTeacherSbHeaders({ 'Content-Type': 'application/json', 'Prefer': 'resolution=merge-duplicates,return=minimal' }),
          body: cfgBody
        });
        if (res.ok) {
          if (!silent && typeof toast === 'function') toast('✅ تغییرات روی سرور ذخیره شد.');
          return true;
        }
      } catch (_) {}
      DamVirtualOutbox.enqueue({
        dedupKey: 'cfg:' + va.classCode,
        url: cfgUrl,
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=minimal',
        body: cfgBody,
        label: 'تنظیمات کلاس مجازی'
      });
      if (!silent && typeof toast === 'function') toast('⏳ اتصال برقرار نشد؛ تغییر در صف ارسال خودکار قرار گرفت.');
      return false;
    },

    async fetchLiveLogsFromSupabase(c, dateISO, silent = false) {
      const va = ensureClassVirtualAtt(c);
      try {
        const url = `${SB_URL}/rest/v1/virtual_attendance_logs?class_code=eq.${encodeURIComponent(va.classCode)}&date_iso=eq.${encodeURIComponent(dateISO)}&order=created_at.asc`;
        const res = await fetch(url, { headers: getTeacherSbHeaders({ 'Accept': 'application/json' }) });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const rows = await res.json();
        if (Array.isArray(rows)) {
          if (!Array.isArray(va.logs[dateISO])) va.logs[dateISO] = [];
          const existingKeys = new Set(va.logs[dateISO].map(x => String(x.studentId || normCompact(x.studentName))));
          let added = 0;
          rows.forEach(r => {
            const k = String(r.student_id || normCompact(r.student_name));
            if (k && !existingKeys.has(k)) {
              existingKeys.add(k);
              va.logs[dateISO].push({
                studentId: r.student_id || '', studentName: r.student_name || '',
                checkedTime: r.checked_time || '', status: r.status === 'late' ? 'late' : 'present',
                trackingCode: r.tracking_code || '', deviceId: r.device_id || ''
              });
              added++;
            }
          });
          if (!c.attendance || typeof c.attendance !== 'object') c.attendance = {};
          if (!c.attendance[dateISO] || typeof c.attendance[dateISO] !== 'object') c.attendance[dateISO] = {};
          let autoSynced = 0;
          (c.students || []).forEach(st => {
            const hit = va.logs[dateISO].find(l => studentMatchesName(st, l.studentName, l.studentId));
            if (!hit) return;
            const prev = c.attendance[dateISO][st.id];
            if (!prev || !prev.status) {
              c.attendance[dateISO][st.id] = { ...(prev && typeof prev === 'object' ? prev : {}), status: hit.status === 'late' ? 'late' : 'present', virtualTime: hit.checkedTime || '', source: 'virtual_attendance' };
              autoSynced++;
            }
          });
          if (va.logs[dateISO].length > 0) {
            tagVirtualSessionNote(c, dateISO);
            if (typeof window.learnClassPeriodFromAttendanceV13116 === 'function') {
              const earliestMs = typeof window.parseVirtualCheckedTimeMsV13117 === 'function'
                ? window.parseVirtualCheckedTimeMsV13117(dateISO, va.logs[dateISO], c.attendance[dateISO])
                : undefined;
              window.learnClassPeriodFromAttendanceV13116(c, dateISO, earliestMs);
            }
          }
          persistPhoneSafe();
          if (autoSynced > 0) this.refreshBackgroundTodayList();
          if (!silent && typeof toast === 'function') {
            const emptyMsg = dateISO === todayIsoStr() ? 'ℹ️ لیست حضور امروز به‌روز است.' : `ℹ️ لیست حضور ${fmtJalali(dateISO)} به‌روز است.`;
            toast(added ? `✅ ${toFa(added)} حضور جدید دریافت و خودکار در لیست ثبت شد!` : emptyMsg);
          }
          return true;
        }
      } catch (_) {
        if (!silent && typeof toast === 'function') toast('⚠️ دریافت آنلاین حضور انجام نشد؛ اینترنت را بررسی کنید.');
      }
      return false;
    },

    async purgeExpiredHomeworkFromSupabase(c) {
      const va = ensureClassVirtualAtt(c);
      try {
        const url = `${SB_URL}/rest/v1/virtual_homework_submissions?class_code=eq.${encodeURIComponent(va.classCode)}&expires_at=lt.${encodeURIComponent(new Date().toISOString())}`;
        await fetch(url, { method: 'DELETE', headers: getTeacherSbHeaders() });
      } catch (_) {}
    },
    async purgeExpiredRegsFromSupabase(c) {
      const va = ensureClassVirtualAtt(c);
      try {
        const url = `${SB_URL}/rest/v1/virtual_student_registrations?class_code=eq.${encodeURIComponent(va.classCode)}&expires_at=lt.${encodeURIComponent(new Date().toISOString())}`;
        await fetch(url, { method: 'DELETE', headers: getTeacherSbHeaders() });
      } catch (_) {}
    },

    _extractLocalIsoDate(raw) {
      if (!raw) return '';
      const str = String(raw).trim();
      const direct = str.match(/(\d{4}-\d{2}-\d{2})/);
      if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
      const dt = new Date(str);
      if (Number.isFinite(dt.getTime()) && !/^(hw_|ex_)/.test(str)) {
        return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      }
      return direct ? direct[1] : '';
    },

    async fetchAttendanceDatesFromSupabase(c) {
      if (!c) return [];
      const va = ensureClassVirtualAtt(c);
      try {
        const url = `${SB_URL}/rest/v1/virtual_attendance_logs?class_code=eq.${encodeURIComponent(va.classCode)}&select=date_iso&order=date_iso.desc&limit=500`;
        const res = await fetch(url, { headers: getTeacherSbHeaders({ 'Accept': 'application/json' }) });
        if (!res.ok) return this._serverAttDatesByClass[va.classCode] || [];
        const rows = await res.json();
        const uniq = Array.from(new Set((Array.isArray(rows) ? rows : []).map(r => String(r?.date_iso || '').trim()).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)))).sort().reverse();
        this._serverAttDatesByClass[va.classCode] = uniq;
        return uniq;
      } catch (_) {
        return this._serverAttDatesByClass[va.classCode] || [];
      }
    },

    getActiveViewedHwId(c) {
      const va = ensureClassVirtualAtt(c);
      const curId = va.hw.currentId || ('hw_' + todayIsoStr());
      return (this.selectedHwId && String(this.selectedHwId).trim()) ? String(this.selectedHwId).trim() : curId;
    },

    getActiveViewedHwMeta(c) {
      const va = ensureClassVirtualAtt(c);
      const curId = va.hw.currentId || ('hw_' + todayIsoStr());
      const hwId = this.getActiveViewedHwId(c);
      if (hwId === curId) {
        return { hwId, title: va.hw.title || 'تکلیف جلسه مجازی', dateISO: va.hw.dateISO || this._extractLocalIsoDate(hwId) || todayIsoStr(), isCurrent: true };
      }
      const idxList = this._hwHistoryIndexByClass[va.classCode] || [];
      const hit = idxList.find(x => x.hwId === hwId);
      const hist = va.hw.history?.[hwId];
      return {
        hwId,
        title: hist?.title || hit?.title || 'تکلیف جلسه مجازی',
        dateISO: hist?.dateISO || hit?.dateISO || this._extractLocalIsoDate(hwId) || todayIsoStr(),
        isCurrent: false
      };
    },

    async fetchAllHomeworkIndexFromSupabase(c) {
      if (!c) return [];
      const va = ensureClassVirtualAtt(c);
      const curId = va.hw.currentId || ('hw_' + todayIsoStr());
      const byId = new Map();
      byId.set(curId, {
        hwId: curId,
        dateISO: va.hw.dateISO || this._extractLocalIsoDate(curId) || todayIsoStr(),
        title: va.hw.title || 'تکلیف فعلی',
        pendingCount: 0,
        totalCount: 0,
        isCurrent: true
      });
      Object.entries(va.hw.history || {}).forEach(([hid, info]) => {
        if (!hid) return;
        const prev = byId.get(hid) || { hwId: hid, pendingCount: 0, totalCount: 0, isCurrent: hid === curId };
        byId.set(hid, {
          ...prev,
          dateISO: info?.dateISO || prev.dateISO || this._extractLocalIsoDate(hid) || todayIsoStr(),
          title: info?.title || prev.title || 'تکلیف جلسه مجازی'
        });
      });
      try {
        const localArc = await V1090HwArchiveDB.listByClass(va.classCode);
        (Array.isArray(localArc) ? localArc : []).forEach(rec => {
          if (!rec || !rec.hwId) return;
          const prev = byId.get(rec.hwId) || { hwId: rec.hwId, pendingCount: 0, totalCount: 0, isCurrent: rec.hwId === curId };
          const pend = (rec.submissions || []).filter(s => s && s.status === 'pending').length;
          byId.set(rec.hwId, {
            ...prev,
            dateISO: rec.dateISO || prev.dateISO || this._extractLocalIsoDate(rec.hwId) || todayIsoStr(),
            title: rec.hwTitle || prev.title || 'تکلیف جلسه مجازی',
            totalCount: Math.max(prev.totalCount, (rec.submissions || []).length),
            pendingCount: Math.max(prev.pendingCount, pend),
            hasLocalArchive: true
          });
        });
      } catch (_) {}
      try {
        const url = `${SB_URL}/rest/v1/virtual_homework_submissions?class_code=eq.${encodeURIComponent(va.classCode)}&select=hw_id,date_iso,status,created_at&order=created_at.desc&limit=500`;
        const res = await fetch(url, { headers: getTeacherSbHeaders({ 'Accept': 'application/json' }) });
        if (res.ok) {
          const rows = await res.json();
          (Array.isArray(rows) ? rows : []).forEach(r => {
            const hid = String(r?.hw_id || '').trim();
            if (!hid) return;
            const prev = byId.get(hid) || {
              hwId: hid,
              dateISO: this._extractLocalIsoDate(r.date_iso || r.created_at || hid) || todayIsoStr(),
              title: (hid === curId ? va.hw.title : va.hw.history?.[hid]?.title) || 'تکلیف جلسه مجازی',
              pendingCount: 0,
              totalCount: 0,
              isCurrent: hid === curId
            };
            prev.totalCount = (prev.totalCount || 0) + 1;
            if (r.status === 'pending') prev.pendingCount = (prev.pendingCount || 0) + 1;
            if (!prev.dateISO) prev.dateISO = this._extractLocalIsoDate(r.date_iso || r.created_at || hid) || todayIsoStr();
            byId.set(hid, prev);
          });
        }
      } catch (_) {}
      const list = Array.from(byId.values()).sort((a, b) => {
        if (a.isCurrent && !b.isCurrent) return -1;
        if (!a.isCurrent && b.isCurrent) return 1;
        return String(b.dateISO || '').localeCompare(String(a.dateISO || ''));
      });
      this._hwHistoryIndexByClass[va.classCode] = list;
      return list;
    },

    async changeHwHistory(hwId) {
      const { c } = this.getContext();
      if (!c || !hwId) return;
      this.selectedHwId = String(hwId).trim();
      this._hwRenderLimit = 25;
      await this.fetchHomeworkSubmissionsFromSupabase(c, true);
      this._renderIfOpen(true);
    },

    async fetchHomeworkSubmissionsFromSupabase(c, silent = false) {
      const va = ensureClassVirtualAtt(c);
      await this.purgeExpiredHomeworkFromSupabase(c);
      const hwMeta = this.getActiveViewedHwMeta(c);
      const hwId = hwMeta.hwId;
      let rows = null;
      try {
        const url = `${SB_URL}/rest/v1/virtual_homework_submissions?class_code=eq.${encodeURIComponent(va.classCode)}&hw_id=eq.${encodeURIComponent(hwId)}&order=created_at.asc`;
        const res = await fetch(url, { headers: getTeacherSbHeaders({ 'Accept': 'application/json' }) });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        rows = await res.json();
      } catch (_) {
        if (!silent && typeof toast === 'function') toast('⚠️ خطا در ارتباط با سرور؛ اینترنت را بررسی کنید.');
        return false;
      }
      if (Array.isArray(rows)) {
        if (!rows.length && !hwMeta.isCurrent) {
          try {
            const arc = await V1090HwArchiveDB.getOne(`${va.classCode}__${hwId}`);
            if (arc && Array.isArray(arc.submissions) && arc.submissions.length) {
              rows = arc.submissions.map((sub, i) => ({
                id: `arc_${hwId}_${sub.studentId || i}`,
                student_id: sub.studentId || '',
                student_name: sub.studentName || '',
                submitted_time: sub.submittedTime || '',
                photos: Array.isArray(sub.photos) ? sub.photos : [],
                photo_hashes: [],
                status: sub.status || 'approved',
                date_iso: arc.dateISO || hwMeta.dateISO,
                _fromLocalArchive: true
              }));
            }
          } catch (_) {}
        }
        this.setLiveHwSubs(c, rows);
        if (hwMeta.isCurrent && va.hw.autoApprove && rows.some(r => r.status === 'pending')) {
          await this.approveAllHomework(true);
          return true;
        }
        persistPhoneSafe();
        if (!silent && typeof toast === 'function') {
          toast(rows.length ? `📥 ${toFa(rows.length)} تکلیف برای ${fmtJalali(hwMeta.dateISO)} دریافت شد.` : `ℹ️ تکلیفی برای ${fmtJalali(hwMeta.dateISO)} ثبت نشده است.`);
        }
        return true;
      }
      return false;
    },

    async fetchRegistrationsFromSupabase(c, silent = false) {
      const va = ensureClassVirtualAtt(c);
      await this.purgeExpiredRegsFromSupabase(c);
      let rows = null;
      try {
        const url = `${SB_URL}/rest/v1/virtual_student_registrations?class_code=eq.${encodeURIComponent(va.classCode)}&order=created_at.asc`;
        const res = await fetch(url, { headers: getTeacherSbHeaders({ 'Accept': 'application/json' }) });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        rows = await res.json();
      } catch (_) {
        if (!silent && typeof toast === 'function') toast('⚠️ خطا در دریافت لیست ثبت‌نام از سرور.');
        return false;
      }
      if (Array.isArray(rows)) {
        this.setLiveRegs(c, rows);
        if (!silent && typeof toast === 'function') {
          toast(rows.length ? `📥 ${toFa(rows.length)} درخواست ثبت‌نام دریافت شد.` : 'ℹ️ درخواست ثبت‌نام جدیدی نیست.');
        }
        return true;
      }
      return false;
    },

    async saveHomeworkToLocalArchive(s, c, subs) {
      const va = ensureClassVirtualAtt(c);
      const validSubs = (subs || []).filter(x => x && x.status !== 'rejected');
      if (!validSubs.length) return;
      const packedSubs = validSubs.map(x => ({
        studentId: x.student_id || '',
        studentName: x.student_name || '',
        submittedTime: x.submitted_time || '',
        photos: Array.isArray(x.photos) ? x.photos : [],
        status: x.status || 'approved'
      }));
      const totalBytes = packedSubs.reduce((acc, sub) => acc + sub.photos.reduce((a, p) => a + Math.round((String(p).length * 3) / 4), 0), 0);
      const hwMeta = this.getActiveViewedHwMeta(c);
      await V1090HwArchiveDB.saveHomework({
        archiveKey: `${va.classCode}__${hwMeta.hwId}`,
        classCode: va.classCode,
        classLabel: formatFullClassTitleV1090(s, c),
        hwId: hwMeta.hwId,
        hwTitle: hwMeta.title || 'تکلیف جلسه مجازی',
        dateISO: hwMeta.dateISO || todayIsoStr(),
        savedAt: Date.now(),
        totalBytes,
        submissions: packedSubs
      });
    },

    async open(sid, cid) {
      this.sid = sid || window.currentSchoolId;
      this.cid = cid || window.currentClassId;
      this.selectedDate = todayIsoStr();
      this.selectedHwId = '';
      this.selectedExamId = '';
      this.selectedPollId = '';
      this.selectedRegDate = 'all';
      const { s, c } = this.getContext();
      if (!s || !c) { if (typeof toast === 'function') toast('ابتدا وارد یک کلاس شوید.'); return; }
      ensureClassVirtualAtt(c);
      persistPhoneSafe();
      this.syncExpiredSchedules(s, c);
      this.renderModal(false);
      this.startAutoPolling();
      if (DamVirtualOutbox.count() > 0) DamVirtualOutbox.flush(false);
      await this.publishConfigToSupabase(s, c, true);
      await this.purgeExpiredHomeworkFromSupabase(c);
      await this.purgeExpiredRegsFromSupabase(c);
      if (this.activeTab === 'homework') {
        await Promise.all([this.fetchAllHomeworkIndexFromSupabase(c), this.fetchHomeworkSubmissionsFromSupabase(c, true)]);
      } else if (this.activeTab === 'register') {
        await this.fetchRegistrationsFromSupabase(c, true);
      } else if (this.activeTab === 'exam') {
        await Promise.all([this.fetchAllExamIndexFromSupabase(c), this.fetchOnlineExamSubmissionsFromSupabase(c, true)]);
      } else if (this.activeTab === 'poll') {
        await Promise.all([this.fetchAllPollIndexFromSupabase(c), this.fetchPollVotesFromSupabase(c, true)]);
      } else if (this.activeTab === 'report' && typeof this.fetchDeviceLocksFromSupabase === 'function') {
        await this.fetchDeviceLocksFromSupabase(c, true);
      } else {
        await Promise.all([this.fetchAttendanceDatesFromSupabase(c), this.fetchLiveLogsFromSupabase(c, this.selectedDate, true)]);
      }
      this._renderIfOpen(true);
    },

    switchTab(tab) {
      this.activeTab = (tab === 'homework' || tab === 'register' || tab === 'report' || tab === 'exam' || tab === 'poll') ? tab : 'attendance';
      const { c } = this.getContext();
      this.renderModal(false);
      if (c) {
        const expectedTab = this.activeTab;
        const afterFetch = () => { if (this.activeTab === expectedTab) this._renderIfOpen(true); };
        if (this.activeTab === 'homework') Promise.all([this.fetchAllHomeworkIndexFromSupabase(c), this.fetchHomeworkSubmissionsFromSupabase(c, true)]).then(afterFetch);
        else if (this.activeTab === 'register') this.fetchRegistrationsFromSupabase(c, true).then(afterFetch);
        else if (this.activeTab === 'report') { if (c.virtualAttendance?.repIsOpen) this.publishConfigToSupabase(this.getContext().s, c, true); this.fetchDeviceLocksFromSupabase(c, true).then(afterFetch); }
        else if (this.activeTab === 'exam') Promise.all([this.fetchAllExamIndexFromSupabase(c), this.fetchOnlineExamSubmissionsFromSupabase(c, true)]).then(afterFetch);
        else if (this.activeTab === 'poll') Promise.all([this.fetchAllPollIndexFromSupabase(c), this.fetchPollVotesFromSupabase(c, true)]).then(afterFetch);
        else Promise.all([this.fetchAttendanceDatesFromSupabase(c), this.fetchLiveLogsFromSupabase(c, this.selectedDate, true)]).then(afterFetch);
      }
    },

    async toggleSectionOpen(section) {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      const va = ensureClassVirtualAtt(c);
      let msg = '';
      if (section === 'att') {
        va.attIsOpen = !va.attIsOpen;
        if (va.attIsOpen) {
          va.openedAt = new Date().toISOString();
          if (va.attSchedule?.endAt && new Date(va.attSchedule.endAt).getTime() <= Date.now()) {
            va.attSchedule = { startAt: '', endAt: '' };
          }
        }
        const stAtt = getSectionLiveStatusV13103(va.attIsOpen, va.attSchedule?.startAt);
        msg = stAtt.state === 'scheduled' ? '⏳ زمان‌بندی «حضور و غیاب» فعال شد و سر ساعت خودکار باز می‌شود.' : (va.attIsOpen ? '🟢 وضعیت تغییر کرد: لینک «حضور و غیاب» باز شد.' : '🔴 وضعیت تغییر کرد: لینک «حضور و غیاب» بسته شد.');
      } else if (section === 'hw') {
        va.hwIsOpen = !va.hwIsOpen;
        if (va.hwIsOpen && va.hwSchedule?.endAt && new Date(va.hwSchedule.endAt).getTime() <= Date.now()) {
          va.hwSchedule = { startAt: '', endAt: '' };
        }
        const stHw = getSectionLiveStatusV13103(va.hwIsOpen, va.hwSchedule?.startAt);
        msg = stHw.state === 'scheduled' ? '⏳ زمان‌بندی «ارسال تکلیف» فعال شد و سر ساعت خودکار باز می‌شود.' : (va.hwIsOpen ? '🟢 وضعیت تغییر کرد: لینک «ارسال تکلیف» باز شد.' : '🔴 وضعیت تغییر کرد: لینک «ارسال تکلیف» بسته شد.');
      } else if (section === 'reg') {
        va.regIsOpen = !va.regIsOpen;
        msg = va.regIsOpen ? '🟢 وضعیت تغییر کرد: لینک «ثبت‌نام آنلاین» باز شد.' : '🔴 وضعیت تغییر کرد: لینک «ثبت‌نام آنلاین» بسته شد.';
      } else if (section === 'rep') {
        va.repIsOpen = !va.repIsOpen;
        msg = va.repIsOpen ? '🟢 وضعیت تغییر کرد: لینک «گزارش تصویری دانش‌آموز» باز و همگام شد.' : '🔴 وضعیت تغییر کرد: لینک «گزارش تصویری دانش‌آموز» بسته شد.';
      }
      let _cancelled = false;
      if (window.DamProgress) window.DamProgress.start({
        title: '🔄 همگام‌سازی وضعیت با سرور',
        stage: 'در حال ثبت تغییر وضعیت روی سرور...',
        estimatedSec: 3,
        initialPct: 35,
        steps: ['ذخیره تنظیمات کلاس', 'ثبت وضعیت جدید روی سرور آنلاین'],
        onCancel: () => { _cancelled = true; }
      });
      const prevState = { att: va.attIsOpen, hw: va.hwIsOpen, reg: va.regIsOpen, rep: va.repIsOpen };
      const synced = await this.publishConfigToSupabase(s, c, true);
      if (!synced) {
        if (section === 'att') va.attIsOpen = !prevState.att;
        else if (section === 'hw') va.hwIsOpen = !prevState.hw;
        else if (section === 'reg') va.regIsOpen = !prevState.reg;
        else if (section === 'rep') va.repIsOpen = !prevState.rep;
        persistPhoneSafe();
        this._renderIfOpen(true);
        if (!_cancelled && window.DamProgress) window.DamProgress.fail('ثبت روی سرور ناموفق بود');
        if (typeof toast === 'function') toast('⚠️ تغییر روی سرور ثبت نشد! اینترنت یا فیلترشکن را بررسی کنید و دوباره بزنید.');
        return;
      }
      persistPhoneSafe();
      this._renderIfOpen(true);
      if (!_cancelled && window.DamProgress) window.DamProgress.done('وضعیت روی سرور ثبت شد ✅');
      if (!_cancelled && typeof toast === 'function') toast(msg);
    },

    async clearSectionSchedule(section) {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      const va = ensureClassVirtualAtt(c);
      if (section === 'exam') {
        va.onlineExam.startAt = '';
        va.onlineExam.noEntryAt = '';
        persistPhoneSafe();
        this._renderIfOpen(true);
        if (typeof toast === 'function') toast('⏰ زمان‌بندی آزمون آنلاین حذف شد (حالت کنترل دستی).');
        await this.publishOnlineExamToSupabase(s, c, true);
        return;
      }
      if (section === 'poll') {
        va.poll.startAt = '';
        va.poll.endAt = '';
        persistPhoneSafe();
        this._renderIfOpen(true);
        if (typeof toast === 'function') toast('⏰ زمان‌بندی نظرسنجی حذف شد (حالت کنترل دستی).');
        await this.publishPollToSupabase(s, c, true);
        return;
      }
      if (section === 'hw') va.hwSchedule = { startAt: '', endAt: '' };
      else va.attSchedule = { startAt: '', endAt: '' };
      persistPhoneSafe();
      this._renderIfOpen(true);
      if (typeof toast === 'function') toast('⏰ زمان‌بندی حذف شد (حالت کنترل دستی).');
      await this.publishConfigToSupabase(s, c, true);
    },

    async startNewHomework() {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      const va = ensureClassVirtualAtt(c);
      this._mutatingUntil = Date.now() + 5000;
      const prevHw = JSON.parse(JSON.stringify(va.hw || {}));
      const prevOpen = !!va.hwIsOpen;
      const prevSched = va.hwSchedule ? { ...va.hwSchedule } : { startAt: '', endAt: '' };
      const prevLive = this.getLiveHwSubs(c).slice();
      va.hw.title = (document.getElementById('v1060HwTitleInp')?.value || '').trim() || 'تکلیف جلسه مجازی';
      const _modeEl = document.getElementById('v1060HwModeSel');
      if (_modeEl && ['photo', 'voice', 'both'].includes(_modeEl.value)) va.hw.allowMode = _modeEl.value;
      const _vmEl = document.getElementById('v1060HwVoiceMaxSel');
      if (_vmEl && Number(_vmEl.value) >= 1) va.hw.voiceMaxMin = Math.max(1, Math.min(10, Number(_vmEl.value) || 10));
      const _maxEl = document.getElementById('v1060HwMaxSel');
      if (_maxEl) {
        const _rawHwMax = Number(_maxEl.value);
        va.hw.maxPhotos = Number.isFinite(_rawHwMax) && _rawHwMax >= 0 ? _rawHwMax : 0;
      }
      va.hw.autoApprove = (document.getElementById('v1060HwAutoSel')?.value === '1');
      if (prevHw && prevHw.currentId && !va.hw.history[prevHw.currentId]) {
        va.hw.history[prevHw.currentId] = { title: prevHw.title || 'تکلیف جلسه مجازی', dateISO: prevHw.dateISO || this._extractLocalIsoDate(prevHw.currentId) || todayIsoStr() };
      }
      va.hw.currentId = 'hw_' + todayIsoStr() + '_' + Date.now().toString(36).slice(-4);
      va.hw.dateISO = todayIsoStr();
      this.selectedHwId = va.hw.currentId;
      this.setLiveHwSubs(c, []);
      va.hwIsOpen = true;
      if (va.hwSchedule?.endAt && new Date(va.hwSchedule.endAt).getTime() <= Date.now()) {
        va.hwSchedule = { startAt: '', endAt: '' };
      }
      let _cancelled = false;
      if (window.DamProgress) window.DamProgress.start({
        title: '🚀 ثبت تکلیف جدید روی سرور',
        stage: 'در حال باز کردن لینک تکلیف جدید...',
        estimatedSec: 3,
        initialPct: 35,
        steps: ['آماده‌سازی تکلیف جدید', 'ثبت و باز کردن لینک روی سرور آنلاین'],
        onCancel: () => { _cancelled = true; }
      });
      const synced = await this.publishConfigToSupabase(s, c, true);
      if (!synced) {
        const _keepMode = va.hw.allowMode;
        const _keepVm = va.hw.voiceMaxMin;
        va.hw = prevHw;
        if (['photo', 'voice', 'both'].includes(_keepMode)) va.hw.allowMode = _keepMode;
        if (_keepVm) va.hw.voiceMaxMin = _keepVm;
        va.hwIsOpen = prevOpen;
        va.hwSchedule = prevSched;
        this.setLiveHwSubs(c, prevLive);
        persistPhoneSafe();
        this._renderIfOpen(true);
        if (!_cancelled && window.DamProgress) window.DamProgress.fail('ثبت تکلیف روی سرور ناموفق بود');
        if (typeof toast === 'function') toast('⚠️ تکلیف جدید روی سرور ثبت نشد! اینترنت را بررسی کنید و دوباره تلاش کنید.');
        return;
      }
      persistPhoneSafe();
      this._renderIfOpen(true);
      if (!_cancelled && window.DamProgress) window.DamProgress.done('تکلیف جدید ثبت و لینک باز شد ✅');
      if (!_cancelled && typeof toast === 'function') toast(`📸 تکلیف جدید «${va.hw.title}» ساخته شد و لینک تکلیف باز شد.`);
    },

    async updateHwField(key, val) {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      this._mutatingUntil = Date.now() + 4500;
      const va = ensureClassVirtualAtt(c);
      va.hw[key] = val;
      try { if (typeof savePersistent === 'function') savePersistent(); } catch (_) {}
      if (key === 'rewardType' && (val === 'practical' || val === 'practical_tick')) {
        enableClassPracticalSectionNow(c);
        if (typeof toast === 'function') toast('🛠️ پاداش روی «کار عملی» تنظیم شد و بخش کار عملی این کلاس روشن گردید.');
      } else if (key === 'rewardType') {
        if (typeof toast === 'function') toast(`✅ نوع پاداش تکلیف تغییر کرد (${val === 'grade' ? 'نمره مستقیم جلسه' : 'مثبت تکلیف مجازی'}).`);
      }
      persistPhoneSafe();
      if (key === 'rewardType' || key === 'allowMode' || key === 'voiceMaxMin') this.renderModal(true);
      await this.publishConfigToSupabase(s, c, true);
    },

    _scheduleHwArchiveSave(s, c) {
      clearTimeout(this._hwArchiveTimer);
      this._hwArchiveTimer = setTimeout(() => {
        try {
          const live = this.getLiveHwSubs(c);
          this.saveHomeworkToLocalArchive(s, c, live).catch(() => {});
        } catch (_) {}
      }, 280);
    },

    loadMoreHwCards() {
      const subs = this._hwRenderSubsCache || [];
      const cur = Math.max(25, Number(this._hwRenderLimit) || 25);
      const next = Math.min(subs.length, cur + 25);
      this._hwRenderLimit = next;
      this.renderModal(true);
    },

    _patchHwCardInPlace(sub, c) {
      try {
        const card = document.querySelector(`[data-hw-card-id="${CSS.escape(String(sub.id))}"]`);
        if (!card) return false;
        const badgeEl = card.querySelector('[data-hw-badge]');
        if (badgeEl) {
          badgeEl.innerHTML = sub.status === 'approved'
            ? '<span class="v1050-time-ok">✅ تأیید + بایگانی شد</span>'
            : sub.status === 'rejected'
              ? '<span style="background:#FEE2E2;color:#B91C1C;padding:2px 7px;border-radius:999px;font-size:10.5px;font-weight:800">❌ رد شده</span>'
              : '<span class="v1050-time-late">⏳ در انتظار تأیید</span>';
        }
        const actEl = card.querySelector('[data-hw-actions]');
        if (actEl) {
          actEl.innerHTML =
            (sub.status !== 'approved' ? `<button type="button" class="btn green btn-sm" onclick="V1050VirtualAttendance.setSubmissionStatus('${esc(sub.id)}','approved')">✅ تأیید</button>` : '') +
            (sub.status !== 'rejected' ? `<button type="button" class="btn danger btn-sm" onclick="V1050VirtualAttendance.setSubmissionStatus('${esc(sub.id)}','rejected')">❌ رد</button>` : '');
        }
        const subs = this.getLiveHwSubs(c);
        const approvedCount = subs.filter(x => x.status === 'approved').length;
        const statsChip = document.getElementById('v1389HwStatsChip');
        if (statsChip) statsChip.textContent = `${toFa(subs.length)} ارسال | ${toFa(approvedCount)} تأیید`;
        const purgeBtn = document.getElementById('v1389HwPurgeBtn');
        if (purgeBtn) purgeBtn.style.display = approvedCount > 0 ? '' : 'none';
        return true;
      } catch (_) {
        return false;
      }
    },

    async setSubmissionStatus(subId, newStatus) {
      const key = String(subId);
      if (!this._busySubIds) this._busySubIds = new Set();
      if (this._busySubIds.has(key)) return;
      this._busySubIds.add(key);
      this._mutatingUntil = Date.now() + 3500;
      try {
        if (typeof isFrozenTerm === 'function' && isFrozenTerm()) {
          if (typeof toast === 'function') toast('❄️ این ترم فریز شده و قابل ویرایش نیست.');
          return;
        }
        const { s, c } = this.getContext();
        if (!c) return;
        const va = ensureClassVirtualAtt(c);
        const hwMeta = this.getActiveViewedHwMeta(c);
        const subs = this.getLiveHwSubs(c);
        const sub = subs.find(x => String(x.id) === key);
        if (!sub) return;
        const patch = { status: newStatus };
        const matchedSt = (c.students || []).find(st => studentMatchesName(st, sub.student_name, sub.student_id));
        if (newStatus === 'approved') {
          const now = Date.now();
          patch.approved_at = new Date(now).toISOString();
          patch.expires_at = new Date(now + HW_RETENTION_MS).toISOString();
          if (matchedSt) awardVirtualHomeworkPositiveV1060(c, matchedSt, hwMeta.hwId, hwMeta.title, sub.date_iso || hwMeta.dateISO, va.hw.rewardType, va.hw.rewardScore);
        } else if (newStatus === 'rejected') {
          patch.approved_at = null;
          patch.expires_at = null;
          if (matchedSt) revokeVirtualHomeworkPositiveV1064(c, matchedSt, hwMeta.hwId, sub.date_iso || hwMeta.dateISO);
        }
        Object.assign(sub, patch);
        if (!this._patchHwCardInPlace(sub, c)) this.renderModal(true);
        if (newStatus === 'approved') this._scheduleHwArchiveSave(s, c);
        persistPhoneSafe();
        this.refreshBackgroundTodayList();
        if (sub._fromLocalArchive) {
          this._scheduleHwArchiveSave(s, c);
          if (typeof toast === 'function') toast(newStatus === 'approved' ? `✅ در بایگانی گوشی تأیید و پاداش تاریخ ${fmtJalali(hwMeta.dateISO)} ثبت شد.` : '❌ در بایگانی گوشی رد شد و پاداش لغو گردید.');
          return;
        }
        let serverOk = false;
        const hwPatchUrl = `${SB_URL}/rest/v1/virtual_homework_submissions?id=eq.${encodeURIComponent(subId)}`;
        const hwPatchBody = JSON.stringify(patch);
        try {
          const pRes = await fetch(hwPatchUrl, {
            method: 'PATCH',
            headers: getTeacherSbHeaders({ 'Content-Type': 'application/json', 'Prefer': 'return=minimal' }),
            body: hwPatchBody
          });
          serverOk = Boolean(pRes && pRes.ok);
          if (!serverOk) console.warn('[VirtualClass] Homework PATCH failed:', pRes?.status);
        } catch (err) {
          console.warn('[VirtualClass] Homework PATCH network error:', err);
        }
        if (!serverOk) {
          DamVirtualOutbox.enqueue({
            dedupKey: 'hw_sub:' + key,
            url: hwPatchUrl,
            method: 'PATCH',
            body: hwPatchBody,
            label: 'وضعیت تکلیف'
          });
        }
        if (typeof toast === 'function') {
          if (!serverOk) {
            toast('⏳ روی گوشی ثبت شد و در صف ارسال خودکار (با وصل اینترنت) قرار گرفت.');
          } else {
            toast(newStatus === 'approved' ? '✅ تأیید شد، پاداش ثبت و عکس در بایگانی گوشی ذخیره شد.' : '❌ تکلیف رد شد و پاداشش لغو گردید.');
          }
        }
      } finally {
        this._busySubIds.delete(key);
      }
    },

    async approveAllHomework(silent = false) {
      if (typeof isFrozenTerm === 'function' && isFrozenTerm()) {
        if (!silent && typeof toast === 'function') toast('❄️ این ترم فریز شده و قابل ویرایش نیست.');
        return;
      }
      const { s, c } = this.getContext();
      if (!c) return;
      const va = ensureClassVirtualAtt(c);
      const hwMeta = this.getActiveViewedHwMeta(c);
      const subs = this.getLiveHwSubs(c).filter(x => x.status !== 'rejected');
      if (!subs.length) { if (!silent && typeof toast === 'function') toast('تکلیفی برای تأیید وجود ندارد.'); return; }
      const now = Date.now();
      const approvedAt = new Date(now).toISOString();
      const expiresAt = new Date(now + HW_RETENTION_MS).toISOString();
      let awarded = 0;

      for (const sub of subs) {
        if (!sub.approved_at) { sub.status = 'approved'; sub.approved_at = approvedAt; sub.expires_at = expiresAt; }
        const st = (c.students || []).find(x => studentMatchesName(x, sub.student_name, sub.student_id));
        if (st && awardVirtualHomeworkPositiveV1060(c, st, hwMeta.hwId, hwMeta.title, sub.date_iso || hwMeta.dateISO, va.hw.rewardType, va.hw.rewardScore)) awarded++;
      }

      const submittedNames = [], missingNames = [];
      sortStudentsFaLastFirst(c.students || []).forEach(st => {
        const nm = formatLastFirstNameV1090(st);
        if (subs.some(x => studentMatchesName(st, x.student_name, x.student_id))) submittedNames.push(nm);
        else missingNames.push(nm);
      });
      va.hw.history[hwMeta.hwId] = {
        title: hwMeta.title || 'تکلیف جلسه مجازی', dateISO: hwMeta.dateISO || todayIsoStr(),
        approvedCount: submittedNames.length, submittedNames, missingNames, approvedAt
      };
      await this.saveHomeworkToLocalArchive(s, c, subs);
      persistPhoneSafe();
      this.refreshBackgroundTodayList();

      const bulkHwUrl = `${SB_URL}/rest/v1/virtual_homework_submissions?class_code=eq.${encodeURIComponent(va.classCode)}&hw_id=eq.${encodeURIComponent(hwMeta.hwId)}&status=eq.pending`;
      const bulkHwBody = JSON.stringify({ status: 'approved', approved_at: approvedAt, expires_at: expiresAt });
      let bulkHwOk = false;
      try {
        const bRes = await fetch(bulkHwUrl, {
          method: 'PATCH',
          headers: getTeacherSbHeaders({ 'Content-Type': 'application/json', 'Prefer': 'return=minimal' }),
          body: bulkHwBody
        });
        bulkHwOk = Boolean(bRes && bRes.ok);
      } catch (_) {}
      if (!bulkHwOk) {
        DamVirtualOutbox.enqueue({ dedupKey: 'hw_bulk:' + va.hw.currentId, url: bulkHwUrl, method: 'PATCH', body: bulkHwBody, label: 'تأیید گروهی تکالیف' });
      }

      this._renderIfOpen(true);
      if (!silent && typeof toast === 'function') {
        const rLbl = va.hw.rewardType === 'practical' ? 'نمره کار عملی' : va.hw.rewardType === 'grade' ? 'نمره جلسه' : 'مثبت تکلیف مجازی';
        toast(`✅ ${rLbl} برای ${toFa(awarded)} نفر ثبت و عکس‌ها در بایگانی گوشی ذخیره شدند.`);
      }
    },

    async purgeApprovedNow() {
      const { c } = this.getContext();
      if (!c) return;
      const va = ensureClassVirtualAtt(c);
      try {
        const hwMeta = this.getActiveViewedHwMeta(c);
        const dRes = await fetch(`${SB_URL}/rest/v1/virtual_homework_submissions?class_code=eq.${encodeURIComponent(va.classCode)}&hw_id=eq.${encodeURIComponent(hwMeta.hwId)}&status=eq.approved`, {
          method: 'DELETE', headers: getTeacherSbHeaders()
        });
        if (!dRes || !dRes.ok) throw new Error('HTTP ' + (dRes?.status || 0));
        this.setLiveHwSubs(c, this.getLiveHwSubs(c).filter(x => x.status !== 'approved'));
        this._renderIfOpen(true);
        if (typeof toast === 'function') toast('🗑️ عکس‌های تأییدشده از سرور پاک شدند (نسخه بایگانی روی گوشی محفوظ است).');
      } catch (_) {
        if (typeof toast === 'function') toast('⚠️ خطا در پاک‌سازی سرور؛ اینترنت را بررسی کنید.');
      }
    },

    // ==================== نمایش و مدیریت بایگانی محلی عکس‌های تکالیف روی گوشی ====================
    async openLocalHwArchive() {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      const va = ensureClassVirtualAtt(c);
      const list = await V1090HwArchiveDB.listByClass(va.classCode);
      const totalKB = Math.round(list.reduce((a, x) => a + (x.totalBytes || 0), 0) / 1024);
      const sizeText = totalKB > 1024 ? `${toFa((totalKB / 1024).toFixed(1))} مگابایت` : `${toFa(totalKB)} کیلوبایت`;
      const hdr = typeof formHeader === 'function' ? formHeader(`🗄️ بایگانی تکالیف روی گوشی — ${formatFullClassTitleV1090(s, c)}`) : '<h3>🗄️ بایگانی تکالیف</h3>';

      const cards = list.map(item => {
        const kb = Math.round((item.totalBytes || 0) / 1024);
        const sz = kb > 1024 ? `${toFa((kb / 1024).toFixed(1))} MB` : `${toFa(kb)} KB`;
        return `
          <div style="border:1px solid var(--border);border-radius:11px;padding:10px;margin-bottom:8px;background:var(--card)">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
              <b style="font-size:13px">📚 ${esc(item.hwTitle)}</b>
              <span class="chip" style="font-size:10.5px">${toFa(item.submissions?.length || 0)} نفر | ${sz}</span>
            </div>
            <div style="font-size:11px;color:var(--muted);margin:4px 0 8px">📅 تاریخ: ${fmtJalali(item.dateISO)}</div>
            <div style="display:flex;gap:6px">
              <button type="button" class="btn primary btn-sm" style="flex:1" onclick="V1050VirtualAttendance.viewArchivedHomework('${esc(item.archiveKey)}')">👁️ مشاهده عکس‌ها</button>
              <button type="button" class="btn danger btn-sm" onclick="V1050VirtualAttendance.deleteArchivedHomework('${esc(item.archiveKey)}')">🗑️ حذف از گوشی</button>
            </div>
          </div>
        `;
      }).join('') || '<div style="text-align:center;padding:22px;color:var(--muted);font-size:12.5px">هنوز تکلیف تأییدشده‌ای در بایگانی گوشی ذخیره نشده است.</div>';

      openModal(hdr + `
        <div class="v1050-box">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px">
            <span style="font-size:11.5px;color:var(--muted)">این عکس‌ها فقط روی حافظه گوشی شما هستند و هر زمان بخواهید می‌توانید حذفشان کنید.</span>
            <span class="chip" style="font-size:11px;font-weight:900">💾 حجم کل: ${sizeText}</span>
          </div>
          <div style="max-height:320px;overflow-y:auto">${cards}</div>
          <button type="button" class="btn gray btn-sm" style="margin-top:8px;width:100%" onclick="V1050VirtualAttendance.renderModal(false)">← بازگشت به پنل کلاس مجازی</button>
        </div>
      `);
    },

    _renderArchiveCardHtml(sub, si) {
      return `
        <div style="border:1px solid var(--border);border-radius:10px;padding:8px 10px;margin-bottom:7px;background:var(--card)">
          <b style="font-size:12.5px;display:block;margin-bottom:6px">${toFa(si + 1)}. ${esc(sub.studentName)} <span style="font-size:10.5px;color:var(--muted)">(${toFa(sub.submittedTime || '—')})</span></b>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            ${(sub.photos || []).map((src, pi) => isAudioDataUrl(src) ? buildHwAudioPlayerHtmlV13103(src, sub.photo_hashes, pi, 250) : `<img src="${safeImgSrc(src)}" loading="lazy" decoding="async" onclick="V1050VirtualAttendance.openArchivePhoto(${si}, ${pi})" style="width:58px;height:58px;object-fit:cover;border-radius:8px;border:1.5px solid var(--border);cursor:pointer">`).join('')}
          </div>
        </div>
      `;
    },

    loadMoreArchiveItems() {
      const subs = this._viewingArchiveSorted || [];
      const cur = Number(this._archiveShownCount) || 25;
      const next = Math.min(subs.length, cur + 25);
      const wrap = document.getElementById('v1391ArchListWrap');
      if (wrap) {
        const chunkHtml = subs.slice(cur, next).map((sub, i) => this._renderArchiveCardHtml(sub, cur + i)).join('');
        wrap.insertAdjacentHTML('beforeend', chunkHtml);
      }
      this._archiveShownCount = next;
      const btn = document.getElementById('v1391ArchMoreBtn');
      if (btn) {
        if (next >= subs.length) btn.remove();
        else btn.textContent = `⬇️ نمایش ۲۵ مورد بعدی (${toFa(subs.length - next)} مورد باقی‌مانده)`;
      }
    },

    async viewArchivedHomework(archiveKey) {
      const item = await V1090HwArchiveDB.getOne(archiveKey);
      if (!item) { if (typeof toast === 'function') toast('بایگانی پیدا نشد.'); return; }
      this._viewingArchive = item;
      const hdr = typeof formHeader === 'function' ? formHeader(`📚 ${item.hwTitle} (${fmtJalali(item.dateISO)})`) : `<h3>${esc(item.hwTitle)}</h3>`;
      const subs = [...(item.submissions || [])].sort((a, b) => String(a.studentName || '').localeCompare(String(b.studentName || ''), 'fa'));
      this._viewingArchiveSorted = subs;
      const BATCH = 25;
      this._archiveShownCount = Math.min(subs.length, BATCH);
      const htmlList = subs.slice(0, this._archiveShownCount).map((sub, si) => this._renderArchiveCardHtml(sub, si)).join('');
      const rem = subs.length - this._archiveShownCount;
      openModal(hdr + `
        <div class="v1050-box">
          <div id="v1391ArchListWrap" style="max-height:360px;overflow-y:auto;-webkit-overflow-scrolling:touch">${htmlList}</div>
          ${rem > 0 ? `<button id="v1391ArchMoreBtn" type="button" class="btn soft btn-sm" style="margin-top:8px;width:100%" onclick="V1050VirtualAttendance.loadMoreArchiveItems()">⬇️ نمایش ۲۵ مورد بعدی (${toFa(rem)} مورد باقی‌مانده)</button>` : ''}
          <button type="button" class="btn gray btn-sm" style="margin-top:8px;width:100%" onclick="V1050VirtualAttendance.openLocalHwArchive()">← بازگشت به فهرست بایگانی</button>
        </div>
      `);
    },

    openArchivePhoto(si, pi) {
      const subs = [...(this._viewingArchive?.submissions || [])].sort((a, b) => String(a.studentName || '').localeCompare(String(b.studentName || ''), 'fa'));
      const src = subs[si]?.photos?.[pi];
      if (!src) return;
      if (typeof openPhotoViewer === 'function') openPhotoViewer(src, `بایگانی-${subs[si].studentName || 'تکلیف'}-${pi + 1}.jpg`);
      else window.open(src, '_blank');
    },

    async deleteArchivedHomework(archiveKey) {
      await V1090HwArchiveDB.removeOne(archiveKey);
      if (typeof toast === 'function') toast('🗑️ این تکلیف از بایگانی گوشی حذف شد.');
      this.openLocalHwArchive();
    },

    openPhotoLightbox(subId, photoIdx) {
      const { c } = this.getContext();
      if (!c) return;
      const sub = this.getLiveHwSubs(c).find(x => String(x.id) === String(subId));
      const src = sub?.photos?.[photoIdx];
      if (!src) return;
      if (typeof openPhotoViewer === 'function') openPhotoViewer(src, `تکلیف-${sub.student_name || 'دانش‌آموز'}-${photoIdx + 1}.jpg`);
      else window.open(src, '_blank');
    },

    getHwMissingReportData(c, targetHwId) {
      const va = ensureClassVirtualAtt(c);
      const hwId = targetHwId || va.hw.currentId;
      const liveSubs = this.getLiveHwSubs(c);
      if (hwId === va.hw.currentId && liveSubs.length > 0) {
        const subs = liveSubs.filter(x => x.status !== 'rejected');
        const missing = [];
        let doneCnt = 0;
        sortStudentsFaLastFirst(c.students || []).forEach(st => {
          const nm = formatLastFirstNameV1090(st);
          if (subs.some(x => studentMatchesName(st, x.student_name, x.student_id))) doneCnt++;
          else missing.push(nm);
        });
        return { hwId, title: va.hw.title || 'تکلیف جلسه مجازی', dateISO: va.hw.dateISO || todayIsoStr(), doneCnt, missing };
      }
      const hist = va.hw.history?.[hwId];
      if (hist && Array.isArray(hist.missingNames)) {
        return { hwId, title: hist.title || 'تکلیف جلسه مجازی', dateISO: hist.dateISO || todayIsoStr(), doneCnt: Number(hist.approvedCount) || 0, missing: hist.missingNames };
      }
      return { hwId, title: va.hw.title || 'تکلیف جلسه مجازی', dateISO: va.hw.dateISO || todayIsoStr(), doneCnt: 0, missing: sortStudentsFaLastFirst(c.students || []).map(st => formatLastFirstNameV1090(st)) };
    },

    buildHwMissingText(s, c, targetHwId) {
      const data = this.getHwMissingReportData(c, targetHwId);
      return [
        `📋 گزارش کسانی که تکلیف ننوشتند — ${formatFullClassTitleV1090(s, c)} (${s.name})`,
        `📚 تکلیف: ${data.title} | 📅 ${fmtJalali(data.dateISO)}`,
        `✅ ارسال کرده‌اند: ${toFa(data.doneCnt)} نفر | ❌ ننوشته‌اند: ${toFa(data.missing.length)} نفر`,
        data.missing.length ? `\nاسامی کسانی که تکلیف ارسال نکردند:\n${data.missing.map((n, i) => `${toFa(i + 1)}. ${n}`).join('\n')}` : '\n🎉 همه دانش‌آموزان تکلیف خود را ارسال کرده‌اند.'
      ].join('\n');
    },

    copyHwReport(targetHwId) {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      navigator.clipboard?.writeText(this.buildHwMissingText(s, c, targetHwId));
      if (typeof toast === 'function') toast('📋 گزارش کسانی که تکلیف ننوشتند کپی شد!');
    },

    openMissingHwReport(targetHwId) {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      const va = ensureClassVirtualAtt(c);
      const allHwIds = Array.from(new Set([va.hw.currentId, ...Object.keys(va.hw.history || {})])).filter(Boolean);
      const selId = targetHwId || va.hw.currentId;
      const data = this.getHwMissingReportData(c, selId);
      const hdr = typeof formHeader === 'function' ? formHeader(`❌ گزارش کسانی که تکلیف ننوشتند — ${formatFullClassTitleV1090(s, c)}`) : '<h3>❌ ننوشته‌ها</h3>';
      const listHtml = data.missing.length
        ? data.missing.map((nm, i) => `<div style="padding:7px 10px;border-bottom:1px solid var(--border-subtle);font-size:13px;font-weight:800;display:flex;justify-content:space-between"><span>${toFa(i + 1)}. ${esc(nm)}</span><span style="color:#DC2626;font-size:11px">❌ ارسال نشده</span></div>`).join('')
        : '<div style="padding:18px;text-align:center;color:#15803D;font-weight:900">🎉 همه دانش‌آموزان این تکلیف را ارسال کرده‌اند!</div>';

      openModal(hdr + `
        <div class="v1050-box">
          ${allHwIds.length > 1 ? `
            <div style="margin-bottom:8px">
              <label style="font-size:11px;font-weight:800">انتخاب تکلیف:</label>
              <select onchange="V1050VirtualAttendance.openMissingHwReport(this.value)">
                ${allHwIds.map(id => {
                  const h = va.hw.history?.[id];
                  const lbl = id === va.hw.currentId ? `${va.hw.title || 'تکلیف فعلی'} (${fmtJalali(va.hw.dateISO || todayIsoStr())})` : `${h?.title || 'تکلیف'} (${fmtJalali(h?.dateISO || '')})`;
                  return `<option value="${esc(id)}" ${id === selId ? 'selected' : ''}>📚 ${esc(lbl)}</option>`;
                }).join('')}
              </select>
            </div>
          ` : ''}
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px">
            <b style="font-size:12.5px;color:var(--primary)">📚 ${esc(data.title)}</b>
            <span class="chip" style="font-size:11px;font-weight:900">✅ ${toFa(data.doneCnt)} ارسال | ❌ ${toFa(data.missing.length)} ننوشته</span>
          </div>
          <div style="max-height:260px;overflow-y:auto;border:1px solid var(--border);border-radius:10px;background:var(--card)">${listHtml}</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px">
            <button type="button" class="btn primary btn-sm" style="flex:1" onclick="V1050VirtualAttendance.copyHwReport('${esc(selId)}')">📋 کپی لیست ننوشته‌ها</button>
            <button type="button" class="btn gray btn-sm" onclick="V1050VirtualAttendance.renderModal(false)">← بازگشت</button>
          </div>
        </div>
      `);
    },

    isAlreadyInClassV1070(c, firstName, lastName) {
      const a = normCompact(`${firstName || ''} ${lastName || ''}`);
      const b = normCompact(`${lastName || ''} ${firstName || ''}`);
      if (!a) return false;
      return (c.students || []).some(st => {
        const lf = normCompact(formatLastFirstNameV1090(st));
        const fl = normCompact(`${st.firstName || st.name || ''} ${st.lastName || st.family || ''}`);
        return lf === a || lf === b || fl === a || fl === b;
      });
    },

    addRegisteredStudentToClassV1070(c, reg) {
      if (!c || !reg) return false;
      const fn = String(reg.first_name || '').trim();
      const ln = String(reg.last_name || '').trim();
      if (!fn || !ln || this.isAlreadyInClassV1070(c, fn, ln)) return false;
      if (!Array.isArray(c.students)) c.students = [];
      const birthVal = typeof normalizeJalaliInput === 'function' ? normalizeJalaliInput(reg.birth_date || '') : String(reg.birth_date || '');
      const st = {
        id: typeof uid === 'function' ? uid() : ('st_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)),
        name: fn, lastName: ln, fatherName: String(reg.father_name || '').trim(), birth: birthVal,
        phone: String(reg.phone || '').trim(), photo: String(reg.photo || ''),
        attnNote: String(reg.medical_note || '').trim(), interests: String(reg.interests || '').trim(),
        notes: '', status: 'none'
      };
      if (typeof behaviorData === 'function') behaviorData(st);
      if (typeof gradesData === 'function') gradesData(st);
      c.students.push(st);
      return true;
    },

    _patchRegCardInPlace(reg, c) {
      try {
        const card = document.querySelector(`[data-reg-card-id="${CSS.escape(String(reg.id))}"]`);
        if (!card) return false;
        const badgeEl = card.querySelector('[data-reg-badge]');
        if (badgeEl) {
          badgeEl.innerHTML = reg.status === 'approved'
            ? '<span class="v1050-time-ok">✅ به کلاس اضافه شد</span>'
            : reg.status === 'rejected'
              ? '<span style="background:#FEE2E2;color:#B91C1C;padding:2px 7px;border-radius:999px;font-size:10.5px;font-weight:800">❌ رد شده</span>'
              : '<span class="v1050-time-late">🆕 در انتظار تأیید</span>';
        }
        const actEl = card.querySelector('[data-reg-actions]');
        if (actEl) {
          const alreadyNow = this.isAlreadyInClassV1070(c, reg.first_name, reg.last_name);
          if (reg.status === 'approved') {
            actEl.innerHTML = '';
          } else if (reg.status === 'rejected') {
            actEl.innerHTML = !alreadyNow ? `<button type="button" class="btn green btn-sm" onclick="V1050VirtualAttendance.setRegistrationStatus('${esc(reg.id)}','approved')">🔄 تأیید و افزودن به کلاس</button>` : '';
          }
        }
        const regs = this.getLiveRegs(c);
        const pendingCnt = regs.filter(x => x.status === 'pending').length;
        const approvedCnt = regs.filter(x => x.status === 'approved').length;
        const statsChip = document.getElementById('v1389RegStatsChip');
        if (statsChip) statsChip.textContent = `${toFa(pendingCnt)} جدید | ${toFa(approvedCnt)} تأیید`;
        const purgeBtn = document.getElementById('v1389RegPurgeBtn');
        if (purgeBtn) purgeBtn.style.display = approvedCnt > 0 ? '' : 'none';
        return true;
      } catch (_) {
        return false;
      }
    },

    async setRegistrationStatus(regId, newStatus) {
      const key = String(regId);
      if (!this._busyRegIds) this._busyRegIds = new Set();
      if (this._busyRegIds.has(key)) return;
      this._busyRegIds.add(key);
      this._mutatingUntil = Date.now() + 3500;
      try {
        if (typeof isFrozenTerm === 'function' && isFrozenTerm()) {
          if (typeof toast === 'function') toast('❄️ این ترم فریز شده و قابل ویرایش نیست.');
          return;
        }
        const { s, c } = this.getContext();
        if (!c) return;
        const reg = this.getLiveRegs(c).find(x => String(x.id) === key);
        if (!reg) return;
        const patch = { status: newStatus };
        let added = false;
        if (newStatus === 'approved') {
          const now = Date.now();
          patch.approved_at = new Date(now).toISOString();
          patch.expires_at = new Date(now + HW_RETENTION_MS).toISOString();
          added = this.addRegisteredStudentToClassV1070(c, reg);
        } else if (newStatus === 'rejected') {
          patch.approved_at = null; patch.expires_at = null;
        }
        Object.assign(reg, patch);
        if (!this._patchRegCardInPlace(reg, c)) this.renderModal(true);
        persistPhoneSafe();
        let serverOk = false;
        const regPatchUrl = `${SB_URL}/rest/v1/virtual_student_registrations?id=eq.${encodeURIComponent(regId)}`;
        const regPatchBody = JSON.stringify(patch);
        try {
          const pRes = await fetch(regPatchUrl, {
            method: 'PATCH',
            headers: getTeacherSbHeaders({ 'Content-Type': 'application/json', 'Prefer': 'return=minimal' }),
            body: regPatchBody
          });
          serverOk = Boolean(pRes && pRes.ok);
          if (!serverOk) console.warn('[VirtualClass] Registration PATCH failed:', pRes?.status);
          if (added && s) await this.publishConfigToSupabase(s, c, true);
        } catch (err) {
          console.warn('[VirtualClass] Registration PATCH network error:', err);
        }
        if (!serverOk) {
          DamVirtualOutbox.enqueue({
            dedupKey: 'reg:' + key,
            url: regPatchUrl,
            method: 'PATCH',
            body: regPatchBody,
            label: 'وضعیت ثبت‌نام'
          });
        }
        if (typeof toast === 'function') {
          if (!serverOk) {
            toast('⏳ روی گوشی ثبت شد و در صف ارسال خودکار قرار گرفت.');
          } else {
            toast(newStatus === 'approved'
              ? (added ? '✅ دانش‌آموز جدید با عکس و مشخصات در حافظه تلفن و لیست کلاس ثبت شد.' : 'ℹ️ این دانش‌آموز قبلاً در کلاس ثبت شده بود.')
              : '❌ درخواست ثبت‌نام رد شد.');
          }
        }
      } finally {
        this._busyRegIds.delete(key);
      }
    },

    changeRegDate(dateVal) {
      this.selectedRegDate = dateVal || 'all';
      this._renderIfOpen(true);
    },

    async approveAllRegistrations() {
      if (typeof isFrozenTerm === 'function' && isFrozenTerm()) {
        if (typeof toast === 'function') toast('❄️ این ترم فریز شده و قابل ویرایش نیست.');
        return;
      }
      const { s, c } = this.getContext();
      if (!c) return;
      const va = ensureClassVirtualAtt(c);
      const pending = this.getLiveRegs(c).filter(x => x.status === 'pending');
      if (!pending.length) { if (typeof toast === 'function') toast('ثبت‌نام جدیدی در انتظار تأیید نیست.'); return; }
      const now = Date.now();
      const approvedAt = new Date(now).toISOString();
      const expiresAt = new Date(now + HW_RETENTION_MS).toISOString();
      let addedCount = 0, skippedCount = 0;
      for (const reg of pending) {
        reg.status = 'approved'; reg.approved_at = approvedAt; reg.expires_at = expiresAt;
        if (this.addRegisteredStudentToClassV1070(c, reg)) addedCount++; else skippedCount++;
      }
      persistPhoneSafe();
      const bulkRegUrl = `${SB_URL}/rest/v1/virtual_student_registrations?class_code=eq.${encodeURIComponent(va.classCode)}&status=eq.pending`;
      const bulkRegBody = JSON.stringify({ status: 'approved', approved_at: approvedAt, expires_at: expiresAt });
      let bulkRegOk = false;
      try {
        const bRes = await fetch(bulkRegUrl, {
          method: 'PATCH',
          headers: getTeacherSbHeaders({ 'Content-Type': 'application/json', 'Prefer': 'return=minimal' }),
          body: bulkRegBody
        });
        bulkRegOk = Boolean(bRes && bRes.ok);
        if (s) await this.publishConfigToSupabase(s, c, true);
      } catch (_) {}
      if (!bulkRegOk) {
        DamVirtualOutbox.enqueue({ dedupKey: 'reg_bulk:' + va.classCode, url: bulkRegUrl, method: 'PATCH', body: bulkRegBody, label: 'تأیید گروهی ثبت‌نام‌ها' });
      }
      this._renderIfOpen(true);
      if (typeof toast === 'function') {
        toast(`✅ ${toFa(addedCount)} دانش‌آموز جدید به کلاس اضافه شدند${skippedCount ? ` (${toFa(skippedCount)} مورد تکراری رد شد)` : ''}.`);
      }
    },

    async purgeApprovedRegsNow() {
      const { c } = this.getContext();
      if (!c) return;
      const va = ensureClassVirtualAtt(c);
      try {
        const dRes = await fetch(`${SB_URL}/rest/v1/virtual_student_registrations?class_code=eq.${encodeURIComponent(va.classCode)}&status=eq.approved`, {
          method: 'DELETE', headers: getTeacherSbHeaders()
        });
        if (!dRes || !dRes.ok) throw new Error('HTTP ' + (dRes?.status || 0));
        this.setLiveRegs(c, this.getLiveRegs(c).filter(x => x.status !== 'approved'));
        this._renderIfOpen(true);
        if (typeof toast === 'function') toast('🗑️ رکوردهای ثبت‌نام از سرور پاک شدند (دانش‌آموزان در حافظه تلفن محفوظ هستند).');
      } catch (_) {
        if (typeof toast === 'function') toast('⚠️ خطا در پاک‌سازی سرور؛ اینترنت را بررسی کنید.');
      }
    },

    copyLink(modeShort) {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      const link = this.buildShareLink(s, c, modeShort);
      const va = ensureClassVirtualAtt(c);
      const fullTitle = formatFullClassTitleV1090(s, c);
      const prefix = modeShort === 'hw'
        ? `${va.hw.allowMode === 'voice' ? '🎙️' : '📸'} لینک ثابت ارسال تکلیف (${va.hw.title || 'تکلیف مجازی'})`
        : modeShort === 'reg'
          ? '🎓 لینک ثابت ثبت‌نام آنلاین'
          : modeShort === 'rep'
            ? '📊 لینک ثابت گزارش تصویری و کارنامه دانش‌آموز'
            : modeShort === 'exam'
              ? `📝 لینک ثابت آزمون آنلاین (${va.onlineExam?.title || 'آزمون کلاس'})`
              : modeShort === 'poll'
                ? `🗳️ لینک ثابت نظرسنجی (${va.poll?.question ? String(va.poll.question).slice(0, 40) : 'نظرسنجی کلاس'})`
              : '✋ لینک ثابت حضور و غیاب آنلاین';
      const msg = `${prefix}\n🏫 ${fullTitle} (${s.name}):\n${link}`;
      navigator.clipboard?.writeText(msg);
      if (typeof toast === 'function') toast(`📋 ${prefix} کپی شد!`);
    },

    async updatePolicy(key, val) {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      this._mutatingUntil = Date.now() + 4500;
      const va = ensureClassVirtualAtt(c);
      va[key] = val;
      persistPhoneSafe();
      if (typeof toast === 'function') toast('✅ تنظیم ذخیره شد.');
      await this.publishConfigToSupabase(s, c, true);
    },

    async changeDate(newIso) {
      if (!newIso || !/^\d{4}-\d{2}-\d{2}$/.test(String(newIso))) return;
      this.selectedDate = String(newIso);
      const seq = ++this._dateFetchSeq;
      const { c } = this.getContext();
      if (c) await this.fetchLiveLogsFromSupabase(c, this.selectedDate, true);
      if (seq !== this._dateFetchSeq || this._wheelOpen) return;
      this._renderIfOpen(true);
    },

    async refreshLive() {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      let _cancelled = false;
      if (window.DamProgress) window.DamProgress.start({
        title: '✋ دریافت حضور و غیاب',
        stage: 'همگام‌سازی تنظیمات کلاس...',
        estimatedSec: 4,
        initialPct: 20,
        steps: ['همگام‌سازی تنظیمات کلاس', 'دریافت لیست حاضران از سرور', 'بروزرسانی جدول حضور'],
        onCancel: () => { _cancelled = true; }
      });
      try {
        await this.publishConfigToSupabase(s, c, true);
        if (_cancelled) return;
        if (window.DamProgress) window.DamProgress.update(68, 'دریافت رکوردهای تاریخ انتخاب‌شده...', 1);
        await this.fetchLiveLogsFromSupabase(c, this.selectedDate, false);
        if (_cancelled) return;
        if (window.DamProgress) window.DamProgress.done('لیست حضور بروزرسانی شد ✅');
        this._renderIfOpen(true);
      } catch (e) {
        if (window.DamProgress) window.DamProgress.fail();
      }
    },

    async refreshHomework() {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      let _cancelled = false;
      if (window.DamProgress) window.DamProgress.start({
        title: '📸 دریافت تکالیف دانش‌آموزان',
        stage: 'همگام‌سازی تنظیمات کلاس...',
        estimatedSec: 6,
        initialPct: 18,
        steps: ['همگام‌سازی تنظیمات کلاس', 'دریافت عکس‌ها و ویس‌های ارسالی', 'آماده‌سازی لیست بررسی'],
        onCancel: () => { _cancelled = true; }
      });
      try {
        await this.publishConfigToSupabase(s, c, true);
        if (_cancelled) return;
        if (window.DamProgress) window.DamProgress.update(55, 'دریافت عکس‌ها و ویس‌های ارسالی از سرور...', 1);
        await this.fetchHomeworkSubmissionsFromSupabase(c, false);
        if (_cancelled) return;
        if (window.DamProgress) window.DamProgress.done('تکالیف بروزرسانی شد ✅');
        this._renderIfOpen(true);
      } catch (e) {
        if (window.DamProgress) window.DamProgress.fail();
      }
    },

    async refreshRegistrations() {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      let _cancelled = false;
      if (window.DamProgress) window.DamProgress.start({
        title: '🎓 دریافت درخواست‌های ثبت‌نام',
        stage: 'همگام‌سازی تنظیمات کلاس...',
        estimatedSec: 4,
        initialPct: 20,
        steps: ['همگام‌سازی تنظیمات کلاس', 'دریافت درخواست‌های ثبت‌نام از سرور', 'بروزرسانی لیست'],
        onCancel: () => { _cancelled = true; }
      });
      try {
        await this.publishConfigToSupabase(s, c, true);
        if (_cancelled) return;
        if (window.DamProgress) window.DamProgress.update(65, 'دریافت درخواست‌های ثبت‌نام از سرور...', 1);
        await this.fetchRegistrationsFromSupabase(c, false);
        if (_cancelled) return;
        if (window.DamProgress) window.DamProgress.done('لیست ثبت‌نام بروزرسانی شد ✅');
        this._renderIfOpen(true);
      } catch (e) {
        if (window.DamProgress) window.DamProgress.fail();
      }
    },

    getStudentActivitySignals(c, st, dateISO) {
      const va = ensureClassVirtualAtt(c);
      const logs = Array.isArray(va.logs?.[dateISO]) ? va.logs[dateISO] : [];
      const att = c.attendance?.[dateISO]?.[st.id];
      const attHit = logs.find(l => studentMatchesName(st, l.studentName, l.studentId));
      const isMarkedAbsent = att?.status === 'absent';
      const hasAttendance = !isMarkedAbsent && (att?.status === 'present' || att?.status === 'late' || !!attHit);

      const toLocalDayIso = (raw) => {
        if (!raw) return '';
        const str = String(raw).trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
        const dt = new Date(str);
        if (!Number.isFinite(dt.getTime())) return '';
        const y = dt.getFullYear();
        const m = String(dt.getMonth() + 1).padStart(2, '0');
        const d = String(dt.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
      };

      const hwSubs = typeof this.getLiveHwSubs === 'function' ? this.getLiveHwSubs(c) : [];
      const hasHw = Array.isArray(hwSubs) && hwSubs.some(sub => {
        if (!sub || sub.status === 'rejected') return false;
        if (!studentMatchesName(st, sub.student_name, sub.student_id)) return false;
        const subDay = toLocalDayIso(sub.date_iso || sub.created_at || va.hw?.dateISO);
        return subDay === dateISO;
      });

      const examSubs = Array.isArray(va.onlineExam?.submissions) ? va.onlineExam.submissions : [];
      const hasExam = examSubs.some(sub => {
        if (!sub || !studentMatchesName(st, sub.student_name, sub.student_id)) return false;
        const exDay = toLocalDayIso(sub.submitted_at || sub.created_at);
        return exDay === dateISO;
      });

      return { hasAttendance, attHit, hasHw, hasExam };
    },

    copyReport() {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      const activeNoAtt = [];
      const fullAbsents = [];
      let presentCnt = 0;

      sortStudentsFaLastFirst(c.students || []).forEach(st => {
        const nm = formatLastFirstNameV1090(st);
        const sig = this.getStudentActivitySignals(c, st, this.selectedDate);
        if (sig.hasAttendance) {
          presentCnt++;
        } else if (sig.hasHw || sig.hasExam) {
          const acts = [];
          if (sig.hasHw) acts.push('📸 تکلیف مجازی');
          if (sig.hasExam) acts.push('📝 آزمون آنلاین');
          activeNoAtt.push({ name: nm, activity: acts.join(' + ') });
        } else {
          fullAbsents.push(nm);
        }
      });

      const statsLine = activeNoAtt.length
        ? `✅ حاضر: ${toFa(presentCnt)} نفر | ⚠️ بدون حاضری با فعالیت: ${toFa(activeNoAtt.length)} نفر | ❌ غایب کامل: ${toFa(fullAbsents.length)} نفر`
        : `✅ حاضر: ${toFa(presentCnt)} نفر | ❌ غایب کامل: ${toFa(fullAbsents.length)} نفر`;

      const lines = [
        `📡 گزارش حضور و غیاب (کلاس مجازی) — ${formatFullClassTitleV1090(s, c)} (${s.name})`,
        `📅 تاریخ: ${fmtJalali(this.selectedDate)}`,
        statsLine
      ];

      if (activeNoAtt.length) {
        lines.push(`\n⚠️ حاضری نزده‌اند ولی فعالیت داشته‌اند:\n${activeNoAtt.map((item, i) => `${toFa(i + 1)}. ${item.name} (${item.activity})`).join('\n')}\n💡 یادآوری محترمانه: لطفاً در جلسات بعد علاوه بر انجام تکلیف یا آزمون، حتماً لینک حضور و غیاب را هم ثبت کنید.`);
      }

      if (fullAbsents.length) {
        lines.push(`\n❌ غایبین کامل:\n${fullAbsents.map((n, i) => `${toFa(i + 1)}. ${n}`).join('\n')}`);
      } else if (!activeNoAtt.length) {
        lines.push('\n🎉 همه دانش‌آموزان حاضر بودند.');
      }

      const text = lines.join('\n');
      navigator.clipboard?.writeText(text);
      if (typeof toast === 'function') toast('📋 گزارش هوشمند غایبین کپی شد!');
      return text;
    },

    copyPresentReport() {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      const presentItems = [];
      const activeNoAtt = [];
      let lateCnt = 0, absentCnt = 0;

      sortStudentsFaLastFirst(c.students || []).forEach(st => {
        const nm = formatLastFirstNameV1090(st);
        const sig = this.getStudentActivitySignals(c, st, this.selectedDate);
        const attRec = c.attendance?.[this.selectedDate]?.[st.id];
        if (sig.hasAttendance) {
          const isLate = (sig.attHit?.status === 'late') || (attRec?.status === 'late');
          if (isLate) lateCnt++;
          const timeStr = sig.attHit?.checkedTime || attRec?.virtualTime || '';
          const acts = [];
          if (sig.hasHw) acts.push('📸 تکلیف');
          if (sig.hasExam) acts.push('📝 آزمون');
          presentItems.push({ name: nm, isLate, time: timeStr, acts });
        } else if (sig.hasHw || sig.hasExam) {
          absentCnt++;
          const acts = [];
          if (sig.hasHw) acts.push('📸 تکلیف');
          if (sig.hasExam) acts.push('📝 آزمون');
          activeNoAtt.push({ name: nm, acts });
        } else {
          absentCnt++;
        }
      });

      const purePresent = presentItems.length - lateCnt;
      const lines = [
        `📡 گزارش حاضران (کلاس مجازی) — ${formatFullClassTitleV1090(s, c)} (${s.name})`,
        `📅 تاریخ: ${fmtJalali(this.selectedDate)}`,
        `✅ حاضر: ${toFa(purePresent)} نفر | 🟡 تأخیر: ${toFa(lateCnt)} نفر | ❌ غایب: ${toFa(absentCnt)} نفر`
      ];

      if (presentItems.length) {
        lines.push('\n🟢 فهرست حاضران با جزئیات:');
        presentItems.forEach((it, i) => {
          const stLbl = it.isLate ? '🟡 تأخیر' : '🟢 حاضر';
          const tm = it.time ? ` | ساعت ${toFa(it.time)}` : '';
          const actTxt = it.acts.length ? ` | ${it.acts.join(' + ')}` : '';
          lines.push(`${toFa(i + 1)}. ${it.name} — ${stLbl}${tm}${actTxt}`);
        });
      } else {
        lines.push('\nℹ️ هیچ حاضری برای این تاریخ ثبت نشده است.');
      }

      if (activeNoAtt.length) {
        lines.push('\n⚠️ بدون حاضری اما دارای فعالیت:');
        activeNoAtt.forEach((it, i) => {
          lines.push(`${toFa(i + 1)}. ${it.name} (${it.acts.join(' + ')})`);
        });
      }

      const text = lines.join('\n');
      navigator.clipboard?.writeText(text);
      if (typeof toast === 'function') toast('📋 گزارش حاضران با جزئیات کپی شد!');
      return text;
    },

    toggleVirtualAttStudentStatus(studentId, explicitStatus = '') {
      if (typeof isFrozenTerm === 'function' && isFrozenTerm()) {
        if (typeof toast === 'function') toast('❄️ این ترم فریز شده و قابل ویرایش نیست.');
        return;
      }
      const { c } = this.getContext();
      if (!c) return;
      const st = (c.students || []).find(x => String(x.id) === String(studentId));
      if (!st) return;
      const va = ensureClassVirtualAtt(c);
      const dIso = this.selectedDate || todayIsoStr();
      if (!Array.isArray(va.logs[dIso])) va.logs[dIso] = [];
      if (!c.attendance || typeof c.attendance !== 'object') c.attendance = {};
      if (!c.attendance[dIso] || typeof c.attendance[dIso] !== 'object') c.attendance[dIso] = {};
      const curLogIdx = va.logs[dIso].findIndex(l => studentMatchesName(st, l.studentName, l.studentId));
      const curAtt = c.attendance[dIso][st.id];
      const curStatus = curAtt?.status || (curLogIdx >= 0 ? (va.logs[dIso][curLogIdx].status === 'late' ? 'late' : 'present') : 'absent');
      const nextStatus = explicitStatus || (curStatus === 'present' ? 'late' : curStatus === 'late' ? 'absent' : 'present');
      const nm = formatLastFirstNameV1090(st);
      const nowTime = new Date().toTimeString().slice(0, 5);

      if (nextStatus === 'absent') {
        if (curLogIdx >= 0) va.logs[dIso].splice(curLogIdx, 1);
        c.attendance[dIso][st.id] = { ...(curAtt && typeof curAtt === 'object' ? curAtt : {}), status: 'absent', source: 'virtual_attendance' };
      } else {
        const checkedTime = (curLogIdx >= 0 && va.logs[dIso][curLogIdx].checkedTime) ? va.logs[dIso][curLogIdx].checkedTime : nowTime;
        if (curLogIdx >= 0) {
          va.logs[dIso][curLogIdx].status = nextStatus;
        } else {
          va.logs[dIso].push({ studentId: String(st.id), studentName: nm, checkedTime, status: nextStatus, trackingCode: 'manual', deviceId: 'teacher' });
        }
        c.attendance[dIso][st.id] = { ...(curAtt && typeof curAtt === 'object' ? curAtt : {}), status: nextStatus, virtualTime: checkedTime, source: 'virtual_attendance' };
      }
      tagVirtualSessionNote(c, dIso);
      persistPhoneSafe();
      this.refreshBackgroundTodayList();
      this._renderIfOpen(true);
      const lbl = nextStatus === 'present' ? '🟢 حاضر' : nextStatus === 'late' ? '🟡 تأخیر' : '❌ غایب';
      if (typeof toast === 'function') toast(`${nm} در تاریخ ${fmtJalali(dIso)} به «${lbl}» تغییر کرد.`);
    },

    applyToClass(markAbsent) {
      if (typeof isFrozenTerm === 'function' && isFrozenTerm()) {
        if (typeof toast === 'function') toast('❄️ این ترم فریز شده و قابل ویرایش نیست.');
        return;
      }
      const { c } = this.getContext();
      if (!c) return;
      const res = syncVirtualLogsToClassAttendanceV1050(c, this.selectedDate, markAbsent);
      persistPhoneSafe();
      this.refreshBackgroundTodayList();
      this._renderIfOpen(true);
      if (typeof toast === 'function') {
        toast(`✅ در دفتر کلاس برای ${fmtJalali(this.selectedDate)} ثبت شد: ${toFa(res.presentCount)} حاضر، ${toFa(res.lateCount)} تأخیر، ${toFa(res.absentCount)} غایب.`);
      }
    },

    openPasteReceipts() {
      const hdr = typeof formHeader === 'function' ? formHeader('📥 پیست دسته‌جمعی رسیدهای چت') : '<h3>📥 پیست رسیدها</h3>';
      openModal(hdr + `
        <div class="v1050-box">
          <textarea id="v1050BulkPasteInp" rows="6" placeholder="پیام‌های رسید دانش‌آموزان (VATT:...) را اینجا جای‌گذاری کنید..."></textarea>
          <div style="display:flex;gap:6px;margin-top:8px">
            <button type="button" class="btn primary btn-sm" style="flex:1" onclick="V1050VirtualAttendance.processBulkPaste()">✅ استخراج و ثبت</button>
            <button type="button" class="btn gray btn-sm" onclick="V1050VirtualAttendance.renderModal(false)">بازگشت</button>
          </div>
        </div>
      `);
    },

    processBulkPaste() {
      const { c } = this.getContext();
      if (!c) return;
      const parsed = parseBulkReceiptsV1050(document.getElementById('v1050BulkPasteInp')?.value || '');
      if (!parsed.length) { if (typeof toast === 'function') toast('⚠️ رسید معتبری پیدا نشد.'); return; }
      const va = ensureClassVirtualAtt(c);
      let added = 0;
      parsed.forEach(item => {
        const d = item.dateISO || this.selectedDate;
        if (!Array.isArray(va.logs[d])) va.logs[d] = [];
        const dup = va.logs[d].some(x => (x.studentId && x.studentId === item.studentId) || normCompact(x.studentName) === normCompact(item.studentName));
        if (!dup) { va.logs[d].push(item); added++; }
      });
      syncVirtualLogsToClassAttendanceV1050(c, this.selectedDate, false);
      persistPhoneSafe();
      this.refreshBackgroundTodayList();
      if (typeof toast === 'function') toast(`✅ ${toFa(added)} حضور جدید استخراج و ثبت شد!`);
      this.renderModal(false);
    },

    toggleIncludeVirtualInGrade(checked) {
      const { c } = this.getContext();
      if (!c) return;
      c.includeVirtualInGrade = !!checked;
      persistPhoneSafe();
      this.refreshBackgroundTodayList();
      if (typeof toast === 'function') {
        toast(checked ? '✅ نمرات، کار عملی و مثبت‌های مجازی در نمره نهایی محاسبه می‌شوند.' : '🔇 نمرات، کار عملی و مثبت‌های مجازی از نمره نهایی این کلاس کنار گذاشته شدند (بدون حذف داده).');
      }
    },

    _getMonthMaxDays(y, m) {
      if (typeof getJalaliMonthDays === 'function') return getJalaliMonthDays(Number(y), Number(m));
      const mn = Number(m);
      if (mn <= 6) return 31;
      if (mn <= 11) return 30;
      return 29;
    },

    _clearWheelTimers() {
      if (this._wheelScrollTimers) {
        Object.values(this._wheelScrollTimers).forEach(t => { try { clearTimeout(t); } catch (_) {} });
      }
      this._wheelScrollTimers = {};
    },

    _updateWheelPreview() {
      const prevEl = document.getElementById('whlLivePreview');
      if (!prevEl || !this._wheelCtx) return;
      const { y, m, d, h, min } = this._wheelCtx;
      const mObj = FA_MONTHS_V1091.find(([v]) => v === m);
      const mName = mObj ? mObj[1] : m;
      prevEl.textContent = `📅 ${toFa(Number(d))} ${mName} ${toFa(y)} — ساعت ${toFa(h)}:${toFa(min)}`;
    },

    _syncWheelDayColumn() {
      if (!this._wheelCtx) return;
      const maxD = this._getMonthMaxDays(this._wheelCtx.y, this._wheelCtx.m);
      if (Number(this._wheelCtx.d) > maxD) {
        this._wheelCtx.d = String(maxD).padStart(2, '0');
      }
      const el = document.getElementById('whl_d');
      if (!el) return;
      const curBase = Number(el.dataset.baseLen || 0);
      if (curBase !== maxD) {
        const days = Array.from({ length: maxD }, (_, i) => ({ v: String(i + 1).padStart(2, '0'), l: toFa(i + 1) }));
        const looped = [...days, ...days, ...days];
        el.dataset.loop = '1';
        el.dataset.baseLen = String(maxD);
        el.innerHTML = `<div class="v1110-wheel-pad"></div>${looped.map((it, i) => `<div class="v1110-wheel-item ${(i >= maxD && i < maxD * 2 && it.v === this._wheelCtx.d) ? 'active' : ''}" data-val="${it.v}">${it.l}</div>`).join('')}<div class="v1110-wheel-pad"></div>`;
        this._wireSingleWheelCol('d');
      }
      this._positionSingleWheelCol('d');
    },

    _restorePreWheelScroll() {
      const savedTop = Number(this._preWheelScrollTop || 0);
      if (savedTop <= 0) return;
      const restore = () => {
        const sh = document.getElementById('sheet');
        if (sh) sh.scrollTop = savedTop;
      };
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(restore);
      else restore();
    },

    openWheelPicker(section, which) {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      this._preWheelScrollTop = document.getElementById('sheet')?.scrollTop || 0;
      this._clearWheelTimers();
      this._wheelOpen = true;
      const va = ensureClassVirtualAtt(c);
      const curIso = section === 'hw'
        ? (which === 'end' ? va.hwSchedule?.endAt : va.hwSchedule?.startAt)
        : section === 'exam'
          ? (which === 'end' ? va.onlineExam?.noEntryAt : va.onlineExam?.startAt)
          : section === 'poll'
            ? (which === 'end' ? va.poll?.endAt : va.poll?.startAt)
          : (which === 'end' ? va.attSchedule?.endAt : va.attSchedule?.startAt);
      const baseIso = curIso || new Date().toISOString();
      const parts = isoToJalaliPartsV1091(baseIso);
      const [hStr, mStr] = (parts.time || '08:00').split(':');
      const initY = parts.y || '1405';
      const initM = parts.m || '09';
      const maxD = this._getMonthMaxDays(initY, initM);
      const clampedD = String(Math.min(maxD, Math.max(1, Number(parts.d) || 1))).padStart(2, '0');
      const days = Array.from({ length: maxD }, (_, i) => ({ v: String(i + 1).padStart(2, '0'), l: toFa(i + 1) }));
      const months = FA_MONTHS_V1091.map(([v, l]) => ({ v, l }));
      const years = Array.from({ length: 17 }, (_, i) => ({ v: String(1404 + i), l: toFa(1404 + i) }));
      const hours = Array.from({ length: 24 }, (_, i) => ({ v: String(i).padStart(2, '0'), l: toFa(String(i).padStart(2, '0')) }));
      const mins = Array.from({ length: 60 }, (_, i) => ({ v: String(i).padStart(2, '0'), l: toFa(String(i).padStart(2, '0')) }));

      this._wheelCtx = {
        section,
        which,
        d: clampedD,
        m: initM,
        y: initY,
        h: String(Math.min(23, Math.max(0, Number(hStr) || 0))).padStart(2, '0'),
        min: String(Math.min(59, Math.max(0, Number(mStr) || 0))).padStart(2, '0')
      };

      const buildCol = (colId, items, selVal) => {
        const isLoop = colId !== 'y' && items.length >= 6;
        const baseLen = items.length;
        const renderList = isLoop ? [...items, ...items, ...items] : items;
        return `
        <div class="v1110-wheel-col" id="whl_${colId}" data-col="${colId}" data-loop="${isLoop ? '1' : '0'}" data-base-len="${baseLen}">
          <div class="v1110-wheel-pad"></div>
          ${renderList.map((it, i) => `<div class="v1110-wheel-item ${((!isLoop || (i >= baseLen && i < baseLen * 2)) && it.v === selVal) ? 'active' : ''}" data-val="${it.v}">${it.l}</div>`).join('')}
          <div class="v1110-wheel-pad"></div>
        </div>
      `;
      };

      const titleTxt = section === 'exam'
        ? `⏰ انتخاب ${which === 'end' ? 'زمان عدم پذیرش' : 'زمان شروع'} (آزمون آنلاین)`
        : section === 'poll'
          ? `⏰ انتخاب ${which === 'end' ? 'زمان پایان' : 'زمان شروع'} (نظرسنجی)`
          : `⏰ انتخاب ${which === 'end' ? 'زمان پایان' : 'زمان شروع'} (${section === 'hw' ? 'تکلیف' : 'حضور و غیاب'})`;
      const hdr = typeof formHeader === 'function' ? formHeader(titleTxt) : `<h3>${titleTxt}</h3>`;

      openModal(hdr + `
        <div class="v1110-wheel-modal">
          <div id="whlLivePreview" class="v1110-wheel-preview"></div>
          <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin-bottom:10px">
            <button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.jumpWheelQuickNow(0)">⚡ الان</button>
            <button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.jumpWheelQuickNow(60)">+۱ ساعت</button>
            <button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.jumpWheelQuickDay(0)">📅 امروز</button>
            <button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.jumpWheelQuickDay(1)">📅 فردا</button>
          </div>
          <div class="v1110-wheel-hdrs">
            <span>روز</span><span>ماه</span><span>سال</span><span>ساعت</span><span>دقیقه</span>
          </div>
          <div class="v1110-wheels-row">
            <div class="v1110-wheel-band"></div>
            ${buildCol('d', days, this._wheelCtx.d)}
            ${buildCol('m', months, this._wheelCtx.m)}
            ${buildCol('y', years, this._wheelCtx.y)}
            ${buildCol('h', hours, this._wheelCtx.h)}
            ${buildCol('min', mins, this._wheelCtx.min)}
          </div>
          <div style="display:flex;gap:8px;margin-top:12px">
            <button type="button" class="btn primary" style="flex:1" onclick="V1050VirtualAttendance.confirmWheelPicker()">✅ تأیید و ذخیره زمان</button>
            <button type="button" class="btn gray" onclick="V1050VirtualAttendance.cancelWheelPicker()">انصراف</button>
          </div>
        </div>
      `);

      this._updateWheelPreview();
      requestAnimationFrame(() => {
        this._wireWheelCols();
        setTimeout(() => { if (this._wheelOpen) this._positionWheelCols(); }, 160);
      });
    },

    cancelWheelPicker() {
      this._clearWheelTimers();
      this._wheelOpen = false;
      this._wheelCtx = null;
      this.renderModal(false);
      this._restorePreWheelScroll();
    },

    _wheelLockUntil: 0,
    _positionSingleWheelCol(colKey) {
      if (!this._wheelCtx) return;
      const el = document.getElementById('whl_' + colKey);
      if (!el) return;
      const items = Array.from(el.querySelectorAll('.v1110-wheel-item'));
      if (!items.length) return;
      const itemH = items[0].offsetHeight || 36;
      const isLoop = el.dataset.loop === '1';
      const baseLen = Number(el.dataset.baseLen || items.length);
      const rawIdx = Math.max(0, items.slice(0, baseLen).findIndex(x => x.dataset.val === this._wheelCtx[colKey]));
      const selIdx = isLoop ? (baseLen + rawIdx) : rawIdx;
      this._wheelLockUntil = Date.now() + 260;
      el.scrollTop = selIdx * itemH;
      items.forEach((it, i) => it.classList.toggle('active', i === selIdx));
    },

    _positionWheelCols() {
      if (!this._wheelCtx) return;
      this._wheelLockUntil = Date.now() + 280;
      ['d', 'm', 'y', 'h', 'min'].forEach(colKey => this._positionSingleWheelCol(colKey));
      this._updateWheelPreview();
    },

    _wireSingleWheelCol(colKey) {
      const el = document.getElementById('whl_' + colKey);
      if (!el) return;
      const items = Array.from(el.querySelectorAll('.v1110-wheel-item'));
      el.onscroll = () => {
        if (Date.now() < this._wheelLockUntil || !this._wheelCtx) return;
        clearTimeout(this._wheelScrollTimers[colKey]);
        this._wheelScrollTimers[colKey] = setTimeout(() => {
          if (Date.now() < this._wheelLockUntil || !this._wheelCtx) return;
          const liveItems = Array.from(el.querySelectorAll('.v1110-wheel-item'));
          if (!liveItems.length) return;
          const itemH = liveItems[0].offsetHeight || 36;
          const isLoop = el.dataset.loop === '1';
          const baseLen = Number(el.dataset.baseLen || liveItems.length);
          let idx = Math.max(0, Math.min(liveItems.length - 1, Math.round(el.scrollTop / itemH)));
          const newVal = liveItems[idx].dataset.val;
          if (isLoop && baseLen > 0 && (idx < baseLen || idx >= baseLen * 2)) {
            idx = baseLen + (idx % baseLen);
            this._wheelLockUntil = Date.now() + 160;
            el.scrollTop = idx * itemH;
          } else {
            const targetTop = idx * itemH;
            if (Math.abs(el.scrollTop - targetTop) > 2) {
              this._wheelLockUntil = Date.now() + 180;
              try { el.scrollTo({ top: targetTop, behavior: 'smooth' }); } catch (_) { el.scrollTop = targetTop; }
            }
          }
          liveItems.forEach((it, i) => it.classList.toggle('active', i === idx));
          if (this._wheelCtx[colKey] !== newVal) {
            this._wheelCtx[colKey] = newVal;
            if (colKey === 'm' || colKey === 'y') this._syncWheelDayColumn();
            this._updateWheelPreview();
          }
        }, 110);
      };
      items.forEach((it, idx) => {
        it.onclick = () => {
          if (!this._wheelCtx) return;
          const itemH = items[0]?.offsetHeight || 36;
          this._wheelLockUntil = Date.now() + 260;
          this._wheelCtx[colKey] = it.dataset.val;
          items.forEach((x, i) => x.classList.toggle('active', i === idx));
          try { el.scrollTo({ top: idx * itemH, behavior: 'smooth' }); } catch (_) { el.scrollTop = idx * itemH; }
          if (colKey === 'm' || colKey === 'y') this._syncWheelDayColumn();
          this._updateWheelPreview();
        };
      });
    },

    _wireWheelCols() {
      this._positionWheelCols();
      ['d', 'm', 'y', 'h', 'min'].forEach(colKey => this._wireSingleWheelCol(colKey));
    },

    jumpWheelQuickNow(offsetMins) {
      if (!this._wheelCtx) return;
      const d = new Date(Date.now() + (Number(offsetMins) || 0) * 60000);
      const p = isoToJalaliPartsV1091(d.toISOString());
      const [hStr, mStr] = (p.time || '08:00').split(':');
      this._wheelCtx.y = p.y || this._wheelCtx.y;
      this._wheelCtx.m = p.m || this._wheelCtx.m;
      this._wheelCtx.d = p.d || this._wheelCtx.d;
      this._wheelCtx.h = hStr || this._wheelCtx.h;
      this._wheelCtx.min = mStr || this._wheelCtx.min;
      this._syncWheelDayColumn();
      this._positionWheelCols();
    },

    jumpWheelQuickDay(offsetDays) {
      if (!this._wheelCtx) return;
      const d = new Date();
      d.setDate(d.getDate() + Number(offsetDays || 0));
      const p = isoToJalaliPartsV1091(d.toISOString());
      this._wheelCtx.y = p.y || this._wheelCtx.y;
      this._wheelCtx.m = p.m || this._wheelCtx.m;
      this._wheelCtx.d = p.d || this._wheelCtx.d;
      this._syncWheelDayColumn();
      this._positionWheelCols();
    },

    async confirmWheelPicker() {
      const { s, c } = this.getContext();
      if (!s || !c || !this._wheelCtx) return;
      const va = ensureClassVirtualAtt(c);
      const { section, which, y, m, d, h, min } = this._wheelCtx;
      const maxD = this._getMonthMaxDays(y, m);
      const safeD = String(Math.min(maxD, Math.max(1, Number(d) || 1))).padStart(2, '0');
      const iso = jalaliPartsToIsoV1091(y, m, safeD, `${h}:${min}`);
      if (!iso) { if (typeof toast === 'function') toast('⚠️ تاریخ انتخاب‌شده معتبر نیست.'); return; }
      const prevSnap = {
        hwSchedule: va.hwSchedule ? { ...va.hwSchedule } : null,
        hwIsOpen: va.hwIsOpen,
        attSchedule: va.attSchedule ? { ...va.attSchedule } : null,
        attIsOpen: va.attIsOpen,
        examStartAt: va.onlineExam?.startAt || '',
        examNoEntryAt: va.onlineExam?.noEntryAt || '',
        examIsOpen: va.onlineExam?.isOpen,
        pollStartAt: va.poll?.startAt || '',
        pollEndAt: va.poll?.endAt || '',
        pollIsOpen: !!va.poll?.isOpen
      };
      if (section === 'hw') {
        if (!va.hwSchedule) va.hwSchedule = { startAt: '', endAt: '' };
        if (which === 'end') va.hwSchedule.endAt = iso; else va.hwSchedule.startAt = iso;
        va.hwIsOpen = true;
      } else if (section === 'exam') {
        if (which === 'end') va.onlineExam.noEntryAt = iso; else va.onlineExam.startAt = iso;
        if ((va.onlineExam.questions || []).length > 0) va.onlineExam.isOpen = true;
      } else if (section === 'poll') {
        if (which === 'end') va.poll.endAt = iso; else va.poll.startAt = iso;
        if (which === 'start' || (which === 'end' && new Date(iso).getTime() > Date.now())) va.poll.isOpen = true;
      } else {
        if (!va.attSchedule) va.attSchedule = { startAt: '', endAt: '' };
        if (which === 'end') va.attSchedule.endAt = iso; else va.attSchedule.startAt = iso;
        va.attIsOpen = true;
      }
      this._clearWheelTimers();
      this._wheelOpen = false;
      this._wheelCtx = null;
      persistPhoneSafe();
      this.renderModal(false);
      this._restorePreWheelScroll();
      const pubOk = section === 'exam'
        ? await this.publishOnlineExamToSupabase(s, c, true)
        : section === 'poll'
          ? await this.publishPollToSupabase(s, c, true)
          : await this.publishConfigToSupabase(s, c, true);
      if (!pubOk) {
        if (section === 'hw') { va.hwSchedule = prevSnap.hwSchedule; va.hwIsOpen = prevSnap.hwIsOpen; }
        else if (section === 'exam') { va.onlineExam.startAt = prevSnap.examStartAt; va.onlineExam.noEntryAt = prevSnap.examNoEntryAt; va.onlineExam.isOpen = prevSnap.examIsOpen; }
        else if (section === 'poll') { va.poll.startAt = prevSnap.pollStartAt; va.poll.endAt = prevSnap.pollEndAt; va.poll.isOpen = prevSnap.pollIsOpen; }
        else { va.attSchedule = prevSnap.attSchedule; va.attIsOpen = prevSnap.attIsOpen; }
        persistPhoneSafe();
        this._renderIfOpen(true);
        if (typeof toast === 'function') toast('⚠️ خطا در ثبت زمان‌بندی روی سرور؛ تغییرات به حالت قبل بازگردانده شد.');
        return;
      }
      if (section === 'exam') {
        if (typeof toast === 'function') toast(`⏰ ${which === 'end' ? 'زمان عدم پذیرش' : 'زمان شروع'} آزمون آنلاین روی ${fmtJalaliDT(iso)} تنظیم شد.`);
      } else if (section === 'poll') {
        if (typeof toast === 'function') toast(`⏰ ${which === 'end' ? 'زمان پایان' : 'زمان شروع'} نظرسنجی روی ${fmtJalaliDT(iso)} تنظیم شد.`);
      } else {
        if (typeof toast === 'function') toast(`⏰ زمان ${which === 'end' ? 'پایان' : 'شروع'} ذخیره و روی سرور فعال شد!`);
      }
    },


    // ==================== PHASE 2: ONLINE EXAM ENGINE (TEACHER PANEL) ====================
    _normalizeStudioQuestion(it, idx) {
      const rawType = String(it?.type || it?.kind || it?.qType || '').toLowerCase();
      const opts = Array.isArray(it?.options) ? it.options.map(o => String(o || '').trim()).filter(Boolean) : [];
      let type = 'essay';
      if (rawType === 'mcq' || rawType === 'test' || rawType.includes('چندگزین') || opts.length >= 2) type = 'mcq';
      else if (rawType === 'multi' || rawType.includes('چندانتخاب')) type = 'multi';
      else if (rawType === 'tf' || rawType === 'bool' || rawType.includes('صحیح') || rawType.includes('درست')) type = 'tf';
      else if (rawType === 'short' || rawType === 'blank' || rawType === 'fill' || rawType.includes('جای') || rawType.includes('کوتاه')) type = 'short';
      else if (rawType === 'dropdown' || rawType.includes('کشویی')) type = 'dropdown';
      else if (rawType === 'whiteboard' || rawType.includes('تخته')) type = 'whiteboard';
      else if (rawType === 'photo' || rawType.includes('عکس')) type = 'photo';
      else if (rawType === 'voice' || rawType.includes('صوت') || rawType.includes('ویس')) type = 'voice';

      let answer = it?.answer ?? it?.correct ?? it?.key ?? '';
      if (type === 'mcq' || type === 'dropdown') {
        const effOpts = opts.length ? opts : ['گزینه ۱', 'گزینه ۲', 'گزینه ۳', 'گزینه ۴'];
        if (String(answer ?? '').trim() === '') {
          const rawIdx = (it?.correctIndex !== undefined && it?.correctIndex !== null && it?.correctIndex !== '')
            ? Number(it.correctIndex)
            : ((it?.ans !== undefined && it?.ans !== null && it?.ans !== '' && !isNaN(Number(it.ans))) ? Number(it.ans) : -1);
          if (Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx < effOpts.length) {
            answer = effOpts[rawIdx];
          }
        } else if (/^[0-3]$/.test(String(answer).trim())) {
          const idxNum = Number(String(answer).trim());
          if (idxNum >= 0 && idxNum < effOpts.length && !effOpts.includes(String(answer).trim())) {
            answer = effOpts[idxNum];
          }
        }
      } else if (type === 'tf') {
        const rawTf = it?.tfCorrect ?? answer;
        const a = String(rawTf || '').trim().toLowerCase();
        answer = (a === 'false' || a === 'غلط' || a === 'نادرست' || a === 'خیر' || a === '0') ? 'false' : (a ? 'true' : '');
      } else if (type === 'short') {
        answer = String(it?.blankWord ?? answer ?? '').trim();
      } else if (!String(answer || '').trim()) {
        answer = String(it?.modelAnswer ?? it?.explanation ?? it?.rubric ?? '').trim();
      }
      return {
        id: it?.id || ('q_' + (idx + 1) + '_' + Math.random().toString(36).slice(2, 6)),
        type,
        text: String(it?.text || it?.q || it?.question || '').trim(),
        score: Math.max(0.25, Number(it?.score ?? it?.barom ?? 1) || 1),
        options: (type === 'mcq' || type === 'multi' || type === 'dropdown') ? (opts.length ? opts : ['گزینه ۱', 'گزینه ۲', 'گزینه ۳', 'گزینه ۴']) : [],
        answer: String(answer ?? '').trim(),
        answers: Array.isArray(it?.answers) ? it.answers.map(x => String(x).trim()).filter(Boolean) : [],
        responseMode: it?.responseMode || (type === 'whiteboard' ? 'whiteboard' : type === 'photo' ? 'photo' : type === 'voice' ? 'voice' : 'text')
      };
    },

    calcGpsDistanceMeters(lat1, lng1, lat2, lng2) {
      if (![lat1, lng1, lat2, lng2].every(v => typeof v === 'number' && Number.isFinite(v))) return Infinity;
      const R = 6371000;
      const toRad = d => d * Math.PI / 180;
      const dLat = toRad(lat2 - lat1);
      const dLng = toRad(lng2 - lng1);
      const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
      return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    },

    findGpsProximityAlerts(submissions, thresholdM = 50) {
      const alerts = new Map();
      const withGps = (submissions || []).filter(x => typeof x.gps_lat === 'number' && typeof x.gps_lng === 'number' && Number.isFinite(x.gps_lat) && Number.isFinite(x.gps_lng));
      for (let i = 0; i < withGps.length; i++) {
        for (let j = i + 1; j < withGps.length; j++) {
          const d = this.calcGpsDistanceMeters(withGps[i].gps_lat, withGps[i].gps_lng, withGps[j].gps_lat, withGps[j].gps_lng);
          if (d <= thresholdM) {
            const distTxt = `${Math.round(d)} متر`;
            const aId = withGps[i].id || withGps[i].student_name;
            const bId = withGps[j].id || withGps[j].student_name;
            if (!alerts.has(aId)) alerts.set(aId, []);
            if (!alerts.has(bId)) alerts.set(bId, []);
            alerts.get(aId).push(`${withGps[j].student_name} (${distTxt})`);
            alerts.get(bId).push(`${withGps[i].student_name} (${distTxt})`);
          }
        }
      }
      return alerts;
    },

    calculateAutoExamGrade(questions, answersMap, cfg) {
      const qs = Array.isArray(questions) ? questions : [];
      const ans = (answersMap && typeof answersMap === 'object') ? answersMap : {};
      const negMode = cfg?.negativeMarking || 'none';
      const autoEnabled = (cfg?.gradingMode || 'auto') !== 'manual';
      let autoScore = 0, maxScore = 0, correctCount = 0, wrongCount = 0, blankCount = 0, manualPending = 0;
      const norm = s => String(s ?? '').normalize('NFKC').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/\s+/g, ' ').trim().toLowerCase();

      qs.forEach(q => {
        const sc = Math.max(0, Number(q.score) || 0);
        maxScore += sc;
        const given = ans[q.id];
        const isObjective = ['mcq', 'multi', 'tf', 'short', 'dropdown'].includes(q.type);
        if (!autoEnabled || !isObjective) {
          if (given === undefined || given === null || given === '' || (Array.isArray(given) && !given.length)) blankCount++;
          else manualPending++;
          return;
        }
        const emptyGiven = given === undefined || given === null || given === '' || (Array.isArray(given) && !given.length);
        if (emptyGiven) { blankCount++; return; }

        let isCorrect = false;
        if (q.type === 'multi') {
          const expSet = new Set((q.answers && q.answers.length ? q.answers : String(q.answer || '').split(',')).map(norm).filter(Boolean));
          const gotArr = Array.isArray(given) ? given : String(given).split(',');
          const gotSet = new Set(gotArr.map(norm).filter(Boolean));
          isCorrect = expSet.size > 0 && expSet.size === gotSet.size && [...expSet].every(x => gotSet.has(x));
        } else if (q.type === 'tf') {
          const normBool = v => {
            const x = norm(v);
            if (['true', 'درست', 'صحیح', 'بله', '1'].includes(x)) return 'true';
            if (['false', 'نادرست', 'غلط', 'خیر', '0'].includes(x)) return 'false';
            return x;
          };
          isCorrect = !!q.answer && normBool(given) === normBool(q.answer);
        } else {
          isCorrect = !!q.answer && norm(given) === norm(q.answer);
        }

        if (isCorrect) {
          correctCount++;
          autoScore += sc;
        } else {
          wrongCount++;
          if (negMode === '3to1') autoScore -= sc / 3;
          else if (negMode === '1to1') autoScore -= sc;
        }
      });

      const finalAuto = Math.max(0, Math.round(autoScore * 100) / 100);
      return {
        autoScore: finalAuto,
        maxScore: Math.round(maxScore * 100) / 100,
        correctCount,
        wrongCount,
        blankCount,
        manualPending
      };
    },

    openOnlineExamPublishFromStudio() {
      const studioQs = (window.ExamApp && typeof ExamApp.getQuestions === 'function') ? (ExamApp.getQuestions() || []) : [];
      const schools = (window.db && Array.isArray(window.db.schools)) ? window.db.schools : [];
      const options = [];
      schools.forEach(s => {
        (s.classes || []).forEach(c => {
          options.push({ sid: s.id, cid: c.id, label: `${formatFullClassTitleV1090(s, c)} — ${s.name}` });
        });
      });
      if (!options.length) {
        if (typeof toast === 'function') toast('⚠️ ابتدا حداقل یک مدرسه و کلاس بسازید.');
        return;
      }
      const recentKeys = (() => {
        try { return JSON.parse(localStorage.getItem('dam_recent_classes_v1312') || '[]'); } catch (_) { return []; }
      })();
      const firstVal = (recentKeys[0] && options.some(o => `${o.sid}:::${o.cid}` === recentKeys[0]))
        ? recentKeys[0]
        : `${options[0].sid}:::${options[0].cid}`;

      const subjectColorClass = (subj) => {
        const s = String(subj || '');
        if (/قرآن/.test(s)) return 'subj-quran';
        if (/پیام|دینی|هدیه/.test(s)) return 'subj-payam';
        if (/عربی/.test(s)) return 'subj-arabic';
        if (/کار|فناوری|رایانه/.test(s)) return 'subj-tech';
        return 'subj-default';
      };

      const recentItems = recentKeys
        .map(k => {
          const [rsid, rcid] = String(k).split(':::');
          const sc = schools.find(x => String(x.id) === String(rsid));
          const cl = sc ? (sc.classes || []).find(x => String(x.id) === String(rcid)) : null;
          return (sc && cl) ? { sc, cl, val: k } : null;
        })
        .filter(Boolean)
        .slice(0, 3);

      const schoolTabsHtml = schools.length > 1
        ? `<div class="dam-cls-school-tabs">
            <button type="button" class="dam-cls-tab active" data-sid="all" onclick="V1050VirtualAttendance.filterStudioClassPicker('all', this)">همه مدارس (${toFa(options.length)})</button>
            ${schools.map(s => `<button type="button" class="dam-cls-tab" data-sid="${esc(s.id)}" onclick="V1050VirtualAttendance.filterStudioClassPicker('${esc(s.id)}', this)">🏫 ${esc(s.name)}</button>`).join('')}
          </div>`
        : '';

      const formatClsFull = (cl) => {
        const gr = String(cl?.grade || '').trim();
        const nm = String(cl?.name || '').trim();
        if (gr && nm && !nm.includes(gr)) return `${gr} ${nm}`;
        return nm || gr || 'کلاس';
      };

      this._studioSelectedClasses = firstVal ? [firstVal] : [];

      const recentHtml = recentItems.length
        ? `<div class="dam-cls-recent-wrap">
            <div class="dam-cls-section-lbl">⚡ انتخاب سریع (اخیر)</div>
            <div class="dam-cls-recent-row">
              ${recentItems.map(it => `<button type="button" class="dam-cls-recent-chip ${it.val === firstVal ? 'active' : ''}" data-cls-val="${esc(it.val)}" onclick="V1050VirtualAttendance.pickStudioClass('${esc(it.val)}')">
                <span>${esc(formatClsFull(it.cl))}</span>
                <small>${esc(it.cl.subject || it.cl.lesson || it.sc.name)}</small>
              </button>`).join('')}
            </div>
          </div>`
        : '';

      const groupedHtml = schools.map(s => {
        const clsList = s.classes || [];
        if (!clsList.length) return '';
        return `<div class="dam-cls-school-group" data-school-id="${esc(s.id)}">
          <div class="dam-cls-school-hdr">
            <span>🏫 ${esc(s.name)}</span>
            <div class="dam-cls-school-hdr-actions">
              <button type="button" class="dam-cls-selall-btn" data-selall-sid="${esc(s.id)}" onclick="V1050VirtualAttendance.toggleSchoolClassesInStudioPicker('${esc(s.id)}')">انتخاب همه</button>
              <span class="dam-cls-school-cnt">${toFa(clsList.length)} کلاس</span>
            </div>
          </div>
          <div class="dam-cls-cards-grid">
            ${clsList.map(c => {
              const val = `${s.id}:::${c.id}`;
              const stCount = Array.isArray(c.students) ? c.students.length : 0;
              const subj = c.subject || c.lesson || 'درس عمومی';
              const fullLbl = formatClsFull(c);
              const gradeBadge = c.grade ? `<span class="dam-cls-grade-pill">${esc(c.grade)}</span>` : '';
              return `<button type="button" class="dam-cls-card ${val === firstVal ? 'active' : ''}" data-cls-val="${esc(val)}" data-school-id="${esc(s.id)}" onclick="V1050VirtualAttendance.pickStudioClass('${esc(val)}')">
                <div class="dam-cls-card-top">
                  <div class="dam-cls-name-wrap">
                    <b class="dam-cls-name">${esc(fullLbl)}</b>
                    ${gradeBadge}
                  </div>
                  <span class="dam-cls-check" aria-hidden="true">✓</span>
                </div>
                <div class="dam-cls-card-meta">
                  <span class="dam-cls-subj ${subjectColorClass(subj)}">${esc(subj)}</span>
                  <span class="dam-cls-st">👥 ${toFa(stCount)} نفر</span>
                </div>
              </button>`;
            }).join('')}
          </div>
        </div>`;
      }).join('');

      const hdr = typeof formHeader === 'function' ? formHeader('📡 انتشار آزمون از آزمون‌ساز') : '<h3>📡 انتشار آزمون آنلاین</h3>';
      openModal(hdr + `
        <div class="v1050-box dam-cls-picker-modal">
          <div class="dam-cls-top-info">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
              <span>سؤالات آماده:</span>
              <span class="chip">${toFa(studioQs.length)} سؤال</span>
            </div>
            <span class="chip dam-cls-selcount-chip" id="damStudioSelCountChip">انتخاب‌شده: ${toFa(this._studioSelectedClasses.length)} کلاس</span>
          </div>
          <div style="font-size:11px;color:var(--muted);margin:-2px 0 6px">💡 می‌توانید یک یا چند کلاس را هم‌زمان انتخاب کنید</div>
          <input type="hidden" id="oeStudioTargetCls" value="${esc(firstVal)}">
          ${recentHtml}
          ${schoolTabsHtml}
          <div class="dam-cls-groups-scroll" id="damStudioClsGroups">${groupedHtml}</div>
          <label style="display:block;font-size:11.5px;font-weight:800;margin:10px 0 4px">عنوان آزمون آنلاین:</label>
          <input type="text" id="oeStudioTitle" value="${esc(document.getElementById('exTitle')?.value || 'آزمون آنلاین')}" style="margin-bottom:10px">
          <div style="display:flex;gap:8px">
            <button type="button" class="btn primary" id="damStudioConfirmBtn" style="flex:1" onclick="V1050VirtualAttendance.confirmPublishFromStudio()">✅ انتقال به کلاس و تنظیمات آزمون</button>
            <button type="button" class="btn gray" onclick="closeModal()">انصراف</button>
          </div>
        </div>
      `);
      this._syncStudioPickerUI();
    },

    _syncStudioPickerUI() {
      const sel = Array.isArray(this._studioSelectedClasses) ? this._studioSelectedClasses : [];
      const set = new Set(sel);
      const inp = document.getElementById('oeStudioTargetCls');
      if (inp) inp.value = sel[0] || '';
      document.querySelectorAll('.dam-cls-card, .dam-cls-recent-chip').forEach(el => {
        el.classList.toggle('active', set.has(el.getAttribute('data-cls-val')));
      });
      document.querySelectorAll('.dam-cls-selall-btn').forEach(btn => {
        const sid = btn.getAttribute('data-selall-sid');
        const cards = Array.from(document.querySelectorAll(`.dam-cls-card[data-school-id="${sid}"]`));
        const allOn = cards.length > 0 && cards.every(c => set.has(c.getAttribute('data-cls-val')));
        btn.textContent = allOn ? 'لغو همه' : 'انتخاب همه';
        btn.classList.toggle('all-selected', allOn);
      });
      const cntChip = document.getElementById('damStudioSelCountChip');
      if (cntChip) cntChip.textContent = `انتخاب‌شده: ${toFa(sel.length)} کلاس`;
      const btn = document.getElementById('damStudioConfirmBtn');
      if (btn) {
        btn.disabled = sel.length === 0;
        btn.textContent = sel.length > 1
          ? `✅ انتقال هم‌زمان به ${toFa(sel.length)} کلاس`
          : '✅ انتقال به کلاس و تنظیمات آزمون';
      }
    },

    pickStudioClass(val) {
      if (!Array.isArray(this._studioSelectedClasses)) this._studioSelectedClasses = [];
      const idx = this._studioSelectedClasses.indexOf(val);
      if (idx >= 0) {
        if (this._studioSelectedClasses.length > 1) {
          this._studioSelectedClasses.splice(idx, 1);
        }
      } else {
        this._studioSelectedClasses.push(val);
      }
      this._syncStudioPickerUI();
    },

    toggleSchoolClassesInStudioPicker(sid) {
      if (!Array.isArray(this._studioSelectedClasses)) this._studioSelectedClasses = [];
      const cards = Array.from(document.querySelectorAll(`.dam-cls-card[data-school-id="${sid}"]`));
      const vals = cards.map(c => c.getAttribute('data-cls-val')).filter(Boolean);
      if (!vals.length) return;
      const set = new Set(this._studioSelectedClasses);
      const allOn = vals.every(v => set.has(v));
      if (allOn) {
        this._studioSelectedClasses = this._studioSelectedClasses.filter(v => !vals.includes(v));
        if (!this._studioSelectedClasses.length) this._studioSelectedClasses = [vals[0]];
      } else {
        vals.forEach(v => set.add(v));
        this._studioSelectedClasses = Array.from(set);
      }
      this._syncStudioPickerUI();
    },

    filterStudioClassPicker(sid, btn) {
      document.querySelectorAll('.dam-cls-tab').forEach(b => b.classList.remove('active'));
      if (btn) btn.classList.add('active');
      document.querySelectorAll('.dam-cls-school-group').forEach(g => {
        g.style.display = (sid === 'all' || g.getAttribute('data-school-id') === String(sid)) ? '' : 'none';
      });
    },

    confirmPublishFromStudio() {
      const selected = (Array.isArray(this._studioSelectedClasses) && this._studioSelectedClasses.length)
        ? [...this._studioSelectedClasses]
        : [document.getElementById('oeStudioTargetCls')?.value || ''].filter(Boolean);
      if (!selected.length) {
        if (typeof toast === 'function') toast('⚠️ لطفاً حداقل یک کلاس انتخاب کنید.');
        return;
      }
      try {
        const prev = JSON.parse(localStorage.getItem('dam_recent_classes_v1312') || '[]').filter(x => !selected.includes(x));
        const merged = [...selected, ...prev].slice(0, 6);
        localStorage.setItem('dam_recent_classes_v1312', JSON.stringify(merged));
      } catch (_) {}

      const title = (document.getElementById('oeStudioTitle')?.value || '').trim();
      const studioQs = (window.ExamApp && typeof ExamApp.getQuestions === 'function') ? (ExamApp.getQuestions() || []) : [];
      const targets = [];
      for (const val of selected) {
        const [sid, cid] = val.split(':::');
        if (!sid || !cid) continue;
        const s = typeof findSchool === 'function' ? findSchool(sid) : null;
        const c = s ? (s.classes || []).find(x => String(x.id) === String(cid)) : null;
        if (!s || !c) continue;
        const va = ensureClassVirtualAtt(c);
        if (studioQs.length) {
          this.archiveCurrentExamSnapshot(c);
          va.onlineExam.questions = studioQs.map((q, i) => this._normalizeStudioQuestion(q, i));
          va.onlineExam.examId = 'ex_' + todayIsoStr() + '_' + Math.random().toString(36).slice(2, 6);
          va.onlineExam.submissions = [];
          va.onlineExam.lastAppliedGrades = null;
        }
        if (title) va.onlineExam.title = title;
        targets.push({ sid, cid, s, c, qCount: va.onlineExam.questions.length });
      }
      if (!targets.length) return;
      persistPhoneSafe();
      this.sid = targets[0].sid;
      this.cid = targets[0].cid;
      this.activeTab = 'exam';
      this.startAutoPolling();
      this.renderModal(false);
      if (typeof toast === 'function') {
        if (targets.length > 1) {
          toast(`✅ ${toFa(targets[0].qCount)} سؤال هم‌زمان به ${toFa(targets.length)} کلاس منتقل شد! تنظیمات را بررسی و روی «ذخیره و انتشار» بزنید.`);
        } else {
          toast(`✅ ${toFa(targets[0].qCount)} سؤال وارد آزمون آنلاین شد. تنظیمات را بررسی و روی «ذخیره و انتشار» بزنید.`);
        }
      }
    },

    importQuestionsFromStudioToCurrentClass() {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      const studioQs = (window.ExamApp && typeof ExamApp.getQuestions === 'function') ? (ExamApp.getQuestions() || []) : [];
      if (!studioQs.length) {
        if (typeof toast === 'function') toast('⚠️ در بخش آزمون‌ساز هنوز سؤالی طراحی نشده است.');
        return;
      }
      const va = ensureClassVirtualAtt(c);
      this.archiveCurrentExamSnapshot(c);
      va.onlineExam.questions = studioQs.map((q, i) => this._normalizeStudioQuestion(q, i));
      va.onlineExam.examId = 'ex_' + todayIsoStr() + '_' + Math.random().toString(36).slice(2, 6);
      va.onlineExam.submissions = [];
      va.onlineExam.lastAppliedGrades = null;
      this.selectedExamId = va.onlineExam.examId;
      persistPhoneSafe();
      this.renderModal(true);
      if (typeof toast === 'function') toast(`✅ ${toFa(va.onlineExam.questions.length)} سؤال از آزمون‌ساز ایمپورت شد.`);
    },

    copyOnlineExamFromOtherClass() {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      if (!window.DamClassPicker || typeof window.DamClassPicker.open !== 'function') return;
      window.DamClassPicker.open({
        title: '📋 کپی آزمون از کلاس دیگر',
        subtitle: 'کلاس مبدأ را انتخاب کنید تا سؤالات و تنظیمات آزمون آن کپی شود',
        mode: 'single',
        confirmLabel: '✅ کپی سؤالات و تنظیمات',
        emptyMessage: '⚠️ آزمون آنلاینی در کلاس‌های دیگر یافت نشد.',
        filterFn: (_sc, cl) => {
          if (String(cl.id) === String(c.id)) return false;
          const oe = cl.virtualAttendance?.onlineExam;
          return Boolean(oe && Array.isArray(oe.questions) && oe.questions.length);
        },
        extraBadgeFn: (_sc, cl) => {
          const cnt = cl.virtualAttendance?.onlineExam?.questions?.length || 0;
          return `📝 ${toFa(cnt)} سؤال`;
        },
        onCancel: () => this.renderModal(false),
        onConfirm: (selectedVals) => {
          const val = selectedVals[0] || '';
          this.applyCopyOnlineExam(val);
        }
      });
    },

    applyCopyOnlineExam(explicitVal) {
      const { c } = this.getContext();
      const val = explicitVal || document.getElementById('oeCopySrcCls')?.value || '';
      const [srcSid, srcCid] = val.split(':::');
      const srcS = typeof findSchool === 'function' ? findSchool(srcSid) : null;
      const srcC = srcS ? (srcS.classes || []).find(x => String(x.id) === String(srcCid)) : null;
      if (!c || !srcC?.virtualAttendance?.onlineExam) return;
      const va = ensureClassVirtualAtt(c);
      const clone = JSON.parse(JSON.stringify(srcC.virtualAttendance.onlineExam));
      clone.examId = 'ex_' + todayIsoStr() + '_' + Math.random().toString(36).slice(2, 6);
      clone.isOpen = false;
      clone.submissions = [];
      va.onlineExam = clone;
      persistPhoneSafe();
      this.renderModal(false);
      if (typeof toast === 'function') toast('✅ آزمون و تنظیمات با موفقیت کپی شد.');
    },

    updateOnlineExamField(key, val) {
      const { s, c } = this.getContext();
      if (!c) return;
      this._mutatingUntil = Date.now() + 4500;
      const va = ensureClassVirtualAtt(c);
      if (key === 'maxTabSwitches') {
        val = Math.max(0, Math.min(99, parseInt(val, 10) || 0));
      }
      va.onlineExam[key] = val;
      try {
        const defs = JSON.parse(localStorage.getItem('dam_online_exam_defaults_v1') || '{}') || {};
        if (key !== 'title' && key !== 'startAt' && key !== 'noEntryAt') {
          defs[key] = val;
          localStorage.setItem('dam_online_exam_defaults_v1', JSON.stringify(defs));
        }
      } catch (_) {}
      persistPhoneSafe();
      if (key === 'maxTabSwitches') {
        const inp = document.getElementById('oeMaxTabSwitchesInp');
        if (inp) inp.value = String(val);
        document.querySelectorAll('[data-oe-maxtab]').forEach(btn => {
          btn.classList.toggle('active', Number(btn.getAttribute('data-oe-maxtab')) === val);
        });
      }
      if (va.onlineExam.isOpen && s && typeof this.publishOnlineExamToSupabase === 'function') {
        clearTimeout(this._oeFieldSyncTimer);
        this._oeFieldSyncTimer = setTimeout(() => {
          try { this.publishOnlineExamToSupabase(s, c, true); } catch (_) {}
        }, 450);
      }
    },

    setOnlineExamQuestionsPerPage(n) {
      const { c } = this.getContext();
      if (!c) return;
      const num = Math.max(0, Number(n) || 0);
      const va = ensureClassVirtualAtt(c);
      va.onlineExam.questionsPerPage = num;
      va.onlineExam.displayMode = num === 0 ? 'all' : (num === 1 ? 'one_by_one' : 'paged');
      try {
        const defs = JSON.parse(localStorage.getItem('dam_online_exam_defaults_v1') || '{}') || {};
        defs.questionsPerPage = num;
        defs.displayMode = va.onlineExam.displayMode;
        localStorage.setItem('dam_online_exam_defaults_v1', JSON.stringify(defs));
      } catch (_) {}
      persistPhoneSafe();
      this.renderModal(true);
    },

    openOnlineExamQuestionEditor(qIdx = -1) {
      const { c } = this.getContext();
      if (!c) return;
      const va = ensureClassVirtualAtt(c);
      const existing = (qIdx >= 0 && va.onlineExam.questions[qIdx]) ? va.onlineExam.questions[qIdx] : {
        id: 'q_' + Date.now().toString(36),
        type: 'mcq',
        text: '',
        score: 1,
        options: ['', '', '', ''],
        answer: '',
        answers: [],
        responseMode: 'text'
      };
      const opts = (existing.options || []).concat(['', '', '', '']).slice(0, 4);
      const hdr = typeof formHeader === 'function' ? formHeader(qIdx >= 0 ? '✏️ ویرایش سؤال آزمون' : '➕ افزودن سؤال جدید') : '<h3>سؤال آزمون</h3>';
      openModal(hdr + `
        <div class="v1050-box">
          <label style="display:block;font-size:11.5px;font-weight:800;margin-bottom:4px">نوع سؤال:</label>
          <select id="oeQType" onchange="V1050VirtualAttendance._toggleQEditorFields()" style="margin-bottom:8px">
            <option value="mcq" ${existing.type==='mcq'?'selected':''}>🔘 چندگزینه‌ای (تک‌جوابی — تصحیح خودکار)</option>
            <option value="multi" ${existing.type==='multi'?'selected':''}>☑️ چندانتخابی هم‌زمان (تصحیح خودکار)</option>
            <option value="tf" ${existing.type==='tf'?'selected':''}>✔️ صحیح / غلط (تصحیح خودکار)</option>
            <option value="short" ${existing.type==='short'?'selected':''}>✏️ پاسخ کوتاه / عددی (جای‌خالی)</option>
            <option value="dropdown" ${existing.type==='dropdown'?'selected':''}>📋 لیست کشویی (تصحیح خودکار)</option>
            <option value="essay" ${existing.type==='essay'?'selected':''}>📝 تشریحی (متن چندخطی)</option>
            <option value="whiteboard" ${existing.type==='whiteboard'?'selected':''}>🎨 تخته مجازی (حل با انگشت روی صفحه)</option>
            <option value="photo" ${existing.type==='photo'?'selected':''}>📸 عکس از برگه پاسخ</option>
            <option value="voice" ${existing.type==='voice'?'selected':''}>🎙️ پاسخ صوتی زنده (ویس)</option>
          </select>
          <label style="display:block;font-size:11.5px;font-weight:800;margin-bottom:4px">متن سؤال:</label>
          <textarea id="oeQText" rows="3" placeholder="صورت سؤال را بنویسید..." style="margin-bottom:8px">${esc(existing.text || '')}</textarea>
          <label style="display:block;font-size:11.5px;font-weight:800;margin-bottom:4px">بارم (نمره سؤال):</label>
          <input type="number" id="oeQScore" step="0.25" min="0.25" value="${esc(existing.score ?? 1)}" style="margin-bottom:8px">

          <div id="oeQOptsWrap" style="margin-bottom:8px">
            <label style="display:block;font-size:11.5px;font-weight:800;margin-bottom:6px">گزینه‌ها (دایره کنار گزینه صحیح را لمس کنید):</label>
            ${opts.map((o, i) => {
              const normTxt = s => String(s || '').trim();
              const isChecked = normTxt(existing.answer) && normTxt(o) && normTxt(existing.answer) === normTxt(o);
              return `
                <div style="display:flex;align-items:center;gap:6px;margin-bottom:6px">
                  <label title="انتخاب به عنوان گزینه صحیح" style="display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:50%;background:var(--soft-bg,rgba(0,0,0,0.04));border:1.5px solid var(--border);cursor:pointer;flex-shrink:0">
                    <input type="radio" name="oeQCorrectRadio" value="${i}" ${isChecked ? 'checked' : ''} onchange="V1050VirtualAttendance._syncRadioKey(${i})" style="width:16px;height:16px;margin:0;accent-color:#16A34A">
                  </label>
                  <input type="text" id="oeQOpt${i}" value="${esc(o)}" placeholder="گزینه ${toFa(i+1)}" oninput="V1050VirtualAttendance._syncRadioKeyIfChecked(${i})" style="margin:0;flex:1">
                </div>
              `;
            }).join('')}
          </div>

          <div id="oeQTfWrap" style="display:none;margin-bottom:10px">
            <label style="display:block;font-size:11.5px;font-weight:800;margin-bottom:6px">پاسخ صحیح (درست یا غلط):</label>
            <div style="display:flex;gap:8px">
              <button type="button" id="oeTfBtnTrue" class="btn btn-sm ${String(existing.answer).toLowerCase()==='true'||existing.answer==='درست'||existing.answer==='صحیح'?'green':'soft'}" style="flex:1" onclick="V1050VirtualAttendance._pickTfKey('true')">✅ درست (صحیح)</button>
              <button type="button" id="oeTfBtnFalse" class="btn btn-sm ${String(existing.answer).toLowerCase()==='false'||existing.answer==='غلط'||existing.answer==='نادرست'?'danger':'soft'}" style="flex:1" onclick="V1050VirtualAttendance._pickTfKey('false')">❌ نادرست (غلط)</button>
            </div>
          </div>

          <div id="oeQKeyWrap" style="margin-bottom:10px">
            <label style="display:block;font-size:11.5px;font-weight:800;margin-bottom:4px">کلید پاسخ صحیح / پاسخ نمونه:</label>
            <input type="text" id="oeQAnswer" value="${esc(existing.type==='multi' && existing.answers?.length ? existing.answers.join(', ') : (existing.answer || ''))}" placeholder="متن گزینه صحیح یا پاسخ نمونه تشریحی...">
          </div>

          <div style="display:flex;gap:8px">
            <button type="button" class="btn primary" style="flex:1" onclick="V1050VirtualAttendance.saveOnlineExamQuestion(${qIdx})">✅ ذخیره سؤال</button>
            <button type="button" class="btn gray" onclick="V1050VirtualAttendance.renderModal(false)">انصراف</button>
          </div>
        </div>
      `);
      this._toggleQEditorFields();
    },

    _syncRadioKey(idx) {
      const optVal = (document.getElementById('oeQOpt' + idx)?.value || '').trim();
      const ansInp = document.getElementById('oeQAnswer');
      if (ansInp && optVal) ansInp.value = optVal;
    },

    _syncRadioKeyIfChecked(idx) {
      const r = document.querySelector(`input[name="oeQCorrectRadio"][value="${idx}"]`);
      if (r && r.checked) this._syncRadioKey(idx);
    },

    _pickTfKey(val) {
      const ansInp = document.getElementById('oeQAnswer');
      if (ansInp) ansInp.value = val;
      const bt = document.getElementById('oeTfBtnTrue');
      const bf = document.getElementById('oeTfBtnFalse');
      if (bt) bt.className = `btn btn-sm ${val === 'true' ? 'green' : 'soft'}`;
      if (bf) bf.className = `btn btn-sm ${val === 'false' ? 'danger' : 'soft'}`;
    },

    _toggleQEditorFields() {
      const t = document.getElementById('oeQType')?.value || 'mcq';
      const ow = document.getElementById('oeQOptsWrap');
      const tfw = document.getElementById('oeQTfWrap');
      const kw = document.getElementById('oeQKeyWrap');
      if (ow) ow.style.display = ['mcq', 'multi', 'dropdown'].includes(t) ? 'block' : 'none';
      if (tfw) tfw.style.display = t === 'tf' ? 'block' : 'none';
      if (kw) kw.style.display = t === 'tf' ? 'none' : 'block';
    },

    saveOnlineExamQuestion(qIdx) {
      const { c } = this.getContext();
      if (!c) return;
      const va = ensureClassVirtualAtt(c);
      const type = document.getElementById('oeQType')?.value || 'mcq';
      const text = (document.getElementById('oeQText')?.value || '').trim();
      const score = Math.max(0.25, Number(document.getElementById('oeQScore')?.value) || 1);
      if (!text) { if (typeof toast === 'function') toast('⚠️ متن سؤال نمی‌تواند خالی باشد.'); return; }
      const options = ['mcq', 'multi', 'dropdown'].includes(type)
        ? [0, 1, 2, 3].map(i => (document.getElementById('oeQOpt' + i)?.value || '').trim()).filter(Boolean)
        : [];
      if (['mcq', 'multi', 'dropdown'].includes(type) && options.length < 2) {
        if (typeof toast === 'function') toast('⚠️ حداقل ۲ گزینه وارد کنید.');
        return;
      }
      let rawAns = (document.getElementById('oeQAnswer')?.value || '').trim();
      if (type === 'mcq' || type === 'dropdown') {
        const checkedRadio = document.querySelector('input[name="oeQCorrectRadio"]:checked');
        if (checkedRadio) {
          const optTxt = (document.getElementById('oeQOpt' + checkedRadio.value)?.value || '').trim();
          if (optTxt) rawAns = optTxt;
        }
      } else if (type === 'tf') {
        const a = rawAns.toLowerCase();
        rawAns = (a === 'false' || a === 'غلط' || a === 'نادرست' || a === 'خیر' || a === '0') ? 'false' : (a ? 'true' : '');
      }
      const qObj = {
        id: (qIdx >= 0 && va.onlineExam.questions[qIdx]?.id) ? va.onlineExam.questions[qIdx].id : ('q_' + Date.now().toString(36)),
        type,
        text,
        score,
        options,
        answer: type === 'multi' ? '' : rawAns,
        answers: type === 'multi' ? rawAns.split(/[,،]+/).map(x => x.trim()).filter(Boolean) : [],
        responseMode: type === 'whiteboard' ? 'whiteboard' : type === 'photo' ? 'photo' : type === 'voice' ? 'voice' : 'text'
      };
      if (qIdx >= 0 && va.onlineExam.questions[qIdx]) va.onlineExam.questions[qIdx] = qObj;
      else va.onlineExam.questions.push(qObj);
      persistPhoneSafe();
      this.renderModal(false);
      if (typeof toast === 'function') toast('✅ سؤال در آزمون آنلاین ذخیره شد.');
    },

    deleteOnlineExamQuestion(qIdx) {
      const { c } = this.getContext();
      if (!c) return;
      const va = ensureClassVirtualAtt(c);
      if (qIdx >= 0 && qIdx < va.onlineExam.questions.length) {
        va.onlineExam.questions.splice(qIdx, 1);
        persistPhoneSafe();
        this.renderModal(true);
      }
    },

    openBulkAnswerKeyModal() {
      const { c } = this.getContext();
      if (!c) return;
      const va = ensureClassVirtualAtt(c);
      const qs = va.onlineExam.questions || [];
      if (!qs.length) {
        if (typeof toast === 'function') toast('⚠️ ابتدا سؤالات آزمون را اضافه کنید.');
        return;
      }
      this._bulkDraftKeys = {};
      qs.forEach((q, idx) => { this._bulkDraftKeys[idx] = String(q.answer || '').trim(); });
      const letters = ['الف', 'ب', 'ج', 'د'];
      const keyedCnt = qs.filter(q => String(q.answer || '').trim() !== '').length;

      const rowsHtml = qs.map((q, idx) => {
        const curAns = String(q.answer || '').trim();
        let ctrlHtml = '';
        let statusTxt = curAns ? '✅ کلید مشخص است' : '⚠️ بدون کلید';
        let statusCls = curAns ? 'ok' : 'warn';

        if (q.type === 'mcq' || q.type === 'dropdown') {
          const opts = Array.isArray(q.options) ? q.options : [];
          ctrlHtml = `<div class="dam-bk-opts" data-bk-idx="${idx}">` + opts.map((o, oi) => {
            const oTxt = String(o || '').trim();
            const isSel = !!(curAns && curAns === oTxt);
            const ltr = letters[oi] || toFa(oi + 1);
            if (isSel) statusTxt = `✅ گزینه ${ltr}`;
            return `
              <button type="button" class="dam-bk-opt ${isSel ? 'active' : ''}" data-opt-idx="${oi}" onclick="V1050VirtualAttendance._pickBulkKey(${idx}, ${oi})">
                <span class="dam-bk-ltr">${ltr}</span>
                <span class="dam-bk-otxt">${esc(oTxt)}</span>
                <span class="dam-bk-chk">${isSel ? '✓' : ''}</span>
              </button>`;
          }).join('') + `</div>`;
        } else if (q.type === 'tf') {
          const isT = curAns.toLowerCase() === 'true' || curAns === 'درست' || curAns === 'صحیح';
          const isF = curAns.toLowerCase() === 'false' || curAns === 'غلط' || curAns === 'نادرست';
          if (isT) statusTxt = '✅ درست';
          else if (isF) statusTxt = '✅ نادرست';
          ctrlHtml = `<div class="dam-bk-opts dam-bk-opts-tf" data-bk-idx="${idx}">
            <button type="button" class="dam-bk-opt ${isT ? 'active' : ''}" data-tf-val="true" onclick="V1050VirtualAttendance._pickBulkTf(${idx}, 'true')">
              <span class="dam-bk-ltr">✓</span><span class="dam-bk-otxt">درست (صحیح)</span><span class="dam-bk-chk">${isT ? '✓' : ''}</span>
            </button>
            <button type="button" class="dam-bk-opt ${isF ? 'active' : ''}" data-tf-val="false" onclick="V1050VirtualAttendance._pickBulkTf(${idx}, 'false')">
              <span class="dam-bk-ltr">✕</span><span class="dam-bk-otxt">نادرست (غلط)</span><span class="dam-bk-chk">${isF ? '✓' : ''}</span>
            </button>
          </div>`;
        } else {
          ctrlHtml = `<input type="text" class="dam-bk-input" value="${esc(curAns)}" placeholder="کلید رسمی / پاسخ نمونه تشریحی..." oninput="V1050VirtualAttendance._setBulkTextKey(${idx}, this.value)">`;
        }
        return `
          <div class="dam-bk-card ${statusCls}" id="damBkRow_${idx}">
            <div class="dam-bk-qhead">
              <div class="dam-bk-qmeta">
                <span class="dam-bk-qnum">${toFa(idx + 1)}</span>
                <span class="dam-bk-qtxt">${esc(q.text)}</span>
              </div>
              <span class="dam-bk-badge ${statusCls}" id="damBkBadge_${idx}">${statusTxt}</span>
            </div>
            ${ctrlHtml}
          </div>
        `;
      }).join('');

      const hdr = typeof formHeader === 'function' ? formHeader('🔑 کلید سریع همه سؤالات آزمون') : '<h3>کلید سریع</h3>';
      openModal(hdr + `
        <div class="dam-bk-shell">
          <div class="dam-bk-top">
            <button type="button" id="damAiAutoKeyBtn" class="btn primary btn-sm" style="width:100%;justify-content:center;padding:10px;font-weight:900;border-radius:12px" onclick="V1050VirtualAttendance.aiAutoFillBulkAnswerKeys()">🤖 تشخیص خودکار کلید همه سؤالات با هوش مصنوعی</button>
            <div class="dam-bk-summary">
              <span>روی گزینه صحیح هر سؤال لمس کنید تا سبز شود</span>
              <b id="damBkCounter">کلیددار: ${toFa(keyedCnt)} از ${toFa(qs.length)}</b>
            </div>
          </div>
          <div class="dam-bk-scroll">${rowsHtml}</div>
          <div class="dam-bk-footer">
            <button type="button" class="btn green" style="flex:1" onclick="V1050VirtualAttendance.saveBulkAnswerKeys()">✅ ذخیره همه کلیدها و انتشار</button>
            <button type="button" class="btn gray" onclick="V1050VirtualAttendance.renderModal(false)">بازگشت</button>
          </div>
        </div>
      `);
    },

    _updateBulkKeyCounter() {
      const { c } = this.getContext();
      if (!c) return;
      const qs = ensureClassVirtualAtt(c).onlineExam.questions || [];
      const draft = this._bulkDraftKeys || {};
      const cnt = qs.filter((q, idx) => String(draft[idx] ?? q.answer ?? '').trim() !== '').length;
      const el = document.getElementById('damBkCounter');
      if (el) el.textContent = `کلیددار: ${toFa(cnt)} از ${toFa(qs.length)}`;
    },

    _pickBulkKey(qIdx, optIdx) {
      const { c } = this.getContext();
      if (!c) return;
      const q = (ensureClassVirtualAtt(c).onlineExam.questions || [])[qIdx];
      if (!q || !Array.isArray(q.options) || q.options[optIdx] === undefined) return;
      if (!this._bulkDraftKeys) this._bulkDraftKeys = {};
      this._bulkDraftKeys[qIdx] = String(q.options[optIdx]).trim();
      const letters = ['الف', 'ب', 'ج', 'د'];
      const wrap = document.querySelector(`.dam-bk-opts[data-bk-idx="${qIdx}"]`);
      if (wrap) {
        wrap.querySelectorAll('.dam-bk-opt').forEach(btn => {
          const isAct = Number(btn.dataset.optIdx) === optIdx;
          btn.classList.toggle('active', isAct);
          const chk = btn.querySelector('.dam-bk-chk');
          if (chk) chk.textContent = isAct ? '✓' : '';
        });
      }
      const badge = document.getElementById(`damBkBadge_${qIdx}`);
      if (badge) {
        badge.textContent = `✅ گزینه ${letters[optIdx] || toFa(optIdx + 1)}`;
        badge.className = 'dam-bk-badge ok';
      }
      const card = document.getElementById(`damBkRow_${qIdx}`);
      if (card) { card.classList.remove('warn'); card.classList.add('ok'); }
      this._updateBulkKeyCounter();
    },

    _pickBulkTf(qIdx, val) {
      if (!this._bulkDraftKeys) this._bulkDraftKeys = {};
      this._bulkDraftKeys[qIdx] = val;
      const wrap = document.querySelector(`.dam-bk-opts[data-bk-idx="${qIdx}"]`);
      if (wrap) {
        wrap.querySelectorAll('.dam-bk-opt').forEach(btn => {
          const isAct = btn.dataset.tfVal === val;
          btn.classList.toggle('active', isAct);
          const chk = btn.querySelector('.dam-bk-chk');
          if (chk) chk.textContent = isAct ? '✓' : '';
        });
      }
      const badge = document.getElementById(`damBkBadge_${qIdx}`);
      if (badge) {
        badge.textContent = val === 'true' ? '✅ درست' : '✅ نادرست';
        badge.className = 'dam-bk-badge ok';
      }
      const card = document.getElementById(`damBkRow_${qIdx}`);
      if (card) { card.classList.remove('warn'); card.classList.add('ok'); }
      this._updateBulkKeyCounter();
    },

    _setBulkTextKey(qIdx, val) {
      if (!this._bulkDraftKeys) this._bulkDraftKeys = {};
      const clean = String(val || '').trim();
      this._bulkDraftKeys[qIdx] = clean;
      const badge = document.getElementById(`damBkBadge_${qIdx}`);
      if (badge) {
        badge.textContent = clean ? '✅ کلید ثبت شد' : '⚠️ بدون کلید';
        badge.className = `dam-bk-badge ${clean ? 'ok' : 'warn'}`;
      }
      this._updateBulkKeyCounter();
    },

    async aiAutoFillBulkAnswerKeys() {
      const { c } = this.getContext();
      if (!c) return;
      const qs = ensureClassVirtualAtt(c).onlineExam.questions || [];
      const payloadQs = [];
      qs.forEach((q, idx) => {
        if (q.type === 'mcq' || q.type === 'dropdown') {
          payloadQs.push({ idx, type: 'mcq', text: q.text, options: q.options || [] });
        } else if (q.type === 'tf') {
          payloadQs.push({ idx, type: 'tf', text: q.text });
        }
      });
      if (!payloadQs.length) {
        if (typeof toast === 'function') toast('⚠️ سؤال تستی یا صحیح/غلطی برای تشخیص کلید وجود ندارد.');
        return;
      }
      const btn = document.getElementById('damAiAutoKeyBtn');
      if (btn) { btn.disabled = true; btn.textContent = '⏳ در حال تحلیل سؤالات و استخراج کلید صحیح...'; }
      try {
        const proxyBase = (window.AI_PROXY_URL || 'https://danesh-ai-proxy.rezashahabi19-4f6.workers.dev').replace(/\/+$/, '');
        const prompt = `تو یک دبیر متخصص و دقیق هستی. برای هر سؤال زیر، گزینه صحیح را مشخص کن.
فقط و فقط یک JSON معتبر با ساختار زیر برگردان (بدون هیچ توضیح اضافی):
{"keys":[{"idx":0,"optIndex":2},{"idx":1,"tf":"true"}]}
قوانین:
- برای نوع mcq، فیلد optIndex عدد صحیح از 0 تا طول options منهای 1 است.
- برای نوع tf، فیلد tf فقط "true" (صحیح/درست) یا "false" (غلط/نادرست) است.
سؤالات:
${JSON.stringify(payloadQs)}`;
        const res = await fetch(`${proxyBase}/ai`, {
          method: 'POST',
          headers: getTeacherAiHeaders(),
          body: JSON.stringify({ prompt, temperature: 0.1 })
        });
        const raw = await res.json().catch(() => ({}));
        const txt = String(raw.text || raw.result || raw.content || '').trim();
        const m = txt.match(/\{[\s\S]*\}/);
        if (!res.ok || !m) throw new Error(raw.error || 'پاسخ معتبری از هوش مصنوعی دریافت نشد');
        const parsed = JSON.parse(m[0]);
        const keys = Array.isArray(parsed.keys) ? parsed.keys : [];
        let applied = 0;
        keys.forEach(k => {
          const qi = Number(k.idx);
          const q = qs[qi];
          if (!q) return;
          if ((q.type === 'mcq' || q.type === 'dropdown') && Number.isInteger(Number(k.optIndex))) {
            const oi = Number(k.optIndex);
            if (oi >= 0 && oi < (q.options || []).length) {
              this._pickBulkKey(qi, oi);
              applied++;
            }
          } else if (q.type === 'tf' && (k.tf === 'true' || k.tf === 'false' || typeof k.tf === 'boolean')) {
            this._pickBulkTf(qi, String(k.tf) === 'false' ? 'false' : 'true');
            applied++;
          }
        });
        if (typeof toast === 'function') toast(applied ? `🤖 کلید ${toFa(applied)} سؤال خودکار انتخاب شد؛ مرور کنید و «ذخیره همه کلیدها» را بزنید.` : '⚠️ کلیدی استخراج نشد.');
      } catch (err) {
        if (typeof toast === 'function') toast(`⚠️ خطا در تشخیص هوشمند کلید: ${typeof formatErrorFa === 'function' ? formatErrorFa(err, 'اتصال ناموفق') : (err?.message || 'اتصال ناموفق')}`);
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = '🤖 تشخیص خودکار کلید همه سؤالات با هوش مصنوعی'; }
      }
    },

    async saveBulkAnswerKeys() {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      const va = ensureClassVirtualAtt(c);
      const qs = va.onlineExam.questions || [];
      const draft = this._bulkDraftKeys || {};
      let updated = 0;
      qs.forEach((q, idx) => {
        if (draft[idx] !== undefined) {
          q.answer = String(draft[idx] || '').trim();
          updated++;
        }
      });
      persistPhoneSafe();
      if (typeof toast === 'function') toast(`✅ کلید ${toFa(updated)} سؤال ذخیره شد! در حال انتشار روی سرور...`);
      await this.publishOnlineExamToSupabase(s, c, true);
      this._renderIfOpen(false);
    },

    async toggleOnlineExamOpen() {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      const va = ensureClassVirtualAtt(c);
      if (!va.onlineExam.isOpen && !(va.onlineExam.questions || []).length) {
        if (typeof toast === 'function') toast('⚠️ ابتدا حداقل یک سؤال اضافه یا از آزمون‌ساز ایمپورت کنید.');
        return;
      }
      if (!va.onlineExam.isOpen && va.onlineExam.gradingMode !== 'manual') {
        const missingKeys = (va.onlineExam.questions || []).filter(q => ['mcq', 'multi', 'tf', 'dropdown'].includes(q.type) && !String(q.answer || '').trim() && !(Array.isArray(q.answers) && q.answers.length));
        if (missingKeys.length > 0) {
          if (typeof toast === 'function') toast(`⚠️ ${toFa(missingKeys.length)} سؤال تستی بدون کلید است؛ ابتدا کلید سؤالات را مشخص کنید.`);
          this.openBulkAnswerKeyModal();
          return;
        }
      }
      const prevOpen = !!va.onlineExam.isOpen;
      va.onlineExam.isOpen = !prevOpen;
      if (va.onlineExam.isOpen) {
        const nowMs = Date.now();
        if (va.onlineExam.noEntryAt && new Date(va.onlineExam.noEntryAt).getTime() <= nowMs) {
          va.onlineExam.noEntryAt = '';
        }
        if (va.onlineExam.endMode === 'fixed' && va.onlineExam.startAt && Number(va.onlineExam.durationMin) > 0) {
          const fEnd = new Date(va.onlineExam.startAt).getTime() + Number(va.onlineExam.durationMin) * 60000;
          if (Number.isFinite(fEnd) && fEnd <= nowMs) va.onlineExam.startAt = '';
        }
      }
      persistPhoneSafe();
      this._renderIfOpen(true);
      const ok = await this.publishOnlineExamToSupabase(s, c, false);
      if (!ok) {
        va.onlineExam.isOpen = prevOpen;
        persistPhoneSafe();
        this._renderIfOpen(true);
        if (typeof toast === 'function') toast('⚠️ تغییر وضعیت آزمون روی سرور ثبت نشد! اینترنت را بررسی کرده و دوباره تلاش کنید.');
        return;
      }
      if (typeof toast === 'function') {
        const stOe = getSectionLiveStatusV13103(va.onlineExam.isOpen, va.onlineExam.startAt);
        toast(stOe.state === 'scheduled' ? '⏳ آزمون آنلاین زمان‌بندی شد و سر ساعت خودکار باز می‌شود!' : (va.onlineExam.isOpen ? '🟢 آزمون آنلاین باز و روی سرور منتشر شد!' : '🔴 آزمون آنلاین بسته شد.'));
      }
    },

    async publishOnlineExamToSupabase(s, c, silent = false) {
      if (!s || !c) return false;
      const va = ensureClassVirtualAtt(c);
      const oe = va.onlineExam;
      if (!silent && oe.gradingMode !== 'manual') {
        const missingKeys = (oe.questions || []).filter(q => ['mcq', 'multi', 'tf', 'dropdown'].includes(q.type) && !String(q.answer || '').trim() && !(Array.isArray(q.answers) && q.answers.length));
        if (missingKeys.length > 0) {
          if (typeof toast === 'function') toast(`⚠️ ${toFa(missingKeys.length)} سؤال تستی بدون کلید است؛ ابتدا در پنجره کلید سریع، کلیدها را ثبت کنید.`);
          this.openBulkAnswerKeyModal();
          return false;
        }
      }
      const studentsArr = sortStudentsFaLastFirst(c.students || []).map(st => ({
        id: String(st.id),
        name: formatLastFirstNameV1090(st),
        father: st.father || ''
      }));
      let activeThemeId = 'classic-orange';
      try { activeThemeId = localStorage.getItem('danesh_theme_v5') || 'classic-orange'; } catch (_) {}
      const payload = {
        class_code: va.classCode,
        exam_id: oe.examId || ('ex_' + todayIsoStr()),
        title: oe.title || 'آزمون آنلاین',
        is_open: !!oe.isOpen,
        config: {
          schoolName: s.name || '',
          classTitle: formatFullClassTitleV1090(s, c),
          themeId: activeThemeId,
          introText: oe.introText || '',
          outroText: oe.outroText || 'سپاس از شما؛ پاسخنامه شما با موفقیت ثبت شد.',
          textDir: oe.textDir || 'rtl',
          durationMin: Math.max(0, Number(oe.durationMin) || 0),
          startAt: oe.startAt || '',
          noEntryAt: oe.noEntryAt || '',
          endMode: oe.endMode || 'floating',
          gradingMode: oe.gradingMode || 'auto',
          negativeMarking: oe.negativeMarking || 'none',
          resultVisibility: oe.resultVisibility || 'score',
          questionOrder: oe.questionOrder || 'ordered',
          optionOrder: oe.optionOrder || 'ordered',
          displayMode: oe.displayMode || 'all',
          questionsPerPage: Math.max(0, Number(oe.questionsPerPage ?? 1)),
          allowBackNav: oe.allowBackNav !== false,
          accessPolicy: oe.accessPolicy || 'class_once',
          lockAfterSubmit: oe.lockAfterSubmit !== false,
          requireNationalId: !!oe.requireNationalId || (oe.guestFields?.nationalId === 'required'),
          guestFields: oe.guestFields || { fullName: 'required', fatherName: 'off', nationalId: oe.requireNationalId ? 'required' : 'off', schoolName: 'off', branchName: 'off', phone: 'off' },
          requirePledge: !!oe.requirePledge,
          checkGps50m: !!oe.checkGps50m,
          entryPhoto: !!oe.entryPhoto,
          trackTabSwitch: oe.trackTabSwitch !== false, maxTabSwitches: Math.max(0, parseInt(oe.maxTabSwitches, 10) || 0),
          endRating: !!oe.endRating,
          unlockedAttempts: (oe.unlockedAttempts && typeof oe.unlockedAttempts === 'object') ? oe.unlockedAttempts : {},
          deletedSubmissionIds: Array.isArray(oe.deletedSubmissionIds) ? oe.deletedSubmissionIds.slice(-200) : [],
          students: studentsArr
        },
        questions: oe.questions || [],
        updated_at: new Date().toISOString()
      };
      const trySavePayload = async (bodyObj) => {
        let res = await fetch(`${SB_URL}/rest/v1/virtual_online_exams?on_conflict=class_code`, {
          method: 'POST',
          headers: { ...getTeacherSbHeaders(true), 'Prefer': 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify(bodyObj)
        });
        if (res.ok) return { ok: true, res, errTxt: '' };
        let errTxt = await res.text().catch(() => '');
        // Fallback when class_code has no UNIQUE/PRIMARY constraint (PostgREST 400 / 42P10)
        if (res.status === 400) {
          const chk = await fetch(`${SB_URL}/rest/v1/virtual_online_exams?class_code=eq.${encodeURIComponent(va.classCode)}&select=class_code&limit=1`, {
            method: 'GET',
            headers: getTeacherSbHeaders(false)
          }).catch(() => null);
          const existingRows = (chk && chk.ok) ? await chk.json().catch(() => []) : [];
          if (Array.isArray(existingRows) && existingRows.length > 0) {
            const patchBody = { ...bodyObj };
            delete patchBody.class_code;
            res = await fetch(`${SB_URL}/rest/v1/virtual_online_exams?class_code=eq.${encodeURIComponent(va.classCode)}`, {
              method: 'PATCH',
              headers: { ...getTeacherSbHeaders(true), 'Prefer': 'return=minimal' },
              body: JSON.stringify(patchBody)
            });
          } else {
            res = await fetch(`${SB_URL}/rest/v1/virtual_online_exams`, {
              method: 'POST',
              headers: { ...getTeacherSbHeaders(true), 'Prefer': 'return=minimal' },
              body: JSON.stringify(bodyObj)
            });
          }
          if (res.ok) return { ok: true, res, errTxt: '' };
          errTxt = await res.text().catch(() => errTxt);
        }
        return { ok: false, res, errTxt };
      };
      try {
        let attempt = await trySavePayload(payload);
        // Retry once without optional updated_at if schema lacks updated_at column
        if (!attempt.ok && attempt.res?.status === 400 && /updated_at/i.test(attempt.errTxt || '')) {
          const slimPayload = { ...payload };
          delete slimPayload.updated_at;
          attempt = await trySavePayload(slimPayload);
        }
        if (!attempt.ok) {
          const errTxt = attempt.errTxt || '';
          let detailMsg = '';
          try {
            const parsed = JSON.parse(errTxt);
            detailMsg = parsed?.message || parsed?.details || parsed?.hint || '';
          } catch (_) {
            detailMsg = errTxt.slice(0, 100);
          }
          if (!silent && typeof toast === 'function') {
            if (attempt.res?.status === 404 || /relation .*virtual_online_exams.* does not exist/i.test(errTxt)) {
              toast('⚠️ جدول virtual_online_exams هنوز در Supabase ساخته نشده است. ابتدا کد SQL آزمون آنلاین را یک‌بار در Supabase اجرا کنید.');
            } else {
              const shortDetail = detailMsg ? ` — ${String(detailMsg).slice(0, 90)}` : '';
              toast(`⚠️ خطای انتشار آزمون روی سرور (${attempt.res?.status || 0})${shortDetail}`, { type: 'error', duration: 9000 });
            }
          }
          return false;
        }
        oe.publishedAt = new Date().toISOString();
        persistPhoneSafe();
        if (!silent && typeof toast === 'function') toast('✅ آزمون آنلاین و تنظیمات روی سرور ذخیره شد!');
        return true;
      } catch (e) {
        if (!silent && typeof toast === 'function') toast('⚠️ خطای ارتباط با سرور در انتشار آزمون آنلاین.');
        return false;
      }
    },

    archiveCurrentExamSnapshot(c) {
      if (!c) return;
      const va = ensureClassVirtualAtt(c);
      const oe = va.onlineExam;
      if (!oe || !oe.examId) return;
      if (!Array.isArray(va.onlineExamHistory)) va.onlineExamHistory = [];
      const hasContent = (Array.isArray(oe.submissions) && oe.submissions.length > 0) || (Array.isArray(oe.questions) && oe.questions.length > 0);
      if (!hasContent) return;
      const snap = {
        examId: oe.examId,
        title: oe.title || 'آزمون آنلاین',
        dateIso: this.detectOnlineExamRealDateIso(oe),
        questions: JSON.parse(JSON.stringify(oe.questions || [])),
        submissions: JSON.parse(JSON.stringify(oe.submissions || [])),
        lastAppliedGrades: oe.lastAppliedGrades ? { ...oe.lastAppliedGrades } : null,
        deletedSubmissionIds: Array.isArray(oe.deletedSubmissionIds) ? [...oe.deletedSubmissionIds] : [],
        savedAt: new Date().toISOString()
      };
      const idx = va.onlineExamHistory.findIndex(h => h && h.examId === oe.examId);
      if (idx >= 0) va.onlineExamHistory[idx] = snap;
      else va.onlineExamHistory.unshift(snap);
      if (va.onlineExamHistory.length > 25) va.onlineExamHistory = va.onlineExamHistory.slice(0, 25);
    },

    getActiveViewedExam(c) {
      const va = ensureClassVirtualAtt(c);
      const oe = va.onlineExam;
      const targetId = (this.selectedExamId && String(this.selectedExamId).trim()) ? String(this.selectedExamId).trim() : oe.examId;
      if (!targetId || targetId === oe.examId) return oe;
      if (!Array.isArray(va.onlineExamHistory)) va.onlineExamHistory = [];
      let hit = va.onlineExamHistory.find(h => h && h.examId === targetId);
      if (!hit) {
        const srv = (this._examHistoryIndexByClass[va.classCode] || []).find(x => x.examId === targetId);
        hit = {
          examId: targetId,
          title: srv?.title || 'آزمون قبلی',
          dateIso: srv?.dateIso || this._extractLocalIsoDate(targetId) || todayIsoStr(),
          questions: [],
          submissions: [],
          lastAppliedGrades: null,
          deletedSubmissionIds: []
        };
        va.onlineExamHistory.push(hit);
      }
      return hit;
    },

    async fetchAllExamIndexFromSupabase(c) {
      if (!c) return [];
      const va = ensureClassVirtualAtt(c);
      const oe = va.onlineExam;
      const byId = new Map();
      byId.set(oe.examId, {
        examId: oe.examId,
        title: oe.title || 'آزمون فعلی',
        dateIso: this.detectOnlineExamRealDateIso(oe),
        subCount: (oe.submissions || []).length,
        applied: Boolean(oe.lastAppliedGrades),
        isCurrent: true
      });
      (va.onlineExamHistory || []).forEach(h => {
        if (!h || !h.examId) return;
        if (!byId.has(h.examId)) {
          byId.set(h.examId, {
            examId: h.examId,
            title: h.title || 'آزمون قبلی',
            dateIso: h.dateIso || this._extractLocalIsoDate(h.examId) || todayIsoStr(),
            subCount: (h.submissions || []).length,
            applied: Boolean(h.lastAppliedGrades),
            isCurrent: false
          });
        }
      });
      try {
        const url = `${SB_URL}/rest/v1/virtual_exam_submissions?class_code=eq.${encodeURIComponent(va.classCode)}&select=exam_id,submitted_at,created_at&order=submitted_at.desc&limit=500`;
        const res = await fetch(url, { headers: getTeacherSbHeaders(false) });
        if (res.ok) {
          const rows = await res.json();
          const counts = new Map();
          const dates = new Map();
          (Array.isArray(rows) ? rows : []).forEach(r => {
            const eid = String(r?.exam_id || '').trim();
            if (!eid) return;
            counts.set(eid, (counts.get(eid) || 0) + 1);
            if (!dates.has(eid)) dates.set(eid, this._extractLocalIsoDate(r.submitted_at || r.created_at || eid) || todayIsoStr());
          });
          counts.forEach((cnt, eid) => {
            const prev = byId.get(eid) || {
              examId: eid,
              title: 'آزمون آنلاین',
              dateIso: dates.get(eid) || this._extractLocalIsoDate(eid) || todayIsoStr(),
              subCount: 0,
              applied: false,
              isCurrent: eid === oe.examId
            };
            prev.subCount = Math.max(prev.subCount, cnt);
            byId.set(eid, prev);
          });
        }
      } catch (_) {}
      const list = Array.from(byId.values()).sort((a, b) => {
        if (a.isCurrent && !b.isCurrent) return -1;
        if (!a.isCurrent && b.isCurrent) return 1;
        return String(b.dateIso || '').localeCompare(String(a.dateIso || ''));
      });
      this._examHistoryIndexByClass[va.classCode] = list;
      return list;
    },

    async changeExamHistory(examId) {
      const { c } = this.getContext();
      if (!c || !examId) return;
      this.selectedExamId = String(examId).trim();
      await this.fetchOnlineExamSubmissionsFromSupabase(c, true);
      this._renderIfOpen(true);
    },

    async fetchOnlineExamSubmissionsFromSupabase(c, silent = false) {
      if (!c) return [];
      const va = ensureClassVirtualAtt(c);
      const oe = this.getActiveViewedExam(c);
      let _cancelled = false;
      if (!silent && window.DamProgress) window.DamProgress.start({
        title: '📝 دریافت پاسخنامه‌های آزمون',
        stage: 'اتصال به سرور و دریافت پاسخنامه‌ها...',
        estimatedSec: 5,
        initialPct: 25,
        steps: ['اتصال به سرور آزمون آنلاین', 'دریافت پاسخنامه‌های ثبت‌شده', 'محاسبه نمرات و آمار کلاس'],
        onCancel: () => { _cancelled = true; }
      });
      try {
        const url = `${SB_URL}/rest/v1/virtual_exam_submissions?class_code=eq.${encodeURIComponent(va.classCode)}&exam_id=eq.${encodeURIComponent(oe.examId)}&order=submitted_at.desc&limit=200`;
        const res = await fetch(url, { headers: getTeacherSbHeaders(false) });
        if (!res.ok) {
          const errT = await res.text().catch(() => '');
          if (!silent && typeof toast === 'function') toast(`⚠️ دریافت پاسخنامه‌ها ناموفق بود (${res.status}) ${errT.slice(0, 70)}`);
          return oe.submissions || [];
        }
        const rows = await res.json();
        if (Array.isArray(rows)) {
          const delIds = new Set((oe.deletedSubmissionIds || []).map(String));
          const filtered = rows.filter(r => r && r.status !== 'deleted' && (!r.id || !delIds.has(String(r.id))));
          if (filtered.length || oe === va.onlineExam) oe.submissions = filtered;
          persistPhoneSafe();
        }
        if (!silent && window.DamProgress) window.DamProgress.done(`${toFa((oe.submissions || []).length)} پاسخنامه دریافت شد ✅`);
        if (!silent && typeof toast === 'function') toast(`🔄 ${toFa((oe.submissions || []).length)} پاسخنامه دریافت شد.`);
        return oe.submissions || [];
      } catch (_) {
        if (!silent && window.DamProgress) window.DamProgress.fail();
        return oe.submissions || [];
      }
    },

    openOnlineExamSubmissionModal(subIdx) {
      const { c } = this.getContext();
      if (!c) return;
      const va = ensureClassVirtualAtt(c);
      const oe = this.getActiveViewedExam(c);
      const sub = (oe.submissions || [])[subIdx];
      if (!sub) return;
      const qs = oe.questions || [];
      const ans = sub.answers || {};
      const mScores = sub.manual_scores || {};
      const normCmp = (x) => String(x ?? '').normalize('NFKC').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/\s+/g, ' ').trim().toLowerCase();
      const hdr = typeof formHeader === 'function' ? formHeader(`📝 پاسخنامه: ${sub.student_name}`) : `<h3>${esc(sub.student_name)}</h3>`;

      let cntCorrect = 0, cntWrong = 0, cntBlank = 0, cntManual = 0;
      const qRows = qs.map((q, i) => {
        const given = ans[q.id];
        const isObj = ['mcq', 'multi', 'tf', 'dropdown'].includes(q.type);
        const isEmpty = given === undefined || given === null || given === '' || (Array.isArray(given) && !given.length);
        const isManual = !isObj || oe.gradingMode === 'manual';

        let stKey = 'manual';
        let badgeHtml = '<span class="dam-sub-badge manual">📝 تشریحی</span>';
        if (!isManual) {
          if (isEmpty) {
            stKey = 'blank';
            cntBlank++;
            badgeHtml = '<span class="dam-sub-badge blank">⬜ بی‌پاسخ</span>';
          } else {
            let ok = false;
            if (q.type === 'multi') {
              const expSet = new Set((q.answers && q.answers.length ? q.answers : String(q.answer || '').split(',')).map(normCmp).filter(Boolean));
              const gotSet = new Set((Array.isArray(given) ? given : String(given).split(',')).map(normCmp).filter(Boolean));
              ok = expSet.size > 0 && expSet.size === gotSet.size && [...expSet].every(x => gotSet.has(x));
            } else if (q.type === 'tf') {
              const nb = v => { const x = normCmp(v); return ['true','درست','صحیح','بله','1'].includes(x) ? 'true' : (['false','نادرست','غلط','خیر','0'].includes(x) ? 'false' : x); };
              ok = !!q.answer && nb(given) === nb(q.answer);
            } else {
              ok = !!q.answer && normCmp(given) === normCmp(q.answer);
            }
            if (ok) {
              stKey = 'correct';
              cntCorrect++;
              badgeHtml = `<span class="dam-sub-badge correct">✅ صحیح (+${toFa(q.score)})</span>`;
            } else {
              stKey = 'wrong';
              cntWrong++;
              badgeHtml = '<span class="dam-sub-badge wrong">❌ غلط (۰)</span>';
            }
          }
        } else {
          cntManual++;
          if (mScores[q.id] !== undefined) {
            badgeHtml = `<span class="dam-sub-badge correct">✅ نمره: ${toFa(mScores[q.id])} از ${toFa(q.score)}</span>`;
          }
        }

        let ansHtml = '<span style="color:var(--muted)">بی‌پاسخ</span>';
        if (typeof given === 'string' && given.startsWith('data:image/')) {
          const safeSrc = safeImgSrc(given);
          ansHtml = safeSrc ? `<img src="${safeSrc}" style="max-width:100%;max-height:220px;border-radius:10px;border:1px solid var(--border)">` : 'تصویر نامعتبر';
        } else if (typeof given === 'string' && given.startsWith('data:audio/')) {
          const safeAu = safeAudioSrc(given);
          ansHtml = safeAu ? `<audio controls preload="metadata" src="${safeAu}" style="width:100%;height:38px"></audio>` : 'صوت نامعتبر';
        } else if (Array.isArray(given)) {
          ansHtml = `<b>${esc(given.join(' ، '))}</b>`;
        } else if (given !== undefined && given !== null && String(given).trim() !== '') {
          const dispVal = q.type === 'tf'
            ? (normCmp(given) === 'false' ? 'نادرست (غلط)' : (normCmp(given) === 'true' ? 'درست (صحیح)' : String(given)))
            : String(given);
          ansHtml = `<div class="dam-sub-ans ${stKey}">${esc(dispVal)}</div>`;
        }

        const keyDisp = q.type === 'tf'
          ? (String(q.answer).toLowerCase() === 'false' ? 'نادرست (غلط)' : (q.answer ? 'درست (صحیح)' : ''))
          : (q.type === 'multi' && q.answers?.length ? q.answers.join(' ، ') : (q.answer || ''));
        const curManual = mScores[q.id] !== undefined ? mScores[q.id] : '';

        return `
          <div class="dam-sub-qcard st-${stKey}" data-sub-st="${stKey}">
            <div class="dam-sub-qhead">
              <div class="dam-sub-qtitle"><b>${toFa(i + 1)}.</b> ${esc(q.text)}</div>
              <div class="dam-sub-qmeta">
                ${badgeHtml}
                <span class="chip" style="font-size:10px">${toFa(q.score)} نمره</span>
              </div>
            </div>
            <div class="dam-sub-ans-wrap">
              <span class="dam-sub-ans-lbl">پاسخ دانش‌آموز:</span>
              ${ansHtml}
            </div>
            ${keyDisp ? `<div class="dam-sub-key">🔑 <b>کلید رسمی:</b> ${esc(keyDisp)}</div>` : ''}
            ${isManual ? `<div style="display:flex;align-items:center;gap:6px;margin-top:7px"><label style="font-size:11px;font-weight:800">نمره (قابل ویرایش از ${toFa(q.score)}):</label><input type="number" class="oeManualInp" data-qid="${esc(q.id)}" step="0.25" min="0" max="${esc(q.score)}" value="${esc(curManual)}" style="width:90px"></div>` : ''}
          </div>
        `;
      }).join('');

      const meta = (ans && typeof ans.__studentMeta === 'object' && ans.__studentMeta) ? ans.__studentMeta : {};
      const metaChips = [
        meta.fatherName ? `نام پدر: ${esc(meta.fatherName)}` : '',
        (sub.national_id || meta.nationalId) ? `کد ملی: ${esc(sub.national_id || meta.nationalId)}` : '',
        meta.schoolName ? `مدرسه: ${esc(meta.schoolName)}` : '',
        meta.branchName ? `پایه/شعبه: ${esc(meta.branchName)}` : '',
        meta.phone ? `تماس: ${esc(meta.phone)}` : ''
      ].filter(Boolean);
      const hasManualQ = qs.some(q => !['mcq', 'multi', 'tf', 'dropdown'].includes(q.type) || oe.gradingMode === 'manual');
      const entryImg = sub.entry_photo ? safeImgSrc(sub.entry_photo) : '';

      openModal(hdr + `
        <div class="v1050-box">
          <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;font-size:11.5px">
            <span class="chip">نمره کل: <b>${toFa(sub.final_score ?? sub.auto_score ?? 0)}</b> از ${toFa(sub.max_score || 20)}</span>
            <span class="chip">✅ ${toFa(cntCorrect)} | ❌ ${toFa(cntWrong)} | ⬜ ${toFa(cntBlank)}</span>
            ${(() => {
    const ac = (sub.answers && sub.answers.__damAntiCheat) ? sub.answers.__damAntiCheat : {};
    const sw = Math.max(Number(sub.tab_switches || 0), Number(ac.tabSwitches || 0));
    const away = Number(ac.awaySeconds || 0);
    const cp = Number(ac.copyAttempts || 0);
    const locked = Boolean(ac.lockedByCheating);
    const hasAlert = sw > 0 || cp > 0 || locked;
    const parts = [];
    if (locked) parts.push('🔒 قفل‌شده به علت خروج مکرر');
    if (sw > 0) parts.push(`${toFa(sw)} بار خروج${away > 0 ? ` (${toFa(away)} ثانیه)` : ''}`);
    if (cp > 0) parts.push(`${toFa(cp)} تلاش کپی/اسکرین‌شات`);
    return hasAlert
      ? `<span class="chip" style="background:rgba(220,38,38,0.16);color:#fca5a5;border:1px solid rgba(248,113,113,0.45)">🚨 هشدار تقلب: ${parts.join(' • ')}</span>`
      : `<span class="chip">✅ بدون خروج از صفحه</span>`;
  })()}
          </div>
          ${metaChips.length ? `<div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:8px;font-size:11px;padding:7px 9px;border-radius:10px;background:var(--soft-bg,rgba(0,0,0,0.03));border:1px solid var(--border)">${metaChips.map(x => `<span class="chip" style="font-size:10.5px">${x}</span>`).join('')}</div>` : ''}
          ${entryImg ? `<div style="margin-bottom:8px;text-align:center"><img src="${entryImg}" style="width:88px;height:88px;object-fit:cover;border-radius:12px;border:2px solid var(--primary)"></div>` : ''}
          <div class="dam-sub-filters">
            <button type="button" class="dam-sub-fbtn active" onclick="V1050VirtualAttendance.filterSubmissionQuestions('all', this)">همه (${toFa(qs.length)})</button>
            <button type="button" class="dam-sub-fbtn wrong" onclick="V1050VirtualAttendance.filterSubmissionQuestions('wrong', this)">❌ فقط غلط‌ها (${toFa(cntWrong)})</button>
            <button type="button" class="dam-sub-fbtn correct" onclick="V1050VirtualAttendance.filterSubmissionQuestions('correct', this)">✅ صحیح‌ها (${toFa(cntCorrect)})</button>
            ${cntBlank > 0 ? `<button type="button" class="dam-sub-fbtn" onclick="V1050VirtualAttendance.filterSubmissionQuestions('blank', this)">⬜ نزده (${toFa(cntBlank)})</button>` : ''}
            ${cntManual > 0 ? `<button type="button" class="dam-sub-fbtn" onclick="V1050VirtualAttendance.filterSubmissionQuestions('manual', this)">📝 تشریحی (${toFa(cntManual)})</button>` : ''}
          </div>
          ${hasManualQ ? `<div style="margin-bottom:8px"><button type="button" id="oeAiGradeBtn" class="btn soft btn-sm" style="width:100%;justify-content:center;font-weight:800" onclick="V1050VirtualAttendance.aiGradeSubmissionEssays(${subIdx})">🤖 پیشنهاد نمره سؤالات تشریحی با هوش مصنوعی</button></div>` : ''}
          <div id="oeSubQList" style="max-height:48vh;overflow-y:auto">${qRows}</div>
          <div class="dam-sub-final-box">
            <label for="oeFinalScoreOverrideInp" style="font-size:12px;font-weight:800;color:var(--text,#0f172a)">🎯 نمره نهایی دانش‌آموز (قابل تغییر مستقیم توسط معلم):</label>
            <div style="display:flex;align-items:center;gap:6px">
              <input type="number" id="oeFinalScoreOverrideInp" class="dam-sub-final-inp" step="0.25" min="0" max="${sub.max_score || 20}" value="${sub.final_score ?? sub.auto_score ?? 0}" oninput="this.dataset.userEdited='1'" />
              <span style="font-size:11.5px;color:var(--muted,#64748b);font-weight:700">از ${toFa(sub.max_score || 20)}</span>
            </div>
          </div>
          <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
            <button type="button" class="btn primary" style="flex:1" onclick="V1050VirtualAttendance.saveManualGrading(${subIdx})">✅ تأیید و ثبت نمره (لیست + گزارش)</button>
            <button type="button" class="btn gray" data-modal-back="1" onclick="V1050VirtualAttendance.renderModal(false)">بازگشت</button>
          </div>
          <div style="margin-top:8px;text-align:center">
            <button type="button" id="oeResetAttemptBtn_${subIdx}" class="btn danger btn-sm" style="width:100%" onclick="V1050VirtualAttendance.resetStudentExamAttempt(${subIdx}, this)">🔓 حذف پاسخنامه و نمره‌اش از همه‌جا (اجازه شرکت مجدد)</button>
          </div>
        </div>
      `);
    },

    filterSubmissionQuestions(mode, btnEl) {
      if (btnEl && btnEl.parentElement) {
        btnEl.parentElement.querySelectorAll('.dam-sub-fbtn').forEach(b => b.classList.remove('active'));
        btnEl.classList.add('active');
      }
      document.querySelectorAll('#oeSubQList .dam-sub-qcard').forEach(card => {
        const st = card.dataset.subSt || '';
        card.style.display = (mode === 'all' || st === mode) ? '' : 'none';
      });
    },

    async aiGradeSubmissionEssays(subIdx) {
      const { c } = this.getContext();
      if (!c) return;
      const va = ensureClassVirtualAtt(c);
      const oe = va.onlineExam;
      const sub = (oe.submissions || [])[subIdx];
      if (!sub) return;
      const qs = oe.questions || [];
      const ans = sub.answers || {};
      const items = [];
      qs.forEach(q => {
        const isManual = !['mcq', 'multi', 'tf', 'dropdown'].includes(q.type) || oe.gradingMode === 'manual';
        const given = ans[q.id];
        if (isManual && typeof given === 'string' && given.trim() && !given.startsWith('data:')) {
          items.push({ id: q.id, question: q.text, maxScore: Number(q.score) || 1, key: q.answer || '', studentAnswer: given.trim() });
        }
      });
      if (!items.length) {
        if (typeof toast === 'function') toast('⚠️ پاسخ متنی تشریحی برای ارزیابی هوشمند یافت نشد.');
        return;
      }
      const btn = document.getElementById('oeAiGradeBtn');
      if (btn) { btn.disabled = true; btn.textContent = '⏳ در حال بررسی پاسخ‌های تشریحی با هوش مصنوعی...'; }
      try {
        const proxyBase = (window.AI_PROXY_URL || 'https://danesh-ai-proxy.rezashahabi19-4f6.workers.dev').replace(/\/+$/, '');
        const prompt = `تو یک مصحح دقیق و منصف هستی. پاسخ‌های تشریحی دانش‌آموز را **دقیقاً بر اساس کلید رسمی معلم (فیلد key)** و بارم هر سؤال نمره‌دهی کن.
فقط و فقط یک JSON معتبر با ساختار زیر برگردان (بدون هیچ متن اضافه یا markdown):
{"grades":[{"id":"...","score":1.5,"reason":"توضیح کوتاه فارسی حداکثر ۱۵ کلمه که بگوید کدام نکته کلید درست یا ناقص بود"}]}
قوانین اکید:
- اگر کلید رسمی (key) وجود دارد، معیار اصلی فقط تطابق معنایی پاسخ دانش‌آموز با همان کلید رسمی است (نه سلیقه شخصی).
- نمره هر سؤال باید بین 0 تا maxScore و مضرب 0.25 باشد.
سؤالات و پاسخ‌ها:
${JSON.stringify(items)}`;
        const res = await fetch(`${proxyBase}/ai`, {
          method: 'POST',
          headers: getTeacherAiHeaders(),
          body: JSON.stringify({ prompt, temperature: 0.2 })
        });
        const raw = await res.json().catch(() => ({}));
        const txt = String(raw.text || raw.result || raw.content || '').trim();
        const jsonMatch = txt.match(/\{[\s\S]*\}/);
        if (!res.ok || !jsonMatch) throw new Error(raw.error || 'پاسخ معتبری از هوش مصنوعی دریافت نشد');
        const parsed = JSON.parse(jsonMatch[0]);
        const grades = Array.isArray(parsed.grades) ? parsed.grades : [];
        let filled = 0;
        grades.forEach(g => {
          const inp = document.querySelector(`.oeManualInp[data-qid="${CSS.escape(String(g.id))}"]`);
          const qObj = items.find(x => String(x.id) === String(g.id));
          if (inp && qObj) {
            const clamped = Math.max(0, Math.min(qObj.maxScore, Math.round((Number(g.score) || 0) * 4) / 4));
            inp.value = String(clamped);
            filled++;
            let noteEl = inp.parentElement.parentElement.querySelector('.oe-ai-reason');
            if (!noteEl) {
              noteEl = document.createElement('div');
              noteEl.className = 'oe-ai-reason';
              noteEl.style.cssText = 'font-size:10.5px;color:var(--primary-dark,#9a3412);background:var(--soft-bg,rgba(234,88,12,0.08));padding:4px 8px;border-radius:8px;margin-top:5px';
              inp.parentElement.parentElement.appendChild(noteEl);
            }
            noteEl.textContent = `🤖 پیشنهاد هوش مصنوعی (${toFa(clamped)} از ${toFa(qObj.maxScore)}): ${g.reason || ''}`;
          }
        });
        if (typeof toast === 'function') toast(filled ? `🤖 نمره پیشنهادی برای ${toFa(filled)} سؤال درج شد؛ بررسی و ذخیره کنید.` : '⚠️ نمره‌ای استخراج نشد.');
      } catch (err) {
        if (typeof toast === 'function') toast(`⚠️ خطا در تصحیح هوشمند: ${typeof formatErrorFa === 'function' ? formatErrorFa(err, 'اتصال ناموفق') : (err?.message || 'اتصال ناموفق')}`);
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = '🤖 پیشنهاد نمره سؤالات تشریحی با هوش مصنوعی'; }
      }
    },

    async aiGradeAllPendingSubmissions() {
      const { c } = this.getContext();
      if (!c) return;
      const va = ensureClassVirtualAtt(c);
      const oe = va.onlineExam;
      const qs = oe.questions || [];
      const subs = oe.submissions || [];
      const manualQs = qs.filter(q => !['mcq', 'multi', 'tf', 'dropdown'].includes(q.type) || oe.gradingMode === 'manual');
      if (!manualQs.length) {
        if (typeof toast === 'function') toast('ℹ️ این آزمون فقط سؤال تستی دارد و به‌صورت خودکار تصحیح شده است.');
        return;
      }
      const targets = subs.filter(sub => sub.status !== 'graded');
      if (!targets.length) {
        if (typeof toast === 'function') toast('✅ همه پاسخنامه‌ها قبلاً تصحیح و نهایی شده‌اند.');
        return;
      }
      const btn = document.getElementById('oeBatchAiGradeBtn');
      if (btn) { btn.disabled = true; btn.textContent = `⏳ در حال تصحیح هوشمند ${toFa(targets.length)} برگه...`; }
      const proxyBase = (window.AI_PROXY_URL || 'https://danesh-ai-proxy.rezashahabi19-4f6.workers.dev').replace(/\/+$/, '');
      let gradedCount = 0;
      try {
        for (const sub of targets) {
          const ans = sub.answers || {};
          const items = [];
          manualQs.forEach(q => {
            const given = ans[q.id];
            if (typeof given === 'string' && given.trim() && !given.startsWith('data:')) {
              items.push({ id: q.id, question: q.text, maxScore: Number(q.score) || 1, key: q.answer || '', studentAnswer: given.trim() });
            }
          });
          if (!items.length) continue;
          const prompt = `تو یک مصحح دقیق هستی. پاسخ‌های تشریحی زیر را دقیقاً بر اساس کلید رسمی (key) و بارم (maxScore) نمره‌دهی کن.
فقط JSON معتبر برگردان: {"grades":[{"id":"...","score":1.5}]}
نمره بین 0 تا maxScore و مضرب 0.25 باشد.
${JSON.stringify(items)}`;
          const res = await fetch(`${proxyBase}/ai`, {
            method: 'POST',
            headers: getTeacherAiHeaders(),
            body: JSON.stringify({ prompt, temperature: 0.15 })
          });
          const raw = await res.json().catch(() => ({}));
          const txt = String(raw.text || raw.result || raw.content || '').trim();
          const m = txt.match(/\{[\s\S]*\}/);
          if (!res.ok || !m) continue;
          const parsed = JSON.parse(m[0]);
          const grades = Array.isArray(parsed.grades) ? parsed.grades : [];
          const manualScores = { ...(sub.manual_scores || {}) };
          let manualSum = 0;
          grades.forEach(g => {
            const qObj = items.find(x => String(x.id) === String(g.id));
            if (qObj) {
              const sc = Math.max(0, Math.min(qObj.maxScore, Math.round((Number(g.score) || 0) * 4) / 4));
              manualScores[qObj.id] = sc;
              manualSum += sc;
            }
          });
          const autoBase = Number(sub.auto_score || 0);
          const maxSc = Number(sub.max_score || 20);
          const finalSc = Math.min(maxSc, Math.round((autoBase + manualSum) * 100) / 100);
          sub.manual_scores = manualScores;
          sub.manual_score = Math.round(manualSum * 100) / 100;
          sub.final_score = finalSc;
          sub.status = 'graded';
          if (sub.id) {
            await fetch(`${SB_URL}/rest/v1/virtual_exam_submissions?id=eq.${encodeURIComponent(sub.id)}`, {
              method: 'PATCH',
              headers: getTeacherSbHeaders(true),
              body: JSON.stringify({ manual_scores: manualScores, manual_score: sub.manual_score, final_score: finalSc, status: 'graded' })
            }).catch(() => {});
          }
          gradedCount++;
        }
        persistPhoneSafe();
        if (gradedCount > 0 && typeof this.scheduleAutoReportSync === 'function') this.scheduleAutoReportSync();
        if (typeof toast === 'function') toast(gradedCount ? `🤖 ${toFa(gradedCount)} برگه با هوش مصنوعی تصحیح و کارنامه آنلاین آپدیت شد.` : '⚠️ برگه‌ای برای تصحیح هوشمند یافت نشد.');
        this.renderModal(true);
      } catch (err) {
        if (typeof toast === 'function') toast(`⚠️ خطا در تصحیح گروهی: ${typeof formatErrorFa === 'function' ? formatErrorFa(err, 'اتصال ناموفق') : (err?.message || 'اتصال ناموفق')}`);
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = '🤖 تصحیح هوشمند همه برگه‌های در انتظار'; }
      }
    },

    async resetStudentExamAttempt(subIdx, btnEl) {
      const { s, c } = this.getContext();
      if (!c) return;
      const va = ensureClassVirtualAtt(c);
      const oe = va.onlineExam;
      const sub = (oe.submissions || [])[subIdx];
      if (!sub) return;
      // تأییدیه دو مرحله‌ای داخلی (بدون وابستگی به window.confirm که در برخی مرورگرهای موبایل رد می‌شود)
      if (btnEl && btnEl.dataset && btnEl.dataset.armed !== '1') {
        btnEl.dataset.armed = '1';
        btnEl.textContent = `⚠️ مطمئنید؟ دوباره بزنید تا پاسخنامه و نمره «${sub.student_name}» از همه‌جا پاک شود`;
        btnEl.style.background = '#991b1b';
        setTimeout(() => {
          if (btnEl && btnEl.dataset && btnEl.dataset.armed === '1') {
            btnEl.dataset.armed = '';
            btnEl.textContent = '🔓 حذف پاسخنامه و نمره‌اش از همه‌جا (اجازه شرکت مجدد)';
            btnEl.style.background = '';
          }
        }, 6000);
        return;
      }
      if (btnEl) {
        if (btnEl.disabled) return;
        btnEl.disabled = true;
        btnEl.textContent = '⏳ در حال حذف کامل پاسخنامه...';
      }
      if (!Array.isArray(oe.deletedSubmissionIds)) oe.deletedSubmissionIds = [];
      if (!oe.unlockedAttempts || typeof oe.unlockedAttempts !== 'object') oe.unlockedAttempts = {};
      const unlockTs = Date.now();
      let serverDeletedOk = false;
      const deleteFilter = sub.device_id
        ? `class_code=eq.${encodeURIComponent(va.classCode)}&exam_id=eq.${encodeURIComponent(oe.examId)}&device_id=eq.${encodeURIComponent(sub.device_id)}`
        : (sub.id ? `id=eq.${encodeURIComponent(sub.id)}` : '');
      if (deleteFilter) {
        try {
          const delRes = await fetch(`${SB_URL}/rest/v1/virtual_exam_submissions?${deleteFilter}`, {
            method: 'DELETE',
            headers: getTeacherSbHeaders({ 'Prefer': 'return=representation' })
          });
          if (delRes && delRes.ok) {
            const delRows = await delRes.json().catch(() => []);
            if (Array.isArray(delRows) && delRows.length > 0) serverDeletedOk = true;
          }
          if (!serverDeletedOk) {
            const patchRes = await fetch(`${SB_URL}/rest/v1/virtual_exam_submissions?${deleteFilter}`, {
              method: 'PATCH',
              headers: getTeacherSbHeaders({ 'Content-Type': 'application/json', 'Prefer': 'return=representation' }),
              body: JSON.stringify({ status: 'deleted' })
            });
            if (patchRes && patchRes.ok) {
              const pRows = await patchRes.json().catch(() => []);
              if (Array.isArray(pRows) && pRows.length > 0) serverDeletedOk = true;
            }
          }
        } catch (_) {}
      }
      if (sub.id && !oe.deletedSubmissionIds.includes(String(sub.id))) oe.deletedSubmissionIds.push(String(sub.id));
      if (sub.device_id) oe.unlockedAttempts['dev:' + String(sub.device_id)] = unlockTs;
      if (sub.student_id) oe.unlockedAttempts['sid:' + String(sub.student_id)] = unlockTs;
      if (sub.student_name) oe.unlockedAttempts['name:' + normCompact(sub.student_name)] = unlockTs;
      const configSyncedOk = s ? await this.publishOnlineExamToSupabase(s, c, true) : false;
      if (!serverDeletedOk && !configSyncedOk) {
        if (btnEl) {
          btnEl.disabled = false;
          btnEl.dataset.armed = '';
          btnEl.style.background = '';
          btnEl.textContent = '🔓 حذف پاسخنامه و نمره‌اش از همه‌جا (اجازه شرکت مجدد)';
        }
        if (typeof toast === 'function') toast('⚠️ ارتباط با سرور برقرار نشد؛ قفل دانش‌آموز روی سرور هنوز باز نشده است. اینترنت را بررسی کرده و دوباره بزنید.');
        return;
      }
      oe.submissions.splice(subIdx, 1);
      try {
        const st = (c.students || []).find(x => studentMatchesName(x, sub.student_name, sub.student_id));
        if (st && Array.isArray(st.grades)) {
          st.grades = st.grades.filter(g => !(g && g.onlineExamId && g.onlineExamId === oe.examId));
        }
      } catch (_) {}
      persistPhoneSafe();
      if (typeof save === 'function') save();
      if (typeof this.scheduleAutoReportSync === 'function') this.scheduleAutoReportSync();
      if (typeof toast === 'function') toast(`🔓 پاسخنامه و نمره «${sub.student_name}» پاک شد و قفل آزمون برای شرکت مجدد باز گردید.`);
      this._renderIfOpen(false);
    },

    async previewOnlineExam() {
      return this.openSectionPreview('exam');
    },

    setGuestFieldMode(fieldKey, mode) {
      const { c } = this.getContext();
      if (!c) return;
      const va = ensureClassVirtualAtt(c);
      const oe = va.onlineExam;
      if (!oe.guestFields || typeof oe.guestFields !== 'object') oe.guestFields = {};
      oe.guestFields[fieldKey] = ['off', 'optional', 'required'].includes(mode) ? mode : 'off';
      if (fieldKey === 'nationalId') oe.requireNationalId = (oe.guestFields.nationalId === 'required');
      this._saveOnlineExamDefaults(oe);
      persistPhoneSafe();
      this.renderModal(false);
    },

    async saveManualGrading(subIdx) {
      const { c } = this.getContext();
      if (!c) return;
      const va = ensureClassVirtualAtt(c);
      const oe = this.getActiveViewedExam(c);
      const sub = (oe.submissions || [])[subIdx];
      if (!sub) return;
      const manualScores = { ...(sub.manual_scores || {}) };
      let manualSum = 0;
      document.querySelectorAll('.oeManualInp').forEach(inp => {
        const qid = inp.dataset.qid;
        const val = inp.value === '' ? null : Math.max(0, Number(inp.value) || 0);
        if (val !== null) { manualScores[qid] = val; manualSum += val; }
      });
      const autoBase = Number(sub.auto_score || 0);
      const maxSc = Number(sub.max_score || 20);
      let finalSc = Math.min(maxSc, Math.round((autoBase + manualSum) * 100) / 100);
      const ovInp = document.getElementById('oeFinalScoreOverrideInp');
      if (ovInp && ovInp.value !== '' && (ovInp.dataset.userEdited === '1' || document.querySelectorAll('.oeManualInp').length === 0)) {
        const customVal = Number(ovInp.value);
        if (Number.isFinite(customVal) && customVal >= 0) {
          finalSc = Math.min(maxSc, Math.round(customVal * 100) / 100);
        }
      }
      sub.manual_scores = manualScores;
      sub.manual_score = Math.round(manualSum * 100) / 100;
      sub.final_score = finalSc;
      sub.status = 'graded';
      // همگام‌سازی خودکار نمره در لیست نمرات دفتر کلاس و جدول جامع
      try {
        const oe = va.onlineExam;
        const st = (c.students || []).find(x => studentMatchesName(x, sub.student_name, sub.student_id));
        if (st && !(typeof isFrozenTerm === 'function' && isFrozenTerm())) {
          if (!Array.isArray(st.grades)) st.grades = [];
          const exIdx = st.grades.findIndex(g => g && g.onlineExamId && g.onlineExamId === oe.examId);
          const prevG = exIdx >= 0 ? st.grades[exIdx] : null;
          const prevType = prevG?.type || (prevG?.gradeType === 'class_score' ? 'class' : 'continuous');
          const examTitle = oe.title || 'آزمون آنلاین';
          const realDateIso = prevG?.date || this.detectOnlineExamRealDateIso(oe);
          const rec = {
            id: prevG ? prevG.id : ('g_oe_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 5)),
            subject: examTitle,
            title: examTitle,
            score: finalSc,
            gradeType: prevType === 'class' ? 'class_score' : 'cont_exam',
            type: prevType === 'class' ? 'class' : 'continuous',
            date: realDateIso,
            onlineExamId: oe.examId
          };
          if (exIdx >= 0) st.grades[exIdx] = rec;
          else st.grades.push(rec);
        }
      } catch (_) {}
      persistPhoneSafe();
      if (typeof save === 'function') save();
      if (sub.id) {
        try {
          await fetch(`${SB_URL}/rest/v1/virtual_exam_submissions?id=eq.${encodeURIComponent(sub.id)}`, {
            method: 'PATCH',
            headers: getTeacherSbHeaders(true),
            body: JSON.stringify({ manual_scores: manualScores, manual_score: sub.manual_score, final_score: finalSc, status: 'graded' })
          });
        } catch (_) {}
      }
      this.renderModal(false);
      if (typeof toast === 'function') toast(`✅ نمره نهایی ${sub.student_name} (${toFa(finalSc)}) ذخیره شد.`);
    },

    detectOnlineExamRealDateIso(oe) {
      const toIsoDay = (raw) => {
        if (!raw) return '';
        const s = String(raw).trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
        const dt = new Date(s);
        if (!Number.isFinite(dt.getTime())) return '';
        const y = dt.getFullYear();
        const m = String(dt.getMonth() + 1).padStart(2, '0');
        const d = String(dt.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
      };
      const fromStart = toIsoDay(oe?.startAt);
      if (fromStart) return fromStart;
      const subs = Array.isArray(oe?.submissions) ? oe.submissions : [];
      const validSubTimes = subs
        .map(x => x?.submitted_at || x?.created_at)
        .filter(Boolean)
        .map(v => new Date(v).getTime())
        .filter(ms => Number.isFinite(ms) && ms > 0)
        .sort((a, b) => a - b);
      if (validSubTimes.length) {
        const fromSub = toIsoDay(new Date(validSubTimes[0]).toISOString());
        if (fromSub) return fromSub;
      }
      const fromPub = toIsoDay(oe?.publishedAt);
      if (fromPub) return fromPub;
      return todayIsoStr();
    },

    parseJalaliDateInputToIso(rawVal, fallbackIso) {
      const norm = String(rawVal || '')
        .replace(/[۰-۹]/g, d => '0123456789'['۰۱۲۳۴۵۶۷۸۹'.indexOf(d)])
        .replace(/[٠-٩]/g, d => '0123456789'['٠١٢٣٤٥٦٧٨٩'.indexOf(d)])
        .trim();
      const m = norm.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
      if (!m) return fallbackIso || todayIsoStr();
      const isoFull = jalaliPartsToIsoV1091(Number(m[1]), Number(m[2]), Number(m[3]), '12:00');
      if (!isoFull) return fallbackIso || todayIsoStr();
      return String(isoFull).slice(0, 10);
    },

    async clearOnlineExamSubmissions() {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      const va = ensureClassVirtualAtt(c);
      const oe = va.onlineExam;
      const subs = oe.submissions || [];
      if (!subs.length) {
        if (typeof toast === 'function') toast('پاسخنامه‌ای برای پاک کردن وجود ندارد.');
        return;
      }
      const msg = `همه ${toFa(subs.length)} پاسخنامه دریافتی این آزمون پاک شوند؟\n(هیچ نمره‌ای در دفتر کلاس تغییر یا ثبت نمی‌شود و با «بروزرسانی» نیز برنمی‌گردند.)`;
      const ok = typeof window.damConfirmModal === 'function'
        ? await window.damConfirmModal(msg, { title: '🗑️ پاک کردن پاسخنامه‌ها (بدون ثبت)', okText: 'پاک شود', cancelText: 'انصراف', danger: true })
        : false;
      if (!ok) return;
      const clearedIds = subs.map(x => x && x.id).filter(Boolean).map(String);
      if (clearedIds.length) {
        oe.deletedSubmissionIds = Array.from(new Set([...(oe.deletedSubmissionIds || []).map(String), ...clearedIds]));
      }
      oe.submissions = [];
      oe.lastAppliedGrades = null;
      oe.examId = 'ex_' + todayIsoStr() + '_' + Date.now().toString(36).slice(-3) + Math.random().toString(36).slice(2, 5);
      persistPhoneSafe();
      if (typeof save === 'function') save();
      if (oe.isOpen) {
        await this.publishOnlineExamToSupabase(s, c, true);
      }
      this._renderIfOpen(true);
      if (typeof toast === 'function') toast('🗑️ پاسخنامه‌های دریافتی پاک شدند (بدون تغییر در نمرات دفتر کلاس).');
    },

    applyOnlineExamScoresToClassGrades(targetType = 'continuous') {
      const { c } = this.getContext();
      if (!c) return;
      if (typeof isFrozenTerm === 'function' && isFrozenTerm()) {
        if (typeof toast === 'function') toast('❄️ این ترم فریز شده و قابل ویرایش نیست.');
        return;
      }
      const va = ensureClassVirtualAtt(c);
      const oe = this.getActiveViewedExam(c);
      const subs = oe.submissions || [];
      if (!subs.length) { if (typeof toast === 'function') toast('⚠️ هنوز پاسخنامه‌ای ثبت نشده است.'); return; }
      const title = oe.title || 'آزمون آنلاین';
      const defaultIso = this.detectOnlineExamRealDateIso(oe);
      const dateInp = typeof document !== 'undefined' ? document.getElementById('oeApplyGradeDateJalali') : null;
      const chosenIsoDate = dateInp && dateInp.value ? this.parseJalaliDateInputToIso(dateInp.value, defaultIso) : defaultIso;
      const isCont = targetType === 'continuous';
      let applied = 0;
      subs.forEach(sub => {
        const st = (c.students || []).find(x => studentMatchesName(x, sub.student_name, sub.student_id));
        if (!st) return;
        const sc = Number(sub.final_score ?? sub.auto_score);
        if (!Number.isFinite(sc)) return;
        if (!Array.isArray(st.grades)) st.grades = [];
        const existingIdx = st.grades.findIndex(g => g && g.onlineExamId === oe.examId);
        const rec = {
          id: existingIdx >= 0 ? st.grades[existingIdx].id : ('g_oe_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 5)),
          subject: title,
          title,
          score: sc,
          gradeType: isCont ? 'cont_exam' : 'class_score',
          type: isCont ? 'continuous' : 'class',
          date: chosenIsoDate,
          onlineExamId: oe.examId
        };
        if (existingIdx >= 0) st.grades[existingIdx] = rec;
        else st.grades.push(rec);
        applied++;
      });
      oe.lastAppliedGrades = {
        type: isCont ? 'continuous' : 'class',
        count: applied,
        dateIso: chosenIsoDate,
        at: new Date().toISOString()
      };
      persistPhoneSafe();
      if (typeof save === 'function') save();
      if (typeof this.scheduleAutoReportSync === 'function') this.scheduleAutoReportSync();
      this._renderIfOpen(true);
      const colLbl = isCont ? 'کتبی مستمر' : 'نمره کلاسی';
      if (typeof toast === 'function') toast(`✅ نمره ${toFa(applied)} دانش‌آموز به تاریخ ${fmtJalali(chosenIsoDate)} در «${colLbl}» ثبت و کارنامه آنلاین به‌روزرسانی شد.`);
    },

    renderOnlineExamTabBody(s, c, va) {
      const oe = va.onlineExam;
      const viewedExam = this.getActiveViewedExam(c);
      const isViewingPastExam = viewedExam !== oe;
      const examLink = this.buildShareLink(s, c, 'exam');
      const qs = oe.questions || [];
      const subs = viewedExam.submissions || [];
      const examHistList = (this._examHistoryIndexByClass[va.classCode] && this._examHistoryIndexByClass[va.classCode].length)
        ? this._examHistoryIndexByClass[va.classCode]
        : [{ examId: oe.examId, title: oe.title || 'آزمون فعلی', dateIso: this.detectOnlineExamRealDateIso(oe), subCount: (oe.submissions || []).length, applied: Boolean(oe.lastAppliedGrades), isCurrent: true }];
      const totalBarom = Math.round(qs.reduce((a, q) => a + (Number(q.score) || 0), 0) * 100) / 100;
      const gpsAlerts = oe.checkGps50m ? this.findGpsProximityAlerts(subs, 50) : new Map();

      const missingKeyCount = qs.filter(q => ['mcq', 'multi', 'tf', 'dropdown'].includes(q.type) && !String(q.answer || '').trim() && !(Array.isArray(q.answers) && q.answers.length)).length;
      const qListHtml = qs.map((q, i) => {
        const isObjQ = ['mcq', 'multi', 'tf', 'dropdown'].includes(q.type);
        const hasKey = !!(String(q.answer || '').trim() || (Array.isArray(q.answers) && q.answers.length));
        return `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:6px 8px;border:1px solid ${isObjQ && !hasKey ? '#F59E0B' : 'var(--border)'};border-radius:10px;margin-bottom:5px;font-size:11.5px">
          <div style="flex:1;min-width:0">
            <b>${toFa(i + 1)}.</b> ${esc(q.text.slice(0, 70))}${q.text.length > 70 ? '...' : ''}
            <span class="chip" style="font-size:10px">${toFa(q.score)} نمره</span>
            ${isObjQ && !hasKey ? `<span class="chip" style="font-size:9.5px;background:#FEF3C7;color:#B45309;border-color:#FCD34D">⚠️ بدون کلید</span>` : ''}
          </div>
          <div style="display:flex;gap:4px">
            <button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.openOnlineExamQuestionEditor(${i})">✏️</button>
            <button type="button" class="btn danger btn-sm" onclick="V1050VirtualAttendance.deleteOnlineExamQuestion(${i})">🗑️</button>
          </div>
        </div>`;
      }).join('') || '<div style="text-align:center;padding:12px;font-size:11.5px;color:var(--muted)">هنوز سؤالی اضافه نشده است. از آزمون‌ساز ایمپورت کنید یا سؤال جدید بسازید.</div>';

      const subRowsHtml = subs.map((sub, idx) => {
        const alertPeers = gpsAlerts.get(sub.id || sub.student_name);
        return `
          <tr>
            <td style="font-weight:800">${esc(sub.student_name)}${alertPeers ? `<div style="font-size:9.5px;color:#DC2626">📍 نزدیک به: ${esc(alertPeers.join('، '))}</div>` : ''}${(sub.tab_switches || 0) > 0 ? `<div style="font-size:9.5px;color:#D97706">🚪 ${toFa(sub.tab_switches)} بار خروج</div>` : ''}</td>
            <td style="text-align:center;font-weight:900;color:var(--primary)">${toFa(sub.final_score ?? sub.auto_score ?? 0)}</td>
            <td style="text-align:center"><button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.openOnlineExamSubmissionModal(${idx})">بررسی</button></td>
          </tr>
        `;
      }).join('') || '<tr><td colspan="3" style="text-align:center;padding:14px;color:var(--muted)">هنوز پاسخنامه‌ای ارسال نشده است.</td></tr>';

      return `
        <div class="v1050-box">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:6px">
            <b style="font-size:12.5px;color:var(--primary)">📝 لینک ثابت آزمون آنلاین</b>
            ${(() => { const st = getSectionLiveStatusV13103(oe.isOpen, oe.startAt); return `<button type="button" class="btn btn-sm ${st.cls}" onclick="V1050VirtualAttendance.toggleOnlineExamOpen()">${st.label}</button>`; })()}
          </div>
          <div class="v1050-link-pill"><span>${esc(examLink)}</span></div>
          <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap">
            <button type="button" class="btn primary btn-sm" style="flex:1" onclick="V1050VirtualAttendance.copyLink('exam')">📋 کپی لینک آزمون</button>
            <button type="button" class="btn gray btn-sm" onclick="V1050VirtualAttendance.previewOnlineExam()">👁️ پیش‌نمایش</button>
            <button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.publishOnlineExamToSupabase(V1050VirtualAttendance.getContext().s, V1050VirtualAttendance.getContext().c, false)">☁️ ذخیره و انتشار</button>
          </div>
        </div>

        <div class="v1050-box">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:8px">
            <b style="font-size:12px;color:var(--primary)">📚 سؤالات آزمون (${toFa(qs.length)} سؤال | جمع بارم: ${toFa(totalBarom)})</b>
          </div>
          <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-bottom:8px">
            <button type="button" class="btn primary btn-sm" onclick="V1050VirtualAttendance.importQuestionsFromStudioToCurrentClass()">📥 از آزمون‌ساز</button>
            <button type="button" class="btn green btn-sm" onclick="V1050VirtualAttendance.openBulkAnswerKeyModal()">🔑 کلید سریع همه سؤالات</button>
            <button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.openOnlineExamQuestionEditor(-1)">➕ سؤال دستی</button>
            <button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.copyOnlineExamFromOtherClass()">📋 از کلاس دیگر</button>
          </div>
          ${missingKeyCount > 0 ? `<div style="background:#FFFBEB;border:1px solid #FCD34D;color:#B45309;border-radius:10px;padding:7px 10px;font-size:11px;font-weight:700;margin-bottom:8px">⚠️ ${toFa(missingKeyCount)} سؤال تستی بدون کلید پاسخ است — برای تصحیح دقیق، «📥 از آزمون‌ساز» را دوباره بزنید یا کلید را ویرایش کنید.</div>` : ''}
          <div style="max-height:190px;overflow-y:auto">${qListHtml}</div>
        </div>

        <details class="dam-oe-card v1343-oe-drawer" data-v1050-drawer="exam-time" ontoggle="V1050VirtualAttendance._rememberDrawer(this)" open>
          <summary class="dam-oe-card-hdr v1343-oe-sum"><span>⏱️ عنوان و زمان‌بندی آزمون</span><span class="v1343-chev">▼</span></summary>
          <div class="v1343-oe-body">
          <div class="dam-oe-field">
            <label>عنوان آزمون آنلاین</label>
            <input type="text" value="${esc(oe.title || '')}" placeholder="مثلاً: آزمون فصل دوم پیام‌های آسمان" onchange="V1050VirtualAttendance.updateOnlineExamField('title', this.value)">
          </div>
          <div class="dam-oe-grid-2">
            <div class="dam-oe-field">
              <label>مدت زمان (دقیقه | ۰=نامحدود)</label>
              <input type="number" min="0" max="300" value="${esc(oe.durationMin ?? 20)}" onchange="V1050VirtualAttendance.updateOnlineExamField('durationMin', Number(this.value)||0)">
            </div>
            <div class="dam-oe-field">
              <label>نوع پایان آزمون</label>
              <select onchange="V1050VirtualAttendance.updateOnlineExamField('endMode', this.value)">
                <option value="floating" ${oe.endMode==='floating'?'selected':''}>شناور (از زمان ورود)</option>
                <option value="fixed" ${oe.endMode==='fixed'?'selected':''}>ثابت (یکسان برای همه)</option>
              </select>
            </div>
          </div>
          <div class="dam-oe-grid-2" style="margin-top:6px">
            <button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.openWheelPicker('exam','start')">🟢 شروع: ${oe.startAt ? fmtJalaliDT(oe.startAt) : 'انتخاب زمان'}</button>
            <button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.openWheelPicker('exam','end')">🔴 عدم پذیرش: ${oe.noEntryAt ? fmtJalaliDT(oe.noEntryAt) : 'انتخاب زمان'}</button>
          </div>
          ${(oe.startAt || oe.noEntryAt) ? `<button type="button" class="btn gray btn-sm" style="width:100%;margin-top:6px" onclick="V1050VirtualAttendance.clearSectionSchedule('exam')">🗑️ حذف زمان‌بندی آزمون</button>` : ''}
        </div>
        </details>

        <details class="dam-oe-card v1343-oe-drawer" data-v1050-drawer="exam-display" ontoggle="V1050VirtualAttendance._rememberDrawer(this)">
          <summary class="dam-oe-card-hdr v1343-oe-sum"><span>📖 نحوه نمایش سؤالات و نمره‌دهی</span><span class="v1343-chev">▼</span></summary>
          <div class="v1343-oe-body">
          <div class="dam-oe-field">
            <label>تعداد سؤال در هر صفحه حین آزمون <span class="dam-oe-badge-def">پیش‌فرض: ۱ سؤال</span></label>
            <div class="dam-oe-qpp-row">
              ${[
                { n: 1, lbl: '۱ سؤال' },
                { n: 2, lbl: '۲ سؤال' },
                { n: 3, lbl: '۳ سؤال' },
                { n: 5, lbl: '۵ سؤال' },
                { n: 0, lbl: 'همه یکجا' }
              ].map(opt => {
                const curQpp = Number(oe.questionsPerPage ?? 1);
                return `<button type="button" class="dam-oe-qpp-pill ${curQpp === opt.n ? 'active' : ''}" onclick="V1050VirtualAttendance.setOnlineExamQuestionsPerPage(${opt.n})">${opt.lbl}</button>`;
              }).join('')}
            </div>
          </div>
          <div class="dam-oe-grid-2">
            <div class="dam-oe-field">
              <label>ترتیب سؤالات</label>
              <select onchange="V1050VirtualAttendance.updateOnlineExamField('questionOrder', this.value)">
                <option value="ordered" ${oe.questionOrder==='ordered'?'selected':''}>به ترتیب</option>
                <option value="random" ${oe.questionOrder==='random'?'selected':''}>تصادفی</option>
              </select>
            </div>
            <div class="dam-oe-field">
              <label>ترتیب گزینه‌ها</label>
              <select onchange="V1050VirtualAttendance.updateOnlineExamField('optionOrder', this.value)">
                <option value="ordered" ${oe.optionOrder==='ordered'?'selected':''}>به ترتیب</option>
                <option value="random" ${oe.optionOrder==='random'?'selected':''}>جابه‌جایی تصادفی</option>
              </select>
            </div>
          </div>
          <div class="dam-oe-field">
            <label>روش تصحیح سؤالات</label>
            <select onchange="V1050VirtualAttendance.updateOnlineExamField('gradingMode', this.value)">
                <option value="auto" ${oe.gradingMode==='auto'?'selected':''}>⚡ تصحیح کاملاً خودکار (بر اساس کلید رسمی)</option>
                <option value="ai_assisted" ${oe.gradingMode==='ai_assisted'?'selected':''}>🤖 تصحیح هوشمند AI + ویرایش آنلاین معلم</option>
                <option value="manual" ${oe.gradingMode==='manual'?'selected':''}>✍️ تصحیح کاملاً دستی توسط معلم</option>
              </select>
          </div>
          <div class="dam-oe-grid-2">
            <div class="dam-oe-field">
              <label>نمره منفی</label>
              <select onchange="V1050VirtualAttendance.updateOnlineExamField('negativeMarking', this.value)">
                <option value="none" ${oe.negativeMarking==='none'?'selected':''}>محاسبه نشود</option>
                <option value="3to1" ${oe.negativeMarking==='3to1'?'selected':''}>هر ۳ غلط، ۱ صحیح</option>
                <option value="1to1" ${oe.negativeMarking==='1to1'?'selected':''}>هر ۱ غلط، ۱ صحیح</option>
              </select>
            </div>
            <div class="dam-oe-field">
              <label>جهت متن آزمون</label>
              <select onchange="V1050VirtualAttendance.updateOnlineExamField('textDir', this.value)">
                <option value="rtl" ${oe.textDir==='rtl'?'selected':''}>راست‌چین (فارسی/عربی)</option>
                <option value="ltr" ${oe.textDir==='ltr'?'selected':''}>چپ‌چین (انگلیسی)</option>
              </select>
            </div>
          </div>
          <div class="dam-oe-field">
            <label>نمایش نتیجه پس از ثبت پاسخنامه</label>
            <select onchange="V1050VirtualAttendance.updateOnlineExamField('resultVisibility', this.value)">
              <option value="none" ${oe.resultVisibility==='none'?'selected':''}>غیرفعال (فقط نمایش پیام پایان)</option>
              <option value="score" ${oe.resultVisibility==='score'?'selected':''}>نمایش فقط نمره دانش‌آموز</option>
              <option value="full" ${oe.resultVisibility==='full'?'selected':''}>نمایش نمره + کلید پاسخ‌های صحیح</option>
            </select>
          </div>
          <div class="dam-oe-field">
            <label>محدودیت پذیرش دانش‌آموزان</label>
            <select onchange="V1050VirtualAttendance.updateOnlineExamField('accessPolicy', this.value)">
              <option value="class_once" ${oe.accessPolicy==='class_once'?'selected':''}>فقط دانش‌آموزان لیست این کلاس (هر نفر ۱ بار)</option>
              <option value="open_once" ${oe.accessPolicy==='open_once'?'selected':''}>آزاد برای همه (هر گوشی ۱ بار)</option>
            </select>
          </div>
        </div>
        </details>

        <details class="dam-oe-card v1343-oe-drawer" data-v1050-drawer="exam-identity" ontoggle="V1050VirtualAttendance._rememberDrawer(this)">
          <summary class="dam-oe-card-hdr v1343-oe-sum"><span>🪪 فیلدهای هویتی دانش‌آموز (خارج از لیست و آزاد)</span><span class="v1343-chev">▼</span></summary>
          <div class="v1343-oe-body">
          <div style="font-size:11px;color:var(--muted);margin-bottom:8px">تعیین کنید کدام مشخصات هنگام ورود دانش‌آموز دریافت شود (خاموش / اختیاری / اجباری):</div>
          <div class="dam-gf-list">
            ${[
              { k: 'fullName', lbl: '👤 نام و نام خانوادگی' },
              { k: 'fatherName', lbl: '👨 نام پدر' },
              { k: 'nationalId', lbl: '🆔 کد ملی (۱۰ رقمی)' },
              { k: 'schoolName', lbl: '🏫 نام مدرسه' },
              { k: 'branchName', lbl: '🏷️ پایه و شعبه / کلاس' },
              { k: 'phone', lbl: '📱 شماره تماس' }
            ].map(f => {
              const curM = (oe.guestFields && oe.guestFields[f.k]) || (f.k === 'fullName' ? 'required' : 'off');
              return `
                <div class="dam-gf-row">
                  <span class="dam-gf-lbl">${f.lbl}</span>
                  <div class="dam-gf-seg">
                    <button type="button" class="dam-gf-btn ${curM==='off'?'active':''}" onclick="V1050VirtualAttendance.setGuestFieldMode('${f.k}','off')">خاموش</button>
                    <button type="button" class="dam-gf-btn ${curM==='optional'?'active':''}" onclick="V1050VirtualAttendance.setGuestFieldMode('${f.k}','optional')">اختیاری</button>
                    <button type="button" class="dam-gf-btn ${curM==='required'?'active':''}" onclick="V1050VirtualAttendance.setGuestFieldMode('${f.k}','required')">اجباری</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
        </details>

        <details class="dam-oe-card v1343-oe-drawer" data-v1050-drawer="exam-security" ontoggle="V1050VirtualAttendance._rememberDrawer(this)">
          <summary class="dam-oe-card-hdr v1343-oe-sum"><span>🛡️ امنیت، قفل آزمون و کنترل تقلب</span><span class="v1343-chev">▼</span></summary>
          <div class="v1343-oe-body">
          <div class="dam-oe-switch-list">
            <label class="dam-oe-switch-row">
              <div class="dam-oe-switch-txt">
                <b>🔒 قفل آزمون پس از ثبت نهایی</b>
                <small>جلوگیری از شرکت مجدد همان دانش‌آموز یا گوشی پس از اتمام آزمون</small>
              </div>
              <span class="dam-oe-toggle">
                <input type="checkbox" ${oe.lockAfterSubmit!==false?'checked':''} onchange="V1050VirtualAttendance.updateOnlineExamField('lockAfterSubmit', this.checked)">
                <span class="dam-oe-slider"></span>
              </span>
            </label>
            <label class="dam-oe-switch-row">
              <div class="dam-oe-switch-txt">
                <b>🚪 ثبت خروج از صفحه (تب)</b>
                <small>تعداد دفعات خروج دانش‌آموز از صفحه آزمون ثبت می‌شود</small>
              </div>
              <span class="dam-oe-toggle">
                <input type="checkbox" ${oe.trackTabSwitch!==false?'checked':''} onchange="V1050VirtualAttendance.updateOnlineExamField('trackTabSwitch', this.checked)">
                <span class="dam-oe-slider"></span>
              </span>
            </label>
            <div class="dam-oe-switch-row" style="flex-direction:column;align-items:stretch;gap:7px">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                <div class="dam-oe-switch-txt">
                  <b>🚫 قفل خودکار پس از چند بار خروج از صفحه؟</b>
                  <small>عدد ۰ یعنی نامحدود (فقط گزارش)؛ هر عدد دیگر (مثلاً ۲ یا ۶) آزمون را قفل و ثبت می‌کند</small>
                </div>
                <input id="oeMaxTabSwitchesInp" type="number" min="0" max="99" value="${Math.max(0, parseInt(oe.maxTabSwitches, 10) || 0)}" style="width:66px;text-align:center;font-weight:900;border-radius:10px;padding:6px 4px" oninput="V1050VirtualAttendance.updateOnlineExamField('maxTabSwitches', Math.max(0, parseInt(this.value, 10) || 0))" onchange="V1050VirtualAttendance.updateOnlineExamField('maxTabSwitches', Math.max(0, parseInt(this.value, 10) || 0))">
              </div>
              <div style="display:flex;gap:5px;flex-wrap:wrap">
                ${[0, 1, 2, 3, 6].map(n => `<button type="button" data-oe-maxtab="${n}" class="dam-gf-btn ${(Math.max(0, parseInt(oe.maxTabSwitches, 10) || 0) === n) ? 'active' : ''}" style="border:1px solid rgba(234,88,12,0.22);border-radius:8px;padding:3px 9px" onclick="V1050VirtualAttendance.updateOnlineExamField('maxTabSwitches', ${n})">${n === 0 ? 'نامحدود' : toFa(n) + ' بار'}</button>`).join('')}
              </div>
            </div>
            <label class="dam-oe-switch-row">
              <div class="dam-oe-switch-txt">
                <b>↩️ اجازه بازگشت به سؤالات قبلی</b>
                <small>در حالت صفحه‌بندی، دانش‌آموز بتواند پاسخ قبلی را مرور کند</small>
              </div>
              <span class="dam-oe-toggle">
                <input type="checkbox" ${oe.allowBackNav!==false?'checked':''} onchange="V1050VirtualAttendance.updateOnlineExamField('allowBackNav', this.checked)">
                <span class="dam-oe-slider"></span>
              </span>
            </label>
            <label class="dam-oe-switch-row">
              <div class="dam-oe-switch-txt">
                <b>📍 بررسی فاصله GPS (کمتر از ۵۰ متر)</b>
                <small>هشدار نزدیک بودن موقعیت جغرافیایی دو دانش‌آموز</small>
              </div>
              <span class="dam-oe-toggle">
                <input type="checkbox" ${oe.checkGps50m?'checked':''} onchange="V1050VirtualAttendance.updateOnlineExamField('checkGps50m', this.checked)">
                <span class="dam-oe-slider"></span>
              </span>
            </label>
            <label class="dam-oe-switch-row">
              <div class="dam-oe-switch-txt">
                <b>🤳 عکس احراز هویت در شروع</b>
                <small>ثبت یک تصویر سلفی پیش از نمایش سؤالات</small>
              </div>
              <span class="dam-oe-toggle">
                <input type="checkbox" ${oe.entryPhoto?'checked':''} onchange="V1050VirtualAttendance.updateOnlineExamField('entryPhoto', this.checked)">
                <span class="dam-oe-slider"></span>
              </span>
            </label>
            <label class="dam-oe-switch-row">
              <div class="dam-oe-switch-txt">
                <b>🆔 دریافت کد ملی دانش‌آموز</b>
                <small>درخواست کد ملی هنگام ورود به آزمون</small>
              </div>
              <span class="dam-oe-toggle">
                <input type="checkbox" ${oe.requireNationalId?'checked':''} onchange="V1050VirtualAttendance.updateOnlineExamField('requireNationalId', this.checked)">
                <span class="dam-oe-slider"></span>
              </span>
            </label>
            <label class="dam-oe-switch-row">
              <div class="dam-oe-switch-txt">
                <b>📜 تعهدنامه عدم تقلب</b>
                <small>تأیید تعهدنامه اخلاقی پیش از شروع آزمون</small>
              </div>
              <span class="dam-oe-toggle">
                <input type="checkbox" ${oe.requirePledge?'checked':''} onchange="V1050VirtualAttendance.updateOnlineExamField('requirePledge', this.checked)">
                <span class="dam-oe-slider"></span>
              </span>
            </label>
            <label class="dam-oe-switch-row">
              <div class="dam-oe-switch-txt">
                <b>⭐ نظرسنجی پایان آزمون</b>
                <small>امتیازدهی دانش‌آموز به کیفیت آزمون پس از ثبت</small>
              </div>
              <span class="dam-oe-toggle">
                <input type="checkbox" ${oe.endRating?'checked':''} onchange="V1050VirtualAttendance.updateOnlineExamField('endRating', this.checked)">
                <span class="dam-oe-slider"></span>
              </span>
            </label>
          </div>
        </div>
        </details>

        <details class="dam-oe-card v1343-oe-drawer" data-v1050-drawer="exam-msg" ontoggle="V1050VirtualAttendance._rememberDrawer(this)">
          <summary class="dam-oe-card-hdr v1343-oe-sum"><span>💬 راهنما و پیام پایان آزمون</span><span class="v1343-chev">▼</span></summary>
          <div class="v1343-oe-body">
          <div class="dam-oe-field">
            <label>یادداشت اختیاری معلم در ابتدای آزمون</label>
            <textarea rows="2" placeholder="قوانین آزمون خودکار از تنظیمات بالا ساخته می‌شود؛ در صورت تمایل یادداشت اضافه بنویسید..." onchange="V1050VirtualAttendance.updateOnlineExamField('introText', this.value)">${esc(oe.introText || '')}</textarea>
          </div>
          <div class="dam-oe-field" style="margin-bottom:0">
            <label>پیام پس از ثبت آزمون</label>
            <input type="text" value="${esc(oe.outroText || 'سپاس از شما؛ پاسخنامه شما با موفقیت ثبت شد.')}" onchange="V1050VirtualAttendance.updateOnlineExamField('outroText', this.value)">
          </div>
        </div>
        </details>

        <div class="v1050-box">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:8px">
            <b style="font-size:12px;color:var(--primary)">📊 پاسخنامه‌های دریافتی (${toFa(subs.length)} نفر)${(() => { const latest = subs.map(x => x?.submitted_at || x?.created_at).filter(Boolean).map(v => new Date(v).getTime()).filter(ms => Number.isFinite(ms) && ms > 0).sort((a, b) => b - a)[0]; if (!latest) return ''; const dt = new Date(latest); const iso = `${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,'0')}-${String(dt.getDate()).padStart(2,'0')}`; return ` | آخرین ارسال: ${fmtJalali(iso)}`; })()}</b>
            <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center">
              <select style="width:auto;max-width:210px;padding:4px 7px;font-size:11px" onchange="V1050VirtualAttendance.changeExamHistory(this.value)">
                ${examHistList.map(ex => {
                  const unrec = ex.subCount > 0 && !ex.applied;
                  const lbl = `${unrec ? '🟠 ' : ''}📅 ${fmtJalali(ex.dateIso)} — ${String(ex.title || 'آزمون').slice(0, 18)}${ex.isCurrent ? ' (فعلی)' : ''}`;
                  return `<option value="${esc(ex.examId)}" ${ex.examId === viewedExam.examId ? 'selected' : ''}>${esc(lbl)}</option>`;
                }).join('')}
              </select>
              ${subs.some(x => x.status !== 'graded') && !isViewingPastExam && qs.some(q => !['mcq', 'multi', 'tf', 'dropdown'].includes(q.type)) ? `<button type="button" id="oeBatchAiGradeBtn" class="btn green btn-sm" onclick="V1050VirtualAttendance.aiGradeAllPendingSubmissions()">🤖 تصحیح هوشمند همه برگه‌های در انتظار</button>` : ''}
              <button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.fetchOnlineExamSubmissionsFromSupabase(V1050VirtualAttendance.getContext().c, false).then(()=>V1050VirtualAttendance._renderIfOpen(true))">🔄 بروزرسانی</button>
              ${subs.length > 0 && !isViewingPastExam ? `<button type="button" id="oeClearSubsBtn" class="btn danger btn-sm" onclick="V1050VirtualAttendance.clearOnlineExamSubmissions()">🗑️ پاک کردن پاسخنامه‌ها (بدون ثبت)</button>` : ''}
            </div>
          </div>
          ${isViewingPastExam ? `<div style="margin-bottom:7px;padding:6px 9px;border-radius:9px;background:#FFF7ED;border:1px solid #FDBA74;font-size:11px;font-weight:800;color:#9A3412;display:flex;justify-content:space-between;align-items:center;gap:6px"><span>🕰️ در حال مشاهده تاریخچه آزمون «${esc(viewedExam.title || 'آزمون قبلی')}» (${fmtJalali(viewedExam.dateIso)})</span><button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.changeExamHistory('${esc(oe.examId)}')">بازگشت به فعلی</button></div>` : ''}
          <div style="max-height:220px;overflow-y:auto">
            <table class="v1050-tbl">
              <thead><tr><th>دانش‌آموز</th><th style="text-align:center">نمره</th><th style="text-align:center">برگه</th></tr></thead>
              <tbody>${subRowsHtml}</tbody>
            </table>
          </div>
          ${subs.length > 0 ? (() => {
            const la = viewedExam.lastAppliedGrades;
            const isCont = la && la.type === 'continuous';
            const isCls = la && la.type === 'class';
            const defIso = this.detectOnlineExamRealDateIso(viewedExam);
            const defJalali = fmtJalali(la?.dateIso || defIso);
            const statusHtml = la ? `<div id="v13103AppliedGradesBadge" style="margin-top:8px;padding:7px 10px;border-radius:10px;background:#ECFDF5;border:1px solid #6EE7B7;color:#065F46;font-size:11px;font-weight:800;line-height:1.6">✅ ثبت‌شده در <b>${isCont ? 'کتبی مستمر' : 'نمره کلاسی'}</b> (${toFa(la.count)} نفر${la.dateIso ? ' | تاریخ نمره: ' + fmtJalali(la.dateIso) : ''}${la.at ? ' | ' + fmtJalaliDT(la.at) : ''}) — با زدن مجدد فقط به‌روزرسانی می‌شود و تکراری ثبت نمی‌شود.</div>` : '';
            return statusHtml + `
            <div style="display:flex;align-items:center;gap:8px;margin-top:8px;flex-wrap:wrap">
              <label for="oeApplyGradeDateJalali" style="font-size:11.5px;font-weight:800;color:var(--text);white-space:nowrap">📅 تاریخ ثبت نمره (شمسی):</label>
              <input type="text" id="oeApplyGradeDateJalali" value="${esc(defJalali)}" placeholder="مثلاً ۱۴۰۵/۰۹/۲۳" dir="ltr" style="max-width:140px;text-align:center;font-weight:800;padding:5px 8px;border-radius:10px;border:1.5px solid var(--border);background:var(--card);color:var(--text)">
            </div>
            <div style="display:flex;gap:6px;margin-top:8px">
              <button type="button" class="btn ${isCont ? 'green' : 'primary'} btn-sm" style="flex:1" onclick="V1050VirtualAttendance.applyOnlineExamScoresToClassGrades('continuous')">${isCont ? '🔄 به‌روزرسانی در کتبی مستمر' : '✅ ثبت در کتبی مستمر'}</button>
              <button type="button" class="btn ${isCls ? 'green' : 'soft'} btn-sm" style="flex:1" onclick="V1050VirtualAttendance.applyOnlineExamScoresToClassGrades('class')">${isCls ? '🔄 به‌روزرسانی در نمره کلاسی' : '✅ ثبت در نمره کلاسی'}</button>
            </div>`;
          })() : ''}
        </div>
      `;
    },


    archiveCurrentPollSnapshot(c) {
      if (!c) return;
      const va = ensureClassVirtualAtt(c);
      const pl = va.poll;
      if (!pl || !pl.pollId) return;
      if (!Array.isArray(va.pollHistory)) va.pollHistory = [];
      const hasContent = Boolean(String(pl.question || '').trim()) || (Array.isArray(pl.votes) && pl.votes.length > 0);
      if (!hasContent) return;
      const snap = {
        pollId: pl.pollId,
        dateIso: pl.dateIso || todayIsoStr(),
        question: pl.question || 'نظرسنجی کلاس',
        options: JSON.parse(JSON.stringify(pl.options || [])),
        isAnonymous: !!pl.isAnonymous,
        allowMultiple: !!pl.allowMultiple,
        isQuiz: !!pl.isQuiz,
        correctOptionId: pl.correctOptionId || '',
        quizExplanation: pl.quizExplanation || '',
        votes: JSON.parse(JSON.stringify(pl.votes || [])),
        savedAt: new Date().toISOString()
      };
      const idx = va.pollHistory.findIndex(h => h && h.pollId === pl.pollId);
      if (idx >= 0) va.pollHistory[idx] = snap;
      else va.pollHistory.unshift(snap);
      if (va.pollHistory.length > 30) va.pollHistory = va.pollHistory.slice(0, 30);
    },

    getActiveViewedPoll(c) {
      const va = ensureClassVirtualAtt(c);
      const pl = va.poll;
      const targetId = (this.selectedPollId && String(this.selectedPollId).trim()) ? String(this.selectedPollId).trim() : pl.pollId;
      if (!targetId || targetId === pl.pollId) return pl;
      if (!Array.isArray(va.pollHistory)) va.pollHistory = [];
      let hit = va.pollHistory.find(h => h && h.pollId === targetId);
      if (!hit) {
        const srv = (this._pollHistoryIndexByClass[va.classCode] || []).find(x => x.pollId === targetId);
        hit = {
          pollId: targetId,
          dateIso: srv?.dateIso || this._extractLocalIsoDate(targetId) || todayIsoStr(),
          question: srv?.question || 'نظرسنجی قبلی',
          options: [],
          isAnonymous: false,
          allowMultiple: false,
          isQuiz: false,
          correctOptionId: '',
          votes: []
        };
        va.pollHistory.push(hit);
      }
      return hit;
    },

    async fetchAllPollIndexFromSupabase(c) {
      if (!c) return [];
      const va = ensureClassVirtualAtt(c);
      const pl = va.poll;
      const byId = new Map();
      byId.set(pl.pollId, {
        pollId: pl.pollId,
        dateIso: pl.dateIso || todayIsoStr(),
        question: pl.question || 'نظرسنجی فعلی',
        voteCount: (pl.votes || []).length,
        isOpen: !!pl.isOpen,
        isCurrent: true
      });
      (va.pollHistory || []).forEach(h => {
        if (!h || !h.pollId || byId.has(h.pollId)) return;
        byId.set(h.pollId, {
          pollId: h.pollId,
          dateIso: h.dateIso || this._extractLocalIsoDate(h.pollId) || todayIsoStr(),
          question: h.question || 'نظرسنجی قبلی',
          voteCount: (h.votes || []).length,
          isOpen: false,
          isCurrent: false
        });
      });
      try {
        const url = `${SB_URL}/rest/v1/virtual_poll_votes?class_code=eq.${encodeURIComponent(va.classCode)}&select=poll_id,date_iso,voted_at&order=voted_at.desc&limit=500`;
        const res = await fetch(url, { headers: getTeacherSbHeaders(false) });
        if (res.ok) {
          const rows = await res.json();
          const counts = new Map();
          const dates = new Map();
          (Array.isArray(rows) ? rows : []).forEach(r => {
            const pid = String(r?.poll_id || '').trim();
            if (!pid) return;
            counts.set(pid, (counts.get(pid) || 0) + 1);
            if (!dates.has(pid)) dates.set(pid, this._extractLocalIsoDate(r.date_iso || r.voted_at || pid) || todayIsoStr());
          });
          counts.forEach((cnt, pid) => {
            const prev = byId.get(pid) || {
              pollId: pid,
              dateIso: dates.get(pid) || this._extractLocalIsoDate(pid) || todayIsoStr(),
              question: 'نظرسنجی کلاس',
              voteCount: 0,
              isOpen: false,
              isCurrent: pid === pl.pollId
            };
            prev.voteCount = Math.max(prev.voteCount, cnt);
            byId.set(pid, prev);
          });
        }
      } catch (_) {}
      const list = Array.from(byId.values()).sort((a, b) => {
        if (a.isCurrent && !b.isCurrent) return -1;
        if (!a.isCurrent && b.isCurrent) return 1;
        return String(b.dateIso || '').localeCompare(String(a.dateIso || ''));
      });
      this._pollHistoryIndexByClass[va.classCode] = list;
      return list;
    },

    async changePollHistory(pollId) {
      const { c } = this.getContext();
      if (!c || !pollId) return;
      this.selectedPollId = String(pollId).trim();
      await this.fetchPollVotesFromSupabase(c, true);
      this._renderIfOpen(true);
    },

    updatePollField(key, val) {
      const { c } = this.getContext();
      if (!c) return;
      this._mutatingUntil = Date.now() + 3500;
      const va = ensureClassVirtualAtt(c);
      va.poll[key] = val;
      if (key === 'isQuiz' && val) {
        va.poll.allowMultiple = false;
        va.poll.allowChangeVote = false;
      }
      if (key === 'allowMultiple' && val) {
        va.poll.isQuiz = false;
        va.poll.correctOptionId = '';
      }
      persistPhoneSafe();
      if (['isQuiz', 'allowMultiple', 'isAnonymous', 'showLiveResults', 'allowChangeVote', 'correctOptionId'].includes(key)) {
        this._renderIfOpen(true);
      }
    },

    updatePollOptionText(optIdx, text) {
      const { c } = this.getContext();
      if (!c) return;
      this._mutatingUntil = Date.now() + 3500;
      const va = ensureClassVirtualAtt(c);
      if (va.poll.options[optIdx]) {
        va.poll.options[optIdx].text = String(text || '');
        persistPhoneSafe();
      }
    },

    addPollOption() {
      const { c } = this.getContext();
      if (!c) return;
      const va = ensureClassVirtualAtt(c);
      if (va.poll.options.length >= 10) {
        if (typeof toast === 'function') toast('⚠️ حداکثر ۱۰ گزینه برای هر نظرسنجی مجاز است.');
        return;
      }
      va.poll.options.push({ id: 'opt_' + Date.now().toString(36).slice(-4) + '_' + (va.poll.options.length + 1), text: '' });
      persistPhoneSafe();
      this._renderIfOpen(true);
    },

    removePollOption(optIdx) {
      const { c } = this.getContext();
      if (!c) return;
      const va = ensureClassVirtualAtt(c);
      if (va.poll.options.length <= 2) {
        if (typeof toast === 'function') toast('⚠️ حداقل ۲ گزینه برای نظرسنجی لازم است.');
        return;
      }
      const removed = va.poll.options.splice(optIdx, 1)[0];
      if (removed && va.poll.correctOptionId === removed.id) va.poll.correctOptionId = '';
      persistPhoneSafe();
      this._renderIfOpen(true);
    },

    async startNewPoll() {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      const va = ensureClassVirtualAtt(c);
      this.archiveCurrentPollSnapshot(c);
      va.poll = {
        pollId: 'pl_' + todayIsoStr() + '_' + Math.random().toString(36).slice(2, 6),
        dateIso: todayIsoStr(),
        question: '',
        options: [{ id: 'opt_1', text: '' }, { id: 'opt_2', text: '' }],
        isOpen: false,
        isAnonymous: !!va.poll.isAnonymous,
        allowMultiple: false,
        isQuiz: false,
        correctOptionId: '',
        quizExplanation: '',
        showLiveResults: true,
        allowChangeVote: true,
        startAt: '',
        endAt: '',
        votes: [],
        publishedAt: ''
      };
      this.selectedPollId = va.poll.pollId;
      persistPhoneSafe();
      this._renderIfOpen(true);
      if (typeof toast === 'function') toast('🗳️ نظرسنجی قبلی بایگانی شد و فرم نظرسنجی جدید آماده است.');
    },

    async togglePollOpen() {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      const va = ensureClassVirtualAtt(c);
      const pl = va.poll;
      const validOpts = (pl.options || []).filter(o => o && String(o.text || '').trim());
      if (!pl.isOpen) {
        if (!String(pl.question || '').trim()) {
          if (typeof toast === 'function') toast('⚠️ ابتدا متن سؤال نظرسنجی را بنویسید.');
          return;
        }
        if (validOpts.length < 2) {
          if (typeof toast === 'function') toast('⚠️ حداقل ۲ گزینه پرشده برای نظرسنجی لازم است.');
          return;
        }
        if (pl.isQuiz && !validOpts.some(o => o.id === pl.correctOptionId)) {
          if (typeof toast === 'function') toast('⚠️ در حالت آزمونک (Quiz)، لطفاً یک گزینه صحیح انتخاب کنید.');
          return;
        }
      }
      const prevOpen = !!pl.isOpen;
      const prevEnd = pl.endAt || '';
      pl.isOpen = !prevOpen;
      if (pl.isOpen && pl.endAt && new Date(pl.endAt).getTime() <= Date.now()) pl.endAt = '';
      this._renderIfOpen(true);
      const ok = await this.publishPollToSupabase(s, c, false);
      if (!ok) {
        pl.isOpen = prevOpen;
        pl.endAt = prevEnd;
        persistPhoneSafe();
        this._renderIfOpen(true);
      }
    },

    async publishPollToSupabase(s, c, silent = false) {
      if (!s || !c) return false;
      const va = ensureClassVirtualAtt(c);
      const pl = va.poll;
      const validOpts = (pl.options || []).filter(o => o && String(o.text || '').trim()).map(o => ({ id: String(o.id), text: String(o.text).trim() }));
      if (!validOpts.length) {
        if (!silent && typeof toast === 'function') toast('⚠️ حداقل ۲ گزینه برای انتشار نظرسنجی وارد کنید.');
        return false;
      }
      const orderedStudents = sortStudentsFaLastFirst(c.students || []);
      const roster = orderedStudents.map(st => ({ id: String(st.id), n: formatLastFirstNameV1090(st) }));
      const payload = {
        class_code: va.classCode,
        poll_id: pl.pollId,
        school_name: s.name || 'دانش‌آموز من',
        class_name: c.name || 'کلاس',
        subject: c.subject || '',
        question: String(pl.question || '').trim() || 'نظرسنجی کلاس',
        options: validOpts,
        is_open: !!pl.isOpen,
        is_anonymous: !!pl.isAnonymous,
        allow_multiple: !!pl.allowMultiple && !pl.isQuiz,
        is_quiz: !!pl.isQuiz,
        correct_option_id: pl.isQuiz ? String(pl.correctOptionId || '') : '',
        quiz_explanation: pl.isQuiz ? String(pl.quizExplanation || '').trim() : '',
        show_live_results: pl.showLiveResults !== false,
        allow_change_vote: pl.allowChangeVote !== false && !pl.isQuiz,
        start_at: pl.startAt || null,
        end_at: pl.endAt || null,
        roster,
        date_iso: pl.dateIso || todayIsoStr(),
        updated_at: new Date().toISOString()
      };
      try {
        const url = `${SB_URL}/rest/v1/virtual_polls?on_conflict=class_code`;
        const res = await fetch(url, {
          method: 'POST',
          headers: getTeacherSbHeaders({ 'Content-Type': 'application/json', 'Prefer': 'resolution=merge-duplicates,return=minimal' }),
          body: JSON.stringify([payload])
        });
        if (!res.ok) {
          const errTxt = await res.text().catch(() => '');
          if (!silent && typeof toast === 'function') {
            if (res.status === 404 || /virtual_polls/i.test(errTxt)) {
              toast('⚠️ جدول virtual_polls هنوز در Supabase ساخته نشده است؛ ابتدا کد SQL نظرسنجی را یک‌بار در Supabase اجرا کنید.', { type: 'error', duration: 9000 });
            } else {
              toast(`⚠️ خطای انتشار نظرسنجی روی سرور (${res.status})`, { type: 'error' });
            }
          }
          return false;
        }
        pl.publishedAt = new Date().toISOString();
        persistPhoneSafe();
        if (!silent && typeof toast === 'function') toast('✅ نظرسنجی روی سرور ذخیره و منتشر شد!');
        return true;
      } catch (_) {
        if (!silent && typeof toast === 'function') toast('⚠️ خطا در ارتباط با سرور برای انتشار نظرسنجی.');
        return false;
      }
    },

    async fetchPollVotesFromSupabase(c, silent = false) {
      if (!c) return [];
      const va = ensureClassVirtualAtt(c);
      const pl = this.getActiveViewedPoll(c);
      try {
        const url = `${SB_URL}/rest/v1/virtual_poll_votes?class_code=eq.${encodeURIComponent(va.classCode)}&poll_id=eq.${encodeURIComponent(pl.pollId)}&order=voted_at.asc&limit=500`;
        const res = await fetch(url, { headers: getTeacherSbHeaders(false) });
        if (!res.ok) {
          if (!silent && typeof toast === 'function') toast(`⚠️ دریافت آرا ناموفق بود (${res.status})`);
          return pl.votes || [];
        }
        const rows = await res.json();
        if (Array.isArray(rows)) {
          if (rows.length || pl === va.poll) pl.votes = rows;
          persistPhoneSafe();
        }
        if (!silent && typeof toast === 'function') toast(`🔄 ${toFa((pl.votes || []).length)} رأی دریافت شد.`);
        return pl.votes || [];
      } catch (_) {
        if (!silent && typeof toast === 'function') toast('⚠️ خطا در دریافت آرای نظرسنجی.');
        return pl.votes || [];
      }
    },

    copyPollReport() {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      const pl = this.getActiveViewedPoll(c);
      const votes = Array.isArray(pl.votes) ? pl.votes : [];
      const totalVoters = votes.length;
      const opts = Array.isArray(pl.options) ? pl.options.filter(o => o && String(o.text || '').trim()) : [];
      const lines = [
        `🗳️ نتایج نظرسنجی — ${formatFullClassTitleV1090(s, c)} (${s.name})`,
        `📅 تاریخ: ${fmtJalali(pl.dateIso || todayIsoStr())}`,
        `❓ ${pl.question || 'نظرسنجی کلاس'}`,
        `👥 مجموع شرکت‌کنندگان: ${toFa(totalVoters)} نفر`
      ];
      opts.forEach((opt, i) => {
        const voters = votes.filter(v => Array.isArray(v.selected_options) && v.selected_options.includes(opt.id));
        const pct = totalVoters > 0 ? Math.round((voters.length / totalVoters) * 100) : 0;
        const okMark = (pl.isQuiz && pl.correctOptionId === opt.id) ? ' ✅' : '';
        lines.push(`${toFa(i + 1)}. ${opt.text}${okMark} — ${toFa(voters.length)} رأی (${toFa(pct)}٪)`);
      });
      const text = lines.join('\n');
      navigator.clipboard?.writeText(text);
      if (typeof toast === 'function') toast('📋 خلاصه نتایج نظرسنجی کپی شد!');
      return text;
    },

    renderPollTabBody(s, c, va) {
      const fullTitle = formatFullClassTitleV1090(s, c);
      const pl = va.poll;
      const viewedPoll = this.getActiveViewedPoll(c);
      const isViewingPast = viewedPoll !== pl;
      const pollLink = this.buildShareLink(s, c, 'poll');
      const hasPollSched = !!(pl.startAt || pl.endAt);
      const pollSchedExpired = !!(pl.endAt && new Date(pl.endAt).getTime() <= Date.now());
      const pollHistList = (this._pollHistoryIndexByClass[va.classCode] && this._pollHistoryIndexByClass[va.classCode].length)
        ? this._pollHistoryIndexByClass[va.classCode]
        : [{ pollId: pl.pollId, dateIso: pl.dateIso || todayIsoStr(), question: pl.question || 'نظرسنجی فعلی', voteCount: (pl.votes || []).length, isOpen: !!pl.isOpen, isCurrent: true }];

      const optRowsHtml = (pl.options || []).map((opt, idx) => `
        <div style="display:flex;align-items:center;gap:6px;margin-bottom:6px">
          <span style="font-size:11.5px;font-weight:900;color:var(--primary);width:18px;text-align:center">${toFa(idx + 1)}</span>
          <input type="text" value="${esc(opt.text || '')}" placeholder="گزینه ${toFa(idx + 1)}..." onchange="V1050VirtualAttendance.updatePollOptionText(${idx}, this.value)" style="flex:1;min-width:0">
          ${pl.isQuiz ? `<button type="button" class="btn btn-sm ${pl.correctOptionId === opt.id ? 'green' : 'soft'}" title="گزینه صحیح" onclick="V1050VirtualAttendance.updatePollField('correctOptionId','${esc(opt.id)}')">${pl.correctOptionId === opt.id ? '✅ صحیح' : 'صحیح؟'}</button>` : ''}
          ${(pl.options || []).length > 2 ? `<button type="button" class="btn danger btn-sm" style="padding:5px 8px" onclick="V1050VirtualAttendance.removePollOption(${idx})">✕</button>` : ''}
        </div>
      `).join('');

      const votes = Array.isArray(viewedPoll.votes) ? viewedPoll.votes : [];
      const totalVoters = votes.length;
      const viewedOpts = (Array.isArray(viewedPoll.options) && viewedPoll.options.length)
        ? viewedPoll.options.filter(o => o && String(o.text || '').trim())
        : [];
      const resultBarsHtml = viewedOpts.map((opt) => {
        const optVoters = votes.filter(v => Array.isArray(v.selected_options) && v.selected_options.includes(opt.id));
        const pct = totalVoters > 0 ? Math.round((optVoters.length / totalVoters) * 100) : 0;
        const isCorrect = viewedPoll.isQuiz && viewedPoll.correctOptionId === opt.id;
        const barColor = isCorrect ? '#16A34A' : '#EA580C';
        const voterNames = !viewedPoll.isAnonymous ? optVoters.map(v => esc(v.student_name || 'ناشناس')).filter(Boolean) : [];
        return `
          <div style="border:1px solid ${isCorrect ? '#86EFAC' : 'var(--border)'};border-radius:11px;padding:8px 10px;margin-bottom:7px;background:var(--card)">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:12px;font-weight:800;margin-bottom:5px">
              <span>${isCorrect ? '✅ ' : ''}${esc(opt.text)}</span>
              <span style="color:${barColor};white-space:nowrap">${toFa(pct)}٪ (${toFa(optVoters.length)})</span>
            </div>
            <div style="height:8px;border-radius:999px;background:var(--panel);overflow:hidden">
              <div style="height:100%;width:${pct}%;background:${barColor};border-radius:999px;transition:width 0.3s ease"></div>
            </div>
            ${voterNames.length ? `<details style="margin-top:5px"><summary style="cursor:pointer;font-size:10.5px;font-weight:700;color:var(--muted)">👥 مشاهده رأی‌دهندگان (${toFa(voterNames.length)} نفر)</summary><div style="margin-top:4px;font-size:11px;line-height:1.7;color:var(--text)">${voterNames.join('، ')}</div></details>` : ''}
          </div>
        `;
      }).join('') || '<div style="text-align:center;padding:12px;font-size:11.5px;color:var(--muted)">ابتدا گزینه‌های نظرسنجی را وارد کنید.</div>';

      return `
        <div class="v1050-box">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:6px">
            <b style="font-size:12px;color:var(--primary)">🗳️ لینک ثابت نظرسنجی (${esc(fullTitle)})</b>
            ${(() => { const st = getSectionLiveStatusV13103(pl.isOpen, pl.startAt); return `<button type="button" class="btn btn-sm ${st.cls}" onclick="V1050VirtualAttendance.togglePollOpen()">${st.label}</button>`; })()}
          </div>
          <div class="v1050-link-pill"><span>${esc(pollLink)}</span></div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="btn primary btn-sm" style="flex:1" onclick="V1050VirtualAttendance.copyLink('poll')">📋 کپی لینک نظرسنجی</button>
            <button type="button" class="btn gray btn-sm" onclick="V1050VirtualAttendance.openSectionPreview('poll')">👁️ پیش‌نمایش</button>
            <button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.publishPollToSupabase(V1050VirtualAttendance.getContext().s, V1050VirtualAttendance.getContext().c, false)">☁️ انتشار</button>
          </div>
          <details data-v1050-drawer="poll-sched" ontoggle="V1050VirtualAttendance._rememberDrawer(this)" style="margin-top:8px;padding-top:7px;border-top:1px dashed var(--border)" ${(hasPollSched && (!pollSchedExpired || pl.isOpen)) ? 'open' : ''}>
            <summary style="cursor:pointer;font-size:11px;font-weight:800;color:var(--primary)">
              ⏰ زمان‌بندی تاریخ و ساعت نظرسنجی ${hasPollSched ? `(${fmtJalaliDT(pl.startAt) || 'از الان'} تا ${fmtJalaliDT(pl.endAt) || 'آزاد'}${pollSchedExpired ? ' — منقضی‌شده' : ''})` : '(اختیاری)'}
            </summary>
            <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-top:7px">
              <button type="button" class="btn soft btn-sm" style="justify-content:center;padding:8px 6px" onclick="V1050VirtualAttendance.openWheelPicker('poll','start')">🟢 شروع: ${pl.startAt ? fmtJalaliDT(pl.startAt) : 'انتخاب با چرخ‌دنده'}</button>
              <button type="button" class="btn soft btn-sm" style="justify-content:center;padding:8px 6px" onclick="V1050VirtualAttendance.openWheelPicker('poll','end')">🔴 پایان: ${pl.endAt ? fmtJalaliDT(pl.endAt) : 'انتخاب با چرخ‌دنده'}</button>
            </div>
            ${hasPollSched ? `<button type="button" class="btn gray btn-sm" style="width:100%;margin-top:6px" onclick="V1050VirtualAttendance.clearSectionSchedule('poll')">🗑️ حذف زمان‌بندی نظرسنجی</button>` : ''}
          </details>
        </div>

        <div class="v1050-box">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:7px">
            <b style="font-size:12px;color:var(--primary)">✏️ طراحی نظرسنجی (سبک تلگرام)</b>
            <button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.startNewPoll()">🆕 نظرسنجی جدید</button>
          </div>
          <label style="font-size:11px;font-weight:800;display:block;margin-bottom:4px">سؤال نظرسنجی:</label>
          <input type="text" value="${esc(pl.question || '')}" placeholder="مثلاً: تاریخ آزمون میان‌ترم کدام روز باشد؟" onchange="V1050VirtualAttendance.updatePollField('question', this.value.trim())" style="margin-bottom:8px">
          <label style="font-size:11px;font-weight:800;display:block;margin-bottom:4px">گزینه‌ها (${toFa((pl.options || []).length)} از ۱۰):</label>
          ${optRowsHtml}
          ${(pl.options || []).length < 10 ? `<button type="button" class="btn soft btn-sm" style="width:100%;margin-bottom:8px" onclick="V1050VirtualAttendance.addPollOption()">➕ افزودن گزینه جدید</button>` : ''}
          ${pl.isQuiz ? `<div style="margin-bottom:8px"><label style="font-size:11px;font-weight:800;display:block;margin-bottom:4px">💡 توضیح پاسخ صحیح (اختیاری — پس از رأی نمایش داده می‌شود):</label><input type="text" value="${esc(pl.quizExplanation || '')}" placeholder="مثلاً: گزینه ۲ درست است چون..." onchange="V1050VirtualAttendance.updatePollField('quizExplanation', this.value.trim())"></div>` : ''}
          <details data-v1050-drawer="poll-settings" ontoggle="V1050VirtualAttendance._rememberDrawer(this)" class="dam-vc-more-box">
            <summary>⚙️ تنظیمات نظرسنجی (ناشناس، چندگزینه‌ای، آزمونک)</summary>
            <div style="display:flex;flex-direction:column;gap:6px;margin-top:8px">
              <label style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border-radius:10px;background:var(--panel);border:1px solid var(--border);cursor:pointer;font-size:11.5px;font-weight:800">
                <span>🕵️ نظرسنجی ناشناس (بدون نام دانش‌آموز)</span>
                <input type="checkbox" ${pl.isAnonymous ? 'checked' : ''} onchange="V1050VirtualAttendance.updatePollField('isAnonymous', this.checked)" style="width:18px;height:18px;accent-color:var(--primary)">
              </label>
              <label style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border-radius:10px;background:var(--panel);border:1px solid var(--border);cursor:pointer;font-size:11.5px;font-weight:800">
                <span>☑️ اجازه انتخاب چند گزینه هم‌زمان</span>
                <input type="checkbox" ${pl.allowMultiple ? 'checked' : ''} onchange="V1050VirtualAttendance.updatePollField('allowMultiple', this.checked)" style="width:18px;height:18px;accent-color:var(--primary)">
              </label>
              <label style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border-radius:10px;background:var(--panel);border:1px solid var(--border);cursor:pointer;font-size:11.5px;font-weight:800">
                <span>🧠 حالت آزمونک (Quiz — تعیین گزینه صحیح)</span>
                <input type="checkbox" ${pl.isQuiz ? 'checked' : ''} onchange="V1050VirtualAttendance.updatePollField('isQuiz', this.checked)" style="width:18px;height:18px;accent-color:var(--primary)">
              </label>
              <label style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border-radius:10px;background:var(--panel);border:1px solid var(--border);cursor:pointer;font-size:11.5px;font-weight:800">
                <span>📊 نمایش زنده نمودار درصدها به دانش‌آموز</span>
                <input type="checkbox" ${pl.showLiveResults !== false ? 'checked' : ''} onchange="V1050VirtualAttendance.updatePollField('showLiveResults', this.checked)" style="width:18px;height:18px;accent-color:var(--primary)">
              </label>
              ${!pl.isQuiz ? `
              <label style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border-radius:10px;background:var(--panel);border:1px solid var(--border);cursor:pointer;font-size:11.5px;font-weight:800">
                <span>🔄 اجازه تغییر رأی توسط دانش‌آموز</span>
                <input type="checkbox" ${pl.allowChangeVote !== false ? 'checked' : ''} onchange="V1050VirtualAttendance.updatePollField('allowChangeVote', this.checked)" style="width:18px;height:18px;accent-color:var(--primary)">
              </label>` : ''}
            </div>
          </details>
        </div>

        <div class="v1050-box">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:8px">
            <div style="display:flex;align-items:center;gap:6px">
              <b style="font-size:12px;color:var(--primary)">📊 نتایج زنده نظرسنجی</b>
              <span class="chip" style="font-size:10.5px;font-weight:900">${toFa(totalVoters)} رأی</span>
            </div>
            <div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap">
              <select style="width:auto;max-width:200px;padding:4px 7px;font-size:11px" onchange="V1050VirtualAttendance.changePollHistory(this.value)">
                ${pollHistList.map(hp => {
                  const lbl = `${hp.isOpen ? '🟢 ' : ''}📅 ${fmtJalali(hp.dateIso)} — ${String(hp.question || 'نظرسنجی').slice(0, 16)}${hp.isCurrent ? ' (فعلی)' : ''}`;
                  return `<option value="${esc(hp.pollId)}" ${hp.pollId === viewedPoll.pollId ? 'selected' : ''}>${esc(lbl)}</option>`;
                }).join('')}
              </select>
              <button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.fetchPollVotesFromSupabase(V1050VirtualAttendance.getContext().c, false).then(()=>V1050VirtualAttendance._renderIfOpen(true))">🔄 بروزرسانی</button>
            </div>
          </div>
          ${isViewingPast ? `<div style="margin-bottom:7px;padding:6px 9px;border-radius:9px;background:#FFF7ED;border:1px solid #FDBA74;font-size:11px;font-weight:800;color:#9A3412;display:flex;justify-content:space-between;align-items:center;gap:6px"><span>🕰️ تاریخچه نظرسنجی ${esc(fmtJalali(viewedPoll.dateIso))}</span><button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.changePollHistory('${esc(pl.pollId)}')">بازگشت به فعلی</button></div>` : ''}
          ${resultBarsHtml}
          <button type="button" class="btn primary btn-sm" style="width:100%;margin-top:4px" onclick="V1050VirtualAttendance.copyPollReport()">📋 کپی خلاصه نتایج برای ارسال در گروه</button>
        </div>
      `;
    },

    _drawerState: {},
    _rememberDrawer(el) {
      if (!el || typeof el.getAttribute !== 'function') return;
      const k = el.getAttribute('data-v1050-drawer');
      if (k) {
        if (!this._drawerState) this._drawerState = {};
        this._drawerState[k] = Boolean(el.open);
      }
    },

    renderModal(preserveScroll = true) {
      this._clearWheelTimers();
      this._wheelOpen = false;
      const { s, c } = this.getContext();
      if (!s || !c) return;
      const sheetEl = document.getElementById('sheet');
      const prevScrollTop = (preserveScroll && sheetEl) ? sheetEl.scrollTop : 0;
      const prevInnerScrolls = {};
      if (preserveScroll && sheetEl) {
        sheetEl.querySelectorAll('[data-v1389-scroll]').forEach(el => {
          const sk = el.getAttribute('data-v1389-scroll');
          if (sk) prevInnerScrolls[sk] = el.scrollTop || 0;
        });
      }
      if (sheetEl) {
        if (!this._drawerState) this._drawerState = {};
        sheetEl.querySelectorAll('details[data-v1050-drawer]').forEach(d => {
          const k = d.getAttribute('data-v1050-drawer');
          if (k) this._drawerState[k] = Boolean(d.open);
        });
      }

      const va = ensureClassVirtualAtt(c);
      const fullTitle = formatFullClassTitleV1090(s, c);
      const hdr = typeof formHeader === 'function'
        ? formHeader(`📡 ${fullTitle}`)
        : `<h3>📡 ${esc(fullTitle)}</h3>`;

      const tabsHtml = `<div data-v13102-vc-modal="1"></div>` + `
        <div style="font-size:11px;color:var(--muted);margin:-4px 0 8px;text-align:center">🏫 ${esc(s.name)} · هر بخش لینک ثابت و کلید باز/بسته مستقل خودش را دارد</div>
        <div class="v13108-vc-tabs-grid">
          <button type="button" class="btn btn-sm v13108-vc-tab-btn ${this.activeTab === 'attendance' ? 'primary' : 'soft'}" onclick="V1050VirtualAttendance.switchTab('attendance')"><span class="dam-3d-orb orb-xs orb-emerald"><span>✋</span></span><span>حضور ${getSectionLiveStatusV13103(va.attIsOpen, va.attSchedule?.startAt).icon}</span></button>
          <button type="button" class="btn btn-sm v13108-vc-tab-btn ${this.activeTab === 'homework' ? 'primary' : 'soft'}" onclick="V1050VirtualAttendance.switchTab('homework')"><span class="dam-3d-orb orb-xs orb-blue"><span>📸</span></span><span>تکلیف ${getSectionLiveStatusV13103(va.hwIsOpen, va.hwSchedule?.startAt).icon}</span></button>
          <button type="button" class="btn btn-sm v13108-vc-tab-btn ${this.activeTab === 'exam' ? 'primary' : 'soft'}" onclick="V1050VirtualAttendance.switchTab('exam')"><span class="dam-3d-orb orb-xs"><span>📝</span></span><span>آزمون ${getSectionLiveStatusV13103(va.onlineExam?.isOpen, va.onlineExam?.startAt).icon}</span></button>
          <button type="button" class="btn btn-sm v13108-vc-tab-btn ${this.activeTab === 'register' ? 'primary' : 'soft'}" onclick="V1050VirtualAttendance.switchTab('register')"><span class="dam-3d-orb orb-xs orb-rose"><span>🎓</span></span><span>ثبت‌نام ${va.regIsOpen ? '🟢' : '🔴'}</span></button>
          <button type="button" class="btn btn-sm v13108-vc-tab-btn ${this.activeTab === 'report' ? 'primary' : 'soft'}" onclick="V1050VirtualAttendance.switchTab('report')"><span class="dam-3d-orb orb-xs orb-purple"><span>📊</span></span><span>کارنامه ${va.repIsOpen ? '🟢' : '🔴'}</span></button>
          <button type="button" class="btn btn-sm v13108-vc-tab-btn ${this.activeTab === 'poll' ? 'primary' : 'soft'}" onclick="V1050VirtualAttendance.switchTab('poll')"><span class="dam-3d-orb orb-xs orb-blue"><span>🗳️</span></span><span>نظرسنجی ${getSectionLiveStatusV13103(va.poll?.isOpen, va.poll?.startAt).icon}</span></button>
        </div>
      `;

      let tabBodyHtml = '';

      if (this.activeTab === 'attendance') {
        const attLink = this.buildShareLink(s, c, 'att');
        const srvDates = Array.isArray(this._serverAttDatesByClass[va.classCode]) ? this._serverAttDatesByClass[va.classCode] : [];
        const allDates = Array.from(new Set([
          todayIsoStr(),
          this.selectedDate || todayIsoStr(),
          ...Object.keys(va.logs || {}),
          ...Object.keys(c.attendance || {}),
          ...srvDates
        ].filter(d => /^\d{4}-\d{2}-\d{2}$/.test(String(d))))).sort().reverse();
        const isDateUnrecorded = (d) => {
          const dayAttObj = c.attendance?.[d] || {};
          const dayAttCount = Object.keys(dayAttObj).length;
          const localLogs = Array.isArray(va.logs?.[d]) ? va.logs[d] : [];
          if (localLogs.length > 0 && dayAttCount < (c.students || []).length) return true;
          if (srvDates.includes(d) && dayAttCount === 0) return true;
          return false;
        };
        const presentList = [], activeNoAttList = [], absentList = [];
        const orderedAllStudents = sortStudentsFaLastFirst(c.students || []);
        orderedAllStudents.forEach(st => {
          const sig = this.getStudentActivitySignals(c, st, this.selectedDate);
          const attRec = c.attendance?.[this.selectedDate]?.[st.id];
          const nm = formatLastFirstNameV1090(st);
          if (sig.hasAttendance) {
            const stStatus = (sig.attHit?.status === 'late' || attRec?.status === 'late') ? 'late' : 'present';
            const stTime = sig.attHit?.checkedTime || attRec?.virtualTime || '';
            presentList.push({ studentId: st.id, name: nm, time: stTime, status: stStatus, hasHw: sig.hasHw, hasExam: sig.hasExam });
          } else if (sig.hasHw || sig.hasExam) {
            activeNoAttList.push({ studentId: st.id, name: nm, hasHw: sig.hasHw, hasExam: sig.hasExam });
            absentList.push({ studentId: st.id, name: nm });
          } else {
            absentList.push({ studentId: st.id, name: nm });
          }
        });
        const makeActBadges = (it) => [
          it.hasHw ? '<span style="display:inline-block;margin-right:4px;padding:1px 5px;border-radius:999px;font-size:9.5px;font-weight:800;background:#DBEAFE;color:#1D4ED8">📸 تکلیف</span>' : '',
          it.hasExam ? '<span style="display:inline-block;margin-right:4px;padding:1px 5px;border-radius:999px;font-size:9.5px;font-weight:800;background:#FEF3C7;color:#B45309">📝 آزمون</span>' : ''
        ].join('');
        const presentRows = presentList.map((item, idx) => `
          <tr>
            <td style="text-align:center;width:32px;font-weight:900">${toFa(idx + 1)}</td>
            <td style="font-weight:800">${esc(item.name)}${makeActBadges(item)}</td>
            <td style="text-align:center"><button type="button" title="لمس برای تغییر وضعیت (حاضر / تأخیر / غایب)" onclick="V1050VirtualAttendance.toggleVirtualAttStudentStatus('${esc(item.studentId)}')" style="background:none;border:none;padding:2px 4px;cursor:pointer" class="${item.status === 'late' ? 'v1050-time-late' : 'v1050-time-ok'}">${item.status === 'late' ? '🟡 تأخیر' : '🟢 حضور'} ${toFa(item.time || '—')}</button></td>
          </tr>
        `);
        const activeNoAttRows = activeNoAttList.map((item, idx) => `
          <tr style="background:#FFFBEB">
            <td style="text-align:center;width:32px;font-weight:900;color:#B45309">${toFa(presentList.length + idx + 1)}</td>
            <td style="font-weight:800">${esc(item.name)}${makeActBadges(item)}</td>
            <td style="text-align:center"><button type="button" title="لمس برای ثبت حضور" onclick="V1050VirtualAttendance.toggleVirtualAttStudentStatus('${esc(item.studentId)}','present')" style="background:none;border:none;padding:2px 4px;cursor:pointer" class="v1050-time-late">⚠️ بدون حاضری</button></td>
          </tr>
        `);
        const rowsHtml = [...presentRows, ...activeNoAttRows].join('') || '<tr><td colspan="3" style="text-align:center;padding:16px;color:var(--muted)">هنوز حضوری برای این تاریخ ثبت نشده است.</td></tr>';
        const manualEditRowsHtml = orderedAllStudents.map((st, idx) => {
          const sig = this.getStudentActivitySignals(c, st, this.selectedDate);
          const attRec = c.attendance?.[this.selectedDate]?.[st.id];
          const curSt = sig.hasAttendance ? ((sig.attHit?.status === 'late' || attRec?.status === 'late') ? 'late' : 'present') : 'absent';
          const nm = formatLastFirstNameV1090(st);
          return `<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:5px 6px;border-bottom:1px solid var(--border);font-size:11.5px"><span style="font-weight:800;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${toFa(idx + 1)}. ${esc(nm)}</span><div style="display:flex;gap:3px;flex-shrink:0"><button type="button" class="btn btn-sm ${curSt==='present'?'green':'soft'}" style="padding:2px 7px;font-size:10.5px" onclick="V1050VirtualAttendance.toggleVirtualAttStudentStatus('${esc(st.id)}','present')">حاضر</button><button type="button" class="btn btn-sm ${curSt==='late'?'primary':'soft'}" style="padding:2px 7px;font-size:10.5px" onclick="V1050VirtualAttendance.toggleVirtualAttStudentStatus('${esc(st.id)}','late')">تأخیر</button><button type="button" class="btn btn-sm ${curSt==='absent'?'danger':'soft'}" style="padding:2px 7px;font-size:10.5px" onclick="V1050VirtualAttendance.toggleVirtualAttStudentStatus('${esc(st.id)}','absent')">غایب</button></div></div>`;
        }).join('');

        const hasAttSched = !!(va.attSchedule?.startAt || va.attSchedule?.endAt);
        const attSchedExpired = !!(va.attSchedule?.endAt && new Date(va.attSchedule.endAt).getTime() <= Date.now());
        tabBodyHtml = `
          <div class="v1050-box">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:6px">
              <b style="font-size:12px;color:var(--primary)">✋ لینک ثابت حضور و غیاب (${esc(fullTitle)})</b>
              ${(() => { const st = getSectionLiveStatusV13103(va.attIsOpen, va.attSchedule?.startAt); return `<button type="button" class="btn btn-sm ${st.cls}" onclick="V1050VirtualAttendance.toggleSectionOpen('att')">${st.label}</button>`; })()}
            </div>
            <div class="v1050-link-pill"><span>${esc(attLink)}</span></div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <button type="button" class="btn primary btn-sm" style="flex:1" onclick="V1050VirtualAttendance.copyLink('att')">📋 کپی لینک حضور و غیاب</button>
              <button type="button" class="btn gray btn-sm" onclick="V1050VirtualAttendance.openSectionPreview('att')">👁️ پیش‌نمایش</button>
            </div>
            <details data-v1050-drawer="att-sched" ontoggle="V1050VirtualAttendance._rememberDrawer(this)" style="margin-top:8px;padding-top:7px;border-top:1px dashed var(--border)" ${(hasAttSched && (!attSchedExpired || va.attIsOpen)) ? 'open' : ''}>
              <summary style="cursor:pointer;font-size:11px;font-weight:800;color:var(--primary)">
                ⏰ زمان‌بندی تاریخ و ساعت حضور و غیاب ${hasAttSched ? `(${fmtJalaliDT(va.attSchedule.startAt) || 'از الان'} تا ${fmtJalaliDT(va.attSchedule.endAt) || 'آزاد'}${attSchedExpired ? ' — منقضی‌شده' : ''})` : '(اختیاری)'}
              </summary>
              <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-top:7px">
                <button type="button" class="btn soft btn-sm" style="justify-content:center;padding:8px 6px" onclick="V1050VirtualAttendance.openWheelPicker('att','start')">
                  🟢 شروع: ${va.attSchedule?.startAt ? fmtJalaliDT(va.attSchedule.startAt) : 'انتخاب با چرخ‌دنده'}
                </button>
                <button type="button" class="btn soft btn-sm" style="justify-content:center;padding:8px 6px" onclick="V1050VirtualAttendance.openWheelPicker('att','end')">
                  🔴 پایان: ${va.attSchedule?.endAt ? fmtJalaliDT(va.attSchedule.endAt) : 'انتخاب با چرخ‌دنده'}
                </button>
              </div>
              ${hasAttSched ? `<button type="button" class="btn gray btn-sm" style="width:100%;margin-top:6px" onclick="V1050VirtualAttendance.clearSectionSchedule('att')">🗑️ حذف زمان‌بندی حضور</button>` : ''}
            </details>
          </div>

          <div class="v1050-box">
            <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;margin-bottom:9px">
              <div>
                <label style="font-size:10.5px;font-weight:800">محدودیت ثبت:</label>
                <select onchange="V1050VirtualAttendance.updatePolicy('oncePerDay', this.value === '1')">
                  <option value="1" ${va.oncePerDay ? 'selected' : ''}>هر کاربر یکبار (در روز)</option>
                  <option value="0" ${!va.oncePerDay ? 'selected' : ''}>بدون محدودیت</option>
                </select>
              </div>
              <div>
                <label style="font-size:10.5px;font-weight:800">تشخیص خودکار تأخیر:</label>
                <select onchange="V1050VirtualAttendance.updatePolicy('lateAfterMin', Number(this.value))">
                  <option value="0" ${!va.lateAfterMin ? 'selected' : ''}>خاموش</option>
                  <option value="5" ${va.lateAfterMin === 5 ? 'selected' : ''}>بعد از ۵ دقیقه</option>
                  <option value="10" ${va.lateAfterMin === 10 ? 'selected' : ''}>بعد از ۱۰ دقیقه</option>
                  <option value="15" ${va.lateAfterMin === 15 ? 'selected' : ''}>بعد از ۱۵ دقیقه</option>
                </select>
              </div>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:6px">
              <div style="display:flex;align-items:center;gap:6px">
                <b style="font-size:12px;color:var(--primary)">📋 حاضران (فامیل + نام)</b>
                <span class="chip" style="font-size:10.5px;font-weight:900">${toFa(presentList.length)} حاضر | ${toFa(absentList.length)} غایب</span>
              </div>
              <div style="display:flex;gap:5px;align-items:center">
                <select style="width:auto;padding:4px 7px;font-size:11px" onchange="V1050VirtualAttendance.changeDate(this.value)">
                  ${allDates.map(d => `<option value="${d}" ${d === this.selectedDate ? 'selected' : ''}>${isDateUnrecorded(d) ? '🟠 ' : ''}📅 ${fmtJalali(d)}</option>`).join('')}
                </select>
                <button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.refreshLive()">🔄 بروزرسانی</button>
              </div>
            </div>
            <div style="max-height:210px;overflow-y:auto">
              <table class="v1050-table">
                <thead><tr><th style="text-align:center">#</th><th>نام خانوادگی و نام</th><th style="text-align:center">${esc(fmtJalali(this.selectedDate))}</th></tr></thead>
                <tbody>${rowsHtml}</tbody>
              </table>
            </div>
            <details data-v1050-drawer="att-manual-edit" ontoggle="V1050VirtualAttendance._rememberDrawer(this)" style="margin-top:8px;padding:7px 9px;border:1px dashed var(--border);border-radius:10px;background:var(--panel)">
              <summary style="cursor:pointer;font-size:11px;font-weight:800;color:var(--primary)">✏️ ویرایش دستی حضور/غیاب کل کلاس برای ${esc(fmtJalali(this.selectedDate))}</summary>
              <div style="max-height:200px;overflow-y:auto;margin-top:6px">${manualEditRowsHtml}</div>
            </details>
            <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-top:9px">
              <button type="button" class="btn primary btn-sm" style="grid-column:1/-1" onclick="V1050VirtualAttendance.applyToClass(true)">✅ ثبت نهایی حضور و غایبین تاریخ ${esc(fmtJalali(this.selectedDate))}</button>
              <button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.copyPresentReport()">📋 کپی حاضران (با جزئیات)</button>
              <button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.copyReport()">📋 کپی غایبین</button>
              <button type="button" class="btn gray btn-sm" style="grid-column:1/-1" onclick="V1050VirtualAttendance.openPasteReceipts()">📥 ثبت از رسیدهای چت</button>
            </div>
          </div>
        `;
      } else if (this.activeTab === 'homework') {
        const hwLink = this.buildShareLink(s, c, 'hw');
        const hwMeta = this.getActiveViewedHwMeta(c);
        const hwHistList = (this._hwHistoryIndexByClass[va.classCode] && this._hwHistoryIndexByClass[va.classCode].length)
          ? this._hwHistoryIndexByClass[va.classCode]
          : [{ hwId: hwMeta.hwId, dateISO: hwMeta.dateISO, title: hwMeta.title, pendingCount: 0, isCurrent: true }];
        const subs = [...this.getLiveHwSubs(c)].sort((a, b) => String(a.student_name || '').localeCompare(String(b.student_name || ''), 'fa'));
        const dupHashes = detectDuplicatePhotoOwnersV1060(subs);
        const approvedCount = subs.filter(x => x.status === 'approved').length;
        const firstExp = subs.find(x => x.expires_at)?.expires_at || '';
        const hasHwSched = !!(va.hwSchedule?.startAt || va.hwSchedule?.endAt);
        const hwSchedExpired = !!(va.hwSchedule?.endAt && new Date(va.hwSchedule.endAt).getTime() <= Date.now());
        const pracOn = typeof window.isClassSectionEnabled === 'function' ? window.isClassSectionEnabled(c, 'practical', false) : false;

        const hwLimit = Math.max(25, Number(this._hwRenderLimit) || 25);
        this._hwRenderSubsCache = subs;
        const visibleSubs = subs.slice(0, hwLimit);
        const hwRem = subs.length - visibleSubs.length;
        const subCardsHtml = visibleSubs.map((sub, idx) => {
          const photos = Array.isArray(sub.photos) ? sub.photos : [];
          const hasDup = (Array.isArray(sub.photo_hashes) ? sub.photo_hashes : []).some(h => dupHashes.has(h));
          const stBadge = sub.status === 'approved'
            ? '<span class="v1050-time-ok">✅ تأیید + بایگانی شد</span>'
            : sub.status === 'rejected'
              ? '<span style="background:#FEE2E2;color:#B91C1C;padding:2px 7px;border-radius:999px;font-size:10.5px;font-weight:800">❌ رد شده</span>'
              : '<span class="v1050-time-late">⏳ در انتظار تأیید</span>';
          const thumbs = photos.map((src, pi) => isAudioDataUrl(src) ? buildHwAudioPlayerHtmlV13103(src, sub.photo_hashes, pi, 240) : `<img src="${safeImgSrc(src)}" loading="lazy" decoding="async" onclick="V1050VirtualAttendance.openPhotoLightbox('${esc(sub.id)}', ${pi})" style="width:54px;height:54px;object-fit:cover;border-radius:8px;border:1.5px solid var(--border);cursor:pointer">`).join('');
          return `
            <div data-hw-card-id="${esc(sub.id)}" style="border:1px solid var(--border);border-radius:11px;padding:8px 10px;margin-bottom:7px;background:var(--card)">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
                <b style="font-size:12.5px">${toFa(idx + 1)}. ${esc(sub.student_name)} <span style="font-size:10.5px;color:var(--muted);font-weight:600">(${toFa(sub.submitted_time || '—')})</span></b>
                <span data-hw-badge>${stBadge}</span>
              </div>
              ${hasDup ? '<div style="margin-top:4px;font-size:11px;font-weight:900;color:#DC2626">⚠️ هشدار: یکی از عکس‌ها مشابه عکس دانش‌آموز دیگری است!</div>' : ''}
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;align-items:center">
                ${thumbs || '<span style="font-size:11px;color:var(--muted)">عکسی ثبت نشده</span>'}
                <div data-hw-actions style="margin-right:auto;display:flex;gap:4px">
                  ${sub.status !== 'approved' ? `<button type="button" class="btn green btn-sm" onclick="V1050VirtualAttendance.setSubmissionStatus('${esc(sub.id)}','approved')">✅ تأیید</button>` : ''}
                  ${sub.status !== 'rejected' ? `<button type="button" class="btn danger btn-sm" onclick="V1050VirtualAttendance.setSubmissionStatus('${esc(sub.id)}','rejected')">❌ رد</button>` : ''}
                </div>
              </div>
            </div>
          `;
        }).join('') || '<div style="text-align:center;padding:16px;color:var(--muted);font-size:12px">هنوز تکلیفی برای این عنوان ارسال نشده است.</div>';

        tabBodyHtml = `
          <div class="v1050-box">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:6px">
              <b style="font-size:12px;color:var(--primary)">📸 لینک ثابت تکالیف (${esc(fullTitle)})</b>
              ${(() => { const st = getSectionLiveStatusV13103(va.hwIsOpen, va.hwSchedule?.startAt); return `<button type="button" class="btn btn-sm ${st.cls}" onclick="V1050VirtualAttendance.toggleSectionOpen('hw')">${st.label}</button>`; })()}
            </div>
            <div class="v1050-link-pill"><span>${esc(hwLink)}</span></div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <button type="button" class="btn primary btn-sm" style="flex:1" onclick="V1050VirtualAttendance.copyLink('hw')">📋 کپی لینک ارسال تکلیف</button>
              <button type="button" class="btn gray btn-sm" onclick="V1050VirtualAttendance.openSectionPreview('hw')">👁️ پیش‌نمایش</button>
              <button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.openLocalHwArchive()">🗄️ بایگانی گوشی</button>
            </div>
            <details data-v1050-drawer="hw-sched" ontoggle="V1050VirtualAttendance._rememberDrawer(this)" style="margin-top:8px;padding-top:7px;border-top:1px dashed var(--border)" ${(hasHwSched && (!hwSchedExpired || va.hwIsOpen)) ? 'open' : ''}>
              <summary style="cursor:pointer;font-size:11px;font-weight:800;color:var(--primary)">
                ⏰ زمان‌بندی تاریخ و ساعت تکلیف ${hasHwSched ? `(${fmtJalaliDT(va.hwSchedule.startAt) || 'از الان'} تا ${fmtJalaliDT(va.hwSchedule.endAt) || 'آزاد'}${hwSchedExpired ? ' — منقضی‌شده' : ''})` : '(اختیاری)'}
              </summary>
              <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-top:7px">
                <button type="button" class="btn soft btn-sm" style="justify-content:center;padding:8px 6px" onclick="V1050VirtualAttendance.openWheelPicker('hw','start')">
                  🟢 شروع: ${va.hwSchedule?.startAt ? fmtJalaliDT(va.hwSchedule.startAt) : 'انتخاب با چرخ‌دنده'}
                </button>
                <button type="button" class="btn soft btn-sm" style="justify-content:center;padding:8px 6px" onclick="V1050VirtualAttendance.openWheelPicker('hw','end')">
                  🔴 پایان: ${va.hwSchedule?.endAt ? fmtJalaliDT(va.hwSchedule.endAt) : 'انتخاب با چرخ‌دنده'}
                </button>
              </div>
              ${hasHwSched ? `<button type="button" class="btn gray btn-sm" style="width:100%;margin-top:6px" onclick="V1050VirtualAttendance.clearSectionSchedule('hw')">🗑️ حذف زمان‌بندی تکلیف</button>` : ''}
            </details>
          </div>

          <div class="v1050-box" style="background:#FFFBEB;border-color:#FDE68A;color:#92400E;font-size:11px;line-height:1.65">
            <b>🗄️ بایگانی امن:</b> پس از تأیید، عکس‌ها در <b>بایگانی گوشی شما</b> ذخیره می‌شوند (تا هر وقت خواستید حذف کنید) و <b>۲۴ ساعت بعد</b> خودکار از سرور پاک می‌شوند.
            ${firstExp ? `<div style="margin-top:3px;font-weight:900">🕒 پاک‌سازی خودکار سرور: ${formatRemaining24h(firstExp)} دیگر</div>` : ''}
          </div>

          <div class="v1050-box">
            <div style="display:grid;gap:7px">
              <div><label style="font-size:11px;font-weight:800">عنوان تکلیف:</label><input id="v1060HwTitleInp" type="text" value="${esc(va.hw.title || '')}" placeholder="مثلاً: تمرین درس ۴" onchange="V1050VirtualAttendance.updateHwField('title', this.value.trim())"></div>
              <div style="display:grid;grid-template-columns:${va.hw.allowMode === 'photo' ? 'minmax(0,1fr)' : 'minmax(0,1.35fr) minmax(0,1fr)'};gap:7px">
                <div style="min-width:0">
                  <label style="font-size:10.5px;font-weight:800">نوع پاسخ دانش‌آموز:</label>
                  <select id="v1060HwModeSel" onchange="V1050VirtualAttendance.updateHwField('allowMode', this.value)">
                    <option value="photo" ${va.hw.allowMode === 'photo' ? 'selected' : ''}>📸 فقط عکس تکلیف</option>
                    <option value="voice" ${va.hw.allowMode === 'voice' ? 'selected' : ''}>🎙️ فقط ویس (ضبط زنده)</option>
                    <option value="both" ${va.hw.allowMode === 'both' ? 'selected' : ''}>📸🎙️ عکس + ویس ضبط زنده</option>
                  </select>
                </div>
                ${va.hw.allowMode !== 'photo' ? `
                <div style="min-width:0">
                  <label style="font-size:10.5px;font-weight:800">سقف زمان ویس:</label>
                  <select id="v1060HwVoiceMaxSel" onchange="V1050VirtualAttendance.updateHwField('voiceMaxMin', Number(this.value))">
                    ${[1, 2, 3, 5, 10].map(m => `<option value="${m}" ${(va.hw.voiceMaxMin || 10) === m ? 'selected' : ''}>تا ${toFa(m)} دقیقه</option>`).join('')}
                  </select>
                </div>` : ''}
              </div>
              <div style="display:grid;grid-template-columns:${va.hw.allowMode === 'voice' ? 'minmax(0,1fr)' : 'repeat(2,minmax(0,1fr))'};gap:7px">
                ${va.hw.allowMode !== 'voice' ? `
                <div style="min-width:0">
                  <label style="font-size:10.5px;font-weight:800">حداکثر عکس:</label>
                  <select id="v1060HwMaxSel" onchange="V1050VirtualAttendance.updateHwField('maxPhotos', Number(this.value))">
                    ${(() => { const _curMax = (va.hw.maxPhotos === undefined || va.hw.maxPhotos === null) ? 0 : Number(va.hw.maxPhotos); return `<option value="0" ${_curMax === 0 ? 'selected' : ''}>♾️ نامحدود</option>` + [1,2,3,4,5,6,8,10,15,20,30].map(n => `<option value="${n}" ${_curMax === n ? 'selected' : ''}>${toFa(n)} صفحه</option>`).join(''); })()}
                  </select>
                </div>` : ''}
                <div style="min-width:0">
                  <label style="font-size:10.5px;font-weight:800">نحوه تأیید:</label>
                  <select id="v1060HwAutoSel" onchange="V1050VirtualAttendance.updateHwField('autoApprove', this.value === '1')">
                    <option value="0" ${!va.hw.autoApprove ? 'selected' : ''}>تأیید سریع معلم</option>
                    <option value="1" ${va.hw.autoApprove ? 'selected' : ''}>خودکار</option>
                  </select>
                </div>
              </div>
              <div id="v13110HwPositiveRewardBadge" style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border-radius:10px;background:#F0FDF4;border:1px solid #BBF7D0;font-size:11.5px;font-weight:800;color:#166534">
                <span>🎁 پاداش تأیید تکلیف مجازی:</span>
                <span>➕ مثبت (📡 تکلیف مجازی)</span>
              </div>
              <details class="dam-vc-more-box">
                <summary>⚙️ تنظیمات بیشتر تکلیف مجازی</summary>
                <div style="display:flex;flex-direction:column;gap:6px;margin-top:8px">
                  <label style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border-radius:10px;background:var(--panel);border:1px solid var(--border);cursor:pointer;font-size:11.5px;font-weight:800">
                    <span>✅ فقط اسامی حاضرین امروز در لیست تکلیف نمایش داده شوند</span>
                    <input type="checkbox" ${va.hw.presentOnly ? 'checked' : ''} onchange="V1050VirtualAttendance.updateHwField('presentOnly', this.checked)" style="width:18px;height:18px;accent-color:var(--primary)">
                  </label>
                  <label style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border-radius:10px;background:var(--panel);border:1px solid var(--border);cursor:pointer;font-size:11.5px;font-weight:800">
                    <span>📡 احتساب مثبت‌های مجازی در نمره نهایی کلاس</span>
                    <input type="checkbox" ${c.includeVirtualInGrade !== false ? 'checked' : ''} onchange="V1050VirtualAttendance.toggleIncludeVirtualInGrade(this.checked)" style="width:18px;height:18px;accent-color:var(--primary)">
                  </label>
                </div>
              </details>
              ${va.hw.rewardType === 'practical' ? `<div style="font-size:11px;font-weight:900;color:#15803D;background:#DCFCE7;padding:5px 9px;border-radius:8px">🟢 بخش «کار عملی» برای ${esc(fullTitle)} فعال است ${pracOn ? '✅' : ''}</div>` : ''}
              <button type="button" class="btn green btn-sm" onclick="V1050VirtualAttendance.startNewHomework()">🚀 شروع تکلیف جدید و باز کردن لینک</button>
            </div>
          </div>

          <div class="v1050-box">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:8px">
              <div style="display:flex;align-items:center;gap:6px">
                <b style="font-size:12px;color:var(--primary)">📸 تکالیف ارسال‌شده</b>
                <span id="v1389HwStatsChip" class="chip" style="font-size:10.5px;font-weight:900">${toFa(subs.length)} ارسال | ${toFa(approvedCount)} تأیید</span>
              </div>
              <div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap">
                <select style="width:auto;max-width:205px;padding:4px 7px;font-size:11px" onchange="V1050VirtualAttendance.changeHwHistory(this.value)">
                  ${hwHistList.map(h => {
                    const hasPend = Number(h.pendingCount || 0) > 0;
                    const lbl = `${hasPend ? '🟠 ' : ''}📅 ${fmtJalali(h.dateISO)} — ${String(h.title || 'تکلیف').slice(0, 16)}${h.isCurrent ? ' (فعلی)' : ''}`;
                    return `<option value="${esc(h.hwId)}" ${h.hwId === hwMeta.hwId ? 'selected' : ''}>${esc(lbl)}</option>`;
                  }).join('')}
                </select>
                <button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.refreshHomework()">🔄 دریافت تکالیف</button>
              </div>
            </div>
            ${!hwMeta.isCurrent ? `<div style="margin-bottom:7px;padding:6px 9px;border-radius:9px;background:#FFF7ED;border:1px solid #FDBA74;font-size:11px;font-weight:800;color:#9A3412;display:flex;justify-content:space-between;align-items:center;gap:6px"><span>🕰️ تکلیف تاریخ ${esc(fmtJalali(hwMeta.dateISO))} — ${esc(hwMeta.title)}</span><button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.changeHwHistory('${esc(va.hw.currentId)}')">بازگشت به فعلی</button></div>` : ''}
            <div id="v1391HwScrollBox" data-v1389-scroll="hw" style="max-height:260px;overflow-y:auto;-webkit-overflow-scrolling:touch">${subCardsHtml}${hwRem > 0 ? `<button id="v1391HwMoreBtn" type="button" class="btn soft btn-sm" style="width:100%;margin-top:4px" onclick="V1050VirtualAttendance.loadMoreHwCards()">⬇️ نمایش ۲۵ تکلیف بعدی (${toFa(hwRem)} مورد باقی‌مانده)</button>` : ''}</div>
            <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-top:9px">
              <button type="button" class="btn primary btn-sm" style="grid-column:1/-1" onclick="V1050VirtualAttendance.approveAllHomework(false)">✅ تأیید همه و ذخیره در بایگانی</button>
              <button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.openMissingHwReport()">❌ گزارش ننوشته‌ها</button>
              <button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.copyHwReport()">📋 کپی ننوشته‌ها</button>
              <button id="v1389HwPurgeBtn" type="button" class="btn gray btn-sm" style="grid-column:1/-1;${approvedCount > 0 ? '' : 'display:none'}" onclick="V1050VirtualAttendance.purgeApprovedNow()">🗑️ پاک‌سازی سرور</button>
            </div>
          </div>
        `;
      } else if (this.activeTab === 'register') {
        const regLink = this.buildShareLink(s, c, 'reg');
        const allRegs = this.getLiveRegs(c);
        const regDatesMap = new Map();
        allRegs.forEach(r => {
          const dIso = this._extractLocalIsoDate(r.created_at) || todayIsoStr();
          const cur = regDatesMap.get(dIso) || { dateISO: dIso, pending: 0, total: 0 };
          cur.total++;
          if (r.status === 'pending') cur.pending++;
          regDatesMap.set(dIso, cur);
        });
        const regDatesList = Array.from(regDatesMap.values()).sort((a, b) => b.dateISO.localeCompare(a.dateISO));
        const activeRegDate = (this.selectedRegDate && this.selectedRegDate !== 'all' && regDatesMap.has(this.selectedRegDate)) ? this.selectedRegDate : 'all';
        const regs = activeRegDate === 'all' ? allRegs : allRegs.filter(r => (this._extractLocalIsoDate(r.created_at) || todayIsoStr()) === activeRegDate);
        const pendingCnt = regs.filter(x => x.status === 'pending').length;
        const approvedCnt = regs.filter(x => x.status === 'approved').length;
        const regCardsHtml = regs.map((reg, idx) => {
          const already = this.isAlreadyInClassV1070(c, reg.first_name, reg.last_name);
          const stBadge = reg.status === 'approved' ? '<span class="v1050-time-ok">✅ به کلاس اضافه شد</span>'
            : reg.status === 'rejected' ? '<span style="background:#FEE2E2;color:#B91C1C;padding:2px 7px;border-radius:999px;font-size:10.5px;font-weight:800">❌ رد شده</span>'
            : already ? '<span style="background:#FEF3C7;color:#B45309;padding:2px 7px;border-radius:999px;font-size:10.5px;font-weight:800">⚠️ قبلاً ثبت شده</span>'
            : '<span class="v1050-time-late">🆕 در انتظار تأیید</span>';
          return `
            <div data-reg-card-id="${esc(reg.id)}" style="border:1px solid var(--border);border-radius:11px;padding:9px 10px;margin-bottom:7px;background:var(--card)">
              <div style="display:flex;gap:9px;align-items:center">
                <div style="width:46px;height:46px;border-radius:11px;background:var(--panel);display:flex;align-items:center;justify-content:center;overflow:hidden;flex-shrink:0;font-size:20px">
                  ${safeImgSrc(reg.photo) ? `<img src="${safeImgSrc(reg.photo)}" loading="lazy" decoding="async" style="width:100%;height:100%;object-fit:cover">` : '👤'}
                </div>
                <div style="flex:1;min-width:0">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:5px;flex-wrap:wrap">
                    <b style="font-size:12.5px">${toFa(idx + 1)}. ${esc(reg.last_name)} ${esc(reg.first_name)}</b>
                    <span data-reg-badge>${stBadge}</span>
                  </div>
                  <div style="font-size:11px;color:var(--muted);margin-top:3px;line-height:1.6">
                    پدر: ${esc(reg.father_name || '—')} | 📱 ${toFa(reg.phone || '—')} | 🎂 ${toFa(reg.birth_date || '—')}
                  </div>
                  ${reg.medical_note ? `<div style="font-size:11px;color:#B91C1C;font-weight:800;margin-top:2px">🏥 ${esc(reg.medical_note)}</div>` : ''}
                  ${reg.interests ? `<div style="font-size:11px;color:var(--primary);margin-top:2px">❤️ ${esc(reg.interests)}</div>` : ''}
                </div>
              </div>
              <div data-reg-actions style="display:flex;gap:5px;margin-top:7px;justify-content:flex-end">
                ${reg.status === 'pending' ? `${!already ? `<button type="button" class="btn green btn-sm" onclick="V1050VirtualAttendance.setRegistrationStatus('${esc(reg.id)}','approved')">✅ تأیید و افزودن به کلاس</button>` : ''}<button type="button" class="btn danger btn-sm" onclick="V1050VirtualAttendance.setRegistrationStatus('${esc(reg.id)}','rejected')">❌ رد</button>` : ''}
                ${reg.status === 'rejected' && !already ? `<button type="button" class="btn green btn-sm" onclick="V1050VirtualAttendance.setRegistrationStatus('${esc(reg.id)}','approved')">🔄 تأیید و افزودن به کلاس</button>` : ''}
              </div>
            </div>
          `;
        }).join('') || '<div style="text-align:center;padding:16px;color:var(--muted);font-size:12px">هنوز درخواست ثبت‌نام جدیدی ارسال نشده است.</div>';

        tabBodyHtml = `
          <div class="v1050-box">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:6px">
              <b style="font-size:12px;color:var(--primary)">🎓 لینک ثابت ثبت‌نام (${esc(fullTitle)})</b>
              <button type="button" class="btn btn-sm ${va.regIsOpen ? 'green' : 'danger'}" onclick="V1050VirtualAttendance.toggleSectionOpen('reg')">
                ${va.regIsOpen ? '🟢 باز است (لمس برای بستن)' : '🔴 بسته است (لمس برای باز کردن)'}
              </button>
            </div>
            <div class="v1050-link-pill"><span>${esc(regLink)}</span></div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <button type="button" class="btn primary btn-sm" style="flex:1" onclick="V1050VirtualAttendance.copyLink('reg')">📋 کپی لینک ثبت‌نام</button>
              <button type="button" class="btn gray btn-sm" onclick="V1050VirtualAttendance.openSectionPreview('reg')">👁️ پیش‌نمایش</button>
            </div>
          </div>

          <div class="v1050-box">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:8px">
              <div style="display:flex;align-items:center;gap:6px">
                <b style="font-size:12px;color:var(--primary)">🎓 درخواست‌های ثبت‌نام</b>
                <span id="v1389RegStatsChip" class="chip" style="font-size:10.5px;font-weight:900">${toFa(pendingCnt)} جدید | ${toFa(approvedCnt)} تأیید</span>
              </div>
              <div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap">
                <select style="width:auto;padding:4px 7px;font-size:11px" onchange="V1050VirtualAttendance.changeRegDate(this.value)">
                  <option value="all" ${activeRegDate === 'all' ? 'selected' : ''}>📅 همه تاریخ‌ها (${toFa(allRegs.length)})</option>
                  ${regDatesList.map(rd => `<option value="${esc(rd.dateISO)}" ${activeRegDate === rd.dateISO ? 'selected' : ''}>${rd.pending > 0 ? '🟠 ' : ''}📅 ${fmtJalali(rd.dateISO)} (${toFa(rd.total)})</option>`).join('')}
                </select>
                <button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.refreshRegistrations()">🔄 دریافت ثبت‌نام‌ها</button>
              </div>
            </div>
            <div data-v1389-scroll="reg" style="max-height:260px;overflow-y:auto;-webkit-overflow-scrolling:touch">${regCardsHtml}</div>
            <div style="display:grid;grid-template-columns:1fr;gap:6px;margin-top:9px">
              <button type="button" class="btn primary btn-sm" onclick="V1050VirtualAttendance.approveAllRegistrations()">✅ تأیید همه و افزودن به کلاس</button>
              <button id="v1389RegPurgeBtn" type="button" class="btn gray btn-sm" style="${approvedCnt > 0 ? '' : 'display:none'}" onclick="V1050VirtualAttendance.purgeApprovedRegsNow()">🗑️ پاک‌سازی سرور</button>
            </div>
          </div>
        `;
      }

      if (this.activeTab === 'report') {
        const repLink = this.buildShareLink(s, c, 'rep');
        const locks = this.getLiveDeviceLocks(c);
        const lockRowsHtml = locks.map((lk, idx) => `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:7px 9px;border:1px solid var(--border);border-radius:10px;margin-bottom:6px;background:var(--card)">
            <div>
              <b style="font-size:12px">${toFa(idx + 1)}. ${esc(lk.student_name || lk.student_id)}</b>
              <div style="font-size:10.5px;color:var(--muted)">📱 شناسه گوشی: <span dir="ltr">${esc(String(lk.device_id || '').slice(0, 12))}</span></div>
            </div>
            <button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.unlockStudentDevice('${esc(lk.student_id)}')">🔓 آزادسازی</button>
          </div>
        `).join('') || '<div style="text-align:center;padding:14px;color:var(--muted);font-size:12px">هنوز هیچ دانش‌آموزی با گوشی خود وارد گزارش نشده است.</div>';

        tabBodyHtml = `
          <div class="v1050-box">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:6px">
              <b style="font-size:12px;color:var(--primary)">📊 لینک ثابت گزارش تصویری دانش‌آموز (${esc(fullTitle)})</b>
              <button type="button" class="btn btn-sm ${va.repIsOpen ? 'green' : 'danger'}" onclick="V1050VirtualAttendance.toggleSectionOpen('rep')">
                ${va.repIsOpen ? '🟢 باز است (لمس برای بستن)' : '🔴 بسته است (لمس برای باز کردن)'}
              </button>
            </div>
            <div class="v1050-link-pill"><span>${esc(repLink)}</span></div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">
              <button type="button" class="btn primary btn-sm" style="flex:1" onclick="V1050VirtualAttendance.copyLink('rep')">📋 کپی لینک گزارش</button>
              <button type="button" class="btn gray btn-sm" onclick="V1050VirtualAttendance.openSectionPreview('rep')">👁️ پیش‌نمایش</button>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;padding:8px 10px;border:1px solid var(--border);border-radius:11px;margin-bottom:8px;background:var(--card)">
              <div style="font-size:11.5px;line-height:1.6">
                <b>${va.repDeviceLock !== false ? '🔒 قفل اختصاصی گوشی: روشن' : '🔓 قفل اختصاصی گوشی: خاموش'}</b>
                <div style="font-size:10.5px;color:var(--muted)">${va.repDeviceLock !== false ? 'هر دانش‌آموز فقط با گوشی خودش کارنامه‌اش را می‌بیند.' : 'بدون قفل گوشی؛ هرکس با انتخاب نام، گزارش را می‌بیند.'}</div>
              </div>
              <button type="button" class="btn btn-sm ${va.repDeviceLock !== false ? 'primary' : 'soft'}" onclick="V1050VirtualAttendance.toggleReportDeviceLock()">
                ${va.repDeviceLock !== false ? 'خاموش کردن قفل' : 'روشن کردن قفل'}
              </button>
            </div>
            <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:4px">💬 پیام کوتاه معلم بالای کارنامه (اختیاری):</label>
            <input type="text" value="${esc(va.repNote || '')}" placeholder="مثلاً: مهلت تحویل کار عملی تا شنبه است..." onchange="V1050VirtualAttendance.updateReportNote(this.value)" style="margin-bottom:8px">
            <div style="font-size:11px;font-weight:700;color:#15803D;background:rgba(22,163,74,0.1);border:1px solid rgba(22,163,74,0.32);border-radius:10px;padding:7px 10px;text-align:center">✅ همگام‌سازی خودکار فعال است — هر تغییر نمره، حضور یا تنظیمات خودکار روی لینک دانش‌آموزان اعمال می‌شود.</div>
          </div>

          <div class="v1050-box">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:8px">
              <div style="display:flex;align-items:center;gap:6px">
                <b style="font-size:12px;color:var(--primary)">📱 گوشی‌های متصل‌شده (قفل دوطرفه)</b>
                <span class="chip" style="font-size:10.5px;font-weight:900">${toFa(locks.length)} نفر</span>
              </div>
              <button type="button" id="v1377RefreshLocksBtn" class="btn soft btn-sm" onclick="V1050VirtualAttendance.refreshDeviceLocksUI(this)">🔄 بروزرسانی لیست</button>
            </div>
            <div id="v1377DeviceLocksListWrap" style="max-height:220px;overflow-y:auto">${lockRowsHtml}</div>
            ${locks.length > 0 ? `<button type="button" class="btn danger btn-sm" style="width:100%;margin-top:8px" onclick="V1050VirtualAttendance.unlockAllDevices()">🔓 آزادسازی قفل همه دانش‌آموزان کلاس</button>` : ''}
          </div>
        `;
      }

      else if (this.activeTab === 'exam') {
        tabBodyHtml = this.renderOnlineExamTabBody(s, c, va);
      } else if (this.activeTab === 'poll') {
        tabBodyHtml = this.renderPollTabBody(s, c, va);
      }

      openModal(hdr + tabsHtml + tabBodyHtml, { resetStack: true, lockBackdrop: true });
      const postSheet = document.getElementById('sheet');
      if (postSheet && window.DamSelect && typeof window.DamSelect.enhanceAll === 'function') {
        try { window.DamSelect.enhanceAll(postSheet); } catch (_) {}
      }
      if (postSheet && this._drawerState) {
        postSheet.querySelectorAll('details[data-v1050-drawer]').forEach(d => {
          const k = d.getAttribute('data-v1050-drawer');
          if (k && Object.prototype.hasOwnProperty.call(this._drawerState, k)) {
            d.open = Boolean(this._drawerState[k]);
          }
        });
      }
      if (preserveScroll && sheetEl) {
        const restoreScrolls = () => {
          sheetEl.scrollTop = prevScrollTop;
          sheetEl.querySelectorAll('[data-v1389-scroll]').forEach(el => {
            const sk = el.getAttribute('data-v1389-scroll');
            if (sk && prevInnerScrolls[sk]) el.scrollTop = prevInnerScrolls[sk];
          });
        };
        requestAnimationFrame(restoreScrolls);
        setTimeout(restoreScrolls, 65);
      }
    }
  };

  V1050VirtualAttendance.refreshDeviceLocksUI = async function(btnEl) {
    const ctx = this.getContext();
    if (!ctx?.c) return;
    const btn = btnEl || document.getElementById('v1377RefreshLocksBtn');
    if (btn) { btn.disabled = true; btn.textContent = '⏳ در حال دریافت...'; }
    let _cancelled = false;
    if (window.DamProgress) window.DamProgress.start({
      title: '📱 بروزرسانی لیست گوشی‌های متصل‌شده',
      stage: 'همگام‌سازی تنظیمات گزارش...',
      estimatedSec: 4,
      initialPct: 22,
      steps: ['همگام‌سازی تنظیمات گزارش با سرور', 'دریافت لیست گوشی‌های قفل‌شده', 'بروزرسانی نمایش لیست'],
      onCancel: () => { _cancelled = true; }
    });
    try {
      if (ctx.s) await Promise.race([this.publishConfigToSupabase(ctx.s, ctx.c, true), new Promise(r => setTimeout(r, 5000))]);
      if (window.DamProgress) window.DamProgress.update(65, 'دریافت لیست گوشی‌های متصل‌شده از سرور...', 1);
      const ok = await Promise.race([
        this.fetchDeviceLocksFromSupabase(ctx.c, false),
        new Promise(r => setTimeout(() => r(false), 10000))
      ]);
      if (ok !== false) {
        if (window.DamProgress) window.DamProgress.done('لیست گوشی‌های متصل‌شده بروزرسانی شد ✅');
        if (typeof toast === 'function') toast('✅ لیست گوشی‌های متصل‌شده بروزرسانی شد');
      } else {
        if (window.DamProgress) window.DamProgress.fail('پاسخی از سرور دریافت نشد');
        if (typeof toast === 'function') toast('⚠️ دریافت لیست از سرور انجام نشد؛ اینترنت یا فیلترشکن را بررسی کنید');
      }
    } catch (_) {
      if (window.DamProgress) window.DamProgress.fail('خطا در دریافت لیست');
      if (typeof toast === 'function') toast('⚠️ خطا در دریافت لیست گوشی‌های متصل‌شده');
    } finally {
      this.renderModal(true);
    }
  };

  window.V1050VirtualAttendance = V1050VirtualAttendance;
  window.V1090HwArchiveDB = V1090HwArchiveDB;
  window.DamVirtualOutbox = DamVirtualOutbox;
  window.formatFullClassTitleV1090 = formatFullClassTitleV1090;
  window.formatLastFirstNameV1090 = formatLastFirstNameV1090;
  window.sortStudentsFaLastFirst = sortStudentsFaLastFirst;
  window.isVirtualSessionDateV1060 = isVirtualSessionDateV1060;
  window.syncVirtualLogsToClassAttendanceV1050 = syncVirtualLogsToClassAttendanceV1050;
  window.awardVirtualHomeworkPositiveV1060 = awardVirtualHomeworkPositiveV1060;
  window.revokeVirtualHomeworkPositiveV1064 = revokeVirtualHomeworkPositiveV1064;
  window.detectDuplicatePhotoOwnersV1060 = detectDuplicatePhotoOwnersV1060;
  window.parseBulkReceiptsV1050 = parseBulkReceiptsV1050;

  // v13.0.130: ورود خودکار و بلافاصله حاضری‌های مجازی هنگام باز کردن «لیست امروز»
  if (window.DamHooks) {
    window.DamHooks.after('openTodayList', 'vc-today-auto-sync', (sid, cid) => {
      const s = typeof findSchool === 'function' ? findSchool(sid) : null;
      const c = typeof findClass === 'function' ? findClass(sid, cid) : null;
      if (s && c && c.virtualAttendance?.classCode) {
        const dIso = window.currentListDate || todayIsoStr();
        V1050VirtualAttendance.sid = sid;
        V1050VirtualAttendance.cid = cid;
        V1050VirtualAttendance.fetchLiveLogsFromSupabase(c, dIso, true).then(ok => {
          if (ok) V1050VirtualAttendance.refreshBackgroundTodayList();
        }).catch(() => {});
      }
    });
  }

  // فرمت‌کننده خلاصه تنظیمات نمره‌دهی هر کلاس برای نمایش در تنظیمات
  window.formatClassGradingBadgeV1120 = function(cls) {
    if (!cls) return '';
    try {
      const secs = cls.gradingConfig?.sections;
      if (Array.isArray(secs) && secs.length) {
        const parts = secs.filter(s => s && s.enabled).map(s => `${s.title || s.key} (${toFa(s.maxScore || 20)})`);
        return parts.length ? ('⚙️ ' + parts.join(' | ')) : '⚙️ تنظیمات پیش‌فرض (۲۰)';
      }
      const cap = cls.maxScoreCap || 20;
      const pracOn = typeof window.isClassSectionEnabled === 'function' && window.isClassSectionEnabled(cls, 'practical', false);
      return `⚙️ سقف ${toFa(cap)} | کار عملی: ${pracOn ? 'روشن' : 'خاموش'}`;
    } catch (_) { return ''; }
  };

  // همگام‌سازی خودکار لیست حاضرین با لینک تکلیف هنگام زدن حاضری دستی در لیست امروز
  if (window.DamHooks) {
    let _attSyncTmr = null;
    window.DamHooks.after('inlAtt', 'vc-inl-att-sync', (sid, cid) => {
      const s = typeof findSchool === 'function' ? findSchool(sid) : null;
      const c = typeof findClass === 'function' ? findClass(sid, cid) : null;
      if (s && c && c.virtualAttendance?.hw?.presentOnly) {
        clearTimeout(_attSyncTmr);
        _attSyncTmr = setTimeout(() => V1050VirtualAttendance.publishConfigToSupabase(s, c, true), 450);
      }
    });
  }
})();
