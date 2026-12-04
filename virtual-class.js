/* دانش‌آموز من — ماژول مستقل کلاس مجازی، فریز ترم و ابزارهای هسته (v13.0.46 - فاز ب) */

/* === Module: v1050VirtualAttendanceModule === */
/* ==================== v13.0.46: کلاس مجازی حرفه‌ای (۳ لینک ثابت مجزا، زمان‌بندی تاریخ+ساعت، فامیل+نام الفبایی، بایگانی محلی IndexedDB، کار عملی فوری و رابط نرم) ==================== */
(function() {
  'use strict';

  const SB_URL = 'https://wazycdrhwlnoylfmsenx.supabase.co';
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

  function toFa(v) { return String(v ?? '').replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]); }
  function esc(s) { return String(s ?? '').replace(/[&<>"']/g, m => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[m])); }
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
      return `${ds} · ${ts}`;
    } catch (_) { return ''; }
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
          maxPhotos: 10,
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
      va.hw = { currentId: 'hw_' + todayIsoStr(), title: 'تکلیف جلسه مجازی', maxPhotos: 10, autoApprove: false, rewardType: 'positive', rewardScore: 20, dateISO: todayIsoStr(), submissions: [], history: {} };
    }
    if (!va.hw.history || typeof va.hw.history !== 'object') va.hw.history = {};
    if (!va.hw.rewardType) va.hw.rewardType = 'positive';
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
    if (presentCount > 0 || lateCount > 0 || absentCount > 0) tagVirtualSessionNote(c, dateISO);
    return { presentCount, lateCount, absentCount };
  }

  function awardVirtualHomeworkPositiveV1060(c, st, hwId, hwTitle, dateISO, rewardType = 'positive', rewardScore = 20) {
    if (!c || !st || !hwId) return false;
    const titleClean = String(hwTitle || 'تکلیف جلسه مجازی').trim();
    const dIso = dateISO || todayIsoStr();
    const numScore = Math.max(0.25, Math.min(20, Number(rewardScore) || 20));

    if (rewardType === 'practical_tick') {
      enableClassPracticalSectionNow(c);
      if (!Array.isArray(st.practicalTicks)) st.practicalTicks = [];
      if (st.practicalTicks.some(t => t && t.hwId === hwId)) return false;
      st.practicalTicks.push({
        hwId,
        title: `📡 تکلیف عملی: ${titleClean}`,
        dateISO: dIso,
        source: 'virtual_homework',
        createdAt: new Date().toISOString()
      });
      return true;
    }

    if (rewardType === 'practical') {
      enableClassPracticalSectionNow(c);
      if (!Array.isArray(c.practicalWorks)) c.practicalWorks = [];
      const pwId = 'pw_vhw_' + hwId;
      let pw = c.practicalWorks.find(w => w && w.id === pwId);
      if (!pw) {
        if (window.PracticalWorkManager && typeof window.PracticalWorkManager.addPracticalWork === 'function') {
          pw = window.PracticalWorkManager.addPracticalWork(c, {
            id: pwId, title: `📡 تکلیف مجازی: ${titleClean}`, maxScore: numScore, weight: 1,
            date: dIso, description: 'ثبت خودکار از بخش تکالیف مجازی', transferToReportCard: true, submissions: {}
          });
        } else {
          pw = { id: pwId, title: `📡 تکلیف مجازی: ${titleClean}`, maxScore: numScore, weight: 1, date: dIso, description: 'ثبت خودکار از بخش تکالیف مجازی', transferToReportCard: true, submissions: {} };
          c.practicalWorks.push(pw);
        }
      }
      if (!pw.submissions || typeof pw.submissions !== 'object') pw.submissions = {};
      if (pw.submissions[st.id]?.source === 'virtual_homework') return false;
      pw.submissions[st.id] = { score: numScore, note: `📡 تکلیف مجازی: ${titleClean}`, date: dIso, source: 'virtual_homework', hwId };
      return true;
    }

    if (rewardType === 'grade') {
      if (!c.attendance || typeof c.attendance !== 'object') c.attendance = {};
      if (!c.attendance[dIso] || typeof c.attendance[dIso] !== 'object') c.attendance[dIso] = {};
      const prev = c.attendance[dIso][st.id] && typeof c.attendance[dIso][st.id] === 'object' ? c.attendance[dIso][st.id] : {};
      if (prev.hwGradeId === hwId) return false;
      c.attendance[dIso][st.id] = { ...prev, status: prev.status || 'present', score: numScore, hwGradeId: hwId, hwTitle: titleClean };
      tagVirtualSessionNote(c, dIso);
      return true;
    }

    const b = typeof behaviorData === 'function' ? behaviorData(st) : (st.behaviors || (st.behaviors = { positives: [], negatives: [] }));
    if (!Array.isArray(b.positives)) b.positives = [];
    if (b.positives.some(p => p && p.source === 'virtual_homework' && p.hwId === hwId)) return false;
    const val = typeof getRules === 'function' ? getRules().positiveValue : 1;
    b.positives.push({
      id: typeof uid === 'function' ? uid() : ('vhw_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)),
      date: new Date().toISOString(), reason: `📡 تکلیف مجازی: ${titleClean}`, value: val, code: '',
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
      if (changed) {
        persistPhoneSafe();
        if (s) this.publishConfigToSupabase(s, c, true);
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

    startAutoPolling() {
      this.stopAutoPolling();
      this._pollTimer = setInterval(async () => {
        if (this._isPolling || this._wheelOpen) return;
        const modalEl = document.getElementById('modal');
        if (!modalEl || !modalEl.classList.contains('show')) {
          this.stopAutoPolling();
          return;
        }
        this._isPolling = true;
        try {
          const { s, c } = this.getContext();
          if (!s || !c) return;
          const safeRender = () => { if (!this._isUserTypingInModal()) this.renderModal(true); };
          const expChanged = this.syncExpiredSchedules(s, c);
          if (expChanged) safeRender();
          const va = ensureClassVirtualAtt(c);
          if (this.activeTab === 'attendance' && va.attIsOpen) {
            const prevLen = (va.logs[this.selectedDate] || []).length;
            await this.fetchLiveLogsFromSupabase(c, this.selectedDate, true);
            if ((va.logs[this.selectedDate] || []).length !== prevLen) safeRender();
          } else if (this.activeTab === 'homework' && va.hwIsOpen) {
            const prevLen = this.getLiveHwSubs(c).length;
            await this.fetchHomeworkSubmissionsFromSupabase(c, true);
            if (this.getLiveHwSubs(c).length !== prevLen) safeRender();
          } else if (this.activeTab === 'register' && va.regIsOpen) {
            const prevLen = this.getLiveRegs(c).length;
            await this.fetchRegistrationsFromSupabase(c, true);
            if (this.getLiveRegs(c).length !== prevLen) safeRender();
          } else if (this.activeTab === 'exam' && va.onlineExam?.isOpen) {
            const prevLen = (va.onlineExam.submissions || []).length;
            await this.fetchOnlineExamSubmissionsFromSupabase(c, true);
            if ((va.onlineExam.submissions || []).length !== prevLen) safeRender();
          }
        } finally {
          this._isPolling = false;
        }
      }, 8000);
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
        let behDelta = 0, behPosSum = 0, behNegSum = 0, behNoNegBonus = 0, behNetCnt = 0;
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
                behPosSum = Math.round((Number(ev.behavior.posValueSum) || 0) * 100) / 100;
                behNegSum = Math.round((Number(ev.behavior.negValueSum) || 0) * 100) / 100;
                behNoNegBonus = Math.round((Number(ev.behavior.noNegBonus) || 0) * 100) / 100;
                behNetCnt = Number(ev.behavior.netCount) || 0;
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

        let pCnt = 0, aCnt = 0, lCnt = 0;
        const absentDates = [], lateDates = [];
        const attObj = c.attendance || {};
        const dailyScores = [];
        Object.keys(attObj).sort().forEach(dIso => {
          const rec = attObj[dIso]?.[st.id];
          if (!rec) return;
          const jDate = safeFmtDate(dIso);
          if (rec.status === 'absent') { aCnt++; if (jDate) absentDates.push(jDate); }
          else if (rec.status === 'late') { lCnt++; if (jDate) lateDates.push(jDate); }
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

        // v13.0.46: تفکیک دقیق امتحانات مجازی (آنلاین) از حضوری و افزودن جزئیات کامل آزمون‌های آنلاین به کارنامه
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
          att: { p: pCnt, a: aCnt, l: lCnt, total: attTotal, rate: attRate, absentDates: absentDates.slice(-10), lateDates: lateDates.slice(-8) },
          beh: { pos: posArr.length, neg: negArr.length, delta: behDelta, posSum: behPosSum, negSum: behNegSum, noNegBonus: behNoNegBonus, netCnt: behNetCnt, items: behItems },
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
        this.renderModal(true);
        if (typeof toast === 'function') toast('🔓 قفل گوشی این دانش‌آموز آزاد شد؛ می‌تواند با گوشی جدید وارد شود.');
      } catch (_) {
        if (typeof toast === 'function') toast('⚠️ خطا در آزادسازی قفل گوشی.');
      }
    },

    async unlockAllDevices() {
      const { c } = this.getContext();
      if (!c) return;
      if (!confirm('قفل گوشی تمام دانش‌آموزان این کلاس آزاد شود؟')) return;
      const va = ensureClassVirtualAtt(c);
      try {
        const url = `${SB_URL}/rest/v1/virtual_student_devices?class_code=eq.${encodeURIComponent(va.classCode)}`;
        const res = await fetch(url, { method: 'DELETE', headers: getTeacherSbHeaders() });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        this._liveDeviceLocksByClass[va.classCode] = [];
        this.renderModal(true);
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
      this.renderModal(true);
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
        theme_id: getActiveAppThemeIdV1091(),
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
        hw_max_photos: Number(va.hw.maxPhotos) || 10,
        hw_auto_approve: !!va.hw.autoApprove,
        hw_present_only: !!va.hw.presentOnly,
        present_ids: this.computeTodayPresentIds(c),
        roster,
        updated_at: new Date().toISOString()
      };
      try {
        const res = await fetch(`${SB_URL}/rest/v1/virtual_attendance_forms?on_conflict=class_code`, {
          method: 'POST',
          headers: getTeacherSbHeaders({ 'Content-Type': 'application/json', 'Prefer': 'resolution=merge-duplicates,return=minimal' }),
          body: JSON.stringify([row])
        });
        if (res.ok) {
          if (!silent && typeof toast === 'function') toast('✅ تغییرات روی سرور ذخیره شد.');
          return true;
        }
      } catch (_) {}
      if (!silent && typeof toast === 'function') toast('⚠️ اتصال به سرور برقرار نشد؛ اینترنت را بررسی کنید.');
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
          if (va.logs[dateISO].length > 0) tagVirtualSessionNote(c, dateISO);
          persistPhoneSafe();
          if (autoSynced > 0) this.refreshBackgroundTodayList();
          if (!silent && typeof toast === 'function') {
            toast(added ? `✅ ${toFa(added)} حضور جدید دریافت و خودکار در لیست ثبت شد!` : 'ℹ️ لیست حضور امروز به‌روز است.');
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

    async fetchHomeworkSubmissionsFromSupabase(c, silent = false) {
      const va = ensureClassVirtualAtt(c);
      await this.purgeExpiredHomeworkFromSupabase(c);
      let rows = null;
      try {
        const hwId = va.hw.currentId || ('hw_' + todayIsoStr());
        const url = `${SB_URL}/rest/v1/virtual_homework_submissions?class_code=eq.${encodeURIComponent(va.classCode)}&hw_id=eq.${encodeURIComponent(hwId)}&order=created_at.asc`;
        const res = await fetch(url, { headers: getTeacherSbHeaders({ 'Accept': 'application/json' }) });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        rows = await res.json();
      } catch (_) {
        if (!silent && typeof toast === 'function') toast('⚠️ خطا در ارتباط با سرور؛ اینترنت را بررسی کنید.');
        return false;
      }
      if (Array.isArray(rows)) {
        this.setLiveHwSubs(c, rows);
        if (va.hw.autoApprove && rows.some(r => r.status === 'pending')) {
          await this.approveAllHomework(true);
          return true;
        }
        persistPhoneSafe();
        if (!silent && typeof toast === 'function') {
          toast(rows.length ? `📥 ${toFa(rows.length)} تکلیف از سرور دریافت شد.` : 'ℹ️ هنوز تکلیف جدیدی ارسال نشده است.');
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
      await V1090HwArchiveDB.saveHomework({
        archiveKey: `${va.classCode}__${va.hw.currentId}`,
        classCode: va.classCode,
        classLabel: formatFullClassTitleV1090(s, c),
        hwId: va.hw.currentId,
        hwTitle: va.hw.title || 'تکلیف جلسه مجازی',
        dateISO: va.hw.dateISO || todayIsoStr(),
        savedAt: Date.now(),
        totalBytes,
        submissions: packedSubs
      });
    },

    async open(sid, cid) {
      this.sid = sid || window.currentSchoolId;
      this.cid = cid || window.currentClassId;
      this.selectedDate = todayIsoStr();
      const { s, c } = this.getContext();
      if (!s || !c) { if (typeof toast === 'function') toast('ابتدا وارد یک کلاس شوید.'); return; }
      ensureClassVirtualAtt(c);
      persistPhoneSafe();
      this.syncExpiredSchedules(s, c);
      this.renderModal(false);
      this.startAutoPolling();
      await this.publishConfigToSupabase(s, c, true);
      await this.purgeExpiredHomeworkFromSupabase(c);
      await this.purgeExpiredRegsFromSupabase(c);
      if (this.activeTab === 'homework') await this.fetchHomeworkSubmissionsFromSupabase(c, true);
      else if (this.activeTab === 'register') await this.fetchRegistrationsFromSupabase(c, true);
      else await this.fetchLiveLogsFromSupabase(c, this.selectedDate, true);
      this.renderModal(true);
    },

    switchTab(tab) {
      this.activeTab = (tab === 'homework' || tab === 'register' || tab === 'report' || tab === 'exam') ? tab : 'attendance';
      const { c } = this.getContext();
      this.renderModal(false);
      if (c) {
        if (this.activeTab === 'homework') this.fetchHomeworkSubmissionsFromSupabase(c, true).then(() => this.renderModal(true));
        else if (this.activeTab === 'register') this.fetchRegistrationsFromSupabase(c, true).then(() => this.renderModal(true));
        else if (this.activeTab === 'report') { if (c.virtualAttendance?.repIsOpen) this.publishConfigToSupabase(this.getContext().s, c, true); this.fetchDeviceLocksFromSupabase(c, true).then(() => this.renderModal(true)); }
        else if (this.activeTab === 'exam') this.fetchOnlineExamSubmissionsFromSupabase(c, true).then(() => this.renderModal(true));
        else this.fetchLiveLogsFromSupabase(c, this.selectedDate, true).then(() => this.renderModal(true));
      }
    },

    async toggleSectionOpen(section) {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      const va = ensureClassVirtualAtt(c);
      let msg = '';
      if (section === 'att') {
        va.attIsOpen = !va.attIsOpen;
        if (va.attIsOpen) va.openedAt = new Date().toISOString();
        msg = va.attIsOpen ? '🟢 وضعیت تغییر کرد: لینک «حضور و غیاب» باز شد.' : '🔴 وضعیت تغییر کرد: لینک «حضور و غیاب» بسته شد.';
      } else if (section === 'hw') {
        va.hwIsOpen = !va.hwIsOpen;
        msg = va.hwIsOpen ? '🟢 وضعیت تغییر کرد: لینک «ارسال تکلیف» باز شد.' : '🔴 وضعیت تغییر کرد: لینک «ارسال تکلیف» بسته شد.';
      } else if (section === 'reg') {
        va.regIsOpen = !va.regIsOpen;
        msg = va.regIsOpen ? '🟢 وضعیت تغییر کرد: لینک «ثبت‌نام آنلاین» باز شد.' : '🔴 وضعیت تغییر کرد: لینک «ثبت‌نام آنلاین» بسته شد.';
      } else if (section === 'rep') {
        va.repIsOpen = !va.repIsOpen;
        msg = va.repIsOpen ? '🟢 وضعیت تغییر کرد: لینک «گزارش تصویری دانش‌آموز» باز و همگام شد.' : '🔴 وضعیت تغییر کرد: لینک «گزارش تصویری دانش‌آموز» بسته شد.';
      }
      persistPhoneSafe();
      this.renderModal(true);
      if (typeof toast === 'function') toast(msg);
      await this.publishConfigToSupabase(s, c, true);
    },

    fillJalaliQuickDate(section, dayOffset) {
      const d = new Date();
      d.setDate(d.getDate() + Number(dayOffset || 0));
      const pad = n => String(n).padStart(2, '0');
      const iso = `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T08:00:00`;
      const parts = isoToJalaliPartsV1091(iso);
      const pStart = section === 'hw' ? 'v1091HwS' : 'v1091AttS';
      const pEnd = section === 'hw' ? 'v1091HwE' : 'v1091AttE';
      [pStart, pEnd].forEach(pf => {
        const dy = document.getElementById(pf + 'D'); if (dy) dy.value = parts.d;
        const mn = document.getElementById(pf + 'M'); if (mn) mn.value = parts.m;
        const yr = document.getElementById(pf + 'Y'); if (yr) yr.value = parts.y;
      });
      if (typeof toast === 'function') toast(dayOffset === 0 ? '📅 تاریخ شمسی امروز تنظیم شد.' : '📅 تاریخ شمسی فردا تنظیم شد.');
    },

    async saveSectionSchedule(section) {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      const va = ensureClassVirtualAtt(c);
      const pS = section === 'hw' ? 'v1091HwS' : 'v1091AttS';
      const pE = section === 'hw' ? 'v1091HwE' : 'v1091AttE';
      const startAt = jalaliPartsToIsoV1091(
        document.getElementById(pS + 'Y')?.value,
        document.getElementById(pS + 'M')?.value,
        document.getElementById(pS + 'D')?.value,
        document.getElementById(pS + 'T')?.value || '00:00'
      );
      const endAt = jalaliPartsToIsoV1091(
        document.getElementById(pE + 'Y')?.value,
        document.getElementById(pE + 'M')?.value,
        document.getElementById(pE + 'D')?.value,
        document.getElementById(pE + 'T')?.value || '23:59'
      );
      const sched = { startAt, endAt };
      if (section === 'hw') { va.hwSchedule = sched; va.hwIsOpen = true; }
      else { va.attSchedule = sched; va.attIsOpen = true; }
      persistPhoneSafe();
      this.renderModal(true);
      if (typeof toast === 'function') toast(`⏰ زمان‌بندی شمسی «${section === 'hw' ? 'تکلیف' : 'حضور و غیاب'}» ذخیره و فعال شد.`);
      await this.publishConfigToSupabase(s, c, true);
    },

    async clearSectionSchedule(section) {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      const va = ensureClassVirtualAtt(c);
      if (section === 'hw') va.hwSchedule = { startAt: '', endAt: '' };
      else va.attSchedule = { startAt: '', endAt: '' };
      persistPhoneSafe();
      this.renderModal(true);
      if (typeof toast === 'function') toast('⏰ زمان‌بندی حذف شد (حالت کنترل دستی).');
      await this.publishConfigToSupabase(s, c, true);
    },

    async startNewHomework() {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      const va = ensureClassVirtualAtt(c);
      va.hw.title = (document.getElementById('v1060HwTitleInp')?.value || '').trim() || 'تکلیف جلسه مجازی';
      va.hw.maxPhotos = Number(document.getElementById('v1060HwMaxSel')?.value) || 10;
      va.hw.autoApprove = (document.getElementById('v1060HwAutoSel')?.value === '1');
      va.hw.currentId = 'hw_' + todayIsoStr() + '_' + Date.now().toString(36).slice(-4);
      va.hw.dateISO = todayIsoStr();
      this.setLiveHwSubs(c, []);
      va.hwIsOpen = true;
      persistPhoneSafe();
      this.renderModal(true);
      if (typeof toast === 'function') toast(`📸 تکلیف جدید «${va.hw.title}» ساخته شد و لینک تکلیف باز شد.`);
      await this.publishConfigToSupabase(s, c, true);
    },

    async updateHwField(key, val) {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      const va = ensureClassVirtualAtt(c);
      va.hw[key] = val;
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

    async setSubmissionStatus(subId, newStatus) {
      const { s, c } = this.getContext();
      if (!c) return;
      const va = ensureClassVirtualAtt(c);
      const subs = this.getLiveHwSubs(c);
      const sub = subs.find(x => String(x.id) === String(subId));
      if (!sub) return;
      const patch = { status: newStatus };
      const matchedSt = (c.students || []).find(st => studentMatchesName(st, sub.student_name, sub.student_id));
      if (newStatus === 'approved') {
        const now = Date.now();
        patch.approved_at = new Date(now).toISOString();
        patch.expires_at = new Date(now + HW_RETENTION_MS).toISOString();
        if (matchedSt) awardVirtualHomeworkPositiveV1060(c, matchedSt, va.hw.currentId, va.hw.title, sub.date_iso || va.hw.dateISO, va.hw.rewardType, va.hw.rewardScore);
      } else if (newStatus === 'rejected') {
        patch.approved_at = null;
        patch.expires_at = null;
        if (matchedSt) revokeVirtualHomeworkPositiveV1064(c, matchedSt, va.hw.currentId, sub.date_iso || va.hw.dateISO);
      }
      Object.assign(sub, patch);
      if (newStatus === 'approved') await this.saveHomeworkToLocalArchive(s, c, subs);
      persistPhoneSafe();
      this.refreshBackgroundTodayList();
      this.renderModal(true);
      let serverOk = false;
      try {
        const pRes = await fetch(`${SB_URL}/rest/v1/virtual_homework_submissions?id=eq.${encodeURIComponent(subId)}`, {
          method: 'PATCH',
          headers: getTeacherSbHeaders({ 'Content-Type': 'application/json', 'Prefer': 'return=minimal' }),
          body: JSON.stringify(patch)
        });
        serverOk = Boolean(pRes && pRes.ok);
        if (!serverOk) console.warn('[VirtualClass] Homework PATCH failed:', pRes?.status);
      } catch (err) {
        console.warn('[VirtualClass] Homework PATCH network error:', err);
      }
      if (typeof toast === 'function') {
        if (!serverOk) {
          toast('⚠️ تغییر روی گوشی ثبت شد اما همگام‌سازی با سرور ناموفق بود؛ اینترنت را بررسی کنید.');
        } else {
          toast(newStatus === 'approved' ? '✅ تأیید شد، پاداش ثبت و عکس در بایگانی گوشی ذخیره شد.' : '❌ تکلیف رد شد و پاداشش لغو گردید.');
        }
      }
    },

    async approveAllHomework(silent = false) {
      const { s, c } = this.getContext();
      if (!c) return;
      const va = ensureClassVirtualAtt(c);
      const subs = this.getLiveHwSubs(c).filter(x => x.status !== 'rejected');
      if (!subs.length) { if (!silent && typeof toast === 'function') toast('تکلیفی برای تأیید وجود ندارد.'); return; }
      const now = Date.now();
      const approvedAt = new Date(now).toISOString();
      const expiresAt = new Date(now + HW_RETENTION_MS).toISOString();
      let awarded = 0;

      for (const sub of subs) {
        if (!sub.approved_at) { sub.status = 'approved'; sub.approved_at = approvedAt; sub.expires_at = expiresAt; }
        const st = (c.students || []).find(x => studentMatchesName(x, sub.student_name, sub.student_id));
        if (st && awardVirtualHomeworkPositiveV1060(c, st, va.hw.currentId, va.hw.title, sub.date_iso || va.hw.dateISO, va.hw.rewardType, va.hw.rewardScore)) awarded++;
      }

      const submittedNames = [], missingNames = [];
      sortStudentsFaLastFirst(c.students || []).forEach(st => {
        const nm = formatLastFirstNameV1090(st);
        if (subs.some(x => studentMatchesName(st, x.student_name, x.student_id))) submittedNames.push(nm);
        else missingNames.push(nm);
      });
      va.hw.history[va.hw.currentId] = {
        title: va.hw.title || 'تکلیف جلسه مجازی', dateISO: va.hw.dateISO || todayIsoStr(),
        approvedCount: submittedNames.length, submittedNames, missingNames, approvedAt
      };
      await this.saveHomeworkToLocalArchive(s, c, subs);
      persistPhoneSafe();
      this.refreshBackgroundTodayList();

      try {
        await fetch(`${SB_URL}/rest/v1/virtual_homework_submissions?class_code=eq.${encodeURIComponent(va.classCode)}&hw_id=eq.${encodeURIComponent(va.hw.currentId)}&status=eq.pending`, {
          method: 'PATCH',
          headers: getTeacherSbHeaders({ 'Content-Type': 'application/json', 'Prefer': 'return=minimal' }),
          body: JSON.stringify({ status: 'approved', approved_at: approvedAt, expires_at: expiresAt })
        });
      } catch (_) {}

      this.renderModal(true);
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
        await fetch(`${SB_URL}/rest/v1/virtual_homework_submissions?class_code=eq.${encodeURIComponent(va.classCode)}&hw_id=eq.${encodeURIComponent(va.hw.currentId)}&status=eq.approved`, {
          method: 'DELETE', headers: getTeacherSbHeaders()
        });
        this.setLiveHwSubs(c, this.getLiveHwSubs(c).filter(x => x.status !== 'approved'));
        this.renderModal(true);
        if (typeof toast === 'function') toast('🗑️ عکس‌های تأییدشده از سرور پاک شدند (نسخه بایگانی روی گوشی محفوظ است).');
      } catch (_) {
        if (typeof toast === 'function') toast('⚠️ خطا در پاک‌سازی سرور.');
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
              <span class="chip" style="font-size:10.5px">${toFa(item.submissions?.length || 0)} نفر · ${sz}</span>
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

    async viewArchivedHomework(archiveKey) {
      const item = await V1090HwArchiveDB.getOne(archiveKey);
      if (!item) { if (typeof toast === 'function') toast('بایگانی پیدا نشد.'); return; }
      this._viewingArchive = item;
      const hdr = typeof formHeader === 'function' ? formHeader(`📚 ${item.hwTitle} (${fmtJalali(item.dateISO)})`) : `<h3>${esc(item.hwTitle)}</h3>`;
      const subs = [...(item.submissions || [])].sort((a, b) => String(a.studentName || '').localeCompare(String(b.studentName || ''), 'fa'));
      const htmlList = subs.map((sub, si) => `
        <div style="border:1px solid var(--border);border-radius:10px;padding:8px 10px;margin-bottom:7px;background:var(--card)">
          <b style="font-size:12.5px;display:block;margin-bottom:6px">${toFa(si + 1)}. ${esc(sub.studentName)} <span style="font-size:10.5px;color:var(--muted)">(${toFa(sub.submittedTime || '—')})</span></b>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            ${(sub.photos || []).map((src, pi) => isAudioDataUrl(src) ? `<audio controls preload="none" src="${safeAudioSrc(src)}" style="width:100%;max-width:250px;height:36px"></audio>` : `<img src="${safeImgSrc(src)}" loading="lazy" decoding="async" onclick="V1050VirtualAttendance.openArchivePhoto(${si}, ${pi})" style="width:58px;height:58px;object-fit:cover;border-radius:8px;border:1.5px solid var(--border);cursor:pointer">`).join('')}
          </div>
        </div>
      `).join('');
      openModal(hdr + `
        <div class="v1050-box">
          <div style="max-height:360px;overflow-y:auto">${htmlList}</div>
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
        `📚 تکلیف: ${data.title} · 📅 ${fmtJalali(data.dateISO)}`,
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
            <span class="chip" style="font-size:11px;font-weight:900">✅ ${toFa(data.doneCnt)} ارسال · ❌ ${toFa(data.missing.length)} ننوشته</span>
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

    async setRegistrationStatus(regId, newStatus) {
      const { s, c } = this.getContext();
      if (!c) return;
      const reg = this.getLiveRegs(c).find(x => String(x.id) === String(regId));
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
      persistPhoneSafe();
      this.renderModal(true);
      let serverOk = false;
      try {
        const pRes = await fetch(`${SB_URL}/rest/v1/virtual_student_registrations?id=eq.${encodeURIComponent(regId)}`, {
          method: 'PATCH',
          headers: getTeacherSbHeaders({ 'Content-Type': 'application/json', 'Prefer': 'return=minimal' }),
          body: JSON.stringify(patch)
        });
        serverOk = Boolean(pRes && pRes.ok);
        if (!serverOk) console.warn('[VirtualClass] Registration PATCH failed:', pRes?.status);
        if (added && s) await this.publishConfigToSupabase(s, c, true);
      } catch (err) {
        console.warn('[VirtualClass] Registration PATCH network error:', err);
      }
      if (typeof toast === 'function') {
        if (!serverOk) {
          toast('⚠️ ثبت روی گوشی انجام شد اما وضعیت در سرور به‌روزرسانی نشد؛ اینترنت را بررسی کنید.');
        } else {
          toast(newStatus === 'approved'
            ? (added ? '✅ دانش‌آموز جدید با عکس و مشخصات در حافظه تلفن و لیست کلاس ثبت شد.' : 'ℹ️ این دانش‌آموز قبلاً در کلاس ثبت شده بود.')
            : '❌ درخواست ثبت‌نام رد شد.');
        }
      }
    },

    async approveAllRegistrations() {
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
      try {
        await fetch(`${SB_URL}/rest/v1/virtual_student_registrations?class_code=eq.${encodeURIComponent(va.classCode)}&status=eq.pending`, {
          method: 'PATCH',
          headers: getTeacherSbHeaders({ 'Content-Type': 'application/json', 'Prefer': 'return=minimal' }),
          body: JSON.stringify({ status: 'approved', approved_at: approvedAt, expires_at: expiresAt })
        });
        if (s) await this.publishConfigToSupabase(s, c, true);
      } catch (_) {}
      this.renderModal(true);
      if (typeof toast === 'function') {
        toast(`✅ ${toFa(addedCount)} دانش‌آموز جدید به کلاس اضافه شدند${skippedCount ? ` (${toFa(skippedCount)} مورد تکراری رد شد)` : ''}.`);
      }
    },

    async purgeApprovedRegsNow() {
      const { c } = this.getContext();
      if (!c) return;
      const va = ensureClassVirtualAtt(c);
      try {
        await fetch(`${SB_URL}/rest/v1/virtual_student_registrations?class_code=eq.${encodeURIComponent(va.classCode)}&status=eq.approved`, {
          method: 'DELETE', headers: getTeacherSbHeaders()
        });
        this.setLiveRegs(c, this.getLiveRegs(c).filter(x => x.status !== 'approved'));
        this.renderModal(true);
        if (typeof toast === 'function') toast('🗑️ رکوردهای ثبت‌نام از سرور پاک شدند (دانش‌آموزان در حافظه تلفن محفوظ هستند).');
      } catch (_) {
        if (typeof toast === 'function') toast('⚠️ خطا در پاک‌سازی سرور.');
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
              : '✋ لینک ثابت حضور و غیاب آنلاین';
      const msg = `${prefix}\n🏫 ${fullTitle} (${s.name}):\n${link}`;
      navigator.clipboard?.writeText(msg);
      if (typeof toast === 'function') toast(`📋 ${prefix} کپی شد!`);
    },

    async updatePolicy(key, val) {
      const { s, c } = this.getContext();
      if (!s || !c) return;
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
      this.renderModal(true);
    },

    async refreshLive() {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      if (window.DamProgress) window.DamProgress.start({
        title: '✋ دریافت حضور و غیاب',
        stage: 'همگام‌سازی تنظیمات کلاس...',
        estimatedSec: 4,
        initialPct: 20,
        steps: ['همگام‌سازی تنظیمات کلاس', 'دریافت لیست حاضران از سرور', 'بروزرسانی جدول حضور']
      });
      try {
        await this.publishConfigToSupabase(s, c, true);
        if (window.DamProgress) window.DamProgress.update(68, 'دریافت رکوردهای تاریخ انتخاب‌شده...', 1);
        await this.fetchLiveLogsFromSupabase(c, this.selectedDate, false);
        if (window.DamProgress) window.DamProgress.done('لیست حضور بروزرسانی شد ✅');
        this.renderModal(true);
      } catch (e) {
        if (window.DamProgress) window.DamProgress.fail();
      }
    },

    async refreshHomework() {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      if (window.DamProgress) window.DamProgress.start({
        title: '📸 دریافت تکالیف دانش‌آموزان',
        stage: 'همگام‌سازی تنظیمات کلاس...',
        estimatedSec: 6,
        initialPct: 18,
        steps: ['همگام‌سازی تنظیمات کلاس', 'دریافت عکس‌ها و ویس‌های ارسالی', 'آماده‌سازی لیست بررسی']
      });
      try {
        await this.publishConfigToSupabase(s, c, true);
        if (window.DamProgress) window.DamProgress.update(55, 'دریافت عکس‌ها و ویس‌های ارسالی از سرور...', 1);
        await this.fetchHomeworkSubmissionsFromSupabase(c, false);
        if (window.DamProgress) window.DamProgress.done('تکالیف بروزرسانی شد ✅');
        this.renderModal(true);
      } catch (e) {
        if (window.DamProgress) window.DamProgress.fail();
      }
    },

    async refreshRegistrations() {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      await this.publishConfigToSupabase(s, c, true);
      await this.fetchRegistrationsFromSupabase(c, false);
      this.renderModal(true);
    },

    copyReport() {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      const va = ensureClassVirtualAtt(c);
      const logs = Array.isArray(va.logs[this.selectedDate]) ? va.logs[this.selectedDate] : [];
      const absents = [];
      let presentCnt = 0;
      sortStudentsFaLastFirst(c.students || []).forEach(st => {
        const nm = formatLastFirstNameV1090(st);
        const att = c.attendance?.[this.selectedDate]?.[st.id];
        const hit = logs.find(l => studentMatchesName(st, l.studentName, l.studentId));
        if (att?.status === 'absent') absents.push(nm);
        else if (att?.status === 'present' || att?.status === 'late' || hit) presentCnt++;
        else absents.push(nm);
      });
      const lines = [
        `📡 گزارش حضور و غیاب (کلاس مجازی) — ${formatFullClassTitleV1090(s, c)} (${s.name})`,
        `📅 تاریخ: ${fmtJalali(this.selectedDate)}`,
        `✅ حاضر: ${toFa(presentCnt)} نفر | ❌ غایب: ${toFa(absents.length)} نفر`,
        absents.length ? `\nغایبین:\n${absents.map((n, i) => `${toFa(i + 1)}. ${n}`).join('\n')}` : '\n🎉 همه دانش‌آموزان حاضر بودند.'
      ];
      navigator.clipboard?.writeText(lines.join('\n'));
      if (typeof toast === 'function') toast('📋 گزارش غایبین کلاس مجازی کپی شد!');
    },

    applyToClass(markAbsent) {
      const { c } = this.getContext();
      if (!c) return;
      const res = syncVirtualLogsToClassAttendanceV1050(c, this.selectedDate, markAbsent);
      persistPhoneSafe();
      this.refreshBackgroundTodayList();
      if (typeof toast === 'function') {
        toast(`✅ در لیست امروز و جدول جامع ثبت شد: ${toFa(res.presentCount)} حاضر، ${toFa(res.lateCount)} تأخیر، ${toFa(res.absentCount)} غایب.`);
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
      const existing = el.querySelectorAll('.v1110-wheel-item').length;
      if (existing !== maxD) {
        const days = Array.from({ length: maxD }, (_, i) => ({ v: String(i + 1).padStart(2, '0'), l: toFa(i + 1) }));
        el.innerHTML = `<div class="v1110-wheel-pad"></div>${days.map(it => `<div class="v1110-wheel-item ${it.v === this._wheelCtx.d ? 'active' : ''}" data-val="${it.v}">${it.l}</div>`).join('')}<div class="v1110-wheel-pad"></div>`;
        this._wireSingleWheelCol('d');
      }
      this._positionSingleWheelCol('d');
    },

    openWheelPicker(section, which) {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      this._clearWheelTimers();
      this._wheelOpen = true;
      const va = ensureClassVirtualAtt(c);
      const curIso = section === 'hw'
        ? (which === 'end' ? va.hwSchedule?.endAt : va.hwSchedule?.startAt)
        : section === 'exam'
          ? (which === 'end' ? va.onlineExam?.noEntryAt : va.onlineExam?.startAt)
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

      const buildCol = (colId, items, selVal) => `
        <div class="v1110-wheel-col" id="whl_${colId}" data-col="${colId}">
          <div class="v1110-wheel-pad"></div>
          ${items.map(it => `<div class="v1110-wheel-item ${it.v === selVal ? 'active' : ''}" data-val="${it.v}">${it.l}</div>`).join('')}
          <div class="v1110-wheel-pad"></div>
        </div>
      `;

      const titleTxt = section === 'exam' ? `⏰ انتخاب ${which === 'end' ? 'زمان عدم پذیرش' : 'زمان شروع'} (آزمون آنلاین)` : `⏰ انتخاب ${which === 'end' ? 'زمان پایان' : 'زمان شروع'} (${section === 'hw' ? 'تکلیف' : 'حضور و غیاب'})`;
      const hdr = typeof formHeader === 'function' ? formHeader(titleTxt) : `<h3>${titleTxt}</h3>`;

      openModal(hdr + `
        <div class="v1110-wheel-modal">
          <div id="whlLivePreview" class="v1110-wheel-preview"></div>
          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-bottom:10px">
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
    },

    _wheelLockUntil: 0,
    _positionSingleWheelCol(colKey) {
      if (!this._wheelCtx) return;
      const el = document.getElementById('whl_' + colKey);
      if (!el) return;
      const items = Array.from(el.querySelectorAll('.v1110-wheel-item'));
      if (!items.length) return;
      const itemH = items[0].offsetHeight || 36;
      const selIdx = Math.max(0, items.findIndex(x => x.dataset.val === this._wheelCtx[colKey]));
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
          const idx = Math.max(0, Math.min(liveItems.length - 1, Math.round(el.scrollTop / itemH)));
          liveItems.forEach((it, i) => it.classList.toggle('active', i === idx));
          const newVal = liveItems[idx].dataset.val;
          if (this._wheelCtx[colKey] !== newVal) {
            this._wheelCtx[colKey] = newVal;
            if (colKey === 'm' || colKey === 'y') this._syncWheelDayColumn();
            this._updateWheelPreview();
          }
          // هم‌تراز کردن نرم با مرکز نوار انتخاب بدون پرش
          const targetTop = idx * itemH;
          if (Math.abs(el.scrollTop - targetTop) > 2) {
            this._wheelLockUntil = Date.now() + 180;
            try { el.scrollTo({ top: targetTop, behavior: 'smooth' }); } catch (_) { el.scrollTop = targetTop; }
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
      if (section === 'hw') {
        if (!va.hwSchedule) va.hwSchedule = { startAt: '', endAt: '' };
        if (which === 'end') va.hwSchedule.endAt = iso; else va.hwSchedule.startAt = iso;
        va.hwIsOpen = true;
      } else if (section === 'exam') {
        if (which === 'end') va.onlineExam.noEntryAt = iso; else va.onlineExam.startAt = iso;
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
      if (section === 'exam') {
        if (typeof toast === 'function') toast(`⏰ ${which === 'end' ? 'زمان عدم پذیرش' : 'زمان شروع'} آزمون ذخیره شد!`);
        await this.publishOnlineExamToSupabase(s, c, true);
      } else {
        if (typeof toast === 'function') toast(`⏰ زمان ${which === 'end' ? 'پایان' : 'شروع'} ذخیره و روی سرور فعال شد!`);
        await this.publishConfigToSupabase(s, c, true);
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
          va.onlineExam.questions = studioQs.map((q, i) => this._normalizeStudioQuestion(q, i));
          va.onlineExam.examId = 'ex_' + todayIsoStr() + '_' + Math.random().toString(36).slice(2, 6);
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
      va.onlineExam.questions = studioQs.map((q, i) => this._normalizeStudioQuestion(q, i));
      va.onlineExam.examId = 'ex_' + todayIsoStr() + '_' + Math.random().toString(36).slice(2, 6);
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
      const { c } = this.getContext();
      if (!c) return;
      const va = ensureClassVirtualAtt(c);
      va.onlineExam[key] = val;
      try {
        const defs = JSON.parse(localStorage.getItem('dam_online_exam_defaults_v1') || '{}') || {};
        if (key !== 'title' && key !== 'startAt' && key !== 'noEntryAt') {
          defs[key] = val;
          localStorage.setItem('dam_online_exam_defaults_v1', JSON.stringify(defs));
        }
      } catch (_) {}
      persistPhoneSafe();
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
          headers: { 'Content-Type': 'application/json' },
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
        if (typeof toast === 'function') toast(`⚠️ خطا در تشخیص هوشمند کلید: ${err?.message || 'اتصال ناموفق'}`);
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
      this.renderModal(false);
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
      va.onlineExam.isOpen = !va.onlineExam.isOpen;
      persistPhoneSafe();
      this.renderModal(true);
      const ok = await this.publishOnlineExamToSupabase(s, c, false);
      if (ok && typeof toast === 'function') {
        toast(va.onlineExam.isOpen ? '🟢 آزمون آنلاین باز و روی سرور منتشر شد!' : '🔴 آزمون آنلاین بسته شد.');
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
          trackTabSwitch: oe.trackTabSwitch !== false,
          endRating: !!oe.endRating,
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

    async fetchOnlineExamSubmissionsFromSupabase(c, silent = false) {
      if (!c) return [];
      const va = ensureClassVirtualAtt(c);
      const oe = va.onlineExam;
      if (!silent && window.DamProgress) window.DamProgress.start({
        title: '📝 دریافت پاسخنامه‌های آزمون',
        stage: 'اتصال به سرور و دریافت پاسخنامه‌ها...',
        estimatedSec: 5,
        initialPct: 25,
        steps: ['اتصال به سرور آزمون آنلاین', 'دریافت پاسخنامه‌های ثبت‌شده', 'محاسبه نمرات و آمار کلاس']
      });
      try {
        const url = `${SB_URL}/rest/v1/virtual_exam_submissions?class_code=eq.${encodeURIComponent(va.classCode)}&exam_id=eq.${encodeURIComponent(oe.examId)}&order=submitted_at.desc&limit=200`;
        const res = await fetch(url, { headers: getTeacherSbHeaders(false) });
        if (!res.ok) {
          const errT = await res.text().catch(() => '');
          if (!silent && typeof toast === 'function') toast(`⚠️ دریافت پاسخنامه‌ها ناموفق بود (${res.status}) ${errT.slice(0, 70)}`);
          return oe.submissions || [];
        }
        let rows = await res.json();
        if (Array.isArray(rows) && rows.length === 0) {
          // Fallback: if exam_id changed/rolled over, fetch latest submissions for this class_code
          const fbUrl = `${SB_URL}/rest/v1/virtual_exam_submissions?class_code=eq.${encodeURIComponent(va.classCode)}&order=submitted_at.desc&limit=200`;
          const fbRes = await fetch(fbUrl, { headers: getTeacherSbHeaders(false) }).catch(() => null);
          if (fbRes && fbRes.ok) {
            const fbRows = await fbRes.json().catch(() => []);
            if (Array.isArray(fbRows) && fbRows.length > 0) rows = fbRows;
          }
        }
        if (Array.isArray(rows)) {
          const delIds = new Set((oe.deletedSubmissionIds || []).map(String));
          oe.submissions = rows.filter(r => r && r.status !== 'deleted' && (!r.id || !delIds.has(String(r.id))));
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
      const oe = va.onlineExam;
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
            <span class="chip">🚪 خروج از تب: ${toFa(sub.tab_switches || 0)}</span>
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
          headers: { 'Content-Type': 'application/json' },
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
        if (typeof toast === 'function') toast(`⚠️ خطا در تصحیح هوشمند: ${err?.message || 'اتصال ناموفق'}`);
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
            headers: { 'Content-Type': 'application/json' },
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
        if (typeof toast === 'function') toast(`⚠️ خطا در تصحیح گروهی: ${err?.message || 'اتصال ناموفق'}`);
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = '🤖 تصحیح هوشمند همه برگه‌های در انتظار'; }
      }
    },

    async resetStudentExamAttempt(subIdx, btnEl) {
      if (btnEl) { if (btnEl.disabled) return; btnEl.disabled = true; }
      const { c } = this.getContext();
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
      if (!Array.isArray(oe.deletedSubmissionIds)) oe.deletedSubmissionIds = [];
      if (sub.id) {
        if (!oe.deletedSubmissionIds.includes(String(sub.id))) oe.deletedSubmissionIds.push(String(sub.id));
        try {
          const delRes = await fetch(`${SB_URL}/rest/v1/virtual_exam_submissions?id=eq.${encodeURIComponent(sub.id)}`, {
            method: 'DELETE',
            headers: getTeacherSbHeaders(false)
          });
          if (!delRes.ok) {
            // پشتیبان حذف نرم اگر RLS مجوز DELETE مستقیم نداد
            await fetch(`${SB_URL}/rest/v1/virtual_exam_submissions?id=eq.${encodeURIComponent(sub.id)}`, {
              method: 'PATCH',
              headers: getTeacherSbHeaders(true),
              body: JSON.stringify({ status: 'deleted' })
            }).catch(() => {});
          }
        } catch (_) {}
      }
      oe.submissions.splice(subIdx, 1);
      // حذف نمره متناظر از لیست نمرات دفتر کلاس و جدول جامع
      try {
        const st = (c.students || []).find(x => studentMatchesName(x, sub.student_name, sub.student_id));
        if (st && Array.isArray(st.grades)) {
          st.grades = st.grades.filter(g => !(g && g.onlineExamId && g.onlineExamId === oe.examId));
        }
      } catch (_) {}
      persistPhoneSafe();
      if (typeof save === 'function') save();
      if (typeof this.scheduleAutoReportSync === 'function') this.scheduleAutoReportSync();
      if (typeof toast === 'function') toast(`🔓 پاسخنامه و نمره «${sub.student_name}» از سرور، دفتر کلاس و لینک گزارش پاک شد.`);
      this.renderModal(false);
    },

    async previewOnlineExam() {
      const { s, c } = this.getContext();
      if (!s || !c) return;
      const va = ensureClassVirtualAtt(c);
      const oe = va.onlineExam;
      if (!(oe.questions || []).length) {
        if (typeof toast === 'function') toast('⚠️ ابتدا حداقل یک سؤال به آزمون اضافه کنید.');
        return;
      }
      if (typeof toast === 'function') toast('👁️ در حال آماده‌سازی پیش‌نمایش آزمون...');
      await this.publishOnlineExamToSupabase(s, c, true);
      const link = this.buildShareLink(s, c, 'exam') + '&preview=1';
      window.open(link, '_blank', 'noopener');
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
      const sub = (va.onlineExam.submissions || [])[subIdx];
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
          const rec = {
            id: exIdx >= 0 ? st.grades[exIdx].id : ('g_oe_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 5)),
            title: oe.title || 'آزمون آنلاین',
            score: finalSc,
            type: exIdx >= 0 ? (st.grades[exIdx].type || 'continuous') : 'continuous',
            date: exIdx >= 0 ? (st.grades[exIdx].date || todayIsoStr()) : todayIsoStr(),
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

    applyOnlineExamScoresToClassGrades(targetType = 'continuous') {
      const { c } = this.getContext();
      if (!c) return;
      if (typeof isFrozenTerm === 'function' && isFrozenTerm()) {
        if (typeof toast === 'function') toast('❄️ این ترم فریز شده و قابل ویرایش نیست.');
        return;
      }
      const va = ensureClassVirtualAtt(c);
      const oe = va.onlineExam;
      const subs = oe.submissions || [];
      if (!subs.length) { if (typeof toast === 'function') toast('⚠️ هنوز پاسخنامه‌ای ثبت نشده است.'); return; }
      const title = oe.title || 'آزمون آنلاین';
      const today = todayIsoStr();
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
          title,
          score: sc,
          type: targetType === 'continuous' ? 'continuous' : 'class',
          date: today,
          onlineExamId: oe.examId
        };
        if (existingIdx >= 0) st.grades[existingIdx] = rec;
        else st.grades.push(rec);
        applied++;
      });
      persistPhoneSafe();
      if (typeof save === 'function') save();
      if (typeof this.scheduleAutoReportSync === 'function') this.scheduleAutoReportSync();
      if (typeof toast === 'function') toast(`✅ نمره ${toFa(applied)} دانش‌آموز با عنوان «${title}» در دفتر کلاس ثبت و کارنامه آنلاین به‌روزرسانی شد!`);
    },

    renderOnlineExamTabBody(s, c, va) {
      const oe = va.onlineExam;
      const examLink = this.buildShareLink(s, c, 'exam');
      const qs = oe.questions || [];
      const subs = oe.submissions || [];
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
            <button type="button" class="btn btn-sm ${oe.isOpen ? 'green' : 'danger'}" onclick="V1050VirtualAttendance.toggleOnlineExamOpen()">
              ${oe.isOpen ? '🟢 باز است (لمس برای بستن)' : '🔴 بسته است (لمس برای باز کردن)'}
            </button>
          </div>
          <div class="v1050-linkbox">${esc(examLink)}</div>
          <div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap">
            <button type="button" class="btn primary btn-sm" style="flex:1;min-width:140px" onclick="V1050VirtualAttendance.copyLink('exam')">📋 کپی لینک آزمون آنلاین</button>
            <button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.previewOnlineExam()">👁️ پیش‌نمایش</button>
            <button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.publishOnlineExamToSupabase(V1050VirtualAttendance.getContext().s, V1050VirtualAttendance.getContext().c, false)">☁️ ذخیره و انتشار</button>
          </div>
        </div>

        <div class="v1050-box">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:8px">
            <b style="font-size:12px;color:var(--primary)">📚 سؤالات آزمون (${toFa(qs.length)} سؤال · جمع بارم: ${toFa(totalBarom)})</b>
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

        <details class="dam-oe-card v1343-oe-drawer" open>
          <summary class="dam-oe-card-hdr v1343-oe-sum"><span>⏱️ عنوان و زمان‌بندی آزمون</span><span class="v1343-chev">▼</span></summary>
          <div class="v1343-oe-body">
          <div class="dam-oe-field">
            <label>عنوان آزمون آنلاین</label>
            <input type="text" value="${esc(oe.title || '')}" placeholder="مثلاً: آزمون فصل دوم پیام‌های آسمان" onchange="V1050VirtualAttendance.updateOnlineExamField('title', this.value)">
          </div>
          <div class="dam-oe-grid-2">
            <div class="dam-oe-field">
              <label>مدت زمان (دقیقه · ۰=نامحدود)</label>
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
        </div>
        </details>

        <details class="dam-oe-card v1343-oe-drawer">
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

        <details class="dam-oe-card v1343-oe-drawer">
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

        <details class="dam-oe-card v1343-oe-drawer">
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

        <details class="dam-oe-card v1343-oe-drawer">
          <summary class="dam-oe-card-hdr v1343-oe-sum"><span>💬 راهنما و پیام پایان آزمون</span><span class="v1343-chev">▼</span></summary>
          <div class="v1343-oe-body">
          <div class="dam-oe-field">
            <label>توضیحات ابتدای آزمون</label>
            <textarea rows="2" placeholder="راهنمای قبل از شروع آزمون..." onchange="V1050VirtualAttendance.updateOnlineExamField('introText', this.value)">${esc(oe.introText || '')}</textarea>
          </div>
          <div class="dam-oe-field" style="margin-bottom:0">
            <label>پیام پس از ثبت آزمون</label>
            <input type="text" value="${esc(oe.outroText || 'سپاس از شما؛ پاسخنامه شما با موفقیت ثبت شد.')}" onchange="V1050VirtualAttendance.updateOnlineExamField('outroText', this.value)">
          </div>
        </div>
        </details>

        <div class="v1050-box">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:8px">
            <b style="font-size:12px;color:var(--primary)">📊 پاسخنامه‌های دریافتی (${toFa(subs.length)} نفر)</b>
            <div style="display:flex;gap:5px;flex-wrap:wrap">
              ${subs.some(x => x.status !== 'graded') && qs.some(q => !['mcq', 'multi', 'tf', 'dropdown'].includes(q.type)) ? `<button type="button" id="oeBatchAiGradeBtn" class="btn green btn-sm" onclick="V1050VirtualAttendance.aiGradeAllPendingSubmissions()">🤖 تصحیح هوشمند همه برگه‌های در انتظار</button>` : ''}
              <button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.fetchOnlineExamSubmissionsFromSupabase(V1050VirtualAttendance.getContext().c, false).then(()=>V1050VirtualAttendance.renderModal(true))">🔄 بروزرسانی</button>
            </div>
          </div>
          <div style="max-height:220px;overflow-y:auto">
            <table class="v1050-tbl">
              <thead><tr><th>دانش‌آموز</th><th style="text-align:center">نمره</th><th style="text-align:center">برگه</th></tr></thead>
              <tbody>${subRowsHtml}</tbody>
            </table>
          </div>
          ${subs.length > 0 ? `
            <div style="display:flex;gap:6px;margin-top:8px">
              <button type="button" class="btn primary btn-sm" style="flex:1" onclick="V1050VirtualAttendance.applyOnlineExamScoresToClassGrades('continuous')">✅ ثبت در کتبی مستمر</button>
              <button type="button" class="btn soft btn-sm" style="flex:1" onclick="V1050VirtualAttendance.applyOnlineExamScoresToClassGrades('class')">✅ ثبت در نمره کلاسی</button>
            </div>
          ` : ''}
        </div>
      `;
    },

    renderModal(preserveScroll = true) {
      this._clearWheelTimers();
      this._wheelOpen = false;
      const { s, c } = this.getContext();
      if (!s || !c) return;
      const sheetEl = document.getElementById('sheet');
      const prevScrollTop = (preserveScroll && sheetEl) ? sheetEl.scrollTop : 0;

      const va = ensureClassVirtualAtt(c);
      const fullTitle = formatFullClassTitleV1090(s, c);
      const hdr = typeof formHeader === 'function'
        ? formHeader(`📡 ${fullTitle}`)
        : `<h3>📡 ${esc(fullTitle)}</h3>`;

      const tabsHtml = `
        <div style="font-size:11px;color:var(--muted);margin:-4px 0 8px;text-align:center">🏫 ${esc(s.name)} · هر بخش لینک ثابت و کلید باز/بسته مستقل خودش را دارد</div>
        <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin-bottom:10px">
          <button type="button" class="btn btn-sm ${this.activeTab === 'attendance' ? 'primary' : 'soft'}" onclick="V1050VirtualAttendance.switchTab('attendance')">✋ حضور ${va.attIsOpen ? '🟢' : '🔴'}</button>
          <button type="button" class="btn btn-sm ${this.activeTab === 'homework' ? 'primary' : 'soft'}" onclick="V1050VirtualAttendance.switchTab('homework')">📸 تکلیف ${va.hwIsOpen ? '🟢' : '🔴'}</button>
          <button type="button" class="btn btn-sm ${this.activeTab === 'exam' ? 'primary' : 'soft'}" onclick="V1050VirtualAttendance.switchTab('exam')">📝 آزمون ${va.onlineExam?.isOpen ? '🟢' : '🔴'}</button>
          <button type="button" class="btn btn-sm ${this.activeTab === 'register' ? 'primary' : 'soft'}" onclick="V1050VirtualAttendance.switchTab('register')">🎓 ثبت‌نام ${va.regIsOpen ? '🟢' : '🔴'}</button>
          <button type="button" class="btn btn-sm ${this.activeTab === 'report' ? 'primary' : 'soft'}" style="grid-column:span 2" onclick="V1050VirtualAttendance.switchTab('report')">📊 گزارش و کارنامه ${va.repIsOpen ? '🟢' : '🔴'}</button>
        </div>
      `;

      let tabBodyHtml = '';

      if (this.activeTab === 'attendance') {
        const attLink = this.buildShareLink(s, c, 'att');
        const logs = Array.isArray(va.logs[this.selectedDate]) ? va.logs[this.selectedDate] : [];
        const allDates = Array.from(new Set([todayIsoStr(), ...Object.keys(va.logs || {})])).sort().reverse();
        const presentList = [], absentList = [];
        sortStudentsFaLastFirst(c.students || []).forEach(st => {
          const hit = logs.find(l => studentMatchesName(st, l.studentName, l.studentId));
          if (hit) presentList.push({ name: formatLastFirstNameV1090(st), time: hit.checkedTime, status: hit.status });
          else absentList.push({ name: formatLastFirstNameV1090(st) });
        });
        const rowsHtml = presentList.map((item, idx) => `
          <tr>
            <td style="text-align:center;width:32px;font-weight:900">${toFa(idx + 1)}</td>
            <td style="font-weight:800">${esc(item.name)}</td>
            <td style="text-align:center"><span class="${item.status === 'late' ? 'v1050-time-late' : 'v1050-time-ok'}">${item.status === 'late' ? '🟡 تأخیر' : '🟢 حضور'} ${toFa(item.time || '—')}</span></td>
          </tr>
        `).join('') || '<tr><td colspan="3" style="text-align:center;padding:16px;color:var(--muted)">هنوز حضوری برای این تاریخ ثبت نشده است.</td></tr>';

        const hasAttSched = !!(va.attSchedule?.startAt || va.attSchedule?.endAt);
        tabBodyHtml = `
          <div class="v1050-box">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:6px">
              <b style="font-size:12px;color:var(--primary)">✋ لینک ثابت حضور و غیاب (${esc(fullTitle)})</b>
              <button type="button" class="btn btn-sm ${va.attIsOpen ? 'green' : 'danger'}" onclick="V1050VirtualAttendance.toggleSectionOpen('att')">
                ${va.attIsOpen ? '🟢 باز است (لمس برای بستن)' : '🔴 بسته است (لمس برای باز کردن)'}
              </button>
            </div>
            <div class="v1050-link-pill"><span>${esc(attLink)}</span></div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <button type="button" class="btn primary btn-sm" style="flex:1" onclick="V1050VirtualAttendance.copyLink('att')">📋 کپی لینک حضور و غیاب</button>
              <button type="button" class="btn gray btn-sm" onclick="window.open('${esc(attLink)}','_blank')">👁️ پیش‌نمایش</button>
            </div>
            <details style="margin-top:8px;padding-top:7px;border-top:1px dashed var(--border)" ${hasAttSched ? 'open' : ''}>
              <summary style="cursor:pointer;font-size:11px;font-weight:800;color:var(--primary)">
                ⏰ زمان‌بندی تاریخ و ساعت حضور و غیاب ${hasAttSched ? `(${fmtJalaliDT(va.attSchedule.startAt) || 'از الان'} تا ${fmtJalaliDT(va.attSchedule.endAt) || 'آزاد'})` : '(اختیاری)'}
              </summary>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:7px">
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
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-bottom:9px">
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
                <span class="chip" style="font-size:10.5px;font-weight:900">${toFa(presentList.length)} حاضر · ${toFa(absentList.length)} غایب</span>
              </div>
              <div style="display:flex;gap:5px;align-items:center">
                <select style="width:auto;padding:4px 7px;font-size:11px" onchange="V1050VirtualAttendance.changeDate(this.value)">
                  ${allDates.map(d => `<option value="${d}" ${d === this.selectedDate ? 'selected' : ''}>📅 ${fmtJalali(d)}</option>`).join('')}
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
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:9px">
              <button type="button" class="btn primary btn-sm" style="flex:1" onclick="V1050VirtualAttendance.applyToClass(true)">✅ ثبت غایبین</button>
              <button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.copyReport()">📋 کپی غایبین</button>
              <button type="button" class="btn gray btn-sm" onclick="V1050VirtualAttendance.openPasteReceipts()">📥 رسید</button>
            </div>
          </div>
        `;
      } else if (this.activeTab === 'homework') {
        const hwLink = this.buildShareLink(s, c, 'hw');
        const subs = [...this.getLiveHwSubs(c)].sort((a, b) => String(a.student_name || '').localeCompare(String(b.student_name || ''), 'fa'));
        const dupHashes = detectDuplicatePhotoOwnersV1060(subs);
        const approvedCount = subs.filter(x => x.status === 'approved').length;
        const firstExp = subs.find(x => x.expires_at)?.expires_at || '';
        const hasHwSched = !!(va.hwSchedule?.startAt || va.hwSchedule?.endAt);
        const pracOn = typeof window.isClassSectionEnabled === 'function' ? window.isClassSectionEnabled(c, 'practical', false) : false;

        const subCardsHtml = subs.map((sub, idx) => {
          const photos = Array.isArray(sub.photos) ? sub.photos : [];
          const hasDup = (Array.isArray(sub.photo_hashes) ? sub.photo_hashes : []).some(h => dupHashes.has(h));
          const stBadge = sub.status === 'approved'
            ? '<span class="v1050-time-ok">✅ تأیید + بایگانی شد</span>'
            : sub.status === 'rejected'
              ? '<span style="background:#FEE2E2;color:#B91C1C;padding:2px 7px;border-radius:999px;font-size:10.5px;font-weight:800">❌ رد شده</span>'
              : '<span class="v1050-time-late">⏳ در انتظار تأیید</span>';
          const thumbs = photos.map((src, pi) => isAudioDataUrl(src) ? `<audio controls preload="none" src="${safeAudioSrc(src)}" style="width:100%;max-width:240px;height:36px"></audio>` : `<img src="${safeImgSrc(src)}" loading="lazy" decoding="async" onclick="V1050VirtualAttendance.openPhotoLightbox('${esc(sub.id)}', ${pi})" style="width:54px;height:54px;object-fit:cover;border-radius:8px;border:1.5px solid var(--border);cursor:pointer">`).join('');
          return `
            <div style="border:1px solid var(--border);border-radius:11px;padding:8px 10px;margin-bottom:7px;background:var(--card)">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
                <b style="font-size:12.5px">${toFa(idx + 1)}. ${esc(sub.student_name)} <span style="font-size:10.5px;color:var(--muted);font-weight:600">(${toFa(sub.submitted_time || '—')})</span></b>
                ${stBadge}
              </div>
              ${hasDup ? '<div style="margin-top:4px;font-size:11px;font-weight:900;color:#DC2626">⚠️ هشدار: یکی از عکس‌ها مشابه عکس دانش‌آموز دیگری است!</div>' : ''}
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;align-items:center">
                ${thumbs || '<span style="font-size:11px;color:var(--muted)">عکسی ثبت نشده</span>'}
                <div style="margin-right:auto;display:flex;gap:4px">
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
              <button type="button" class="btn btn-sm ${va.hwIsOpen ? 'green' : 'danger'}" onclick="V1050VirtualAttendance.toggleSectionOpen('hw')">
                ${va.hwIsOpen ? '🟢 باز است (لمس برای بستن)' : '🔴 بسته است (لمس برای باز کردن)'}
              </button>
            </div>
            <div class="v1050-link-pill"><span>${esc(hwLink)}</span></div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <button type="button" class="btn primary btn-sm" style="flex:1" onclick="V1050VirtualAttendance.copyLink('hw')">📋 کپی لینک ارسال تکلیف</button>
              <button type="button" class="btn gray btn-sm" onclick="window.open('${esc(hwLink)}','_blank')">👁️ پیش‌نمایش</button>
              <button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.openLocalHwArchive()">🗄️ بایگانی گوشی</button>
            </div>
            <details style="margin-top:8px;padding-top:7px;border-top:1px dashed var(--border)" ${hasHwSched ? 'open' : ''}>
              <summary style="cursor:pointer;font-size:11px;font-weight:800;color:var(--primary)">
                ⏰ زمان‌بندی تاریخ و ساعت تکلیف ${hasHwSched ? `(${fmtJalaliDT(va.hwSchedule.startAt) || 'از الان'} تا ${fmtJalaliDT(va.hwSchedule.endAt) || 'آزاد'})` : '(اختیاری)'}
              </summary>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:7px">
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
              <div style="display:grid;grid-template-columns:${va.hw.allowMode === 'photo' ? '1fr' : '1.35fr 1fr'};gap:7px">
                <div>
                  <label style="font-size:10.5px;font-weight:800">نوع پاسخ دانش‌آموز:</label>
                  <select onchange="V1050VirtualAttendance.updateHwField('allowMode', this.value)">
                    <option value="photo" ${va.hw.allowMode === 'photo' ? 'selected' : ''}>📸 فقط عکس تکلیف</option>
                    <option value="voice" ${va.hw.allowMode === 'voice' ? 'selected' : ''}>🎙️ فقط ویس (ضبط زنده بدون انتخاب فایل)</option>
                    <option value="both" ${va.hw.allowMode === 'both' ? 'selected' : ''}>📸🎙️ عکس + ویس ضبط زنده</option>
                  </select>
                </div>
                ${va.hw.allowMode !== 'photo' ? `
                <div>
                  <label style="font-size:10.5px;font-weight:800">سقف زمان ویس:</label>
                  <select onchange="V1050VirtualAttendance.updateHwField('voiceMaxMin', Number(this.value))">
                    ${[1, 2, 3, 5, 10].map(m => `<option value="${m}" ${(va.hw.voiceMaxMin || 10) === m ? 'selected' : ''}>تا ${toFa(m)} دقیقه</option>`).join('')}
                  </select>
                </div>` : ''}
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:7px">
                <div>
                  <label style="font-size:10.5px;font-weight:800">حداکثر عکس:</label>
                  <select id="v1060HwMaxSel" onchange="V1050VirtualAttendance.updateHwField('maxPhotos', Number(this.value))">
                    ${[1,2,3,4,5,6,8,10].map(n => `<option value="${n}" ${(va.hw.maxPhotos || 10) === n ? 'selected' : ''}>${toFa(n)} صفحه</option>`).join('')}
                  </select>
                </div>
                <div>
                  <label style="font-size:10.5px;font-weight:800">نحوه تأیید:</label>
                  <select id="v1060HwAutoSel" onchange="V1050VirtualAttendance.updateHwField('autoApprove', this.value === '1')">
                    <option value="0" ${!va.hw.autoApprove ? 'selected' : ''}>تأیید سریع معلم</option>
                    <option value="1" ${va.hw.autoApprove ? 'selected' : ''}>خودکار</option>
                  </select>
                </div>
              </div>
              <div style="display:grid;grid-template-columns:${(!va.hw.rewardType || va.hw.rewardType === 'positive') ? '1fr' : '2fr 1fr'};gap:7px">
                <div>
                  <label style="font-size:10.5px;font-weight:800">نوع پاداش تکلیف:</label>
                  <select id="v1080HwRewardType" onchange="V1050VirtualAttendance.updateHwField('rewardType', this.value)">
                    <option value="positive" ${(!va.hw.rewardType || va.hw.rewardType === 'positive') ? 'selected' : ''}>➕ مثبت (📡 تکلیف مجازی)</option>
                    <option value="practical_tick" ${va.hw.rewardType === 'practical_tick' ? 'selected' : ''}>☑️ تیک شمارشی کار عملی (تقسیم خودکار نمره)</option>
                    <option value="practical" ${va.hw.rewardType === 'practical' ? 'selected' : ''}>🛠️ نمره مستقیم کار عملی</option>
                    <option value="grade" ${va.hw.rewardType === 'grade' ? 'selected' : ''}>📝 نمره مستقیم جلسه</option>
                  </select>
                </div>
                ${va.hw.rewardType === 'practical_tick' ? `
                <div>
                  <label style="font-size:10.5px;font-weight:800">کل کار عملی ترم:</label>
                  <input id="v1120TickTarget" type="number" step="1" min="1" max="50" value="${va.hw.practicalTickTarget || 5}" onchange="V1050VirtualAttendance.updateHwField('practicalTickTarget', Math.max(1, Number(this.value) || 5))">
                </div>` : (!va.hw.rewardType || va.hw.rewardType === 'positive') ? '' : `
                <div>
                  <label style="font-size:10.5px;font-weight:800">نمره (از ۲۰):</label>
                  <input id="v1080HwRewardScore" type="number" step="0.5" min="0.5" max="20" value="${va.hw.rewardScore || 20}" onchange="V1050VirtualAttendance.updateHwField('rewardScore', Number(this.value) || 20)">
                </div>`}
              </div>
              <label style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border-radius:10px;background:var(--panel);border:1px solid var(--border);cursor:pointer;font-size:11.5px;font-weight:800">
                <span>✅ فقط اسامی حاضرین امروز در لیست تکلیف نمایش داده شوند</span>
                <input type="checkbox" ${va.hw.presentOnly ? 'checked' : ''} onchange="V1050VirtualAttendance.updateHwField('presentOnly', this.checked)" style="width:18px;height:18px;accent-color:var(--primary)">
              </label>
              <label style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border-radius:10px;background:var(--panel);border:1px solid var(--border);cursor:pointer;font-size:11.5px;font-weight:800">
                <span>📡 احتساب نمرات، کار عملی و مثبت‌های مجازی در نمره نهایی کلاس</span>
                <input type="checkbox" ${c.includeVirtualInGrade !== false ? 'checked' : ''} onchange="V1050VirtualAttendance.toggleIncludeVirtualInGrade(this.checked)" style="width:18px;height:18px;accent-color:var(--primary)">
              </label>
              ${va.hw.rewardType === 'practical' ? `<div style="font-size:11px;font-weight:900;color:#15803D;background:#DCFCE7;padding:5px 9px;border-radius:8px">🟢 بخش «کار عملی» برای ${esc(fullTitle)} فعال است ${pracOn ? '✅' : ''}</div>` : ''}
              <button type="button" class="btn green btn-sm" onclick="V1050VirtualAttendance.startNewHomework()">🚀 شروع تکلیف جدید و باز کردن لینک</button>
            </div>
          </div>

          <div class="v1050-box">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:8px">
              <div style="display:flex;align-items:center;gap:6px">
                <b style="font-size:12px;color:var(--primary)">📸 تکالیف ارسال‌شده</b>
                <span class="chip" style="font-size:10.5px;font-weight:900">${toFa(subs.length)} ارسال · ${toFa(approvedCount)} تأیید</span>
              </div>
              <button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.refreshHomework()">🔄 دریافت تکالیف</button>
            </div>
            <div style="max-height:240px;overflow-y:auto">${subCardsHtml}</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:9px">
              <button type="button" class="btn primary btn-sm" style="flex:1" onclick="V1050VirtualAttendance.approveAllHomework(false)">✅ تأیید همه و ذخیره در بایگانی</button>
              <button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.openMissingHwReport()">❌ گزارش ننوشته‌ها</button>
              <button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.copyHwReport()">📋 کپی ننوشته‌ها</button>
              ${approvedCount > 0 ? `<button type="button" class="btn gray btn-sm" onclick="V1050VirtualAttendance.purgeApprovedNow()">🗑️ پاک‌سازی سرور</button>` : ''}
            </div>
          </div>
        `;
      } else if (this.activeTab === 'register') {
        const regLink = this.buildShareLink(s, c, 'reg');
        const regs = this.getLiveRegs(c);
        const pendingCnt = regs.filter(x => x.status === 'pending').length;
        const approvedCnt = regs.filter(x => x.status === 'approved').length;
        const regCardsHtml = regs.map((reg, idx) => {
          const already = this.isAlreadyInClassV1070(c, reg.first_name, reg.last_name);
          const stBadge = reg.status === 'approved' ? '<span class="v1050-time-ok">✅ به کلاس اضافه شد</span>'
            : reg.status === 'rejected' ? '<span style="background:#FEE2E2;color:#B91C1C;padding:2px 7px;border-radius:999px;font-size:10.5px;font-weight:800">❌ رد شده</span>'
            : already ? '<span style="background:#FEF3C7;color:#B45309;padding:2px 7px;border-radius:999px;font-size:10.5px;font-weight:800">⚠️ قبلاً ثبت شده</span>'
            : '<span class="v1050-time-late">🆕 در انتظار تأیید</span>';
          return `
            <div style="border:1px solid var(--border);border-radius:11px;padding:9px 10px;margin-bottom:7px;background:var(--card)">
              <div style="display:flex;gap:9px;align-items:center">
                <div style="width:46px;height:46px;border-radius:11px;background:var(--panel);display:flex;align-items:center;justify-content:center;overflow:hidden;flex-shrink:0;font-size:20px">
                  ${safeImgSrc(reg.photo) ? `<img src="${safeImgSrc(reg.photo)}" loading="lazy" decoding="async" style="width:100%;height:100%;object-fit:cover">` : '👤'}
                </div>
                <div style="flex:1;min-width:0">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:5px;flex-wrap:wrap">
                    <b style="font-size:12.5px">${toFa(idx + 1)}. ${esc(reg.last_name)} ${esc(reg.first_name)}</b>
                    ${stBadge}
                  </div>
                  <div style="font-size:11px;color:var(--muted);margin-top:3px;line-height:1.6">
                    پدر: ${esc(reg.father_name || '—')} · 📱 ${toFa(reg.phone || '—')} · 🎂 ${toFa(reg.birth_date || '—')}
                  </div>
                  ${reg.medical_note ? `<div style="font-size:11px;color:#B91C1C;font-weight:800;margin-top:2px">🏥 ${esc(reg.medical_note)}</div>` : ''}
                  ${reg.interests ? `<div style="font-size:11px;color:var(--primary);margin-top:2px">❤️ ${esc(reg.interests)}</div>` : ''}
                </div>
              </div>
              ${reg.status === 'pending' ? `
                <div style="display:flex;gap:5px;margin-top:7px;justify-content:flex-end">
                  ${!already ? `<button type="button" class="btn green btn-sm" onclick="V1050VirtualAttendance.setRegistrationStatus('${esc(reg.id)}','approved')">✅ تأیید و افزودن به کلاس</button>` : ''}
                  <button type="button" class="btn danger btn-sm" onclick="V1050VirtualAttendance.setRegistrationStatus('${esc(reg.id)}','rejected')">❌ رد</button>
                </div>
              ` : ''}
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
              <button type="button" class="btn gray btn-sm" onclick="window.open('${esc(regLink)}','_blank')">👁️ پیش‌نمایش</button>
            </div>
          </div>

          <div class="v1050-box">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:8px">
              <div style="display:flex;align-items:center;gap:6px">
                <b style="font-size:12px;color:var(--primary)">🎓 درخواست‌های ثبت‌نام</b>
                <span class="chip" style="font-size:10.5px;font-weight:900">${toFa(pendingCnt)} جدید · ${toFa(approvedCnt)} تأیید</span>
              </div>
              <button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.refreshRegistrations()">🔄 دریافت ثبت‌نام‌ها</button>
            </div>
            <div style="max-height:260px;overflow-y:auto">${regCardsHtml}</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:9px">
              <button type="button" class="btn primary btn-sm" style="flex:1" onclick="V1050VirtualAttendance.approveAllRegistrations()">✅ تأیید همه و افزودن به کلاس</button>
              ${approvedCnt > 0 ? `<button type="button" class="btn gray btn-sm" onclick="V1050VirtualAttendance.purgeApprovedRegsNow()">🗑️ پاک‌سازی سرور</button>` : ''}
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
              <button type="button" class="btn gray btn-sm" onclick="window.open('${esc(repLink)}','_blank')">👁️ پیش‌نمایش</button>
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
              <button type="button" class="btn soft btn-sm" onclick="V1050VirtualAttendance.fetchDeviceLocksFromSupabase(V1050VirtualAttendance.getContext().c, false).then(()=>V1050VirtualAttendance.renderModal(true))">🔄 بروزرسانی لیست</button>
            </div>
            <div style="max-height:220px;overflow-y:auto">${lockRowsHtml}</div>
            ${locks.length > 0 ? `<button type="button" class="btn danger btn-sm" style="width:100%;margin-top:8px" onclick="V1050VirtualAttendance.unlockAllDevices()">🔓 آزادسازی قفل همه دانش‌آموزان کلاس</button>` : ''}
          </div>
        `;
      }

      else if (this.activeTab === 'exam') {
        tabBodyHtml = this.renderOnlineExamTabBody(s, c, va);
      }

      openModal(hdr + tabsHtml + tabBodyHtml, { resetStack: true });
      if (preserveScroll && sheetEl) {
        requestAnimationFrame(() => { sheetEl.scrollTop = prevScrollTop; });
      }
    }
  };

  window.V1050VirtualAttendance = V1050VirtualAttendance;
  window.V1090HwArchiveDB = V1090HwArchiveDB;
  window.formatFullClassTitleV1090 = formatFullClassTitleV1090;
  window.formatLastFirstNameV1090 = formatLastFirstNameV1090;
  window.sortStudentsFaLastFirst = sortStudentsFaLastFirst;
  window.isVirtualSessionDateV1060 = isVirtualSessionDateV1060;
  window.syncVirtualLogsToClassAttendanceV1050 = syncVirtualLogsToClassAttendanceV1050;
  window.awardVirtualHomeworkPositiveV1060 = awardVirtualHomeworkPositiveV1060;
  window.revokeVirtualHomeworkPositiveV1064 = revokeVirtualHomeworkPositiveV1064;
  window.detectDuplicatePhotoOwnersV1060 = detectDuplicatePhotoOwnersV1060;
  window.parseBulkReceiptsV1050 = parseBulkReceiptsV1050;

  // v13.0.46: ورود خودکار و بلافاصله حاضری‌های مجازی هنگام باز کردن «لیست امروز»
  if (typeof window.openTodayList === 'function' && !window.__v1121TodayAutoSyncHooked) {
    const _origOpenTodayV1121 = window.openTodayList;
    window.openTodayList = function(sid, cid) {
      const r = _origOpenTodayV1121.apply(this, arguments);
      try {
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
      } catch (_) {}
      return r;
    };
    window.__v1121TodayAutoSyncHooked = true;
  }

  // فرمت‌کننده خلاصه تنظیمات نمره‌دهی هر کلاس برای نمایش در تنظیمات
  window.formatClassGradingBadgeV1120 = function(cls) {
    if (!cls) return '';
    try {
      const secs = cls.gradingConfig?.sections;
      if (Array.isArray(secs) && secs.length) {
        const parts = secs.filter(s => s && s.enabled).map(s => `${s.title || s.key} (${toFa(s.maxScore || 20)})`);
        return parts.length ? ('⚙️ ' + parts.join(' · ')) : '⚙️ تنظیمات پیش‌فرض (۲۰)';
      }
      const cap = cls.maxScoreCap || 20;
      const pracOn = typeof window.isClassSectionEnabled === 'function' && window.isClassSectionEnabled(cls, 'practical', false);
      return `⚙️ سقف ${toFa(cap)} · کار عملی: ${pracOn ? 'روشن' : 'خاموش'}`;
    } catch (_) { return ''; }
  };

  // همگام‌سازی خودکار لیست حاضرین با لینک تکلیف هنگام زدن حاضری دستی در لیست امروز
  if (typeof window.inlAtt === 'function' && !window.__v1120InlAttHooked) {
    const _origInlAttV1120 = window.inlAtt;
    let _attSyncTmr = null;
    window.inlAtt = function(sid, cid, stid) {
      const r = _origInlAttV1120.apply(this, arguments);
      try {
        const s = typeof findSchool === 'function' ? findSchool(sid) : null;
        const c = typeof findClass === 'function' ? findClass(sid, cid) : null;
        if (s && c && c.virtualAttendance?.hw?.presentOnly) {
          clearTimeout(_attSyncTmr);
          _attSyncTmr = setTimeout(() => V1050VirtualAttendance.publishConfigToSupabase(s, c, true), 450);
        }
      } catch (_) {}
      return r;
    };
    window.__v1120InlAttHooked = true;
  }
})();


/* === Module: v1100FrozenTermsEngine === */
/* ==================== v13.0.46: موتور فریز هوشمند ترم‌ها (بدون تکرار عکس + تغذیه از ترم فعال/سرور + حالت فقط خواندنی) ==================== */
(function() {
  'use strict';

  function toFa(v) { return String(v ?? '').replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]); }
  function esc(s) { return String(s ?? '').replace(/[&<>"']/g, m => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[m])); }
  function fmtDateFa(iso) {
    try { return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { day: '2-digit', month: 'long', year: 'numeric' }).format(new Date(iso)); }
    catch (_) { return toFa(iso || ''); }
  }

  // قفل ایمن ذخیره در حالت فریز‌شده تا هیچ‌وقت دیتای فریز‌شده روی ترم فعال ذخیره نشود
  if (typeof window.savePersistent === 'function' && !window.__v1100SaveGuarded) {
    const _origSavePersistent = window.savePersistent;
    window.savePersistent = async function(...args) {
      if (window.__V1100_FROZEN_ACTIVE) {
        return { ok: false, frozen: true, error: 'آرشیو فریز‌شده فقط خواندنی است.' };
      }
      return _origSavePersistent.apply(this, args);
    };
    try { savePersistent = window.savePersistent; } catch (_) {}
    window.__v1100SaveGuarded = true;
  }

  function ensureFrozenBanner() {
    let el = document.getElementById('v1100FrozenBanner');
    if (!el) {
      el = document.createElement('div');
      el.id = 'v1100FrozenBanner';
      document.body.prepend(el);
    }
    return el;
  }

  // ساخت کپی فریز‌شده فوق‌سبک (بدون ذخیره مجدد هیچ عکس base64!)
  function buildLightweightFrozenSchools(schools) {
    const cleanSchools = JSON.parse(JSON.stringify(schools || []));
    let classCount = 0, studentCount = 0, gradeCount = 0;
    cleanSchools.forEach(s => {
      if (s.photo && String(s.photo).startsWith('data:')) { s._photoRef = 'school_' + s.id; s.photo = ''; }
      (s.classes || []).forEach(c => {
        classCount++;
        if (Array.isArray(c.photos)) c.photos = [];
        if (c.virtualAttendance && c.virtualAttendance.hw) c.virtualAttendance.hw.submissions = [];
        (c.students || []).forEach(st => {
          studentCount++;
          if (st.photo && String(st.photo).startsWith('data:')) {
            st._photoRef = String(st.id);
            st.photo = ''; // هرگز عکس حجیم دوباره ذخیره نشود
          } else if (st._photoHash) {
            st._photoRef = String(st.id);
          }
          if (Array.isArray(st.grades)) gradeCount += st.grades.length;
        });
      });
    });
    return {
      schools: cleanSchools,
      stats: { schools: cleanSchools.length, classes: classCount, students: studentCount, grades: gradeCount }
    };
  }

  // صفر کردن نمرات، حضور و غیاب و مثبت/منفی‌ها برای شروع نیمسال جدید (با حفظ کامل مدارس، کلاس‌ها، دانش‌آموزان و عکس‌ها)
  function resetActiveSchoolsForNextTerm(schools, nextTermName) {
    (schools || []).forEach(s => {
      (s.classes || []).forEach(c => {
        c.currentTermName = nextTermName;
        c.attendance = {};
        c.termScores = {};
        c.contExamScores = {};
        c.sessionNotes = {};
        if (Array.isArray(c.practicalWorks)) {
          c.practicalWorks = [];
        }
        if (c.virtualAttendance && typeof c.virtualAttendance === 'object') {
          c.virtualAttendance.logs = {};
        }
        (c.students || []).forEach(st => {
          st.grades = [];
          st.behavior = { positives: [], negatives: [] };
          st.behaviors = { positives: [], negatives: [] };
        });
      });
    });
  }

  const V1100FrozenTerms = {
    _liveSchoolsBackup: null,
    _liveTermNameBackup: '',
    _activeFrozenId: null,

    ensureStore() {
      if (typeof db === 'undefined' || !db) return [];
      if (!Array.isArray(db.frozenTerms)) db.frozenTerms = [];
      return db.frozenTerms;
    },

    buildPhotoMapFromLive(liveSchools) {
      const map = new Map();
      (liveSchools || []).forEach(s => {
        if (s.photo) map.set('school_' + s.id, s.photo);
        (s.classes || []).forEach(c => {
          (c.students || []).forEach(st => {
            if (st.photo) map.set(String(st.id), st.photo);
          });
        });
      });
      return map;
    },

    // تغذیه دولایه عکس‌ها: ۱) از حافظه ترم فعال (آنی و آفلاین) ۲) در صورت حذف در سال‌های بعد، از باکت student-photos سرور Supabase
    hydrateFrozenPhotos(frozenSchools, liveSchools) {
      const photoMap = this.buildPhotoMapFromLive(liveSchools);
      const missingForCloud = [];
      const cloned = JSON.parse(JSON.stringify(frozenSchools || []));
      cloned.forEach(s => {
        if (!s.photo && s._photoRef && photoMap.has(s._photoRef)) s.photo = photoMap.get(s._photoRef);
        (s.classes || []).forEach(c => {
          (c.students || []).forEach(st => {
            const ref = String(st._photoRef || st.id || '');
            if (!st.photo && ref && photoMap.has(ref)) {
              st.photo = photoMap.get(ref);
            } else if (!st.photo && ref) {
              missingForCloud.push(st);
            }
          });
        });
      });
      // تغذیه پس‌زمینه از سرور Supabase فقط برای دانش‌آموزانی که دیگر در ترم فعال نیستند
      if (missingForCloud.length && window.SupabaseCloudSync && typeof window.SupabaseCloudSync.downloadStudentPhotoUrl === 'function') {
        missingForCloud.slice(0, 60).forEach(st => {
          Promise.resolve(window.SupabaseCloudSync.downloadStudentPhotoUrl(st.id)).then(url => {
            if (url && window.__V1100_FROZEN_ACTIVE) { st.photo = url; }
          }).catch(() => {});
        });
      }
      return cloned;
    },

    openFreezeWizard() {
      if (window.__V1100_FROZEN_ACTIVE) {
        if (typeof toast === 'function') toast('ابتدا از حالت فریز‌شده به ترم فعال برگردید.');
        return;
      }
      const curName = db.activeTermName || 'نیمسال اول ۱۴۰۵-۱۴۰۶';
      const suggestedNext = curName.includes('اول') ? curName.replace('اول', 'دوم') : 'نیمسال جدید';
      const hdr = typeof formHeader === 'function' ? formHeader('🧊 فریز کامل ترم فعلی و شروع ترم جدید') : '<h3>🧊 فریز ترم</h3>';
      openModal(hdr + `
        <div class="v1050-box" style="background:#F0F9FF;border-color:#7DD3FC;color:#0C4A6E;font-size:12px;line-height:1.7">
          <b>✨ فریز هوشمند بدون سنگین شدن برنامه:</b> کل مدارس، کلاس‌ها، دانش‌آموزان، نمرات و غیبت‌های ترم فعلی به‌صورت <b>فقط خواندنی</b> بایگانی می‌شوند (بدون تکرار فایل عکس‌ها). در ترم جدید، همه کلاس‌ها و دانش‌آموزان با عکس‌هایشان سر جایشان می‌مانند و فقط نمرات و حضور برای نیمسال جدید صفر می‌شود.
        </div>
        <div class="field" style="margin-top:8px">
          <label>🏷️ نام ترمِ در حال بایگانی (فریز):</label>
          <input id="v1100ArchiveTermName" type="text" value="${esc(curName)}">
        </div>
        <div class="field" style="margin-top:8px">
          <label>🚀 نام ترم جدید (که الان شروع می‌شود):</label>
          <input id="v1100NextTermName" type="text" value="${esc(suggestedNext)}">
        </div>
        <div class="field" style="margin-top:8px">
          <label>📝 یادداشت یادگاری این ترم (اختیاری):</label>
          <textarea id="v1100ArchiveNote" rows="2" placeholder="مثلاً: ترم بسیار عالی و پرانرژی با بچه‌های هفتم و نهم..."></textarea>
        </div>
        <div class="formactions" style="margin-top:12px">
          <button type="button" class="btn primary" onclick="V1100FrozenTerms.executeFreezeAndStartNext()">🧊 فریز ترم فعلی و شروع ترم جدید</button>
          <button type="button" class="btn gray" onclick="closeModal()">انصراف</button>
        </div>
      `);
    },

    executeFreezeAndStartNext() {
      const archiveName = (document.getElementById('v1100ArchiveTermName')?.value || '').trim() || (db.activeTermName || 'ترم بایگانی‌شده');
      const nextName = (document.getElementById('v1100NextTermName')?.value || '').trim() || 'ترم جدید';
      const note = (document.getElementById('v1100ArchiveNote')?.value || '').trim();

      const built = buildLightweightFrozenSchools(db.schools || []);
      const approxKB = Math.max(1, Math.round(JSON.stringify(built.schools).length / 1024));
      const store = this.ensureStore();
      store.unshift({
        id: 'frz_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        termName: archiveName,
        archivedAt: new Date().toISOString(),
        note,
        approxKB,
        stats: built.stats,
        schools: built.schools
      });

      resetActiveSchoolsForNextTerm(db.schools || [], nextName);
      db.activeTermName = nextName;
      if (typeof closeModal === 'function') closeModal();
      if (typeof save === 'function') save();
      else if (typeof savePersistent === 'function') savePersistent();
      if (typeof toast === 'function') toast(`🧊 «${archiveName}» با حجم فقط ${toFa(approxKB)} کیلوبایت فریز شد و «${nextName}» شروع شد!`);
    },

    enterFrozenTerm(frozenId) {
      const store = this.ensureStore();
      const item = store.find(x => x.id === frozenId);
      if (!item) return;
      if (!window.__V1100_FROZEN_ACTIVE) {
        this._liveSchoolsBackup = db.schools;
        this._liveTermNameBackup = db.activeTermName || '';
      }
      this._activeFrozenId = frozenId;
      window.__V1100_FROZEN_ACTIVE = true;
      db.schools = this.hydrateFrozenPhotos(item.schools, this._liveSchoolsBackup);
      db.activeTermName = item.termName;
      document.body.classList.add('v1100-frozen-mode');

      const banner = ensureFrozenBanner();
      banner.innerHTML = `
        <div style="font-size:12px;font-weight:900;line-height:1.5">
          🧊 آرشیو فریز‌شده (فقط خواندنی): <span>${esc(item.termName)}</span>
        </div>
        <button type="button" class="btn primary btn-sm" style="background:#FFFFFF;color:#0369A1;border:none;font-weight:900" onclick="V1100FrozenTerms.exitFrozenTerm()">↩️ بازگشت به ترم فعال</button>
      `;

      if (typeof renderSchools === 'function') renderSchools();
      if (typeof showView === 'function') showView('schools');
      if (typeof toast === 'function') toast(`🧊 وارد آرشیو فریز‌شده «${item.termName}» شدید (فقط خواندنی).`);
    },

    exitFrozenTerm() {
      if (!window.__V1100_FROZEN_ACTIVE) return;
      if (this._liveSchoolsBackup) {
        db.schools = this._liveSchoolsBackup;
        db.activeTermName = this._liveTermNameBackup;
      }
      this._liveSchoolsBackup = null;
      this._activeFrozenId = null;
      window.__V1100_FROZEN_ACTIVE = false;
      document.body.classList.remove('v1100-frozen-mode');
      if (typeof renderAll === 'function') renderAll();
      if (typeof showView === 'function') showView('termsView');
      if (typeof toast === 'function') toast('✅ به ترم فعال بازگشتید.');
    },

    deleteFrozenTerm(frozenId) {
      if (window.__V1100_FROZEN_ACTIVE) return;
      const store = this.ensureStore();
      const item = store.find(x => x.id === frozenId);
      if (!item) return;
      if (!confirm(`آیا از حذف آرشیو فریز‌شده «${item.termName}» مطمئن هستید؟`)) return;
      db.frozenTerms = store.filter(x => x.id !== frozenId);
      if (typeof save === 'function') save();
      if (typeof renderTermsView === 'function') renderTermsView();
      if (typeof toast === 'function') toast('🗑️ آرشیو فریز‌شده حذف شد.');
    },

    renderFrozenTermsIntoView() {
      const ovBox = document.getElementById('termsManagementOverview');
      const listBox = document.getElementById('pastTermsListContainer');
      if (!listBox) return;

      // اتصال دکمه «شروع ترم جدید» به ویزارد فریز هوشمند نسخه ۱۱
      if (ovBox) {
        const startBtn = ovBox.querySelector('button[onclick*="openNewTermModal"]');
        if (startBtn) {
          startBtn.setAttribute('onclick', 'V1100FrozenTerms.openFreezeWizard()');
          startBtn.innerHTML = '🧊 فریز ترم فعلی و شروع ترم جدید (بدون تکرار عکس)';
        }
      }

      const store = this.ensureStore();
      if (!store.length) return;

      const cardsHtml = store.map(item => `
        <div class="v1100-frozen-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:5px">
            <b style="font-size:14px;color:var(--primary)">🧊 ${esc(item.termName)}</b>
            <span class="chip" style="font-size:10.5px;font-weight:900">فقط خواندنی · ${toFa(item.approxKB || 1)} KB</span>
          </div>
          <div class="muted" style="font-size:11.5px;margin-bottom:6px">
            📅 بایگانی در ${fmtDateFa(item.archivedAt)} · 🏫 ${toFa(item.stats?.schools || 0)} مدرسه · 🚪 ${toFa(item.stats?.classes || 0)} کلاس · 👨‍🎓 ${toFa(item.stats?.students || 0)} دانش‌آموز
          </div>
          ${item.note ? `<div style="font-size:11.5px;padding:6px 9px;border-radius:8px;background:var(--panel);margin-bottom:8px">📝 ${esc(item.note)}</div>` : ''}
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="btn primary btn-sm" style="flex:1" onclick="V1100FrozenTerms.enterFrozenTerm('${esc(item.id)}')">👁️ ورود و مشاهده کامل (فریز‌شده)</button>
            <button type="button" class="btn danger btn-sm" onclick="V1100FrozenTerms.deleteFrozenTerm('${esc(item.id)}')">🗑️ حذف</button>
          </div>
        </div>
      `).join('');

      listBox.innerHTML = `
        <div style="margin-bottom:10px">
          <b style="font-size:13.5px;color:var(--primary);display:block;margin-bottom:8px">🧊 آرشیو ترم‌های فریز‌شده (${toFa(store.length)} ترم)</b>
          ${cardsHtml}
        </div>
      `;
    }
  };

  // قلاب کردن renderTermsView برای نمایش کارت‌های فریز‌شده
  if (typeof window.renderTermsView === 'function') {
    const _origRenderTermsV11 = window.renderTermsView;
    window.renderTermsView = function(...args) {
      const r = _origRenderTermsV11.apply(this, args);
      try { V1100FrozenTerms.renderFrozenTermsIntoView(); } catch (_) {}
      return r;
    };
  }

  window.V1100FrozenTerms = V1100FrozenTerms;
  window.buildLightweightFrozenSchools = buildLightweightFrozenSchools;
  window.resetActiveSchoolsForNextTerm = resetActiveSchoolsForNextTerm;
})();


/* === Module: v1130CoreEnhancements === */
(function() {
  'use strict';

  function toFaDigitsV1130(v) {
    const map = '۰۱۲۳۴۵۶۷۸۹';
    return String(v ?? '').replace(/\d/g, d => map[+d]);
  }

  // ==================== ۱. به‌روزرسانی خودکار تاریخ کسری شمسی ====================
  function computeJalaliDayMonthV1130(dateObj) {
    const d = dateObj instanceof Date ? dateObj : new Date();
    try {
      const parts = new Intl.DateTimeFormat('en-US-u-ca-persian', { day: 'numeric', month: 'numeric' }).formatToParts(d);
      const dayPart = parts.find(p => p.type === 'day')?.value || '';
      const monthPart = parts.find(p => p.type === 'month')?.value || '';
      if (dayPart && monthPart) {
        return { day: toFaDigitsV1130(dayPart), month: toFaDigitsV1130(monthPart), rawDay: Number(dayPart), rawMonth: Number(monthPart) };
      }
    } catch (_) {}
    try {
      const s = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { day: 'numeric', month: 'numeric' }).format(d);
      const nums = s.match(/[۰-۹0-9]+/g) || [];
      if (nums.length >= 2) return { day: toFaDigitsV1130(nums[1]), month: toFaDigitsV1130(nums[0]), rawDay: 0, rawMonth: 0 };
    } catch (_) {}
    return { day: toFaDigitsV1130(d.getDate()), month: toFaDigitsV1130(d.getMonth() + 1), rawDay: d.getDate(), rawMonth: d.getMonth() + 1 };
  }

  function updateFractionalJalaliDateV1130() {
    const dayEl = document.getElementById('v1130FracDay');
    const monthEl = document.getElementById('v1130FracMonth');
    if (!dayEl || !monthEl) return;
    const jm = computeJalaliDayMonthV1130(new Date());
    dayEl.textContent = jm.day;
    monthEl.textContent = jm.month;
  }

  window.computeJalaliDayMonthV1130 = computeJalaliDayMonthV1130;
  window.updateFractionalJalaliDateV1130 = updateFractionalJalaliDateV1130;

  // v13.0.46: همگام‌سازی خودکار و بی‌صدای گزارش آنلاین دانش‌آموز هنگام ذخیره هرگونه تغییر نمره، حضور یا تنظیمات
  if (typeof window.savePersistent === 'function' && !window.__v1230AutoReportSyncHooked) {
    window.__v1230AutoReportSyncHooked = true;
    const _origSavePersV1230 = window.savePersistent;
    window.savePersistent = function() {
      const res = _origSavePersV1230.apply(this, arguments);
      try {
        if (window.V1050VirtualAttendance && typeof window.V1050VirtualAttendance.scheduleAutoReportSync === 'function') {
          window.V1050VirtualAttendance.scheduleAutoReportSync();
        }
      } catch (_) {}
      return res;
    };
    try { savePersistent = window.savePersistent; } catch (_) {}
  }


  // ==================== v13.0.46: راهنمای دقیق و یکپارچه ضرایب و قوانین نمره‌دهی کلاس ====================
  window.buildRealClassGradingGuideV1150 = function(cls) {
    const toFaNum = (v) => String(v ?? '').replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[+d]);
    const cfg = (window.CentralGradeEngine && typeof window.CentralGradeEngine.ensureConfig === 'function' && cls)
      ? window.CentralGradeEngine.ensureConfig(cls)
      : (cls?.gradingConfig || {});
    const totalMax = Math.max(1, Number(cfg.totalMaxScore || cls?.maxScoreCap || 20));
    const secs = Array.isArray(cfg.sections) ? cfg.sections : [];
    const enabledSecs = secs.filter(s => s && s.enabled);

    const pracSec = enabledSecs.find(s => s.key === 'practical' || s.id === 'practical');
    const termSec = enabledSecs.find(s => s.key === 'final_exam' || s.id === 'final_exam');
    const pracEnabled = Boolean(pracSec && Number(pracSec.maxScore || 0) > 0);
    const termEnabled = Boolean(termSec && Number(termSec.maxScore || 0) > 0);

    const modeLbl = cfg.calculationMode === 'direct_sum' ? 'جمع مستقیم بخش‌ها' : 'میانگین وزنی';
    const secParts = enabledSecs.length
      ? enabledSecs.map(s => {
          const wPart = (cfg.calculationMode !== 'direct_sum' && Number(s.weight) > 0) ? ` [ضریب ${toFaNum(s.weight)}]` : '';
          return `${s.title || s.key} (${toFaNum(s.maxScore || totalMax)}${wPart})`;
        })
      : [`نمره مستمر (${toFaNum(totalMax)})`];

    const beh = cfg.behaviorConfig || {};
    const posVal = Number(beh.positiveValue ?? 0.25);
    const negVal = Number(beh.negativeValue ?? 0.5);
    const maxNeg = Number(beh.maxNegativesAllowed ?? beh.maxNegAllowed ?? 2);
    const bonusNoNeg = Number(beh.bonusNoNegative ?? beh.bonusNoNeg ?? 0.5);
    const behParts = [];
    if (cfg.includeBehaviorInFinal !== false) {
      if (posVal > 0) behParts.push(`هر مثبت +${toFaNum(posVal)}`);
      if (bonusNoNeg > 0) behParts.push(`پاداش بدون منفی +${toFaNum(bonusNoNeg)}`);
      if (negVal > 0) behParts.push(`منفی مجاز ${toFaNum(maxNeg)} (کسر ${toFaNum(negVal)})`);
    } else {
      behParts.push('تأثیر مثبت/منفی در نمره: خاموش');
    }

    const zeroOff = (typeof localStorage !== 'undefined' && localStorage.getItem('rule_include_zero_score') === '0');
    const zeroText = zeroOff ? 'نمره صفر در میانگین بی‌اثر است' : 'نمره صفر در میانگین لحاظ می‌شود';
    const summaryText = `سقف ${toFaNum(totalMax)} (${modeLbl}) · بخش‌های فعال: ${secParts.join(' + ')} | ${behParts.join(' · ')}${zeroOff ? ' · نمره صفر بی‌اثر' : ''}`;

    return {
      totalMax, modeLbl, pracEnabled, termEnabled,
      pracMax: pracEnabled ? Number(pracSec.maxScore || 0) : 0,
      termMax: termEnabled ? Number(termSec.maxScore || 0) : 0,
      sections: secParts, behaviorText: behParts.join(' · '),
      zeroRuleText: zeroText, summaryText
    };
  };


  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', updateFractionalJalaliDateV1130);
  } else {
    updateFractionalJalaliDateV1130();
  }
  setInterval(updateFractionalJalaliDateV1130, 60000);

  // ==================== ۲. پشته هوشمند بازگشت پنجره‌ها + حذف دکمه «بستن» تکراری ====================
  window._v1130ModalStack = window._v1130ModalStack || [];

  function extractSheetTitleV1130(sheetEl) {
    const h2 = sheetEl?.querySelector('.sheethead h2');
    return h2 ? String(h2.textContent || '').trim() : '';
  }

  function decorateModalLayerV1130(sheetEl) {
    if (!sheetEl) return;
    const closeBtn = sheetEl.querySelector('.sheethead button.close');
    const stackLen = window._v1130ModalStack.length;
    if (closeBtn) {
      if (stackLen > 0) {
        closeBtn.textContent = '→';
        closeBtn.title = 'بازگشت به پنجره قبلی';
        closeBtn.classList.add('v1130-back-btn');
      } else {
        closeBtn.textContent = '×';
        closeBtn.title = 'بستن';
        closeBtn.classList.remove('v1130-back-btn');
      }
      // حذف دکمه‌های «بستن» تکراری ته پنجره‌هایی که همین الان × بالا دارند (بدون دست زدن به «انصراف» یا فرم‌های ذخیره)
      const btns = Array.from(sheetEl.querySelectorAll('button'));
      btns.forEach(b => {
        if (b === closeBtn) return;
        const txt = String(b.textContent || '').trim();
        const oc = String(b.getAttribute('onclick') || '').trim();
        if ((txt === 'بستن' || txt === 'بستن و بازگشت') && /^closeModal\s*\(\s*\)\s*;?$/.test(oc)) {
          const parent = b.parentElement;
          b.remove();
          if (parent && parent.classList.contains('formactions') && parent.children.length === 0) {
            parent.remove();
          }
        }
      });
    }
  }

  if (typeof window.openModal === 'function' && !window.__v1130ModalStackHooked) {
    window.__v1130ModalStackHooked = true;
    const _origOpenModal = window.openModal;
    const _origCloseModal = window.closeModal;

    window.openModal = function(h, opts) {
      const m = document.getElementById('modal');
      const s = document.getElementById('sheet');
      const options = (opts && typeof opts === 'object') ? opts : {};
      if (m && s) {
        if (!m.classList.contains('show') || options.resetStack) {
          window._v1130ModalStack = [];
        } else if (!options.replace) {
          const curTitle = extractSheetTitleV1130(s);
          const tmp = document.createElement('div');
          tmp.innerHTML = String(h || '');
          const nextTitle = extractSheetTitleV1130(tmp);
          // اگر پنجره جدید عنوان متفاوتی دارد (پنجره تودرتو)، گره‌های زنده DOM قبلی را حفظ کن تا Event Listenerها و مقادیر ورودی از بین نروند
          if (s.childNodes.length > 0 && s.innerHTML.trim() && (!nextTitle || nextTitle !== curTitle)) {
            const frag = document.createDocumentFragment();
            while (s.firstChild) frag.appendChild(s.firstChild);
            window._v1130ModalStack.push({
              fragment: frag,
              scrollTop: s.scrollTop || 0,
              title: curTitle
            });
            if (window._v1130ModalStack.length > 10) window._v1130ModalStack.shift();
          }
        }
      }
      const res = _origOpenModal.call(this, h);
      if (s) decorateModalLayerV1130(s);
      return res;
    };

    window.closeModal = function(forceAll) {
      const m = document.getElementById('modal');
      const s = document.getElementById('sheet');
      if (!forceAll && m && s && m.classList.contains('show') && window._v1130ModalStack.length > 0) {
        const prev = window._v1130ModalStack.pop();
        s.innerHTML = '';
        if (prev.fragment) s.appendChild(prev.fragment);
        decorateModalLayerV1130(s);
        requestAnimationFrame(() => { s.scrollTop = prev.scrollTop || 0; });
        return;
      }
      window._v1130ModalStack = [];
      if (window.V1050VirtualAttendance && typeof window.V1050VirtualAttendance.stopAutoPolling === 'function') {
        window.V1050VirtualAttendance.stopAutoPolling();
      }
      return _origCloseModal.call(this);
    };

    try { openModal = window.openModal; closeModal = window.closeModal; } catch (_) {}
  }
})();


/* v13.0.46 (فاز ۴): موتور یکپارچه و شیک انتخاب کلاس (تک‌انتخابی و چندانتخابی با جزئیات کامل پایه، درس و تعداد نفر) */
window.DamClassPicker = (function () {
  const RECENT_KEY = 'dam_recent_classes_v1312';
  let _state = null;

  const escStr = (v) => String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const faNum = (n) => String(n ?? 0).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
  const subjClass = (sub) => {
    const t = String(sub || '');
    if (/قرآن|دینی|پیام|هدیه|معارف/.test(t)) return 'subj-emerald';
    if (/ریاضی|فیزیک|شیمی|علوم|هندسه/.test(t)) return 'subj-blue';
    if (/عربی|انگلیسی|زبان|ادبیات|فارسی/.test(t)) return 'subj-purple';
    return 'subj-amber';
  };

  function formatClassLabel(cl) {
    const gr = String(cl?.grade || '').trim();
    const nm = String(cl?.name || '').trim();
    if (gr && nm && !nm.includes(gr)) return `${gr} ${nm}`;
    return nm || gr || 'کلاس';
  }

  function syncUI() {
    if (!_state) return;
    const set = new Set(_state.selected);
    document.querySelectorAll('#damUniClsPicker .dam-cls-card, #damUniClsPicker .dam-cls-recent-chip').forEach(el => {
      el.classList.toggle('active', set.has(el.getAttribute('data-cls-val')));
    });
    if (_state.mode === 'multi') {
      document.querySelectorAll('#damUniClsPicker .dam-cls-selall-btn').forEach(btn => {
        const sid = btn.getAttribute('data-selall-sid');
        const cards = Array.from(document.querySelectorAll(`#damUniClsPicker .dam-cls-card[data-school-id="${sid}"]`));
        const allOn = cards.length > 0 && cards.every(c => set.has(c.getAttribute('data-cls-val')));
        btn.textContent = allOn ? 'لغو همه' : 'انتخاب همه';
        btn.classList.toggle('all-selected', allOn);
      });
      const cntEl = document.getElementById('damUniSelCountChip');
      if (cntEl) cntEl.textContent = `انتخاب‌شده: ${faNum(_state.selected.length)} کلاس`;
    }
    const okBtn = document.getElementById('damUniConfirmBtn');
    if (okBtn) {
      okBtn.disabled = _state.selected.length === 0;
      if (_state.mode === 'multi') {
        okBtn.textContent = `${_state.confirmLabel} (${faNum(_state.selected.length)} کلاس)`;
      } else {
        okBtn.textContent = _state.confirmLabel;
      }
    }
  }

  function open(opts = {}) {
    const schools = (window.db?.schools || []).filter(s => Array.isArray(s.classes) && s.classes.length);
    const filterFn = typeof opts.filterFn === 'function' ? opts.filterFn : null;
    const extraBadgeFn = typeof opts.extraBadgeFn === 'function' ? opts.extraBadgeFn : null;
    const mode = opts.mode === 'multi' ? 'multi' : 'single';
    const filteredSchools = schools.map(s => ({
      ...s,
      classes: (s.classes || []).filter(c => !filterFn || filterFn(s, c))
    })).filter(s => s.classes.length > 0);

    const allOptions = [];
    filteredSchools.forEach(s => s.classes.forEach(c => allOptions.push({ val: `${s.id}:::${c.id}`, sc: s, cl: c })));
    if (!allOptions.length) {
      if (typeof toast === 'function') toast(opts.emptyMessage || '⚠️ کلاسی برای انتخاب یافت نشد.');
      return false;
    }

    const validSet = new Set(allOptions.map(o => o.val));
    let initSel = Array.isArray(opts.selected) ? opts.selected.filter(v => validSet.has(v)) : [];
    if (!initSel.length) initSel = [allOptions[0].val];
    if (mode === 'single') initSel = [initSel[0]];

    _state = {
      mode,
      selected: initSel,
      confirmLabel: opts.confirmLabel || '✅ تأیید انتخاب',
      onConfirm: typeof opts.onConfirm === 'function' ? opts.onConfirm : null,
      onCancel: typeof opts.onCancel === 'function' ? opts.onCancel : null
    };

    let recentVals = [];
    try { recentVals = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); } catch (_) {}
    const recentItems = recentVals
      .map(v => allOptions.find(o => o.val === v))
      .filter(Boolean)
      .slice(0, 3);

    const recentHtml = recentItems.length
      ? `<div class="dam-cls-recent-wrap">
          <div class="dam-cls-section-lbl">⚡ انتخاب سریع (اخیر)</div>
          <div class="dam-cls-recent-row">
            ${recentItems.map(it => `<button type="button" class="dam-cls-recent-chip" data-cls-val="${escStr(it.val)}" onclick="window.DamClassPicker._pick('${escStr(it.val)}')">
              <span>${escStr(formatClassLabel(it.cl))}</span>
              <small>${escStr(it.cl.subject || it.cl.lesson || it.sc.name)}</small>
            </button>`).join('')}
          </div>
        </div>`
      : '';

    const tabsHtml = filteredSchools.length > 1
      ? `<div class="dam-cls-school-tabs">
          <button type="button" class="dam-cls-tab active" onclick="window.DamClassPicker._filterSchool('all', this)">همه مدارس (${faNum(allOptions.length)})</button>
          ${filteredSchools.map(s => `<button type="button" class="dam-cls-tab" onclick="window.DamClassPicker._filterSchool('${escStr(s.id)}', this)">🏫 ${escStr(s.name)}</button>`).join('')}
        </div>`
      : '';

    const groupedHtml = filteredSchools.map(s => `
      <div class="dam-cls-school-group" data-school-id="${escStr(s.id)}">
        <div class="dam-cls-school-hdr">
          <span>🏫 ${escStr(s.name)}</span>
          <div class="dam-cls-school-hdr-actions">
            ${mode === 'multi' ? `<button type="button" class="dam-cls-selall-btn" data-selall-sid="${escStr(s.id)}" onclick="window.DamClassPicker._toggleSchool('${escStr(s.id)}')">انتخاب همه</button>` : ''}
            <span class="dam-cls-school-cnt">${faNum(s.classes.length)} کلاس</span>
          </div>
        </div>
        <div class="dam-cls-cards-grid">
          ${s.classes.map(c => {
            const val = `${s.id}:::${c.id}`;
            const stCount = Array.isArray(c.students) ? c.students.length : 0;
            const subj = c.subject || c.lesson || 'درس عمومی';
            const extra = extraBadgeFn ? extraBadgeFn(s, c) : '';
            return `<button type="button" class="dam-cls-card" data-cls-val="${escStr(val)}" data-school-id="${escStr(s.id)}" onclick="window.DamClassPicker._pick('${escStr(val)}')">
              <div class="dam-cls-card-top">
                <div class="dam-cls-name-wrap">
                  <b class="dam-cls-name">${escStr(formatClassLabel(c))}</b>
                  ${c.grade ? `<span class="dam-cls-grade-pill">${escStr(c.grade)}</span>` : ''}
                </div>
                <span class="dam-cls-check" aria-hidden="true">✓</span>
              </div>
              <div class="dam-cls-card-meta">
                <span class="dam-cls-subj ${subjClass(subj)}">${escStr(subj)}</span>
                <span class="dam-cls-st">${extra ? escStr(extra) : `👥 ${faNum(stCount)} نفر`}</span>
              </div>
            </button>`;
          }).join('')}
        </div>
      </div>
    `).join('');

    const hdr = typeof formHeader === 'function'
      ? formHeader(opts.title || '🏫 انتخاب کلاس')
      : `<h3>${escStr(opts.title || '🏫 انتخاب کلاس')}</h3>`;

    openModal(hdr + `
      <div class="v1050-box dam-cls-picker-modal" id="damUniClsPicker">
        ${opts.subtitle ? `<div style="font-size:11.5px;color:var(--muted);margin-bottom:8px">${escStr(opts.subtitle)}</div>` : ''}
        ${mode === 'multi' ? `<div class="dam-cls-top-info"><span>حالت انتخاب چندکلاسه:</span><span class="chip dam-cls-selcount-chip" id="damUniSelCountChip">انتخاب‌شده: ${faNum(initSel.length)} کلاس</span></div>` : ''}
        ${recentHtml}
        ${tabsHtml}
        <div class="dam-cls-groups-scroll">${groupedHtml}</div>
        <div style="display:flex;gap:8px;margin-top:12px">
          <button type="button" class="btn primary" id="damUniConfirmBtn" style="flex:1" onclick="window.DamClassPicker._confirm()">${escStr(_state.confirmLabel)}</button>
          <button type="button" class="btn gray" onclick="window.DamClassPicker._cancel()">انصراف</button>
        </div>
      </div>
    `);
    syncUI();
    return true;
  }

  function _pick(val) {
    if (!_state) return;
    if (_state.mode === 'single') {
      _state.selected = [val];
    } else {
      const i = _state.selected.indexOf(val);
      if (i >= 0) {
        if (_state.selected.length > 1) _state.selected.splice(i, 1);
      } else {
        _state.selected.push(val);
      }
    }
    syncUI();
  }

  function _toggleSchool(sid) {
    if (!_state || _state.mode !== 'multi') return;
    const cards = Array.from(document.querySelectorAll(`#damUniClsPicker .dam-cls-card[data-school-id="${sid}"]`));
    const vals = cards.map(c => c.getAttribute('data-cls-val')).filter(Boolean);
    if (!vals.length) return;
    const set = new Set(_state.selected);
    const allOn = vals.every(v => set.has(v));
    if (allOn) {
      _state.selected = _state.selected.filter(v => !vals.includes(v));
      if (!_state.selected.length) _state.selected = [vals[0]];
    } else {
      vals.forEach(v => set.add(v));
      _state.selected = Array.from(set);
    }
    syncUI();
  }

  function _filterSchool(sid, btn) {
    document.querySelectorAll('#damUniClsPicker .dam-cls-tab').forEach(b => b.classList.remove('active'));
    if (btn) btn.classList.add('active');
    document.querySelectorAll('#damUniClsPicker .dam-cls-school-group').forEach(g => {
      g.style.display = (sid === 'all' || g.getAttribute('data-school-id') === String(sid)) ? '' : 'none';
    });
  }

  function _confirm() {
    if (!_state || !_state.selected.length) return;
    const chosen = [..._state.selected];
    const cb = _state.onConfirm;
    try {
      const prev = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]').filter(x => !chosen.includes(x));
      localStorage.setItem(RECENT_KEY, JSON.stringify([...chosen, ...prev].slice(0, 6)));
    } catch (_) {}
    _state = null;
    if (typeof closeModal === 'function') closeModal();
    if (cb) cb(chosen);
  }

  function _cancel() {
    const cb = _state?.onCancel;
    _state = null;
    if (typeof closeModal === 'function') closeModal();
    if (cb) cb();
  }

  function applyGradingRulesToClasses() {
    open({
      title: '⚖️ اعمال ضرایب و قوانین روی کلاس‌ها',
      subtitle: 'کلاس‌هایی را که می‌خواهید ضرایب، کار عملی و فرمول نمره‌دهی فعلی روی آن‌ها اعمال شود انتخاب کنید',
      mode: 'multi',
      confirmLabel: '✅ اعمال ضرایب روی کلاس‌ها',
      onConfirm: (selectedVals) => {
        const targets = [];
        for (const v of (selectedVals || [])) {
          const [sid, cid] = String(v).split(':::');
          const s = (window.db?.schools || []).find(x => String(x.id) === String(sid));
          const c = s ? (s.classes || []).find(x => String(x.id) === String(cid)) : null;
          if (c) targets.push(c);
        }
        if (!targets.length) {
          if (typeof toast === 'function') toast('⚠️ حداقل یک کلاس را انتخاب کنید.');
          return;
        }

        const baseCls = targets[0];
        let cfg = null;
        if (window.GradingSettingsDashboard && typeof window.GradingSettingsDashboard.collectConfigFromUI === 'function') {
          cfg = window.GradingSettingsDashboard.collectConfigFromUI(baseCls);
        } else if (window.FlexibleGradingEngine && typeof window.FlexibleGradingEngine.ensureClassConfig === 'function') {
          cfg = JSON.parse(JSON.stringify(window.FlexibleGradingEngine.ensureClassConfig(baseCls)));
        }

        const includeZeroEl = document.getElementById('ruleIncludeZeroScore');
        const includeZero = includeZeroEl ? Boolean(includeZeroEl.checked) : true;
        try {
          if (window.db) {
            window.db.rules = window.db.rules || {};
            window.db.rules.includeZeroScore = includeZero;
            if (cfg) {
              window.db.rules.weightClassScore = cfg.classScoreWeight ?? window.db.rules.weightClassScore ?? 1;
              window.db.rules.weightContExam = cfg.writtenContWeight ?? window.db.rules.weightContExam ?? 2;
              window.db.rules.weightGroupScore = cfg.groupActivityWeight ?? window.db.rules.weightGroupScore ?? 1.5;
              window.db.rules.lowScoreAttn = cfg.lowScoreAttn ?? window.db.rules.lowScoreAttn ?? 12;
              window.db.rules.bonusNoNeg = cfg.behaviorConfig?.bonusNoNegative ?? window.db.rules.bonusNoNeg ?? 0.5;
              window.db.rules.maxNegAllowed = cfg.behaviorConfig?.maxNegativesAllowed ?? window.db.rules.maxNegAllowed ?? 2;
              window.db.rules.penaltyPerNeg = cfg.behaviorConfig?.negativeValue ?? window.db.rules.penaltyPerNeg ?? 0.5;
            }
          }
          localStorage.setItem('rule_include_zero_score', includeZero ? '1' : '0');
          if (cfg) {
            localStorage.setItem('behavior_positive_value', String(cfg.behaviorConfig?.positiveValue ?? 0.25));
            localStorage.setItem('rule_penalty_per_neg', String(cfg.behaviorConfig?.negativeValue ?? 0.5));
            localStorage.setItem('rule_bonus_no_neg', String(cfg.behaviorConfig?.bonusNoNegative ?? 0.5));
            localStorage.setItem('rule_max_neg_allowed', String(cfg.behaviorConfig?.maxNegativesAllowed ?? 2));
            localStorage.setItem('rule_low_score_attn', String(cfg.lowScoreAttn ?? 12));
            localStorage.setItem('weight_class_score', String(cfg.classScoreWeight ?? 1));
            localStorage.setItem('weight_cont_exam', String(cfg.writtenContWeight ?? 2));
            localStorage.setItem('weight_group_score', String(cfg.groupActivityWeight ?? 1.5));
          }
        } catch (_) {}

        if (cfg && window.FlexibleGradingEngine && typeof window.FlexibleGradingEngine.applyTemplateToClasses === 'function') {
          window.FlexibleGradingEngine.applyTemplateToClasses(cfg, targets);
        } else if (cfg) {
          targets.forEach(c => {
            c.gradingConfig = JSON.parse(JSON.stringify(cfg));
          });
        }

        const ruleSnap = {
          weightClass: cfg?.classScoreWeight ?? (Number(document.getElementById('weightClassScore')?.value) || 1),
          weightCont: cfg?.writtenContWeight ?? (Number(document.getElementById('weightContExam')?.value) || 2),
          weightTerm: Number(document.getElementById('weightTermExam')?.value) || 3,
          weightGroup: cfg?.groupActivityWeight ?? (Number(document.getElementById('weightGroupScore')?.value) || 1.5),
          lowScoreAttn: cfg?.lowScoreAttn ?? (Number(document.getElementById('ruleLowScoreAttn')?.value) || 12),
          bonusNoNeg: cfg?.behaviorConfig?.bonusNoNegative ?? (Number(document.getElementById('ruleBonusNoNeg')?.value) || 0.5),
          maxNegAllowed: cfg?.behaviorConfig?.maxNegativesAllowed ?? (Number(document.getElementById('ruleMaxNegAllowed')?.value) || 2),
          penaltyPerNeg: cfg?.behaviorConfig?.negativeValue ?? (Number(document.getElementById('rulePenaltyPerNeg')?.value) || 0.5),
          includeZeroScore: includeZero,
          updatedAt: new Date().toISOString()
        };

        targets.forEach(c => {
          c.customGradingRules = { ...ruleSnap };
          c.includeZeroScore = includeZero;
          if (c.gradingConfig) {
            c.gradingConfig._customSectionOverride = true;
            c.gradingConfig._customBehaviorOverride = true;
            c.gradingConfig.includeZeroScore = includeZero;
          }
          (c.students || []).forEach(st => {
            try {
              if (window.SmartBehaviorEngine && typeof window.SmartBehaviorEngine.recalculateStudentAutoNoNegRewards === 'function') {
                window.SmartBehaviorEngine.recalculateStudentAutoNoNegRewards(c, st);
              }
            } catch (_) {}
          });
        });

        if (typeof updateLiveFormulaPreview === 'function') {
          try { updateLiveFormulaPreview(); } catch (_) {}
        }
        if (typeof savePersistent === 'function') savePersistent();
        else if (typeof save === 'function') save();
        if (window.V1050VirtualAttendance && typeof window.V1050VirtualAttendance.syncOpenReportsNow === 'function') {
          try { window.V1050VirtualAttendance.syncOpenReportsNow(); } catch (_) {}
        }
        if (typeof toast === 'function') toast(`✅ ضرایب، کار عملی و فرمول نمره‌دهی روی ${faNum(targets.length)} کلاس انتخاب‌شده اعمال و محاسبه شد!`);
      }
    });
  }

  function pickForExport() {
    open({
      title: '📊 انتخاب کلاس برای گزارش و خروجی',
      subtitle: 'کلاس مورد نظر را انتخاب کنید تا در بخش گزارش و کارنامه تنظیم شود',
      mode: 'single',
      confirmLabel: '✅ انتخاب این کلاس',
      onConfirm: (selectedVals) => {
        const [sid, cid] = (selectedVals[0] || '').split(':::');
        const scSel = document.getElementById('expSchoolSel');
        const clSel = document.getElementById('expClassSel');
        if (scSel && sid) {
          scSel.value = sid;
          if (typeof onExportSchoolChange === 'function') onExportSchoolChange();
        }
        if (clSel && cid) {
          clSel.value = cid;
          if (typeof onExportClassChange === 'function') onExportClassChange();
        }
        if (typeof toast === 'function') toast('✅ کلاس مورد نظر در بخش گزارش انتخاب شد.');
      }
    });
  }

  function pickForGradedPapers() {
    open({
      title: '📄 انتخاب کلاس در آرشیو برگه‌ها',
      mode: 'single',
      confirmLabel: '✅ فیلتر همین کلاس',
      onConfirm: (selectedVals) => {
        const [sid, cid] = (selectedVals[0] || '').split(':::');
        const scSel = document.getElementById('v102GpSchoolFilter');
        const clSel = document.getElementById('v102GpClassFilter');
        if (scSel && sid) {
          scSel.value = sid;
          if (window.V102GradedPapers?.onFilterChange) window.V102GradedPapers.onFilterChange();
        }
        if (clSel && cid) {
          clSel.value = cid;
          if (window.V102GradedPapers?.renderList) window.V102GradedPapers.renderList();
        }
      }
    });
  }

  function pickForStatusFilter() {
    open({
      title: '🟢 انتخاب کلاس در تب وضعیت‌ها',
      subtitle: 'کلاس مورد نظر را انتخاب کنید تا وضعیت دانش‌آموزانش نمایش داده شود',
      mode: 'single',
      confirmLabel: '✅ نمایش وضعیت این کلاس',
      onConfirm: (selectedVals) => {
        const [sid, cid] = (selectedVals[0] || '').split(':::');
        if (sid && cid) {
          window._statusFilterSid = sid;
          window._statusFilterCid = cid;
          if (typeof renderStatuses === 'function') renderStatuses();
        }
      }
    });
  }

  return {
    open,
    formatClassLabel,
    _pick,
    _toggleSchool,
    _filterSchool,
    _confirm,
    _cancel,
    applyGradingRulesToClasses,
    pickForExport,
    pickForGradedPapers,
    pickForStatusFilter
  };
})();
