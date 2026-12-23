/* دانش‌آموز من — ماژول آرشیو/فریز ترم‌ها، بهبودهای هسته و انتخاب‌گر یکپارچه کلاس DamClassPicker (v13.0.130 - فاز ۴ ریفکتور) */
/* === Module: v1100FrozenTermsEngine === */
/* ==================== v13.0.130: موتور فریز هوشمند ترم‌ها (بدون تکرار عکس + تغذیه از ترم فعال/سرور + حالت فقط خواندنی) ==================== */
(function() {
  'use strict';

      function fmtDateFa(iso) {
    try { return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { day: '2-digit', month: 'long', year: 'numeric' }).format(new Date(iso)); }
    catch (_) { return toFa(iso || ''); }
  }

  // قفل ایمن ذخیره در حالت فریز‌شده تا هیچ‌وقت دیتای فریز‌شده روی ترم فعال ذخیره نشود
  if (window.DamHooks) {
    window.DamHooks.before('savePersistent', 'v1100-frozen-guard', () => {
      if (window.__V1100_FROZEN_ACTIVE) {
        return { cancel: true, result: { ok: false, frozen: true, error: 'آرشیو فریز‌شده فقط خواندنی است.' } };
      }
      return null;
    });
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

    async deleteFrozenTerm(frozenId) {
      if (window.__V1100_FROZEN_ACTIVE) return;
      const store = this.ensureStore();
      const item = store.find(x => x.id === frozenId);
      if (!item) return;
      const okDel = typeof window.damConfirmModal === 'function' ? await window.damConfirmModal(`آیا از حذف آرشیو فریز‌شده «${item.termName}» مطمئن هستید؟`, { danger: true, title: '🗑️ حذف آرشیو ترم', confirmText: 'حذف آرشیو' }) : false;
      if (!okDel) return;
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
            <span class="chip" style="font-size:10.5px;font-weight:900">فقط خواندنی | ${toFa(item.approxKB || 1)} KB</span>
          </div>
          <div class="muted" style="font-size:11.5px;margin-bottom:6px">
            📅 بایگانی در ${fmtDateFa(item.archivedAt)} | 🏫 ${toFa(item.stats?.schools || 0)} مدرسه | 🚪 ${toFa(item.stats?.classes || 0)} کلاس | 👨‍🎓 ${toFa(item.stats?.students || 0)} دانش‌آموز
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

  // قلاب تمیز renderTermsView برای نمایش کارت‌های فریز‌شده
  if (window.DamHooks) {
    window.DamHooks.after('renderTermsView', 'v1100-render-frozen-terms', () => {
      V1100FrozenTerms.renderFrozenTermsIntoView();
    });
  }

  window.V1100FrozenTerms = V1100FrozenTerms;
  window.buildLightweightFrozenSchools = buildLightweightFrozenSchools;
  window.resetActiveSchoolsForNextTerm = resetActiveSchoolsForNextTerm;
})();


/* === Module: v1130CoreEnhancements === */
(function() {
  'use strict';

  const toFaDigitsV1130 = (v) => fa(v);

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

  // v13.0.130: همگام‌سازی خودکار و بی‌صدای گزارش آنلاین دانش‌آموز هنگام ذخیره هرگونه تغییر نمره، حضور یا تنظیمات
  if (window.DamHooks) {
    window.DamHooks.after('savePersistent', 'v1230-auto-report-sync', () => {
      if (window.V1050VirtualAttendance && typeof window.V1050VirtualAttendance.scheduleAutoReportSync === 'function') {
        window.V1050VirtualAttendance.scheduleAutoReportSync();
      }
    });
  }


  // ==================== v13.0.130: راهنمای دقیق و یکپارچه ضرایب و قوانین نمره‌دهی کلاس ====================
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

    const zeroOff = (typeof localStorage !== 'undefined' && (typeof safeGetLS==="function"?safeGetLS:(k=>{try{return localStorage.getItem(k);}catch(_){return null;}}))('rule_include_zero_score') === '0');
    const zeroText = zeroOff ? 'نمره صفر در میانگین بی‌اثر است' : 'نمره صفر در میانگین لحاظ می‌شود';
    const summaryText = `سقف ${toFaNum(totalMax)} (${modeLbl}) | بخش‌های فعال: ${secParts.join(' + ')} | ${behParts.join(' | ')}${zeroOff ? ' | نمره صفر بی‌اثر' : ''}`;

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

  if (window.DamHooks) {
    window.DamHooks.before('openModal', 'v1130-modal-stack-open', (h, opts, m, s) => {
      const options = (opts && typeof opts === 'object') ? opts : {};
      if (m && s) {
        if (!m.classList.contains('show') || options.resetStack) {
          window._v1130ModalStack = [];
        } else if (!options.replace) {
          const curTitle = extractSheetTitleV1130(s);
          const tmp = document.createElement('div');
          tmp.innerHTML = String(h || '');
          const nextTitle = extractSheetTitleV1130(tmp);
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
      if (m) {
        if (options.lockBackdrop) m.dataset.lockBackdrop = '1';
        else if (!m.classList.contains('show') || options.resetStack) delete m.dataset.lockBackdrop;
      }
      return null;
    });

    window.DamHooks.after('openModal', 'v1130-modal-stack-decorate', (h, opts, m, s) => {
      if (s) decorateModalLayerV1130(s);
    });

    window.DamHooks.before('closeModal', 'v1130-modal-stack-close', (forceAll, m, s) => {
      if (!forceAll && m && s && m.classList.contains('show') && window._v1130ModalStack.length > 0) {
        const prev = window._v1130ModalStack.pop();
        s.innerHTML = '';
        if (prev.fragment) s.appendChild(prev.fragment);
        decorateModalLayerV1130(s);
        requestAnimationFrame(() => { s.scrollTop = prev.scrollTop || 0; });
        return { cancel: true };
      }
      window._v1130ModalStack = [];
      if (m) delete m.dataset.lockBackdrop;
      if (window.V1050VirtualAttendance && typeof window.V1050VirtualAttendance.stopAutoPolling === 'function') {
        window.V1050VirtualAttendance.stopAutoPolling();
      }
      return null;
    });
  }
})();


/* v13.0.130 (فاز ۴): موتور یکپارچه و شیک انتخاب کلاس (تک‌انتخابی و چندانتخابی با جزئیات کامل پایه، درس و تعداد نفر) */
window.DamClassPicker = (function () {
  const RECENT_KEY = 'dam_recent_classes_v1312';
  let _state = null;

  const escStr = (v) => esc(v);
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
    const cardFooterHtmlFn = typeof opts.cardFooterHtml === 'function' ? opts.cardFooterHtml : null;
    const headerBannerHtml = typeof opts.headerBannerHtml === 'string' ? opts.headerBannerHtml : '';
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
            const footHtml = cardFooterHtmlFn ? cardFooterHtmlFn(s, c) : '';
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
              ${footHtml ? `<div class="dam-cls-card-foot">${footHtml}</div>` : ''}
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
        ${headerBannerHtml}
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

  function _summarizeGradingCfgV13108(cfg) {
    if (!cfg) return { line: 'تنظیمات پیش‌فرض', sig: '' };
    const cap = Number(cfg.totalMaxScore || 20);
    const modeLbl = cfg.calculationMode === 'weighted_average' ? 'میانگین وزنی' : 'جمع مستقیم';
    const secs = (cfg.sections || []).filter(sec => sec && sec.enabled);
    const secTxt = secs.length ? secs.map(sec => `${sec.title || sec.key} (${faNum(sec.maxScore)})`).join(' + ') : 'بدون بخش فعال';
    const beh = cfg.behaviorConfig || {};
    const behOn = beh.enabled !== false;
    const pos = Number(beh.positiveValue ?? 0.25);
    const maxNeg = Number(beh.maxNegativesAllowed ?? 2);
    const nnOn = Boolean(cfg.noNegStreakConfig && cfg.noNegStreakConfig.enabled);
    const attOn = Boolean((cfg.attendanceConfig && cfg.attendanceConfig.enabled) || (cfg.attGradingConfig && cfg.attGradingConfig.enabled));
    const behTxt = behOn ? `مثبت ${faNum(pos)} | منفی مجاز ${faNum(maxNeg)}` : 'رفتار: خاموش';
    const nnTxt = nnOn ? 'عدم‌منفی: روشن' : 'عدم‌منفی: خاموش';
    const attTxt = attOn ? 'حضور: روشن' : 'حضور: خاموش';
    const line = `سقف ${faNum(cap)} | ${modeLbl} | ${secTxt} | ${behTxt} | ${nnTxt} | ${attTxt}`;
    const sig = `${cap}|${cfg.calculationMode || 'direct_sum'}|${secs.map(x => `${x.key}:${x.maxScore}:${x.weight}`).join(',')}|${behOn ? 1 : 0}|${pos}|${maxNeg}|${nnOn ? 1 : 0}|${attOn ? 1 : 0}`;
    return { line, sig };
  }

  function applyGradingRulesToClasses() {
    const _firstCls = (window.db?.schools || []).flatMap(sc => sc.classes || [])[0] || null;
    let _readyCfg = null;
    try {
      if (window.GradingSettingsDashboard && typeof window.GradingSettingsDashboard.collectConfigFromUI === 'function') {
        _readyCfg = window.GradingSettingsDashboard.collectConfigFromUI(_firstCls);
      }
    } catch (_) {}
    const _readySum = _summarizeGradingCfgV13108(_readyCfg);
    const _readyBanner = _readyCfg
      ? `<div class="dam-cls-ready-banner"><b>📌 تنظیمات آماده اعمال:</b><span>${escStr(_readySum.line)}</span></div>`
      : '';
    open({
      title: '⚖️ اعمال ضرایب و قوانین روی کلاس‌ها',
      subtitle: 'کلاس‌هایی را که می‌خواهید ضرایب، کار عملی و فرمول نمره‌دهی فعلی روی آن‌ها اعمال شود انتخاب کنید',
      headerBannerHtml: _readyBanner,
      cardFooterHtml: (sc, cl) => {
        try {
          const curCfg = window.FlexibleGradingEngine?.ensureClassConfig ? window.FlexibleGradingEngine.ensureClassConfig(cl) : null;
          const curSum = _summarizeGradingCfgV13108(curCfg);
          const isSame = Boolean(_readySum.sig && curSum.sig && _readySum.sig === curSum.sig);
          return `<span class="dam-cls-rule-sum">${escStr(curSum.line)}</span>${isSame ? '<span class="dam-cls-same-pill">✓ هم‌سان</span>' : ''}`;
        } catch (_) { return ''; }
      },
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

        const attCfgUI = (document.getElementById('v1376AttEnabledChk') && typeof window.collectAttendanceGradingFromUI === 'function')
          ? window.collectAttendanceGradingFromUI()
          : (cfg?.attendanceConfig || null);

        targets.forEach(c => {
          c.customGradingRules = { ...ruleSnap };
          c.includeZeroScore = includeZero;
          if (attCfgUI) {
            c.attGradingConfig = { ...attCfgUI, customOverride: true };
          }
          if (c.gradingConfig) {
            c.gradingConfig._customSectionOverride = true;
            c.gradingConfig._customBehaviorOverride = true;
            c.gradingConfig.includeZeroScore = includeZero;
            if (attCfgUI) c.gradingConfig.attendanceConfig = { ...attCfgUI };
          }
          (c.students || []).forEach(st => {
            try {
              if (window.SmartBehaviorEngine && typeof window.SmartBehaviorEngine.recalculateStudentAutoNoNegRewards === 'function') {
                window.SmartBehaviorEngine.recalculateStudentAutoNoNegRewards(c, st);
              }
            } catch (_) {}
          });
        });

        if (typeof db !== 'undefined' && db && typeof db === 'object') {
          db.rules = Object.assign({}, db.rules || {}, {
            weightClass: ruleSnap.weightClass,
            weightCont: ruleSnap.weightCont,
            weightTerm: ruleSnap.weightTerm,
            weightGroup: ruleSnap.weightGroup,
            lowScoreAttn: ruleSnap.lowScoreAttn,
            bonusNoNeg: ruleSnap.bonusNoNeg,
            maxNegAllowed: ruleSnap.maxNegAllowed,
            penaltyPerNeg: ruleSnap.penaltyPerNeg,
            positiveValue: cfg?.behaviorConfig?.positiveValue ?? 0.25,
            includeZeroScore: includeZero
          });
        }
        if (typeof updateLiveFormulaPreview === 'function') {
          try { updateLiveFormulaPreview(); } catch (_) {}
        }
        if (typeof savePersistent === 'function') savePersistent();
        else if (typeof save === 'function') save();
        if (typeof renderAll === 'function') {
          try { renderAll(); } catch (_) {}
        }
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
