/* دانش‌آموز من — ماژول جستجوی فارسی، پارسر آزمون ۵نوعی، بازیابی رمزنگاری‌شده و آپدیت هوشمند (v13.0.117 - فاز ۳ ریفکتور) */
/* --- Block #31 (id="v10Phase1Module") --- */
(function() {
  'use strict';

  const V10_VERSION = '13.0.117';
  const V10_VERSION_FA = '۱۳.۰.۱۱۷';
  const TEACH_RETURN_KEY = 'dam_v10_teach_return_state';
  const TODAY_LAST_CLASS_KEY = 'dam_v10_today_last_class';
  const BACKUP_TARGET_BYTES = 15 * 1024 * 1024; // 15 MB target guidance

  window.APP_VERSION = V10_VERSION;
  window.DANESH_APP_VERSION = V10_VERSION;
  window.DAM_AUDIT_VERSION = V10_VERSION;

  
  /* ==========================================================================
     ۱. نرمال‌ساز جامع فارسی/عربی و اصلاح قطعی جستجوی سریع لیست امروز
     ========================================================================== */
  function v10NormSearchText(str) {
    return String(str || '')
      .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // حذف اعراب و کشیده
      .replace(/[يیئى]/g, 'ی')
      .replace(/[كک]/g, 'ک')
      .replace(/[ةۀ]/g, 'ه')
      .replace(/[أإآ]/g, 'ا')
      .replace(/ؤ/g, 'و')
      .replace(/[\u200c\u200f\u200e]/g, ' ')
      .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }
  window.v10NormSearchText = v10NormSearchText;

  let _lastTodaySearchRaw = '';

  function filterTodayRowsV10(rawQuery) {
    const body = document.getElementById('tdScrollBody');
    if (!body) return { shown: 0, total: 0 };
    _lastTodaySearchRaw = String(rawQuery || '');
    const qNorm = v10NormSearchText(rawQuery);
    const tokens = qNorm ? qNorm.split(' ').filter(Boolean) : [];
    const rows = Array.from(body.querySelectorAll('.td-row'));
    let shown = 0;

    rows.forEach((row, idx) => {
      const nameEl = row.querySelector('.v988-stu-name, .td-name, .student-name, b');
      const idxEl = row.querySelector('.v988-row-num, .td-idx');
      const primaryText = nameEl ? nameEl.textContent : row.textContent;
      const idxText = idxEl ? idxEl.textContent : String(idx + 1);
      const hay = v10NormSearchText(primaryText + ' ' + idxText + ' ' + (idx + 1));
      const match = tokens.length === 0 || tokens.every(tok => hay.includes(tok));

      row.classList.toggle('v10-search-hidden', !match);
      if (match) {
        row.style.removeProperty('display');
        shown++;
      } else {
        row.style.setProperty('display', 'none', 'important');
      }
    });

    let emptyEl = document.getElementById('v10TodaySearchEmpty');
    if (rows.length > 0 && shown === 0 && qNorm) {
      if (!emptyEl) {
        emptyEl = document.createElement('div');
        emptyEl.id = 'v10TodaySearchEmpty';
        emptyEl.className = 'v10-today-search-empty';
        body.appendChild(emptyEl);
      }
      emptyEl.textContent = `دانش‌آموزی با عبارت «${String(rawQuery).trim()}» در این کلاس یافت نشد.`;
      emptyEl.style.display = '';
    } else if (emptyEl) {
      emptyEl.style.display = 'none';
    }

    const cnt = document.getElementById('v960TodaySearchInp_count');
    if (cnt) {
      cnt.textContent = qNorm ? `${toFa(shown)} از ${toFa(rows.length)}` : `${toFa(rows.length)} نفر`;
    }
    const clr = document.getElementById('v960TodaySearchInp_clear');
    if (clr) {
      clr.classList.toggle('visible', qNorm.length > 0);
    }
    return { shown, total: rows.length };
  }
  window.v10FilterTodayRows = filterTodayRowsV10;

  function upgradeTodaySearchBarV10() {
    const inp = document.getElementById('v960TodaySearchInp');
    if (!inp) return;
    if (inp.dataset.v10Bound === '1') {
      if (_lastTodaySearchRaw && inp.value !== _lastTodaySearchRaw) {
        inp.value = _lastTodaySearchRaw;
      }
      filterTodayRowsV10(inp.value);
      return;
    }

    // جایگزینی تمیز اینپوت و دکمه پاک‌سازی برای حذف شنونده معیوب قدیمی و جلوگیری از تداخل
    const newInp = inp.cloneNode(true);
    newInp.dataset.v10Bound = '1';
    if (_lastTodaySearchRaw) newInp.value = _lastTodaySearchRaw;
    inp.parentNode.replaceChild(newInp, inp);

    const oldClr = document.getElementById('v960TodaySearchInp_clear');
    if (oldClr) {
      const newClr = oldClr.cloneNode(true);
      oldClr.parentNode.replaceChild(newClr, oldClr);
      newClr.addEventListener('click', () => {
        newInp.value = '';
        filterTodayRowsV10('');
        newInp.focus();
      });
    }

    newInp.addEventListener('input', () => filterTodayRowsV10(newInp.value));
    newInp.addEventListener('search', () => filterTodayRowsV10(newInp.value));
    filterTodayRowsV10(newInp.value);
  }

  /* ==========================================================================
     ۲. تم «کرنوگراف مسی لوکس» — ساعت ۶۰ خطی، اعداد فارسی، حلقه‌های مداری،
        نشانگر روز/شب، شمارنده دانش‌آموزان، تاریخ شمسی و چرخش ۳بعدی آمار زنده
     ========================================================================== */
  let _chronoTimer = null;

  function computeLiveDbStats() {
    const root = (typeof db !== 'undefined' && db) ? db : window.db;
    const schools = Array.isArray(root?.schools) ? root.schools : [];
    let classesCount = 0;
    let studentsCount = 0;
    let sumAvg = 0;
    let avgCount = 0;
    let absentToday = 0;
    let attnCount = 0;
    const todayIso = (typeof localISODate === 'function') ? localISODate() : new Date().toISOString().slice(0, 10);

    for (const s of schools) {
      const clsList = Array.isArray(s?.classes) ? s.classes : [];
      classesCount += clsList.length;
      for (const c of clsList) {
        const stList = Array.isArray(c?.students) ? c.students : [];
        studentsCount += stList.length;
        const attDay = c?.attendance?.[todayIso] || {};
        for (const st of stList) {
          if (attDay[st.id]?.status === 'absent') absentToday++;
          try {
            if (typeof window.v950CalculateExactStudentReport === 'function') {
              const ex = window.v950CalculateExactStudentReport(c, st);
              if (ex && typeof ex.finalScore === 'number' && !isNaN(ex.finalScore)) {
                sumAvg += ex.finalScore;
                avgCount++;
                if (ex.finalScore < 12) attnCount++;
              }
            }
          } catch (_) {}
        }
      }
    }
    const overallAvg = avgCount > 0 ? (Math.round((sumAvg / avgCount) * 100) / 100) : null;
    return { schools: schools.length, classes: classesCount, students: studentsCount, overallAvg, absentToday, attnCount };
  }

  function buildChronoTicksSvg() {
    let out = '';
    for (let i = 0; i < 60; i++) {
      const deg = i * 6;
      const isMajor = i % 5 === 0;
      const r1 = isMajor ? 74 : 78;
      const r2 = 84;
      const rad = (deg - 90) * Math.PI / 180;
      const x1 = (120 + r1 * Math.cos(rad)).toFixed(2);
      const y1 = (120 + r1 * Math.sin(rad)).toFixed(2);
      const x2 = (120 + r2 * Math.cos(rad)).toFixed(2);
      const y2 = (120 + r2 * Math.sin(rad)).toFixed(2);
      const stroke = isMajor ? '#FB923C' : 'rgba(253, 186, 116, 0.42)';
      const sw = isMajor ? '2.2' : '1.1';
      out += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/>`;
    }
    return out;
  }

  function ensureCopperChronoStage() {
    const deck = document.getElementById('jarvisCommandDeck');
    if (!deck || document.getElementById('v10CopperChronoStage')) return;

    const stage = document.createElement('div');
    stage.id = 'v10CopperChronoStage';
    stage.innerHTML = `
      <div class="v10-chrono-flip-wrap" id="v10ChronoFlipWrap" role="button" tabindex="0" aria-label="ساعت کرنوگراف مسی — برای نمایش آمار سه‌بعدی لمس کنید">
        <div class="v10-chrono-flip-inner">
          <div class="v10-chrono-face v10-chrono-front">
            <svg viewBox="0 0 240 240" aria-hidden="true">
              <defs>
                <radialGradient id="v10DialBg" cx="50%" cy="42%" r="58%">
                  <stop offset="0%" stop-color="#2B1A11"/>
                  <stop offset="68%" stop-color="#19100B"/>
                  <stop offset="100%" stop-color="#110B08"/>
                </radialGradient>
                <linearGradient id="v10CopperBezel" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stop-color="#FB923C"/>
                  <stop offset="50%" stop-color="#C2410C"/>
                  <stop offset="100%" stop-color="#F59E0B"/>
                </linearGradient>
              </defs>

              <!-- حلقه‌های مداری متحرک بیرون ساعت -->
              <g class="v10-orbit-ring-1">
                <circle cx="120" cy="120" r="113" fill="none" stroke="#C2410C" stroke-opacity="0.52" stroke-width="2" stroke-dasharray="14 8 6 10 26 9"/>
                <circle cx="120" cy="120" r="107" fill="none" stroke="#10B981" stroke-opacity="0.58" stroke-width="1.8" stroke-dasharray="18 22 8 18"/>
              </g>
              <g class="v10-orbit-ring-2">
                <circle cx="120" cy="120" r="101" fill="none" stroke="#EA580C" stroke-opacity="0.65" stroke-width="2.2" stroke-dasharray="28 14 10 14"/>
              </g>
              <g class="v10-orbit-ring-3">
                <circle cx="120" cy="120" r="95" fill="none" stroke="#34D399" stroke-opacity="0.72" stroke-width="2.4" stroke-dasharray="38 110 12 80" stroke-linecap="round"/>
              </g>

              <!-- صفحه اصلی ساعت و قاب مسی -->
              <circle cx="120" cy="120" r="89" fill="url(#v10DialBg)" stroke="url(#v10CopperBezel)" stroke-width="3.2"/>
              <circle cx="120" cy="120" r="85.5" fill="none" stroke="rgba(255,237,213,0.12)" stroke-width="1"/>

              <!-- ۶۰ خط دقیقه‌شمار -->
              <g id="v10ChronoTicks">${buildChronoTicksSvg()}</g>

              <!-- اعداد فارسی -->
              <text x="120" y="65" text-anchor="middle" fill="#FB923C" font-size="14" font-weight="900">۱۲</text>
              <text x="177" y="125" text-anchor="middle" fill="#FFF7ED" font-size="14" font-weight="900">۳</text>
              <text x="120" y="185" text-anchor="middle" fill="#FFF7ED" font-size="14" font-weight="900">۶</text>
              <text x="63" y="125" text-anchor="middle" fill="#FFF7ED" font-size="14" font-weight="900">۹</text>

              <!-- نشانگر روز / شب داخل صفحه -->
              <rect x="92" y="75" width="56" height="19" rx="9.5" fill="rgba(43,26,17,0.86)" stroke="rgba(251,146,60,0.55)" stroke-width="1.1"/>
              <text id="v10ChronoDialShift" x="120" y="88" text-anchor="middle" fill="#FDE68A" font-size="9.5" font-weight="800">☀️ روز</text>

              <!-- شمارنده دانش‌آموزان فعال داخل صفحه -->
              <rect x="81" y="148" width="78" height="20" rx="10" fill="rgba(6,78,59,0.52)" stroke="rgba(16,185,129,0.68)" stroke-width="1.1"/>
              <text id="v10ChronoDialStudents" x="120" y="161.5" text-anchor="middle" fill="#A7F3D0" font-size="9.5" font-weight="900">۰ دانش‌آموز</text>

              <!-- عقربه‌های ساعت، دقیقه و ثانیه -->
              <g id="v10HandHour" transform="rotate(0 120 120)">
                <line x1="120" y1="125" x2="120" y2="82" stroke="#FFF7ED" stroke-width="4" stroke-linecap="round"/>
              </g>
              <g id="v10HandMin" transform="rotate(0 120 120)">
                <line x1="120" y1="126" x2="120" y2="66" stroke="#FDBA74" stroke-width="2.8" stroke-linecap="round"/>
              </g>
              <g id="v10HandSec" transform="rotate(0 120 120)">
                <line x1="120" y1="134" x2="120" y2="56" stroke="#EA580C" stroke-width="1.5" stroke-linecap="round"/>
                <circle cx="120" cy="56" r="3" fill="#10B981" stroke="#FFF7ED" stroke-width="1.1"/>
              </g>

              <!-- محور مرکزی -->
              <circle cx="120" cy="120" r="6" fill="#EA580C" stroke="#FFF7ED" stroke-width="2"/>
              <circle cx="120" cy="120" r="2" fill="#1C1511"/>
            </svg>
          </div>
        </div>
      </div>
        </div>
      </div>

      <div class="v10-chrono-date-frame">
        <div class="v10-chrono-date-right">
          <div class="v10-chrono-jalali-main" id="v10ChronoJalaliDate">—</div>
          <div class="v10-chrono-meta-row">
            <span id="v10ChronoShiftText">☀️ نوبت روز</span>
            <span id="v10ChronoActiveCount">۰ دانش‌آموز فعال</span>
          </div>
        </div>
        <div class="v10-chrono-digital-pill">
          <span class="v10-chrono-digital-dot"></span>
          <span class="v10-chrono-digital-time" id="v10ChronoDigitalTime" dir="ltr" style="unicode-bidi:isolate">۰۰:۰۰:۰۰</span>
        </div>
      </div>

      <div class="v10-chrono-hint-pill">✨ روی ساعت بزنید تا آمار بعدی نمایش داده شود</div>
    `;

    deck.insertBefore(stage, deck.firstChild);

    const flipWrap = document.getElementById('v10ChronoFlipWrap');
    if (flipWrap) {
      const cycleNextStat = () => {
        _chronoStatIdx = (_chronoStatIdx + 1) % 6;
        flipWrap.classList.remove('v10-chrono-pulse');
        void flipWrap.offsetWidth;
        flipWrap.classList.add('v10-chrono-pulse');
        updateCopperChronoTick();
      };
      flipWrap.addEventListener('click', cycleNextStat);
      flipWrap.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          cycleNextStat();
        }
      });
    }
  }

  let _chronoStatIdx = 0;

  function updateCopperChronoTick() {
    ensureCopperChronoStage();

    const now = new Date();
    const h = now.getHours();
    const m = now.getMinutes();
    const s = now.getSeconds();

    const secDeg = s * 6;
    const minDeg = m * 6 + s * 0.1;
    const hourDeg = (h % 12) * 30 + m * 0.5;

    const hEl = document.getElementById('v10HandHour');
    const mEl = document.getElementById('v10HandMin');
    const sEl = document.getElementById('v10HandSec');
    if (hEl) hEl.setAttribute('transform', `rotate(${hourDeg.toFixed(2)} 120 120)`);
    if (mEl) mEl.setAttribute('transform', `rotate(${minDeg.toFixed(2)} 120 120)`);
    if (sEl) sEl.setAttribute('transform', `rotate(${secDeg.toFixed(2)} 120 120)`);

    let dialShiftLbl = '🌙 شب';
    let fullShiftLbl = '🌙 نوبت شب';
    if (h >= 6 && h < 13) {
      dialShiftLbl = '🌅 صبح';
      fullShiftLbl = '🌅 نوبت صبح';
    } else if (h >= 13 && h < 18) {
      dialShiftLbl = '🌇 عصر';
      fullShiftLbl = '🌇 نوبت عصر';
    }
    const dialShift = document.getElementById('v10ChronoDialShift');
    if (dialShift) dialShift.textContent = dialShiftLbl;
    const shiftText = document.getElementById('v10ChronoShiftText');
    if (shiftText) shiftText.textContent = fullShiftLbl;

    const pad = n => String(n).padStart(2, '0');
    const digEl = document.getElementById('v10ChronoDigitalTime');
    if (digEl) digEl.textContent = toFa(`${pad(h)}:${pad(m)}:${pad(s)}`);

    const jalEl = document.getElementById('v10ChronoJalaliDate');
    if (jalEl) {
      try {
        jalEl.textContent = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          year: 'numeric'
        }).format(now);
      } catch (_) {
        jalEl.textContent = (typeof formatJalaliDate === 'function' && typeof localISODate === 'function')
          ? formatJalaliDate(localISODate())
          : now.toLocaleDateString('fa-IR');
      }
    }

    const st = computeLiveDbStats();
    const statSlides = [
      { dial: `${toFa(st.students)} دانش‌آموز`, meta: `${toFa(st.students)} دانش‌آموز فعال` },
      { dial: `${toFa(st.classes)} کلاس`, meta: `${toFa(st.classes)} کلاس فعال` },
      { dial: `${toFa(st.schools)} مدرسه`, meta: `${toFa(st.schools)} مدرسه ثبت‌شده` },
      { dial: `میانگین ${st.overallAvg !== null ? toFa(st.overallAvg) : '—'}`, meta: `میانگین کل: ${st.overallAvg !== null ? toFa(st.overallAvg) : '—'}` },
      { dial: `${toFa(st.absentToday)} غایب امروز`, meta: `${toFa(st.absentToday)} غایب امروز` },
      { dial: `${toFa(st.attnCount)} نیازمند توجه`, meta: `${toFa(st.attnCount)} دانش‌آموز نیازمند توجه` }
    ];
    const cur = statSlides[_chronoStatIdx % statSlides.length];
    const dialStu = document.getElementById('v10ChronoDialStudents');
    if (dialStu) dialStu.textContent = cur.dial;
    const activeCnt = document.getElementById('v10ChronoActiveCount');
    if (activeCnt) activeCnt.textContent = cur.meta;
  }

  function syncCopperChronoTimer() {
    const active = !document.hidden;
    if (active) {
      ensureCopperChronoStage();
      updateCopperChronoTick();
      if (!_chronoTimer) {
        _chronoTimer = setInterval(updateCopperChronoTick, 1000);
      }
    } else if (_chronoTimer) {
      clearInterval(_chronoTimer);
      _chronoTimer = null;
    }
  }

  if (typeof window.setCyberThemeMode === 'function') {
    const _origSetTheme = window.setCyberThemeMode;
    window.setCyberThemeMode = function(mode) {
      const res = _origSetTheme.apply(this, arguments);
      syncCopperChronoTimer();
      return res;
    };
  }
  document.addEventListener('visibilitychange', syncCopperChronoTimer);

  /* ==========================================================================
     ۳. ارتقای بکاپ آفلاین: نمایش حجم دقیق قبل از دانلود + حفظ کامل عکس‌ها بدون حذف
     ========================================================================== */
  function formatBytesFa(bytes) {
    if (bytes >= 1024 * 1024) {
      return `${toFa((bytes / (1024 * 1024)).toFixed(2))} مگابایت`;
    }
    return `${toFa(Math.max(1, Math.round(bytes / 1024)))} کیلوبایت`;
  }

  function countPayloadPhotos(payload) {
    let photos = 0;
    let students = 0;
    let classes = 0;
    const schools = Array.isArray(payload?.schools) ? payload.schools : [];
    for (const s of schools) {
      if (s?.photo) photos++;
      if (Array.isArray(s?.photos)) photos += s.photos.filter(Boolean).length;
      for (const c of (s?.classes || [])) {
        classes++;
        if (c?.photo) photos++;
        if (Array.isArray(c?.photos)) photos += c.photos.filter(Boolean).length;
        for (const st of (c?.students || [])) {
          students++;
          if (st?.photo) photos++;
        }
      }
    }
    return { schools: schools.length, classes, students, photos };
  }

  window.v10ConfirmDownloadBackup = function() {
    const cache = window._v10PendingBackupDownload;
    if (!cache || !cache.jsonStr) return;
    try {
      const blob = new Blob([cache.jsonStr], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = cache.filename;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        try { URL.revokeObjectURL(url); } catch (_) {}
        try { a.remove(); } catch (_) {}
      }, 1500);
      if (typeof window.markBackupCompletedV1394 === 'function') window.markBackupCompletedV1394();
      if (typeof closeModal === 'function') closeModal();
      if (typeof toast === 'function') {
        toast(`📦 پشتیبان کامل (${formatBytesFa(cache.bytes)}) با حفظ کامل کیفیت تمام عکس‌ها دانلود شد ✅`);
      }
    } catch (err) {
      if (typeof toast === 'function') toast('خطا در دانلود فایل پشتیبان: ' + String(err?.message || err));
    }
  };

  window.exportFullData = async function() {
    if (window.DamProgress) {
      window.DamProgress.start({
        title: '📦 آماده‌سازی فایل پشتیبان کامل',
        stage: 'در حال جمع‌آوری مدارس، نمرات، تصاویر و تنظیمات...',
        estimatedSec: 8,
        cancellable: true
      });
    }
    try {
    if (!window._cachedBookPdfBase64 && typeof loadBookPdfAsset === 'function') {
      try {
        const buf = await loadBookPdfAsset();
        if (buf) window._cachedBookPdfBase64 = window.arrayBufferToBase64(buf);
      } catch (_) {}
    }
    const payload = typeof window.buildBackupPayloadObject === 'function'
      ? window.buildBackupPayloadObject('full')
      : { ...(typeof db !== 'undefined' ? db : {}), backupType: 'full' };
    payload.appVersion = V10_VERSION;
    window.lastExportedBackupPayload = payload;

    const jsonStr = JSON.stringify(payload);
    const bytes = new Blob([jsonStr], { type: 'application/json' }).size;
    const stats = countPayloadPhotos(payload);
    const iso = (typeof localISODate === 'function') ? localISODate() : new Date().toISOString().slice(0, 10);
    const filename = `پشتیبان-کامل-v${V10_VERSION}-${iso}.json`;
    window._v10PendingBackupDownload = { jsonStr, bytes, filename, stats };

    const isOverTarget = bytes > BACKUP_TARGET_BYTES;
    const sizeLabel = formatBytesFa(bytes);
    if (window.DamProgress) window.DamProgress.done('پشتیبان آماده دانلود است ✅');
    } catch (_expErr) {
      if (window.DamProgress) window.DamProgress.hide();
      throw _expErr;
    }

    if (typeof openModal === 'function') {
      const hdr = (typeof formHeader === 'function')
        ? formHeader('📦 پیش‌نمایش و دانلود پشتیبان آفلاین کامل')
        : '<h3 style="margin:0 0 10px">📦 پیش‌نمایش و دانلود پشتیبان آفلاین کامل</h3>';
      openModal(hdr + `
        <div class="v10-backup-size-pill ${isOverTarget ? 'warn' : 'ok'}">
          <span>${isOverTarget ? '⚠️ حجم فایل بیش از ۱۵ مگابایت است' : '✅ حجم مناسب برای ذخیره آفلاین'}</span>
          <span>${sizeLabel}</span>
        </div>
        <p class="muted" style="font-size:12px;margin:0 0 8px;line-height:1.7">
          ${isOverTarget
            ? 'حجم واقعی پشتیبان از ۱۵ مگابایت بیشتر است؛ اما <b>هیچ عکس یا داده‌ای به‌صورت خودکار حذف نشده است</b> و تمام اطلاعات با کیفیت اصلی ذخیره می‌شوند.'
            : 'تمام مدارس، کلاس‌ها، دانش‌آموزان، نمرات، حضور و غیاب، آزمون‌ها و تصاویر با کیفیت اصلی در این فایل ذخیره می‌شوند.'}
        </p>
        <div class="v10-backup-stat-grid">
          <div class="v10-backup-stat-card"><b>${toFa(stats.schools)}</b><span>مدرسه</span></div>
          <div class="v10-backup-stat-card"><b>${toFa(stats.classes)}</b><span>کلاس</span></div>
          <div class="v10-backup-stat-card"><b>${toFa(stats.students)}</b><span>دانش‌آموز</span></div>
          <div class="v10-backup-stat-card"><b>${toFa(stats.photos)}</b><span>تصویر باکیفیت</span></div>
        </div>
        <div class="formactions">
          <button type="button" class="btn primary" onclick="v10ConfirmDownloadBackup()">📥 دانلود فایل پشتیبان (${sizeLabel})</button>
          <button type="button" class="btn gray" onclick="closeModal()">انصراف</button>
        </div>
      `);
    } else {
      window.v10ConfirmDownloadBackup();
    }
    return payload;
  };
  try { exportFullData = window.exportFullData; } catch (_) {}

  /* ==========================================================================
     ۴. دکمه رفت‌وبرگشت یک‌لمسی بین بخش آموزش (#teachView) و لیست امروز
     ========================================================================== */
  function readSavedTeachState() {
    try {
      const raw = localStorage.getItem(TEACH_RETURN_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function saveCurrentTeachState() {
    try {
      const root = (typeof db !== 'undefined' && db) ? db : window.db;
      const sel = document.getElementById('teacherBookLibrarySelect');
      const stage = document.getElementById('teacherPdfStage');
      const state = {
        bookId: (sel && sel.value) || root?.cachedBook?.id || '',
        bookName: root?.cachedBook?.name || '',
        page: Math.max(1, Number(window._teacherPdfPage) || 1),
        scrollTop: stage ? Number(stage.scrollTop) || 0 : 0,
        winScrollY: Number(window.scrollY) || 0,
        savedAt: Date.now()
      };
      localStorage.setItem(TEACH_RETURN_KEY, JSON.stringify(state));
      return state;
    } catch (_) {
      return null;
    }
  }
  window.v10SaveTeachReturnState = saveCurrentTeachState;

  function saveLastTodayClass(sid, cid) {
    if (!sid || !cid) return;
    try {
      localStorage.setItem(TODAY_LAST_CLASS_KEY, JSON.stringify({ sid, cid, at: Date.now() }));
    } catch (_) {}
  }

  function getLastTodayClass() {
    const root = (typeof db !== 'undefined' && db) ? db : window.db;
    const findS = typeof findSchool === 'function' ? findSchool : (id => root?.schools?.find(x => x.id === id));
    const findC = typeof findClass === 'function' ? findClass : ((sid, cid) => findS(sid)?.classes?.find(x => x.id === cid));

    if (window.currentSchoolId && window.currentClassId && findC(window.currentSchoolId, window.currentClassId)) {
      return { sid: window.currentSchoolId, cid: window.currentClassId };
    }
    try {
      const raw = localStorage.getItem(TODAY_LAST_CLASS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.sid && parsed?.cid && findC(parsed.sid, parsed.cid)) {
          return { sid: parsed.sid, cid: parsed.cid };
        }
      }
    } catch (_) {}
    const s0 = root?.schools?.[0];
    const c0 = s0?.classes?.[0];
    if (s0 && c0) return { sid: s0.id, cid: c0.id };
    return null;
  }

  window.v10JumpTeachToTodayList = function() {
    saveCurrentTeachState();
    const target = getLastTodayClass();
    if (!target) {
      if (typeof showView === 'function') showView('schools');
      if (typeof toast === 'function') toast('ابتدا یک مدرسه و کلاس ایجاد کنید تا لیست امروز باز شود.');
      return;
    }
    if (typeof openClass === 'function') openClass(target.sid, target.cid);
    setTimeout(() => {
      if (typeof window.openTodayList === 'function') {
        window.openTodayList(target.sid, target.cid);
      }
      setTimeout(() => {
        injectTodayToTeachButton();
        upgradeTodaySearchBarV10();
      }, 90);
    }, 60);
  };

  window.v10JumpTodayListToTeach = async function() {
    const saved = readSavedTeachState();
    if (typeof showView === 'function') showView('teachView');
    if (!saved) return;

    const restorePos = () => {
      const targetPage = Math.max(1, Number(saved.page) || 1);
      window._teacherPdfPage = targetPage;
      if (window.TeachAssistant) {
        if (typeof window.TeachAssistant.goStudyPage === 'function') {
          window.TeachAssistant.goStudyPage(targetPage);
        } else if (typeof window.TeachAssistant.renderCachedBookUI === 'function') {
          window.TeachAssistant.renderCachedBookUI();
        }
      }
      setTimeout(() => {
        const stage = document.getElementById('teacherPdfStage');
        if (stage && saved.scrollTop > 0) stage.scrollTop = saved.scrollTop;
        if (saved.winScrollY > 0) window.scrollTo({ top: saved.winScrollY, behavior: 'auto' });
      }, 140);
    };

    const sel = document.getElementById('teacherBookLibrarySelect');
    if (saved.bookId && sel && sel.value !== saved.bookId && window.TeachAssistant && typeof window.TeachAssistant.switchLibraryBook === 'function') {
      try {
        await window.TeachAssistant.switchLibraryBook(saved.bookId);
      } catch (_) {}
      setTimeout(restorePos, 180);
    } else {
      setTimeout(restorePos, 80);
    }
  };

  function injectTeachToTodayButton() {
    const teachView = document.getElementById('teachView');
    if (!teachView || document.getElementById('v10TeachToTodayBtn')) return;
    const titleEl = document.getElementById('teachMainTitle');
    const headerRow = titleEl ? titleEl.parentElement : teachView.firstElementChild;
    if (!headerRow) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'v10TeachToTodayBtn';
    btn.className = 'v10-nav-jump-btn';
    btn.title = 'ذخیره صفحه فعلی کتاب و رفتن به لیست امروز';
    btn.innerHTML = '📋 رفتن به لیست امروز';
    btn.addEventListener('click', window.v10JumpTeachToTodayList);
    headerRow.appendChild(btn);
  }

  function injectTodayToTeachButton() {
    const cont = document.getElementById('classTodayListContainer');
    if (!cont) return;
    const saved = readSavedTeachState();
    const pageBadge = saved && saved.page ? `<span class="v10-nav-jump-badge">ص ${toFa(saved.page)}</span>` : '';

    let btn = document.getElementById('v10TodayToTeachBtn');
    if (btn) {
      btn.innerHTML = `📖 بازگشت به آموزش ${pageBadge}`;
      return;
    }

    const headActions = cont.querySelector('.actions') || cont.querySelector('.td-list-head') || cont.firstElementChild;
    if (!headActions) return;
    btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'v10TodayToTeachBtn';
    btn.className = 'v10-nav-jump-btn';
    btn.title = 'بازگشت مستقیم به همان صفحه کتاب در بخش آموزش';
    btn.innerHTML = `📖 بازگشت به آموزش ${pageBadge}`;
    btn.addEventListener('click', window.v10JumpTodayListToTeach);
    headActions.insertBefore(btn, headActions.firstChild);
  }

  /* ==========================================================================
     ۵. قلاب‌های امن روی رندر لیست امروز، بخش آموزش و داشبورد
     ========================================================================== */
  if (typeof window.openTodayList === 'function') {
    const _origOpenTodayList = window.openTodayList;
    window.openTodayList = function(sid, cid) {
      saveLastTodayClass(sid, cid);
      const r = _origOpenTodayList.apply(this, arguments);
      setTimeout(() => {
        injectTodayToTeachButton();
        upgradeTodaySearchBarV10();
      }, 60);
      return r;
    };
  }

  if (typeof window.renderTodayListInner === 'function') {
    const _origRenderTodayV10 = window.renderTodayListInner;
    window.renderTodayListInner = function(sid, cid) {
      saveLastTodayClass(sid, cid);
      const r = _origRenderTodayV10.apply(this, arguments);
      setTimeout(() => {
        injectTodayToTeachButton();
        upgradeTodaySearchBarV10();
      }, 65);
      return r;
    };
  }

  if (typeof window.renderDashboard === 'function') {
    const _origRenderDashV10 = window.renderDashboard;
    window.renderDashboard = function() {
      const r = _origRenderDashV10.apply(this, arguments);
      updateCopperChronoTick();
      return r;
    };
  }

  if (window.TeachAssistant && typeof window.TeachAssistant.goStudyPage === 'function') {
    const _origGoPage = window.TeachAssistant.goStudyPage.bind(window.TeachAssistant);
    window.TeachAssistant.goStudyPage = function(p) {
      const r = _origGoPage(p);
      setTimeout(saveCurrentTeachState, 80);
      return r;
    };
  }

  function syncTopVersionBadge() {
    const el = document.getElementById('topVersion');
    if (el) el.textContent = `نسخه ${V10_VERSION_FA}`;
  }

  function bootV10Phase1() {
    syncTopVersionBadge();
    injectTeachToTodayButton();
    injectTodayToTeachButton();
    upgradeTodaySearchBarV10();

    /* تم برنامه روی نارنجی کلاسیک یکپارچه شده است */
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(bootV10Phase1, 160));
  } else {
    setTimeout(bootV10Phase1, 160);
  }
})();
;

/* --- Block #32 (id="v101Phase2Module") --- */
(function() {
  'use strict';

  const FULL_EXAM_BANK_KEY = 'danesh_amooz_man_full_exam_bank_v101';
  const DUMMY_Q_IDS = new Set(['qb_101', 'qb_102', 'qb_103', 'qb_104', 'qb_105']);

      
  /* ==========================================================================
     ۱. پاک‌سازی قطعی ۵ سؤال آزمایشی پیش‌فرض از حافظه کاربر (بدون حذف سؤالات واقعی)
     ========================================================================== */
  function purgeLegacyDummyQuestions() {
    if (!window.ExamApp) return;
    try {
      const key = window.ExamApp.questionBankKey || 'danesh_amooz_man_question_bank_v930';
      const raw = localStorage.getItem(key);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          const cleaned = arr.filter(q => !q || !DUMMY_Q_IDS.has(String(q.id || '')));
          if (cleaned.length !== arr.length) {
            localStorage.setItem(key, JSON.stringify(cleaned));
          }
          window.ExamApp.questionBank = cleaned;
        }
      } else if (Array.isArray(window.ExamApp.questionBank)) {
        window.ExamApp.questionBank = window.ExamApp.questionBank.filter(q => !q || !DUMMY_Q_IDS.has(String(q.id || '')));
      }
    } catch (_) {}
  }

  /* ==========================================================================
     ۲. پارسر فوق‌مقاوم JSON و متن برای حالت بدون API
        پشتیبانی از: <think>، متن اضافی قبل/بعد، ویرگول پایانی، ارقام فارسی/عربی،
        JSON نیمه‌کاره/شکسته، نام فیلدهای متفاوت مدل‌ها (DeepSeek/Gemini/ChatGPT)
     ========================================================================== */
  function normalizeQuestionType(rawType, qObj) {
    const t = String(rawType || '').trim().toLowerCase();
    if (['mcq', 'mc', 'multiple_choice', 'multiple-choice', 'choice', 'test', 'تستی', 'چهارگزینه‌ای', 'چهارگزینه ای'].includes(t)) return 'mcq';
    if (['tf', 'true_false', 'true-false', 'boolean', 'صحیح/غلط', 'صحیح و غلط', 'ص/غ'].includes(t)) return 'tf';
    if (['blank', 'fill_blank', 'fill-in-the-blank', 'cloze', 'جاخالی', 'جای خالی', 'جای‌خالی'].includes(t)) return 'blank';
    if (['match', 'matching', 'وصل‌کردنی', 'وصل کردنی'].includes(t)) return 'match';
    if (['desc', 'descriptive', 'essay', 'short_answer', 'open', 'تشریحی'].includes(t)) return 'desc';
    if (Array.isArray(qObj?.options) && qObj.options.length >= 2) return 'mcq';
    if (Array.isArray(qObj?.pairs) && qObj.pairs.length >= 2) return 'match';
    if (qObj?.tfCorrect != null) return 'tf';
    if (qObj?.blankWord != null) return 'blank';
    return 'desc';
  }

  function normalizeParsedQuestion(raw, defaultStep) {
    if (!raw || typeof raw !== 'object') return null;
    const text = String(raw.text || raw.question || raw.q || raw.stem || raw.title || '').trim();
    if (!text) return null;

    const type = normalizeQuestionType(raw.type || raw.kind || raw.qType, raw);
    const rawScore = Number(toEnDigits(raw.score ?? raw.points ?? raw.mark ?? raw.barom ?? raw.grade ?? 1));
    const step = Number(defaultStep) || 0.25;
    let score = (Number.isFinite(rawScore) && rawScore > 0) ? rawScore : (type === 'tf' ? 0.25 : type === 'desc' ? 1.5 : 0.5);
    score = Math.max(step, Math.round(score / step) * step);
    score = Math.round(score * 100) / 100;

    const out = {
      id: Date.now() + Math.floor(Math.random() * 100000),
      type,
      text,
      score,
      hint: String(raw.hint || raw.guide || '').trim(),
      explanation: String(raw.explanation || raw.answer_explanation || raw.solution || raw.answer || '').trim()
    };

    if (type === 'mcq') {
      const opts = Array.isArray(raw.options) ? raw.options
        : Array.isArray(raw.choices) ? raw.choices
        : Array.isArray(raw.items) ? raw.items : [];
      out.options = opts.map(o => String(o || '').trim()).filter(Boolean).slice(0, 4);
      while (out.options.length < 4) out.options.push(`گزینه ${toFa(out.options.length + 1)}`);
      let ci = Number(toEnDigits(raw.correctIndex ?? raw.correct_index ?? raw.answerIndex ?? 0));
      if (!Number.isFinite(ci) || ci < 0 || ci >= out.options.length) ci = 0;
      out.correctIndex = Math.floor(ci);
    } else if (type === 'tf') {
      const ansRaw = String(raw.tfCorrect ?? raw.correct ?? raw.answer ?? 'صحیح').trim().toLowerCase();
      out.tfCorrect = (ansRaw === 'false' || ansRaw === 'غلط' || ansRaw === 'نادرست' || ansRaw === 'خیر') ? 'غلط' : 'صحیح';
    } else if (type === 'blank') {
      out.blankWord = String(raw.blankWord ?? raw.blank_word ?? raw.answer ?? raw.correct ?? '').trim();
    } else if (type === 'match') {
      const pairs = Array.isArray(raw.pairs) ? raw.pairs : [];
      out.pairs = pairs.map(p => ({
        left: String(p?.left ?? p?.a ?? p?.[0] ?? '').trim(),
        right: String(p?.right ?? p?.b ?? p?.[1] ?? '').trim()
      })).filter(p => p.left || p.right);
    } else {
      const lns = Number(toEnDigits(raw.lines ?? 3));
      out.lines = (Number.isFinite(lns) && lns >= 1 && lns <= 10) ? Math.floor(lns) : 3;
    }
    return out;
  }

  function sanitizeJsonText(str) {
    let s = String(str || '');
    // ۱. حذف کامل بلوک‌های <think>...</think> یا </think> باقی‌مانده
    s = s.replace(/<think>[\s\S]*?<\/think>/gi, '');
    s = s.replace(/^[\s\S]*?<\/think>/i, '');
    // ۲. حذف حصارهای Markdown
    s = s.replace(/```(?:json|javascript|js)?/gi, '').replace(/```/g, '');
    // ۳. تبدیل ارقام فارسی/عربی خارج از رشته یا داخل اعداد JSON (حفظ متن فارسی داخل رشته‌ها در مرحله بعد)
    s = s.replace(/:\s*([۰-۹٠-٩]+(?:[./٫][۰-۹٠-٩]+)?)/g, (_, num) => ': ' + toEnDigits(num).replace('٫', '.'));
    // ۴. تبدیل نقل‌قول‌های هوشمند به نقل‌قول استاندارد
    s = s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
    // ۵. حذف ویرگول‌های اضافی قبل از } یا ]
    s = s.replace(/,\s*([}\]])/g, '$1');
    return s.trim();
  }

  function extractCompleteQuestionObjectsFallback(text) {
    // استخراج اشیای کامل {...} در هر عمقی از JSON ناقص/قطع‌شده (مثلاً داخل آرایه باز questions)
    const objs = [];
    const seen = new Set();
    const stack = [];
    let inStr = false;
    let escNext = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inStr) {
        if (escNext) { escNext = false; continue; }
        if (ch === '\\') { escNext = true; continue; }
        if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') { inStr = true; continue; }
      if (ch === '{') {
        stack.push(i);
      } else if (ch === '}' && stack.length > 0) {
        const start = stack.pop();
        const chunk = text.slice(start, i + 1).replace(/,\s*([}\]])/g, '$1');
        try {
          const parsed = JSON.parse(chunk);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            if (parsed.text || parsed.question || parsed.q) {
              const key = String(parsed.text || parsed.question || parsed.q).trim();
              if (key && !seen.has(key)) {
                seen.add(key);
                objs.push(parsed);
              }
            }
          }
        } catch (_) {}
      }
    }
    return objs;
  }

  window.v101ParseNoApiResponse = function(rawInput) {
    const step = typeof window.getScoreRoundStep === 'function' ? window.getScoreRoundStep() : 0.25;
    const cleaned = sanitizeJsonText(rawInput);
    let detectedGrade = '';
    let detectedSubject = '';
    let rawQuestions = [];
    let warnings = [];

    // تلاش اول: پارس مستقیم JSON کامل (آبجکت یا آرایه)
    const firstObj = cleaned.indexOf('{');
    const firstArr = cleaned.indexOf('[');
    let startIdx = -1;
    let endIdx = -1;
    if (firstObj !== -1 && (firstArr === -1 || firstObj < firstArr)) {
      startIdx = firstObj;
      endIdx = cleaned.lastIndexOf('}');
    } else if (firstArr !== -1) {
      startIdx = firstArr;
      endIdx = cleaned.lastIndexOf(']');
    }

    if (startIdx !== -1 && endIdx > startIdx) {
      const candidate = cleaned.slice(startIdx, endIdx + 1).replace(/,\s*([}\]])/g, '$1');
      try {
        const parsed = JSON.parse(candidate);
        if (Array.isArray(parsed)) {
          rawQuestions = parsed;
        } else if (parsed && typeof parsed === 'object') {
          detectedGrade = String(parsed.detectedGrade || parsed.grade || '').trim();
          detectedSubject = String(parsed.detectedSubject || parsed.subject || '').trim();
          if (Array.isArray(parsed.questions)) rawQuestions = parsed.questions;
          else if (Array.isArray(parsed.items)) rawQuestions = parsed.items;
          else if (parsed.text || parsed.question) rawQuestions = [parsed];
        }
      } catch (_) {
        // تلاش دوم: استخراج اشیای سالم از JSON ناقص یا نیمه‌کاره
        const salvaged = extractCompleteQuestionObjectsFallback(cleaned);
        if (salvaged.length > 0) {
          rawQuestions = salvaged;
          warnings.push('ساختار JSON ناقص بود اما تمام سؤالات سالم آن با موفقیت بازیابی شدند.');
        }
      }
    } else if (cleaned.includes('{')) {
      const salvaged = extractCompleteQuestionObjectsFallback(cleaned);
      if (salvaged.length > 0) {
        rawQuestions = salvaged;
        warnings.push('انتهای پاسخ هوش مصنوعی قطع شده بود؛ سؤالات کامل موجود بازیابی شدند.');
      }
    }

    // تلاش سوم: تبدیل هوشمند متن شماره‌دار فارسی (در صورت نبود JSON)
    if (rawQuestions.length === 0) {
      const lines = cleaned.split(/\n+/).map(l => l.trim()).filter(Boolean);
      for (const line of lines) {
        if (/^(\d+|[۰-۹٠-٩]+)[\.\-\)\s]+/.test(line) || line.endsWith('؟') || line.endsWith('?')) {
          const qTxt = line.replace(/^(\d+|[۰-۹٠-٩]+)[\.\-\)\s]+/, '').trim();
          if (qTxt.length >= 6) {
            rawQuestions.push({
              type: (qTxt.includes('صحیح') && qTxt.includes('غلط')) ? 'tf' : (qTxt.includes('...') || qTxt.includes('___')) ? 'blank' : 'desc',
              text: qTxt,
              score: step * 2
            });
          }
        }
      }
      if (rawQuestions.length > 0) {
        warnings.push('پاسخ به‌صورت متن عادی تشخیص داده شد و به ساختار استاندارد سؤال تبدیل گردید.');
      }
    }

    const questions = rawQuestions
      .map(q => normalizeParsedQuestion(q, step))
      .filter(Boolean);

    return { ok: questions.length > 0, detectedGrade, detectedSubject, questions, warnings };
  };

  /* ==========================================================================
     ۳. ارتقای رابط کاربری حالت بدون API با راهنمای کامل و پیش‌نمایش قابل ویرایش
     ========================================================================== */
  let _v101PreviewDraft = null;

  function renderNoApiPreviewUI() {
    const box = document.getElementById('v101NoApiPreviewBox');
    if (!box) return;
    if (!_v101PreviewDraft || !_v101PreviewDraft.questions.length) {
      box.style.display = 'none';
      box.innerHTML = '';
      return;
    }
    const qs = _v101PreviewDraft.questions;
    const totalScore = Math.round(qs.reduce((acc, q) => acc + (Number(q.score) || 0), 0) * 100) / 100;
    const typeLabels = { mcq: 'تستی', tf: 'صحیح/غلط', blank: 'جای‌خالی', match: 'وصل‌کردنی', desc: 'تشریحی' };

    box.style.display = 'block';
    box.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;margin-bottom:8px">
        <b style="font-size:12.5px;color:#059669">✅ پیش‌نمایش قابل ویرایش (${toFa(qs.length)} سؤال · جمع بارم: ${toFa(totalScore)} نمره)</b>
        <button type="button" class="btn primary btn-sm" onclick="ExamApp.v101CommitNoApiPreview()">✅ تأیید و ثبت در برگه آزمون</button>
      </div>
      ${_v101PreviewDraft.warnings.length ? `<div style="font-size:11px;color:#B45309;margin-bottom:8px">⚠️ ${_v101PreviewDraft.warnings.map(safeEsc).join(' · ')}</div>` : ''}
      <div style="max-height:280px;overflow-y:auto;padding-left:2px">
        ${qs.map((q, idx) => `
          <div class="v101-preview-item">
            <div class="v101-preview-item-head">
              <span class="chip" style="font-size:10.5px">سؤال ${toFa(idx + 1)} | ${typeLabels[q.type] || 'تشریحی'}</span>
              <div style="display:flex;align-items:center;gap:6px">
                <label style="font-size:10.5px">بارم:</label>
                <input type="number" step="0.25" min="0.25" value="${q.score}" style="width:62px;height:28px;text-align:center;font-weight:900;font-size:11.5px" onchange="ExamApp.v101EditPreviewField(${idx}, 'score', this.value)">
                <button type="button" class="btn danger btn-sm" style="padding:3px 7px" onclick="ExamApp.v101RemovePreviewItem(${idx})" title="حذف این سؤال">🗑️</button>
              </div>
            </div>
            <textarea onchange="ExamApp.v101EditPreviewField(${idx}, 'text', this.value)">${safeEsc(q.text)}</textarea>
          </div>
        `).join('')}
      </div>
      <div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap">
        <button type="button" class="btn primary" style="flex:1" onclick="ExamApp.v101CommitNoApiPreview()">✅ تأیید نهایی و انتقال به برگه A4</button>
        <button type="button" class="btn gray btn-sm" onclick="ExamApp.v101ClearNoApiPreview()">بستن پیش‌نمایش</button>
      </div>
    `;
  }

  function enhanceNoApiModalDOM() {
    // v13.0.117: #noApiModal is intentionally minimal (2-button clean layout: Copy Prompt + Paste & Import).
    // Do not inject legacy guide boxes or extra preview buttons.
  }

  /* ==========================================================================
     ۴. بانک نمونه سؤالات کامل (ذخیره، مشاهده، ویرایش، چاپ و حذف با تأیید)
     ========================================================================== */
  function loadFullExamBank() {
    try {
      const raw = localStorage.getItem(FULL_EXAM_BANK_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }
  function saveFullExamBank(list) {
    try {
      localStorage.setItem(FULL_EXAM_BANK_KEY, JSON.stringify(Array.isArray(list) ? list : []));
    } catch (_) {}
  }

  function renderFullExamBankSection() {
    const host = document.getElementById('v101FullSampleBankList');
    if (!host) return;
    const searchVal = String(document.getElementById('v101SampleBankSearch')?.value || '').trim().toLowerCase();
    const all = loadFullExamBank();
    const badge = document.getElementById('v101SampleBankCount');
    if (badge) badge.textContent = `${toFa(all.length)} نمونه سؤال کامل`;

    const filtered = !searchVal ? all : all.filter(item => {
      const hay = `${item.title || ''} ${item.subject || ''} ${item.grade || ''} ${item.date || ''}`.toLowerCase();
      return hay.includes(searchVal);
    });

    if (!filtered.length) {
      host.innerHTML = `<div class="muted" style="text-align:center;padding:12px;font-size:12px">${all.length ? 'نمونه سؤالی با این عبارت پیدا نشد.' : 'هنوز نمونه سؤال کاملی ذخیره نکرده‌اید. پس از طراحی آزمون، دکمه «💾 ذخیره آزمون فعلی در بانک نمونه سؤالات» را بزنید.'}</div>`;
      return;
    }

    host.innerHTML = filtered.map(ex => `
      <div class="v101-sample-exam-row">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap">
          <b style="font-size:13px;color:var(--text-main)">📄 ${safeEsc(ex.title || 'نمونه سؤال بدون عنوان')}</b>
          <span class="chip" style="font-size:10.5px;font-weight:900">${toFa(ex.totalScore || 0)} نمره | ${toFa((ex.questions || []).length)} سؤال</span>
        </div>
        <div class="v101-sample-exam-meta">
          ${ex.subject ? `<span>📘 درس: ${safeEsc(ex.subject)}</span>` : ''}
          ${ex.grade ? `<span>🎓 پایه: ${safeEsc(ex.grade)}</span>` : ''}
          ${ex.date ? `<span>📅 تاریخ: ${safeEsc(ex.date)}</span>` : ''}
          ${ex.duration ? `<span>⏱️ ${toFa(ex.duration)} دقیقه</span>` : ''}
        </div>
        <div class="v101-sample-exam-actions">
          <button type="button" class="btn primary btn-sm" onclick="ExamApp.v101OpenFullSampleExam('${ex.id}', false)">👁️ باز کردن و ویرایش</button>
          <button type="button" class="btn soft btn-sm" onclick="ExamApp.v101OpenFullSampleExam('${ex.id}', true)">🖨️ چاپ مستقیم</button>
          <button type="button" class="btn danger btn-sm" onclick="ExamApp.v101DeleteFullSampleExam('${ex.id}')">🗑️ حذف</button>
        </div>
      </div>
    `).join('');
  }

  function injectFullSampleExamBankUI() {
    /* v13.0.117: باکس تکراری بانک نمونه سؤالات کامل از تب آرشیو حذف شد تا صفحه آرشیو خلوت و یکپارچه بماند */
    const existing = document.getElementById('v101FullSampleBankCard');
    if (existing) existing.remove();
  }

  /* ==========================================================================
     ۵. اتصال متدهای فاز دوم به ExamApp و بکاپ آفلاین
     ========================================================================== */
  function attachPhase2Methods() {
    if (!window.ExamApp) return;
    purgeLegacyDummyQuestions();

    // ذخیره کامل آزمون جاری در بانک نمونه سؤالات کامل
    window.ExamApp.v101SaveCurrentAsFullSample = function() {
      const qs = (typeof this.getActiveQuestions === 'function')
        ? this.getActiveQuestions()
        : (this.state?.branches?.[this.currentBranch] || []);
      if (!Array.isArray(qs) || qs.length === 0) {
        if (typeof toast === 'function') toast('ابتدا حداقل یک سؤال در برگه آزمون طراحی کنید تا به‌عنوان نمونه سؤال کامل ذخیره شود.');
        return false;
      }
      const hdr = this.state?.header || {};
      const totalScore = Math.round(qs.reduce((s, q) => s + (Number(q?.score) || 0), 0) * 100) / 100;
      const defaultTitle = `${hdr.subject || 'آزمون'} — ${hdr.grade || 'کلاسی'} (${hdr.mainTitle || 'نمونه سؤال'})`;
      const record = {
        id: 'fexam_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        title: defaultTitle.trim(),
        subject: hdr.subject || '',
        grade: hdr.grade || '',
        date: hdr.date || (typeof formatJalaliDate === 'function' && typeof localISODate === 'function' ? formatJalaliDate(localISODate()) : ''),
        duration: Number(document.getElementById('aiExamDuration')?.value) || Number(hdr.time) || 20,
        level: document.getElementById('aiLevel')?.value || 'استاندارد امتحانی',
        totalScore,
        branch: this.currentBranch || 'الف',
        header: JSON.parse(JSON.stringify(hdr)),
        switches: JSON.parse(JSON.stringify(this.state?.switches || {})),
        questions: JSON.parse(JSON.stringify(qs)),
        savedAt: Date.now()
      };
      const list = loadFullExamBank();
      list.unshift(record);
      if (list.length > 120) list.length = 120;
      saveFullExamBank(list);
      renderFullExamBankSection();
      if (typeof toast === 'function') toast(`✅ نمونه سؤال کامل «${record.title}» (${toFa(qs.length)} سؤال | ${toFa(totalScore)} نمره) ذخیره شد.`);
      return true;
    };

    window.ExamApp.v101OpenFullSampleExam = function(sampleId, printImmediately = false) {
      const list = loadFullExamBank();
      const found = list.find(x => String(x.id) === String(sampleId));
      if (!found) {
        if (typeof toast === 'function') toast('این نمونه سؤال در بانک یافت نشد.');
        return false;
      }
      const br = this.currentBranch || 'الف';
      if (!this.state.branches) this.state.branches = { 'الف': [], 'ب': [], 'ج': [], 'د': [] };
      this.state.branches[br] = JSON.parse(JSON.stringify(found.questions || []));
      if (found.header && typeof found.header === 'object') {
        this.state.header = { ...(this.state.header || {}), ...JSON.parse(JSON.stringify(found.header)) };
      }
      if (found.switches && typeof found.switches === 'object') {
        this.state.switches = { ...(this.state.switches || {}), ...JSON.parse(JSON.stringify(found.switches)) };
      }
      if (document.getElementById('aiTotalTarget') && found.totalScore) {
        document.getElementById('aiTotalTarget').value = found.totalScore;
      }
      if (document.getElementById('aiExamDuration') && found.duration) {
        document.getElementById('aiExamDuration').value = found.duration;
      }
      if (typeof this.save === 'function') this.save();
      if (typeof this.saveState === 'function') this.saveState();
      if (typeof this.renderAll === 'function') this.renderAll();
      if (typeof this.renderSheet === 'function') this.renderSheet();

      const previewTab = document.getElementById('mobPreviewTabBtn');
      if (typeof this.openTab === 'function') this.openTab('preview', previewTab);

      if (typeof toast === 'function') toast(`📂 نمونه سؤال «${found.title}» با تمام سؤالات و سربرگ باز شد.`);
      if (printImmediately && typeof this.printSheetNow === 'function') {
        setTimeout(() => this.printSheetNow(), 220);
      }
      return true;
    };

    window.ExamApp.v101DeleteFullSampleExam = async function(sampleId) {
      const list = loadFullExamBank();
      const found = list.find(x => String(x.id) === String(sampleId));
      if (!found) return;
      const ask = typeof window.damConfirmModal === 'function'
        ? await window.damConfirmModal(`آیا از حذف نمونه سؤال کامل «${found.title}» مطمئن هستید؟`, { danger: true, title: '🗑️ حذف نمونه سؤال', confirmText: 'حذف شود' })
        : (typeof window.smartConfirm === 'function' ? window.smartConfirm(`حذف نمونه سؤال کامل «${found.title}»؟`) : false);
      if (!ask) return;
      saveFullExamBank(list.filter(x => String(x.id) !== String(sampleId)));
      renderFullExamBankSection();
      if (typeof toast === 'function') toast('🗑️ نمونه سؤال کامل از بانک حذف شد.');
    };

    window.ExamApp.v101RenderFullSampleBank = renderFullExamBankSection;

    // پیش‌نمایش قابل ویرایش و ثبت ایمن در حالت بدون API
    window.ExamApp.v101PreviewNoApiJSON = function() {
      const raw = String(document.getElementById('noApiPasteBox')?.value || '').trim();
      if (!raw) {
        if (typeof toast === 'function') toast('لطفاً ابتدا پاسخ هوش مصنوعی را در کادر بالا پیست کنید.');
        return false;
      }
      const parsed = window.v101ParseNoApiResponse(raw);
      if (!parsed.ok) {
        if (typeof toast === 'function') toast('سؤال معتبری در متن پیست‌شده شناسایی نشد. لطفاً پاسخ کامل هوش مصنوعی را کپی کنید.');
        return false;
      }
      _v101PreviewDraft = parsed;
      renderNoApiPreviewUI();
      return true;
    };

    window.ExamApp.v101EditPreviewField = function(idx, field, val) {
      if (!_v101PreviewDraft || !_v101PreviewDraft.questions[idx]) return;
      if (field === 'score') {
        const n = Number(toEnDigits(val));
        if (Number.isFinite(n) && n > 0) _v101PreviewDraft.questions[idx].score = Math.round(n * 100) / 100;
      } else if (field === 'text') {
        _v101PreviewDraft.questions[idx].text = String(val || '').trim();
      }
      renderNoApiPreviewUI();
    };

    window.ExamApp.v101RemovePreviewItem = function(idx) {
      if (!_v101PreviewDraft) return;
      _v101PreviewDraft.questions.splice(idx, 1);
      renderNoApiPreviewUI();
    };

    window.ExamApp.v101ClearNoApiPreview = function() {
      _v101PreviewDraft = null;
      renderNoApiPreviewUI();
    };

    window.ExamApp.v101CommitNoApiPreview = function() {
      if (!_v101PreviewDraft || !_v101PreviewDraft.questions.length) return false;
      const br = this.currentBranch || 'الف';
      if (!this.state.branches) this.state.branches = { 'الف': [], 'ب': [], 'ج': [], 'د': [] };
      const clearBefore = Boolean(document.getElementById('swClearBeforeAi')?.checked ?? this.state?.switches?.clearBeforeAi);
      if (clearBefore) this.state.branches[br] = [];
      _v101PreviewDraft.questions.forEach(q => {
        if (q && q.text) this.state.branches[br].push(JSON.parse(JSON.stringify(q)));
      });
      if (_v101PreviewDraft.detectedGrade && this.state.header) this.state.header.grade = _v101PreviewDraft.detectedGrade;
      if (_v101PreviewDraft.detectedSubject && this.state.header) this.state.header.subject = _v101PreviewDraft.detectedSubject;
      if (typeof this.balanceScoresTo === 'function') {
        try { this.balanceScoresTo(); } catch (_) {}
      }
      if (typeof this.save === 'function') this.save();
      if (typeof this.saveState === 'function') this.saveState();
      if (typeof this.renderAll === 'function') this.renderAll();
      if (typeof this.renderSheet === 'function') this.renderSheet();
      const count = _v101PreviewDraft.questions.length;
      _v101PreviewDraft = null;
      renderNoApiPreviewUI();
      if (typeof this.closeModal === 'function') this.closeModal('noApiModal');
      if (typeof this.openTab === 'function') this.openTab('preview', document.getElementById('mobPreviewTabBtn'));
      if (typeof toast === 'function') toast(`✅ ${toFa(count)} سؤال با موفقیت بررسی و روی برگه آزمون ثبت شد.`);
      return true;
    };

    // ارتقای importNoApiJSON تا همیشه از پارسر مقاوم جدید استفاده کند
    window.ExamApp.importNoApiJSON = function() {
      if (_v101PreviewDraft && _v101PreviewDraft.questions.length > 0) {
        return this.v101CommitNoApiPreview();
      }
      const raw = String(document.getElementById('noApiPasteBox')?.value || '').trim();
      if (!raw) {
        if (typeof toast === 'function') toast('لطفاً ابتدا پاسخ هوش مصنوعی را در کادر پیست کنید.');
        return false;
      }
      const parsed = window.v101ParseNoApiResponse(raw);
      if (!parsed.ok) {
        if (typeof toast === 'function') toast('سؤال معتبری در پاسخ شناسایی نشد. لطفاً خروجی کامل هوش مصنوعی را پیست کنید.');
        return false;
      }
      _v101PreviewDraft = parsed;
      return this.v101CommitNoApiPreview();
    };

    // همگام‌سازی تنظیمات بالا پیش از اجرای طراحی خودکار آزمون
    if (typeof window.ExamApp.generateQuestionsByAI === 'function') {
      const _origGenAI = window.ExamApp.generateQuestionsByAI.bind(window.ExamApp);
      window.ExamApp.generateQuestionsByAI = async function(...args) {
        try {
          const stepEl = document.getElementById('aiScoreRoundStep');
          if (stepEl && typeof window.setGlobalScoreRoundStep === 'function') {
            window.setGlobalScoreRoundStep(stepEl.value);
          }
          const durEl = document.getElementById('aiExamDuration');
          if (durEl && typeof this.syncDurationToHeader === 'function') {
            this.syncDurationToHeader(durEl.value);
          }
          if (typeof this.syncSwitchesFromUI === 'function') this.syncSwitchesFromUI();
        } catch (_) {}
        const res = await _origGenAI(...args);
        const btn = document.getElementById('btnRunAi');
        if (btn && !btn.disabled) btn.textContent = '✨ طراحی خودکار آزمون طبق تنظیمات بالا';
        return res;
      };
    }

    // قلاب روی openNoApiModal و renderQuestionBankUI
    if (typeof window.ExamApp.openNoApiModal === 'function') {
      const _origOpenNoApi = window.ExamApp.openNoApiModal.bind(window.ExamApp);
      window.ExamApp.openNoApiModal = function(...args) {
        enhanceNoApiModalDOM();
        _v101PreviewDraft = null;
        renderNoApiPreviewUI();
        return _origOpenNoApi(...args);
      };
    }
    if (typeof window.ExamApp.renderQuestionBankUI === 'function') {
      const _origRenderBank = window.ExamApp.renderQuestionBankUI.bind(window.ExamApp);
      window.ExamApp.renderQuestionBankUI = function(...args) {
        purgeLegacyDummyQuestions();
        const r = _origRenderBank(...args);
        injectFullSampleExamBankUI();
        return r;
      };
    }

    // افزودن بانک نمونه سؤالات کامل به بکاپ آفلاین برای حفظ همیشگی اطلاعات
    if (typeof window.buildBackupPayloadObject === 'function') {
      const _origBuildBackupV101 = window.buildBackupPayloadObject;
      window.buildBackupPayloadObject = function(type = 'full') {
        const payload = _origBuildBackupV101.apply(this, arguments);
        if (payload && typeof payload === 'object') {
          payload.fullSampleExamBankV101 = loadFullExamBank();
        }
        return payload;
      };
      try { buildBackupPayloadObject = window.buildBackupPayloadObject; } catch (_) {}
    }

    enhanceNoApiModalDOM();
    injectFullSampleExamBankUI();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(attachPhase2Methods, 220));
  } else {
    setTimeout(attachPhase2Methods, 220);
  }
})();
;

/* --- Block #33 (id="v102Phase3Module") --- */
(function() {
  'use strict';

  const ARCHIVE_DAYS = 180;
  const ARCHIVE_MS = ARCHIVE_DAYS * 24 * 60 * 60 * 1000;
  const PAPERS_LS_FALLBACK_KEY = 'danesh_amooz_man_graded_papers_v102';
  const PAPER_IMG_PREFIX = 'v102_paper_img_';

      function normName(s) {
    if (typeof window.v10NormSearchText === 'function') return window.v10NormSearchText(s);
    return toEnDigits(String(s || ''))
      .replace(/[يیئى]/g, 'ی')
      .replace(/[كک]/g, 'ک')
      .replace(/[ةۀ]/g, 'ه')
      .replace(/[أإآ]/g, 'ا')
      .replace(/\u200c/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }
      function todayJalali() {
    if (typeof formatJalaliDate === 'function' && typeof localISODate === 'function') {
      return formatJalaliDate(localISODate());
    }
    try { return new Date().toLocaleDateString('fa-IR'); } catch (_) { return new Date().toISOString().slice(0, 10); }
  }
  function getDbRoot() {
    return (typeof db !== 'undefined' && db) ? db : (window.db || { schools: [] });
  }
  function persistAll() {
    try {
      const root = getDbRoot();
      localStorage.setItem(PAPERS_LS_FALLBACK_KEY, JSON.stringify(root.gradedPapersV102 || []));
    } catch (_) {}
    if (typeof savePersistent === 'function') {
      try { savePersistent(); } catch (_) {}
    } else if (typeof save === 'function') {
      try { save(); } catch (_) {}
    }
  }
  function ensurePapersArray() {
    const root = getDbRoot();
    if (!Array.isArray(root.gradedPapersV102)) {
      try {
        const raw = localStorage.getItem(PAPERS_LS_FALLBACK_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        root.gradedPapersV102 = Array.isArray(parsed) ? parsed : [];
      } catch (_) {
        root.gradedPapersV102 = [];
      }
    }
    return root.gradedPapersV102;
  }

  /* ==========================================================================
     بخش الف: بایگانی هوشمند ۱۸۰روزه تصاویر برگه‌ها در IndexedDB (ASSET_STORE)
     - هیچ دیتابیس جدیدی ساخته نمی‌شود؛ از همان openStorage() و ASSET_STORE استفاده می‌شود.
     - قبل از حذف تصویر منقضی‌شده، بقای قطعی متن و ریزنمرات در db تأیید می‌شود.
     ========================================================================== */
  const V102PaperArchive = {
    async putImage(paperId, dataUrl) {
      if (!paperId || !dataUrl || typeof openStorage !== 'function') return false;
      const storeName = (typeof ASSET_STORE !== 'undefined') ? ASSET_STORE : 'assets';
      const d = await openStorage();
      try {
        await new Promise((resolve, reject) => {
          const tx = d.transaction(storeName, 'readwrite');
          tx.objectStore(storeName).put({ dataUrl, savedAt: Date.now() }, PAPER_IMG_PREFIX + paperId);
          tx.oncomplete = resolve;
          tx.onerror = () => reject(tx.error);
        });
        return true;
      } finally {
        try { d.close(); } catch (_) {}
      }
    },

    async getImage(paperId) {
      if (!paperId || typeof openStorage !== 'function') return null;
      const storeName = (typeof ASSET_STORE !== 'undefined') ? ASSET_STORE : 'assets';
      const d = await openStorage();
      try {
        const rec = await new Promise((resolve, reject) => {
          const tx = d.transaction(storeName, 'readonly');
          const req = tx.objectStore(storeName).get(PAPER_IMG_PREFIX + paperId);
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => reject(req.error);
        });
        return rec && typeof rec === 'object' ? (rec.dataUrl || null) : (typeof rec === 'string' ? rec : null);
      } catch (_) {
        return null;
      } finally {
        try { d.close(); } catch (_) {}
      }
    },

    async deleteImage(paperId) {
      if (!paperId || typeof openStorage !== 'function') return false;
      const storeName = (typeof ASSET_STORE !== 'undefined') ? ASSET_STORE : 'assets';
      const d = await openStorage();
      try {
        await new Promise((resolve, reject) => {
          const tx = d.transaction(storeName, 'readwrite');
          tx.objectStore(storeName).delete(PAPER_IMG_PREFIX + paperId);
          tx.oncomplete = resolve;
          tx.onerror = () => reject(tx.error);
        });
        return true;
      } finally {
        try { d.close(); } catch (_) {}
      }
    },

    async compressPaperPhoto(fileOrDataUrl) {
      if (typeof window.v950CompressDataUrlOrFile === 'function') {
        return await window.v950CompressDataUrlOrFile(fileOrDataUrl, 960, 0.80);
      }
      if (typeof compressImage === 'function') {
        return await compressImage(fileOrDataUrl, 960, 0.80);
      }
      if (typeof fileOrDataUrl === 'string') return fileOrDataUrl;
      return await new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result || ''));
        fr.onerror = reject;
        fr.readAsDataURL(fileOrDataUrl);
      });
    },

    // پاکسازی ایمن تصاویر پس از ۱۸۰ روز با حفظ دائمی متن، ریزنمرات و علل کسر نمره
    async run180DaySafeCleanup(nowTs = Date.now()) {
      const papers = ensurePapersArray();
      let cleaned = 0;
      for (const p of papers) {
        if (!p || !p.hasImage || !p.imageExpiresAt) continue;
        if (nowTs < Number(p.imageExpiresAt)) continue;
        // شرط ایمنی: فقط وقتی متن و ریزنمرات و نمره در رکورد ذخیره شده‌اند، عکس پاک شود
        const textVerified = Boolean(p.id && p.studentId && Number.isFinite(Number(p.totalScore)) && Array.isArray(p.subScores));
        if (!textVerified) continue;
        try {
          await this.deleteImage(p.id);
          p.hasImage = false;
          p.imageArchivedAt = nowTs;
          cleaned++;
        } catch (_) {}
      }
      if (cleaned > 0) persistAll();
      return { cleaned, totalPapers: papers.length };
    }
  };
  window.V102PaperArchive = V102PaperArchive;

  /* ==========================================================================
     بخش ب: ابزار مشترک پارس مقاوم JSON (پشتیبانی از <think>، ارقام فارسی/عربی،
            ویرگول پایانی و متن‌های اضافی DeepSeek / Gemini / ChatGPT)
     ========================================================================== */
  function parseFlexibleJson(rawText) {
    let s = String(rawText || '')
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/^[\s\S]*?<\/think>/i, '')
      .replace(/```(?:json|javascript|js)?/gi, '')
      .replace(/```/g, '')
      .replace(/([:\[,]\s*)([۰-۹٠-٩]+(?:[./٫][۰-۹٠-٩]+)?)/g, (_, p, n) => p + toEnDigits(n).replace('٫', '.'))
      .replace(/[“”]/g, '"')
      .replace(/,\s*([}\]])/g, '$1')
      .trim();

    const fObj = s.indexOf('{');
    const fArr = s.indexOf('[');
    let start = -1, end = -1;
    if (fObj !== -1 && (fArr === -1 || fObj < fArr)) {
      start = fObj;
      end = s.lastIndexOf('}');
    } else if (fArr !== -1) {
      start = fArr;
      end = s.lastIndexOf(']');
    }
    if (start !== -1 && end > start) {
      const chunk = s.slice(start, end + 1).replace(/,\s*([}\]])/g, '$1');
      try { return JSON.parse(chunk); } catch (_) {}
    }
    return null;
  }

  /* V102NotebookImportWizard removed in v13.0.117 */

  /* ==========================================================================
     بخش د: تصحیح هوشمند برگه‌های امتحانی با راستی‌آزمایی جمع ریزنمرات و ثبت مستقیم
     ========================================================================== */
  const V102PaperGrader = {
    draftPapers: [],
    attachedPhotos: [], // [{ name, dataUrl }]

    verifyPaperScores(paper) {
      const subs = Array.isArray(paper?.subScores) ? paper.subScores : [];
      const sumEarned = round2(subs.reduce((acc, q) => acc + round2(q.earnedScore), 0));
      const sumMax = round2(subs.reduce((acc, q) => acc + round2(q.maxScore), 0));
      const aiTotal = round2(paper?.totalScore);
      const diff = Math.abs(sumEarned - aiTotal);
      return {
        sumEarned,
        sumMax,
        aiTotal,
        isConsistent: subs.length === 0 ? true : diff <= 0.01,
        diff: round2(diff)
      };
    },

    parseGradedPapersResponse(rawText) {
      const parsed = parseFlexibleJson(rawText);
      if (!parsed) return [];
      const list = Array.isArray(parsed)
        ? parsed
        : (Array.isArray(parsed.papers) ? parsed.papers : (parsed.studentName || parsed.subScores ? [parsed] : []));

      return list.map((p, idx) => {
        const subRaw = Array.isArray(p?.subScores) ? p.subScores
          : (Array.isArray(p?.questions) ? p.questions : []);
        const subScores = subRaw.map((q, qi) => ({
          qNum: String(q?.qNum ?? q?.number ?? (qi + 1)),
          topic: String(q?.topic ?? q?.title ?? `سؤال ${toFa(qi + 1)}`).trim(),
          maxScore: round2(q?.maxScore ?? q?.barom ?? 1),
          earnedScore: round2(q?.earnedScore ?? q?.score ?? 0),
          deductionReason: String(q?.deductionReason ?? q?.reason ?? q?.comment ?? '').trim()
        }));
        const sumEarned = round2(subScores.reduce((a, q) => a + q.earnedScore, 0));
        const totalScore = p?.totalScore != null ? round2(p.totalScore) : sumEarned;
        return {
          tempId: 'tmp_' + idx + '_' + Date.now(),
          studentName: String(p?.studentName ?? p?.name ?? '').trim(),
          studentId: '',
          examTitle: String(p?.examTitle ?? '').trim(),
          subject: String(p?.subject ?? '').trim(),
          totalScore,
          teacherNote: String(p?.teacherNote ?? p?.summary ?? '').trim(),
          subScores,
          photoIndex: idx
        };
      });
    },

    buildGradingPrompt(sid, cid, examTitle, subject, maxScore) {
      const root = getDbRoot();
      const s = (root.schools || []).find(x => x.id === sid);
      const c = (s?.classes || []).find(x => x.id === cid);
      const roster = (c?.students || []).map(st => `${st.name || ''} ${st.lastName || ''}`.trim()).filter(Boolean);
      const strictRule = typeof window.getAiGradingStrictnessPromptRule === 'function'
        ? window.getAiGradingStrictnessPromptRule()
        : 'درجه سخت‌گیری تصحیح: متعادل و استاندارد.';
      return `به‌عنوان مصحح دقیق و منصف آموزش‌وپرورش، برگه(های) امتحانی پیوست‌شده را تصحیح کن.
مشخصات آزمون: درس «${subject || 'نامشخص'}» | عنوان «${examTitle || 'آزمون کلاسی'}» | نمره کل: ${maxScore || 20}
${strictRule}
${roster.length ? `فهرست نام دانش‌آموزان این کلاس (نام هر برگه را با نزدیک‌ترین نام این فهرست تطبیق بده):\n${roster.join('، ')}` : ''}

قوانین بسیار مهم:
۱. برای هر سؤال، بارم کامل (maxScore)، نمره کسب‌شده (earnedScore) و در صورت کسر نمره علت دقیق و محترمانه کسر نمره (deductionReason) را بنویس.
۲. جمع earnedScore همه سؤالات باید دقیقاً برابر totalScore باشد.
۳. پاسخ را فقط در قالب JSON معتبر زیر برگردان (اگر چند برگه فرستادم همه را در آرایه papers بگذار):
{
  "papers": [
    {
      "studentName": "نام و نام خانوادگی دانش‌آموز",
      "totalScore": 17.5,
      "teacherNote": "خلاصه بازخورد آموزشی برای ولی و دانش‌آموز",
      "subScores": [
        { "qNum": "1", "topic": "سؤال ۱", "maxScore": 2, "earnedScore": 1.5, "deductionReason": "نصف نمره بابت ننوشتن واحد اندازه‌گیری" }
      ]
    }
  ]
}`;
    },

    open(preSid, preCid) {
      this.draftPapers = [];
      this.attachedPhotos = [];
      const root = getDbRoot();
      const schools = root.schools || [];
      const defS = schools.find(x => x.id === (preSid || window.currentSchoolId)) || schools[0];
      const defC = defS ? ((defS.classes || []).find(x => x.id === (preCid || window.currentClassId)) || defS.classes?.[0]) : null;
      const hdr = typeof formHeader === 'function' ? formHeader('📸 تصحیح هوشمند برگه‌های امتحانی') : '<h3>📸 تصحیح هوشمند برگه</h3>';

      const strictInfo = typeof window.getAiGradingStrictnessInfoV1341 === 'function'
        ? window.getAiGradingStrictnessInfoV1341()
        : { label: '🟡 متعادل و استاندارد' };
      this._selectedSid = defS?.id || '';
      this._selectedCid = defC?.id || '';
      this._filterSchoolId = '';

      openModal(hdr + `
        <div class="v102-card" style="background:var(--panel)">
          <input type="hidden" id="v102GrSchoolSel" value="${safeEsc(this._selectedSid)}">
          <input type="hidden" id="v102GrClassSel" value="${safeEsc(this._selectedCid)}">

          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;margin-bottom:8px">
            <b style="font-size:12px;color:var(--primary)">🏫 انتخاب مدرسه و کلاس</b>
            <span class="chip" id="v102GrStrictChip" style="font-size:10.5px;cursor:pointer" onclick="closeModal();if(typeof showView==='function')showView('backup');if(typeof openCloudSettingsSubpage==='function')openCloudSettingsSubpage('rules')" title="تغییر درجه سخت‌گیری در تنظیمات">🎯 سخت‌گیری: ${safeEsc(strictInfo.label)} ✎</span>
          </div>
          <div id="v102GrClassPickerHost" style="margin-bottom:10px"></div>

          <div class="grid-2" style="gap:6px">
            <div>
              <label style="font-size:10.5px;font-weight:800">نام درس:</label>
              <input type="text" id="v102GrSubject" value="${safeEsc(defC?.subject || '')}" placeholder="مثلاً پیام‌های آسمان">
            </div>
            <div>
              <label style="font-size:10.5px;font-weight:800">عنوان آزمون:</label>
              <input type="text" id="v102GrExamTitle" value="آزمون مستمر ${todayJalali()}">
            </div>
            <div>
              <label style="font-size:10.5px;font-weight:800">تاریخ آزمون:</label>
              <input type="text" id="v102GrDate" value="${todayJalali()}">
            </div>
            <div>
              <label style="font-size:10.5px;font-weight:800">سقف نمره آزمون:</label>
              <input type="number" id="v102GrMaxScore" value="20" min="1" max="100" step="0.5">
            </div>
          </div>

          <div style="margin-top:10px;padding:10px 12px;border-radius:12px;background:linear-gradient(135deg,#FFF7ED,#FEF3C7);border:1px solid #FDBA74;font-size:11.5px;line-height:1.75;color:#7C2D12">
            <b style="display:block;font-size:12px;margin-bottom:2px">💡 راهنمای انتخاب بهترین روش تصحیح:</b>
            <span>• <b>هوش مصنوعی بیرونی (Gemini / ChatGPT / DeepSeek — پیشنهادی):</b> کیفیت و دقت بسیار بالاتر در خواندن دست‌خط و تصحیح تعداد زیاد برگه. کافی است پرامپت را کپی کرده همراه عکس‌ها بفرستید و خروجی JSON را پایین پیست کنید.</span><br>
            <span>• <b>هوش مصنوعی داخلی:</b> ظرفیت محدود دارد و فقط برای تست سریع یا ۱ تا ۲ برگه مناسب است.</span>
          </div>

          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:9px">
            <label class="btn soft btn-sm" style="margin:0;cursor:pointer;flex:1;justify-content:center">🖼️ انتخاب عکس برگه(ها) (بایگانی ۱۸۰روزه)<input type="file" accept="image/*" multiple hidden onchange="V102PaperGrader.onAttachPhotos(event)"></label>
            <button type="button" class="btn primary btn-sm" style="flex:1;justify-content:center" onclick="V102PaperGrader.copyPrompt()">✨ کپی پرامپت حرفه‌ای (پیشنهادی)</button>
            <button type="button" class="btn gray btn-sm" style="width:100%;justify-content:center" id="v102GrDirectAiBtn" onclick="V102PaperGrader.runDirectAi()">⚡ تصحیح سریع با هوش مصنوعی داخلی (ظرفیت محدود)</button>
          </div>
          <div id="v102GrPhotosBadge" style="font-size:11px;margin-top:5px;color:var(--green);font-weight:800"></div>
        </div>

        <div class="v102-card">
          <label style="font-size:12px;font-weight:900;display:block;margin-bottom:5px">📥 پاسخ JSON مصحح هوش مصنوعی را اینجا پیست کنید:</label>
          <textarea id="v102GrJsonInp" rows="4" placeholder='{"papers":[{"studentName":"...","totalScore":18,"subScores":[...]}]}'></textarea>
          <div style="display:flex;gap:6px;margin-top:7px;flex-wrap:wrap">
            <button type="button" class="btn primary btn-sm" style="flex:1" onclick="V102PaperGrader.preview()">🔍 پیش‌نمایش، راستی‌آزمایی جمع نمرات و ویرایش</button>
            <button type="button" class="btn gray btn-sm" onclick="navigator.clipboard?.readText().then(t=>{if(t)document.getElementById('v102GrJsonInp').value=t;})">📋 پیست از حافظه</button>
          </div>
        </div>

        <div id="v102GrPreviewHost" style="display:none"></div>

        <div class="formactions">
          <button type="button" class="btn primary" id="v102GrApproveBtn" style="display:none" onclick="V102PaperGrader.approveAndSave()">✍️ امضای معلم و ثبت نهایی در دفتر نمرات و آرشیو</button>
          <button type="button" class="btn gray" onclick="closeModal()">بستن</button>
        </div>
      `);
      this.syncClasses(defC?.id);
    },

    selectClassCard(sid, cid) {
      this._selectedSid = sid;
      this._selectedCid = cid;
      const sInp = document.getElementById('v102GrSchoolSel');
      const cInp = document.getElementById('v102GrClassSel');
      if (sInp) sInp.value = sid;
      if (cInp) cInp.value = cid;
      const root = getDbRoot();
      const s = (root.schools || []).find(x => x.id === sid);
      const c = (s?.classes || []).find(x => x.id === cid);
      const subjInp = document.getElementById('v102GrSubject');
      if (subjInp && c?.subject) subjInp.value = c.subject;
      this.renderClassPicker();
    },

    filterPickerSchool(sid) {
      this._filterSchoolId = sid || '';
      this.renderClassPicker();
    },

    renderClassPicker() {
      const host = document.getElementById('v102GrClassPickerHost');
      if (!host) return;
      const root = getDbRoot();
      const schools = root.schools || [];
      if (!schools.length) {
        host.innerHTML = '<div class="muted" style="font-size:11.5px;text-align:center;padding:8px">هنوز مدرسه‌ای ثبت نشده است.</div>';
        return;
      }
      const totalClasses = schools.reduce((a, s) => a + (s.classes || []).length, 0);
      const activeSch = this._filterSchoolId || '';
      const pills = `<div style="display:flex;gap:5px;overflow-x:auto;padding-bottom:6px;margin-bottom:6px">
        <button type="button" class="btn ${!activeSch ? 'primary' : 'soft'} btn-sm" style="white-space:nowrap;border-radius:999px" onclick="V102PaperGrader.filterPickerSchool('')">همه مدارس (${toFa(totalClasses)})</button>
        ${schools.map(s => `<button type="button" class="btn ${activeSch === s.id ? 'primary' : 'soft'} btn-sm" style="white-space:nowrap;border-radius:999px" onclick="V102PaperGrader.filterPickerSchool('${safeEsc(s.id)}')">🏫 ${safeEsc(s.name)}</button>`).join('')}
      </div>`;
      const visibleSchools = activeSch ? schools.filter(s => s.id === activeSch) : schools;
      const cardsHtml = visibleSchools.map(s => {
        const cls = s.classes || [];
        if (!cls.length) return '';
        return `<div style="margin-bottom:8px;padding:8px;border-radius:12px;border:1px solid var(--border);background:var(--bg-card)">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
            <b style="font-size:12px;color:var(--primary-dark)">🏫 ${safeEsc(s.name)}</b>
            <span class="muted" style="font-size:10.5px">${toFa(cls.length)} کلاس</span>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
            ${cls.map(c => {
              const isSel = this._selectedSid === s.id && this._selectedCid === c.id;
              return `<button type="button" onclick="V102PaperGrader.selectClassCard('${safeEsc(s.id)}','${safeEsc(c.id)}')" style="text-align:right;padding:8px;border-radius:11px;border:${isSel ? '2px solid var(--primary)' : '1px solid var(--border)'};background:${isSel ? 'rgba(234,88,12,.10)' : 'var(--panel)'};cursor:pointer">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:4px">
                  <b style="font-size:12px;color:var(--text)">${safeEsc(c.name)}</b>
                  ${c.grade ? `<span class="chip" style="font-size:9.5px;padding:1px 5px">${safeEsc(c.grade)}</span>` : ''}
                </div>
                <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;margin-top:4px;font-size:10.5px">
                  <span style="color:var(--primary);font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${safeEsc(c.subject || 'بدون درس')}</span>
                  <span class="muted" style="white-space:nowrap">👥 ${toFa((c.students || []).length)} نفر</span>
                </div>
              </button>`;
            }).join('')}
          </div>
        </div>`;
      }).join('');
      host.innerHTML = pills + `<div style="max-height:210px;overflow-y:auto;padding-left:2px">${cardsHtml}</div>`;
    },

    syncClasses(preferredCid) {
      if (preferredCid) this._selectedCid = preferredCid;
      this.renderClassPicker();
    },

    async runDirectAi() {
      if (!this.attachedPhotos || !this.attachedPhotos.length) {
        if (typeof toast === 'function') toast('⚠️ ابتدا حداقل یک عکس برگه امتحانی انتخاب کنید.');
        return;
      }
      const btn = document.getElementById('v102GrDirectAiBtn');
      const badge = document.getElementById('v102GrPhotosBadge');
      const oldTxt = btn ? btn.textContent : '';
      if (btn) { btn.disabled = true; btn.textContent = '⏳ در حال تصحیح با هوش مصنوعی داخلی...'; }
      if (badge) badge.textContent = `⏳ ارسال ${toFa(this.attachedPhotos.length)} برگه به هوش مصنوعی داخلی...`;
      if (window.DamProgress) {
        window.DamProgress.start({
          title: '📸 تصحیح هوشمند برگه‌های امتحانی',
          stage: `در حال بررسی ${toFa(this.attachedPhotos.length)} تصویر برگه با هوش مصنوعی داخلی...`,
          estimatedSec: 20,
          cancellable: true
        });
      }
      try {
        const sid = document.getElementById('v102GrSchoolSel')?.value || this._selectedSid || '';
        const cid = document.getElementById('v102GrClassSel')?.value || this._selectedCid || '';
        const examTitle = document.getElementById('v102GrExamTitle')?.value || '';
        const subject = document.getElementById('v102GrSubject')?.value || '';
        const maxScore = document.getElementById('v102GrMaxScore')?.value || 20;
        const gradingPrompt = this.buildGradingPrompt(sid, cid, examTitle, subject, maxScore);
        const imgs = this.attachedPhotos.map(x => x.dataUrl).filter(Boolean);
        let raw = null;
        if (window.ExamApp && typeof window.ExamApp.callArgonAI === 'function') {
          raw = await window.ExamApp.callArgonAI(gradingPrompt, imgs);
        } else if (window.UnifiedAiEngine && typeof window.UnifiedAiEngine.callWithPoolRotation === 'function') {
          const r = await window.UnifiedAiEngine.callWithPoolRotation(gradingPrompt, imgs, { isJson: true });
          raw = r?.text || r;
        } else {
          throw new Error('موتور هوش مصنوعی داخلی در دسترس نیست. از دکمه «✨ کپی پرامپت حرفه‌ای» استفاده کنید.');
        }
        const inp = document.getElementById('v102GrJsonInp');
        if (inp) inp.value = typeof raw === 'string' ? raw : JSON.stringify(raw);
        if (window.DamProgress) window.DamProgress.done('تصحیح برگه‌ها کامل شد ✅');
        if (badge) badge.textContent = `✅ ${toFa(this.attachedPhotos.length)} برگه با هوش مصنوعی داخلی تصحیح شد؛ لطفاً پیش‌نمایش را بررسی و امضا کنید.`;
        this.preview();
      } catch (err) {
        if (window.DamProgress) window.DamProgress.hide();
        if (badge) badge.textContent = '⚠️ خطا در هوش مصنوعی داخلی: ' + (err?.message || 'اتصال برقرار نشد') + ' — از پرامپت حرفه‌ای (Gemini/ChatGPT) استفاده کنید.';
        if (typeof toast === 'function') toast('⚠️ ' + (err?.message || 'خطا در اتصال به هوش مصنوعی داخلی'));
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = oldTxt || '⚡ تصحیح سریع با هوش مصنوعی داخلی (ظرفیت محدود)'; }
      }
    },

    copyPrompt() {
      const sid = document.getElementById('v102GrSchoolSel')?.value;
      const cid = document.getElementById('v102GrClassSel')?.value;
      const examTitle = document.getElementById('v102GrExamTitle')?.value || '';
      const subject = document.getElementById('v102GrSubject')?.value || '';
      const maxScore = document.getElementById('v102GrMaxScore')?.value || 20;
      const prompt = this.buildGradingPrompt(sid, cid, examTitle, subject, maxScore);
      navigator.clipboard?.writeText(prompt).catch(() => {});
      if (typeof toast === 'function') toast('📋 پرامپت جامع تصحیح برگه (شامل فهرست نام دانش‌آموزان کلاس) کپی شد.');
    },

    async onAttachPhotos(ev) {
      const files = [...(ev.target.files || [])];
      if (!files.length) return;
      const badge = document.getElementById('v102GrPhotosBadge');
      if (badge) badge.textContent = `⏳ در حال بهینه‌سازی ${toFa(files.length)} تصویر برگه با کیفیت خوانا...`;
      this.attachedPhotos = [];
      for (const f of files) {
        try {
          const dataUrl = await V102PaperArchive.compressPaperPhoto(f);
          this.attachedPhotos.push({ name: f.name, dataUrl });
        } catch (_) {}
      }
      if (badge) badge.textContent = `✅ ${toFa(this.attachedPhotos.length)} تصویر برگه آماده بایگانی ۱۸۰روزه است.`;
    },

    preview() {
      const raw = String(document.getElementById('v102GrJsonInp')?.value || '').trim();
      if (!raw) {
        if (typeof toast === 'function') toast('لطفاً ابتدا پاسخ JSON هوش مصنوعی را پیست کنید.');
        return;
      }
      const parsed = this.parseGradedPapersResponse(raw);
      if (!parsed.length) {
        if (typeof toast === 'function') toast('برگه معتبری در متن پیست‌شده شناسایی نشد.');
        return;
      }
      const root = getDbRoot();
      const sid = document.getElementById('v102GrSchoolSel')?.value;
      const cid = document.getElementById('v102GrClassSel')?.value;
      const cls = (root.schools || []).find(s => s.id === sid)?.classes?.find(c => c.id === cid);
      const students = cls?.students || [];

      parsed.forEach(p => {
        const key = normName(p.studentName);
        const match = students.find(st => {
          const k1 = normName(`${st.name || ''} ${st.lastName || ''}`);
          const k2 = normName(`${st.lastName || ''} ${st.name || ''}`);
          return key && (k1 === key || k2 === key || k1.includes(key) || key.includes(k1));
        });
        if (match) p.studentId = match.id;
      });

      this.draftPapers = parsed;
      this.renderPreview();
    },

    renderPreview() {
      const host = document.getElementById('v102GrPreviewHost');
      const approveBtn = document.getElementById('v102GrApproveBtn');
      if (!host) return;
      if (!this.draftPapers.length) {
        host.style.display = 'none';
        if (approveBtn) approveBtn.style.display = 'none';
        return;
      }

      const root = getDbRoot();
      const sid = document.getElementById('v102GrSchoolSel')?.value;
      const cid = document.getElementById('v102GrClassSel')?.value;
      const examTitle = String(document.getElementById('v102GrExamTitle')?.value || '').trim();
      const examDate = String(document.getElementById('v102GrDate')?.value || '').trim();
      const cls = (root.schools || []).find(s => s.id === sid)?.classes?.find(c => c.id === cid);
      const students = cls?.students || [];
      const existingPapers = ensurePapersArray();

      let hasAnyMismatch = false;
      host.style.display = 'block';
      host.innerHTML = this.draftPapers.map((p, pIdx) => {
        const check = this.verifyPaperScores(p);
        if (!check.isConsistent) hasAnyMismatch = true;
        const isDup = Boolean(p.studentId && existingPapers.some(ep =>
          ep.studentId === p.studentId && normName(ep.examTitle) === normName(p.examTitle || examTitle) && ep.date === examDate
        ));

        return `
          <div class="v102-card ${!check.isConsistent ? 'v102-row-mismatch' : ''}">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:7px">
              <b style="font-size:12.5px">📄 برگه ${toFa(pIdx + 1)}: ${safeEsc(p.studentName || 'بدون نام')}</b>
              <div style="display:flex;gap:5px;flex-wrap:wrap">
                ${check.isConsistent
                  ? `<span class="v102-badge-ok">✅ جمع ریزنمرات (${toFa(check.sumEarned)}) مطابق نمره کل</span>`
                  : `<span class="v102-badge-err">❌ مغایرت: جمع ریزنمرات ${toFa(check.sumEarned)} ≠ نمره کل ${toFa(check.aiTotal)}</span>`}
                ${isDup ? '<span class="v102-badge-warn">⚠️ برگه تکراری برای این دانش‌آموز وجود دارد</span>' : ''}
              </div>
            </div>

            <div class="grid-2" style="gap:6px;margin-bottom:7px">
              <div>
                <label style="font-size:10.5px">تطبیق با دانش‌آموز کلاس:</label>
                <select onchange="V102PaperGrader.setStudent(${pIdx}, this.value)">
                  <option value="">-- انتخاب دانش‌آموز --</option>
                  ${students.map(st => `<option value="${safeEsc(st.id)}" ${p.studentId === st.id ? 'selected' : ''}>${safeEsc(`${st.name || ''} ${st.lastName || ''}`.trim())}</option>`).join('')}
                </select>
              </div>
              <div>
                <label style="font-size:10.5px">نمره کل نهایی:</label>
                <div style="display:flex;gap:4px">
                  <input type="number" step="0.25" value="${p.totalScore}" style="font-weight:900;text-align:center" onchange="V102PaperGrader.setTotal(${pIdx}, this.value)">
                  ${!check.isConsistent ? `<button type="button" class="btn soft btn-sm" onclick="V102PaperGrader.syncTotalToSubScores(${pIdx})">🔧 همگام‌سازی (${toFa(check.sumEarned)})</button>` : ''}
                </div>
              </div>
            </div>

            <div class="v102-table-wrap">
              <table class="v102-table">
                <thead><tr><th>سؤال</th><th>شرح</th><th>بارم</th><th>نمره</th><th>علت کسر نمره / توضیح</th></tr></thead>
                <tbody>
                  ${p.subScores.map((q, qIdx) => `
                    <tr>
                      <td>${toFa(q.qNum)}</td>
                      <td><input type="text" value="${safeEsc(q.topic)}" style="min-width:75px;padding:3px" onchange="V102PaperGrader.editSub(${pIdx},${qIdx},'topic',this.value)"></td>
                      <td><input type="number" step="0.25" value="${q.maxScore}" style="width:48px;padding:3px" onchange="V102PaperGrader.editSub(${pIdx},${qIdx},'maxScore',this.value)"></td>
                      <td><input type="number" step="0.25" value="${q.earnedScore}" style="width:52px;padding:3px;font-weight:900" onchange="V102PaperGrader.editSub(${pIdx},${qIdx},'earnedScore',this.value)"></td>
                      <td><input type="text" value="${safeEsc(q.deductionReason)}" style="min-width:120px;padding:3px" onchange="V102PaperGrader.editSub(${pIdx},${qIdx},'deductionReason',this.value)"></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
            <div style="margin-top:6px">
              <label style="font-size:10.5px">توضیح معلم برای ولی / دانش‌آموز:</label>
              <input type="text" value="${safeEsc(p.teacherNote)}" onchange="V102PaperGrader.draftPapers[${pIdx}].teacherNote=this.value.trim()">
            </div>
          </div>
        `;
      }).join('');

      if (approveBtn) {
        approveBtn.style.display = 'inline-flex';
        approveBtn.disabled = hasAnyMismatch;
        approveBtn.title = hasAnyMismatch ? 'ابتدا مغایرت جمع ریزنمرات را برطرف کنید' : '';
      }
    },

    setStudent(pIdx, sid) {
      if (this.draftPapers[pIdx]) {
        this.draftPapers[pIdx].studentId = sid;
        this.renderPreview();
      }
    },
    setTotal(pIdx, val) {
      if (this.draftPapers[pIdx]) {
        this.draftPapers[pIdx].totalScore = round2(val);
        this.renderPreview();
      }
    },
    syncTotalToSubScores(pIdx) {
      const p = this.draftPapers[pIdx];
      if (!p) return;
      const check = this.verifyPaperScores(p);
      p.totalScore = check.sumEarned;
      this.renderPreview();
    },
    editSub(pIdx, qIdx, field, val) {
      const q = this.draftPapers[pIdx]?.subScores?.[qIdx];
      if (!q) return;
      if (field === 'maxScore' || field === 'earnedScore') {
        q[field] = round2(val);
      } else {
        q[field] = String(val || '').trim();
      }
      this.renderPreview();
    },

    async approveAndSave() {
      if (!this.draftPapers.length) return;
      for (const p of this.draftPapers) {
        const check = this.verifyPaperScores(p);
        if (!check.isConsistent) {
          if (typeof toast === 'function') toast('❌ ثبت متوقف شد: در یکی از برگه‌ها جمع ریزنمرات با نمره کل برابر نیست.');
          return;
        }
        if (!p.studentId) {
          if (typeof toast === 'function') toast('❌ لطفاً دانش‌آموز متناظر هر برگه را انتخاب کنید.');
          return;
        }
      }

      const root = getDbRoot();
      const sid = document.getElementById('v102GrSchoolSel')?.value;
      const cid = document.getElementById('v102GrClassSel')?.value;
      const school = (root.schools || []).find(s => s.id === sid);
      const cls = (school?.classes || []).find(c => c.id === cid);
      if (!school || !cls) return;

      const examTitleDefault = String(document.getElementById('v102GrExamTitle')?.value || 'آزمون').trim();
      const subjectDefault = String(document.getElementById('v102GrSubject')?.value || cls.subject || '').trim();
      const examDate = String(document.getElementById('v102GrDate')?.value || todayJalali()).trim();
      const maxScore = round2(document.getElementById('v102GrMaxScore')?.value || 20);
      const papers = ensurePapersArray();
      let savedCount = 0;

      for (let i = 0; i < this.draftPapers.length; i++) {
        const dp = this.draftPapers[i];
        const st = (cls.students || []).find(x => x.id === dp.studentId);
        if (!st) continue;
        const finalTitle = dp.examTitle || examTitleDefault;
        const finalSubj = dp.subject || subjectDefault;

        // جلوگیری از ثبت برگه تکراری بدون هماهنگی
        const dupIdx = papers.findIndex(ep =>
          ep.studentId === st.id && normName(ep.examTitle) === normName(finalTitle) && ep.date === examDate
        );
        if (dupIdx !== -1) {
          const overwrite = typeof window.damConfirmModal === 'function'
            ? await window.damConfirmModal(`برای «${st.name} ${st.lastName}» قبلاً برگه «${finalTitle}» در تاریخ ${examDate} ثبت شده است. جایگزین شود؟`, { title: '📄 جایگزینی برگه تکراری', confirmText: 'جایگزین شود' })
            : (typeof window.smartConfirm === 'function' ? window.smartConfirm(`برگه تکراری برای ${st.name} ${st.lastName} جایگزین شود؟`) : false);
          if (!overwrite) continue;
          papers.splice(dupIdx, 1);
        }

        const now = Date.now();
        const paperId = 'gp_' + now + '_' + i + '_' + Math.random().toString(36).slice(2, 5);
        const photoObj = this.attachedPhotos[i] || (this.attachedPhotos.length === 1 && this.draftPapers.length === 1 ? this.attachedPhotos[0] : null);
        let hasImage = false;
        if (photoObj && photoObj.dataUrl) {
          try {
            hasImage = await V102PaperArchive.putImage(paperId, photoObj.dataUrl);
          } catch (_) { hasImage = false; }
        }

        // ثبت مستقیم نمره در دفتر نمرات دانش‌آموز
        if (!Array.isArray(st.grades)) st.grades = [];
        const gradeId = 'gr_paper_' + paperId;
        st.grades.push({
          id: gradeId,
          score: dp.totalScore,
          title: finalTitle,
          date: examDate,
          gradeType: 'cont_exam',
          note: `ثبت از تصحیح هوشمند برگه (${finalSubj || 'آزمون'})`
        });

        papers.unshift({
          id: paperId,
          gradeId,
          schoolId: school.id,
          schoolName: school.name,
          classId: cls.id,
          className: cls.name,
          studentId: st.id,
          studentName: `${st.name || ''} ${st.lastName || ''}`.trim(),
          subject: finalSubj,
          examTitle: finalTitle,
          date: examDate,
          maxScore,
          totalScore: dp.totalScore,
          recordedGradebookScore: dp.totalScore,
          subScores: JSON.parse(JSON.stringify(dp.subScores || [])),
          teacherNote: dp.teacherNote || '',
          createdAt: now,
          imageExpiresAt: hasImage ? (now + ARCHIVE_MS) : null,
          hasImage,
          teacherApproved: true
        });
        savedCount++;
      }

      persistAll();
      if (typeof closeModal === 'function') closeModal();
      V102GradedPapers.renderList();
      if (typeof toast === 'function') {
        toast(`✅ ${toFa(savedCount)} برگه تصحیح‌شده با امضای معلم در دفتر نمرات و آرشیو برگه‌ها ثبت شد.`);
      }
    }
  };
  window.V102PaperGrader = V102PaperGrader;

  /* ==========================================================================
     بخش هـ: بخش مستقل «برگه‌های تصحیح‌شده» + نمایش در پروفایل + گزارش رسمی اعتراض
     ========================================================================== */
  const V102GradedPapers = {
    openView() {
      if (typeof showView === 'function') showView('v102GradedPapersView');
      this.populateFilters();
      this.renderList();
    },

    populateFilters() {
      const papers = ensurePapersArray();
      const fillSel = (id, allLabel, items) => {
        const el = document.getElementById(id);
        if (!el) return;
        const prev = el.value;
        el.innerHTML = `<option value="">${allLabel}</option>` + items.map(([v, l]) => `<option value="${safeEsc(v)}">${safeEsc(l)}</option>`).join('');
        if (items.some(([v]) => v === prev)) el.value = prev;
      };
      const uniq = (mapFn) => {
        const m = new Map();
        papers.forEach(p => { const [k, v] = mapFn(p); if (k) m.set(k, v); });
        return [...m.entries()];
      };
      fillSel('v102GpSchoolFilter', 'همه مدارس', uniq(p => [p.schoolId, p.schoolName]));
      fillSel('v102GpClassFilter', 'همه کلاس‌ها', uniq(p => [p.classId, p.className]));
      fillSel('v102GpSubjectFilter', 'همه دروس', uniq(p => [p.subject, p.subject]));
      fillSel('v102GpExamFilter', 'همه آزمون‌ها', uniq(p => [p.examTitle, p.examTitle]));
    },

    onFilterChange() {
      this.renderList();
    },

    getRemainingDaysText(p) {
      if (!p.hasImage) {
        return p.imageArchivedAt
          ? '🗂️ تصویر پس از ۱۸۰ روز پاکسازی شده (متن و ریزنمرات دائمی است)'
          : '📝 بدون تصویر پیوست (متن و ریزنمرات دائمی است)';
      }
      const remDays = Math.max(0, Math.ceil((Number(p.imageExpiresAt || 0) - Date.now()) / 86400000));
      return `📸 تصویر برگه تا ${toFa(remDays)} روز دیگر در حافظه نگهداری می‌شود`;
    },

    renderList() {
      const host = document.getElementById('v102GpListContainer');
      const summaryBar = document.getElementById('v102GpSummaryBar');
      if (!host) return;
      const all = ensurePapersArray();
      const q = normName(document.getElementById('v102GpSearchInp')?.value || '');
      const fSchool = document.getElementById('v102GpSchoolFilter')?.value || '';
      const fClass = document.getElementById('v102GpClassFilter')?.value || '';
      const fSubj = document.getElementById('v102GpSubjectFilter')?.value || '';
      const fExam = document.getElementById('v102GpExamFilter')?.value || '';

      const filtered = all.filter(p => {
        if (fSchool && p.schoolId !== fSchool) return false;
        if (fClass && p.classId !== fClass) return false;
        if (fSubj && p.subject !== fSubj) return false;
        if (fExam && p.examTitle !== fExam) return false;
        if (q && !normName(`${p.studentName} ${p.examTitle} ${p.subject}`).includes(q)) return false;
        return true;
      });

      if (summaryBar) {
        const withImg = filtered.filter(p => p.hasImage).length;
        summaryBar.innerHTML = `
          <span class="chip">📑 کل برگه‌های نمایش‌داده‌شده: ${toFa(filtered.length)}</span>
          <span class="chip">📸 دارای تصویر فعال: ${toFa(withImg)}</span>
          <span class="chip">🔒 آرشیو متن و ریزنمرات: دائمی</span>
        `;
      }

      if (!filtered.length) {
        host.innerHTML = `<div class="card" style="text-align:center;padding:22px;color:var(--muted)">هنوز برگه تصحیح‌شده‌ای مطابق این فیلتر ثبت نشده است. با دکمه «📸 تصحیح هوشمند برگه جدید» شروع کنید.</div>`;
        return;
      }

      host.innerHTML = filtered.map(p => `
        <div class="v102-card">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap">
            <div>
              <b style="font-size:13.5px;color:var(--text-main)">👤 ${safeEsc(p.studentName)}</b>
              <div style="font-size:11.5px;color:var(--muted);margin-top:2px">
                🏫 ${safeEsc(p.schoolName)} · 🚪 ${safeEsc(p.className)} · 📘 ${safeEsc(p.subject || '—')}
              </div>
              <div style="font-size:11.5px;color:var(--muted);margin-top:2px">
                📝 ${safeEsc(p.examTitle)} · 📅 ${safeEsc(p.date)}
              </div>
            </div>
            <div style="text-align:left">
              <span class="v102-badge-ok" style="font-size:12.5px">نمره: ${toFa(p.totalScore)} از ${toFa(p.maxScore || 20)}</span>
              <div style="font-size:10.5px;color:var(--muted);margin-top:4px">${toFa((p.subScores || []).length)} زیرسؤال ثبت‌شده</div>
            </div>
          </div>
          <div style="font-size:11px;color:var(--primary);margin:6px 0">${this.getRemainingDaysText(p)}</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">
            <button type="button" class="btn soft btn-sm" onclick="V102GradedPapers.viewDetails('${p.id}')">👁️ مشاهده جزئیات و عکس</button>
            <button type="button" class="btn primary btn-sm" onclick="V102GradedPapers.openOfficialReport('${p.id}')">📄 گزارش رسمی پاسخ به اعتراض</button>
            <button type="button" class="btn gray btn-sm" onclick="V102GradedPapers.shareTextSummary('${p.id}')">📤 اشتراک‌گذاری متنی</button>
            <button type="button" class="btn danger btn-sm" onclick="V102GradedPapers.deletePaper('${p.id}')">🗑️ حذف</button>
          </div>
        </div>
      `).join('');
    },

    async viewDetails(paperId) {
      const p = ensurePapersArray().find(x => x.id === paperId);
      if (!p) return;
      const imgUrl = p.hasImage ? await V102PaperArchive.getImage(p.id) : null;
      const hdr = typeof formHeader === 'function' ? formHeader(`📑 جزئیات برگه — ${p.studentName}`) : `<h3>${safeEsc(p.studentName)}</h3>`;
      openModal(hdr + `
        <div class="v102-card" style="background:var(--panel)">
          <div><b>آزمون:</b> ${safeEsc(p.examTitle)} (${safeEsc(p.subject || '—')}) · <b>تاریخ:</b> ${safeEsc(p.date)}</div>
          <div style="margin-top:4px"><b>نمره برگه:</b> ${toFa(p.totalScore)} از ${toFa(p.maxScore || 20)} | <b>نمره ثبت‌شده در دفتر:</b> ${toFa(p.recordedGradebookScore ?? p.totalScore)}</div>
          ${p.teacherNote ? `<div style="margin-top:5px;font-size:12px">💬 <b>توضیح معلم:</b> ${safeEsc(p.teacherNote)}</div>` : ''}
        </div>
        ${imgUrl ? `<div style="text-align:center;margin:8px 0"><img src="${imgUrl}" alt="تصویر برگه امتحانی" style="max-width:100%;max-height:360px;border-radius:11px;border:1px solid var(--border)"></div>` : `<div class="muted" style="font-size:11.5px;margin:6px 0">${this.getRemainingDaysText(p)}</div>`}
        <div class="v102-table-wrap">
          <table class="v102-table">
            <thead><tr><th>سؤال</th><th>شرح</th><th>بارم</th><th>نمره کسب‌شده</th><th>علت کسر نمره / توضیح</th></tr></thead>
            <tbody>
              ${(p.subScores || []).map(q => `
                <tr>
                  <td>${toFa(q.qNum)}</td>
                  <td>${safeEsc(q.topic)}</td>
                  <td>${toFa(q.maxScore)}</td>
                  <td><b>${toFa(q.earnedScore)}</b></td>
                  <td>${safeEsc(q.deductionReason || 'کامل ✅')}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        <div class="formactions">
          <button type="button" class="btn primary" onclick="V102GradedPapers.openOfficialReport('${p.id}')">🖨️ چاپ گزارش رسمی پاسخ به اعتراض</button>
          <button type="button" class="btn gray" onclick="closeModal()">بستن</button>
        </div>
      `);
    },

    async openOfficialReport(paperId) {
      const p = ensurePapersArray().find(x => x.id === paperId);
      if (!p) return;
      const imgUrl = p.hasImage ? await V102PaperArchive.getImage(p.id) : null;
      const subSum = round2((p.subScores || []).reduce((a, q) => a + round2(q.earnedScore), 0));
      const teacherName = (typeof getTeacherName === 'function' ? getTeacherName() : '') || 'دبیر محترم';

      const rowsHtml = (p.subScores || []).map(q => `
        <tr>
          <td>${toFa(q.qNum)}</td>
          <td>${safeEsc(q.topic)}</td>
          <td>${toFa(q.maxScore)}</td>
          <td><b>${toFa(q.earnedScore)}</b></td>
          <td>${safeEsc(q.deductionReason || 'پاسخ کامل بدون کسر نمره')}</td>
        </tr>
      `).join('');

      const reportDoc = `<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>گزارش رسمی پاسخ به اعتراض — ${safeEsc(p.studentName)}</title>
        <style>
          body{font-family:Tahoma,Vazirmatn,sans-serif;direction:rtl;margin:18px;color:#0F172A;line-height:1.7}
          .hdr{border:2px solid #EA580C;border-radius:12px;padding:12px 16px;background:#FFF7ED;margin-bottom:14px}
          .hdr h2{margin:0 0 6px;color:#9A3412;font-size:17px}
          .meta{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;font-size:12.5px}
          table{width:100%;border-collapse:collapse;margin:12px 0;font-size:12.5px}
          th,td{border:1px solid #CBD5E1;padding:7px 9px;text-align:right}
          th{background:#F1F5F9;font-weight:bold}
          .tot{display:flex;justify-content:space-between;flex-wrap:wrap;gap:10px;padding:10px 14px;border-radius:10px;background:#ECFDF5;border:1.5px solid #10B981;font-weight:bold;font-size:13px}
          .imgbox{margin:12px 0;text-align:center}
          .imgbox img{max-width:100%;max-height:460px;border:1px solid #94A3B8;border-radius:8px}
          .sig{margin-top:22px;display:flex;justify-content:space-between;font-size:12.5px}
          @media print{.noprint{display:none}}
        </style>
      </head><body>
        <div class="noprint" style="margin-bottom:10px"><button onclick="window.print()" style="padding:8px 16px;background:#EA580C;color:#fff;border:none;border-radius:8px;font-weight:bold;cursor:pointer">🖨️ چاپ / ذخیره PDF رسمی</button></div>
        <div class="hdr">
          <h2>📄 گزارش رسمی بررسی برگه امتحانی و پاسخ به اعتراض</h2>
          <div class="meta">
            <div><b>دانش‌آموز:</b> ${safeEsc(p.studentName)}</div>
            <div><b>مدرسه:</b> ${safeEsc(p.schoolName)}</div>
            <div><b>کلاس:</b> ${safeEsc(p.className)}</div>
            <div><b>درس:</b> ${safeEsc(p.subject || '—')}</div>
            <div><b>عنوان آزمون:</b> ${safeEsc(p.examTitle)}</div>
            <div><b>تاریخ آزمون:</b> ${safeEsc(p.date)}</div>
          </div>
        </div>
        <table>
          <thead><tr><th>شماره</th><th>شرح سؤال</th><th>بارم کامل</th><th>نمره کسب‌شده</th><th>علت کسر نمره / توضیح مصحح</th></tr></thead>
          <tbody>${rowsHtml || '<tr><td colspan="5">ریزنمرات ثبت نشده است.</td></tr>'}</tbody>
        </table>
        <div class="tot">
          <span>جمع ریزنمرات سؤالات: ${toFa(subSum)}</span>
          <span>نمره نهایی برگه: ${toFa(p.totalScore)} از ${toFa(p.maxScore || 20)}</span>
          <span>نمره ثبت‌شده در دفتر: ${toFa(p.recordedGradebookScore ?? p.totalScore)} (مطابق با برگه ✅)</span>
        </div>
        ${p.teacherNote ? `<p style="margin-top:10px;font-size:12.5px"><b>توضیح و بازخورد دبیر:</b> ${safeEsc(p.teacherNote)}</p>` : ''}
        ${imgUrl ? `<div class="imgbox"><div style="font-size:12px;font-weight:bold;margin-bottom:6px">تصویر خوانای برگه امتحانی:</div><img src="${imgUrl}" alt="برگه امتحانی"></div>` : '<p style="font-size:11.5px;color:#64748B">تصویر برگه موجود نیست یا پس از ۱۸۰ روز طبق سیاست بایگانی حذف شده است؛ ریزنمرات رسمی بالا ملاک ثبت در دفتر است.</p>'}
        <div class="sig">
          <div>نام و امضای دبیر: <b>${safeEsc(teacherName)}</b></div>
          <div>تاریخ صدور گزارش: <b>${todayJalali()}</b></div>
        </div>
      </body></html>`;

      const w = window.open('', '_blank');
      if (w) {
        w.document.write(reportDoc);
        w.document.close();
      } else if (typeof toast === 'function') {
        toast('پنجره چاپ توسط مرورگر مسدود شد؛ لطفاً اجازه باز شدن پنجره جدید را بدهید.');
      }
    },

    shareTextSummary(paperId) {
      const p = ensurePapersArray().find(x => x.id === paperId);
      if (!p) return;
      const lines = [
        `📄 گزارش رسمی برگه امتحانی — ${p.studentName}`,
        `مدرسه: ${p.schoolName} | کلاس: ${p.className} | درس: ${p.subject || '—'}`,
        `آزمون: ${p.examTitle} | تاریخ: ${p.date}`,
        `نمره نهایی برگه و دفتر: ${toFa(p.totalScore)} از ${toFa(p.maxScore || 20)}`,
        '--- ریزنمرات ---',
        ...(p.subScores || []).map(q => `سؤال ${toFa(q.qNum)} (${q.topic}): ${toFa(q.earnedScore)} از ${toFa(q.maxScore)}${q.deductionReason ? ' — ' + q.deductionReason : ''}`),
        p.teacherNote ? `توضیح دبیر: ${p.teacherNote}` : ''
      ].filter(Boolean).join('\n');

      if (navigator.share) {
        navigator.share({ title: `گزارش برگه ${p.studentName}`, text: lines }).catch(() => {});
      } else {
        navigator.clipboard?.writeText(lines).catch(() => {});
        if (typeof toast === 'function') toast('📋 متن گزارش رسمی برای ارسال در پیام‌رسان کپی شد.');
      }
    },

    async deletePaper(paperId) {
      const papers = ensurePapersArray();
      const idx = papers.findIndex(x => x.id === paperId);
      if (idx === -1) return;
      const ok = typeof window.damConfirmModal === 'function'
        ? await window.damConfirmModal(`آیا از حذف برگه «${papers[idx].examTitle}» مربوط به «${papers[idx].studentName}» مطمئن هستید؟`, { danger: true, title: '🗑️ حذف برگه تصحیح‌شده', confirmText: 'حذف شود' })
        : (typeof window.smartConfirm === 'function' ? window.smartConfirm('این برگه حذف شود؟') : false);
      if (!ok) return;
      try { await V102PaperArchive.deleteImage(paperId); } catch (_) {}
      papers.splice(idx, 1);
      persistAll();
      this.renderList();
      if (typeof toast === 'function') toast('🗑️ برگه تصحیح‌شده حذف شد.');
    },

    injectStudentProfilePapers(sid, cid, stid) {
      const box = document.getElementById('studentDetailContent');
      if (!box) return;
      document.getElementById('v102StudentPapersCard')?.remove();
      const list = ensurePapersArray().filter(p => p.studentId === stid);
      const card = document.createElement('div');
      card.id = 'v102StudentPapersCard';
      card.className = 'card';
      card.style.marginTop = '12px';
      card.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:8px">
          <b style="color:var(--primary);font-size:13.5px">📑 برگه‌های تصحیح‌شده این دانش‌آموز (${toFa(list.length)})</b>
          <button type="button" class="btn soft btn-sm" onclick="V102PaperGrader.open('${safeEsc(sid)}','${safeEsc(cid)}')">📸 ثبت برگه جدید</button>
        </div>
        ${list.length ? list.map(p => `
          <div class="v102-card" style="background:var(--panel);margin-bottom:7px">
            <div style="display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap">
              <b>${safeEsc(p.examTitle)} (${safeEsc(p.subject || '—')})</b>
              <span class="v102-badge-ok">${toFa(p.totalScore)} از ${toFa(p.maxScore || 20)}</span>
            </div>
            <div style="font-size:11px;color:var(--muted);margin:3px 0">📅 ${safeEsc(p.date)} · ${this.getRemainingDaysText(p)}</div>
            <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:5px">
              <button type="button" class="btn soft btn-sm" onclick="V102GradedPapers.viewDetails('${p.id}')">👁️ جزئیات و عکس</button>
              <button type="button" class="btn primary btn-sm" onclick="V102GradedPapers.openOfficialReport('${p.id}')">📄 گزارش پاسخ به اعتراض</button>
            </div>
          </div>
        `).join('') : '<div class="muted" style="font-size:12px">هنوز برگه تصحیح‌شده‌ای برای این دانش‌آموز ثبت نشده است.</div>'}
      `;
      box.appendChild(card);
    }
  };
  window.V102GradedPapers = V102GradedPapers;

  /* ==========================================================================
     بخش و: قلاب‌های امن روی پروفایل دانش‌آموز، بکاپ آفلاین و پاکسازی ۱۸۰روزه
     ========================================================================== */
  function bootPhase3() {
    ensurePapersArray();

    // نمایش خودکار برگه‌های تصحیح‌شده در پروفایل دانش‌آموز
    if (typeof window.openStudent === 'function' && !window._v102HookedOpenStudent) {
      window._v102HookedOpenStudent = true;
      const _origOpenStu = window.openStudent;
      window.openStudent = function(sid, cid, stid) {
        const r = _origOpenStu.apply(this, arguments);
        setTimeout(() => V102GradedPapers.injectStudentProfilePapers(sid, cid, stid), 50);
        return r;
      };
    }

    // v13.0.117: دکمه برگه‌های تصحیح‌شده و پاسخ به اعتراض به داخل خود مودال مصحح منتقل شد
    const oldGradedBtn = document.getElementById('v102ExamToGradedBtn');
    if (oldGradedBtn) oldGradedBtn.remove();

    // گنجاندن آرشیو متنی برگه‌های تصحیح‌شده در بکاپ آفلاین
    if (typeof window.buildBackupPayloadObject === 'function' && !window._v102HookedBackup) {
      window._v102HookedBackup = true;
      const _origBkp = window.buildBackupPayloadObject;
      window.buildBackupPayloadObject = function(type = 'full') {
        const payload = _origBkp.apply(this, arguments);
        if (payload && typeof payload === 'object') {
          payload.gradedPapersV102 = ensurePapersArray();
        }
        return payload;
      };
      try { buildBackupPayloadObject = window.buildBackupPayloadObject; } catch (_) {}
    }

    // اجرای پاکسازی ایمن تصاویر ۱۸۰روزه در پس‌زمینه (بدون لمس متن و نمرات)
    setTimeout(() => {
      V102PaperArchive.run180DaySafeCleanup().catch(() => {});
    }, 1500);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(bootPhase3, 280));
  } else {
    setTimeout(bootPhase3, 280);
  }
})();
;

/* --- Block #34 (id="v103SelectiveRestoreModule") --- */
(function() {
  'use strict';

      function normName(s) {
    return String(s || '')
      .normalize('NFKC')
      .replace(/[يى]/g, 'ی')
      .replace(/ك/g, 'ک')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/[\s\u0640]+/g, ' ')
      .trim()
      .toLowerCase();
  }
  function getFullName(st) {
    return `${st?.firstName || st?.name || ''} ${st?.lastName || st?.family || ''}`.trim();
  }
  function getLiveDb() {
    if (typeof db !== 'undefined' && db) return db;
    if (window.db) return window.db;
    return { schools: [] };
  }
  function persistLiveDb() {
    if (typeof savePersistent === 'function') savePersistent();
    else if (typeof window.savePersistent === 'function') window.savePersistent();
  }

  // ابزارهای رمزگذاری و رمزگشایی استاندارد AES-GCM + PBKDF2-SHA256 (کاملاً آفلاین و بومی مرورگر)
  function bytesToBase64(u8) {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < u8.length; i += chunk) {
      bin += String.fromCharCode.apply(null, u8.subarray(i, i + chunk));
    }
    return btoa(bin);
  }
  function base64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  async function deriveBackupAesKey(password, saltBytes, iterations = 120000) {
    const enc = new TextEncoder();
    const baseKey = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: saltBytes, iterations, hash: 'SHA-256' },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }
  async function encryptBackupObject(obj, password) {
    if (!crypto?.subtle) throw new Error('مرورگر شما از رمزگذاری پشتیبانی نمی‌کند.');
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const iterations = 120000;
    const key = await deriveBackupAesKey(password, salt, iterations);
    const plainBytes = new TextEncoder().encode(JSON.stringify(obj));
    const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plainBytes);
    return {
      damEncryptedBackup: 'DAM_AES_GCM_V1',
      kdf: 'PBKDF2-SHA256',
      iterations,
      salt: bytesToBase64(salt),
      iv: bytesToBase64(iv),
      cipher: bytesToBase64(new Uint8Array(cipherBuf)),
      createdAt: new Date().toISOString()
    };
  }
  async function decryptBackupObject(envelope, password) {
    if (!crypto?.subtle) throw new Error('مرورگر شما از رمزگشایی پشتیبانی نمی‌کند.');
    const salt = base64ToBytes(envelope.salt);
    const iv = base64ToBytes(envelope.iv);
    const cipher = base64ToBytes(envelope.cipher);
    const iterations = Number(envelope.iterations) || 120000;
    const key = await deriveBackupAesKey(password, salt, iterations);
    try {
      const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher);
      return JSON.parse(new TextDecoder().decode(plainBuf));
    } catch (_) {
      throw new Error('رمز عبور اشتباه است.');
    }
  }

  function extractBackupPayload(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const root = raw.data && Array.isArray(raw.data.schools) ? raw.data
      : (raw.db && Array.isArray(raw.db.schools) ? raw.db : raw);
    if (!Array.isArray(root.schools) && !root.examData && !Array.isArray(root.gradedPapers) && !Array.isArray(root.fullExamBank)) {
      return null;
    }
    return {
      raw,
      root,
      schools: Array.isArray(root.schools) ? root.schools : [],
      examData: root.examData || raw.examData || null,
      fullExamBank: Array.isArray(root.fullExamBank) ? root.fullExamBank : (Array.isArray(raw.fullExamBank) ? raw.fullExamBank : []),
      gradedPapers: Array.isArray(root.gradedPapers) ? root.gradedPapers : (Array.isArray(raw.gradedPapers) ? raw.gradedPapers : []),
      appSettings: raw.appSettings || root.appSettings || raw.settings || root.settings || null,
      archivedTerms: Array.isArray(root.archivedTerms) ? root.archivedTerms : (Array.isArray(raw.archivedTerms) ? raw.archivedTerms : [])
    };
  }

  function findMatchingStudent(liveDb, bSchool, bClass, bStu) {
    const targetId = bStu?.id ? String(bStu.id) : '';
    const targetNorm = normName(getFullName(bStu));
    const targetClassNorm = normName(bClass?.name || '');
    let fallbackMatch = null;

    for (const s of (liveDb.schools || [])) {
      for (const c of (s.classes || [])) {
        for (const st of (c.students || [])) {
          if (targetId && String(st.id) === targetId) return { school: s, cls: c, student: st, by: 'id' };
          if (targetNorm && normName(getFullName(st)) === targetNorm) {
            if (targetClassNorm && normName(c.name || '') === targetClassNorm) {
              return { school: s, cls: c, student: st, by: 'name+class' };
            }
            if (!fallbackMatch) fallbackMatch = { school: s, cls: c, student: st, by: 'name' };
          }
        }
      }
    }
    return fallbackMatch;
  }

  function mergeSchoolSmart(liveDb, bSchool, includePhotos) {
    let addedSchool = 0, mergedClasses = 0, mergedStudents = 0;
    let ls = (liveDb.schools || []).find(x => String(x.id) === String(bSchool.id) || normName(x.name) === normName(bSchool.name));
    if (!ls) {
      const cloneS = JSON.parse(JSON.stringify(bSchool));
      if (!includePhotos) {
        delete cloneS.photo;
        for (const c of (cloneS.classes || [])) {
          delete c.photo;
          for (const st of (c.students || [])) delete st.photo;
        }
      }
      liveDb.schools.push(cloneS);
      addedSchool = 1;
      mergedClasses = (cloneS.classes || []).length;
      for (const c of (cloneS.classes || [])) mergedStudents += (c.students || []).length;
      return { addedSchool, mergedClasses, mergedStudents };
    }

    // ادغام هوشمند در مدرسه موجود
    if (includePhotos && bSchool.photo && !ls.photo) ls.photo = bSchool.photo;
    if (!Array.isArray(ls.classes)) ls.classes = [];
    for (const bc of (bSchool.classes || [])) {
      let lc = ls.classes.find(x => String(x.id) === String(bc.id) || normName(x.name) === normName(bc.name));
      if (!lc) {
        const cloneC = JSON.parse(JSON.stringify(bc));
        if (!includePhotos) {
          delete cloneC.photo;
          for (const st of (cloneC.students || [])) delete st.photo;
        }
        ls.classes.push(cloneC);
        mergedClasses++;
        mergedStudents += (cloneC.students || []).length;
        continue;
      }

      // ادغام کلاس موجود (حضور و غیاب، نمرات ترم/کتبی و دانش‌آموزان)
      mergedClasses++;
      if (bc.attendance && typeof bc.attendance === 'object') {
        if (!lc.attendance || typeof lc.attendance !== 'object') lc.attendance = {};
        for (const d of Object.keys(bc.attendance)) {
          if (!lc.attendance[d] || typeof lc.attendance[d] !== 'object') lc.attendance[d] = {};
          Object.assign(lc.attendance[d], JSON.parse(JSON.stringify(bc.attendance[d])));
        }
      }
      if (bc.termScores && typeof bc.termScores === 'object') {
        if (!lc.termScores || typeof lc.termScores !== 'object') lc.termScores = {};
        Object.assign(lc.termScores, JSON.parse(JSON.stringify(bc.termScores)));
      }
      if (bc.contExamScores && typeof bc.contExamScores === 'object') {
        if (!lc.contExamScores || typeof lc.contExamScores !== 'object') lc.contExamScores = {};
        Object.assign(lc.contExamScores, JSON.parse(JSON.stringify(bc.contExamScores)));
      }
      if (Array.isArray(bc.writtenContExams) && bc.writtenContExams.length) {
        if (!Array.isArray(lc.writtenContExams)) lc.writtenContExams = [];
        const exIds = new Set(lc.writtenContExams.map(e => String(e.id)));
        for (const ex of bc.writtenContExams) {
          if (ex && !exIds.has(String(ex.id))) lc.writtenContExams.push(JSON.parse(JSON.stringify(ex)));
        }
      }
      if (!Array.isArray(lc.students)) lc.students = [];
      for (const bst of (bc.students || [])) {
        const lst = lc.students.find(x => String(x.id) === String(bst.id) || normName(getFullName(x)) === normName(getFullName(bst)));
        if (!lst) {
          const cloneSt = JSON.parse(JSON.stringify(bst));
          if (!includePhotos) delete cloneSt.photo;
          lc.students.push(cloneSt);
          mergedStudents++;
        } else {
          // ادغام اطلاعات دانش‌آموز بدون پاک کردن عکس فعلی
          if (Array.isArray(bst.scores) && bst.scores.length) lst.scores = JSON.parse(JSON.stringify(bst.scores));
          if (Array.isArray(bst.grades) && bst.grades.length) lst.grades = JSON.parse(JSON.stringify(bst.grades));
          if (Array.isArray(bst.behaviors) && bst.behaviors.length) lst.behaviors = JSON.parse(JSON.stringify(bst.behaviors));
          if (bst.attendance && typeof bst.attendance === 'object') lst.attendance = { ...(lst.attendance || {}), ...JSON.parse(JSON.stringify(bst.attendance)) };
          if (bst.positives != null) lst.positives = bst.positives;
          if (bst.negatives != null) lst.negatives = bst.negatives;
          if (bst.dailyLog && typeof bst.dailyLog === 'object') lst.dailyLog = { ...(lst.dailyLog || {}), ...JSON.parse(JSON.stringify(bst.dailyLog)) };
          if (includePhotos && bst.photo && !lst.photo) lst.photo = bst.photo;
          mergedStudents++;
        }
      }
    }
    return { addedSchool, mergedClasses, mergedStudents };
  }

  function restoreSettingsFromBackup(payload) {
    let count = 0;
    const appSet = payload?.appSettings;
    if (appSet && typeof appSet === 'object') {
      const liveDb = getLiveDb();
      if (appSet.dbSettings && typeof appSet.dbSettings === 'object') {
        liveDb.settings = { ...(liveDb.settings || {}), ...JSON.parse(JSON.stringify(appSet.dbSettings)) };
        count++;
      }
      for (const [k, v] of Object.entries(appSet)) {
        if (k === 'dbSettings' || v === undefined || v === null) continue;
        try {
          localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
          count++;
        } catch (_) {}
      }
    }
    const rawSettings = payload?.root?.settings;
    if (rawSettings && typeof rawSettings === 'object') {
      const liveDb = getLiveDb();
      liveDb.settings = { ...(liveDb.settings || {}), ...JSON.parse(JSON.stringify(rawSettings)) };
      count++;
    }
    return count;
  }

  const V103SelectiveRestore = {
    payload: null,
    encryptedEnvelope: null,
    fileName: '',
    restoreMode: 'all', // 'all' | 'selective'
    photoItems: [],
    selectedKeys: new Set(),
    classFilter: 'ALL',
    searchQuery: '',

    // پنجره دریافت پشتیبان با امکان رمزگذاری اختیاری
    openBackupDialog() {
      const hdr = typeof formHeader === 'function'
        ? formHeader('⬇️ دریافت فایل پشتیبان')
        : '<h3>⬇️ دریافت فایل پشتیبان</h3>';
      openModal(hdr + `
        <div class="v103-box" style="background:var(--panel)">
          <div style="font-size:12.5px;line-height:1.75;color:var(--text-main);margin-bottom:10px">
            تمام مدارس، کلاس‌ها، دانش‌آموزان، نمرات، عکس‌ها، آزمون‌ها و تنظیمات در یک فایل پشتیبان ذخیره می‌شوند.
          </div>
          <div style="border-top:1px dashed var(--border);padding-top:10px;margin-top:6px">
            <b style="font-size:12.5px;color:var(--primary);display:block;margin-bottom:6px">🔐 رمزگذاری فایل پشتیبان (اختیاری)</b>
            <p class="muted" style="font-size:11.5px;margin:0 0 8px;line-height:1.6">
              اگر رمز بگذارید، فایل پشتیبان قفل می‌شود و بدون رمز باز نخواهد شد. اگر خالی بگذارید، فایل معمولی ذخیره می‌شود.
            </p>
            <div style="display:grid;gap:7px">
              <input type="password" id="v103BkPass" placeholder="رمز عبور دلخواه (اختیاری — حداقل ۴ کاراکتر)" autocomplete="new-password">
              <input type="password" id="v103BkPassConfirm" placeholder="تکرار رمز عبور" autocomplete="new-password">
            </div>
            <div id="v103BkErr" style="font-size:11.5px;font-weight:800;color:#DC2626;margin-top:6px"></div>
          </div>
        </div>
        <div class="formactions">
          <button type="button" class="btn primary" id="v103DoBackupBtn" onclick="V103SelectiveRestore.executeBackupDownload()">💾 ساخت و دانلود پشتیبان</button>
          <button type="button" class="btn gray" onclick="closeModal()">انصراف</button>
        </div>
      `);
    },

    async executeBackupDownload() {
      const pass = (document.getElementById('v103BkPass')?.value || '').trim();
      const conf = (document.getElementById('v103BkPassConfirm')?.value || '').trim();
      const errEl = document.getElementById('v103BkErr');
      if (errEl) errEl.textContent = '';

      if (!pass && !conf) {
        closeModal();
        if (typeof window.exportFullData === 'function') window.exportFullData();
        return;
      }
      if (pass.length < 4) {
        if (errEl) errEl.textContent = '⚠️ رمز عبور باید حداقل ۴ کاراکتر باشد.';
        return;
      }
      if (pass !== conf) {
        if (errEl) errEl.textContent = '⚠️ رمز عبور و تکرار آن یکسان نیستند.';
        return;
      }

      const btn = document.getElementById('v103DoBackupBtn');
      if (btn) { btn.disabled = true; btn.textContent = '🔐 در حال رمزگذاری...'; }
      try {
        if (typeof window.hydrateDbWithPhotoVault === 'function') {
          await window.hydrateDbWithPhotoVault();
        }
        const payload = typeof window.buildBackupPayloadObject === 'function'
          ? window.buildBackupPayloadObject('full')
          : {
              ...getLiveDb(),
              examData: window.ExamApp ? window.ExamApp.state : null,
              exportedAt: new Date().toISOString()
            };
        const encrypted = await encryptBackupObject(payload, pass);
        const blob = new Blob([JSON.stringify(encrypted)], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        const iso = new Date().toISOString().slice(0, 10);
        a.href = url;
        a.download = `پشتیبان-رمزدار-${iso}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        closeModal();
        if (typeof toast === 'function') toast('🔐 فایل پشتیبان رمزگذاری‌شده با موفقیت ذخیره شد.');
      } catch (err) {
        if (errEl) errEl.textContent = '❌ خطا در رمزگذاری: ' + (err?.message || err);
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = '💾 ساخت و دانلود پشتیبان'; }
      }
    },

    // پنجره واحد بازیابی (کامل یا انتخابی با پشتیبانی از فایل رمزدار)
    open() {
      this.payload = null;
      this.encryptedEnvelope = null;
      this.fileName = '';
      this.restoreMode = 'all';
      this.photoItems = [];
      this.selectedKeys = new Set();
      this.classFilter = 'ALL';
      this.searchQuery = '';

      const hdr = typeof formHeader === 'function'
        ? formHeader('📥 بازیابی از فایل پشتیبان')
        : '<h3>📥 بازیابی از فایل پشتیبان</h3>';

      openModal(hdr + `
        <div class="v103-box" style="background:var(--panel)">
          <div style="font-size:12px;line-height:1.7;color:var(--muted);margin-bottom:9px">
            فایل پشتیبان (معمولی یا رمزدار) را انتخاب کنید؛ سپس می‌توانید <b>همه اطلاعات</b> یا <b>بخش‌های دلخواه</b> (هر مدرسه جداگانه، عکس‌ها، تنظیمات یا آزمون‌ها) را بازیابی کنید.
          </div>
          <label class="btn primary block" style="cursor:pointer;margin:0;text-align:center">
            📂 انتخاب فایل پشتیبان
            <input type="file" accept=".json,application/json" hidden onchange="V103SelectiveRestore.onFileSelected(event)">
          </label>
          <div id="v103FileStatus" style="font-size:11.5px;font-weight:800;margin-top:7px;color:var(--primary)"></div>
        </div>
        <div id="v103UnlockHost" style="display:none"></div>
        <div id="v103BodyHost" style="display:none"></div>
      `);
    },

    async onFileSelected(ev) {
      const f = ev.target.files?.[0];
      if (!f) return;
      const stEl = document.getElementById('v103FileStatus');
      const unlockHost = document.getElementById('v103UnlockHost');
      const bodyHost = document.getElementById('v103BodyHost');
      if (unlockHost) { unlockHost.style.display = 'none'; unlockHost.innerHTML = ''; }
      if (bodyHost) { bodyHost.style.display = 'none'; bodyHost.innerHTML = ''; }
      if (stEl) stEl.textContent = `⏳ در حال خواندن فایل «${f.name}»...`;
      try {
        const text = await f.text();
        const raw = JSON.parse(text);
        this.fileName = f.name;

        if (raw && raw.damEncryptedBackup === 'DAM_AES_GCM_V1') {
          this.encryptedEnvelope = raw;
          this.payload = null;
          if (stEl) stEl.textContent = `🔐 فایل «${f.name}» رمزگذاری شده است.`;
          if (unlockHost) {
            unlockHost.style.display = 'block';
            unlockHost.innerHTML = `
              <div class="v103-box" style="border-color:var(--primary)">
                <b style="font-size:13px;color:var(--primary);display:block;margin-bottom:7px">🔐 وارد کردن رمز فایل پشتیبان</b>
                <div style="display:flex;gap:6px;flex-wrap:wrap">
                  <input type="password" id="v103UnlockPassInp" placeholder="رمز عبور پشتیبان را وارد کنید..." style="flex:1;min-width:160px" onkeydown="if(event.key==='Enter')V103SelectiveRestore.unlockEncryptedFile()">
                  <button type="button" class="btn primary btn-sm" id="v103UnlockBtn" onclick="V103SelectiveRestore.unlockEncryptedFile()">🔓 بازگشایی</button>
                </div>
                <div id="v103UnlockErr" style="font-size:11.5px;font-weight:800;color:#DC2626;margin-top:6px"></div>
              </div>
            `;
          }
          return;
        }

        const payload = extractBackupPayload(raw);
        if (!payload) throw new Error('ساختار این فایل با پشتیبان برنامه «دانش‌آموز من» مطابقت ندارد.');
        this.payload = payload;
        this.buildPhotoIndex();
        if (stEl) stEl.textContent = `✅ فایل «${f.name}» با موفقیت خوانده شد.`;
        this.renderWorkspace();
      } catch (err) {
        if (stEl) stEl.textContent = '❌ خطا در خواندن فایل: ' + (err?.message || 'فایل نامعتبر است');
      }
    },

    async unlockEncryptedFile() {
      if (!this.encryptedEnvelope) return;
      const pass = (document.getElementById('v103UnlockPassInp')?.value || '').trim();
      const errEl = document.getElementById('v103UnlockErr');
      const btn = document.getElementById('v103UnlockBtn');
      if (!pass) {
        if (errEl) errEl.textContent = '⚠️ لطفاً رمز عبور را وارد کنید.';
        return;
      }
      if (errEl) errEl.textContent = '';
      if (btn) { btn.disabled = true; btn.textContent = '⏳...'; }
      try {
        const raw = await decryptBackupObject(this.encryptedEnvelope, pass);
        const payload = extractBackupPayload(raw);
        if (!payload) throw new Error('محتوای رمزگشایی‌شده معتبر نیست.');
        this.payload = payload;
        this.buildPhotoIndex();
        const unlockHost = document.getElementById('v103UnlockHost');
        if (unlockHost) unlockHost.style.display = 'none';
        const stEl = document.getElementById('v103FileStatus');
        if (stEl) stEl.textContent = `🔓 فایل رمزدار «${this.fileName}» با موفقیت بازگشایی شد.`;
        this.renderWorkspace();
      } catch (err) {
        if (errEl) errEl.textContent = '❌ ' + (err?.message || 'رمز عبور اشتباه است.');
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = '🔓 بازگشایی'; }
      }
    },

    buildPhotoIndex() {
      const liveDb = getLiveDb();
      const items = [];
      const selected = new Set();
      let idx = 0;

      for (const s of (this.payload?.schools || [])) {
        if (s?.photo && typeof s.photo === 'string' && s.photo.startsWith('data:image')) {
          const liveSchool = (liveDb.schools || []).find(ls => String(ls.id) === String(s.id) || normName(ls.name) === normName(s.name));
          const key = `school_${idx++}`;
          items.push({
            key, kind: 'school', label: s.name || 'مدرسه بدون نام', sub: 'عکس مدرسه',
            className: 'مدارس', dataUrl: s.photo, matched: !!liveSchool,
            targetSchool: liveSchool || null, bSchool: s
          });
          selected.add(key);
        }
        for (const c of (s.classes || [])) {
          for (const st of (c.students || [])) {
            if (st?.photo && typeof st.photo === 'string' && st.photo.startsWith('data:image')) {
              const match = findMatchingStudent(liveDb, s, c, st);
              const key = `stu_${idx++}`;
              items.push({
                key, kind: 'student', label: getFullName(st) || 'دانش‌آموز بدون نام',
                sub: `${c.name || 'کلاس'} · ${s.name || ''}`.trim(),
                className: c.name || 'سایر کلاس‌ها', dataUrl: st.photo,
                matched: !!match, matchObj: match, bSchool: s, bClass: c, bStu: st
              });
              selected.add(key);
            }
          }
        }
      }
      this.photoItems = items;
      this.selectedKeys = selected;
    },

    setRestoreMode(mode) {
      this.restoreMode = mode === 'selective' ? 'selective' : 'all';
      const selBox = document.getElementById('v103SelectivePanel');
      if (selBox) selBox.style.display = this.restoreMode === 'selective' ? 'block' : 'none';
      document.querySelectorAll('[data-v103-mode]').forEach(btn => {
        const active = btn.getAttribute('data-v103-mode') === this.restoreMode;
        btn.classList.toggle('primary', active);
        btn.classList.toggle('soft', !active);
      });
      this.updateSummary();
    },

    renderWorkspace() {
      const host = document.getElementById('v103BodyHost');
      if (!host || !this.payload) return;
      host.style.display = 'block';

      const schools = this.payload.schools || [];
      let classesCnt = 0, studentsCnt = 0;
      for (const s of schools) {
        for (const c of (s.classes || [])) {
          classesCnt++;
          studentsCnt += (c.students || []).length;
        }
      }
      const classesList = Array.from(new Set(this.photoItems.map(x => x.className)));

      const schoolRowsHtml = schools.length ? schools.map((s, idx) => {
        const cCnt = (s.classes || []).length;
        const stCnt = (s.classes || []).reduce((acc, c) => acc + (c.students || []).length, 0);
        return `
          <label class="v103-check-row" style="padding:7px 9px;margin-bottom:5px">
            <input type="checkbox" class="v103-school-chk" data-sidx="${idx}" checked onchange="V103SelectiveRestore.updateSummary()">
            <div>
              <b style="font-size:12.5px;display:block">🏫 ${esc(s.name || 'مدرسه بدون نام')}</b>
              <span style="font-size:11px;color:var(--muted)">${toFa(cCnt)} کلاس | ${toFa(stCnt)} دانش‌آموز (ادغام هوشمند)</span>
            </div>
          </label>
        `;
      }).join('') : '<div class="muted" style="font-size:11.5px;padding:6px">مدرسه‌ای در این فایل ثبت نشده است.</div>';

      host.innerHTML = `
        <div class="v103-box">
          <b style="font-size:13px;color:var(--primary)">📊 محتوای فایل پشتیبان:</b>
          <div class="v103-stat-pills">
            <span class="v103-pill">🏫 ${toFa(schools.length)} مدرسه</span>
            <span class="v103-pill">📚 ${toFa(classesCnt)} کلاس</span>
            <span class="v103-pill">👨‍🎓 ${toFa(studentsCnt)} دانش‌آموز</span>
            <span class="v103-pill">🖼️ ${toFa(this.photoItems.length)} عکس</span>
            <span class="v103-pill">📝 ${toFa(this.payload.gradedPapers.length + this.payload.fullExamBank.length)} آزمون/برگه</span>
          </div>
        </div>

        <div class="v103-box">
          <b style="font-size:13px;display:block;margin-bottom:8px;color:var(--primary)">🔄 روش بازیابی را انتخاب کنید:</b>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:7px">
            <button type="button" class="btn primary btn-sm" data-v103-mode="all" style="padding:9px 6px;font-weight:800" onclick="V103SelectiveRestore.setRestoreMode('all')">♻️ بازیابی همه (کامل)</button>
            <button type="button" class="btn soft btn-sm" data-v103-mode="selective" style="padding:9px 6px;font-weight:800" onclick="V103SelectiveRestore.setRestoreMode('selective')">🎯 بازیابی انتخابی</button>
          </div>
        </div>

        <div id="v103SelectivePanel" style="display:none">
          <div class="v103-box">
            <b style="font-size:12.5px;display:block;margin-bottom:7px;color:var(--primary)">🏫 انتخاب جداگانه مدارس (ادغام هوشمند با اطلاعات فعلی):</b>
            ${schoolRowsHtml}
          </div>

          <div class="v103-box">
            <b style="font-size:12.5px;display:block;margin-bottom:7px;color:var(--primary)">📦 سایر بخش‌ها:</b>

            <label class="v103-check-row">
              <input type="checkbox" id="v103OptPhotos" checked onchange="V103SelectiveRestore.updateSummary()">
              <div>
                <b style="font-size:12.5px;display:block">🖼️ عکس‌ها (دانش‌آموزان و مدارس)</b>
                <span style="font-size:11px;color:var(--muted)">بازیابی ${toFa(this.photoItems.length)} عکس موجود در پشتیبان</span>
              </div>
            </label>
            <label style="display:flex;align-items:center;gap:7px;font-size:11px;margin:2px 8px 8px;color:var(--muted);cursor:pointer">
              <input type="checkbox" id="v103OptOverwritePhotos" checked style="accent-color:var(--primary)">
              <span>جایگزینی عکس فعلی (اگر تیک برداشته شود، فقط برای بدون‌عکس‌ها قرار می‌گیرد)</span>
            </label>

            <label class="v103-check-row">
              <input type="checkbox" id="v103OptSettings" onchange="V103SelectiveRestore.updateSummary()">
              <div>
                <b style="font-size:12.5px;display:block">⚙️ تنظیمات و قوانین نمره‌دهی</b>
                <span style="font-size:11px;color:var(--muted)">تنظیمات برنامه، ضرایب نمره و میان‌برهای رفتاری</span>
              </div>
            </label>

            <label class="v103-check-row">
              <input type="checkbox" id="v103OptExams" onchange="V103SelectiveRestore.updateSummary()">
              <div>
                <b style="font-size:12.5px;display:block">📝 آزمون‌ها، بانک سؤال و برگه‌های تصحیح‌شده</b>
                <span style="font-size:11px;color:var(--muted)">افزودن به آرشیو فعلی بدون حذف آزمون‌های موجود</span>
              </div>
            </label>
          </div>

          ${this.photoItems.length ? `
            <details class="v103-box" style="padding:8px 10px">
              <summary style="cursor:pointer;font-size:12px;font-weight:800;color:var(--primary)">🖼️ انتخاب یا دانلود تکی عکس‌ها (${toFa(this.photoItems.length)} عکس)</summary>
              <div style="margin-top:8px">
                <div style="display:flex;gap:5px;margin-bottom:7px">
                  <button type="button" class="btn soft btn-sm" onclick="V103SelectiveRestore.selectAllVisible(true)">انتخاب همه</button>
                  <button type="button" class="btn gray btn-sm" onclick="V103SelectiveRestore.selectAllVisible(false)">لغو همه</button>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">
                  <select id="v103ClassFilter" onchange="V103SelectiveRestore.onFilterChange()" style="flex:1;min-width:120px">
                    <option value="ALL">همه کلاس‌ها</option>
                    ${classesList.map(cn => `<option value="${esc(cn)}">${esc(cn)}</option>`).join('')}
                  </select>
                  <input type="text" id="v103SearchInp" placeholder="جستجوی نام دانش‌آموز..." oninput="V103SelectiveRestore.onFilterChange()" style="flex:1.4;min-width:140px">
                </div>
                <div id="v103PhotoGridHost" class="v103-photo-grid"></div>
              </div>
            </details>
          ` : ''}
        </div>

        <div id="v103ActionSummary" style="font-size:12px;font-weight:800;color:var(--green);margin-bottom:8px;text-align:center"></div>

        <div class="formactions">
          <button type="button" class="btn primary" onclick="V103SelectiveRestore.applySelected()">✅ اجرای بازیابی</button>
          <button type="button" class="btn gray" onclick="closeModal()">بستن</button>
        </div>
      `;

      this.renderPhotoGrid();
      this.updateSummary();
    },

    getVisiblePhotos() {
      const q = normName(this.searchQuery);
      return this.photoItems.filter(it => {
        if (this.classFilter !== 'ALL' && it.className !== this.classFilter) return false;
        if (q && !normName(it.label + ' ' + it.sub).includes(q)) return false;
        return true;
      });
    },

    onFilterChange() {
      this.classFilter = document.getElementById('v103ClassFilter')?.value || 'ALL';
      this.searchQuery = document.getElementById('v103SearchInp')?.value || '';
      this.renderPhotoGrid();
    },

    selectAllVisible(checked) {
      const vis = this.getVisiblePhotos();
      for (const it of vis) {
        if (checked) this.selectedKeys.add(it.key);
        else this.selectedKeys.delete(it.key);
      }
      this.renderPhotoGrid();
      this.updateSummary();
    },

    togglePhoto(key) {
      if (this.selectedKeys.has(key)) this.selectedKeys.delete(key);
      else this.selectedKeys.add(key);
      this.renderPhotoGrid();
      this.updateSummary();
    },

    downloadSinglePhoto(key, ev) {
      if (ev) ev.stopPropagation();
      const it = this.photoItems.find(x => x.key === key);
      if (!it || !it.dataUrl) return;
      const ext = it.dataUrl.includes('image/png') ? 'png' : (it.dataUrl.includes('image/webp') ? 'webp' : 'jpg');
      const safeName = (it.label || 'photo').replace(/[\\/:*?"<>|]/g, '_');
      const a = document.createElement('a');
      a.href = it.dataUrl;
      a.download = `${safeName}.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      if (typeof toast === 'function') toast(`⬇️ عکس «${it.label}» ذخیره شد.`);
    },

    renderPhotoGrid() {
      const grid = document.getElementById('v103PhotoGridHost');
      if (!grid) return;
      const vis = this.getVisiblePhotos();
      if (!vis.length) {
        grid.innerHTML = '<div class="muted" style="grid-column:1/-1;text-align:center;padding:16px;font-size:12px">عکسی با این فیلتر یافت نشد.</div>';
        return;
      }
      grid.innerHTML = vis.map(it => {
        const sel = this.selectedKeys.has(it.key);
        return `
          <div class="v103-photo-item ${sel ? 'is-selected' : ''}" onclick="V103SelectiveRestore.togglePhoto('${it.key}')">
            <img class="v103-photo-thumb" src="${it.dataUrl}" alt="${esc(it.label)}" loading="lazy">
            <div class="v103-photo-name">${esc(it.label)}</div>
            <div class="v103-photo-sub">${esc(it.sub)}</div>
            <div style="display:flex;gap:4px;width:100%;margin-top:2px">
              <button type="button" class="btn ${sel ? 'primary' : 'soft'} btn-sm" style="flex:1;padding:3px 5px;font-size:10px">${sel ? '✓ انتخاب' : 'انتخاب'}</button>
              <button type="button" class="btn gray btn-sm" style="padding:3px 6px;font-size:10px" title="ذخیره تکی عکس" onclick="V103SelectiveRestore.downloadSinglePhoto('${it.key}', event)">⬇️</button>
            </div>
          </div>
        `;
      }).join('');
    },

    updateSummary() {
      const el = document.getElementById('v103ActionSummary');
      if (!el) return;
      if (this.restoreMode === 'all') {
        el.textContent = '♻️ کل اطلاعات برنامه (همه مدارس، عکس‌ها، تنظیمات و آزمون‌ها) بازیابی می‌شود.';
        return;
      }
      const checkedSchools = document.querySelectorAll('.v103-school-chk:checked').length;
      const wantPhotos = !!document.getElementById('v103OptPhotos')?.checked;
      const wantSettings = !!document.getElementById('v103OptSettings')?.checked;
      const wantExams = !!document.getElementById('v103OptExams')?.checked;
      const parts = [];
      if (checkedSchools) parts.push(`${toFa(checkedSchools)} مدرسه (ادغام)`);
      if (wantPhotos) parts.push(`${toFa(this.selectedKeys.size)} عکس`);
      if (wantSettings) parts.push('تنظیمات');
      if (wantExams) parts.push('آزمون‌ها و برگه‌ها');
      el.textContent = parts.length ? `آماده بازیابی: ${parts.join(' + ')}` : '⚠️ حداقل یک مدرسه یا بخش را انتخاب کنید.';
    },

    applySelected() {
      if (!this.payload) return;
      const liveDb = getLiveDb();
      if (!Array.isArray(liveDb.schools)) liveDb.schools = [];

      // حالت ۱: بازیابی کامل همه اطلاعات
      if (this.restoreMode === 'all') {
        const clonedRoot = JSON.parse(JSON.stringify(this.payload.root));
        if (Array.isArray(clonedRoot.schools)) liveDb.schools = clonedRoot.schools;
        if (Array.isArray(this.payload.archivedTerms) && this.payload.archivedTerms.length) {
          liveDb.archivedTerms = JSON.parse(JSON.stringify(this.payload.archivedTerms));
        }
        if (Array.isArray(this.payload.gradedPapers)) {
          liveDb.gradedPapers = JSON.parse(JSON.stringify(this.payload.gradedPapers));
        }
        if (Array.isArray(this.payload.fullExamBank)) {
          try { localStorage.setItem('danesh_amooz_man_full_exam_bank_v101', JSON.stringify(this.payload.fullExamBank)); } catch (_) {}
        }
        if (this.payload.examData && window.ExamApp) {
          window.ExamApp.state = JSON.parse(JSON.stringify(this.payload.examData));
          if (typeof window.ExamApp.save === 'function') window.ExamApp.save();
        }
        restoreSettingsFromBackup(this.payload);
        persistLiveDb();
        try { if (typeof renderAll === 'function') renderAll(); } catch (_) {}
        closeModal();
        if (typeof toast === 'function') toast('✅ بازیابی کامل تمام اطلاعات با موفقیت انجام شد.');
        return;
      }

      // حالت ۲: بازیابی انتخابی (مدارس جدا با ادغام هوشمند + عکس‌ها + تنظیمات + آزمون‌ها)
      const selectedSchoolIndices = Array.from(document.querySelectorAll('.v103-school-chk:checked'))
        .map(el => Number(el.getAttribute('data-sidx')))
        .filter(n => Number.isFinite(n));
      const wantPhotos = !!document.getElementById('v103OptPhotos')?.checked;
      const overwritePhotos = !!document.getElementById('v103OptOverwritePhotos')?.checked;
      const wantSettings = !!document.getElementById('v103OptSettings')?.checked;
      const wantExams = !!document.getElementById('v103OptExams')?.checked;

      if (!selectedSchoolIndices.length && !wantPhotos && !wantSettings && !wantExams) {
        if (typeof toast === 'function') toast('⚠️ لطفاً حداقل یک مدرسه یا بخش را انتخاب کنید.');
        return;
      }

      let mergedSchoolCount = 0, restoredPhotos = 0, restoredSettings = 0, restoredExams = 0;

      // ۱. ادغام مدارس انتخاب‌شده
      for (const sIdx of selectedSchoolIndices) {
        const bs = this.payload.schools[sIdx];
        if (!bs) continue;
        mergeSchoolSmart(liveDb, bs, wantPhotos);
        mergedSchoolCount++;
      }

      // ۲. بازیابی عکس‌ها
      if (wantPhotos) {
        this.buildPhotoIndex();
        for (const it of this.photoItems) {
          if (!this.selectedKeys.has(it.key)) continue;
          if (it.kind === 'school' && it.targetSchool) {
            if (overwritePhotos || !it.targetSchool.photo) {
              it.targetSchool.photo = it.dataUrl;
              restoredPhotos++;
            }
          } else if (it.kind === 'student' && it.matchObj?.student) {
            const st = it.matchObj.student;
            if (overwritePhotos || !st.photo) {
              st.photo = it.dataUrl;
              restoredPhotos++;
            }
          }
        }
      }

      // ۳. بازیابی تنظیمات و قوانین
      if (wantSettings) {
        restoredSettings = restoreSettingsFromBackup(this.payload);
      }

      // ۴. بازیابی آزمون‌ها، بانک سؤال و برگه‌های تصحیح‌شده
      if (wantExams) {
        if (Array.isArray(this.payload.fullExamBank) && this.payload.fullExamBank.length) {
          try {
            const k = 'danesh_amooz_man_full_exam_bank_v101';
            const cur = JSON.parse(localStorage.getItem(k) || '[]');
            const ids = new Set(cur.map(x => x.id));
            for (const item of this.payload.fullExamBank) {
              if (item && !ids.has(item.id)) { cur.push(item); restoredExams++; }
            }
            localStorage.setItem(k, JSON.stringify(cur));
          } catch (_) {}
        }
        if (Array.isArray(this.payload.gradedPapers) && this.payload.gradedPapers.length) {
          if (!Array.isArray(liveDb.gradedPapers)) liveDb.gradedPapers = [];
          const ids = new Set(liveDb.gradedPapers.map(x => x.id));
          for (const gp of this.payload.gradedPapers) {
            if (gp && !ids.has(gp.id)) { liveDb.gradedPapers.push(gp); restoredExams++; }
          }
        }
        if (this.payload.examData && window.ExamApp && window.ExamApp.state) {
          if (Array.isArray(this.payload.examData.archive)) {
            const curArch = Array.isArray(window.ExamApp.state.archive) ? window.ExamApp.state.archive : [];
            const ids = new Set(curArch.map(x => x.id));
            for (const a of this.payload.examData.archive) {
              if (a && !ids.has(a.id)) { curArch.push(a); restoredExams++; }
            }
            window.ExamApp.state.archive = curArch;
            if (typeof window.ExamApp.save === 'function') window.ExamApp.save();
          }
        }
      }

      persistLiveDb();
      try { if (typeof renderAll === 'function') renderAll(); } catch (_) {}

      const msgs = [];
      if (mergedSchoolCount) msgs.push(`${toFa(mergedSchoolCount)} مدرسه (ادغام)`);
      if (restoredPhotos) msgs.push(`${toFa(restoredPhotos)} عکس`);
      if (restoredSettings) msgs.push('تنظیمات');
      if (restoredExams) msgs.push(`${toFa(restoredExams)} آزمون/برگه`);

      closeModal();
      if (typeof toast === 'function') {
        toast(msgs.length ? `✅ بازیابی انتخابی انجام شد: ${msgs.join('، ')}` : 'ℹ️ مورد جدیدی برای انتقال وجود نداشت.');
      }
    },

    // در معرض قرار دادن برای تست خودکار
    _cryptoTestHelpers: { encryptBackupObject, decryptBackupObject, mergeSchoolSmart }
  };

  window.V103SelectiveRestore = V103SelectiveRestore;
})();
;

/* --- Block #35 (id="v1032GradePrecisionModule") --- */
(function() {
  'use strict';

  function parseFaNum(raw) {
    if (raw === undefined || raw === null) return null;
    const s = String(raw)
      .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/[٫,\/]/g, '.')
      .trim();
    if (s === '' || s === '-' || s === '—') return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }

  function r2(n) {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  }

  function toFaFmt(n) {
    if (typeof fmtScore === 'function') return fmtScore(n);
    return Number(n || 0).toLocaleString('fa-IR', { maximumFractionDigits: 2 });
  }

  function computeExactSim(p) {
    const totalMax = Math.max(1, Number(p.totalMax) || 20);
    const wClass = Math.max(0, Number(p.wClass) ?? 1);
    const wCont = Math.max(0, Number(p.wCont) ?? 2);
    const wTerm = Math.max(0, Number(p.wTerm) ?? 3);
    const posVal = Math.max(0, Number(p.posVal) ?? 0.25);
    const bonusNoNeg = Math.max(0, Number(p.bonusNoNeg) ?? 1);
    const maxNeg = Math.max(0, Number(p.maxNeg) ?? 2);
    const penNeg = Math.max(0, Number(p.penNeg) ?? 0.5);
    const includeZero = p.includeZero !== false;

    const sClass = (p.sClass !== null && (includeZero || p.sClass > 0)) ? Math.max(0, Math.min(totalMax, p.sClass)) : null;
    const sCont = (p.sCont !== null && (includeZero || p.sCont > 0)) ? Math.max(0, Math.min(totalMax, p.sCont)) : null;
    const sTerm = (p.sTerm !== null && (includeZero || p.sTerm > 0)) ? Math.max(0, Math.min(totalMax, p.sTerm)) : null;
    const pCnt = Math.max(0, Math.floor(p.pCnt || 0));
    const nCnt = Math.max(0, Math.floor(p.nCnt || 0));

    // ۱. میانگین مستمر (ترکیب وزنی دقیق کلاسی و کتبی مستمر)
    let contAvg = null;
    if (sClass !== null && sCont !== null) {
      const denom = (wClass + wCont) > 0 ? (wClass + wCont) : 2;
      contAvg = r2(((sClass * (wClass || 0)) + (sCont * (wCont || 0))) / denom);
      if (wClass === 0 && wCont === 0) contAvg = r2((sClass + sCont) / 2);
    } else if (sClass !== null) {
      contAvg = r2(sClass);
    } else if (sCont !== null) {
      contAvg = r2(sCont);
    }

    // ۲. نمره پایه قبل از انضباطی
    let baseScore = null;
    let isProvisional = false;
    if (contAvg !== null && sTerm !== null) {
      const denom = (wCont + wTerm) > 0 ? (wCont + wTerm) : 2;
      baseScore = (wCont === 0 && wTerm === 0)
        ? r2((contAvg + sTerm) / 2)
        : r2(((contAvg * wCont) + (sTerm * wTerm)) / denom);
    } else if (contAvg !== null) {
      baseScore = contAvg;
      isProvisional = true;
    } else if (sTerm !== null) {
      baseScore = r2(sTerm);
      isProvisional = true;
    }

    // ۳. تغییر انضباطی دقیق (بدون دوبارشماری و با سقف ۲۰ و کف ۰)
    let delta = pCnt * posVal;
    if (nCnt === 0 && pCnt > 0) delta += bonusNoNeg;
    if (nCnt > maxNeg) delta -= (nCnt - maxNeg) * penNeg;
    delta = r2(delta);

    const finalScore = baseScore !== null ? r2(Math.max(0, Math.min(totalMax, baseScore + delta))) : null;
    return { contAvg, baseScore, delta, finalScore, isProvisional, totalMax };
  }

  window.V1032ComputeExactSim = computeExactSim;

  window.updateLiveFormulaPreview = function() {
    const box = document.getElementById('liveFormulaResultBox');
    if (!box) return null;

    const getR = (id, def) => {
      const v = parseFaNum(document.getElementById(id)?.value);
      return v !== null ? v : def;
    };
    const activeCls = (typeof currentSchoolId !== 'undefined' && typeof currentClassId !== 'undefined' && currentSchoolId && currentClassId && typeof findClass === 'function')
      ? findClass(currentSchoolId, currentClassId) : null;
    const totalMax = Number(activeCls?.gradingConfig?.totalMaxScore) || 20;
    const includeZero = (typeof localStorage === 'undefined') ? true : ((typeof safeGetLS==="function"?safeGetLS:(k=>{try{return localStorage.getItem(k);}catch(_){return null;}}))('rule_include_zero_score') !== '0');

    const res = computeExactSim({
      totalMax,
      includeZero,
      wClass: getR('weightClassScore', 1),
      wCont: getR('weightContExam', 2),
      wTerm: getR('weightTermExam', 3),
      bonusNoNeg: getR('ruleBonusNoNeg', 1),
      maxNeg: getR('ruleMaxNegAllowed', 2),
      penNeg: getR('rulePenaltyPerNeg', 0.5),
      posVal: getR('behaviorPositiveDefault', 0.25),
      sClass: parseFaNum(document.getElementById('simClassSc')?.value),
      sCont: parseFaNum(document.getElementById('simContSc')?.value),
      sTerm: parseFaNum(document.getElementById('simTermSc')?.value),
      pCnt: parseFaNum(document.getElementById('simPosCnt')?.value) || 0,
      nCnt: parseFaNum(document.getElementById('simNegCnt')?.value) || 0
    });

    const provTag = res.isProvisional ? ' <span style="font-size:11px;opacity:0.85">(موقت - بدون پایانی)</span>' : '';
    box.innerHTML = `میانگین مستمر: <b>${res.contAvg !== null ? toFaFmt(res.contAvg) : '—'}</b> · نمره پایه: <b>${res.baseScore !== null ? toFaFmt(res.baseScore) : '—'}</b> · تغییر انضباطی: <b>${res.delta >= 0 ? '+' : ''}${toFaFmt(res.delta)}</b> ⬅️ ⭐ نمره نهایی: <b style="font-size:16px;color:var(--neon-green)">${res.finalScore !== null ? toFaFmt(res.finalScore) : '—'} از ${toFaFmt(res.totalMax)}</b>${provTag}`;
    return res;
  };
  try { updateLiveFormulaPreview = window.updateLiveFormulaPreview; } catch (_) {}

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(() => window.updateLiveFormulaPreview(), 250));
  } else {
    setTimeout(() => window.updateLiveFormulaPreview(), 250);
  }
})();
;

/* --- Block #36 (id="v1033SmartUpdateModule") --- */
(function() {
  'use strict';

  function parseSemver(v) {
    const clean = String(v || '')
      .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .replace(/[^0-9.]/g, '');
    return clean.split('.').map(x => parseInt(x, 10) || 0);
  }

  function isNewerVersion(remoteVer, localVer) {
    const a = parseSemver(remoteVer);
    const b = parseSemver(localVer);
    const len = Math.max(a.length, b.length, 3);
    for (let i = 0; i < len; i++) {
      const av = a[i] || 0;
      const bv = b[i] || 0;
      if (av > bv) return true;
      if (av < bv) return false;
    }
    return false;
  }

  
  window.V1033IsNewerVersion = isNewerVersion;
  window.V1313UpdateHelpers = { fetchLiveServerVersion, clearStaticCachesOnlyAndReload, isNewerVersion };

  async function fetchLiveServerVersion() {
    const ts = Date.now();
    const hdrs = { 'Cache-Control': 'no-cache, no-store, must-revalidate', 'Pragma': 'no-cache' };
    try {
      const swRes = await fetch('./sw.js?v_check=' + ts, { cache: 'no-store', headers: hdrs });
      if (swRes.ok) {
        const swTxt = await swRes.text();
        const m = swTxt.match(/APP_VERSION\s*=\s*['"]([0-9.]+)['"]/);
        if (m && m[1]) return m[1].trim();
      }
    } catch (_) {}
    try {
      const res = await fetch('./manifest.webmanifest?v_check=' + ts, { cache: 'no-store', headers: hdrs });
      if (res.ok) {
        const data = await res.json();
        return String(data?.version || data?.version_name || '').trim() || null;
      }
    } catch (_) {}
    return null;
  }

  async function clearStaticCachesOnlyAndReload(remoteVer) {
    // هرگز به IndexedDB یا LocalStorage دست نمی‌زند و Service Worker را unregister نمی‌کند تا روی اسپلش اسکرین گیر نکند
    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg && reg.waiting) {
          await new Promise((resolve) => {
            let done = false;
            const finish = () => { if (!done) { done = true; resolve(); } };
            const t = setTimeout(finish, 2500);
            const onCtrl = () => { clearTimeout(t); navigator.serviceWorker.removeEventListener('controllerchange', onCtrl); finish(); };
            navigator.serviceWorker.addEventListener('controllerchange', onCtrl);
            try {
              reg.waiting.postMessage({ type: 'SKIP_WAITING', confirmedByUser: true });
            } catch (_) { clearTimeout(t); finish(); }
          });
          window.location.reload();
          return;
        }
        if (reg) {
          try { await reg.update(); } catch (_) {}
          if (reg.waiting) {
            try { reg.waiting.postMessage({ type: 'SKIP_WAITING', confirmedByUser: true }); } catch (_) {}
            setTimeout(() => window.location.reload(), 600);
            return;
          }
        }
      }
    } catch (_) {}
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.filter(k => k !== 'dam-pdfjs-runtime-v1').map(k => caches.delete(k)));
      }
    } catch (_) {}
    window.location.reload();
  }

  function hookUpdateManager() {
    if (!window.CentralUpdateManager || window.CentralUpdateManager._v1033Hooked) return;
    window.CentralUpdateManager._v1033Hooked = true;
    const origManual = typeof window.CentralUpdateManager.checkForUpdatesManual === 'function'
      ? window.CentralUpdateManager.checkForUpdatesManual.bind(window.CentralUpdateManager)
      : null;

    window.CentralUpdateManager.checkForUpdatesManual = async function() {
      const btn = document.getElementById('btnTopCheckUpdate') || document.getElementById('btnCheckUpdateTop') || document.querySelector('button[title="بررسی به‌روزرسانی"]');
      const settingsBtn = document.getElementById('btnSettingsCheckUpdate');
      const localVer = (typeof APP_VERSION !== 'undefined' && APP_VERSION)
        ? String(APP_VERSION)
        : (document.querySelector('meta[name="version"]')?.content || '13.0.117');

      if (btn) { btn.disabled = true; btn.textContent = '⏳ بررسی...'; }
      if (settingsBtn) { settingsBtn.disabled = true; settingsBtn.textContent = '⏳ در حال بررسی سرور...'; }

      try {
        if (!navigator.onLine) {
          if (typeof toast === 'function') toast('📡 اینترنت متصل نیست؛ پس از اتصال دوباره بررسی کنید.');
          return { ok: false, offline: true };
        }

        // ۱. بررسی مستقیم و بدون کش فایل manifest روی سرور (دور زدن کش CDN گیت‌هاب و سرویس‌ورکر)
        let remoteVer = null;
        try {
          remoteVer = await fetchLiveServerVersion();
        } catch (_) {}

        let reg = null;
        if ('serviceWorker' in navigator) {
          try {
            reg = await navigator.serviceWorker.getRegistration();
            if (reg) {
              await reg.update().catch(() => {});
              if (reg.installing) {
                const inst = reg.installing;
                await new Promise(resolve => {
                  const t = setTimeout(resolve, 4500);
                  inst.addEventListener('statechange', () => {
                    if (inst.state === 'installed' || inst.state === 'redundant') { clearTimeout(t); resolve(); }
                  });
                });
              }
            }
          } catch (_) {}
        }

        const hasRemoteNewer = !!(remoteVer && isNewerVersion(remoteVer, localVer));
        const hasWaitingSw = !!(reg && reg.waiting && reg.waiting.state === 'installed');
        if (hasRemoteNewer || hasWaitingSw) {
          const targetVer = remoteVer || 'جدید';
          if (hasWaitingSw && window.CentralUpdateManager && typeof window.CentralUpdateManager.evaluateAndShowBannerIfReady === 'function') {
            window.CentralUpdateManager.waitingWorker = reg.waiting;
            await window.CentralUpdateManager.evaluateAndShowBannerIfReady(reg, targetVer);
          } else {
            let b = document.getElementById('swUpdateBanner');
            if (!b) {
              b = document.createElement('div');
              b.id = 'swUpdateBanner';
              b.style.cssText = 'position:fixed;bottom:76px;left:12px;right:12px;z-index:99999;background:linear-gradient(135deg,#EA580C,#C2410C);color:#fff;padding:12px 14px;border-radius:14px;box-shadow:0 12px 30px rgba(0,0,0,.28);display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;font-family:inherit';
              document.body.appendChild(b);
            }
            b.innerHTML = `<div style="font-size:12.5px;font-weight:800">🚀 نسخه جدید (${toFa(targetVer)}) آماده نصب است!</div>
              <div style="display:flex;gap:6px">
                <button type="button" id="v1341ConfirmUpdateBtn" style="background:#fff;color:#C2410C;border:none;border-radius:10px;padding:6px 12px;font-weight:900;cursor:pointer;font-family:inherit">نصب و بروزرسانی</button>
                <button type="button" onclick="this.closest('#swUpdateBanner')?.remove()" style="background:rgba(255,255,255,.2);color:#fff;border:none;border-radius:10px;padding:6px 10px;font-weight:800;cursor:pointer;font-family:inherit">بعداً</button>
              </div>`;
            b.style.display = 'flex';
            const cBtn = document.getElementById('v1341ConfirmUpdateBtn');
            if (cBtn) cBtn.onclick = () => clearStaticCachesOnlyAndReload(targetVer);
          }
          if (typeof toast === 'function' && !document.getElementById('swUpdateBanner')) {
            toast(`🚀 نسخه جدید (${toFa(targetVer)}) آماده نصب است.`);
          }
          return { ok: true, updateAvailable: true, waitingVersion: targetVer };
        }
        if (!remoteVer) {
          if (typeof toast === 'function') {
            toast('⚠️ ارتباط با سرور آپدیت برقرار نشد؛ اینترنت یا فیلترشکن را بررسی کرده و دوباره بزنید.');
          }
          return { ok: false, unreachable: true, updateAvailable: false, currentVersion: localVer };
        }
        if (origManual) {
          return await origManual();
        }
        if (typeof toast === 'function') {
          toast(`✅ برنامه شما به‌روز است (نسخه ${toFa(localVer)}).`);
        }
        return { ok: true, updateAvailable: false, currentVersion: localVer };
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = '🔄 بررسی آپدیت'; }
        if (settingsBtn) { settingsBtn.disabled = false; settingsBtn.textContent = '🔄 بررسی به‌روزرسانی'; }
      }
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(hookUpdateManager, 180));
  } else {
    setTimeout(hookUpdateManager, 180);
  }
})();
;


/* ============================================================================
   v13.0.117: داشبورد آمار و رتبه‌بندی هوشمند در تب «وضعیت‌ها» (#statuses)
   ============================================================================ */
(function () {
  'use strict';
  const toFa = s => String(s ?? '').replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
  const escH = s => String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));

  window._v1341StatusSid = '';
  window._v1341StatusCid = '';

  window.v1341SelectStatusScope = function (sid, cid) {
    window._v1341StatusSid = sid || '';
    window._v1341StatusCid = cid || '';
    window._statusFilterSid = window._v1341StatusSid;
    window._statusFilterCid = window._v1341StatusCid;
    if (typeof window.renderStatuses === 'function') window.renderStatuses();
  };

  function collectScopeStudents() {
    const schools = (typeof db !== 'undefined' && Array.isArray(db.schools)) ? db.schools : [];
    const sid = window._v1341StatusSid || '';
    const cid = window._v1341StatusCid || '';
    const rows = [];
    schools.forEach(s => {
      if (sid && s.id !== sid) return;
      (s.classes || []).forEach(c => {
        if (cid && c.id !== cid) return;
        const attObj = (c && c.attendance && typeof c.attendance === 'object') ? c.attendance : {};
        const attDateKeys = Object.keys(attObj);
        (c.students || []).forEach(st => {
          let finalSc = NaN;
          if (typeof calculateFinalStudentScore === 'function') {
            const rawSc = calculateFinalStudentScore(c, st);
            if (rawSc !== null && rawSc !== undefined && rawSc !== '') finalSc = Number(rawSc);
          }
          const beh = (typeof behaviorData === 'function') ? behaviorData(st) : (st.behavior || {});
          const posCnt = Array.isArray(beh?.positives) ? beh.positives.length : 0;
          const negCnt = Array.isArray(beh?.negatives) ? beh.negatives.length : 0;

          let absCnt = 0, lateCnt = 0, lateMins = 0, presCnt = 0;
          attDateKeys.forEach(d => {
            const dayMap = attObj[d];
            if (!dayMap || !Object.prototype.hasOwnProperty.call(dayMap, st.id)) return;
            const rec = dayMap[st.id];
            const status = (typeof attendanceStatus === 'function')
              ? attendanceStatus(c, d, st.id)
              : ((rec && typeof rec === 'object') ? rec.status : rec);
            if (status === 'absent' || status === 'غایب' || status === 'A') absCnt++;
            else if (status === 'late' || status === 'تأخیر' || status === 'L') {
              lateCnt++;
              lateMins += Math.max(0, Math.round(Number(rec?.lateMinutes) || 0));
              presCnt++;
            } else if (status === 'present' || status === 'حاضر' || status === 'P') presCnt++;
          });

          const det = (typeof getStudentAttentionDetails === 'function')
            ? getStudentAttentionDetails(c, st)
            : { categories: [], isAttn: false };
          const cats = Array.isArray(det?.categories) ? det.categories : [];
          const hasMedical = cats.includes('medical') || !!(st.medicalNote || st.healthNote);
          const hasCounsel = cats.includes('counseling') || cats.includes('special') || !!st.specialFollowUp;
          const isAttn = (typeof isAutoAttention === 'function' ? isAutoAttention(c, st) : false) || !!det?.isAttn || st.status === 'attn';
          const statusType = isAttn ? 'attn' : ((st.status === 'good' || !!det?.isGood) ? 'good' : 'none');
          const fullName = (typeof formatStudentName === 'function') ? formatStudentName(st) : `${st.name || ''} ${st.lastName || ''}`.trim();
          rows.push({
            sid: s.id, sName: s.name, cid: c.id, cName: c.name, cGrade: c.grade || '', cSubj: c.subject || '',
            stId: st.id, name: fullName,
            finalSc: Number.isFinite(finalSc) ? Math.round(finalSc * 100) / 100 : null,
            posCnt, negCnt, absCnt, lateCnt, lateMins, presCnt,
            hasMedical, hasCounsel, statusType, cats,
            medNote: st.attnNote || st.medicalNote || st.healthNote || ''
          });
        });
      });
    });
    return rows;
  }

  function renderRankDrawer(icon, title, items, metricFn, accentColor, drawerId, isOpen) {
    const top1 = items[0] ? `${escH(items[0].name)} (${metricFn(items[0])})` : 'موردی ثبت نشده';
    const bodyHtml = items.length
      ? items.map((r, idx) => `<div onclick="if(typeof openStudent==='function')openStudent('${escH(r.sid)}','${escH(r.cid)}','${escH(r.stId)}')" style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border-radius:10px;background:var(--panel);border:1px solid var(--border);margin-top:6px;cursor:pointer">
          <div style="min-width:0;flex:1">
            <div style="display:flex;align-items:center;gap:6px">
              <span style="min-width:22px;height:22px;border-radius:999px;background:${accentColor};color:#fff;font-size:11px;font-weight:900;display:inline-flex;align-items:center;justify-content:center">${toFa(idx + 1)}</span>
              <b style="font-size:13px;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escH(r.name)}</b>
            </div>
            <div class="muted" style="font-size:11px;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escH(r.cName)} · ${escH(r.sName)}</div>
          </div>
          <span class="chip" style="font-size:11.5px;font-weight:900;color:${accentColor};white-space:nowrap">${metricFn(r)}</span>
        </div>`).join('')
      : '<div class="muted" style="font-size:12px;text-align:center;padding:10px">در این دامنه موردی ثبت نشده است.</div>';

    return `<details class="card" data-st-drawer="${escH(drawerId || title)}"${isOpen ? ' open' : ''} style="margin-bottom:8px;padding:0;overflow:hidden">
      <summary style="list-style:none;cursor:pointer;padding:12px 14px;display:flex;align-items:center;justify-content:space-between;gap:8px;user-select:none">
        <div style="min-width:0;flex:1">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
            <b style="font-size:13.5px;color:${accentColor}">${icon} ${title}</b>
            <span class="chip" style="font-size:10.5px;font-weight:900">${toFa(items.length)} نفر</span>
          </div>
          <div class="muted" style="font-size:11px;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${items.length ? 'نفر اول: ' + top1 : 'بدون مورد ثبت‌شده'}</div>
        </div>
        <span style="font-size:12px;color:var(--muted);font-weight:900">▼</span>
      </summary>
      <div style="padding:2px 12px 12px;border-top:1px solid var(--border);max-height:340px;overflow-y:auto">${bodyHtml}</div>
    </details>`;
  }

  function renderStatusesV1341() {
    const filterHost = document.getElementById('attnCategoriesFilterBox');
    const listHost = document.getElementById('statusesList');
    if (!filterHost || !listHost) return;

    document.getElementById('statusesDignityBanner')?.remove();
    document.getElementById('v960SmartQaCard')?.remove();

    const schools = (typeof db !== 'undefined' && Array.isArray(db.schools)) ? db.schools : [];
    const sid = window._v1341StatusSid || '';
    const cid = window._v1341StatusCid || '';
    const activeSch = schools.find(s => s.id === sid) || null;
    const activeCls = activeSch ? (activeSch.classes || []).find(c => c.id === cid) || null : null;

    const scopeChip = document.getElementById('v1341StatusScopeChip');
    if (scopeChip) {
      scopeChip.textContent = activeCls
        ? `🚪 ${activeCls.name} · ${activeSch.name}`
        : (activeSch ? `🏫 ${activeSch.name}` : `🏫 همه مدارس (${toFa(schools.length)})`);
    }

    const schoolPills = `<div style="display:flex;gap:6px;overflow-x:auto;padding-bottom:6px">
      <button type="button" class="btn ${!sid ? 'primary' : 'soft'} btn-sm" style="white-space:nowrap;border-radius:999px" onclick="v1341SelectStatusScope('','')">🏫 همه مدارس (${toFa(schools.length)})</button>
      ${schools.map(s => `<button type="button" class="btn ${sid === s.id ? 'primary' : 'soft'} btn-sm" style="white-space:nowrap;border-radius:999px" onclick="v1341SelectStatusScope('${escH(s.id)}','')">🏫 ${escH(s.name)}</button>`).join('')}
    </div>`;

    let classGrid = '';
    if (activeSch && (activeSch.classes || []).length) {
      classGrid = `<div style="margin-top:8px;padding-top:8px;border-top:1px dashed var(--border)">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
          <span class="muted" style="font-size:11px;font-weight:800">تفکیک کلاس‌های ${escH(activeSch.name)}:</span>
          <button type="button" class="btn ${!cid ? 'primary' : 'soft'} btn-sm" style="padding:3px 9px;font-size:10.5px;border-radius:999px" onclick="v1341SelectStatusScope('${escH(activeSch.id)}','')">همه کلاس‌ها</button>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
          ${(activeSch.classes || []).map(c => {
            const isSel = cid === c.id;
            return `<button type="button" onclick="v1341SelectStatusScope('${escH(activeSch.id)}','${escH(c.id)}')" style="text-align:right;padding:8px 9px;border-radius:11px;border:${isSel ? '2px solid var(--primary)' : '1px solid var(--border)'};background:${isSel ? 'rgba(234,88,12,.10)' : 'var(--panel)'};cursor:pointer">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:4px">
                <b style="font-size:12px;color:var(--text)">${escH(c.name)}</b>
                ${c.grade ? `<span class="chip" style="font-size:9.5px;padding:1px 5px">${escH(c.grade)}</span>` : ''}
              </div>
              <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;margin-top:4px;font-size:10.5px">
                <span style="color:var(--primary);font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escH(c.subject || 'کلاس')}</span>
                <span class="muted" style="white-space:nowrap">👥 ${toFa((c.students || []).length)} نفر</span>
              </div>
            </button>`;
          }).join('')}
        </div>
      </div>`;
    }

    filterHost.innerHTML = `<div class="card" style="margin-bottom:10px;padding:10px 12px">${schoolPills}${classGrid}</div>`;

    const rows = collectScopeStudents();
    const goodCnt = rows.filter(r => r.statusType === 'good').length;
    const attnCnt = rows.filter(r => r.statusType === 'attn').length;
    const noneCnt = rows.length - goodCnt - attnCnt;

    const elG = document.getElementById('goodCount');
    const elA = document.getElementById('attentionCount');
    const elN = document.getElementById('noneCount');
    if (elG) elG.textContent = toFa(goodCnt);
    if (elA) elA.textContent = toFa(attnCnt);
    if (elN) elN.textContent = toFa(noneCnt);

    const scored = rows.filter(r => r.finalSc !== null);
    const avgScore = scored.length ? (scored.reduce((a, r) => a + r.finalSc, 0) / scored.length).toFixed(2) : '—';
    const totalPres = rows.reduce((a, r) => a + r.presCnt, 0);
    const totalAbs = rows.reduce((a, r) => a + r.absCnt, 0);
    const attRate = (totalPres + totalAbs) > 0 ? Math.round((totalPres / (totalPres + totalAbs)) * 100) + '٪' : '—';

    const summaryBar = `<div class="card" style="margin-bottom:10px;padding:10px 12px;display:grid;grid-template-columns:repeat(3,1fr);gap:8px;text-align:center">
      <div><div class="muted" style="font-size:10.5px">کل دانش‌آموزان</div><b style="font-size:16px;color:var(--primary)">${toFa(rows.length)}</b></div>
      <div><div class="muted" style="font-size:10.5px">میانگین نمره</div><b style="font-size:16px;color:#0284C7">${toFa(avgScore)}</b></div>
      <div><div class="muted" style="font-size:10.5px">نرخ حضور</div><b style="font-size:16px;color:#16A34A">${toFa(attRate)}</b></div>
    </div>`;

    const topScores = [...scored].sort((a, b) => b.finalSc - a.finalSc || b.posCnt - a.posCnt).slice(0, 30);
    const lowThreshold = Number(db?.rules?.lowScoreAttn ?? document.getElementById('ruleLowScoreAttn')?.value ?? 12) || 12;
    const lowScores = [...scored].sort((a, b) => a.finalSc - b.finalSc).filter(r => r.finalSc < lowThreshold || r.cats.includes('academic')).slice(0, 30);
    const mostPos = rows.filter(r => r.posCnt > 0).sort((a, b) => b.posCnt - a.posCnt).slice(0, 30);
    const mostNeg = rows.filter(r => r.negCnt > 0).sort((a, b) => b.negCnt - a.negCnt).slice(0, 30);
    const mostAbs = rows.filter(r => r.absCnt > 0 || r.lateCnt > 0).sort((a, b) => (b.absCnt * 2 + b.lateCnt) - (a.absCnt * 2 + a.lateCnt)).slice(0, 30);
    const medList = rows.filter(r => r.hasMedical);
    const counselList = rows.filter(r => r.hasCounsel);

    const _openDrawers = new Set();
    try {
      listHost.querySelectorAll('details[data-st-drawer][open]').forEach(d => {
        const k = d.getAttribute('data-st-drawer');
        if (k) _openDrawers.add(k);
      });
    } catch (_) {}

    const compDrawer = (typeof window.buildComprehensiveComparisonHTML === 'function')
      ? window.buildComprehensiveComparisonHTML({
          schools: activeSch ? [activeSch] : schools,
          activeSchool: activeSch,
          collapsible: true,
          isOpen: _openDrawers.has('comp'),
          minGroups: 2
        })
      : '';

    listHost.innerHTML = summaryBar
      + renderRankDrawer('🏆', 'نفرات برتر از لحاظ نمره', topScores, r => `نمره ${toFa(r.finalSc)}`, '#16A34A', 'top', _openDrawers.has('top'))
      + renderRankDrawer('⭐', 'بیشترین امتیازهای مثبت', mostPos, r => `${toFa(r.posCnt)} مثبت`, '#0284C7', 'pos', _openDrawers.has('pos'))
      + renderRankDrawer('📉', 'کمترین نمره / نیازمند توجه درسی', lowScores, r => `نمره ${toFa(r.finalSc)}`, '#EA580C', 'low', _openDrawers.has('low'))
      + renderRankDrawer('⚠️', 'بیشترین امتیازهای منفی (انضباطی)', mostNeg, r => `${toFa(r.negCnt)} منفی`, '#DC2626', 'neg', _openDrawers.has('neg'))
      + renderRankDrawer('📅', 'بیشترین غیبت‌ها و تأخیرها', mostAbs, r => `${toFa(r.absCnt)} غیبت${r.lateCnt ? ' · ⏰ ' + toFa(r.lateCnt) + ' تأخیر' + (r.lateMins ? ' (' + toFa(r.lateMins) + ' دقیقه)' : '') : ''}`, '#D97706', 'abs', _openDrawers.has('abs'))
      + renderRankDrawer('🏥', 'موارد بیماری و پزشکی', medList, r => r.medNote ? escH(r.medNote.slice(0, 18)) : 'ثبت‌شده', '#9333EA', 'med', _openDrawers.has('med'))
      + renderRankDrawer('💜', 'مشاوره، خانوادگی و پیگیری ویژه', counselList, () => 'پیگیری ویژه', '#7C3AED', 'counsel', _openDrawers.has('counsel'))
      + compDrawer;
  }

  window.renderStatuses = renderStatusesV1341;
  try { renderStatuses = renderStatusesV1341; } catch (_) {}
})();
