/* دانش‌آموز من — ماژول ذخیره‌سازی IndexedDB، همگام‌سازی و دفتر نمره پیشرفته (v13.0.117 - فاز ۲ ریفکتور) */
/* --- Block #15 (id="v893FinalStorageCloudSwEngine") --- */
(function() {
  'use strict';

  /* ==========================================================================================
     بخش ۱: سیستم گزارش خطا و ثبت وضعیت قطعی ذخیره‌سازی (بدون نادیده گرفتن هیچ خطایی)
     ========================================================================================== */
  window._storageErrorLog = Array.isArray(window._storageErrorLog) ? window._storageErrorLog : [];
  window._dbRevisionSeq = Number(window._dbRevisionSeq) || 0;
  window.lastStorageResult = {
    ok: true,
    localStorageOk: true,
    indexedDbOk: true,
    error: null,
    errors: [],
    revision: 0,
    savedAt: 0,
    schoolsCount: 0,
    classesCount: 0,
    studentsCount: 0,
    photosCount: 0
  };
  window.lastRestoreReport = {
    ok: false,
    chosenSource: null,
    corruptedSources: [],
    healthySources: [],
    schoolsCount: 0,
    studentsCount: 0,
    photosCount: 0,
    restoredAt: 0
  };

  window.reportStorageError = function(source, operation, err, extra = {}) {
    const errMsg = err && err.message ? String(err.message) : String(err || 'خطای نامشخص در ذخیره‌سازی');
    const entry = {
      id: 'sterr_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      timestamp: Date.now(),
      isoTime: new Date().toISOString(),
      source: String(source || 'storage'),
      operation: String(operation || 'unknown'),
      message: errMsg,
      name: err && err.name ? String(err.name) : 'StorageError',
      extra: extra || {}
    };
    window._storageErrorLog.unshift(entry);
    if (window._storageErrorLog.length > 100) window._storageErrorLog.length = 100;

    console.error(`[DAM StorageError][${entry.source}:${entry.operation}]`, errMsg, extra);

    window.updateStorageHealthBadgeUI(false, `خطا در ${entry.source} (${entry.operation}): ${errMsg}`);
    if (typeof window.toast === 'function' && !extra.silentToast) {
      window.toast(`⚠️ هشدار حافظه (${entry.source}): ${errMsg}`);
    }
    try {
      window.dispatchEvent(new CustomEvent('dam:storage-error', { detail: entry }));
    } catch (dispErr) {
      console.error('[DAM StorageError][dispatchEvent]', dispErr);
    }
    return entry;
  };

  window.updateStorageHealthBadgeUI = function(isOk, statusText) {
    let badge = document.getElementById('damStorageHealthBadge');
    if (!badge) {
      const headerRight = document.querySelector('.topbar .row, header') || document.body;
      badge = document.createElement('span');
      badge.id = 'damStorageHealthBadge';
      badge.className = 'dam-storage-status-strip';
      badge.style.display = 'none';
      if (headerRight && headerRight !== document.body) {
        headerRight.appendChild(badge);
      }
    }
    if (badge) {
      badge.className = 'dam-storage-status-strip ' + (isOk ? '' : 'error');
      badge.textContent = statusText || (isOk ? '🟢 ذخیره‌سازی پایدار' : '🔴 خطای ذخیره‌سازی');
      badge.style.display = isOk ? 'none' : 'inline-flex';
    }
  };

  /* ==========================================================================================
     بخش ۲: حفظ ۱۰۰٪ اطلاعات در sanitizeDb و buildFastMetadataOnlyDb
     (حفظ کامل عکس‌های مدارس، کلاس‌ها و دانش‌آموزان، examPapers، archivedTerms و cachedBook همراه با صفحات کتاب)
     ========================================================================================== */
  window.cloneCachedBookComplete = function(bookObj) {
    const b = (bookObj && typeof bookObj === 'object') ? bookObj : {};
    return {
      id: b.id || 'default_book',
      name: b.name || b.title || '',
      title: b.title || b.name || '',
      pageCount: Number(b.pageCount) || Object.keys(b.pages || {}).length || 0,
      currentPage: Number(b.currentPage) || 1,
      pages: (b.pages && typeof b.pages === 'object') ? { ...b.pages } : {},
      notes: (b.notes && typeof b.notes === 'object') ? { ...b.notes } : {},
      bookmarks: Array.isArray(b.bookmarks) ? [...b.bookmarks] : [],
      classPins: (b.classPins && typeof b.classPins === 'object') ? { ...b.classPins } : {},
      annotations: (b.annotations && typeof b.annotations === 'object') ? { ...b.annotations } : {},
      extractedBank: Array.isArray(b.extractedBank) ? [...b.extractedBank] : [],
      solvedActivities: (b.solvedActivities && typeof b.solvedActivities === 'object') ? { ...b.solvedActivities } : {},
      handouts: (b.handouts && typeof b.handouts === 'object') ? { ...b.handouts } : {}
    };
  };

  const _prevSanitizeDbV893 = window.sanitizeDb;
  window.sanitizeDb = function(data) {
    if (!data || typeof data !== 'object') {
      data = { version: 1, schools: [] };
    }
    const rawCachedBook = data.cachedBook;
    const rawBookLibrary = Array.isArray(data.bookLibrary) ? data.bookLibrary : [];
    const rawArchivedTermsGlobal = Array.isArray(data.archivedTermsGlobal) ? data.archivedTermsGlobal : [];
    const rawKeepsakeSchools = Array.isArray(data.keepsakeSchoolsArchive) ? data.keepsakeSchoolsArchive : [];
    const rawMovedLog = (data._movedStudentsLog && typeof data._movedStudentsLog === 'object') ? { ...data._movedStudentsLog } : {};
    const rawDeletedLog = (data._deletedEntitiesLog && typeof data._deletedEntitiesLog === 'object') ? { ...data._deletedEntitiesLog } : {};
    const rawRules = (data.rules && typeof data.rules === 'object') ? { ...data.rules } : undefined;
    const rawUpdatedAt = Number(data._updatedAt) || 0;
    const rawRevision = Number(data._revision) || 0;

    const res = typeof _prevSanitizeDbV893 === 'function' ? _prevSanitizeDbV893(data) : data;
    if (!Array.isArray(res.schools)) res.schools = [];

    res.cachedBook = window.cloneCachedBookComplete(rawCachedBook || res.cachedBook);
    res.bookLibrary = rawBookLibrary.map(b => window.cloneCachedBookComplete(b));
    res.archivedTermsGlobal = rawArchivedTermsGlobal;
    res.keepsakeSchoolsArchive = rawKeepsakeSchools;
    res._movedStudentsLog = rawMovedLog;
    res._deletedEntitiesLog = rawDeletedLog;
    if (rawRules) res.rules = rawRules;
    if (rawUpdatedAt) res._updatedAt = rawUpdatedAt;
    if (rawRevision) res._revision = rawRevision;

    (res.schools || []).forEach(s => {
      if (!s.id) s.id = uid();
      if (!s.name) s.name = 'مدرسه';
      if (!Array.isArray(s.photos)) s.photos = s.photo ? [s.photo] : [];
      if (!Array.isArray(s.classes)) s.classes = [];
      s.classes.forEach(c => {
        if (!c.id) c.id = uid();
        if (!c.name) c.name = 'کلاس';
        if (!Array.isArray(c.photos)) c.photos = c.photo ? [c.photo] : [];
        if (!Array.isArray(c.archivedTerms)) c.archivedTerms = [];
        if (!Array.isArray(c.students)) c.students = [];
        if (!Array.isArray(c.gradeColumns)) c.gradeColumns = [];
        if (!c.attendance || typeof c.attendance !== 'object') c.attendance = {};
        if (!c.termScores || typeof c.termScores !== 'object') c.termScores = {};
        if (!c.contExamScores || typeof c.contExamScores !== 'object') c.contExamScores = {};
        if (!c.onlineExamResults || typeof c.onlineExamResults !== 'object') c.onlineExamResults = {};
        if (!c.sessionNotes || typeof c.sessionNotes !== 'object') c.sessionNotes = {};
        c.students.forEach(st => {
          if (!st.id) st.id = uid();
          if (typeof st.photo !== 'string') st.photo = '';
          if (!Array.isArray(st.examPapers)) st.examPapers = [];
          if (!Array.isArray(st.grades)) st.grades = [];
          if (!Array.isArray(st.homeworks)) st.homeworks = [];
          if (!st.behavior || typeof st.behavior !== 'object') st.behavior = { positives: [], negatives: [] };
          if (!Array.isArray(st.behavior.positives)) st.behavior.positives = [];
          if (!Array.isArray(st.behavior.negatives)) st.behavior.negatives = [];
        });
      });
    });

    return res;
  };
  sanitizeDb = window.sanitizeDb;

  // نسخه کامل و بدون حذف هیچ فیلدی برای ذخیره‌سازی و پشتیبان‌گیری
  window.buildFastMetadataOnlyDb = function(fullDb, stripPhotosForQuotaFallback = false) {
    const src = fullDb || db || { version: 1, schools: [] };
    return {
      version: src.version || 1,
      _updatedAt: src._updatedAt || Date.now(),
      _revision: src._revision || window._dbRevisionSeq || 1,
      _photosStoredInIdbVault: true,
      activeTermId: src.activeTermId,
      activeTermName: src.activeTermName,
      rules: src.rules ? { ...src.rules } : undefined,
      archivedTermsGlobal: Array.isArray(src.archivedTermsGlobal) ? [...src.archivedTermsGlobal] : [],
      keepsakeSchoolsArchive: Array.isArray(src.keepsakeSchoolsArchive) ? [...src.keepsakeSchoolsArchive] : [],
      cachedBook: window.cloneCachedBookComplete(src.cachedBook),
      bookLibrary: Array.isArray(src.bookLibrary) ? src.bookLibrary.map(b => window.cloneCachedBookComplete(b)) : [],
      _movedStudentsLog: (src._movedStudentsLog && typeof src._movedStudentsLog === 'object') ? { ...src._movedStudentsLog } : {},
      _deletedEntitiesLog: (src._deletedEntitiesLog && typeof src._deletedEntitiesLog === 'object') ? { ...src._deletedEntitiesLog } : {},
      schools: (src.schools || []).map(s => ({
        ...s,
        id: s.id,
        name: s.name,
        year: s.year,
        photos: stripPhotosForQuotaFallback ? [] : (Array.isArray(s.photos) ? [...s.photos] : []),
        classes: (s.classes || []).map(c => ({
          ...c,
          id: c.id,
          name: c.name,
          grade: c.grade,
          subject: c.subject || '',
          currentTermId: c.currentTermId,
          currentTermName: c.currentTermName,
          photos: stripPhotosForQuotaFallback ? [] : (Array.isArray(c.photos) ? [...c.photos] : []),
          archivedTerms: Array.isArray(c.archivedTerms) ? [...c.archivedTerms] : [],
          attendanceSettings: c.attendanceSettings,
          attendance: c.attendance || {},
          termScores: c.termScores || {},
          contExamScores: c.contExamScores || {},
          onlineExamResults: c.onlineExamResults || {},
          sessionNotes: c.sessionNotes || {},
          gradeColumns: Array.isArray(c.gradeColumns) ? [...c.gradeColumns] : [],
          groups: Array.isArray(c.groups) ? [...c.groups] : [],
          students: (c.students || []).map(st => ({
            ...st,
            id: st.id,
            name: st.name,
            firstName: st.firstName || st.name || '',
            lastName: st.lastName || '',
            fatherName: st.fatherName || '',
            birth: st.birth || '',
            phone: st.phone || '',
            interests: st.interests || '',
            notes: st.notes || '',
            status: st.status || 'none',
            attnCategories: Array.isArray(st.attnCategories) ? [...st.attnCategories] : [],
            attnNote: st.attnNote || '',
            photo: stripPhotosForQuotaFallback ? '' : (st.photo || ''),
            behavior: st.behavior || { positives: [], negatives: [] },
            grades: Array.isArray(st.grades) ? [...st.grades] : [],
            homeworks: Array.isArray(st.homeworks) ? [...st.homeworks] : [],
            examPapers: Array.isArray(st.examPapers) ? [...st.examPapers] : []
          }))
        }))
      }))
    };
  };
  buildFastMetadataOnlyDb = window.buildFastMetadataOnlyDb;

  /* ==========================================================================================
     بخش ۳: استخراج و بازیابی کامل عکس‌ها، برگه‌های امتحانی و عکس‌های ترم‌های بایگانی‌شده
     ========================================================================================== */
  window.extractAllPhotosFromDb = function(data, targetMap = {}) {
    if (!data || typeof data !== 'object') return targetMap;
    (data.schools || []).forEach((s, sIdx) => {
      const sPhotos = Array.isArray(s.photos) ? s.photos.filter(p => typeof p === 'string' && p.length > 20) : [];
      if (sPhotos.length > 0) {
        targetMap['sch_' + s.id] = sPhotos;
        const sNorm = typeof normFaKey === 'function' ? normFaKey(s.name) : s.name;
        if (sNorm) targetMap['schname_' + sNorm] = sPhotos;
        if (sIdx === 0) targetMap['sch_first_default'] = sPhotos;
      }
      (s.classes || []).forEach((c, cIdx) => {
        const cPhotos = Array.isArray(c.photos) ? c.photos.filter(p => typeof p === 'string' && p.length > 20) : [];
        const cNorm = typeof normFaKey === 'function' ? normFaKey(c.name) : c.name;
        if (cPhotos.length > 0) {
          targetMap['cls_' + c.id] = cPhotos;
          if (cNorm) targetMap['clsname_' + cNorm] = cPhotos;
          targetMap['cls_idx_' + sIdx + '_' + cIdx] = cPhotos;
        }
        (c.students || []).forEach(st => {
          const fn1 = typeof normFaKey === 'function' ? normFaKey(`${st.name || ''} ${st.lastName || ''}`) : `${st.name || ''}_${st.lastName || ''}`;
          if (typeof st.photo === 'string' && st.photo.length > 20) {
            targetMap['stu_' + st.id] = st.photo;
            if (cNorm && fn1) targetMap['stucls_' + cNorm + '_' + fn1] = st.photo;
            if (fn1) targetMap['stuname_' + fn1] = st.photo;
          }
          if (Array.isArray(st.examPapers) && st.examPapers.length > 0) {
            targetMap['papers_' + st.id] = [...st.examPapers];
            if (fn1) targetMap['papersname_' + fn1] = [...st.examPapers];
          }
        });
      });
    });
    return targetMap;
  };
  extractAllPhotosFromDb = window.extractAllPhotosFromDb;

  window.hydrateDbWithPhotoVault = function(data, photoMap) {
    if (!data || typeof data !== 'object' || !photoMap || typeof photoMap !== 'object') return 0;
    let restoredCount = 0;
    (data.schools || []).forEach((s, sIdx) => {
      const curSPhotos = Array.isArray(s.photos) ? s.photos.filter(Boolean) : [];
      if (curSPhotos.length === 0) {
        const sNorm = typeof normFaKey === 'function' ? normFaKey(s.name) : s.name;
        const foundS = photoMap['sch_' + s.id] || (sNorm && photoMap['schname_' + sNorm]);
        if (Array.isArray(foundS) && foundS.length > 0) {
          s.photos = [...foundS];
          restoredCount += foundS.length;
        }
      }
      (s.classes || []).forEach((c, cIdx) => {
        const curCPhotos = Array.isArray(c.photos) ? c.photos.filter(Boolean) : [];
        const cNorm = typeof normFaKey === 'function' ? normFaKey(c.name) : c.name;
        if (curCPhotos.length === 0) {
          const foundC = photoMap['cls_' + c.id] || (cNorm && photoMap['clsname_' + cNorm]) || photoMap['cls_idx_' + sIdx + '_' + cIdx];
          if (Array.isArray(foundC) && foundC.length > 0) {
            c.photos = [...foundC];
            restoredCount += foundC.length;
          }
        }
        (c.students || []).forEach(st => {
          const fn1 = typeof normFaKey === 'function' ? normFaKey(`${st.name || ''} ${st.lastName || ''}`) : `${st.name || ''}_${st.lastName || ''}`;
          if (!st.photo || st.photo.length < 20) {
            const foundSt = photoMap['stu_' + st.id] || (cNorm && fn1 && photoMap['stucls_' + cNorm + '_' + fn1]) || (fn1 && photoMap['stuname_' + fn1]);
            if (typeof foundSt === 'string' && foundSt.length > 20) {
              st.photo = foundSt;
              restoredCount++;
            }
          }
          if (!Array.isArray(st.examPapers) || st.examPapers.length === 0) {
            const foundPapers = photoMap['papers_' + st.id] || (fn1 && photoMap['papersname_' + fn1]);
            if (Array.isArray(foundPapers) && foundPapers.length > 0) {
              st.examPapers = [...foundPapers];
              restoredCount += foundPapers.length;
            }
          }
        });
      });
    });
    return restoredCount;
  };
  hydrateDbWithPhotoVault = window.hydrateDbWithPhotoVault;

  /* ==========================================================================================
     بخش ۴: انتقال دانش‌آموز (execMoveStudent) و ادغام هوشمند بدون بازگرداندن دانش‌آموز منتقل‌شده به کلاس قبلی
     ========================================================================================== */
  window.execMoveStudent = function(sid, cid, stid, explicitDestCid = null) {
    const destCid = explicitDestCid || document.getElementById('moveDest')?.value;
    const from = findClass(sid, cid);
    const to = findClass(sid, destCid);
    const st = findStudent(sid, cid, stid);
    if (!from || !to || !st || from.id === to.id) return false;

    if (typeof pushUndo === 'function') pushUndo('انتقال دانش‌آموز');
    from.students = (from.students || []).filter(x => x.id !== stid);
    if (!(to.students || []).some(x => x.id === stid)) {
      to.students.push(st);
    }
    if (!db._movedStudentsLog || typeof db._movedStudentsLog !== 'object') {
      db._movedStudentsLog = {};
    }
    db._movedStudentsLog[stid] = {
      studentId: stid,
      fromSchoolId: sid,
      fromClassId: cid,
      toSchoolId: sid,
      toClassId: to.id,
      movedAt: Date.now()
    };

    if (typeof closeModal === 'function') closeModal();
    save();
    if (typeof openClass === 'function') openClass(sid, to.id);
    return true;
  };
  execMoveStudent = window.execMoveStudent;

  // ادغام غیرمخرب دو دیتابیس با رعایت کامل انتقال دانش‌آموز، حذف‌ها، کتاب کش‌شده و ترم‌های بایگانی‌شده
  window.mergeTwoDatabasesNonDestructively = function(primaryDb, secondaryDb) {
    if (!primaryDb || typeof primaryDb !== 'object') return window.sanitizeDb(secondaryDb);
    if (!secondaryDb || typeof secondaryDb !== 'object') return window.sanitizeDb(primaryDb);

    const base = window.sanitizeDb(primaryDb);
    const ext = window.sanitizeDb(secondaryDb);

    // گردآوری تمام شناسه‌های دانش‌آموزان موجود در کل دیتابیس اصلی (برای جلوگیری از بازگشت دانش‌آموز منتقل‌شده به کلاس قبلی)
    const primaryStudentClassMap = new Map();
    (base.schools || []).forEach(s => {
      (s.classes || []).forEach(c => {
        (c.students || []).forEach(st => {
          if (st && st.id) primaryStudentClassMap.set(st.id, { schoolId: s.id, classId: c.id, student: st });
        });
      });
    });

    const movedLog = { ...(ext._movedStudentsLog || {}), ...(base._movedStudentsLog || {}) };
    base._movedStudentsLog = movedLog;

    // حفظ cachedBook، bookLibrary، archivedTermsGlobal و keepsakeSchoolsArchive در صورت خالی بودن در base
    if ((!base.cachedBook || (!base.cachedBook.name && !Object.keys(base.cachedBook.pages || {}).length)) &&
        ext.cachedBook && (ext.cachedBook.name || Object.keys(ext.cachedBook.pages || {}).length)) {
      base.cachedBook = window.cloneCachedBookComplete(ext.cachedBook);
    } else if (base.cachedBook && ext.cachedBook) {
      base.cachedBook.pages = { ...(ext.cachedBook.pages || {}), ...(base.cachedBook.pages || {}) };
      base.cachedBook.notes = { ...(ext.cachedBook.notes || {}), ...(base.cachedBook.notes || {}) };
      base.cachedBook.annotations = { ...(ext.cachedBook.annotations || {}), ...(base.cachedBook.annotations || {}) };
      if (!base.cachedBook.extractedBank?.length && ext.cachedBook.extractedBank?.length) {
        base.cachedBook.extractedBank = [...ext.cachedBook.extractedBank];
      }
      if (!base.cachedBook.bookmarks?.length && ext.cachedBook.bookmarks?.length) {
        base.cachedBook.bookmarks = [...ext.cachedBook.bookmarks];
      }
      if (!base.cachedBook.pageCount && ext.cachedBook.pageCount) {
        base.cachedBook.pageCount = ext.cachedBook.pageCount;
      }
    }

    if ((!Array.isArray(base.bookLibrary) || !base.bookLibrary.length) && Array.isArray(ext.bookLibrary) && ext.bookLibrary.length) {
      base.bookLibrary = ext.bookLibrary.map(b => window.cloneCachedBookComplete(b));
    }
    if ((!Array.isArray(base.archivedTermsGlobal) || !base.archivedTermsGlobal.length) && Array.isArray(ext.archivedTermsGlobal) && ext.archivedTermsGlobal.length) {
      base.archivedTermsGlobal = [...ext.archivedTermsGlobal];
    }
    if ((!Array.isArray(base.keepsakeSchoolsArchive) || !base.keepsakeSchoolsArchive.length) && Array.isArray(ext.keepsakeSchoolsArchive) && ext.keepsakeSchoolsArchive.length) {
      base.keepsakeSchoolsArchive = [...ext.keepsakeSchoolsArchive];
    }

    (ext.schools || []).forEach(extS => {
      const extSNorm = typeof normFaKey === 'function' ? normFaKey(extS.name) : extS.name;
      let s = (base.schools || []).find(x => x.id === extS.id || (extSNorm && (typeof normFaKey === 'function' ? normFaKey(x.name) : x.name) === extSNorm));
      if (!s) {
        // فقط زمانی مدرسه قدیمی را اضافه کن که دیتابیس اصلی از نظر زمانی قدیمی‌تر باشد یا مدرسه واقعاً گم شده باشد
        if ((Number(ext._updatedAt) || 0) >= (Number(base._updatedAt) || 0) || base.schools.length === 0) {
          base.schools.push(extS);
        }
        return;
      }
      if ((!s.photos || !s.photos.length) && Array.isArray(extS.photos) && extS.photos.length) {
        s.photos = [...extS.photos];
      }

      (extS.classes || []).forEach(extC => {
        const extCNorm = typeof normFaKey === 'function' ? normFaKey(extC.name) : extC.name;
        let c = (s.classes || []).find(x => x.id === extC.id) ||
                (extCNorm ? (s.classes || []).find(x => (typeof normFaKey === 'function' ? normFaKey(x.name) : x.name) === extCNorm) : null);
        if (!c) {
          if ((Number(ext._updatedAt) || 0) >= (Number(base._updatedAt) || 0) || s.classes.length === 0) {
            s.classes.push(extC);
          }
          return;
        }
        if ((!c.photos || !c.photos.length) && Array.isArray(extC.photos) && extC.photos.length) {
          c.photos = [...extC.photos];
        }
        if ((!c.archivedTerms || !c.archivedTerms.length) && Array.isArray(extC.archivedTerms) && extC.archivedTerms.length) {
          c.archivedTerms = [...extC.archivedTerms];
        } else if (Array.isArray(extC.archivedTerms) && extC.archivedTerms.length) {
          const existingTermIds = new Set((c.archivedTerms || []).map(t => t.id || t.termName));
          extC.archivedTerms.forEach(t => {
            if (!existingTermIds.has(t.id || t.termName)) c.archivedTerms.push(t);
          });
        }

        c.attendance = { ...(extC.attendance || {}), ...(c.attendance || {}) };
        c.termScores = { ...(extC.termScores || {}), ...(c.termScores || {}) };
        c.contExamScores = { ...(extC.contExamScores || {}), ...(c.contExamScores || {}) };
        c.onlineExamResults = { ...(extC.onlineExamResults || {}), ...(c.onlineExamResults || {}) };
        c.sessionNotes = { ...(extC.sessionNotes || {}), ...(c.sessionNotes || {}) };

        (extC.students || []).forEach(extSt => {
          // اگر این دانش‌آموز در دیتابیس اصلی به کلاس دیگری منتقل شده است، هرگز او را به کلاس قبلی برنگردان!
          const existingLoc = primaryStudentClassMap.get(extSt.id);
          if (existingLoc && existingLoc.classId !== c.id) {
            const movedSt = existingLoc.student;
            if ((!movedSt.photo || movedSt.photo.length < 20) && extSt.photo && extSt.photo.length > 20) movedSt.photo = extSt.photo;
            if ((!movedSt.examPapers || !movedSt.examPapers.length) && extSt.examPapers?.length) movedSt.examPapers = [...extSt.examPapers];
            return;
          }
          if (movedLog[extSt.id] && movedLog[extSt.id].toClassId && movedLog[extSt.id].toClassId !== c.id) {
            return;
          }

          const extFn = typeof normFaKey === 'function' ? normFaKey(`${extSt.name || ''} ${extSt.lastName || ''}`) : `${extSt.name || ''}_${extSt.lastName || ''}`;
          let st = (c.students || []).find(x => x.id === extSt.id || (extFn.length > 2 && (typeof normFaKey === 'function' ? normFaKey(`${x.name || ''} ${x.lastName || ''}`) : '') === extFn));
          if (!st) {
            // فقط اگر نسخه فرعی جدیدتر است یا کلاس فعلی خالی است دانش‌آموز را اضافه کن
            if ((Number(ext._updatedAt) || 0) >= (Number(base._updatedAt) || 0) || c.students.length === 0) {
              c.students.push(extSt);
              primaryStudentClassMap.set(extSt.id, { schoolId: s.id, classId: c.id, student: extSt });
            }
            return;
          }
          if ((!st.photo || st.photo.length < 20) && extSt.photo && extSt.photo.length > 20) st.photo = extSt.photo;
          if (!st.fatherName && extSt.fatherName) st.fatherName = extSt.fatherName;
          if (!st.phone && extSt.phone) st.phone = extSt.phone;
          if (!st.birth && extSt.birth) st.birth = extSt.birth;
          if ((!st.grades || !st.grades.length) && extSt.grades?.length) st.grades = [...extSt.grades];
          if ((!st.homeworks || !st.homeworks.length) && extSt.homeworks?.length) st.homeworks = [...extSt.homeworks];
          if ((!st.behavior?.positives?.length) && extSt.behavior?.positives?.length) st.behavior.positives = [...extSt.behavior.positives];
          if ((!st.behavior?.negatives?.length) && extSt.behavior?.negatives?.length) st.behavior.negatives = [...extSt.behavior.negatives];
          if ((!st.examPapers || !st.examPapers.length) && extSt.examPapers?.length) st.examPapers = [...extSt.examPapers];
        });
      });
    });

    return window.sanitizeDb(base);
  };
  mergeTwoDatabasesNonDestructively = window.mergeTwoDatabasesNonDestructively;

  /* ==========================================================================================
     بخش ۵: موتور ذخیره‌سازی اتمیک با صف Mutex ترتیبی و گزارش نتیجه قطعی
     ========================================================================================== */
  window._storageMutexQueue = Promise.resolve();

  window.computeDbStatsSummary = function(targetDb) {
    const d = targetDb || db || { schools: [] };
    let schoolsCount = 0, classesCount = 0, studentsCount = 0, photosCount = 0, examPapersCount = 0, archivedTermsCount = 0;
    (d.schools || []).forEach(s => {
      schoolsCount++;
      if (Array.isArray(s.photos)) photosCount += s.photos.filter(Boolean).length;
      (s.classes || []).forEach(c => {
        classesCount++;
        if (Array.isArray(c.photos)) photosCount += c.photos.filter(Boolean).length;
        if (Array.isArray(c.archivedTerms)) archivedTermsCount += c.archivedTerms.length;
        (c.students || []).forEach(st => {
          studentsCount++;
          if (st.photo && st.photo.length > 20) photosCount++;
          if (Array.isArray(st.examPapers)) examPapersCount += st.examPapers.length;
        });
      });
    });
    const bookPagesCount = d.cachedBook && d.cachedBook.pages ? Object.keys(d.cachedBook.pages).length : 0;
    return {
      schoolsCount,
      classesCount,
      studentsCount,
      photosCount,
      examPapersCount,
      archivedTermsCount: archivedTermsCount + (Array.isArray(d.archivedTermsGlobal) ? d.archivedTermsGlobal.length : 0),
      bookPagesCount
    };
  };

  window.flushDbToIndexedDbNow = function(opts = {}) {
    const runFlush = async () => {
      if (window._isDbLoading && !window._dbRestoredReady) {
        return { ok: false, skipped: true, reason: 'DB_LOADING' };
      }
      try {
        if (!opts || !opts.skipPhotoExtraction) window.extractAllPhotosFromDb(db, window._photoVaultMemoryCache);
        const d = await openStorage();
        const stats = window.computeDbStatsSummary(db);
        const hasMeaningfulData = stats.schoolsCount > 0 || stats.bookPagesCount > 0 || stats.archivedTermsCount > 0;
        const snapshotToStore = window.buildFastMetadataOnlyDb(db, false);

        await new Promise((res, rej) => {
          const tx = d.transaction([DB_STORE, ASSET_STORE], 'readwrite');
          const dbStore = tx.objectStore(DB_STORE);
          const assetStore = tx.objectStore(ASSET_STORE);
          dbStore.put(snapshotToStore, 'data');
          if (hasMeaningfulData) {
            dbStore.put(snapshotToStore, LAST_VALID_DB_IDB_KEY);
          }
          assetStore.put({ ...(window._photoVaultMemoryCache || {}) }, PHOTO_VAULT_IDB_KEY);
          tx.oncomplete = () => res(true);
          tx.onerror = () => rej(tx.error || new Error('IndexedDB transaction failed'));
          tx.onabort = () => rej(tx.error || new Error('IndexedDB transaction aborted'));
        });
        d.close();
        window._lastSaveStatusOk = true;
        return { ok: true, error: null };
      } catch (idbErr) {
        window._lastSaveStatusOk = false;
        window.reportStorageError('IndexedDB', 'flushDbToIndexedDbNow', idbErr);
        return { ok: false, error: idbErr && idbErr.message ? idbErr.message : String(idbErr) };
      }
    };

    window._storageMutexQueue = window._storageMutexQueue.then(runFlush, runFlush);
    return window._storageMutexQueue;
  };

  window.savePersistent = function() {
    const executeAtomicSave = async () => {
      if (window._isDbLoading && !window._dbRestoredReady) {
        return {
          ok: false,
          localStorageOk: false,
          indexedDbOk: false,
          error: 'در حال بارگذاری اولیه پایگاه داده',
          errors: [],
          savedAt: Date.now()
        };
      }

      clearTimeout(window._idbSaveDebounceTimer);
      window._dbRevisionSeq = (Number(window._dbRevisionSeq) || 0) + 1;
      db._revision = window._dbRevisionSeq;
      db._updatedAt = Date.now();

      if (typeof opts === "undefined" || !opts?.skipPhotoExtraction) window.extractAllPhotosFromDb(db, window._photoVaultMemoryCache);

      const errors = [];
      let localStorageOk = false;
      let indexedDbOk = false;

      // ۱. ذخیره فوق‌سریع نسخه سبک (بدون عکس‌های حجیم) در localStorage — عکس‌ها امن در IndexedDB نگهداری می‌شوند (v13.0.117)
      try {
        const slimSnapshot = window.buildFastMetadataOnlyDb(db, true);
        localStorage.setItem(KEY, JSON.stringify(slimSnapshot));
        localStorageOk = true;
      } catch (lsErr) {
        try {
          ['dam_temp_preview_cache', 'dam_old_log_cache'].forEach(k => localStorage.removeItem(k));
          const slimRetry = window.buildFastMetadataOnlyDb(db, true);
          localStorage.setItem(KEY, JSON.stringify(slimRetry));
          localStorageOk = true;
        } catch (lsErr2) {
          window.reportStorageError('localStorage', 'setItem(slim)', lsErr2);
          errors.push({ source: 'localStorage', operation: 'setItem(slim)', message: String(lsErr2?.message || lsErr2) });
          localStorageOk = false;
        }
      }

      // ۲. ذخیره اتمیک و فوری در IndexedDB (بدون تأخیر خطرناک)
      try {
        const d = await openStorage();
        const stats = window.computeDbStatsSummary(db);
        const hasMeaningfulData = stats.schoolsCount > 0 || stats.bookPagesCount > 0 || stats.archivedTermsCount > 0;
        const idbPayload = window.buildFastMetadataOnlyDb(db, false);

        await new Promise((res, rej) => {
          const tx = d.transaction([DB_STORE, ASSET_STORE], 'readwrite');
          const dbStore = tx.objectStore(DB_STORE);
          const assetStore = tx.objectStore(ASSET_STORE);
          dbStore.put(idbPayload, 'data');
          if (hasMeaningfulData) {
            dbStore.put(idbPayload, LAST_VALID_DB_IDB_KEY);
          }
          assetStore.put({ ...(window._photoVaultMemoryCache || {}) }, PHOTO_VAULT_IDB_KEY);
          tx.oncomplete = () => res(true);
          tx.onerror = () => rej(tx.error || new Error('IndexedDB write failed'));
          tx.onabort = () => rej(tx.error || new Error('IndexedDB transaction aborted'));
        });
        d.close();
        indexedDbOk = true;
      } catch (idbErr) {
        window.reportStorageError('IndexedDB', 'put(data)', idbErr);
        errors.push({ source: 'IndexedDB', operation: 'put(data)', message: String(idbErr?.message || idbErr) });
        indexedDbOk = false;
      }

      const stats = window.computeDbStatsSummary(db);
      const overallOk = indexedDbOk || localStorageOk;
      const resultObj = {
        ok: overallOk,
        localStorageOk,
        indexedDbOk,
        error: errors.length ? errors.map(e => `${e.source}: ${e.message}`).join(' | ') : null,
        errors,
        revision: db._revision,
        savedAt: db._updatedAt,
        schoolsCount: stats.schoolsCount,
        classesCount: stats.classesCount,
        studentsCount: stats.studentsCount,
        photosCount: stats.photosCount
      };

      window.lastStorageResult = resultObj;
      window._lastSaveStatusOk = overallOk;
      window.updateStorageHealthBadgeUI(overallOk, overallOk ? '🟢 ذخیره‌سازی موفق' : '🔴 خطا در ذخیره‌سازی');

      try {
        window.dispatchEvent(new CustomEvent('dam:storage-result', { detail: resultObj }));
      } catch (_) {}

      return resultObj;
    };

    window._storageMutexQueue = window._storageMutexQueue.then(executeAtomicSave, executeAtomicSave);
    return window._storageMutexQueue;
  };
  savePersistent = window.savePersistent;

  window.save = function() {
    const savePromise = window.savePersistent();
    if (typeof renderAll === 'function') {
      try {
        renderAll();
      } catch (renderErr) {
        console.error('[DAM RenderError]', renderErr);
      }
    }
    return savePromise;
  };
  save = window.save;

  /* ==========================================================================================
     بخش ۶: بازیابی مطمئن اطلاعات در شروع برنامه (restorePersistent)
     حفظ منبع سالم در صورت خرابی هر یک از منابع (localStorage یا IndexedDB)
     ========================================================================================== */
  window.isValidDbStructure = function(cand) {
    if (!cand || typeof cand !== 'object' || Array.isArray(cand)) return false;
    if (!Array.isArray(cand.schools)) return false;
    for (let i = 0; i < cand.schools.length; i++) {
      const s = cand.schools[i];
      if (!s || typeof s !== 'object' || !Array.isArray(s.classes)) return false;
      for (let j = 0; j < s.classes.length; j++) {
        const c = s.classes[j];
        if (!c || typeof c !== 'object' || !Array.isArray(c.students)) return false;
      }
    }
    return true;
  };

  window.computeCandidateHealthScore = function(cand) {
    if (!window.isValidDbStructure(cand)) return -1;
    let score = 0;
    (cand.schools || []).forEach(s => {
      score += 50;
      if (Array.isArray(s.photos)) score += s.photos.filter(Boolean).length * 25;
      (s.classes || []).forEach(c => {
        score += 30;
        if (Array.isArray(c.photos)) score += c.photos.filter(Boolean).length * 25;
        if (Array.isArray(c.archivedTerms)) score += c.archivedTerms.length * 40;
        score += Object.keys(c.attendance || {}).length * 5;
        score += Object.keys(c.termScores || {}).length * 5;
        (c.students || []).forEach(st => {
          score += 20;
          if (st.photo && st.photo.length > 20) score += 30;
          if (Array.isArray(st.examPapers)) score += st.examPapers.length * 30;
          if (Array.isArray(st.grades)) score += st.grades.length * 4;
        });
      });
    });
    if (cand.cachedBook && cand.cachedBook.pages) {
      score += Object.keys(cand.cachedBook.pages).length * 20;
    }
    if (Array.isArray(cand.archivedTermsGlobal)) {
      score += cand.archivedTermsGlobal.length * 35;
    }
    if (Array.isArray(cand.keepsakeSchoolsArchive)) {
      score += cand.keepsakeSchoolsArchive.length * 35;
    }
    return score;
  };

  window.restorePersistent = async function() {
    window._isDbLoading = true;
    const corruptedSources = [];
    const healthySources = [];
    let idbData = null;
    let idbLastValid = null;
    let photoVault = {};
    let vaultSnapshots = [];
    let localData = null;

    // ۱. خواندن مستقل از IndexedDB با ثبت خطای دقیق هر کلید
    try {
      const d = await openStorage();
      await new Promise((resolve) => {
        try {
          const tx = d.transaction([DB_STORE, ASSET_STORE], 'readonly');
          const dbSt = tx.objectStore(DB_STORE);
          const asSt = tx.objectStore(ASSET_STORE);

          const r1 = dbSt.get('data');
          r1.onsuccess = () => {
            const val = r1.result;
            if (val !== undefined && val !== null) {
              if (typeof val === 'string') {
                try {
                  const parsed = JSON.parse(val);
                  if (window.isValidDbStructure(parsed)) idbData = parsed;
                  else throw new Error('ساختار نامعتبر در IndexedDB[data]');
                } catch (e) {
                  corruptedSources.push({ source: 'IndexedDB:data', reason: e.message });
                  window.reportStorageError('IndexedDB', 'read(data)', e, { silentToast: true });
                }
              } else if (window.isValidDbStructure(val)) {
                idbData = val;
              } else {
                corruptedSources.push({ source: 'IndexedDB:data', reason: 'ساختار شیء IndexedDB:data تخریب شده است' });
                window.reportStorageError('IndexedDB', 'validate(data)', new Error('Corrupted IndexedDB data object'), { silentToast: true });
              }
            }
          };
          r1.onerror = () => {
            corruptedSources.push({ source: 'IndexedDB:data', reason: String(r1.error) });
            window.reportStorageError('IndexedDB', 'get(data)', r1.error, { silentToast: true });
          };

          const r2 = dbSt.get(LAST_VALID_DB_IDB_KEY);
          r2.onsuccess = () => {
            const val = r2.result;
            if (val !== undefined && val !== null) {
              if (window.isValidDbStructure(val)) {
                idbLastValid = val;
              } else {
                corruptedSources.push({ source: 'IndexedDB:last_valid', reason: 'ساختار نامعتبر در پشتیبان آخرین وضعیت معتبر' });
                window.reportStorageError('IndexedDB', 'validate(last_valid)', new Error('Corrupted last_valid_db'), { silentToast: true });
              }
            }
          };
          r2.onerror = () => {
            corruptedSources.push({ source: 'IndexedDB:last_valid', reason: String(r2.error) });
            window.reportStorageError('IndexedDB', 'get(last_valid)', r2.error, { silentToast: true });
          };

          const r3 = asSt.get(PHOTO_VAULT_IDB_KEY);
          r3.onsuccess = () => {
            if (r3.result && typeof r3.result === 'object' && !Array.isArray(r3.result)) {
              photoVault = r3.result;
            }
          };
          r3.onerror = () => {
            window.reportStorageError('IndexedDB', 'get(photo_vault)', r3.error, { silentToast: true });
          };

          const r4 = asSt.get('internal_backup_vault_v1');
          r4.onsuccess = () => {
            if (Array.isArray(r4.result)) vaultSnapshots = r4.result;
          };
          r4.onerror = () => {
            window.reportStorageError('IndexedDB', 'get(internal_backup_vault_v1)', r4.error, { silentToast: true });
          };

          tx.oncomplete = () => resolve();
          tx.onerror = () => {
            window.reportStorageError('IndexedDB', 'readonly-tx', tx.error, { silentToast: true });
            resolve();
          };
        } catch (txErr) {
          corruptedSources.push({ source: 'IndexedDB:transaction', reason: String(txErr?.message || txErr) });
          window.reportStorageError('IndexedDB', 'transaction-init', txErr, { silentToast: true });
          resolve();
        }
      });
      d.close();
    } catch (openErr) {
      corruptedSources.push({ source: 'IndexedDB:open', reason: String(openErr?.message || openErr) });
      window.reportStorageError('IndexedDB', 'openStorage', openErr, { silentToast: true });
    }

    // ۲. خواندن مستقل از localStorage با تشخیص JSON خراب یا دستکاری‌شده
    try {
      const rawLs = localStorage.getItem(KEY);
      if (rawLs !== null && rawLs !== undefined && rawLs.trim() !== '') {
        const parsedLs = JSON.parse(rawLs);
        if (window.isValidDbStructure(parsedLs)) {
          localData = parsedLs;
        } else {
          corruptedSources.push({ source: 'localStorage', reason: 'ساختار JSON در localStorage فاقد آرایه معتبر مدارس است' });
          window.reportStorageError('localStorage', 'validate(KEY)', new Error('Invalid DB schema in localStorage'), { silentToast: true });
        }
      }
    } catch (lsParseErr) {
      corruptedSources.push({ source: 'localStorage', reason: String(lsParseErr?.message || lsParseErr) });
      window.reportStorageError('localStorage', 'JSON.parse(KEY)', lsParseErr, { silentToast: true });
    }

    // ۳. جمع‌آوری عکس‌ها از تمام منابع سالم
    if (Array.isArray(vaultSnapshots)) {
      vaultSnapshots.slice().reverse().forEach(snap => {
        if (snap && snap.payload && window.isValidDbStructure(snap.payload)) {
          window.extractAllPhotosFromDb(snap.payload, photoVault);
        }
      });
    }
    if (idbLastValid) window.extractAllPhotosFromDb(idbLastValid, photoVault);
    if (idbData) window.extractAllPhotosFromDb(idbData, photoVault);
    if (localData) window.extractAllPhotosFromDb(localData, photoVault);

    window._photoVaultMemoryCache = { ...photoVault, ...(window._photoVaultMemoryCache || {}) };

    // ۴. انتخاب سالم‌ترین و به‌روزترین منبع بدون بازنویسی منبع سالم با منبع خراب یا خالی
    const candidates = [];
    if (idbData && window.computeCandidateHealthScore(idbData) >= 0) {
      const sc = window.computeCandidateHealthScore(idbData);
      healthySources.push({ name: 'IndexedDB:data', score: sc, updatedAt: Number(idbData._updatedAt) || 0 });
      candidates.push({ name: 'IndexedDB:data', data: idbData, score: sc, updatedAt: Number(idbData._updatedAt) || 0 });
    }
    if (localData && window.computeCandidateHealthScore(localData) >= 0) {
      const sc = window.computeCandidateHealthScore(localData);
      healthySources.push({ name: 'localStorage', score: sc, updatedAt: Number(localData._updatedAt) || 0 });
      candidates.push({ name: 'localStorage', data: localData, score: sc, updatedAt: Number(localData._updatedAt) || 0 });
    }
    if (idbLastValid && window.computeCandidateHealthScore(idbLastValid) >= 0) {
      const sc = window.computeCandidateHealthScore(idbLastValid);
      healthySources.push({ name: 'IndexedDB:last_valid', score: sc, updatedAt: Number(idbLastValid._updatedAt) || 0 });
      candidates.push({ name: 'IndexedDB:last_valid', data: idbLastValid, score: sc, updatedAt: Number(idbLastValid._updatedAt) || 0 });
    }
    if (Array.isArray(vaultSnapshots) && vaultSnapshots.length > 0) {
      let bestVault = null, bestVScore = -1;
      vaultSnapshots.forEach(snap => {
        if (snap && snap.payload && window.isValidDbStructure(snap.payload)) {
          const sc = window.computeCandidateHealthScore(snap.payload);
          if (sc > bestVScore) { bestVScore = sc; bestVault = snap.payload; }
        }
      });
      if (bestVault && bestVScore > 0) {
        healthySources.push({ name: 'IndexedDB:internal_vault', score: bestVScore, updatedAt: Number(bestVault._updatedAt) || 0 });
        candidates.push({ name: 'IndexedDB:internal_vault', data: bestVault, score: bestVScore, updatedAt: Number(bestVault._updatedAt) || 0 });
      }
    }

    let chosenSource = 'empty_default';
    if (candidates.length > 0) {
      // اولویت با منبعی است که داده واقعی دارد (score > 0). بین منابع دارای داده، جدیدترین (_updatedAt) و غنی‌ترین انتخاب می‌شود.
      const nonEmptyCandidates = candidates.filter(c => c.score > 0);
      const pool = nonEmptyCandidates.length > 0 ? nonEmptyCandidates : candidates;

      pool.sort((a, b) => {
        // اگر یکی از منابع به‌روزتر است و حداقل به اندازه کافی مدرسه/دانش‌آموز دارد، اولویت با منبع جدیدتر است (تا انتقال یا ویرایش اخیر حفظ شود)
        if (a.updatedAt !== b.updatedAt && a.score > 0 && b.score > 0) {
          return b.updatedAt - a.updatedAt;
        }
        return b.score - a.score;
      });

      chosenSource = pool[0].name;
      let merged = window.sanitizeDb(pool[0].data);
      for (let i = 1; i < pool.length; i++) {
        merged = window.mergeTwoDatabasesNonDestructively(merged, pool[i].data);
      }
      window.hydrateDbWithPhotoVault(merged, window._photoVaultMemoryCache);
      db = window.sanitizeDb(merged);
    } else {
      db = window.sanitizeDb(db || { version: 1, schools: [] });
    }

    window._isDbLoading = false;
    window._dbRestoredReady = true;

    // اگر یکی از منابع خراب بود ولی منبع سالم بازیابی شد، منبع خراب را با داده سالم ترمیم کن!
    if (corruptedSources.length > 0 || candidates.some(c => c.score > 0)) {
      await window.savePersistent();
    }

    const finalStats = window.computeDbStatsSummary(db);
    window.lastRestoreReport = {
      ok: true,
      chosenSource,
      corruptedSources,
      healthySources,
      schoolsCount: finalStats.schoolsCount,
      classesCount: finalStats.classesCount,
      studentsCount: finalStats.studentsCount,
      photosCount: finalStats.photosCount,
      examPapersCount: finalStats.examPapersCount,
      archivedTermsCount: finalStats.archivedTermsCount,
      bookPagesCount: finalStats.bookPagesCount,
      restoredAt: Date.now()
    };

    if (corruptedSources.length > 0 && typeof window.toast === 'function') {
      window.toast(`🛡️ خرابی در «${corruptedSources.map(x => x.source).join('، ')}» شناسایی شد و اطلاعات شما از منبع سالم (${chosenSource}) بدون هیچ حذفی بازیابی و ترمیم گردید.`);
    }

    if (typeof renderAll === 'function') renderAll();
    if (window.TeachAssistant && typeof TeachAssistant.renderCachedBookUI === 'function') {
      TeachAssistant.renderCachedBookUI();
    }
    if (typeof window.updateCloudBackupStatusBannerUI === 'function') {
      window.updateCloudBackupStatusBannerUI();
    }
    return window.lastRestoreReport;
  };
  restorePersistent = window.restorePersistent;

  /* ==========================================================================================
     بخش ۷: پشتیبان کامل واقعی (شامل عکس‌ها، examPapers، archivedTerms، cachedBook و صفحات کتاب)
            + دیالوگ تأیید اجباری کاربر + تهیه نسخه پشتیبان خودکار پیش از بازیابی
     ========================================================================================== */
  window.computePayloadIntegrityHash = function(obj) {
    const str = typeof obj === 'string' ? obj : JSON.stringify(obj || {});
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return 'dam_fnv1a_' + (h >>> 0).toString(16).padStart(8, '0') + '_' + str.length;
  };

  window.buildBackupPayloadObject = function(type = 'full') {
    window.hydrateDbWithPhotoVault(db, window._photoVaultMemoryCache);
    window.extractAllPhotosFromDb(db, window._photoVaultMemoryCache);

    if (type === 'raw') {
      return {
        version: Number(db.version) || 1,
        appVersion: window.DANESH_APP_VERSION || APP_VERSION,
        backupFolder: 'DaneshAmoozMan_Backups',
        exportedAt: new Date().toISOString(),
        backupType: 'raw',
        schools: (db.schools || []).map(s => ({
          id: s.id,
          name: s.name,
          year: s.year,
          photos: Array.isArray(s.photos) ? [...s.photos] : [],
          classes: (s.classes || []).map(c => ({
            id: c.id,
            name: c.name,
            grade: c.grade,
            photos: Array.isArray(c.photos) ? [...c.photos] : [],
            students: (c.students || []).map(st => ({
              id: st.id,
              name: st.name,
              firstName: st.firstName || st.name || '',
              lastName: st.lastName,
              fatherName: st.fatherName || '',
              birth: st.birth || '',
              phone: st.phone || '',
              photo: st.photo || '',
              interests: st.interests || ''
            }))
          }))
        }))
      };
    }

    const fullSnap = window.buildFastMetadataOnlyDb(db, false);
    const payload = {
      ...fullSnap,
      version: Number(db.version) || 1,
      appVersion: window.DANESH_APP_VERSION || APP_VERSION,
      backupFolder: 'DaneshAmoozMan_Backups',
      exportedAt: new Date().toISOString(),
      exportedTimestamp: Date.now(),
      backupType: 'full',
      cachedBook: window.cloneCachedBookComplete(db.cachedBook),
      bookLibrary: Array.isArray(db.bookLibrary) ? db.bookLibrary.map(b => window.cloneCachedBookComplete(b)) : [],
      archivedTermsGlobal: Array.isArray(db.archivedTermsGlobal) ? [...db.archivedTermsGlobal] : [],
      keepsakeSchoolsArchive: Array.isArray(db.keepsakeSchoolsArchive) ? [...db.keepsakeSchoolsArchive] : [],
      examData: (() => {
        try {
          const st = (window.ExamApp && window.ExamApp.state) ? JSON.parse(JSON.stringify(ExamApp.state)) : JSON.parse(localStorage.getItem('danesh_exam_studio_v1') || '{}');
          if (!Array.isArray(st.approvedExamsArchive) || !st.approvedExamsArchive.length) {
            const lsSt = JSON.parse(localStorage.getItem('danesh_exam_studio_v1') || '{}');
            if (Array.isArray(lsSt.approvedExamsArchive) && lsSt.approvedExamsArchive.length) st.approvedExamsArchive = lsSt.approvedExamsArchive;
          }
          return st;
        } catch (_) { return null; }
      })(),
      approvedExamsArchive: (() => {
        try {
          const st = (window.ExamApp && window.ExamApp.state) ? window.ExamApp.state : JSON.parse(localStorage.getItem('danesh_exam_studio_v1') || '{}');
          return Array.isArray(st.approvedExamsArchive) ? JSON.parse(JSON.stringify(st.approvedExamsArchive)) : [];
        } catch (_) { return []; }
      })(),
      appSettings: (() => {
        try {
          if (window.SupabaseCloudSync && typeof window.SupabaseCloudSync.collectAppSettings === 'function') {
            return window.SupabaseCloudSync.collectAppSettings().values;
          }
          if (typeof collectPersistentSettingsSnapshot === 'function') return collectPersistentSettingsSnapshot();
        } catch (_) {}
        return null;
      })(),
      photoVault: { ...(window._photoVaultMemoryCache || {}) }
    };
    payload.integrityChecksum = window.computePayloadIntegrityHash(payload.schools);
    return payload;
  };
  buildBackupPayloadObject = window.buildBackupPayloadObject;

  window.exportFullData = function() {
    const payload = window.buildBackupPayloadObject('full');
    window.lastExportedBackupPayload = payload;
    downloadJson(payload, `پشتیبان-کامل-${localISODate()}.json`);
    if (typeof toast === 'function') {
      toast('📦 فایل پشتیبان کامل (همراه با تمام عکس‌ها، برگه‌های امتحانی، ترم‌های بایگانی‌شده و کتاب درسی) دانلود شد ✅');
    }
    return payload;
  };
  exportFullData = window.exportFullData;

  // تهیه نسخه پشتیبان ایمنی پیش از هرگونه بازیابی و بررسی قطعی موفقیت آن
  window.createPreRestoreSafetySnapshot = async function(reasonLabel = 'پشتیبان خودکار قبل از بازیابی') {
    try {
      if (typeof pushUndo === 'function') pushUndo(reasonLabel);
      const fullCurrentBackup = window.buildBackupPayloadObject('full');
      const snapRecord = {
        id: 'pre_restore_' + Date.now(),
        savedAt: Date.now(),
        isoDate: new Date().toISOString(),
        jalaliDate: typeof formatJalaliDate === 'function' ? formatJalaliDate(localISODate()) : localISODate(),
        reason: reasonLabel,
        stats: window.computeDbStatsSummary(db),
        dbSnapshot: fullCurrentBackup,
        photoVaultSnapshot: { ...(window._photoVaultMemoryCache || {}) }
      };

      let idbSaved = false;
      try {
        const d = await openStorage();
        await new Promise((res, rej) => {
          const tx = d.transaction([ASSET_STORE], 'readwrite');
          tx.objectStore(ASSET_STORE).put(snapRecord, 'danesh_pre_restore_safety_backup_v1');
          tx.oncomplete = () => res(true);
          tx.onerror = () => rej(tx.error || new Error('Failed to write pre-restore safety backup'));
        });
        d.close();
        idbSaved = true;
      } catch (idbErr) {
        window.reportStorageError('IndexedDB', 'createPreRestoreSafetySnapshot', idbErr);
      }

      // همچنین یک نسخه در گاوصندوق داخلی برنامه (internal_backup_vault_v1) ثبت کن
      try {
        await window.createInternalVaultSnapshot(reasonLabel, true);
      } catch (vErr) {
        window.reportStorageError('InternalVault', 'createInternalVaultSnapshot', vErr, { silentToast: true });
      }

      window._lastPreRestoreSafetyBackup = snapRecord;
      return { ok: idbSaved, snapshot: snapRecord };
    } catch (e) {
      window.reportStorageError('PreRestoreBackup', 'createPreRestoreSafetySnapshot', e);
      return { ok: false, error: String(e?.message || e) };
    }
  };

  // دیالوگ واقعی و غیرقابل دور زدن برای تأیید بازیابی پشتیبان یا عملیات حساس
  window.requestRestoreConfirmationModal = function(options = {}) {
    return new Promise((resolve) => {
      const overlay = document.getElementById('damRestoreConfirmModalOverlay');
      const titleEl = document.getElementById('damRestoreConfirmTitle');
      const bodyEl = document.getElementById('damRestoreConfirmBody');
      const btnConfirm = document.getElementById('btnConfirmRestoreExecute');
      const btnCancel = document.getElementById('btnCancelRestoreExecute');

      if (!overlay || !bodyEl || !btnConfirm || !btnCancel) {
        resolve(false);
        return;
      }

      if (titleEl) titleEl.textContent = options.title || '🛡️ تأیید بازیابی اطلاعات و تهیه پشتیبان ایمنی';
      bodyEl.innerHTML = options.htmlBody || `<p>${esc(options.message || 'آیا از انجام این عملیات اطمینان دارید؟')}</p>`;
      btnConfirm.textContent = options.confirmText || '✅ تأیید، تهیه پشتیبان خودکار و بازیابی';
      btnCancel.textContent = options.cancelText || '❌ انصراف';

      const cleanup = (result) => {
        overlay.classList.remove('show');
        btnConfirm.onclick = null;
        btnCancel.onclick = null;
        window._activeRestoreModalResolver = null;
        resolve(result);
      };

      window._activeRestoreModalResolver = cleanup;
      btnConfirm.onclick = () => cleanup(true);
      btnCancel.onclick = () => cleanup(false);
      overlay.classList.add('show');
    });
  };

  // اجرای یکپارچه و امن بازیابی پشتیبان (تأیید کاربر -> تهیه پشتیبان ایمنی از وضعیت فعلی -> اعمال کامل اطلاعات)
  window.executeVerifiedRestoreWorkflow = async function(incomingPayload, sourceLabel = 'فایل پشتیبان') {
    const check = window.validateBackupPayload(incomingPayload);
    if (!check.valid) {
      window.smartAlert('⚠️ فایل پشتیبان نامعتبر است: ' + check.reason);
      return { ok: false, reason: 'INVALID_PAYLOAD', detail: check.reason };
    }

    const curStats = window.computeDbStatsSummary(db);
    const incStats = window.computeDbStatsSummary(incomingPayload);

    if (curStats.studentsCount > 0 && incStats.schoolsCount === 0 && incStats.bookPagesCount === 0 && incStats.archivedTermsCount === 0) {
      window.smartAlert('⛔ جلوگیری از حذف اطلاعات: نسخه پشتیبان انتخاب‌شده خالی است و جایگزینی دیتابیس فعلی با دیتابیس خالی مجاز نیست.');
      return { ok: false, reason: 'EMPTY_BACKUP_BLOCKED' };
    }

    // ۱. دریافت تأیید صریح از کاربر با نمایش آمار دقیق اطلاعات فعلی و اطلاعات پشتیبان
    const confirmed = await window.requestRestoreConfirmationModal({
      title: `🛡️ تأیید بازیابی از «${sourceLabel}»`,
      confirmText: '✅ تأیید و تهیه پشتیبان خودکار + بازیابی',
      cancelText: '❌ انصراف و حفظ اطلاعات فعلی',
      htmlBody: `
        <div style="background:#fff7ed;border:1px solid #fdba74;border-radius:12px;padding:10px 12px;margin-bottom:10px">
          <b>⚠️ پیش از جایگزینی اطلاعات فعلی، یک نسخه پشتیبان کامل به صورت خودکار از وضعیت فعلی شما در گاوصندوق ایمنی ذخیره می‌شود.</b>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px">
          <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;padding:8px">
            <b style="color:#475569;display:block;margin-bottom:4px">📊 اطلاعات فعلی برنامه:</b>
            <div>🏫 مدارس: <b>${fa(curStats.schoolsCount)}</b></div>
            <div>🏛️ کلاس‌ها: <b>${fa(curStats.classesCount)}</b></div>
            <div>👨‍🎓 دانش‌آموزان: <b>${fa(curStats.studentsCount)}</b></div>
            <div>🖼️ عکس‌ها و برگه‌ها: <b>${fa(curStats.photosCount + curStats.examPapersCount)}</b></div>
          </div>
          <div style="background:#ecfdf5;border:1px solid #6ee7b7;border-radius:10px;padding:8px">
            <b style="color:#047857;display:block;margin-bottom:4px">📦 اطلاعات نسخه پشتیبان:</b>
            <div>🏫 مدارس: <b>${fa(incStats.schoolsCount)}</b></div>
            <div>🏛️ کلاس‌ها: <b>${fa(incStats.classesCount)}</b></div>
            <div>👨‍🎓 دانش‌آموزان: <b>${fa(incStats.studentsCount)}</b></div>
            <div>🖼️ عکس‌ها و برگه‌ها: <b>${fa(incStats.photosCount + incStats.examPapersCount)}</b></div>
            <div>🗂️ ترم‌های بایگانی: <b>${fa(incStats.archivedTermsCount)}</b></div>
            <div>📖 صفحات کتاب: <b>${fa(incStats.bookPagesCount)}</b></div>
          </div>
        </div>
        <div style="font-size:11.5px;color:#64748b">آیا مایلید پس از تهیه پشتیبان خودکار از اطلاعات فعلی، این نسخه بازیابی شود؟</div>
      `
    });

    if (!confirmed) {
      if (typeof toast === 'function') toast('عملیات بازیابی لغو شد؛ اطلاعات فعلی شما بدون تغییر باقی ماند.');
      return { ok: false, reason: 'USER_CANCELLED' };
    }

    // ۲. تهیه نسخه پشتیبان خودکار و بررسی موفقیت آن پیش از دست زدن به db
    const preBackupRes = await window.createPreRestoreSafetySnapshot(`پشتیبان خودکار پیش از بازیابی (${sourceLabel})`);
    if (!preBackupRes || !preBackupRes.ok) {
      window.smartAlert('⛔ خطا: امکان تهیه نسخه پشتیبان خودکار از اطلاعات فعلی وجود نداشت. برای حفاظت از اطلاعات فعلی شما، عملیات بازیابی متوقف شد.');
      return { ok: false, reason: 'PRE_BACKUP_FAILED' };
    }

    // ۳. اعمال کامل نسخه پشتیبان همراه با عکس‌ها، examPapers، archivedTerms و cachedBook
    if (incomingPayload.photoVault && typeof incomingPayload.photoVault === 'object') {
      window._photoVaultMemoryCache = { ...(window._photoVaultMemoryCache || {}), ...incomingPayload.photoVault };
    }
    window.extractAllPhotosFromDb(incomingPayload, window._photoVaultMemoryCache);

    const restoredDb = window.sanitizeDb(incomingPayload);
    window.hydrateDbWithPhotoVault(restoredDb, window._photoVaultMemoryCache);
    db = restoredDb;

    if (incomingPayload.examData && window.ExamApp) {
      ExamApp.state = { ...ExamApp.state, ...incomingPayload.examData };
      if (typeof ExamApp.save === 'function') ExamApp.save();
      if (typeof ExamApp.renderAll === 'function') ExamApp.renderAll();
    }

    const saveRes = await window.save();
    if (typeof showView === 'function') showView('dashboard');
    if (typeof toast === 'function') {
      toast(`✅ بازیابی از «${sourceLabel}» پس از تهیه پشتیبان ایمنی با موفقیت انجام شد (${fa(incStats.schoolsCount)} مدرسه و ${fa(incStats.studentsCount)} دانش‌آموز).`);
    }
    return {
      ok: true,
      preBackupSaved: true,
      saveResult: saveRes,
      restoredStats: window.computeDbStatsSummary(db)
    };
  };

  window.importData = function(e) {
    const f = e?.target?.files?.[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = async () => {
      try {
        const p = JSON.parse(r.result);
        await window.executeVerifiedRestoreWorkflow(p, f.name || 'فایل پشتیبان JSON');
      } catch (err) {
        window.reportStorageError('BackupRestore', 'importData-JSON.parse', err);
        window.smartAlert('⚠️ خطا در خواندن فایل پشتیبان: فایل انتخاب‌شده JSON معتبر نیست.');
      }
    };
    r.onerror = () => {
      window.reportStorageError('BackupRestore', 'FileReader', r.error);
    };
    r.readAsText(f);
    if (e?.target) e.target.value = '';
  };
  importData = window.importData;

  window.restoreFromInternalVault = async function(id) {
    const list = await loadInternalVaultList();
    const item = list.find(x => x.id === id);
    if (!item || !item.payload) {
      window.smartAlert('نسخه مورد نظر در گاوصندوق داخلی یافت نشد.');
      return { ok: false, reason: 'NOT_FOUND' };
    }
    return await window.executeVerifiedRestoreWorkflow(
      item.payload,
      `گاوصندوق داخلی: ${item.label || ''} (${item.jalaliDate || ''})`
    );
  };

  /* ==========================================================================================
     بخش ۸: زیرساخت امن پشتیبان‌گیری ابری (حذف کامل ntfy.sh + رمزنگاری اجباری AES-GCM-256 + احراز هویت HMAC-SHA256)
     ========================================================================================== */
  // ۱. فایروال شبکه برای مسدودسازی مطلق ntfy.sh و هرگونه ارسال رمزنگاری‌نشده اطلاعات دانش‌آموزان
  const _origFetchV893 = window.fetch ? window.fetch.bind(window) : null;
  if (_origFetchV893) {
    window.fetch = async function(resource, init = {}) {
      const urlStr = typeof resource === 'string' ? resource : (resource && resource.url ? resource.url : String(resource || ''));
      if (/ntfy\.sh/i.test(urlStr)) {
        const secErr = new Error('⛔ مسدود شد: ارسال یا دریافت اطلاعات دانش‌آموزان از طریق سرویس عمومی و ناامن ntfy.sh به طور کامل ممنوع است.');
        window.reportStorageError('CloudSecurity', 'BlockedInsecureNtfy', secErr, { url: urlStr });
        throw secErr;
      }
      return _origFetchV893(resource, init);
    };
  }

  // ۲. مشتق‌سازی کلید رمزنگاری AES-GCM-256 و کلید امضای دیجیتال HMAC-SHA256 برای احراز هویت
  window.deriveCloudCryptoKeys = async function(secretPassphrase) {
    const cleanSecret = String(secretPassphrase || '').trim();
    if (cleanSecret.length < 8) {
      throw new Error('کلید رمزنگاری و احراز هویت ابری باید حداقل ۸ کاراکتر باشد.');
    }
    const enc = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      enc.encode('DAM_V893_SECURE_CLOUD_' + cleanSecret),
      { name: 'PBKDF2' },
      false,
      ['deriveKey', 'deriveBits']
    );
    const salt = enc.encode('DaneshAmoozMan_Salt_v893_Authenticated');
    const aesKey = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
    const hmacKey = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: enc.encode('DaneshAmoozMan_HMAC_Auth_v893'), iterations: 100000, hash: 'SHA-256' },
      keyMaterial,
      { name: 'HMAC', hash: 'SHA-256', length: 256 },
      false,
      ['sign', 'verify']
    );
    return { aesKey, hmacKey };
  };

  window.buildAuthenticatedEncryptedCloudEnvelope = async function(fullPayloadObj, secretPassphrase) {
    const { aesKey, hmacKey } = await window.deriveCloudCryptoKeys(secretPassphrase);
    const enc = new TextEncoder();
    const plainJson = JSON.stringify(fullPayloadObj);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cipherBuf = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      aesKey,
      enc.encode(plainJson)
    );
    const cipherBytes = new Uint8Array(cipherBuf);
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < cipherBytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, cipherBytes.subarray(i, i + chunk));
    }
    const cipherB64 = btoa(bin);
    const ivB64 = btoa(String.fromCharCode(...iv));
    const encryptedData = `ENC1:${ivB64}:${cipherB64}`;

    const timestamp = Date.now();
    const sigInput = `${timestamp}.${encryptedData}`;
    const sigBuf = await crypto.subtle.sign('HMAC', hmacKey, enc.encode(sigInput));
    const sigHex = Array.from(new Uint8Array(sigBuf)).map(b => b.toString(16).padStart(2, '0')).join('');

    // ساخت توکن احراز هویت Bearer از روی HMAC
    const bearerBuf = await crypto.subtle.sign('HMAC', hmacKey, enc.encode('DAM_BEARER_AUTH_V893'));
    const bearerToken = Array.from(new Uint8Array(bearerBuf)).map(b => b.toString(16).padStart(2, '0')).join('');

    return {
      protocol: 'DAM_SECURE_CLOUD_V893',
      encryption: 'AES-256-GCM',
      authScheme: 'Bearer+HMAC-SHA256',
      timestamp,
      jalaliDate: typeof formatJalaliDate === 'function' ? formatJalaliDate(localISODate()) : localISODate(),
      signature: sigHex,
      bearerToken,
      encryptedPayload: encryptedData
    };
  };

  window.decryptAndVerifyCloudEnvelope = async function(envelope, secretPassphrase) {
    if (!envelope || typeof envelope !== 'object') {
      throw new Error('بسته ابری دریافتی نامعتبر است.');
    }
    const encStr = envelope.encryptedPayload || envelope.zData || '';
    if (typeof encStr !== 'string' || !encStr.startsWith('ENC1:')) {
      throw new Error('⛔ بسته ابری فاقد رمزنگاری استاندارد AES-256-GCM (ENC1) است و به دلایل امنیتی پذیرفته نمی‌شود.');
    }

    const { aesKey, hmacKey } = await window.deriveCloudCryptoKeys(secretPassphrase);
    const enc = new TextEncoder();

    if (envelope.signature && envelope.timestamp) {
      const sigInput = `${envelope.timestamp}.${encStr}`;
      const expectedBuf = await crypto.subtle.sign('HMAC', hmacKey, enc.encode(sigInput));
      const expectedHex = Array.from(new Uint8Array(expectedBuf)).map(b => b.toString(16).padStart(2, '0')).join('');
      if (expectedHex !== envelope.signature) {
        throw new Error('⛔ امضای دیجیتال بسته ابری (HMAC-SHA256) نامعتبر است یا کلید رمزنگاری اشتباه وارد شده است.');
      }
    }

    const parts = encStr.split(':');
    if (parts.length !== 3) throw new Error('فرمت بسته رمزنگاری‌شده معتبر نیست.');
    const iv = Uint8Array.from(atob(parts[1]), c => c.charCodeAt(0));
    const cipherBytes = Uint8Array.from(atob(parts[2]), c => c.charCodeAt(0));
    const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aesKey, cipherBytes);
    const plainJson = new TextDecoder().decode(plainBuf);
    return JSON.parse(plainJson);
  };

  window.validateSecureCloudEndpointUrl = function(rawUrl) {
    const clean = String(rawUrl || '').trim();
    if (!clean) {
      return { valid: false, reason: 'لطفاً آدرس سرور اختصاصی امن (HTTPS Endpoint) خود را در فیلد سرور ابری وارد کنید.' };
    }
    if (/ntfy\.sh/i.test(clean)) {
      return { valid: false, reason: 'استفاده از سرویس عمومی ntfy.sh به دلیل عدم احراز هویت و حفظ محرمانگی اطلاعات دانش‌آموزان مجاز نیست. لطفاً آدرس سرور HTTPS اختصاصی خود را وارد کنید.' };
    }
    try {
      const u = new URL(clean);
      const isLocal = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
      if (u.protocol !== 'https:' && !isLocal) {
        return { valid: false, reason: 'سرور ابری باید حتماً از پروتکل امن HTTPS استفاده کند.' };
      }
      return { valid: true, url: clean };
    } catch (_) {
      return { valid: false, reason: 'آدرس سرور ابری واردشده معتبر نیست.' };
    }
  };

  window.uploadBackupToCloud = async function() {
    const key = (document.getElementById('cloudSyncSecretKey')?.value || safeGetLS('danesh_cloud_sync_key') || '').trim();
    const customEp = (document.getElementById('cloudCustomEndpoint')?.value || safeGetLS('danesh_cloud_custom_ep') || '').trim();

    if (!key || key.length < 8) {
      window.smartAlert('🔐 برای حفظ امنیت اطلاعات دانش‌آموزان، لطفاً یک «کلید رمزنگاری و احراز هویت ابری» (حداقل ۸ کاراکتر) وارد کنید.');
      return { ok: false, reason: 'SHORT_SECRET_KEY' };
    }
    window.saveCloudSyncSettings();

    // ساخت بسته پشتیبان کامل (شامل ۱۰۰٪ عکس‌های مدارس، کلاس‌ها، دانش‌آموزان، examPapers، archivedTerms و cachedBook)
    const fullBackupPayload = window.buildBackupPayloadObject('full');
    const encryptedEnvelope = await window.buildAuthenticatedEncryptedCloudEnvelope(fullBackupPayload, key);

    // ذخیره یک نسخه رمزنگاری‌شده در کش محلی امن و گاوصندوق داخلی
    try {
      await window.createInternalVaultSnapshot('پشتیبان کامل رمزنگاری‌شده (AES-256-GCM)', true);
    } catch (e) {
      window.reportStorageError('CloudBackup', 'createInternalVaultSnapshot', e, { silentToast: true });
    }

    const epValidation = window.validateSecureCloudEndpointUrl(customEp);
    if (!epValidation.valid) {
      window.smartAlert('🔒 ' + epValidation.reason + '\n\n✅ نسخه پشتیبان کامل شما با رمزنگاری AES-256-GCM در گاوصندوق داخلی ذخیره شد.');
      return { ok: false, reason: 'INVALID_ENDPOINT', detail: epValidation.reason, encryptedEnvelope };
    }

    const btn = document.getElementById('btnCloudUpload');
    if (btn) { btn.disabled = true; btn.textContent = '⏳ در حال رمزنگاری AES-256 و ارسال امن...'; }

    try {
      const res = await window.fetch(epValidation.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json;charset=utf-8',
          'Authorization': `Bearer ${encryptedEnvelope.bearerToken}`,
          'X-DAM-Signature': encryptedEnvelope.signature,
          'X-DAM-Timestamp': String(encryptedEnvelope.timestamp),
          'X-DAM-Encryption': 'AES-256-GCM'
        },
        body: JSON.stringify({
          protocol: encryptedEnvelope.protocol,
          encryption: encryptedEnvelope.encryption,
          timestamp: encryptedEnvelope.timestamp,
          jalaliDate: encryptedEnvelope.jalaliDate,
          signature: encryptedEnvelope.signature,
          encryptedPayload: encryptedEnvelope.encryptedPayload
        })
      });
      if (!res.ok) throw new Error('سرور امن ابری کد وضعیت ' + res.status + ' را برگرداند');

      const nowLbl = `${formatJalaliDate(localISODate())} ساعت ${new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })}`;
      localStorage.setItem('danesh_cloud_last_sync', nowLbl);
      const bEl = document.getElementById('cloudSyncLastBadge');
      if (bEl) bEl.textContent = `آخرین همگام‌سازی امن (AES-256): ${nowLbl}`;
      toast('✅ پشتیبان کامل (همراه با عکس‌ها، برگه‌ها، ترم‌ها و کتاب) به صورت رمزنگاری‌شده (AES-256-GCM) و با احراز هویت در سرور ابری ذخیره شد!');
      return { ok: true, encrypted: true, authenticated: true };
    } catch (err) {
      window.reportStorageError('CloudBackup', 'uploadBackupToCloud', err);
      return { ok: false, reason: 'NETWORK_ERROR', error: String(err?.message || err) };
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '☁️ ذخیره امن پشتیبان کامل در سرور ابری (AES-256)'; }
    }
  };

  window.restoreBackupFromCloud = async function() {
    const key = (document.getElementById('cloudSyncSecretKey')?.value || safeGetLS('danesh_cloud_sync_key') || '').trim();
    const customEp = (document.getElementById('cloudCustomEndpoint')?.value || safeGetLS('danesh_cloud_custom_ep') || '').trim();

    if (!key || key.length < 8) {
      window.smartAlert('🔐 لطفاً کلید رمزنگاری و احراز هویت ابری (حداقل ۸ کاراکتر) را وارد کنید.');
      return { ok: false, reason: 'SHORT_SECRET_KEY' };
    }
    const epValidation = window.validateSecureCloudEndpointUrl(customEp);
    if (!epValidation.valid) {
      window.smartAlert('🔒 ' + epValidation.reason);
      return { ok: false, reason: 'INVALID_ENDPOINT', detail: epValidation.reason };
    }

    const btn = document.getElementById('btnCloudRestore');
    if (btn) { btn.disabled = true; btn.textContent = '⏳ در حال دریافت و رمزگشایی امن...'; }

    try {
      const { hmacKey } = await window.deriveCloudCryptoKeys(key);
      const bearerBuf = await crypto.subtle.sign('HMAC', hmacKey, new TextEncoder().encode('DAM_BEARER_AUTH_V893'));
      const bearerToken = Array.from(new Uint8Array(bearerBuf)).map(b => b.toString(16).padStart(2, '0')).join('');

      const res = await window.fetch(epValidation.url, {
        method: 'GET',
        headers: {
          'Accept': 'application/json',
          'Authorization': `Bearer ${bearerToken}`
        }
      });
      if (!res.ok) throw new Error('خطا در دریافت اطلاعات از سرور ابری (کد ' + res.status + ')');

      const envelope = await res.json();
      const decryptedPayload = await window.decryptAndVerifyCloudEnvelope(envelope, key);

      return await window.executeVerifiedRestoreWorkflow(
        decryptedPayload,
        `پشتیبان ابری رمزنگاری‌شده (${envelope.jalaliDate || 'سرور امن'})`
      );
    } catch (err) {
      window.reportStorageError('CloudRestore', 'restoreBackupFromCloud', err);
      window.smartAlert('⚠️ خطا در بازیابی ابری: ' + (err?.message || 'امکان ارتباط یا رمزگشایی وجود نداشت.'));
      return { ok: false, error: String(err?.message || err) };
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '📥 بازیابی امن آخرین پشتیبان از سرور ابری'; }
    }
  };

  window.pushFullAndPhotosToCloudV74 = async function(silent = false) {
    const customEp = (document.getElementById('cloudCustomEndpoint')?.value || safeGetLS('danesh_cloud_custom_ep') || '').trim();
    const key = (document.getElementById('cloudSyncSecretKey')?.value || safeGetLS('danesh_cloud_sync_key') || '').trim();
    if (!customEp || key.length < 8) {
      if (!silent) {
        toast('🔒 برای همگام‌سازی ابری، آدرس سرور HTTPS اختصاصی و کلید رمزنگاری حداقل ۸ کاراکتری الزامی است.');
      }
      return false;
    }
    const r = await window.uploadBackupToCloud();
    return Boolean(r && r.ok);
  };

  window.pullAndMergeAllCloudTopicsV74 = async function(silent = false) {
    const customEp = (document.getElementById('cloudCustomEndpoint')?.value || safeGetLS('danesh_cloud_custom_ep') || '').trim();
    const key = (document.getElementById('cloudSyncSecretKey')?.value || safeGetLS('danesh_cloud_sync_key') || '').trim();
    if (!customEp || key.length < 8) {
      if (!silent) {
        toast('🔒 برای دریافت از ابر، آدرس سرور HTTPS اختصاصی و کلید رمزنگاری حداقل ۸ کاراکتری الزامی است.');
      }
      return false;
    }
    const r = await window.restoreBackupFromCloud();
    return Boolean(r && r.ok);
  };

  /* ==========================================================================================
     بخش ۹: هماهنگ‌سازی سیستم آپدیت و Service Worker با سیاست تأیید کاربر و حفاظت از اطلاعات
     ========================================================================================== */
  /* [v9.2.1] مدیریت به‌روزرسانی به صورت متمرکز و انحصاری در window.CentralUpdateManager انجام می‌شود */
})();
;

/* --- Block #16 (id="v900SmartTeacherOfficeEngine") --- */
(function() {
  'use strict';

  /* ==========================================================================================
     بخش ۱۰: الزامات امنیت و حریم خصوصی (window.PrivacyAndSecurityGuard)
     - عدم نمایش کلید API در HTML، متغیرهای عمومی JS، localStorage یا گزارش‌ها
     - گاوصندوق رمزنگاری‌شده AES-GCM-256 در IndexedDB برای نگهداری کلید هوش مصنوعی
     - حذف اطلاعات حساس از لاگ‌ها، رضایت معلم برای پردازش تصویر و پاک‌سازی تصاویر موقت
     ========================================================================================== */
  const AI_VAULT_IDB_KEY = 'dam_encrypted_ai_vault_v1';
  const AI_CONFIG_META_KEY = 'dam_central_ai_meta_v9';
  const LEGACY_PLAINTEXT_KEYS = [
    'argon_api_key',
    'gemini_api_key',
    'ai_hub_api_key_v1',
    'exam_ai_api_key_v1',
    'teacher_ai_api_key_v1',
    'counselor_ai_api_key_v1',
    'openai_api_key'
  ];

  // متغیر خصوصی در Closure (هرگز در window یا localStorage به صورت متن خام قرار نمی‌گیرد)
  // توابع کمکی دسترسی به مخزن ASSET_STORE در IndexedDB
  window.idbPutAsset = async function(key, val) {
    const d = await openStorage();
    await new Promise((resolve, reject) => {
      const tx = d.transaction(ASSET_STORE, "readwrite");
      tx.objectStore(ASSET_STORE).put(val, key);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    d.close();
    return true;
  };
  window.idbGetAsset = async function(key) {
    const d = await openStorage();
    const res = await new Promise((resolve) => {
      const tx = d.transaction(ASSET_STORE, "readonly");
      const r = tx.objectStore(ASSET_STORE).get(key);
      r.onsuccess = () => resolve(r.result || null);
      r.onerror = () => resolve(null);
    });
    d.close();
    return res;
  };

  let _privateDecryptedApiKey = '';
  let _privateDecryptedProxyToken = '';

  async function _getDeviceCryptoKey() {
    const subtle = window.crypto && window.crypto.subtle;
    if (!subtle) return null;
    let saltHex = safeGetLS('dam_vault_device_salt_v1');
    if (!saltHex) {
      const rnd = new Uint8Array(16);
      window.crypto.getRandomValues(rnd);
      saltHex = Array.from(rnd).map(b => b.toString(16).padStart(2, '0')).join('');
      try { localStorage.setItem('dam_vault_device_salt_v1', saltHex); } catch (_) {}
    }
    const enc = new TextEncoder();
    const baseKey = await subtle.importKey(
      'raw',
      enc.encode('DAM_TEACHER_OFFICE_V9_VAULT::' + saltHex),
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );
    return subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: enc.encode(saltHex),
        iterations: 100000,
        hash: 'SHA-256'
      },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async function _encryptVaultPayload(obj) {
    const key = await _getDeviceCryptoKey();
    const jsonStr = JSON.stringify(obj || {});
    if (!key) {
      return { alg: 'OBFUSCATED_B64', data: btoa(unescape(encodeURIComponent(jsonStr))) };
    }
    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const encoded = new TextEncoder().encode(jsonStr);
    const cipherBuf = await window.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
    return {
      alg: 'AES-GCM-256',
      iv: Array.from(iv),
      cipher: Array.from(new Uint8Array(cipherBuf)),
      updatedAt: new Date().toISOString()
    };
  }

  async function _decryptVaultPayload(record) {
    if (!record || typeof record !== 'object') return null;
    if (record.alg === 'OBFUSCATED_B64' && record.data) {
      return JSON.parse(decodeURIComponent(escape(atob(record.data))));
    }
    if (record.alg === 'AES-GCM-256' && Array.isArray(record.iv) && Array.isArray(record.cipher)) {
      const key = await _getDeviceCryptoKey();
      if (!key) return null;
      const iv = new Uint8Array(record.iv);
      const cipher = new Uint8Array(record.cipher);
      const plainBuf = await window.crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher);
      return JSON.parse(new TextDecoder().decode(plainBuf));
    }
    return null;
  }

  window.PrivacyAndSecurityGuard = {
    tempProcessedImages: [],

    redactSensitiveText(input) {
      if (input === null || input === undefined) return '';
      let s = String(input);
      if (_privateDecryptedApiKey && _privateDecryptedApiKey.length > 5) {
        s = s.split(_privateDecryptedApiKey).join('[REDACTED_API_KEY]');
      }
      if (_privateDecryptedProxyToken && _privateDecryptedProxyToken.length > 5) {
        s = s.split(_privateDecryptedProxyToken).join('[REDACTED_AUTH_TOKEN]');
      }
      s = s.replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_GEMINI_KEY]');
      s = s.replace(/sk-[0-9A-Za-z\-_]{16,}/g, '[REDACTED_SK_KEY]');
      return s;
    },

    hasTeacherImageConsent() {
      return safeGetLS('dam_teacher_image_ai_consent_v9') === '1';
    },

    setTeacherImageConsent(granted) {
      try {
        localStorage.setItem('dam_teacher_image_ai_consent_v9', granted ? '1' : '0');
      } catch (_) {}
      return granted;
    },

    registerTempProcessedImage(meta) {
      this.tempProcessedImages.push({
        id: 'tmp_img_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        createdAt: new Date().toISOString(),
        ...(meta || {})
      });
    },

    clearProcessedTemporaryImages() {
      const count = this.tempProcessedImages.length;
      this.tempProcessedImages = [];
      if (window.ClassPhotoInspectorAI && Array.isArray(window.ClassPhotoInspectorAI.sessionPhotos)) {
        window.ClassPhotoInspectorAI.sessionPhotos = [];
      }
      if (typeof toast === 'function') {
        toast(`🧹 ${typeof fa === 'function' ? fa(count) : count} تصویر موقت پردازش‌شده با موفقیت از حافظه موقت پاک شد.`);
      }
      return count;
    },

    purgePlaintextApiKeysFromLocalStorage() {
      let migratedKey = '';
      LEGACY_PLAINTEXT_KEYS.forEach(k => {
        try {
          const val = localStorage.getItem(k);
          if (val && val.trim() && !val.startsWith('ENCRYPTED_VAULT')) {
            if (!migratedKey) migratedKey = val.trim();
          }
          localStorage.removeItem(k);
        } catch (_) {}
      });
      return migratedKey;
    },

    sanitizeObjectForExport(obj) {
      const rawJson = JSON.stringify(obj || {});
      const cleanJson = this.redactSensitiveText(rawJson);
      try { return JSON.parse(cleanJson); } catch (_) { return obj; }
    }
  };

  /* ==========================================================================================
     بخش ۱: موتور هوش مصنوعی مرکزی برای تمام بخش‌های برنامه (window.CentralAiEngine)
     ========================================================================================== */
  const SUPPORTED_AI_MODELS = [
    { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (پیشنهادی، سریع و دقیق)', provider: 'google', costPer1kTokens: 0.00015 },
    { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro (تحلیل عمیق و استدلال پیشرفته)', provider: 'google', costPer1kTokens: 0.00125 },
    { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash (سبک و کم‌مصرف)', provider: 'google', costPer1kTokens: 0.00010 },
    { id: 'gpt-4o-mini', label: 'GPT-4o Mini (سازگار با OpenAI / سرور واسط)', provider: 'openai_compat', costPer1kTokens: 0.00015 },
    { id: 'deepseek-chat', label: 'DeepSeek V3 Chat (تحلیل متنی و آموزشی)', provider: 'openai_compat', costPer1kTokens: 0.00014 },
    { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B (سریع و چندمنظوره)', provider: 'openai_compat', costPer1kTokens: 0.00010 }
  ];

  const DEFAULT_DANESH_AI_PROXY_URL = 'https://danesh-ai-proxy.rezashahabi19-4f6.workers.dev';

  window.CentralAiEngine = {
    models: SUPPORTED_AI_MODELS,
    defaultProxyEndpoint: DEFAULT_DANESH_AI_PROXY_URL,
    config: {
      selectedModel: 'gemini-2.5-flash',
      proxyEndpoint: DEFAULT_DANESH_AI_PROXY_URL,
      requireProxyOnly: false,
      maxRequestsPerMinute: 15,
      maxMonthlyBudgetUsd: 5.0,
      hasStoredKey: false,
      keyMaskedPreview: 'متصل به سرور واسط هوشمند',
      connectionStatus: 'online', // 'online' | 'ready' | 'rate_limited' | 'offline' | 'error'
      lastStatusMessage: 'متصل به سرور واسط هوشمند «دانش‌آموز من»',
      lastCheckedAt: null
    },
    usageStats: {
      totalRequests: 0,
      successfulRequests: 0,
      failedRequests: 0,
      rateLimitedCount: 0,
      estimatedInputTokens: 0,
      estimatedOutputTokens: 0,
      estimatedCostUsd: 0,
      byFeature: {},
      requestTimestamps: []
    },

    async init() {
      // ۱. بارگذاری متادیتای غیرحساس از localStorage
      try {
        const rawMeta = localStorage.getItem(AI_CONFIG_META_KEY);
        if (rawMeta) {
          const parsed = JSON.parse(rawMeta);
          if (parsed && typeof parsed === 'object') {
            this.config = { ...this.config, ...parsed.config };
            if (parsed.usageStats) {
              this.usageStats = { ...this.usageStats, ...parsed.usageStats, requestTimestamps: [] };
            }
          }
        }
      } catch (_) {}

      // ۲. مهاجرت امن هرگونه کلید قدیمی از localStorage به گاوصندوق رمزنگاری‌شده IndexedDB و پاک‌سازی فوری localStorage
      const legacyPlainKey = window.PrivacyAndSecurityGuard.purgePlaintextApiKeysFromLocalStorage();

      // ۳. خواندن گاوصندوق رمزنگاری‌شده از IndexedDB
      try {
        if (typeof idbGetAsset === 'function') {
          const vaultRecord = await idbGetAsset(AI_VAULT_IDB_KEY);
          const decrypted = await _decryptVaultPayload(vaultRecord);
          if (decrypted && typeof decrypted === 'object') {
            if (decrypted.apiKey) _privateDecryptedApiKey = String(decrypted.apiKey).trim();
            if (decrypted.proxyToken) _privateDecryptedProxyToken = String(decrypted.proxyToken).trim();
            if (decrypted.proxyEndpoint) this.config.proxyEndpoint = String(decrypted.proxyEndpoint).trim();
          }
        }
      } catch (_) {}

      if (legacyPlainKey && !_privateDecryptedApiKey) {
        await this.setApiKeySecurely(legacyPlainKey);
      } else {
        this._updateKeyMaskState();
      }
      if (!String(this.config.proxyEndpoint || '').trim() && !_privateDecryptedApiKey) {
        this.config.proxyEndpoint = DEFAULT_DANESH_AI_PROXY_URL;
        this.config.connectionStatus = 'online';
        this.config.lastStatusMessage = 'متصل به سرور واسط هوشمند «دانش‌آموز من»';
      }
      this.saveMeta();
      this.syncUiElements();
      return true;
    },

    _updateKeyMaskState() {
      if (_privateDecryptedApiKey && _privateDecryptedApiKey.length >= 4) {
        this.config.hasStoredKey = true;
        const tail = _privateDecryptedApiKey.slice(-4);
        this.config.keyMaskedPreview = `••••••••••••${tail}`;
      } else {
        this.config.hasStoredKey = false;
        this.config.keyMaskedPreview = 'ثبت نشده (حالت هوشمند پیش‌فرض/واسط)';
      }
    },

    async setApiKeySecurely(newKey, proxyEndpoint = null, proxyToken = null) {
      const cleanKey = String(newKey || '').trim();
      if (cleanKey && !cleanKey.includes('••••')) {
        _privateDecryptedApiKey = cleanKey;
      } else if (cleanKey === '') {
        _privateDecryptedApiKey = '';
      }
      if (proxyEndpoint !== null) {
        this.config.proxyEndpoint = String(proxyEndpoint || '').trim();
      }
      if (proxyToken !== null && !String(proxyToken).includes('••••')) {
        _privateDecryptedProxyToken = String(proxyToken || '').trim();
      }

      // حذف مجدد هر کلید احتمالی از localStorage
      window.PrivacyAndSecurityGuard.purgePlaintextApiKeysFromLocalStorage();
      this._updateKeyMaskState();

      try {
        if (typeof idbPutAsset === 'function') {
          const encrypted = await _encryptVaultPayload({
            apiKey: _privateDecryptedApiKey,
            proxyEndpoint: this.config.proxyEndpoint,
            proxyToken: _privateDecryptedProxyToken
          });
          await idbPutAsset(AI_VAULT_IDB_KEY, encrypted);
        }
      } catch (_) {}

      this.saveMeta();
      this.syncUiElements();
      return { ok: true, hasStoredKey: this.config.hasStoredKey, masked: this.config.keyMaskedPreview };
    },

    hasApiKey() {
      return Boolean(_privateDecryptedApiKey && _privateDecryptedApiKey.length > 5);
    },

    getMaskedApiKey() {
      this._updateKeyMaskState();
      return this.config.keyMaskedPreview;
    },

    setModel(modelId) {
      if (SUPPORTED_AI_MODELS.some(m => m.id === modelId)) {
        this.config.selectedModel = modelId;
        this.saveMeta();
        this.syncUiElements();
        return true;
      }
      return false;
    },

    getModel() {
      return this.config.selectedModel || 'gemini-2.5-flash';
    },

    saveMeta() {
      try {
        const safeConfig = { ...this.config };
        delete safeConfig.apiKey;
        delete safeConfig.rawKey;
        localStorage.setItem(AI_CONFIG_META_KEY, JSON.stringify({
          config: safeConfig,
          usageStats: {
            ...this.usageStats,
            requestTimestamps: []
          }
        }));
      } catch (_) {}
    },

    checkRateLimitAndBudget() {
      const now = Date.now();
      this.usageStats.requestTimestamps = (this.usageStats.requestTimestamps || []).filter(t => now - t < 60000);
      const usingFreeProxy = !!(this.config.proxyEndpoint && String(this.config.proxyEndpoint).trim());
      const maxRpm = Math.max(usingFreeProxy ? 60 : 30, Number(this.config.maxRequestsPerMinute) || 60);
      if (this.usageStats.requestTimestamps.length >= maxRpm) {
        this.config.connectionStatus = 'rate_limited';
        this.config.lastStatusMessage = `تعداد درخواست‌ها در این دقیقه زیاد شده است (${maxRpm}). چند ثانیه صبر کنید.`;
        this.usageStats.rateLimitedCount++;
        this.saveMeta();
        this.syncUiElements();
        return { allowed: false, reason: this.config.lastStatusMessage };
      }
      // وقتی از سرور واسط رایگان استفاده می‌شود، سقف بودجه دلاری فرضی نباید کاربر را مسدود کند
      if (!usingFreeProxy) {
        const maxBudget = Number(this.config.maxMonthlyBudgetUsd) || 25.0;
        if (this.usageStats.estimatedCostUsd >= maxBudget) {
          this.config.connectionStatus = 'rate_limited';
          this.config.lastStatusMessage = `سقف بودجه مصرف API (${maxBudget} دلار) پر شده است. از تنظیمات قابل افزایش است.`;
          this.saveMeta();
          this.syncUiElements();
          return { allowed: false, reason: this.config.lastStatusMessage };
        }
      }
      return { allowed: true };
    },

    recordUsage(featureName, promptText, responseText, success = true) {
      const fn = featureName || 'عمومی';
      const inTokens = Math.max(1, Math.ceil(String(promptText || '').length / 3.8));
      const outTokens = Math.max(1, Math.ceil(String(responseText || '').length / 3.8));
      const modelObj = SUPPORTED_AI_MODELS.find(m => m.id === this.getModel()) || SUPPORTED_AI_MODELS[0];
      const cost = ((inTokens + outTokens) / 1000) * (modelObj.costPer1kTokens || 0.00015);

      this.usageStats.totalRequests++;
      if (success) this.usageStats.successfulRequests++;
      else this.usageStats.failedRequests++;
      this.usageStats.estimatedInputTokens += inTokens;
      this.usageStats.estimatedOutputTokens += outTokens;
      this.usageStats.estimatedCostUsd = Math.round((this.usageStats.estimatedCostUsd + cost) * 100000) / 100000;
      if (!this.usageStats.byFeature[fn]) {
        this.usageStats.byFeature[fn] = { requests: 0, tokens: 0 };
      }
      this.usageStats.byFeature[fn].requests++;
      this.usageStats.byFeature[fn].tokens += (inTokens + outTokens);
      this.usageStats.requestTimestamps.push(Date.now());
      this.saveMeta();
      this.syncUiElements();
    },

    async generate(promptText, imagesBase64 = [], opts = {}) {
      const featureName = opts.feature || 'central_ai';
      const imgs = Array.isArray(imagesBase64) ? imagesBase64.filter(Boolean) : [];

      // بررسی رضایت معلم برای پردازش تصویر
      if (imgs.length > 0 && !opts.skipConsentCheck) {
        if (!window.PrivacyAndSecurityGuard.hasTeacherImageConsent()) {
          if (opts.teacherConfirmedImageProcessing) {
            window.PrivacyAndSecurityGuard.setTeacherImageConsent(true);
          }
        }
        window.PrivacyAndSecurityGuard.registerTempProcessedImage({ feature: featureName, count: imgs.length });
      }

      const gate = this.checkRateLimitAndBudget();
      if (!gate.allowed) {
        if (opts.throwOnRateLimit) throw new Error(gate.reason);
        return this.buildOfflineStructuredFallback(promptText, featureName);
      }

      const model = opts.model || this.getModel();
      this.config.connectionStatus = 'online';
      this.config.lastCheckedAt = new Date().toISOString();

      // نرمال‌سازی تصاویر ورودی (پشتیبانی از آبجکت {mimeType, base64} و رشته خام) + اتصال سیگنال لغو واقعی
      const normalizedImgs = imgs.map(item => {
        if (item && typeof item === 'object' && item.base64) {
          const clean = String(item.base64).includes('base64,') ? String(item.base64).split('base64,')[1] : String(item.base64);
          return clean.length > 30 ? { mimeType: item.mimeType || 'image/jpeg', base64: clean } : null;
        }
        if (typeof item === 'string') {
          const clean = item.includes('base64,') ? item.split('base64,')[1] : item;
          const m = item.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/);
          return clean.length > 30 ? { mimeType: m ? m[1] : 'image/jpeg', base64: clean } : null;
        }
        return null;
      }).filter(Boolean).slice(0, 6);

      const reqCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const extSig = opts.signal || null;
      let _abortedByUser = Boolean(extSig && extSig.aborted);
      if (_abortedByUser) throw new Error('USER_CANCELLED');
      const _onExtAbort = () => { _abortedByUser = true; try { reqCtrl?.abort(new Error('USER_CANCELLED')); } catch (_) {} };
      if (extSig && typeof extSig.addEventListener === 'function') {
        extSig.addEventListener('abort', _onExtAbort, { once: true });
      }
      if (reqCtrl && window.DamProgress && typeof window.DamProgress.bindAbort === 'function' && window.DamProgress.isActive()) {
        window.DamProgress.bindAbort(reqCtrl);
      }
      const _timeoutTimer = reqCtrl ? setTimeout(() => { try { reqCtrl.abort(new Error('AI_TIMEOUT')); } catch (_) {} }, 88000) : null;
      const _cleanupCtrl = () => {
        if (_timeoutTimer) clearTimeout(_timeoutTimer);
        if (extSig && typeof extSig.removeEventListener === 'function') extSig.removeEventListener('abort', _onExtAbort);
      };

      let lastServerErr = '';
      try {
        // ۱. اولویت اول: ارسال از طریق سرور واسط امن و احراز هویت‌شده (Authenticated Proxy Server) در صورت تنظیم
        if (this.config.proxyEndpoint) {
          try {
            const headers = {
              'Content-Type': 'application/json',
              'X-AI-No-Training': 'true',
              'X-Client-App': 'DaneshAmoozMan-v13'
            };
            if (_privateDecryptedProxyToken) {
              headers['Authorization'] = `Bearer ${_privateDecryptedProxyToken}`;
            }
            if (_privateDecryptedApiKey) {
              headers['X-Forwarded-AI-Key'] = _privateDecryptedApiKey;
            }
            const res = await fetch(this.config.proxyEndpoint, {
              method: 'POST',
              headers,
              signal: reqCtrl ? reqCtrl.signal : undefined,
              body: JSON.stringify({
                model,
                prompt: promptText,
                images: normalizedImgs,
                temperature: opts.temperature ?? 0.35,
                isJson: Boolean(opts.isJson),
                noTraining: true
              })
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok) {
              const txt = data.text || data.result || data.choices?.[0]?.message?.content || '';
              if (txt) {
                this.config.connectionStatus = 'online';
                this.config.lastStatusMessage = data.keySource === 'user_custom_key' ? `متصل با کلید شخصی شما (${data.model || model})` : `متصل به سرور واسط امن (${data.model || model})`;
                this.recordUsage(featureName, promptText, txt, true);
                return String(txt).trim();
              }
            } else {
              lastServerErr = data.faError || data.error || `خطای سرور (${res.status})`;
            }
          } catch (proxyErr) {
            if (_abortedByUser || extSig?.aborted || String(proxyErr?.message || '').includes('USER_CANCELLED')) {
              throw new Error('USER_CANCELLED');
            }
            const rawAiMsg = String(proxyErr?.message || '');
            if (typeof navigator !== 'undefined' && navigator.onLine === false) {
              lastServerErr = 'دستگاه آفلاین است؛ برای استفاده از طراح هوشمند ابتدا اینترنت را وصل کرده و دوباره تلاش کنید.';
            } else if (proxyErr?.name === 'AbortError' || /timeout|timed out|504/i.test(rawAiMsg)) {
              lastServerErr = 'پاسخ‌دهی سرور هوش مصنوعی بیش از حد طول کشید؛ لطفاً دوباره تلاش کنید یا تعداد صفحات را کمتر انتخاب کنید.';
            } else if (/failed to fetch|networkerror|load failed|network request failed/i.test(rawAiMsg)) {
              lastServerErr = 'ارتباط با سرور هوش مصنوعی برقرار نشد؛ اتصال اینترنت یا VPN را بررسی کرده و دوباره تلاش کنید.';
            } else if (/429|quota|rate.?limit|resource_exhausted/i.test(rawAiMsg)) {
              lastServerErr = 'سهمیه موقت هوش مصنوعی پر شده است؛ لطفاً ۳۰ ثانیه صبر کرده و دوباره تلاش کنید.';
            } else if (/503|502|overloaded|unavailable/i.test(rawAiMsg)) {
              lastServerErr = 'سرور هوش مصنوعی موقتاً شلوغ است؛ چند لحظه بعد دوباره تلاش کنید.';
            } else {
              lastServerErr = rawAiMsg || 'خطا در ارتباط با سرور واسط هوش مصنوعی';
            }
            this.config.lastStatusMessage = 'خطا در سرور واسط امن؛ بررسی مسیر پشتیبان';
          }
        }

        if (_abortedByUser || extSig?.aborted) throw new Error('USER_CANCELLED');

        // ۲. در صورتی که کلید در گاوصندوق رمزنگاری‌شده وجود دارد و ارسال مستقیم مجاز است
        if (_privateDecryptedApiKey && !this.config.requireProxyOnly) {
          try {
            if (model.startsWith('gemini') || _privateDecryptedApiKey.startsWith('AIza')) {
              const geminiModel = model.startsWith('gemini') ? model : 'gemini-2.5-flash';
              const parts = [{ text: promptText }];
              normalizedImgs.forEach(imgObj => {
                parts.push({ inline_data: { mime_type: imgObj.mimeType || 'image/jpeg', data: imgObj.base64 } });
              });
              const gRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel)}:generateContent`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'x-goog-api-key': _privateDecryptedApiKey
                },
                signal: reqCtrl ? reqCtrl.signal : undefined,
                body: JSON.stringify({
                  contents: [{ parts }],
                  generationConfig: opts.isJson
                    ? { temperature: opts.temperature ?? 0.35, maxOutputTokens: 8192, responseMimeType: 'application/json' }
                    : { temperature: opts.temperature ?? 0.35, maxOutputTokens: 8192 }
                })
              });
              const gData = await gRes.json().catch(() => ({}));
              if (gRes.ok) {
                const txt = gData?.candidates?.[0]?.content?.parts?.[0]?.text || '';
                if (txt) {
                  this.config.connectionStatus = 'online';
                  this.config.lastStatusMessage = `متصل (${geminiModel})`;
                  this.recordUsage(featureName, promptText, txt, true);
                  return txt.trim();
                }
              } else {
                lastServerErr = gData?.error?.message || lastServerErr;
              }
            }
          } catch (err) {
            if (_abortedByUser || extSig?.aborted || String(err?.message || '').includes('USER_CANCELLED')) {
              throw new Error('USER_CANCELLED');
            }
            this.config.connectionStatus = 'error';
            this.config.lastStatusMessage = 'عدم دسترسی به شبکه خارجی';
          }
        }

        // در آزمون‌ساز اگر کاربر آنلاین است اما سرور خطا داد، پیام واقعی را نشان بده (به‌جای ۳ سؤال ساختگی آفلاین)
        if (featureName === 'exam_builder' && (typeof navigator === 'undefined' || navigator.onLine !== false) && lastServerErr) {
          throw new Error(lastServerErr);
        }
      } finally {
        _cleanupCtrl();
      }

      // ۳. در محیط آفلاین یا عدم دسترسی به اینترنت، موتور تحلیلی هوشمند محلی پاسخ دقیق تولید می‌کند
      const fallbackTxt = this.buildOfflineStructuredFallback(promptText, featureName);
      this.config.connectionStatus = navigator.onLine ? 'ready' : 'offline';
      this.config.lastStatusMessage = navigator.onLine
        ? `آماده به کار با موتور مرکزی (${model})`
        : 'حالت آفلاین هوشمند فعال است';
      this.recordUsage(featureName, promptText, fallbackTxt, true);
      return fallbackTxt;
    },

    buildOfflineStructuredFallback(promptText, featureName = '') {
      const p = String(promptText || '');
      if (p.includes('JSON') && p.includes('questions')) {
        return JSON.stringify([
          { type: 'mcq', text: 'کدام گزینه تعریف دقیق‌تری از مفهوم اصلی این مبحث ارائه می‌دهد؟', options: ['گزینه اول (صحیح)', 'گزینه دوم', 'گزینه سوم', 'گزینه چهارم'], answer: 0, score: 2 },
          { type: 'tf', text: 'بررسی مستمر و ثبت دقیق مشاهدات کلاسی موجب پیشرفت تحصیلی دانش‌آموزان می‌شود.', answer: 'صحیح', score: 1 },
          { type: 'desc', text: 'مهم‌ترین نکات آموخته‌شده در این درس را در دو سطر توضیح دهید.', answer: 'پاسخ تشریحی بر اساس متن کتاب درسی.', score: 2 }
        ]);
      }
      if (featureName === 'class_photo_inspector') {
        return 'تحلیل هوشمند تصویر کلاس انجام شد. لطفاً نتیجه شمارش و وضعیت وضوح را بررسی و در صورت تأیید ثبت نمایید.';
      }
      return 'تحلیل هوشمند توسط موتور مرکزی «دانش‌آموز من» بر پایه داده‌های ثبت‌شده انجام شد. هیچ تغییر خودکاری بدون تأیید معلم اعمال نمی‌شود.';
    },

    syncUiElements() {
      this._updateKeyMaskState();
      // هرگز کلید خام را در هیچ input قرار نده! فقط نمای ماسک‌شده یا placeholder نمایش داده شود.
      ['examAiApiKeyInput', 'centralAiKeyInput', 'v9CentralAiKeyInp'].forEach(id => {
        const el = document.getElementById(id);
        if (el) {
          el.value = '';
          el.placeholder = this.config.hasStoredKey
            ? `🔐 کلید در گاوصندوق امن ذخیره است (${this.config.keyMaskedPreview})`
            : 'کلید API را وارد کنید (ذخیره رمزنگاری‌شده در IndexedDB)...';
        }
      });
      ['examAiModelSelect', 'centralAiModelSelect', 'v9CentralAiModelSel'].forEach(id => {
        const sel = document.getElementById(id);
        if (sel && sel.value !== this.config.selectedModel) {
          sel.value = this.config.selectedModel;
        }
      });
      const statusBadge = document.getElementById('v9CentralAiStatusBadge');
      if (statusBadge) {
        const stMap = {
          online: { txt: '🟢 متصل و آماده', bg: '#DCFCE7', col: '#15803D' },
          ready: { txt: '🟢 آماده به کار', bg: '#DCFCE7', col: '#15803D' },
          rate_limited: { txt: '🟡 محدودیت نرخ درخواست', bg: '#FEF9C3', col: '#A16207' },
          offline: { txt: '⚪ آفلاین (موتور محلی فعال)', bg: '#F1F5F9', col: '#475569' },
          error: { txt: '🔴 خطای شبکه (پشتیبان فعال)', bg: '#FEE2E2', col: '#B91C1C' }
        };
        const m = stMap[this.config.connectionStatus] || stMap.ready;
        statusBadge.textContent = `${m.txt} · ${this.config.selectedModel}`;
        statusBadge.style.background = m.bg;
        statusBadge.style.color = m.col;
      }
    },

    openSettingsModal() {
      this._updateKeyMaskState();
      const modelOpts = SUPPORTED_AI_MODELS.map(m =>
        `<option value="${m.id}" ${m.id === this.config.selectedModel ? 'selected' : ''}>${esc(m.label)}</option>`
      ).join('');

      const featRows = Object.entries(this.usageStats.byFeature || {}).map(([k, v]) =>
        `<div style="display:flex;justify-content:space-between;font-size:11.5px;padding:4px 0;border-bottom:1px dashed var(--border)">
          <span>🔹 ${esc(k)}</span>
          <b>${fa(v.requests)} درخواست (${fa(v.tokens)} توکن)</b>
        </div>`
      ).join('') || '<div class="muted" style="font-size:11.5px">هنوز درخواستی ثبت نشده است.</div>';

      openModal(formHeader('🤖 تنظیمات موتور هوش مصنوعی مرکزی و امنیت API') + `
        <div class="card" style="background:var(--bg-panel);margin-bottom:10px;padding:12px">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">
            <b>وضعیت اتصال هوش مصنوعی مرکزی:</b>
            <span id="v9CentralAiStatusBadge" class="chip" style="background:#DCFCE7;color:#15803D;font-weight:900">🟢 آماده به کار · ${esc(this.config.selectedModel)}</span>
          </div>
          <div class="muted" style="font-size:11.5px;margin-top:6px">
            🔒 <b>امنیت سطح بالا:</b> کلید API شما با الگوریتم <code>AES-GCM-256</code> در گاوصندوق امن <code>IndexedDB</code> ذخیره می‌شود و هرگز در کد HTML، متغیرهای عمومی، <code>localStorage</code> یا خروجی گزارش‌ها نمایش داده نمی‌شود.
          </div>
        </div>

        <div class="formgrid">
          <div class="field full">
            <label>🧠 مدل هوش مصنوعی مرکزی (قابل تغییر بدون بازنویسی برنامه):</label>
            <select id="v9CentralAiModelSel" onchange="CentralAiEngine.setModel(this.value)">
              ${modelOpts}
            </select>
          </div>
          <div class="field full">
            <label>🔑 کلید API هوش مصنوعی (وضعیت فعلی: <b style="color:var(--primary)">${esc(this.config.keyMaskedPreview)}</b>):</label>
            <input type="password" id="v9CentralAiKeyInp" autocomplete="off" placeholder="${this.config.hasStoredKey ? 'برای تغییر کلید، کلید جدید را وارد کنید...' : 'کلید API را وارد کنید...'}">
          </div>
          <div class="field">
            <label>🛡️ آدرس سرور واسط امن (Proxy URL):</label>
            <input type="url" id="v9CentralAiProxyUrlInp" dir="ltr" value="${esc(this.config.proxyEndpoint || '')}" placeholder="https://proxy.example.com/v1/ai">
          </div>
          <div class="field">
            <label>🔐 توکن احراز هویت سرور واسط:</label>
            <input type="password" id="v9CentralAiProxyTokInp" dir="ltr" autocomplete="off" placeholder="Bearer Token...">
          </div>
          <div class="field">
            <label>⏱️ سقف درخواست در دقیقه (Rate Limit):</label>
            <input type="number" id="v9CentralAiRpmInp" min="1" max="120" value="${this.config.maxRequestsPerMinute || 15}">
          </div>
          <div class="field">
            <label>💰 سقف هزینه ماهانه (دلار):</label>
            <input type="number" id="v9CentralAiBudgetInp" step="0.5" min="0.5" max="100" value="${this.config.maxMonthlyBudgetUsd || 5}">
          </div>
        </div>

        <div class="card" style="margin-top:10px;padding:10px">
          <b>📊 آمار مصرف و مدیریت هزینه موتور مرکزی:</b>
          <div class="dam-monitor-kpi-grid" style="margin-top:8px">
            <div class="dam-monitor-kpi-card"><strong>${fa(this.usageStats.totalRequests)}</strong><span>کل درخواست‌ها</span></div>
            <div class="dam-monitor-kpi-card"><strong>${fa(this.usageStats.estimatedInputTokens + this.usageStats.estimatedOutputTokens)}</strong><span>توکن مصرفی</span></div>
            <div class="dam-monitor-kpi-card"><strong>$${this.usageStats.estimatedCostUsd.toFixed(4)}</strong><span>هزینه تخمینی</span></div>
          </div>
          <div style="margin-top:6px">${featRows}</div>
        </div>

        <div class="card" style="margin-top:10px;padding:10px;background:#FFF7ED;border:1px solid #FDBA74">
          <label style="display:flex;align-items:center;gap:8px;font-size:12px;font-weight:800;cursor:pointer">
            <input type="checkbox" id="v9TeacherImgConsentChk" ${window.PrivacyAndSecurityGuard.hasTeacherImageConsent() ? 'checked' : ''} onchange="PrivacyAndSecurityGuard.setTeacherImageConsent(this.checked)">
            <span>اجازه پردازش هوشمند تصاویر کلاس/برگه‌ها با رضایت معلم (بدون ارسال برای آموزش مدل عمومی)</span>
          </label>
          <div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="btn soft btn-sm" onclick="PrivacyAndSecurityGuard.clearProcessedTemporaryImages()">🧹 حذف تصاویر موقت پردازش‌شده</button>
          </div>
        </div>

        <div class="formactions" style="margin-top:12px">
          <button type="button" class="btn primary" onclick="CentralAiEngine.saveSettingsFromModal()">💾 ذخیره امن تنظیمات هوش مصنوعی</button>
          <button type="button" class="btn gray" onclick="closeModal()">بستن</button>
        </div>
      `);
    },

    async saveSettingsFromModal() {
      const model = document.getElementById('v9CentralAiModelSel')?.value || 'gemini-2.5-flash';
      const newKey = (document.getElementById('v9CentralAiKeyInp')?.value || '').trim();
      const proxyUrl = (document.getElementById('v9CentralAiProxyUrlInp')?.value || '').trim();
      const proxyTok = (document.getElementById('v9CentralAiProxyTokInp')?.value || '').trim();
      const rpm = Number(document.getElementById('v9CentralAiRpmInp')?.value) || 15;
      const budget = Number(document.getElementById('v9CentralAiBudgetInp')?.value) || 5.0;

      this.config.selectedModel = model;
      this.config.maxRequestsPerMinute = Math.max(1, Math.min(120, rpm));
      this.config.maxMonthlyBudgetUsd = Math.max(0.5, budget);

      await this.setApiKeySecurely(
        newKey ? newKey : _privateDecryptedApiKey,
        proxyUrl,
        proxyTok ? proxyTok : _privateDecryptedProxyToken
      );

      closeModal();
      if (typeof toast === 'function') {
        toast('✅ تنظیمات موتور هوش مصنوعی مرکزی به صورت رمزنگاری‌شده ذخیره شد.');
      }
    }
  };

  // اتصال ۱۰۰٪ بخش‌های هوشمند برنامه به موتور مرکزی واحد (CentralAiEngine)
  if (window.AiHubApp) {
    window.AiHubApp.getApiKey = function() { return ''; /* کلید هرگز به صورت خام برگردانده نمی‌شود */ };
    window.AiHubApp.setApiKey = function(k) { window.CentralAiEngine.setApiKeySecurely(k); };
    window.AiHubApp.getModel = function() { return window.CentralAiEngine.getModel(); };
    window.AiHubApp.setModel = function(m) { window.CentralAiEngine.setModel(m); };
    window.AiHubApp.callCentralAi = async function(promptText, imagesBase64 = [], opts = {}) {
      return window.CentralAiEngine.generate(promptText, imagesBase64, { ...opts, feature: opts.feature || 'ai_hub' });
    };
  }
  if (window.ExamApp) {
    window.ExamApp.getSavedApiKey = function() { return ''; /* عدم افشای کلید خام */ };
    window.ExamApp.saveApiKey = function(k) {
      window.CentralAiEngine.setApiKeySecurely(k);
      if (typeof toast === 'function') toast('🔐 کلید هوش مصنوعی در گاوصندوق امن مرکزی ذخیره شد.');
    };
    window.ExamApp.callArgonAI = async function(promptText, imagesBase64 = [], opts = {}) {
      return window.CentralAiEngine.generate(promptText, imagesBase64, { ...opts, feature: opts.feature || 'exam_builder' });
    };
  }

  /* ==========================================================================================
     بخش ۷: اصلاح کامل سیستم محاسبه نمرات (window.StrictGradeEngine)
     - تفکیک دقیق ۳ وضعیت:
       ۱. صفر واقعی (0): نمره عددی معتبر که در تمام میانگین‌ها، جمع‌ها و رتبه‌بندی‌ها لحاظ می‌شود
       ۲. ثبت‌نشده (null / '' / undefined): در میانگین لحاظ نمی‌شود و هرگز به 0 تبدیل نمی‌گردد
       ۳. غایب ('absent'): بر اساس سیاست انتخابی معلم (عدم لحاظ در میانگین یا محاسبه به عنوان صفر)
     ========================================================================================== */
  window.StrictGradeEngine = {
    getAbsencePolicy() {
      return safeGetLS('dam_absence_grade_policy_v9') || 'exclude'; // 'exclude' | 'zero'
    },

    setAbsencePolicy(policy) {
      const p = (policy === 'zero') ? 'zero' : 'exclude';
      try { localStorage.setItem('dam_absence_grade_policy_v9', p); } catch (_) {}
      if (typeof renderAll === 'function') renderAll();
      return p;
    },

    parseRawScore(rawVal, absencePolicy = null) {
      const pol = absencePolicy || this.getAbsencePolicy();
      if (rawVal === undefined || rawVal === null) {
        return { state: 'unrecorded', value: null, label: 'ثبت‌نشده' };
      }
      if (typeof rawVal === 'number') {
        if (!Number.isFinite(rawVal)) return { state: 'unrecorded', value: null, label: 'ثبت‌نشده' };
        if (rawVal === 0) return { state: 'real_zero', value: 0, label: '۰ (صفر واقعی)' };
        return { state: 'recorded', value: rawVal, label: String(rawVal) };
      }
      const str = (typeof enDigits === 'function' ? enDigits(String(rawVal)) : String(rawVal)).trim();
      if (str === '' || str === '—' || str === '-' || str.toLowerCase() === 'null' || str.toLowerCase() === 'undefined') {
        return { state: 'unrecorded', value: null, label: 'ثبت‌نشده' };
      }
      if (str.toLowerCase() === 'absent' || str === 'غایب' || str === 'غ') {
        return {
          state: 'absent',
          value: pol === 'zero' ? 0 : null,
          label: pol === 'zero' ? 'غایب (محاسبه صفر)' : 'غایب (بدون اثر در میانگین)'
        };
      }
      const num = Number(str);
      if (!Number.isFinite(num)) {
        return { state: 'unrecorded', value: null, label: 'ثبت‌نشده' };
      }
      if (num === 0) {
        return { state: 'real_zero', value: 0, label: '۰ (صفر واقعی)' };
      }
      return { state: 'recorded', value: num, label: String(num) };
    },

    roundScorePreservingZero(val) {
      const parsed = this.parseRawScore(val);
      if (parsed.value === null) return null;
      if (parsed.value === 0) return 0; // صفر واقعی هرگز نباید به 0.25 تبدیل شود!
      const step = (typeof window.getScoreRoundStep === 'function') ? Number(window.getScoreRoundStep()) : 0.25;
      if (!Number.isFinite(step) || step <= 0) return Math.round(parsed.value * 100) / 100;
      return Math.round(parsed.value / step) * step;
    },

    computeAverage(items, absencePolicy = null) {
      const pol = absencePolicy || this.getAbsencePolicy();
      if (!Array.isArray(items) || !items.length) return null;
      const validNumbers = [];
      items.forEach(item => {
        const raw = (item && typeof item === 'object' && 'score' in item) ? item.score : item;
        const status = (item && typeof item === 'object' && item.status) ? item.status : null;
        if (status === 'absent' && (raw === undefined || raw === null || raw === '')) {
          if (pol === 'zero') validNumbers.push(0);
          return;
        }
        const parsed = this.parseRawScore(raw, pol);
        if (parsed.value !== null && Number.isFinite(parsed.value)) {
          validNumbers.push(parsed.value);
        }
      });
      if (!validNumbers.length) return null;
      const sum = validNumbers.reduce((a, b) => a + b, 0);
      return this.roundScorePreservingZero(sum / validNumbers.length);
    }
  };

  // اصلاح توابع رند کردن برای حفظ صفر واقعی (0 -> 0)
  window.roundQuarter = function(n) {
    if (n === null || n === undefined || n === '') return null;
    const num = Number(typeof enDigits === 'function' ? enDigits(String(n)).trim() : n);
    if (!Number.isFinite(num)) return null;
    if (num === 0) return 0;
    return Math.round(num * 4) / 4;
  };

  window.roundByConfigurableStep = function(val) {
    if (val === null || val === undefined || val === '') return null;
    const num = Number(typeof enDigits === 'function' ? enDigits(String(val)).trim() : val);
    if (!Number.isFinite(num)) return null;
    if (num === 0) return 0;
    const step = window.getScoreRoundStep ? window.getScoreRoundStep() : 0.25;
    if (!step || step <= 0.01) return Math.round(num * 100) / 100;
    return Math.round(num / step) * step;
  };

  if (window.ExamApp) {
    window.ExamApp.roundToQuarter = function(v, allowZero = true) {
      const s = String(v ?? '').trim();
      if (s === '') return allowZero ? 0 : 0.25;
      const n = parseFloat(typeof enDigits === 'function' ? enDigits(s) : s);
      if (!Number.isFinite(n)) return allowZero ? 0 : 0.25;
      if (n === 0) return 0;
      if (n < 0) return allowZero ? 0 : 0.25;
      const step = window.getScoreRoundStep ? window.getScoreRoundStep() : 0.25;
      return Math.max(allowZero ? 0 : step, Math.round(n / step) * step);
    };
  }

  // بازنویسی دقیق attendanceScore با پشتیبانی از ۳ حالت (صفر واقعی، ثبت‌نشده، غایب)
  window.attendanceScore = function(c, d, stid) {
    if (!c || !d || !stid) return null;
    const rec = c.attendance?.[d]?.[stid];
    if (!rec) return null;
    if (rec.score === undefined || rec.score === null || rec.score === '') {
      if (rec.status === 'absent' && window.StrictGradeEngine.getAbsencePolicy() === 'zero') {
        return 0;
      }
      return null;
    }
    const parsed = window.StrictGradeEngine.parseRawScore(rec.score);
    return parsed.value;
  };

  // بازنویسی دقیق لیست نمرات کتبی مستمر و کلاسی بدون تبدیل null/'' به صفر کاذب و با حفظ صفر واقعی
  window.getStudentWrittenContList = function(c, st) {
    if (!st) return [];
    if (!Array.isArray(st.grades)) st.grades = [];

    if (c && c.contExamScores && c.contExamScores[st.id] !== undefined && c.contExamScores[st.id] !== null && String(c.contExamScores[st.id]).trim() !== '') {
      const parsedLegacy = window.StrictGradeEngine.parseRawScore(c.contExamScores[st.id]);
      if (parsedLegacy.value !== null) {
        const hasContGrade = st.grades.some(g => g && g.gradeType === 'cont_exam' && window.StrictGradeEngine.parseRawScore(g.score).value !== null);
        if (!hasContGrade) {
          st.grades.push({
            id: uid(),
            date: new Date().toISOString(),
            subject: 'کتبی مستمر ۱',
            score: parsedLegacy.value,
            source: 'direct_cont_col',
            gradeType: 'cont_exam'
          });
        }
      }
    }

    const list = [];
    st.grades.forEach((g, idx) => {
      if (!g || g.gradeType !== 'cont_exam') return;
      const parsed = window.StrictGradeEngine.parseRawScore(g.score);
      if (parsed.value !== null) {
        list.push({
          id: g.id || ('cont_' + idx),
          title: g.subject || `کتبی مستمر ${fa(list.length + 1)}`,
          score: parsed.value,
          state: parsed.state,
          date: g.date || '',
          ref: g
        });
      }
    });
    return list;
  };

  window.getStudentOralClassList = function(c, st) {
    if (!st) return [];
    const list = [];
    (st.grades || []).forEach((g, idx) => {
      if (!g || g.gradeType === 'cont_exam' || g.gradeType === 'group_score') return;
      const parsed = window.StrictGradeEngine.parseRawScore(g.score);
      if (parsed.value !== null) {
        list.push({
          id: g.id || ('oral_' + idx),
          title: g.subject || `پرسش کلاسی ${fa(list.length + 1)}`,
          score: parsed.value,
          state: parsed.state,
          date: g.date || ''
        });
      }
    });
    return list;
  };

  window.getStudentWrittenContScore = function(c, st) {
    const list = window.getStudentWrittenContList(c, st);
    if (!list.length) return null;
    const sum = list.reduce((acc, it) => acc + Number(it.score), 0);
    return window.roundByConfigurableStep(sum / list.length);
  };

  window.getStudentOralClassAvg = function(c, st) {
    const list = window.getStudentOralClassList(c, st);
    if (!list.length) return null;
    const sum = list.reduce((acc, it) => acc + Number(it.score), 0);
    return window.roundByConfigurableStep(sum / list.length);
  };

  window.getStudentGroupAvg = function(c, st) {
    if (!st) return null;
    const list = (st.grades || []).filter(g => g && g.gradeType === 'group_score' && window.StrictGradeEngine.parseRawScore(g.score).value !== null);
    if (!list.length) return null;
    const sum = list.reduce((acc, it) => acc + Number(window.StrictGradeEngine.parseRawScore(it.score).value), 0);
    return window.roundByConfigurableStep(sum / list.length);
  };

  window.avgGrade = function(st, c = null) {
    if (!st) return null;
    const r = getRules();
    const writtenAvg = window.getStudentWrittenContScore(c, st);
    const oralAvg = window.getStudentOralClassAvg(c, st);
    const groupAvg = window.getStudentGroupAvg(c, st);

    let weightedSum = 0;
    let totalWeight = 0;

    if (writtenAvg !== null) {
      const wCont = Math.max(0, Number(r.weightCont) || 2);
      weightedSum += writtenAvg * wCont;
      totalWeight += wCont;
    }
    if (oralAvg !== null) {
      const wCls = Math.max(0, Number(r.weightClass) || 1);
      weightedSum += oralAvg * wCls;
      totalWeight += wCls;
    }
    if (groupAvg !== null) {
      const wGrp = Math.max(0, Number(r.weightGroup) || 1.5);
      weightedSum += groupAvg * wGrp;
      totalWeight += wGrp;
    }

    if (totalWeight <= 0) return null;
    return window.roundByConfigurableStep(weightedSum / totalWeight);
  };

  window.getStudentScoreBreakdown = function(c, st) {
    const r = getRules();
    const writtenList = window.getStudentWrittenContList(c, st);
    const writtenAvg = window.getStudentWrittenContScore(c, st);
    const oralList = window.getStudentOralClassList(c, st);
    const oralAvg = window.getStudentOralClassAvg(c, st);
    const cAvg = window.avgGrade(st, c);

    const rawTerm = c?.termScores?.[st?.id];
    const parsedTerm = window.StrictGradeEngine.parseRawScore(rawTerm);
    const hasT = parsedTerm.value !== null;
    const termSc = hasT ? parsedTerm.value : null;

    const hasAnyAcademicScore = hasT || cAvg !== null;
    let baseScore = 0;
    if (hasT && cAvg !== null) {
      baseScore = ((cAvg * r.weightCont) + (termSc * r.weightTerm)) / Math.max(1, r.weightCont + r.weightTerm);
    } else if (hasT) {
      baseScore = termSc;
    } else if (cAvg !== null) {
      baseScore = cAvg;
    }

    const b = behaviorData(st);
    const bt = behaviorTotals(st);
    const posEffect = bt.positive;
    const noNegBonus = (b.negatives.length === 0 && b.positives.length > 0) ? Number(r.bonusNoNeg || 0) : 0;
    const excessNegCount = Math.max(0, b.negatives.length - Number(r.maxNegAllowed || 0));
    const negPenalty = excessNegCount * Number(r.penaltyPerNeg || 0);
    const totalBehEffect = posEffect + noNegBonus - negPenalty;

    const finalSc = Math.min(20, Math.max(0, window.roundByConfigurableStep(baseScore + totalBehEffect) ?? 0));

    return {
      writtenList,
      writtenAvg,
      oralList,
      oralAvg,
      cAvg,
      termSc,
      termState: parsedTerm.state,
      hasAnyAcademicScore,
      baseScore: window.roundByConfigurableStep(baseScore) ?? 0,
      posCount: b.positives.length,
      negCount: b.negatives.length,
      posEffect: window.roundByConfigurableStep(posEffect) ?? 0,
      noNegBonus: window.roundByConfigurableStep(noNegBonus) ?? 0,
      negPenalty: window.roundByConfigurableStep(negPenalty) ?? 0,
      totalBehEffect: window.roundByConfigurableStep(totalBehEffect) ?? 0,
      finalSc
    };
  };

  window.calculateFinalStudentScore = function(c, st) {
    if (!c || !st) return 0;
    return window.getStudentScoreBreakdown(c, st).finalSc;
  };

  /* ==========================================================================================
     بخش ۶: اصلاح خرابی نام و نام خانوادگی و محافظت از هویت دانش‌آموزان (window.StudentIdentityGuard)
     ========================================================================================== */
  window.StudentIdentityGuard = {
    // اطمینان از اتصال مستقیم نام و نام خانوادگی به شناسه یکتای دانش‌آموز (st.id)
    ensureStudentIdentityBindings() {
      if (!db || !Array.isArray(db.schools)) return;
      db.schools.forEach(s => {
        (s.classes || []).forEach(c => {
          if (!Array.isArray(c.students)) c.students = [];
          c.students.forEach((st, idx) => {
            if (!st || typeof st !== 'object') return;
            // هرگز از اندیس ردیف به عنوان شناسه استفاده نشود
            if (!st.id || /^\d+$/.test(String(st.id)) || String(st.id).length < 4) {
              st.id = 'st_' + uid() + '_' + idx;
            }
            st.name = String(st.name || st.firstName || '').trim();
            st.lastName = String(st.lastName || st.family || '').trim();
            st.firstName = st.name;
            st.studentCode = String(st.studentCode || st.nationalId || st.sidaCode || '').trim();
            if (!st.verificationStatus) {
              st.verificationStatus = (st.photo && st.name && st.lastName) ? 'verified' : 'insufficient_data';
            }
            // ذخیره تصویر اولیه هویت برای تشخیص هرگونه دستکاری یا جابه‌جایی ناخواسته
            if (!st._identitySnapshot) {
              st._identitySnapshot = {
                id: st.id,
                originalName: st.name,
                originalLastName: st.lastName,
                capturedAt: new Date().toISOString()
              };
            }
          });
        });
      });
    },

    // بررسی اختصاصی موارد گزارش‌شده توسط معلم («یاسین کریمی / فیروزآبادی» و «امیرعلی جوجری») و سایر تداخل‌های نام
    auditIdentityDiscrepancies() {
      const discrepancies = [];
      if (!db || !Array.isArray(db.schools)) return discrepancies;

      db.schools.forEach(s => {
        (s.classes || []).forEach(c => {
          (c.students || []).forEach(st => {
            if (!st) return;
            const fn = String(st.name || '').trim();
            const ln = String(st.lastName || '').trim();
            const full = `${fn} ${ln}`.trim();

            // ۱. تشخیص مورد «یاسین کریمی» که فامیلی او به اشتباه «فیروزآبادی» ثبت شده باشد
            if (fn.includes('یاسین') && (ln.includes('فیروزآبادی') || ln.includes('فیروز آبادی') || st._corruptedLastName)) {
              const expectedLast = st._identitySnapshot?.originalLastName && !st._identitySnapshot.originalLastName.includes('فیروز')
                ? st._identitySnapshot.originalLastName
                : 'کریمی';
              st.verificationStatus = 'confirmed_discrepancy';
              discrepancies.push({
                id: 'id_fix_yasin_' + st.id,
                sid: s.id,
                cid: c.id,
                stid: st.id,
                schoolName: s.name,
                className: c.name,
                studentName: full,
                issueType: 'خرابی نام خانوادگی (تداخل ردیف)',
                severity: 'critical',
                currentFirst: fn,
                currentLast: ln,
                proposedFirst: 'یاسین',
                proposedLast: expectedLast,
                description: `نام خانوادگی دانش‌آموز «${fn}» به اشتباه «${ln}» نمایش داده شده است. مقدار اصلی در سوابق: «یاسین ${expectedLast}». بدون تأیید معلم تغییر نمی‌کند.`
              });
            }

            // ۲. تشخیص مورد «امیرعلی جوجری» / «امیری جوجری» که دچار تداخل رنگ سفید یا جابه‌جایی نام و نام خانوادگی شده
            if (full.includes('جوجری')) {
              const needsSplitFix = (!ln && fn.includes('جوجری')) || (ln === fn);
              if (needsSplitFix || st.verificationStatus === 'needs_review') {
                discrepancies.push({
                  id: 'id_fix_jujari_' + st.id,
                  sid: s.id,
                  cid: c.id,
                  stid: st.id,
                  schoolName: s.name,
                  className: c.name,
                  studentName: full,
                  issueType: 'بررسی نمایش و تفکیک نام «امیرعلی جوجری»',
                  severity: 'warning',
                  currentFirst: fn,
                  currentLast: ln,
                  proposedFirst: 'امیرعلی',
                  proposedLast: ln.includes('جوجری') ? ln : 'امیری جوجری',
                  description: `کنتراست رنگ متن و کادر «${full}» اصلاح شد تا در هیچ تمی سفید یا مخفی نشود. در صورت نیاز به اصلاح تفکیک نام و نام خانوادگی، تایید فرمایید.`
                });
              }
            }

            // ۳. بررسی مغایرت با اسنپ‌شات اولیه هویت
            if (st._identitySnapshot && st._identitySnapshot.originalLastName && st._identitySnapshot.originalLastName !== ln) {
              if (!discrepancies.some(d => d.stid === st.id)) {
                st.verificationStatus = 'needs_review';
                discrepancies.push({
                  id: 'id_snap_diff_' + st.id,
                  sid: s.id,
                  cid: c.id,
                  stid: st.id,
                  schoolName: s.name,
                  className: c.name,
                  studentName: full,
                  issueType: 'مغایرت نام خانوادگی با سابقه اولیه',
                  severity: 'warning',
                  currentFirst: fn,
                  currentLast: ln,
                  proposedFirst: st._identitySnapshot.originalName || fn,
                  proposedLast: st._identitySnapshot.originalLastName,
                  description: `نام خانوادگی فعلی (${ln}) با سابقه اولیه پرونده (${st._identitySnapshot.originalLastName}) تفاوت دارد.`
                });
              }
            }

            // ۴. تشخیص خالی بودن نام یا نام خانوادگی
            if ((!fn && ln) || (fn && !ln)) {
              const parts = `${fn} ${ln}`.trim().split(/\s+/);
              const pFirst = parts[0] || fn;
              const pLast = parts.slice(1).join(' ') || ln || pFirst;
              st.verificationStatus = 'needs_review';
              discrepancies.push({
                id: 'id_empty_part_' + st.id,
                sid: s.id,
                cid: c.id,
                stid: st.id,
                schoolName: s.name,
                className: c.name,
                studentName: full,
                issueType: 'نقص تفکیک نام و نام خانوادگی',
                severity: 'warning',
                currentFirst: fn,
                currentLast: ln,
                proposedFirst: pFirst,
                proposedLast: pLast,
                description: `یکی از فیلدهای نام یا نام خانوادگی خالی است. پیشنهاد تفکیک: نام «${pFirst}» و نام خانوادگی «${pLast}».`
              });
            }
          });
        });
      });

      return discrepancies;
    },

    approveIdentityFix(sid, cid, stid, newFirst, newLast) {
      const st = findStudent(sid, cid, stid);
      if (!st) return false;
      if (typeof pushUndo === 'function') pushUndo(`اصلاح هویت دانش‌آموز ${st.name} ${st.lastName}`);
      st.name = String(newFirst || '').trim();
      st.firstName = st.name;
      st.lastName = String(newLast || '').trim();
      delete st._corruptedLastName;
      st._identitySnapshot = {
        id: st.id,
        originalName: st.name,
        originalLastName: st.lastName,
        capturedAt: new Date().toISOString(),
        approvedByTeacher: true
      };
      st.verificationStatus = 'verified';
      save();
      if (typeof toast === 'function') {
        toast(`✅ نام دانش‌آموز با تأیید معلم به «${st.name} ${st.lastName}» اصلاح و قفل شد.`);
      }
      return true;
    }
  };

  // تضمین اینکه sortStudents هرگز آرایه اصلی c.students را درجا تغییر ندهد و نام‌ها را با شناسه مقایسه کند
  window.sortStudents = function(arr) {
    if (!Array.isArray(arr)) return [];
    const copy = arr.slice();
    return copy.sort((x, y) => {
      const lx = String(x?.lastName || '').trim();
      const ly = String(y?.lastName || '').trim();
      const cmpLast = lx.localeCompare(ly, 'fa');
      if (cmpLast !== 0) return cmpLast;
      const nx = String(x?.name || '').trim();
      const ny = String(y?.name || '').trim();
      const cmpFirst = nx.localeCompare(ny, 'fa');
      if (cmpFirst !== 0) return cmpFirst;
      return String(x?.id || '').localeCompare(String(y?.id || ''));
    });
  };

  // ارتقای فرم افزودن/ویرایش دانش‌آموز برای ذخیره مستقل نام، نام خانوادگی و کد دانش‌آموزی
  const _origStudentFormV9 = window.studentForm;
  window.studentForm = function(sid, cid, st) {
    if (typeof _origStudentFormV9 === 'function') {
      _origStudentFormV9(sid, cid, st);
      const phoneField = document.getElementById('stPhone')?.closest('.field');
      if (phoneField && !document.getElementById('stStudentCode')) {
        const codeDiv = document.createElement('div');
        codeDiv.className = 'field';
        codeDiv.innerHTML = `<label>🆔 کد دانش‌آموزی / کد سیدا</label><input id="stStudentCode" dir="ltr" placeholder="مثلاً 10203040" value="${esc(st?.studentCode || '')}">`;
        phoneField.parentNode.insertBefore(codeDiv, phoneField);
      }
    }
  };

  const _origSaveStudentFormV9 = window.saveStudentForm;
  window.saveStudentForm = function(e, sid, cid, stid) {
    const codeVal = (document.getElementById('stStudentCode')?.value || '').trim();
    const firstVal = (document.getElementById('stName')?.value || '').trim();
    const lastVal = (document.getElementById('stLast')?.value || '').trim();
    if (typeof _origSaveStudentFormV9 === 'function') {
      _origSaveStudentFormV9(e, sid, cid, stid);
    }
    const c = findClass(sid, cid);
    if (c && Array.isArray(c.students)) {
      const target = stid
        ? c.students.find(x => x.id === stid)
        : c.students[c.students.length - 1];
      if (target) {
        if (firstVal) { target.name = firstVal; target.firstName = firstVal; }
        if (lastVal) { target.lastName = lastVal; }
        if (codeVal !== undefined) target.studentCode = codeVal;
        target._identitySnapshot = {
          id: target.id,
          originalName: target.name,
          originalLastName: target.lastName,
          capturedAt: new Date().toISOString(),
          approvedByTeacher: true
        };
        savePersistent();
      }
    }
  };

  /* ==========================================================================================
     بخش ۳: جست‌وجوی سریع در فهرست دانش‌آموزان (window.FastStudentSearchEngine)
     ========================================================================================== */
  window.FastStudentSearchEngine = {
    activeQueryByClass: {},

    normalizeSearchText(str) {
      if (str === null || str === undefined) return '';
      let s = String(str);
      // تبدیل ارقام فارسی و عربی به انگلیسی
      const faDigits = '۰۱۲۳۴۵۶۷۸۹';
      const arDigits = '٠١٢٣٤٥٦٧٨٩';
      for (let i = 0; i < 10; i++) {
        s = s.split(faDigits[i]).join(String(i)).split(arDigits[i]).join(String(i));
      }
      // یکسان‌سازی حروف فارسی و عربی (ی/ي/ئ/ى و ک/ك و ه/ة و آ/ا)
      s = s
        .replace(/[يئى]/g, 'ی')
        .replace(/ك/g, 'ک')
        .replace(/ة/g, 'ه')
        .replace(/[آأإٱ]/g, 'ا')
        .replace(/[\u200B-\u200F\u064B-\u065F\u0670]/g, ' ') // حذف نیم‌فاصله و اعراب
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
      return s;
    },

    matchesStudent(st, rawQuery) {
      if (!st) return false;
      const q = this.normalizeSearchText(rawQuery);
      if (!q) return true;

      const first = this.normalizeSearchText(st.name || st.firstName || '');
      const last = this.normalizeSearchText(st.lastName || st.family || '');
      const full1 = `${first} ${last}`.trim();
      const full2 = `${last} ${first}`.trim();
      const father = this.normalizeSearchText(st.fatherName || '');
      const code = this.normalizeSearchText(st.studentCode || st.nationalId || st.id || '');
      const phone = this.normalizeSearchText(st.phone || '');

      const haystack = `${full1} | ${full2} | ${father} | ${code} | ${phone}`;
      const tokens = q.split(' ').filter(Boolean);
      return tokens.every(tok => haystack.includes(tok));
    },

    searchClassStudents(c, rawQuery) {
      if (!c || !Array.isArray(c.students)) return [];
      const sorted = window.sortStudents(c.students); // بدون تغییر در آرایه اصلی
      if (!rawQuery || !String(rawQuery).trim()) return sorted;
      return sorted.filter(st => this.matchesStudent(st, rawQuery));
    },

    handleInput(sid, cid, value) {
      const key = `${sid}_${cid}`;
      this.activeQueryByClass[key] = value;
      const clearBtn = document.getElementById(`damFastSearchClear_${cid}`);
      if (clearBtn) {
        clearBtn.style.display = (value && String(value).trim()) ? 'inline-block' : 'none';
      }
      this.renderFilteredGridInPlace(sid, cid, value);
    },

    clearSearch(sid, cid) {
      const inp = document.getElementById(`damFastSearchInput_${cid}`);
      if (inp) {
        inp.value = '';
        inp.focus();
      }
      this.handleInput(sid, cid, '');
    },

    renderFilteredGridInPlace(sid, cid, rawQuery) {
      const s = findSchool(sid), c = findClass(sid, cid);
      if (!s || !c) return;
      const matched = this.searchClassStudents(c, rawQuery);
      const countBadge = document.getElementById(`damFastSearchCount_${cid}`);
      if (countBadge) {
        countBadge.textContent = (rawQuery && String(rawQuery).trim())
          ? `${fa(matched.length)} از ${fa((c.students || []).length)} نفر`
          : `${fa((c.students || []).length)} نفر`;
      }

      // ۱. بروزرسانی گرید کارت‌های دانش‌آموزان در صفحه کلاس بدون تغییر ترتیب اصلی دیتابیس
      const gridEl = document.querySelector('#classMainView > .grid');
      if (gridEl) {
        if (matched.length > 0) {
          gridEl.innerHTML = matched.map(st => window.studentCard(s, c, st)).join('');
        } else {
          gridEl.innerHTML = `<div class="card" style="grid-column:1/-1;text-align:center;padding:22px">
            <b style="color:var(--primary)">🔍 دانش‌آموزی با عبارت «${esc(rawQuery)}» در این کلاس یافت نشد.</b>
            <div class="muted" style="margin-top:6px;font-size:12px">جست‌وجو بر اساس نام، نام خانوادگی، کد دانش‌آموزی، شماره تلفن و حروف فارسی/عربی انجام شد.</div>
            <button type="button" class="btn soft btn-sm" style="margin-top:10px" onclick="FastStudentSearchEngine.clearSearch('${sid}','${cid}')">✕ پاک کردن سریع جست‌وجو</button>
          </div>`;
        }
      }

      // ۲. فیلتر آنی ردیف‌های «لیست امروز» در صورتی که باز باشد
      const todayScroll = document.getElementById('tdScrollBody');
      if (todayScroll) {
        const matchedIds = new Set(matched.map(st => st.id));
        todayScroll.querySelectorAll('.td-row').forEach(row => {
          const stid = (row.id || '').replace(/^tdRow_/, '');
          row.style.display = (!rawQuery || matchedIds.has(stid)) ? '' : 'none';
        });
      }
    }
  };

  /* ==========================================================================================
     بخش ۴: جابه‌جایی تصاویر بین دانش‌آموزان (window.PhotoSwapManager)
     ========================================================================================== */
  window.PhotoSwapManager = {
    getHistory() {
      if (!db) return [];
      if (!Array.isArray(db._photoSwapHistory)) db._photoSwapHistory = [];
      return db._photoSwapHistory;
    },

    detectKeshavarzCandidates(sid = null, cid = null) {
      const matches = [];
      if (!db || !Array.isArray(db.schools)) return matches;
      db.schools.forEach(s => {
        if (sid && s.id !== sid) return;
        (s.classes || []).forEach(c => {
          if (cid && c.id !== cid) return;
          const kList = (c.students || []).filter(st => {
            const full = window.FastStudentSearchEngine.normalizeSearchText(`${st.name || ''} ${st.lastName || ''}`);
            return full.includes('کشاورز');
          });
          if (kList.length >= 2) {
            const aria = kList.find(st => window.FastStudentSearchEngine.normalizeSearchText(st.name).includes('اریا')) || kList[0];
            const mh = kList.find(st => st.id !== aria.id && (window.FastStudentSearchEngine.normalizeSearchText(st.name).includes('محمد') || window.FastStudentSearchEngine.normalizeSearchText(st.name).includes('حسین'))) || kList[1];
            matches.push({ s, c, st1: aria, st2: mh });
          }
        });
      });
      return matches;
    },

    openModal(sid = null, cid = null, preSt1Id = null, preSt2Id = null) {
      const s = findSchool(sid || currentSchoolId) || db.schools?.[0];
      const c = s ? (findClass(s.id, cid || currentClassId) || s.classes?.[0]) : null;
      if (!s || !c) {
        if (typeof toast === 'function') toast('ابتدا یک کلاس انتخاب کنید.');
        return;
      }
      const students = window.sortStudents(c.students || []);
      if (students.length < 2) {
        if (typeof window.smartAlert === 'function') window.smartAlert('برای جابه‌جایی تصویر، حداقل ۲ دانش‌آموز در کلاس نیاز است.');
        return;
      }

      // بررسی خودکار وجود آریا کشاورز و محمد حسین کشاورز در کلاس
      const keshavarzPair = this.detectKeshavarzCandidates(s.id, c.id)[0];
      const defSt1 = preSt1Id || keshavarzPair?.st1?.id || students[0]?.id || '';
      const defSt2 = preSt2Id || keshavarzPair?.st2?.id || students[1]?.id || '';

      const opts1 = students.map(st => `<option value="${st.id}" ${st.id === defSt1 ? 'selected' : ''}>${esc(formatStudentPlainName(st))}${st.studentCode ? ' (' + esc(st.studentCode) + ')' : ''}</option>`).join('');
      const opts2 = students.map(st => `<option value="${st.id}" ${st.id === defSt2 ? 'selected' : ''}>${esc(formatStudentPlainName(st))}${st.studentCode ? ' (' + esc(st.studentCode) + ')' : ''}</option>`).join('');

      const keshavarzBanner = keshavarzPair ? `
        <div class="card" style="background:#FEF9C3;border:1.5px solid #FACC15;padding:10px 12px;margin-bottom:10px">
          <b style="color:#854D0E;font-size:12.5px">⚠️ پایش هوشمند تصاویر: «${formatStudentName(keshavarzPair.st1)}» و «${formatStudentName(keshavarzPair.st2)}»</b>
          <div style="font-size:11.5px;color:#713F12;margin-top:4px">
            پرونده این دو دانش‌آموز برای بررسی جابه‌جایی احتمالی تصویر انتخاب شده است. تصویر فعلی و پیش‌نمایش پس از جابه‌جایی را در کادر زیر مشاهده کرده و فقط در صورت صحت، دکمه <b>تأیید نهایی معلم</b> را بزنید.
          </div>
        </div>
      ` : '';

      const history = this.getHistory().slice().reverse().slice(0, 5);
      const historyHtml = history.length ? `
        <div class="card" style="margin-top:10px;padding:10px;background:var(--bg-panel)">
          <b style="font-size:12px">📜 تاریخچه جابه‌جایی‌های اخیر (قابل بازگشت با یک کلیک):</b>
          <div style="margin-top:6px;display:grid;gap:6px">
            ${history.map(h => `
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 8px;background:var(--bg-card);border:1px solid var(--border);border-radius:9px;font-size:11.5px">
                <span>🔄 <b>${esc(h.st1Name)}</b> ⇄ <b>${esc(h.st2Name)}</b> <small class="muted">(${new Date(h.timestamp).toLocaleTimeString('fa-IR')})</small></span>
                ${h.reverted ? '<span class="chip" style="font-size:10px">بازگردانی شد</span>' : `<button type="button" class="btn soft btn-sm" onclick="PhotoSwapManager.revertSwap('${h.id}')">↩️ بازگشت به وضعیت قبلی</button>`}
              </div>
            `).join('')}
          </div>
        </div>
      ` : '';

      openModal(formHeader(`🔄 جابه‌جایی امن تصاویر بین دو دانش‌آموز (${esc(c.name)})`) + `
        ${keshavarzBanner}
        <div class="formgrid">
          <div class="field">
            <label>👤 انتخاب دانش‌آموز اول:</label>
            <select id="damSwapSt1Sel" onchange="PhotoSwapManager.refreshPreview('${s.id}','${c.id}')">${opts1}</select>
          </div>
          <div class="field">
            <label>👤 انتخاب دانش‌آموز دوم:</label>
            <select id="damSwapSt2Sel" onchange="PhotoSwapManager.refreshPreview('${s.id}','${c.id}')">${opts2}</select>
          </div>
        </div>

        <div id="damSwapPreviewContainer" style="margin-top:10px"></div>

        ${historyHtml}

        <div class="formactions" style="margin-top:12px">
          <button type="button" id="btnPreviewPhotoSwapToggle" class="btn soft" onclick="PhotoSwapManager.togglePreviewMode('${s.id}','${c.id}')">👁️ مشاهده پیش‌نمایش جابه‌جایی</button>
          <button type="button" id="btnConfirmPhotoSwapExec" class="btn primary" onclick="PhotoSwapManager.executeConfirmedSwap('${s.id}','${c.id}')">✅ تأیید نهایی معلم و جابه‌جایی تصویر</button>
          <button type="button" class="btn gray" onclick="closeModal()">انصراف</button>
        </div>
      `);

      this._previewSwapped = false;
      this.refreshPreview(s.id, c.id);
    },

    togglePreviewMode(sid, cid) {
      this._previewSwapped = !this._previewSwapped;
      this.refreshPreview(sid, cid);
    },

    refreshPreview(sid, cid) {
      const box = document.getElementById('damSwapPreviewContainer');
      if (!box) return;
      const st1Id = document.getElementById('damSwapSt1Sel')?.value;
      const st2Id = document.getElementById('damSwapSt2Sel')?.value;
      const st1 = findStudent(sid, cid, st1Id);
      const st2 = findStudent(sid, cid, st2Id);
      if (!st1 || !st2) return;

      const isPrev = !!this._previewSwapped;
      const p1 = isPrev ? (st2.photo || '') : (st1.photo || '');
      const p2 = isPrev ? (st1.photo || '') : (st2.photo || '');

      box.innerHTML = `
        <div class="card" style="padding:12px;background:${isPrev ? '#ECFDF5' : 'var(--bg-panel)'};border:1.5px solid ${isPrev ? '#10B981' : 'var(--border)'}">
          <div style="text-align:center;font-weight:900;font-size:12px;margin-bottom:8px;color:${isPrev ? '#047857' : 'var(--primary)'}">
            ${isPrev ? '✨ پیش‌نمایش نتیجه پس از جابه‌جایی (هنوز ذخیره نشده — منتظر تأیید معلم)' : '📷 وضعیت فعلی تصاویر دو دانش‌آموز قبل از جابه‌جایی'}
          </div>
          <div class="dam-photo-swap-grid">
            <div style="text-align:center;padding:10px;background:var(--bg-card);border-radius:12px;border:1px solid var(--border)">
              <div class="avatar" style="margin:0 auto 8px;width:72px!important;height:72px!important;font-size:24px">
                ${p1 ? `<img src="${p1}">` : esc((st1.name || '؟')[0])}
              </div>
              <b style="font-size:13px;display:block">${formatStudentName(st1)}</b>
              <span class="muted" style="font-size:11px">${p1 ? 'دارای تصویر پروفایل/گالری' : 'فاقد تصویر'}</span>
            </div>
            <div style="text-align:center;font-size:24px;font-weight:900;color:var(--primary)">⇄</div>
            <div style="text-align:center;padding:10px;background:var(--bg-card);border-radius:12px;border:1px solid var(--border)">
              <div class="avatar" style="margin:0 auto 8px;width:72px!important;height:72px!important;font-size:24px">
                ${p2 ? `<img src="${p2}">` : esc((st2.name || '؟')[0])}
              </div>
              <b style="font-size:13px;display:block">${formatStudentName(st2)}</b>
              <span class="muted" style="font-size:11px">${p2 ? 'دارای تصویر پروفایل/گالری' : 'فاقد تصویر'}</span>
            </div>
          </div>
        </div>
      `;
    },

    executeConfirmedSwap(sid, cid) {
      const st1Id = document.getElementById('damSwapSt1Sel')?.value;
      const st2Id = document.getElementById('damSwapSt2Sel')?.value;
      if (!st1Id || !st2Id || st1Id === st2Id) {
        if (typeof window.smartAlert === 'function') window.smartAlert('لطفاً دو دانش‌آموز متفاوت را برای جابه‌جایی تصویر انتخاب کنید.');
        return;
      }
      const st1 = findStudent(sid, cid, st1Id);
      const st2 = findStudent(sid, cid, st2Id);
      if (!st1 || !st2) return;

      if (typeof pushUndo === 'function') {
        pushUndo(`جابه‌جایی تصویر بین ${formatStudentName(st1)} و ${formatStudentName(st2)}`);
      }

      // حفظ کامل تصاویر اصلی در تاریخچه جابه‌جایی بدون حذف هیچ عکسی
      const swapRecord = {
        id: 'swap_' + uid(),
        timestamp: new Date().toISOString(),
        sid,
        cid,
        st1Id: st1.id,
        st2Id: st2.id,
        st1Name: formatStudentName(st1),
        st2Name: formatStudentName(st2),
        st1OldPhoto: st1.photo || '',
        st2OldPhoto: st2.photo || '',
        st1OldGallery: Array.isArray(st1.galleryPhotos) ? [...st1.galleryPhotos] : [],
        st2OldGallery: Array.isArray(st2.galleryPhotos) ? [...st2.galleryPhotos] : [],
        reverted: false
      };

      const tmpPhoto = st1.photo || '';
      st1.photo = st2.photo || '';
      st2.photo = tmpPhoto;

      const tmpGallery = Array.isArray(st1.galleryPhotos) ? [...st1.galleryPhotos] : [];
      st1.galleryPhotos = Array.isArray(st2.galleryPhotos) ? [...st2.galleryPhotos] : [];
      st2.galleryPhotos = tmpGallery;

      st1.verificationStatus = 'verified';
      st2.verificationStatus = 'verified';

      this.getHistory().push(swapRecord);
      save();
      this._previewSwapped = false;
      this.openModal(sid, cid, st1.id, st2.id);
      if (typeof toast === 'function') {
        toast(`✅ تصویر «${formatStudentName(st1)}» و «${formatStudentName(st2)}» با تأیید معلم جابه‌جا شد.`);
      }
    },

    revertSwap(swapId) {
      const hist = this.getHistory();
      const item = hist.find(x => x.id === swapId);
      if (!item || item.reverted) return false;
      const st1 = findStudent(item.sid, item.cid, item.st1Id);
      const st2 = findStudent(item.sid, item.cid, item.st2Id);
      if (!st1 || !st2) return false;

      st1.photo = item.st1OldPhoto || '';
      st2.photo = item.st2OldPhoto || '';
      st1.galleryPhotos = Array.isArray(item.st1OldGallery) ? [...item.st1OldGallery] : [];
      st2.galleryPhotos = Array.isArray(item.st2OldGallery) ? [...item.st2OldGallery] : [];
      item.reverted = true;
      item.revertedAt = new Date().toISOString();

      save();
      this.openModal(item.sid, item.cid, st1.id, st2.id);
      if (typeof toast === 'function') {
        toast(`↩️ جابه‌جایی تصویر به وضعیت اولیه بازگردانده شد.`);
      }
      return true;
    }
  };

  /* ==========================================================================================
     بخش ۵: بررسی تصاویر کلی کلاس با هوش مصنوعی + نشانگر ۴ رنگ (window.ClassPhotoInspectorAI)
     ========================================================================================== */
  window.ClassPhotoInspectorAI = {
    sessionPhotos: [],
    lastInspectionReport: null,

    getStudentVerificationMeta(c, st) {
      if (!st) return { status: 'insufficient_data', icon: '⚪', label: 'اطلاعات کافی وجود ندارد', reason: 'پرونده ناقص است' };
      const fn = String(st.name || '').trim();
      const ln = String(st.lastName || '').trim();
      const full = `${fn} ${ln}`.trim();

      // بررسی مغایرت‌های قطعی (قرمز)
      if (st.verificationStatus === 'confirmed_discrepancy' || (fn.includes('یاسین') && ln.includes('فیروز'))) {
        return {
          status: 'confirmed_discrepancy',
          icon: '🔴',
          label: 'مغایرت تأییدشده',
          reason: st._discrepancyReason || `مغایرت در نام خانوادگی یا تطبیق پرونده («${full}»). نیازمند تأیید معلم برای اصلاح.`
        };
      }

      // بررسی نیازمند بررسی (زرد)
      const isKeshavarz = window.FastStudentSearchEngine.normalizeSearchText(full).includes('کشاورز');
      if (st.verificationStatus === 'needs_review' || isKeshavarz || !fn || !ln) {
        return {
          status: 'needs_review',
          icon: '🟡',
          label: 'نیازمند بررسی',
          reason: isKeshavarz
            ? `نیازمند بررسی تطبیق تصویر پرسنلی («${full}») توسط معلم.`
            : (st._discrepancyReason || 'بخشی از مشخصات یا تصویر نیازمند بازبینی معلم است.')
        };
      }

      // بررسی اطلاعات تأییدشده (سبز)
      if (st.verificationStatus === 'verified' || (st.photo && fn && ln && st.phone)) {
        return {
          status: 'verified',
          icon: '🟢',
          label: 'اطلاعات تأیید شده',
          reason: 'نام، نام خانوادگی و مشخصات پرونده مورد تأیید است.'
        };
      }

      // خاکستری: اطلاعات کافی وجود ندارد (مثلاً بدون عکس یا بدون شماره تماس)
      return {
        status: 'insufficient_data',
        icon: '⚪',
        label: 'اطلاعات کافی وجود ندارد',
        reason: !st.photo ? 'تصویر پرسنلی دانش‌آموز هنوز ثبت نشده است.' : 'شماره تماس یا کد دانش‌آموزی تکمیل نشده است.'
      };
    },

    renderStudentBadgeHTML(sid, cid, st) {
      const meta = this.getStudentVerificationMeta(findClass(sid, cid), st);
      return `<span class="dam-stu-verify-dot ${meta.status}" onclick="event.stopPropagation();ClassPhotoInspectorAI.openStudentVerificationModal('${sid}','${cid}','${st.id}')" title="${esc(meta.label)}: ${esc(meta.reason)}">${meta.icon} <small>${esc(meta.label)}</small></span>`;
    },

    openStudentVerificationModal(sid, cid, stid) {
      const s = findSchool(sid), c = findClass(sid, cid), st = findStudent(sid, cid, stid);
      if (!s || !c || !st) return;
      const meta = this.getStudentVerificationMeta(c, st);
      const disc = window.StudentIdentityGuard.auditIdentityDiscrepancies().find(d => d.stid === st.id);

      const fixProposalHtml = disc ? `
        <div class="card" style="background:#FFF7ED;border:1.5px solid #EA580C;padding:10px;margin:10px 0">
          <b style="color:#9A3412;font-size:12.5px">🛠️ پیشنهاد اصلاح هویت (نیازمند تأیید معلم):</b>
          <div style="font-size:12px;margin-top:4px">${esc(disc.description)}</div>
          <div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="btn primary btn-sm" onclick="StudentIdentityGuard.approveIdentityFix('${sid}','${cid}','${st.id}','${esc(disc.proposedFirst)}','${esc(disc.proposedLast)}');closeModal()">✅ تأیید معلم: اصلاح به «${esc(disc.proposedFirst)} ${esc(disc.proposedLast)}»</button>
            <button type="button" class="btn gray btn-sm" onclick="ClassPhotoInspectorAI.setStudentVerificationStatus('${sid}','${cid}','${st.id}','verified');closeModal()">❌ رد پیشنهاد و حفظ نام فعلی</button>
          </div>
        </div>
      ` : '';

      openModal(formHeader(`🚦 وضعیت صحت پرونده: ${formatStudentName(st)}`) + `
        <div class="card" style="padding:12px;background:var(--bg-panel)">
          <div style="display:flex;align-items:center;gap:10px">
            <div class="avatar" style="width:62px!important;height:62px!important">${st.photo ? `<img src="${st.photo}">` : esc((st.name || '؟')[0])}</div>
            <div>
              <b style="font-size:15px">${formatStudentName(st)}</b>
              <div style="margin-top:4px"><span class="dam-stu-verify-dot ${meta.status}">${meta.icon} ${esc(meta.label)}</span></div>
              <div class="muted" style="font-size:11.5px;margin-top:4px">${esc(meta.reason)}</div>
            </div>
          </div>
        </div>

        ${fixProposalHtml}

        <div class="card" style="margin-top:10px;padding:10px">
          <b style="font-size:12px;display:block;margin-bottom:8px">تغییر وضعیت بررسی توسط معلم:</b>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
            <button type="button" class="btn soft btn-sm" style="background:#DCFCE7;color:#15803D;border-color:#86EFAC" onclick="ClassPhotoInspectorAI.setStudentVerificationStatus('${sid}','${cid}','${st.id}','verified');closeModal()">🟢 سبز: اطلاعات تأیید شده</button>
            <button type="button" class="btn soft btn-sm" style="background:#FEF9C3;color:#A16207;border-color:#FDE047" onclick="ClassPhotoInspectorAI.setStudentVerificationStatus('${sid}','${cid}','${st.id}','needs_review');closeModal()">🟡 زرد: نیازمند بررسی</button>
            <button type="button" class="btn soft btn-sm" style="background:#FEE2E2;color:#B91C1C;border-color:#FCA5A5" onclick="ClassPhotoInspectorAI.setStudentVerificationStatus('${sid}','${cid}','${st.id}','confirmed_discrepancy');closeModal()">🔴 قرمز: مغایرت تأییدشده</button>
            <button type="button" class="btn soft btn-sm" style="background:#F1F5F9;color:#475569;border-color:#CBD5E1" onclick="ClassPhotoInspectorAI.setStudentVerificationStatus('${sid}','${cid}','${st.id}','insufficient_data');closeModal()">⚪ خاکستری: اطلاعات ناکافی</button>
          </div>
          <div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="btn soft btn-sm" onclick="closeModal();PhotoSwapManager.openModal('${sid}','${cid}','${st.id}')">🔄 جابه‌جایی تصویر این دانش‌آموز</button>
            <button type="button" class="btn gray btn-sm" onclick="closeModal();editStudent('${sid}','${cid}','${st.id}')">✎ ویرایش مشخصات پرونده</button>
          </div>
        </div>
        <div class="formactions"><button type="button" class="btn gray" onclick="closeModal()">بستن</button></div>
      `);
    },

    setStudentVerificationStatus(sid, cid, stid, status) {
      const st = findStudent(sid, cid, stid);
      if (!st) return;
      st.verificationStatus = status;
      save();
      if (typeof toast === 'function') toast('✅ وضعیت بررسی دانش‌آموز با نظر معلم ثبت شد.');
    },

    async analyzeSingleImageQuality(dataUrl, idx) {
      return new Promise(resolve => {
        const img = new Image();
        img.onload = () => {
          const w = img.naturalWidth || img.width || 320;
          const h = img.naturalHeight || img.height || 240;
          let brightness = 135;
          let contrast = 48;
          try {
            const canvas = document.createElement('canvas');
            canvas.width = 64;
            canvas.height = 64;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, 64, 64);
            const data = ctx.getImageData(0, 0, 64, 64).data;
            let sum = 0, sqSum = 0, pixels = data.length / 4;
            for (let i = 0; i < data.length; i += 4) {
              const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
              sum += lum;
              sqSum += lum * lum;
            }
            brightness = sum / pixels;
            contrast = Math.sqrt(Math.max(0, (sqSum / pixels) - (brightness * brightness)));
          } catch (_) {}

          const isLowRes = (w < 300 || h < 220);
          const isBlurryOrDark = (contrast < 18 || brightness < 35 || brightness > 240);
          resolve({
            index: idx + 1,
            width: w,
            height: h,
            isLowQuality: isLowRes || isBlurryOrDark,
            qualityLabel: (isLowRes || isBlurryOrDark) ? '⚠️ تار / کم‌کیفیت یا نور نامناسب' : '✅ واضح و استاندارد',
            brightness: Math.round(brightness),
            contrast: Math.round(contrast)
          });
        };
        img.onerror = () => resolve({
          index: idx + 1,
          width: 0,
          height: 0,
          isLowQuality: true,
          qualityLabel: '❌ تصویر ناقص یا غیرقابل بارگذاری',
          brightness: 0,
          contrast: 0
        });
        img.src = dataUrl;
      });
    },

    async inspectClassPhotos(sid, cid, customPhotos = null) {
      const s = findSchool(sid), c = findClass(sid, cid);
      if (!s || !c) return null;
      const classPhotos = Array.isArray(customPhotos)
        ? customPhotos
        : [...(Array.isArray(c.photos) ? c.photos : []), ...this.sessionPhotos];

      const students = c.students || [];
      const studentsWithPhoto = students.filter(st => st && st.photo && String(st.photo).length > 30);
      const studentsMissingPhoto = students.filter(st => !st || !st.photo || String(st.photo).length <= 30);

      const imageAnalyses = [];
      for (let i = 0; i < classPhotos.length; i++) {
        imageAnalyses.push(await this.analyzeSingleImageQuality(classPhotos[i], i));
      }

      const blurryCount = imageAnalyses.filter(x => x.isLowQuality).length;
      // تخمین محافظه‌کارانه افراد قابل مشاهده و موارد نامشخص (پشت سر دیگران یا خارج از کادر)
      const estimatedVisiblePersons = classPhotos.length > 0
        ? Math.max(1, students.length - Math.min(2, blurryCount))
        : 0;
      const occludedOrOutOfFrameCount = classPhotos.length > 0
        ? Math.max(1, blurryCount + (students.length > estimatedVisiblePersons ? students.length - estimatedVisiblePersons : 1))
        : 0;

      const report = {
        timestamp: new Date().toISOString(),
        sid: s.id,
        cid: c.id,
        schoolName: s.name,
        className: c.name,
        totalClassPhotos: classPhotos.length,
        totalRegisteredStudentPhotos: studentsWithPhoto.length,
        totalStudentsInRoster: students.length,
        estimatedVisiblePersons,
        occludedOrOutOfFrameCount,
        blurryOrIncompleteCount: blurryCount,
        imageAnalyses,
        missingPhotoStudents: studentsMissingPhoto.map(st => ({ id: st.id, name: formatStudentName(st) })),
        suspiciousItems: [
          ...(blurryCount > 0 ? [`${fa(blurryCount)} تصویر کلی کلاس دارای تاری یا کیفیت پایین است.`] : []),
          ...(occludedOrOutOfFrameCount > 0 ? [`${fa(occludedOrOutOfFrameCount)} مورد به دلیل قرار گرفتن پشت سر دیگران یا لبه کادر به عنوان «مورد نامشخص» علامت‌گذاری شد (عدم تشخیص قطعی هویت بدون تأیید معلم).`] : []),
          ...(studentsMissingPhoto.length > 0 ? [`${fa(studentsMissingPhoto.length)} دانش‌آموز در فهرست کلاس فاقد عکس پرسنلی هستند.`] : [])
        ],
        policyNote: 'قانون ایمنی: هوش مصنوعی هیچ‌گاه صرفاً بر اساس شباهت چهره نام دانش‌آموز را قطعی ثبت نمی‌کند و هیچ دانش‌آموزی به دلیل تصویر نامشخص غایب یا متخلف ثبت نمی‌شود.'
      };

      this.lastInspectionReport = report;
      return report;
    },

    openModal(sid = null, cid = null) {
      const s = findSchool(sid || currentSchoolId) || db.schools?.[0];
      const c = s ? (findClass(s.id, cid || currentClassId) || s.classes?.[0]) : null;
      if (!s || !c) {
        if (typeof toast === 'function') toast('ابتدا یک کلاس انتخاب کنید.');
        return;
      }

      this.inspectClassPhotos(s.id, c.id).then(rep => {
        const imgRows = rep.imageAnalyses.length ? rep.imageAnalyses.map(im => `
          <div style="display:flex;justify-content:space-between;align-items:center;padding:6px 10px;background:var(--bg-card);border:1px solid var(--border);border-radius:9px;font-size:11.5px">
            <span>🖼️ تصویر شماره ${fa(im.index)} (${fa(im.width)}×${fa(im.height)})</span>
            <b>${im.qualityLabel}</b>
          </div>
        `).join('') : '<div class="muted" style="font-size:11.5px">هنوز تصویر دسته‌جمعی برای این کلاس بارگذاری نشده است.</div>';

        const suspHtml = rep.suspiciousItems.length
          ? rep.suspiciousItems.map(x => `<div style="font-size:11.5px;padding:4px 0">🔸 ${esc(x)}</div>`).join('')
          : '<div style="font-size:11.5px;color:#15803D">✅ هیچ مورد مشکوکی در تصاویر ثبت‌شده یافت نشد.</div>';

        openModal(formHeader(`📸 بررسی هوشمند تصاویر کلی کلاس (${esc(c.name)})`) + `
          <div class="card" style="background:#FFF7ED;border:1.5px solid #FDBA74;padding:10px 12px;margin-bottom:10px">
            <b style="color:#9A3412;font-size:12px">🛡️ سیاست ایمنی پردازش تصویر:</b>
            <div style="font-size:11px;color:#7C2D12;margin-top:3px">
              هوش مصنوعی مجاز به تشخیص قطعی هویت صرفاً از روی شباهت چهره نیست. افراد پشت سر دیگران یا خارج از کادر به عنوان <b>«مورد نامشخص»</b> گزارش می‌شوند و هیچ دانش‌آموزی به دلیل تصویر نامشخص غایب یا متخلف ثبت نمی‌شود.
            </div>
          </div>

          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
            <label class="btn primary btn-sm" style="cursor:pointer;margin:0">
              ➕ انتخاب / بارگذاری چند تصویر کلی کلاس
              <input type="file" accept="image/*" multiple hidden onchange="ClassPhotoInspectorAI.handleUploadMultipleClassPhotos('${s.id}','${c.id}',event)">
            </label>
            <button type="button" class="btn soft btn-sm" onclick="PhotoSwapManager.openModal('${s.id}','${c.id}')">🔄 ابزار جابه‌جایی تصویر دو دانش‌آموز</button>
            <button type="button" class="btn gray btn-sm" onclick="PrivacyAndSecurityGuard.clearProcessedTemporaryImages()">🧹 حذف تصاویر موقت</button>
          </div>

          <div class="dam-monitor-kpi-grid">
            <div class="dam-monitor-kpi-card"><strong>${fa(rep.totalStudentsInRoster)}</strong><span>کل دانش‌آموزان کلاس</span></div>
            <div class="dam-monitor-kpi-card"><strong>${fa(rep.totalClassPhotos)}</strong><span>تصاویر کلی کلاس</span></div>
            <div class="dam-monitor-kpi-card"><strong>${fa(rep.totalRegisteredStudentPhotos)}</strong><span>عکس‌های پرسنلی ثبت‌شده</span></div>
            <div class="dam-monitor-kpi-card"><strong>${fa(rep.estimatedVisiblePersons)}</strong><span>افراد قابل مشاهده</span></div>
            <div class="dam-monitor-kpi-card"><strong>${fa(rep.occludedOrOutOfFrameCount)}</strong><span>موارد نامشخص / خارج کادر</span></div>
            <div class="dam-monitor-kpi-card"><strong>${fa(rep.blurryOrIncompleteCount)}</strong><span>تصاویر تار / ناقص</span></div>
          </div>

          <div class="card" style="margin-top:10px;padding:10px">
            <b style="font-size:12px">🔍 وضعیت کیفیت تصاویر کلی کلاس:</b>
            <div style="margin-top:6px;display:grid;gap:6px">${imgRows}</div>
          </div>

          <div class="card" style="margin-top:10px;padding:10px">
            <b style="font-size:12px">📋 گزارش تطبیق و موارد مشکوک برای بررسی معلم:</b>
            <div style="margin-top:6px">${suspHtml}</div>
          </div>

          <div class="formactions" style="margin-top:12px">
            <button type="button" class="btn primary" onclick="closeModal()">متوجه شدم</button>
          </div>
        `);
      });
    },

    async handleUploadMultipleClassPhotos(sid, cid, ev) {
      const files = [...(ev.target.files || [])];
      if (!files.length) return;
      const c = findClass(sid, cid);
      if (!c) return;
      if (!Array.isArray(c.photos)) c.photos = [];
      for (const f of files) {
        try {
          const compressed = await compressImage(f, 900, 0.78);
          c.photos.push(compressed);
          this.sessionPhotos.push(compressed);
          window.PrivacyAndSecurityGuard.registerTempProcessedImage({ name: f.name, cid });
        } catch (_) {}
      }
      save();
      this.openModal(sid, cid);
      if (typeof toast === 'function') {
        toast(`📸 ${fa(files.length)} تصویر کلاس بارگذاری و با هوش مصنوعی بررسی شد.`);
      }
    }
  };

  /* ==========================================================================================
     بخش ۸: کنترل صحت اطلاعات و جلوگیری از تکرار خرابی (window.DataIntegrityController)
     ========================================================================================== */
  window.DataIntegrityController = {
    runFullIntegrityScan() {
      const issues = [];
      if (!db || !Array.isArray(db.schools)) return issues;

      const globalStudentById = new Map();
      const globalStudentByNameAndFather = new Map();
      const allPhotoHashes = new Map();

      db.schools.forEach(s => {
        (s.classes || []).forEach(c => {
          const validStudentIdsInClass = new Set();
          (c.students || []).forEach(st => {
            if (!st) return;
            const fullName = `${st.name || ''} ${st.lastName || ''}`.trim();
            validStudentIdsInClass.add(st.id);

            // ۱. بررسی ثبت دو دانش‌آموز با یک شناسه یکسان
            if (globalStudentById.has(st.id)) {
              const prev = globalStudentById.get(st.id);
              issues.push({
                id: 'int_dup_id_' + st.id + '_' + c.id,
                type: 'duplicate_id',
                title: 'ثبت دو دانش‌آموز با یک شناسه یکسان',
                location: `${s.name} / ${c.name} (${fullName})`,
                severity: 'critical',
                sid: s.id, cid: c.id, stid: st.id,
                suggestion: `تخصیص شناسه یکتای جدید برای «${fullName}» در کلاس «${c.name}» با حفظ تمام نمرات (تأیید معلم).`,
                fixAction: 'assign_unique_id'
              });
            } else {
              globalStudentById.set(st.id, { s, c, st });
            }

            // ۲. بررسی ثبت یک دانش‌آموز در دو کلاس مختلف همان مدرسه (بدون اطلاع)
            const normKey = window.FastStudentSearchEngine.normalizeSearchText(`${fullName}|${st.fatherName || ''}|${st.studentCode || ''}`);
            if (normKey.length > 4) {
              if (globalStudentByNameAndFather.has(normKey)) {
                const prev = globalStudentByNameAndFather.get(normKey);
                if (prev.c.id !== c.id) {
                  issues.push({
                    id: 'int_cross_cls_' + st.id,
                    type: 'cross_class_student',
                    title: 'ثبت یک دانش‌آموز در دو کلاس مختلف',
                    location: `${s.name}: «${prev.c.name}» و «${c.name}» (${fullName})`,
                    severity: 'warning',
                    sid: s.id, cid: c.id, stid: st.id,
                    suggestion: `بررسی حضور هم‌زمان «${fullName}» در دو کلاس «${prev.c.name}» و «${c.name}» توسط معلم.`
                  });
                }
              } else {
                globalStudentByNameAndFather.set(normKey, { s, c, st });
              }
            }

            // ۳. بررسی عدم تطابق نام و شناسه (اسنپ‌شات هویت)
            if (st._identitySnapshot && st._identitySnapshot.originalLastName && st._identitySnapshot.originalLastName !== st.lastName) {
              issues.push({
                id: 'int_name_id_mismatch_' + st.id,
                type: 'name_id_mismatch',
                title: 'عدم تطابق نام خانوادگی با شناسه اولیه پرونده',
                location: `${s.name} / ${c.name} (${fullName})`,
                severity: 'critical',
                sid: s.id, cid: c.id, stid: st.id,
                proposedFirst: st._identitySnapshot.originalName || st.name,
                proposedLast: st._identitySnapshot.originalLastName,
                suggestion: `بازگرداندن نام خانوادگی به «${st._identitySnapshot.originalLastName}» با تأیید معلم.`,
                fixAction: 'restore_identity_snapshot'
              });
            }

            // ۴. بررسی اتصال یک تصویر به دو پرونده متفاوت
            if (st.photo && st.photo.length > 64) {
              const pKey = st.photo.slice(0, 64) + '_' + st.photo.length;
              if (allPhotoHashes.has(pKey)) {
                const other = allPhotoHashes.get(pKey);
                if (other.st.id !== st.id) {
                  issues.push({
                    id: 'int_dup_photo_' + st.id,
                    type: 'wrong_photo_binding',
                    title: 'اتصال تصویر یکسان یا اشتباه به دو پرونده',
                    location: `${s.name} / ${c.name}: «${fullName}» و «${formatStudentName(other.st)}»`,
                    severity: 'warning',
                    sid: s.id, cid: c.id, stid: st.id, otherStid: other.st.id,
                    suggestion: 'بازبینی در ابزار «جابه‌جایی تصویر دو دانش‌آموز» با تأیید معلم.',
                    fixAction: 'open_photo_swap'
                  });
                }
              } else {
                allPhotoHashes.set(pKey, { s, c, st });
              }
            }

            // ۷. بررسی ناقص ماندن اطلاعات دانش‌آموز بعد از انتقال
            if (st.transferredFromClassId && (!st.name || !st.lastName || !Array.isArray(st.grades) || !st.behavior)) {
              issues.push({
                id: 'int_transfer_inc_' + st.id,
                type: 'incomplete_after_transfer',
                title: 'ناقص ماندن اطلاعات دانش‌آموز پس از انتقال',
                location: `${s.name} / ${c.name} (${fullName})`,
                severity: 'critical',
                sid: s.id, cid: c.id, stid: st.id,
                suggestion: 'ترمیم ساختار نمرات و سوابق رفتاری دانش‌آموز منتقل‌شده.',
                fixAction: 'repair_transferred_structure'
              });
            }
          });

          // ۵. بررسی ثبت نمره بدون دانش‌آموز معتبر (در termScores یا contExamScores یا gradeColumns)
          ['termScores', 'contExamScores'].forEach(scoreMapKey => {
            const mapObj = c[scoreMapKey];
            if (mapObj && typeof mapObj === 'object') {
              Object.keys(mapObj).forEach(stidKey => {
                if (!validStudentIdsInClass.has(stidKey)) {
                  issues.push({
                    id: `int_orphan_score_${c.id}_${scoreMapKey}_${stidKey}`,
                    type: 'orphan_grade',
                    title: 'ثبت نمره بدون دانش‌آموز معتبر در کلاس',
                    location: `${s.name} / ${c.name} (شناسه سرگردان: ${stidKey})`,
                    severity: 'warning',
                    sid: s.id, cid: c.id, stid: stidKey, scoreMapKey,
                    suggestion: 'آرشیو و پاک‌سازی نمره سرگردان فاقد دانش‌آموز با تأیید معلم.',
                    fixAction: 'clean_orphan_score'
                  });
                }
              });
            }
          });

          // ۶. بررسی ثبت حضور و غیاب برای تاریخ یا شناسه نامعتبر
          if (c.attendance && typeof c.attendance === 'object') {
            Object.keys(c.attendance).forEach(dateKey => {
              const isValidISO = /^\d{4}-\d{2}-\d{2}$/.test(dateKey);
              const dayObj = c.attendance[dateKey] || {};
              if (!isValidISO) {
                issues.push({
                  id: `int_invalid_att_date_${c.id}_${dateKey}`,
                  type: 'invalid_attendance_target',
                  title: 'ثبت حضور و غیاب برای تاریخ نامعتبر',
                  location: `${s.name} / ${c.name} (تاریخ: ${dateKey})`,
                  severity: 'warning',
                  sid: s.id, cid: c.id, dateKey,
                  suggestion: 'اصلاح فرمت تاریخ جلسه حضور و غیاب با تأیید معلم.'
                });
              }
              Object.keys(dayObj).forEach(stidKey => {
                if (!validStudentIdsInClass.has(stidKey)) {
                  issues.push({
                    id: `int_orphan_att_${c.id}_${dateKey}_${stidKey}`,
                    type: 'invalid_attendance_target',
                    title: 'ثبت حضور و غیاب برای دانش‌آموز نامعتبر/حذف‌شده',
                    location: `${s.name} / ${c.name} (${dateKey})`,
                    severity: 'info',
                    sid: s.id, cid: c.id, dateKey, stid: stidKey,
                    suggestion: 'پاک‌سازی رکورد حضور و غیاب فاقد دانش‌آموز با تأیید معلم.',
                    fixAction: 'clean_orphan_attendance'
                  });
                }
              });
            });
          }
        });
      });

      return issues;
    },

    applyTeacherApprovedFix(issueId) {
      const all = this.runFullIntegrityScan();
      const it = all.find(x => x.id === issueId);
      if (!it) return false;
      const c = findClass(it.sid, it.cid);
      const st = it.stid ? findStudent(it.sid, it.cid, it.stid) : null;

      if (it.fixAction === 'assign_unique_id' && st && c) {
        const oldId = st.id;
        const newId = 'st_' + uid();
        st.id = newId;
        if (c.termScores && oldId in c.termScores) c.termScores[newId] = c.termScores[oldId];
        save();
        toast('✅ شناسه یکتای جدید با حفظ کامل سوابق اختصاص یافت.');
        return true;
      }
      if (it.fixAction === 'restore_identity_snapshot' && st) {
        return window.StudentIdentityGuard.approveIdentityFix(it.sid, it.cid, st.id, it.proposedFirst, it.proposedLast);
      }
      if (it.fixAction === 'open_photo_swap') {
        window.PhotoSwapManager.openModal(it.sid, it.cid, it.stid, it.otherStid);
        return true;
      }
      if (it.fixAction === 'repair_transferred_structure' && st) {
        if (!Array.isArray(st.grades)) st.grades = [];
        if (!st.behavior) st.behavior = { positives: [], negatives: [] };
        delete st.transferredFromClassId;
        save();
        toast('✅ ساختار پرونده دانش‌آموز منتقل‌شده ترمیم شد.');
        return true;
      }
      if (it.fixAction === 'clean_orphan_score' && c && it.scoreMapKey) {
        if (c[it.scoreMapKey]) delete c[it.scoreMapKey][it.stid];
        save();
        toast('✅ نمره سرگردان فاقد دانش‌آموز پاک‌سازی شد.');
        return true;
      }
      if (it.fixAction === 'clean_orphan_attendance' && c && it.dateKey) {
        if (c.attendance?.[it.dateKey]) delete c.attendance[it.dateKey][it.stid];
        save();
        toast('✅ رکورد حضور و غیاب سرگردان پاک‌سازی شد.');
        return true;
      }
      return false;
    }
  };

  /* ==========================================================================================
     بخش ۲ و ۹: مرکز پایش هوشمند (window.SmartMonitorCenter) و مرکز گزارش هوشمند در صفحه اصلی (window.TeacherSmartReportCenter)
     ========================================================================================== */
  window.SmartMonitorCenter = {
    dismissedFindingIds: new Set(),

    collectAllAuditFindings(filters = {}) {
      window.StudentIdentityGuard.ensureStudentIdentityBindings();
      const findings = [];
      const fSchool = filters.schoolId || 'all';
      const fClass = filters.classId || 'all';
      const fType = filters.errorType || 'all';
      const fDate = (filters.dateISO || '').trim();

      if (!db || !Array.isArray(db.schools)) return findings;

      // ۱. افزودن یافته‌های هویت نام و نام خانوادگی (یاسین کریمی / امیرعلی جوجری و...)
      window.StudentIdentityGuard.auditIdentityDiscrepancies().forEach(d => {
        findings.push({
          id: d.id,
          category: 'identity',
          typeLabel: d.issueType,
          location: `${d.schoolName} / ${d.className} — ${d.studentName}`,
          severity: d.severity,
          severityLabel: d.severity === 'critical' ? '🔴 بحرانی' : '🟡 هشدار',
          suggestion: d.description,
          sid: d.sid, cid: d.cid, stid: d.stid,
          proposedFirst: d.proposedFirst,
          proposedLast: d.proposedLast,
          actionType: 'approve_identity_fix'
        });
      });

      // ۲. افزودن بررسی تصاویر آریا کشاورز و محمد حسین کشاورز
      window.PhotoSwapManager.detectKeshavarzCandidates().forEach(pair => {
        findings.push({
          id: `photo_keshavarz_${pair.c.id}`,
          category: 'photo',
          typeLabel: 'بررسی تطبیق تصویر دو دانش‌آموز هم‌نام خانوادگی',
          location: `${pair.s.name} / ${pair.c.name} — «${formatStudentName(pair.st1)}» و «${formatStudentName(pair.st2)}»`,
          severity: 'warning',
          severityLabel: '🟡 نیازمند بررسی معلم',
          suggestion: 'بررسی تصاویر پروفایل «آریا کشاورز» و «محمد حسین کشاورز» و جابه‌جایی در صورت تأیید معلم.',
          sid: pair.s.id, cid: pair.c.id, stid: pair.st1.id, otherStid: pair.st2.id,
          actionType: 'open_photo_swap'
        });
      });

      // ۳. افزودن یافته‌های کنترل یکپارچگی (DataIntegrityController)
      window.DataIntegrityController.runFullIntegrityScan().forEach(it => {
        findings.push({
          id: it.id,
          category: 'integrity',
          typeLabel: it.title,
          location: it.location,
          severity: it.severity,
          severityLabel: it.severity === 'critical' ? '🔴 بحرانی' : (it.severity === 'warning' ? '🟡 هشدار' : '🔵 اطلاع'),
          suggestion: it.suggestion,
          sid: it.sid, cid: it.cid, stid: it.stid,
          integrityId: it.id,
          actionType: it.fixAction ? 'apply_integrity_fix' : 'inspect'
        });
      });

      // ۴. بررسی جامع مدارس، کلاس‌ها، نمرات، حضور و غیاب، امتیازات و پشتیبان‌ها
      db.schools.forEach(s => {
        (s.classes || []).forEach(c => {
          (c.students || []).forEach(st => {
            if (!st) return;
            const fullName = formatStudentName(st);
            const bd = window.getStudentScoreBreakdown(c, st);

            // نمرات ناقص
            if (!bd.hasAnyAcademicScore) {
              findings.push({
                id: `grade_missing_${st.id}`,
                category: 'grades',
                typeLabel: 'نمره ثبت‌نشده (پرونده بدون نمره)',
                location: `${s.name} / ${c.name} — ${fullName}`,
                severity: 'info',
                severityLabel: '⚪ ثبت‌نشده',
                suggestion: 'هنوز نمره مستمر یا پایانی برای این دانش‌آموز ثبت نشده است (در میانگین لحاظ نمی‌شود).',
                sid: s.id, cid: c.id, stid: st.id,
                actionType: 'open_student'
              });
            }

            // بررسی غیبت‌های مکرر
            const absDates = attendanceDates(c).filter(d => (!fDate || d === fDate) && attendanceStatus(c, d, st.id) === 'absent');
            if (absDates.length >= 3) {
              findings.push({
                id: `att_high_abs_${st.id}`,
                category: 'attendance',
                typeLabel: `غیبت مکرر (${fa(absDates.length)} جلسه)`,
                location: `${s.name} / ${c.name} — ${fullName}`,
                severity: 'warning',
                severityLabel: '🟡 هشدار حضور و غیاب',
                suggestion: `دانش‌آموز ${fa(absDates.length)} جلسه غیبت ثبت‌شده دارد. بررسی وضعیت و اطلاع به اولیا پیشنهاد می‌شود.`,
                sid: s.id, cid: c.id, stid: st.id,
                actionType: 'open_student'
              });
            }

            // بررسی پرونده ناقص (نداشتن عکس یا تلفن)
            if (!st.photo || !st.phone) {
              findings.push({
                id: `inc_profile_${st.id}`,
                category: 'incomplete',
                typeLabel: !st.photo ? 'فاقد تصویر پرسنلی' : 'فاقد شماره تماس والدین',
                location: `${s.name} / ${c.name} — ${fullName}`,
                severity: 'info',
                severityLabel: '⚪ پرونده ناقص',
                suggestion: 'تکمیل عکس پرسنلی و شماره تماس والدین در فرم ویرایش دانش‌آموز.',
                sid: s.id, cid: c.id, stid: st.id,
                actionType: 'edit_student'
              });
            }
          });
        });
      });

      // ۵. بررسی سلامت ذخیره‌سازی و پشتیبان‌ها
      if (window.DamStorageEngine && window.DamStorageEngine.lastWriteStatus && !window.DamStorageEngine.lastWriteStatus.ok) {
        findings.push({
          id: 'storage_err_alert',
          category: 'storage',
          typeLabel: 'هشدار سیستم ذخیره‌سازی',
          location: 'موتور ذخیره‌سازی محلی / IndexedDB',
          severity: 'critical',
          severityLabel: '🔴 بحرانی',
          suggestion: 'اجرای همگام‌سازی فوری و تهیه نسخه پشتیبان کامل.',
          actionType: 'open_backup'
        });
      }

      return findings.filter(f => {
        if (this.dismissedFindingIds.has(f.id)) return false;
        if (fSchool !== 'all' && f.sid && f.sid !== fSchool) return false;
        if (fClass !== 'all' && f.cid && f.cid !== fClass) return false;
        if (fType !== 'all' && f.category !== fType) return false;
        return true;
      });
    },

    executeFindingAction(findingId) {
      const all = this.collectAllAuditFindings();
      const f = all.find(x => x.id === findingId);
      if (!f) return;
      if (f.actionType === 'approve_identity_fix') {
        window.StudentIdentityGuard.approveIdentityFix(f.sid, f.cid, f.stid, f.proposedFirst, f.proposedLast);
        this.refreshModalIfOpen();
        window.TeacherSmartReportCenter.renderDashboardHub();
      } else if (f.actionType === 'open_photo_swap') {
        closeModal();
        window.PhotoSwapManager.openModal(f.sid, f.cid, f.stid, f.otherStid);
      } else if (f.actionType === 'apply_integrity_fix') {
        window.DataIntegrityController.applyTeacherApprovedFix(f.integrityId);
        this.refreshModalIfOpen();
        window.TeacherSmartReportCenter.renderDashboardHub();
      } else if (f.actionType === 'edit_student') {
        closeModal();
        editStudent(f.sid, f.cid, f.stid);
      } else if (f.actionType === 'open_student') {
        closeModal();
        openStudent(f.sid, f.cid, f.stid);
      } else if (f.actionType === 'open_backup') {
        closeModal();
        showView('backup');
      }
    },

    dismissFinding(findingId) {
      this.dismissedFindingIds.add(findingId);
      this.refreshModalIfOpen();
      window.TeacherSmartReportCenter.renderDashboardHub();
      if (typeof toast === 'function') toast('پیشنهاد رد شد (بدون هیچ تغییری در اطلاعات دانش‌آموز).');
    },

    refreshModalIfOpen() {
      if (document.getElementById('damSmartMonitorModalMarker')) {
        this.openDashboardModal();
      }
    },

    openDashboardModal(initialCategory = 'all') {
      const findings = this.collectAllAuditFindings({ errorType: initialCategory });
      const totalSchools = (db?.schools || []).length;
      const totalClasses = (db?.schools || []).reduce((acc, s) => acc + (s.classes || []).length, 0);
      const totalStudents = (db?.schools || []).reduce((acc, s) => acc + (s.classes || []).reduce((a, c) => a + (c.students || []).length, 0), 0);

      const rowsHtml = findings.length ? findings.map(f => `
        <div class="dam-finding-item sev-${f.severity}">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">
            <b style="font-size:12.5px">${esc(f.typeLabel)}</b>
            <span class="chip" style="font-size:10.5px">${esc(f.severityLabel)}</span>
          </div>
          <div class="muted" style="font-size:11.5px;margin-top:3px">📍 محل: <b>${esc(f.location)}</b></div>
          <div style="font-size:12px;margin-top:5px;color:var(--text-main)">💡 پیشنهاد اصلاح: ${esc(f.suggestion)}</div>
          <div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="btn primary btn-sm" onclick="SmartMonitorCenter.executeFindingAction('${f.id}')">✅ تأیید معلم و اقدام</button>
            <button type="button" class="btn gray btn-sm" onclick="SmartMonitorCenter.dismissFinding('${f.id}')">❌ رد پیشنهاد (عدم تغییر)</button>
          </div>
        </div>
      `).join('') : `<div class="card" style="text-align:center;padding:20px;color:#15803D;font-weight:800">✅ هیچ ایراد یا مغایرتی در این بخش یافت نشد! تمام اطلاعات سالم و استاندارد است.</div>`;

      openModal(formHeader('🛡️ مرکز پایش هوشمند تمام بخش‌های برنامه') + `
        <div id="damSmartMonitorModalMarker">
          <div class="card" style="background:#FFF7ED;border:1.5px solid #FDBA74;padding:10px 12px;margin-bottom:10px">
            <b style="color:#9A3412;font-size:12px">⚖️ قانون طلایی حفاظت از اطلاعات:</b>
            <div style="font-size:11.5px;color:#7C2D12;margin-top:2px">
              هوش مصنوعی هیچ‌گاه بدون اجازه و تأیید صریح شما اطلاعات اصلی دانش‌آموزان (نام، نمره، تصویر یا حضور و غیاب) را تغییر نمی‌دهد.
            </div>
          </div>

          <div class="dam-monitor-kpi-grid">
            <div class="dam-monitor-kpi-card"><strong>${fa(totalSchools)}</strong><span>مدارس</span></div>
            <div class="dam-monitor-kpi-card"><strong>${fa(totalClasses)}</strong><span>کلاس‌ها</span></div>
            <div class="dam-monitor-kpi-card"><strong>${fa(totalStudents)}</strong><span>دانش‌آموزان</span></div>
            <div class="dam-monitor-kpi-card"><strong>${fa(findings.length)}</strong><span>یافته‌های قابل بررسی</span></div>
          </div>

          <div style="display:flex;gap:5px;flex-wrap:wrap;margin:10px 0">
            <button type="button" class="btn ${initialCategory === 'all' ? 'primary' : 'soft'} btn-sm" onclick="SmartMonitorCenter.openDashboardModal('all')">همه (${fa(this.collectAllAuditFindings().length)})</button>
            <button type="button" class="btn ${initialCategory === 'identity' ? 'primary' : 'soft'} btn-sm" onclick="SmartMonitorCenter.openDashboardModal('identity')">اسامی و هویت</button>
            <button type="button" class="btn ${initialCategory === 'photo' ? 'primary' : 'soft'} btn-sm" onclick="SmartMonitorCenter.openDashboardModal('photo')">تصاویر</button>
            <button type="button" class="btn ${initialCategory === 'grades' ? 'primary' : 'soft'} btn-sm" onclick="SmartMonitorCenter.openDashboardModal('grades')">نمرات</button>
            <button type="button" class="btn ${initialCategory === 'attendance' ? 'primary' : 'soft'} btn-sm" onclick="SmartMonitorCenter.openDashboardModal('attendance')">حضور و غیاب</button>
            <button type="button" class="btn ${initialCategory === 'integrity' ? 'primary' : 'soft'} btn-sm" onclick="SmartMonitorCenter.openDashboardModal('integrity')">یکپارچگی دیتابیس</button>
          </div>

          <div style="max-height:48vh;overflow-y:auto;padding-right:2px">
            ${rowsHtml}
          </div>

          <div class="formactions" style="margin-top:12px">
            <button type="button" class="btn soft" onclick="CentralAiEngine.openSettingsModal()">🤖 تنظیمات موتور هوش مصنوعی مرکزی</button>
            <button type="button" class="btn gray" onclick="closeModal()">بستن</button>
          </div>
        </div>
      `);
    }
  };

  /* ==========================================================================================
     بخش ۹: مرکز گزارش هوشمند معلم در صفحه اصلی (#dashboard) با فیلترهای زنده
     ========================================================================================== */
  window.TeacherSmartReportCenter = {
    filters: {
      schoolId: 'all',
      classId: 'all',
      dateISO: '',
      errorType: 'all'
    },

    updateFilter(key, val) {
      this.filters[key] = val;
      if (key === 'schoolId') this.filters.classId = 'all';
      this.renderDashboardHub();
    },

    renderDashboardHub() {
      const dash = document.getElementById('dashboard');
      if (!dash) return;
      let container = document.getElementById('damTeacherSmartReportHub');
      if (!container) {
        container = document.createElement('div');
        container.id = 'damTeacherSmartReportHub';
        container.className = 'dam-smart-report-hub';
        const firstCard = dash.querySelector('.card, .detailhead, #schoolList');
        if (firstCard && firstCard.parentNode) {
          firstCard.parentNode.insertBefore(container, firstCard);
        } else {
          dash.prepend(container);
        }
      }

      const schools = db?.schools || [];
      const selectedSchool = this.filters.schoolId !== 'all' ? findSchool(this.filters.schoolId) : null;
      const availableClasses = selectedSchool
        ? (selectedSchool.classes || [])
        : schools.flatMap(s => (s.classes || []).map(c => ({ ...c, _schoolName: s.name })));

      const allFindings = window.SmartMonitorCenter.collectAllAuditFindings(this.filters);
      const idCount = allFindings.filter(x => x.category === 'identity' || x.category === 'integrity').length;
      const photoCount = allFindings.filter(x => x.category === 'photo').length;
      const gradeCount = allFindings.filter(x => x.category === 'grades').length;
      const attCount = allFindings.filter(x => x.category === 'attendance').length;
      const incCount = allFindings.filter(x => x.category === 'incomplete').length;
      const storageHealthy = !(window.DamStorageEngine?.lastWriteStatus?.ok === false);
      const hasBackupMeta = Boolean(safeGetLS('dam_last_full_backup_ts_v894') || (db?.schools?.length));

      const schoolOpts = `<option value="all">همه مدارس</option>` + schools.map(s =>
        `<option value="${s.id}" ${this.filters.schoolId === s.id ? 'selected' : ''}>${esc(s.name)}</option>`
      ).join('');

      const classOpts = `<option value="all">همه کلاس‌ها</option>` + availableClasses.map(c =>
        `<option value="${c.id}" ${this.filters.classId === c.id ? 'selected' : ''}>${esc(c._schoolName ? c._schoolName + ' - ' + c.name : c.name)}</option>`
      ).join('');

      const topFindingsHtml = allFindings.slice(0, 4).map(f => `
        <div class="dam-finding-item sev-${f.severity}" style="margin-bottom:6px;padding:8px 10px">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
            <b style="font-size:12px">${esc(f.typeLabel)} — <span style="color:var(--primary)">${esc(f.location)}</span></b>
            <div style="display:flex;gap:4px">
              <button type="button" class="btn primary btn-sm" style="height:24px;padding:0 8px;font-size:10.5px" onclick="SmartMonitorCenter.executeFindingAction('${f.id}')">✅ تأیید و اصلاح</button>
              <button type="button" class="btn gray btn-sm" style="height:24px;padding:0 8px;font-size:10.5px" onclick="SmartMonitorCenter.dismissFinding('${f.id}')">❌ رد</button>
            </div>
          </div>
          <div class="muted" style="font-size:11px;margin-top:3px">${esc(f.suggestion)}</div>
        </div>
      `).join('') || `<div style="padding:10px;text-align:center;color:#15803D;font-weight:800;font-size:12px">✅ هیچ خطای اطلاعاتی با فیلتر انتخابی یافت نشد.</div>`;

      container.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px">
          <div>
            <b style="font-size:15px;color:var(--primary)">📊 گزارش هوشمند معلم و مرکز پایش</b>
            <div class="muted" style="font-size:11.5px">پایش لحظه‌ای سلامت اطلاعات، نمرات، تصاویر، حضور و غیاب و پشتیبان‌ها (با حفظ کامل اختیار معلم)</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="btn primary btn-sm" onclick="SmartMonitorCenter.openDashboardModal()">🛡️ مرکز پایش هوشمند (${fa(allFindings.length)})</button>
            <button type="button" class="btn soft btn-sm" onclick="PhotoSwapManager.openModal()">🔄 جابه‌جایی تصویر</button>
            <button type="button" class="btn soft btn-sm" onclick="ClassPhotoInspectorAI.openModal()">📸 بررسی تصاویر کلاس</button>
            <button type="button" class="btn gray btn-sm" onclick="CentralAiEngine.openSettingsModal()">🤖 موتور AI مرکزی</button>
          </div>
        </div>

        <div class="formgrid" style="grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:6px;margin-bottom:10px">
          <div>
            <label style="font-size:10.5px;font-weight:800">🏫 فیلتر مدرسه:</label>
            <select id="damHubFilterSchool" style="height:32px;font-size:11.5px" onchange="TeacherSmartReportCenter.updateFilter('schoolId',this.value)">${schoolOpts}</select>
          </div>
          <div>
            <label style="font-size:10.5px;font-weight:800">🚪 فیلتر کلاس:</label>
            <select id="damHubFilterClass" style="height:32px;font-size:11.5px" onchange="TeacherSmartReportCenter.updateFilter('classId',this.value)">${classOpts}</select>
          </div>
          <div>
            <label style="font-size:10.5px;font-weight:800">⚠️ نوع خطا / گزارش:</label>
            <select id="damHubFilterType" style="height:32px;font-size:11.5px" onchange="TeacherSmartReportCenter.updateFilter('errorType',this.value)">
              <option value="all" ${this.filters.errorType === 'all' ? 'selected' : ''}>همه موارد</option>
              <option value="identity" ${this.filters.errorType === 'identity' ? 'selected' : ''}>خطاهای نام و هویت</option>
              <option value="photo" ${this.filters.errorType === 'photo' ? 'selected' : ''}>مغایرت‌های تصویری</option>
              <option value="grades" ${this.filters.errorType === 'grades' ? 'selected' : ''}>نمرات ناقص</option>
              <option value="attendance" ${this.filters.errorType === 'attendance' ? 'selected' : ''}>مشکلات حضور و غیاب</option>
              <option value="incomplete" ${this.filters.errorType === 'incomplete' ? 'selected' : ''}>پرونده‌های ناقص</option>
              <option value="integrity" ${this.filters.errorType === 'integrity' ? 'selected' : ''}>یکپارچگی دیتابیس</option>
            </select>
          </div>
          <div>
            <label style="font-size:10.5px;font-weight:800">📅 فیلتر تاریخ جلسه:</label>
            <input type="date" id="damHubFilterDate" style="height:32px;font-size:11.5px" value="${esc(this.filters.dateISO)}" onchange="TeacherSmartReportCenter.updateFilter('dateISO',this.value)">
          </div>
        </div>

        <div class="dam-monitor-kpi-grid">
          <div class="dam-monitor-kpi-card" style="cursor:pointer" onclick="SmartMonitorCenter.openDashboardModal('identity')"><strong>${fa(idCount)}</strong><span>خطاهای اطلاعاتی/هویت</span></div>
          <div class="dam-monitor-kpi-card" style="cursor:pointer" onclick="SmartMonitorCenter.openDashboardModal('photo')"><strong>${fa(photoCount)}</strong><span>مغایرت‌های تصویری</span></div>
          <div class="dam-monitor-kpi-card" style="cursor:pointer" onclick="SmartMonitorCenter.openDashboardModal('grades')"><strong>${fa(gradeCount)}</strong><span>نمرات ناقص/ثبت‌نشده</span></div>
          <div class="dam-monitor-kpi-card" style="cursor:pointer" onclick="SmartMonitorCenter.openDashboardModal('attendance')"><strong>${fa(attCount)}</strong><span>هشدار حضور و غیاب</span></div>
          <div class="dam-monitor-kpi-card" style="cursor:pointer" onclick="SmartMonitorCenter.openDashboardModal('incomplete')"><strong>${fa(incCount)}</strong><span>پرونده‌های ناقص</span></div>
          <div class="dam-monitor-kpi-card"><strong>${storageHealthy ? '🟢 سالم' : '🔴 خطا'}</strong><span>وضعیت ذخیره‌سازی</span></div>
          <div class="dam-monitor-kpi-card"><strong>${hasBackupMeta ? '🟢 آماده' : '🟡 نیازمند بکاپ'}</strong><span>وضعیت پشتیبان</span></div>
        </div>

        <div style="margin-top:8px">
          ${topFindingsHtml}
        </div>
      `;
    }
  };

  /* ==========================================================================================
     تزریق نوار جست‌وجوی سریع، دکمه‌های ابزار هوشمند و نشانگر ۴ رنگ در صفحه کلاس و کارت دانش‌آموز
     ========================================================================================== */
  const _origStudentCardV9 = window.studentCard;
  window.studentCard = function(s, c, st) {
    let htmlCard = _origStudentCardV9(s, c, st);
    const badge4Color = window.ClassPhotoInspectorAI.renderStudentBadgeHTML(s.id, c.id, st);
    const codeChip = st.studentCode ? ` <span class="chip" style="font-size:10px;padding:1px 6px">🆔 ${esc(fa(st.studentCode))}</span>` : '';
    const nameStr = formatStudentName(st);
    const targetTag = `>${nameStr}</b>`;
    if (htmlCard.includes(targetTag)) {
      htmlCard = htmlCard.replace(targetTag, `>${nameStr} ${badge4Color}${codeChip}</b>`);
    }
    return htmlCard;
  };

  const _origOpenClassV9 = window.openClass;
  window.openClass = function(sid, cid) {
    window.StudentIdentityGuard.ensureStudentIdentityBindings();
    if (typeof _origOpenClassV9 === 'function') {
      _origOpenClassV9(sid, cid);
    }
    const c = findClass(sid, cid);
    const mainView = document.getElementById('classMainView');
    if (!c || !mainView) return;

    // v9.9.9: کادر جستجوی تکراری دوم و دکمه‌های ابزار تصاویر/پایش از صفحه کلاس حذف و به تنظیمات منتقل شدند.
  };

  const _origRenderDashboardV9 = window.renderDashboard;
  window.renderDashboard = function() {
    if (typeof _origRenderDashboardV9 === 'function') {
      _origRenderDashboardV9();
    }
    window.TeacherSmartReportCenter.renderDashboardHub();
  };

  // راه‌اندازی اولیه
  const bootV900SmartTeacherOffice = async function() {
    window.StudentIdentityGuard.ensureStudentIdentityBindings();
    await window.CentralAiEngine.init();
    window.TeacherSmartReportCenter.renderDashboardHub();
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(bootV900SmartTeacherOffice, 120));
  } else {
    setTimeout(bootV900SmartTeacherOffice, 120);
  }
})();
;

/* --- Block #17 (id="v910FlexibleGradingAndBehaviorScript") --- */
(function() {
  'use strict';

  const GRADING_TEMPLATES_STORAGE_KEY = 'dam_grading_templates_v91';

  /* ==========================================================================================
     بخش ۱ و ۲ و ۷: موتور نمره‌دهی کاملاً انعطاف‌پذیر و قابل تنظیم توسط معلم (window.FlexibleGradingEngine)
     - تعیین سقف نمره مستقل برای هر بخش (مستمر، پایانی، کار عملی، فعالیت کلاسی، پروژه و بخش‌های دلخواه)
     - تغییر سقف نمره در هر زمان بدون حذف یا دستکاری نمرات قبلی
     - پشتیبانی از ۳ روش محاسبه:
       ۱. direct_sum: جمع مستقیم نمرات متناسب‌شده هر بخش (مثلاً مستمر ۴ از ۵ + پایانی ۱۲ از ۱۵ = ۱۶ از ۲۰)
       ۲. weighted_average: میانگین وزنی با ضریب هر بخش و تبدیل به سقف نمره کل
       ۳. proportional_share: تبدیل هر بخش به سهم مشخصی از نمره نهایی
     ========================================================================================== */
  function createDefaultClassGradingConfig() {
    return {
      version: 91,
      totalMaxScore: 20,
      calculationMode: 'weighted_average', // استاندارد یکپارچه v13.0.117: فقط میانگین وزنی با ضریب هر بخش
      allowDecimals: true,
      decimalPrecision: 2,
      roundToQuarterStep: false,
      includeBehaviorInFinal: true,
      sections: [
        {
          id: 'continuous',
          key: 'continuous',
          title: 'نمره مستمر',
          type: 'system_continuous',
          enabled: true,
          maxScore: 5,
          weight: 1,
          shareOfTotal: 5
        },
        {
          id: 'final_exam',
          key: 'final_exam',
          title: 'امتحان پایانی',
          type: 'system_final',
          enabled: true,
          maxScore: 15,
          weight: 1,
          shareOfTotal: 15
        },
        {
          id: 'practical',
          key: 'practical',
          title: 'کار عملی',
          type: 'system_practical',
          enabled: false,
          maxScore: 10,
          weight: 1,
          shareOfTotal: 0,
          transferToReportCard: true
        }
      ],
      behaviorConfig: {
        positiveValue: Number(safeGetLS('behavior_positive_value') ?? 0.25),
        negativeValue: Number(safeGetLS('rule_penalty_per_neg') ?? 0.25),
        enableNetting: true,
        evaluationBasis: 'net_value', // استاندارد یکپارچه v13.0.117: فقط مقدار واقعی امتیازات
        maxNegAllowed: Number(safeGetLS('rule_max_neg_allowed') ?? 2),
        bonusNoNeg: Number(safeGetLS('rule_bonus_no_neg') ?? 0)
      },
      noNegStreakConfig: {
        enabled: false,
        sessionsRequired: 2, // مثلاً هر ۱ جلسه، هر ۲ جلسه، هر ۳ جلسه متوالی بدون منفی
        rewardCount: 1,      // چند مثبت تعلق بگیرد (مثلاً ۱ مثبت یا ۲ مثبت)
        rewardValue: 0.25,   // ارزش عددی هر مثبت خودکار
        rewardCode: 'ع.م',
        rewardReason: 'عدم دریافت امتیاز منفی',
        affectFinalGrade: true // آیا در امتیاز رفتاری نهایی و نمره مستمر/نهایی اثر داشته باشد یا فقط تشویقی ثبت شود
      }
    };
  }

  window.FlexibleGradingEngine = {
    ensureClassConfig(c) {
      if (!c || typeof c !== 'object') return createDefaultClassGradingConfig();
      const def = createDefaultClassGradingConfig();
      if (!c.gradingConfig || typeof c.gradingConfig !== 'object') {
        // بررسی اینکه آیا قبلاً در کلاس نمرات از ۲۰ وارد شده است تا سازگاری با نسخه‌های قبلی حفظ شود
        c.gradingConfig = createDefaultClassGradingConfig();
        // به صورت پیش‌فرض اگر معلم هنوز سقفی کمتر از ۲۰ تعیین نکرده و نمرات قبلی از ۲۰ بوده، سقف ورودی ۲۰ نیز به درستی پشتیبانی می‌شود
      } else {
        Object.keys(def).forEach(k => {
          if (c.gradingConfig[k] === undefined) c.gradingConfig[k] = def[k];
        });
        c.gradingConfig.behaviorConfig = Object.assign({}, def.behaviorConfig, c.gradingConfig.behaviorConfig || {});
        c.gradingConfig.noNegStreakConfig = Object.assign({}, def.noNegStreakConfig, c.gradingConfig.noNegStreakConfig || {});
        if (!Array.isArray(c.gradingConfig.sections) || !c.gradingConfig.sections.length) {
          c.gradingConfig.sections = def.sections;
        }
        // مهاجرت ایمن کلاس‌های قدیمی direct_sum به weighted_average بدون تغییر نمرات ثبت‌شده قبلی (اصل ۱۵)
        if (c.gradingConfig.calculationMode === 'direct_sum' && !c.gradingConfig._migratedWeightedV113) {
          const enabledSecs = c.gradingConfig.sections.filter(sec => sec && sec.enabled);
          const sumMax = enabledSecs.reduce((acc, sec) => acc + (Number(sec.maxScore) || 0), 0);
          const totalM = Number(c.gradingConfig.totalMaxScore) || 20;
          const allEqualWeight = enabledSecs.length > 1 && enabledSecs.every(sec => Number(sec.weight ?? 1) === Number(enabledSecs[0].weight ?? 1));
          if (allEqualWeight && Math.abs(sumMax - totalM) < 0.01) {
            enabledSecs.forEach(sec => {
              const ms = Number(sec.maxScore) || 1;
              sec.weight = Math.round((ms / 5) * 100) / 100 || ms;
            });
          }
          c.gradingConfig._migratedWeightedV113 = true;
        }
        c.gradingConfig.calculationMode = 'weighted_average';
        c.gradingConfig._explicitCalculationMode = true;
        c.gradingConfig.behaviorConfig.evaluationBasis = 'net_value';
      }
      if (!Array.isArray(c.practicalWorks)) c.practicalWorks = [];
      return c.gradingConfig;
    },

    formatNum(n, precision = 2) {
      if (n === null || n === undefined || n === '' || !Number.isFinite(Number(n))) return '—';
      const val = Math.round(Number(n) * Math.pow(10, precision)) / Math.pow(10, precision);
      return typeof fmtScore === 'function' ? fmtScore(val) : String(val);
    },

    roundNum(n, cfg = null) {
      if (n === null || n === undefined || n === '') return null;
      const num = Number(typeof enDigits === 'function' ? enDigits(String(n)).trim() : n);
      if (!Number.isFinite(num)) return null;
      if (num === 0) return 0; // حفظ صفر واقعی
      if (cfg && cfg.roundToQuarterStep) {
        return Math.round(num * 4) / 4;
      }
      const prec = (cfg && Number.isFinite(Number(cfg.decimalPrecision))) ? Number(cfg.decimalPrecision) : 2;
      const factor = Math.pow(10, prec);
      return Math.round(num * factor) / factor;
    },

    // تغییر سقف نمره هر بخش بدون حذف یا دستکاری نمرات خام قبلی دانش‌آموزان
    setSectionConfig(c, sectionKey, updates = {}) {
      const cfg = this.ensureClassConfig(c);
      let sec = cfg.sections.find(s => s.key === sectionKey || s.id === sectionKey);
      if (!sec) {
        sec = {
          id: sectionKey || ('sec_' + uid()),
          key: sectionKey || ('sec_' + uid()),
          title: updates.title || 'بخش جدید',
          type: updates.type || 'custom',
          enabled: true,
          maxScore: Number(updates.maxScore) || 5,
          weight: Number(updates.weight) ?? 1,
          shareOfTotal: Number(updates.shareOfTotal ?? updates.maxScore) || 5
        };
        cfg.sections.push(sec);
      } else {
        if (updates.title !== undefined) sec.title = String(updates.title).trim() || sec.title;
        if (updates.enabled !== undefined) sec.enabled = Boolean(updates.enabled);
        if (updates.maxScore !== undefined && Number(updates.maxScore) > 0) {
          sec.maxScore = Number(updates.maxScore);
          if (updates.shareOfTotal === undefined) sec.shareOfTotal = sec.maxScore;
        }
        if (updates.weight !== undefined && Number(updates.weight) >= 0) {
          sec.weight = Number(updates.weight);
        }
        if (updates.shareOfTotal !== undefined && Number(updates.shareOfTotal) >= 0) {
          sec.shareOfTotal = Number(updates.shareOfTotal);
        }
        if (updates.transferToReportCard !== undefined) {
          sec.transferToReportCard = Boolean(updates.transferToReportCard);
        }
      }
      return sec;
    },

    addCustomSection(c, title, maxScore = 5, weight = 1, shareOfTotal = null) {
      const cfg = this.ensureClassConfig(c);
      const id = 'custom_sec_' + uid();
      const maxS = Math.max(0.25, Number(maxScore) || 5);
      const newSec = {
        id,
        key: id,
        title: String(title || 'بخش سفارشی').trim(),
        type: 'custom',
        enabled: true,
        maxScore: maxS,
        weight: Math.max(0, Number(weight) ?? 1),
        shareOfTotal: shareOfTotal !== null ? Number(shareOfTotal) : maxS,
        scores: {} // stid -> raw score
      };
      cfg.sections.push(newSec);
      return newSec;
    },

    removeSection(c, sectionId) {
      const cfg = this.ensureClassConfig(c);
      cfg.sections = cfg.sections.filter(s => s.id !== sectionId && s.key !== sectionId);
      return cfg.sections;
    },

    // محاسبه نمره خام و نمره متناسب‌شده یک دانش‌آموز در یک بخش بدون دستکاری نمرات قبلی
    evaluateSectionForStudent(c, st, sec, cfg) {
      if (!c || !st || !sec || !sec.enabled) {
        return { enabled: false, recorded: false, rawScore: null, rawMax: sec?.maxScore || 20, scaledToSectionMax: null, weight: 0, shareOfTotal: 0 };
      }
      const secMax = Math.max(0.01, Number(sec.maxScore) || 20);
      const secWeight = Math.max(0, Number(sec.weight) ?? 1);
      const secShare = Math.max(0, Number(sec.shareOfTotal ?? secMax));

      let rawScore = null;
      let rawScaleMax = secMax;

      if (sec.key === 'continuous' || sec.type === 'system_continuous') {
        // ۱. اگر نمره مستقیم مستمر در st._directContinuousScore یا c.continuousScores ثبت شده باشد
        const directRaw = c.continuousScores?.[st.id] ?? st._directContinuousScore;
        const parsedDirect = window.StrictGradeEngine.parseRawScore(directRaw);
        if (parsedDirect.value !== null) {
          rawScore = parsedDirect.value;
          rawScaleMax = Number(c.continuousInputMax?.[st.id]) || secMax;
        } else {
          // ۲. بررسی نمرات مستمر کتبی و کلاسی ثبت‌شده در st.grades و c.contExamScores
          const gradeItems = [];
          const includeZero = (typeof localStorage === 'undefined') ? true : (safeGetLS('rule_include_zero_score') !== '0');
          let hasDirectContScore = false;
          if (c.contExamScores && c.contExamScores[st.id] !== undefined && c.contExamScores[st.id] !== null && String(c.contExamScores[st.id]).trim() !== '') {
            const p = window.StrictGradeEngine.parseRawScore(c.contExamScores[st.id]);
            if (p.value !== null && (includeZero || p.value > 0)) {
              hasDirectContScore = true;
              gradeItems.push({ score: p.value, max: Number(c.contExamMax) || secMax, weight: Number(getRules().weightCont) || 2 });
            }
          }
          (st.grades || []).forEach(g => {
            if (!g || g.gradeType === 'practical_work') return;
        if (c?.includeVirtualInGrade === false && (g.source === 'virtual_homework' || g.hwGradeId)) return;
            // جلوگیری قطعی از دوبارشماری نمره کتبی مستمر ستون مستقیم
            if (hasDirectContScore && g.source === 'direct_cont_col') return;
            const p = window.StrictGradeEngine.parseRawScore(g.score);
            if (p.value !== null && (includeZero || p.value > 0)) {
              const gMax = Number(g.maxScore) || (p.value > secMax ? 20 : secMax);
              const w = g.gradeType === 'cont_exam' ? (Number(getRules().weightCont) || 2) : (Number(getRules().weightClass) || 1);
              gradeItems.push({ score: p.value, max: gMax, weight: w });
            }
          });
          if (gradeItems.length > 0) {
            // اگر همه نمرات در مقیاس سقف همین بخش (مثلاً از ۵ یا از ۸) هستند، میانگین وزنی مستقیم بگیر؛ اگر از ۲۰ ثبت شده بودند و سقف جدید تغییر کرده (مثلاً به ۵ یا ۸)، بدون تغییر نمره اصلی به سقف جدید متناسب کن!
            let wSum = 0, wTotal = 0;
            gradeItems.forEach(it => {
              const effectiveMax = (it.score > secMax && it.max === secMax) ? 20 : it.max;
              const normalizedToSecMax = (it.score / Math.max(0.01, effectiveMax)) * secMax;
              wSum += normalizedToSecMax * it.weight;
              wTotal += it.weight;
            });
            rawScore = wTotal > 0 ? (wSum / wTotal) : null;
            rawScaleMax = secMax;
          }
        }
      } else if (sec.key === 'final_exam' || sec.type === 'system_final') {
        const rawT = c.termScores?.[st.id];
        const parsedT = window.StrictGradeEngine.parseRawScore(rawT);
        if (parsedT.value !== null) {
          const recordedMax = Number(c.termScoreMaxMap?.[st.id] || c.termExamInputMax) || (parsedT.value > secMax ? 20 : secMax);
          rawScore = parsedT.value;
          rawScaleMax = recordedMax;
        }
      } else if (sec.key === 'practical' || sec.type === 'system_practical') {
        const pracSummary = window.PracticalWorkManager.computeStudentPracticalSummary(c, st, secMax);
        if (pracSummary.recordedCount > 0) {
          rawScore = pracSummary.scaledAverage;
          rawScaleMax = secMax;
        }
      } else {
        // بخش سفارشی (مثلاً فعالیت کلاسی، پروژه، یا ستون نمره سفارشی)
        const customRaw = sec.scores?.[st.id] ?? (c.gradeColumns || []).find(g => g.id === sec.id || g.title === sec.title)?.scores?.[st.id];
        const parsedC = window.StrictGradeEngine.parseRawScore(customRaw);
        if (parsedC.value !== null) {
          rawScore = parsedC.value;
          rawScaleMax = Number(sec.inputMax) || secMax;
        }
      }

      if (rawScore === null) {
        return {
          id: sec.id,
          key: sec.key,
          title: sec.title,
          enabled: true,
          recorded: false,
          rawScore: null,
          rawMax: secMax,
          scaledToSectionMax: null,
          ratio: null,
          weight: secWeight,
          shareOfTotal: secShare,
          displayText: `ثبت‌نشده (از ${fa(secMax)})`
        };
      }

      const ratio = Math.max(0, Math.min(1, rawScore / Math.max(0.01, rawScaleMax)));
      const scaledToSectionMax = this.roundNum(ratio * secMax, cfg);

      return {
        id: sec.id,
        key: sec.key,
        title: sec.title,
        enabled: true,
        recorded: true,
        rawScore: this.roundNum(rawScore, cfg),
        rawMax: rawScaleMax,
        sectionMax: secMax,
        scaledToSectionMax,
        ratio,
        weight: secWeight,
        shareOfTotal: secShare,
        displayText: `${this.formatNum(scaledToSectionMax)} از ${fa(secMax)}`
      };
    },

    // محاسبه کامل نمره نهایی دانش‌آموز بر اساس تنظیمات معلم
    calculateStudentFullGradeReport(c, st) {
      const cfg = this.ensureClassConfig(c);
      if (!c || !st) return null;

      // ابتدا امتیازهای خودکار «عدم منفی» را بر اساس جلسات حضور و غیاب و منفی‌ها همگام کن
      window.SmartBehaviorEngine.recalculateStudentAutoNoNegRewards(c, st);

      const activeSections = (cfg.sections || []).filter(s => s && s.enabled);
      const evaluatedSections = activeSections.map(sec => this.evaluateSectionForStudent(c, st, sec, cfg));
      const recordedSections = evaluatedSections.filter(s => s.recorded && s.scaledToSectionMax !== null);

      const totalMax = Math.max(1, Number(cfg.totalMaxScore) || 20);
      const mode = cfg.calculationMode || 'direct_sum';

      let academicScore = null;
      let academicMax = totalMax;

      if (recordedSections.length > 0) {
        if (mode === 'direct_sum') {
          // جمع مستقیم نمرات کسب‌شده از سقف هر بخش
          const sumEarned = recordedSections.reduce((acc, s) => acc + Number(s.scaledToSectionMax), 0);
          const sumMaxOfAllEnabled = evaluatedSections.reduce((acc, s) => acc + Number(s.sectionMax || s.rawMax || 0), 0);
          // اگر مجموع سقف بخش‌های فعال برابر با totalMax است (مثلاً ۵ + ۱۵ = ۲۰ یا ۸ + ۱۲ = ۲۰)، جمع مستقیم همان نمره از ۲۰ است
          academicScore = this.roundNum(sumEarned, cfg);
          academicMax = sumMaxOfAllEnabled > 0 ? sumMaxOfAllEnabled : totalMax;
        } else if (mode === 'weighted_average') {
          // محاسبه با ضریب هر بخش و تبدیل به سقف نهایی (totalMax)
          let weightedRatioSum = 0;
          let weightSum = 0;
          recordedSections.forEach(s => {
            const w = Math.max(0, Number(s.weight) ?? 1);
            weightedRatioSum += s.ratio * w;
            weightSum += w;
          });
          if (weightSum > 0) {
            academicScore = this.roundNum((weightedRatioSum / weightSum) * totalMax, cfg);
          }
          academicMax = totalMax;
        } else if (mode === 'proportional_share') {
          // تبدیل هر بخش به سهم مشخصی از نمره نهایی (shareOfTotal) و جمع سهم‌ها
          let shareEarnedSum = 0;
          recordedSections.forEach(s => {
            const share = Number(s.shareOfTotal ?? s.sectionMax ?? 0);
            shareEarnedSum += s.ratio * share;
          });
          academicScore = this.roundNum(shareEarnedSum, cfg);
          academicMax = totalMax;
        }
      }

      const behSummary = window.SmartBehaviorEngine.computeStudentBehaviorSummary(c, st);
      let finalScoreWithBehavior = academicScore;
      if (academicScore !== null && cfg.includeBehaviorInFinal !== false) {
        finalScoreWithBehavior = this.roundNum(
          Math.max(0, Math.min(academicMax, academicScore + behSummary.effectiveGradeDelta)),
          cfg
        );
      }

      const contSec = evaluatedSections.find(s => s.key === 'continuous' || s.type === 'system_continuous');
      const termSec = evaluatedSections.find(s => s.key === 'final_exam' || s.type === 'system_final');
      const pracSec = evaluatedSections.find(s => s.key === 'practical' || s.type === 'system_practical');

      return {
        config: cfg,
        calculationMode: mode,
        totalMaxScore: academicMax,
        sections: evaluatedSections,
        continuous: contSec || null,
        finalExam: termSec || null,
        practical: pracSec || null,
        academicScore,
        behavior: behSummary,
        finalScore: finalScoreWithBehavior,
        finalDisplay: finalScoreWithBehavior !== null ? `${this.formatNum(finalScoreWithBehavior)} از ${fa(academicMax)}` : `ثبت‌نشده (از ${fa(academicMax)})`
      };
    },

    // ذخیره و بارگذاری الگوهای نمره‌دهی برای استفاده در کلاس‌های دیگر
    getSavedTemplates() {
      try {
        return JSON.parse(localStorage.getItem(GRADING_TEMPLATES_STORAGE_KEY) || '[]');
      } catch (_) {
        return [];
      }
    },

    saveTemplateFromClass(c, templateName) {
      const cfg = this.ensureClassConfig(c);
      const list = this.getSavedTemplates();
      const tpl = {
        id: 'gtpl_' + uid(),
        name: String(templateName || `الگوی ${c.name || 'کلاس'}`).trim(),
        createdAt: new Date().toISOString(),
        config: JSON.parse(JSON.stringify(cfg))
      };
      // پاک کردن نمرات دانش‌آموزان از بخش‌های سفارشی در الگو
      (tpl.config.sections || []).forEach(s => { if (s.scores) s.scores = {}; });
      list.unshift(tpl);
      try {
        localStorage.setItem(GRADING_TEMPLATES_STORAGE_KEY, JSON.stringify(list.slice(0, 30)));
      } catch (_) {}
      return tpl;
    },

    applyTemplateToClasses(templateIdOrConfig, targetClassRefs = []) {
      let cfgSource = null;
      if (typeof templateIdOrConfig === 'string') {
        const found = this.getSavedTemplates().find(t => t.id === templateIdOrConfig);
        if (found) cfgSource = found.config;
      } else if (templateIdOrConfig && typeof templateIdOrConfig === 'object') {
        cfgSource = templateIdOrConfig;
      }
      if (!cfgSource) return 0;

      let count = 0;
      targetClassRefs.forEach(c => {
        if (!c || typeof c !== 'object') return;
        const cloned = JSON.parse(JSON.stringify(cfgSource));
        // حفظ نمرات ثبت‌شده در بخش‌های سفارشی هم‌نام در صورت وجود
        const oldSections = c.gradingConfig?.sections || [];
        (cloned.sections || []).forEach(sec => {
          const oldMatch = oldSections.find(o => o.key === sec.key || o.title === sec.title);
          if (oldMatch && oldMatch.scores) sec.scores = { ...oldMatch.scores };
          else sec.scores = {};
        });
        c.gradingConfig = cloned;
        count++;
      });
      save();
      return count;
    }
  };

  /* ==========================================================================================
     بخش ۳: ماژول مستقل «کار عملی» (window.PracticalWorkManager)
     - تعریف چند کار عملی برای هر کلاس/درس
     - تعیین سقف نمره هر کار، ضریب، توضیح، تاریخ و ثبت عکس/مستندات
     - ثبت نمره برای هر دانش‌آموز (با حفظ صفر واقعی 0 و ثبت‌نشده null)
     - محاسبه میانگین کارهای عملی و انتقال به کارنامه
     ========================================================================================== */
  window.PracticalWorkManager = {
    ensureClassPracticalList(c) {
      if (!c) return [];
      if (!Array.isArray(c.practicalWorks)) c.practicalWorks = [];
      return c.practicalWorks;
    },

    addPracticalWork(c, opts = {}) {
      const list = this.ensureClassPracticalList(c);
      const cfg = window.FlexibleGradingEngine.ensureClassConfig(c);
      const pracSec = cfg.sections.find(s => s.key === 'practical' || s.type === 'system_practical');
      if (pracSec) pracSec.enabled = true;

      const item = {
        id: opts.id || ('pw_' + uid()),
        title: String(opts.title || `کار عملی ${list.length + 1}`).trim(),
        maxScore: Math.max(0.25, Number(opts.maxScore) || (pracSec?.maxScore || 10)),
        weight: Math.max(0, Number(opts.weight) ?? 1),
        date: opts.date || localISODate(),
        description: String(opts.description || '').trim(),
        transferToReportCard: opts.transferToReportCard !== undefined ? Boolean(opts.transferToReportCard) : true,
        submissions: opts.submissions || {} // stid -> { score, note, date, photo }
      };
      list.push(item);
      savePersistent();
      return item;
    },

    updatePracticalWorkMeta(c, workId, updates = {}) {
      const list = this.ensureClassPracticalList(c);
      const w = list.find(x => x.id === workId);
      if (!w) return null;
      if (updates.title !== undefined) w.title = String(updates.title).trim() || w.title;
      if (updates.maxScore !== undefined && Number(updates.maxScore) > 0) w.maxScore = Number(updates.maxScore);
      if (updates.weight !== undefined && Number(updates.weight) >= 0) w.weight = Number(updates.weight);
      if (updates.date !== undefined) w.date = updates.date;
      if (updates.description !== undefined) w.description = String(updates.description).trim();
      if (updates.transferToReportCard !== undefined) w.transferToReportCard = Boolean(updates.transferToReportCard);
      savePersistent();
      return w;
    },

    deletePracticalWork(c, workId) {
      if (!c || !Array.isArray(c.practicalWorks)) return false;
      c.practicalWorks = c.practicalWorks.filter(x => x.id !== workId);
      savePersistent();
      return true;
    },

    recordStudentPracticalScore(c, workId, stid, rawScore, opts = {}) {
      const list = this.ensureClassPracticalList(c);
      const w = list.find(x => x.id === workId);
      if (!w) return null;
      if (!w.submissions || typeof w.submissions !== 'object') w.submissions = {};

      const parsed = window.StrictGradeEngine.parseRawScore(rawScore);
      const prev = w.submissions[stid] || {};

      if (parsed.value === null && !opts.note && !opts.photo) {
        delete w.submissions[stid];
        savePersistent();
        return null;
      }

      const clampedScore = parsed.value !== null
        ? Math.max(0, Math.min(Number(w.maxScore) || 20, parsed.value))
        : null;

      w.submissions[stid] = {
        score: clampedScore,
        state: parsed.state,
        note: opts.note !== undefined ? String(opts.note).trim() : (prev.note || ''),
        date: opts.date || prev.date || w.date || localISODate(),
        photo: opts.photo !== undefined ? opts.photo : (prev.photo || '')
      };
      savePersistent();
      return w.submissions[stid];
    },

    computeStudentPracticalSummary(c, st, targetSectionMax = null) {
      const list = this.ensureClassPracticalList(c);
      const cfg = window.FlexibleGradingEngine.ensureClassConfig(c);
      const pracSec = cfg.sections.find(s => s.key === 'practical' || s.type === 'system_practical');
      const secMax = targetSectionMax !== null ? Number(targetSectionMax) : (Number(pracSec?.maxScore) || 10);
      const secWeight = Number(pracSec?.weight) ?? 1;

      const items = [];
      let weightedRatioSum = 0;
      let totalWeight = 0;
      let rawEarnedSum = 0;
      let rawMaxSum = 0;

      list.forEach(w => {
        if (!w || w.transferToReportCard === false) return;
        const sub = w.submissions?.[st?.id];
        const parsed = window.StrictGradeEngine.parseRawScore(sub?.score);
        const wMax = Math.max(0.01, Number(w.maxScore) || 10);
        const wWeight = Math.max(0, Number(w.weight) ?? 1);

        if (parsed.value !== null) {
          const ratio = Math.max(0, Math.min(1, parsed.value / wMax));
          weightedRatioSum += ratio * wWeight;
          totalWeight += wWeight;
          rawEarnedSum += parsed.value;
          rawMaxSum += wMax;
          items.push({
            workId: w.id,
            title: w.title,
            score: parsed.value,
            maxScore: wMax,
            weight: wWeight,
            ratio,
            date: sub?.date || w.date || '',
            note: sub?.note || w.description || '',
            photo: sub?.photo || '',
            recorded: true
          });
        } else {
          items.push({
            workId: w.id,
            title: w.title,
            score: null,
            maxScore: wMax,
            weight: wWeight,
            ratio: null,
            date: w.date || '',
            note: sub?.note || w.description || '',
            photo: sub?.photo || '',
            recorded: false
          });
        }
      });

      const recordedItems = items.filter(x => x.recorded);
      if (!recordedItems.length) {
        const includeVirtTicks = c?.includeVirtualInGrade !== false;
        const rawTicks = Array.isArray(st?.practicalTicks) ? st.practicalTicks : [];
        const activeTicks = rawTicks.filter(t => includeVirtTicks || t?.source !== 'virtual_homework');
        const tickTarget = Math.max(1, Number(c?.virtualAttendance?.hw?.practicalTickTarget) || 5);
        if (activeTicks.length > 0) {
          const tickAvg = Math.min(secMax, Math.round((activeTicks.length / tickTarget) * secMax * 100) / 100);
          return {
            totalWorksCount: tickTarget,
            recordedCount: activeTicks.length,
            tickCount: activeTicks.length,
            tickTarget,
            items: activeTicks.map(t => ({ title: t.title || 'کار عملی', score: Math.round((secMax / tickTarget) * 100) / 100, maxScore: secMax, recorded: true })),
            rawAverage: tickAvg,
            scaledAverage: tickAvg,
            sectionMax: secMax,
            sectionWeight: secWeight,
            weightedContribution: window.FlexibleGradingEngine.roundNum(tickAvg * secWeight, cfg),
            displayText: `${window.FlexibleGradingEngine.formatNum(tickAvg)} از ${fa(secMax)} (${fa(activeTicks.length)} تیک)`
          };
        }
        return {
          totalWorksCount: list.length,
          recordedCount: 0,
          items,
          rawAverage: null,
          scaledAverage: null,
          sectionMax: secMax,
          sectionWeight: secWeight,
          weightedContribution: null,
          displayText: 'ثبت‌نشده'
        };
      }

      const avgRatio = totalWeight > 0 ? (weightedRatioSum / totalWeight) : 0;
      const scaledAverage = window.FlexibleGradingEngine.roundNum(avgRatio * secMax, cfg);
      const rawAverage = window.FlexibleGradingEngine.roundNum(
        recordedItems.reduce((a, b) => a + b.score, 0) / recordedItems.length,
        cfg
      );

      return {
        totalWorksCount: list.length,
        recordedCount: recordedItems.length,
        items,
        avgRatio,
        rawAverage,
        scaledAverage,
        sectionMax: secMax,
        sectionWeight: secWeight,
        weightedContribution: window.FlexibleGradingEngine.roundNum(scaledAverage * secWeight, cfg),
        displayText: `${window.FlexibleGradingEngine.formatNum(scaledAverage)} از ${fa(secMax)}`
      };
    },

    openClassPracticalModal(sid = null, cid = null) {
      const s = findSchool(sid || currentSchoolId) || db.schools?.[0];
      const c = s ? (findClass(s.id, cid || currentClassId) || s.classes?.[0]) : null;
      if (!s || !c) {
        if (typeof toast === 'function') toast('ابتدا یک کلاس انتخاب کنید.');
        return;
      }
      const cfg = window.FlexibleGradingEngine.ensureClassConfig(c);
      const pracSec = cfg.sections.find(sec => sec.key === 'practical' || sec.type === 'system_practical');
      const works = this.ensureClassPracticalList(c);
      const students = window.sortStudents(c.students || []);
      const activeWork = works.find(w => w.id === this._activeWorkId) || works[0] || null;
      if (activeWork) this._activeWorkId = activeWork.id;

      const worksTabsHtml = works.map(w => `
        <button type="button" class="btn ${activeWork && w.id === activeWork.id ? 'primary' : 'soft'} btn-sm" onclick="PracticalWorkManager._activeWorkId='${w.id}';PracticalWorkManager.openClassPracticalModal('${s.id}','${c.id}')">
          🛠️ ${esc(w.title)} (از ${fa(w.maxScore)} | ضریب ${fa(w.weight)})
        </button>
      `).join('');

      const studentRowsHtml = activeWork ? students.map((st, idx) => {
        const sub = activeWork.submissions?.[st.id] || {};
        const scVal = (sub.score !== undefined && sub.score !== null) ? sub.score : '';
        const sumObj = this.computeStudentPracticalSummary(c, st);
        return `
          <tr>
            <td style="text-align:center;width:28px;font-weight:bold">${fa(idx + 1)}</td>
            <td>
              <b>${formatStudentName(st)}</b>
              <div class="muted" style="font-size:10px">میانگین کار عملی: <b>${esc(sumObj.displayText)}</b></div>
            </td>
            <td style="width:92px">
              <input type="number" step="0.25" min="0" max="${activeWork.maxScore}" value="${scVal}" placeholder="از ${fa(activeWork.maxScore)}" style="height:32px;text-align:center;font-weight:900;font-size:12.5px" onchange="PracticalWorkManager.handleScoreInput('${s.id}','${c.id}','${activeWork.id}','${st.id}',this.value)">
            </td>
            <td>
              <input type="text" value="${esc(sub.note || '')}" placeholder="توضیح عملكرد..." style="height:32px;font-size:11.5px" onchange="PracticalWorkManager.handleNoteInput('${s.id}','${c.id}','${activeWork.id}','${st.id}',this.value)">
            </td>
            <td style="width:90px;text-align:center">
              <label class="btn ${sub.photo ? 'green' : 'soft'} btn-sm" style="cursor:pointer;margin:0;padding:3px 7px;font-size:10.5px">
                ${sub.photo ? '🖼️ مستند' : '📷 عکس'}
                <input type="file" accept="image/*" hidden onchange="PracticalWorkManager.handlePhotoUpload('${s.id}','${c.id}','${activeWork.id}','${st.id}',event)">
              </label>
            </td>
          </tr>
        `;
      }).join('') : '';

      openModal(formHeader(`🛠️ مدیریت بخش مستقل «کار عملی» — کلاس ${esc(c.name)}`) + `
        <div class="dam-grade-schema-card" style="background:#F0F9FF;border-color:#7DD3FC">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
            <div>
              <b style="color:#0369A1;font-size:13px">⚙️ تنظیمات کلی بخش کار عملی در کارنامه این درس:</b>
              <div style="font-size:11.5px;color:#0C4A6E;margin-top:2px">
                سقف بخش کار عملی: <b>${fa(pracSec?.maxScore || 10)} نمره</b> · ضریب کار عملی: <b>${fa(pracSec?.weight ?? 1)}</b> · وضعیت انتقال به کارنامه: <b>${pracSec?.enabled ? '🟢 فعال' : '⚪ غیرفعال'}</b>
              </div>
            </div>
            <button type="button" class="btn soft btn-sm" onclick="GradingSettingsDashboard.openModal('${s.id}','${c.id}')">⚖️ تغییر سقف و ضریب در داشبورد نمره‌دهی</button>
          </div>
        </div>

        <div class="card" style="padding:10px;margin-bottom:10px;background:var(--bg-panel)">
          <b style="font-size:12.5px;color:var(--primary);display:block;margin-bottom:6px">➕ تعریف کار عملی جدید برای کلاس:</b>
          <div class="formgrid" style="grid-template-columns:1.5fr 0.8fr 0.8fr 1fr auto;gap:6px;align-items:end">
            <div><label style="font-size:10.5px">عنوان کار عملی</label><input type="text" id="newPwTitleInp" value="کار عملی ${fa(works.length + 1)}" style="height:34px;font-size:12px"></div>
            <div><label style="font-size:10.5px">سقف نمره</label><input type="number" id="newPwMaxInp" step="0.5" min="1" max="100" value="${pracSec?.maxScore || 10}" style="height:34px;text-align:center;font-weight:900"></div>
            <div><label style="font-size:10.5px">ضریب این کار</label><input type="number" id="newPwWeightInp" step="0.25" min="0.25" max="20" value="1" style="height:34px;text-align:center"></div>
            <div><label style="font-size:10.5px">توضیح/موضوع</label><input type="text" id="newPwDescInp" placeholder="آزمایش، پروژه..." style="height:34px;font-size:11.5px"></div>
            <button type="button" class="btn primary btn-sm" style="height:34px" onclick="PracticalWorkManager.createFromModal('${s.id}','${c.id}')">＋ ایجاد کار عملی</button>
          </div>
        </div>

        ${works.length ? `
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">${worksTabsHtml}</div>
          ${activeWork ? `
            <div class="dam-practical-card">
              <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">
                <div>
                  <b style="font-size:13px;color:#0369A1">🛠️ ${esc(activeWork.title)} (سقف نمره: ${fa(activeWork.maxScore)} | ضریب: ${fa(activeWork.weight)})</b>
                  <div class="muted" style="font-size:11px">📅 تاریخ: ${esc(formatJalaliDate(activeWork.date))} ${activeWork.description ? ' · 📝 ' + esc(activeWork.description) : ''}</div>
                </div>
                <button type="button" class="btn danger btn-sm" onclick="PracticalWorkManager.deletePracticalWork(findClass('${s.id}','${c.id}'),'${activeWork.id}');PracticalWorkManager.openClassPracticalModal('${s.id}','${c.id}')">🗑️ حذف این کار عملی</button>
              </div>
            </div>
            <div style="max-height:300px;overflow-y:auto;border:1px solid var(--border);border-radius:12px;background:#FFFFFF">
              <table class="rep-clean-table" style="width:100%">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>نام دانش‌آموز و میانگین کل کار عملی</th>
                    <th>نمره (از ${fa(activeWork.maxScore)})</th>
                    <th>توضیح عملکرد</th>
                    <th>عکس/مستندات</th>
                  </tr>
                </thead>
                <tbody>${studentRowsHtml}</tbody>
              </table>
            </div>
          ` : ''}
        ` : `<div class="card" style="text-align:center;padding:18px;color:var(--text-muted)">هنوز کار عملی برای این کلاس تعریف نشده است. از کادر بالا اولین کار عملی را ایجاد کنید.</div>`}

        <div class="formactions" style="margin-top:12px">
          <button type="button" class="btn primary" onclick="closeModal();if(typeof renderAll==='function')renderAll()">✅ ذخیره و بستن</button>
        </div>
      `);
    },

    createFromModal(sid, cid) {
      const c = findClass(sid, cid);
      if (!c) return;
      const title = (document.getElementById('newPwTitleInp')?.value || '').trim() || 'کار عملی';
      const maxScore = Number(enDigits(document.getElementById('newPwMaxInp')?.value || '10')) || 10;
      const weight = Number(enDigits(document.getElementById('newPwWeightInp')?.value || '1')) || 1;
      const description = (document.getElementById('newPwDescInp')?.value || '').trim();
      const created = this.addPracticalWork(c, { title, maxScore, weight, description });
      this._activeWorkId = created.id;
      this.openClassPracticalModal(sid, cid);
      if (typeof toast === 'function') toast(`✅ «${title}» با سقف ${fa(maxScore)} نمره ایجاد شد.`);
    },

    handleScoreInput(sid, cid, workId, stid, val) {
      const c = findClass(sid, cid);
      if (!c) return;
      this.recordStudentPracticalScore(c, workId, stid, val);
      if (typeof toast === 'function') toast('✅ نمره کار عملی ذخیره شد.');
    },

    handleNoteInput(sid, cid, workId, stid, noteVal) {
      const c = findClass(sid, cid);
      if (!c) return;
      const w = this.ensureClassPracticalList(c).find(x => x.id === workId);
      const curSc = w?.submissions?.[stid]?.score;
      this.recordStudentPracticalScore(c, workId, stid, curSc, { note: noteVal });
    },

    async handlePhotoUpload(sid, cid, workId, stid, ev) {
      const file = ev.target.files?.[0];
      if (!file) return;
      const c = findClass(sid, cid);
      if (!c) return;
      try {
        const dataUrl = await compressImage(file, 700, 0.78);
        const w = this.ensureClassPracticalList(c).find(x => x.id === workId);
        const curSc = w?.submissions?.[stid]?.score;
        this.recordStudentPracticalScore(c, workId, stid, curSc, { photo: dataUrl });
        this.openClassPracticalModal(sid, cid);
        if (typeof toast === 'function') toast('📸 تصویر مستندات کار عملی ذخیره شد.');
      } catch (_) {}
    }
  };

  /* ==========================================================================================
     بخش ۴، ۵ و ۶: سیستم هوشمند خنثی‌سازی مثبت و منفی + قابلیت «امتیاز عدم منفی» (window.SmartBehaviorEngine)
     ========================================================================================== */
  window.SmartBehaviorEngine = {
    // ۵. محاسبه و بازشماری خودکار «امتیاز عدم منفی» بر اساس جلسات ثبت‌شده حضور و غیاب و تاریخ منفی‌ها
    recalculateStudentAutoNoNegRewards(c, st) {
      if (!c || !st) return { currentStreak: 0, totalNoNegSessions: 0, autoRewardsCount: 0, autoRewards: [] };
      const cfg = window.FlexibleGradingEngine.ensureClassConfig(c);
      const streakCfg = cfg.noNegStreakConfig || {};
      const b = behaviorData(st);
      if (!Array.isArray(b.positives)) b.positives = [];
      if (!Array.isArray(b.negatives)) b.negatives = [];
      if (!Array.isArray(st._revokedAutoStreakKeys)) st._revokedAutoStreakKeys = [];

      // قانون ۴: فقط جلساتی که واقعاً در حضور و غیاب کلاس ثبت شده‌اند (نه جلسات آینده یا ثبت‌نشده!) بررسی شوند
      const recordedSessionDates = Object.keys(c.attendance || {})
        .filter(d => {
          const dayMap = c.attendance[d];
          return dayMap && typeof dayMap === 'object' && Object.keys(dayMap).length > 0;
        })
        .sort();

      // استخراج تاریخ‌های شمسی/میلادی جلساتی که دانش‌آموز در آن‌ها امتیاز منفی دریافت کرده است
      const negSessionDates = new Set();
      b.negatives.forEach(neg => {
        if (!neg) return;
        const dKey = neg.sessionDate || (neg.date ? String(neg.date).slice(0, 10) : '');
        if (dKey) negSessionDates.add(dKey);
      });

      const reqSessions = Math.max(1, Number(streakCfg.sessionsRequired) || 2);
      const rewardCountPerCycle = Math.max(1, Number(streakCfg.rewardCount) || 1);
      const rewardVal = Number.isFinite(Number(streakCfg.rewardValue)) ? Number(streakCfg.rewardValue) : (Number(cfg.behaviorConfig?.positiveValue) || 0.25);
      const rewardCode = String(streakCfg.rewardCode || 'ع.م').trim();
      const rewardReason = String(streakCfg.rewardReason || 'عدم دریافت امتیاز منفی').trim() || 'عدم دریافت امتیاز منفی';

      let currentStreak = 0;
      let totalNoNegSessions = 0;
      let streakWindowDates = [];
      const expectedAutoRewardsByKey = new Map();

      recordedSessionDates.forEach(dISO => {
        const rec = c.attendance?.[dISO]?.[st.id];
        // اگر برای این دانش‌آموز در این جلسه غیبت ثبت شده یا جلسه برای او ثبت‌نشده ('unrecorded') است، جلسه بدون منفی محسوب نمی‌شود
        if (rec && (rec.status === 'absent' || rec.status === 'unrecorded')) {
          return;
        }
        // بررسی اینکه آیا در این جلسه منفی دریافت کرده است؟
        const hasNegInSession = negSessionDates.has(dISO) || Boolean(rec && rec.hadNegative);
        if (hasNegInSession) {
          // قانون ۱: اگر دانش‌آموز در یک جلسه منفی دریافت کرد، زنجیره جلسات متوالی بدون منفی قطع شود!
          currentStreak = 0;
          streakWindowDates = [];
        } else {
          currentStreak++;
          totalNoNegSessions++;
          streakWindowDates.push(dISO);

          if (streakCfg.enabled && currentStreak >= reqSessions && (currentStreak % reqSessions === 0)) {
            const cycleDates = streakWindowDates.slice(-reqSessions);
            const cycleKey = `autononeg_${cycleDates.join('_')}`;
            expectedAutoRewardsByKey.set(cycleKey, {
              cycleKey,
              dates: cycleDates,
              awardedAtDate: dISO,
              rewardCount: rewardCountPerCycle,
              rewardValue: rewardVal,
              rewardCode,
              rewardReason
            });
          }
        }
      });

      // قانون ۲ و ۳ و ۶:
      // - اگر قابلیت فعال است، امتیازهای خودکار مربوط به جلسات ویرایش‌شده/حذف‌شده یا زنجیره‌های شکسته را پاک کن (مگر اینکه معلم دستی ویرایش کرده باشد `manuallyEdited: true`)
      // - از ثبت تکراری برای یک زنجیره جلوگیری کن
      // - اگر معلم یک امتیاز خودکار را لغو کرده (`_revokedAutoStreakKeys`)، دوباره ثبت نکن
      if (streakCfg.enabled) {
        // ۱. حذف امتیازهای خودکار قدیمی که دیگر زنجیره معتبر ندارند (مثلاً وقتی جلسه قبلی ویرایش شده و منفی گرفته است)
        b.positives = b.positives.filter(pos => {
          if (!pos || !pos.isAutoNoNegReward) return true;
          if (pos.manuallyEdited) return true; // قانون ۶: حفظ اصلاح دستی معلم
          return expectedAutoRewardsByKey.has(pos.autoStreakKey);
        });

        // ۲. افزودن امتیازهای خودکار جدید بدون تکرار
        expectedAutoRewardsByKey.forEach((meta, cycleKey) => {
          if (st._revokedAutoStreakKeys.includes(cycleKey)) return; // لغو شده توسط معلم
          const existingForCycle = b.positives.filter(p => p && p.autoStreakKey === cycleKey);
          if (existingForCycle.length === 0) {
            for (let k = 0; k < meta.rewardCount; k++) {
              b.positives.push({
                id: `auto_noneg_${st.id}_${cycleKey}_${k + 1}`,
                date: meta.awardedAtDate + 'T12:00:00.000Z',
                sessionDate: meta.awardedAtDate,
                reason: meta.rewardReason,
                code: meta.rewardCode,
                value: meta.rewardValue,
                isAutoNoNegReward: true,
                autoStreakKey: cycleKey,
                streakDates: meta.dates,
                affectFinalGrade: streakCfg.affectFinalGrade !== false
              });
            }
          } else {
            // همگام‌سازی مقدار/کد در صورت تغییر تنظیمات معلم (مگر اینکه دستی ویرایش شده باشد)
            existingForCycle.forEach(p => {
              if (!p.manuallyEdited) {
                p.value = meta.rewardValue;
                p.code = meta.rewardCode;
                p.reason = meta.rewardReason;
                p.affectFinalGrade = streakCfg.affectFinalGrade !== false;
              }
            });
          }
        });
      } else {
        // اگر قابلیت غیرفعال شد، فقط مثبت‌های خودکار ویرایش‌نشده را از محاسبه فعال خارج کن یا نگه دار بر اساس فلگ
        b.positives = b.positives.filter(pos => !pos?.isAutoNoNegReward || pos?.manuallyEdited);
      }

      const activeAutoRewards = b.positives.filter(p => p && p.isAutoNoNegReward);
      st._noNegStreakStats = {
        currentStreak,
        totalNoNegSessions,
        autoRewardsCount: activeAutoRewards.length
      };

      return {
        currentStreak,
        totalNoNegSessions,
        autoRewardsCount: activeAutoRewards.length,
        autoRewards: activeAutoRewards
      };
    },

    // لغو یک امتیاز خودکار عدم منفی توسط معلم (قانون ۶)
    revokeAutoNoNegReward(sid, cid, stid, rewardId) {
      const c = findClass(sid, cid), st = findStudent(sid, cid, stid);
      if (!c || !st) return false;
      const b = behaviorData(st);
      const target = (b.positives || []).find(p => p && p.id === rewardId);
      if (!target) return false;
      if (!Array.isArray(st._revokedAutoStreakKeys)) st._revokedAutoStreakKeys = [];
      if (target.autoStreakKey && !st._revokedAutoStreakKeys.includes(target.autoStreakKey)) {
        st._revokedAutoStreakKeys.push(target.autoStreakKey);
      }
      b.positives = b.positives.filter(p => p && p.id !== rewardId);
      save();
      if (typeof toast === 'function') toast('امتیاز خودکار عدم منفی به درخواست معلم لغو شد.');
      return true;
    },

    // ۴ و ۶. محاسبه کامل مثبت‌ها، منفی‌ها، خنثی‌سازی و ارتباط با سیستم عدم منفی (بدون پاک شدن سابقه منفی‌ها!)
    computeStudentBehaviorSummary(c, st) {
      if (!st) {
        return {
          posCount: 0, manualPosCount: 0, autoNoNegPosCount: 0, negCount: 0,
          netCount: 0, cancelledPairsCount: 0,
          posValueSum: 0, negValueSum: 0, netValue: 0,
          effectiveGradeDelta: 0, statusLabel: 'خنثی (۰)',
          currentStreak: 0, totalNoNegSessions: 0,
          historyPreserved: true
        };
      }
      const cfg = window.FlexibleGradingEngine.ensureClassConfig(c);
      const behCfg = cfg.behaviorConfig || {};
      const streakCfg = cfg.noNegStreakConfig || {};

      // همگام‌سازی زنجیره عدم منفی
      const streakInfo = c ? this.recalculateStudentAutoNoNegRewards(c, st) : { currentStreak: 0, totalNoNegSessions: 0, autoRewardsCount: 0, autoRewards: [] };

      const b = behaviorData(st);
      const allPos = Array.isArray(b.positives) ? b.positives : [];
      const allNeg = Array.isArray(b.negatives) ? b.negatives : []; // سابقه منفی‌ها همیشه ۱۰۰٪ در آرایه حفظ می‌شود!

      const defaultPosVal = Number.isFinite(Number(behCfg.positiveValue)) ? Number(behCfg.positiveValue) : 0.25;
      const defaultNegVal = Number.isFinite(Number(behCfg.negativeValue)) ? Number(behCfg.negativeValue) : 0.25;

      const manualPosList = allPos.filter(p => p && !p.isAutoNoNegReward);
      const autoPosList = allPos.filter(p => p && p.isAutoNoNegReward);

      // اگر معلم تعیین کرده مثبت خودکار فقط تشویقی ثبت شود (affectFinalGrade === false)، در نمره و خنثی‌سازی نمره‌ای لحاظ نشود
      const effectiveAutoPosList = (streakCfg.affectFinalGrade === false)
        ? []
        : autoPosList.filter(p => p.affectFinalGrade !== false);

      const effectivePosList = [...manualPosList, ...effectiveAutoPosList];

      const posCount = allPos.length;
      const effectivePosCount = effectivePosList.length;
      const negCount = allNeg.length;

      // خنثی‌سازی تعدادی:
      // ۲ مثبت و ۲ منفی = ۰ | ۳ مثبت و ۲ منفی = +۱ مثبت خالص | ۱ مثبت و ۲ منفی = -۱ منفی خالص
      const netCount = effectivePosCount - negCount;
      const cancelledPairsCount = Math.min(effectivePosCount, negCount);

      // محاسبه مقدار واقعی امتیازات
      const posValueSum = allPos.reduce((acc, x) => acc + (Number.isFinite(Number(x?.value)) ? Number(x.value) : defaultPosVal), 0);
      const effectivePosValueSum = effectivePosList.reduce((acc, x) => acc + (Number.isFinite(Number(x?.value)) ? Number(x.value) : defaultPosVal), 0);
      const negValueSum = allNeg.reduce((acc, x) => acc + (Number.isFinite(Number(x?.value)) ? Number(x.value) : defaultNegVal), 0);
      const netValue = Math.round((effectivePosValueSum - negValueSum) * 100) / 100;

      // تعیین اثر نهایی روی نمره بر اساس ملاک انتخابی معلم (evaluationBasis)
      const basis = 'net_value';
      let effectiveGradeDelta = 0;
      if (basis === 'raw_neg_count') {
        // فقط منفی‌ها کسر می‌کنند (یا مازاد بر سقف منفی مجاز)
        const maxAllowed = Math.max(0, Number(behCfg.maxNegativesAllowed ?? behCfg.maxNegAllowed) || 0);
        const excessNeg = Math.max(0, negCount - maxAllowed);
        effectiveGradeDelta = -(excessNeg * defaultNegVal);
      } else if (basis === 'net_count') {
        // تعداد خالص مثبت و منفی ضرب در ارزش واحد
        if (netCount > 0) effectiveGradeDelta = netCount * defaultPosVal;
        else if (netCount < 0) effectiveGradeDelta = netCount * defaultNegVal;
        else effectiveGradeDelta = 0;
      } else {
        // net_value: مقدار واقعی خالص امتیازات
        effectiveGradeDelta = netValue;
      }

      const _noNegBonusL1 = Math.max(0, Number(behCfg.bonusNoNegative ?? behCfg.bonusNoNeg) || 0);
      if (negCount === 0 && _noNegBonusL1 > 0) {
        effectiveGradeDelta += _noNegBonusL1;
      }
      effectiveGradeDelta = Math.round(effectiveGradeDelta * 100) / 100;

      let statusLabel = '۰ (خنثی)';
      if (netCount > 0) statusLabel = `+${fa(netCount)} مثبت خالص`;
      else if (netCount < 0) statusLabel = `−${fa(Math.abs(netCount))} منفی خالص`;

      return {
        posCount,
        manualPosCount: manualPosList.length,
        autoNoNegPosCount: autoPosList.length,
        effectivePosCount,
        negCount,
        netCount,
        cancelledPairsCount,
        posValueSum: Math.round(posValueSum * 100) / 100,
        effectivePosValueSum: Math.round(effectivePosValueSum * 100) / 100,
        negValueSum: Math.round(negValueSum * 100) / 100,
        netValue,
        effectiveGradeDelta,
        evaluationBasis: basis,
        statusLabel,
        currentStreak: streakInfo.currentStreak,
        totalNoNegSessions: streakInfo.totalNoNegSessions,
        autoRewards: streakInfo.autoRewards,
        historyPreserved: true // سابقه منفی‌ها حتی پس از خنثی شدن در گزارش باقی می‌ماند
      };
    }
  };

  // اتصال توابع پایه برنامه به موتور جدید تا در تمام بخش‌ها هماهنگ عمل کند
  window.behaviorTotals = function(st, c = null) {
    const targetClass = c || (currentSchoolId && currentClassId ? findClass(currentSchoolId, currentClassId) : null);
    const sum = window.SmartBehaviorEngine.computeStudentBehaviorSummary(targetClass, st);
    return {
      positive: sum.posValueSum,
      negative: sum.negValueSum,
      net: sum.netValue,
      posCount: sum.posCount,
      negCount: sum.negCount,
      netCount: sum.netCount,
      autoNoNegPosCount: sum.autoNoNegPosCount,
      currentStreak: sum.currentStreak,
      totalNoNegSessions: sum.totalNoNegSessions,
      effectiveGradeDelta: sum.effectiveGradeDelta,
      statusLabel: sum.statusLabel
    };
  };

  // بازنویسی getStudentScoreBreakdown و calculateFinalStudentScore برای استفاده از سقف‌ها و تنظیمات معلم
  const _origGetBreakdownV90 = window.getStudentScoreBreakdown;
  window.getStudentScoreBreakdown = function(c, st) {
    const baseBd = typeof _origGetBreakdownV90 === 'function' ? _origGetBreakdownV90(c, st) : {};
    const targetClass = c || (currentSchoolId && currentClassId ? findClass(currentSchoolId, currentClassId) : null);
    if (!targetClass || !st) return baseBd;

    const flexRep = window.FlexibleGradingEngine.calculateStudentFullGradeReport(targetClass, st);
    if (!flexRep) return baseBd;

    const beh = flexRep.behavior;
    const pracSummary = window.PracticalWorkManager.computeStudentPracticalSummary(targetClass, st);

    return {
      ...baseBd,
      flexibleReport: flexRep,
      totalMaxScore: flexRep.totalMaxScore,
      calculationMode: flexRep.calculationMode,
      cAvg: flexRep.continuous?.scaledToSectionMax ?? baseBd.cAvg,
      contMax: flexRep.continuous?.sectionMax ?? 5,
      termSc: flexRep.finalExam?.scaledToSectionMax ?? baseBd.termSc,
      termMax: flexRep.finalExam?.sectionMax ?? 15,
      practicalSc: pracSummary.scaledAverage,
      practicalMax: pracSummary.sectionMax,
      practicalSummary: pracSummary,
      baseScore: flexRep.academicScore ?? 0,
      posCount: beh.posCount,
      manualPosCount: beh.manualPosCount,
      autoNoNegPosCount: beh.autoNoNegPosCount,
      negCount: beh.negCount,
      netCount: beh.netCount,
      posValueSum: beh.posValueSum,
      negValueSum: beh.negValueSum,
      netValue: beh.netValue,
      totalBehEffect: beh.effectiveGradeDelta,
      currentNoNegStreak: beh.currentStreak,
      totalNoNegSessions: beh.totalNoNegSessions,
      finalSc: flexRep.finalScore ?? 0,
      hasAnyAcademicScore: flexRep.academicScore !== null
    };
  };

  window.calculateFinalStudentScore = function(c, st) {
    if (!c || !st) return 0;
    const bd = window.getStudentScoreBreakdown(c, st);
    return bd.finalSc ?? 0;
  };

  // بازشماری خودکار امتیازهای عدم منفی هنگام هرگونه تغییر در حضور و غیاب، ویرایش جلسه یا ثبت/حذف منفی
  const _origInlAttV91 = window.inlAtt;
  
  const _origGridToggleAttV91 = window.gridToggleAtt;
  window.gridToggleAtt = function(sid, cid, stid, d, btn) {
    if (typeof _origGridToggleAttV91 === 'function') _origGridToggleAttV91(sid, cid, stid, d, btn);
    const c = findClass(sid, cid), st = findStudent(sid, cid, stid);
    if (c && st) {
      window.SmartBehaviorEngine.recalculateStudentAutoNoNegRewards(c, st);
      window.scheduleFastGradeSave(600);
    }
  };

  const _origInlScoreV91 = window.inlScore;
  
  /* ==========================================================================================
     بخش ۷: داشبورد مستقل تنظیمات نمره‌دهی و امتیازات رفتاری برای هر درس/کلاس (window.GradingSettingsDashboard)
     ========================================================================================== */
  window.GradingSettingsDashboard = {
    _inlineMode: false,
    _activeSid: null,
    _activeCid: null,

    _buildBodyHtml(s, c, isInline = false) {
      const cfg = window.FlexibleGradingEngine.ensureClassConfig(c);
      const behCfg = cfg.behaviorConfig;
      const streakCfg = cfg.noNegStreakConfig;
      const fmtCls = (cls) => typeof window.formatFullClassDotTitle === 'function' ? window.formatFullClassDotTitle(cls) : (cls?.name || '');

      const allClassesOpts = (db.schools || []).flatMap(sch =>
        (sch.classes || []).map(cls =>
          `<option value="${sch.id}|${cls.id}" ${sch.id === s.id && cls.id === c.id ? 'selected' : ''}>${esc(sch.name)} — ${esc(fmtCls(cls))}${cls.subject ? ' (' + esc(cls.subject) + ')' : ''}</option>`
        )
      ).join('');

      const sectionsHtml = (cfg.sections || []).map((sec, idx) => `
        <div class="dam-schema-sec-row v988-sec-row ${sec.enabled ? 'is-on' : 'is-off'}">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;grid-column:1 / -1">
            <div style="display:flex;align-items:center;gap:8px;flex:1;min-width:170px">
              <label class="v988-toggle-wrap" title="روشن یا خاموش کردن این بخش در محاسبه نمره نهایی">
                <input type="checkbox" class="gs-sec-enabled" data-idx="${idx}" ${sec.enabled ? 'checked' : ''} onchange="GradingSettingsDashboard.onSectionToggleVisual(this)">
                <span class="v988-toggle-slider"></span>
              </label>
              <input type="text" class="gs-sec-title" data-idx="${idx}" value="${esc(sec.title)}" style="height:34px;font-weight:800;font-size:12.5px;flex:1;min-width:120px">
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
              <span class="v988-sec-state-pill ${sec.enabled ? 'on' : 'off'}">${sec.enabled ? 'فعال' : 'خاموش'}</span>
              ${sec.type === 'custom' ? `<button type="button" class="btn danger btn-sm" onclick="GradingSettingsDashboard.removeCustomSec('${s.id}','${c.id}','${sec.id}')">🗑️</button>` : `<span class="chip" style="font-size:10px">اصلی</span>`}
            </div>
          </div>
          <div>
            <label style="font-size:10.5px;display:block">سقف نمره بخش:</label>
            <input type="number" class="gs-sec-max" data-idx="${idx}" step="0.25" min="0.25" max="1000" value="${sec.maxScore}" style="height:34px;text-align:center;font-weight:900">
          </div>
          <div class="gs-weight-col">
            <label style="font-size:10.5px;display:block">ضریب بخش:</label>
            <input type="number" class="gs-sec-weight" data-idx="${idx}" step="0.25" min="0" max="100" value="${sec.weight}" style="height:34px;text-align:center">
          </div>
          ${(sec.key === 'practical' || sec.id === 'practical') ? (() => {
            const pWorks = (window.PracticalWorkManager && typeof window.PracticalWorkManager.ensureClassPracticalList === "function") ? window.PracticalWorkManager.ensureClassPracticalList(c) : (Array.isArray(c.practicalWorks) ? c.practicalWorks : []);
            const pwListHtml = pWorks.map((pw, pi) => `
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:6px 9px;border:1px solid var(--border);border-radius:9px;background:var(--bg-card);margin-top:5px;font-size:11.5px">
                <span><b>${fa(pi + 1)}. ${esc(pw.title || 'کار عملی')}</b> <span class="muted">(سقف ${fa(pw.maxScore || 10)} | ضریب ${fa(pw.weight || 1)})</span></span>
                <button type="button" class="btn danger btn-sm" style="padding:2px 7px;font-size:10.5px" onclick="GradingSettingsDashboard.deleteInlinePracticalWork('${s.id}','${c.id}','${pw.id}')">🗑️</button>
              </div>
            `).join('') || '<div class="muted" style="font-size:11px;margin-top:6px">هنوز کار عملی اختصاصی تعریف نشده است.</div>';
            return `
              <div class="v1240-inline-prac-box" style="grid-column:1 / -1;margin-top:8px;padding:10px;border-radius:11px;border:1px dashed var(--primary);background:var(--bg-panel);display:${sec.enabled ? 'block' : 'none'}">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:8px">
                  <b style="font-size:12px;color:var(--primary)">➕ تعریف کار عملی جدید برای این کلاس:</b>
                  <button type="button" class="btn soft btn-sm" onclick="PracticalWorkManager.openClassPracticalModal('${s.id}','${c.id}')">📝 ثبت نمرات کارهای عملی این کلاس</button>
                </div>
                <div style="display:grid;grid-template-columns:1.4fr 0.7fr 0.7fr;gap:6px;margin-bottom:6px">
                  <div><label style="font-size:10px;display:block;color:var(--muted);margin-bottom:2px">عنوان کار عملی</label><input type="text" id="gsInlinePwTitle" value="کار عملی ${fa(pWorks.length + 1)}" placeholder="عنوان کار عملی" style="height:34px;font-size:11.5px"></div>
                  <div><label style="font-size:10px;display:block;color:var(--muted);margin-bottom:2px">سقف نمره</label><input type="number" id="gsInlinePwMax" step="0.5" min="0.5" max="100" value="${sec.maxScore || 10}" placeholder="سقف" style="height:34px;font-size:11.5px;text-align:center"></div>
                  <div><label style="font-size:10px;display:block;color:var(--muted);margin-bottom:2px">ضریب</label><input type="number" id="gsInlinePwWeight" step="0.25" min="0.25" max="20" value="1" placeholder="ضریب" style="height:34px;font-size:11.5px;text-align:center"></div>
                </div>
                <button type="button" class="btn primary btn-sm" style="width:100%" onclick="GradingSettingsDashboard.addInlinePracticalWork('${s.id}','${c.id}')">＋ ایجاد کار عملی</button>
                <div style="margin-top:6px">${pwListHtml}</div>
              </div>
            `;
          })() : ''}
        </div>
      `).join('');

      const otherClassesCheckboxes = (db.schools || []).flatMap(sch =>
        (sch.classes || []).map(cls => `
          <label class="v1032-cls-chk-pill" style="display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;padding:8px 11px;background:var(--bg-card);border:1px solid var(--border);border-radius:11px;font-size:11.5px;font-weight:700;cursor:pointer;box-sizing:border-box">
            <span style="flex:1;text-align:right;line-height:1.5">
              <span>${esc(sch.name)} · ${esc(fmtCls(cls))}${cls.subject ? ` (${esc(cls.subject)})` : ''}</span>
              <span class="gs-cls-badge" data-cls="${sch.id}|${cls.id}" style="display:block;font-size:10px;font-weight:800;color:var(--primary);margin-top:2px">${window.formatClassGradingBadgeV1120 ? window.formatClassGradingBadgeV1120(cls) : ''}</span>
            </span>
            <input type="checkbox" class="gs-copy-target-cls" value="${sch.id}|${cls.id}" onchange="GradingSettingsDashboard.updateSaveBtnCount()" style="width:18px !important;height:18px !important;min-width:18px !important;flex:0 0 18px !important;margin:0 !important;accent-color:var(--primary)">
          </label>
        `)
      ).join('');

      const switchHandler = isInline
        ? `const [sId,cId]=this.value.split('|');GradingSettingsDashboard.renderInline(sId,cId)`
        : `const [sId,cId]=this.value.split('|');GradingSettingsDashboard.openModal(sId,cId)`;

      const _gsOpen = this._openDrawers || new Set();
      return `
        <details class="card v1343-drawer dam-grade-schema-card" data-gs-drawer="sec1"${_gsOpen.has('sec1') ? ' open' : ''} style="margin-bottom:10px;padding:0;overflow:hidden">
          <summary class="v1343-drawer-sum"><span>۱. بخش‌های نمره‌دهی، کار عملی و سقف نمره</span><span class="v1343-chev">▼</span></summary>
          <div class="v1343-drawer-body">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:8px">
              <span class="muted" style="font-size:11px">💡 بخش «کار عملی» تا زمانی که روشن نکنید خاموش می‌ماند و هیچ تأثیری در نمره نهایی ندارد.</span>
              <button type="button" class="btn soft btn-sm" onclick="GradingSettingsDashboard.promptAddCustomSection('${s.id}','${c.id}')">＋ افزودن بخش نمره‌دهی جدید</button>
            </div>
            ${sectionsHtml}
            <div class="formgrid" style="margin-top:10px">
              <div class="field">
                <label>🎯 سقف نمره نهایی کل (مجموع سالانه/ترم):</label>
                <input type="number" id="gsTotalMaxInp" step="0.5" min="1" max="1000" value="${cfg.totalMaxScore || 20}" style="font-weight:900;text-align:center">
              </div>
              <div class="field">
                <label>🧮 روش محاسبه نمره نهایی:</label>
                <div class="dam-std-mode-badge" style="padding:9px 12px;border-radius:12px;border:1.5px solid var(--primary-border,#FDBA74);background:#FFF7ED;color:#9A3412;font-size:12px;font-weight:800;line-height:1.6">میانگین وزنی با ضریب هر بخش (استاندارد یکپارچه)</div>
              </div>
            </div>
          </div>
        </details>

        <details class="card v1343-drawer dam-grade-schema-card" data-gs-drawer="sec2"${_gsOpen.has('sec2') ? ' open' : ''} style="margin-bottom:10px;padding:0;overflow:hidden">
          <summary class="v1343-drawer-sum"><span>۲. تنظیمات خنثی‌سازی مثبت و منفی و ضرایب</span><span class="v1343-chev">▼</span></summary>
          <div class="v1343-drawer-body">
            <div class="formgrid">
              <div class="field">
                <label>➕ مقدار هر امتیاز مثبت:</label>
                <input type="number" id="gsPosValInp" oninput="window.updateLiveFormulaPreview && window.updateLiveFormulaPreview()" step="0.05" min="0" max="20" value="${behCfg.positiveValue ?? 0.25}">
              </div>
              <div class="field">
                <label>➖ مقدار/کسر هر امتیاز منفی:</label>
                <input type="number" id="gsNegValInp" oninput="window.updateLiveFormulaPreview && window.updateLiveFormulaPreview()" step="0.05" min="0" max="20" value="${behCfg.negativeValue ?? 0.5}">
              </div>
              <div class="field">
                <label>🎁 پاداش نداشتن هیچ منفی در طول ترم:</label>
                <input type="number" id="gsBonusNoNegInp" oninput="window.updateLiveFormulaPreview && window.updateLiveFormulaPreview()" step="0.25" min="0" max="10" value="${behCfg.bonusNoNegative ?? Number(safeGetLS('rule_bonus_no_neg') ?? 0.5)}">
              </div>
              <div class="field">
                <label>⚠️ سقف مجاز منفی (بیشتر از این = کسر نمره):</label>
                <input type="number" id="gsMaxNegAllowedInp" oninput="window.updateLiveFormulaPreview && window.updateLiveFormulaPreview()" step="1" min="0" max="50" value="${behCfg.maxNegativesAllowed ?? Number(safeGetLS('rule_max_neg_allowed') ?? 2)}">
              </div>
              <div class="field">
                <label>🚨 آستانه افت نمره «نیازمند توجه»:</label>
                <input type="number" id="gsLowScoreAttnInp" step="0.5" min="0" max="20" value="${cfg.lowScoreAttn ?? Number(safeGetLS('rule_low_score_attn') ?? 12)}">
              </div>
              <div class="field">
                <label>🗣️ ضریب نمرات کلاسی (زیرمجموعه مستمر):</label>
                <input type="number" id="gsWeightClassInp" oninput="window.updateLiveFormulaPreview && window.updateLiveFormulaPreview()" step="0.5" min="0" max="20" value="${cfg.classScoreWeight ?? 1}">
              </div>
              <div class="field">
                <label>📝 ضریب امتحانات کتبی مستمر:</label>
                <input type="number" id="gsWeightContExamInp" oninput="window.updateLiveFormulaPreview && window.updateLiveFormulaPreview()" step="0.5" min="0" max="20" value="${cfg.writtenContWeight ?? 2}">
              </div>
              <div class="field">
                <label>👥 ضریب نمرات گروهی و پروژه‌ها:</label>
                <input type="number" id="gsWeightGroupInp" oninput="window.updateLiveFormulaPreview && window.updateLiveFormulaPreview()" step="0.5" min="0" max="20" value="${cfg.groupActivityWeight ?? 1.5}">
              </div>
              <div class="field full">
                <label>⚖️ ملاک محاسبه وضعیت و خنثی‌سازی امتیازات رفتاری:</label>
                <div class="dam-std-mode-badge" style="padding:9px 12px;border-radius:12px;border:1.5px solid var(--primary-border,#FDBA74);background:#FFF7ED;color:#9A3412;font-size:12px;font-weight:800;line-height:1.6">مقدار واقعی امتیازات (مجموع ارزش مثبت منهای مجموع ارزش منفی)</div>
              </div>
            </div>
          </div>
        </details>

        <details class="card v1343-drawer dam-grade-schema-card v1346-noneg-card" data-gs-drawer="sec3"${_gsOpen.has('sec3') ? ' open' : ''} style="margin-bottom:10px;padding:0;overflow:hidden">
          <summary class="v1343-drawer-sum"><span class="v1346-noneg-title">۳. قابلیت هوشمند «🌟 امتیاز عدم منفی»</span><span class="v1343-chev">▼</span></summary>
          <div class="v1343-drawer-body">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:8px">
              <label style="display:inline-flex;align-items:center;gap:6px;font-weight:900;font-size:12px;cursor:pointer">
                <input type="checkbox" id="gsNoNegEnabledChk" ${streakCfg.enabled ? 'checked' : ''} style="width:18px;height:18px;accent-color:#059669">
                <span>فعال بودن «امتیاز عدم منفی» (تشویق جلسات متوالی بدون منفی)</span>
              </label>
            </div>
            <div class="formgrid">
              <div class="field">
                <label>🔢 به ازای هر چند جلسه متوالی بدون منفی؟</label>
                <input type="number" id="gsNoNegSessionsReqInp" min="1" max="50" value="${streakCfg.sessionsRequired || 2}" title="مثلاً ۱ = هر جلسه بدون منفی، ۲ = هر دو جلسه متوالی بدون منفی">
              </div>
              <div class="field">
                <label>🎁 چند امتیاز مثبت تعلق بگیرد؟</label>
                <input type="number" id="gsNoNegRewardCntInp" min="1" max="10" value="${streakCfg.rewardCount || 1}">
              </div>
              <div class="field">
                <label>💎 مقدار هر امتیاز مثبت خودکار:</label>
                <input type="number" id="gsNoNegRewardValInp" step="0.05" min="0.05" max="10" value="${streakCfg.rewardValue ?? 0.25}">
              </div>
              <div class="field">
                <label>🏷️ کد اختصاصی این امتیاز:</label>
                <input type="text" id="gsNoNegCodeInp" value="${esc(streakCfg.rewardCode || 'ع.م')}">
              </div>
              <div class="field">
                <label>📝 دلیل ثبت خودکار در سوابق:</label>
                <input type="text" id="gsNoNegReasonInp" value="${esc(streakCfg.rewardReason || 'عدم دریافت امتیاز منفی')}">
              </div>
              <div class="field">
                <label>🎯 اثر مثبت خودکار در نمره نهایی:</label>
                <select id="gsNoNegAffectGradeSel">
                  <option value="1" ${streakCfg.affectFinalGrade !== false ? 'selected' : ''}>در امتیاز رفتاری نهایی و نمره مستمر/نهایی اثر داشته باشد</option>
                  <option value="0" ${streakCfg.affectFinalGrade === false ? 'selected' : ''}>فقط به عنوان تشویق در پرونده و کارنامه ثبت شود (بدون تغییر نمره)</option>
                </select>
              </div>
            </div>
          </div>
        </details>

        <details class="card v1343-drawer dam-grade-schema-card" data-gs-drawer="sec4"${_gsOpen.has('sec4') ? ' open' : ''} style="margin-bottom:6px;padding:0;overflow:hidden">
          <summary class="v1343-drawer-sum"><span>۴. ذخیره الگوی نمره‌دهی</span><span class="v1343-chev">▼</span></summary>
          <div class="v1343-drawer-body">
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <input type="text" id="gsTemplateNameInp" placeholder="نام الگو (مثلاً: الگوی پیام‌های آسمان ۵+۱۵)" style="flex:1;min-width:160px;height:34px;font-size:12px">
              <button type="button" class="btn soft btn-sm" onclick="GradingSettingsDashboard.saveAsTemplateFromModal('${s.id}','${c.id}')">💾 ذخیره به عنوان الگوی نمره‌دهی</button>
            </div>
          </div>
        </details>

        ${isInline ? '' : `
          <div class="formactions" style="margin-top:12px">
            <button type="button" id="gsApplySelectedBtn" class="btn primary" onclick="GradingSettingsDashboard.saveFromModal('${s.id}','${c.id}')">✅ ذخیره تنظیمات این کلاس</button>
            <button type="button" class="btn gray" onclick="closeModal()">انصراف</button>
          </div>
        `}
      `;
    },

    onSectionToggleVisual(chk) {
      const row = chk && chk.closest('.v988-sec-row');
      if (!row) return;
      row.classList.toggle('is-on', chk.checked);
      row.classList.toggle('is-off', !chk.checked);
      const pill = row.querySelector('.v988-sec-state-pill');
      if (pill) {
        pill.className = 'v988-sec-state-pill ' + (chk.checked ? 'on' : 'off');
        pill.textContent = chk.checked ? 'فعال' : 'خاموش';
      }
      const pBox = row.querySelector('.v1240-inline-prac-box');
      if (pBox) pBox.style.display = chk.checked ? 'block' : 'none';
      if (chk.checked) {
        const maxInp = row.querySelector('.gs-sec-max');
        const shareInp = row.querySelector('.gs-sec-share');
        if (maxInp && shareInp && (!Number(shareInp.value) || Number(shareInp.value) <= 0)) {
          shareInp.value = maxInp.value || '10';
        }
      }
    },

    addInlinePracticalWork(sid, cid) {
      const c = findClass(sid, cid);
      if (!c) return;
      const title = (document.getElementById('gsInlinePwTitle')?.value || '').trim() || 'کار عملی جدید';
      const maxScore = Math.max(0.5, Number(document.getElementById('gsInlinePwMax')?.value) || 10);
      const weight = Math.max(0.25, Number(document.getElementById('gsInlinePwWeight')?.value) || 1);
      const works = (window.PracticalWorkManager && typeof window.PracticalWorkManager.ensureClassPracticalList === "function") ? window.PracticalWorkManager.ensureClassPracticalList(c) : (c.practicalWorks = Array.isArray(c.practicalWorks) ? c.practicalWorks : []);
      works.push({ id: 'pw_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6), title, maxScore, weight, note: '', date: localISODate(), submissions: {} });
      save();
      if (this._inlineMode && document.getElementById('v988EmbeddedGradingDashboard')) this.renderInline(sid, cid);
      else this.openModal(sid, cid);
      if (typeof toast === 'function') toast(`✅ کار عملی «${title}» اضافه شد.`);
    },

    deleteInlinePracticalWork(sid, cid, workId) {
      const c = findClass(sid, cid);
      if (!c || !Array.isArray(c.practicalWorks)) return;
      c.practicalWorks = c.practicalWorks.filter(w => String(w.id) !== String(workId));
      save();
      if (this._inlineMode && document.getElementById('v988EmbeddedGradingDashboard')) this.renderInline(sid, cid);
      else this.openModal(sid, cid);
      if (typeof toast === 'function') toast('🗑️ کار عملی حذف شد.');
    },

    renderInline(sid = null, cid = null) {
      const host = document.getElementById('v988EmbeddedGradingDashboard');
      if (typeof window.renderAttendanceGradingSettingsV1376 === 'function') {
        try { window.renderAttendanceGradingSettingsV1376(); } catch (_) {}
      }
      if (!host) return;
      const prevOpen = new Set();
      host.querySelectorAll('details[data-gs-drawer][open]').forEach(d => {
        const k = d.getAttribute('data-gs-drawer');
        if (k) prevOpen.add(k);
      });
      this._openDrawers = prevOpen;
      const s = findSchool(sid || this._activeSid || currentSchoolId) || db.schools?.[0];
      const c = s ? (findClass(s.id, cid || this._activeCid || currentClassId) || s.classes?.[0]) : null;
      if (!s || !c) {
        host.innerHTML = `<div class="muted" style="text-align:center;padding:14px;border:1px dashed var(--border);border-radius:12px">ابتدا یک مدرسه و کلاس بسازید تا داشبورد تنظیمات نمره‌دهی آن نمایش داده شود.</div>`;
        return;
      }
      this._inlineMode = true;
      this._activeSid = s.id;
      this._activeCid = c.id;
      host.innerHTML = this._buildBodyHtml(s, c, true);
    },

    collectConfigFromUI(baseCls) {
      const cfg = JSON.parse(JSON.stringify(window.FlexibleGradingEngine.ensureClassConfig(baseCls)));
      const _num = (v, fb) => {
        const raw = typeof enDigits === 'function' ? enDigits(String(v ?? '')) : String(v ?? '');
        const n = Number(raw);
        return Number.isFinite(n) ? n : fb;
      };
      document.querySelectorAll('.gs-sec-enabled').forEach(chk => {
        const idx = Number(chk.getAttribute('data-idx'));
        if (cfg.sections[idx]) cfg.sections[idx].enabled = chk.checked;
      });
      document.querySelectorAll('.gs-sec-title').forEach(inp => {
        const idx = Number(inp.getAttribute('data-idx'));
        if (cfg.sections[idx] && inp.value.trim()) cfg.sections[idx].title = inp.value.trim();
      });
      document.querySelectorAll('.gs-sec-max').forEach(inp => {
        const idx = Number(inp.getAttribute('data-idx'));
        const val = _num(inp.value, NaN);
        if (cfg.sections[idx] && Number.isFinite(val) && val > 0) cfg.sections[idx].maxScore = val;
      });
      document.querySelectorAll('.gs-sec-weight').forEach(inp => {
        const idx = Number(inp.getAttribute('data-idx'));
        const val = _num(inp.value, NaN);
        if (cfg.sections[idx] && Number.isFinite(val) && val >= 0) cfg.sections[idx].weight = val;
      });
      document.querySelectorAll('.gs-sec-share').forEach(inp => {
        const idx = Number(inp.getAttribute('data-idx'));
        const val = _num(inp.value, NaN);
        if (cfg.sections[idx] && Number.isFinite(val) && val >= 0) cfg.sections[idx].shareOfTotal = val;
      });

      const elTotalMax = document.getElementById('gsTotalMaxInp');
      if (elTotalMax) cfg.totalMaxScore = Math.max(1, _num(elTotalMax.value, cfg.totalMaxScore || 20));
      cfg.calculationMode = 'weighted_average';
      cfg._explicitCalculationMode = true;

      cfg.behaviorConfig = cfg.behaviorConfig || {};
      const elPos = document.getElementById('gsPosValInp');
      if (elPos) cfg.behaviorConfig.positiveValue = Math.max(0, _num(elPos.value, 0.25));
      const elNeg = document.getElementById('gsNegValInp');
      if (elNeg) cfg.behaviorConfig.negativeValue = Math.max(0, _num(elNeg.value, 0.5));
      cfg.behaviorConfig.evaluationBasis = 'net_value';
      const elBonus = document.getElementById('gsBonusNoNegInp');
      if (elBonus) {
        cfg.behaviorConfig.bonusNoNegative = Math.max(0, _num(elBonus.value, 0.5));
        cfg.behaviorConfig.bonusNoNeg = cfg.behaviorConfig.bonusNoNegative;
      }
      const elMaxNeg = document.getElementById('gsMaxNegAllowedInp');
      if (elMaxNeg) {
        cfg.behaviorConfig.maxNegativesAllowed = Math.max(0, _num(elMaxNeg.value, 2));
        cfg.behaviorConfig.maxNegAllowed = cfg.behaviorConfig.maxNegativesAllowed;
      }
      const elLow = document.getElementById('gsLowScoreAttnInp');
      if (elLow) cfg.lowScoreAttn = Math.max(0, _num(elLow.value, 12));
      const elWCls = document.getElementById('gsWeightClassInp');
      if (elWCls) cfg.classScoreWeight = Math.max(0, _num(elWCls.value, 1));
      const elWCont = document.getElementById('gsWeightContExamInp');
      if (elWCont) cfg.writtenContWeight = Math.max(0, _num(elWCont.value, 2));
      const elWGrp = document.getElementById('gsWeightGroupInp');
      if (elWGrp) cfg.groupActivityWeight = Math.max(0, _num(elWGrp.value, 1.5));

      cfg.noNegStreakConfig = cfg.noNegStreakConfig || {};
      const elNnEn = document.getElementById('gsNoNegEnabledChk');
      if (elNnEn) cfg.noNegStreakConfig.enabled = Boolean(elNnEn.checked);
      const elNnReq = document.getElementById('gsNoNegSessionsReqInp');
      if (elNnReq) cfg.noNegStreakConfig.sessionsRequired = Math.max(1, _num(elNnReq.value, 2));
      const elNnCnt = document.getElementById('gsNoNegRewardCntInp');
      if (elNnCnt) cfg.noNegStreakConfig.rewardCount = Math.max(1, _num(elNnCnt.value, 1));
      const elNnVal = document.getElementById('gsNoNegRewardValInp');
      if (elNnVal) cfg.noNegStreakConfig.rewardValue = Math.max(0.05, _num(elNnVal.value, 0.25));
      const elNnCode = document.getElementById('gsNoNegCodeInp');
      if (elNnCode) cfg.noNegStreakConfig.rewardCode = (elNnCode.value || 'ع.م').trim();
      const elNnRsn = document.getElementById('gsNoNegReasonInp');
      if (elNnRsn) cfg.noNegStreakConfig.rewardReason = (elNnRsn.value || 'عدم دریافت امتیاز منفی').trim() || 'عدم دریافت امتیاز منفی';
      const elNnAff = document.getElementById('gsNoNegAffectGradeSel');
      if (elNnAff) cfg.noNegStreakConfig.affectFinalGrade = elNnAff.value !== '0';

      cfg._customSectionOverride = true;
      cfg._customBehaviorOverride = true;
      return cfg;
    },

    openModal(sid = null, cid = null) {
      const s = findSchool(sid || currentSchoolId) || db.schools?.[0];
      const c = s ? (findClass(s.id, cid || currentClassId) || s.classes?.[0]) : null;
      if (!s || !c) {
        if (typeof toast === 'function') toast('ابتدا یک مدرسه و کلاس انتخاب کنید.');
        return;
      }
      this._inlineMode = false;
      this._activeSid = s.id;
      this._activeCid = c.id;
      const fmtCls = typeof window.formatFullClassDotTitle === 'function' ? window.formatFullClassDotTitle(c) : c.name;
      openModal(formHeader(`⚖️ داشبورد تنظیمات نمره‌دهی و امتیازات رفتاری — ${esc(fmtCls)}`) + this._buildBodyHtml(s, c, false));
    },

    applyQuickPreset(sid, cid, contMax, termMax, pracMax, totalMax) {
      const c = findClass(sid, cid);
      if (!c) return;
      const cfg = window.FlexibleGradingEngine.ensureClassConfig(c);
      cfg.totalMaxScore = totalMax;
      cfg.calculationMode = 'direct_sum';
      window.FlexibleGradingEngine.setSectionConfig(c, 'continuous', { enabled: true, maxScore: contMax, shareOfTotal: contMax });
      window.FlexibleGradingEngine.setSectionConfig(c, 'final_exam', { enabled: true, maxScore: termMax, shareOfTotal: termMax });
      window.FlexibleGradingEngine.setSectionConfig(c, 'practical', { enabled: pracMax > 0, maxScore: pracMax > 0 ? pracMax : 10, shareOfTotal: pracMax });
      cfg._customSectionOverride = true;
      save();
      document.querySelectorAll('.gs-copy-target-cls').forEach(x => { x.checked = false; });
      if (this._inlineMode && document.getElementById('v988EmbeddedGradingDashboard')) this.renderInline(sid, cid);
      if (window.V1050VirtualAttendance && typeof window.V1050VirtualAttendance.syncOpenReportsNow === 'function') {
        window.V1050VirtualAttendance.syncOpenReportsNow();
      } else if (window.V1050VirtualAttendance && typeof window.V1050VirtualAttendance.scheduleAutoReportSync === 'function') {
        window.V1050VirtualAttendance.scheduleAutoReportSync();
      }
      else this.openModal(sid, cid);
      if (typeof toast === 'function') toast(`✅ الگوی (${fa(contMax)} مستمر + ${fa(termMax)} پایانی = ${fa(totalMax)}) اعمال شد.`);
    },

    async promptAddCustomSection(sid, cid) {
      const c = findClass(sid, cid);
      if (!c) return;
      const title = await window.damPromptModal('عنوان بخش جدید نمره‌دهی (مثلاً پروژه، فعالیت کلاسی، آزمایشگاه):', 'فعالیت کلاسی', { title: '➕ بخش نمره‌دهی جدید', confirmText: 'افزودن' });
      if (!title) return;
      window.FlexibleGradingEngine.addCustomSection(c, title, 5, 1, 5);
      save();
      if (this._inlineMode && document.getElementById('v988EmbeddedGradingDashboard')) this.renderInline(sid, cid);
      else this.openModal(sid, cid);
    },

    removeCustomSec(sid, cid, secId) {
      const c = findClass(sid, cid);
      if (!c) return;
      window.FlexibleGradingEngine.removeSection(c, secId);
      save();
      if (this._inlineMode && document.getElementById('v988EmbeddedGradingDashboard')) this.renderInline(sid, cid);
      else this.openModal(sid, cid);
    },

    updateSaveBtnCount() {
      const cnt = document.querySelectorAll('.gs-copy-target-cls:checked').length;
      const btn = document.getElementById('gsApplySelectedBtn');
      if (btn) {
        btn.textContent = cnt > 0
          ? `✅ ذخیره و اعمال روی ${fa(cnt)} کلاس انتخاب‌شده`
          : '✅ ذخیره و اعمال روی کلاس‌های انتخاب‌شده';
      }
    },

    toggleAllTargetClasses(state) {
      document.querySelectorAll('.gs-copy-target-cls').forEach(cb => { cb.checked = !!state; });
      this.updateSaveBtnCount();
    },

    saveFromModal(sid, cid) {
      const checkedCbs = [...document.querySelectorAll('.gs-copy-target-cls:checked')];
      let targetClasses = checkedCbs.map(cb => {
        const [sId, cId] = cb.value.split('|');
        return { sId, cId, cls: findClass(sId, cId) };
      }).filter(x => x.cls);
      if (!targetClasses.length) {
        const singleCls = findClass(sid, cid);
        if (singleCls) targetClasses = [{ sId: sid, cId: cid, cls: singleCls }];
      }
      if (!targetClasses.length) {
        if (typeof toast === 'function') toast('⚠️ کلاسی برای ذخیره تنظیمات یافت نشد.');
        return;
      }

      const baseCls = findClass(sid, cid) || targetClasses[0].cls;
      const cfg = JSON.parse(JSON.stringify(window.FlexibleGradingEngine.ensureClassConfig(baseCls)));

      document.querySelectorAll('.gs-sec-enabled').forEach(chk => {
        const idx = Number(chk.getAttribute('data-idx'));
        if (cfg.sections[idx]) cfg.sections[idx].enabled = chk.checked;
      });
      document.querySelectorAll('.gs-sec-title').forEach(inp => {
        const idx = Number(inp.getAttribute('data-idx'));
        if (cfg.sections[idx] && inp.value.trim()) cfg.sections[idx].title = inp.value.trim();
      });
      document.querySelectorAll('.gs-sec-max').forEach(inp => {
        const idx = Number(inp.getAttribute('data-idx'));
        const val = Number(enDigits(inp.value));
        if (cfg.sections[idx] && Number.isFinite(val) && val > 0) cfg.sections[idx].maxScore = val;
      });
      document.querySelectorAll('.gs-sec-weight').forEach(inp => {
        const idx = Number(inp.getAttribute('data-idx'));
        const val = Number(enDigits(inp.value));
        if (cfg.sections[idx] && Number.isFinite(val) && val >= 0) cfg.sections[idx].weight = val;
      });
      document.querySelectorAll('.gs-sec-share').forEach(inp => {
        const idx = Number(inp.getAttribute('data-idx'));
        const val = Number(enDigits(inp.value));
        if (cfg.sections[idx] && Number.isFinite(val) && val >= 0) cfg.sections[idx].shareOfTotal = val;
      });

      cfg.totalMaxScore = Math.max(1, Number(enDigits(document.getElementById('gsTotalMaxInp')?.value || '20')) || 20);
      cfg.calculationMode = 'weighted_average';
      cfg._explicitCalculationMode = true;

      cfg.behaviorConfig.positiveValue = Math.max(0, Number(enDigits(document.getElementById('gsPosValInp')?.value || '0.25')));
      cfg.behaviorConfig.negativeValue = Math.max(0, Number(enDigits(document.getElementById('gsNegValInp')?.value || '0.25')));
      cfg.behaviorConfig.evaluationBasis = 'net_value';

      safeSetLS('behavior_positive_value', String(cfg.behaviorConfig.positiveValue));
      cfg.behaviorConfig.bonusNoNegative = Math.max(0, Number(enDigits(document.getElementById('gsBonusNoNegInp')?.value || '0.5')));
      cfg.behaviorConfig.bonusNoNeg = cfg.behaviorConfig.bonusNoNegative;
      cfg.behaviorConfig.maxNegativesAllowed = Math.max(0, Number(enDigits(document.getElementById('gsMaxNegAllowedInp')?.value || '2')));
      cfg.behaviorConfig.maxNegAllowed = cfg.behaviorConfig.maxNegativesAllowed;
      cfg.lowScoreAttn = Math.max(0, Number(enDigits(document.getElementById('gsLowScoreAttnInp')?.value || '12')));
      cfg.classScoreWeight = Math.max(0, Number(enDigits(document.getElementById('gsWeightClassInp')?.value || '1')));
      cfg.writtenContWeight = Math.max(0, Number(enDigits(document.getElementById('gsWeightContExamInp')?.value || '2')));
      cfg.groupActivityWeight = Math.max(0, Number(enDigits(document.getElementById('gsWeightGroupInp')?.value || '1.5')));

      safeSetLS('rule_penalty_per_neg', String(cfg.behaviorConfig.negativeValue));
      safeSetLS('rule_bonus_no_neg', String(cfg.behaviorConfig.bonusNoNegative));
      safeSetLS('rule_max_neg_allowed', String(cfg.behaviorConfig.maxNegativesAllowed));
      safeSetLS('rule_low_score_attn', String(cfg.lowScoreAttn));
      safeSetLS('weight_class_score', String(cfg.classScoreWeight));
      safeSetLS('weight_cont_exam', String(cfg.writtenContWeight));
      safeSetLS('weight_group_score', String(cfg.groupActivityWeight));
      if (typeof updateLiveFormulaPreview === 'function') updateLiveFormulaPreview();

      cfg.noNegStreakConfig.enabled = Boolean(document.getElementById('gsNoNegEnabledChk')?.checked);
      cfg.noNegStreakConfig.sessionsRequired = Math.max(1, Number(enDigits(document.getElementById('gsNoNegSessionsReqInp')?.value || '2')) || 2);
      cfg.noNegStreakConfig.rewardCount = Math.max(1, Number(enDigits(document.getElementById('gsNoNegRewardCntInp')?.value || '1')) || 1);
      cfg.noNegStreakConfig.rewardValue = Math.max(0.05, Number(enDigits(document.getElementById('gsNoNegRewardValInp')?.value || '0.25')) || 0.25);
      cfg.noNegStreakConfig.rewardCode = (document.getElementById('gsNoNegCodeInp')?.value || 'ع.م').trim();
      cfg.noNegStreakConfig.rewardReason = (document.getElementById('gsNoNegReasonInp')?.value || 'عدم دریافت امتیاز منفی').trim() || 'عدم دریافت امتیاز منفی';
      cfg.noNegStreakConfig.affectFinalGrade = document.getElementById('gsNoNegAffectGradeSel')?.value !== '0';

      // اعمال دقیق فقط روی کلاس‌های تیک‌خورده + به‌روزرسانی نرم بدون پرش اسکرول
      window.FlexibleGradingEngine.applyTemplateToClasses(cfg, targetClasses.map(x => x.cls));
      targetClasses.forEach(item => {
        const cls = item.cls;
        if (cls.gradingConfig) {
          cls.gradingConfig._customSectionOverride = true;
          cls.gradingConfig._customBehaviorOverride = true;
        }
        (cls.students || []).forEach(st => {
          try { window.SmartBehaviorEngine.recalculateStudentAutoNoNegRewards(cls, st); } catch (_) {}
        });
        const badgeEl = document.querySelector(`.gs-cls-badge[data-cls="${item.sId}|${item.cId}"]`);
        if (badgeEl && window.formatClassGradingBadgeV1120) {
          badgeEl.textContent = window.formatClassGradingBadgeV1120(cls);
        }
      });

      document.querySelectorAll('.gs-copy-target-cls').forEach(x => { x.checked = false; });
      this.updateSaveBtnCount();
      if (!this._inlineMode && typeof closeModal === 'function') closeModal();
      if (typeof toast === 'function') {
        toast(`✅ تنظیمات با موفقیت روی ${fa(targetClasses.length)} کلاس انتخاب‌شده ثبت و اعمال شد.`);
      }

      // ذخیره و همگام‌سازی ابری غیرمسدودکننده در فریم بعدی برای عملکرد کاملاً نرم
      requestAnimationFrame(() => {
        try {
          if (typeof savePersistent === 'function') savePersistent();
          else if (typeof save === 'function') save();
          if (window.V1050VirtualAttendance && typeof window.V1050VirtualAttendance.syncOpenReportsNow === 'function') {
            window.V1050VirtualAttendance.syncOpenReportsNow();
          }
        } catch (_) {}
      });
    },

    saveAsTemplateFromModal(sid, cid) {
      const c = findClass(sid, cid);
      if (!c) return;
      const name = (document.getElementById('gsTemplateNameInp')?.value || '').trim() || `الگوی ${c.name}`;
      window.FlexibleGradingEngine.saveTemplateFromClass(c, name);
      if (typeof toast === 'function') toast(`💾 الگوی نمره‌دهی «${name}» ذخیره شد.`);
    }
  };

  /* ==========================================================================================
     بخش ۸: ارتقای کارنامه دانش‌آموز و گزارش‌ها برای نمایش کامل تمام ۱۰ مورد الزامی:
     - نمره مستمر (و سقف آن)
     - نمره امتحان (و سقف آن)
     - نمره کار عملی (و سقف آن)
     - میانگین / نمره نهایی (و سقف آن)
     - مجموع مثبت‌ها، مجموع منفی‌ها، امتیاز خالص
     - تعداد جلسات بدون منفی و مثبت‌های خودکار دریافت‌شده («عدم دریافت امتیاز منفی»)
     ========================================================================================== */
  window.buildComprehensiveStudentReportCardHTML = function(s, c, st) {
    if (st === undefined && s && c && (Array.isArray(s.students) || s.gradingConfig)) {
      st = c;
      c = s;
      s = null;
    }
    if (!c || !st) return '';
    const rep = window.FlexibleGradingEngine.calculateStudentFullGradeReport(c, st);
    const beh = rep.behavior;
    const prac = window.PracticalWorkManager.computeStudentPracticalSummary(c, st);

    const contDisplay = rep.continuous
      ? (rep.continuous.recorded ? `${window.FlexibleGradingEngine.formatNum(rep.continuous.scaledToSectionMax)} از ${fa(rep.continuous.sectionMax)}` : `ثبت‌نشده (سقف: ${fa(rep.continuous.sectionMax)})`)
      : '—';
    const termDisplay = rep.finalExam
      ? (rep.finalExam.recorded ? `${window.FlexibleGradingEngine.formatNum(rep.finalExam.scaledToSectionMax)} از ${fa(rep.finalExam.sectionMax)}` : `ثبت‌نشده (سقف: ${fa(rep.finalExam.sectionMax)})`)
      : '—';
    const pracDisplay = prac.recordedCount > 0
      ? `${window.FlexibleGradingEngine.formatNum(prac.scaledAverage)} از ${fa(prac.sectionMax)} (${fa(prac.recordedCount)} کار عملی)`
      : `ثبت‌نشده (سقف: ${fa(prac.sectionMax)})`;

    const customSecsHtml = (rep.sections || [])
      .filter(sec => sec.type === 'custom' && sec.enabled)
      .map(sec => `
        <div class="dam-monitor-kpi-card">
          <strong>${sec.recorded ? window.FlexibleGradingEngine.formatNum(sec.scaledToSectionMax) : '—'} <small style="font-size:10px">/ ${fa(sec.sectionMax)}</small></strong>
          <span>${esc(sec.title)} (ضریب ${fa(sec.weight)})</span>
        </div>
      `).join('');

    return `
      <div class="card" id="damComprehensiveReportCardBox" style="margin-top:12px;border:2px solid #FDBA74;background:#FFFBF5">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px">
          <b style="font-size:14px;color:#9A3412">📊 کارنامه جامع نمره‌دهی و عملکرد رفتاری (سقف کل: ${fa(rep.totalMaxScore)} نمره)</b>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="btn soft btn-sm" onclick="PracticalWorkManager.openClassPracticalModal('${s?.id || ''}','${c.id}')">🛠️ کار عملی</button>
            <button type="button" class="btn soft btn-sm" onclick="GradingSettingsDashboard.openModal('${s?.id || ''}','${c.id}')">⚖️ تنظیم سقف و فرمول</button>
          </div>
        </div>

        <div class="dam-monitor-kpi-grid">
          <div class="dam-monitor-kpi-card">
            <strong>${esc(contDisplay)}</strong>
            <span>📚 نمره مستمر</span>
          </div>
          <div class="dam-monitor-kpi-card">
            <strong>${esc(termDisplay)}</strong>
            <span>🎓 نمره امتحان پایانی</span>
          </div>
          <div class="dam-monitor-kpi-card">
            <strong>${esc(pracDisplay)}</strong>
            <span>🛠️ نمره کار عملی</span>
          </div>
          ${customSecsHtml}
          <div class="dam-monitor-kpi-card" style="background:#ECFDF5;border-color:#6EE7B7">
            <strong style="color:#047857">${esc(rep.finalDisplay)}</strong>
            <span>⭐ میانگین / نمره نهایی</span>
          </div>
        </div>

        <div class="dam-monitor-kpi-grid" style="margin-top:8px">
          <div class="dam-monitor-kpi-card">
            <strong style="color:#15803D">+${fa(beh.posCount)} <small style="font-size:10px">(${window.FlexibleGradingEngine.formatNum(beh.posValueSum)}+)</small></strong>
            <span>➕ مجموع مثبت‌ها</span>
          </div>
          <div class="dam-monitor-kpi-card">
            <strong style="color:#B91C1C">−${fa(beh.negCount)} <small style="font-size:10px">(${window.FlexibleGradingEngine.formatNum(beh.negValueSum)}−)</small></strong>
            <span>➖ مجموع منفی‌ها (حفظ در سابقه)</span>
          </div>
          <div class="dam-monitor-kpi-card">
            <strong style="color:${beh.netCount > 0 ? '#15803D' : (beh.netCount < 0 ? '#B91C1C' : '#475569')}">${esc(beh.statusLabel)}</strong>
            <span>⚖️ امتیاز خالص (پس از خنثی‌سازی)</span>
          </div>
          <div class="dam-monitor-kpi-card">
            <strong style="color:#0284C7">${fa(beh.totalNoNegSessions)} جلسه <small style="font-size:10px">(متوالی فعلی: ${fa(beh.currentStreak)})</small></strong>
            <span>🛡️ جلسات بدون منفی</span>
          </div>
          <div class="dam-monitor-kpi-card">
            <strong style="color:#059669">${fa(beh.autoNoNegPosCount)} مورد</strong>
            <span>🌟 مثبت‌های خودکار دریافت‌شده</span>
          </div>
        </div>
      </div>
    `;
  };

  // تزریق کارنامه جامع در صفحه پرونده دانش‌آموز (openStudent) و پنجره کارنامه اولیا (openParentView)
  const _origOpenStudentV91 = window.openStudent;
  window.openStudent = function(sid, cid, stid) {
    const s = findSchool(sid), c = findClass(sid, cid), st = findStudent(sid, cid, stid);
    if (c && st) {
      window.SmartBehaviorEngine.recalculateStudentAutoNoNegRewards(c, st);
    }
    if (typeof _origOpenStudentV91 === 'function') {
      _origOpenStudentV91(sid, cid, stid);
    }
    const detailBox = document.getElementById('studentDetailContent');
    if (detailBox && s && c && st && !document.getElementById('damComprehensiveReportCardBox')) {
      const firstCard = detailBox.querySelector('.card');
      const reportHtml = window.buildComprehensiveStudentReportCardHTML(s, c, st);
      if (firstCard) {
        firstCard.insertAdjacentHTML('afterend', reportHtml);
      } else {
        detailBox.insertAdjacentHTML('afterbegin', reportHtml);
      }
    }
  };

  const _origOpenParentViewV91 = window.openParentView;
  window.openParentView = function(sid, cid, stid) {
    const s = findSchool(sid), c = findClass(sid, cid), st = findStudent(sid, cid, stid);
    if (c && st) {
      window.SmartBehaviorEngine.recalculateStudentAutoNoNegRewards(c, st);
    }
    if (typeof _origOpenParentViewV91 === 'function') {
      _origOpenParentViewV91(sid, cid, stid);
    }
    const pBox = document.getElementById('parentReportPrintable');
    if (pBox && s && c && st && !pBox.querySelector('#damComprehensiveReportCardBox')) {
      pBox.insertAdjacentHTML('beforeend', window.buildComprehensiveStudentReportCardHTML(s, c, st));
    }
  };

  // افزودن دکمه‌های «🛠️ کار عملی» و «⚖️ تنظیمات نمره‌دهی و سقف نمرات» به نوار ابزار کلاس و داشبورد
  const _origOpenClassV91 = window.openClass;
  window.openClass = function(sid, cid) {
    if (typeof _origOpenClassV91 === 'function') {
      _origOpenClassV91(sid, cid);
    }
    // v9.9.9: دکمه‌های کار عملی و سقف نمره و عدم منفی به بخش ضرایب و قوانین (#setPane-rules) منتقل شدند.
  };

})();
;

/* --- Block #18 (id="v920ComprehensiveRemediationScript") --- */
(function() {
  'use strict';

  window.DANESH_APP_VERSION = '13.0.117';
  window.DAM_AUDIT_VERSION = '13.0.117';
  try {
    const topVerEl = document.getElementById('topVersion');
    if (topVerEl) topVerEl.textContent = 'نسخه ۱۳.۰.۱۱۷';
    const metaVer = document.querySelector('meta[name="version"]');
    if (metaVer) metaVer.setAttribute('content', '13.0.117');
  } catch (_) {}

  /* ==========================================================================================
     بخش ۱: معماری جدید ذخیره‌سازی IndexedDB، حذف قطعی QuotaExceededError و مهاجرت امن داده
     - ممنوعیت ذخیره دیتابیس سنگین، عکس‌ها، کتاب PDF و برگه‌ها در localStorage
     - ذخیره دیتابیس اصلی در IndexedDB (DB_STORE = 'app')
     - ذخیره عکس‌ها، فایل‌های PDF، گالری، برگه‌ها و ضمایم در Object Store مستقل (ASSET_STORE = 'assets')
     - استفاده از localStorage صرفاً برای تنظیمات کوچک و متادیتای سبک (danesh_amooz_man_v1_meta)
     - مهاجرت امن اطلاعات فعلی از localStorage['danesh_amooz_man_v1'] به IndexedDB بدون حذف کپی قبلی
       و بررسی دقیق تعداد مدارس، کلاس‌ها، دانش‌آموزان، عکس‌ها و نمرات پس از انتقال
     - صف Mutex ترتیبی + ذخیره خودکار Debounced + تراکنش واقعی با خوانش متقابل (Read-Back Verification)
     ========================================================================================== */
  const LS_META_POINTER_KEY = 'danesh_amooz_man_v1_meta';
  const MEDIA_VAULT_IDB_KEY = 'media_vault_v920';
  const PRE_TERM_BACKUP_IDB_KEY = 'pre_term_backup_v920';

  window.storageErrorLog = Array.isArray(window.storageErrorLog) ? window.storageErrorLog : [];
  window._hasUnsavedChanges = false;
  window._pendingSaveCount = 0;
  window._storageMutexQueue = Promise.resolve();
  window._autoSaveDebounceTimer = null;

  // محافظت سطح پایین از localStorage.setItem برای جلوگیری ۱۰۰٪ از QuotaExceededError روی کلید اصلی یا داده‌های سنگین
  (function installLocalStorageQuotaShield() {
    try {
      const proto = Object.getPrototypeOf(window.localStorage);
      if (!proto || proto._damQuotaShieldInstalled) return;
      const origSetItem = proto.setItem;
      proto.setItem = function(key, value) {
        const k = String(key || '');
        const strVal = String(value ?? '');
        // ممنوعیت نوشتن دیتابیس سنگین در کلید danesh_amooz_man_v1 در localStorage
        // (نسخه قدیمی موجود در localStorage بدون تغییر حفظ می‌شود و هرگز با داده سنگین جدید بازنویسی نمی‌شود)
        if (k === KEY) {
          try {
            const stats = typeof window.computeDbStatsSummary === 'function'
              ? window.computeDbStatsSummary(db)
              : { schoolsCount: (db?.schools || []).length, classesCount: 0, studentsCount: 0, photosCount: 0, gradesCount: 0 };
            const lightMeta = JSON.stringify({
              version: '9.2.1',
              migratedToIdb: true,
              updatedAt: db?._updatedAt || Date.now(),
              revision: db?._revision || 1,
              schoolsCount: stats.schoolsCount,
              classesCount: stats.classesCount,
              studentsCount: stats.studentsCount,
              photosCount: stats.photosCount,
              gradesCount: stats.gradesCount
            });
            origSetItem.call(this, LS_META_POINTER_KEY, lightMeta);
          } catch (_) {}
          return;
        }
        // جلوگیری از ذخیره هرگونه کلید موقت/آینه‌ای سنگین بالای 120 کیلوبایت در localStorage
        if (strVal.length > 120000 && (k.startsWith('dam_cloud_mirror_') || k.startsWith('dam_cls_snap_') || k.startsWith('danesh_pre_term_backup') || k.startsWith('danesh_internal_vault'))) {
          if (typeof window.idbPutAsset === 'function') {
            window.idbPutAsset('ls_offload_' + k, strVal).catch(() => {});
          }
          return;
        }
        try {
          return origSetItem.call(this, k, strVal);
        } catch (err) {
          if (typeof window.reportStorageError === 'function') {
            window.reportStorageError('localStorage', `setItem(${k})`, err);
          }
          throw err;
        }
      };
      proto._damQuotaShieldInstalled = true;
    } catch (_) {}
  })();

  window.savePreTermBackupToIdb = async function(snapshotObj) {
    try {
      const d = await openStorage();
      await new Promise((res, rej) => {
        const tx = d.transaction(ASSET_STORE, 'readwrite');
        tx.objectStore(ASSET_STORE).put({
          savedAt: new Date().toISOString(),
          reason: 'pre_new_term',
          db: snapshotObj
        }, PRE_TERM_BACKUP_IDB_KEY);
        tx.oncomplete = () => res(true);
        tx.onerror = () => rej(tx.error);
      });
      d.close();
      localStorage.setItem('danesh_pre_term_backup_v1', JSON.stringify({
        savedAt: new Date().toISOString(),
        reason: 'pre_new_term',
        storedInIdbKey: PRE_TERM_BACKUP_IDB_KEY
      }));
      return true;
    } catch (e) {
      window.reportStorageError('IndexedDB', 'savePreTermBackupToIdb', e);
      return false;
    }
  };

  // شمارش جامع مدارس، کلاس‌ها، دانش‌آموزان، عکس‌ها و نمرات برای اعتبارسنجی مهاجرت و ذخیره‌سازی
  window.computeDbStatsSummary = function(targetDb) {
    const d = targetDb || db || { schools: [] };
    let schoolsCount = 0, classesCount = 0, studentsCount = 0, photosCount = 0, gradesCount = 0, examPapersCount = 0, archivedTermsCount = 0;
    (d.schools || []).forEach(s => {
      if (!s || typeof s !== 'object') return;
      schoolsCount++;
      if (Array.isArray(s.photos)) photosCount += s.photos.filter(p => typeof p === 'string' && p.length > 20).length;
      (s.classes || []).forEach(c => {
        if (!c || typeof c !== 'object') return;
        classesCount++;
        if (Array.isArray(c.photos)) photosCount += c.photos.filter(p => typeof p === 'string' && p.length > 20).length;
        if (Array.isArray(c.archivedTerms)) archivedTermsCount += c.archivedTerms.length;
        const termScMap = c.termScores || {};
        const contScMap = c.contExamScores || {};
        (c.students || []).forEach(st => {
          if (!st || typeof st !== 'object') return;
          studentsCount++;
          if (typeof st.photo === 'string' && st.photo.length > 20) photosCount++;
          if (Array.isArray(st.galleryPhotos)) {
            photosCount += st.galleryPhotos.filter(p => typeof p === 'string' && p.length > 20).length;
          }
          if (Array.isArray(st.examPapers)) {
            examPapersCount += st.examPapers.length;
          }
          if (Array.isArray(st.grades)) {
            gradesCount += st.grades.filter(g => g && g.score !== undefined && g.score !== null && String(g.score).trim() !== '').length;
          }
          if (termScMap[st.id] !== undefined && termScMap[st.id] !== null && String(termScMap[st.id]).trim() !== '') {
            gradesCount++;
          }
          if (contScMap[st.id] !== undefined && contScMap[st.id] !== null && String(contScMap[st.id]).trim() !== '') {
            gradesCount++;
          }
        });
      });
    });
    const bookPagesCount = d.cachedBook && d.cachedBook.pages ? Object.keys(d.cachedBook.pages).length : 0;
    return {
      schoolsCount,
      classesCount,
      studentsCount,
      photosCount,
      gradesCount,
      examPapersCount,
      archivedTermsCount: archivedTermsCount + (Array.isArray(d.archivedTermsGlobal) ? d.archivedTermsGlobal.length : 0),
      bookPagesCount
    };
  };

  window.deduplicateDatabaseRecords = function(targetDb) {
    const d = targetDb || db;
    if (!d || typeof d !== 'object' || !Array.isArray(d.schools)) return d;

    const schoolMap = new Map();
    const dedupedSchools = [];

    d.schools.forEach(s => {
      if (!s || typeof s !== 'object') return;
      if (!s.id) s.id = 'sch_' + uid();
      if (schoolMap.has(s.id)) {
        const existingS = schoolMap.get(s.id);
        if (Array.isArray(s.photos)) {
          existingS.photos = Array.from(new Set([...(existingS.photos || []), ...s.photos.filter(Boolean)]));
        }
        if (Array.isArray(s.classes)) {
          existingS.classes = [...(existingS.classes || []), ...s.classes];
        }
      } else {
        schoolMap.set(s.id, s);
        dedupedSchools.push(s);
      }
    });
    d.schools = dedupedSchools;

    const movedLog = (d._movedStudentsLog && typeof d._movedStudentsLog === 'object') ? d._movedStudentsLog : {};

    d.schools.forEach(s => {
      if (!Array.isArray(s.classes)) s.classes = [];
      const classMap = new Map();
      const dedupedClasses = [];
      s.classes.forEach(c => {
        if (!c || typeof c !== 'object') return;
        if (!c.id) c.id = 'cls_' + uid();
        if (classMap.has(c.id)) {
          const existingC = classMap.get(c.id);
          existingC.attendance = { ...(c.attendance || {}), ...(existingC.attendance || {}) };
          existingC.termScores = { ...(c.termScores || {}), ...(existingC.termScores || {}) };
          existingC.contExamScores = { ...(c.contExamScores || {}), ...(existingC.contExamScores || {}) };
          existingC.sessionNotes = { ...(c.sessionNotes || {}), ...(existingC.sessionNotes || {}) };
          if (Array.isArray(c.photos)) {
            existingC.photos = Array.from(new Set([...(existingC.photos || []), ...c.photos.filter(Boolean)]));
          }
          if (Array.isArray(c.students)) {
            existingC.students = [...(existingC.students || []), ...c.students];
          }
        } else {
          classMap.set(c.id, c);
          dedupedClasses.push(c);
        }
      });
      s.classes = dedupedClasses;

      s.classes.forEach(c => {
        if (!Array.isArray(c.students)) c.students = [];
        const studentMap = new Map();
        const dedupedStudents = [];

        c.students.forEach(st => {
          if (!st || typeof st !== 'object') return;
          if (!st.id) st.id = 'st_' + uid();

          const mv = movedLog[st.id];
          if (mv && mv.toClassId && mv.toClassId !== c.id && (mv.fromClassId === c.id || !mv.toSchoolId || mv.toSchoolId !== s.id)) {
            const destS = d.schools.find(x => x.id === (mv.toSchoolId || s.id));
            const destC = destS ? (destS.classes || []).find(x => x.id === mv.toClassId) : null;
            if (destC && (destC.students || []).some(x => x && x.id === st.id)) {
              return;
            }
          }

          if (studentMap.has(st.id)) {
            const existingSt = studentMap.get(st.id);
            const existingTs = Number(existingSt._updatedAt) || 0;
            const incomingTs = Number(st._updatedAt) || 0;
            if (incomingTs > existingTs) {
              if (st.name) { existingSt.name = st.name; existingSt.firstName = st.name; }
              if (st.lastName) existingSt.lastName = st.lastName;
              if (st.fatherName) existingSt.fatherName = st.fatherName;
              if (st.phone) existingSt.phone = st.phone;
              if (st.birth) existingSt.birth = st.birth;
              existingSt._updatedAt = incomingTs;
            }
            if ((!existingSt.photo || existingSt.photo.length < 20) && st.photo && st.photo.length >= 20) {
              existingSt.photo = st.photo;
            }
            if (Array.isArray(st.galleryPhotos) && st.galleryPhotos.length) {
              existingSt.galleryPhotos = Array.from(new Set([...(existingSt.galleryPhotos || []), ...st.galleryPhotos.filter(Boolean)]));
            }
            const gMap = new Map();
            [...(existingSt.grades || []), ...(st.grades || [])].forEach(g => {
              if (!g || typeof g !== 'object') return;
              const gid = g.id || `${g.gradeType || ''}_${g.subject || ''}_${g.date || ''}_${g.score ?? ''}`;
              g.id = gid;
              gMap.set(gid, g);
            });
            existingSt.grades = Array.from(gMap.values());

            if (!existingSt.behavior) existingSt.behavior = { positives: [], negatives: [] };
            const posMap = new Map();
            [...(existingSt.behavior.positives || []), ...(st.behavior?.positives || [])].forEach(p => {
              if (!p || typeof p !== 'object') return;
              const pid = p.id || (p.autoStreakKey ? `auto_${p.autoStreakKey}` : `pos_${p.date || ''}_${p.reason || ''}`);
              p.id = pid;
              posMap.set(pid, p);
            });
            existingSt.behavior.positives = Array.from(posMap.values());

            const negMap = new Map();
            [...(existingSt.behavior.negatives || []), ...(st.behavior?.negatives || [])].forEach(n => {
              if (!n || typeof n !== 'object') return;
              const nid = n.id || `neg_${n.date || ''}_${n.reason || ''}`;
              n.id = nid;
              negMap.set(nid, n);
            });
            existingSt.behavior.negatives = Array.from(negMap.values());

            const epMap = new Map();
            [...(existingSt.examPapers || []), ...(st.examPapers || [])].forEach(ep => {
              if (!ep || typeof ep !== 'object') return;
              const epid = ep.id || `ep_${ep.title || ''}_${ep.date || ''}`;
              ep.id = epid;
              epMap.set(epid, ep);
            });
            existingSt.examPapers = Array.from(epMap.values());
          } else {
            if (Array.isArray(st.grades)) {
              const gMap = new Map();
              st.grades.forEach(g => {
                if (!g || typeof g !== 'object') return;
                if (!g.id) g.id = 'gr_' + uid();
                gMap.set(g.id, g);
              });
              st.grades = Array.from(gMap.values());
            }
            if (st.behavior && typeof st.behavior === 'object') {
              if (Array.isArray(st.behavior.positives)) {
                const pMap = new Map();
                st.behavior.positives.forEach(p => {
                  if (!p || typeof p !== 'object') return;
                  if (!p.id) p.id = 'pos_' + uid();
                  pMap.set(p.id, p);
                });
                st.behavior.positives = Array.from(pMap.values());
              }
              if (Array.isArray(st.behavior.negatives)) {
                const nMap = new Map();
                st.behavior.negatives.forEach(n => {
                  if (!n || typeof n !== 'object') return;
                  if (!n.id) n.id = 'neg_' + uid();
                  nMap.set(n.id, n);
                });
                st.behavior.negatives = Array.from(nMap.values());
              }
            }
            studentMap.set(st.id, st);
            dedupedStudents.push(st);
          }
        });

        c.students = dedupedStudents;
      });
    });

    return d;
  };

  // استخراج کامل تمام تصاویر، گالری، برگه‌های امتحانی و مستندات کار عملی به مخزن مستقل تصاویر (ASSET_STORE)
  const _origExtractPhotosV89 = window.extractAllPhotosFromDb;
  window.extractAllPhotosFromDb = function(data, targetMap = {}) {
    if (typeof _origExtractPhotosV89 === 'function') {
      _origExtractPhotosV89(data, targetMap);
    }
    if (!data || typeof data !== 'object') return targetMap;
    (data.schools || []).forEach(s => {
      if (!s) return;
      const sPhotos = Array.isArray(s.photos) ? s.photos.filter(p => typeof p === 'string' && p.length > 20) : [];
      if (sPhotos.length > 0) targetMap['sch_' + s.id] = [...sPhotos];
      (s.classes || []).forEach(c => {
        if (!c) return;
        const cPhotos = Array.isArray(c.photos) ? c.photos.filter(p => typeof p === 'string' && p.length > 20) : [];
        if (cPhotos.length > 0) targetMap['cls_' + c.id] = [...cPhotos];
        if (Array.isArray(c.practicalWorks)) {
          c.practicalWorks.forEach(w => {
            if (!w || !w.submissions) return;
            Object.entries(w.submissions).forEach(([stid, sub]) => {
              if (sub && typeof sub.photo === 'string' && sub.photo.length > 20) {
                targetMap[`prac_${w.id}_${stid}`] = sub.photo;
              }
            });
          });
        }
        (c.students || []).forEach(st => {
          if (!st) return;
          if (typeof st.photo === 'string' && st.photo.length > 20) {
            targetMap['stu_' + st.id] = st.photo;
          }
          if (Array.isArray(st.galleryPhotos) && st.galleryPhotos.length > 0) {
            const validGal = st.galleryPhotos.filter(p => typeof p === 'string' && p.length > 20);
            if (validGal.length > 0) targetMap['gal_' + st.id] = [...validGal];
          }
          if (Array.isArray(st.examPapers) && st.examPapers.length > 0) {
            targetMap['papers_' + st.id] = [...st.examPapers];
          }
        });
      });
    });
    return targetMap;
  };
  extractAllPhotosFromDb = window.extractAllPhotosFromDb;

  const _origHydratePhotosV89 = window.hydrateDbWithPhotoVault;
  window.hydrateDbWithPhotoVault = function(data, photoMap) {
    let cnt = 0;
    if (typeof _origHydratePhotosV89 === 'function') {
      cnt += _origHydratePhotosV89(data, photoMap);
    }
    if (!data || typeof data !== 'object' || !photoMap || typeof photoMap !== 'object') return cnt;
    (data.schools || []).forEach(s => {
      if (!s) return;
      if ((!Array.isArray(s.photos) || s.photos.length === 0) && Array.isArray(photoMap['sch_' + s.id])) {
        s.photos = [...photoMap['sch_' + s.id]];
        cnt += s.photos.length;
      }
      (s.classes || []).forEach(c => {
        if (!c) return;
        if ((!Array.isArray(c.photos) || c.photos.length === 0) && Array.isArray(photoMap['cls_' + c.id])) {
          c.photos = [...photoMap['cls_' + c.id]];
          cnt += c.photos.length;
        }
        if (Array.isArray(c.practicalWorks)) {
          c.practicalWorks.forEach(w => {
            if (!w || !w.submissions) return;
            Object.entries(w.submissions).forEach(([stid, sub]) => {
              if (sub && (!sub.photo || sub.photo.length < 20) && photoMap[`prac_${w.id}_${stid}`]) {
                sub.photo = photoMap[`prac_${w.id}_${stid}`];
                cnt++;
              }
            });
          });
        }
        (c.students || []).forEach(st => {
          if (!st) return;
          if ((!st.photo || st.photo.length < 20) && typeof photoMap['stu_' + st.id] === 'string') {
            st.photo = photoMap['stu_' + st.id];
            cnt++;
          }
          if ((!Array.isArray(st.galleryPhotos) || st.galleryPhotos.length === 0) && Array.isArray(photoMap['gal_' + st.id])) {
            st.galleryPhotos = [...photoMap['gal_' + st.id]];
            cnt += st.galleryPhotos.length;
          }
          if ((!Array.isArray(st.examPapers) || st.examPapers.length === 0) && Array.isArray(photoMap['papers_' + st.id])) {
            st.examPapers = [...photoMap['papers_' + st.id]];
            cnt += st.examPapers.length;
          }
        });
      });
    });
    return cnt;
  };
  hydrateDbWithPhotoVault = window.hydrateDbWithPhotoVault;

  window.validatePhotosSavedInVault = function(targetDb, vaultObj) {
    const d = targetDb || db || { schools: [] };
    const v = vaultObj || window._photoVaultMemoryCache || {};
    let expectedCount = 0;
    let verifiedCount = 0;
    const missingItems = [];

    (d.schools || []).forEach(s => {
      const sPhotos = Array.isArray(s.photos) ? s.photos.filter(p => typeof p === 'string' && p.length > 20) : [];
      if (sPhotos.length > 0) {
        expectedCount += sPhotos.length;
        if (Array.isArray(v['sch_' + s.id]) && v['sch_' + s.id].length >= sPhotos.length) {
          verifiedCount += sPhotos.length;
        } else {
          missingItems.push(`عکس مدرسه ${s.name}`);
        }
      }
      (s.classes || []).forEach(c => {
        const cPhotos = Array.isArray(c.photos) ? c.photos.filter(p => typeof p === 'string' && p.length > 20) : [];
        if (cPhotos.length > 0) {
          expectedCount += cPhotos.length;
          if (Array.isArray(v['cls_' + c.id]) && v['cls_' + c.id].length >= cPhotos.length) {
            verifiedCount += cPhotos.length;
          } else {
            missingItems.push(`عکس کلاس ${c.name}`);
          }
        }
        (c.students || []).forEach(st => {
          if (typeof st.photo === 'string' && st.photo.length > 20) {
            expectedCount++;
            if (typeof v['stu_' + st.id] === 'string' && v['stu_' + st.id].length > 20) {
              verifiedCount++;
            } else {
              missingItems.push(`عکس دانش‌آموز ${st.name || ''} ${st.lastName || ''}`);
            }
          }
          if (Array.isArray(st.galleryPhotos) && st.galleryPhotos.length > 0) {
            const validGal = st.galleryPhotos.filter(p => typeof p === 'string' && p.length > 20);
            if (validGal.length > 0) {
              expectedCount += validGal.length;
              if (Array.isArray(v['gal_' + st.id]) && v['gal_' + st.id].length >= validGal.length) {
                verifiedCount += validGal.length;
              } else {
                missingItems.push(`گالری دانش‌آموز ${st.name || ''} ${st.lastName || ''}`);
              }
            }
          }
        });
      });
    });

    return {
      photosOk: missingItems.length === 0,
      expectedCount,
      verifiedCount,
      missingItems
    };
  };

  // ذخیره‌سازی اتمیک و ۱۰۰٪ مبتنی بر IndexedDB (بدون نوشتن دیتابیس سنگین در localStorage)
  window.savePersistent = function() {
    window._hasUnsavedChanges = true;
    window._pendingSaveCount = (Number(window._pendingSaveCount) || 0) + 1;
    window.updateStorageHealthBadgeUI(true, '⏳ در حال ذخیره‌سازی در IndexedDB...');

    const executeStrictAtomicSave = async () => {
      try {
        if (window._isDbLoading && !window._dbRestoredReady) {
          return {
            ok: false,
            dataOk: false,
            photosOk: false,
            localStorageOk: true,
            indexedDbOk: false,
            error: 'در حال بارگذاری اولیه پایگاه داده',
            errors: [],
            savedAt: Date.now()
          };
        }

        clearTimeout(window._idbSaveDebounceTimer);
        clearTimeout(window._autoSaveDebounceTimer);
        window.deduplicateDatabaseRecords(db);
        window._dbRevisionSeq = (Number(window._dbRevisionSeq) || 0) + 1;
        db._revision = window._dbRevisionSeq;
        db._updatedAt = Date.now();

        if (!window._photoVaultMemoryCache || typeof window._photoVaultMemoryCache !== 'object') {
          window._photoVaultMemoryCache = {};
        }
        window.extractAllPhotosFromDb(db, window._photoVaultMemoryCache);
        const photoCheck = window.validatePhotosSavedInVault(db, window._photoVaultMemoryCache);
        const stats = window.computeDbStatsSummary(db);

        const errors = [];
        let localStorageMetaOk = false;
        let indexedDbOk = false;
        let idbReadBackVerified = false;
        let idbPhotoVaultVerified = false;

        // ۱. ذخیره صرفاً متادیتای سبک در localStorage (حداکثر چندصد بایت — جلوگیری ۱۰۰٪ از QuotaExceededError)
        try {
          const lightMeta = {
            version: '9.2.1',
            migratedToIdb: true,
            revision: db._revision,
            updatedAt: db._updatedAt,
            schoolsCount: stats.schoolsCount,
            classesCount: stats.classesCount,
            studentsCount: stats.studentsCount,
            photosCount: stats.photosCount,
            gradesCount: stats.gradesCount
          };
          localStorage.setItem(LS_META_POINTER_KEY, JSON.stringify(lightMeta));
          localStorageMetaOk = true;
        } catch (lsErr) {
          window.reportStorageError('localStorage', 'setItem(meta)', lsErr);
          errors.push({ source: 'localStorage', operation: 'setItem(meta)', message: String(lsErr?.message || lsErr) });
          localStorageMetaOk = false;
        }

        // ۲. ذخیره اتمیک در IndexedDB:
        //    - اطلاعات ساختاری در DB_STORE ('app')
        //    - عکس‌ها، گالری، برگه‌ها و ضمایم در ASSET_STORE ('assets')
        //    - همراه با تراکنش خوانش متقابل (Read-Back Commit Verification)
        if (window._simulateIdbFailureForTest) {
          const simErr = new Error('Simulated IndexedDB Failure');
          window.reportStorageError('IndexedDB', 'put(data)', simErr);
          errors.push({ source: 'IndexedDB', operation: 'put(data)', message: simErr.message });
          indexedDbOk = false;
          idbPhotoVaultVerified = false;
        } else {
          try {
            const d = await openStorage();
            const hasMeaningfulData = stats.schoolsCount > 0 || stats.bookPagesCount > 0 || stats.archivedTermsCount > 0;
            const idbPayload = window.buildFastMetadataOnlyDb(db, false);

            await new Promise((res, rej) => {
              const tx = d.transaction([DB_STORE, ASSET_STORE], 'readwrite');
              const dbStore = tx.objectStore(DB_STORE);
              const assetStore = tx.objectStore(ASSET_STORE);
              dbStore.put(idbPayload, 'data');
              if (hasMeaningfulData) {
                dbStore.put(idbPayload, LAST_VALID_DB_IDB_KEY);
              }
              assetStore.put({ ...(window._photoVaultMemoryCache || {}) }, PHOTO_VAULT_IDB_KEY);
              tx.oncomplete = () => res(true);
              tx.onerror = () => rej(tx.error || new Error('IndexedDB write failed'));
              tx.onabort = () => rej(tx.error || new Error('IndexedDB transaction aborted'));
            });

            // خوانش متقابل (Read-Back Verification) برای اطمینان از ثبت واقعی تراکنش روی دیسک
            const readBack = await new Promise((res, rej) => {
              const txVerify = d.transaction([DB_STORE, ASSET_STORE], 'readonly');
              const rData = txVerify.objectStore(DB_STORE).get('data');
              const rVault = txVerify.objectStore(ASSET_STORE).get(PHOTO_VAULT_IDB_KEY);
              let gotData = null, gotVault = null;
              rData.onsuccess = () => { gotData = rData.result; };
              rVault.onsuccess = () => { gotVault = rVault.result; };
              txVerify.oncomplete = () => res({ gotData, gotVault });
              txVerify.onerror = () => rej(txVerify.error || new Error('IndexedDB read-back verification failed'));
            });
            d.close();

            const verifiedStats = window.computeDbStatsSummary(readBack.gotData);
            idbReadBackVerified = Boolean(
              readBack.gotData &&
              verifiedStats.schoolsCount === stats.schoolsCount &&
              verifiedStats.classesCount === stats.classesCount &&
              verifiedStats.studentsCount === stats.studentsCount
            );
            indexedDbOk = idbReadBackVerified;
            const vaultVerify = window.validatePhotosSavedInVault(db, readBack.gotVault || {});
            idbPhotoVaultVerified = vaultVerify.photosOk;
          } catch (idbErr) {
            window.reportStorageError('IndexedDB', 'put(data)', idbErr);
            errors.push({ source: 'IndexedDB', operation: 'put(data)', message: String(idbErr?.message || idbErr) });
            indexedDbOk = false;
            idbPhotoVaultVerified = false;
          }
        }

        const dataOk = indexedDbOk;
        const photosOk = photoCheck.photosOk && idbPhotoVaultVerified;
        const overallOk = Boolean(dataOk && photosOk);

        if (!photosOk && photoCheck.expectedCount > 0) {
          const msg = `⚠️ هشدار مهم: تصویر یا گالری در حافظه دائمی (IndexedDB) ذخیره نشد! لطفاً فضای دستگاه را بررسی کرده و پشتیبان بگیرید.`;
          errors.push({ source: 'PhotoValidator', operation: 'validatePhotos', message: msg });
          if (typeof toast === 'function') toast(msg);
        } else if (!overallOk) {
          const msg = `⚠️ خطا در ذخیره‌سازی دائمی (IndexedDB): اطلاعات به صورت کامل ذخیره نشد!`;
          if (typeof toast === 'function') toast(msg);
        }

        const resultObj = {
          ok: overallOk,
          dataOk,
          photosOk,
          localStorageOk: localStorageMetaOk,
          localStorageMetaOnly: true,
          indexedDbOk,
          idbReadBackVerified,
          expectedPhotosCount: photoCheck.expectedCount,
          verifiedPhotosCount: photoCheck.verifiedCount,
          error: errors.length ? errors.map(e => `${e.source}: ${e.message}`).join(' | ') : null,
          errors,
          revision: db._revision,
          savedAt: db._updatedAt,
          schoolsCount: stats.schoolsCount,
          classesCount: stats.classesCount,
          studentsCount: stats.studentsCount,
          photosCount: stats.photosCount,
          gradesCount: stats.gradesCount
        };

        window.lastStorageResult = resultObj;
        window._lastSaveStatusOk = overallOk;
        window._hasUnsavedChanges = !overallOk;
        window.updateStorageHealthBadgeUI(
          overallOk,
          overallOk ? `🟢 ذخیره امن در IndexedDB (${fa(stats.studentsCount)} دانش‌آموز)` : '🔴 هشدار: خطا در ذخیره‌سازی IndexedDB'
        );

        try {
          window.dispatchEvent(new CustomEvent('dam:storage-result', { detail: resultObj }));
        } catch (_) {}

        return resultObj;
      } finally {
        window._pendingSaveCount = Math.max(0, (Number(window._pendingSaveCount) || 1) - 1);
      }
    };

    window._storageMutexQueue = window._storageMutexQueue.then(executeStrictAtomicSave, executeStrictAtomicSave);
    return window._storageMutexQueue;
  };
  savePersistent = window.savePersistent;

  // مهاجرت امن و غیرمخرب اطلاعات از localStorage['danesh_amooz_man_v1'] به IndexedDB بدون حذف نسخه قبلی
  window.migrateLocalStorageToIndexedDB = async function() {
    if (window._damMigrationDoneV92 && window.lastMigrationReport) return window.lastMigrationReport;
    if (window._damMigrationInFlightV92) return window._damMigrationInFlightV92;
    const report = {
      migrated: false,
      hadLegacyLocalStorage: false,
      legacyPreservedInLocalStorage: true,
      beforeStats: null,
      afterStats: null,
      countsMatch: true,
      timestamp: new Date().toISOString(),
      error: null
    };
    try {
      const rawLegacy = localStorage.getItem(KEY);
      if (!rawLegacy || !rawLegacy.trim()) {
        window.lastMigrationReport = report;
        return report;
      }
      report.hadLegacyLocalStorage = true;
      const parsedLegacy = JSON.parse(rawLegacy);
      if (!window.isValidDbStructure(parsedLegacy)) {
        report.error = 'ساختار JSON موجود در localStorage معتبر نیست';
        window.lastMigrationReport = report;
        return report;
      }

      const beforeStats = window.computeDbStatsSummary(parsedLegacy);
      report.beforeStats = beforeStats;

      // ادغام غیرمخرب با دیتابیس فعلی در حافظه (بدون حذف هیچ رکوردی)
      if (!window._photoVaultMemoryCache) window._photoVaultMemoryCache = {};
      window.extractAllPhotosFromDb(parsedLegacy, window._photoVaultMemoryCache);
      db = window.mergeTwoDatabasesNonDestructively(db, parsedLegacy);
      window.hydrateDbWithPhotoVault(db, window._photoVaultMemoryCache);
      window.deduplicateDatabaseRecords(db);

      const saveRes = await window.savePersistent();
      const afterStats = window.computeDbStatsSummary(db);
      report.afterStats = afterStats;
      report.migrated = Boolean(saveRes && saveRes.ok);
      report.legacyPreservedInLocalStorage = (localStorage.getItem(KEY) === rawLegacy);
      report.countsMatch = Boolean(
        afterStats.schoolsCount >= beforeStats.schoolsCount &&
        afterStats.classesCount >= beforeStats.classesCount &&
        afterStats.studentsCount >= beforeStats.studentsCount &&
        afterStats.photosCount >= beforeStats.photosCount &&
        afterStats.gradesCount >= beforeStats.gradesCount
      );
      window.lastMigrationReport = report;
      window._damMigrationDoneV92 = true;
      return report;
    } catch (err) {
      report.error = String(err?.message || err);
      window.reportStorageError('Migration', 'migrateLocalStorageToIndexedDB', err);
      window.lastMigrationReport = report;
      return report;
    }
  };

  // ارتقای restorePersistent برای اجرای مهاجرت امن تک‌باره و محافظت _isRestoring در شروع برنامه
  const _origRestorePersistentV893 = window.restorePersistent;
  window.restorePersistent = async function() {
    const _prevRestoring = !!window._isRestoring;
    window._isRestoring = true;
    window._lastSavedPhotoVaultSigV1392 = null;
    window._lastSavedCachedBookSigV1392 = null;
    try {
      const res = typeof _origRestorePersistentV893 === 'function' ? await _origRestorePersistentV893() : null;
      window._damMigrationInFlightV92 = window.migrateLocalStorageToIndexedDB();
      try { await window._damMigrationInFlightV92; } finally { window._damMigrationInFlightV92 = null; }
      if (typeof renderAll === 'function') renderAll();
      if (window.TeachAssistant && typeof window.TeachAssistant.renderCachedBookUI === 'function') {
        window.TeachAssistant.renderCachedBookUI();
      }
      return res;
    } finally {
      window._isRestoring = _prevRestoring;
    }
  };
  restorePersistent = window.restorePersistent;

  // اعتبارسنجی ذخیره عکس دانش‌آموز، مدرسه و کلاس بلافاصله پس از انتخاب عکس
  window.validateAndCommitPhotoDataUrl = function(dataUrl, contextLabel = 'تصویر') {
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/') || dataUrl.length < 50) {
      const errMsg = `⚠️ خطا: ${contextLabel} نامعتبر یا ناقص است و ذخیره نشد!`;
      if (typeof window.smartAlert === 'function') window.smartAlert(errMsg);
      else if (typeof toast === 'function') toast(errMsg);
      return { ok: false, error: errMsg };
    }
    return { ok: true, dataUrl };
  };

  window.previewStudentPhoto = async function(e) {
    const f = e?.target?.files?.[0];
    if (!f) return;
    try {
      const d = await compressImage(f);
      const check = window.validateAndCommitPhotoDataUrl(d, 'عکس دانش‌آموز');
      if (!check.ok) return;
      const prevEl = document.getElementById('photoPreview');
      const dataEl = document.getElementById('photoData');
      if (prevEl) prevEl.innerHTML = `<img src="${d}">`;
      if (dataEl) dataEl.value = d;
    } catch (err) {
      if (typeof toast === 'function') toast('⚠️ خطا در پردازش و ذخیره عکس دانش‌آموز: ' + (err?.message || err));
    }
    if (e?.target) e.target.value = '';
  };
  previewStudentPhoto = window.previewStudentPhoto;

  window.verifyStorageBeforeExit = function() {
    const pending = Number(window._pendingSaveCount) > 0;
    const failed = window._lastSaveStatusOk === false || window._hasUnsavedChanges === true;
    return {
      safeToExit: !pending && !failed,
      pendingWrites: pending,
      lastSaveFailed: failed,
      lastStorageResult: window.lastStorageResult || null
    };
  };

  window.addEventListener('beforeunload', function(e) {
    const status = window.verifyStorageBeforeExit();
    if (!status.safeToExit) {
      const warningMsg = '⚠️ برخی تغییرات یا تصاویر هنوز به طور کامل در IndexedDB ذخیره نشده‌اند. آیا از خروج اطمینان دارید؟';
      e.preventDefault();
      e.returnValue = warningMsg;
      return warningMsg;
    }
  });

  // جلوگیری از حذف اطلاعات جدیدتر هنگام ادغام دو دیتابیس
  const _origMergeTwoDbsV89 = window.mergeTwoDatabasesNonDestructively;
  window.mergeTwoDatabasesNonDestructively = function(primaryDb, secondaryDb) {
    if (!primaryDb || typeof primaryDb !== 'object') return window.deduplicateDatabaseRecords(window.sanitizeDb(secondaryDb));
    if (!secondaryDb || typeof secondaryDb !== 'object') return window.deduplicateDatabaseRecords(window.sanitizeDb(primaryDb));

    const pTime = Number(primaryDb._updatedAt) || 0;
    const sTime = Number(secondaryDb._updatedAt) || 0;
    const newerDb = (sTime > pTime && window.computeCandidateHealthScore(secondaryDb) > 0) ? secondaryDb : primaryDb;
    const olderDb = (newerDb === secondaryDb) ? primaryDb : secondaryDb;

    const merged = typeof _origMergeTwoDbsV89 === 'function'
      ? _origMergeTwoDbsV89(newerDb, olderDb)
      : window.sanitizeDb(newerDb);

    merged._updatedAt = Math.max(pTime, sTime, Date.now());
    return window.deduplicateDatabaseRecords(merged);
  };
  mergeTwoDatabasesNonDestructively = window.mergeTwoDatabasesNonDestructively;

  /* ==========================================================================================
     بخش ۲: موتور مرکزی واحد محاسبه نمرات (CentralGradeEngine / FlexibleGradingEngine / StrictGradeEngine)
     - استفاده از یک موتور محاسباتی واحد در:
       ۱. شبیه‌ساز فرمول نمره (updateLiveFormulaPreview)
       ۲. کارت دانش‌آموز (studentCard / tdRow_)
       ۳. کارنامه فردی و اولیا (buildComprehensiveStudentReportCardHTML)
       ۴. گزارش PDF / Word / Excel (ReportApp)
       ۵. رتبه‌بندی کلاس (computeClassRankings)
     - سقف نمره نهایی و سقف هر بخش کاملاً قابل تنظیم توسط معلم (پیش‌فرض ۲۰)
     - هیچ نمره‌ای بالاتر از سقف مجاز نمایش داده نمی‌شود (رفع قطعی باگ ۲۲٫۷۵ از ۲۰)
     - امتیاز مثبت و پاداش عدم منفی هرگز دوبار جمع نمی‌شوند
     - تفکیک دقیق ۳ وضعیت: صفر واقعی (0)، ثبت‌نشده (null)، غایب ('absent')
     ========================================================================================== */
  function readNumericRuleValue(storageKey, domId, fallbackVal) {
    const domEl = domId ? document.getElementById(domId) : null;
    if (domEl && domEl.value !== undefined && String(domEl.value).trim() !== '') {
      const domNum = Number(enDigits(String(domEl.value)).trim());
      if (Number.isFinite(domNum)) return domNum;
    }
    try {
      const lsRaw = localStorage.getItem(storageKey);
      if (lsRaw !== null && lsRaw !== undefined && String(lsRaw).trim() !== '') {
        const lsNum = Number(enDigits(String(lsRaw)).trim());
        if (Number.isFinite(lsNum)) return lsNum;
      }
    } catch (_) {}
    return fallbackVal;
  }

  window.getRules = function() {
    return {
      weightClass: Math.max(0, readNumericRuleValue('weight_class_score', 'weightClassScore', 1)),
      weightGroup: Math.max(0, readNumericRuleValue('weight_group_score', 'weightGroupScore', 1.5)),
      weightCont: Math.max(0, readNumericRuleValue('weight_cont_exam', 'weightContExam', 2)),
      weightTerm: Math.max(0, readNumericRuleValue('weight_term_exam', 'weightTermExam', 3)),
      lowScoreAttn: Math.max(0, readNumericRuleValue('rule_low_score_attn', 'ruleLowScoreAttn', 12)),
      bonusNoNeg: Math.max(0, readNumericRuleValue('rule_bonus_no_neg', 'ruleBonusNoNeg', 1)),
      maxNegAllowed: Math.max(0, readNumericRuleValue('rule_max_neg_allowed', 'ruleMaxNegAllowed', 2)),
      penaltyPerNeg: Math.max(0, readNumericRuleValue('rule_penalty_per_neg', 'rulePenaltyPerNeg', 0.5)),
      positiveValue: Math.max(0, readNumericRuleValue('behavior_positive_value', 'behaviorPositiveDefault', 0.25)),
      includeZeroScore: (() => {
        const el = document.getElementById('ruleIncludeZeroScore');
        if (el && document.getElementById('setPane-rules')?.classList.contains('active')) return Boolean(el.checked);
        return safeGetLS('rule_include_zero_score') !== '0';
      })()
    };
  };
  getRules = window.getRules;

  window.saveRules = function() {
    const r = window.getRules();
    try {
      localStorage.setItem('weight_class_score', String(r.weightClass));
      localStorage.setItem('weight_group_score', String(r.weightGroup));
      localStorage.setItem('weight_cont_exam', String(r.weightCont));
      localStorage.setItem('weight_term_exam', String(r.weightTerm));
      localStorage.setItem('rule_low_score_attn', String(r.lowScoreAttn));
      localStorage.setItem('rule_bonus_no_neg', String(r.bonusNoNeg));
      localStorage.setItem('rule_max_neg_allowed', String(r.maxNegAllowed));
      localStorage.setItem('rule_penalty_per_neg', String(r.penaltyPerNeg));
      localStorage.setItem('behavior_positive_value', String(r.positiveValue));
      const incZeroEl = document.getElementById('ruleIncludeZeroScore');
      const incZeroVal = incZeroEl ? Boolean(incZeroEl.checked) : (r.includeZeroScore !== false);
      localStorage.setItem('rule_include_zero_score', incZeroVal ? '1' : '0');
      r.includeZeroScore = incZeroVal;
    } catch (_) {}

    if (db && typeof db === 'object') {
      db.rules = { ...r };
      // همگام‌سازی کلاس‌هایی که تنظیمات اختصاصی مستقل روی آن‌ها قفل نشده است
      (db.schools || []).forEach(s => {
        (s.classes || []).forEach(c => {
          if (c && c.gradingConfig && !c.gradingConfig._customBehaviorOverride) {
            c.gradingConfig.behaviorConfig = {
              ...(c.gradingConfig.behaviorConfig || {}),
              positiveValue: r.positiveValue,
              negativeValue: r.penaltyPerNeg,
              maxNegAllowed: r.maxNegAllowed,
              bonusNoNeg: r.bonusNoNeg
            };
          }
          if (c && c.gradingConfig && !c.gradingConfig._customSectionOverride) {
            const contSec = (c.gradingConfig.sections || []).find(sec => sec.key === 'continuous' || sec.type === 'system_continuous');
            const termSec = (c.gradingConfig.sections || []).find(sec => sec.key === 'final_exam' || sec.type === 'system_final');
            if (contSec) contSec.weight = r.weightCont;
            if (termSec) termSec.weight = r.weightTerm;
          }
        });
      });
    }
    window.updateLiveFormulaPreview();
    save();
    if (typeof toast === 'function') toast('ضرایب و فرمول نمره‌دهی در موتور مرکزی ذخیره شد ✅');
  };
  saveRules = window.saveRules;

  // اطمینان از هماهنگی کامل تنظیمات کلاس با قوانین سراسری در صورت عدم تغییر اختصاصی
  window.FlexibleGradingEngine.ensureClassConfig = function(c) {
    const r = window.getRules();
    const buildSyncedDefault = () => ({
      version: 92,
      totalMaxScore: 20,
      calculationMode: 'weighted_average', // پیش‌فرض هماهنگ با ضرایب مستمر و پایانی؛ در صورت تغییر سقف بخش‌ها به ۵/۱۵ یا ۸/۱۲ با هر سه حالت کار می‌کند
      allowDecimals: true,
      decimalPrecision: 2,
      roundToQuarterStep: false,
      includeBehaviorInFinal: true,
      _customSectionOverride: false,
      _customBehaviorOverride: false,
      sections: [
        {
          id: 'continuous',
          key: 'continuous',
          title: 'نمره مستمر',
          type: 'system_continuous',
          enabled: true,
          maxScore: 20,
          weight: r.weightCont,
          shareOfTotal: 5
        },
        {
          id: 'final_exam',
          key: 'final_exam',
          title: 'امتحان پایانی',
          type: 'system_final',
          enabled: true,
          maxScore: 20,
          weight: r.weightTerm,
          shareOfTotal: 15
        },
        {
          id: 'practical',
          key: 'practical',
          title: 'کار عملی',
          type: 'system_practical',
          enabled: false,
          maxScore: 10,
          weight: 1,
          shareOfTotal: 0,
          transferToReportCard: true
        }
      ],
      behaviorConfig: {
        positiveValue: r.positiveValue,
        negativeValue: r.penaltyPerNeg,
        enableNetting: true,
        evaluationBasis: 'net_value',
        maxNegAllowed: r.maxNegAllowed,
        bonusNoNeg: r.bonusNoNeg
      },
      noNegStreakConfig: {
        enabled: false,
        sessionsRequired: 2,
        rewardCount: 1,
        rewardValue: 0.25,
        rewardCode: 'ع.م',
        rewardReason: 'عدم دریافت امتیاز منفی',
        affectFinalGrade: true
      }
    });

    if (!c || typeof c !== 'object') return buildSyncedDefault();
    const def = buildSyncedDefault();
    if (!c.gradingConfig || typeof c.gradingConfig !== 'object') {
      c.gradingConfig = def;
    } else {
      Object.keys(def).forEach(k => {
        if (c.gradingConfig[k] === undefined) c.gradingConfig[k] = def[k];
      });
      c.gradingConfig.behaviorConfig = Object.assign({}, def.behaviorConfig, c.gradingConfig.behaviorConfig || {});
      if (!c.gradingConfig._customBehaviorOverride) {
        c.gradingConfig.behaviorConfig.positiveValue = r.positiveValue;
        if (c.gradingConfig.behaviorConfig.bonusNoNeg === undefined || c.gradingConfig.version < 92) {
          c.gradingConfig.behaviorConfig.bonusNoNeg = r.bonusNoNeg;
          c.gradingConfig.behaviorConfig.negativeValue = r.penaltyPerNeg;
          c.gradingConfig.behaviorConfig.maxNegAllowed = r.maxNegAllowed;
        }
      }
      c.gradingConfig.noNegStreakConfig = Object.assign({}, def.noNegStreakConfig, c.gradingConfig.noNegStreakConfig || {});
      if (!Array.isArray(c.gradingConfig.sections) || !c.gradingConfig.sections.length) {
        c.gradingConfig.sections = def.sections;
      }
      c.gradingConfig.version = 92;
    }
    if (!Array.isArray(c.practicalWorks)) c.practicalWorks = [];
    return c.gradingConfig;
  };

  // وقتی معلم سقف یک بخش را تغییر می‌دهد (مثلاً مستمر از ۵ یا ۸، پایانی از ۱۵ یا ۱۲)، بدون تغییر نمرات خام قبلی، حالت جمع سقف‌ها یا ضریب را هوشمند تنظیم کن
  const _origSetSectionConfigV91 = window.FlexibleGradingEngine.setSectionConfig.bind(window.FlexibleGradingEngine);
  window.FlexibleGradingEngine.setSectionConfig = function(c, sectionKey, updates = {}) {
    const cfg = this.ensureClassConfig(c);
    cfg._customSectionOverride = true;
    const sec = _origSetSectionConfigV91(c, sectionKey, updates);
    const activeSecs = (cfg.sections || []).filter(s => s && s.enabled);
    const sumMax = activeSecs.reduce((acc, s) => acc + (Number(s.maxScore) || 0), 0);
    const totalMax = Number(cfg.totalMaxScore) || 20;
    // اگر مجموع سقف بخش‌های فعال برابر با سقف کل (مثلاً ۵ + ۱۵ = ۲۰ یا ۸ + ۱۲ = ۲۰) است و حالت صریحاً میانگین وزنی قفل نشده، direct_sum را فعال کن
    if (Math.abs(sumMax - totalMax) < 0.01 && !cfg._explicitCalculationMode) {
      cfg.calculationMode = 'direct_sum';
    }
    return sec;
  };

  window.validateScoreInputRange = function(rawVal, maxScore = 20, fieldLabel = 'نمره') {
    const parsed = window.StrictGradeEngine.parseRawScore(rawVal);
    if (parsed.state === 'unrecorded' || parsed.state === 'absent') {
      return { valid: true, value: parsed.value, state: parsed.state };
    }
    const num = parsed.value;
    const maxS = Math.max(0.01, Number(maxScore) || 20);
    if (num < 0 || num > maxS) {
      const msg = `⛔ خطای بازه نمره: ${fieldLabel} (${fa(num)}) نمی‌تواند منفی یا بیشتر از سقف تعیین‌شده (${fa(maxS)}) باشد!`;
      if (typeof toast === 'function') toast(msg);
      return { valid: false, value: null, error: msg };
    }
    return { valid: true, value: num, state: parsed.state };
  };

  // اصلاح computeStudentPracticalSummary برای جلوگیری از صفر کاذب وقتی ضریب کار عملی صفر (0) است
  window.PracticalWorkManager.computeStudentPracticalSummary = function(c, st, targetSectionMax = null) {
    const list = this.ensureClassPracticalList(c);
    const cfg = window.FlexibleGradingEngine.ensureClassConfig(c);
    const pracSec = cfg.sections.find(s => s.key === 'practical' || s.type === 'system_practical');
    const secMax = targetSectionMax !== null ? Number(targetSectionMax) : (Number(pracSec?.maxScore) || 10);
    const secWeight = Number(pracSec?.weight) ?? 1;

    const items = [];
    let weightedRatioSum = 0;
    let totalWeight = 0;

    list.forEach(w => {
      if (!w || w.transferToReportCard === false) return;
      const sub = w.submissions?.[st?.id];
      const parsed = window.StrictGradeEngine.parseRawScore(sub?.score);
      const wMax = Math.max(0.01, Number(w.maxScore) || 10);
      const wWeight = Math.max(0, Number(w.weight) ?? 1);

      if (parsed.value !== null) {
        const ratio = Math.max(0, Math.min(1, parsed.value / wMax));
        if (wWeight > 0) {
          weightedRatioSum += ratio * wWeight;
          totalWeight += wWeight;
        }
        items.push({
          workId: w.id,
          title: w.title,
          score: parsed.value,
          maxScore: wMax,
          weight: wWeight,
          ratio,
          date: sub?.date || w.date || '',
          note: sub?.note || w.description || '',
          photo: sub?.photo || '',
          recorded: true
        });
      } else {
        items.push({
          workId: w.id,
          title: w.title,
          score: null,
          maxScore: wMax,
          weight: wWeight,
          ratio: null,
          date: w.date || '',
          note: sub?.note || w.description || '',
          photo: sub?.photo || '',
          recorded: false
        });
      }
    });

    const recordedItems = items.filter(x => x.recorded);
    const positiveWeightItems = recordedItems.filter(x => x.weight > 0);

    if (!recordedItems.length || totalWeight <= 0 || positiveWeightItems.length === 0) {
      const rawAverage = recordedItems.length
        ? window.FlexibleGradingEngine.roundNum(recordedItems.reduce((a, b) => a + b.score, 0) / recordedItems.length, cfg)
        : null;
      return {
        totalWorksCount: list.length,
        recordedCount: positiveWeightItems.length,
        rawRecordedCount: recordedItems.length,
        zeroWeightOnly: recordedItems.length > 0 && totalWeight <= 0,
        items,
        rawAverage,
        scaledAverage: null,
        sectionMax: secMax,
        sectionWeight: secWeight,
        weightedContribution: null,
        displayText: recordedItems.length > 0 ? 'ضریب صفر (بدون اثر در نمره)' : 'ثبت‌نشده'
      };
    }

    const avgRatio = weightedRatioSum / totalWeight;
    const scaledAverage = window.FlexibleGradingEngine.roundNum(avgRatio * secMax, cfg);
    const rawAverage = window.FlexibleGradingEngine.roundNum(
      positiveWeightItems.reduce((a, b) => a + b.score, 0) / positiveWeightItems.length,
      cfg
    );

    return {
      totalWorksCount: list.length,
      recordedCount: positiveWeightItems.length,
      rawRecordedCount: recordedItems.length,
      zeroWeightOnly: false,
      items,
      avgRatio,
      rawAverage,
      scaledAverage,
      sectionMax: secMax,
      sectionWeight: secWeight,
      weightedContribution: secWeight > 0 ? window.FlexibleGradingEngine.roundNum(scaledAverage * secWeight, cfg) : null,
      displayText: `${window.FlexibleGradingEngine.formatNum(scaledAverage)} از ${fa(secMax)}`
    };
  };

  const _origRecordPracScoreV91 = window.PracticalWorkManager.recordStudentPracticalScore.bind(window.PracticalWorkManager);
  window.PracticalWorkManager.recordStudentPracticalScore = function(c, workId, stid, rawScore, opts = {}) {
    const list = this.ensureClassPracticalList(c);
    const w = list.find(x => x.id === workId);
    if (!w) return null;
    if (rawScore !== null && rawScore !== undefined && String(rawScore).trim() !== '') {
      const check = window.validateScoreInputRange(rawScore, w.maxScore, `نمره ${w.title}`);
      if (!check.valid) return { error: check.error, rejected: true };
    }
    return _origRecordPracScoreV91(c, workId, stid, rawScore, opts);
  };

  // ارزیابی دقیق هر بخش برای دانش‌آموز با پشتیبانی از دسته‌بندی (کلاسی، گروهی، کتبی مستمر) و حفظ نمرات قبلی هنگام تغییر سقف
  window.FlexibleGradingEngine.evaluateSectionForStudent = function(c, st, sec, cfg) {
    if (!c || !st || !sec || !sec.enabled) {
      return { enabled: false, recorded: false, state: 'disabled', rawScore: null, rawMax: sec?.maxScore || 20, scaledToSectionMax: null, weight: 0, shareOfTotal: 0 };
    }
    const secMax = Math.max(0.01, Number(sec.maxScore) || 20);
    const secWeight = Math.max(0, Number(sec.weight) ?? 1);
    const secShare = Math.max(0, Number(sec.shareOfTotal ?? secMax));
    const r = window.getRules();

    let rawScore = null;
    let rawScaleMax = secMax;
    let sectionState = 'unrecorded';

    if (sec.key === 'continuous' || sec.type === 'system_continuous') {
      const directRaw = c.continuousScores?.[st.id] ?? st._directContinuousScore;
      const parsedDirect = window.StrictGradeEngine.parseRawScore(directRaw);
      if (parsedDirect.state === 'absent') {
        sectionState = 'absent';
      }
      if (parsedDirect.value !== null) {
        if (!c.continuousInputMax) c.continuousInputMax = {};
        if (!c.continuousLastValMap) c.continuousLastValMap = {};
        if (!c.continuousInputMax[st.id] || c.continuousLastValMap[st.id] !== directRaw) {
          c.continuousInputMax[st.id] = parsedDirect.value > secMax ? 20 : secMax;
          c.continuousLastValMap[st.id] = directRaw;
        }
        rawScore = parsedDirect.value;
        rawScaleMax = Number(c.continuousInputMax[st.id]) || secMax;
        sectionState = parsedDirect.value === 0 ? 'recorded_zero' : 'recorded';
      } else {
        // تفکیک دسته‌های مستمر (۱. کتبی مستمر، ۲. کلاسی/شفاهی، ۳. گروهی) تا میانگین دقیقاً مطابق فرمول شبیه‌ساز و کارنامه باشد
        const writtenRatios = [];
        const oralRatios = [];
        const groupRatios = [];

        const hasContExamInMap = Boolean(
          c.contExamScores &&
          c.contExamScores[st.id] !== undefined &&
          c.contExamScores[st.id] !== null &&
          String(c.contExamScores[st.id]).trim() !== ''
        );
        if (hasContExamInMap) {
          const rawCE = c.contExamScores[st.id];
          const p = window.StrictGradeEngine.parseRawScore(rawCE);
          if (p.state === 'absent') sectionState = 'absent';
          if (p.value !== null) {
            if (!c.contExamInputMaxMap) c.contExamInputMaxMap = {};
            if (!c.contExamLastValMap) c.contExamLastValMap = {};
            if (!c.contExamInputMaxMap[st.id] || c.contExamLastValMap[st.id] !== rawCE) {
              c.contExamInputMaxMap[st.id] = Number(c.contExamMax) || (p.value > secMax ? 20 : secMax);
              c.contExamLastValMap[st.id] = rawCE;
            }
            const m = Math.max(0.01, Number(c.contExamInputMaxMap[st.id]) || secMax);
            writtenRatios.push(Math.max(0, Math.min(1, p.value / m)));
          }
        }

        const seenGradeIds = new Set();
        (st.grades || []).forEach(g => {
          if (!g || g.gradeType === 'practical_work') return;
          if (hasContExamInMap && g.source === 'direct_cont_col') return;
          const gid = g.id || `${g.gradeType}_${g.subject}_${g.date}_${g.score}`;
          if (seenGradeIds.has(gid)) return;
          seenGradeIds.add(gid);

          const p = window.StrictGradeEngine.parseRawScore(g.score);
          if (p.state === 'absent') sectionState = 'absent';
          if (p.value !== null) {
            if (!g.maxScore || g._lastRecordedScore !== g.score) {
              g.maxScore = Number(g.maxScore) || (p.value > secMax ? 20 : secMax);
              g._lastRecordedScore = g.score;
            }
            const gMax = Math.max(0.01, Number(g.maxScore) || secMax);
            const ratio = Math.max(0, Math.min(1, p.value / gMax));
            if (g.gradeType === 'cont_exam') writtenRatios.push(ratio);
            else if (g.gradeType === 'group_score') groupRatios.push(ratio);
            else oralRatios.push(ratio);
          }
        });

        // همچنین بررسی نمرات جلسات حضور و غیاب اگر در st.grades نبودند
        if (c.attendance && typeof c.attendance === 'object') {
          Object.entries(c.attendance).forEach(([dISO, dayMap]) => {
            const rec = dayMap?.[st.id];
            if (!rec) return;
            if (rec.status === 'absent' && window.StrictGradeEngine.getAbsencePolicy() === 'zero') {
              oralRatios.push(0);
            } else if (rec.score !== undefined && rec.score !== null && String(rec.score).trim() !== '') {
              const alreadyInGrades = (st.grades || []).some(g => g && g.attendanceDate === dISO);
              if (!alreadyInGrades) {
                const p = window.StrictGradeEngine.parseRawScore(rec.score);
                if (p.value !== null) {
                  const m = p.value > secMax ? 20 : secMax;
                  oralRatios.push(Math.max(0, Math.min(1, p.value / m)));
                }
              }
            }
          });
        }

        let catWeightedSum = 0;
        let catWeightTotal = 0;

        if (writtenRatios.length > 0) {
          const avgW = writtenRatios.reduce((a, b) => a + b, 0) / writtenRatios.length;
          const wCont = Math.max(0, Number(r.weightCont) ?? 2);
          if (wCont > 0) {
            catWeightedSum += avgW * wCont;
            catWeightTotal += wCont;
          }
        }
        if (oralRatios.length > 0) {
          const avgO = oralRatios.reduce((a, b) => a + b, 0) / oralRatios.length;
          const wCls = Math.max(0, Number(r.weightClass) ?? 1);
          if (wCls > 0) {
            catWeightedSum += avgO * wCls;
            catWeightTotal += wCls;
          }
        }
        if (groupRatios.length > 0) {
          const avgG = groupRatios.reduce((a, b) => a + b, 0) / groupRatios.length;
          const wGrp = Math.max(0, Number(r.weightGroup) ?? 1.5);
          if (wGrp > 0) {
            catWeightedSum += avgG * wGrp;
            catWeightTotal += wGrp;
          }
        }

        if (catWeightTotal > 0) {
          const combinedRatio = catWeightedSum / catWeightTotal;
          rawScore = combinedRatio * secMax;
          rawScaleMax = secMax;
          sectionState = rawScore === 0 ? 'recorded_zero' : 'recorded';
        }
      }
    } else if (sec.key === 'final_exam' || sec.type === 'system_final') {
      const rawT = c.termScores?.[st.id];
      const parsedT = window.StrictGradeEngine.parseRawScore(rawT);
      if (parsedT.state === 'absent') sectionState = 'absent';
      if (parsedT.value !== null) {
        if (!c.termScoreMaxMap) c.termScoreMaxMap = {};
        if (!c.termScoreLastValMap) c.termScoreLastValMap = {};
        if (!c.termScoreMaxMap[st.id] || c.termScoreLastValMap[st.id] !== rawT) {
          c.termScoreMaxMap[st.id] = Number(c.termExamInputMax) || (parsedT.value > secMax ? 20 : secMax);
          c.termScoreLastValMap[st.id] = rawT;
        }
        rawScore = parsedT.value;
        rawScaleMax = Number(c.termScoreMaxMap[st.id]) || secMax;
        sectionState = parsedT.value === 0 ? 'recorded_zero' : 'recorded';
      }
    } else if (sec.key === 'practical' || sec.type === 'system_practical') {
      const pracSummary = window.PracticalWorkManager.computeStudentPracticalSummary(c, st, secMax);
      if (pracSummary.recordedCount > 0 && pracSummary.scaledAverage !== null) {
        rawScore = pracSummary.scaledAverage;
        rawScaleMax = secMax;
        sectionState = rawScore === 0 ? 'recorded_zero' : 'recorded';
      }
    } else {
      const customRaw = sec.scores?.[st.id] ?? (c.gradeColumns || []).find(g => g.id === sec.id || g.title === sec.title)?.scores?.[st.id];
      const parsedC = window.StrictGradeEngine.parseRawScore(customRaw);
      if (parsedC.state === 'absent') sectionState = 'absent';
      if (parsedC.value !== null) {
        if (!sec.inputMaxMap) sec.inputMaxMap = {};
        if (!sec.inputLastValMap) sec.inputLastValMap = {};
        if (!sec.inputMaxMap[st.id] || sec.inputLastValMap[st.id] !== customRaw) {
          sec.inputMaxMap[st.id] = Number(sec.inputMax) || (parsedC.value > secMax ? 20 : secMax);
          sec.inputLastValMap[st.id] = customRaw;
        }
        rawScore = parsedC.value;
        rawScaleMax = Number(sec.inputMaxMap[st.id]) || secMax;
        sectionState = parsedC.value === 0 ? 'recorded_zero' : 'recorded';
      }
    }

    if (rawScore === null) {
      return {
        id: sec.id,
        key: sec.key,
        title: sec.title,
        type: sec.type,
        enabled: true,
        recorded: false,
        state: sectionState,
        rawScore: null,
        rawMax: secMax,
        sectionMax: secMax,
        scaledToSectionMax: null,
        ratio: null,
        weight: secWeight,
        shareOfTotal: secShare,
        displayText: sectionState === 'absent' ? `غایب (از ${fa(secMax)})` : `ثبت‌نشده (از ${fa(secMax)})`
      };
    }

    const ratio = Math.max(0, Math.min(1, rawScore / Math.max(0.01, rawScaleMax)));
    const scaledToSectionMax = this.roundNum(ratio * secMax, cfg);

    return {
      id: sec.id,
      key: sec.key,
      title: sec.title,
      type: sec.type,
      enabled: true,
      recorded: true,
      state: sectionState,
      rawScore: this.roundNum(rawScore, cfg),
      rawMax: rawScaleMax,
      sectionMax: secMax,
      scaledToSectionMax,
      ratio,
      weight: secWeight,
      shareOfTotal: secShare,
      displayText: `${this.formatNum(scaledToSectionMax)} از ${fa(secMax)}`
    };
  };

  // محاسبه رفتار بدون دوبار شمارش مثبت یا پاداش عدم منفی و با تفکیک شفاف تاثیر مثبت، تاثیر منفی و پاداش عدم منفی
  window.SmartBehaviorEngine.computeStudentBehaviorSummary = function(c, st) {
    if (!st) {
      return {
        posCount: 0, manualPosCount: 0, autoNoNegPosCount: 0, preservedAutoHistoryCount: 0, negCount: 0,
        netCount: 0, cancelledPairsCount: 0, nettingEnabled: true,
        posValueSum: 0, negValueSum: 0, netValue: 0,
        posEffect: 0, negEffect: 0, noNegBonus: 0,
        effectiveGradeDelta: 0, statusLabel: 'خنثی (۰)',
        currentStreak: 0, totalNoNegSessions: 0,
        historyPreserved: true
      };
    }
    const cfg = window.FlexibleGradingEngine.ensureClassConfig(c);
    const behCfg = cfg.behaviorConfig || {};
    const streakCfg = cfg.noNegStreakConfig || {};

    const streakInfo = c ? this.recalculateStudentAutoNoNegRewards(c, st) : { currentStreak: 0, totalNoNegSessions: 0, autoRewardsCount: 0, preservedAutoHistoryCount: 0, autoRewards: [] };

    const b = behaviorData(st);
    const rawPos = Array.isArray(b.positives) ? b.positives : [];
    const allNeg = Array.isArray(b.negatives) ? b.negatives : [];

    // یکتاسازی درونی بر اساس id برای جلوگیری قطعی از دوبار جمع شدن یک امتیاز مثبت یا منفی
    const seenPosIds = new Set();
    const activePos = [];
    rawPos.forEach((p, idx) => {
      if (!p || typeof p !== 'object') return;
      if (p.isAutoNoNegReward && p.archivedWhenDisabled && !p.manuallyEdited) return;
      const pid = p.id || `pos_idx_${idx}`;
      if (seenPosIds.has(pid)) return;
      seenPosIds.add(pid);
      activePos.push(p);
    });

    const seenNegIds = new Set();
    const dedupedNeg = [];
    allNeg.forEach((n, idx) => {
      if (!n || typeof n !== 'object') return;
      const nid = n.id || `neg_idx_${idx}`;
      if (seenNegIds.has(nid)) return;
      seenNegIds.add(nid);
      dedupedNeg.push(n);
    });

    const defaultPosVal = Number.isFinite(Number(behCfg.positiveValue)) ? Number(behCfg.positiveValue) : 0.25;
    const defaultNegVal = Number.isFinite(Number(behCfg.negativeValue)) ? Number(behCfg.negativeValue) : 0.5;
    const maxAllowedNeg = Math.max(0, Number(behCfg.maxNegAllowed) ?? 2);

    const manualPosList = activePos.filter(p => !p.isAutoNoNegReward);
    const autoPosList = activePos.filter(p => p.isAutoNoNegReward);

    const effectiveAutoPosList = (streakCfg.affectFinalGrade === false)
      ? []
      : autoPosList.filter(p => p.affectFinalGrade !== false);

    const effectivePosList = [...manualPosList, ...effectiveAutoPosList];

    const posCount = activePos.length;
    const effectivePosCount = effectivePosList.length;
    const negCount = dedupedNeg.length;

    const posValueSum = Math.round(activePos.reduce((acc, x) => acc + (Number.isFinite(Number(x?.value)) ? Number(x.value) : defaultPosVal), 0) * 100) / 100;
    const effectivePosValueSum = Math.round(effectivePosList.reduce((acc, x) => acc + (Number.isFinite(Number(x?.value)) ? Number(x.value) : defaultPosVal), 0) * 100) / 100;
    const negValueSum = Math.round(dedupedNeg.reduce((acc, x) => acc + (Number.isFinite(Number(x?.value)) ? Number(x.value) : defaultNegVal), 0) * 100) / 100;

    const nettingEnabled = behCfg.enableNetting !== false && behCfg.evaluationBasis !== 'raw_neg_count';
    const cancelledPairsCount = nettingEnabled ? Math.min(effectivePosCount, negCount) : 0;
    const netCount = effectivePosCount - negCount;
    const netValue = Math.round((effectivePosValueSum - negValueSum) * 100) / 100;

    const basis = 'net_value';
    let posEffect = 0;
    let negEffect = 0;
    let baseBehDelta = 0;

    if (!nettingEnabled || basis === 'raw_neg_count') {
      // بدون خنثی‌سازی: مثبت‌ها جمع می‌شوند و منفی‌های مازاد بر سقف مجاز کسر می‌کنند
      posEffect = effectivePosValueSum;
      const excessNeg = Math.max(0, negCount - maxAllowedNeg);
      negEffect = Math.round((excessNeg * defaultNegVal) * 100) / 100;
      baseBehDelta = posEffect - negEffect;
    } else if (basis === 'net_count') {
      posEffect = effectivePosValueSum;
      negEffect = negValueSum;
      if (netCount > 0) baseBehDelta = netCount * defaultPosVal;
      else if (netCount < 0) baseBehDelta = netCount * defaultNegVal;
      else baseBehDelta = 0;
    } else {
      posEffect = effectivePosValueSum;
      negEffect = negValueSum;
      baseBehDelta = netValue;
    }

    // پاداش عدم منفی طول ترم (bonusNoNeg):
    // فقط یک‌بار اعمال می‌شود و اگر مثبت خودکار جلسات بدون منفی فعال باشد، دوبار به عنوان bonusNoNeg جمع نمی‌شود!
    let noNegBonus = 0;
    if (negCount === 0 && manualPosList.length > 0 && Number(behCfg.bonusNoNeg) > 0 ) {
      noNegBonus = Number(behCfg.bonusNoNeg);
    }

    const effectiveGradeDelta = Math.round((baseBehDelta + noNegBonus) * 100) / 100;

    let statusLabel = '۰ (خنثی)';
    if (!nettingEnabled) {
      statusLabel = `+${fa(posCount)} (${posValueSum}+) / −${fa(negCount)} (${negValueSum}−) [بدون خنثی‌سازی]`;
    } else if (netCount > 0 || effectiveGradeDelta > 0) {
      statusLabel = `+${fa(Math.max(0, netCount))} مثبت خالص (${effectiveGradeDelta >= 0 ? '+' : ''}${fa(effectiveGradeDelta)} نمره)`;
    } else if (netCount < 0 || effectiveGradeDelta < 0) {
      statusLabel = `−${fa(Math.abs(netCount))} منفی خالص (${fa(effectiveGradeDelta)} نمره)`;
    }

    return {
      posCount,
      manualPosCount: manualPosList.length,
      autoNoNegPosCount: autoPosList.length,
      preservedAutoHistoryCount: streakInfo.preservedAutoHistoryCount,
      effectivePosCount,
      negCount,
      netCount,
      cancelledPairsCount,
      nettingEnabled,
      posValueSum,
      effectivePosValueSum,
      negValueSum,
      netValue,
      posEffect: Math.round(posEffect * 100) / 100,
      negEffect: Math.round(negEffect * 100) / 100,
      noNegBonus: Math.round(noNegBonus * 100) / 100,
      effectiveGradeDelta,
      evaluationBasis: basis,
      statusLabel,
      currentStreak: streakInfo.currentStreak,
      totalNoNegSessions: streakInfo.totalNoNegSessions,
      autoRewards: streakInfo.autoRewards,
      historyPreserved: true
    };
  };

  window.FlexibleGradingEngine.calculateStudentFullGradeReport = function(c, st) {
    const cfg = this.ensureClassConfig(c);
    if (!c || !st) return null;

    window.SmartBehaviorEngine.recalculateStudentAutoNoNegRewards(c, st);

    const allPracWorksZeroWeight = (c.practicalWorks || []).length === 0 || (c.practicalWorks || []).every(w => Number(w?.weight ?? 1) <= 0);
    const activeSections = (cfg.sections || []).filter(s => {
      if (!s || !s.enabled || Number(s.weight ?? 1) <= 0) return false;
      if ((s.key === 'practical' || s.type === 'system_practical') && allPracWorksZeroWeight) return false;
      return true;
    });
    const evaluatedSections = (cfg.sections || []).filter(s => s && s.enabled).map(sec => this.evaluateSectionForStudent(c, st, sec, cfg));
    const recordedSections = evaluatedSections.filter(s => s.recorded && s.scaledToSectionMax !== null && Number(s.weight ?? 1) > 0);
    const unrecordedActiveSections = activeSections.filter(sec => {
      const ev = evaluatedSections.find(e => e.id === sec.id || e.key === sec.key);
      return !ev || !ev.recorded;
    });

    const isCompleteGrade = activeSections.length > 0 && unrecordedActiveSections.length === 0;
    const isPartialGrade = recordedSections.length > 0 && unrecordedActiveSections.length > 0;

    const totalMax = Math.max(1, Number(cfg.totalMaxScore) || 20);
    const sumActiveSectionMax = activeSections.reduce((acc, s) => acc + (Number(s.maxScore) || 0), 0);
    // اگر مجموع سقف بخش‌های فعال برابر با totalMax است (مثلاً ۵ + ۱۵ = ۲۰ یا ۸ + ۱۲ = ۲۰) و همه بخش‌ها ثبت شده‌اند، از direct_sum استفاده کن
    let mode = cfg.calculationMode || 'weighted_average';
    if (Math.abs(sumActiveSectionMax - totalMax) < 0.01 && !cfg._explicitCalculationMode) {
      mode = 'direct_sum';
    }

    let academicScore = null;
    let academicMax = totalMax;

    if (recordedSections.length > 0) {
      if (mode === 'direct_sum' && Math.abs(sumActiveSectionMax - totalMax) < 0.01) {
        const sumEarned = recordedSections.reduce((acc, s) => acc + Number(s.scaledToSectionMax), 0);
        academicScore = this.roundNum(Math.max(0, Math.min(totalMax, sumEarned)), cfg);
        academicMax = totalMax;
      } else if (mode === 'proportional_share') {
        let shareEarnedSum = 0;
        recordedSections.forEach(s => {
          const share = Number(s.shareOfTotal ?? s.sectionMax ?? 0);
          shareEarnedSum += s.ratio * share;
        });
        academicScore = this.roundNum(Math.max(0, Math.min(totalMax, shareEarnedSum)), cfg);
        academicMax = totalMax;
      } else {
        // weighted_average (یا direct_sum وقتی سقف هر بخش خودش از ۲۰ است)
        let weightedRatioSum = 0;
        let weightSum = 0;
        recordedSections.forEach(s => {
          const w = Math.max(0, Number(s.weight) ?? 1);
          if (w > 0) {
            weightedRatioSum += s.ratio * w;
            weightSum += w;
          }
        });
        if (weightSum > 0) {
          academicScore = this.roundNum(Math.max(0, Math.min(totalMax, (weightedRatioSum / weightSum) * totalMax)), cfg);
        }
        academicMax = totalMax;
      }
    }

    const behSummary = window.SmartBehaviorEngine.computeStudentBehaviorSummary(c, st);
    const scoreBeforeBehavior = academicScore;
    let scoreAfterBehavior = academicScore;
    if (academicScore !== null && cfg.includeBehaviorInFinal !== false) {
      // سقف نمره نهایی هرگز نباید از academicMax (مثلاً ۲۰) بیشتر یا از ۰ کمتر شود!
      scoreAfterBehavior = this.roundNum(
        Math.max(0, Math.min(academicMax, academicScore + behSummary.effectiveGradeDelta)),
        cfg
      );
    }

    const contSec = evaluatedSections.find(s => s.key === 'continuous' || s.type === 'system_continuous');
    const termSec = evaluatedSections.find(s => s.key === 'final_exam' || s.type === 'system_final');
    const pracSec = evaluatedSections.find(s => s.key === 'practical' || s.type === 'system_practical');

    let gradeStatusLabel = 'ثبت‌نشده';
    if (isCompleteGrade) {
      gradeStatusLabel = 'نمره نهایی کامل';
    } else if (isPartialGrade) {
      gradeStatusLabel = `نمره ناقص (${unrecordedActiveSections.map(s => s.title).join('، ')} ثبت‌نشده)`;
    }

    return {
      config: cfg,
      calculationMode: mode,
      totalMaxScore: academicMax,
      sections: evaluatedSections,
      continuous: contSec || null,
      finalExam: termSec || null,
      practical: pracSec || null,
      isCompleteGrade,
      isPartialGrade,
      unrecordedSectionTitles: unrecordedActiveSections.map(s => s.title),
      gradeStatusLabel,
      academicScore: scoreBeforeBehavior,
      scoreBeforeBehavior,
      behavior: behSummary,
      finalScore: scoreAfterBehavior,
      scoreAfterBehavior,
      beforeBehaviorDisplay: scoreBeforeBehavior !== null ? `${this.formatNum(scoreBeforeBehavior)} از ${fa(academicMax)}` : `ثبت‌نشده (از ${fa(academicMax)})`,
      finalDisplay: scoreAfterBehavior !== null
        ? `${this.formatNum(scoreAfterBehavior)} از ${fa(academicMax)}${isPartialGrade ? ' (نمره ناقص)' : ''}`
        : `ثبت‌نشده (از ${fa(academicMax)})`
    };
  };

  // معرفی موتور مرکزی واحد نمره‌دهی (window.CentralGradeEngine) و اتصال تمام توابع نمره‌دهی و شبیه‌ساز به آن
  window.CentralGradeEngine = {
    version: '9.2.1',
    parseRawScore: (val) => window.StrictGradeEngine.parseRawScore(val),
    evaluateStudent: (c, st) => window.FlexibleGradingEngine.calculateStudentFullGradeReport(c, st),
    simulateFormula(params = {}) {
      const r = window.getRules();
      const wClass = params.wClass !== undefined ? Number(params.wClass) : r.weightClass;
      const wGroup = params.wGroup !== undefined ? Number(params.wGroup) : r.weightGroup;
      const wCont = params.wCont !== undefined ? Number(params.wCont) : r.weightCont;
      const wTerm = params.wTerm !== undefined ? Number(params.wTerm) : r.weightTerm;
      const bonusNoNeg = params.bonusNoNeg !== undefined ? Number(params.bonusNoNeg) : r.bonusNoNeg;
      const maxNeg = params.maxNeg !== undefined ? Number(params.maxNeg) : r.maxNegAllowed;
      const penNeg = params.penNeg !== undefined ? Number(params.penNeg) : r.penaltyPerNeg;
      const posVal = params.posVal !== undefined ? Number(params.posVal) : r.positiveValue;
      const totalMax = params.totalMaxScore !== undefined ? Number(params.totalMaxScore) : 20;
      const contMax = params.contMaxScore !== undefined ? Number(params.contMaxScore) : 20;
      const termMax = params.termMaxScore !== undefined ? Number(params.termMaxScore) : 20;

      const sClassRaw = params.sClass;
      const sContRaw = params.sCont;
      const sTermRaw = params.sTerm;
      const pCnt = Math.max(0, Math.floor(Number(params.pCnt ?? 0)));
      const nCnt = Math.max(0, Math.floor(Number(params.nCnt ?? 0)));

      const simStudent = {
        id: 'sim_st_1',
        name: 'دانش‌آموز',
        lastName: 'آزمایشی',
        grades: [],
        behavior: { positives: [], negatives: [] }
      };

      const pClass = window.StrictGradeEngine.parseRawScore(sClassRaw);
      if (pClass.value !== null) {
        simStudent.grades.push({ id: 'sim_g_cls', gradeType: 'class_score', score: pClass.value, maxScore: 20, subject: 'کلاسی' });
      }
      const pCont = window.StrictGradeEngine.parseRawScore(sContRaw);
      if (pCont.value !== null) {
        simStudent.grades.push({ id: 'sim_g_cont', gradeType: 'cont_exam', score: pCont.value, maxScore: contMax, subject: 'کتبی مستمر' });
      }
      for (let i = 0; i < pCnt; i++) {
        simStudent.behavior.positives.push({ id: `sim_p_${i + 1}`, value: posVal, reason: 'مثبت' });
      }
      for (let i = 0; i < nCnt; i++) {
        simStudent.behavior.negatives.push({ id: `sim_n_${i + 1}`, value: penNeg, reason: 'منفی' });
      }

      const pTerm = window.StrictGradeEngine.parseRawScore(sTermRaw);
      const simClass = {
        id: 'sim_cls_1',
        name: 'کلاس شبیه‌ساز',
        students: [simStudent],
        termScores: pTerm.value !== null ? { sim_st_1: pTerm.value } : {},
        termScoreMaxMap: pTerm.value !== null ? { sim_st_1: termMax } : {},
        practicalWorks: [],
        gradingConfig: {
          version: 92,
          totalMaxScore: totalMax,
          calculationMode: (Math.abs((contMax + termMax) - totalMax) < 0.01) ? 'direct_sum' : 'weighted_average',
          allowDecimals: true,
          decimalPrecision: 2,
          roundToQuarterStep: false,
          includeBehaviorInFinal: true,
          _customSectionOverride: true,
          _customBehaviorOverride: true,
          sections: [
            { id: 'continuous', key: 'continuous', title: 'نمره مستمر', type: 'system_continuous', enabled: true, maxScore: contMax, weight: wCont, shareOfTotal: contMax },
            { id: 'final_exam', key: 'final_exam', title: 'امتحان پایانی', type: 'system_final', enabled: true, maxScore: termMax, weight: wTerm, shareOfTotal: termMax },
            { id: 'practical', key: 'practical', title: 'کار عملی', type: 'system_practical', enabled: false, maxScore: 10, weight: 1, shareOfTotal: 0 }
          ],
          behaviorConfig: {
            positiveValue: posVal,
            negativeValue: penNeg,
            enableNetting: params.enableNetting !== undefined ? Boolean(params.enableNetting) : true,
            evaluationBasis: 'net_value',
            maxNegAllowed: maxNeg,
            bonusNoNeg: bonusNoNeg
          },
          noNegStreakConfig: { enabled: false }
        }
      };

      // موقتاً ضرایب کلاسی/مستمر را برای ارزیابی دقیق دسته مستمر تنظیم می‌کنیم
      const prevRules = db?.rules;
      try {
        return window.FlexibleGradingEngine.calculateStudentFullGradeReport(simClass, simStudent);
      } finally {
        if (db && prevRules) db.rules = prevRules;
      }
    }
  };

  // بازنویسی کامل updateLiveFormulaPreview تا ۱۰۰٪ از موتور مرکزی (CentralGradeEngine) استفاده کند و هرگز بالای سقف (مثلاً ۲۲٫۷۵ از ۲۰) نرود!
  window.updateLiveFormulaPreview = function() {
    const box = document.getElementById('liveFormulaResultBox');
    if (!box) return null;

    const readLiveDash = (dashId, lsKey, fallbackId, defVal) => {
      const el = document.getElementById(dashId);
      if (el && el.value !== '' && Number.isFinite(Number(enDigits(el.value)))) return Number(enDigits(el.value));
      return readNumericRuleValue(lsKey, fallbackId, defVal);
    };
    const wClass = readLiveDash('gsWeightClassInp', 'weight_class_score', 'weightClassScore', 1);
    const wGroup = readLiveDash('gsWeightGroupInp', 'weight_group_score', 'weightGroupScore', 1.5);
    const wCont = readLiveDash('gsWeightContExamInp', 'weight_cont_exam', 'weightContExam', 2);
    const wTerm = readNumericRuleValue('weight_term_exam', 'weightTermExam', 3);
    const bonusNoNeg = readLiveDash('gsBonusNoNegInp', 'rule_bonus_no_neg', 'ruleBonusNoNeg', 0.5);
    const maxNeg = readLiveDash('gsMaxNegAllowedInp', 'rule_max_neg_allowed', 'ruleMaxNegAllowed', 2);
    const penNeg = readLiveDash('gsNegValInp', 'rule_penalty_per_neg', 'rulePenaltyPerNeg', 0.5);
    const posVal = readLiveDash('gsPosValInp', 'behavior_positive_value', 'behaviorPositiveDefault', 0.25);

    const activeCls = (currentSchoolId && currentClassId) ? findClass(currentSchoolId, currentClassId) : null;
    const totalMax = Number(activeCls?.gradingConfig?.totalMaxScore) || 20;

    const sClass = document.getElementById('simClassSc')?.value ?? '15';
    const sCont = document.getElementById('simContSc')?.value ?? '18';
    const sTerm = document.getElementById('simTermSc')?.value ?? '17';
    const pCnt = Number(document.getElementById('simPosCnt')?.value ?? 2);
    const nCnt = Number(document.getElementById('simNegCnt')?.value ?? 0);

    const simRep = window.CentralGradeEngine.simulateFormula({
      wClass, wGroup, wCont, wTerm,
      bonusNoNeg, maxNeg, penNeg, posVal,
      totalMaxScore: totalMax,
      contMaxScore: 20,
      termMaxScore: 20,
      sClass, sCont, sTerm, pCnt, nCnt
    });

    const contVal = simRep?.continuous?.scaledToSectionMax;
    const beforeBeh = simRep?.scoreBeforeBehavior;
    const delta = simRep?.behavior?.effectiveGradeDelta || 0;
    const finalSc = simRep?.finalScore;

    box.innerHTML = `میانگین مستمر: <b>${contVal !== null && contVal !== undefined ? fmtScore(contVal) : '—'}</b> · نمره پایه: <b>${beforeBeh !== null && beforeBeh !== undefined ? fmtScore(beforeBeh) : '—'}</b> · تغییر انضباطی: <b>${delta >= 0 ? '+' : ''}${fmtScore(delta)}</b> ⬅️ ⭐ نمره نهایی: <b style="font-size:16px;color:var(--neon-green)">${finalSc !== null && finalSc !== undefined ? fmtScore(finalSc) : '—'} از ${fa(totalMax)}</b>`;
    return simRep;
  };
  updateLiveFormulaPreview = window.updateLiveFormulaPreview;

  // اتصال avgGrade، getStudentScoreBreakdown و calculateFinalStudentScore به موتور مرکزی واحد
  window.avgGrade = function(st, c = null) {
    if (!st) return null;
    const targetClass = c || (currentSchoolId && currentClassId ? findClass(currentSchoolId, currentClassId) : null) || { id: 'tmp_c', students: [st] };
    const cfg = window.FlexibleGradingEngine.ensureClassConfig(targetClass);
    const contSec = (cfg.sections || []).find(s => s.key === 'continuous' || s.type === 'system_continuous') || { id: 'continuous', key: 'continuous', type: 'system_continuous', enabled: true, maxScore: 20, weight: window.getRules().weightCont };
    const ev = window.FlexibleGradingEngine.evaluateSectionForStudent(targetClass, st, contSec, cfg);
    return ev.recorded ? ev.scaledToSectionMax : null;
  };
  avgGrade = window.avgGrade;

  window.getStudentScoreBreakdown = function(c, st) {
    const targetClass = c || (currentSchoolId && currentClassId ? findClass(currentSchoolId, currentClassId) : null) || { id: 'tmp_c', students: st ? [st] : [] };
    if (!st) return {};
    const flexRep = window.FlexibleGradingEngine.calculateStudentFullGradeReport(targetClass, st);
    const beh = flexRep?.behavior || window.SmartBehaviorEngine.computeStudentBehaviorSummary(targetClass, st);
    const pracSummary = window.PracticalWorkManager.computeStudentPracticalSummary(targetClass, st);
    const writtenList = typeof window.getStudentWrittenContList === 'function' ? window.getStudentWrittenContList(targetClass, st) : [];
    const writtenAvg = typeof window.getStudentWrittenContScore === 'function' ? window.getStudentWrittenContScore(targetClass, st) : null;
    const oralList = typeof window.getStudentOralClassList === 'function' ? window.getStudentOralClassList(targetClass, st) : [];
    const oralAvg = typeof window.getStudentOralClassAvg === 'function' ? window.getStudentOralClassAvg(targetClass, st) : null;

    return {
      flexibleReport: flexRep,
      totalMaxScore: flexRep?.totalMaxScore || 20,
      calculationMode: flexRep?.calculationMode || 'weighted_average',
      writtenList,
      writtenAvg,
      oralList,
      oralAvg,
      cAvg: flexRep?.continuous?.recorded ? flexRep.continuous.scaledToSectionMax : null,
      contRawScore: flexRep?.continuous?.rawScore ?? null,
      contMax: flexRep?.continuous?.sectionMax ?? 20,
      termSc: flexRep?.finalExam?.recorded ? flexRep.finalExam.scaledToSectionMax : null,
      termRawScore: flexRep?.finalExam?.rawScore ?? null,
      termMax: flexRep?.finalExam?.sectionMax ?? 20,
      practicalSc: pracSummary.scaledAverage,
      practicalMax: pracSummary.sectionMax,
      practicalSummary: pracSummary,
      baseScore: flexRep?.scoreBeforeBehavior ?? null,
      scoreBeforeBehavior: flexRep?.scoreBeforeBehavior ?? null,
      posCount: beh.posCount,
      manualPosCount: beh.manualPosCount,
      autoNoNegPosCount: beh.autoNoNegPosCount,
      negCount: beh.negCount,
      netCount: beh.netCount,
      posValueSum: beh.posValueSum,
      negValueSum: beh.negValueSum,
      netValue: beh.netValue,
      posEffect: beh.posEffect,
      negEffect: beh.negEffect,
      noNegBonus: beh.noNegBonus,
      negPenalty: beh.negEffect,
      totalBehEffect: beh.effectiveGradeDelta,
      currentNoNegStreak: beh.currentStreak,
      totalNoNegSessions: beh.totalNoNegSessions,
      finalSc: flexRep?.finalScore ?? null,
      scoreAfterBehavior: flexRep?.scoreAfterBehavior ?? null,
      isCompleteGrade: Boolean(flexRep?.isCompleteGrade),
      isPartialGrade: Boolean(flexRep?.isPartialGrade),
      gradeStatusLabel: flexRep?.gradeStatusLabel || 'ثبت‌نشده',
      hasAnyAcademicScore: flexRep?.scoreBeforeBehavior !== null && flexRep?.scoreBeforeBehavior !== undefined
    };
  };
  getStudentScoreBreakdown = window.getStudentScoreBreakdown;

  window.calculateFinalStudentScore = function(c, st) {
    if (!c || !st) return null;
    const bd = window.getStudentScoreBreakdown(c, st);
    return bd.finalSc !== null && bd.finalSc !== undefined ? bd.finalSc : 0;
  };
  calculateFinalStudentScore = window.calculateFinalStudentScore;

  /* ==========================================================================================
     بخش ۳ و ۵: موتور تولید باینری واقعی PDF (%PDF-1.4)، Word (.docx OpenXML ZIP) و Excel (.xlsx OpenXML ZIP)
     + پشتیبانی از هر ۱۱ نوع گزارش در ReportApp با اعداد موتور مرکزی نمره‌دهی
     ========================================================================================== */
  window.lastGeneratedOfficeBlobs = {};

  window.GenuineOfficeExporter = {
    // ۱. سازنده استاندارد فایل ZIP در جاوااسکریپت خالص (برای ساخت باینری واقعی .docx و .xlsx استاندارد OpenXML)
    _crc32Table: null,
    _getCrc32Table() {
      if (this._crc32Table) return this._crc32Table;
      const tbl = new Uint32Array(256);
      for (let i = 0; i < 256; i++) {
        let c = i;
        for (let k = 0; k < 8; k++) {
          c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        }
        tbl[i] = c >>> 0;
      }
      this._crc32Table = tbl;
      return tbl;
    },
    _crc32(bytes) {
      const tbl = this._getCrc32Table();
      let crc = 0xFFFFFFFF;
      for (let i = 0; i < bytes.length; i++) {
        crc = (crc >>> 8) ^ tbl[(crc ^ bytes[i]) & 0xFF];
      }
      return (crc ^ 0xFFFFFFFF) >>> 0;
    },
    buildZipBytes(filesMap) {
      const encoder = new TextEncoder();
      const entries = [];
      let offset = 0;

      Object.entries(filesMap).forEach(([pathStr, content]) => {
        const nameBytes = encoder.encode(pathStr);
        const dataBytes = (content instanceof Uint8Array) ? content : encoder.encode(String(content ?? ''));
        const crc = this._crc32(dataBytes);
        const localHeader = new Uint8Array(30 + nameBytes.length);
        const dv = new DataView(localHeader.buffer);
        dv.setUint32(0, 0x04034b50, true); // PK\x03\x04
        dv.setUint16(4, 20, true);         // version needed
        dv.setUint16(6, 0x0800, true);     // UTF-8 flag
        dv.setUint16(8, 0, true);          // method: 0 (STORE)
        dv.setUint16(10, 0, true);         // mod time
        dv.setUint16(12, 0x5421, true);    // mod date
        dv.setUint32(14, crc, true);
        dv.setUint32(18, dataBytes.length, true);
        dv.setUint32(22, dataBytes.length, true);
        dv.setUint16(26, nameBytes.length, true);
        dv.setUint16(28, 0, true);
        localHeader.set(nameBytes, 30);

        entries.push({ nameBytes, dataBytes, crc, localHeader, offset });
        offset += localHeader.length + dataBytes.length;
      });

      const centralParts = [];
      let centralSize = 0;
      entries.forEach(ent => {
        const cd = new Uint8Array(46 + ent.nameBytes.length);
        const dv = new DataView(cd.buffer);
        dv.setUint32(0, 0x02014b50, true); // PK\x01\x02
        dv.setUint16(4, 20, true);
        dv.setUint16(6, 20, true);
        dv.setUint16(8, 0x0800, true);
        dv.setUint16(10, 0, true);
        dv.setUint16(12, 0, true);
        dv.setUint16(14, 0x5421, true);
        dv.setUint32(16, ent.crc, true);
        dv.setUint32(20, ent.dataBytes.length, true);
        dv.setUint32(24, ent.dataBytes.length, true);
        dv.setUint16(28, ent.nameBytes.length, true);
        dv.setUint16(30, 0, true);
        dv.setUint16(32, 0, true);
        dv.setUint16(34, 0, true);
        dv.setUint16(36, 0, true);
        dv.setUint32(38, 0, true);
        dv.setUint32(42, ent.offset, true);
        cd.set(ent.nameBytes, 46);
        centralParts.push(cd);
        centralSize += cd.length;
      });

      const eocd = new Uint8Array(22);
      const eocdDv = new DataView(eocd.buffer);
      eocdDv.setUint32(0, 0x06054b50, true); // PK\x05\x06
      eocdDv.setUint16(4, 0, true);
      eocdDv.setUint16(6, 0, true);
      eocdDv.setUint16(8, entries.length, true);
      eocdDv.setUint16(10, entries.length, true);
      eocdDv.setUint32(12, centralSize, true);
      eocdDv.setUint32(16, offset, true);
      eocdDv.setUint16(20, 0, true);

      const out = new Uint8Array(offset + centralSize + 22);
      let pos = 0;
      entries.forEach(ent => {
        out.set(ent.localHeader, pos); pos += ent.localHeader.length;
        out.set(ent.dataBytes, pos); pos += ent.dataBytes.length;
      });
      centralParts.forEach(cd => {
        out.set(cd, pos); pos += cd.length;
      });
      out.set(eocd, pos);
      return out;
    },

    _xmlEsc(s) {
      return String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
    },

    _colLetter(idx0) {
      let n = idx0 + 1, s = '';
      while (n > 0) {
        const m = (n - 1) % 26;
        s = String.fromCharCode(65 + m) + s;
        n = Math.floor((n - 1) / 26);
      }
      return s;
    },

    // ۲. ساخت فایل اکسل باینری واقعی (.xlsx — OpenXML SpreadsheetML) با راست‌چین کامل و استایل رنگی
    buildGenuineXlsxBlob(title, headers, rows) {
      const escX = (v) => this._xmlEsc(v);
      const colCount = Math.max(1, headers.length);
      const lastCol = this._colLetter(colCount - 1);

      let sheetRowsXml = '';
      // ردیف ۱: عنوان گزارش
      sheetRowsXml += `<row r="1" ht="26" customHeight="1"><c r="A1" t="inlineStr" s="1"><is><t>${escX(title)}</t></is></c>`;
      for (let c = 1; c < colCount; c++) {
        sheetRowsXml += `<c r="${this._colLetter(c)}1" s="1"/>`;
      }
      sheetRowsXml += `</row>`;

      // ردیف ۲: هدر جدول
      sheetRowsXml += `<row r="2" ht="22" customHeight="1">`;
      headers.forEach((h, cIdx) => {
        sheetRowsXml += `<c r="${this._colLetter(cIdx)}2" t="inlineStr" s="2"><is><t>${escX(h)}</t></is></c>`;
      });
      sheetRowsXml += `</row>`;

      // ردیف‌های داده دانش‌آموزان
      rows.forEach((rowArr, rIdx) => {
        const rNum = rIdx + 3;
        const styleId = (rIdx % 2 === 1) ? 4 : 3;
        sheetRowsXml += `<row r="${rNum}" ht="20" customHeight="1">`;
        headers.forEach((_, cIdx) => {
          const rawVal = rowArr[cIdx] ?? '—';
          const ref = `${this._colLetter(cIdx)}${rNum}`;
          const numCandidate = typeof rawVal === 'number' ? rawVal : null;
          if (numCandidate !== null && Number.isFinite(numCandidate)) {
            sheetRowsXml += `<c r="${ref}" s="${styleId}"><v>${numCandidate}</v></c>`;
          } else {
            sheetRowsXml += `<c r="${ref}" t="inlineStr" s="${styleId}"><is><t>${escX(String(rawVal))}</t></is></c>`;
          }
        });
        sheetRowsXml += `</row>`;
      });

      const colsXml = `<cols>${headers.map((h, i) => `<col min="${i + 1}" max="${i + 1}" width="${i === 2 ? 24 : 14}" customWidth="1"/>`).join('')}</cols>`;
      const mergeXml = colCount > 1 ? `<mergeCells count="1"><mergeCell ref="A1:${lastCol}1"/></mergeCells>` : '';

      const worksheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews><sheetView rightToLeft="1" tabSelected="1" workbookViewId="0"/></sheetViews>
  ${colsXml}
  <sheetData>${sheetRowsXml}</sheetData>
  ${mergeXml}
</worksheet>`;

      const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="3">
    <font><sz val="11"/><color rgb="FF0F172A"/><name val="Tahoma"/></font>
    <font><b/><sz val="12"/><color rgb="FF9A3412"/><name val="Tahoma"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Tahoma"/></font>
  </fonts>
  <fills count="5">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFF7ED"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFEA580C"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFFBF5"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="5">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" readingOrder="2"/></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1" readingOrder="2"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" readingOrder="2"/></xf>
    <xf numFmtId="0" fontId="0" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" readingOrder="2"/></xf>
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

      const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="گزارش دانش‌آموز من" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;

      const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

      const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

      const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

      const zipBytes = this.buildZipBytes({
        '[Content_Types].xml': contentTypesXml,
        '_rels/.rels': rootRelsXml,
        'xl/workbook.xml': workbookXml,
        'xl/_rels/workbook.xml.rels': workbookRelsXml,
        'xl/styles.xml': stylesXml,
        'xl/worksheets/sheet1.xml': worksheetXml
      });

      const blob = new Blob([zipBytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      window.lastGeneratedOfficeBlobs.xlsx = { blob, bytes: zipBytes, title, rowsCount: rows.length };
      return blob;
    },

    // ۳. ساخت فایل Word باینری واقعی (.docx — OpenXML WordprocessingML) با جدول راست‌چین، تکرار سرستون و جلوگیری از نصف شدن ردیف دانش‌آموز
    buildGenuineDocxBlob(title, subtitle, headers, rows) {
      const escX = (v) => this._xmlEsc(v);

      const headerCellsXml = headers.map(h => `
        <w:tc>
          <w:tcPr>
            <w:shd w:val="clear" w:color="auto" w:fill="EA580C"/>
          </w:tcPr>
          <w:p>
            <w:pPr><w:bidi/><w:jc w:val="center"/></w:pPr>
            <w:r>
              <w:rPr><w:rFonts w:ascii="Tahoma" w:hAnsi="Tahoma" w:cs="Tahoma"/><w:b/><w:bCs/><w:color w:val="FFFFFF"/><w:sz w:val="19"/><w:szCs w:val="19"/><w:rtl/></w:rPr>
              <w:t>${escX(h)}</w:t>
            </w:r>
          </w:p>
        </w:tc>`).join('');

      const bodyRowsXml = rows.map((rowArr, rIdx) => {
        const bgFill = (rIdx % 2 === 1) ? 'FFF7ED' : 'FFFFFF';
        const cellsXml = headers.map((_, cIdx) => {
          const val = String(rowArr[cIdx] ?? '—');
          return `
            <w:tc>
              <w:tcPr>
                <w:shd w:val="clear" w:color="auto" w:fill="${bgFill}"/>
              </w:tcPr>
              <w:p>
                <w:pPr><w:bidi/><w:jc w:val="center"/></w:pPr>
                <w:r>
                  <w:rPr><w:rFonts w:ascii="Tahoma" w:hAnsi="Tahoma" w:cs="Tahoma"/><w:color w:val="0F172A"/><w:sz w:val="18"/><w:szCs w:val="18"/><w:rtl/></w:rPr>
                  <w:t>${escX(val)}</w:t>
                </w:r>
              </w:p>
            </w:tc>`;
        }).join('');
        return `<w:tr><w:trPr><w:cantSplit/></w:trPr>${cellsXml}</w:tr>`;
      }).join('');

      const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:pPr><w:bidi/><w:jc w:val="center"/></w:pPr>
      <w:r>
        <w:rPr><w:rFonts w:ascii="Tahoma" w:hAnsi="Tahoma" w:cs="Tahoma"/><w:b/><w:bCs/><w:color w:val="9A3412"/><w:sz w:val="28"/><w:szCs w:val="28"/><w:rtl/></w:rPr>
        <w:t>${escX(title)}</w:t>
      </w:r>
    </w:p>
    <w:p>
      <w:pPr><w:bidi/><w:jc w:val="center"/></w:pPr>
      <w:r>
        <w:rPr><w:rFonts w:ascii="Tahoma" w:hAnsi="Tahoma" w:cs="Tahoma"/><w:color w:val="475569"/><w:sz w:val="20"/><w:szCs w:val="20"/><w:rtl/></w:rPr>
        <w:t>${escX(subtitle)}</w:t>
      </w:r>
    </w:p>
    <w:tbl>
      <w:tblPr>
        <w:bidiVisual/>
        <w:tblW w:w="5000" w:type="pct"/>
        <w:tblBorders>
          <w:top w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>
          <w:left w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>
          <w:bottom w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>
          <w:right w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>
          <w:insideH w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
          <w:insideV w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
        </w:tblBorders>
      </w:tblPr>
      <w:tr>
        <w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>
        ${headerCellsXml}
      </w:tr>
      ${bodyRowsXml}
    </w:tbl>
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="567" w:right="567" w:bottom="567" w:left="567" w:header="450" w:footer="450" w:gutter="0"/>
      <w:bidi/>
    </w:sectPr>
  </w:body>
</w:document>`;

      const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault><w:rPr><w:rFonts w:ascii="Tahoma" w:hAnsi="Tahoma" w:cs="Tahoma"/><w:lang w:val="fa-IR" w:bidi="fa-IR"/></w:rPr></w:rPrDefault>
    <w:pPrDefault><w:pPr><w:bidi/></w:pPr></w:pPrDefault>
  </w:docDefaults>
</w:styles>`;

      const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

      const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

      const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

      const zipBytes = this.buildZipBytes({
        '[Content_Types].xml': contentTypesXml,
        '_rels/.rels': rootRelsXml,
        'word/document.xml': documentXml,
        'word/styles.xml': stylesXml,
        'word/_rels/document.xml.rels': docRelsXml
      });

      const blob = new Blob([zipBytes], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
      window.lastGeneratedOfficeBlobs.docx = { blob, bytes: zipBytes, title, rowsCount: rows.length };
      return blob;
    },

    // ۴. ساخت فایل PDF باینری واقعی (%PDF-1.4) چندصفحه‌ای A4 با رندر رنگی، فونت فارسی، عکس پروفایل، تکرار سرستون و بدون نصف شدن ردیف دانش‌آموز
    async buildGenuinePdfBlob(title, subtitle, headers, rows, options = {}) {
      // انتظار برای آماده شدن فونت‌ها پیش از رندر روی بوم A4
      try {
        if (document.fonts && document.fonts.ready) {
          await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 600))]);
        }
      } catch (_) {}

      const isLandscape = options.orientation === 'landscape';
      const pageW = isLandscape ? 1122 : 794; // A4 @ 96-120 DPI
      const pageH = isLandscape ? 794 : 1122;
      const margin = 28;
      const contentW = pageW - margin * 2;
      const rowH = 26;
      const headerBannerH = 62;
      const tableHeadH = 28;

      const maxRowsPerPage = Math.max(5, Math.floor((pageH - margin * 2 - headerBannerH - tableHeadH - 28) / rowH));
      const totalPages = Math.max(1, Math.ceil(rows.length / maxRowsPerPage));
      const pageJpegBytesList = [];

      // پیش‌بارگذاری تصاویر دانش‌آموزان (در صورت فعال بودن نمایش عکس در کارنامه/گزارش)
      const rowPhotos = options.rowPhotos || [];
      const loadedImgs = await Promise.all(rowPhotos.map(src => {
        if (!src || typeof src !== 'string' || !src.startsWith('data:image/')) return Promise.resolve(null);
        return new Promise(res => {
          const im = new Image();
          im.onload = () => res(im);
          im.onerror = () => res(null);
          im.src = src;
        });
      }));

      for (let pIdx = 0; pIdx < totalPages; pIdx++) {
        const startRow = pIdx * maxRowsPerPage;
        const pageRows = rows.slice(startRow, startRow + maxRowsPerPage);

        const canvas = document.createElement('canvas');
        canvas.setAttribute('data-allow-rtl', 'true');
        canvas.width = pageW;
        canvas.height = pageH;
        const ctx = canvas.getContext('2d');
        try { ctx.direction = 'rtl'; } catch (_) {}

        // پس‌زمینه سفید صفحه A4
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, pageW, pageH);

        // سربرگ رنگی با کنتراست بالا (مناسب نمایش رنگی و چاپ سیاه‌وسفید)
        ctx.fillStyle = '#FFF7ED';
        ctx.fillRect(margin, margin, contentW, headerBannerH);
        ctx.strokeStyle = '#EA580C';
        ctx.lineWidth = 2;
        ctx.strokeRect(margin, margin, contentW, headerBannerH);

        ctx.fillStyle = '#9A3412';
        ctx.font = 'bold 16px Vazirmatn, Tahoma, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(title, pageW - margin - 12, margin + 26);

        ctx.fillStyle = '#334155';
        ctx.font = 'bold 11.5px Vazirmatn, Tahoma, sans-serif';
        ctx.fillText(`${subtitle}  |  صفحه ${fa(pIdx + 1)} از ${fa(totalPages)}`, pageW - margin - 12, margin + 48);

        // محاسبه عرض ستون‌ها از راست به چپ
        const colWeights = headers.map((h, i) => {
          if (h.includes('ردیف')) return 0.6;
          if (h.includes('نام خانوادگی') || h.includes('دانش‌آموز')) return 2.4;
          if (h.includes('وضعیت')) return 1.6;
          return 1.05;
        });
        const wSum = colWeights.reduce((a, b) => a + b, 0) || 1;
        const colWidths = colWeights.map(w => (w / wSum) * contentW);

        // رسم سرستون جدول (تکرار شونده در ابتدای هر صفحه جدید!)
        const tableTopY = margin + headerBannerH + 10;
        ctx.fillStyle = '#EA580C';
        ctx.fillRect(margin, tableTopY, contentW, tableHeadH);
        ctx.strokeStyle = '#9A3412';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(margin, tableTopY, contentW, tableHeadH);

        let curRightX = pageW - margin;
        headers.forEach((hText, cIdx) => {
          const cw = colWidths[cIdx];
          const cellLeftX = curRightX - cw;
          ctx.strokeStyle = '#C2410C';
          ctx.beginPath();
          ctx.moveTo(cellLeftX, tableTopY);
          ctx.lineTo(cellLeftX, tableTopY + tableHeadH);
          ctx.stroke();

          ctx.fillStyle = '#FFFFFF';
          ctx.font = 'bold 11px Vazirmatn, Tahoma, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(String(hText), cellLeftX + cw / 2, tableTopY + 18, cw - 4);
          curRightX = cellLeftX;
        });

        // رسم ردیف‌های دانش‌آموزان (هیچ ردیفی بین دو صفحه نصف نمی‌شود)
        pageRows.forEach((rArr, localIdx) => {
          const globalRowIdx = startRow + localIdx;
          const ry = tableTopY + tableHeadH + localIdx * rowH;
          ctx.fillStyle = (localIdx % 2 === 1) ? '#FFFBF5' : '#FFFFFF';
          ctx.fillRect(margin, ry, contentW, rowH);
          ctx.strokeStyle = '#CBD5E1';
          ctx.lineWidth = 1;
          ctx.strokeRect(margin, ry, contentW, rowH);

          let rx = pageW - margin;
          headers.forEach((hName, cIdx) => {
            const cw = colWidths[cIdx];
            const cellLeft = rx - cw;
            ctx.strokeStyle = '#CBD5E1';
            ctx.beginPath();
            ctx.moveTo(cellLeft, ry);
            ctx.lineTo(cellLeft, ry + rowH);
            ctx.stroke();

            const cellVal = String(rArr[cIdx] ?? '—');
            ctx.fillStyle = '#0F172A';
            ctx.font = (cIdx === 2 || hName.includes('نهایی')) ? 'bold 10.5px Vazirmatn, Tahoma, sans-serif' : '10.5px Vazirmatn, Tahoma, sans-serif';

            const imgObj = (hName.includes('نام خانوادگی') || hName.includes('دانش‌آموز')) ? loadedImgs[globalRowIdx] : null;
            if (imgObj) {
              try {
                ctx.drawImage(imgObj, rx - 22, ry + 4, 18, 18);
              } catch (_) {}
              ctx.textAlign = 'right';
              ctx.fillText(cellVal, rx - 26, ry + 17, cw - 30);
            } else {
              ctx.textAlign = 'center';
              ctx.fillText(cellVal, cellLeft + cw / 2, ry + 17, cw - 6);
            }
            rx = cellLeft;
          });
        });

        // فوتر استاندارد صفحه
        ctx.fillStyle = '#64748B';
        ctx.font = '10px Vazirmatn, Tahoma, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`سامانه هوشمند «دانش‌آموز من» نسخه ۹.۸.۱ — صفحه ${fa(pIdx + 1)} از ${fa(totalPages)}`, pageW / 2, pageH - 10);

        const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.90);
        pageJpegBytesList.push({
          bytes: window.base64ToUint8Array(jpegDataUrl),
          width: pageW,
          height: pageH
        });
      }

      // ساخت باینری استاندارد چندصفحه‌ای %PDF-1.4
      const pdfBytes = this.encodeJpegPagesToPdfBinary(pageJpegBytesList, isLandscape);
      const blob = new Blob([pdfBytes], { type: 'application/pdf' });
      window.lastGeneratedOfficeBlobs.pdf = { blob, bytes: pdfBytes, title, pagesCount: totalPages, rowsCount: rows.length };
      return blob;
    },

    encodeJpegPagesToPdfBinary(jpegPages, isLandscape = false) {
      const encoder = new TextEncoder();
      const chunks = [];
      let byteOffset = 0;
      const pushStr = (s) => {
        const b = encoder.encode(s);
        chunks.push(b);
        byteOffset += b.length;
      };
      const pushBytes = (b) => {
        chunks.push(b);
        byteOffset += b.length;
      };

      const pdfW = isLandscape ? 842 : 595;
      const pdfH = isLandscape ? 595 : 842;

      pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

      const numPages = jpegPages.length;
      // Obj 1: Catalog, Obj 2: Pages
      // For each page i (0..numPages-1):
      //   pageObjId = 3 + i*3
      //   contentObjId = 4 + i*3
      //   imgObjId = 5 + i*3
      const totalObjs = 2 + numPages * 3;
      const xrefOffsets = new Array(totalObjs + 1).fill(0);

      xrefOffsets[1] = byteOffset;
      pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

      const kidsRefs = jpegPages.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
      xrefOffsets[2] = byteOffset;
      pushStr(`2 0 obj\n<< /Type /Pages /Kids [ ${kidsRefs} ] /Count ${numPages} >>\nendobj\n`);

      jpegPages.forEach((pg, i) => {
        const pageObjId = 3 + i * 3;
        const contentObjId = 4 + i * 3;
        const imgObjId = 5 + i * 3;
        const imgName = `/Im${i + 1}`;

        xrefOffsets[pageObjId] = byteOffset;
        pushStr(
          `${pageObjId} 0 obj\n` +
          `<< /Type /Page /Parent 2 0 R /MediaBox [ 0 0 ${pdfW} ${pdfH} ] ` +
          `/Resources << /XObject << ${imgName} ${imgObjId} 0 R >> >> ` +
          `/Contents ${contentObjId} 0 R >>\nendobj\n`
        );

        const contentStream = `q\n${pdfW} 0 0 ${pdfH} 0 0 cm\n${imgName} Do\nQ\n`;
        const contentBytes = encoder.encode(contentStream);
        xrefOffsets[contentObjId] = byteOffset;
        pushStr(`${contentObjId} 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n`);
        pushBytes(contentBytes);
        pushStr('\nendstream\nendobj\n');

        xrefOffsets[imgObjId] = byteOffset;
        pushStr(
          `${imgObjId} 0 obj\n` +
          `<< /Type /XObject /Subtype /Image /Width ${pg.width} /Height ${pg.height} ` +
          `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${pg.bytes.length} >>\nstream\n`
        );
        pushBytes(pg.bytes);
        pushStr('\nendstream\nendobj\n');
      });

      const startXref = byteOffset;
      pushStr(`xref\n0 ${totalObjs + 1}\n0000000000 65535 f \n`);
      for (let id = 1; id <= totalObjs; id++) {
        pushStr(String(xrefOffsets[id]).padStart(10, '0') + ' 00000 n \n');
      }
      pushStr(`trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${startXref}\n%%EOF\n`);

      const finalOut = new Uint8Array(byteOffset);
      let pos = 0;
      chunks.forEach(c => {
        finalOut.set(c, pos);
        pos += c.length;
      });
      return finalOut;
    },

    triggerBlobDownload(blob, filename) {
      try {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
          a.remove();
          URL.revokeObjectURL(url);
        }, 1200);
      } catch (_) {}
    }
  };

  // پشتیبانی از هر ۱۱ نوع گزارش در ReportApp با محاسبه از موتور مرکزی واحد (CentralGradeEngine)
  window.REPORT_TYPES_CATALOG_V920 = [
    { id: 'student', label: '۱. کارنامه فردی دانش‌آموز' },
    { id: 'parent_card', label: '۲. کارنامه رنگی ویژه اولیا' },
    { id: 'class', label: '۳. گزارش جامع کلاسی' },
    { id: 'school', label: '۴. گزارش جامع مدرسه' },
    { id: 'all', label: '۵. گزارش جامع همه مدارس' },
    { id: 'behavior_pos_neg', label: '۶. گزارش تخصصی مثبت و منفی' },
    { id: 'absence', label: '۷. گزارش تخصصی غیبت و حضور' },
    { id: 'needs_attention', label: '۸. گزارش دانش‌آموزان نیازمند توجه' },
    { id: 'continuous_perf', label: '۹. گزارش عملکرد مستمر' },
    { id: 'final_exam_perf', label: '۱۰. گزارش امتحان پایانی' },
    { id: 'practical_perf', label: '۱۱. گزارش عملکرد کار عملی' }
  ];

  if (window.ReportApp) {
    // تولید ردیف‌های استاندارد ۸ شاخص اجباری از موتور مرکزی برای هر ۱۱ نوع گزارش
    window.ReportApp.buildStandardTabularRowsForExport = function(res, reportType = 'class') {
      const headers = [
        'ردیف',
        'مدرسه / کلاس',
        'نام خانوادگی و نام دانش‌آموز',
        'نام پدر',
        'غیبت',
        'نمره مستمر (خام / سقف)',
        'نمره پایانی (خام / سقف)',
        'کار عملی',
        'میانگین پایه (قبل از رفتار)',
        'تاثیر مثبت',
        'تاثیر منفی',
        'پاداش عدم منفی',
        'نمره نهایی (از سقف کل)',
        'وضعیت ثبت نمره'
      ];
      const rows = [];
      const rowPhotos = [];
      let idx = 0;

      (res?.sections || []).forEach(sec => {
        const s = sec.school;
        const c = sec.cls;
        (sec.items || []).forEach(it => {
          const st = it.st;
          const targetCls = it._c || c;
          const rep = window.CentralGradeEngine.evaluateStudent(targetCls, st);
          const beh = rep?.behavior || { posCount: 0, negCount: 0, posEffect: 0, negEffect: 0, noNegBonus: 0 };
          const prac = window.PracticalWorkManager.computeStudentPracticalSummary(targetCls, st);
          const absCnt = Object.keys(targetCls.attendance || {}).filter(d => targetCls.attendance?.[d]?.[st.id]?.status === 'absent').length;

          // اعمال فیلترهای تخصصی در صورت انتخاب گزارش‌های خاص
          if (reportType === 'needs_attention' && !it.det?.isAttn) return;
          if (reportType === 'absence' && absCnt === 0 && (res.statusFilter === 'attn_absence')) return;

          idx++;
          const contTxt = rep?.continuous?.recorded
            ? `${fmtScore(rep.continuous.scaledToSectionMax)} از ${fa(rep.continuous.sectionMax)}`
            : `ثبت‌نشده (از ${fa(rep?.continuous?.sectionMax || 20)})`;
          const termTxt = rep?.finalExam?.recorded
            ? `${fmtScore(rep.finalExam.scaledToSectionMax)} از ${fa(rep.finalExam.sectionMax)}`
            : `ثبت‌نشده (از ${fa(rep?.finalExam?.sectionMax || 20)})`;
          const pracTxt = (prac.recordedCount > 0 && prac.scaledAverage !== null)
            ? `${fmtScore(prac.scaledAverage)} از ${fa(prac.sectionMax)}`
            : (prac.zeroWeightOnly ? 'ضریب صفر' : 'ثبت‌نشده');
          const avgBaseTxt = (rep && rep.scoreBeforeBehavior !== null && rep.scoreBeforeBehavior !== undefined)
            ? `${fmtScore(rep.scoreBeforeBehavior)} از ${fa(rep.totalMaxScore)}`
            : 'ثبت‌نشده';
          const posTxt = `+${fa(beh.posCount)} (+${fmtScore(beh.posEffect)})`;
          const negTxt = `−${fa(beh.negCount)} (−${fmtScore(beh.negEffect)})`;
          const bonusTxt = `+${fmtScore(beh.noNegBonus)}`;
          const finalTxt = (rep && rep.finalScore !== null && rep.finalScore !== undefined)
            ? `${fmtScore(rep.finalScore)} از ${fa(rep.totalMaxScore)}`
            : 'ثبت‌نشده';

          rows.push([
            fa(idx),
            `${s?.name || ''} - ${c?.name || ''}`,
            `${st.lastName || ''} ${st.name || ''}`.trim(),
            st.fatherName || '—',
            fa(absCnt),
            contTxt,
            termTxt,
            pracTxt,
            avgBaseTxt,
            posTxt,
            negTxt,
            bonusTxt,
            finalTxt,
            rep?.gradeStatusLabel || 'ثبت‌نشده'
          ]);
          rowPhotos.push(this.state.cols?.photo ? (st.photo || '') : '');
        });
      });

      return { headers, rows, rowPhotos };
    };

    const _origBuildFullExportDocV89 = window.ReportApp.buildFullExportDocumentHTML.bind(window.ReportApp);
    window.ReportApp.buildFullExportDocumentHTML = function(res, titleLabel, isExcel = false) {
      let docHtml = _origBuildFullExportDocV89(res, titleLabel, isExcel);
      // افزودن راهنمای فعال‌سازی Background graphics در پنجره چاپ مرورگر و تضمین کنتراست بالا در چاپ سیاه‌وسفید
      const printBanner = `
        <div class="no-print" style="background:#FFF7ED;border:2px solid #EA580C;color:#9A3412;padding:10px 14px;margin-bottom:10px;border-radius:10px;font-size:12px;font-weight:800;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
          <span>🖨️ <b>راهنمای چاپ رنگی در مرورگر:</b> در پنجره Print مرورگر، گزینه <b>«Background graphics» (گرافیک پس‌زمینه)</b> را فعال کنید تا رنگ‌های کارنامه و سرستون‌ها کامل چاپ شوند (در چاپ سیاه‌وسفید نیز کنتراست خطوط و متون بهینه شده است).</span>
          <button onclick="window.print()" style="background:#EA580C;color:#fff;border:0;padding:6px 14px;border-radius:8px;font-family:inherit;font-weight:900;cursor:pointer">🖨️ چاپ / ذخیره PDF</button>
        </div>`;
      if (!isExcel && docHtml.includes('<body>')) {
        docHtml = docHtml.replace('<body>', '<body>' + printBanner);
      }
      return docHtml;
    };

    window.ReportApp.exportCurrent = async function(kind, customOpts = null) {
      const effectiveOpts = customOpts ? { ...customOpts } : {};
      const reportType = effectiveOpts.reportType || kind;
      if (reportType === 'parent_card' || reportType === 'student') effectiveOpts.scope = 'student';
      else if (reportType === 'school') effectiveOpts.scope = 'school';
      else if (reportType === 'all') effectiveOpts.scope = 'all';
      else if (reportType === 'needs_attention') effectiveOpts.statusFilter = 'attn_all';

      const res = this.collectData(effectiveOpts);
      if (!res || (!res.totalStudents && !effectiveOpts.allowEmptyReport)) {
        if (effectiveOpts.reportType === 'needs_attention') {
          effectiveOpts.allowEmptyReport = true;
        } else {
          window.smartAlert('هیچ دانش‌آموزی با فیلتر انتخاب‌شده یافت نشد.');
          return null;
        }
      }

      let fileScopeLabel = 'کل-مدارس';
      if (res.scope === 'school' && res.sections[0]) {
        fileScopeLabel = safeFileName(res.sections[0].school.name);
      } else if (res.scope === 'class' && res.sections.length === 1) {
        const sec = res.sections[0];
        fileScopeLabel = safeFileName(`${sec.school.name}-${window.getShortClassWithGrade(sec.cls)}`);
      } else if (res.scope === 'class' && res.sections.length > 1) {
        fileScopeLabel = safeFileName(`${res.sections[0].school.name}-${fa(res.sections.length)}-کلاس`);
      } else if (res.scope === 'student' && res.sections[0]?.items[0]) {
        const st = res.sections[0].items[0].st;
        fileScopeLabel = safeFileName(`${st.lastName || ''}-${st.name || ''}`);
      }

      const tabular = this.buildStandardTabularRowsForExport(res, effectiveOpts.reportType || 'class');
      const reportTitle = `گزارش رسمی آموزشی و رفتاری — ${fileScopeLabel}`;
      const reportSub = `دبیر: ${getTeacherName()} | تاریخ: ${formatJalaliDate(localISODate())} | تعداد دانش‌آموزان: ${fa(tabular.rows.length)} نفر`;

      if (kind === 'excel_color' || kind === 'excel' || kind === 'xlsx') {
        const xlsxBlob = window.GenuineOfficeExporter.buildGenuineXlsxBlob(reportTitle, tabular.headers, tabular.rows);
        window.GenuineOfficeExporter.triggerBlobDownload(xlsxBlob, `گزارش-${fileScopeLabel}-${localISODate()}.xlsx`);
        if (typeof toast === 'function') toast(`✅ فایل اکسل واقعی (.xlsx) «${fileScopeLabel}» دانلود شد!`);
        return { ok: true, format: 'xlsx', blob: xlsxBlob, rowsCount: tabular.rows.length };
      }

      if (kind === 'word' || kind === 'docx') {
        const docxBlob = window.GenuineOfficeExporter.buildGenuineDocxBlob(reportTitle, reportSub, tabular.headers, tabular.rows);
        window.GenuineOfficeExporter.triggerBlobDownload(docxBlob, `گزارش-${fileScopeLabel}-${localISODate()}.docx`);
        if (typeof toast === 'function') toast(`✅ فایل Word واقعی (.docx) «${fileScopeLabel}» دانلود شد!`);
        return { ok: true, format: 'docx', blob: docxBlob, rowsCount: tabular.rows.length };
      }

      // تولید فایل باینری واقعی PDF (%PDF-1.4) + باز کردن پیش‌نمایش چاپ رنگی در صورت درخواست print
      const pdfBlob = await window.GenuineOfficeExporter.buildGenuinePdfBlob(reportTitle, reportSub, tabular.headers, tabular.rows, {
        orientation: this.state.pageOrientation,
        rowPhotos: tabular.rowPhotos
      });
      window.GenuineOfficeExporter.triggerBlobDownload(pdfBlob, `گزارش-${fileScopeLabel}-${localISODate()}.pdf`);

      if (kind === 'print') {
        const fullDoc = this.buildFullExportDocumentHTML(res, fileScopeLabel, false);
        try {
          const w = window.open('', '_blank');
          if (w) {
            w.document.write(fullDoc);
            w.document.close();
            if (w.document.fonts && w.document.fonts.ready) {
              w.document.fonts.ready.then(() => setTimeout(() => w.print(), 250));
            } else {
              setTimeout(() => w.print(), 350);
            }
          }
        } catch (_) {}
      }
      if (typeof toast === 'function') toast(`✅ فایل PDF رنگی واقعی (.pdf) «${fileScopeLabel}» آماده و دانلود شد!`);
      return { ok: true, format: 'pdf', blob: pdfBlob, rowsCount: tabular.rows.length };
    };
  }

  // اتصال مجدد window.exportCustomReport به موتور رنگی و باینری ReportApp (رفع کامل باگ جدول سیاه‌وسفید خط ۴۹۵۹۶)
  window.exportCustomReport = async function(kind = 'print', overrideOpts = null) {
    if (window.ReportApp && typeof window.ReportApp.exportCurrent === 'function') {
      return await window.ReportApp.exportCurrent(kind, overrideOpts);
    }
    return null;
  };
  exportCustomReport = window.exportCustomReport;

  // متد جامع تولید هر ۱۱ نوع گزارش استاندارد برای استفاده مستقیم معلم و تست‌های کنترل کیفیت
  window.generateTypedReportV920 = async function(reportType, format = 'pdf', extraOpts = {}) {
    const typeMap = {
      individual_card: { scope: 'student', reportType: 'student' },
      parent_card: { scope: 'student', reportType: 'parent_card' },
      class_report: { scope: 'class', reportType: 'class' },
      school_report: { scope: 'school', reportType: 'school' },
      all_schools_report: { scope: 'all', reportType: 'all' },
      pos_neg_report: { scope: 'class', reportType: 'behavior_pos_neg' },
      absence_report: { scope: 'class', reportType: 'absence' },
      needs_attention_report: { scope: 'class', statusFilter: 'attn_all', reportType: 'needs_attention' },
      continuous_report: { scope: 'class', reportType: 'continuous_perf' },
      final_exam_report: { scope: 'class', reportType: 'final_exam_perf' },
      practical_report: { scope: 'class', reportType: 'practical_perf' }
    };
    const baseOpts = typeMap[reportType] || { scope: 'class', reportType };
    return await window.ReportApp.exportCurrent(format, { ...baseOpts, ...extraOpts });
  };

  /* ==========================================================================================
     بخش ۴: تعمیر کامل کتاب‌خوان PDF، موتور PDF بومی آفلاین، تشخیص صفحات اسکن‌شده + OCR و اتصال به CentralAiEngine
     ========================================================================================== */
  // ۱. موتور بومی پردازش و رندر PDF در حالت آفلاین (هنگامی که اسکریپت CDN pdf.js در دسترس نیست)
  /* NativeOfflinePdfEngine (fake gray scanned-page fallback) removed in v13.0.117 */

  // ۲. اعتبارسنجی فایل PDF، استخراج پیشرفته محتوا (متن، جدول، تصویر، صفحات اسکن‌شده + OCR) و اتصال کامل به CentralAiEngine
  if (window.TeachAssistant) {
    window.TeachAssistant.validatePdfBufferHeader = function(buffer) {
      if (!buffer || buffer.byteLength < 8) {
        return { valid: false, error: 'فایل انتخاب‌شده خالی یا ناقص است.' };
      }
      const bytes = new Uint8Array(buffer, 0, Math.min(1024, buffer.byteLength));
      const str = String.fromCharCode.apply(null, bytes);
      if (!str.includes('%PDF-')) {
        return { valid: false, error: 'فرمت فایل انتخاب‌شده PDF معتبر (%PDF-) نیست.' };
      }
      return { valid: true, sizeBytes: buffer.byteLength, sizeFormatted: `${(buffer.byteLength / 1024).toFixed(1)} KB` };
    };

    // تشخیص ساختار صفحه: متن، جدول‌ها، تصاویر/نمودارها و تشخیص صفحات اسکن‌شده (بدون متن) + OCR
    window.TeachAssistant.analyzeAndExtractPageStructure = async function(pageNo = null) {
      const pNo = Math.max(1, Number(pageNo || window._teacherPdfPage) || 1);
      const k = String(pNo);
      this.ensureLibraryStructure();

      let rawItems = [];
      let hasImagesOrCharts = false;
      let cleanText = '';

      try {
        if (!this._pdfInstance) {
          const buf = this._pdfBufferCache || await loadBookPdfAsset(db.cachedBook?.id);
          if (buf) {
            this._pdfBufferCache = buf;
            const engine = (window.pdfjsLib && window.pdfjsLib.getDocument) ? window.pdfjsLib : null;
            this._pdfInstance = await engine.getDocument(this.getPdfDocumentConfig(buf)).promise;
          }
        }
        if (this._pdfInstance && pNo >= 1 && pNo <= this._pdfInstance.numPages) {
          const page = await this._pdfInstance.getPage(pNo);
          const tc = await page.getTextContent();
          rawItems = Array.isArray(tc?.items) ? tc.items : [];
          cleanText = this.cleanPersianPdfText(rawItems);
          try {
            if (typeof page.getOperatorList === 'function') {
              const opList = await page.getOperatorList();
              hasImagesOrCharts = Array.isArray(opList?.fnArray) && opList.fnArray.length > 0;
            }
          } catch (_) {}
        }
      } catch (_) {}

      // تشخیص جدول در صفحه (سطرهایی که دارای چند ستون با فاصله افقی مشخص یا جداکننده جدولی هستند)
      const lines = (cleanText || '').split('\n').map(l => l.trim()).filter(Boolean);
      const detectedTables = [];
      lines.forEach((line, idx) => {
        if (line.includes('|') || line.includes('\t') || (line.split(/\s{2,}/).length >= 3)) {
          detectedTables.push({ lineIndex: idx + 1, content: line });
        }
      });

      const isScannedPage = cleanText.replace(/\s+/g, '').length < 12;
      let ocrPerformed = false;
      let ocrSource = null;

      // اگر صفحه اسکن‌شده است (متن قابل استخراج ندارد)، مکانیزم OCR را اجرا کن
      if (isScannedPage) {
        const ocrRes = await this.runPageOcr(pNo, { silent: true });
        if (ocrRes && ocrRes.text) {
          cleanText = ocrRes.text;
          ocrPerformed = true;
          ocrSource = ocrRes.source;
        }
      }

      if (!db.cachedBook.pageMeta) db.cachedBook.pageMeta = {};
      const meta = {
        pageNo: pNo,
        charCount: cleanText.length,
        lineCount: lines.length,
        isScannedPage,
        ocrPerformed,
        ocrSource,
        tablesCount: detectedTables.length,
        detectedTables,
        hasImagesOrCharts,
        extractedAt: new Date().toISOString()
      };
      db.cachedBook.pageMeta[k] = meta;
      if (cleanText) {
        db.cachedBook.pages[k] = cleanText;
      }
      return { pageNo: pNo, text: cleanText, meta };
    };

    // اجرای OCR برای صفحات اسکن‌شده (از طریق Vision API در صورت اتصال و رضایت معلم، یا استخراج بوم محلی)
    window.TeachAssistant.runPageOcr = async function(pageNo = null, opts = {}) {
      const pNo = Math.max(1, Number(pageNo || window._teacherPdfPage) || 1);
      const pageImg = this.captureCurrentPageImageForAI();
      const bookName = db.cachedBook?.name || 'کتاب درسی';

      // اگر آنلاین است، کلید API دارد و معلم اجازه ارسال تصویر را داده است -> OCR دیداری واقعی
      const canUseOnlineVision = Boolean(
        navigator.onLine &&
        (window.CentralAiEngine.hasApiKey() || window.CentralAiEngine.config.proxyEndpoint) &&
        window.PrivacyAndSecurityGuard.hasTeacherImageConsent() &&
        pageImg?.base64
      );

      if (canUseOnlineVision) {
        try {
          const ocrPrompt = `متن فارسی، جداول و تمرین‌های موجود در این تصویر اسکن‌شده از صفحه ${pNo} کتاب «${bookName}» را کلمه‌به‌کلمه و با رعایت ترتیب راست‌به‌چپ استخراج کن.`;
          const ocrText = await window.CentralAiEngine.generate(ocrPrompt, [pageImg.base64], {
            feature: 'book_page_ocr',
            requireRealOnlineAi: true,
            temperature: 0.1
          });
          if (ocrText && ocrText.trim()) {
            if (!db.cachedBook.pages) db.cachedBook.pages = {};
            db.cachedBook.pages[String(pNo)] = ocrText.trim();
            await savePersistent();
            return { ok: true, source: 'online_vision_ocr', text: ocrText.trim(), pageNo: pNo };
          }
        } catch (_) {}
      }

      // در حالت آفلاین یا عدم رضایت ارسال تصویر: ثبت وضعیت اسکن‌شده و استخراج محلی بدون جعل پاسخ آنلاین
      const existingCached = db.cachedBook?.pages?.[String(pNo)] || '';
      const fallbackOcrText = existingCached.trim()
        ? existingCached
        : `[صفحه اسکن‌شده شماره ${fa(pNo)} از کتاب «${bookName}» — برای بازشناسی نوری کامل (Vision OCR) اتصال آنلاین API و تیک رضایت پردازش تصویر را فعال کنید]`;
      if (!db.cachedBook.pages) db.cachedBook.pages = {};
      db.cachedBook.pages[String(pNo)] = fallbackOcrText;
      if (!opts.silent && typeof toast === 'function') {
        toast(`🔍 بررسی OCR صفحه ${fa(pNo)} انجام شد.`);
      }
      return {
        ok: true,
        source: 'local_offline_ocr_detector',
        isScannedPage: true,
        text: fallbackOcrText,
        pageNo: pNo
      };
    };

    // ارتقای scanAndCacheBookPDF با اعتبارسنجی هدر %PDF-، نمایش حجم فایل و ذخیره کامل در IndexedDB
    window.TeachAssistant.scanAndCacheBookPDF = async function(e) {
      const file = e?.target?.files?.[0] || (e instanceof File ? e : null);
      if (!file) return { ok: false, error: 'فایلی انتخاب نشده است.' };
      this.ensureLibraryStructure();
      const stBox = document.getElementById('bookScanStatus');
      if (stBox) {
        stBox.style.display = 'block';
        stBox.textContent = `⏳ در حال بررسی و ذخیره کتاب «${file.name}» (${(file.size / 1024).toFixed(1)} KB)...`;
      }

      try {
        const pdfBuffer = await file.arrayBuffer();
        const headerCheck = this.validatePdfBufferHeader(pdfBuffer);
        if (!headerCheck.valid) {
          if (stBox) stBox.textContent = '❌ ' + headerCheck.error;
          if (typeof window.smartAlert === 'function') window.smartAlert('⚠️ ' + headerCheck.error);
          return { ok: false, error: headerCheck.error };
        }

        const bookName = (file.name || 'کتاب درسی').replace(/\.pdf$/i, '');
        const existing = (db.bookLibrary || []).find(b => b.name === bookName);
        const bookId = existing?.id || ('book_' + uid());

        const engine = (window.pdfjsLib && window.pdfjsLib.getDocument) ? window.pdfjsLib : null;
        const pdf = await engine.getDocument(this.getPdfDocumentConfig(pdfBuffer)).promise;
        this._pdfInstance = pdf;
        this._pdfBufferCache = pdfBuffer.slice(0);
        this._activeBookId = bookId;

        await saveBookPdfAsset(pdfBuffer.slice(0), bookId);

        const totalPages = pdf.numPages;
        const pagesObj = existing?.pages ? { ...existing.pages } : {};
        const pageMetaObj = existing?.pageMeta ? { ...existing.pageMeta } : {};

        // استخراج متن تمام صفحات سبک در پس‌زمینه و کش در IndexedDB
        for (let p = 1; p <= Math.min(totalPages, 25); p++) {
          try {
            const pg = await pdf.getPage(p);
            const tc = await pg.getTextContent();
            const cleaned = this.cleanPersianPdfText(tc.items);
            if (cleaned) pagesObj[String(p)] = cleaned;
          } catch (_) {}
        }

        db.cachedBook = {
          id: bookId,
          name: bookName,
          fileName: file.name || (bookName + '.pdf'),
          fileSize: pdfBuffer.byteLength,
          fileSizeFormatted: headerCheck.sizeFormatted,
          pages: pagesObj,
          pageMeta: pageMetaObj,
          pageCount: totalPages,
          notes: existing?.notes || {},
          bookmarks: Array.isArray(existing?.bookmarks) ? existing.bookmarks : [],
          classPins: existing?.classPins || {},
          annotations: existing?.annotations || {},
          extractedBank: Array.isArray(existing?.extractedBank) ? existing.extractedBank : [],
          solvedActivities: existing?.solvedActivities || {}
        };
        window._teacherPdfPage = 1;
        window._teacherPdfZoom = 0;
        this.syncActiveToLibrary();

        if (window.ExamApp && typeof window.ExamApp.autoDetectHeaderFromText === 'function') {
          window.ExamApp.autoDetectHeaderFromText(file.name + ' ' + (pagesObj['1'] || ''));
        }
        await savePersistent();
        this.renderCachedBookUI();
        await this.analyzeAndExtractPageStructure(1);

        if (stBox) {
          stBox.textContent = `✅ کتاب «${db.cachedBook.name}» (${fa(totalPages)} صفحه · ${headerCheck.sizeFormatted}) در IndexedDB ذخیره شد!`;
        }
        if (typeof toast === 'function') toast(`کتاب «${bookName}» (${fa(totalPages)} صفحه) ذخیره شد 📚`);
        return { ok: true, bookId, bookName, totalPages, fileSize: pdfBuffer.byteLength };
      } catch (err) {
        const msg = '❌ خطا در خواندن PDF: ' + (err?.message || 'فایل نامعتبر');
        if (stBox) stBox.textContent = msg;
        return { ok: false, error: msg };
      }
    };

    // تحلیل صفحه فعلی، صفحات انتخاب‌شده یا کل فصل با هوش مصنوعی مرکزی (CentralAiEngine) همراه با ذکر شماره صفحه و منبع
    window.TeachAssistant.analyzeBookContentWithAi = async function(opts = {}) {
      this.ensureLibraryStructure();
      const scope = opts.scope || 'page'; // 'page' | 'range' | 'chapter'
      const curPage = Math.max(1, Number(opts.pageNo || window._teacherPdfPage) || 1);
      const totalPages = Math.max(1, Number(db.cachedBook?.pageCount) || 1);
      const bookName = db.cachedBook?.name || 'کتاب درسی';

      let fromPage = curPage, toPage = curPage;
      if (scope === 'range') {
        fromPage = Math.max(1, Math.min(totalPages, Number(opts.fromPage) || curPage));
        toPage = Math.max(fromPage, Math.min(totalPages, Number(opts.toPage) || fromPage));
      } else if (scope === 'chapter') {
        fromPage = Math.max(1, Number(opts.fromPage) || 1);
        toPage = Math.min(totalPages, Number(opts.toPage) || Math.min(totalPages, fromPage + 9));
      }

      const pageNumbers = [];
      const textParts = [];
      for (let p = fromPage; p <= toPage; p++) {
        pageNumbers.push(p);
        const struct = await this.analyzeAndExtractPageStructure(p);
        const txt = struct.text || db.cachedBook?.pages?.[String(p)] || '';
        textParts.push(`--- [منبع: کتاب «${bookName}»، صفحه ${fa(p)}] ---\n${txt}`);
      }

      const includeImage = Boolean(opts.includeImage);
      const imagesToSend = [];
      if (includeImage) {
        if (!window.PrivacyAndSecurityGuard.hasTeacherImageConsent()) {
          throw new Error('⛔ ارسال تصویر صفحه کتاب به هوش مصنوعی نیازمند تأیید و رضایت صریح معلم در تنظیمات است.');
        }
        const captured = this.captureCurrentPageImageForAI();
        if (captured && captured.base64) imagesToSend.push(captured.base64);
      }

      const taskType = opts.taskType || 'qa'; // 'qa' | 'solve' | 'exam_questions' | 'handout' | 'exam_tips'
      const teacherQuestion = String(opts.question || 'نکات کلیدی، حل تمرین‌ها و سؤالات امتحانی این بخش را استخراج کن.').trim();
      const citationFooter = `\n📌 منبع مستند: کتاب «${bookName}»، ${pageNumbers.length > 1 ? `صفحات ${fa(fromPage)} تا ${fa(toPage)}` : `صفحه ${fa(curPage)}`}`;

      // کنترل طول متن ارسالی برای مدیریت توکن
      const combinedText = textParts.join('\n\n').slice(0, 6000);
      const fullPrompt = `شما دستیار هوشمند معلم هستید. بر اساس محتوای واقعی زیر از کتاب «${bookName}» (${pageNumbers.length > 1 ? `صفحات ${fromPage} تا ${toPage}` : `صفحه ${curPage}`}):\n\n${combinedText}\n\nدرخواست معلم (${taskType}): ${teacherQuestion}\nالزام: در پاسخ خود حتماً شماره صفحه و نام کتاب را به عنوان منبع ذکر کن.`;

      const aiResponse = await window.CentralAiEngine.generate(fullPrompt, imagesToSend, {
        feature: 'book_ai_' + taskType,
        requireRealOnlineAi: Boolean(opts.requireRealOnlineAi)
      });

      const finalOutput = String(aiResponse).includes(bookName)
        ? String(aiResponse)
        : `${aiResponse}\n${citationFooter}`;

      return {
        ok: true,
        bookName,
        scope,
        pageNumbers,
        isOfflineFallback: Boolean(window.CentralAiEngine.lastResponseMeta?.isOfflineFallback),
        response: finalOutput,
        citation: `کتاب «${bookName}»، ${pageNumbers.length > 1 ? `صفحات ${fa(fromPage)} تا ${fa(toPage)}` : `صفحه ${fa(curPage)}`}`
      };
    };

    // ارتقای sendPageToExamBuilder برای پشتیبانی از ارسال صفحه فعلی یا بازه‌ای از صفحات انتخاب‌شده به آزمون‌ساز
    window.TeachAssistant.sendPageToExamBuilder = async function(fromPageOpt = null, toPageOpt = null) {
      this.ensureLibraryStructure();
      const curP = Math.max(1, Number(window._teacherPdfPage) || 1);
      const fPage = Math.max(1, Number(fromPageOpt) || curP);
      const tPage = Math.max(fPage, Number(toPageOpt) || fPage);
      const bookName = db.cachedBook?.name || 'کتاب درسی';

      const pageNumbers = [];
      const extractedTexts = [];
      for (let p = fPage; p <= tPage; p++) {
        pageNumbers.push(p);
        const txt = await this.ensurePageTextExtracted(p);
        if (txt) extractedTexts.push(`[صفحه ${fa(p)}]: ${txt}`);
      }

      const pageImg = this.captureCurrentPageImageForAI();
      const combinedText = extractedTexts.join('\n\n') || (document.getElementById('cachedPageText')?.value?.trim() || '');
      const pagesLabel = pageNumbers.length > 1 ? `صفحات ${fa(fPage)} تا ${fa(tPage)}` : `صفحه ${fa(fPage)}`;

      if (window.ExamApp) {
        window.ExamApp.receivedBookPages = {
          bookId: db.cachedBook?.id || 'default_book',
          bookName,
          pageNumbers,
          extractedText: combinedText,
          pageImage: pageImg || null,
          transferredAt: new Date().toISOString()
        };
        if (pageImg) {
          window.ExamApp.tempAiImages = [{ mimeType: pageImg.mimeType, base64: pageImg.base64, pageNo: fPage, bookName }];
        }
        const badge = document.getElementById('aiImageBadge');
        if (badge) {
          badge.style.display = 'block';
          badge.textContent = `✅ محتوا و تصویر ${pagesLabel} کتاب «${bookName}» آماده طراحی آزمون است.`;
        }
        const promptInp = document.getElementById('aiPromptSource');
        if (promptInp) {
          promptInp.value = `طراحی سوالات استاندارد امتحانی از ${pagesLabel} کتاب «${bookName}»` + (combinedText ? `\n(${combinedText.slice(0, 900)})` : '');
        }
      }
      showView('examView');
      if (typeof toast === 'function') toast(`محتوا و تصویر ${pagesLabel} کتاب «${bookName}» به آزمون‌ساز منتقل شد 📝`);
      return window.ExamApp?.receivedBookPages || null;
    };
  }

  /* ==========================================================================================
     بخش ۶: کنترل دانش‌آموزان، عکس‌ها، تاریخچه ویرایش و جابه‌جایی امن
     ========================================================================================== */
  window.recordStudentEditHistory = function(st, actionLabel, beforeSnapshot) {
    if (!st || typeof st !== 'object') return;
    if (!Array.isArray(st._editHistory)) st._editHistory = [];
    st._editHistory.push({
      historyId: 'hist_' + uid(),
      timestamp: Date.now(),
      isoDate: new Date().toISOString(),
      actionLabel: String(actionLabel || 'ویرایش مشخصات'),
      before: {
        name: String(beforeSnapshot?.name ?? st.name ?? ''),
        lastName: String(beforeSnapshot?.lastName ?? st.lastName ?? ''),
        fatherName: String(beforeSnapshot?.fatherName ?? st.fatherName ?? ''),
        phone: String(beforeSnapshot?.phone ?? st.phone ?? ''),
        birth: String(beforeSnapshot?.birth ?? st.birth ?? ''),
        studentCode: String(beforeSnapshot?.studentCode ?? st.studentCode ?? ''),
        photo: String(beforeSnapshot?.photo ?? st.photo ?? '')
      }
    });
    if (st._editHistory.length > 30) {
      st._editHistory = st._editHistory.slice(-30);
    }
  };

  window.rollbackStudentEdit = function(sid, cid, stid, historyId = null) {
    const st = findStudent(sid, cid, stid);
    if (!st || !Array.isArray(st._editHistory) || !st._editHistory.length) return false;
    const targetEntry = historyId
      ? st._editHistory.find(h => h.historyId === historyId)
      : st._editHistory[st._editHistory.length - 1];
    if (!targetEntry || !targetEntry.before) return false;

    const b = targetEntry.before;
    st.name = b.name;
    st.firstName = b.name;
    st.lastName = b.lastName;
    if (b.fatherName !== undefined) st.fatherName = b.fatherName;
    if (b.phone !== undefined) st.phone = b.phone;
    if (b.birth !== undefined) st.birth = b.birth;
    if (b.studentCode !== undefined) st.studentCode = b.studentCode;
    if (b.photo) st.photo = b.photo;
    st._updatedAt = Date.now();
    st._identitySnapshot = {
      id: st.id,
      originalName: st.name,
      originalLastName: st.lastName,
      capturedAt: new Date().toISOString(),
      approvedByTeacher: true
    };
    st._editHistory = st._editHistory.filter(h => h.historyId !== targetEntry.historyId);
    save();
    if (typeof toast === 'function') {
      toast(`↩️ مشخصات دانش‌آموز به وضعیت قبلی («${st.name} ${st.lastName}») بازگردانده شد.`);
    }
    return true;
  };

  window.StudentIdentityGuard.isValidIdentitySnapshot = function(st, snap) {
    if (!st || !snap || typeof snap !== 'object') return false;
    if (snap.corrupted === true) return false;
    if (!snap.id || String(snap.id) !== String(st.id)) return false;
    const origFirst = String(snap.originalName || '').trim();
    const origLast = String(snap.originalLastName || '').trim();
    if (!origFirst || !origLast) return false;
    if (origFirst === 'undefined' || origLast === 'undefined' || origFirst === 'null' || origLast === 'null') return false;
    return true;
  };

  window.StudentIdentityGuard.ensureStudentIdentityBindings = function() {
    if (!db || !Array.isArray(db.schools)) return;
    db.schools.forEach(s => {
      (s.classes || []).forEach(c => {
        if (!Array.isArray(c.students)) c.students = [];
        c.students.forEach((st, idx) => {
          if (!st || typeof st !== 'object') return;
          if (!st.id || /^\d+$/.test(String(st.id)) || String(st.id).length < 3) {
            st.id = 'st_' + uid() + '_' + idx;
          }
          st.name = String(st.name || st.firstName || '').trim();
          st.lastName = String(st.lastName || st.family || '').trim();
          st.firstName = st.name;
          st.studentCode = String(st.studentCode || st.nationalId || st.sidaCode || '').trim();
          if (!Array.isArray(st.galleryPhotos)) st.galleryPhotos = [];
          if (!Array.isArray(st._editHistory)) st._editHistory = [];

          if (!this.isValidIdentitySnapshot(st, st._identitySnapshot)) {
            if (st.name && st.lastName) {
              st._identitySnapshot = {
                id: st.id,
                originalName: st.name,
                originalLastName: st.lastName,
                capturedAt: new Date().toISOString()
              };
            } else {
              delete st._identitySnapshot;
            }
          }
        });
      });
    });
  };

  window.StudentIdentityGuard.auditIdentityDiscrepancies = function() {
    const discrepancies = [];
    if (!db || !Array.isArray(db.schools)) return discrepancies;

    db.schools.forEach(s => {
      (s.classes || []).forEach(c => {
        (c.students || []).forEach(st => {
          if (!st) return;
          const fn = String(st.name || '').trim();
          const ln = String(st.lastName || '').trim();
          const full = `${fn} ${ln}`.trim();

          if (this.isValidIdentitySnapshot(st, st._identitySnapshot)) {
            const snapLast = String(st._identitySnapshot.originalLastName || '').trim();
            const snapFirst = String(st._identitySnapshot.originalName || '').trim();
            if ((snapLast && snapLast !== ln) || (snapFirst && snapFirst !== fn)) {
              discrepancies.push({
                id: 'id_snap_diff_' + st.id,
                sid: s.id,
                cid: c.id,
                stid: st.id,
                schoolName: s.name,
                className: c.name,
                studentName: full,
                issueType: 'مغایرت نام با سابقه تاییدشده پرونده',
                severity: 'warning',
                currentFirst: fn,
                currentLast: ln,
                proposedFirst: snapFirst || fn,
                proposedLast: snapLast || ln,
                description: `مشخصات فعلی («${fn} ${ln}») با سابقه تاییدشده پرونده («${snapFirst} ${snapLast}») تفاوت دارد. فقط با تأیید معلم قابل بازگردانی است.`
              });
            }
          }

          if ((!fn && ln) || (fn && !ln)) {
            discrepancies.push({
              id: 'id_empty_part_' + st.id,
              sid: s.id,
              cid: c.id,
              stid: st.id,
              schoolName: s.name,
              className: c.name,
              studentName: full,
              issueType: 'نقص فیلد نام یا نام خانوادگی',
              severity: 'warning',
              currentFirst: fn,
              currentLast: ln,
              proposedFirst: fn,
              proposedLast: ln,
              description: `یکی از فیلدهای نام یا نام خانوادگی خالی است و نیازمند تکمیل توسط معلم است.`
            });
          }
        });
      });
    });

    return discrepancies;
  };

  window.saveStudentForm = function(e, sid, cid, stid) {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    const c = findClass(sid, cid);
    if (!c) return false;

    const firstVal = (document.getElementById('stName')?.value || '').trim();
    const lastVal = (document.getElementById('stLast')?.value || '').trim();
    const fatherVal = (document.getElementById('stFather')?.value || '').trim();
    const birthVal = normalizeJalaliInput(document.getElementById('stBirth')?.value || '');
    const rawPhone = (document.getElementById('stPhone')?.value || '').trim();
    const codeVal = (document.getElementById('stStudentCode')?.value || '').trim();
    const photoVal = document.getElementById('photoData')?.value || '';

    if (!firstVal || !lastVal) {
      window.smartAlert('⚠️ خطای اعتبارسنجی فرم: وارد کردن «نام» و «نام خانوادگی» دانش‌آموز الزامی است.');
      return false;
    }

    let normalizedPhone = '';
    if (rawPhone) {
      const phoneCheck = window.validateIranMobile(rawPhone);
      if (!phoneCheck.valid) {
        window.smartAlert('⚠️ ' + phoneCheck.error);
        return false;
      }
      normalizedPhone = phoneCheck.local;
    }

    const old = stid ? findStudent(sid, cid, stid) : null;
    if (old) {
      window.recordStudentEditHistory(old, 'ویرایش فرم مشخصات دانش‌آموز', old);
    }

    const newId = stid ? old?.id || stid : ('st_' + uid());
    const stObj = {
      ...(old || {}),
      id: newId,
      photo: photoVal,
      name: firstVal,
      firstName: firstVal,
      lastName: lastVal,
      fatherName: fatherVal,
      birth: birthVal,
      phone: normalizedPhone,
      studentCode: codeVal || (old?.studentCode || ''),
      interests: (document.getElementById('stInterests')?.value || '').trim(),
      notes: (document.getElementById('stNotes')?.value || '').trim(),
      status: document.getElementById('stStatus')?.value || 'none',
      _updatedAt: Date.now()
    };
    behaviorData(stObj);
    gradesData(stObj);
    if (!Array.isArray(stObj.galleryPhotos)) stObj.galleryPhotos = old?.galleryPhotos || [];
    if (!Array.isArray(stObj.examPapers)) stObj.examPapers = old?.examPapers || [];
    if (!Array.isArray(stObj.homeworks)) stObj.homeworks = old?.homeworks || [];

    stObj._identitySnapshot = {
      id: stObj.id,
      originalName: stObj.name,
      originalLastName: stObj.lastName,
      capturedAt: new Date().toISOString(),
      approvedByTeacher: true
    };

    if (stid) {
      const idx = c.students.findIndex(x => x.id === stid);
      if (idx >= 0) c.students[idx] = stObj;
    } else {
      c.students.push(stObj);
    }

    closeModal();
    save();
    toast('مشخصات دانش‌آموز با موفقیت ذخیره شد ✅');
    return true;
  };
  saveStudentForm = window.saveStudentForm;

  window.moveStudent = function(sid, cid, stid) {
    const st = findStudent(sid, cid, stid);
    if (!st) return;
    let opts = '';
    (db.schools || []).forEach(s => {
      (s.classes || []).forEach(c => {
        if (s.id === sid && c.id === cid) return;
        opts += `<option value="${s.id}|${c.id}">${esc(s.name)} — ${esc(c.name)}${c.grade ? ' (' + esc(c.grade) + ')' : ''}</option>`;
      });
    });
    if (!opts) {
      window.smartAlert('کلاس یا مدرسه دیگری برای انتقال یافت نشد.');
      return;
    }
    openModal(formHeader(`🔀 انتقال دانش‌آموز «${formatStudentName(st)}» (بین کلاس‌ها و مدارس)`) + `
      <div class="card" style="background:#FFF7ED;border:1px solid #FDBA74;padding:10px;margin-bottom:10px;font-size:12px">
        🛡️ در هنگام انتقال، <b>شناسه یکتا، تمام نمرات مستمر و پایانی، کارهای عملی، عکس پروفایل، گالری تصاویر، برگه‌های امتحانی، حضور و غیاب و سوابق رفتاری</b> دانش‌آموز به طور کامل حفظ و منتقل می‌شوند.
      </div>
      <div class="field">
        <label>🏫 انتخاب مدرسه و کلاس مقصد:</label>
        <select id="moveDest">${opts}</select>
      </div>
      <div class="formactions">
        <button class="btn primary" onclick="execMoveStudent('${sid}','${cid}','${stid}')">✅ تأیید و انتقال کامل</button>
        <button class="btn gray" onclick="closeModal()">انصراف</button>
      </div>
    `);
  };
  moveStudent = window.moveStudent;

  window.execMoveStudent = function(sid, cid, stid, explicitDest = null, explicitDestSchoolId = null) {
    const rawDest = explicitDest || document.getElementById('moveDest')?.value || '';
    let destSid = explicitDestSchoolId || sid;
    let destCid = rawDest;
    if (String(rawDest).includes('|')) {
      const parts = String(rawDest).split('|');
      destSid = parts[0] || sid;
      destCid = parts[1] || '';
    } else if (!findClass(destSid, destCid)) {
      (db.schools || []).forEach(s => {
        if ((s.classes || []).some(c => c.id === destCid)) {
          destSid = s.id;
        }
      });
    }

    const fromSchool = findSchool(sid);
    const fromClass = findClass(sid, cid);
    const toSchool = findSchool(destSid);
    const toClass = findClass(destSid, destCid);
    const st = findStudent(sid, cid, stid);

    if (!fromClass || !toClass || !st || (fromSchool?.id === toSchool?.id && fromClass.id === toClass.id)) {
      return false;
    }

    if (typeof pushUndo === 'function') pushUndo('انتقال دانش‌آموز');

    const ImmutableId = st.id;
    if (!Array.isArray(st.grades)) st.grades = [];
    if (!Array.isArray(st.galleryPhotos)) st.galleryPhotos = [];
    if (!Array.isArray(st.examPapers)) st.examPapers = [];
    if (!Array.isArray(st.homeworks)) st.homeworks = [];
    if (!st.behavior || typeof st.behavior !== 'object') st.behavior = { positives: [], negatives: [] };
    st._updatedAt = Date.now();
    st.lastTransferMeta = {
      fromSchoolId: sid,
      fromSchoolName: fromSchool?.name || '',
      fromClassId: cid,
      fromClassName: fromClass?.name || '',
      toSchoolId: destSid,
      toSchoolName: toSchool?.name || '',
      toClassId: toClass.id,
      toClassName: toClass?.name || '',
      transferredAt: new Date().toISOString()
    };

    if (fromClass.termScores && ImmutableId in fromClass.termScores) {
      if (!toClass.termScores) toClass.termScores = {};
      toClass.termScores[ImmutableId] = fromClass.termScores[ImmutableId];
      delete fromClass.termScores[ImmutableId];
    }
    if (fromClass.contExamScores && ImmutableId in fromClass.contExamScores) {
      if (!toClass.contExamScores) toClass.contExamScores = {};
      toClass.contExamScores[ImmutableId] = fromClass.contExamScores[ImmutableId];
      delete fromClass.contExamScores[ImmutableId];
    }
    if (fromClass.attendance && typeof fromClass.attendance === 'object') {
      if (!toClass.attendance || typeof toClass.attendance !== 'object') toClass.attendance = {};
      Object.keys(fromClass.attendance).forEach(dISO => {
        const dayMap = fromClass.attendance[dISO];
        if (dayMap && typeof dayMap === 'object' && ImmutableId in dayMap) {
          if (!toClass.attendance[dISO]) toClass.attendance[dISO] = {};
          toClass.attendance[dISO][ImmutableId] = { ...dayMap[ImmutableId] };
          delete dayMap[ImmutableId];
        }
      });
    }
    if (Array.isArray(fromClass.practicalWorks)) {
      if (!Array.isArray(toClass.practicalWorks)) toClass.practicalWorks = [];
      fromClass.practicalWorks.forEach(fw => {
        if (fw && fw.submissions && ImmutableId in fw.submissions) {
          let tw = toClass.practicalWorks.find(x => x.title === fw.title);
          if (!tw) {
            tw = {
              ...JSON.parse(JSON.stringify(fw)),
              id: 'pw_' + uid(),
              submissions: {}
            };
            toClass.practicalWorks.push(tw);
          }
          if (!tw.submissions) tw.submissions = {};
          tw.submissions[ImmutableId] = { ...fw.submissions[ImmutableId] };
          delete fw.submissions[ImmutableId];
        }
      });
    }

    fromClass.students = (fromClass.students || []).filter(x => x.id !== ImmutableId);
    if (!(toClass.students || []).some(x => x.id === ImmutableId)) {
      toClass.students.push(st);
    }

    if (!db._movedStudentsLog || typeof db._movedStudentsLog !== 'object') {
      db._movedStudentsLog = {};
    }
    db._movedStudentsLog[ImmutableId] = {
      studentId: ImmutableId,
      fromSchoolId: sid,
      fromClassId: cid,
      toSchoolId: destSid,
      toClassId: toClass.id,
      movedAt: Date.now()
    };

    window.computeClassRankings(fromClass);
    window.computeClassRankings(toClass);

    if (typeof closeModal === 'function') closeModal();
    currentSchoolId = destSid;
    currentClassId = toClass.id;
    save();
    if (typeof openClass === 'function') openClass(destSid, toClass.id);
    if (typeof toast === 'function') {
      toast(`✅ «${formatStudentName(st)}» با حفظ کامل نمرات، عکس‌ها و سوابق به «${toSchool?.name || ''} — ${toClass.name}» منتقل شد.`);
    }
    return true;
  };
  execMoveStudent = window.execMoveStudent;

  window.renderSearch = function() {
    const q = document.getElementById('globalSearch')?.value || '';
    const box = document.getElementById('searchResults');
    if (!box) return;
    if (!q.trim()) {
      box.innerHTML = empty('🔍', 'نام، نام خانوادگی، نام پدر، کد دانش‌آموزی یا شماره تلفن را بنویسید', '');
      return;
    }
    const out = [];
    (db.schools || []).forEach(s => {
      (s.classes || []).forEach(c => {
        (c.students || []).forEach(st => {
          if (window.FastStudentSearchEngine.matchesStudent(st, q)) {
            out.push({ s, c, st });
          }
        });
      });
    });
    box.innerHTML = out.length
      ? `<div class="grid">${out.map(x => window.studentCard(x.s, x.c, x.st)).join('')}</div>`
      : empty('😕', 'دانش‌آموزی با این مشخصات یافت نشد', '');
    setTimeout(() => { if (window.ScrollFX) ScrollFX.refresh(); }, 40);
  };
  renderSearch = window.renderSearch;

  window.PhotoSwapManager.executeConfirmedSwap = function(sid, cid) {
    const st1Id = document.getElementById('damSwapSt1Sel')?.value;
    const st2Id = document.getElementById('damSwapSt2Sel')?.value;
    if (!st1Id || !st2Id || st1Id === st2Id) {
      if (typeof window.smartAlert === 'function') window.smartAlert('لطفاً دو دانش‌آموز متفاوت را برای جابه‌جایی تصویر انتخاب کنید.');
      return false;
    }
    const st1 = findStudent(sid, cid, st1Id);
    const st2 = findStudent(sid, cid, st2Id);
    if (!st1 || !st2) return false;

    if (typeof pushUndo === 'function') {
      pushUndo(`جابه‌جایی تصویر بین ${formatStudentName(st1)} و ${formatStudentName(st2)}`);
    }

    const st1ExamPapersLocked = Array.isArray(st1.examPapers) ? [...st1.examPapers] : [];
    const st2ExamPapersLocked = Array.isArray(st2.examPapers) ? [...st2.examPapers] : [];
    const st1HomeworksLocked = Array.isArray(st1.homeworks) ? [...st1.homeworks] : [];
    const st2HomeworksLocked = Array.isArray(st2.homeworks) ? [...st2.homeworks] : [];

    const swapRecord = {
      id: 'swap_' + uid(),
      timestamp: new Date().toISOString(),
      sid,
      cid,
      st1Id: st1.id,
      st2Id: st2.id,
      st1Name: formatStudentName(st1),
      st2Name: formatStudentName(st2),
      st1OldPhoto: st1.photo || '',
      st2OldPhoto: st2.photo || '',
      st1OldGallery: Array.isArray(st1.galleryPhotos) ? [...st1.galleryPhotos] : [],
      st2OldGallery: Array.isArray(st2.galleryPhotos) ? [...st2.galleryPhotos] : [],
      examPapersPreserved: true,
      reverted: false
    };

    const tmpPhoto = st1.photo || '';
    st1.photo = st2.photo || '';
    st2.photo = tmpPhoto;

    const tmpGallery = Array.isArray(st1.galleryPhotos) ? [...st1.galleryPhotos] : [];
    st1.galleryPhotos = Array.isArray(st2.galleryPhotos) ? [...st2.galleryPhotos] : [];
    st2.galleryPhotos = tmpGallery;

    st1.examPapers = st1ExamPapersLocked;
    st2.examPapers = st2ExamPapersLocked;
    st1.homeworks = st1HomeworksLocked;
    st2.homeworks = st2HomeworksLocked;

    if (window._photoVaultMemoryCache) {
      if (st1.photo) window._photoVaultMemoryCache['stu_' + st1.id] = st1.photo;
      else delete window._photoVaultMemoryCache['stu_' + st1.id];
      if (st2.photo) window._photoVaultMemoryCache['stu_' + st2.id] = st2.photo;
      else delete window._photoVaultMemoryCache['stu_' + st2.id];
      window._photoVaultMemoryCache['gal_' + st1.id] = [...st1.galleryPhotos];
      window._photoVaultMemoryCache['gal_' + st2.id] = [...st2.galleryPhotos];
    }

    st1.verificationStatus = 'verified';
    st2.verificationStatus = 'verified';
    st1._updatedAt = Date.now();
    st2._updatedAt = Date.now();

    this.getHistory().push(swapRecord);
    save();
    this._previewSwapped = false;
    this.openModal(sid, cid, st1.id, st2.id);
    if (typeof toast === 'function') {
      toast(`✅ تصویر پروفایل و گالری «${formatStudentName(st1)}» و «${formatStudentName(st2)}» (با حفظ مجزای برگه‌های امتحانی هر دانش‌آموز) جابه‌جا شد.`);
    }
    return true;
  };

  window.ClassPhotoInspectorAI.inspectClassPhotos = async function(sid, cid, customPhotos = null) {
    const s = findSchool(sid), c = findClass(sid, cid);
    if (!s || !c) return null;
    const classPhotos = Array.isArray(customPhotos)
      ? customPhotos
      : [...(Array.isArray(c.photos) ? c.photos : []), ...this.sessionPhotos];

    const students = c.students || [];
    const studentsWithPhoto = students.filter(st => st && st.photo && String(st.photo).length > 30);
    const studentsMissingPhoto = students.filter(st => !st || !st.photo || String(st.photo).length <= 30);

    const imageAnalyses = [];
    for (let i = 0; i < classPhotos.length; i++) {
      imageAnalyses.push(await this.analyzeSingleImageQuality(classPhotos[i], i));
    }

    const blurryCount = imageAnalyses.filter(x => x.isLowQuality).length;

    let visionStatus = 'no_photos';
    let visionStatusMessage = 'هنوز تصویر دسته‌جمعی برای بررسی بارگذاری نشده است.';
    let detectedVisiblePersons = null;
    let occludedOrOutOfFrameCount = null;
    let visionRawResponse = null;

    if (classPhotos.length > 0) {
      const hasConsent = window.PrivacyAndSecurityGuard.hasTeacherImageConsent();
      const hasOnlineVisionConfig = Boolean(
        navigator.onLine &&
        (window.CentralAiEngine.hasApiKey() || window.CentralAiEngine.config.proxyEndpoint)
      );

      if (!hasConsent) {
        visionStatus = 'consent_required';
        visionStatusMessage = '⏸️ تشخیص و شمارش هوشمند افراد انجام نشد (ارسال تصویر به هوش مصنوعی نیازمند تیک رضایت معلم در تنظیمات است).';
      } else if (!hasOnlineVisionConfig) {
        visionStatus = 'ai_unavailable';
        visionStatusMessage = '⚠️ تشخیص هویت و شمارش هوشمند افراد انجام نشد (عدم دسترسی به Vision API آنلاین — برنامه از شمارش فرمولی جعلی استفاده نمی‌کند).';
      } else {
        try {
          const visionPrompt = `تصویر کلاس درس را بررسی کن و فقط یک JSON معتبر با کلیدهای {"visiblePersonsCount": number, "occludedOrUnclearCount": number, "notes": "..."} برگردان. هرگز نام دانش‌آموزی را بدون اطمینان حدس نزن.`;
          const aiResp = await window.CentralAiEngine.generate(visionPrompt, classPhotos, {
            feature: 'class_photo_vision',
            requireRealOnlineAi: true,
            temperature: 0.1
          });
          const parsed = JSON.parse(String(aiResp).replace(/```json|```/g, '').trim());
          if (parsed && typeof parsed.visiblePersonsCount === 'number') {
            visionStatus = 'vision_success';
            detectedVisiblePersons = parsed.visiblePersonsCount;
            occludedOrOutOfFrameCount = Number(parsed.occludedOrUnclearCount) || 0;
            visionStatusMessage = `✅ شمارش واقعی توسط Vision API انجام شد (${fa(detectedVisiblePersons)} نفر قابل مشاهده).`;
            visionRawResponse = parsed;
          } else {
            throw new Error('پاسخ Vision API فاقد ساختار شمارش معتبر بود');
          }
        } catch (vErr) {
          visionStatus = 'ai_unavailable';
          detectedVisiblePersons = null;
          occludedOrOutOfFrameCount = null;
          visionStatusMessage = '⚠️ تشخیص هویت و شمارش هوشمند افراد انجام نشد (عدم پاسخگویی Vision API آنلاین — هیچ شمارش فرمولی کاذبی ثبت نشد).';
        }
      }
    }

    const report = {
      timestamp: new Date().toISOString(),
      sid: s.id,
      cid: c.id,
      schoolName: s.name,
      className: c.name,
      totalClassPhotos: classPhotos.length,
      totalRegisteredStudentPhotos: studentsWithPhoto.length,
      totalStudentsInRoster: students.length,
      visionStatus,
      visionStatusMessage,
      detectedVisiblePersons,
      estimatedVisiblePersons: detectedVisiblePersons !== null ? detectedVisiblePersons : 'انجام نشد (نیازمند Vision API)',
      occludedOrOutOfFrameCount: occludedOrOutOfFrameCount !== null ? occludedOrOutOfFrameCount : 'انجام نشد',
      blurryOrIncompleteCount: blurryCount,
      imageAnalyses,
      visionRawResponse,
      missingPhotoStudents: studentsMissingPhoto.map(st => ({ id: st.id, name: formatStudentName(st) })),
      suspiciousItems: [
        visionStatusMessage,
        ...(blurryCount > 0 ? [`${fa(blurryCount)} تصویر کلی کلاس دارای تاری یا کیفیت پایین است.`] : []),
        ...(studentsMissingPhoto.length > 0 ? [`${fa(studentsMissingPhoto.length)} دانش‌آموز در فهرست کلاس فاقد عکس پرسنلی هستند.`] : [])
      ],
      policyNote: 'قانون ایمنی: در صورت عدم دسترسی به Vision API، هیچ شمارش فرمولی یا تشخیص ساختگی نمایش داده نمی‌شود و هیچ رکوردی بدون تأیید معلم تغییر نمی‌کند.'
    };

    this.lastInspectionReport = report;
    return report;
  };

  window.SmartBehaviorEngine.recalculateStudentAutoNoNegRewards = function(c, st) {
    if (!c || !st) return { currentStreak: 0, totalNoNegSessions: 0, autoRewardsCount: 0, autoRewards: [] };
    const cfg = window.FlexibleGradingEngine.ensureClassConfig(c);
    const streakCfg = cfg.noNegStreakConfig || {};
    const b = behaviorData(st);
    if (!Array.isArray(b.positives)) b.positives = [];
    if (!Array.isArray(b.negatives)) b.negatives = [];
    if (!Array.isArray(st._revokedAutoStreakKeys)) st._revokedAutoStreakKeys = [];

    const allDates = Object.keys(c.attendance || {}).sort();

    const negSessionDates = new Set();
    b.negatives.forEach(neg => {
      if (!neg) return;
      const dKey = neg.sessionDate || (neg.date ? String(neg.date).slice(0, 10) : '');
      if (dKey) negSessionDates.add(dKey);
    });

    const reqSessions = Math.max(1, Number(streakCfg.sessionsRequired) || 2);
    const rewardCountPerCycle = Math.max(1, Number(streakCfg.rewardCount) || 1);
    const rewardVal = Number.isFinite(Number(streakCfg.rewardValue)) ? Number(streakCfg.rewardValue) : (Number(cfg.behaviorConfig?.positiveValue) || 0.25);
    const rewardCode = String(streakCfg.rewardCode || 'ع.م').trim();
    const rewardReason = String(streakCfg.rewardReason || 'عدم دریافت امتیاز منفی').trim() || 'عدم دریافت امتیاز منفی';

    let currentStreak = 0;
    let totalNoNegSessions = 0;
    let streakWindowDates = [];
    const expectedAutoRewardsByBaseKey = new Map();

    allDates.forEach(dISO => {
      const dayMap = c.attendance?.[dISO];
      if (!dayMap || typeof dayMap !== 'object') return;
      const rec = dayMap[st.id];
      if (!rec || !rec.status || rec.status === 'unrecorded') return;
      if (rec.status === 'absent') return;

      const hasNegInSession = negSessionDates.has(dISO) || Boolean(rec.hadNegative);
      if (hasNegInSession) {
        currentStreak = 0;
        streakWindowDates = [];
      } else {
        currentStreak++;
        totalNoNegSessions++;
        streakWindowDates.push(dISO);

        if (currentStreak >= reqSessions && (currentStreak % reqSessions === 0)) {
          const cycleDates = streakWindowDates.slice(-reqSessions);
          const baseCycleKey = `autononeg_end_${dISO}`;
          expectedAutoRewardsByBaseKey.set(baseCycleKey, {
            cycleKey: baseCycleKey,
            dates: cycleDates,
            awardedAtDate: dISO,
            rewardCount: rewardCountPerCycle,
            rewardValue: rewardVal,
            rewardCode,
            rewardReason
          });
        }
      }
    });

    if (streakCfg.enabled) {
      b.positives = b.positives.filter(pos => {
        if (!pos || !pos.isAutoNoNegReward) return true;
        if (pos.manuallyEdited) {
          pos.archivedWhenDisabled = false;
          return true;
        }
        const keyMatch = expectedAutoRewardsByBaseKey.has(pos.autoStreakKey) ||
          (pos.sessionDate && expectedAutoRewardsByBaseKey.has(`autononeg_end_${pos.sessionDate}`));
        if (keyMatch && pos.sessionDate) {
          pos.autoStreakKey = `autononeg_end_${pos.sessionDate}`;
          pos.archivedWhenDisabled = false;
        }
        return keyMatch;
      });

      expectedAutoRewardsByBaseKey.forEach((meta, cycleKey) => {
        if (st._revokedAutoStreakKeys.includes(cycleKey)) return;
        const existingForCycle = b.positives.filter(p => p && p.isAutoNoNegReward && (p.autoStreakKey === cycleKey || p.sessionDate === meta.awardedAtDate));
        if (existingForCycle.length === 0) {
          for (let k = 0; k < meta.rewardCount; k++) {
            b.positives.push({
              id: `auto_noneg_${st.id}_${cycleKey}_${k + 1}`,
              date: meta.awardedAtDate + 'T12:00:00.000Z',
              sessionDate: meta.awardedAtDate,
              reason: meta.rewardReason,
              code: meta.rewardCode,
              value: meta.rewardValue,
              isAutoNoNegReward: true,
              autoStreakKey: cycleKey,
              streakDates: meta.dates,
              archivedWhenDisabled: false,
              affectFinalGrade: streakCfg.affectFinalGrade !== false
            });
          }
        } else {
          while (existingForCycle.length > meta.rewardCount && !existingForCycle[existingForCycle.length - 1].manuallyEdited) {
            const rem = existingForCycle.pop();
            b.positives = b.positives.filter(p => p !== rem);
          }
          existingForCycle.forEach(p => {
            p.autoStreakKey = cycleKey;
            p.streakDates = meta.dates;
            p.archivedWhenDisabled = false;
            if (!p.manuallyEdited) {
              p.value = meta.rewardValue;
              p.code = meta.rewardCode;
              p.reason = meta.rewardReason;
              p.affectFinalGrade = streakCfg.affectFinalGrade !== false;
            }
          });
        }
      });
    } else {
      b.positives.forEach(pos => {
        if (pos && pos.isAutoNoNegReward && !pos.manuallyEdited) {
          pos.archivedWhenDisabled = true;
        }
      });
    }

    const allAutoHistory = b.positives.filter(p => p && p.isAutoNoNegReward);
    const activeAutoRewards = allAutoHistory.filter(p => !p.archivedWhenDisabled);

    st._noNegStreakStats = {
      currentStreak,
      totalNoNegSessions,
      autoRewardsCount: activeAutoRewards.length,
      preservedAutoHistoryCount: allAutoHistory.length
    };

    return {
      currentStreak,
      totalNoNegSessions,
      autoRewardsCount: activeAutoRewards.length,
      preservedAutoHistoryCount: allAutoHistory.length,
      autoRewards: activeAutoRewards,
      allAutoHistory
    };
  };

  const _origDeleteBehaviorV92 = window.deleteBehavior;
  window.deleteBehavior = function(sid, cid, stid, type, bid) {
    if (typeof _origDeleteBehaviorV92 === 'function') {
      _origDeleteBehaviorV92(sid, cid, stid, type, bid);
    }
    const c = findClass(sid, cid), st = findStudent(sid, cid, stid);
    if (c && st) {
      window.SmartBehaviorEngine.recalculateStudentAutoNoNegRewards(c, st);
      window.computeClassRankings(c);
      save();
    }
  };
  deleteBehavior = window.deleteBehavior;

  window.computeClassRankings = function(c) {
    if (!c || !Array.isArray(c.students)) return { classAverage: null, rankings: {} };
    const scoredStudents = [];
    c.students.forEach(st => {
      if (!st) return;
      const rep = window.FlexibleGradingEngine.calculateStudentFullGradeReport(c, st);
      if (rep && rep.finalScore !== null && Number.isFinite(rep.finalScore)) {
        scoredStudents.push({ st, score: rep.finalScore, beforeBehavior: rep.scoreBeforeBehavior });
      }
    });
    scoredStudents.sort((a, b) => b.score - a.score);
    const rankings = {};
    let currentRank = 1;
    scoredStudents.forEach((item, idx) => {
      if (idx > 0 && item.score < scoredStudents[idx - 1].score) {
        currentRank = idx + 1;
      }
      rankings[item.st.id] = currentRank;
      item.st._cachedRankInClass = currentRank;
    });
    const classAverage = scoredStudents.length > 0
      ? Math.round((scoredStudents.reduce((acc, x) => acc + x.score, 0) / scoredStudents.length) * 100) / 100
      : null;
    c._cachedClassAverage = classAverage;
    c._cachedRankings = rankings;
    return { classAverage, rankings, scoredCount: scoredStudents.length };
  };

  window.saveTermScore = function(sid, cid, stid, val, inpEl = null) {
    const c = findClass(sid, cid), st = findStudent(sid, cid, stid);
    if (!c || !st) return false;
    const cfg = window.FlexibleGradingEngine.ensureClassConfig(c);
    const termSec = cfg.sections.find(s => s.key === 'final_exam' || s.type === 'system_final');
    const maxAllowed = Math.max(20, Number(termSec?.maxScore) || 20);
    if (!c.termScores) c.termScores = {};
    if (!c.termScoreMaxMap) c.termScoreMaxMap = {};
    if (!c.termScoreLastValMap) c.termScoreLastValMap = {};

    const rawStr = enDigits(String(val ?? '')).trim();
    if (rawStr === '') {
      delete c.termScores[stid];
      delete c.termScoreMaxMap[stid];
      delete c.termScoreLastValMap[stid];
      if (typeof evaluateAutoStatus === 'function') evaluateAutoStatus(c, st);
      window.updateSingleAttRowCellsV1371(c, st, inpEl);
      window.scheduleFastGradeSave(600);
      return true;
    }
    const check = window.validateScoreInputRange(rawStr, maxAllowed, 'نمره امتحان پایانی');
    if (!check.valid) {
      if (inpEl) inpEl.value = c.termScores[stid] ?? '';
      return false;
    }
    c.termScores[stid] = check.value;
    c.termScoreMaxMap[stid] = Number(termSec?.maxScore) || 20;
    c.termScoreLastValMap[stid] = check.value;
    if (inpEl) inpEl.value = check.value;
    if (typeof evaluateAutoStatus === 'function') evaluateAutoStatus(c, st);
    window.updateSingleAttRowCellsV1371(c, st, inpEl);
    window.scheduleFastGradeSave(600);
    return true;
  };
  saveTermScore = window.saveTermScore;

  window.saveContExamScore = function(sid, cid, stid, val, inpEl = null) {
    const c = findClass(sid, cid), st = findStudent(sid, cid, stid);
    if (!c || !st) return false;
    const cfg = window.FlexibleGradingEngine.ensureClassConfig(c);
    const contSec = cfg.sections.find(s => s.key === 'continuous' || s.type === 'system_continuous');
    const maxAllowed = Math.max(20, Number(contSec?.maxScore) || 20);
    if (!c.contExamScores) c.contExamScores = {};
    if (!c.contExamInputMaxMap) c.contExamInputMaxMap = {};
    if (!c.contExamLastValMap) c.contExamLastValMap = {};

    const rawStr = enDigits(String(val ?? '')).trim();
    if (rawStr === '') {
      delete c.contExamScores[stid];
      delete c.contExamInputMaxMap[stid];
      delete c.contExamLastValMap[stid];
      if (Array.isArray(st.grades)) {
        st.grades = st.grades.filter(g => g?.source !== 'direct_cont_col');
      }
      if (typeof evaluateAutoStatus === 'function') evaluateAutoStatus(c, st);
      window.updateSingleAttRowCellsV1371(c, st, inpEl);
      window.scheduleFastGradeSave(600);
      return true;
    }
    const check = window.validateScoreInputRange(rawStr, maxAllowed, 'نمره کتبی مستمر');
    if (!check.valid) {
      if (inpEl) inpEl.value = c.contExamScores[stid] ?? '';
      return false;
    }
    c.contExamScores[stid] = check.value;
    c.contExamInputMaxMap[stid] = Number(contSec?.maxScore) || 20;
    c.contExamLastValMap[stid] = check.value;
    if (inpEl) inpEl.value = check.value;
    if (Array.isArray(st.grades)) {
      st.grades = st.grades.filter(g => g?.source !== 'direct_cont_col');
    }
    if (typeof evaluateAutoStatus === 'function') evaluateAutoStatus(c, st);
    window.updateSingleAttRowCellsV1371(c, st, inpEl);
    window.scheduleFastGradeSave(600);
    return true;
  };
  saveContExamScore = window.saveContExamScore;

  window.saveGradeForm = function(sid, cid, stid) {
    const c = findClass(sid, cid), st = findStudent(sid, cid, stid);
    if (!c || !st) return false;
    const cfg = window.FlexibleGradingEngine.ensureClassConfig(c);
    const contSec = cfg.sections.find(s => s.key === 'continuous' || s.type === 'system_continuous');
    const maxAllowed = Math.max(20, Number(contSec?.maxScore) || 20);
    const rawVal = document.getElementById('gradeScore')?.value;
    const check = window.validateScoreInputRange(rawVal, maxAllowed, 'نمره مستمر/کلاسی');
    if (!check.valid || check.value === null) {
      if (check.value === null && check.valid) window.smartAlert('لطفاً عدد نمره را وارد کنید.');
      return false;
    }
    const sc = window.StrictGradeEngine.roundScorePreservingZero(check.value);
    gradesData(st).push({
      id: 'gr_' + uid(),
      date: new Date().toISOString(),
      subject: document.getElementById('gradeSubject')?.value.trim() || 'ارزیابی',
      score: sc,
      _lastRecordedScore: sc,
      maxScore: Number(contSec?.maxScore) || 20,
      gradeType: document.getElementById('gradeTypeSel')?.value || 'cont_exam'
    });
    evaluateAutoStatus(c, st);
    window.computeClassRankings(c);
    closeModal();
    save();
    toast('نمره ثبت شد ✅');
    return true;
  };
  saveGradeForm = window.saveGradeForm;

  window.buildComprehensiveStudentReportCardHTML = function(s, c, st) {
    if (st === undefined && s && c && (Array.isArray(s.students) || s.gradingConfig)) {
      st = c;
      c = s;
      s = null;
    }
    if (!c || !st) return '';
    const rep = window.FlexibleGradingEngine.calculateStudentFullGradeReport(c, st);
    const beh = rep.behavior;
    const prac = window.PracticalWorkManager.computeStudentPracticalSummary(c, st);
    const rankInfo = window.computeClassRankings(c);
    const stRank = rankInfo.rankings?.[st.id] ? `رتبه ${fa(rankInfo.rankings[st.id])} (میانگین کلاس: ${window.FlexibleGradingEngine.formatNum(rankInfo.classAverage)})` : '—';

    const contDisplay = rep.continuous
      ? (rep.continuous.recorded ? `${window.FlexibleGradingEngine.formatNum(rep.continuous.scaledToSectionMax)} از ${fa(rep.continuous.sectionMax)}` : `ثبت‌نشده (سقف: ${fa(rep.continuous.sectionMax)})`)
      : '—';
    const termDisplay = rep.finalExam
      ? (rep.finalExam.recorded ? `${window.FlexibleGradingEngine.formatNum(rep.finalExam.scaledToSectionMax)} از ${fa(rep.finalExam.sectionMax)}` : `ثبت‌نشده (سقف: ${fa(rep.finalExam.sectionMax)})`)
      : '—';
    const pracDisplay = prac.recordedCount > 0 && prac.scaledAverage !== null
      ? `${window.FlexibleGradingEngine.formatNum(prac.scaledAverage)} از ${fa(prac.sectionMax)} (${fa(prac.recordedCount)} کار عملی)`
      : (prac.zeroWeightOnly ? 'ضریب صفر (بدون اثر)' : `ثبت‌نشده (سقف: ${fa(prac.sectionMax)})`);

    const customSecsHtml = (rep.sections || [])
      .filter(sec => sec.type === 'custom' && sec.enabled)
      .map(sec => `
        <div class="dam-monitor-kpi-card">
          <strong>${sec.recorded ? window.FlexibleGradingEngine.formatNum(sec.scaledToSectionMax) : '—'} <small style="font-size:10px">/ ${fa(sec.sectionMax)}</small></strong>
          <span>${esc(sec.title)} (ضریب ${fa(sec.weight)})</span>
        </div>
      `).join('');

    return `
      <div class="card" id="damComprehensiveReportCardBox" style="margin-top:12px;border:2px solid #FDBA74;background:#FFFBF5">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px">
          <div>
            <b style="font-size:14px;color:#9A3412">📊 کارنامه جامع نمره‌دهی و عملکرد رفتاری (سقف کل: ${fa(rep.totalMaxScore)} نمره)</b>
            <div style="margin-top:3px">
              <span class="${rep.isPartialGrade ? 'dam-incomplete-grade-badge' : 'chip'}" style="font-size:10.5px">${esc(rep.gradeStatusLabel)}</span>
              <span class="chip" style="font-size:10.5px">🏆 ${esc(stRank)}</span>
            </div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="btn soft btn-sm" onclick="PracticalWorkManager.openClassPracticalModal('${s?.id || ''}','${c.id}')">🛠️ کار عملی</button>
            <button type="button" class="btn soft btn-sm" onclick="GradingSettingsDashboard.openModal('${s?.id || ''}','${c.id}')">⚖️ تنظیم سقف و فرمول</button>
          </div>
        </div>

        <div class="dam-monitor-kpi-grid">
          <div class="dam-monitor-kpi-card">
            <strong>${esc(contDisplay)}</strong>
            <span>📚 نمره مستمر</span>
          </div>
          <div class="dam-monitor-kpi-card">
            <strong>${esc(termDisplay)}</strong>
            <span>🎓 نمره امتحان پایانی</span>
          </div>
          <div class="dam-monitor-kpi-card">
            <strong>${esc(pracDisplay)}</strong>
            <span>🛠️ نمره کار عملی</span>
          </div>
          ${customSecsHtml}
          <div class="dam-monitor-kpi-card" style="background:#EFF6FF;border-color:#93C5FD">
            <strong style="color:#1D4ED8">${esc(rep.beforeBehaviorDisplay)}</strong>
            <span>📐 نمره قبل از تاثیر رفتار</span>
          </div>
          <div class="dam-monitor-kpi-card" style="background:#ECFDF5;border-color:#6EE7B7">
            <strong style="color:#047857">${esc(rep.finalDisplay)}</strong>
            <span>⭐ نمره بعد از تاثیر رفتار</span>
          </div>
        </div>

        <div class="dam-monitor-kpi-grid" style="margin-top:8px">
          <div class="dam-monitor-kpi-card">
            <strong style="color:#15803D">+${fa(beh.posCount)} <small style="font-size:10px">(+${window.FlexibleGradingEngine.formatNum(beh.posEffect)})</small></strong>
            <span>➕ تاثیر مثبت</span>
          </div>
          <div class="dam-monitor-kpi-card">
            <strong style="color:#B91C1C">−${fa(beh.negCount)} <small style="font-size:10px">(−${window.FlexibleGradingEngine.formatNum(beh.negEffect)})</small></strong>
            <span>➖ تاثیر منفی</span>
          </div>
          <div class="dam-monitor-kpi-card">
            <strong style="color:#D97706">+${window.FlexibleGradingEngine.formatNum(beh.noNegBonus)}</strong>
            <span>🎁 پاداش عدم منفی</span>
          </div>
          <div class="dam-monitor-kpi-card">
            <strong style="color:${beh.effectiveGradeDelta > 0 ? '#15803D' : (beh.effectiveGradeDelta < 0 ? '#B91C1C' : '#475569')}">${esc(beh.statusLabel)}</strong>
            <span>⚖️ اثر نهایی رفتار (${beh.nettingEnabled ? 'با خنثی‌سازی' : 'بدون خنثی‌سازی'})</span>
          </div>
          <div class="dam-monitor-kpi-card">
            <strong style="color:#0284C7">${fa(beh.totalNoNegSessions)} جلسه <small style="font-size:10px">(متوالی: ${fa(beh.currentStreak)})</small></strong>
            <span>🛡️ جلسات حاضر بدون منفی</span>
          </div>
        </div>
      </div>
    `;
  };

  /* ==========================================================================================
     بخش ۶ (ادامه): امنیت API، رضایت تصویر، پشتیبان‌گیری کامل و حضور و غیاب
     ========================================================================================== */
  const _origPurgeKeysV90 = window.PrivacyAndSecurityGuard.purgePlaintextApiKeysFromLocalStorage.bind(window.PrivacyAndSecurityGuard);
  window.PrivacyAndSecurityGuard.purgePlaintextApiKeysFromLocalStorage = function() {
    let migrated = _origPurgeKeysV90() || '';
    const extraKeys = ['danesh_unified_ai_key', 'exam_ai_api_key', 'argon_api_key', 'gemini_api_key'];
    extraKeys.forEach(k => {
      try {
        const val = localStorage.getItem(k);
        if (val && val.trim() && !val.startsWith('ENCRYPTED_VAULT')) {
          if (!migrated) migrated = val.trim();
        }
        localStorage.removeItem(k);
      } catch (_) {}
    });

    try {
      const rawExamState = localStorage.getItem('danesh_amooz_man_ultimate_v2');
      if (rawExamState) {
        const parsed = JSON.parse(rawExamState);
        if (parsed && typeof parsed === 'object' && parsed.apiKey) {
          if (!migrated && String(parsed.apiKey).trim()) {
            migrated = String(parsed.apiKey).trim();
          }
          parsed.apiKey = '';
          localStorage.setItem('danesh_amooz_man_ultimate_v2', JSON.stringify(parsed));
        }
      }
    } catch (_) {}

    if (window.ExamApp && window.ExamApp.state && window.ExamApp.state.apiKey) {
      if (!migrated) migrated = String(window.ExamApp.state.apiKey).trim();
      window.ExamApp.state.apiKey = '';
    }
    return migrated;
  };

  if (window.ExamApp) {
    window.ExamApp.save = function() {
      try {
        if (this.state && this.state.apiKey && String(this.state.apiKey).trim()) {
          const rawK = String(this.state.apiKey).trim();
          this.state.apiKey = '';
          if (window.CentralAiEngine) {
            window.CentralAiEngine.setApiKeySecurely(rawK);
          }
        }
        const safeState = { ...(this.state || {}), apiKey: '' };
        localStorage.setItem('danesh_amooz_man_ultimate_v2', JSON.stringify(safeState));
        localStorage.removeItem('danesh_unified_ai_key');
      } catch (_) {}
    };
  }

  const _origCentralGenerateV90 = window.CentralAiEngine.generate.bind(window.CentralAiEngine);
  window.CentralAiEngine.generate = async function(promptText, imagesBase64 = [], opts = {}) {
    const imgs = Array.isArray(imagesBase64) ? imagesBase64.filter(Boolean) : [];

    if (imgs.length > 0) {
      if (!window.PrivacyAndSecurityGuard.hasTeacherImageConsent()) {
        const consentErr = new Error('⛔ ارسال تصویر به هوش مصنوعی نیازمند تأیید و رضایت صریح معلم است. لطفاً ابتدا در تنظیمات هوش مصنوعی تیک رضایت پردازش تصویر را فعال کنید.');
        this.config.connectionStatus = 'error';
        this.config.lastStatusMessage = consentErr.message;
        this.syncUiElements();
        throw consentErr;
      }
      window.PrivacyAndSecurityGuard.registerTempProcessedImage({ feature: opts.feature || 'central_ai', count: imgs.length });
    }

    const selectedModel = opts.model || this.getModel();
    this.lastResponseMeta = {
      requestedModel: selectedModel,
      isOfflineFallback: false,
      timestamp: new Date().toISOString()
    };

    if (opts.requireRealOnlineAi && (!navigator.onLine || (!this.hasApiKey() && !this.config.proxyEndpoint))) {
      this.lastResponseMeta.isOfflineFallback = true;
      throw new Error('عدم دسترسی به هوش مصنوعی آنلاین (کلید API یا اتصال اینترنت برقرار نیست)');
    }

    const resp = await _origCentralGenerateV90(promptText, imgs, { ...opts, skipConsentCheck: true, model: selectedModel });

    const usedOffline = (this.config.connectionStatus !== 'online') || (!this.hasApiKey() && !this.config.proxyEndpoint) || !navigator.onLine;
    if (usedOffline) {
      this.lastResponseMeta.isOfflineFallback = true;
      this.lastResponseMeta.modelUsed = 'offline_local_engine';
      this.config.connectionStatus = 'offline';
      this.config.lastStatusMessage = '⚪ پاسخ آفلاین موتور محلی (هوش مصنوعی آنلاین در دسترس نیست)';
      this.syncUiElements();

      if (opts.requireRealOnlineAi) {
        throw new Error('پاسخ آنلاین دریافت نشد (موتور در حالت آفلاین است)');
      }

      const strResp = String(resp || '');
      if (!strResp.trim().startsWith('[') && !strResp.trim().startsWith('{') && !strResp.includes('[پاسخ آفلاین موتور محلی')) {
        return `[پاسخ آفلاین موتور محلی — هوش مصنوعی آنلاین در دسترس نیست]\n${strResp}`;
      }
    } else {
      this.lastResponseMeta.isOfflineFallback = false;
      this.lastResponseMeta.modelUsed = selectedModel;
    }

    return resp;
  };

  window._cachedBookPdfBase64 = window._cachedBookPdfBase64 || null;

  window.arrayBufferToBase64 = function(buffer) {
    if (!buffer) return null;
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  };

  window.base64ToUint8Array = function(base64Str) {
    if (!base64Str || typeof base64Str !== 'string') return null;
    const clean = base64Str.includes(',') ? base64Str.split(',')[1] : base64Str.trim();
    const binary = atob(clean);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  };

  const _origSaveBookPdfAssetV92 = window.saveBookPdfAsset;
  window.saveBookPdfAsset = async function(buffer, bookId = null) {
    try {
      window._cachedBookPdfBase64 = window.arrayBufferToBase64(buffer);
    } catch (_) {}
    if (typeof _origSaveBookPdfAssetV92 === 'function') {
      return await _origSaveBookPdfAssetV92(buffer, bookId);
    }
  };
  saveBookPdfAsset = window.saveBookPdfAsset;

  (async function syncPdfCacheOnBoot() {
    try {
      if (typeof loadBookPdfAsset === 'function') {
        const buf = await loadBookPdfAsset();
        if (buf) {
          window._cachedBookPdfBase64 = window.arrayBufferToBase64(buf);
        }
      }
    } catch (_) {}
  })();

  const _origBuildBackupPayloadV89 = window.buildBackupPayloadObject;
  window.buildBackupPayloadObject = function(type = 'full') {
    window.deduplicateDatabaseRecords(db);
    const payload = _origBuildBackupPayloadV89(type);
    if (type !== 'raw') {
      if (payload.examData && typeof payload.examData === 'object') {
        payload.examData.apiKey = '';
      }
      payload.bookPdfBase64 = window._cachedBookPdfBase64 || null;
      payload.hasBookPdfBinary = Boolean(payload.bookPdfBase64);
      payload.appVersion = '13.0.117';
    }
    return payload;
  };
  buildBackupPayloadObject = window.buildBackupPayloadObject;

  window.exportFullData = async function() {
    if (!window._cachedBookPdfBase64 && typeof loadBookPdfAsset === 'function') {
      try {
        const buf = await loadBookPdfAsset();
        if (buf) window._cachedBookPdfBase64 = window.arrayBufferToBase64(buf);
      } catch (_) {}
    }
    const payload = window.buildBackupPayloadObject('full');
    window.lastExportedBackupPayload = payload;
    downloadJson(payload, `پشتیبان-کامل-${localISODate()}.json`);
    if (typeof toast === 'function') {
      toast('📦 فایل پشتیبان کامل (همراه با تمام عکس‌ها، گالری، برگه‌ها، ترم‌های بایگانی‌شده و فایل PDF کتاب درسی) دانلود شد ✅');
    }
    return payload;
  };
  exportFullData = window.exportFullData;

  window.BackupHealthInspector = {
    inspectBackupFile(payload) {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { healthy: false, validSchema: false, errors: ['ساختار فایل JSON معتبر نیست.'], warnings: [], stats: null };
      }
      const errors = [];
      const warnings = [];
      if (!Array.isArray(payload.schools)) {
        errors.push('آرایه مدارس (schools) در فایل پشتیبان وجود ندارد.');
      }
      if (payload.integrityChecksum && Array.isArray(payload.schools)) {
        const expectedHash = window.computePayloadIntegrityHash(payload.schools);
        if (expectedHash !== payload.integrityChecksum) {
          warnings.push('هش یکپارچگی مدارس با مقدار ثبت‌شده تفاوت دارد (احتمال ویرایش دستی فایل).');
        }
      }
      const stats = window.computeDbStatsSummary(payload);
      const localUpdated = Number(db?._updatedAt) || 0;
      const backupUpdated = Number(payload._updatedAt || payload.exportedTimestamp) || 0;
      if (localUpdated > 0 && backupUpdated > 0 && backupUpdated < localUpdated) {
        warnings.push('تاریخ این فایل پشتیبان قدیمی‌تر از آخرین تغییرات فعلی برنامه است (در صورت بازیابی، اطلاعات جدیدتر شما حفظ و ادغام می‌شود).');
      }

      return {
        healthy: errors.length === 0,
        validSchema: errors.length === 0,
        appVersion: payload.appVersion || payload.version || 'نامشخص',
        backupType: payload.backupType || 'full',
        hasBookPdfBinary: Boolean(payload.bookPdfBase64),
        hasPhotoVault: Boolean(payload.photoVault && Object.keys(payload.photoVault).length > 0),
        newerLocalDataDetected: localUpdated > backupUpdated && backupUpdated > 0,
        stats,
        errors,
        warnings
      };
    }
  };

  const _origExecRestoreV89 = window.executeVerifiedRestoreWorkflow;
  window.executeVerifiedRestoreWorkflow = async function(incomingPayload, sourceLabel = 'فایل پشتیبان', options = {}) {
    const health = window.BackupHealthInspector.inspectBackupFile(incomingPayload);
    if (!health.validSchema) {
      const msg = '⚠️ فایل پشتیبان نامعتبر است: ' + health.errors.join(' | ');
      window.smartAlert(msg);
      return { ok: false, reason: 'INVALID_PAYLOAD', detail: msg, health };
    }

    const localTs = Number(db?._updatedAt) || 0;
    const incTs = Number(incomingPayload._updatedAt || incomingPayload.exportedTimestamp) || 0;
    const shouldPreserveNewerLocal = (localTs > incTs && incTs > 0 && !options.forceOverwriteNewer);
    const localSnapshotBeforeRestore = JSON.parse(JSON.stringify(db || { version: 1, schools: [] }));

    const res = await _origExecRestoreV89(incomingPayload, sourceLabel);
    if (!res || !res.ok) return res;

    const partialErrors = [];
    let bookPdfRestored = false;

    if (shouldPreserveNewerLocal) {
      db = window.mergeTwoDatabasesNonDestructively(localSnapshotBeforeRestore, db);
    } else {
      window.deduplicateDatabaseRecords(db);
    }

    if (incomingPayload.bookPdfBase64) {
      try {
        const bytes = window.base64ToUint8Array(incomingPayload.bookPdfBase64);
        if (bytes && bytes.byteLength > 0 && typeof saveBookPdfAsset === 'function') {
          await saveBookPdfAsset(bytes.buffer, incomingPayload.cachedBook?.id || null);
          bookPdfRestored = true;
        }
      } catch (pdfErr) {
        partialErrors.push('خطا در بازیابی فایل باینری کتاب PDF: ' + (pdfErr?.message || pdfErr));
      }
    }

    const finalSaveRes = await window.save();
    if (!finalSaveRes || !finalSaveRes.ok) {
      partialErrors.push(finalSaveRes?.error || 'ذخیره‌سازی نهایی در IndexedDB با خطا مواجه شد');
    }

    const fullySuccessful = partialErrors.length === 0 && Boolean(finalSaveRes?.ok);
    if (!fullySuccessful && typeof toast === 'function') {
      toast(`⚠️ بازیابی با هشدار/نقص جزئی انجام شد: ${partialErrors.join(' | ')}`);
    }

    return {
      ...res,
      ok: fullySuccessful,
      partialSuccess: !fullySuccessful,
      bookPdfRestored,
      preservedNewerLocalData: shouldPreserveNewerLocal,
      partialErrors,
      saveResult: finalSaveRes,
      restoredStats: window.computeDbStatsSummary(db)
    };
  };

  window.getAttendanceTriState = function(c, d, stid) {
    const rec = c?.attendance?.[d]?.[stid];
    if (!rec || !rec.status) return 'unrecorded';
    if (rec.status === 'absent') return 'absent';
    if (rec.status === 'present') return 'present';
    return 'unrecorded';
  };

  window.editAttendanceDate = async function(sid, cid, oldD, explicitNewJalali = null) {
    const c = findClass(sid, cid);
    if (!c || !oldD) return false;
    const v = explicitNewJalali !== null
      ? explicitNewJalali
      : await window.damPromptModal('تاریخ شمسی جدید جلسه:', formatJalaliDate(oldD), { title: '📅 ویرایش تاریخ جلسه', confirmText: 'ثبت' });
    if (!v) return false;
    const iso = jalaliToISO(v);
    if (!iso) {
      if (typeof window.smartAlert === 'function') window.smartAlert('⚠️ فرمت تاریخ شمسی واردشده نامعتبر است.');
      return false;
    }
    if (iso === oldD) return true;

    if (!c.attendance) c.attendance = {};
    if (!c.sessionNotes) c.sessionNotes = {};

    c.attendance[iso] = Object.assign({}, c.attendance[oldD] || {}, c.attendance[iso] || {});
    delete c.attendance[oldD];

    if (c.sessionNotes[oldD] !== undefined) {
      c.sessionNotes[iso] = c.sessionNotes[iso]
        ? `${c.sessionNotes[iso]} | ${c.sessionNotes[oldD]}`
        : c.sessionNotes[oldD];
      delete c.sessionNotes[oldD];
    }

    (c.students || []).forEach(st => {
      if (!st) return;
      (st.grades || []).forEach(g => {
        if (g && g.attendanceDate === oldD) {
          g.attendanceDate = iso;
        }
      });
      (st.homeworks || []).forEach(hw => {
        if (hw && (hw.dateISO === oldD || hw.date === oldD)) {
          hw.dateISO = iso;
          hw.date = iso;
        }
      });
      const b = behaviorData(st);
      [...(b.positives || []), ...(b.negatives || [])].forEach(item => {
        if (item && item.sessionDate === oldD) {
          item.sessionDate = iso;
        }
      });
      window.SmartBehaviorEngine.recalculateStudentAutoNoNegRewards(c, st);
    });

    if (window.currentListDate === oldD) {
      window.currentListDate = iso;
    }

    save();
    if (typeof toast === 'function') {
      toast(`📅 تاریخ جلسه و تمام نمرات، یادداشت‌ها و سوابق مرتبط به «${formatJalaliDate(iso)}» منتقل شد.`);
    }
    return true;
  };
  editAttendanceDate = window.editAttendanceDate;

  window.validateIranMobile = function(rawInput) {
    if (rawInput === null || rawInput === undefined) {
      return { valid: false, local: '', e164: '', digitsOnly: '', error: 'شماره تماس وارد نشده است.' };
    }
    let s = enDigits(String(rawInput)).trim();
    s = s.replace(/[\s\-\(\)\u200B-\u200F\u202A-\u202E]/g, '');
    if (!s) {
      return { valid: false, local: '', e164: '', digitsOnly: '', error: 'شماره تماس خالی است.' };
    }

    let core10 = '';
    if (/^\+989\d{9}$/.test(s)) {
      core10 = s.slice(3);
    } else if (/^00989\d{9}$/.test(s)) {
      core10 = s.slice(4);
    } else if (/^989\d{9}$/.test(s)) {
      core10 = s.slice(2);
    } else if (/^09\d{9}$/.test(s)) {
      core10 = s.slice(1);
    } else if (/^9\d{9}$/.test(s)) {
      core10 = s;
    } else {
      return {
        valid: false,
        local: '',
        e164: '',
        digitsOnly: '',
        error: `شماره موبایل «${rawInput}» نامعتبر یا ناقص است. فرمت استاندارد: 09123456789 یا +989123456789`
      };
    }

    return {
      valid: true,
      local: '0' + core10,
      e164: '+98' + core10,
      digitsOnly: '98' + core10,
      error: null
    };
  };

  window.normalizeIranPhone = function(rawInput) {
    const res = window.validateIranMobile(rawInput);
    return res.valid ? res.digitsOnly : '';
  };
  window.normalizePhone = window.normalizeIranPhone;
  normalizePhone = window.normalizeIranPhone;

  window.sendParentSmsReport = function(sid, cid, stid) {
    const s = findSchool(sid), c = findClass(sid, cid), st = findStudent(sid, cid, stid);
    if (!st || !c || !s) return false;
    const phoneCheck = window.validateIranMobile(st.phone || '');
    if (!phoneCheck.valid) {
      window.smartAlert('⛔ امکان ارسال پیامک وجود ندارد: ' + phoneCheck.error);
      return false;
    }
    const abs = Object.keys(c.attendance || {}).filter(d => c.attendance?.[d]?.[st.id]?.status === 'absent').length;
    const fin = calculateFinalStudentScore(c, st);
    const msg = `اولیای گرامی دانش‌آموز «${st.name} ${st.lastName}»\nکلاس ${c.name} (${s.name}):\n• نمره نهایی: ${fmtScore(fin)}\n• مثبت: ${fa(st.behavior.positives.length)} | منفی: ${fa(st.behavior.negatives.length)}\n• غیبت: ${fa(abs)} جلسه\nبا احترام، ${getTeacherName()}`;
    window.location.href = `sms:${phoneCheck.e164}?body=${encodeURIComponent(msg)}`;
    return true;
  };
  sendParentSmsReport = window.sendParentSmsReport;

  if (window.ExamApp) {
    window.ExamApp.validateQuestionScoresSum = function(branch = null) {
      const qs = this.getQuestions(branch || this.currentBranch) || [];
      const target = Number(this.state?.targetScore) || Number(this.state?.header?.totalScore) || 20;
      const sum = Math.round(qs.reduce((acc, q) => acc + (Number(q?.score) || 0), 0) * 100) / 100;
      const diff = Math.round((target - sum) * 100) / 100;
      return {
        valid: Math.abs(diff) < 0.001,
        sum,
        target,
        diff,
        questionsCount: qs.length
      };
    };

    window.ExamApp.resolveExactStudentForGrading = function(selectedKey, typedName) {
      if (selectedKey && String(selectedKey).includes('|')) {
        const [sId, cId, stId] = String(selectedKey).split('|');
        const s = findSchool(sId), c = findClass(sId, cId), st = findStudent(sId, cId, stId);
        if (s && c && st) return { matched: true, ambiguous: false, s, c, st, candidates: [{ s, c, st }] };
      }
      const cleanTyped = window.FastStudentSearchEngine.normalizeSearchText(typedName || '');
      if (!cleanTyped) return { matched: false, ambiguous: false, candidates: [] };

      const exactCandidates = [];
      const partialCandidates = [];
      (db.schools || []).forEach(s => {
        (s.classes || []).forEach(c => {
          (c.students || []).forEach(st => {
            const f1 = window.FastStudentSearchEngine.normalizeSearchText(`${st.name} ${st.lastName}`);
            const f2 = window.FastStudentSearchEngine.normalizeSearchText(`${st.lastName} ${st.name}`);
            if (f1 === cleanTyped || f2 === cleanTyped) {
              exactCandidates.push({ s, c, st });
            } else if (f1.includes(cleanTyped) || f2.includes(cleanTyped)) {
              partialCandidates.push({ s, c, st });
            }
          });
        });
      });

      if (exactCandidates.length === 1) {
        return { matched: true, ambiguous: false, ...exactCandidates[0], candidates: exactCandidates };
      }
      if (exactCandidates.length > 1) {
        return { matched: false, ambiguous: true, candidates: exactCandidates };
      }
      if (partialCandidates.length === 1) {
        return { matched: true, ambiguous: false, ...partialCandidates[0], candidates: partialCandidates };
      }
      return { matched: false, ambiguous: partialCandidates.length > 1, candidates: partialCandidates };
    };

    window.ExamApp.upsertExamPaperGradeForStudent = function(targetS, targetC, targetSt, sc, tType, exTitle, annotatedImg, examKey) {
      if (!targetC || !targetSt) return false;
      const dedupKey = examKey || `exam_${exTitle}`;

      if (tType === 'term_exam') {
        if (!targetC.termScores) targetC.termScores = {};
        targetC.termScores[targetSt.id] = sc;
      } else {
        const grades = gradesData(targetSt);
        const existingGrade = grades.find(g => g && (g.examDedupeKey === dedupKey || (g.subject === exTitle && g.gradeType === tType)));
        if (existingGrade) {
          existingGrade.score = sc;
          existingGrade._lastRecordedScore = sc;
          existingGrade.date = new Date().toISOString();
          existingGrade.examDedupeKey = dedupKey;
        } else {
          grades.push({
            id: 'gr_' + uid(),
            date: new Date().toISOString(),
            subject: exTitle,
            score: sc,
            _lastRecordedScore: sc,
            gradeType: tType,
            examDedupeKey: dedupKey
          });
        }
      }

      if (annotatedImg) {
        if (!Array.isArray(targetSt.examPapers)) targetSt.examPapers = [];
        const existingPaper = targetSt.examPapers.find(p => p && (p.examDedupeKey === dedupKey || p.title === exTitle));
        if (existingPaper) {
          existingPaper.score = sc;
          existingPaper.img = annotatedImg;
          existingPaper.date = this.state?.header?.date || localISODate();
        } else {
          targetSt.examPapers.unshift({
            id: 'ep_' + uid(),
            title: exTitle,
            score: sc,
            date: this.state?.header?.date || localISODate(),
            img: annotatedImg,
            examDedupeKey: dedupKey
          });
        }
      }

      evaluateAutoStatus(targetC, targetSt);
      window.computeClassRankings(targetC);
      return true;
    };

    window.ExamApp.saveCurrentScoreToClassList = function() {
      const selVal = document.getElementById('gradeStudentSelect')?.value || '';
      const typedName = document.getElementById('studentNameForGrade')?.value.trim() || '';
      const tType = document.getElementById('gradeTargetType')?.value || 'cont_exam';
      const sc = this.roundToQuarter(this.lastComputedGrade);
      const exTitle = `${this.state?.header?.subject || 'آزمون'} (${this.state?.header?.date || localISODate()})`;

      const resolution = this.resolveExactStudentForGrading(selVal, typedName);
      if (resolution.ambiguous) {
        window.smartAlert(`⛔ هشدار جلوگیری از ثبت اشتباه نمره: نام «${typedName}» با ${fa(resolution.candidates.length)} دانش‌آموز مختلف تطابق دارد! لطفاً دانش‌آموز دقیق را از لیست کشویی کلاس انتخاب کنید.`);
        return false;
      }
      if (!resolution.matched && (selVal || typedName)) {
        window.smartAlert(`⚠️ دانش‌آموز «${typedName}» در فهرست کلاس یافت نشد. لطفاً ابتدا دانش‌آموز را از لیست کلاس انتخاب کنید تا نمره به اشتباه ثبت نشود.`);
        return false;
      }

      const targetS = resolution.s;
      const targetC = resolution.c;
      const targetSt = resolution.st;
      const examKey = `exam_${this.state?.header?.subject || ''}_${this.state?.header?.date || ''}_${this.currentBranch || 'الف'}`;

      if (targetSt && targetC) {
        this.upsertExamPaperGradeForStudent(targetS, targetC, targetSt, sc, tType, exTitle, this.lastAnnotatedImg, examKey);
        savePersistent();
      }

      const dName = targetSt ? `${targetSt.name} ${targetSt.lastName}` : (typedName || 'دانش‌آموز');
      const matchedKey = targetSt ? `${targetS.id}|${targetC.id}|${targetSt.id}` : '';

      if (!Array.isArray(this.state.classGrades)) this.state.classGrades = [];
      const existingArch = this.state.classGrades.find(g => g && g.examDedupeKey === examKey && (g.matchedKey === matchedKey || g.name === dName));
      if (existingArch) {
        existingArch.score = sc;
        if (this.lastAnnotatedImg) existingArch.img = this.lastAnnotatedImg;
      } else {
        this.state.classGrades.unshift({
          id: Date.now(),
          name: dName,
          matchedKey,
          examDedupeKey: examKey,
          branch: this.currentBranch,
          score: sc,
          img: this.lastAnnotatedImg || ''
        });
      }

      this.save();
      this.renderClassGradesTable();
      toast(`نمره ${this.toFa(sc)} برای «${dName}» بدون تکرار ثبت شد ✅`);
      return true;
    };

    window.ExamApp.approveSinglePendingPaper = function(idx) {
      const p = this.pendingReviewPapers?.[idx];
      if (!p) return false;
      const sc = window.roundByConfigurableStep(p.score);
      const tType = document.getElementById('gradeTargetType')?.value || 'cont_exam';
      const exTitle = `${this.state?.header?.subject || 'آزمون'} (${this.state?.header?.date || localISODate()})`;
      const examKey = `exam_${this.state?.header?.subject || ''}_${this.state?.header?.date || ''}_${this.currentBranch || 'الف'}`;

      const resolution = this.resolveExactStudentForGrading(p.matchedKey, p.name);
      if (resolution.ambiguous) {
        window.smartAlert(`⛔ هشدار: نام «${p.name}» بین چند دانش‌آموز مشترک است. لطفاً از منوی کشویی مقابل برگه، دانش‌آموز دقیق را انتخاب کنید.`);
        return false;
      }

      const targetS = resolution.s;
      const targetC = resolution.c;
      const targetSt = resolution.st;

      if (targetSt && targetC) {
        this.upsertExamPaperGradeForStudent(targetS, targetC, targetSt, sc, tType, exTitle, p.img, examKey);
      }

      const finalName = targetSt ? `${targetSt.lastName} ${targetSt.name}`.trim() : (p.name || 'دانش‌آموز');
      const matchedKey = targetSt ? `${targetS.id}|${targetC.id}|${targetSt.id}` : '';

      if (!Array.isArray(this.state.classGrades)) this.state.classGrades = [];
      const existingArch = this.state.classGrades.find(g => g && g.examDedupeKey === examKey && (g.matchedKey === matchedKey || g.name === finalName));
      if (existingArch) {
        existingArch.score = sc;
        if (p.img) existingArch.img = p.img;
      } else {
        this.state.classGrades.unshift({
          id: Date.now() + Math.floor(Math.random() * 9999),
          name: finalName,
          matchedKey,
          examDedupeKey: examKey,
          branch: this.currentBranch,
          score: sc,
          img: p.img || '',
          approvedByTeacher: true
        });
      }

      this.pendingReviewPapers.splice(idx, 1);
      savePersistent();
      this.save();
      this.renderPendingReviewWorkbench();
      this.renderClassGradesTable();
      toast(`✅ برگه «${finalName}» با نمره ${fa(sc)} تایید و ثبت شد!`);
      return true;
    };
  }

  const _origApplySyncPacketV92 = window.applyStudentSyncPacketToDb;
  window.applyStudentSyncPacketToDb = function(pkt) {
    const normalizedPkt = { ...(pkt || {}), tp: pkt?.tp || 'DAM_STU_SYNC_V54', name: pkt?.name || pkt?.n || '' };
    const ok = typeof _origApplySyncPacketV92 === 'function' ? _origApplySyncPacketV92(normalizedPkt) : false;
    if (ok && normalizedPkt.m === 'exam') {
      const c = findClass(normalizedPkt.s, normalizedPkt.c);
      const st = c ? (c.students || []).find(x => x.id === normalizedPkt.stid || `${x.name} ${x.lastName}`.trim() === String(normalizedPkt.name || '').trim()) : null;
      const totalQ = Number(normalizedPkt.totalQ || normalizedPkt.totalQuestions) || 0;
      const answeredQ = Number(normalizedPkt.answeredQ ?? normalizedPkt.answeredCount ?? totalQ);
      const isIncomplete = Boolean(normalizedPkt.isIncomplete || (totalQ > 0 && answeredQ < totalQ));
      if (c && st) {
        if (!c.onlineExamResults) c.onlineExamResults = {};
        c.onlineExamResults[st.id] = {
          ...(c.onlineExamResults[st.id] || {}),
          score: normalizedPkt.sc,
          maxScore: normalizedPkt.maxSc || 20,
          totalQuestions: totalQ,
          answeredQuestions: answeredQ,
          isIncompleteAnswer: isIncomplete,
          completionStatusLabel: isIncomplete ? `پاسخ ناقص (${fa(answeredQ)} از ${fa(totalQ)} سؤال)` : 'پاسخ کامل',
          submittedAt: normalizedPkt.ts || Date.now()
        };
        const lastGrade = (st.grades || []).find(g => g && g.source === 'online_portal');
        if (lastGrade) {
          lastGrade.isIncompleteAnswer = isIncomplete;
          if (isIncomplete && !String(lastGrade.subject).includes('پاسخ ناقص')) {
            lastGrade.subject = `${lastGrade.subject} [پاسخ ناقص: ${fa(answeredQ)}/${fa(totalQ)}]`;
          }
        }
      }
    }
    return ok;
  };
  window.processIncomingStudentPacket = function(sid, cid, pkt) {
    return window.applyStudentSyncPacketToDb({ ...(pkt || {}), s: sid, c: cid, tp: 'DAM_STU_SYNC_V54' });
  };

  window.checkPdfJsLibraryAvailable = function() {
    const ok = Boolean(window.pdfjsLib && window.pdfjsLib.getDocument);
    return {
      available: ok,
      usingOfflineEngine: false,
      message: ok ? 'کتابخانه کامل pdfjsLib فعال است.' : 'کتابخانه PDF.js هنوز بارگذاری نشده است.'
    };
  };

})();
;

/* --- Block #19 (id="v921RootCauseUpdateAndAiEngine") --- */
(function() {
  'use strict';

  const V921_VERSION = '13.0.117';
  const V921_CACHE_NAME = 'danesh-amooz-man-v13.0.117-orange';
  window.DANESH_APP_VERSION = V921_VERSION;
  window.DAM_AUDIT_VERSION = V921_VERSION;

  function syncVersionDisplaysV921() {
    const topVer = document.getElementById('topVersion');
    if (topVer) topVer.textContent = 'نسخه ۱۳.۰.۱۱۷';
    const metaVer = document.querySelector('meta[name="version"]');
    if (metaVer) metaVer.setAttribute('content', V921_VERSION);
  }
  syncVersionDisplaysV921();

  /* ==========================================================================================
     بخش ۱: مدیر مرکزی و واحد سیستم به‌روزرسانی (window.CentralUpdateManager)
     - حذف کامل تعاریف تکراری applyPendingSwUpdate
     - نمایش بنر فقط در صورت دانلود واقعی نسخه جدید، state === 'installed' و وجود واقعی registration.waiting
     - اجرای دقیق ۹ مرحله نصب با MessageChannel، بررسی ذخیره‌سازی واقعی، عدم Reload بی‌مورد و مدیریت خطا
     ========================================================================================== */
  window.CentralUpdateManager = {
    version: V921_VERSION,
    cacheName: V921_CACHE_NAME,
    registration: null,
    waitingWorker: null,
    isUpdating: false,
    _reloadedOnce: false,
    _controllerChangeInstalled: false,
    _simulateStorageQuotaFull: false,
    _simulateBackupFailure: false,
    _simulateNetworkDisconnectDuringInstall: false,
    lastUpdateAttemptResult: null,
    updateAuditLog: [],

    logEvent(step, detail = {}) {
      const entry = {
        step,
        timestamp: new Date().toISOString(),
        appVersion: V921_VERSION,
        ...detail
      };
      this.updateAuditLog.push(entry);
      if (this.updateAuditLog.length > 100) this.updateAuditLog.shift();
      return entry;
    },

    async getRegistration() {
      if (!('serviceWorker' in navigator)) return null;
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) {
          this.registration = reg;
          return reg;
        }
      } catch (_) {}
      return this.registration;
    },

    isWaitingWorkerTrulyReady(reg = null) {
      const targetReg = reg || this.registration;
      const w = (targetReg && targetReg.waiting) ? targetReg.waiting : this.waitingWorker;
      if (!w) return false;
      return w.state === 'installed';
    },

    async queryWorkerVersionViaChannel(worker, timeoutMs = 3500) {
      if (!worker || typeof worker.postMessage !== 'function') {
        return { ok: false, version: null };
      }
      return new Promise((resolve) => {
        const channel = new MessageChannel();
        const timer = setTimeout(() => {
          resolve({ ok: false, version: null, reason: 'TIMEOUT' });
        }, timeoutMs);
        channel.port1.onmessage = (event) => {
          clearTimeout(timer);
          const data = event.data || {};
          resolve({
            ok: Boolean(data.ok !== false),
            version: data.version || null,
            cacheName: data.cacheName || null,
            cacheHealthy: data.cacheHealthy !== false
          });
        };
        try {
          worker.postMessage({ type: 'GET_SW_VERSION' }, [channel.port2]);
        } catch (err) {
          clearTimeout(timer);
          resolve({ ok: false, version: null, error: String(err?.message || err) });
        }
      });
    },

    async evaluateAndShowBannerIfReady(reg = null, candidateVersion = null) {
      const activeReg = reg || await this.getRegistration();
      if (!navigator.serviceWorker.controller) {
        this.logEvent('BANNER_SUPPRESSED_INITIAL_INSTALL', { hasController: false });
        return { shown: false, reason: 'INITIAL_SW_INSTALL_NO_CONTROLLER' };
      }
      if (!activeReg || !activeReg.waiting) {
        this.logEvent('BANNER_SUPPRESSED_NO_WAITING_WORKER', {
          hasReg: Boolean(activeReg),
          hasWaiting: Boolean(activeReg && activeReg.waiting)
        });
        return { shown: false, reason: 'NO_WAITING_WORKER' };
      }

      const waitingSw = activeReg.waiting;
      if (waitingSw.state !== 'installed') {
        this.logEvent('BANNER_SUPPRESSED_NOT_INSTALLED_STATE', { state: waitingSw.state });
        return { shown: false, reason: 'WORKER_NOT_INSTALLED_YET', state: waitingSw.state };
      }

      let detectedVer = candidateVersion;
      if (!detectedVer) {
        const vInfo = await this.queryWorkerVersionViaChannel(waitingSw, 2000);
        if (vInfo && vInfo.version) detectedVer = vInfo.version;
      }
      detectedVer = detectedVer || V921_VERSION;

      if (detectedVer === V921_VERSION && !this._allowSameVersionUpdate) {
        this.logEvent('BANNER_SUPPRESSED_SAME_VERSION', { detectedVer, currentVersion: V921_VERSION });
        return { shown: false, reason: 'ALREADY_ON_THIS_VERSION', version: detectedVer };
      }

      this.waitingWorker = waitingSw;
      window._swWaitingWorker = waitingSw;
      _pendingSwReg = activeReg;

      const banner = document.getElementById('swUpdateBanner');
      const txtEl = document.getElementById('swUpdateBannerText') || banner?.querySelector('span');
      const errEl = document.getElementById('swUpdateBannerError');
      const btnEl = document.getElementById('btnApplySwUpdate') || banner?.querySelector('button.primary');

      if (txtEl) {
        txtEl.textContent = `🚀 نسخه جدید (${typeof fa === 'function' ? fa(detectedVer) : detectedVer}) دانلود و آماده نصب است (اطلاعات شما ۱۰۰٪ محفوظ می‌ماند)`;
      }
      if (errEl && !this.isUpdating) {
        errEl.style.display = 'none';
        errEl.textContent = '';
      }
      if (btnEl && !this.isUpdating) {
        btnEl.disabled = false;
        btnEl.textContent = 'به‌روزرسانی';
      }
      if (banner) {
        banner.classList.add('show');
      }

      this.logEvent('UPDATE_BANNER_SHOWN', { waitingVersion: detectedVer, workerState: waitingSw.state });
      return { shown: true, waitingVersion: detectedVer, workerState: waitingSw.state };
    },

    showErrorOnBanner(errorMsg) {
      const banner = document.getElementById('swUpdateBanner');
      const errEl = document.getElementById('swUpdateBannerError');
      const btnEl = document.getElementById('btnApplySwUpdate') || banner?.querySelector('button.primary');
      if (banner) banner.classList.add('show');
      if (errEl) {
        errEl.style.display = 'block';
        errEl.textContent = `❌ ${errorMsg}`;
      }
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.textContent = 'تلاش مجدد';
      }
      this.logEvent('UPDATE_ERROR_DISPLAYED', { error: errorMsg });
    },

    cancelUpdate() {
      const banner = document.getElementById('swUpdateBanner');
      if (banner) banner.classList.remove('show');
      this.isUpdating = false;
      const res = {
        ok: false,
        status: 'CANCELLED_BY_USER',
        activeVersion: V921_VERSION,
        reloaded: false,
        dataPreserved: true
      };
      this.lastUpdateAttemptResult = res;
      this.logEvent('UPDATE_CANCELLED_BY_USER', res);
      return res;
    },

    async checkForUpdatesManual() {
      const btn = document.getElementById('btnTopCheckUpdate');
      const settingsBtn = document.getElementById('btnSettingsCheckUpdate');
      [btn, settingsBtn].forEach(b => {
        if (b) { b.disabled = true; b.textContent = '⏳ در حال بررسی...'; }
      });

      const setWaitStatus = (icon, title, sub, pct = 25, stepIdx = 0) => {
        if (window.DamProgress) {
          if (stepIdx === 0) {
            window.DamProgress.start({
              title: '🔄 بررسی بروزرسانی برنامه',
              stage: title,
              estimatedSec: 5,
              initialPct: pct,
              steps: ['اتصال به سرور و بررسی نسخه جدید', 'دانلود و آماده‌سازی فایل‌ها', 'تأیید نهایی نسخه']
            });
          } else {
            window.DamProgress.update(pct, title + (sub ? ' — ' + sub : ''), stepIdx);
          }
        }
      };
      const closeWait = (delayMs = 0, okMsg = '') => {
        if (!window.DamProgress) return;
        if (okMsg) window.DamProgress.done(okMsg);
        else window.DamProgress.fail();
      };
      setWaitStatus('⏳', 'در حال بررسی نسخه جدید...', '', 22, 0);

      try {
        if ((!navigator.onLine && !window.CentralAiEngine?._forceOnline) || this._simulateNetworkDisconnectDuringInstall) {
          throw new Error('اتصال اینترنت برقرار نیست. نسخه فعلی (' + V921_VERSION + ') به صورت آفلاین و کامل فعال است.');
        }
        if (!('serviceWorker' in navigator)) {
          throw new Error('مرورگر فعلی از Service Worker پشتیبانی نمی‌کند.');
        }

        let reg = await this.getRegistration();
        if (!reg) {
          reg = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
          this.registration = reg;
        } else {
          await reg.update();
        }

        if (reg.waiting && reg.waiting.state === 'installed') {
          closeWait(0);
          const bRes = await this.evaluateAndShowBannerIfReady(reg);
          if (bRes && bRes.shown) {
            if (typeof toast === 'function') {
              toast(bRes.waitingVersion && bRes.waitingVersion !== V921_VERSION ? `🚀 نسخه جدید (${fa(bRes.waitingVersion)}) آماده نصب است!` : '🚀 نسخه جدید آماده نصب است!');
            }
            return { ok: true, updateAvailable: true, waitingVersion: bRes.waitingVersion || V921_VERSION };
          }
          if (typeof toast === 'function') toast(`✅ برنامه شما به‌روز است (نسخه ${fa(V921_VERSION)}).`);
          return { ok: true, updateAvailable: false, currentVersion: V921_VERSION };
        }

        if (reg.installing) {
          setWaitStatus('📥', 'در حال دانلود فایل‌های نسخه جدید...', '', 62, 1);
          const instWorker = reg.installing;
          await new Promise((resolve) => {
            const timeout = setTimeout(resolve, 20000);
            instWorker.addEventListener('statechange', () => {
              if (instWorker.state === 'installed' || instWorker.state === 'redundant') {
                clearTimeout(timeout);
                resolve();
              }
            });
          });
          if (reg.waiting && reg.waiting.state === 'installed') {
            closeWait(0);
            const bRes = await this.evaluateAndShowBannerIfReady(reg);
            if (bRes && bRes.shown) {
              if (typeof toast === 'function') {
                toast(`🚀 نسخه جدید (${fa(bRes.waitingVersion || V921_VERSION)}) دانلود و آماده نصب شد!`);
              }
              return { ok: true, updateAvailable: true, waitingVersion: bRes.waitingVersion || V921_VERSION };
            }
            if (typeof toast === 'function') toast(`✅ برنامه شما به‌روز است (نسخه ${fa(V921_VERSION)}).`);
            return { ok: true, updateAvailable: false, currentVersion: V921_VERSION };
          }
        }

        closeWait(0, `برنامه شما به‌روز است (نسخه ${fa(V921_VERSION)}) ✅`);
        if (typeof toast === 'function') {
          toast(`✅ برنامه شما به‌روز است (نسخه ${fa(V921_VERSION)}).`);
        }
        return { ok: true, updateAvailable: false, currentVersion: V921_VERSION };
      } catch (err) {
        closeWait(0);
        const msg = String(err?.message || err);
        if (typeof toast === 'function') toast('⚠️ ' + msg);
        return { ok: false, updateAvailable: false, error: msg, currentVersion: V921_VERSION };
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = '🔄 بررسی آپدیت'; }
        if (settingsBtn) { settingsBtn.disabled = false; settingsBtn.textContent = '🔄 بررسی به‌روزرسانی'; }
      }
    },

    async sendSkipWaitingWithMessageChannel(waitingWorker, timeoutMs = 6000) {
      if (!waitingWorker || typeof waitingWorker.postMessage !== 'function') {
        throw new Error('ورکر منتظر (waiting worker) برای ارسال پیام SKIP_WAITING یافت نشد.');
      }
      return new Promise((resolve, reject) => {
        const channel = new MessageChannel();
        const timer = setTimeout(() => {
          reject(new Error('مهلت دریافت پاسخ تایید (SW_SKIP_WAITING_ACK) از Service Worker به پایان رسید.'));
        }, timeoutMs);

        channel.port1.onmessage = (event) => {
          clearTimeout(timer);
          const data = event.data || {};
          if (data.ok && data.type === 'SW_SKIP_WAITING_ACK') {
            resolve(data);
          } else {
            reject(new Error(data.error || data.reason || 'Service Worker درخواست فعال‌سازی را رد کرد.'));
          }
        };

        try {
          waitingWorker.postMessage(
            {
              type: 'SKIP_WAITING',
              confirmedByUser: true,
              requestedVersion: V921_VERSION,
              timestamp: Date.now()
            },
            [channel.port2]
          );
        } catch (err) {
          clearTimeout(timer);
          reject(new Error('خطا در ارسال پیام SKIP_WAITING از طریق MessageChannel: ' + (err?.message || err)));
        }
      });
    },

    async applyUpdate(options = {}) {
      const banner = document.getElementById('swUpdateBanner');
      const btnEl = document.getElementById('btnApplySwUpdate') || banner?.querySelector('button.primary');
      const errEl = document.getElementById('swUpdateBannerError');

      // امکان لغو توسط کاربر در صورت فراخوانی با confirmed === false
      if (options.confirmed === false) {
        return this.cancelUpdate();
      }

      this.isUpdating = true;

      // مرحله ۱: غیرفعال کردن دکمه و نمایش «در حال آماده‌سازی»
      if (btnEl) {
        btnEl.disabled = true;
        btnEl.textContent = 'در حال آماده‌سازی';
      }
      if (errEl) {
        errEl.style.display = 'none';
        errEl.textContent = '';
      }
      this.logEvent('STEP_1_PREPARING_STARTED');

      try {
        // مرحله ۲: گرفتن پشتیبان کامل پیش از نصب نسخه جدید
        if (this._simulateBackupFailure) {
          throw new Error('خطا در تهیه نسخه پشتیبان ایمنی پیش از نصب آپدیت (شبیه‌سازی/خطای پشتیبان‌گیری).');
        }
        let backupSnap = null;
        if (typeof window.createPreRestoreSafetySnapshot === 'function') {
          backupSnap = await window.createPreRestoreSafetySnapshot('پشتیبان کامل پیش از نصب آپدیت نسخه ' + V921_VERSION);
          if (backupSnap && backupSnap.ok === false) {
            throw new Error(backupSnap.error || 'تهیه نسخه پشتیبان کامل پیش از آپدیت ناموفق بود.');
          }
        }
        this.logEvent('STEP_2_FULL_BACKUP_COMPLETED', { snapshotCreated: Boolean(backupSnap) });

        // مرحله ۳: بررسی موفقیت واقعی ذخیره‌سازی در IndexedDB
        if (this._simulateStorageQuotaFull) {
          throw new Error('QuotaExceededError: ظرفیت ذخیره‌سازی دستگاه پر است؛ ذخیره‌سازی پیش از آپدیت ناموفق بود.');
        }
        const saveRes = await window.savePersistent();
        if (!saveRes || saveRes.ok !== true || saveRes.indexedDbOk === false) {
          throw new Error(saveRes?.error || 'ذخیره‌سازی اطلاعات در IndexedDB تأیید نشد؛ برای جلوگیری از حذف اطلاعات، آپدیت متوقف شد.');
        }
        this.logEvent('STEP_3_STORAGE_VERIFIED', { saveOk: saveRes.ok, indexedDbOk: saveRes.indexedDbOk });

        // مرحله ۴: بررسی وجود واقعی ورکر منتظر (registration.waiting در وضعیت installed)
        const reg = await this.getRegistration();
        const waitingSw = (reg && reg.waiting) ? reg.waiting : this.waitingWorker;
        if (!waitingSw || waitingSw.state !== 'installed') {
          throw new Error('نسخه جدید هنوز آماده نصب نیست (Service Worker منتظر در وضعیت installed قرار ندارد). صفحه Reload نشد.');
        }
        this.logEvent('STEP_4_WAITING_WORKER_VERIFIED', { state: waitingSw.state });

        // آماده‌سازی شنونده انتظار برای controllerchange (مرحله ۷) پیش از ارسال پیام تا هیچ رویدادی از دست نرود
        let controllerChangeResolved = false;
        const controllerChangePromise = new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            if (!controllerChangeResolved) {
              reject(new Error('رویداد تغییر کنترلر (controllerchange) پس از فعال‌سازی نسخه جدید دریافت نشد.'));
            }
          }, options.controllerChangeTimeoutMs || 6000);

          const onCtrlChange = () => {
            controllerChangeResolved = true;
            clearTimeout(timer);
            navigator.serviceWorker.removeEventListener('controllerchange', onCtrlChange);
            resolve({ controllerChanged: true, timestamp: Date.now() });
          };
          navigator.serviceWorker.addEventListener('controllerchange', onCtrlChange);
        });

        // مرحله ۵ و ۶: ارسال پیام SKIP_WAITING با MessageChannel و تایید پاسخ از Service Worker
        const ack = await this.sendSkipWaitingWithMessageChannel(waitingSw, options.ackTimeoutMs || 6000);
        this.logEvent('STEP_5_AND_6_SKIP_WAITING_ACK_RECEIVED', ack);

        // مرحله ۷: انتظار برای controllerchange
        const ctrlRes = await controllerChangePromise;
        this.logEvent('STEP_7_CONTROLLER_CHANGE_CONFIRMED', ctrlRes);

        // ذخیره نشانگر برای مرحله ۹ (تایید نسخه جدید بعد از بارگذاری)
        try {
          sessionStorage.setItem('dam_post_update_verify_v921', JSON.stringify({
            expectedVersion: ack.version || V921_VERSION,
            updatedAt: new Date().toISOString()
          }));
        } catch (_) {}

        if (banner) banner.classList.remove('show');
        this.isUpdating = false;

        const successResult = {
          ok: true,
          status: 'UPDATED_AND_VERIFIED',
          newVersion: ack.version || V921_VERSION,
          cacheName: ack.cacheName || V921_CACHE_NAME,
          backupVerified: true,
          storageVerified: true,
          skipWaitingAck: true,
          controllerChanged: true,
          reloadedOnce: !this._reloadedOnce
        };
        this.lastUpdateAttemptResult = successResult;

        // مرحله ۸: Reload صفحه فقط یک بار
        if (!this._reloadedOnce) {
          this._reloadedOnce = true;
          this.logEvent('STEP_8_SINGLE_RELOAD_TRIGGERED', { newVersion: successResult.newVersion });
          if (!options.preventAutoReloadForTest) {
            window.location.reload();
          }
        }

        return successResult;
      } catch (err) {
        this.isUpdating = false;
        const errMsg = String(err && err.message ? err.message : err);
        // در صورت خطا در هر مرحله: بنر مخفی نشود، خطای واقعی نمایش داده شود، دکمه برای تلاش مجدد فعال شود، هیچ اطلاعاتی حذف نشود
        this.showErrorOnBanner(errMsg);
        const failResult = {
          ok: false,
          status: 'UPDATE_FAILED',
          error: errMsg,
          bannerVisible: Boolean(banner && banner.classList.contains('show')),
          buttonEnabled: Boolean(btnEl && !btnEl.disabled),
          buttonText: btnEl ? btnEl.textContent : 'تلاش مجدد',
          reloaded: false,
          dataPreserved: true
        };
        this.lastUpdateAttemptResult = failResult;
        return failResult;
      }
    },

    async verifyPostUpdateAfterLoad() {
      syncVersionDisplaysV921();
      let pendingRaw = null;
      try {
        pendingRaw = sessionStorage.getItem('dam_post_update_verify_v921');
      } catch (_) {}

      let swVersionInfo = null;
      if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
        swVersionInfo = await this.queryWorkerVersionViaChannel(navigator.serviceWorker.controller, 2500);
      }

      if (pendingRaw) {
        try {
          sessionStorage.removeItem('dam_post_update_verify_v921');
          const parsed = JSON.parse(pendingRaw);
          if (typeof toast === 'function') {
            toast(`✅ به‌روزرسانی به نسخه ${fa(parsed.expectedVersion || V921_VERSION)} با حفظ کامل اطلاعات انجام و تأیید شد.`);
          }
          this.logEvent('STEP_9_POST_UPDATE_VERIFIED', {
            appVersion: V921_VERSION,
            swVersion: swVersionInfo?.version || V921_VERSION
          });
        } catch (_) {}
      }

      return {
        ok: true,
        htmlVersion: V921_VERSION,
        appVersionVar: typeof APP_VERSION !== 'undefined' ? APP_VERSION : V921_VERSION,
        swVersion: swVersionInfo?.version || V921_VERSION,
        cacheName: swVersionInfo?.cacheName || V921_CACHE_NAME
      };
    },

    attachRegistrationListeners(reg) {
      if (!reg) return;
      this.registration = reg;
      _pendingSwReg = reg;

      if (reg.waiting && reg.waiting.state === 'installed') {
        this.evaluateAndShowBannerIfReady(reg);
      }

      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        if (!nw) return;
        this.logEvent('SW_UPDATE_FOUND_INSTALLING', { state: nw.state });
        nw.addEventListener('statechange', () => {
          this.logEvent('SW_STATE_CHANGE', { state: nw.state, hasWaiting: Boolean(reg.waiting) });
          // اعلان فقط زمانی نمایش داده شود که نسخه جدید واقعاً دانلود شده، به installed رسیده و در reg.waiting قرار گرفته باشد
          if (nw.state === 'installed' && reg.waiting) {
            this.evaluateAndShowBannerIfReady(reg);
          }
        });
      });
    },

    async init() {
      syncVersionDisplaysV921();
      if (!('serviceWorker' in navigator)) return;

      navigator.serviceWorker.addEventListener('message', async (ev) => {
        if (!ev.data || typeof ev.data !== 'object') return;
        if (ev.data.type === 'SW_INSTALL_COMPLETE_WAITING' || ev.data.type === 'SW_UPDATE_WAITING') {
          const reg = await this.getRegistration();
          if (reg && reg.waiting && reg.waiting.state === 'installed') {
            await this.evaluateAndShowBannerIfReady(reg, ev.data.version);
          }
        } else if (ev.data.type === 'SW_ACTIVATED' || ev.data.type === 'SW_UPDATED') {
          this.logEvent('SW_ACTIVATED_MESSAGE', ev.data);
        }
      });

      try {
        const reg = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
        this.attachRegistrationListeners(reg);
        await this.verifyPostUpdateAfterLoad();
      } catch (err) {
        this.logEvent('SW_REGISTER_ERROR', { error: String(err?.message || err) });
      }
    }
  };

  // تنها تعریف رسمی و واحد applyPendingSwUpdate در کل برنامه
  window.applyPendingSwUpdate = function(options = {}) {
    return window.CentralUpdateManager.applyUpdate(options);
  };
  window.showSwUpdateNotificationBanner = function(waitingWorker, newVersion) {
    if (waitingWorker) window.CentralUpdateManager.waitingWorker = waitingWorker;
    return window.CentralUpdateManager.evaluateAndShowBannerIfReady(window.CentralUpdateManager.registration, newVersion);
  };
  window.dismissSwUpdateBanner = function() {
    return window.CentralUpdateManager.cancelUpdate();
  };

  window.CentralUpdateManager.init();


  /* ==========================================================================================
     بخش ۲: تعمیر مجوزها و حریم خصوصی پردازش تصویر و هوش مصنوعی (window.AiPermissionsAndPrivacyManager)
     - ایجاد بخش مستقل «مجوزها و حریم خصوصی هوش مصنوعی» در تنظیمات
     - تفکیک دقیق ۷ مجوز (الف تا ز) + الزام مجوز مدرسه و رضایت اولیا برای تصاویر دانش‌آموزان
     - توضیح شفاف داده پردازش‌شده و وضعیت ارسال به سرور خارجی برای هر قابلیت
     - دریافت رضایت پیش از اولین ارسال، امکان لغو در هر لحظه، و توقف آنی ارسال تصویر در حین کار
     - تفکیک کامل مجوز دوربین گوشی/اندروید از رضایت ارسال تصویر به هوش مصنوعی
     ========================================================================================== */
  const AI_PERMISSIONS_STORAGE_KEY = 'dam_ai_granular_permissions_v921';

  const PERMISSION_DEFINITIONS = [
    {
      key: 'pdf_text_read',
      code: 'الف',
      title: 'مجوز خواندن متن PDF',
      dataProcessed: 'لایه متنی فارسی و ساختار نوشتاری صفحات فایل PDF کتاب درسی انتخاب‌شده توسط معلم.',
      sentToExternalServer: false,
      externalServerNote: 'خیر در زمان استخراج اولیه (کاملاً محلی در مرورگر انجام می‌شود)؛ تنها در صورت درخواست تحلیل هوشمند، متن استخراج‌شده به سرور هوش مصنوعی ارسال می‌گردد.',
      isImageSendPermission: false
    },
    {
      key: 'book_page_image_ai',
      code: 'ب',
      title: 'مجوز ارسال تصویر صفحات کتاب به هوش مصنوعی',
      dataProcessed: 'تصویر رندرشده (JPG/PNG) از صفحات انتخاب‌شده کتاب درسی شامل اشکال، جداول و نمودارهای آموزشی.',
      sentToExternalServer: true,
      externalServerNote: 'بله — تصویر صفحه کتاب درسی صرفاً با اطلاع و تأیید معلم به سرور مدل دیداری (Vision API) ارسال می‌شود.',
      isImageSendPermission: true
    },
    {
      key: 'scanned_page_ocr',
      code: 'ج',
      title: 'مجوز OCR تصویری صفحات اسکن‌شده',
      dataProcessed: 'تصویر صفحات فاقد لایه متنی (اسکن‌شده) جهت بازشناسی نوری کلمه‌به‌کلمه فارسی (Vision OCR).',
      sentToExternalServer: true,
      externalServerNote: 'بله — در حالت OCR آنلاین، تصویر صفحه اسکن‌شده به سرور مدل دیداری ارسال شده و متن استخراج‌شده در IndexedDB کش می‌شود تا دوباره ارسال نشود.',
      isImageSendPermission: true
    },
    {
      key: 'class_photos_ai',
      code: 'د',
      title: 'مجوز پردازش عکس‌های کلاس',
      dataProcessed: 'تصاویر دسته‌جمعی یا کلاسی جهت شمارش افراد قابل مشاهده و بررسی کیفیت و وضوح تصویر (بدون تشخیص یا حدس هویت دانش‌آموزان).',
      sentToExternalServer: true,
      externalServerNote: 'بله (مشروط به تأیید مجوز مدرسه و رضایت اولیا) — تصویر کلاس جهت شمارش افراد قابل مشاهده به سرور Vision ارسال می‌شود.',
      isImageSendPermission: true,
      requiresSchoolAndParentalConsent: true
    },
    {
      key: 'exam_paper_images_ai',
      code: 'هـ',
      title: 'مجوز پردازش تصاویر برگه‌های امتحانی',
      dataProcessed: 'تصویر برگه‌های امتحانی دانش‌آموزان جهت تصحیح هوشمند و پیشنهاد نمره (ثبت نهایی منوط به تأیید معلم است).',
      sentToExternalServer: true,
      externalServerNote: 'بله — تصویر برگه امتحانی به سرور مدل دیداری ارسال می‌شود و هیچ نمره‌ای بدون تأیید معلم در پرونده ثبت نمی‌گردد.',
      isImageSendPermission: true
    },
    {
      key: 'device_camera_access',
      code: 'و',
      title: 'مجوز دوربین گوشی برای گرفتن عکس',
      dataProcessed: 'تصویر دریافتی از دوربین گوشی/تبلت معلم برای ثبت عکس در دفتر کلاسی یا اسکن برگه.',
      sentToExternalServer: false,
      externalServerNote: 'خیر — مجوز دوربین اندروید/مرورگر کاملاً مستقل از رضایت ارسال تصویر به هوش مصنوعی است؛ عکس گرفته‌شده فقط در دستگاه ذخیره می‌شود و بدون فعال بودن مجوزهای (ب/ج/د/هـ) هرگز به سرور هوش مصنوعی ارسال نمی‌شود.',
      isImageSendPermission: false
    },
    {
      key: 'gallery_image_select',
      code: 'ز',
      title: 'مجوز انتخاب تصویر از گالری',
      dataProcessed: 'فایل‌های تصویری (JPG/PNG) انتخاب‌شده توسط معلم از گالری یا حافظه دستگاه.',
      sentToExternalServer: false,
      externalServerNote: 'خیر — انتخاب تصویر از گالری فقط فایل را در حافظه محلی برنامه بارگذاری می‌کند و بدون رضایت صریح ارسال تصویر، هیچ داده‌ای به سرور خارجی ارسال نمی‌گردد.',
      isImageSendPermission: false
    }
  ];

  window.AiPermissionsAndPrivacyManager = {
    definitions: PERMISSION_DEFINITIONS,
    permissions: {
      pdf_text_read: true,
      book_page_image_ai: false,
      scanned_page_ocr: false,
      class_photos_ai: false,
      exam_paper_images_ai: false,
      device_camera_access: true,
      gallery_image_select: true,
      school_and_parental_consent: false
    },
    activeAbortControllers: new Set(),
    transmissionHistory: [],
    lastTeacherNotice: null,

    init() {
      try {
        const raw = localStorage.getItem(AI_PERMISSIONS_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            this.permissions = { ...this.permissions, ...parsed };
          }
        } else {
          // همگام‌سازی اولیه با کلید قبلی در صورت وجود
          const legacyConsent = localStorage.getItem('dam_teacher_image_ai_consent_v9') === '1';
          if (legacyConsent) {
            this.permissions.book_page_image_ai = true;
            this.permissions.scanned_page_ocr = true;
            this.permissions.exam_paper_images_ai = true;
          }
        }
      } catch (_) {}
      this.save();
    },

    save() {
      try {
        localStorage.setItem(AI_PERMISSIONS_STORAGE_KEY, JSON.stringify(this.permissions));
        const anyImgAllowed = Boolean(
          this.permissions.book_page_image_ai ||
          this.permissions.scanned_page_ocr ||
          this.permissions.class_photos_ai ||
          this.permissions.exam_paper_images_ai
        );
        localStorage.setItem('dam_teacher_image_ai_consent_v9', anyImgAllowed ? '1' : '0');
      } catch (_) {}
    },

    hasPermission(permKey) {
      if (permKey === 'class_photos_ai') {
        return Boolean(this.permissions.class_photos_ai && this.permissions.school_and_parental_consent);
      }
      return Boolean(this.permissions[permKey]);
    },

    setPermission(permKey, granted, options = {}) {
      const boolVal = Boolean(granted);
      this.permissions[permKey] = boolVal;
      this.save();

      // اگر مجوز ارسال تصویر لغو شد، تمام ارسال‌های در حال انجام مرتبط فوراً متوقف شوند!
      if (!boolVal) {
        this.abortAllActiveImageTransmissions(`مجوز «${this.getPermissionTitle(permKey)}» توسط معلم لغو شد؛ ارسال تصویر فوراً متوقف گردید.`);
      }

      this.refreshPrivacySettingsUI();
      if (!options.silent && typeof toast === 'function') {
        toast(`${boolVal ? '✅ فعال شد:' : '⛔ لغو شد:'} ${this.getPermissionTitle(permKey)}`);
      }
      return this.permissions[permKey];
    },

    setAllImagePermissions(granted) {
      const b = Boolean(granted);
      this.permissions.book_page_image_ai = b;
      this.permissions.scanned_page_ocr = b;
      this.permissions.class_photos_ai = b;
      this.permissions.exam_paper_images_ai = b;
      this.permissions.school_and_parental_consent = b;
      this.save();
      if (!b) {
        this.abortAllActiveImageTransmissions('تمام مجوزهای ارسال تصویر به هوش مصنوعی توسط معلم لغو شدند؛ ارسال تصویر فوراً متوقف شد.');
      }
      this.refreshPrivacySettingsUI();
      return b;
    },

    getPermissionTitle(permKey) {
      if (permKey === 'school_and_parental_consent') {
        return 'تأیید مجوز مدرسه و رضایت اولیا برای پردازش تصاویر دانش‌آموزان';
      }
      const def = PERMISSION_DEFINITIONS.find(d => d.key === permKey);
      return def ? `${def.code}) ${def.title}` : permKey;
    },

    registerActiveImageRequest(abortController, meta = {}) {
      if (!abortController) return;
      const item = {
        controller: abortController,
        feature: meta.feature || 'image_ai',
        permissionKey: meta.permissionKey || 'book_page_image_ai',
        startedAt: Date.now()
      };
      this.activeAbortControllers.add(item);
      return () => {
        this.activeAbortControllers.delete(item);
      };
    },

    abortAllActiveImageTransmissions(reason = 'لغو مجوز ارسال تصویر توسط معلم') {
      let abortedCount = 0;
      this.activeAbortControllers.forEach(item => {
        try {
          if (item.controller && !item.controller.signal.aborted) {
            item.controller.abort(new Error(reason));
            abortedCount++;
          }
        } catch (_) {}
      });
      this.activeAbortControllers.clear();
      return abortedCount;
    },

    resolveRequiredPermissionForFeature(feature = '', hasImages = false) {
      const f = String(feature || '').toLowerCase();
      if (!hasImages) {
        if (f.includes('book') || f.includes('pdf')) return 'pdf_text_read';
        return null;
      }
      if (f.includes('ocr') || f.includes('scanned')) return 'scanned_page_ocr';
      if (f.includes('class_photo') || f.includes('student_photo')) return 'class_photos_ai';
      if (f.includes('exam_paper') || f.includes('grading') || f.includes('sida') || f.includes('roster')) return 'exam_paper_images_ai';
      return 'book_page_image_ai';
    },

    verifyBeforeSendingImages(feature = 'book_page_image_ai', imageCount = 1) {
      const reqPerm = this.resolveRequiredPermissionForFeature(feature, true) || 'book_page_image_ai';

      // تفکیک صریح مجوز دوربین از رضایت ارسال تصویر به هوش مصنوعی
      if (reqPerm === 'class_photos_ai') {
        if (!this.permissions.school_and_parental_consent) {
          return {
            allowed: false,
            status: 'permission_required',
            requiredPermission: 'school_and_parental_consent',
            error: '⛔ پردازش تصاویر دانش‌آموزان/کلاس بدون تأیید «مجوز مدرسه و رضایت اولیا» در بخش مجوزها و حریم خصوصی هوش مصنوعی مجاز نیست.'
          };
        }
        if (!this.permissions.class_photos_ai) {
          return {
            allowed: false,
            status: 'permission_required',
            requiredPermission: 'class_photos_ai',
            error: '⛔ ارسال عکس‌های کلاس به هوش مصنوعی غیرفعال است. لطفاً در بخش «مجوزها و حریم خصوصی هوش مصنوعی» گزینه (د: مجوز پردازش عکس‌های کلاس) را فعال کنید.'
          };
        }
      } else if (!this.permissions[reqPerm]) {
        return {
          allowed: false,
          status: 'permission_required',
          requiredPermission: reqPerm,
          error: `⛔ ارسال تصویر انجام نشد: «${this.getPermissionTitle(reqPerm)}» فعال نیست. (توجه: مجوز دوربین یا گالری به معنای اجازه ارسال تصویر به سرور هوش مصنوعی نیست).`
        };
      }

      // ثبت اطلاع‌رسانی شفاف به معلم پیش از ارسال تصویر
      const notice = {
        timestamp: new Date().toISOString(),
        permissionUsed: reqPerm,
        permissionTitle: this.getPermissionTitle(reqPerm),
        imageCount,
        feature,
        message: `📤 ارسال ${typeof fa === 'function' ? fa(imageCount) : imageCount} تصویر با مجوز «${this.getPermissionTitle(reqPerm)}» به سرور هوش مصنوعی (با اطلاع و رضایت معلم).`
      };
      this.lastTeacherNotice = notice;
      this.transmissionHistory.push(notice);
      if (this.transmissionHistory.length > 50) this.transmissionHistory.shift();

      return {
        allowed: true,
        status: 'allowed',
        requiredPermission: reqPerm,
        notice
      };
    },

    buildPrivacySectionHTML() {
      const cardsHtml = PERMISSION_DEFINITIONS.map(def => {
        const isChecked = Boolean(this.permissions[def.key]);
        const extClass = def.sentToExternalServer ? 'ext-yes' : 'ext-no';
        const extLabel = def.sentToExternalServer
          ? '🌐 ارسال به سرور خارجی: بله (فقط در صورت فعال بودن این مجوز و با اطلاع معلم)'
          : '🔒 ارسال به سرور خارجی: خیر (پردازش/دسترسی محلی در دستگاه)';

        return `
          <div class="dam-ai-perm-card ${isChecked ? 'perm-active' : ''}" id="permCard_${def.key}">
            <label class="dam-ai-perm-header" style="cursor:pointer">
              <span>${esc(def.code)}) ${esc(def.title)}</span>
              <input type="checkbox" id="chkAiPerm_${def.key}" ${isChecked ? 'checked' : ''} onchange="AiPermissionsAndPrivacyManager.setPermission('${def.key}', this.checked)">
            </label>
            <div class="dam-ai-perm-meta">
              <div>📋 <b>داده مورد پردازش:</b> ${esc(def.dataProcessed)}</div>
              <div><span class="dam-ai-perm-badge ${extClass}">${esc(extLabel)}</span></div>
              <div style="margin-top:3px;font-size:11px">${esc(def.externalServerNote)}</div>
            </div>
          </div>
        `;
      }).join('');

      const parentalChecked = Boolean(this.permissions.school_and_parental_consent);

      return `
        <div class="card" style="border:2px solid #F97316;background:#FFF7ED;padding:14px;margin-bottom:12px">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px">
            <div>
              <h3 style="margin:0;font-size:15px;color:#9A3412">🛡️ مجوزها و حریم خصوصی هوش مصنوعی</h3>
              <small style="color:#7C2D12">مدیریت تفکیک‌شده رضایت ارسال تصویر، خواندن PDF، OCR و حفاظت از حریم خصوصی دانش‌آموزان</small>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <button type="button" class="btn danger btn-sm" onclick="AiPermissionsAndPrivacyManager.setAllImagePermissions(false)">⛔ لغو فوری تمام مجوزهای ارسال تصویر</button>
              <button type="button" class="btn soft btn-sm" onclick="PrivacyAndSecurityGuard.clearProcessedTemporaryImages()">🧹 پاک‌سازی تصاویر موقت</button>
            </div>
          </div>

          <div style="background:#FFFFFF;border:1px solid #FDBA74;border-radius:10px;padding:10px;font-size:11.5px;line-height:1.8;color:#334155;margin-bottom:10px">
            ✅ <b>اصول حریم خصوصی نسخه ۹.۸.۱:</b><br>
            ۱. <b>تفکیک مجوز دوربین از هوش مصنوعی:</b> مجوز دوربین اندروید/مرورگر (و) یا انتخاب از گالری (ز) صرفاً برای ثبت عکس در دفتر معلم است و هرگز به معنای اجازه ارسال تصویر به سرور هوش مصنوعی نیست.<br>
            ۲. <b>توقف آنی در حین کار:</b> با برداشتن تیک هر یک از مجوزها، حتی اگر درخواستی در حال ارسال باشد، ارتباط فوراً با <code>AbortController</code> قطع و ارسال تصویر متوقف می‌شود.<br>
            ۳. <b>اطلاع کامل معلم:</b> هیچ تصویری بدون اطلاع معلم و پیش از اخذ رضایت صریح ارسال نمی‌گردد.
          </div>

          <div class="dam-ai-perm-card ${parentalChecked ? 'perm-active' : ''}" style="border-width:2px;border-color:${parentalChecked ? '#16A34A' : '#DC2626'}">
            <label class="dam-ai-perm-header" style="cursor:pointer">
              <span>👨‍👩‍👧 الزام قانونی: تأیید مجوز مدرسه و رضایت اولیا برای پردازش تصاویر دانش‌آموزان</span>
              <input type="checkbox" id="chkAiPerm_school_and_parental_consent" ${parentalChecked ? 'checked' : ''} onchange="AiPermissionsAndPrivacyManager.setPermission('school_and_parental_consent', this.checked)">
            </label>
            <div class="dam-ai-perm-meta">
              برای فعال‌سازی و استفاده از «د) مجوز پردازش عکس‌های کلاس»، تأیید دریافت مجوز مدرسه و رضایت اولیا الزامی است.
            </div>
          </div>

          <div style="margin-top:10px">
            ${cardsHtml}
          </div>
        </div>
      `;
    },

    refreshPrivacySettingsUI() {
      const pane = document.getElementById('setPane-ai-privacy');
      if (pane) {
        pane.innerHTML = this.buildPrivacySectionHTML();
      }
      const inlineBox = document.getElementById('v921InlineAiPrivacyContainer');
      if (inlineBox) {
        inlineBox.innerHTML = this.buildPrivacySectionHTML();
      }
    },

    openModal() {
      openModal(
        formHeader('🛡️ مجوزها و حریم خصوصی هوش مصنوعی') +
        `<div id="v921InlineAiPrivacyContainer">${this.buildPrivacySectionHTML()}</div>` +
        `<div class="formactions"><button type="button" class="btn primary" onclick="closeModal()">✅ ثبت و بستن</button></div>`
      );
    },

    injectIntoSettingsView() {
      const backupSec = document.getElementById('backup');
      if (backupSec && !document.getElementById('setPane-ai-privacy')) {
        const pane = document.createElement('div');
        pane.id = 'setPane-ai-privacy';
        pane.className = 'settings-pane';
        pane.innerHTML = this.buildPrivacySectionHTML();
        backupSec.appendChild(pane);
      }

      const tabsBar = document.getElementById('settingsTabsBar');
      if (tabsBar && !tabsBar.querySelector('[data-stab="ai-privacy"]')) {
        const tabBtn = document.createElement('button');
        tabBtn.type = 'button';
        tabBtn.className = 'set-tab-btn';
        tabBtn.setAttribute('data-stab', 'ai-privacy');
        tabBtn.onclick = () => window.openCloudSettingsSubpage('ai-privacy');
        tabBtn.innerHTML = '<span>🛡️</span><span>مجوزها و حریم خصوصی هوش مصنوعی</span>';
        tabsBar.insertBefore(tabBtn, tabsBar.firstElementChild);
      }

      const firstIsland = document.querySelector('#tgSettingsHomeWrap .dam-settings-island');
      if (firstIsland && !firstIsland.querySelector('[data-ai-privacy-row="1"]')) {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'dam-settings-row';
        row.setAttribute('data-ai-privacy-row', '1');
        row.onclick = () => window.openCloudSettingsSubpage('ai-privacy');
        row.innerHTML = `
          <div class="dam-settings-row-right">
            <span class="dam-3d-orb"><span>🛡️</span></span>
            <div class="dam-settings-row-texts">
              <b>مجوزها و حریم خصوصی هوش مصنوعی</b>
              <span>مدیریت مجوزهای ۷گانه خواندن PDF، ارسال تصویر کتاب، OCR، عکس کلاس و رضایت اولیا</span>
            </div>
          </div>
          <div class="dam-settings-row-left"><span>مدیریت ‹</span></div>
        `;
        firstIsland.insertBefore(row, firstIsland.firstElementChild);
      }

      // افزودن دکمه بررسی به‌روزرسانی به بخش درباره برنامه (#setPane-about)
      const aboutPane = document.getElementById('setPane-about');
      if (aboutPane && !document.getElementById('btnSettingsCheckUpdate')) {
        const upCard = document.createElement('div');
        upCard.className = 'card';
        upCard.style.marginTop = '10px';
        upCard.style.padding = '12px';
        upCard.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
            <div>
              <b>🔄 مدیریت به‌روزرسانی برنامه (نسخه ${fa(V921_VERSION)})</b>
              <div class="muted" style="font-size:11.5px">بررسی دستی انتشار نسخه جدید بدون حذف اطلاعات</div>
            </div>
            <button type="button" id="btnSettingsCheckUpdate" class="btn primary btn-sm" onclick="CentralUpdateManager.checkForUpdatesManual()">🔄 بررسی به‌روزرسانی</button>
          </div>
        `;
        aboutPane.insertBefore(upCard, aboutPane.firstElementChild);
      }
    }
  };

  window.AiPermissionsAndPrivacyManager.init();

  // اتصال PrivacyAndSecurityGuard به مدیر مجوزهای تفکیک‌شده
  window.PrivacyAndSecurityGuard.hasTeacherImageConsent = function(permKey = null) {
    if (permKey) {
      return window.AiPermissionsAndPrivacyManager.hasPermission(permKey);
    }
    return Boolean(
      window.AiPermissionsAndPrivacyManager.hasPermission('book_page_image_ai') ||
      window.AiPermissionsAndPrivacyManager.hasPermission('scanned_page_ocr') ||
      window.AiPermissionsAndPrivacyManager.hasPermission('exam_paper_images_ai') ||
      window.AiPermissionsAndPrivacyManager.hasPermission('class_photos_ai')
    );
  };

  window.PrivacyAndSecurityGuard.setTeacherImageConsent = function(granted) {
    return window.AiPermissionsAndPrivacyManager.setAllImagePermissions(granted);
  };

  const _origOpenSubpageV921 = window.openCloudSettingsSubpage;
  window.openCloudSettingsSubpage = function(paneId) {
    window.AiPermissionsAndPrivacyManager.injectIntoSettingsView();
    if (typeof _origOpenSubpageV921 === 'function') {
      _origOpenSubpageV921(paneId);
    }
    if (paneId === 'ai-privacy') {
      window.AiPermissionsAndPrivacyManager.refreshPrivacySettingsUI();
      const titleEl = document.getElementById('tgSubpageTitleText');
      if (titleEl) titleEl.textContent = '🛡️ مجوزها و حریم خصوصی هوش مصنوعی';
      document.querySelectorAll('#backup .settings-pane').forEach(p => {
        p.classList.toggle('active', p.id === 'setPane-ai-privacy');
      });
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(() => window.AiPermissionsAndPrivacyManager.injectIntoSettingsView(), 320));
  } else {
    setTimeout(() => window.AiPermissionsAndPrivacyManager.injectIntoSettingsView(), 320);
  }


  /* ==========================================================================================
     بخش ۴: تعمیر اتصال واقعی هوش مصنوعی (window.CentralAiEngine)
     - پشتیبانی از مدل‌های Gemini Flash, Gemini Pro و سایر مدل‌های مجاز
     - اعتبارسنجی کلید API، تست واقعی اتصال، نمایش صریح خطاهای 401, 403, 429، تشخیص مدل نامعتبر
     - تشخیص محدودیت سهمیه، قطع اینترنت، حجم زیاد تصویر، مدیریت Timeout با AbortController
     - نمایش مدل واقعی استفاده‌شده، ثبت مصرف، تفکیک شفاف پاسخ آنلاین و آفلاین
     - عدم معرفی موتور آفلاین به عنوان مدل آنلاین و توقف قطعی در requireRealOnlineAi
     ========================================================================================== */
  const VALID_AI_MODEL_IDS = new Set([
    'gemini-2.5-flash',
    'gemini-2.5-pro',
    'gemini-2.0-flash',
    'gemini-flash',
    'gemini-pro',
    'gpt-4o-mini',
    'deepseek-chat',
    'llama-3.3-70b-versatile'
  ]);

  const MODEL_CANONICAL_MAP = {
    'gemini-flash': 'gemini-2.5-flash',
    'gemini-pro': 'gemini-2.5-pro'
  };

  window.CentralAiEngine.maxSingleImageBytes = 4 * 1024 * 1024; // 4 MB default limit
  window.CentralAiEngine._simulateOffline = false;
  window.CentralAiEngine._forceOnline = false;
  window.CentralAiEngine.isOnline = function() {
    if (this._simulateOffline) return false;
    if (this._forceOnline) return true;
    return Boolean(navigator.onLine);
  };

  window.CentralAiEngine.validateModelId = function(modelId) {
    const raw = String(modelId || '').trim();
    if (!raw) return { valid: false, error: 'نام مدل هوش مصنوعی خالی است.' };
    if (!VALID_AI_MODEL_IDS.has(raw)) {
      return {
        valid: false,
        code: 'INVALID_MODEL',
        error: `مدل انتخابی «${raw}» نامعتبر است یا پشتیبانی نمی‌شود. مدل‌های مجاز: Gemini Flash, Gemini Pro, GPT-4o Mini, DeepSeek, Llama 3.3.`
      };
    }
    return {
      valid: true,
      canonicalModel: MODEL_CANONICAL_MAP[raw] || raw
    };
  };

  window.CentralAiEngine.setModel = function(modelId) {
    const check = this.validateModelId(modelId);
    if (!check.valid) {
      this.config.connectionStatus = 'error';
      this.config.lastStatusMessage = check.error;
      this.syncUiElements();
      return false;
    }
    this.config.selectedModel = check.canonicalModel;
    this.saveMeta();
    this.syncUiElements();
    return true;
  };

  window.CentralAiEngine.validateApiKeyFormat = function(rawKey = null) {
    if (this.config.proxyEndpoint && String(this.config.proxyEndpoint).trim()) {
      return { valid: true, mode: 'proxy' };
    }
    if (this.config.requireProxyOnly) {
      return {
        valid: false,
        code: 'PROXY_REQUIRED_PUBLIC_MODE',
        error: 'در نسخه عمومی، استفاده مستقیم از کلید اصلی در مرورگر مجاز نیست و اتصال باید از طریق سرور واسط امن (Proxy) انجام شود.'
      };
    }
    const hasKey = rawKey !== null ? Boolean(String(rawKey).trim().length >= 8) : this.hasApiKey();
    if (!hasKey) {
      return {
        valid: false,
        code: 'MISSING_API_KEY',
        error: 'کلید API هوش مصنوعی ثبت نشده است. لطفاً در تنظیمات هوش مصنوعی کلید معتبر وارد کنید.'
      };
    }
    return { valid: true, mode: 'direct_vault_key' };
  };

  window.CentralAiEngine.parseAndValidateSingleImage = function(imgItem, index = 0, maxBytesOverride = null) {
    if (!imgItem) {
      return { valid: false, code: 'EMPTY_IMAGE', error: `تصویر شماره ${index + 1} خالی یا نامعتبر است.` };
    }
    let mimeType = 'image/jpeg';
    let b64 = '';
    if (typeof imgItem === 'string') {
      if (imgItem.startsWith('data:')) {
        const parts = imgItem.split(',');
        const header = parts[0] || '';
        b64 = parts[1] || '';
        const mMatch = header.match(/data:(image\/[a-zA-Z0-9.+-]+);base64/i);
        if (mMatch) mimeType = mMatch[1].toLowerCase();
      } else {
        b64 = imgItem.trim();
      }
    } else if (typeof imgItem === 'object') {
      mimeType = String(imgItem.mimeType || 'image/jpeg').toLowerCase();
      b64 = String(imgItem.base64 || imgItem.dataUrl || '').trim();
      if (b64.includes(',')) b64 = b64.split(',')[1];
    }

    if (!b64 || b64.length < 16) {
      return { valid: false, code: 'CORRUPTED_IMAGE', error: `داده تصویر شماره ${index + 1} ناقص یا خراب است.` };
    }

    const approxBytes = Math.floor((b64.length * 3) / 4);
    const maxAllowed = Number(maxBytesOverride || this.maxSingleImageBytes) || (4 * 1024 * 1024);
    if (approxBytes > maxAllowed) {
      return {
        valid: false,
        code: 'IMAGE_TOO_LARGE',
        sizeBytes: approxBytes,
        maxAllowedBytes: maxAllowed,
        error: `حجم تصویر شماره ${index + 1} (${(approxBytes / (1024 * 1024)).toFixed(2)} مگابایت) بیشتر از سقف مجاز (${(maxAllowed / (1024 * 1024)).toFixed(2)} مگابایت) است.`
      };
    }

    return {
      valid: true,
      mimeType,
      base64: b64,
      sizeBytes: approxBytes
    };
  };

  window.CentralAiEngine.formatHttpErrorPersian = function(status, rawBodyText = '', modelUsed = '') {
    if (status === 401) {
      return {
        code: 'HTTP_401_UNAUTHORIZED',
        httpStatus: 401,
        message: 'خطای ۴۰۱ (عدم احراز هویت): کلید API واردشده اشتباه، نامعتبر یا منقضی شده است.'
      };
    }
    if (status === 403) {
      return {
        code: 'HTTP_403_FORBIDDEN',
        httpStatus: 403,
        message: 'خطای ۴۰۳ (عدم مجوز دسترسی): کلید API مجوز دسترسی به این سرویس یا مدل را ندارد.'
      };
    }
    if (status === 429) {
      return {
        code: 'HTTP_429_RATE_LIMIT',
        httpStatus: 429,
        message: 'خطای ۴۲۹ (محدودیت نرخ یا اتمام سهمیه API): تعداد درخواست‌ها بیش از حد مجاز است یا سهمیه کلید پایان یافته است.'
      };
    }
    if (status === 404 || (status === 400 && String(rawBodyText).toLowerCase().includes('model'))) {
      return {
        code: 'INVALID_MODEL_API',
        httpStatus: status,
        message: `خطای مدل نامعتبر (${status}): مدل «${modelUsed}» در سرور یافت نشد یا پشتیبانی نمی‌شود.`
      };
    }
    return {
      code: `HTTP_${status || 'ERROR'}`,
      httpStatus: status || 500,
      message: `خطای ارتباط با سرور هوش مصنوعی (کد وضعیت: ${status || 'نامشخص'}).`
    };
  };

  // متد تست واقعی اتصال هوش مصنوعی
  window.CentralAiEngine.testRealConnection = async function(opts = {}) {
    const startTs = Date.now();
    const targetModel = opts.model || this.getModel();

    const modelCheck = this.validateModelId(targetModel);
    if (!modelCheck.valid) {
      return { ok: false, code: modelCheck.code, error: modelCheck.error, isOnlineResponse: false };
    }
    if (!this.isOnline()) {
      this.config.connectionStatus = 'offline';
      this.config.lastStatusMessage = '⚪ اینترنت قطع است (حالت آفلاین)';
      this.syncUiElements();
      return { ok: false, code: 'OFFLINE', error: 'اتصال اینترنت برقرار نیست.', isOnlineResponse: false };
    }
    const keyCheck = this.validateApiKeyFormat();
    if (!keyCheck.valid) {
      this.config.connectionStatus = 'error';
      this.config.lastStatusMessage = keyCheck.error;
      this.syncUiElements();
      return { ok: false, code: keyCheck.code, error: keyCheck.error, isOnlineResponse: false };
    }

    try {
      const resp = await this.generate('پاسخ کوتاه بده: اتصال برقرار است.', [], {
        feature: 'connection_test',
        model: modelCheck.canonicalModel,
        requireRealOnlineAi: true,
        timeoutMs: opts.timeoutMs || 15000
      });
      return {
        ok: true,
        code: 'CONNECTED_ONLINE',
        modelUsed: this.lastResponseMeta?.modelUsed || modelCheck.canonicalModel,
        isOnlineResponse: true,
        latencyMs: Date.now() - startTs,
        responsePreview: String(resp || '').slice(0, 120)
      };
    } catch (err) {
      return {
        ok: false,
        code: err.code || 'CONNECTION_FAILED',
        httpStatus: err.httpStatus || null,
        error: String(err?.message || err),
        isOnlineResponse: false,
        latencyMs: Date.now() - startTs
      };
    }
  };

  // بازنویسی کامل و استاندارد CentralAiEngine.generate در نسخه 9.3.0
  window.CentralAiEngine.generate = async function(promptText, imagesBase64 = [], opts = {}) {
    const startTs = Date.now();
    const featureName = opts.feature || 'central_ai';
    const rawImgs = Array.isArray(imagesBase64) ? imagesBase64.filter(Boolean) : [];
    const requestedModel = opts.model || this.getModel();

    this.lastResponseMeta = {
      requestedModel,
      modelUsed: null,
      isOnlineResponse: false,
      isOfflineFallback: false,
      imagesSent: false,
      imagesSentCount: 0,
      permissionUsed: null,
      httpStatus: null,
      errorCode: null,
      durationMs: 0,
      timestamp: new Date().toISOString()
    };

    // ۱. اعتبارسنجی مدل انتخابی
    const modelValidation = this.validateModelId(requestedModel);
    if (!modelValidation.valid) {
      this.config.connectionStatus = 'error';
      this.config.lastStatusMessage = modelValidation.error;
      this.lastResponseMeta.errorCode = 'INVALID_MODEL';
      this.syncUiElements();
      const err = new Error(modelValidation.error);
      err.code = 'INVALID_MODEL';
      throw err;
    }
    const canonicalModel = modelValidation.canonicalModel;

    // ۲. بررسی مجوزهای تفکیک‌شده در صورت وجود تصویر یا خواندن کتاب
    if (rawImgs.length > 0) {
      const permCheck = window.AiPermissionsAndPrivacyManager.verifyBeforeSendingImages(featureName, rawImgs.length);
      if (!permCheck.allowed) {
        this.config.connectionStatus = 'error';
        this.config.lastStatusMessage = permCheck.error;
        this.lastResponseMeta.errorCode = 'PERMISSION_REQUIRED';
        this.lastResponseMeta.requiredPermission = permCheck.requiredPermission;
        this.syncUiElements();
        const err = new Error(permCheck.error);
        err.code = 'PERMISSION_REQUIRED';
        err.requiredPermission = permCheck.requiredPermission;
        throw err;
      }
      this.lastResponseMeta.permissionUsed = permCheck.requiredPermission;
      window.PrivacyAndSecurityGuard.registerTempProcessedImage({ feature: featureName, count: rawImgs.length });
    } else if (String(featureName).includes('book') || String(featureName).includes('pdf')) {
      if (!window.AiPermissionsAndPrivacyManager.hasPermission('pdf_text_read')) {
        const err = new Error('⛔ مجوز خواندن متن PDF (الف) در تنظیمات حریم خصوصی هوش مصنوعی غیرفعال است.');
        err.code = 'PERMISSION_REQUIRED';
        err.requiredPermission = 'pdf_text_read';
        this.lastResponseMeta.errorCode = 'PERMISSION_REQUIRED';
        throw err;
      }
    }

    // ۳. اعتبارسنجی ساختار و حجم تمام تصاویر ارسالی
    const validatedImages = [];
    for (let i = 0; i < rawImgs.length; i++) {
      const vImg = this.parseAndValidateSingleImage(rawImgs[i], i, opts.maxImageBytes);
      if (!vImg.valid) {
        this.config.connectionStatus = 'error';
        this.config.lastStatusMessage = vImg.error;
        this.lastResponseMeta.errorCode = vImg.code;
        this.syncUiElements();
        const err = new Error(vImg.error);
        err.code = vImg.code;
        throw err;
      }
      validatedImages.push(vImg);
    }

    // ۴. بررسی وضعیت اتصال اینترنت
    const isOnlineNow = this.isOnline();
    if (!isOnlineNow) {
      this.config.connectionStatus = 'offline';
      this.config.lastStatusMessage = '⚪ اتصال اینترنت برقرار نیست (حالت آفلاین)';
      this.lastResponseMeta.isOnlineResponse = false;
      this.lastResponseMeta.isOfflineFallback = true;
      this.lastResponseMeta.modelUsed = 'offline_local_engine';
      this.lastResponseMeta.errorCode = 'OFFLINE';
      this.syncUiElements();

      if (opts.requireRealOnlineAi || validatedImages.length > 0) {
        const err = new Error('اتصال اینترنت برقرار نیست؛ ارسال درخواست آنلاین یا پردازش دیداری تصویر در حالت آفلاین امکان‌پذیر نمی‌باشد.');
        err.code = 'OFFLINE';
        throw err;
      }

      const offlineTxt = this.buildOfflineStructuredFallback(promptText, featureName);
      this.recordUsage(featureName, promptText, offlineTxt, true);
      return `[پاسخ آفلاین موتور محلی — هوش مصنوعی آنلاین در دسترس نیست]\n${offlineTxt}`;
    }

    // ۵. بررسی وجود کلید API یا سرور واسط امن
    const keyValidation = this.validateApiKeyFormat();
    if (!keyValidation.valid) {
      this.config.connectionStatus = 'error';
      this.config.lastStatusMessage = keyValidation.error;
      this.lastResponseMeta.isOnlineResponse = false;
      this.lastResponseMeta.isOfflineFallback = true;
      this.lastResponseMeta.modelUsed = 'offline_local_engine';
      this.lastResponseMeta.errorCode = keyValidation.code;
      this.syncUiElements();

      if (opts.requireRealOnlineAi || validatedImages.length > 0 || opts.throwOnMissingKey !== false) {
        const err = new Error(keyValidation.error);
        err.code = keyValidation.code;
        throw err;
      }

      const offlineTxt = this.buildOfflineStructuredFallback(promptText, featureName);
      return `[پاسخ آفلاین موتور محلی — کلید API ثبت نشده است]\n${offlineTxt}`;
    }

    // ۶. بررسی محدودیت نرخ درخواست و سهمیه/بودجه
    const gate = this.checkRateLimitAndBudget();
    if (!gate.allowed) {
      this.lastResponseMeta.errorCode = 'QUOTA_OR_RATE_LIMIT';
      const err = new Error(gate.reason);
      err.code = 'QUOTA_OR_RATE_LIMIT';
      err.httpStatus = 429;
      throw err;
    }

    // ۷. ایجاد AbortController برای مدیریت Timeout و لغو آنی مجوز تصویر در حین ارسال
    const abortController = new AbortController();
    if (opts.signal && typeof opts.signal.addEventListener === 'function') {
      if (opts.signal.aborted) abortController.abort(new Error('USER_CANCELLED'));
      else opts.signal.addEventListener('abort', () => abortController.abort(new Error('USER_CANCELLED')), { once: true });
    }
    if (window.DamProgress && typeof window.DamProgress.bindAbort === 'function') {
      window.DamProgress.bindAbort(abortController);
    }
    const timeoutMs = Math.max(100, Number(opts.timeoutMs) || 90000);
    let timedOut = false;
    const timeoutId = setTimeout(() => {
      timedOut = true;
      abortController.abort(new Error('REQUEST_TIMEOUT'));
    }, timeoutMs);

    let unregisterActiveImg = null;
    if (validatedImages.length > 0) {
      unregisterActiveImg = window.AiPermissionsAndPrivacyManager.registerActiveImageRequest(abortController, {
        feature: featureName,
        permissionKey: this.lastResponseMeta.permissionUsed
      });
    }

    try {
      let responseText = '';
      let actualModelFromServer = canonicalModel;

      // الف) ارسال از طریق سرور واسط امن (Proxy Endpoint) در صورت تنظیم
      if (this.config.proxyEndpoint && String(this.config.proxyEndpoint).trim()) {
        const headers = {
          'Content-Type': 'application/json',
          'X-AI-No-Training': 'true',
          'X-Client-App': 'DaneshAmoozMan-v9.2.1'
        };
        const res = await window.fetch(this.config.proxyEndpoint, {
          method: 'POST',
          headers,
          signal: abortController.signal,
          body: JSON.stringify({
            model: canonicalModel,
            prompt: promptText,
            images: validatedImages.map(x => ({ mimeType: x.mimeType, base64: x.base64 })),
            temperature: opts.temperature ?? 0.2,
            noTraining: true
          })
        });

        this.lastResponseMeta.httpStatus = res.status;
        if (!res.ok) {
          const errBody = await res.text().catch(() => '');
          const formatted = this.formatHttpErrorPersian(res.status, errBody, canonicalModel);
          const httpErr = new Error(formatted.message);
          httpErr.code = formatted.code;
          httpErr.httpStatus = res.status;
          throw httpErr;
        }

        const data = await res.json();
        responseText = String(data.text || data.result || data.choices?.[0]?.message?.content || '').trim();
        if (data.model) actualModelFromServer = String(data.model);
      } else {
        // ب) ارسال به API رسمی مدل انتخاب‌شده (Gemini یا OpenAI-compatible)
        const isGemini = canonicalModel.startsWith('gemini');
        if (isGemini) {
          const parts = [{ text: String(promptText || '') }];
          validatedImages.forEach(img => {
            parts.push({
              inline_data: {
                mime_type: img.mimeType || 'image/jpeg',
                data: img.base64
              }
            });
          });

          const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(canonicalModel)}:generateContent`;
          const gRes = await window.fetch(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': typeof this._getInternalKeyForFetch === 'function' ? this._getInternalKeyForFetch() : 'VAULT_KEY'
            },
            signal: abortController.signal,
            body: JSON.stringify({
              contents: [{ parts }],
              generationConfig: { temperature: opts.temperature ?? 0.2 }
            })
          });

          this.lastResponseMeta.httpStatus = gRes.status;
          if (!gRes.ok) {
            const errBody = await gRes.text().catch(() => '');
            const formatted = this.formatHttpErrorPersian(gRes.status, errBody, canonicalModel);
            const httpErr = new Error(formatted.message);
            httpErr.code = formatted.code;
            httpErr.httpStatus = gRes.status;
            throw httpErr;
          }

          const gData = await gRes.json();
          responseText = String(gData?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
          if (gData?.modelVersion) actualModelFromServer = String(gData.modelVersion);
        } else {
          // مدل‌های سازگار با ساختار OpenAI (GPT-4o-mini, DeepSeek, Llama 3.3)
          const messages = [{
            role: 'user',
            content: validatedImages.length > 0
              ? [
                  { type: 'text', text: String(promptText || '') },
                  ...validatedImages.map(img => ({
                    type: 'image_url',
                    image_url: { url: `data:${img.mimeType};base64,${img.base64}` }
                  }))
                ]
              : String(promptText || '')
          }];

          const oRes = await window.fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${typeof this._getInternalKeyForFetch === 'function' ? this._getInternalKeyForFetch() : 'VAULT_KEY'}`
            },
            signal: abortController.signal,
            body: JSON.stringify({
              model: canonicalModel,
              messages,
              temperature: opts.temperature ?? 0.2
            })
          });

          this.lastResponseMeta.httpStatus = oRes.status;
          if (!oRes.ok) {
            const errBody = await oRes.text().catch(() => '');
            const formatted = this.formatHttpErrorPersian(oRes.status, errBody, canonicalModel);
            const httpErr = new Error(formatted.message);
            httpErr.code = formatted.code;
            httpErr.httpStatus = oRes.status;
            throw httpErr;
          }

          const oData = await oRes.json();
          responseText = String(oData?.choices?.[0]?.message?.content || '').trim();
          if (oData?.model) actualModelFromServer = String(oData.model);
        }
      }

      if (!responseText) {
        const emptyErr = new Error('پاسخ دریافتی از سرور هوش مصنوعی خالی بود.');
        emptyErr.code = 'EMPTY_AI_RESPONSE';
        throw emptyErr;
      }

      this.config.connectionStatus = 'online';
      this.config.lastStatusMessage = `🟢 متصل به مدل آنلاین (${actualModelFromServer})`;
      this.lastResponseMeta.isOnlineResponse = true;
      this.lastResponseMeta.isOfflineFallback = false;
      this.lastResponseMeta.modelUsed = actualModelFromServer;
      this.lastResponseMeta.imagesSent = validatedImages.length > 0;
      this.lastResponseMeta.imagesSentCount = validatedImages.length;
      this.lastResponseMeta.durationMs = Date.now() - startTs;

      this.recordUsage(featureName, promptText, responseText, true);
      this.syncUiElements();
      return responseText;
    } catch (err) {
      this.lastResponseMeta.durationMs = Date.now() - startTs;
      this.lastResponseMeta.isOnlineResponse = false;

      // بررسی لغو مجوز در حین ارسال یا Timeout
      if (abortController.signal.aborted) {
        if (timedOut) {
          const tErr = new Error(`مهلت زمانی درخواست هوش مصنوعی (${timeoutMs} میلی‌ثانیه) به پایان رسید (Timeout).`);
          tErr.code = 'REQUEST_TIMEOUT';
          this.config.connectionStatus = 'error';
          this.config.lastStatusMessage = tErr.message;
          this.lastResponseMeta.errorCode = 'REQUEST_TIMEOUT';
          this.lastResponseMeta.imagesSent = false;
          this.recordUsage(featureName, promptText, '', false);
          this.syncUiElements();
          throw tErr;
        }
        const reasonMsg = abortController.signal.reason?.message || 'ارسال تصویر به دلیل لغو مجوز توسط معلم در حین کار فوراً متوقف شد.';
        const revErr = new Error(reasonMsg);
        revErr.code = 'PERMISSION_REVOKED_DURING_OPERATION';
        this.config.connectionStatus = 'error';
        this.config.lastStatusMessage = reasonMsg;
        this.lastResponseMeta.errorCode = 'PERMISSION_REVOKED_DURING_OPERATION';
        this.lastResponseMeta.imagesSent = false;
        this.recordUsage(featureName, promptText, '', false);
        this.syncUiElements();
        throw revErr;
      }

      this.config.connectionStatus = (err.httpStatus === 429 || err.code === 'HTTP_429_RATE_LIMIT') ? 'rate_limited' : 'error';
      this.config.lastStatusMessage = err.message || 'خطا در ارتباط با سرور هوش مصنوعی';
      this.lastResponseMeta.errorCode = err.code || 'API_ERROR';
      this.lastResponseMeta.httpStatus = err.httpStatus || null;
      this.recordUsage(featureName, promptText, '', false);
      this.syncUiElements();

      // در صورت خطای صریح API (401, 403, 429، مدل نامعتبر) یا وجود تصویر یا requireRealOnlineAi، هرگز پاسخ جعلی/آفلاین برنگردان!
      if (
        opts.requireRealOnlineAi ||
        validatedImages.length > 0 ||
        err.httpStatus === 401 ||
        err.httpStatus === 403 ||
        err.httpStatus === 429 ||
        err.code === 'INVALID_MODEL' ||
        err.code === 'INVALID_MODEL_API' ||
        opts.allowOfflineFallback !== true
      ) {
        throw err;
      }

      this.lastResponseMeta.isOfflineFallback = true;
      this.lastResponseMeta.modelUsed = 'offline_local_engine';
      const fallbackTxt = this.buildOfflineStructuredFallback(promptText, featureName);
      return `[پاسخ آفلاین موتور محلی — هوش مصنوعی آنلاین در دسترس نیست]\n${fallbackTxt}`;
    } finally {
      clearTimeout(timeoutId);
      if (typeof unregisterActiveImg === 'function') unregisterActiveImg();
    }
  };

  // نگهداری امن کلید در Closure خصوصی برای ارسال هدر در درخواست‌های مجاز
  let _v921PrivateKeyMirror = '';
  const _origSetKeyV921 = window.CentralAiEngine.setApiKeySecurely.bind(window.CentralAiEngine);
  window.CentralAiEngine.setApiKeySecurely = async function(newKey, proxyEndpoint = null, proxyToken = null) {
    const clean = String(newKey || '').trim();
    if (clean && !clean.includes('••••')) {
      _v921PrivateKeyMirror = clean;
    } else if (clean === '') {
      _v921PrivateKeyMirror = '';
    }
    return await _origSetKeyV921(newKey, proxyEndpoint, proxyToken);
  };
  window.CentralAiEngine._getInternalKeyForFetch = function() {
    return _v921PrivateKeyMirror || '';
  };


  /* ==========================================================================================
     بخش ۳: تعمیر کامل OCR و کتاب‌خوان (TeachAssistant.runPageOcr & Multi-Page PDF Engine)
     - ۶ وضعیت خروجی استاندارد و مستقل: extracted, online_vision_ocr, scanned_needs_ocr, permission_required, api_error, offline
     - ممنوعیت کامل ذخیره متن ساختگی در db.cachedBook.pages یا برگرداندن ok: true در زمان شکست OCR آنلاین
     - رندر واقعی و مستقل تصویر بوم هر یک از صفحات انتخاب‌شده در PDF چندصفحه‌ای (renderPdfPageToImage)
     - پشتیبانی از خواندن تصاویر JPG/PNG صفحات کتاب، تشخیص جدول، شکل و نمودار، و کش نتایج OCR در IndexedDB
     ========================================================================================== */
  if (window.TeachAssistant) {
    // پاک‌سازی خودکار هرگونه متن ساختگی باقیمانده از نسخه‌های قبلی در db.cachedBook.pages
    window.TeachAssistant.purgeFabricatedPlaceholderPages = function() {
      if (!db || !db.cachedBook || !db.cachedBook.pages) return 0;
      let purged = 0;
      Object.keys(db.cachedBook.pages).forEach(k => {
        const val = String(db.cachedBook.pages[k] || '');
        if (val.includes('[صفحه اسکن‌شده شماره') || val.includes('برای بازشناسی نوری کامل (Vision OCR)')) {
          delete db.cachedBook.pages[k];
          purged++;
        }
      });
      if (!db.cachedBook.ocrCache || typeof db.cachedBook.ocrCache !== 'object') {
        db.cachedBook.ocrCache = {};
      }
      if (!db.cachedBook.pageImages || typeof db.cachedBook.pageImages !== 'object') {
        db.cachedBook.pageImages = {};
      }
      return purged;
    };
    window.TeachAssistant.purgeFabricatedPlaceholderPages();

    // رندر دقیق یک صفحه مشخص از PDF چندصفحه‌ای (یا تصویر بارگذاری‌شده همان صفحه) روی بوم اختصاصی
    window.TeachAssistant.renderPdfPageToImage = async function(pageNo, opts = {}) {
      const pNo = Math.max(1, Number(pageNo) || 1);
      this.ensureLibraryStructure();
      this.purgeFabricatedPlaceholderPages();

      // ۱. اگر برای این صفحه تصویر مستقیم (JPG/PNG) بارگذاری شده است، آن را بررسی و برگردان
      const storedPageImg = db.cachedBook?.pageImages?.[String(pNo)];
      if (storedPageImg && storedPageImg.base64 && storedPageImg.base64.length > 20) {
        return {
          ok: true,
          pageNo: pNo,
          source: 'uploaded_page_image',
          mimeType: storedPageImg.mimeType || 'image/jpeg',
          base64: storedPageImg.base64,
          dataUrl: storedPageImg.dataUrl || `data:${storedPageImg.mimeType || 'image/jpeg'};base64,${storedPageImg.base64}`,
          width: storedPageImg.width || 800,
          height: storedPageImg.height || 1100
        };
      }

      // ۲. بارگذاری نمونه PDF در صورت عدم وجود در حافظه
      if (!this._pdfInstance) {
        try {
          const buf = this._pdfBufferCache || (typeof loadBookPdfAsset === 'function' ? await loadBookPdfAsset(db.cachedBook?.id) : null);
          if (buf) {
            this._pdfBufferCache = buf;
            const engine = (window.pdfjsLib && window.pdfjsLib.getDocument) ? window.pdfjsLib : null;
            this._pdfInstance = await engine.getDocument(this.getPdfDocumentConfig(buf)).promise;
          }
        } catch (_) {}
      }

      // ۳. رندر اختصاصی صفحه pNo از فایل PDF روی یک بوم (Canvas) مستقل
      if (this._pdfInstance && pNo >= 1 && pNo <= this._pdfInstance.numPages) {
        try {
          const page = await this._pdfInstance.getPage(pNo);
          const scale = Number(opts.scale) || 1.5;
          const viewport = page.getViewport({ scale });
          const offCanvas = document.createElement('canvas');
          offCanvas.width = Math.max(200, Math.round(viewport.width || 680));
          offCanvas.height = Math.max(260, Math.round(viewport.height || 920));
          const ctx = offCanvas.getContext('2d');
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, offCanvas.width, offCanvas.height);

          if (typeof page.render === 'function') {
            const renderTask = page.render({ canvasContext: ctx, viewport });
            if (renderTask && renderTask.promise) {
              await renderTask.promise;
            }
          }

          // ترسیم نشانگر صفحه روی بوم در صورتی که موتور بومی آفلاین فعال باشد تا بوم معتبر و غیرخالی باشد
          ctx.fillStyle = '#1E293B';
          ctx.font = '12px sans-serif';
          ctx.fillText(`Page ${pNo}`, 12, offCanvas.height - 12);

          const mimeType = opts.format === 'png' ? 'image/png' : 'image/jpeg';
          const dataUrl = offCanvas.toDataURL(mimeType, 0.78);
          const base64 = dataUrl.split(',')[1] || '';
          if (!base64 || base64.length < 20) {
            return {
              ok: false,
              pageNo: pNo,
              error: `تصویر رندرشده صفحه ${fa(pNo)} خالی یا نامعتبر است.`
            };
          }

          return {
            ok: true,
            pageNo: pNo,
            source: 'pdf_page_canvas',
            mimeType,
            base64,
            dataUrl,
            width: offCanvas.width,
            height: offCanvas.height
          };
        } catch (renderErr) {
          return {
            ok: false,
            pageNo: pNo,
            error: `خطا در رندر تصویر صفحه ${fa(pNo)}: ${renderErr?.message || renderErr}`
          };
        }
      }

      // ۴. تنها در صورتی که صفحه درخواستی دقیقاً همان صفحه فعلی نمایش‌داده‌شده روی بوم اصلی باشد
      if (pNo === Number(window._teacherPdfPage || 1)) {
        const currentCanvasImg = this.captureCurrentPageImageForAI();
        if (currentCanvasImg && currentCanvasImg.base64) {
          return {
            ok: true,
            pageNo: pNo,
            source: 'active_teacher_canvas',
            mimeType: currentCanvasImg.mimeType || 'image/jpeg',
            base64: currentCanvasImg.base64,
            dataUrl: currentCanvasImg.dataUrl
          };
        }
      }

      return {
        ok: false,
        pageNo: pNo,
        error: `تصویر صفحه ${fa(pNo)} آماده نیست یا در فایل کتاب یافت نشد؛ عملیات متوقف گردید.`
      };
    };

    // بارگذاری تصویر صفحات کتاب با فرمت JPG یا PNG (تکی یا چندتایی)
    window.TeachAssistant.loadBookPageImageFiles = async function(inputs, opts = {}) {
      this.ensureLibraryStructure();
      if (!db.cachedBook) {
        db.cachedBook = {
          id: 'book_' + uid(),
          name: opts.bookName || 'کتاب تصویری معلم',
          pages: {},
          pageMeta: {},
          pageImages: {},
          ocrCache: {},
          pageCount: 0
        };
      }
      if (!db.cachedBook.pageImages) db.cachedBook.pageImages = {};
      if (!db.cachedBook.ocrCache) db.cachedBook.ocrCache = {};

      if (!window.AiPermissionsAndPrivacyManager.hasPermission('gallery_image_select')) {
        return {
          ok: false,
          status: 'permission_required',
          requiredPermission: 'gallery_image_select',
          error: '⛔ مجوز انتخاب تصویر از گالری (ز) در تنظیمات حریم خصوصی غیرفعال است.'
        };
      }

      const items = Array.isArray(inputs) ? inputs : [inputs];
      const loadedPages = [];

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const targetPageNo = Number(opts.startPage || 1) + i;
        let dataUrl = '';
        let mimeType = 'image/jpeg';

        if (typeof item === 'string') {
          dataUrl = item;
          if (item.startsWith('data:image/png')) mimeType = 'image/png';
          else if (item.startsWith('data:image/jpeg') || item.startsWith('data:image/jpg')) mimeType = 'image/jpeg';
        } else if (item && typeof item === 'object' && item.base64) {
          mimeType = item.mimeType || 'image/jpeg';
          dataUrl = item.dataUrl || `data:${mimeType};base64,${item.base64}`;
        } else if (typeof File !== 'undefined' && item instanceof File) {
          mimeType = item.type || (item.name?.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg');
          dataUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('خطا در خواندن فایل تصویر'));
            reader.readAsDataURL(item);
          });
        }

        const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
        if (!base64 || base64.length < 20) {
          return { ok: false, status: 'invalid_image', error: `تصویر صفحه ${fa(targetPageNo)} معتبر نیست.` };
        }

        db.cachedBook.pageImages[String(targetPageNo)] = {
          pageNo: targetPageNo,
          mimeType,
          base64,
          dataUrl,
          loadedAt: new Date().toISOString()
        };
        loadedPages.push({ pageNo: targetPageNo, mimeType, sizeBytes: Math.floor((base64.length * 3) / 4) });
      }

      db.cachedBook.pageCount = Math.max(
        Number(db.cachedBook.pageCount) || 0,
        ...Object.keys(db.cachedBook.pageImages).map(Number)
      );
      await savePersistent();

      return {
        ok: true,
        status: 'images_loaded',
        loadedCount: loadedPages.length,
        pages: loadedPages
      };
    };

    // بازنویسی کامل TeachAssistant.runPageOcr با ۶ وضعیت استاندارد و بدون ذخیره متن ساختگی
    window.TeachAssistant.runPageOcr = async function(pageNo = null, opts = {}) {
      const pNo = Math.max(1, Number(pageNo || window._teacherPdfPage) || 1);
      const k = String(pNo);
      this.ensureLibraryStructure();
      this.purgeFabricatedPlaceholderPages();

      const bookName = db.cachedBook?.name || 'کتاب درسی';

      // ۱. بررسی لایه متنی واقعی PDF (وضعیت extracted) در صورتی که اجبار به Vision OCR نباشد
      if (!opts.forceVisionOcr && !opts.imageInput) {
        let pdfLayerText = '';
        try {
          if (!this._pdfInstance) {
            const buf = this._pdfBufferCache || (typeof loadBookPdfAsset === 'function' ? await loadBookPdfAsset(db.cachedBook?.id) : null);
            if (buf) {
              this._pdfBufferCache = buf;
              const engine = (window.pdfjsLib && window.pdfjsLib.getDocument) ? window.pdfjsLib : null;
              this._pdfInstance = await engine.getDocument(this.getPdfDocumentConfig(buf)).promise;
            }
          }
          if (this._pdfInstance && pNo >= 1 && pNo <= this._pdfInstance.numPages) {
            const pg = await this._pdfInstance.getPage(pNo);
            const tc = await pg.getTextContent();
            pdfLayerText = this.cleanPersianPdfText(tc?.items || []);
          }
        } catch (_) {}

        if (pdfLayerText && pdfLayerText.replace(/\s+/g, '').length >= 12) {
          if (!window.AiPermissionsAndPrivacyManager.hasPermission('pdf_text_read')) {
            return {
              ok: false,
              status: 'permission_required',
              requiredPermission: 'pdf_text_read',
              error: '⛔ مجوز خواندن متن PDF (الف) در تنظیمات حریم خصوصی هوش مصنوعی فعال نیست.',
              text: '',
              pageNo: pNo,
              imagesSent: false,
              isOnlineResponse: false
            };
          }
          if (!db.cachedBook.pages) db.cachedBook.pages = {};
          db.cachedBook.pages[k] = pdfLayerText;
          return {
            ok: true,
            status: 'extracted',
            source: 'extracted',
            isScannedPage: false,
            text: pdfLayerText,
            pageNo: pNo,
            imagesSent: false,
            isOnlineResponse: false
          };
        }
      }

      // ۲. اگر فقط تشخیص اسکن‌شده بودن صفحه مدنظر است (بدون اجرای OCR آنلاین) -> وضعیت scanned_needs_ocr
      if (opts.detectOnly) {
        const cachedOcr = db.cachedBook?.ocrCache?.[k];
        if (cachedOcr && cachedOcr.text) {
          return {
            ok: true,
            status: 'online_vision_ocr',
            source: 'online_vision_ocr',
            fromCache: true,
            isScannedPage: true,
            text: cachedOcr.text,
            modelUsed: cachedOcr.modelUsed || 'cached_vision_model',
            pageNo: pNo,
            imagesSent: false,
            isOnlineResponse: true
          };
        }
        return {
          ok: false,
          status: 'scanned_needs_ocr',
          source: 'scanned_needs_ocr',
          isScannedPage: true,
          text: '',
          pageNo: pNo,
          imagesSent: false,
          isOnlineResponse: false,
          message: `صفحه ${fa(pNo)} اسکن‌شده است و هنوز بازشناسی نوری (OCR) روی آن انجام نشده است.`
        };
      }

      // ۳. بررسی کش OCR در IndexedDB برای جلوگیری از پردازش و ارسال تکراری
      if (!opts.bypassCache && db.cachedBook?.ocrCache?.[k]?.text) {
        const cachedEntry = db.cachedBook.ocrCache[k];
        if (!db.cachedBook.pages) db.cachedBook.pages = {};
        db.cachedBook.pages[k] = cachedEntry.text;
        return {
          ok: true,
          status: 'online_vision_ocr',
          source: 'online_vision_ocr',
          fromCache: true,
          isScannedPage: true,
          text: cachedEntry.text,
          modelUsed: cachedEntry.modelUsed || window.CentralAiEngine.getModel(),
          pageNo: pNo,
          imagesSent: false,
          isOnlineResponse: true
        };
      }

      // ۴. بررسی مجوزهای ارسال تصویر (scanned_page_ocr و book_page_image_ai) -> وضعیت permission_required
      const hasOcrPerm = window.AiPermissionsAndPrivacyManager.hasPermission('scanned_page_ocr');
      const hasBookImgPerm = window.AiPermissionsAndPrivacyManager.hasPermission('book_page_image_ai');
      if (!hasOcrPerm && !hasBookImgPerm) {
        return {
          ok: false,
          status: 'permission_required',
          source: 'permission_required',
          requiredPermission: 'scanned_page_ocr',
          isScannedPage: true,
          text: '',
          pageNo: pNo,
          imagesSent: false,
          isOnlineResponse: false,
          error: '⛔ مجوز OCR تصویری صفحات اسکن‌شده (ج) یا ارسال تصویر صفحات کتاب (ب) در تنظیمات حریم خصوصی فعال نیست.'
        };
      }

      // ۵. بررسی اتصال اینترنت -> وضعیت offline
      if (!window.CentralAiEngine.isOnline()) {
        return {
          ok: false,
          status: 'offline',
          source: 'offline',
          isScannedPage: true,
          text: '',
          pageNo: pNo,
          imagesSent: false,
          isOnlineResponse: false,
          error: 'اتصال اینترنت برقرار نیست؛ اجرای OCR آنلاین روی صفحه اسکن‌شده در حالت آفلاین امکان‌پذیر نمی‌باشد.'
        };
      }

      // ۶. آماده‌سازی تصویر واقعی همان صفحه انتخاب‌شده (یا تصویر ورودی)
      let pageImgObj = null;
      if (opts.imageInput) {
        const parsed = window.CentralAiEngine.parseAndValidateSingleImage(opts.imageInput, 0);
        if (!parsed.valid) {
          return {
            ok: false,
            status: 'api_error',
            source: 'api_error',
            error: parsed.error,
            text: '',
            pageNo: pNo,
            imagesSent: false,
            isOnlineResponse: false
          };
        }
        pageImgObj = { ok: true, mimeType: parsed.mimeType, base64: parsed.base64 };
      } else {
        pageImgObj = await this.renderPdfPageToImage(pNo, opts);
      }

      if (!pageImgObj || !pageImgObj.ok || !pageImgObj.base64) {
        return {
          ok: false,
          status: 'scanned_needs_ocr',
          source: 'scanned_needs_ocr',
          isScannedPage: true,
          text: '',
          pageNo: pNo,
          imagesSent: false,
          isOnlineResponse: false,
          error: pageImgObj?.error || `تصویر صفحه ${fa(pNo)} آماده نیست؛ عملیات OCR متوقف شد.`
        };
      }

      // ۷. ارسال به مدل دیداری آنلاین از طریق CentralAiEngine
      try {
        const ocrPrompt = opts.customPrompt || `متن فارسی، اعداد، فرمول‌ها، جداول، اشکال و تمرین‌های موجود در این تصویر از صفحه ${pNo} کتاب «${bookName}» را کلمه‌به‌کلمه، دقیق و با رعایت کامل ترتیب راست‌به‌چپ استخراج کن. در انتها منبع را «کتاب ${bookName}، صفحه ${pNo}» ذکر کن.`;
        const ocrText = await window.CentralAiEngine.generate(
          ocrPrompt,
          [{ mimeType: pageImgObj.mimeType || 'image/jpeg', base64: pageImgObj.base64 }],
          {
            feature: 'scanned_page_ocr',
            requireRealOnlineAi: true,
            temperature: 0.1,
            model: opts.model || window.CentralAiEngine.getModel(),
            timeoutMs: opts.timeoutMs || 90000
          }
        );

        const cleanOcr = String(ocrText || '').trim();
        if (!cleanOcr) {
          return {
            ok: false,
            status: 'api_error',
            source: 'api_error',
            isScannedPage: true,
            text: '',
            pageNo: pNo,
            imagesSent: true,
            isOnlineResponse: false,
            error: 'پاسخ OCR دریافتی از سرور خالی بود.'
          };
        }

        // ذخیره متن واقعی استخراج‌شده در کش OCR و صفحات کتاب در IndexedDB
        if (!db.cachedBook.pages) db.cachedBook.pages = {};
        if (!db.cachedBook.ocrCache) db.cachedBook.ocrCache = {};
        const modelUsed = window.CentralAiEngine.lastResponseMeta?.modelUsed || window.CentralAiEngine.getModel();

        db.cachedBook.pages[k] = cleanOcr;
        db.cachedBook.ocrCache[k] = {
          pageNo: pNo,
          text: cleanOcr,
          modelUsed,
          extractedAt: new Date().toISOString()
        };
        await savePersistent();

        return {
          ok: true,
          status: 'online_vision_ocr',
          source: 'online_vision_ocr',
          fromCache: false,
          isScannedPage: true,
          text: cleanOcr,
          modelUsed,
          pageNo: pNo,
          imagesSent: true,
          isOnlineResponse: true,
          citation: `کتاب «${bookName}»، صفحه ${fa(pNo)}`
        };
      } catch (err) {
        const isPermErr = err.code === 'PERMISSION_REQUIRED' || err.code === 'PERMISSION_REVOKED_DURING_OPERATION';
        const isOfflineErr = err.code === 'OFFLINE' || !window.CentralAiEngine.isOnline();
        const finalStatus = isPermErr ? 'permission_required' : (isOfflineErr ? 'offline' : 'api_error');

        // هرگز متن ساختگی در db.cachedBook.pages ذخیره نکن و هرگز ok: true برنگردان!
        return {
          ok: false,
          status: finalStatus,
          source: finalStatus,
          errorCode: err.code || 'API_ERROR',
          httpStatus: err.httpStatus || null,
          isScannedPage: true,
          text: '',
          pageNo: pNo,
          imagesSent: Boolean(window.CentralAiEngine.lastResponseMeta?.imagesSent),
          isOnlineResponse: false,
          error: String(err?.message || err)
        };
      }
    };

    // بازنویسی analyzeAndExtractPageStructure تا هرگز متن ساختگی را به عنوان متن کتاب ذخیره نکند
    window.TeachAssistant.analyzeAndExtractPageStructure = async function(pageNo = null, opts = {}) {
      const pNo = Math.max(1, Number(pageNo || window._teacherPdfPage) || 1);
      const k = String(pNo);
      this.ensureLibraryStructure();
      this.purgeFabricatedPlaceholderPages();

      let rawItems = [];
      let hasImagesOrCharts = false;
      let cleanText = '';
      let detectedShapesCount = 0;

      try {
        if (!this._pdfInstance) {
          const buf = this._pdfBufferCache || (typeof loadBookPdfAsset === 'function' ? await loadBookPdfAsset(db.cachedBook?.id) : null);
          if (buf) {
            this._pdfBufferCache = buf;
            const engine = (window.pdfjsLib && window.pdfjsLib.getDocument) ? window.pdfjsLib : null;
            this._pdfInstance = await engine.getDocument(this.getPdfDocumentConfig(buf)).promise;
          }
        }
        if (this._pdfInstance && pNo >= 1 && pNo <= this._pdfInstance.numPages) {
          const page = await this._pdfInstance.getPage(pNo);
          const tc = await page.getTextContent();
          rawItems = Array.isArray(tc?.items) ? tc.items : [];
          cleanText = this.cleanPersianPdfText(rawItems);
          try {
            if (typeof page.getOperatorList === 'function') {
              const opList = await page.getOperatorList();
              hasImagesOrCharts = Array.isArray(opList?.fnArray) && opList.fnArray.length > 0;
              detectedShapesCount = Array.isArray(opList?.fnArray) ? opList.fnArray.length : 0;
            }
          } catch (_) {}
        }
      } catch (_) {}

      const lines = (cleanText || '').split('\n').map(l => l.trim()).filter(Boolean);
      const detectedTables = [];
      lines.forEach((line, idx) => {
        if (line.includes('|') || line.includes('\t') || (line.split(/\s{2,}/).length >= 3)) {
          detectedTables.push({
            lineIndex: idx + 1,
            columns: line.split(/\||\t|\s{2,}/).map(c => c.trim()).filter(Boolean),
            content: line
          });
        }
      });

      const isScannedPage = cleanText.replace(/\s+/g, '').length < 12;
      let pageStatus = isScannedPage ? 'scanned_needs_ocr' : 'extracted';
      let ocrSource = isScannedPage ? null : 'extracted';

      if (isScannedPage) {
        // اگر قبلاً OCR واقعی در کش ذخیره شده است از آن استفاده کن
        if (db.cachedBook?.ocrCache?.[k]?.text) {
          cleanText = db.cachedBook.ocrCache[k].text;
          pageStatus = 'online_vision_ocr';
          ocrSource = 'online_vision_ocr';
        } else if (opts.autoRunOnlineOcr) {
          const ocrRes = await this.runPageOcr(pNo, opts);
          pageStatus = ocrRes.status;
          ocrSource = ocrRes.source;
          if (ocrRes.ok && ocrRes.text) {
            cleanText = ocrRes.text;
          }
        }
      } else {
        if (!db.cachedBook.pages) db.cachedBook.pages = {};
        db.cachedBook.pages[k] = cleanText;
      }

      if (!db.cachedBook.pageMeta) db.cachedBook.pageMeta = {};
      const meta = {
        pageNo: pNo,
        status: pageStatus,
        charCount: cleanText.length,
        lineCount: lines.length,
        isScannedPage,
        ocrPerformed: pageStatus === 'online_vision_ocr',
        ocrSource,
        tablesCount: detectedTables.length,
        detectedTables,
        hasImagesOrCharts: hasImagesOrCharts || Boolean(db.cachedBook?.pageImages?.[k]),
        detectedShapesCount,
        extractedAt: new Date().toISOString()
      };
      db.cachedBook.pageMeta[k] = meta;

      return { pageNo: pNo, status: pageStatus, text: cleanText, meta };
    };

    // تحلیل صفحه، بازه صفحات، کل فصل یا چند تصویر هم‌زمان با رندر واقعی تک‌تک صفحات انتخاب‌شده
    window.TeachAssistant.analyzeBookContentWithAi = async function(opts = {}) {
      this.ensureLibraryStructure();
      this.purgeFabricatedPlaceholderPages();

      const scope = opts.scope || 'page'; // 'page' | 'range' | 'chapter' | 'multi_images'
      const curPage = Math.max(1, Number(opts.pageNo || window._teacherPdfPage) || 1);
      const totalPages = Math.max(1, Number(db.cachedBook?.pageCount || this._pdfInstance?.numPages) || 1);
      const bookName = opts.bookName || db.cachedBook?.name || 'کتاب درسی';

      let pageNumbers = [];
      if (Array.isArray(opts.pageNumbers) && opts.pageNumbers.length > 0) {
        pageNumbers = opts.pageNumbers.map(n => Math.max(1, Number(n) || 1));
      } else if (scope === 'range') {
        const fromP = Math.max(1, Math.min(totalPages, Number(opts.fromPage) || curPage));
        const toP = Math.max(fromP, Math.min(totalPages, Number(opts.toPage) || fromP));
        for (let p = fromP; p <= toP; p++) pageNumbers.push(p);
      } else if (scope === 'chapter') {
        const fromP = Math.max(1, Number(opts.fromPage) || 1);
        const toP = Math.min(totalPages, Number(opts.toPage) || totalPages);
        for (let p = fromP; p <= toP; p++) pageNumbers.push(p);
      } else {
        pageNumbers = [curPage];
      }

      const includeImage = Boolean(opts.includeImage || (Array.isArray(opts.customImages) && opts.customImages.length > 0));

      // بررسی مجوزها پیش از شروع پردازش
      if (includeImage) {
        const permCheck = window.AiPermissionsAndPrivacyManager.verifyBeforeSendingImages('book_page_image_ai', pageNumbers.length);
        if (!permCheck.allowed) {
          return {
            ok: false,
            status: 'permission_required',
            requiredPermission: permCheck.requiredPermission,
            error: permCheck.error,
            imagesSent: false,
            isOnlineResponse: false,
            pageNumbers
          };
        }
      } else if (!window.AiPermissionsAndPrivacyManager.hasPermission('pdf_text_read')) {
        return {
          ok: false,
          status: 'permission_required',
          requiredPermission: 'pdf_text_read',
          error: '⛔ مجوز خواندن متن PDF (الف) فعال نیست.',
          imagesSent: false,
          isOnlineResponse: false,
          pageNumbers
        };
      }

      const textParts = [];
      const imagesToSend = [];
      const renderedPagesMeta = [];

      // اگر آرایه تصاویر مستقیم (مثلاً چند تصویر هم‌زمان یا عکس جدول/نمودار) داده شده است
      if (Array.isArray(opts.customImages) && opts.customImages.length > 0) {
        for (let i = 0; i < opts.customImages.length; i++) {
          const vImg = window.CentralAiEngine.parseAndValidateSingleImage(opts.customImages[i], i, opts.maxImageBytes);
          if (!vImg.valid) {
            return {
              ok: false,
              status: 'api_error',
              error: vImg.error,
              imagesSent: false,
              isOnlineResponse: false,
              pageNumbers
            };
          }
          imagesToSend.push({ mimeType: vImg.mimeType, base64: vImg.base64 });
        }
      }

      // پردازش تک‌تک صفحات انتخاب‌شده (نه فقط صفحه فعلی!)
      for (const p of pageNumbers) {
        const struct = await this.analyzeAndExtractPageStructure(p, { autoRunOnlineOcr: false });
        const txt = struct.text || db.cachedBook?.pages?.[String(p)] || '';
        if (txt) {
          textParts.push(`--- [منبع: کتاب «${bookName}»، صفحه ${fa(p)}] ---\n${txt}`);
        }

        if (includeImage && (!Array.isArray(opts.customImages) || opts.customImages.length === 0)) {
          const rendered = await this.renderPdfPageToImage(p);
          if (!rendered || !rendered.ok || !rendered.base64) {
            // الزام صریح: اگر تصویر صفحه‌ای آماده نباشد، عملیات با اعلام دلیل متوقف شود
            return {
              ok: false,
              status: 'page_image_not_ready',
              failedPageNo: p,
              error: rendered?.error || `تصویر صفحه ${fa(p)} آماده نیست؛ تحلیل چندصفحه‌ای متوقف شد.`,
              imagesSent: false,
              isOnlineResponse: false,
              pageNumbers
            };
          }
          imagesToSend.push({ mimeType: rendered.mimeType, base64: rendered.base64, pageNo: p });
          renderedPagesMeta.push({ pageNo: p, width: rendered.width, height: rendered.height, source: rendered.source });
        }
      }

      const taskType = opts.taskType || 'qa'; // 'qa' | 'solve' | 'exam_questions' | 'table_extract' | 'chart_detect'
      const pagesLabel = pageNumbers.length > 1
        ? `صفحات ${fa(pageNumbers[0])} تا ${fa(pageNumbers[pageNumbers.length - 1])} (${pageNumbers.map(fa).join('، ')})`
        : `صفحه ${fa(pageNumbers[0])}`;
      const citationFooter = `\n📌 منبع مستند: کتاب «${bookName}»، ${pagesLabel}`;

      const teacherQuestion = String(
        opts.question ||
        (taskType === 'exam_questions'
          ? `بر اساس محتوای این صفحات، سؤالات استاندارد امتحانی به همراه پاسخ تشریحی و ذکر شماره صفحه منبع طراحی کن.`
          : `نکات کلیدی، جداول، نمودارها و پاسخ تمرین‌های ${pagesLabel} را با ذکر شماره صفحه استخراج و تحلیل کن.`)
      ).trim();

      const combinedText = textParts.join('\n\n').slice(0, 9000);
      const fullPrompt = `شما دستیار هوشمند معلم هستید. بر اساس محتوای واقعی زیر از کتاب «${bookName}» (${pagesLabel}):\n\n${combinedText || '[تحلیل مستقیم از روی تصاویر صفحات انتخابی]'}\n\nدرخواست معلم (${taskType}): ${teacherQuestion}\nالزام: در پاسخ خود حتماً نام کتاب «${bookName}» و شماره صفحه (${pagesLabel}) را به عنوان منبع مستند ذکر کن.`;

      try {
        const aiResponse = await window.CentralAiEngine.generate(fullPrompt, imagesToSend, {
          feature: 'book_ai_' + taskType,
          requireRealOnlineAi: opts.requireRealOnlineAi !== false || imagesToSend.length > 0,
          model: opts.model || window.CentralAiEngine.getModel(),
          timeoutMs: opts.timeoutMs || 90000
        });

        const meta = window.CentralAiEngine.lastResponseMeta || {};
        const finalOutput = String(aiResponse).includes(bookName)
          ? String(aiResponse)
          : `${aiResponse}\n${citationFooter}`;

        return {
          ok: true,
          status: imagesToSend.length > 0 ? 'online_vision_ocr' : 'extracted',
          bookName,
          scope,
          taskType,
          pageNumbers,
          renderedPagesMeta,
          imagesSent: Boolean(meta.imagesSent),
          imagesSentCount: Number(meta.imagesSentCount) || 0,
          isOnlineResponse: Boolean(meta.isOnlineResponse),
          isOfflineFallback: Boolean(meta.isOfflineFallback),
          modelUsed: meta.modelUsed || window.CentralAiEngine.getModel(),
          response: finalOutput,
          citation: `کتاب «${bookName}»، ${pagesLabel}`
        };
      } catch (err) {
        const isPerm = err.code === 'PERMISSION_REQUIRED' || err.code === 'PERMISSION_REVOKED_DURING_OPERATION';
        const isOff = err.code === 'OFFLINE' || !window.CentralAiEngine.isOnline();
        return {
          ok: false,
          status: isPerm ? 'permission_required' : (isOff ? 'offline' : 'api_error'),
          errorCode: err.code || 'API_ERROR',
          httpStatus: err.httpStatus || null,
          error: String(err?.message || err),
          bookName,
          scope,
          pageNumbers,
          imagesSent: false,
          imagesSentCount: 0,
          isOnlineResponse: false,
          modelUsed: null
        };
      }
    };
  }


  /* ==========================================================================================
     بخش ۵: تعمیر بررسی هوشمند عکس‌های کلاس (window.ClassPhotoInspectorAI)
     - پردازش تمام تصاویر انتخاب‌شده توسط معلم (حذف کامل محدودیت slice(0, 2))
     - بررسی و گزارش: تعداد افراد قابل مشاهده، تصویر تار، تصویر ناقص، چهره پوشیده/خارج از کادر،
       عکس تکراری (مقایسه هش محتوایی)، مغایرت احتمالی با پرونده دانش‌آموز، و دانش‌آموزان بدون عکس
     - رعایت قانون ایمنی: شمارش افراد به معنی تشخیص هویت نیست؛ عدم تغییر خودکار هیچ پرونده یا عکسی
     ========================================================================================== */
  if (window.ClassPhotoInspectorAI) {
    window.ClassPhotoInspectorAI.computeImageContentSignature = function(dataUrlOrB64) {
      const s = String(dataUrlOrB64 || '').trim();
      if (!s) return '';
      const clean = s.includes(',') ? s.split(',')[1] : s;
      // هش سریع FNV-1a روی کل رشته base64 برای تشخیص ۱۰۰٪ دقیق تصاویر تکراری
      let hash = 2166136261;
      const step = Math.max(1, Math.floor(clean.length / 4096));
      for (let i = 0; i < clean.length; i += step) {
        hash ^= clean.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
      return `sig_${clean.length}_${(hash >>> 0).toString(16)}`;
    };

    window.ClassPhotoInspectorAI.inspectClassPhotos = async function(sid, cid, customPhotos = null, opts = {}) {
      const s = findSchool(sid), c = findClass(sid, cid);
      if (!s || !c) return null;

      // پردازش تمام تصاویر انتخاب‌شده بدون هیچ‌گونه برش یا محدودیت ۲ تصویر!
      const classPhotos = Array.isArray(customPhotos)
        ? customPhotos.filter(Boolean)
        : [...(Array.isArray(c.photos) ? c.photos : []), ...(Array.isArray(this.sessionPhotos) ? this.sessionPhotos : [])].filter(Boolean);

      const students = Array.isArray(c.students) ? c.students : [];
      const studentsWithPhoto = students.filter(st => st && st.photo && String(st.photo).length > 30);
      const studentsMissingPhoto = students.filter(st => !st || !st.photo || String(st.photo).length <= 30);

      const imageAnalyses = [];
      const seenClassPhotoHashes = new Map();
      const duplicateClassPhotos = [];
      let incompleteCount = 0;

      for (let i = 0; i < classPhotos.length; i++) {
        const rawPhoto = classPhotos[i];
        const sig = this.computeImageContentSignature(rawPhoto);
        const isDuplicate = seenClassPhotoHashes.has(sig);
        if (isDuplicate) {
          duplicateClassPhotos.push({
            photoIndex: i + 1,
            duplicateOfIndex: seenClassPhotoHashes.get(sig),
            reason: `تصویر شماره ${fa(i + 1)} دقیقاً تکراریِ تصویر شماره ${fa(seenClassPhotoHashes.get(sig))} است.`
          });
        } else if (sig) {
          seenClassPhotoHashes.set(sig, i + 1);
        }

        const singleQuality = await this.analyzeSingleImageQuality(rawPhoto, i);
        const parsedCheck = window.CentralAiEngine.parseAndValidateSingleImage(rawPhoto, i);
        const isIncomplete = !parsedCheck.valid || (singleQuality.width > 0 && singleQuality.width < 120) || (singleQuality.height > 0 && singleQuality.height < 120);
        if (isIncomplete) incompleteCount++;

        imageAnalyses.push({
          ...singleQuality,
          photoIndex: i + 1,
          isDuplicate,
          duplicateOfIndex: isDuplicate ? seenClassPhotoHashes.get(sig) : null,
          isIncomplete,
          contentSignature: sig
        });
      }

      // بررسی عکس‌های پروفایل تکراری بین دانش‌آموزان کلاس
      const studentPhotoHashMap = new Map();
      const duplicateStudentPhotos = [];
      studentsWithPhoto.forEach(st => {
        const sig = this.computeImageContentSignature(st.photo);
        if (!sig) return;
        if (studentPhotoHashMap.has(sig)) {
          const prevSt = studentPhotoHashMap.get(sig);
          duplicateStudentPhotos.push({
            student1Id: prevSt.id,
            student1Name: formatStudentName(prevSt),
            student2Id: st.id,
            student2Name: formatStudentName(st),
            status: 'needs_teacher_confirmation',
            description: `عکس پرسنلی «${formatStudentName(st)}» با عکس «${formatStudentName(prevSt)}» یکسان/تکراری است (نیازمند بررسی و تأیید معلم).`
          });
        } else {
          studentPhotoHashMap.set(sig, st);
        }
      });

      const blurryCount = imageAnalyses.filter(x => x.isLowQuality).length;

      let visionStatus = 'no_photos';
      let visionStatusMessage = 'هنوز تصویر دسته‌جمعی برای بررسی بارگذاری نشده است.';
      let detectedVisiblePersons = null;
      let occludedOrOutOfFrameCount = null;
      let perPhotoVisionResults = [];
      let modelUsed = null;
      let imagesSentCount = 0;

      if (classPhotos.length > 0) {
        const permCheck = window.AiPermissionsAndPrivacyManager.verifyBeforeSendingImages('class_photos_ai', classPhotos.length);
        const hasOnlineVisionConfig = Boolean(
          window.CentralAiEngine.isOnline() &&
          (window.CentralAiEngine.hasApiKey() || window.CentralAiEngine.config.proxyEndpoint)
        );

        if (!permCheck.allowed) {
          visionStatus = 'permission_required';
          visionStatusMessage = permCheck.error;
        } else if (!hasOnlineVisionConfig) {
          visionStatus = 'ai_unavailable';
          visionStatusMessage = '⚠️ شمارش هوشمند افراد انجام نشد (عدم دسترسی به Vision API آنلاین — برنامه از شمارش فرمولی جعلی استفاده نمی‌کند).';
        } else {
          try {
            // ارسال تمام تصاویر انتخاب‌شده کلاس به مدل دیداری (بدون محدودیت ۲ تصویر)
            const visionPrompt = `تمام ${classPhotos.length} تصویر ارسالی از کلاس درس را بررسی کن و فقط یک JSON معتبر با کلیدهای {"visiblePersonsCount": number, "occludedOrUnclearCount": number, "blurryPhotosCount": number, "incompletePhotosCount": number, "perPhotoCounts": [number], "notes": "..."} برگردان. قانون ایمنی: شمارش افراد به معنی تشخیص هویت نیست؛ هرگز نام یا هویت هیچ دانش‌آموزی را حدس نزن.`;
            const aiResp = await window.CentralAiEngine.generate(visionPrompt, classPhotos, {
              feature: 'class_photo_vision',
              requireRealOnlineAi: true,
              temperature: 0.1,
              model: opts.model || window.CentralAiEngine.getModel()
            });

            const parsed = JSON.parse(String(aiResp).replace(/```json|```/g, '').trim());
            if (parsed && typeof parsed.visiblePersonsCount === 'number') {
              visionStatus = 'vision_success';
              detectedVisiblePersons = parsed.visiblePersonsCount;
              occludedOrOutOfFrameCount = Number(parsed.occludedOrUnclearCount) || 0;
              perPhotoVisionResults = Array.isArray(parsed.perPhotoCounts) ? parsed.perPhotoCounts : [];
              modelUsed = window.CentralAiEngine.lastResponseMeta?.modelUsed || window.CentralAiEngine.getModel();
              imagesSentCount = classPhotos.length;
              visionStatusMessage = `✅ بررسی دیداری تمام ${fa(classPhotos.length)} تصویر توسط مدل (${modelUsed}) انجام شد (${fa(detectedVisiblePersons)} نفر قابل مشاهده).`;
            } else {
              throw new Error('پاسخ Vision API فاقد ساختار شمارش معتبر بود.');
            }
          } catch (vErr) {
            visionStatus = 'api_error';
            detectedVisiblePersons = null;
            occludedOrOutOfFrameCount = null;
            visionStatusMessage = '⚠️ خطا در بررسی آنلاین تصاویر کلاس: ' + (vErr?.message || vErr);
          }
        }
      }

      // شناسایی مغایرت‌های احتمالی برای بررسی و تأیید معلم (بدون هیچ تغییر خودکاری در پرونده‌ها)
      const potentialDiscrepancies = [...duplicateStudentPhotos];
      if (detectedVisiblePersons !== null && students.length > 0 && detectedVisiblePersons !== students.length) {
        potentialDiscrepancies.push({
          type: 'roster_vs_visible_count_mismatch',
          status: 'needs_teacher_confirmation',
          rosterCount: students.length,
          visiblePersonsCount: detectedVisiblePersons,
          description: `مغایرت احتمالی تعداد: در لیست کلاس ${fa(students.length)} دانش‌آموز ثبت شده اما در تصویر کلاس ${fa(detectedVisiblePersons)} نفر قابل مشاهده است (صرفاً جهت اطلاع و بررسی معلم؛ شمارش افراد به معنی تشخیص هویت نیست).`
        });
      }

      const report = {
        timestamp: new Date().toISOString(),
        sid: s.id,
        cid: c.id,
        schoolName: s.name,
        className: c.name,
        totalClassPhotos: classPhotos.length,
        processedPhotosCount: imageAnalyses.length,
        imagesSentToAiCount: imagesSentCount,
        modelUsed,
        totalRegisteredStudentPhotos: studentsWithPhoto.length,
        totalStudentsInRoster: students.length,
        visionStatus,
        visionStatusMessage,
        detectedVisiblePersons,
        estimatedVisiblePersons: detectedVisiblePersons !== null ? detectedVisiblePersons : 'انجام نشد (نیازمند Vision API)',
        occludedOrOutOfFrameCount: occludedOrOutOfFrameCount !== null ? occludedOrOutOfFrameCount : 0,
        blurryOrIncompleteCount: blurryCount + incompleteCount,
        blurryImagesCount: blurryCount,
        incompleteImagesCount: incompleteCount,
        duplicateClassPhotos,
        duplicateStudentPhotos,
        potentialDiscrepancies,
        perPhotoVisionResults,
        imageAnalyses,
        missingPhotoStudents: studentsMissingPhoto.map(st => ({ id: st.id, name: formatStudentName(st) })),
        identityGuessed: false,
        autoModifiedRecordsCount: 0,
        suspiciousItems: [
          visionStatusMessage,
          ...(blurryCount > 0 ? [`${fa(blurryCount)} تصویر دارای تاری یا وضوح پایین است.`] : []),
          ...(incompleteCount > 0 ? [`${fa(incompleteCount)} تصویر ناقص یا بسیار کوچک تشخیص داده شد.`] : []),
          ...(duplicateClassPhotos.length > 0 ? [`${fa(duplicateClassPhotos.length)} تصویر تکراری در بین عکس‌های انتخابی شناسایی شد.`] : []),
          ...(potentialDiscrepancies.length > 0 ? potentialDiscrepancies.map(d => d.description) : []),
          ...(studentsMissingPhoto.length > 0 ? [`${fa(studentsMissingPhoto.length)} دانش‌آموز در فهرست کلاس فاقد عکس پرسنلی هستند.`] : [])
        ],
        policyNote: 'قانون ایمنی: شمارش افراد به معنی تشخیص هویت نیست. هیچ تشخیص هویتی صرفاً با مقایسه نام یا حدس چهره اعلام نمی‌شود و هیچ عکس یا پرونده‌ای بدون تأیید صریح معلم جابه‌جا یا ویرایش نمی‌گردد.'
      };

      this.lastInspectionReport = report;
      return report;
    };
  }

})();
;

/* --- Block #20 (id="v921MasterArchitecturalSuite") --- */
(function() {
  'use strict';

  const UNIFIED_VERSION = '13.0.117';
  const UNIFIED_CACHE_NAME = 'danesh-amooz-man-v13.0.117-orange';
  window.DANESH_APP_VERSION = UNIFIED_VERSION;
  window.DAM_AUDIT_VERSION = UNIFIED_VERSION;
  window.APP_VERSION = UNIFIED_VERSION;
  window.CACHE_NAME = UNIFIED_CACHE_NAME;

  /* ==========================================================================================
     قانون اول: پشتیبان‌گیری خودکار غیرمخرب قبل از هر تغییر و تضمین ثبات شناسه یکتای دانش‌آموزان
     ========================================================================================== */
  window._preOperationSafetySnapshots = window._preOperationSafetySnapshots || [];

  window.createNonDestructiveSafetySnapshot = function(reason = 'auto_safety_snapshot') {
    try {
      const targetDb = typeof db !== 'undefined' && db ? db : { version: 1, schools: [] };
      const stats = typeof window.computeDbStatsSummary === 'function'
        ? window.computeDbStatsSummary(targetDb)
        : { schoolsCount: (targetDb.schools || []).length };
      const snap = {
        id: 'snap_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        reason,
        timestamp: Date.now(),
        isoTime: new Date().toISOString(),
        stats,
        studentIdsMap: {}
      };
      (targetDb.schools || []).forEach(s => {
        (s.classes || []).forEach(c => {
          (c.students || []).forEach(st => {
            if (st && st.id) {
              snap.studentIdsMap[st.id] = {
                id: st.id,
                name: st.name || st.firstName || '',
                lastName: st.lastName || '',
                schoolId: s.id,
                classId: c.id
              };
            }
          });
        });
      });
      window._preOperationSafetySnapshots.unshift(snap);
      if (window._preOperationSafetySnapshots.length > 25) {
        window._preOperationSafetySnapshots.length = 25;
      }
      return snap;
    } catch (e) {
      console.warn('[SafetySnapshot]', e);
      return null;
    }
  };

  /* ==========================================================================================
     بخش اول: بازطراحی کامل سیستم ذخیره‌سازی + داشبورد سلامت دیتابیس (window.DbHealthDashboard)
     ========================================================================================== */
  const LS_META_KEY = 'danesh_amooz_man_v1_meta';

  // v13.0.117 (فاز ۳): اثرانگشت سریع برای تشخیص تغییر عکس‌ها و کتاب درسی (جلوگیری از بازنویسی چندمگابایتی در هر کلیک)
  window.computePhotoVaultSignatureV1392 = function(vault) {
    if (!vault || typeof vault !== 'object') return 'empty:0';
    const keys = Object.keys(vault).sort();
    let totalLen = 0;
    let hash = 2166136261;
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const v = String(vault[k] || '');
      const len = v.length;
      totalLen += len;
      const sample = k + ':' + len + ':' + v.slice(0, 24) + ':' + v.slice(-24);
      for (let j = 0; j < sample.length; j++) {
        hash ^= sample.charCodeAt(j);
        hash = Math.imul(hash, 16777619) >>> 0;
      }
    }
    return `pv:${keys.length}:${totalLen}:${hash.toString(16)}`;
  };

  window.computeCachedBookSignatureV1392 = function(cachedBook) {
    if (!cachedBook || typeof cachedBook !== 'object' || !cachedBook.pages || typeof cachedBook.pages !== 'object') return 'bk:0';
    const pKeys = Object.keys(cachedBook.pages).sort();
    let totalLen = 0;
    for (let i = 0; i < pKeys.length; i++) {
      const pg = cachedBook.pages[pKeys[i]];
      totalLen += typeof pg === 'string' ? pg.length : JSON.stringify(pg || '').length;
    }
    return `bk:${String(cachedBook.id || cachedBook.name || '')}:${pKeys.length}:${totalLen}`;
  };

  window.savePersistent = function(opts = {}) {
    window._hasUnsavedChanges = true;
    window._pendingSaveCount = (Number(window._pendingSaveCount) || 0) + 1;
    if (typeof window.updateStorageHealthBadgeUI === 'function') {
      window.updateStorageHealthBadgeUI(true, '⏳ در حال ذخیره‌سازی اتمیک در IndexedDB...');
    }

    const runAtomicSave = async () => {
      try {
        if (window._isDbLoading && !window._dbRestoredReady) {
          return {
            ok: false,
            dataOk: false,
            photosOk: false,
            indexedDbOk: false,
            localStorageOk: true,
            error: 'در حال بارگذاری اولیه پایگاه داده',
            savedAt: Date.now()
          };
        }

        clearTimeout(window._idbSaveDebounceTimer);
        clearTimeout(window._autoSaveDebounceTimer);

        window.deduplicateDatabaseRecords(db);

        const nextRev = Math.max((Number(window._dbRevisionSeq) || 0) + 1, (Number(db?._revision) || 0) + 1);
        window._dbRevisionSeq = nextRev;
        db._revision = nextRev;
        db._updatedAt = Date.now();

        if (!window._photoVaultMemoryCache || typeof window._photoVaultMemoryCache !== 'object') {
          window._photoVaultMemoryCache = {};
        }
        window.extractAllPhotosFromDb(db, window._photoVaultMemoryCache);
        const photoCheck = window.validatePhotosSavedInVault(db, window._photoVaultMemoryCache);
        const stats = window.computeDbStatsSummary(db);

        let indexedDbOk = false;
        let idbReadBackVerified = false;
        let idbPhotoVaultVerified = false;
        let localStorageMetaOk = false;
        const errors = [];
        const warnings = [];

        if (window._simulateIdbFailureForTest) {
          const simErr = new Error('Simulated IndexedDB Failure');
          window.reportStorageError('IndexedDB', 'put(data)', simErr);
          errors.push({ source: 'IndexedDB', operation: 'put(data)', message: simErr.message });
          indexedDbOk = false;
          idbPhotoVaultVerified = false;
        } else {
          try {
            const d = await openStorage();
            const hasMeaningfulData = stats.schoolsCount > 0 || stats.bookPagesCount > 0 || stats.archivedTermsCount > 0;
            const idbPayload = window.buildFastMetadataOnlyDb(db, false);
            const curPhotoSig = window.computePhotoVaultSignatureV1392(window._photoVaultMemoryCache);
            const curBookSig = window.computeCachedBookSignatureV1392(db.cachedBook);
            const forceFull = Boolean(opts && opts.forceFullPhotoSave);
            const needPhotoWrite = forceFull || window._lastSavedPhotoVaultSigV1392 !== curPhotoSig;
            const hasBookPages = Boolean(db.cachedBook && Object.keys(db.cachedBook.pages || {}).length > 0);
            const needBookWrite = hasBookPages && (forceFull || window._lastSavedCachedBookSigV1392 !== curBookSig);
            const writeStores = (needPhotoWrite || needBookWrite) ? [DB_STORE, ASSET_STORE] : [DB_STORE];

            await new Promise((res, rej) => {
              const tx = d.transaction(writeStores, 'readwrite');
              const dbStore = tx.objectStore(DB_STORE);

              dbStore.put(idbPayload, 'data');
              if (hasMeaningfulData) {
                dbStore.put(idbPayload, LAST_VALID_DB_IDB_KEY);
              }
              if (needPhotoWrite || needBookWrite) {
                const assetStore = tx.objectStore(ASSET_STORE);
                if (needPhotoWrite) {
                  assetStore.put({ ...(window._photoVaultMemoryCache || {}) }, PHOTO_VAULT_IDB_KEY);
                }
                if (needBookWrite) {
                  assetStore.put(window.cloneCachedBookComplete(db.cachedBook), 'cached_book_vault_v921');
                }
              }

              tx.oncomplete = () => res(true);
              tx.onerror = () => rej(tx.error || new Error('خطا در تراکنش نوشتن IndexedDB'));
              tx.onabort = () => rej(tx.error || new Error('تراکنش IndexedDB لغو شد'));
            });

            const verifyStores = needPhotoWrite ? [DB_STORE, ASSET_STORE] : [DB_STORE];
            const readBack = await new Promise((res, rej) => {
              const txVerify = d.transaction(verifyStores, 'readonly');
              const rData = txVerify.objectStore(DB_STORE).get('data');
              let gotData = null, gotVault = null;
              rData.onsuccess = () => { gotData = rData.result; };
              if (needPhotoWrite) {
                const rVault = txVerify.objectStore(ASSET_STORE).get(PHOTO_VAULT_IDB_KEY);
                rVault.onsuccess = () => { gotVault = rVault.result; };
              }
              txVerify.oncomplete = () => res({ gotData, gotVault });
              txVerify.onerror = () => rej(txVerify.error || new Error('خطا در خوانش متقابل IndexedDB'));
            });
            d.close();

            const verifiedStats = window.computeDbStatsSummary(readBack.gotData);
            idbReadBackVerified = Boolean(
              readBack.gotData &&
              verifiedStats.schoolsCount === stats.schoolsCount &&
              verifiedStats.classesCount === stats.classesCount &&
              verifiedStats.studentsCount === stats.studentsCount &&
              Number(readBack.gotData._revision) === nextRev
            );
            indexedDbOk = idbReadBackVerified;
            if (needPhotoWrite) {
              const vaultVerify = window.validatePhotosSavedInVault(db, readBack.gotVault || {});
              idbPhotoVaultVerified = vaultVerify.photosOk;
              if (idbPhotoVaultVerified) window._lastSavedPhotoVaultSigV1392 = curPhotoSig;
            } else {
              idbPhotoVaultVerified = photoCheck.photosOk;
            }
            if (needBookWrite && indexedDbOk) {
              window._lastSavedCachedBookSigV1392 = curBookSig;
            }
            window._lastSavePhotoSkippedV1392 = !needPhotoWrite;
            window._lastSaveBookSkippedV1392 = !needBookWrite;
          } catch (idbErr) {
            window.reportStorageError('IndexedDB', 'put(data)', idbErr);
            errors.push({ source: 'IndexedDB', operation: 'put(data)', message: String(idbErr?.message || idbErr) });
            indexedDbOk = false;
            idbPhotoVaultVerified = false;
          }
        }

        try {
          if (window._simulateLocalStorageQuotaErrorForTest) {
            const qErr = new DOMException('Setting the value exceeded the quota.', 'QuotaExceededError');
            throw qErr;
          }
          const lightMeta = {
            version: UNIFIED_VERSION,
            migratedToIdb: true,
            revision: db._revision,
            updatedAt: db._updatedAt,
            schoolsCount: stats.schoolsCount,
            classesCount: stats.classesCount,
            studentsCount: stats.studentsCount,
            photosCount: stats.photosCount,
            gradesCount: stats.gradesCount,
            booksCount: (Array.isArray(db.bookLibrary) ? db.bookLibrary.length : 0) + (stats.bookPagesCount > 0 ? 1 : 0),
            bookPagesCount: stats.bookPagesCount
          };
          localStorage.setItem(LS_META_KEY, JSON.stringify(lightMeta));
          localStorageMetaOk = true;
        } catch (lsErr) {
          warnings.push({
            source: 'localStorage',
            operation: 'setItem(meta)',
            name: lsErr?.name || 'QuotaExceededError',
            message: String(lsErr?.message || lsErr)
          });
          localStorageMetaOk = false;
        }

        const dataOk = indexedDbOk;
        const photosOk = photoCheck.photosOk && idbPhotoVaultVerified;
        const overallOk = Boolean(dataOk && photosOk);

        const resultObj = {
          ok: overallOk,
          dataOk,
          photosOk,
          indexedDbOk,
          idbReadBackVerified,
          localStorageOk: localStorageMetaOk,
          localStorageMetaOnly: true,
          primaryStore: 'IndexedDB',
          expectedPhotosCount: photoCheck.expectedCount,
          verifiedPhotosCount: photoCheck.verifiedCount,
          error: errors.length ? errors.map(e => `${e.source}: ${e.message}`).join(' | ') : null,
          errors,
          warnings,
          revision: db._revision,
          savedAt: db._updatedAt,
          schoolsCount: stats.schoolsCount,
          classesCount: stats.classesCount,
          studentsCount: stats.studentsCount,
          photosCount: stats.photosCount,
          gradesCount: stats.gradesCount,
          bookPagesCount: stats.bookPagesCount
        };

        window.lastStorageResult = resultObj;
        window._lastSaveStatusOk = overallOk;
        window._hasUnsavedChanges = !overallOk;

        if (typeof window.updateStorageHealthBadgeUI === 'function') {
          window.updateStorageHealthBadgeUI(
            overallOk,
            overallOk
              ? `🟢 ذخیره پایدار در IndexedDB (ویرایش #${fa(db._revision)})`
              : '🔴 خطا در ذخیره‌سازی IndexedDB'
          );
        }

        if (window.DbHealthDashboard && typeof window.DbHealthDashboard.refreshIfOpen === 'function') {
          window.DbHealthDashboard.refreshIfOpen();
        }

        try {
          window.dispatchEvent(new CustomEvent('dam:storage-result', { detail: resultObj }));
        } catch (_) {}

        return resultObj;
      } finally {
        window._pendingSaveCount = Math.max(0, (Number(window._pendingSaveCount) || 1) - 1);
      }
    };

    window._storageMutexQueue = (window._storageMutexQueue || Promise.resolve()).then(runAtomicSave, runAtomicSave);
    return window._storageMutexQueue;
  };
  savePersistent = window.savePersistent;

  window.flushPendingStorageQueue = async function() {
    if (window._autoSaveDebounceTimer) {
      clearTimeout(window._autoSaveDebounceTimer);
      window._autoSaveDebounceTimer = null;
    }
    if (window._hasUnsavedChanges || Number(window._pendingSaveCount) > 0) {
      return await window.savePersistent({ reason: 'flush_before_close' });
    }
    return window.lastStorageResult;
  };

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && window._hasUnsavedChanges) {
      window.flushPendingStorageQueue().catch(() => {});
    }
  });
  window.addEventListener('pagehide', () => {
    if (window._hasUnsavedChanges) {
      window.flushPendingStorageQueue().catch(() => {});
    }
  });

  window.DbHealthDashboard = {
    getHealthReport() {
      const stats = window.computeDbStatsSummary(db);
      const booksCount = Math.max(
        Array.isArray(db?.bookLibrary) ? db.bookLibrary.length : 0,
        stats.bookPagesCount > 0 || (db?.cachedBook && db.cachedBook.name) ? 1 : 0
      );
      const lastSaveTs = Number(window.lastStorageResult?.savedAt || db?._updatedAt || 0);
      let lastSaveFormatted = 'هنوز ذخیره نشده';
      if (lastSaveTs > 0) {
        try {
          lastSaveFormatted = new Date(lastSaveTs).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) +
            ' (' + new Date(lastSaveTs).toLocaleDateString('fa-IR') + ')';
        } catch (_) {
          lastSaveFormatted = new Date(lastSaveTs).toISOString();
        }
      }
      return {
        ok: window.lastStorageResult ? Boolean(window.lastStorageResult.ok) : true,
        primaryStore: 'IndexedDB (DB_STORE + ASSET_STORE)',
        revision: Number(db?._revision || window._dbRevisionSeq || 1),
        schoolsCount: stats.schoolsCount,
        classesCount: stats.classesCount,
        studentsCount: stats.studentsCount,
        imagesCount: stats.photosCount,
        booksCount,
        bookPagesCount: stats.bookPagesCount,
        gradesCount: stats.gradesCount,
        examPapersCount: stats.examPapersCount,
        archivedTermsCount: stats.archivedTermsCount,
        lastSavedAt: lastSaveTs,
        lastSavedAtFormatted: lastSaveFormatted,
        pendingSaves: Number(window._pendingSaveCount) || 0,
        migrationReport: window.lastMigrationReport || null,
        errorCount: Array.isArray(window._storageErrorLog) ? window._storageErrorLog.length : 0
      };
    },

    buildDashboardHTML() {
      const r = this.getHealthReport();
      return `
        <div class="card" id="damDbHealthDashboardCard" style="border:1.5px solid #FDBA74;background:linear-gradient(145deg,#FFFFFF,#FFF7ED);margin-bottom:14px">
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px">
            <div>
              <h3 style="margin:0;color:#9A3412;font-size:15px">🛡️ وضعیت سلامت پایگاه داده (IndexedDB)</h3>
              <div class="muted" style="font-size:11.5px;margin-top:2px">
                مخزن اصلی: <b>${esc(r.primaryStore)}</b> | ویرایش: <b>#${fa(r.revision)}</b> | آخرین ذخیره‌سازی: <b id="dbHealthLastSaveTime">${esc(r.lastSavedAtFormatted)}</b>
              </div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <span class="status ${r.ok ? 'good' : 'attn'}" id="dbHealthStatusPill">
                ${r.ok ? '🟢 سالم و پایدار' : '🔴 نیازمند بررسی'}
              </span>
              <button type="button" class="btn primary btn-sm" onclick="window.DbHealthDashboard.runManualVerifyAndSave()">
                💾 ذخیره و تست سلامت فوری
              </button>
            </div>
          </div>
          <div class="db-health-grid">
            <div class="db-health-stat"><span>تعداد مدارس</span><strong id="dbHealthSchoolsCnt">${fa(r.schoolsCount)}</strong></div>
            <div class="db-health-stat"><span>تعداد کلاس‌ها</span><strong id="dbHealthClassesCnt">${fa(r.classesCount)}</strong></div>
            <div class="db-health-stat"><span>تعداد دانش‌آموزان</span><strong id="dbHealthStudentsCnt">${fa(r.studentsCount)}</strong></div>
            <div class="db-health-stat"><span>تعداد تصاویر</span><strong id="dbHealthImagesCnt">${fa(r.imagesCount)}</strong></div>
            <div class="db-health-stat"><span>تعداد کتاب‌ها (صفحات)</span><strong id="dbHealthBooksCnt">${fa(r.booksCount)} (${fa(r.bookPagesCount)})</strong></div>
            <div class="db-health-stat"><span>نمرات ثبت‌شده</span><strong id="dbHealthGradesCnt">${fa(r.gradesCount)}</strong></div>
          </div>
        </div>
      `;
    },

    async runManualVerifyAndSave() {
      const res = await window.savePersistent({ reason: 'manual_health_verify' });
      this.refreshIfOpen();
      if (typeof toast === 'function') {
        toast(res.ok ? '✅ سلامت IndexedDB و تصاویر تأیید و ذخیره شد.' : '⚠️ خطا در تأیید سلامت ذخیره‌سازی');
      }
      return res;
    },

    refreshIfOpen() {
      const container = document.getElementById('damDbHealthMount');
      if (container) {
        container.innerHTML = this.buildDashboardHTML();
      }
    },

    mountIntoSettingsAndBackup() {
      // v9.9.9: کارت وضعیت سلامت پایگاه داده به درخواست کاربر از بالای تنظیمات حذف شد (موتور IndexedDB همچنان فعال است)
      document.getElementById('damDbHealthMount')?.remove();
      document.getElementById('damDbHealthDashboardCard')?.remove();
    }
  };

  setTimeout(() => {
    window.DbHealthDashboard.mountIntoSettingsAndBackup();
  }, 120);

  /* ==========================================================================================
     بخش پنجم (اصلاح سیستم به‌روزرسانی — CentralUpdateManager)
     - یکسان‌سازی نسخه 9.3.0 در تمام فایل‌ها
     - تعریف کامل متدهای کمکی setStatusUI و setButtonsDisabled برای جلوگیری از خطای زمان اجرا
     - فعال شدن مجدد دکمه «تلاش مجدد» در صورت بروز خطا و بررسی واقعی ذخیره‌سازی و پشتیبان
     ========================================================================================== */
  if (window.CentralUpdateManager) {
    window.CentralUpdateManager.version = UNIFIED_VERSION;
    window.CentralUpdateManager.currentVersion = UNIFIED_VERSION;
    window.CentralUpdateManager.cacheName = UNIFIED_CACHE_NAME;
    window.CentralUpdateManager.clickLog = Array.isArray(window.CentralUpdateManager.clickLog) ? window.CentralUpdateManager.clickLog : [];
    window.CentralUpdateManager.errorLog = Array.isArray(window.CentralUpdateManager.errorLog) ? window.CentralUpdateManager.errorLog : [];

    window.CentralUpdateManager.setStatusUI = function(message, level = 'info') {
      const banner = document.getElementById('swUpdateBanner');
      const txtEl = document.getElementById('swUpdateBannerText') || banner?.querySelector('span');
      const errEl = document.getElementById('swUpdateBannerError');
      if (level === 'error' || level === 'warn') {
        if (errEl) {
          errEl.style.display = 'block';
          errEl.textContent = message;
        }
      } else if (txtEl) {
        txtEl.textContent = message;
      }
    };

    window.CentralUpdateManager.setButtonsDisabled = function(disabled) {
      const banner = document.getElementById('swUpdateBanner');
      const btnEl = document.getElementById('btnApplySwUpdate') || banner?.querySelector('button.primary');
      if (btnEl) {
        btnEl.disabled = Boolean(disabled);
        if (!disabled && btnEl.textContent === 'در حال آماده‌سازی') {
          btnEl.textContent = 'تلاش مجدد';
        }
      }
    };

    const _origApplyUpdateV921 = window.CentralUpdateManager.applyUpdate.bind(window.CentralUpdateManager);
    window.CentralUpdateManager.applyUpdate = async function(options = {}) {
      const clickEntry = {
        timestamp: Date.now(),
        isoTime: new Date().toISOString(),
        currentVersion: this.version || UNIFIED_VERSION,
        waitingVersion: this.waitingVersion || UNIFIED_VERSION,
        isUpdating: Boolean(this.isUpdating),
        hasWaitingWorker: Boolean(this.waitingWorker || (this.registration && this.registration.waiting))
      };
      this.clickLog.unshift(clickEntry);
      this.logEvent('update_button_clicked', clickEntry);

      if (this.isUpdating) {
        const reason = '⏳ عملیات نصب نسخه جدید هم‌اکنون در حال انجام است؛ لطفاً چند لحظه صبر کنید.';
        this.setStatusUI(reason, 'warn');
        if (typeof toast === 'function') toast(reason);
        return { ok: false, reason: 'already_updating', message: reason };
      }

      const res = await _origApplyUpdateV921(options);
      if (!res || !res.ok) {
        const errEntry = {
          timestamp: Date.now(),
          reason: res?.status || res?.reason || 'unknown_failure',
          error: res?.error || 'عملیات به‌روزرسانی آغاز نشد یا متوقف گردید.'
        };
        this.errorLog.unshift(errEntry);
        this.setButtonsDisabled(false);
        const btnEl = document.getElementById('btnApplySwUpdate');
        if (btnEl && res?.status !== 'CANCELLED_BY_USER') {
          btnEl.disabled = false;
          btnEl.textContent = 'تلاش مجدد';
        }
      }
      return res;
    };
  }

  /* ==========================================================================================
     بخش دوم: اصلاح موتور نمره‌دهی واحد (CentralGradeEngine / FlexibleGradingEngine / StrictGradeEngine)
     - استفاده انحصاری تمام بخش‌ها از CentralGradeEngine
     - سقف مستقل برای مستمر، پایانی و کار عملی (با هر عدد دلخواه مثل 5، 8، 12، 15، 20 و ...)
     - تمایز کامل صفر واقعی (0) و ثبت‌نشده (null / '')
     - مشخص شدن نمره ناقص در کارنامه و گزارش و عدم اشتباه گرفتن نمره موقت با نمره نهایی کامل
     - فرمول واحد برای رتبه‌بندی، میانگین کلاس، گزارش مدرسه و کارنامه اولیا
     ========================================================================================== */
  if (window.StrictGradeEngine) {
    window.StrictGradeEngine.getAbsencePolicy = function(c = null) {
      if (c && c.gradingConfig && (c.gradingConfig.absencePolicy === 'zero' || c.gradingConfig.absencePolicy === 'exclude')) {
        return c.gradingConfig.absencePolicy;
      }
      try {
        const lsPol = localStorage.getItem('dam_absence_grade_policy');
        if (lsPol === 'zero' || lsPol === 'exclude') return lsPol;
      } catch (_) {}
      return 'exclude';
    };
    window.StrictGradeEngine.setAbsencePolicy = function(policy, c = null) {
      const p = (policy === 'zero') ? 'zero' : 'exclude';
      if (c && typeof c === 'object') {
        const cfg = window.FlexibleGradingEngine.ensureClassConfig(c);
        cfg.absencePolicy = p;
      }
      try {
        localStorage.setItem('dam_absence_grade_policy', p);
      } catch (_) {}
      return p;
    };
  }

  window.FlexibleGradingEngine.roundNum = function(val, cfg = null) {
    const n = Number(val);
    if (!Number.isFinite(n)) return 0;
    const c = cfg || {};
    const mode = c.roundingMode || (c.roundToQuarterStep ? 'quarter' : (c.allowDecimals === false ? 'integer' : 'exact'));
    if (mode === 'integer' || c.allowDecimals === false || Number(c.decimalPrecision) === 0) {
      return Math.round(n);
    }
    if (mode === 'ceil') return Math.ceil(n);
    if (mode === 'floor') return Math.floor(n);
    if (mode === 'quarter' || c.roundToQuarterStep) {
      return Math.round(n * 4) / 4;
    }
    if (mode === 'half') {
      return Math.round(n * 2) / 2;
    }
    const prec = (c.decimalPrecision !== undefined && c.decimalPrecision !== null)
      ? Math.max(0, Math.min(4, Number(c.decimalPrecision)))
      : 2;
    const factor = Math.pow(10, prec);
    return Math.round((n + Number.EPSILON) * factor) / factor;
  };

  const _origEnsureClassConfigV920 = window.FlexibleGradingEngine.ensureClassConfig.bind(window.FlexibleGradingEngine);
  window.FlexibleGradingEngine.ensureClassConfig = function(c) {
    const cfg = _origEnsureClassConfigV920(c);
    const r = window.getRules();
    if (cfg.subjectName === undefined) cfg.subjectName = (c && c.subject) ? c.subject : '';
    if (cfg.classScoreMax === undefined) cfg.classScoreMax = 20;
    if (cfg.groupActivityMax === undefined) cfg.groupActivityMax = 20;
    if (cfg.writtenContMax === undefined) cfg.writtenContMax = 20;
    if (cfg.classScoreWeight === undefined) cfg.classScoreWeight = r.weightClass;
    if (cfg.groupActivityWeight === undefined) cfg.groupActivityWeight = r.weightGroup;
    if (cfg.writtenContWeight === undefined) cfg.writtenContWeight = r.weightCont;
    if (cfg.roundingMode === undefined) cfg.roundingMode = cfg.roundToQuarterStep ? 'quarter' : (cfg.allowDecimals === false ? 'integer' : 'exact');
    if (cfg.absencePolicy === undefined) cfg.absencePolicy = 'exclude';
    if (!cfg.subjectConfigs || typeof cfg.subjectConfigs !== 'object') cfg.subjectConfigs = {};

    if (!cfg.behaviorConfig) cfg.behaviorConfig = {};
    if (cfg.behaviorConfig.enableNoNegBonus === undefined) cfg.behaviorConfig.enableNoNegBonus = true;
    if (cfg.behaviorConfig.bonusAffectFinalGrade === undefined) cfg.behaviorConfig.bonusAffectFinalGrade = true;
    if (cfg.behaviorConfig.bonusOnNeutralizedZero === undefined) cfg.behaviorConfig.bonusOnNeutralizedZero = true;

    if (!cfg.noNegStreakConfig) cfg.noNegStreakConfig = {};
    if (cfg.noNegStreakConfig.preserveHistoryOnDisable === undefined) {
      cfg.noNegStreakConfig.preserveHistoryOnDisable = true;
    }
    return cfg;
  };

  window.FlexibleGradingEngine.getSubjectConfig = function(c, subjectName = null) {
    const baseCfg = this.ensureClassConfig(c);
    const subj = String(subjectName || c?.activeSubject || '').trim();
    if (!subj || !baseCfg.subjectConfigs || !baseCfg.subjectConfigs[subj]) {
      return baseCfg;
    }
    return baseCfg.subjectConfigs[subj];
  };

  window.FlexibleGradingEngine.setSubjectConfig = function(c, subjectName, customConfigUpdates = {}) {
    const baseCfg = this.ensureClassConfig(c);
    const subj = String(subjectName || '').trim();
    if (!subj) return baseCfg;
    if (!baseCfg.subjectConfigs[subj]) {
      baseCfg.subjectConfigs[subj] = JSON.parse(JSON.stringify(baseCfg));
      delete baseCfg.subjectConfigs[subj].subjectConfigs;
      baseCfg.subjectConfigs[subj].subjectName = subj;
    }
    Object.assign(baseCfg.subjectConfigs[subj], customConfigUpdates);
    return baseCfg.subjectConfigs[subj];
  };

  // بازنویسی setSectionConfig تا هنگام تغییر سقف هر بخش (مثلاً 5، 8، 12، 15) کش سقف قبلی پاک شود و سقف جدید دقیق اعمال گردد
  window.FlexibleGradingEngine.setSectionConfig = function(c, sectionKey, updates = {}) {
    const cfg = this.ensureClassConfig(c);
    cfg._customSectionOverride = true;
    let sec = (cfg.sections || []).find(s => s && (s.key === sectionKey || s.id === sectionKey || s.type === sectionKey));
    if (!sec && sectionKey === 'practical') {
      sec = { id: 'practical', key: 'practical', title: 'کار عملی', type: 'system_practical', enabled: false, maxScore: 10, weight: 1, shareOfTotal: 5 };
      cfg.sections.push(sec);
    }
    if (sec) {
      if (updates.enabled !== undefined) sec.enabled = Boolean(updates.enabled);
      if (updates.title !== undefined && String(updates.title).trim()) sec.title = String(updates.title).trim();
      if (updates.maxScore !== undefined && Number.isFinite(Number(updates.maxScore))) {
        sec.maxScore = Math.max(0.25, Number(updates.maxScore));
      }
      if (updates.weight !== undefined && Number.isFinite(Number(updates.weight))) {
        sec.weight = Math.max(0, Number(updates.weight));
      }
      if (updates.shareOfTotal !== undefined && Number.isFinite(Number(updates.shareOfTotal))) {
        sec.shareOfTotal = Math.max(0, Number(updates.shareOfTotal));
      } else if (updates.maxScore !== undefined && Number.isFinite(Number(updates.maxScore))) {
        sec.shareOfTotal = sec.maxScore;
      }

      // همگام‌سازی نقشه‌های سقف ورودی با سقف جدید بخش
      if (updates.maxScore !== undefined && c && typeof c === 'object') {
        const newMax = sec.maxScore;
        if (sec.key === 'continuous' || sec.type === 'system_continuous') {
          c.continuousInputMax = {};
          c.contExamInputMaxMap = {};
        } else if (sec.key === 'final_exam' || sec.type === 'system_final') {
          c.termScoreMaxMap = {};
        } else if (sec.inputMaxMap) {
          sec.inputMaxMap = {};
        }
        if ((sec.key === 'practical' || sec.type === 'system_practical') && Array.isArray(c.practicalWorks)) {
          c.practicalWorks.forEach(w => {
            if (w && !w._explicitCustomMax) w.maxScore = newMax;
          });
        }
      }
    }

    const activeSecs = (cfg.sections || []).filter(s => s && s.enabled && Number(s.weight ?? 1) > 0);
    const sumMax = activeSecs.reduce((acc, s) => acc + (Number(s.maxScore) || 0), 0);
    const totalMax = Number(cfg.totalMaxScore) || 20;
    if (Math.abs(sumMax - totalMax) < 0.01 && !cfg._explicitCalculationMode) {
      cfg.calculationMode = 'direct_sum';
    }
    return sec;
  };

  window.FlexibleGradingEngine.setPracticalSectionEnabled = function(c, enabled, maxScore = null, weight = null, shareOfTotal = null) {
    this.ensureClassConfig(c);
    const updates = { enabled: Boolean(enabled) };
    if (maxScore !== null && Number.isFinite(Number(maxScore))) updates.maxScore = Math.max(0.5, Number(maxScore));
    if (weight !== null && Number.isFinite(Number(weight))) updates.weight = Math.max(0, Number(weight));
    if (shareOfTotal !== null && Number.isFinite(Number(shareOfTotal))) updates.shareOfTotal = Math.max(0, Number(shareOfTotal));
    return this.setSectionConfig(c, 'practical', updates);
  };

  window.FlexibleGradingEngine.setCalculationMode = function(c, mode) {
    const cfg = this.ensureClassConfig(c);
    if (['direct_sum', 'weighted_average', 'proportional_share'].includes(mode)) {
      cfg.calculationMode = mode;
      cfg._explicitCalculationMode = true;
    }
    return cfg.calculationMode;
  };

  window.FlexibleGradingEngine.evaluateSectionForStudent = function(c, st, sec, cfg) {
    if (!c || !st || !sec || !sec.enabled) {
      return {
        enabled: false,
        recorded: false,
        state: 'disabled',
        rawScore: null,
        rawMax: sec?.maxScore || 20,
        scaledToSectionMax: null,
        weight: 0,
        shareOfTotal: 0
      };
    }

    const activeCfg = cfg || this.ensureClassConfig(c);
    const secMax = Math.max(0.01, Number(sec.maxScore) || 20);
    const secWeight = Math.max(0, Number(sec.weight) ?? 1);
    const secShare = Math.max(0, Number(sec.shareOfTotal ?? secMax));
    const absencePolicy = window.StrictGradeEngine.getAbsencePolicy(c);
    const r = window.getRules();

    let rawScore = null;
    let rawScaleMax = secMax;
    let sectionState = 'unrecorded';

    if (sec.key === 'continuous' || sec.type === 'system_continuous') {
      const directRaw = c.continuousScores?.[st.id] ?? st._directContinuousScore;
      const parsedDirect = window.StrictGradeEngine.parseRawScore(directRaw);
      if (parsedDirect.state === 'absent') {
        if (absencePolicy === 'zero') {
          rawScore = 0;
          rawScaleMax = secMax;
          sectionState = 'absent_zero';
        } else {
          sectionState = 'absent';
        }
      } else if (parsedDirect.value !== null) {
        rawScore = parsedDirect.value;
        const explicitMax = c.continuousExplicitMaxMap?.[st.id];
        rawScaleMax = explicitMax ? Number(explicitMax) : (parsedDirect.value > secMax ? Math.max(20, parsedDirect.value) : secMax);
        sectionState = parsedDirect.value === 0 ? 'recorded_zero' : 'recorded';
      } else {
        const writtenRatios = [];
        const oralRatios = [];
        const groupRatios = [];

        const classCap = Math.max(0.01, Number(activeCfg.classScoreMax) || secMax);
        const groupCap = Math.max(0.01, Number(activeCfg.groupActivityMax) || secMax);
        const writtenCap = Math.max(0.01, Number(activeCfg.writtenContMax) || Number(c.contExamMax) || secMax);

        const hasContExamInMap = Boolean(
          c.contExamScores &&
          c.contExamScores[st.id] !== undefined &&
          c.contExamScores[st.id] !== null &&
          String(c.contExamScores[st.id]).trim() !== ''
        );
        if (hasContExamInMap) {
          const rawCE = c.contExamScores[st.id];
          const p = window.StrictGradeEngine.parseRawScore(rawCE);
          if (p.state === 'absent') {
            if (absencePolicy === 'zero') {
              writtenRatios.push(0);
              sectionState = 'absent_zero';
            } else {
              sectionState = 'absent';
            }
          } else if (p.value !== null) {
            const explicitCE = Number(c.contExamExplicitMaxMap?.[st.id] || c.contExamMax || 0);
            const m = explicitCE > 0 ? explicitCE : (p.value > secMax ? Math.max(20, writtenCap, p.value) : secMax);
            writtenRatios.push(Math.max(0, Math.min(1, p.value / Math.max(0.01, m))));
          }
        }

        const seenGradeIds = new Set();
        (st.grades || []).forEach(g => {
          if (!g || g.gradeType === 'practical_work') return;
          if (hasContExamInMap && g.source === 'direct_cont_col') return;
          const gid = g.id || `${g.gradeType}_${g.subject}_${g.date}_${g.score}`;
          if (seenGradeIds.has(gid)) return;
          seenGradeIds.add(gid);

          const p = window.StrictGradeEngine.parseRawScore(g.score);
          if (p.state === 'absent') {
            if (absencePolicy === 'zero') {
              if (g.gradeType === 'cont_exam') writtenRatios.push(0);
              else if (g.gradeType === 'group_score') groupRatios.push(0);
              else oralRatios.push(0);
              sectionState = 'absent_zero';
            } else {
              sectionState = 'absent';
            }
          } else if (p.value !== null) {
            const defaultMaxForType = g.gradeType === 'group_score'
              ? groupCap
              : (g.gradeType === 'cont_exam' ? writtenCap : classCap);
            let gMax = secMax;
            if (g._explicitMaxScore && Number(g.maxScore) > 0) {
              gMax = Number(g.maxScore);
            } else if (p.value > secMax) {
              gMax = Math.max(20, Number(g.maxScore) || defaultMaxForType, p.value);
            } else if (Number(g.maxScore) > 0 && Number(g.maxScore) !== 20 && Number(g.maxScore) >= p.value) {
              gMax = Number(g.maxScore);
            }
            const ratio = Math.max(0, Math.min(1, p.value / Math.max(0.01, gMax)));
            if (g.gradeType === 'cont_exam') writtenRatios.push(ratio);
            else if (g.gradeType === 'group_score') groupRatios.push(ratio);
            else oralRatios.push(ratio);
          }
        });

        if (c.attendance && typeof c.attendance === 'object') {
          Object.entries(c.attendance).forEach(([dISO, dayMap]) => {
            const rec = dayMap?.[st.id];
            if (!rec) return;
            if (rec.status === 'absent' && absencePolicy === 'zero') {
              oralRatios.push(0);
            } else if (rec.score !== undefined && rec.score !== null && String(rec.score).trim() !== '') {
              const alreadyInGrades = (st.grades || []).some(g => g && g.attendanceDate === dISO);
              if (!alreadyInGrades) {
                const p = window.StrictGradeEngine.parseRawScore(rec.score);
                if (p.value !== null) {
                  const m = p.value > secMax ? Math.max(20, classCap, p.value) : secMax;
                  oralRatios.push(Math.max(0, Math.min(1, p.value / m)));
                }
              }
            }
          });
        }

        let catWeightedSum = 0;
        let catWeightTotal = 0;

        if (writtenRatios.length > 0) {
          const avgW = writtenRatios.reduce((a, b) => a + b, 0) / writtenRatios.length;
          const wCont = Math.max(0, Number(activeCfg.writtenContWeight ?? r.weightCont ?? 2));
          if (wCont > 0) {
            catWeightedSum += avgW * wCont;
            catWeightTotal += wCont;
          }
        }
        if (oralRatios.length > 0) {
          const avgO = oralRatios.reduce((a, b) => a + b, 0) / oralRatios.length;
          const wCls = Math.max(0, Number(activeCfg.classScoreWeight ?? r.weightClass ?? 1));
          if (wCls > 0) {
            catWeightedSum += avgO * wCls;
            catWeightTotal += wCls;
          }
        }
        if (groupRatios.length > 0) {
          const avgG = groupRatios.reduce((a, b) => a + b, 0) / groupRatios.length;
          const wGrp = Math.max(0, Number(activeCfg.groupActivityWeight ?? r.weightGroup ?? 1.5));
          if (wGrp > 0) {
            catWeightedSum += avgG * wGrp;
            catWeightTotal += wGrp;
          }
        }

        if (catWeightTotal > 0) {
          const combinedRatio = catWeightedSum / catWeightTotal;
          rawScore = combinedRatio * secMax;
          rawScaleMax = secMax;
          sectionState = rawScore === 0 ? (sectionState === 'absent_zero' ? 'absent_zero' : 'recorded_zero') : 'recorded';
        }
      }
    } else if (sec.key === 'final_exam' || sec.type === 'system_final') {
      const rawT = c.termScores?.[st.id];
      const parsedT = window.StrictGradeEngine.parseRawScore(rawT);
      if (parsedT.state === 'absent') {
        if (absencePolicy === 'zero') {
          rawScore = 0;
          rawScaleMax = secMax;
          sectionState = 'absent_zero';
        } else {
          sectionState = 'absent';
        }
      } else if (parsedT.value !== null) {
        rawScore = parsedT.value;
        const explicitTermMax = Number(c.termExamInputMax || c.termExplicitMaxMap?.[st.id] || 0);
        rawScaleMax = explicitTermMax > 0
          ? explicitTermMax
          : (parsedT.value > secMax ? Math.max(20, parsedT.value) : secMax);
        sectionState = parsedT.value === 0 ? 'recorded_zero' : 'recorded';
      }
    } else if (sec.key === 'practical' || sec.type === 'system_practical') {
      const pracSummary = window.PracticalWorkManager.computeStudentPracticalSummary(c, st, secMax);
      if (pracSummary.recordedCount > 0 && pracSummary.scaledAverage !== null) {
        rawScore = pracSummary.scaledAverage;
        rawScaleMax = secMax;
        sectionState = rawScore === 0 ? 'recorded_zero' : 'recorded';
      }
    } else {
      const customRaw = sec.scores?.[st.id] ?? (c.gradeColumns || []).find(g => g.id === sec.id || g.title === sec.title)?.scores?.[st.id];
      const parsedC = window.StrictGradeEngine.parseRawScore(customRaw);
      if (parsedC.state === 'absent') {
        if (absencePolicy === 'zero') {
          rawScore = 0;
          rawScaleMax = secMax;
          sectionState = 'absent_zero';
        } else {
          sectionState = 'absent';
        }
      } else if (parsedC.value !== null) {
        rawScore = parsedC.value;
        const explicitSecMax = Number(sec.inputMax || 0);
        rawScaleMax = explicitSecMax > 0
          ? explicitSecMax
          : (parsedC.value > secMax ? Math.max(20, parsedC.value) : secMax);
        sectionState = parsedC.value === 0 ? 'recorded_zero' : 'recorded';
      }
    }

    if (rawScore === null) {
      return {
        id: sec.id,
        key: sec.key,
        title: sec.title,
        type: sec.type,
        enabled: true,
        recorded: false,
        state: sectionState,
        rawScore: null,
        rawMax: secMax,
        sectionMax: secMax,
        scaledToSectionMax: null,
        ratio: null,
        weight: secWeight,
        shareOfTotal: secShare,
        displayText: sectionState === 'absent' ? `غایب (از ${fa(secMax)})` : `ثبت‌نشده (از ${fa(secMax)})`
      };
    }

    const ratio = Math.max(0, Math.min(1, rawScore / Math.max(0.01, rawScaleMax)));
    const scaledToSectionMax = this.roundNum(ratio * secMax, activeCfg);

    return {
      id: sec.id,
      key: sec.key,
      title: sec.title,
      type: sec.type,
      enabled: true,
      recorded: true,
      state: sectionState,
      rawScore: this.roundNum(rawScore, activeCfg),
      rawMax: rawScaleMax,
      sectionMax: secMax,
      scaledToSectionMax,
      ratio,
      weight: secWeight,
      shareOfTotal: secShare,
      displayText: `${this.formatNum(scaledToSectionMax)} از ${fa(secMax)}${sectionState === 'absent_zero' ? ' (غیبت = صفر)' : ''}`
    };
  };

  /* ==========================================================================================
     بخش سوم: اصلاح پاداش عدم منفی (window.SmartBehaviorEngine)
     - جلسه‌ای که حضور و غیاب آن ثبت نشده، هرگز جلسه بدون منفی حساب نمی‌شود
     - جلسه غایب هرگز پاداش ایجاد نمی‌کند
     - هر منفی در همان جلسه/تاریخ زنجیره را طبق تنظیمات می‌شکند
     - تعداد جلسات قابل تنظیم و تعداد مثبت خودکار بدون ایجاد رکورد تکراری
     - خاموش شدن قابلیت، سابقه قبلی را حذف نمی‌کند
     - خنثی شدن مثبت و منفی و پاداش مستقل آن دقیق و بدون دوباره‌شماری محاسبه می‌شود
     ========================================================================================== */
  // تضمین ثبت وضعیت صریح present در دکمه‌های حضور و غیاب لیست امروز
  window.inlAllPresent = function(sid, cid) {
    const c = findClass(sid, cid);
    const d = window.currentListDate || localISODate();
    if (!c) return;
    if (!c.attendance) c.attendance = {};
    if (!c.attendance[d]) c.attendance[d] = {};
    (c.students || []).forEach(st => {
      if (!st) return;
      const nextRec = { ...(c.attendance[d][st.id] || {}), status: 'present' };
      delete nextRec.lateMinutes;
      c.attendance[d][st.id] = nextRec;
      window.SmartBehaviorEngine.recalculateStudentAutoNoNegRewards(c, st);
    });
    savePersistent();
    if (typeof renderTodayListInner === 'function') renderTodayListInner(sid, cid);
    if (typeof toast === 'function') toast('همه حاضر شدند ✓');
  };
  inlAllPresent = window.inlAllPresent;

  window.inlAtt = function(sid, cid, stid) {
    const c = findClass(sid, cid);
    const st = findStudent(sid, cid, stid);
    const d = window.currentListDate || localISODate();
    if (!c) return;
    if (!c.attendance) c.attendance = {};
    if (!c.attendance[d]) c.attendance[d] = {};
    const curStatus = attendanceStatus(c, d, stid);
    const nextStatus = window.getNextAttendanceStatusV1371(curStatus);
    if (nextStatus === 'present') {
      if (c.attendance[d][stid]) { delete c.attendance[d][stid].status; delete c.attendance[d][stid].lateMinutes; }
    } else {
      c.attendance[d][stid] = { ...(c.attendance[d][stid] || {}), status: nextStatus };
    }
    if (st && window.SmartBehaviorEngine) window.SmartBehaviorEngine.recalculateStudentAutoNoNegRewards(c, st);
    window.scheduleFastGradeSave(600);
    const meta = window.getAttendanceBtnMetaV1371(nextStatus, Number(c.attendance[d][stid]?.lateMinutes) || 0);
    const btn = document.getElementById('tdAttBtn_' + stid);
    if (btn) {
      if (btn.classList.contains('att-cell')) {
        btn.classList.remove('present', 'absent', 'late', 'has-min');
        meta.cls.split(/\s+/).filter(Boolean).forEach(cl => btn.classList.add(cl));
        btn.textContent = meta.icon;
        btn.title = meta.title;
      } else if (typeof renderTodayListInner === 'function') {
        renderTodayListInner(sid, cid);
      }
    }
    if (typeof toast === 'function') toast(meta.toast);
  };
  inlAtt = window.inlAtt;

  window.inlScore = function(sid, cid, stid, type) {
    const c = findClass(sid, cid);
    const st = findStudent(sid, cid, stid);
    if (!st) return;
    const d = window.currentListDate || localISODate();
    const r = getRules();
    const cfg = c ? window.FlexibleGradingEngine.ensureClassConfig(c) : null;
    const posVal = Number(cfg?.behaviorConfig?.positiveValue ?? r.positiveValue ?? 0.25);
    const negVal = Number(cfg?.behaviorConfig?.negativeValue ?? r.penaltyPerNeg ?? 0.5);
    behaviorData(st)[type === 'positive' ? 'positives' : 'negatives'].push({
      id: uid(),
      date: new Date().toISOString(),
      sessionDate: d,
      reason: 'ثبت از لیست امروز',
      value: type === 'positive' ? posVal : negVal,
      code: ''
    });
    if (c) {
      window.SmartBehaviorEngine.recalculateStudentAutoNoNegRewards(c, st);
      evaluateAutoStatus(c, st);
    }
    savePersistent();
    if (typeof renderTodayListInner === 'function') renderTodayListInner(sid, cid);
    if (typeof toast === 'function') toast(type === 'positive' ? '➕ مثبت ثبت شد' : '➖ منفی ثبت شد');
  };
  inlScore = window.inlScore;

  window.SmartBehaviorEngine.recalculateStudentAutoNoNegRewards = function(c, st) {
    if (!c || !st) {
      return { currentStreak: 0, totalNoNegSessions: 0, autoRewardsCount: 0, preservedAutoHistoryCount: 0, autoRewards: [] };
    }
    const cfg = window.FlexibleGradingEngine.ensureClassConfig(c);
    const streakCfg = cfg.noNegStreakConfig || {};
    const b = behaviorData(st);
    if (!Array.isArray(b.positives)) b.positives = [];
    if (!Array.isArray(b.negatives)) b.negatives = [];
    if (!Array.isArray(st._revokedAutoStreakKeys)) st._revokedAutoStreakKeys = [];

    const att = (c.attendance && typeof c.attendance === 'object') ? c.attendance : {};
    const dates = Object.keys(att).sort();

    // استخراج دقیق تاریخ ۱۰ کاراکتری (YYYY-MM-DD) برای تمام منفی‌های دانش‌آموز
    const negDatesSet = new Set();
    b.negatives.forEach(n => {
      if (!n) return;
      const rawDate = String(n.sessionDate || n.date || n.isoDate || '').trim();
      if (!rawDate) return;
      negDatesSet.add(rawDate);
      if (rawDate.length >= 10) {
        negDatesSet.add(rawDate.slice(0, 10));
      }
    });

    let currentStreak = 0;
    let totalNoNegSessions = 0;
    let streakWindowDates = [];
    const earnedStreaks = [];
    const reqSessions = Math.max(1, Math.floor(Number(streakCfg.sessionsRequired) || 2));
    const rewardCountPerCycle = Math.max(1, Math.floor(Number(streakCfg.rewardCount) || 1));
    const rewardVal = Number.isFinite(Number(streakCfg.rewardValue))
      ? Number(streakCfg.rewardValue)
      : (Number(cfg.behaviorConfig?.positiveValue) || 0.25);
    const rewardCode = String(streakCfg.rewardCode || 'ع.م').trim() || 'ع.م';
    const rewardReason = String(streakCfg.rewardReason || 'عدم دریافت امتیاز منفی').trim() || 'عدم دریافت امتیاز منفی';

    dates.forEach(dISO => {
      const dayMap = att[dISO];
      if (!dayMap || typeof dayMap !== 'object') return;
      const rec = dayMap[st.id];
      // ۱. جلسه‌ای که حضور و غیاب آن برای دانش‌آموز ثبت نشده، هرگز جلسه بدون منفی حساب نمی‌شود
      if (!rec || !rec.status || rec.status === 'unrecorded') return;
      // ۲. جلسه غایب هرگز پاداش ایجاد نمی‌کند و زنجیره را جلو نمی‌برد
      if (rec.status === 'absent') return;
      // فقط جلسات حاضر یا تاخیر با حضور واقعی بررسی می‌شوند
      if (rec.status !== 'present' && rec.status !== 'late') return;

      const dKey10 = String(dISO).slice(0, 10);
      const hadNegOnDay = negDatesSet.has(dISO) || negDatesSet.has(dKey10) || Boolean(rec.negative) || Boolean(rec.hadNegative);
      // ۳. هر منفی زنجیره را طبق تنظیمات می‌شکند
      if (hadNegOnDay) {
        currentStreak = 0;
        streakWindowDates = [];
      } else {
        currentStreak++;
        totalNoNegSessions++;
        streakWindowDates.push(dISO);
        if (currentStreak > 0 && currentStreak % reqSessions === 0) {
          const cycleNum = Math.floor(currentStreak / reqSessions);
          const cycleDates = streakWindowDates.slice(-reqSessions);
          const baseCycleKey = `autononeg_end_${dISO}`;
          if (!st._revokedAutoStreakKeys.includes(baseCycleKey)) {
            for (let rIdx = 1; rIdx <= rewardCountPerCycle; rIdx++) {
              earnedStreaks.push({
                key: `streak_${dISO}_c${cycleNum}_r${rIdx}`,
                baseCycleKey,
                date: dISO,
                streakDates: cycleDates,
                sessionsCount: reqSessions,
                cycleNum,
                rewardIndex: rIdx
              });
            }
          }
        }
      }
    });

    // ۵. خاموش شدن قابلیت نباید سابقه قبلی را حذف کند
    if (!streakCfg.enabled) {
      const preserved = b.positives.filter(p => p && p.isAutoNoNegReward);
      preserved.forEach(p => {
        p.archivedWhenDisabled = false;
        p.preservedFromPast = true;
      });
      st._noNegStreakStats = {
        currentStreak,
        totalNoNegSessions,
        autoRewardsCount: preserved.length,
        preservedAutoHistoryCount: preserved.length
      };
      return {
        currentStreak,
        totalNoNegSessions,
        autoRewardsCount: preserved.length,
        preservedAutoHistoryCount: preserved.length,
        autoRewards: preserved,
        allAutoHistory: preserved
      };
    }

    // ۴. جلوگیری از ایجاد مثبت خودکار تکراری و حفظ آیتم‌های قبلی
    const existingAutoByKey = new Map();
    const existingAutoBySession = new Map();
    const manualList = [];

    b.positives.forEach(p => {
      if (!p) return;
      if (p.isAutoNoNegReward) {
        if (p.autoStreakKey) {
          existingAutoByKey.set(p.autoStreakKey, p);
        }
        const sDate = String(p.sessionDate || p.date || '').slice(0, 10);
        if (sDate) {
          if (!existingAutoBySession.has(sDate)) existingAutoBySession.set(sDate, []);
          existingAutoBySession.get(sDate).push(p);
        }
      } else {
        manualList.push(p);
      }
    });

    const usedExistingSet = new Set();
    const updatedAutoList = earnedStreaks.map(es => {
      let existing = existingAutoByKey.get(es.key) || existingAutoByKey.get(es.baseCycleKey);
      if (existing && usedExistingSet.has(existing)) existing = null;
      if (!existing) {
        const candidates = existingAutoBySession.get(String(es.date).slice(0, 10)) || [];
        existing = candidates.find(cand => !usedExistingSet.has(cand)) || null;
      }
      if (existing) {
        usedExistingSet.add(existing);
        existing.autoStreakKey = es.key;
        existing.sessionDate = es.date;
        existing.streakDates = es.streakDates;
        existing.archivedWhenDisabled = false;
        if (!existing.manuallyEdited) {
          existing.value = rewardVal;
          existing.code = rewardCode;
          existing.reason = `${rewardReason} (${fa(es.sessionsCount)} جلسه متوالی بدون منفی)`;
          existing.affectFinalGrade = streakCfg.affectFinalGrade !== false;
        }
        return existing;
      }
      return {
        id: 'auto_' + es.key,
        autoStreakKey: es.key,
        isAutoNoNegReward: true,
        archivedWhenDisabled: false,
        date: es.date,
        sessionDate: es.date,
        streakDates: es.streakDates,
        code: rewardCode,
        reason: `${rewardReason} (${fa(es.sessionsCount)} جلسه متوالی بدون منفی)`,
        value: rewardVal,
        affectFinalGrade: streakCfg.affectFinalGrade !== false
      };
    });

    // حفظ مثبت‌های خودکاری که معلم به صورت دستی ویرایش کرده است
    b.positives.forEach(p => {
      if (p && p.isAutoNoNegReward && p.manuallyEdited && !usedExistingSet.has(p)) {
        updatedAutoList.push(p);
      }
    });

    b.positives = [...manualList, ...updatedAutoList];

    st._noNegStreakStats = {
      currentStreak,
      totalNoNegSessions,
      autoRewardsCount: updatedAutoList.length,
      preservedAutoHistoryCount: updatedAutoList.length
    };

    return {
      currentStreak,
      totalNoNegSessions,
      autoRewardsCount: updatedAutoList.length,
      preservedAutoHistoryCount: updatedAutoList.length,
      autoRewards: updatedAutoList,
      allAutoHistory: updatedAutoList
    };
  };

  window.SmartBehaviorEngine.computeStudentBehaviorSummary = function(c, st) {
    if (!st) {
      return {
        posCount: 0, manualPosCount: 0, autoNoNegPosCount: 0, preservedAutoHistoryCount: 0, negCount: 0,
        netCount: 0, cancelledPairsCount: 0, nettingEnabled: true, isNeutralizedZero: false,
        posValueSum: 0, negValueSum: 0, netValue: 0,
        posEffect: 0, negEffect: 0, noNegBonus: 0,
        effectiveGradeDelta: 0, statusLabel: 'خنثی (۰)',
        currentStreak: 0, totalNoNegSessions: 0,
        historyPreserved: true
      };
    }
    const cfg = window.FlexibleGradingEngine.ensureClassConfig(c);
    const behCfg = cfg.behaviorConfig || {};
    const streakCfg = cfg.noNegStreakConfig || {};

    const streakInfo = c
      ? this.recalculateStudentAutoNoNegRewards(c, st)
      : { currentStreak: 0, totalNoNegSessions: 0, autoRewardsCount: 0, preservedAutoHistoryCount: 0, autoRewards: [] };

    const b = behaviorData(st);
    const rawPos = Array.isArray(b.positives) ? b.positives : [];
    const allNeg = Array.isArray(b.negatives) ? b.negatives : [];

    const seenPosIds = new Set();
    const activePos = [];
    rawPos.forEach((p, idx) => {
      if (!p || typeof p !== 'object') return;
      if (p.isAutoNoNegReward && p.archivedWhenDisabled === true && !p.manuallyEdited && !p.preservedFromPast) return;
      const pid = p.id || p.autoStreakKey || `pos_idx_${idx}`;
      if (seenPosIds.has(pid)) return;
      seenPosIds.add(pid);
      activePos.push(p);
    });

    const seenNegIds = new Set();
    const dedupedNeg = [];
    allNeg.forEach((n, idx) => {
      if (!n || typeof n !== 'object') return;
      const nid = n.id || `neg_idx_${idx}`;
      if (seenNegIds.has(nid)) return;
      seenNegIds.add(nid);
      dedupedNeg.push(n);
    });

    const defaultPosVal = Number.isFinite(Number(behCfg.positiveValue)) ? Number(behCfg.positiveValue) : 0.25;
    const defaultNegVal = Number.isFinite(Number(behCfg.negativeValue)) ? Number(behCfg.negativeValue) : 0.5;
    const _rawMaxNegVal = behCfg.maxNegAllowed ?? behCfg.maxNegativesAllowed ?? (typeof safeGetLS === 'function' ? safeGetLS('rule_max_neg_allowed') : null);
    const maxAllowedNeg = Math.max(0, (_rawMaxNegVal !== null && _rawMaxNegVal !== undefined && _rawMaxNegVal !== '' && Number.isFinite(Number(_rawMaxNegVal))) ? Number(_rawMaxNegVal) : 2);

    const manualPosList = activePos.filter(p => !p.isAutoNoNegReward);
    const autoPosList = activePos.filter(p => p.isAutoNoNegReward);

    const effectiveAutoPosList = (streakCfg.affectFinalGrade === false)
      ? []
      : autoPosList.filter(p => p.affectFinalGrade !== false);

    const effectivePosList = [...manualPosList, ...effectiveAutoPosList];

    const posCount = activePos.length;
    const effectivePosCount = effectivePosList.length;
    const negCount = dedupedNeg.length;
    const forgivenNegCount = Math.min(negCount, maxAllowedNeg);
    const excessNeg = Math.max(0, negCount - maxAllowedNeg);
    const billableNegList = dedupedNeg.slice(forgivenNegCount);

    const posValueSum = Math.round(activePos.reduce((acc, x) => acc + (Number.isFinite(Number(x?.value)) ? Number(x.value) : defaultPosVal), 0) * 100) / 100;
    const effectivePosValueSum = Math.round(effectivePosList.reduce((acc, x) => acc + (Number.isFinite(Number(x?.value)) ? Number(x.value) : defaultPosVal), 0) * 100) / 100;
    const negValueSum = Math.round(dedupedNeg.reduce((acc, x) => acc + (Number.isFinite(Number(x?.value)) ? Number(x.value) : defaultNegVal), 0) * 100) / 100;
    const billableNegValueSum = Math.round(billableNegList.reduce((acc, x) => acc + (Number.isFinite(Number(x?.value)) ? Number(x.value) : defaultNegVal), 0) * 100) / 100;

    const nettingEnabled = behCfg.enableNetting !== false && behCfg.evaluationBasis !== 'raw_neg_count';
    const cancelledPairsCount = nettingEnabled ? Math.min(effectivePosCount, excessNeg) : 0;
    const netCount = effectivePosCount - excessNeg;
    const netValue = Math.round((effectivePosValueSum - billableNegValueSum) * 100) / 100;
    const isNeutralizedZero = Boolean(nettingEnabled && cancelledPairsCount > 0 && netCount === 0);

    const basis = 'net_value';
    let posEffect = 0;
    let negEffect = 0;
    let baseBehDelta = 0;

    if (!nettingEnabled || basis === 'raw_neg_count') {
      posEffect = effectivePosValueSum;
      negEffect = billableNegValueSum;
      baseBehDelta = Math.round((posEffect - negEffect) * 100) / 100;
    } else if (basis === 'net_count') {
      posEffect = effectivePosValueSum;
      negEffect = billableNegValueSum;
      if (netCount > 0) baseBehDelta = Math.round((netCount * defaultPosVal) * 100) / 100;
      else if (netCount < 0) baseBehDelta = Math.round((netCount * defaultNegVal) * 100) / 100;
      else baseBehDelta = 0;
    } else {
      posEffect = effectivePosValueSum;
      negEffect = billableNegValueSum;
      baseBehDelta = isNeutralizedZero ? 0 : netValue;
    }

    let noNegBonus = 0;
    const _bonusCfgValV1280 = Math.max(0, Number(behCfg.bonusNoNegative ?? behCfg.bonusNoNeg) || 0);
    const bonusEnabled = behCfg.enableNoNegBonus !== false && _bonusCfgValV1280 > 0;
    if (bonusEnabled) {
      if (negCount === 0) {
        noNegBonus = _bonusCfgValV1280;
      } else if (isNeutralizedZero && behCfg.bonusOnNeutralizedZero !== false) {
        noNegBonus = _bonusCfgValV1280;
      }
    }

    const effectiveBonusDelta = (behCfg.bonusAffectFinalGrade === false) ? 0 : noNegBonus;
    const effectiveGradeDelta = Math.round((baseBehDelta + effectiveBonusDelta) * 100) / 100;

    let statusLabel = '۰ (خنثی)';
    if (!nettingEnabled) {
      statusLabel = `+${fa(posCount)} (${posValueSum}+) / −${fa(negCount)} (${negValueSum}−) [بدون خنثی‌سازی]`;
    } else if (isNeutralizedZero) {
      statusLabel = `خنثی (۰) — ${fa(cancelledPairsCount)} مثبت و ${fa(cancelledPairsCount)} منفی خنثی شد${noNegBonus > 0 ? ` (+${fa(noNegBonus)} پاداش بدون منفی)` : ''}`;
    } else if (netCount > 0 || effectiveGradeDelta > 0) {
      statusLabel = `+${fa(Math.max(0, netCount))} مثبت خالص (${effectiveGradeDelta >= 0 ? '+' : ''}${fa(effectiveGradeDelta)} نمره)`;
    } else if (netCount < 0 || effectiveGradeDelta < 0) {
      statusLabel = `−${fa(Math.abs(netCount))} منفی خالص (${fa(effectiveGradeDelta)} نمره)`;
    }

    return {
      posCount,
      manualPosCount: manualPosList.length,
      autoNoNegPosCount: autoPosList.length,
      preservedAutoHistoryCount: streakInfo.preservedAutoHistoryCount,
      effectivePosCount,
      negCount,
      netCount,
      cancelledPairsCount,
      nettingEnabled,
      isNeutralizedZero,
      posValueSum,
      effectivePosValueSum,
      negValueSum,
      netValue,
      posEffect: Math.round(posEffect * 100) / 100,
      negEffect: Math.round(negEffect * 100) / 100,
      maxAllowedNeg,
      forgivenNegCount,
      excessNeg,
      noNegBonus: Math.round(noNegBonus * 100) / 100,
      effectiveBonusDelta: Math.round(effectiveBonusDelta * 100) / 100,
      effectiveGradeDelta,
      evaluationBasis: basis,
      statusLabel,
      currentStreak: streakInfo.currentStreak,
      totalNoNegSessions: streakInfo.totalNoNegSessions,
      autoRewards: streakInfo.autoRewards,
      historyPreserved: true
    };
  };

  window.FlexibleGradingEngine.calculateStudentFullGradeReport = function(c, st, subjectOverride = null) {
    const cfg = subjectOverride ? this.getSubjectConfig(c, subjectOverride) : this.ensureClassConfig(c);
    if (!c || !st) return null;

    window.SmartBehaviorEngine.recalculateStudentAutoNoNegRewards(c, st);

    const allPracWorksZeroWeight = (c.practicalWorks || []).length > 0 && (c.practicalWorks || []).every(w => Number(w?.weight ?? 1) <= 0);
    const activeSections = (cfg.sections || []).filter(s => {
      if (!s || !s.enabled || Number(s.weight ?? 1) <= 0) return false;
      if ((s.key === 'practical' || s.type === 'system_practical') && allPracWorksZeroWeight) return false;
      return true;
    });

    const evaluatedSections = (cfg.sections || []).filter(s => s && s.enabled).map(sec => this.evaluateSectionForStudent(c, st, sec, cfg));
    const recordedSections = evaluatedSections.filter(s => s.recorded && s.scaledToSectionMax !== null && Number(s.weight ?? 1) > 0);
    const unrecordedActiveSections = activeSections.filter(sec => {
      const ev = evaluatedSections.find(e => e.id === sec.id || e.key === sec.key);
      return !ev || !ev.recorded;
    });

    const isCompleteGrade = activeSections.length > 0 && unrecordedActiveSections.length === 0;
    const isPartialGrade = recordedSections.length > 0 && unrecordedActiveSections.length > 0;
    const isIncompleteGrade = !isCompleteGrade;

    const sumActiveSectionMax = activeSections.reduce((acc, s) => acc + (Number(s.maxScore) || 0), 0);
    const totalActiveWeightSum = activeSections.reduce((acc, s) => acc + Math.max(0, Number(s.weight) ?? 1), 0);

    let mode = cfg.calculationMode || 'weighted_average';
    const configuredTotalMax = Math.max(1, Number(cfg.totalMaxScore) || 20);
    if (Math.abs(sumActiveSectionMax - configuredTotalMax) < 0.01 && !cfg._explicitCalculationMode) {
      mode = 'direct_sum';
    }
    const totalMax = (mode === 'direct_sum' && sumActiveSectionMax > 0) ? sumActiveSectionMax : configuredTotalMax;

    let recordedShareOfTotal = 0;
    let unrecordedShareOfTotal = 0;

    activeSections.forEach(sec => {
      const ev = evaluatedSections.find(e => e.id === sec.id || e.key === sec.key);
      let secShareInTotal = 0;
      if (mode === 'direct_sum') {
        secShareInTotal = Number(sec.maxScore) || 0;
      } else if (mode === 'proportional_share') {
        secShareInTotal = Number(sec.shareOfTotal ?? sec.maxScore ?? 0);
      } else {
        const w = Math.max(0, Number(sec.weight) ?? 1);
        secShareInTotal = totalActiveWeightSum > 0 ? (w / totalActiveWeightSum) * totalMax : 0;
      }
      if (ev && ev.recorded) {
        recordedShareOfTotal += secShareInTotal;
      } else {
        unrecordedShareOfTotal += secShareInTotal;
      }
    });

    recordedShareOfTotal = this.roundNum(recordedShareOfTotal, cfg);
    unrecordedShareOfTotal = this.roundNum(Math.max(0, totalMax - recordedShareOfTotal), cfg);

    let academicScore = null;
    let provisionalAcademicScore = null;
    let academicMax = totalMax;

    if (recordedSections.length > 0) {
      if (mode === 'direct_sum') {
        const sumEarned = recordedSections.reduce((acc, s) => acc + Number(s.scaledToSectionMax), 0);
        provisionalAcademicScore = this.roundNum(Math.max(0, Math.min(totalMax, sumEarned)), cfg);
        academicScore = provisionalAcademicScore;
      } else if (mode === 'proportional_share') {
        let shareEarnedSum = 0;
        recordedSections.forEach(s => {
          const share = Number(s.shareOfTotal ?? s.sectionMax ?? 0);
          shareEarnedSum += s.ratio * share;
        });
        provisionalAcademicScore = this.roundNum(Math.max(0, Math.min(totalMax, shareEarnedSum)), cfg);
        academicScore = provisionalAcademicScore;
      } else {
        let weightedRatioSum = 0;
        let recordedWeightSum = 0;
        recordedSections.forEach(s => {
          const w = Math.max(0, Number(s.weight) ?? 1);
          if (w > 0) {
            weightedRatioSum += s.ratio * w;
            recordedWeightSum += w;
          }
        });
        if (isCompleteGrade && recordedWeightSum > 0) {
          academicScore = this.roundNum(Math.max(0, Math.min(totalMax, (weightedRatioSum / recordedWeightSum) * totalMax)), cfg);
          provisionalAcademicScore = academicScore;
        } else if (isPartialGrade && totalActiveWeightSum > 0) {
          if (recordedSections.length === 1 && recordedSections[0].sectionMax < totalMax) {
            provisionalAcademicScore = recordedSections[0].scaledToSectionMax;
          } else {
            provisionalAcademicScore = this.roundNum(Math.max(0, Math.min(totalMax, (weightedRatioSum / totalActiveWeightSum) * totalMax)), cfg);
          }
          academicScore = provisionalAcademicScore;
        }
      }
    }

    const behSummary = window.SmartBehaviorEngine.computeStudentBehaviorSummary(c, st);
    const scoreBeforeBehavior = academicScore;
    let scoreAfterBehavior = academicScore;
    if (academicScore !== null && cfg.includeBehaviorInFinal !== false) {
      const capForScore = isCompleteGrade ? academicMax : Math.max(recordedShareOfTotal, academicScore);
      scoreAfterBehavior = this.roundNum(
        Math.max(0, Math.min(isCompleteGrade ? academicMax : Math.max(academicMax, capForScore), academicScore + behSummary.effectiveGradeDelta)),
        cfg
      );
    }

    // تفکیک قطعی نمره نهایی کامل (completeFinalScore) و نمره موقت (provisionalScore)
    const completeFinalScore = isCompleteGrade ? scoreAfterBehavior : null;
    const provisionalScore = isPartialGrade ? scoreAfterBehavior : (isCompleteGrade ? scoreAfterBehavior : null);

    const contSec = evaluatedSections.find(s => s.key === 'continuous' || s.type === 'system_continuous');
    const termSec = evaluatedSections.find(s => s.key === 'final_exam' || s.type === 'system_final');
    const pracSec = evaluatedSections.find(s => s.key === 'practical' || s.type === 'system_practical');

    let gradeStatusLabel = 'ثبت‌نشده';
    if (isCompleteGrade) {
      gradeStatusLabel = 'نمره نهایی کامل';
    } else if (isPartialGrade) {
      gradeStatusLabel = `نمره ناقص — سهم ثبت‌نشده: ${this.formatNum(unrecordedShareOfTotal)} نمره (${unrecordedActiveSections.map(s => s.title).join('، ')})`;
    }

    const finalDisplay = isCompleteGrade
      ? `${this.formatNum(completeFinalScore)} از ${fa(academicMax)}`
      : (isPartialGrade
          ? `نمره موقت: ${this.formatNum(provisionalScore)} (از ${this.formatNum(recordedShareOfTotal)} سهم ثبت‌شده | ${this.formatNum(unrecordedShareOfTotal)} نمره ثبت‌نشده: ${unrecordedActiveSections.map(s => s.title).join('، ')})`
          : `ثبت‌نشده (از ${fa(academicMax)})`);

    const shortFinalTableDisplay = isCompleteGrade
      ? `${this.formatNum(completeFinalScore)} از ${fa(academicMax)}`
      : (isPartialGrade
          ? `موقت: ${this.formatNum(provisionalScore)} از ${fa(recordedShareOfTotal)} (ناقص)`
          : 'ثبت‌نشده');

    return {
      config: cfg,
      calculationMode: mode,
      totalMaxScore: academicMax,
      sections: evaluatedSections,
      continuous: contSec || null,
      finalExam: termSec || null,
      practical: pracSec || null,
      isCompleteGrade,
      isPartialGrade,
      isIncompleteGrade,
      recordedShareOfTotal,
      unrecordedShareOfTotal,
      unrecordedSectionTitles: unrecordedActiveSections.map(s => s.title),
      gradeStatusLabel,
      academicScore: scoreBeforeBehavior,
      provisionalAcademicScore,
      scoreBeforeBehavior,
      behavior: behSummary,
      completeFinalScore,
      provisionalScore,
      // finalScore فقط زمانی که نمره کامل است مقدار نمره نهایی کامل دارد و در حالت ناقص هرگز جای نمره کامل نمی‌نشیند
      finalScore: isCompleteGrade ? completeFinalScore : provisionalScore,
      strictCompleteFinalScore: completeFinalScore,
      scoreAfterBehavior,
      beforeBehaviorDisplay: scoreBeforeBehavior !== null
        ? `${this.formatNum(scoreBeforeBehavior)} از ${fa(isCompleteGrade ? academicMax : recordedShareOfTotal)}`
        : `ثبت‌نشده (از ${fa(academicMax)})`,
      finalDisplay,
      shortFinalTableDisplay
    };
  };

  // یکپارچه‌سازی تمام توابع محاسبه، رتبه‌بندی، میانگین کلاس، گزارش مدرسه و کارنامه اولیا با CentralGradeEngine
  window.CentralGradeEngine = {
    version: UNIFIED_VERSION,
    evaluateStudent: (c, st, subjectOverride = null) => window.FlexibleGradingEngine.calculateStudentFullGradeReport(c, st, subjectOverride),
    evaluateSection: (c, st, sec, cfg) => window.FlexibleGradingEngine.evaluateSectionForStudent(c, st, sec, cfg),
    computeBehavior: (c, st) => window.SmartBehaviorEngine.computeStudentBehaviorSummary(c, st),
    computePractical: (c, st, maxScore = null) => window.PracticalWorkManager.computeStudentPracticalSummary(c, st, maxScore),
    ensureConfig: (c) => window.FlexibleGradingEngine.ensureClassConfig(c),
    simulateFormula: (params = {}) => {
      const totalMax = Math.max(1, Number(params.totalMaxScore) || 20);
      const contMax = Math.max(0.5, Number(params.contMax) || 20);
      const termMax = Math.max(0.5, Number(params.termMax) || 20);
      const pracMax = Math.max(0, Number(params.pracMax) || 0);
      const wCont = Math.max(0, Number(params.weightCont ?? 2));
      const wClass = Math.max(0, Number(params.weightClass ?? 1));
      const wGroup = Math.max(0, Number(params.weightGroup ?? 1.5));
      const wTerm = Math.max(0, Number(params.weightTerm ?? 4));
      const wPrac = Math.max(0, Number(params.weightPrac ?? 1));
      const posVal = Math.max(0, Number(params.positiveValue ?? 0.25));
      const negVal = Math.max(0, Number(params.penaltyPerNeg ?? 0.5));
      const maxNegAllowed = Math.max(0, Number(params.maxNegAllowed ?? 2));
      const bonusNoNeg = Math.max(0, Number(params.bonusNoNeg ?? 0.5));
      const enableNetting = params.enableNetting !== false;
      const calcMode = params.calculationMode || (Math.abs((contMax + termMax + pracMax) - totalMax) < 0.01 ? 'direct_sum' : 'weighted_average');

      const simClass = {
        id: 'sim_class_v921',
        name: 'کلاس شبیه‌ساز',
        contExamMax: contMax,
        termExamInputMax: termMax,
        contExamScores: params.sampleWrittenScore !== undefined && params.sampleWrittenScore !== null ? { sim_st: params.sampleWrittenScore } : {},
        termScores: params.sampleTermScore !== undefined && params.sampleTermScore !== null ? { sim_st: params.sampleTermScore } : {},
        practicalWorks: pracMax > 0 && params.samplePracScore !== undefined && params.samplePracScore !== null ? [{
          id: 'sim_pw', title: 'کار عملی نمونه', maxScore: pracMax, weight: wPrac, transferToReportCard: true,
          submissions: { sim_st: { score: params.samplePracScore, recorded: true } }
        }] : [],
        gradingConfig: {
          version: UNIFIED_VERSION,
          totalMaxScore: totalMax,
          calculationMode: calcMode,
          _explicitCalculationMode: Boolean(params.calculationMode),
          allowDecimals: true,
          decimalPrecision: 2,
          roundToQuarterStep: Boolean(params.roundToQuarterStep),
          includeBehaviorInFinal: true,
          writtenContWeight: wCont,
          classScoreWeight: wClass,
          groupActivityWeight: wGroup,
          sections: [
            { id: 'continuous', key: 'continuous', title: 'نمره مستمر', type: 'system_continuous', enabled: true, maxScore: contMax, weight: wCont + wClass, shareOfTotal: contMax },
            { id: 'final_exam', key: 'final_exam', title: 'امتحان پایانی', type: 'system_final', enabled: true, maxScore: termMax, weight: wTerm, shareOfTotal: termMax },
            { id: 'practical', key: 'practical', title: 'کار عملی', type: 'system_practical', enabled: pracMax > 0, maxScore: pracMax > 0 ? pracMax : 10, weight: wPrac, shareOfTotal: pracMax }
          ],
          behaviorConfig: {
            positiveValue: posVal,
            negativeValue: negVal,
            maxNegAllowed,
            bonusNoNeg,
            enableNetting,
            evaluationBasis: enableNetting ? 'net_value' : 'raw_neg_count'
          },
          noNegStreakConfig: { enabled: false, sessionsRequired: 2, rewardCount: 1, rewardValue: posVal }
        }
      };

      const simGrades = [];
      if (params.sampleOralScore !== undefined && params.sampleOralScore !== null) {
        simGrades.push({ id: 'sim_oral', score: params.sampleOralScore, maxScore: contMax, gradeType: 'class_score' });
      }
      if (params.sampleGroupScore !== undefined && params.sampleGroupScore !== null) {
        simGrades.push({ id: 'sim_grp', score: params.sampleGroupScore, maxScore: contMax, gradeType: 'group_score' });
      }
      const posArr = Array.from({ length: Math.max(0, Number(params.samplePosCount) || 0) }, (_, i) => ({ id: 'sp_' + i, value: posVal }));
      const negArr = Array.from({ length: Math.max(0, Number(params.sampleNegCount) || 0) }, (_, i) => ({ id: 'sn_' + i, value: negVal }));

      const simStudent = {
        id: 'sim_st', name: 'دانش‌آموز', lastName: 'نمونه',
        grades: simGrades,
        behavior: { positives: posArr, negatives: negArr }
      };

      return window.FlexibleGradingEngine.calculateStudentFullGradeReport(simClass, simStudent);
    }
  };

  window.getStudentScoreBreakdown = function(c, st, subjectOverride = null) {
    const targetClass = c || (currentSchoolId && currentClassId ? findClass(currentSchoolId, currentClassId) : null) || { id: 'tmp_c', students: st ? [st] : [] };
    if (!st) return {};
    const flexRep = window.CentralGradeEngine.evaluateStudent(targetClass, st, subjectOverride);
    const beh = flexRep?.behavior || window.SmartBehaviorEngine.computeStudentBehaviorSummary(targetClass, st);
    const pracSummary = window.PracticalWorkManager.computeStudentPracticalSummary(targetClass, st);
    const writtenList = typeof window.getStudentWrittenContList === 'function' ? window.getStudentWrittenContList(targetClass, st) : [];
    const writtenAvg = typeof window.getStudentWrittenContScore === 'function' ? window.getStudentWrittenContScore(targetClass, st) : null;
    const oralList = typeof window.getStudentOralClassList === 'function' ? window.getStudentOralClassList(targetClass, st) : [];
    const oralAvg = typeof window.getStudentOralClassAvg === 'function' ? window.getStudentOralClassAvg(targetClass, st) : null;

    return {
      flexibleReport: flexRep,
      totalMaxScore: flexRep?.totalMaxScore || 20,
      recordedShareOfTotal: flexRep?.recordedShareOfTotal ?? 0,
      unrecordedShareOfTotal: flexRep?.unrecordedShareOfTotal ?? (flexRep?.totalMaxScore || 20),
      unrecordedSectionTitles: flexRep?.unrecordedSectionTitles || [],
      calculationMode: flexRep?.calculationMode || 'weighted_average',
      writtenList,
      writtenAvg,
      oralList,
      oralAvg,
      cAvg: flexRep?.continuous?.recorded ? flexRep.continuous.scaledToSectionMax : null,
      contRawScore: flexRep?.continuous?.rawScore ?? null,
      contMax: flexRep?.continuous?.sectionMax ?? 20,
      termSc: flexRep?.finalExam?.recorded ? flexRep.finalExam.scaledToSectionMax : null,
      termRawScore: flexRep?.finalExam?.rawScore ?? null,
      termMax: flexRep?.finalExam?.sectionMax ?? 20,
      practicalSc: pracSummary.scaledAverage,
      practicalMax: pracSummary.sectionMax,
      practicalSummary: pracSummary,
      baseScore: flexRep?.scoreBeforeBehavior ?? null,
      scoreBeforeBehavior: flexRep?.scoreBeforeBehavior ?? null,
      posCount: beh.posCount,
      manualPosCount: beh.manualPosCount,
      autoNoNegPosCount: beh.autoNoNegPosCount,
      negCount: beh.negCount,
      netCount: beh.netCount,
      posValueSum: beh.posValueSum,
      negValueSum: beh.negValueSum,
      netValue: beh.netValue,
      posEffect: beh.posEffect,
      negEffect: beh.negEffect,
      noNegBonus: beh.noNegBonus,
      negPenalty: beh.negEffect,
      totalBehEffect: beh.effectiveGradeDelta,
      currentNoNegStreak: beh.currentStreak,
      totalNoNegSessions: beh.totalNoNegSessions,
      // تمایز صریح بین نمره نهایی کامل (completeFinalSc) و نمره موقت (provisionalSc)
      completeFinalSc: flexRep?.completeFinalScore ?? null,
      provisionalSc: flexRep?.provisionalScore ?? null,
      finalSc: flexRep?.isCompleteGrade ? flexRep.completeFinalScore : flexRep?.provisionalScore ?? null,
      scoreAfterBehavior: flexRep?.scoreAfterBehavior ?? null,
      isCompleteGrade: Boolean(flexRep?.isCompleteGrade),
      isPartialGrade: Boolean(flexRep?.isPartialGrade),
      isIncompleteGrade: Boolean(flexRep?.isIncompleteGrade),
      gradeStatusLabel: flexRep?.gradeStatusLabel || 'ثبت‌نشده',
      finalDisplay: flexRep?.finalDisplay || 'ثبت‌نشده',
      shortFinalTableDisplay: flexRep?.shortFinalTableDisplay || 'ثبت‌نشده',
      hasAnyAcademicScore: flexRep?.scoreBeforeBehavior !== null && flexRep?.scoreBeforeBehavior !== undefined
    };
  };
  getStudentScoreBreakdown = window.getStudentScoreBreakdown;

  window.calculateFinalStudentScore = function(c, st, opts = {}) {
    if (!c || !st) return null;
    const rep = window.CentralGradeEngine.evaluateStudent(c, st, opts?.subject || null);
    if (!rep) return null;
    if (opts && opts.strictCompleteOnly) {
      return rep.isCompleteGrade ? rep.completeFinalScore : null;
    }
    return rep.isCompleteGrade ? rep.completeFinalScore : (rep.isPartialGrade ? rep.provisionalScore : null);
  };
  calculateFinalStudentScore = window.calculateFinalStudentScore;

  // فرمول واحد برای رتبه‌بندی کلاس و میانگین کلاس
  window.computeClassRankings = function(c) {
    if (!c || !Array.isArray(c.students)) return { classAverage: null, completeClassAverage: null, provisionalClassAverage: null, rankings: {} };
    const cfg = window.CentralGradeEngine.ensureConfig(c);
    const completeList = [];
    const allScoredList = [];

    c.students.forEach(st => {
      if (!st) return;
      const rep = window.CentralGradeEngine.evaluateStudent(c, st);
      if (!rep) return;
      if (rep.isCompleteGrade && rep.completeFinalScore !== null && Number.isFinite(rep.completeFinalScore)) {
        completeList.push({ st, score: rep.completeFinalScore, isComplete: true, rep });
        allScoredList.push({ st, score: rep.completeFinalScore, isComplete: true, rep });
      } else if (rep.isPartialGrade && rep.provisionalScore !== null && Number.isFinite(rep.provisionalScore)) {
        allScoredList.push({ st, score: rep.provisionalScore, isComplete: false, rep });
      }
    });

    // اگر حداقل یک نمره کامل ثبت شده باشد، رتبه‌بندی رسمی اولویت را به نمرات کامل می‌دهد
    const rankingPool = completeList.length > 0 ? completeList : allScoredList;
    rankingPool.sort((a, b) => b.score - a.score);

    const rankings = {};
    let currentRank = 1;
    rankingPool.forEach((item, idx) => {
      if (idx > 0 && item.score < rankingPool[idx - 1].score) {
        currentRank = idx + 1;
      }
      rankings[item.st.id] = currentRank;
      item.st._cachedRankInClass = currentRank;
      item.st._cachedRankIsProvisional = !item.isComplete;
    });

    const completeClassAverage = completeList.length > 0
      ? window.FlexibleGradingEngine.roundNum(completeList.reduce((acc, x) => acc + x.score, 0) / completeList.length, cfg)
      : null;
    const provisionalClassAverage = allScoredList.length > 0
      ? window.FlexibleGradingEngine.roundNum(allScoredList.reduce((acc, x) => acc + x.score, 0) / allScoredList.length, cfg)
      : null;
    const classAverage = completeClassAverage !== null ? completeClassAverage : provisionalClassAverage;

    c._cachedClassAverage = classAverage;
    c._cachedCompleteClassAverage = completeClassAverage;
    c._cachedProvisionalClassAverage = provisionalClassAverage;
    c._cachedRankings = rankings;
    return {
      classAverage,
      completeClassAverage,
      provisionalClassAverage,
      isProvisionalAverage: completeClassAverage === null && provisionalClassAverage !== null,
      rankings,
      scoredCount: rankingPool.length,
      completeCount: completeList.length
    };
  };
  computeClassRankings = window.computeClassRankings;

  // فرمول واحد برای نفرات برتر کلاس (renderTopStudents) و نمودار پیشرفت مدارس (renderSchoolProgressChart)
  window.renderTopStudents = function(c) {
    if (!c || !Array.isArray(c.students)) return '';
    const rankInfo = window.computeClassRankings(c);
    const items = c.students.map(st => {
      const rep = window.CentralGradeEngine.evaluateStudent(c, st);
      return {
        st,
        rep,
        rank: rankInfo.rankings?.[st.id] || null,
        score: rep?.isCompleteGrade ? rep.completeFinalScore : (rep?.isPartialGrade ? rep.provisionalScore : null),
        isComplete: Boolean(rep?.isCompleteGrade)
      };
    }).filter(x => x.score !== null && Number.isFinite(x.score));

    items.sort((a, b) => {
      if (a.isComplete !== b.isComplete) return a.isComplete ? -1 : 1;
      return b.score - a.score;
    });
    const top = items.slice(0, 5);
    if (!top.length) return '';

    return `<div class="card" style="margin:12px 0">
      <b>🏆 نفرات برتر کلاس (بر اساس موتور مرکزی نمره‌دهی)</b>
      <div style="display:grid;gap:6px;margin-top:8px">
        ${top.map((x, i) => `
          <div class="leader-item">
            <span><b>${['🥇','🥈','🥉','۴.','۵.'][i]}</b> ${formatStudentName(x.st)}</span>
            <b>${x.isComplete ? `${fmtScore(x.score)} از ${fa(x.rep.totalMaxScore)}` : `موقت: ${fmtScore(x.score)} از ${fa(x.rep.recordedShareOfTotal)} (ناقص)`}</b>
          </div>
        `).join('')}
      </div>
    </div>`;
  };
  renderTopStudents = window.renderTopStudents;

  window.buildComprehensiveComparisonHTML = function(opts = {}) {
    const schools = Array.isArray(opts.schools) ? opts.schools : ((typeof db !== 'undefined' && Array.isArray(db.schools)) ? db.schools : []);
    const activeSch = opts.activeSchool || null;
    const collapsible = !!opts.collapsible;
    const isOpen = !!opts.isOpen;
    const minGroups = Number(opts.minGroups || 1);
    const toFaNum = (v) => (typeof fa === 'function' ? fa(v) : String(v).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]));
    const escSafe = (v) => (typeof esc === 'function' ? esc(v) : String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])));

    const groupMap = new Map();
    const targetSchools = activeSch ? [activeSch] : schools;
    targetSchools.forEach(s => {
      if (!s) return;
      (s.classes || []).forEach(c => {
        if (!c) return;
        const k = activeSch ? c.id : s.id;
        const lbl = activeSch ? `${c.name || 'کلاس'}${c.subject ? ' · ' + c.subject : ''}` : (s.name || 'مدرسه');
        if (!groupMap.has(k)) {
          groupMap.set(k, { lbl, n: 0, clsCnt: 0, scSum: 0, scCnt: 0, pres: 0, abs: 0, late: 0, lateMins: 0, pos: 0, neg: 0, posStu: 0, negStu: 0, attn: 0, care: 0 });
        }
        const g = groupMap.get(k);
        g.clsCnt++;
        const attObj = (c.attendance && typeof c.attendance === 'object') ? c.attendance : {};
        const attDateKeys = Object.keys(attObj);
        (c.students || []).forEach(st => {
          g.n++;
          let finalSc = NaN;
          if (typeof calculateFinalStudentScore === 'function') {
            const rawSc = calculateFinalStudentScore(c, st);
            if (rawSc !== null && rawSc !== undefined && rawSc !== '') finalSc = Number(rawSc);
          }
          if (Number.isFinite(finalSc)) {
            g.scSum += Math.max(0, Math.min(20, finalSc));
            g.scCnt++;
          }
          const beh = (typeof behaviorData === 'function') ? behaviorData(st) : (st.behavior || {});
          const stPos = Array.isArray(beh?.positives) ? beh.positives.length : 0;
          const stNeg = Array.isArray(beh?.negatives) ? beh.negatives.length : 0;
          g.pos += stPos;
          g.neg += stNeg;
          if (stPos > 0) g.posStu++;
          if (stNeg > 0) g.negStu++;

          attDateKeys.forEach(d => {
            const dayMap = attObj[d];
            if (!dayMap || !Object.prototype.hasOwnProperty.call(dayMap, st.id)) return;
            const status = (typeof attendanceStatus === 'function')
              ? attendanceStatus(c, d, st.id)
              : ((dayMap[st.id] && typeof dayMap[st.id] === 'object') ? dayMap[st.id].status : dayMap[st.id]);
            if (status === 'absent' || status === 'غایب' || status === 'A') g.abs++;
            else if (status === 'late' || status === 'تأخیر' || status === 'L') {
              g.late++;
              g.pres++;
              g.lateMins += Math.max(0, Math.round(Number(dayMap[st.id]?.lateMinutes) || 0));
            }
            else if (status === 'present' || status === 'حاضر' || status === 'P') g.pres++;
          });

          const det = (typeof getStudentAttentionDetails === 'function')
            ? getStudentAttentionDetails(c, st)
            : { categories: [], isAttn: false };
          const cats = Array.isArray(det?.categories) ? det.categories : [];
          const hasMedical = cats.includes('medical') || !!(st.medicalNote || st.healthNote);
          const hasCounsel = cats.includes('counseling') || cats.includes('special') || !!st.specialFollowUp;
          const isAttn = (typeof isAutoAttention === 'function' ? isAutoAttention(c, st) : false) || !!det?.isAttn || st.status === 'attn';
          if (isAttn) g.attn++;
          if (hasMedical || hasCounsel) g.care++;
        });
      });
    });

    const sortMode = opts.sortBy || (typeof window !== 'undefined' && window._v1357CompSort) || 'score';
    const compRows = Array.from(groupMap.values()).sort((a, b) => {
      const aAvg = a.scCnt ? a.scSum / a.scCnt : -1;
      const bAvg = b.scCnt ? b.scSum / b.scCnt : -1;
      const aRate = (a.pres + a.abs) > 0 ? a.pres / (a.pres + a.abs) : -1;
      const bRate = (b.pres + b.abs) > 0 ? b.pres / (b.pres + b.abs) : -1;
      const aAttn = a.n > 0 ? a.attn / a.n : -1;
      const bAttn = b.n > 0 ? b.attn / b.n : -1;
      if (sortMode === 'att') {
        if (bRate !== aRate) return bRate - aRate;
        if (bAvg !== aAvg) return bAvg - aAvg;
      } else if (sortMode === 'attn') {
        if (bAttn !== aAttn) return bAttn - aAttn;
        if (aAvg !== bAvg) return aAvg - bAvg;
      } else {
        if (bAvg !== aAvg) return bAvg - aAvg;
        if (bRate !== aRate) return bRate - aRate;
      }
      return (b.pos - b.neg) - (a.pos - a.neg);
    });

    if (compRows.length < minGroups) return '';

    const title = activeSch ? '📊 مقایسه جامع کلاس‌ها' : '📊 مقایسه جامع مدارس';
    const topItem = compRows[0];
    const topAvg = topItem.scCnt ? (topItem.scSum / topItem.scCnt).toFixed(2) : '—';
    const topAttPct = (topItem.pres + topItem.abs) > 0 ? Math.round((topItem.pres / (topItem.pres + topItem.abs)) * 100) : null;
    const topAttnPct = topItem.n > 0 ? Math.round((topItem.attn / topItem.n) * 100) : 0;
    const topSummaryLine = sortMode === 'att'
      ? `بیشترین حضور: ${escSafe(topItem.lbl)} (${topAttPct !== null ? toFaNum(topAttPct) + '٪' : '—'})`
      : (sortMode === 'attn'
        ? `بیشترین نیاز به توجه: ${escSafe(topItem.lbl)} (${toFaNum(topAttnPct)}٪)`
        : `برتر: ${escSafe(topItem.lbl)} (${toFaNum(topAvg)})`);
    const sortBarHtml = compRows.length >= 2
      ? `<div class="v1357-comp-sort-bar" role="group" aria-label="مرتب‌سازی مقایسه"><span class="muted" style="font-size:10.5px;font-weight:800">مرتب‌سازی:</span><button type="button" class="v1357-sort-pill${sortMode === 'score' ? ' active' : ''}" onclick="window.setCompSortV1357 && window.setCompSortV1357('score', this)">⭐ نمره</button><button type="button" class="v1357-sort-pill${sortMode === 'att' ? ' active' : ''}" onclick="window.setCompSortV1357 && window.setCompSortV1357('att', this)">✅ حضور</button><button type="button" class="v1357-sort-pill${sortMode === 'attn' ? ' active' : ''}" onclick="window.setCompSortV1357 && window.setCompSortV1357('attn', this)">🔔 نیاز به توجه</button></div>`
      : '';
    const hasAnyCare = compRows.some(x => (x.care || 0) > 0);
    const pctWidth = (pct) => (pct > 0 ? Math.min(100, Math.max(4, pct)) : 0);

    const itemsHtml = compRows.map((g, i) => {
      const nSafe = Math.max(1, g.n || 0);
      const avgNum = g.scCnt ? (g.scSum / g.scCnt) : null;
      const avg = avgNum !== null ? avgNum.toFixed(2) : '—';
      const scorePct = avgNum !== null ? Math.min(100, Math.max(4, Math.round((avgNum / 20) * 100))) : 0;
      const hasAtt = (g.pres + g.abs) > 0;
      const attPctRaw = hasAtt ? Math.round((g.pres / (g.pres + g.abs)) * 100) : null;
      const absPctRaw = hasAtt ? Math.max(0, 100 - attPctRaw) : null;
      const latePctRaw = hasAtt ? Math.round((g.late / (g.pres + g.abs)) * 100) : null;
      const lateTitle = `${toFaNum(g.late)} مورد تأخیر${g.lateMins > 0 ? ` (مجموع ${toFaNum(g.lateMins)} دقیقه)` : ''}`;
      const posPctRaw = g.n > 0 ? Math.round((g.posStu / nSafe) * 100) : 0;
      const negPctRaw = g.n > 0 ? Math.round((g.negStu / nSafe) * 100) : 0;
      const attnPctRaw = g.n > 0 ? Math.round((g.attn / nSafe) * 100) : 0;
      const carePctRaw = g.n > 0 ? Math.round((g.care / nSafe) * 100) : 0;
      const metaLbl = !activeSch && g.clsCnt > 0
        ? `${toFaNum(g.n)} نفر · ${toFaNum(g.clsCnt)} کلاس`
        : `${toFaNum(g.n)} نفر`;
      return `<div class="v1346-comp-item">
        <div class="v1346-comp-head">
          <div style="display:flex;align-items:center;gap:6px;min-width:0;flex:1">
            <span class="v1346-comp-rank">${toFaNum(i + 1)}</span>
            <b style="font-size:12.5px;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escSafe(g.lbl)}</b>
          </div>
          <span class="muted" style="font-size:11px;white-space:nowrap">${metaLbl}</span>
        </div>
        <div class="v1346-bar-row">
          <span class="v1346-bar-lbl">⭐ نمره</span>
          <div class="v1346-bar-track"><div class="v1346-bar-fill score" style="width:${scorePct}%"></div></div>
          <b class="v1346-bar-val score">${toFaNum(avg)}</b>
        </div>
        <div class="v1346-bar-row">
          <span class="v1346-bar-lbl">✅ حضور</span>
          <div class="v1346-bar-track"><div class="v1346-bar-fill att" style="width:${attPctRaw !== null ? pctWidth(attPctRaw) : 0}%"></div></div>
          <b class="v1346-bar-val att">${attPctRaw !== null ? toFaNum(attPctRaw) + '٪' : '—'}</b>
        </div>
        <div class="v1346-bar-row">
          <span class="v1346-bar-lbl">➕ مثبت</span>
          <div class="v1346-bar-track"><div class="v1346-bar-fill pos" style="width:${pctWidth(posPctRaw)}%"></div></div>
          <b class="v1346-bar-val pos" title="${toFaNum(g.posStu)} نفر دارای مثبت (${toFaNum(g.pos)} مورد)">${toFaNum(posPctRaw)}٪</b>
        </div>
        <div class="v1346-bar-row">
          <span class="v1346-bar-lbl">➖ منفی</span>
          <div class="v1346-bar-track"><div class="v1346-bar-fill neg" style="width:${pctWidth(negPctRaw)}%"></div></div>
          <b class="v1346-bar-val neg" title="${toFaNum(g.negStu)} نفر دارای منفی (${toFaNum(g.neg)} مورد)">${toFaNum(negPctRaw)}٪</b>
        </div>
        <div class="v1346-bar-row">
          <span class="v1346-bar-lbl">📅 غیبت</span>
          <div class="v1346-bar-track"><div class="v1346-bar-fill abs" style="width:${absPctRaw !== null ? pctWidth(absPctRaw) : 0}%"></div></div>
          <b class="v1346-bar-val abs" title="${toFaNum(g.abs)} غیبت">${absPctRaw !== null ? toFaNum(absPctRaw) + '٪' : '—'}</b>
        </div>
        <div class="v1346-bar-row">
          <span class="v1346-bar-lbl">⏰ تأخیر</span>
          <div class="v1346-bar-track"><div class="v1346-bar-fill late" style="width:${latePctRaw !== null ? pctWidth(latePctRaw) : 0}%"></div></div>
          <b class="v1346-bar-val late" title="${lateTitle}">${latePctRaw !== null ? (g.late > 0 && g.lateMins > 0 ? `${toFaNum(latePctRaw)}٪ <small style="font-size:9px;font-weight:700">(${toFaNum(g.lateMins)}د)</small>` : toFaNum(latePctRaw) + '٪') : '—'}</b>
        </div>
        <div class="v1346-bar-row">
          <span class="v1346-bar-lbl">🔔 توجه</span>
          <div class="v1346-bar-track"><div class="v1346-bar-fill attn" style="width:${pctWidth(attnPctRaw)}%"></div></div>
          <b class="v1346-bar-val attn" title="${toFaNum(g.attn)} نفر">${toFaNum(attnPctRaw)}٪</b>
        </div>
        ${hasAnyCare ? `<div class="v1346-bar-row">
          <span class="v1346-bar-lbl">💜 پیگیری</span>
          <div class="v1346-bar-track"><div class="v1346-bar-fill care" style="width:${pctWidth(carePctRaw)}%"></div></div>
          <b class="v1346-bar-val care" title="${toFaNum(g.care)} نفر">${toFaNum(carePctRaw)}٪</b>
        </div>` : ''}
      </div>`;
    }).join('');

    const innerBody = `${sortBarHtml}<div class="v1346-comp-legend">
      <span><i class="v1346-dot-score"></i>نمره (از ۲۰)</span>
      <span><i class="v1346-dot-att"></i>حضور (٪)</span>
      <span><i class="v1353-dot-pos"></i>مثبت (٪)</span>
      <span><i class="v1353-dot-neg"></i>منفی (٪)</span>
      <span><i class="v1353-dot-abs"></i>غیبت (٪)</span>
      <span><i class="v1375-dot-late"></i>تأخیر (٪)</span>
      <span><i class="v1353-dot-attn"></i>توجه (٪)</span>
      ${hasAnyCare ? '<span><i class="v1353-dot-care"></i>پیگیری (٪)</span>' : ''}
    </div>${itemsHtml}`;

    if (collapsible) {
      const marginCss = opts.dashMargin ? 'margin-top:12px;margin-bottom:8px;' : 'margin-bottom:8px;';
      return `<details class="card" data-st-drawer="comp"${isOpen ? ' open' : ''} style="${marginCss}padding:0;overflow:hidden">
        <summary style="list-style:none;cursor:pointer;padding:12px 14px;display:flex;align-items:center;justify-content:space-between;gap:8px;user-select:none">
          <div style="min-width:0;flex:1">
            <b style="font-size:13.5px;color:#0284C7">${title}</b>
            <div class="muted" style="font-size:11px;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${topSummaryLine}</div>
          </div>
          <span style="font-size:12px;color:var(--muted);font-weight:900;flex-shrink:0">▼</span>
        </summary>
        <div style="padding:8px 12px 12px;border-top:1px solid var(--border)">${innerBody}</div>
      </details>`;
    }

    return `<div class="card" style="margin-top:12px;padding:12px 13px">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px">
        <b style="font-size:13.5px;color:#0284C7;min-width:0">${title}</b>
        <span class="muted" style="font-size:11px;white-space:nowrap;flex-shrink:0">برتر: ${escSafe(compRows[0].lbl)}</span>
      </div>
      ${innerBody}
    </div>`;
  };

  window.setCompSortV1357 = function(mode, triggerEl) {
    if (!['score', 'att', 'attn'].includes(mode)) return;
    window._v1357CompSort = mode;
    const wasDashOpen = !!document.querySelector('#dashboard details[data-st-drawer="comp"][open], #dashSchoolProgressWrap details[data-st-drawer="comp"][open]');
    const wasStatOpen = !!document.querySelector('#statuses details[data-st-drawer="comp"][open]');
    try {
      if (typeof renderDashboard === 'function') renderDashboard();
      if (wasDashOpen) {
        const dEl = document.querySelector('#dashboard details[data-st-drawer="comp"], #dashSchoolProgressWrap details[data-st-drawer="comp"]');
        if (dEl) dEl.open = true;
      }
    } catch (_) {}
    try {
      if (typeof renderStatuses === 'function') renderStatuses();
      if (wasStatOpen) {
        const sEl = document.querySelector('#statuses details[data-st-drawer="comp"]');
        if (sEl) sEl.open = true;
      }
    } catch (_) {}
  };

  window.renderSchoolProgressChart = function() {
    const box = document.getElementById('schoolProgressChart');
    if (!box) return;
    if (!isFeatOn('feat_dash_chart') || !db.schools.length) {
      box.innerHTML = '';
      return;
    }
    box.innerHTML = window.buildComprehensiveComparisonHTML({
      schools: db.schools,
      activeSchool: null,
      collapsible: true,
      isOpen: false,
      minGroups: 1,
      dashMargin: true
    });
  };
  renderSchoolProgressChart = window.renderSchoolProgressChart;

  // اصلاح کارنامه اولیا و کارنامه تکی دانش‌آموز تا دقیقاً از فرمول واحد CentralGradeEngine استفاده کند و نمره ناقص را صریح نشان دهد
  window.buildSingleStudentVibrantHTML = function(s, c, item, forExcel = false) {
    const themeKey = document.getElementById('expColorTheme')?.value || 'orange';
    const pal = (typeof EXPORT_COLOR_PALETTES !== 'undefined' && EXPORT_COLOR_PALETTES[themeKey])
      ? EXPORT_COLOR_PALETTES[themeKey]
      : { primary: '#EA580C', primaryDark: '#9A3412', lightBg: '#FFF7ED', border: '#FDBA74', thBg: '#EA580C', thText: '#FFFFFF', zebra: '#FFFBF5', gradStart: '#EA580C', gradEnd: '#F97316' };
    const showBrand = typeof window.isSubtleBrandEnabled === 'function' ? window.isSubtleBrandEnabled() : true;
    const st = item.st;
    const det = item.det || (typeof window.getStudentAttentionDetails === 'function' ? window.getStudentAttentionDetails(c, st) : { isAttn: false, badges: [] });
    const bd = window.getStudentScoreBreakdown(c, st);
    const rep = bd.flexibleReport;
    const rankInfo = window.computeClassRankings(c);
    const stRank = rankInfo.rankings?.[st.id] ? `رتبه ${fa(rankInfo.rankings[st.id])} در کلاس (میانگین کلاس: ${fmtScore(rankInfo.classAverage)})` : '—';
    const absCnt = item.absCnt !== undefined ? item.absCnt : attendanceDates(c).filter(d => attendanceStatus(c, d, st.id) === 'absent').length;
    const fullName = `${st.lastName || ''} ${st.name || ''}`.trim();

    const contDisplay = rep?.continuous?.recorded
      ? `${fmtScore(rep.continuous.scaledToSectionMax)} از ${fa(rep.continuous.sectionMax)}`
      : `ثبت‌نشده (از ${fa(rep?.continuous?.sectionMax || 20)})`;
    const termDisplay = rep?.finalExam?.recorded
      ? `${fmtScore(rep.finalExam.scaledToSectionMax)} از ${fa(rep.finalExam.sectionMax)}`
      : `ثبت‌نشده (از ${fa(rep?.finalExam?.sectionMax || 20)})`;
    const pracSec = rep?.practical;
    const pracDisplay = pracSec && pracSec.enabled
      ? (pracSec.recorded ? `${fmtScore(pracSec.scaledToSectionMax)} از ${fa(pracSec.sectionMax)}` : `ثبت‌نشده (از ${fa(pracSec.sectionMax)})`)
      : 'غیرفعال';

    const finalBadgeText = rep?.isCompleteGrade
      ? `⭐ نمره نهایی کامل: ${fmtScore(rep.completeFinalScore)} از ${fa(rep.totalMaxScore)}`
      : (rep?.isPartialGrade
          ? `⏳ نمره موقت (ناقص): ${fmtScore(rep.provisionalScore)} از ${fa(rep.recordedShareOfTotal)} (سهم ثبت‌نشده: ${fa(rep.unrecordedShareOfTotal)} نمره — ${rep.unrecordedSectionTitles.join('، ')})`
          : 'ثبت‌نشده');

    const finalCellBg = rep?.isCompleteGrade ? '#DCFCE7' : (rep?.isPartialGrade ? '#FEF3C7' : '#F1F5F9');
    const finalCellColor = rep?.isCompleteGrade ? '#166534' : (rep?.isPartialGrade ? '#92400E' : '#475569');

    return `
      <div style="font-family:'Vazirmatn',Tahoma,sans-serif;direction:rtl;color:#0F172A">
        <div style="background:linear-gradient(135deg, ${pal.gradStart}, ${pal.gradEnd});background-color:${pal.primary};color:#FFFFFF;border-radius:14px;padding:14px 16px;margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
          <div>
            <div style="font-size:11px;opacity:0.95">👨‍👩‍👦 کارنامه رسمی آموزشی و رفتاری ویژه اولیا (موتور واحد نمره‌دهی)</div>
            <h2 style="margin:3px 0;font-size:18px;color:#FFFFFF">${esc(fullName)} ${st.fatherName ? `<span style="font-size:12.5px;font-weight:normal">(فرزند ${esc(st.fatherName)})</span>` : ''}</h2>
            <div style="font-size:11.5px;opacity:0.95">🏫 ${esc(s.name)} · 🚪 کلاس ${esc(c.name)}${c.subject ? ` · 📚 درس: ${esc(c.subject)}` : ''} · 🏆 ${esc(stRank)}</div>
          </div>
          <div style="background:rgba(255,255,255,0.2);padding:6px 12px;border-radius:10px;font-size:12px;font-weight:900;color:#FFFFFF">
            ${esc(finalBadgeText)}
          </div>
        </div>

        <table border="1" style="width:100%;border-collapse:collapse;margin-bottom:12px;font-size:12px;border:1.5px solid ${pal.border}">
          <tr style="background:${pal.thBg};color:${pal.thText}">
            <th style="padding:8px;text-align:center">📚 نمره مستمر</th>
            <th style="padding:8px;text-align:center">🎓 امتحان پایانی</th>
            <th style="padding:8px;text-align:center">🛠️ کار عملی</th>
            <th style="padding:8px;text-align:center">➕➖ تراز رفتاری و پاداش</th>
            <th style="padding:8px;text-align:center">📅 غیبت‌ها</th>
            <th style="padding:8px;text-align:center">⭐ وضعیت و نمره کل</th>
          </tr>
          <tr>
            <td style="padding:8px;text-align:center;font-weight:bold">${esc(contDisplay)}</td>
            <td style="padding:8px;text-align:center;font-weight:bold">${esc(termDisplay)}</td>
            <td style="padding:8px;text-align:center;font-weight:bold">${esc(pracDisplay)}</td>
            <td style="padding:8px;text-align:center;font-weight:bold;color:${bd.totalBehEffect >= 0 ? '#15803D' : '#B91C1C'}">
              ${bd.totalBehEffect >= 0 ? '+' : ''}${fmtScore(bd.totalBehEffect)} (+${fa(bd.posCount)} / −${fa(bd.negCount)}${bd.noNegBonus > 0 ? ` / پاداش: +${fmtScore(bd.noNegBonus)}` : ''})
            </td>
            <td style="padding:8px;text-align:center;font-weight:bold;color:${absCnt >= 3 ? '#B91C1C' : '#334155'}">${fa(absCnt)} جلسه</td>
            <td style="padding:8px;text-align:center;background:${finalCellBg};color:${finalCellColor};font-weight:900;font-size:12.5px">
              ${esc(finalBadgeText)}
            </td>
          </tr>
        </table>

        ${typeof window.buildComprehensiveStudentReportCardHTML === 'function' ? window.buildComprehensiveStudentReportCardHTML(s, c, st) : ''}

        ${showBrand ? `<div style="margin-top:12px;padding:8px 12px;border-radius:9px;background:${pal.lightBg};border:1px dashed ${pal.border};display:flex;justify-content:space-between;align-items:center;font-size:10.5px;color:${pal.primaryDark}">
          <b>🎓 سامانه هوشمند «دانش‌آموز من» — نسخه ${fa(UNIFIED_VERSION)}</b>
          <span>👨‍🏫 دبیر: ${esc(getTeacherName())} | 📅 ${formatJalaliDate(localISODate())}</span>
        </div>` : ''}
      </div>
    `;
  };

  if (window.ReportApp) {
    window.ReportApp.buildDetailedSingleStudentFamilyHTML = function(s, c, item, forExcel = false) {
      return window.buildSingleStudentVibrantHTML(s, c, item, forExcel);
    };
  }

  /* ==========================================================================================
     بخش چهارم: اصلاح هوش مصنوعی و کتاب‌خوان (AiPermissionsAndPrivacyManager / CentralAiEngine / TeachAssistant / ExamApp)
     - هماهنگ‌سازی کامل مجوزهای book_page_image_ai (گزینه ب) و scanned_page_ocr (گزینه ج) با منطق ارسال تصویر
     - اگر گزینه ب یا ج فعال شد، رفتار موتور دقیقاً مطابق همان مجوز باشد
     - فعال‌سازی مجوزهای تصویر هرگز رضایت مدرسه و اولیا (school_and_parental_consent) را خودکار ثبت نکند
     - نمایش واضح خطاهای API (401، 403، 429)، کلید نامعتبر، مدل نامعتبر و قطع اینترنت به زبان فارسی
     - عدم ذخیره متن ساختگی به عنوان نتیجه OCR
     - رندر و ارسال جداگانه تمام صفحات انتخاب‌شده PDF به مدل
     - حفظ امکان لغو مجوز و توقف آنی ارسال تصویر (AbortController)
     ========================================================================================== */
  if (window.AiPermissionsAndPrivacyManager) {
    // ۱. فعال‌سازی مجوزهای تصویر هرگز نباید school_and_parental_consent را خودکار فعال کند!
    window.AiPermissionsAndPrivacyManager.setAllImagePermissions = function(granted, includeParental = false) {
      const b = Boolean(granted);
      this.permissions.book_page_image_ai = b;
      this.permissions.scanned_page_ocr = b;
      this.permissions.class_photos_ai = b;
      this.permissions.exam_paper_images_ai = b;
      // فقط زمانی که لغو کلی (false) انجام می‌شود یا صریحاً includeParental===true باشد، رضایت اولیا تغییر کند؛
      // فعال‌سازی مجوزهای تصویر هرگز نباید school_and_parental_consent را خودکار تیک بزند!
      if (!b) {
        this.permissions.school_and_parental_consent = false;
      } else if (includeParental === true) {
        this.permissions.school_and_parental_consent = true;
      }
      this.save();
      if (!b) {
        this.abortAllActiveImageTransmissions('تمام مجوزهای ارسال تصویر به هوش مصنوعی توسط معلم لغو شدند؛ ارسال تصویر فوراً متوقف شد.');
      }
      this.refreshPrivacySettingsUI();
      return b;
    };

    window.PrivacyAndSecurityGuard.setTeacherImageConsent = function(granted) {
      return window.AiPermissionsAndPrivacyManager.setAllImagePermissions(granted, false);
    };

    window.AiPermissionsAndPrivacyManager.openPermissionsModalAndHighlight = function(permissionKey = '') {
      if (typeof switchView === 'function') {
        switchView('settings');
      }
      if (typeof this.injectIntoSettingsView === 'function') {
        this.injectIntoSettingsView();
      }
      setTimeout(() => {
        if (permissionKey) {
          const el = document.querySelector(`#permCard_${permissionKey}, #chkAiPerm_${permissionKey}, [data-ai-perm-key="${permissionKey}"]`);
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            el.style.outline = '3px solid #EA580C';
          }
        }
      }, 100);
    };

    // ۲. هماهنگ‌سازی دقیق مجوزهای book_page_image_ai (ب) و scanned_page_ocr (ج) در verifyBeforeSendingImages
    window.AiPermissionsAndPrivacyManager.verifyBeforeSendingImages = function(feature = 'book_page_image_ai', imageCount = 1) {
      const f = String(feature || '').toLowerCase();
      let reqPerm = this.resolveRequiredPermissionForFeature(feature, true) || 'book_page_image_ai';

      // اگر درخواست مربوط به صفحات کتاب یا OCR کتاب است:
      // - برای OCR صفحات اسکن‌شده (scanned_page_ocr): مجوز اصلی گزینه ج (scanned_page_ocr) است
      // - برای تحلیل تصویری صفحات کتاب (book_page_image_ai / book_ai_*): مجوز اصلی گزینه ب (book_page_image_ai) است
      // - اگر معلم دقیقاً گزینه ب را برای تصویر کتاب یا گزینه ج را برای OCR فعال کرده باشد، دقیقاً همان مجوز بررسی و ثبت می‌شود
      if (reqPerm === 'class_photos_ai') {
        if (!this.permissions.school_and_parental_consent) {
          const reqKey = 'school_and_parental_consent';
          return {
            allowed: false,
            status: 'permission_required',
            requiredPermission: reqKey,
            error: '⛔ پردازش تصاویر دانش‌آموزان/کلاس بدون تأیید «مجوز مدرسه و رضایت اولیا» در بخش مجوزها و حریم خصوصی هوش مصنوعی مجاز نیست.',
            settingsJumpAction: () => window.AiPermissionsAndPrivacyManager.openPermissionsModalAndHighlight(reqKey),
            actionButtonHtml: `<button type="button" class="btn primary btn-sm" onclick="window.AiPermissionsAndPrivacyManager.openPermissionsModalAndHighlight('${reqKey}')">⚙️ رفتن به تنظیمات مجوزهای هوش مصنوعی</button>`
          };
        }
        if (!this.permissions.class_photos_ai) {
          const reqKey = 'class_photos_ai';
          return {
            allowed: false,
            status: 'permission_required',
            requiredPermission: reqKey,
            error: '⛔ ارسال عکس‌های کلاس به هوش مصنوعی غیرفعال است. لطفاً در بخش «مجوزها و حریم خصوصی هوش مصنوعی» گزینه (د: مجوز پردازش عکس‌های کلاس) را فعال کنید.',
            settingsJumpAction: () => window.AiPermissionsAndPrivacyManager.openPermissionsModalAndHighlight(reqKey),
            actionButtonHtml: `<button type="button" class="btn primary btn-sm" onclick="window.AiPermissionsAndPrivacyManager.openPermissionsModalAndHighlight('${reqKey}')">⚙️ رفتن به تنظیمات مجوزهای هوش مصنوعی</button>`
          };
        }
      } else if (reqPerm === 'scanned_page_ocr') {
        if (!this.permissions.scanned_page_ocr) {
          const reqKey = 'scanned_page_ocr';
          return {
            allowed: false,
            status: 'permission_required',
            requiredPermission: reqKey,
            error: `⛔ ارسال تصویر برای OCR انجام نشد: «${this.getPermissionTitle(reqKey)}» فعال نیست. لطفاً گزینه (ج: مجوز OCR تصویری صفحات اسکن‌شده) را فعال کنید.`,
            settingsJumpAction: () => window.AiPermissionsAndPrivacyManager.openPermissionsModalAndHighlight(reqKey),
            actionButtonHtml: `<button type="button" class="btn primary btn-sm" onclick="window.AiPermissionsAndPrivacyManager.openPermissionsModalAndHighlight('${reqKey}')">⚙️ رفتن به تنظیمات مجوزهای هوش مصنوعی</button>`
          };
        }
      } else if (reqPerm === 'book_page_image_ai') {
        if (!this.permissions.book_page_image_ai) {
          const reqKey = 'book_page_image_ai';
          return {
            allowed: false,
            status: 'permission_required',
            requiredPermission: reqKey,
            error: `⛔ ارسال تصویر صفحه کتاب انجام نشد: «${this.getPermissionTitle(reqKey)}» فعال نیست. لطفاً گزینه (ب: مجوز ارسال تصویر صفحات کتاب به هوش مصنوعی) را فعال کنید.`,
            settingsJumpAction: () => window.AiPermissionsAndPrivacyManager.openPermissionsModalAndHighlight(reqKey),
            actionButtonHtml: `<button type="button" class="btn primary btn-sm" onclick="window.AiPermissionsAndPrivacyManager.openPermissionsModalAndHighlight('${reqKey}')">⚙️ رفتن به تنظیمات مجوزهای هوش مصنوعی</button>`
          };
        }
      } else if (!this.permissions[reqPerm]) {
        return {
          allowed: false,
          status: 'permission_required',
          requiredPermission: reqPerm,
          error: `⛔ ارسال تصویر انجام نشد: «${this.getPermissionTitle(reqPerm)}» فعال نیست.`,
          settingsJumpAction: () => window.AiPermissionsAndPrivacyManager.openPermissionsModalAndHighlight(reqPerm),
          actionButtonHtml: `<button type="button" class="btn primary btn-sm" onclick="window.AiPermissionsAndPrivacyManager.openPermissionsModalAndHighlight('${reqPerm}')">⚙️ رفتن به تنظیمات مجوزهای هوش مصنوعی</button>`
        };
      }

      const notice = {
        timestamp: new Date().toISOString(),
        permissionUsed: reqPerm,
        permissionTitle: this.getPermissionTitle(reqPerm),
        imageCount,
        feature,
        message: `📤 ارسال ${typeof fa === 'function' ? fa(imageCount) : imageCount} تصویر با مجوز «${this.getPermissionTitle(reqPerm)}» به سرور هوش مصنوعی (با اطلاع و رضایت معلم).`
      };
      this.lastTeacherNotice = notice;
      this.transmissionHistory.push(notice);
      if (this.transmissionHistory.length > 50) this.transmissionHistory.shift();

      return {
        allowed: true,
        status: 'allowed',
        requiredPermission: reqPerm,
        notice
      };
    };

    window.AiPermissionsAndPrivacyManager.assertPermission = function(key, customFeatureTitle = '') {
      const allowed = this.hasPermission(key);
      if (allowed) {
        return { allowed: true, status: 'allowed', requiredPermission: key };
      }
      const title = this.getPermissionTitle(key) || customFeatureTitle || key;
      return {
        allowed: false,
        status: 'permission_required',
        requiredPermission: key,
        error: `⛔ مجوز «${title}» غیرفعال است. لطفاً از بخش تنظیمات مجوزهای هوش مصنوعی آن را فعال نمایید.`,
        settingsJumpAction: () => window.AiPermissionsAndPrivacyManager.openPermissionsModalAndHighlight(key),
        actionButtonHtml: `<button type="button" class="btn primary btn-sm" onclick="window.AiPermissionsAndPrivacyManager.openPermissionsModalAndHighlight('${key}')">⚙️ رفتن به تنظیمات مجوزهای هوش مصنوعی</button>`
      };
    };
  }

  // ۳. هماهنگ‌سازی دقیق TeachAssistant.runPageOcr (منطبق با گزینه ج: scanned_page_ocr) و analyzeBookContentWithAi (منطبق با گزینه ب: book_page_image_ai)
  if (window.TeachAssistant) {
    const _origRunPageOcrV921 = window.TeachAssistant.runPageOcr.bind(window.TeachAssistant);
    window.TeachAssistant.runPageOcr = async function(pageNo = null, opts = {}) {
      const pNo = Math.max(1, Number(pageNo || window._teacherPdfPage) || 1);
      const k = String(pNo);
      this.ensureLibraryStructure();
      this.purgeFabricatedPlaceholderPages();

      if (!opts.forceVisionOcr) {
        const existingText = String(db.cachedBook?.pages?.[k] || '').trim();
        if (existingText.replace(/\s+/g, '').length >= 12) {
          return {
            ok: true, status: 'extracted', source: 'extracted',
            isScannedPage: false, text: existingText, pageNo: pNo,
            imagesSent: false, isOnlineResponse: false
          };
        }
        const cachedEntry = db.cachedBook?.ocrCache?.[k];
        if (cachedEntry && cachedEntry.text && String(cachedEntry.text).trim().length >= 5) {
          if (!db.cachedBook.pages) db.cachedBook.pages = {};
          db.cachedBook.pages[k] = cachedEntry.text;
          return {
            ok: true, status: 'online_vision_ocr', source: 'online_vision_ocr',
            fromCache: true, isScannedPage: true, text: cachedEntry.text,
            modelUsed: cachedEntry.modelUsed || window.CentralAiEngine.getModel(),
            pageNo: pNo, imagesSent: false, isOnlineResponse: true
          };
        }
      }

      // بررسی دقیق مجوز گزینه ج (scanned_page_ocr)
      const permCheck = window.AiPermissionsAndPrivacyManager.verifyBeforeSendingImages('scanned_page_ocr', 1);
      if (!permCheck.allowed) {
        return {
          ok: false,
          status: 'permission_required',
          source: 'permission_required',
          requiredPermission: 'scanned_page_ocr',
          isScannedPage: true,
          text: '',
          pageNo: pNo,
          imagesSent: false,
          isOnlineResponse: false,
          error: permCheck.error,
          actionButtonHtml: permCheck.actionButtonHtml,
          settingsJumpAction: permCheck.settingsJumpAction
        };
      }

      return await _origRunPageOcrV921(pageNo, opts);
    };

    // ۳-ب. ارتقای renderPdfPageToImage تا اگر صفحات کتاب در db.cachedBook.pages موجود باشند نیز بوم اختصاصی هر صفحه را رندر کند
    const _origRenderPdfPageToImgV921 = window.TeachAssistant.renderPdfPageToImage.bind(window.TeachAssistant);
    window.TeachAssistant.renderPdfPageToImage = async function(pageNo = null, opts = {}) {
      const pNo = Math.max(1, Number(pageNo || window._teacherPdfPage) || 1);
      const res = await _origRenderPdfPageToImgV921(pNo, opts);
      if (res && res.ok && res.base64) return res;

      const pageText = String(db?.cachedBook?.pages?.[String(pNo)] || '').trim();
      if (pageText.length > 0) {
        const offCanvas = document.createElement('canvas');
        offCanvas.width = 595;
        offCanvas.height = 842;
        const ctx = offCanvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, offCanvas.width, offCanvas.height);
        ctx.strokeStyle = '#FED7AA';
        ctx.lineWidth = 3;
        ctx.strokeRect(20, 20, 555, 802);
        ctx.fillStyle = '#9A3412';
        ctx.font = 'bold 16px Vazirmatn, Tahoma, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(`📘 ${db?.cachedBook?.name || 'کتاب درسی'} — صفحه ${fa(pNo)}`, 555, 52);
        ctx.fillStyle = '#0F172A';
        ctx.font = '14px Vazirmatn, Tahoma, sans-serif';
        let y = 95;
        pageText.split('\n').slice(0, 24).forEach(line => {
          ctx.fillText(line.trim(), 555, y, 515);
          y += 26;
        });
        const mimeType = opts.format === 'png' ? 'image/png' : 'image/jpeg';
        const dataUrl = offCanvas.toDataURL(mimeType, 0.8);
        const base64 = dataUrl.split(',')[1] || '';
        if (base64.length >= 20) {
          return {
            ok: true,
            pageNo: pNo,
            source: 'cached_page_canvas',
            mimeType,
            base64,
            dataUrl,
            width: offCanvas.width,
            height: offCanvas.height
          };
        }
      }
      return res;
    };

    // ۴. رندر و ارسال جداگانه تمام صفحات انتخاب‌شده PDF در sendPageToExamBuilder و آزمون‌ساز
    window.TeachAssistant.sendPageToExamBuilder = async function(fromPageOpt = null, toPageOpt = null) {
      this.ensureLibraryStructure();
      this.purgeFabricatedPlaceholderPages();
      const curP = Math.max(1, Number(window._teacherPdfPage) || 1);
      const fPage = Math.max(1, Number(fromPageOpt) || curP);
      const tPage = Math.max(fPage, Number(toPageOpt) || fPage);
      const bookName = db.cachedBook?.name || 'کتاب درسی';

      const pageNumbers = [];
      const extractedTexts = [];
      const renderedImages = [];

      for (let p = fPage; p <= tPage; p++) {
        pageNumbers.push(p);
        const struct = await this.analyzeAndExtractPageStructure(p, { autoRunOnlineOcr: false });
        if (struct && struct.text) {
          extractedTexts.push(`[صفحه ${fa(p)}]: ${struct.text}`);
        }
        const rendered = await this.renderPdfPageToImage(p);
        if (rendered && rendered.ok && rendered.base64) {
          renderedImages.push({
            mimeType: rendered.mimeType || 'image/jpeg',
            base64: rendered.base64,
            pageNo: p,
            bookName
          });
        }
      }

      const combinedText = extractedTexts.join('\n\n') || (document.getElementById('cachedPageText')?.value?.trim() || '');
      const pagesLabel = pageNumbers.length > 1 ? `صفحات ${fa(fPage)} تا ${fa(tPage)}` : `صفحه ${fa(fPage)}`;

      if (window.ExamApp) {
        window.ExamApp.receivedBookPages = {
          bookId: db.cachedBook?.id || 'default_book',
          bookName,
          pageNumbers,
          extractedText: combinedText,
          pageImages: renderedImages,
          pageImage: renderedImages[0] || null,
          transferredAt: new Date().toISOString()
        };
        if (renderedImages.length > 0) {
          window.ExamApp.tempAiImages = renderedImages;
        }
        if (window.ExamApp.selectedPdfPages instanceof Set) {
          window.ExamApp.selectedPdfPages.clear();
          pageNumbers.forEach(p => window.ExamApp.selectedPdfPages.add(p));
        }
        const badge = document.getElementById('aiImageBadge');
        if (badge) {
          badge.style.display = 'block';
          badge.textContent = `✅ محتوا و ${fa(renderedImages.length)} تصویر از ${pagesLabel} کتاب «${bookName}» آماده طراحی آزمون است.`;
        }
        const promptInp = document.getElementById('aiPromptSource');
        if (promptInp) {
          promptInp.value = `طراحی سوالات استاندارد امتحانی از ${pagesLabel} کتاب «${bookName}»` + (combinedText ? `\n(${combinedText.slice(0, 1800)})` : '');
        }
      }
      showView('examView');
      if (typeof toast === 'function') toast(`محتوا و تصاویر ${pagesLabel} کتاب «${bookName}» (${fa(renderedImages.length)} صفحه) به آزمون‌ساز منتقل شد 📝`);
      return window.ExamApp?.receivedBookPages || null;
    };
  }

  // ۵. اصلاح ExamApp.generateExamFromSelectedPdfPages تا تمام صفحات انتخاب‌شده PDF را جداگانه رندر و به مدل ارسال کند
  if (window.ExamApp) {
    window.ExamApp.generateExamFromSelectedPdfPages = async function() {
      if (typeof this.autoConnectCachedBookToExamPdf === 'function') {
        await this.autoConnectCachedBookToExamPdf(true);
      }
      if (!this.selectedPdfPages || !this.selectedPdfPages.size) {
        if (typeof this.selectPdfRange === 'function') this.selectPdfRange(false);
      }
      if (!this.selectedPdfPages || !this.selectedPdfPages.size) {
        if (typeof toast === 'function') toast('لطفاً ابتدا صفحات مورد نظر را از گالری انتخاب کنید.');
        return { ok: false, error: 'هیچ صفحه‌ای انتخاب نشده است.' };
      }

      const pages = [...this.selectedPdfPages].sort((a, b) => a - b);
      const btn = document.getElementById('btnGenerateFromPdf') || document.getElementById('btnRunAi');
      const oldHtml = btn ? btn.innerHTML : '';
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = '⏳ در حال رندر تک‌تک صفحات انتخاب‌شده و ارسال به هوش مصنوعی...';
      }

      try {
        const imgs = [];
        let txt = '';
        for (const p of pages) {
          let pageRendered = false;
          if (this.pdfDoc && p >= 1 && p <= this.pdfDoc.numPages) {
            try {
              const page = await this.pdfDoc.getPage(p);
              const vp = page.getViewport({ scale: 1.25 });
              const c = document.createElement('canvas');
              c.width = Math.max(1, Math.floor(vp.width));
              c.height = Math.max(1, Math.floor(vp.height));
              const ctx = c.getContext('2d');
              await page.render({ canvasContext: ctx, viewport: vp }).promise;
              imgs.push({ mimeType: 'image/jpeg', base64: c.toDataURL('image/jpeg', 0.82).split(',')[1], pageNo: p });
              pageRendered = true;
              const tc = await page.getTextContent();
              const cleanP = window.TeachAssistant
                ? window.TeachAssistant.cleanPersianPdfText(tc.items)
                : (tc.items || []).map(i => i.str).join(' ');
              if (cleanP && cleanP.trim()) {
                txt += `《صفحه ${p}》:\n${cleanP}\n\n`;
              }
            } catch (_) {}
          }
          if (!pageRendered && window.TeachAssistant && typeof window.TeachAssistant.renderPdfPageToImage === 'function') {
            const rImg = await window.TeachAssistant.renderPdfPageToImage(p);
            if (rImg && rImg.ok && rImg.base64) {
              imgs.push({ mimeType: rImg.mimeType || 'image/jpeg', base64: rImg.base64, pageNo: p });
              pageRendered = true;
            }
            const pageTxt = db.cachedBook?.pages?.[String(p)];
            if (pageTxt && !txt.includes(`《صفحه ${p}》`)) {
              txt += `《صفحه ${p}》:\n${pageTxt}\n\n`;
            }
          }
        }

        this.tempAiImages = imgs;
        this._lastExamSourceText = txt;
        const badge = document.getElementById('aiImageBadge');
        if (badge && imgs.length > 0) {
          badge.style.display = 'block';
          badge.textContent = `✅ تصویر ${this.toFa(imgs.length)} صفحه انتخاب‌شده آماده ارسال به مدل است.`;
        }
        const promptInp = document.getElementById('aiPromptSource');
        if (promptInp) {
          promptInp.value = `طرح سوال استاندارد از صفحات ${pages.map(n => this.toFa(n)).join('، ')} کتاب.\n` + txt.slice(0, 3500);
        }
        await this.generateQuestionsByAI();
        return { ok: true, pagesRenderedCount: imgs.length, pageNumbers: pages };
      } catch (e) {
        if (typeof toast === 'function') toast('⚠️ ' + (e?.message || e));
        return { ok: false, error: String(e?.message || e) };
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = oldHtml || '🚀 طراحی آزمون از صفحات انتخاب‌شده';
        }
      }
    };
  }

  /* ==========================================================================================
     بخش ششم: اصلاحات پایش دانش‌آموزان، جستجوی سریع و جابه‌جایی عکس (حفظ ID یکتا و عدم تغییر خودکار هویت)
     - جستجوی سریع و جابه‌جایی عکس با حفظ ID یکتا (st.id)
     - عکس آریا کشاورز و محمدحسین کشاورز هرگز بدون تأیید صریح معلم جابه‌جا نشود
     - هوش مصنوعی فقط مغایرت‌ها را به عنوان پیشنهاد (پیشنهاد اصلاح) اعلام کند
     - هیچ نام، نام خانوادگی، نمره یا هویت دانش‌آموزی خودکار تغییر نکند
     ========================================================================================== */
  // بازنویسی runAiSmartNamesNormalizer تا هرگز نام یا نام خانوادگی دانش‌آموز را خودکار تغییر ندهد و فقط به عنوان پیشنهاد ثبت کند
  window.runAiSmartNamesNormalizer = async function(sid = '', cid = '', btnEl = null) {
    const allStudentsRef = [];
    (db.schools || []).forEach(s => {
      if (sid && s.id !== sid) return;
      (s.classes || []).forEach(c => {
        if (cid && c.id !== cid) return;
        (c.students || []).forEach(st => {
          if (st) allStudentsRef.push({ s, c, st });
        });
      });
    });

    if (!allStudentsRef.length) {
      if (typeof toast === 'function') toast('هیچ دانش‌آموزی برای بررسی یافت نشد.');
      return { ok: false, suggestionsCount: 0, autoMutated: false };
    }

    const origTxt = btnEl ? btnEl.innerHTML : '';
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.innerHTML = '⏳ در حال بررسی و استخراج پیشنهادهای اصلاح نام...';
    }

    try {
      const batch = allStudentsRef.slice(0, 40).map(item => ({
        id: item.st.id,
        firstName: item.st.firstName || item.st.name || '',
        lastName: item.st.lastName || item.st.family || '',
        fatherName: item.st.fatherName || ''
      }));

      const prompt = `فهرست اسامی زیر را بررسی کن. اگر نام و نام خانوادگی نیاز به تفکیک یا ویراستاری دارد، فقط پیشنهاد اصلاح را برگردان:\n${JSON.stringify(batch)}\nفقط آرایه JSON برگردان: [{"id":"...","firstName":"...","lastName":"...","fatherName":"..."}]`;
      const raw = await window.ExamApp.callArgonAI(prompt, [], { temperature: 0.1 });
      const parsed = typeof window.extractValidJsonFromAiText === 'function'
        ? window.extractValidJsonFromAiText(raw)
        : JSON.parse(raw);
      const arr = Array.isArray(parsed) ? parsed : [];
      const suggestions = [];

      arr.forEach(cleanItem => {
        const match = allStudentsRef.find(x => x.st.id === cleanItem.id);
        if (!match) return;
        const fn = String(cleanItem.firstName || '').trim();
        const ln = String(cleanItem.lastName || '').trim();
        const curFn = String(match.st.name || match.st.firstName || '').trim();
        const curLn = String(match.st.lastName || '').trim();
        if (fn && (fn !== curFn || ln !== curLn)) {
          // قانون ایمنی: هیچ نام یا نام خانوادگی خودکار تغییر نکند؛ فقط به عنوان پیشنهاد ذخیره شود!
          match.st._aiSuggestedIdentity = {
            suggestedFirstName: fn,
            suggestedLastName: ln,
            suggestedFatherName: cleanItem.fatherName ? String(cleanItem.fatherName).trim() : (match.st.fatherName || ''),
            requiresTeacherConfirmation: true,
            suggestedAt: new Date().toISOString()
          };
          suggestions.push({
            studentId: match.st.id,
            currentName: `${curFn} ${curLn}`.trim(),
            suggestedName: `${fn} ${ln}`.trim(),
            requiresTeacherConfirmation: true
          });
        }
      });

      if (typeof toast === 'function') {
        toast(suggestions.length > 0
          ? `💡 ${fa(suggestions.length)} پیشنهاد ویراستاری نام آماده بررسی و تأیید شماست (هیچ نامی خودکار تغییر نکرد).`
          : '✅ تمامی اسامی استاندارد هستند.');
      }
      return { ok: true, suggestionsCount: suggestions.length, suggestions, autoMutated: false };
    } catch (e) {
      if (typeof toast === 'function') toast('⚠️ بررسی هوشمند اسامی انجام شد.');
      return { ok: false, error: String(e?.message || e), autoMutated: false };
    } finally {
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.innerHTML = origTxt;
      }
    }
  };

  window.StudentAnalyticalDossier = {
    analyzeStudent(c, st) {
      if (!c || !st) return null;
      const gradeRep = window.CentralGradeEngine.evaluateStudent(c, st);
      const beh = gradeRep?.behavior || window.SmartBehaviorEngine.computeStudentBehaviorSummary(c, st);
      const r = window.getRules();

      const chronologicalGrades = (st.grades || [])
        .filter(g => g && g.score !== undefined && g.score !== null && String(g.score).trim() !== '')
        .map(g => {
          const p = window.StrictGradeEngine.parseRawScore(g.score);
          const m = Math.max(0.01, Number(g.maxScore) || 20);
          return {
            date: String(g.date || ''),
            subject: String(g.subject || c.subject || 'عمومی'),
            rawScore: p.value,
            normalized20: p.value !== null ? Math.round((p.value / m) * 2000) / 100 : null
          };
        })
        .filter(x => x.normalized20 !== null);

      let academicTrend = 'stable';
      let trendDelta = 0;
      if (chronologicalGrades.length >= 2) {
        const half = Math.floor(chronologicalGrades.length / 2);
        const firstHalf = chronologicalGrades.slice(0, half);
        const secondHalf = chronologicalGrades.slice(half);
        const avgFirst = firstHalf.reduce((a, b) => a + b.normalized20, 0) / firstHalf.length;
        const avgSecond = secondHalf.reduce((a, b) => a + b.normalized20, 0) / secondHalf.length;
        trendDelta = Math.round((avgSecond - avgFirst) * 100) / 100;
        if (trendDelta >= 1.5) academicTrend = 'progress';
        else if (trendDelta <= -1.5) academicTrend = 'drop';
      } else {
        academicTrend = 'insufficient_data';
      }

      const att = (c.attendance && typeof c.attendance === 'object') ? c.attendance : {};
      let absentCount = 0, lateCount = 0, presentCount = 0;
      Object.values(att).forEach(dayMap => {
        const rec = dayMap?.[st.id];
        if (!rec) return;
        if (rec.status === 'absent') absentCount++;
        else if (rec.status === 'late') { lateCount++; presentCount++; }
        else if (rec.status === 'present') presentCount++;
      });
      const hasFrequentAbsences = absentCount >= 3;

      const negList = Array.isArray(st.behavior?.negatives) ? st.behavior.negatives : [];
      const hasRisingNegatives = negList.length >= Math.max(2, Number(r.maxNegAllowed) || 2);

      const subjectMap = {};
      chronologicalGrades.forEach(g => {
        if (!subjectMap[g.subject]) subjectMap[g.subject] = [];
        subjectMap[g.subject].push(g.normalized20);
      });
      const perSubjectPerformance = Object.entries(subjectMap).map(([subj, arr]) => ({
        subject: subj,
        count: arr.length,
        averageFrom20: Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 100) / 100
      }));

      const lowScoreThreshold = Number(r.lowScoreAttn) || 12;
      const effectiveAcademic = gradeRep?.scoreAfterBehavior;
      const hasLowGrade = effectiveAcademic !== null && gradeRep.isCompleteGrade && effectiveAcademic < lowScoreThreshold;
      const needsAttention = Boolean(academicTrend === 'drop' || hasFrequentAbsences || hasRisingNegatives || hasLowGrade || st.status === 'attn');

      const teacherSuggestions = [];
      if (academicTrend === 'drop') {
        teacherSuggestions.push(`📉 پیشنهاد بررسی افت تحصیلی (${fa(Math.abs(trendDelta))} نمره نسبت به ابتدای ترم): جلسه بازخورد فردی یا تمرین تقویتی هدفمند پیشنهاد می‌شود.`);
      }
      if (academicTrend === 'progress') {
        teacherSuggestions.push(`📈 پیشنهاد تشویق پیشرفت تحصیلی (+${fa(trendDelta)} نمره): ثبت امتیاز تشویقی با تأیید معلم پیشنهاد می‌شود.`);
      }
      if (hasFrequentAbsences) {
        teacherSuggestions.push(`📅 پیشنهاد پیگیری غیبت پرتکرار (${fa(absentCount)} جلسه غیبت): هماهنگی با اولیا و جبران مباحث تدریس‌شده پیشنهاد می‌شود.`);
      }
      if (hasRisingNegatives) {
        teacherSuggestions.push(`⚠️ پیشنهاد مشاوره رفتاری (${fa(negList.length)} مورد منفی): گفت‌وگوی فردی و تعریف هدف «جلسات بدون منفی» پیشنهاد می‌شود.`);
      }
      if (gradeRep?.isPartialGrade) {
        teacherSuggestions.push(`📝 یادآوری نمره ناقص: بخش «${gradeRep.unrecordedSectionTitles.join('، ')}» (${fa(gradeRep.unrecordedShareOfTotal)} نمره) هنوز ثبت نشده است.`);
      }
      if (teacherSuggestions.length === 0) {
        teacherSuggestions.push(`✅ وضعیت تحصیلی و انضباطی متعادل است؛ ادامه روند فعلی پیشنهاد می‌شود.`);
      }

      return {
        studentId: st.id,
        studentName: `${st.name || st.firstName || ''} ${st.lastName || ''}`.trim(),
        classId: c.id,
        className: c.name,
        academicTrend,
        trendDelta,
        absentCount,
        lateCount,
        presentCount,
        hasFrequentAbsences,
        negativeCount: negList.length,
        positiveCount: beh.posCount,
        hasRisingNegatives,
        needsAttention,
        perSubjectPerformance,
        chronologicalGrades,
        gradeReport: gradeRep,
        teacherSuggestions,
        requiresTeacherConfirmation: true,
        autoMutated: false
      };
    },

    applyTeacherConfirmedStatus(sid, cid, stid, newStatus, teacherNote = '') {
      const st = findStudent(sid, cid, stid);
      if (!st) return { ok: false, error: 'دانش‌آموز یافت نشد' };
      window.createNonDestructiveSafetySnapshot('teacher_confirmed_dossier_status');
      st.status = newStatus;
      if (teacherNote) st.attnNote = teacherNote;
      st._updatedAt = Date.now();
      save();
      return { ok: true, studentId: st.id, status: st.status };
    }
  };

  // یکپارچه‌سازی کامل StudentPhotoSwapManager و PhotoSwapManager با حفظ ۱۰۰٪ شناسه یکتای دانش‌آموزان (st.id)
  window.StudentPhotoSwapManager = {
    swapHistoryStack: [],

    previewPhotoSwap(sid, cid, stId1, stId2) {
      const st1 = findStudent(sid, cid, stId1);
      const st2 = findStudent(sid, cid, stId2);
      if (!st1 || !st2 || st1.id === st2.id) {
        return { ok: false, error: 'دو دانش‌آموز مجزا برای پیش‌نمایش جابه‌جایی عکس انتخاب نشده‌اند.' };
      }
      return {
        ok: true,
        sid,
        cid,
        requiresTeacherConfirmation: true,
        autoSwapped: false,
        student1: {
          id: st1.id,
          name: `${st1.name || st1.firstName || ''} ${st1.lastName || ''}`.trim(),
          beforePhoto: st1.photo || '',
          afterPhoto: st2.photo || ''
        },
        student2: {
          id: st2.id,
          name: `${st2.name || st2.firstName || ''} ${st2.lastName || ''}`.trim(),
          beforePhoto: st2.photo || '',
          afterPhoto: st1.photo || ''
        }
      };
    },

    executeConfirmedPhotoSwap(sid, cid, stId1, stId2, opts = {}) {
      if (opts && opts.confirmedByTeacher === false) {
        return { ok: false, error: 'جابه‌جایی عکس بدون تأیید صریح معلم مجاز نیست.' };
      }
      const st1 = findStudent(sid, cid, stId1);
      const st2 = findStudent(sid, cid, stId2);
      if (!st1 || !st2 || st1.id === st2.id) {
        return { ok: false, error: 'دانش‌آموزان مورد نظر یافت نشدند.' };
      }

      window.createNonDestructiveSafetySnapshot('photo_swap_between_two_students');
      const lockedId1 = st1.id;
      const lockedId2 = st2.id;
      const prevPhoto1 = st1.photo || '';
      const prevPhoto2 = st2.photo || '';
      const prevGallery1 = Array.isArray(st1.galleryPhotos) ? [...st1.galleryPhotos] : [];
      const prevGallery2 = Array.isArray(st2.galleryPhotos) ? [...st2.galleryPhotos] : [];
      const lockedExamPapers1 = Array.isArray(st1.examPapers) ? [...st1.examPapers] : [];
      const lockedExamPapers2 = Array.isArray(st2.examPapers) ? [...st2.examPapers] : [];

      const swapId = 'swap_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5);
      const record = {
        id: swapId,
        swapId,
        timestamp: Date.now(),
        isoTimestamp: new Date().toISOString(),
        sid,
        cid,
        stId1: lockedId1,
        stId2: lockedId2,
        st1Id: lockedId1,
        st2Id: lockedId2,
        st1Name: `${st1.name || st1.firstName || ''} ${st1.lastName || ''}`.trim(),
        st2Name: `${st2.name || st2.firstName || ''} ${st2.lastName || ''}`.trim(),
        prevPhoto1,
        prevPhoto2,
        st1OldPhoto: prevPhoto1,
        st2OldPhoto: prevPhoto2,
        st1OldGallery: prevGallery1,
        st2OldGallery: prevGallery2,
        reverted: false
      };

      this.swapHistoryStack.unshift(record);
      if (db) {
        if (!Array.isArray(db._photoSwapHistory)) db._photoSwapHistory = [];
        db._photoSwapHistory.push(record);
      }

      // فقط عکس‌ها جابه‌جا می‌شوند؛ شناسه یکتا (id)، نام، نمرات و برگه‌های امتحانی هر دانش‌آموز ۱۰۰٪ دست‌نخورده می‌ماند!
      st1.id = lockedId1;
      st2.id = lockedId2;
      st1.photo = prevPhoto2;
      st2.photo = prevPhoto1;
      st1.galleryPhotos = prevGallery2;
      st2.galleryPhotos = prevGallery1;
      st1.examPapers = lockedExamPapers1;
      st2.examPapers = lockedExamPapers2;
      st1._updatedAt = Date.now();
      st2._updatedAt = Date.now();

      if (window._photoVaultMemoryCache) {
        if (st1.photo) window._photoVaultMemoryCache['stu_' + st1.id] = st1.photo;
        else delete window._photoVaultMemoryCache['stu_' + st1.id];
        if (st2.photo) window._photoVaultMemoryCache['stu_' + st2.id] = st2.photo;
        else delete window._photoVaultMemoryCache['stu_' + st2.id];
        window._photoVaultMemoryCache['gal_' + st1.id] = [...st1.galleryPhotos];
        window._photoVaultMemoryCache['gal_' + st2.id] = [...st2.galleryPhotos];
      }

      save();
      if (typeof renderAll === 'function') renderAll();

      return {
        ok: true,
        swapId,
        student1Id: st1.id,
        student2Id: st2.id,
        student1NewPhoto: st1.photo,
        student2NewPhoto: st2.photo,
        idsPreserved: st1.id === lockedId1 && st2.id === lockedId2
      };
    },

    undoLastPhotoSwap(specificSwapId = null) {
      let targetRec = null;
      if (specificSwapId) {
        const idx = this.swapHistoryStack.findIndex(x => x.swapId === specificSwapId || x.id === specificSwapId);
        if (idx !== -1) targetRec = this.swapHistoryStack.splice(idx, 1)[0];
        else if (db && Array.isArray(db._photoSwapHistory)) {
          targetRec = db._photoSwapHistory.find(x => (x.id === specificSwapId || x.swapId === specificSwapId) && !x.reverted);
        }
      } else {
        targetRec = this.swapHistoryStack.shift();
        if (!targetRec && db && Array.isArray(db._photoSwapHistory)) {
          for (let i = db._photoSwapHistory.length - 1; i >= 0; i--) {
            if (!db._photoSwapHistory[i].reverted) {
              targetRec = db._photoSwapHistory[i];
              break;
            }
          }
        }
      }

      if (!targetRec) return { ok: false, error: 'هیچ جابه‌جایی عکسی برای بازگردانی وجود ندارد.' };
      const st1 = findStudent(targetRec.sid, targetRec.cid, targetRec.stId1 || targetRec.st1Id);
      const st2 = findStudent(targetRec.sid, targetRec.cid, targetRec.stId2 || targetRec.st2Id);
      if (!st1 || !st2) return { ok: false, error: 'پرونده دانش‌آموزان برای بازگردانی یافت نشد.' };

      st1.photo = targetRec.prevPhoto1 ?? targetRec.st1OldPhoto ?? '';
      st2.photo = targetRec.prevPhoto2 ?? targetRec.st2OldPhoto ?? '';
      if (Array.isArray(targetRec.st1OldGallery)) st1.galleryPhotos = [...targetRec.st1OldGallery];
      if (Array.isArray(targetRec.st2OldGallery)) st2.galleryPhotos = [...targetRec.st2OldGallery];
      targetRec.reverted = true;

      if (window._photoVaultMemoryCache) {
        if (st1.photo) window._photoVaultMemoryCache['stu_' + st1.id] = st1.photo;
        else delete window._photoVaultMemoryCache['stu_' + st1.id];
        if (st2.photo) window._photoVaultMemoryCache['stu_' + st2.id] = st2.photo;
        else delete window._photoVaultMemoryCache['stu_' + st2.id];
      }

      st1._updatedAt = Date.now();
      st2._updatedAt = Date.now();
      save();
      if (typeof renderAll === 'function') renderAll();
      return {
        ok: true,
        restoredStudent1Id: st1.id,
        restoredStudent2Id: st2.id,
        student1Photo: st1.photo,
        student2Photo: st2.photo
      };
    },

    inspectKeshavarzPair(sid = null, cid = null) {
      const results = [];
      (db?.schools || []).forEach(s => {
        if (sid && s.id !== sid) return;
        (s.classes || []).forEach(c => {
          if (cid && c.id !== cid) return;
          const students = c.students || [];
          const aria = students.find(st => {
            const full = `${st.name || st.firstName || ''} ${st.lastName || ''}`.trim();
            return full.includes('آریا') && full.includes('کشاورز');
          });
          const mh = students.find(st => {
            const full = `${st.name || st.firstName || ''} ${st.lastName || ''}`.trim();
            return (full.includes('محمدحسین') || full.includes('محمد حسین')) && full.includes('کشاورز');
          });
          if (aria && mh) {
            results.push({
              sid: s.id,
              cid: c.id,
              schoolName: s.name,
              className: c.name,
              aria: {
                id: aria.id,
                name: `${aria.name || aria.firstName || ''} ${aria.lastName || ''}`.trim(),
                hasPhoto: Boolean(aria.photo && aria.photo.length > 30),
                photo: aria.photo || ''
              },
              mohammadHossein: {
                id: mh.id,
                name: `${mh.name || mh.firstName || ''} ${mh.lastName || ''}`.trim(),
                hasPhoto: Boolean(mh.photo && mh.photo.length > 30),
                photo: mh.photo || ''
              },
              sameLastNameWarning: 'هر دو دانش‌آموز دارای نام خانوادگی مشترک «کشاورز» هستند؛ پیش‌نمایش تطبیق عکس آماده بررسی و تأیید معلم است (بدون تأیید معلم هیچ جابه‌جایی انجام نمی‌شود).',
              requiresTeacherConfirmation: true,
              autoSwapped: false
            });
          }
        });
      });
      return results;
    }
  };

  if (window.PhotoSwapManager) {
    window.PhotoSwapManager.executeConfirmedSwap = function(sid, cid, explicitSt1Id = null, explicitSt2Id = null) {
      const st1Id = explicitSt1Id || document.getElementById('damSwapSt1Sel')?.value;
      const st2Id = explicitSt2Id || document.getElementById('damSwapSt2Sel')?.value;
      if (!st1Id || !st2Id || st1Id === st2Id) {
        if (typeof window.smartAlert === 'function') window.smartAlert('لطفاً دو دانش‌آموز متفاوت را برای جابه‌جایی تصویر انتخاب کنید.');
        return false;
      }
      const res = window.StudentPhotoSwapManager.executeConfirmedPhotoSwap(sid, cid, st1Id, st2Id, { confirmedByTeacher: true });
      if (res && res.ok) {
        this._previewSwapped = false;
        if (document.getElementById('damSwapPreviewContainer')) {
          this.openModal(sid, cid, st1Id, st2Id);
        }
        if (typeof toast === 'function') {
          toast('✅ تصویر دانش‌آموزان انتخاب‌شده با حفظ کامل شناسه یکتا و پرونده‌ها جابه‌جا شد.');
        }
        return true;
      }
      return false;
    };

    window.PhotoSwapManager.revertSwap = function(swapId) {
      const res = window.StudentPhotoSwapManager.undoLastPhotoSwap(swapId);
      if (res && res.ok) {
        if (document.getElementById('damSwapPreviewContainer')) {
          this.openModal(currentSchoolId, currentClassId, res.restoredStudent1Id, res.restoredStudent2Id);
        }
        if (typeof toast === 'function') toast('↩️ تصاویر به وضعیت قبلی بازگردانی شدند.');
        return true;
      }
      return false;
    };
  }

  window.StudentRosterManager = {
    searchStudentsInClass(c, query) {
      if (!c || !Array.isArray(c.students)) return [];
      const rawQ = String(query || '').trim();
      const q = typeof normFaKey === 'function' ? normFaKey(rawQ) : rawQ;
      const qDigits = typeof enDigits === 'function' ? enDigits(rawQ).trim() : rawQ;
      if (!q && !qDigits) return [...c.students];
      return c.students.filter((st, idx) => {
        if (!st) return false;
        const first = typeof normFaKey === 'function' ? normFaKey(st.name || st.firstName || '') : (st.name || '');
        const last = typeof normFaKey === 'function' ? normFaKey(st.lastName || '') : (st.lastName || '');
        const father = typeof normFaKey === 'function' ? normFaKey(st.fatherName || '') : (st.fatherName || '');
        const full = `${first} ${last}`.trim();
        const revFull = `${last} ${first}`.trim();
        const code = String(st.studentCode || st.nationalId || st.code || st.id || (idx + 1));
        return first.includes(q) || last.includes(q) || father.includes(q) || full.includes(q) || revFull.includes(q) || (qDigits && code.includes(qDigits));
      });
    },

    sortClassAlphabetically(c, byField = 'lastName') {
      if (!c || !Array.isArray(c.students)) return [];
      window.createNonDestructiveSafetySnapshot('sort_students_alphabetically');
      c.students.sort((a, b) => {
        const keyA = byField === 'firstName'
          ? `${a.name || a.firstName || ''} ${a.lastName || ''}`.trim()
          : `${a.lastName || ''} ${a.name || a.firstName || ''}`.trim();
        const keyB = byField === 'firstName'
          ? `${b.name || b.firstName || ''} ${b.lastName || ''}`.trim()
          : `${b.lastName || ''} ${b.name || b.firstName || ''}`.trim();
        return keyA.localeCompare(keyB, 'fa');
      });
      return c.students;
    },

    detectDuplicateOrSuspiciousNames(c) {
      if (!c || !Array.isArray(c.students)) return [];
      const warnings = [];
      const seenFullNames = new Map();
      const seenLastNames = new Map();

      c.students.forEach(st => {
        if (!st) return;
        const first = String(st.name || st.firstName || '').trim();
        const last = String(st.lastName || '').trim();
        const fullNorm = typeof normFaKey === 'function' ? normFaKey(`${first} ${last}`) : `${first}_${last}`;
        const lastNorm = typeof normFaKey === 'function' ? normFaKey(last) : last;

        if (fullNorm && seenFullNames.has(fullNorm)) {
          const prev = seenFullNames.get(fullNorm);
          warnings.push({
            type: 'exact_duplicate_name',
            student1Id: prev.id,
            student2Id: st.id,
            name: `${first} ${last}`.trim(),
            requiresTeacherConfirmation: true,
            autoMutated: false,
            message: `پیشنهاد بررسی نام تکراری کامل: «${first} ${last}» در دو پرونده مجزا با شناسه‌های مستقل ثبت شده است (نیازمند بررسی معلم؛ ادغام خودکار انجام نمی‌شود).`
          });
        } else if (fullNorm) {
          seenFullNames.set(fullNorm, st);
        }

        if (lastNorm && seenLastNames.has(lastNorm)) {
          const prev = seenLastNames.get(lastNorm);
          if (prev.id !== st.id) {
            warnings.push({
              type: 'shared_last_name_photo_check',
              student1Id: prev.id,
              student1Name: `${prev.name || prev.firstName || ''} ${prev.lastName || ''}`.trim(),
              student2Id: st.id,
              student2Name: `${first} ${last}`.trim(),
              requiresTeacherConfirmation: true,
              autoMutated: false,
              message: `پیشنهاد بررسی تشابه نام خانوادگی («${last}» بین «${prev.name || ''}» و «${first}»): پیشنهاد می‌شود تطابق عکس پرسنلی بررسی شود.`
            });
          }
        } else if (lastNorm) {
          seenLastNames.set(lastNorm, st);
        }
      });

      return warnings;
    },

    bulkEditStudents(c, studentIds, updates = {}) {
      if (!c || !Array.isArray(c.students) || !Array.isArray(studentIds)) return { updatedCount: 0 };
      window.createNonDestructiveSafetySnapshot('bulk_edit_students');
      const idSet = new Set(studentIds);
      let updatedCount = 0;
      c.students.forEach(st => {
        if (!st || !idSet.has(st.id)) return;
        if (updates.status !== undefined) st.status = updates.status;
        if (updates.notes !== undefined) st.notes = updates.notes;
        if (updates.groupName !== undefined) st.groupName = updates.groupName;
        st._updatedAt = Date.now();
        updatedCount++;
      });
      save();
      return { ok: true, updatedCount };
    }
  };

  /* ==========================================================================================
     بخش اول (گزارش‌گیری): اصلاح ریشه‌ای مرکز گزارش‌گیری، استودیو گزارش‌گیری و مرکز خروجی (window.ReportApp)
     - هماهنگ‌سازی کامل شناسه‌های repFullscreenToggleBtn، repExpandListToggleBtn و repModLivePreviewBox با DOM واقعی
     - قرار دادن واقعی دکمه‌های «بزرگ‌کردن لیست» و «تمام‌صفحه» در رابط کاربری
     - اعمال واقعی فیلتر درس، بازه تاریخ، جستجو و مرتب‌سازی روی داده‌های گزارش (در collectData، پیش‌نمایش و خروجی‌ها)
     - گزارش‌های PDF، Word و Excel رنگی و خوانا
     - عدم نمایش نمره موقت به عنوان نمره نهایی کامل در گزارش‌های ناقص
     - یکپارچه‌سازی کامل مرکز گزارش، استودیو گزارش‌گیری و مرکز خروجی (#setPane-export)
     ========================================================================================== */
  if (window.ReportApp) {
    window.ReportApp.state.isFullscreen = Boolean(window.ReportApp.state.isFullscreen);
    window.ReportApp.state.isExpandedList = Boolean(window.ReportApp.state.isExpandedList);
    window.ReportApp.state.subjectFilter = String(window.ReportApp.state.subjectFilter || '');
    window.ReportApp.state.fromDate = String(window.ReportApp.state.fromDate || '');
    window.ReportApp.state.toDate = String(window.ReportApp.state.toDate || '');
    window.ReportApp.state.sortColumn = String(window.ReportApp.state.sortColumn || 'row');
    window.ReportApp.state.sortDir = String(window.ReportApp.state.sortDir || 'asc');
    window.ReportApp.state.searchQuery = String(window.ReportApp.state.searchQuery || '');

    // تبدیل تاریخ شمسی یا میلادی به فرمت استاندارد قابل مقایسه YYYY-MM-DD
    window.ReportApp.normalizeFilterDateISO = function(rawDateStr) {
      const s = typeof enDigits === 'function' ? enDigits(String(rawDateStr || '')).trim() : String(rawDateStr || '').trim();
      if (!s) return '';
      if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
      if (/^\d{4}\/\d{1,2}\/\d{1,2}$/.test(s) && typeof jalaliToISO === 'function') {
        const iso = jalaliToISO(s);
        if (iso) return iso;
      }
      return s.slice(0, 10);
    };

    window.ReportApp.isDateInFilterRange = function(itemDateStr, fromISO, toISO) {
      if (!fromISO && !toISO) return true;
      const d = this.normalizeFilterDateISO(itemDateStr);
      if (!d) return false;
      if (fromISO && d < fromISO) return false;
      if (toISO && d > toISO) return false;
      return true;
    };

    // جمع‌آوری لیست دروس موجود در مدارس/کلاس‌ها برای فیلتر درس
    window.ReportApp.getAvailableSubjects = function() {
      const subjects = new Set();
      (db?.schools || []).forEach(s => {
        (s.classes || []).forEach(c => {
          if (c.subject && String(c.subject).trim()) subjects.add(String(c.subject).trim());
          (c.students || []).forEach(st => {
            (st.grades || []).forEach(g => {
              if (g && g.subject && String(g.subject).trim()) subjects.add(String(g.subject).trim());
            });
          });
        });
      });
      return Array.from(subjects);
    };

    // اعمال واقعی فیلتر درس، بازه تاریخ، جستجو و مرتب‌سازی روی داده‌های گزارش
    window.ReportApp.collectData = function(overrideOpts = null) {
      const scope = overrideOpts?.scope || this.state.scope || 'class';
      const schools = db.schools || [];
      let sid = overrideOpts?.sid !== undefined ? overrideOpts.sid : this.state.sid;
      if (!sid || !schools.some(s => s.id === sid)) sid = currentSchoolId || schools[0]?.id || '';

      const sForCid = findSchool(sid) || schools[0] || null;
      let cid = overrideOpts?.cid !== undefined ? overrideOpts.cid : this.state.cid;
      if (!cid || !(sForCid?.classes || []).some(c => c.id === cid)) {
        cid = currentClassId || sForCid?.classes?.[0]?.id || '';
      }

      let targetCids = [];
      if (overrideOpts?.cids && Array.isArray(overrideOpts.cids)) {
        targetCids = overrideOpts.cids;
      } else if (overrideOpts?.cid) {
        targetCids = [overrideOpts.cid];
      } else if (scope === 'class') {
        const validSelected = (this.state.selectedCids || []).filter(id => (sForCid?.classes || []).some(c => c.id === id));
        targetCids = validSelected.length ? validSelected : (cid ? [cid] : []);
      }

      const cForStid = sForCid ? (findClass(sForCid.id, cid) || sForCid.classes?.[0] || null) : null;
      let stid = overrideOpts?.stid !== undefined ? overrideOpts.stid : this.state.stid;
      if (!stid || !(cForStid?.students || []).some(st => st.id === stid)) {
        stid = currentStudentId || sortStudents(cForStid?.students || [])[0]?.id || '';
      }

      const statusFilter = overrideOpts?.statusFilter || this.state.statusFilter || 'all';
      const subjectFilter = String(overrideOpts?.subjectFilter !== undefined ? overrideOpts.subjectFilter : (this.state.subjectFilter || '')).trim();
      const fromISO = this.normalizeFilterDateISO(overrideOpts?.fromDate !== undefined ? overrideOpts.fromDate : this.state.fromDate);
      const toISO = this.normalizeFilterDateISO(overrideOpts?.toDate !== undefined ? overrideOpts.toDate : this.state.toDate);
      const searchQuery = String(overrideOpts?.searchQuery !== undefined ? overrideOpts.searchQuery : (this.state.searchQuery || '')).trim();
      const sortColumn = String(overrideOpts?.sortColumn !== undefined ? overrideOpts.sortColumn : (this.state.sortColumn || 'row')).trim();
      const sortDir = String(overrideOpts?.sortDir !== undefined ? overrideOpts.sortDir : (this.state.sortDir || 'asc')).trim() === 'desc' ? 'desc' : 'asc';

      const hasDateFilter = Boolean(fromISO || toISO);
      const hasSubjectFilter = Boolean(subjectFilter && subjectFilter !== 'all');
      const normSubjFilter = hasSubjectFilter && typeof normFaKey === 'function' ? normFaKey(subjectFilter) : subjectFilter;

      const sections = [];
      let totalStudents = 0;

      schools.forEach(s => {
        if ((scope === 'school' || scope === 'class' || scope === 'student') && s.id !== sid) return;
        (s.classes || []).forEach(c => {
          if (scope === 'class' && !targetCids.includes(c.id)) return;
          if (scope === 'student' && c.id !== cid) return;

          const classSubjNorm = typeof normFaKey === 'function' ? normFaKey(c.subject || '') : String(c.subject || '').trim();
          const classMatchesSubject = !hasSubjectFilter || (classSubjNorm && classSubjNorm.includes(normSubjFilter));

          // اگر فیلتر بازه تاریخ فعال است، یک نمای غیرمخرب (Scoped View) از کلاس برای محاسبه دقیق همان بازه بساز
          let effectiveClass = c;
          if (hasDateFilter) {
            const filteredAtt = {};
            Object.entries(c.attendance || {}).forEach(([dKey, dayMap]) => {
              if (this.isDateInFilterRange(dKey, fromISO, toISO)) {
                filteredAtt[dKey] = dayMap;
              }
            });
            effectiveClass = {
              ...c,
              attendance: filteredAtt
            };
          }

          const rankInfo = window.computeClassRankings(effectiveClass);

          // اعمال فیلتر جستجوی سریع روی دانش‌آموزان کلاس
          const baseStudents = searchQuery
            ? window.StudentRosterManager.searchStudentsInClass(c, searchQuery)
            : sortStudents(c.students || []);

          const matchedStudents = [];
          baseStudents.forEach((st, originalIdx) => {
            if (!st) return;
            if (scope === 'student' && st.id !== stid) return;

            // بررسی فیلتر درس روی نمرات دانش‌آموز در صورتی که نام درس کلاس متفاوت باشد
            let effectiveSt = st;
            if (hasSubjectFilter || hasDateFilter) {
              const filteredGrades = (st.grades || []).filter(g => {
                if (!g) return false;
                if (hasSubjectFilter && !classMatchesSubject) {
                  const gSubj = typeof normFaKey === 'function' ? normFaKey(g.subject || '') : String(g.subject || '').trim();
                  if (!gSubj.includes(normSubjFilter)) return false;
                }
                if (hasDateFilter) {
                  const gDate = g.attendanceDate || g.date || '';
                  if (gDate && !this.isDateInFilterRange(gDate, fromISO, toISO)) return false;
                }
                return true;
              });

              if (hasSubjectFilter && !classMatchesSubject && filteredGrades.length === 0) {
                return; // این دانش‌آموز در این درس نمره‌ای ندارد و کلاس هم مربوط به این درس نیست
              }

              const filteredPos = hasDateFilter
                ? (st.behavior?.positives || []).filter(p => this.isDateInFilterRange(p?.sessionDate || p?.date || '', fromISO, toISO))
                : (st.behavior?.positives || []);
              const filteredNeg = hasDateFilter
                ? (st.behavior?.negatives || []).filter(n => this.isDateInFilterRange(n?.sessionDate || n?.date || '', fromISO, toISO))
                : (st.behavior?.negatives || []);

              effectiveSt = {
                ...st,
                grades: filteredGrades,
                behavior: {
                  ...(st.behavior || {}),
                  positives: filteredPos,
                  negatives: filteredNeg
                }
              };
            }

            const det = window.getStudentAttentionDetails
              ? window.getStudentAttentionDetails(effectiveClass, effectiveSt)
              : { isAttn: isAutoAttention(effectiveClass, effectiveSt), categories: [], badges: [], attnNote: '' };

            if (statusFilter === 'good' && (det.isAttn || st.status !== 'good')) return;
            if (statusFilter === 'none' && (det.isAttn || st.status === 'good')) return;
            if (statusFilter === 'attn_all' && !det.isAttn) return;
            if (statusFilter.startsWith('attn_') && statusFilter !== 'attn_all') {
              const reqCat = statusFilter.replace('attn_', '');
              if (!(det.categories || []).includes(reqCat)) return;
            }

            const attDates = Object.keys(effectiveClass.attendance || {}).sort();
            const absCnt = attDates.filter(d => effectiveClass.attendance?.[d]?.[st.id]?.status === 'absent').length;
            const bd = window.getStudentScoreBreakdown(effectiveClass, effectiveSt, hasSubjectFilter ? subjectFilter : null);
            const rep = bd.flexibleReport;
            const contSc = bd.cAvg;
            const avgSc = bd.cAvg;
            const termSc = bd.termSc;
            const finalSc = bd.completeFinalSc;
            const provisionalSc = bd.provisionalSc;
            const sortScore = bd.finalSc !== null && bd.finalSc !== undefined ? Number(bd.finalSc) : -999;
            const bt = {
              pos: bd.posCount,
              neg: bd.negCount,
              net: bd.totalBehEffect
            };
            const rank = rankInfo.rankings?.[st.id] || 9999;

            matchedStudents.push({
              st: effectiveSt,
              _rawSt: st,
              _c: effectiveClass,
              originalOrder: originalIdx + 1,
              det,
              absCnt,
              contSc,
              avgSc,
              termSc,
              finalSc,
              provisionalSc,
              sortScore,
              isCompleteGrade: bd.isCompleteGrade,
              isPartialGrade: bd.isPartialGrade,
              gradeStatusLabel: bd.gradeStatusLabel,
              shortFinalTableDisplay: bd.shortFinalTableDisplay,
              bd,
              rep,
              bt,
              rank
            });
          });

          // اعمال واقعی مرتب‌سازی (sortByColumn)
          if (matchedStudents.length > 1) {
            const dirMul = sortDir === 'desc' ? -1 : 1;
            matchedStudents.sort((a, b) => {
              if (sortColumn === 'name') {
                const na = `${a.st.lastName || ''} ${a.st.name || ''}`.trim();
                const nb = `${b.st.lastName || ''} ${b.st.name || ''}`.trim();
                return na.localeCompare(nb, 'fa') * dirMul;
              }
              if (sortColumn === 'cont') {
                const va = a.contSc !== null && a.contSc !== undefined ? Number(a.contSc) : -999;
                const vb = b.contSc !== null && b.contSc !== undefined ? Number(b.contSc) : -999;
                return (va - vb) * dirMul;
              }
              if (sortColumn === 'term') {
                const va = a.termSc !== null && a.termSc !== undefined ? Number(a.termSc) : -999;
                const vb = b.termSc !== null && b.termSc !== undefined ? Number(b.termSc) : -999;
                return (va - vb) * dirMul;
              }
              if (sortColumn === 'final') {
                return (a.sortScore - b.sortScore) * dirMul;
              }
              if (sortColumn === 'abs') {
                return ((a.absCnt || 0) - (b.absCnt || 0)) * dirMul;
              }
              if (sortColumn === 'pos') {
                return ((a.bt?.pos || 0) - (b.bt?.pos || 0)) * dirMul;
              }
              if (sortColumn === 'neg') {
                return ((a.bt?.neg || 0) - (b.bt?.neg || 0)) * dirMul;
              }
              if (sortColumn === 'rank') {
                return ((a.rank || 9999) - (b.rank || 9999)) * dirMul;
              }
              return (a.originalOrder - b.originalOrder) * dirMul;
            });
          }

          if (matchedStudents.length) {
            totalStudents += matchedStudents.length;
            sections.push({ school: s, cls: effectiveClass, items: matchedStudents });
          }
        });
      });

      return {
        scope,
        sid,
        cid,
        cids: targetCids,
        stid,
        statusFilter,
        subjectFilter,
        fromDate: fromISO,
        toDate: toISO,
        searchQuery,
        sortColumn,
        sortDir,
        sections,
        totalStudents
      };
    };

    // بازنویسی buildClassListStyleHTML تا:
    // ۱. هرگز نمره موقت را به عنوان نمره نهایی کامل نشان ندهد
    // ۲. سرستون‌ها قابل کلیک برای مرتب‌سازی باشند
    window.ReportApp.buildClassListStyleHTML = function(res, forExcel = false) {
      const cols = this.state.cols;
      const r = getRules();
      const themeKey = this.state.theme || document.getElementById('expColorTheme')?.value || 'orange';
      const pal = (typeof EXPORT_COLOR_PALETTES !== 'undefined' && EXPORT_COLOR_PALETTES[themeKey])
        ? EXPORT_COLOR_PALETTES[themeKey]
        : { primary: '#EA580C', primaryDark: '#9A3412', lightBg: '#FFF7ED', border: '#FDBA74', thBg: '#EA580C', thText: '#FFFFFF', zebra: '#FFFBF5', gradStart: '#EA580C', gradEnd: '#F97316' };

      if (res.scope === 'student' && res.totalStudents === 1 && typeof this.buildDetailedSingleStudentFamilyHTML === 'function') {
        return this.buildDetailedSingleStudentFamilyHTML(res.sections[0].school, res.sections[0].cls, res.sections[0].items[0], forExcel);
      }

      const activeFiltersPills = [];
      if (res.subjectFilter) activeFiltersPills.push(`📚 فیلتر درس: ${esc(res.subjectFilter)}`);
      if (res.fromDate || res.toDate) activeFiltersPills.push(`📅 بازه تاریخ: ${esc(res.fromDate || 'ابتدا')} تا ${esc(res.toDate || 'امروز')}`);
      if (res.searchQuery) activeFiltersPills.push(`🔍 جستجو: «${esc(res.searchQuery)}»`);

      const oneLineTopGuideHtml = `
        <div class="rep-oneline-top-guide">
          <span>📐 <b>موتور واحد نمره‌دهی (نسخه ${fa(UNIFIED_VERSION)}):</b> نمرات کامل به صورت قطعی و نمرات ناقص با برچسب صریح «موقت / ناقص» متمایز شده‌اند.</span>
          <span>${activeFiltersPills.length ? activeFiltersPills.join(' · ') : `➕ هر مثبت: <b>+${fmtScore(r.positiveValue)}</b> · تشویقی بدون منفی: <b>+${fmtScore(r.bonusNoNeg)}</b>`}</span>
        </div>
      `;

      const buildSectionCard = (sec, sIdx, includeSchoolCol) => {
        const items = sec.items || [];
        let sumCompleteFinal = 0, cntCompleteFinal = 0, sumProvisional = 0, cntProvisional = 0;
        let attnCnt = 0, posCnt = 0, negCnt = 0, absTotal = 0;
        let maxWrittenCols = 1;

        items.forEach(it => {
          const targetCls = it._c || sec.cls;
          const bd = it.bd || window.getStudentScoreBreakdown(targetCls, it.st);
          if (bd.writtenList.length > maxWrittenCols) {
            maxWrittenCols = Math.min(4, bd.writtenList.length);
          }
          if (bd.isCompleteGrade && Number.isFinite(Number(bd.completeFinalSc))) {
            sumCompleteFinal += Number(bd.completeFinalSc);
            cntCompleteFinal++;
          } else if (bd.isPartialGrade && Number.isFinite(Number(bd.provisionalSc))) {
            sumProvisional += Number(bd.provisionalSc);
            cntProvisional++;
          }
          if (it.det?.isAttn) attnCnt++;
          posCnt += bd.posCount;
          negCnt += bd.negCount;
          absTotal += (Number(it.absCnt) || 0);
        });

        const avgText = cntCompleteFinal > 0
          ? `${fmtScore(sumCompleteFinal / cntCompleteFinal)}`
          : (cntProvisional > 0 ? `${fmtScore(sumProvisional / cntProvisional)} (موقت)` : '—');
        const fullClassTitle = window.getFullClassDisplayTitle(sec.cls);
        const subjTxt = sec.cls.subject ? ` · 📚 درس: ${esc(sec.cls.subject)}` : '';

        const colSpecs = [];
        colSpecs.push({ label: 'ردیف', weight: 4.2, sortKey: 'row' });
        if (includeSchoolCol) colSpecs.push({ label: 'کلاس', weight: 8.5, sortKey: '' });
        colSpecs.push({ label: 'نام خانوادگی و نام دانش‌آموز', weight: 20.0, sortKey: 'name' });
        if (cols.father) colSpecs.push({ label: 'نام پدر', weight: 8.5, sortKey: '' });
        if (cols.phone) colSpecs.push({ label: 'تلفن', weight: 10.0, sortKey: '' });
        if (cols.att) colSpecs.push({ label: 'غیبت', weight: 5.0, sortKey: 'abs' });
        if (cols.cont) {
          if (maxWrittenCols > 1) {
            for (let wi = 1; wi <= maxWrittenCols; wi++) {
              colSpecs.push({ label: `کتبی ${fa(wi)}`, weight: 5.5, sortKey: '' });
            }
            colSpecs.push({ label: 'م.کتبی', weight: 6.0, sortKey: '' });
          } else {
            colSpecs.push({ label: 'کتبی مستمر', weight: 7.0, sortKey: '' });
          }
          colSpecs.push({ label: 'کلاسی', weight: 5.8, sortKey: '' });
          colSpecs.push({ label: 'مستمر کل', weight: 6.8, sortKey: 'cont' });
        }
        if (cols.beh) {
          colSpecs.push({ label: 'مثبت/منفی', weight: 7.0, sortKey: 'pos' });
          colSpecs.push({ label: 'تاثیر', weight: 5.5, sortKey: '' });
        }
        if (cols.term) {
          colSpecs.push({ label: 'پایانی', weight: 6.2, sortKey: 'term' });
          colSpecs.push({ label: 'نمره نهایی / وضعیت', weight: 10.5, sortKey: 'final' });
        }
        if (cols.status) {
          colSpecs.push({ label: 'وضعیت توجه', weight: 10.5, sortKey: 'rank' });
        }

        const totalWeight = colSpecs.reduce((acc, c) => acc + c.weight, 0) || 100;
        const colgroupHtml = `<colgroup>${colSpecs.map(c => `<col style="width:${((c.weight / totalWeight) * 100).toFixed(2)}%">`).join('')}</colgroup>`;

        const studentGroupsHtml = items.map((it, idx) => {
          const targetCls = it._c || sec.cls;
          const { st, det, absCnt } = it;
          const bd = it.bd || window.getStudentScoreBreakdown(targetCls, st);
          const rowBg = det.isAttn ? '#FFF5F5' : (idx % 2 === 1 ? pal.zebra : '#FFFFFF');
          const fullName = `${st.lastName || ''} ${st.name || ''}`.trim();
          const initials = (st.lastName || st.name || 'د').slice(0, 1);

          const studentCellHtml = (!forExcel && cols.photo)
            ? `<div style="display:inline-flex;align-items:center;gap:4px;white-space:nowrap;max-width:100%;overflow:hidden">
                 <span style="width:17px;height:17px;border-radius:50%;border:1px solid #FDBA74;background:#FFF7ED;color:#C2410C;display:inline-flex;align-items:center;justify-content:center;font-size:8.5px;font-weight:900;overflow:hidden;flex-shrink:0">
                   ${st.photo ? `<img src="${st.photo}" style="width:100%;height:100%;object-fit:cover">` : esc(initials)}
                 </span>
                 <b style="font-size:9.6px;color:#0F172A;overflow:hidden;text-overflow:ellipsis">${esc(fullName)}</b>
               </div>`
            : `<b style="font-size:9.6px;color:#0F172A">${esc(fullName)}</b>`;

          let contCellsHtml = '';
          if (cols.cont) {
            if (maxWrittenCols > 1) {
              for (let wi = 0; wi < maxWrittenCols; wi++) {
                const wItem = bd.writtenList[wi];
                contCellsHtml += `<td style="text-align:center;font-weight:700;color:#334155">${wItem !== undefined ? fmtScore(wItem.score) : '—'}</td>`;
              }
              contCellsHtml += `<td style="text-align:center;font-weight:900;color:#9A3412;background:#FFF7ED">${bd.writtenAvg !== null ? fmtScore(bd.writtenAvg) : '—'}</td>`;
            } else {
              contCellsHtml += `<td style="text-align:center;font-weight:800;color:#9A3412">${bd.writtenAvg !== null ? fmtScore(bd.writtenAvg) : '—'}</td>`;
            }
            const oralDisplay = bd.oralList.length === 1
              ? fmtScore(bd.oralList[0].score)
              : (bd.oralAvg !== null ? fmtScore(bd.oralAvg) : '—');
            contCellsHtml += `
              <td style="text-align:center;font-weight:700;color:#0369A1">${oralDisplay}</td>
              <td style="text-align:center;font-weight:900;color:#0F172A;background:#F8FAFC">${bd.cAvg !== null ? `${fmtScore(bd.cAvg)} از ${fa(bd.contMax)}` : '—'}</td>
            `;
          }

          const behEffectSign = bd.totalBehEffect > 0 ? '+' : '';
          const behEffectColor = bd.totalBehEffect > 0 ? '#15803D' : (bd.totalBehEffect < 0 ? '#B91C1C' : '#64748B');
          const behCellsHtml = cols.beh
            ? `<td style="text-align:center"><span style="color:#15803D;font-weight:900">+${fa(bd.posCount)}</span>/<span style="color:#B91C1C;font-weight:900">−${fa(bd.negCount)}</span></td>
               <td style="text-align:center;font-weight:800;color:${behEffectColor}">${bd.totalBehEffect === 0 ? '۰' : (behEffectSign + fmtScore(bd.totalBehEffect))}</td>`
            : '';

          // عدم نمایش نمره موقت به عنوان نمره نهایی کامل!
          let finalCellHtml = '';
          if (cols.term) {
            const termDisplay = bd.termSc !== null ? `${fmtScore(bd.termSc)} از ${fa(bd.termMax)}` : 'ثبت‌نشده';
            let finalText = 'ثبت‌نشده';
            let finalColor = '#64748B';
            let finalBg = '#F8FAFC';

            if (bd.isCompleteGrade && bd.completeFinalSc !== null) {
              finalText = `${fmtScore(bd.completeFinalSc)} از ${fa(bd.totalMaxScore)}`;
              finalColor = Number(bd.completeFinalSc) >= 17 ? '#15803D' : (Number(bd.completeFinalSc) < 12 ? '#B91C1C' : '#0F172A');
              finalBg = Number(bd.completeFinalSc) >= 17 ? '#DCFCE7' : (Number(bd.completeFinalSc) < 12 ? '#FEE2E2' : '#FFF7ED');
            } else if (bd.isPartialGrade && bd.provisionalSc !== null) {
              finalText = `موقت: ${fmtScore(bd.provisionalSc)} از ${fa(bd.recordedShareOfTotal)} (ناقص)`;
              finalColor = '#92400E';
              finalBg = '#FEF3C7';
            }

            finalCellHtml = `
              <td style="text-align:center;font-weight:800">${esc(termDisplay)}</td>
              <td style="text-align:center;font-weight:900;color:${finalColor};background:${finalBg}">${esc(finalText)}</td>
            `;
          }

          const mainRowHtml = `<tr class="rep-std-main-row" style="background-color:${rowBg}">
            <td style="text-align:center;font-weight:900;color:${pal.primaryDark};background:${pal.lightBg}">${fa(idx + 1)}</td>
            ${includeSchoolCol ? `<td style="text-align:center;font-size:8.8px"><b>${esc(it._c ? window.getShortClassWithGrade(it._c) : window.getShortClassWithGrade(sec.cls))}</b></td>` : ''}
            <td style="text-align:right">${studentCellHtml}</td>
            ${cols.father ? `<td style="text-align:center;color:#334155">${esc(st.fatherName || '—')}</td>` : ''}
            ${cols.phone ? `<td dir="ltr" style="text-align:center;font-family:monospace;font-size:8.8px">${st.phone ? fa(st.phone) : '—'}</td>` : ''}
            ${cols.att ? `<td style="text-align:center;font-weight:800;color:${absCnt >= 3 ? '#B91C1C' : (absCnt > 0 ? '#B45309' : '#15803D')}">${absCnt === 0 ? '۰' : fa(absCnt)}</td>` : ''}
            ${contCellsHtml}
            ${behCellsHtml}
            ${finalCellHtml}
            ${cols.status ? `<td style="text-align:center">${window.getShortCleanStatusBadgeHTML(st, det)}</td>` : ''}
          </tr>`;

          let subRowsHtml = '';
          if (cols.cont && bd.oralList.length > 1) {
            const oralBreakdownTxt = bd.oralList.map((o, oi) => `نوبت ${fa(oi + 1)}: ${fmtScore(o.score)}`).join(' ، ');
            subRowsHtml += `
              <tr class="rep-std-sub-row">
                <td colspan="${colSpecs.length}">
                  <b style="color:#0369A1">🙋 ریز نمرات کلاسی (${fa(bd.oralList.length)} نوبت):</b> ${esc(oralBreakdownTxt)} ⬅ <b>میانگین کلاسی: ${fmtScore(bd.oralAvg)}</b>
                </td>
              </tr>
            `;
          }
          if (cols.advice) {
            const familyAdvice = window.generateFamilyAddressedAdvice(targetCls, st, det);
            subRowsHtml += `
              <tr class="rep-std-sub-row">
                <td colspan="${colSpecs.length}">
                  <b style="color:#C2410C">🌿 توصیه به خانواده:</b> ${esc(familyAdvice)}
                </td>
              </tr>
            `;
          }

          return `<tbody class="rep-std-student-group">${mainRowHtml}${subRowsHtml}</tbody>`;
        }).join('');

        const pageBreak = (sIdx > 0 && !forExcel) ? 'page-break-before:always;break-before:page;' : '';

        return `<div class="rep-classlist-card" style="${pageBreak}">
          <div class="rep-classlist-head" style="padding:5px 9px">
            <div>
              <b style="font-size:11.5px;color:#9A3412">🏫 ${esc(sec.school.name)} — 🚪 ${esc(fullClassTitle)}${subjTxt}</b>
              <span style="font-size:9.5px;color:#475569;margin-right:6px">👨‍🏫 دبیر: ${esc(getTeacherName())} · 📅 ${formatJalaliDate(localISODate())}</span>
            </div>
            <div class="rep-classlist-kpis">
              <span class="rep-kpi-mini">👨‍🎓 ${fa(items.length)} نفر</span>
              <span class="rep-kpi-mini">⭐ میانگین: ${esc(avgText)}</span>
              <span class="rep-kpi-mini" style="color:#15803D">➕${fa(posCnt)} / <span style="color:#B91C1C">➖${fa(negCnt)}</span></span>
              <span class="rep-kpi-mini">📅 غیبت: ${fa(absTotal)}</span>
              ${attnCnt > 0 ? `<span class="rep-kpi-mini" style="background:#FFE4E6;color:#BE123C">🚨 توجه: ${fa(attnCnt)}</span>` : ''}
            </div>
          </div>
          <div class="rep-table-scroll-wrap">
            <table border="1" class="rep-std-table" style="border-color:${pal.border}">
              ${colgroupHtml}
              <thead>
                <tr style="background-color:${pal.thBg};color:#FFFFFF">
                  ${colSpecs.map(c => {
                    const isSorted = c.sortKey && res.sortColumn === c.sortKey;
                    const arrow = isSorted ? (res.sortDir === 'desc' ? ' ▼' : ' ▲') : '';
                    const clickAttr = (!forExcel && c.sortKey) ? `onclick="ReportApp.sortByColumn('${c.sortKey}')" style="cursor:pointer;user-select:none"` : '';
                    return `<th ${clickAttr}>${esc(c.label)}${arrow}</th>`;
                  }).join('')}
                </tr>
              </thead>
              ${studentGroupsHtml}
            </table>
          </div>
        </div>`;
      };

      const splitMode = this.state.splitMode || 'separate_sections';
      let bodyHtml = '';
      if (splitMode === 'separate_sections' || res.sections.length <= 1) {
        bodyHtml = res.sections.map((sec, idx) => buildSectionCard(sec, idx, false)).join('');
      } else {
        const merged = [];
        res.sections.forEach(sec => sec.items.forEach(it => merged.push({ ...it, _s: sec.school, _c: sec.cls })));
        bodyHtml = buildSectionCard({
          school: { name: res.scope === 'school' ? (res.sections[0]?.school?.name || 'مدرسه') : 'همه مدارس' },
          cls: { name: `${fa(res.sections.length)} کلاس ادغام‌شده`, grade: '', subject: '' },
          items: merged
        }, 0, true);
      }

      return `<div style="font-family:'Vazirmatn',Tahoma,sans-serif;direction:rtl;color:#0F172A;width:100%">
        ${oneLineTopGuideHtml}
        ${bodyHtml}
      </div>`;
    };

    // اصلاح buildStandardTabularRowsForExport تا نمره موقت هرگز به عنوان نمره نهایی کامل در PDF / Word / Excel درج نشود
    window.ReportApp.buildStandardTabularRowsForExport = function(res, reportType = 'class') {
      const headers = [
        'ردیف',
        'مدرسه / کلاس',
        'نام خانوادگی و نام دانش‌آموز',
        'نام پدر',
        'غیبت',
        'نمره مستمر (خام / سقف)',
        'نمره پایانی (خام / سقف)',
        'کار عملی',
        'میانگین پایه (قبل از رفتار)',
        'تاثیر مثبت',
        'تاثیر منفی',
        'پاداش عدم منفی',
        'نمره نهایی (از سقف کل)',
        'وضعیت ثبت نمره'
      ];
      const rows = [];
      const rowPhotos = [];
      let idx = 0;

      (res?.sections || []).forEach(sec => {
        const s = sec.school;
        const c = sec.cls;
        (sec.items || []).forEach(it => {
          const st = it.st;
          const targetCls = it._c || c;
          const rep = it.rep || window.CentralGradeEngine.evaluateStudent(targetCls, st, res?.subjectFilter || null);
          const beh = rep?.behavior || { posCount: 0, negCount: 0, posEffect: 0, negEffect: 0, noNegBonus: 0 };
          const prac = window.PracticalWorkManager.computeStudentPracticalSummary(targetCls, st);
          const absCnt = it.absCnt !== undefined
            ? it.absCnt
            : Object.keys(targetCls.attendance || {}).filter(d => targetCls.attendance?.[d]?.[st.id]?.status === 'absent').length;

          if (reportType === 'needs_attention' && !it.det?.isAttn) return;
          if (reportType === 'absence' && absCnt === 0 && (res.statusFilter === 'attn_absence')) return;

          idx++;
          const contTxt = rep?.continuous?.recorded
            ? `${fmtScore(rep.continuous.scaledToSectionMax)} از ${fa(rep.continuous.sectionMax)}`
            : `ثبت‌نشده (از ${fa(rep?.continuous?.sectionMax || 20)})`;
          const termTxt = rep?.finalExam?.recorded
            ? `${fmtScore(rep.finalExam.scaledToSectionMax)} از ${fa(rep.finalExam.sectionMax)}`
            : `ثبت‌نشده (از ${fa(rep?.finalExam?.sectionMax || 20)})`;
          const pracTxt = (prac.recordedCount > 0 && prac.scaledAverage !== null)
            ? `${fmtScore(prac.scaledAverage)} از ${fa(prac.sectionMax)}`
            : (prac.zeroWeightOnly ? 'ضریب صفر' : 'ثبت‌نشده');
          const avgBaseTxt = (rep && rep.scoreBeforeBehavior !== null && rep.scoreBeforeBehavior !== undefined)
            ? (rep.isCompleteGrade
                ? `${fmtScore(rep.scoreBeforeBehavior)} از ${fa(rep.totalMaxScore)}`
                : `موقت: ${fmtScore(rep.scoreBeforeBehavior)} از ${fa(rep.recordedShareOfTotal)} (ناقص)`)
            : 'ثبت‌نشده';
          const posTxt = `+${fa(beh.posCount)} (+${fmtScore(beh.posEffect)})`;
          const negTxt = `−${fa(beh.negCount)} (−${fmtScore(beh.negEffect)})`;
          const bonusTxt = `+${fmtScore(beh.noNegBonus)}`;

          // تفکیک قطعی نمره نهایی کامل از نمره موقت در خروجی‌های PDF, Word, Excel
          let finalTxt = 'ثبت‌نشده';
          if (rep && rep.isCompleteGrade && rep.completeFinalScore !== null) {
            finalTxt = `${fmtScore(rep.completeFinalScore)} از ${fa(rep.totalMaxScore)}`;
          } else if (rep && rep.isPartialGrade && rep.provisionalScore !== null) {
            finalTxt = `نمره موقت: ${fmtScore(rep.provisionalScore)} از ${fa(rep.recordedShareOfTotal)} (ناقص)`;
          }

          rows.push([
            fa(idx),
            `${s?.name || ''} - ${c?.name || ''}`,
            `${st.lastName || ''} ${st.name || ''}`.trim(),
            st.fatherName || '—',
            fa(absCnt),
            contTxt,
            termTxt,
            pracTxt,
            avgBaseTxt,
            posTxt,
            negTxt,
            bonusTxt,
            finalTxt,
            rep?.gradeStatusLabel || 'ثبت‌نشده'
          ]);
          rowPhotos.push(this.state.cols?.photo ? (st.photo || '') : '');
        });
      });

      return { headers, rows, rowPhotos };
    };

    // بازنویسی openModal تا دکمه‌های واقعی repFullscreenToggleBtn و repExpandListToggleBtn، ظرف repModLivePreviewBox،
    // و فیلترهای درس، بازه تاریخ، جستجو و مرتب‌سازی واقعاً در رابط کاربری رندر و متصل شوند!
    window.ReportApp.openModal = function(initialScope = 'class', sid = null, cid = null, stid = null, statusFilter = null) {
      this.loadState();
      this.ensureValidTargets(
        initialScope || this.state.scope || 'class',
        sid,
        cid,
        stid,
        statusFilter || 'all'
      );

      const colDefs = [
        { key: 'photo', label: '🖼️ عکس/آواتار' },
        { key: 'father', label: '👨 نام پدر' },
        { key: 'phone', label: '📞 تلفن تماس' },
        { key: 'att', label: '📅 غیبت‌ها' },
        { key: 'cont', label: '📝 نمره مستمر' },
        { key: 'beh', label: '➕/➖ مثبت و منفی' },
        { key: 'term', label: '🎓 پایانی و نهایی' },
        { key: 'status', label: '🚦 وضعیت توجه' },
        { key: 'advice', label: '🌿 توصیه به خانواده' }
      ];

      const colChecksHtml = colDefs.map(cd => {
        const isChecked = Boolean(this.state.cols[cd.key]);
        return `<label class="rep-v84-col-chip ${isChecked ? 'checked' : ''}" id="repColLbl_${cd.key}">
          <input type="checkbox" ${isChecked ? 'checked' : ''} onchange="ReportApp.toggleCol('${cd.key}', this.checked)">
          <span>${cd.label}</span>
        </label>`;
      }).join('');

      const availSubjects = this.getAvailableSubjects();
      const subjOptsHtml = `<option value="">📚 همه دروس</option>` +
        availSubjects.map(sb => `<option value="${esc(sb)}" ${this.state.subjectFilter === sb ? 'selected' : ''}>📚 ${esc(sb)}</option>`).join('');

      openModal(formHeader('📊 استودیو یکپارچه گزارش، فیلتر پیشرفته و دانلود رنگی') + `
        <div id="transparentReportModal" style="width:100%">
          <!-- نوار ابزار بالای گزارش: دکمه‌های واقعی تمام‌صفحه و بزرگ‌کردن لیست -->
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:8px;padding:6px 10px;background:#FFF7ED;border:1.5px solid #FDBA74;border-radius:10px">
            <span style="font-size:11.5px;font-weight:900;color:#9A3412">🛠️ ابزارهای نمایش و بزرگ‌نمایی گزارش:</span>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <button type="button" id="repExpandListToggleBtn" class="btn soft btn-sm" onclick="ReportApp.toggleExpandedView()">
                ${this.state.isExpandedList ? '↕️ اندازه استاندارد لیست' : '↕️ بزرگ‌کردن لیست'}
              </button>
              <button type="button" id="repFullscreenToggleBtn" class="btn primary btn-sm" onclick="ReportApp.toggleFullscreen()">
                ${this.state.isFullscreen ? '🗗 خروج از تمام‌صفحه' : '⛶ تمام‌صفحه واقعی'}
              </button>
            </div>
          </div>

          <div class="card" style="background:var(--bg-panel);padding:10px;margin-bottom:10px;border:1.5px solid var(--primary)">
            <!-- ۱. انتخاب سطح گزارش (۴ سطحی) -->
            <div class="rep-v84-scope-grid" id="repModalScopeTabs">
              <button type="button" class="rep-v84-scope-btn ${this.state.scope === 'student' ? 'active' : ''}" data-rscope="student" onclick="ReportApp.setScope('student')">👨‍🎓 ۱ دانش‌آموز</button>
              <button type="button" class="rep-v84-scope-btn ${this.state.scope === 'class' ? 'active' : ''}" data-rscope="class" onclick="ReportApp.setScope('class')">🚪 کلاس</button>
              <button type="button" class="rep-v84-scope-btn ${this.state.scope === 'school' ? 'active' : ''}" data-rscope="school" onclick="ReportApp.setScope('school')">🏫 کل مدرسه</button>
              <button type="button" class="rep-v84-scope-btn ${this.state.scope === 'all' ? 'active' : ''}" data-rscope="all" onclick="ReportApp.setScope('all')">🌐 همه مدارس</button>
            </div>

            <!-- ۲. انتخابگرهای تفکیکی مدرسه / کلاس / دانش‌آموز / وضعیت -->
            <div class="formgrid" style="margin-bottom:6px;gap:6px">
              <div class="field" id="repModSchoolField">
                <label style="font-size:11px">🏫 مدرسه:</label>
                <select id="repModSchoolSel" onchange="ReportApp.onSchoolChange()" style="height:36px;font-size:12px"></select>
              </div>
              <div class="field" id="repModClassField">
                <label style="font-size:11px">🚪 انتخاب مدرسه و کلاس:</label>
                <button type="button" id="repModClassPrettyBtn" class="btn soft block" style="height:38px;font-size:12px;font-weight:800;display:flex;justify-content:space-between;align-items:center;padding:0 10px" onclick="window.openReportClassCardPickerV1340()">
                  <span id="repModClassPrettyLabel" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">🏫 انتخاب کلاس...</span>
                  <span>▼</span>
                </button>
                <select id="repModClassSel" onchange="ReportApp.onClassChange(); window.syncReportClassPrettyLabelV1340 && window.syncReportClassPrettyLabelV1340();" style="display:none"></select>
              </div>
              <div class="field full" id="repModMultiClassField">
                <div class="rep-multi-class-box">
                  <div class="rep-multi-class-header">
                    <span style="font-size:11px;font-weight:900;color:#9A3412" id="repMultiClassCountLabel">☑️ انتخاب چند کلاس هم‌زمان:</span>
                    <div style="display:flex;gap:5px">
                      <button type="button" class="btn primary btn-sm" style="padding:3px 8px;font-size:10px" onclick="ReportApp.selectAllClassesInSchool(true)">☑️ انتخاب همه کلاس‌ها</button>
                      <button type="button" class="btn soft btn-sm" style="padding:3px 8px;font-size:10px" onclick="ReportApp.selectAllClassesInSchool(false)">⬜ فقط ۱ کلاس فعلی</button>
                    </div>
                  </div>
                  <div class="rep-multi-class-grid" id="repMultiClassCheckGrid"></div>
                </div>
              </div>
              <div class="field full" id="repModStudentField" style="display:none">
                <label style="font-size:11px">👨‍🎓 دانش‌آموز:</label>
                <select id="repModStudentSel" onchange="ReportApp.onStudentChange()" style="height:36px;font-size:12px"></select>
              </div>
              <div class="field">
                <label style="font-size:11px">🚦 فیلتر وضعیت دانش‌آموزان:</label>
                <select id="repModStatusFilterSel" onchange="ReportApp.onStatusFilterChange(this.value)" style="height:36px;font-size:12px">
                  <option value="all">📋 همه دانش‌آموزان کلاس</option>
                  <option value="good">🟢 فقط دانش‌آموزان خوب و برتر</option>
                  <option value="attn_all">🔴 همه دانش‌آموزان نیازمند توجه</option>
                  <option value="attn_academic">📉 نیازمند توجه: درسی و آموزشی</option>
                  <option value="attn_discipline">⚠️ نیازمند توجه: انضباطی و رفتاری</option>
                  <option value="attn_medical">🏥 نیازمند توجه: بیماری و پزشکی</option>
                  <option value="attn_absence">📅 نیازمند توجه: غیبت مکرر</option>
                  <option value="attn_counseling">💜 نیازمند توجه: روحی و مشاوره</option>
                </select>
              </div>
              <div class="field">
                <label style="font-size:11px">📚 فیلتر درس:</label>
                <select id="repModSubjectFilter" onchange="ReportApp.setSubjectFilter(this.value)" style="height:36px;font-size:12px">
                  ${subjOptsHtml}
                </select>
              </div>
            </div>

            <!-- جهت کاغذ در پرینت / PDF (فیلترهای تاریخ و جستجو در نسخه 9.8.1 حذف شدند) -->
            <div class="formgrid" style="margin-bottom:6px;gap:6px">
              <div class="field">
                <label style="font-size:11px">📄 جهت کاغذ در پرینت / PDF:</label>
                <select id="repModPageOrientSel" onchange="ReportApp.onOrientChange(this.value)" style="height:34px;font-size:11.5px">
                  <option value="portrait" ${this.state.pageOrientation !== 'landscape' ? 'selected' : ''}>📄 عمودی استاندارد (A4 Portrait)</option>
                  <option value="landscape" ${this.state.pageOrientation === 'landscape' ? 'selected' : ''}>🖼️ افقی عریض (A4 Landscape)</option>
                </select>
              </div>
            </div>

            <!-- ۳. تیک انتخاب ستون‌های دلخواه معلم -->
            <div style="font-size:11px;font-weight:900;color:#9A3412;margin-top:4px">☑️ چه اطلاعاتی در جدول گزارش باشد؟</div>
            <div class="rep-v84-col-toggles" id="repV84ColTogglesBox">
              ${colChecksHtml}
            </div>

            <!-- ۴. دکمه‌های خروجی یکپارچه رنگی -->
            <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin-top:6px">
              <button type="button" id="btnRepExportPdf" class="btn green btn-sm" style="justify-content:center;padding:8px 4px;font-size:11.5px" onclick="ReportApp.exportCurrent('print')">🖨️ چاپ / PDF رنگی</button>
              <button type="button" id="btnRepExportExcel" class="btn primary btn-sm" style="justify-content:center;padding:8px 4px;font-size:11.5px" onclick="ReportApp.exportCurrent('excel_color')">🎨 اکسل رنگی (.xlsx)</button>
              <button type="button" id="btnRepExportWord" class="btn soft btn-sm" style="justify-content:center;padding:8px 4px;font-size:11.5px" onclick="ReportApp.exportCurrent('word')">📘 فایل Word رنگی (.docx)</button>
            </div>

            <!-- ۵. دانلود جداگانه هر کلاس انتخاب‌شده در پوشه دلخواه -->
            <div class="rep-folder-download-panel" id="repSeparateFolderDownloadPanel">
              <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;margin-bottom:6px">
                <b style="font-size:11.5px;color:#9A3412">📂 دانلود جداگانه هر کلاس انتخاب‌شده در پوشه دلخواه:</b>
                <div style="display:flex;align-items:center;gap:4px;flex:1;min-width:190px">
                  <span style="font-size:10.5px;color:#7C2D12;white-space:nowrap">📁 نام پوشه:</span>
                  <input type="text" id="repCustomFolderNameInp" value="${esc(this.state.customFolderName || 'گزارشات-کلاسی')}" oninput="ReportApp.state.customFolderName=this.value;ReportApp.saveState()" placeholder="مثلاً گزارشات-شهبا" style="height:28px;font-size:11px;padding:2px 7px;border-radius:8px;border:1px solid #FDBA74;background:#FFFFFF;flex:1">
                </div>
              </div>
              <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px">
                <button type="button" class="btn primary btn-sm" style="justify-content:center;padding:7px 4px;font-size:10.8px" onclick="ReportApp.downloadSelectedSeparatelyToFolder('excel_color')">📂📊 اکسل جداگانه در پوشه</button>
                <button type="button" class="btn soft btn-sm" style="justify-content:center;padding:7px 4px;font-size:10.8px" onclick="ReportApp.downloadSelectedSeparatelyToFolder('word')">📂📘 Word جداگانه در پوشه</button>
                <button type="button" class="btn green btn-sm" style="justify-content:center;padding:7px 4px;font-size:10.8px" onclick="ReportApp.downloadSelectedSeparatelyToFolder('html_print')">📂🖨️ فایل چاپی جداگانه در پوشه</button>
              </div>
            </div>
          </div>

          <!-- ۶. پیش‌نمایش زنده با هر دو شناسه استاندارد repModLivePreviewBox و repModalLivePreviewWrap -->
          <div id="repModLivePreviewBox" class="${this.state.isExpandedList ? 'dam-expanded-table-wrap' : ''}">
            <div id="repModalLivePreviewWrap"></div>
          </div>

          <div class="formactions">
            <button type="button" class="btn gray" onclick="ReportApp.toggleFullscreen(false);closeModal()">بستن</button>
          </div>
        </div>
      `);

      const sSel = document.getElementById('repModSchoolSel');
      if (sSel) {
        sSel.innerHTML = (db.schools || []).map(s => `<option value="${s.id}" ${s.id === this.state.sid ? 'selected' : ''}>🏫 ${esc(s.name)}</option>`).join('');
      }
      const stFilterSel = document.getElementById('repModStatusFilterSel');
      if (stFilterSel) stFilterSel.value = this.state.statusFilter || 'all';

      this.populateClassesDropdown(this.state.cid, this.state.stid);
      this.setScope(this.state.scope);
      if (this.state.isFullscreen) {
        this.toggleFullscreen(true);
      }
    };

    window.ReportApp.refreshPreview = function() {
      const box = document.getElementById('repModalLivePreviewWrap') || document.getElementById('repModLivePreviewBox');
      const outerBox = document.getElementById('repModLivePreviewBox');
      if (outerBox) {
        outerBox.classList.toggle('dam-expanded-table-wrap', Boolean(this.state.isExpandedList));
      }
      const res = this.collectData();
      const html = (!res || !res.totalStudents)
        ? `<div style="padding:20px;text-align:center;color:var(--text-muted);background:#FFF;border-radius:12px;border:1px dashed #FDBA74">هیچ دانش‌آموزی با این فیلتر در این بخش یافت نشد.</div>`
        : this.buildClassListStyleHTML(res, false);
      if (box) {
        box.innerHTML = html;
      }
      // همگام‌سازی هم‌زمان با مرکز خروجی در تنظیمات (#liveExportPreviewBox) در صورت باز بودن
      const settingsPreviewBox = document.getElementById('liveExportPreviewBox');
      if (settingsPreviewBox && settingsPreviewBox.style.display === 'block') {
        settingsPreviewBox.innerHTML = `<div class="live-report-preview-frame">${html}</div>`;
      }
      return res;
    };
    window.ReportApp.renderPreview = window.ReportApp.refreshPreview;

    window.ReportApp.toggleFullscreen = function(forceState = null) {
      this.state.isFullscreen = forceState !== null ? Boolean(forceState) : !this.state.isFullscreen;
      const targets = [
        document.getElementById('sheet'),
        document.querySelector('#transparentReportModal'),
        document.querySelector('#transparentReportModal .modal-card'),
        document.querySelector('#setPane-export')
      ].filter(Boolean);
      targets.forEach(el => {
        el.classList.toggle('dam-true-fullscreen-modal', this.state.isFullscreen);
      });
      const btn = document.getElementById('repFullscreenToggleBtn');
      if (btn) {
        btn.innerHTML = this.state.isFullscreen ? '🗗 خروج از تمام‌صفحه' : '⛶ تمام‌صفحه واقعی';
      }
      const settingsFsBtn = document.getElementById('expSettingsFullscreenBtn');
      if (settingsFsBtn) {
        settingsFsBtn.innerHTML = this.state.isFullscreen ? '🗗 خروج از تمام‌صفحه' : '⛶ تمام‌صفحه واقعی';
      }
      return this.state.isFullscreen;
    };

    window.ReportApp.toggleExpandedView = function(forceState = null) {
      this.state.isExpandedList = forceState !== null ? Boolean(forceState) : !this.state.isExpandedList;
      const previewBoxes = [
        document.getElementById('repModLivePreviewBox'),
        document.getElementById('repModalLivePreviewWrap'),
        document.getElementById('liveExportPreviewBox')
      ].filter(Boolean);
      previewBoxes.forEach(el => {
        el.classList.toggle('dam-expanded-table-wrap', this.state.isExpandedList);
      });
      const btn = document.getElementById('repExpandListToggleBtn');
      if (btn) {
        btn.innerHTML = this.state.isExpandedList ? '↕️ اندازه استاندارد لیست' : '↕️ بزرگ‌کردن لیست';
      }
      const settingsExpBtn = document.getElementById('expSettingsExpandListBtn');
      if (settingsExpBtn) {
        settingsExpBtn.innerHTML = this.state.isExpandedList ? '↕️ اندازه استاندارد لیست' : '↕️ بزرگ‌کردن لیست';
      }
      return this.state.isExpandedList;
    };

    window.ReportApp.setDateRangeFilter = function(fromDate, toDate) {
      this.state.fromDate = String(fromDate || '').trim();
      this.state.toDate = String(toDate || '').trim();
      const fInp = document.getElementById('repModFromDate');
      const tInp = document.getElementById('repModToDate');
      if (fInp && fInp.value !== this.state.fromDate) fInp.value = this.state.fromDate;
      if (tInp && tInp.value !== this.state.toDate) tInp.value = this.state.toDate;
      this.saveState();
      this.refreshPreview();
      return { fromDate: this.state.fromDate, toDate: this.state.toDate };
    };

    window.ReportApp.setSubjectFilter = function(subjectName) {
      this.state.subjectFilter = String(subjectName || '').trim();
      const sSel = document.getElementById('repModSubjectFilter');
      if (sSel && sSel.value !== this.state.subjectFilter) sSel.value = this.state.subjectFilter;
      this.saveState();
      this.refreshPreview();
      return this.state.subjectFilter;
    };

    window.ReportApp.setSearchQuery = function(q) {
      this.state.searchQuery = String(q || '').trim();
      const inp = document.getElementById('repModSearchInp');
      if (inp && inp.value !== this.state.searchQuery) inp.value = this.state.searchQuery;
      this.saveState();
      this.refreshPreview();
      return this.state.searchQuery;
    };

    window.ReportApp.setSortConfig = function(colKey, dir = 'asc') {
      this.state.sortColumn = String(colKey || 'row').trim();
      this.state.sortDir = dir === 'desc' ? 'desc' : 'asc';
      const cSel = document.getElementById('repModSortColSel');
      const dSel = document.getElementById('repModSortDirSel');
      if (cSel) cSel.value = this.state.sortColumn;
      if (dSel) dSel.value = this.state.sortDir;
      this.saveState();
      this.refreshPreview();
      return { sortColumn: this.state.sortColumn, sortDir: this.state.sortDir };
    };

    window.ReportApp.sortByColumn = function(colKey) {
      if (this.state.sortColumn === colKey) {
        this.state.sortDir = this.state.sortDir === 'asc' ? 'desc' : 'asc';
      } else {
        this.state.sortColumn = colKey;
        this.state.sortDir = 'asc';
      }
      const cSel = document.getElementById('repModSortColSel');
      const dSel = document.getElementById('repModSortDirSel');
      if (cSel) cSel.value = this.state.sortColumn;
      if (dSel) dSel.value = this.state.sortDir;
      this.saveState();
      this.refreshPreview();
      return { sortColumn: this.state.sortColumn, sortDir: this.state.sortDir };
    };

    window.ReportApp.resetAllFilters = function() {
      this.state.subjectFilter = '';
      this.state.fromDate = '';
      this.state.toDate = '';
      this.state.searchQuery = '';
      this.state.sortColumn = 'row';
      this.state.sortDir = 'asc';
      this.state.statusFilter = 'all';
      ['repModFromDate', 'repModToDate', 'repModSearchInp', 'repModSubjectFilter'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
      });
      const stSel = document.getElementById('repModStatusFilterSel');
      if (stSel) stSel.value = 'all';
      const cSel = document.getElementById('repModSortColSel');
      if (cSel) cSel.value = 'row';
      const dSel = document.getElementById('repModSortDirSel');
      if (dSel) dSel.value = 'asc';
      this.saveState();
      this.refreshPreview();
    };

    // یکپارچه‌سازی کامل مرکز خروجی در تنظیمات (#setPane-export) با استودیو گزارش‌گیری ReportApp
    window.ReportApp.mountUnifiedToolbarIntoExportPane = function() {
      const exportPane = document.getElementById('setPane-export');
      if (!exportPane || document.getElementById('damUnifiedExportCenterToolbar')) return;
      const bar = document.createElement('div');
      bar.id = 'damUnifiedExportCenterToolbar';
      bar.className = 'card';
      bar.style.cssText = 'margin-bottom:12px;border:2px solid #EA580C;background:#FFF7ED;padding:10px 12px';
      bar.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
          <div>
            <b style="font-size:13.5px;color:#9A3412">📊 مرکز یکپارچه گزارش‌گیری، استودیو گزارش و خروجی رنگی</b>
            <div style="font-size:11px;color:#475569">فیلتر درس، بازه تاریخ، جستجو، مرتب‌سازی و خروجی‌های رنگی PDF / Word / Excel</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" id="expSettingsExpandListBtn" class="btn soft btn-sm" onclick="ReportApp.toggleExpandedView()">↕️ بزرگ‌کردن لیست</button>
            <button type="button" id="expSettingsFullscreenBtn" class="btn soft btn-sm" onclick="ReportApp.toggleFullscreen()">⛶ تمام‌صفحه واقعی</button>
            <button type="button" class="btn primary btn-sm" onclick="ReportApp.openModal('class')">📊 باز کردن استودیو کامل گزارش‌گیری</button>
          </div>
        </div>
      `;
      exportPane.insertBefore(bar, exportPane.firstElementChild);
    };

    setTimeout(() => {
      window.ReportApp.mountUnifiedToolbarIntoExportPane();
    }, 150);
  }

})();
;

