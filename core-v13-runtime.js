/* دانش‌آموز من — ماژول رابط کاربری و هسته اجرایی نسخه ۱۳ (v13.0.130 - فاز ۲ ریفکتور) */
/* --- Block #21 (id="v930UltimateMasterSuite") --- */
(function() {
  'use strict';

  const V930_VERSION = '13.0.130';
  const V930_CACHE_NAME = 'danesh-amooz-man-v13.0.130-orange';
  window.DANESH_APP_VERSION = V930_VERSION;
  window.DAM_AUDIT_VERSION = V930_VERSION;
  window.APP_VERSION = V930_VERSION;
  window.CACHE_NAME = V930_CACHE_NAME;

  function syncAllVersionBadgesV930() {
    const meta = document.querySelector('meta[name="danesh-app-version"]');
    if (meta) meta.setAttribute('content', V930_VERSION);
    const topVer = document.getElementById('topVersion');
    if (topVer) topVer.textContent = 'نسخه ۱۳.۰.۱۳۰';
    document.querySelectorAll('[data-app-version-label], .app-version-badge').forEach(el => {
      el.textContent = '۹.۸.۱';
    });
  }
  syncAllVersionBadgesV930();

  /* ==========================================================================================
     ۱. ارتقای نهایی سیستم به‌روزرسانی (CentralUpdateManager v9.3.0)
     ========================================================================================== */
  if (window.CentralUpdateManager) {
    window.CentralUpdateManager.version = V930_VERSION;
    window.CentralUpdateManager.currentVersion = V930_VERSION;
    window.CentralUpdateManager.cacheName = V930_CACHE_NAME;

    window.CentralUpdateManager.forceRefreshCacheAssets = async function() {
      if (!('caches' in window)) return { ok: false, reason: 'NO_CACHE_API' };
      try {
        const cache = await caches.open(V930_CACHE_NAME);
        const coreUrls = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];
        for (const url of coreUrls) {
          try {
            const resp = await fetch(url, { cache: 'no-cache' });
            if (resp && resp.ok) {
              await cache.put(url, resp.clone());
            }
          } catch (_) {}
        }
        const allKeys = await caches.keys();
        for (const k of allKeys) {
          if (k !== V930_CACHE_NAME) {
            await caches.delete(k).catch(() => {});
          }
        }
        return { ok: true, cacheName: V930_CACHE_NAME };
      } catch (e) {
        return { ok: false, error: String(e?.message || e) };
      }
    };

    window.CentralUpdateManager.applyUpdate = async function(options = {}) {
      const banner = document.getElementById('swUpdateBanner');
      const btnEl = document.getElementById('btnApplySwUpdate') || banner?.querySelector('button.primary');
      const errEl = document.getElementById('swUpdateBannerError');
      const txtEl = document.getElementById('swUpdateBannerText') || banner?.querySelector('span');

      const clickEntry = {
        timestamp: Date.now(),
        isoTime: new Date().toISOString(),
        currentVersion: V930_VERSION,
        waitingVersion: this.waitingVersion || V930_VERSION,
        isUpdating: Boolean(this.isUpdating),
        hasWaitingWorker: Boolean(this.waitingWorker || (this.registration && this.registration.waiting))
      };
      if (!Array.isArray(this.clickLog)) this.clickLog = [];
      if (!Array.isArray(this.errorLog)) this.errorLog = [];
      this.clickLog.unshift(clickEntry);
      this.logEvent('update_button_clicked', clickEntry);

      if (options.confirmed === false) {
        return this.cancelUpdate();
      }

      if (this.isUpdating) {
        const reason = '⏳ عملیات نصب نسخه جدید هم‌اکنون در حال انجام است؛ لطفاً چند لحظه صبر کنید.';
        this.setStatusUI(reason, 'warn');
        if (typeof toast === 'function') toast(reason);
        return { ok: false, reason: 'already_updating', message: reason };
      }

      this.isUpdating = true;
      if (btnEl) {
        btnEl.disabled = true;
        btnEl.textContent = 'در حال آماده‌سازی';
      }
      if (errEl) {
        errEl.style.display = 'none';
        errEl.textContent = '';
      }
      if (txtEl) {
        txtEl.textContent = '⏳ گام ۱ از ۴: در حال تهیه نسخه پشتیبان ایمن از اطلاعات...';
      }
      this.logEvent('STEP_1_PREPARING_STARTED');

      try {
        if (this._simulateBackupFailure) {
          throw new Error('خطا در تهیه نسخه پشتیبان ایمنی پیش از نصب آپدیت (شبیه‌سازی/خطای پشتیبان‌گیری).');
        }
        if (typeof window.createNonDestructiveSafetySnapshot === 'function') {
          window.createNonDestructiveSafetySnapshot('pre_update_v930');
        }
        if (typeof window.createPreRestoreSafetySnapshot === 'function') {
          const backupSnap = await window.createPreRestoreSafetySnapshot('پشتیبان کامل پیش از نصب آپدیت نسخه ' + V930_VERSION);
          if (backupSnap && backupSnap.ok === false) {
            throw new Error(backupSnap.error || 'تهیه نسخه پشتیبان کامل پیش از آپدیت ناموفق بود.');
          }
        }
        this.logEvent('STEP_2_FULL_BACKUP_COMPLETED', { snapshotCreated: true });

        if (txtEl) {
          txtEl.textContent = '⏳ گام ۲ از ۴: در حال ذخیره‌سازی و تأیید سلامت اطلاعات در IndexedDB...';
        }
        if (this._simulateStorageQuotaFull) {
          throw new Error('QuotaExceededError: ظرفیت ذخیره‌سازی دستگاه پر است؛ ذخیره‌سازی پیش از آپدیت ناموفق بود.');
        }
        const saveRes = await window.savePersistent({ reason: 'pre_sw_update_v930' });
        if (!saveRes || saveRes.ok !== true || saveRes.indexedDbOk === false) {
          throw new Error(saveRes?.error || 'ذخیره‌سازی اطلاعات در IndexedDB تأیید نشد؛ برای جلوگیری از حذف اطلاعات، آپدیت متوقف شد.');
        }
        this.logEvent('STEP_3_STORAGE_VERIFIED', { saveOk: saveRes.ok, indexedDbOk: saveRes.indexedDbOk });

        if (txtEl) {
          txtEl.textContent = '⏳ گام ۳ از ۴: در حال فعال‌سازی نسخه جدید برنامه...';
        }
        let reg = await this.getRegistration();
        let waitingSw = (reg && reg.waiting) ? reg.waiting : this.waitingWorker;

        if (!waitingSw && reg && !options.requireStrictWaitingWorker && !this._strictWaitingCheckForTest) {
          try {
            await reg.update();
          } catch (_) {}
          if (reg.installing) {
            const inst = reg.installing;
            await new Promise(resolve => {
              const t = setTimeout(resolve, 3500);
              inst.addEventListener('statechange', () => {
                if (inst.state === 'installed' || inst.state === 'activated' || inst.state === 'redundant') {
                  clearTimeout(t);
                  resolve();
                }
              });
            });
          }
          waitingSw = (reg && reg.waiting) ? reg.waiting : this.waitingWorker;
        }

        if (waitingSw && waitingSw.state === 'installed') {
          this.logEvent('STEP_4_WAITING_WORKER_VERIFIED', { state: waitingSw.state });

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

          const ack = await this.sendSkipWaitingWithMessageChannel(waitingSw, options.ackTimeoutMs || 6000);
          this.logEvent('STEP_5_AND_6_SKIP_WAITING_ACK_RECEIVED', ack);

          const ctrlRes = await controllerChangePromise;
          this.logEvent('STEP_7_CONTROLLER_CHANGE_CONFIRMED', ctrlRes);

          try {
            sessionStorage.setItem('dam_post_update_verify_v930', JSON.stringify({
              expectedVersion: ack.version || V930_VERSION,
              updatedAt: new Date().toISOString()
            }));
          } catch (_) {}

          if (banner) banner.classList.remove('show');
          this.isUpdating = false;

          const successResult = {
            ok: true,
            status: 'UPDATED_AND_VERIFIED',
            newVersion: ack.version || V930_VERSION,
            cacheName: ack.cacheName || V930_CACHE_NAME,
            backupVerified: true,
            storageVerified: true,
            skipWaitingAck: true,
            controllerChanged: true,
            reloadedOnce: !this._reloadedOnce
          };
          this.lastUpdateAttemptResult = successResult;

          if (!this._reloadedOnce) {
            this._reloadedOnce = true;
            this.logEvent('STEP_8_SINGLE_RELOAD_TRIGGERED', { newVersion: successResult.newVersion });
            if (!options.preventAutoReloadForTest) {
              window.location.reload();
            }
          }
          return successResult;
        }

        if (!waitingSw || waitingSw.state !== 'installed') {
          if (options.allowDirectCacheRefresh === true) {
            await this.forceRefreshCacheAssets();
            try {
              sessionStorage.setItem('dam_post_update_verify_v930', JSON.stringify({
                expectedVersion: V930_VERSION,
                updatedAt: new Date().toISOString()
              }));
            } catch (_) {}
            if (banner) banner.classList.remove('show');
            this.isUpdating = false;
            const refreshRes = {
              ok: true,
              status: 'CACHE_REFRESHED_AND_VERIFIED',
              newVersion: V930_VERSION,
              cacheName: V930_CACHE_NAME,
              backupVerified: true,
              storageVerified: true,
              reloadedOnce: !this._reloadedOnce
            };
            this.lastUpdateAttemptResult = refreshRes;
            if (!this._reloadedOnce && !options.preventAutoReloadForTest) {
              this._reloadedOnce = true;
              window.location.reload();
            }
            return refreshRes;
          }
          throw new Error('نسخه جدید هنوز آماده نصب نیست (Service Worker منتظر در وضعیت installed قرار ندارد). صفحه Reload نشد.');
        }
      } catch (err) {
        this.isUpdating = false;
        const errMsg = String(err && err.message ? err.message : err);
        this.errorLog.unshift({
          timestamp: Date.now(),
          reason: 'UPDATE_FAILED',
          error: errMsg
        });
        this.showErrorOnBanner(errMsg);
        this.setButtonsDisabled(false);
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
    };

    window.handleBannerUpdateButtonClick = async function(ev) {
      if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
      const mgr = window.CentralUpdateManager;
      if (!mgr) return;
      const reg = await mgr.getRegistration();
      const hasWaiting = Boolean((reg && reg.waiting) || mgr.waitingWorker);
      return await mgr.applyUpdate({
        allowDirectCacheRefresh: !hasWaiting && !mgr._simulateBackupFailure && !mgr._simulateStorageQuotaFull
      });
    };

    const btnApply = document.getElementById('btnApplySwUpdate');
    if (btnApply) {
      btnApply.setAttribute('onclick', 'window.handleBannerUpdateButtonClick(event)');
    }
  }

  /* ==========================================================================================
     ۲. اصلاح ریشه‌ای موتور نمره‌دهی انعطاف‌پذیر (FlexibleGradingEngine & CentralGradeEngine v9.3.0)
     ========================================================================================== */
  if (window.FlexibleGradingEngine) {
    const _prevEnsureConfigV921 = window.FlexibleGradingEngine.ensureClassConfig.bind(window.FlexibleGradingEngine);
    window.FlexibleGradingEngine.ensureClassConfig = function(c) {
      const cfg = _prevEnsureConfigV921(c);
      if (cfg.scaleDirectSumToTotalMax === undefined) {
        cfg.scaleDirectSumToTotalMax = false;
      }
      if (!cfg.behaviorConfig) cfg.behaviorConfig = {};
      if (cfg.behaviorConfig.enableNoNegBonus === undefined) cfg.behaviorConfig.enableNoNegBonus = true;
      if (cfg.behaviorConfig.bonusOnNeutralizedZero === undefined) cfg.behaviorConfig.bonusOnNeutralizedZero = true;
      if (cfg.behaviorConfig.bonusAffectFinalGrade === undefined) cfg.behaviorConfig.bonusAffectFinalGrade = true;
      if (cfg.behaviorConfig.bonusNoNeg === undefined) {
        const r = typeof window.getRules === 'function' ? window.getRules() : {};
        cfg.behaviorConfig.bonusNoNeg = Number.isFinite(Number(r.bonusNoNeg)) ? Number(r.bonusNoNeg) : 0.5;
      }
      return window.DamHooks ? window.DamHooks.applyFilter('ensureClassConfig', cfg, c) : cfg;
    };

    window.FlexibleGradingEngine.calculateStudentFullGradeReport = function(c, st, subjectOverride = null) {
      const cfg = subjectOverride ? this.getSubjectConfig(c, subjectOverride) : this.ensureClassConfig(c);
      if (!c || !st) return null;

      window.SmartBehaviorEngine.recalculateStudentAutoNoNegRewards(c, st);

      const allPracWorksZeroWeight = (c.practicalWorks || []).length > 0 && (c.practicalWorks || []).every(w => Number(w?.weight ?? 1) <= 0);
      const evaluatedSections = (cfg.sections || []).filter(s => s && s.enabled).map(sec => this.evaluateSectionForStudent(c, st, sec, cfg));

      const activeSections = (cfg.sections || []).filter(s => {
        if (!s || !s.enabled || Number(s.weight ?? 1) <= 0) return false;
        if ((s.key === 'practical' || s.type === 'system_practical') && allPracWorksZeroWeight) return false;
        return true;
      });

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

      const scaleDirectSum = Boolean(mode === 'direct_sum' && cfg.scaleDirectSumToTotalMax && sumActiveSectionMax > 0 && Math.abs(sumActiveSectionMax - configuredTotalMax) > 0.01);
      const totalMax = (mode === 'direct_sum' && sumActiveSectionMax > 0 && !scaleDirectSum)
        ? sumActiveSectionMax
        : configuredTotalMax;

      let recordedShareOfTotal = 0;
      let unrecordedShareOfTotal = 0;

      activeSections.forEach(sec => {
        const ev = evaluatedSections.find(e => e.id === sec.id || e.key === sec.key);
        let secShareInTotal = 0;
        if (mode === 'direct_sum') {
          const rawSecMax = Number(sec.maxScore) || 0;
          secShareInTotal = scaleDirectSum && sumActiveSectionMax > 0
            ? (rawSecMax / sumActiveSectionMax) * totalMax
            : rawSecMax;
        } else if (mode === 'proportional_share') {
          const sumShares = activeSections.reduce((acc, x) => acc + (Number(x.shareOfTotal ?? x.maxScore) || 0), 0);
          const rawShare = Number(sec.shareOfTotal ?? sec.maxScore ?? 0);
          secShareInTotal = (sumShares > 0 && Math.abs(sumShares - totalMax) > 0.01)
            ? (rawShare / sumShares) * totalMax
            : rawShare;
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
      let normalizedCurrentAverage = null;
      let earnedPointsSoFar = null;
      let academicMax = totalMax;

      if (recordedSections.length > 0) {
        const sumRecMax = recordedSections.reduce((acc, s) => acc + (Number(s.sectionMax) || 0), 0);
        const sumRecEarned = recordedSections.reduce((acc, s) => acc + Number(s.scaledToSectionMax), 0);

        if (mode === 'direct_sum') {
          const rawEarned = scaleDirectSum && sumActiveSectionMax > 0
            ? (sumRecEarned / sumActiveSectionMax) * totalMax
            : sumRecEarned;
          earnedPointsSoFar = this.roundNum(Math.max(0, Math.min(totalMax, rawEarned)), cfg);
          normalizedCurrentAverage = sumRecMax > 0
            ? this.roundNum(Math.max(0, Math.min(totalMax, (sumRecEarned / sumRecMax) * totalMax)), cfg)
            : earnedPointsSoFar;
          provisionalAcademicScore = earnedPointsSoFar;
          academicScore = earnedPointsSoFar;
        } else if (mode === 'proportional_share') {
          const sumShares = activeSections.reduce((acc, x) => acc + (Number(x.shareOfTotal ?? x.maxScore) || 0), 0);
          let shareEarnedSum = 0;
          let recShareSum = 0;
          recordedSections.forEach(s => {
            const rawShare = Number(s.shareOfTotal ?? s.sectionMax ?? 0);
            const effectiveShare = (sumShares > 0 && Math.abs(sumShares - totalMax) > 0.01)
              ? (rawShare / sumShares) * totalMax
              : rawShare;
            shareEarnedSum += s.ratio * effectiveShare;
            recShareSum += effectiveShare;
          });
          earnedPointsSoFar = this.roundNum(Math.max(0, Math.min(totalMax, shareEarnedSum)), cfg);
          normalizedCurrentAverage = recShareSum > 0
            ? this.roundNum(Math.max(0, Math.min(totalMax, (shareEarnedSum / recShareSum) * totalMax)), cfg)
            : earnedPointsSoFar;
          provisionalAcademicScore = earnedPointsSoFar;
          academicScore = isCompleteGrade ? earnedPointsSoFar : provisionalAcademicScore;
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
          if (recordedWeightSum > 0) {
            normalizedCurrentAverage = this.roundNum(
              Math.max(0, Math.min(totalMax, (weightedRatioSum / recordedWeightSum) * totalMax)),
              cfg
            );
            earnedPointsSoFar = totalActiveWeightSum > 0
              ? this.roundNum(Math.max(0, Math.min(totalMax, (weightedRatioSum / totalActiveWeightSum) * totalMax)), cfg)
              : normalizedCurrentAverage;

            if (isCompleteGrade) {
              academicScore = normalizedCurrentAverage;
              provisionalAcademicScore = normalizedCurrentAverage;
            } else if (isPartialGrade) {
              const allRecSameAsTotal = recordedSections.every(s => Math.abs((Number(s.sectionMax) || 20) - totalMax) < 0.01);
              provisionalAcademicScore = allRecSameAsTotal ? normalizedCurrentAverage : earnedPointsSoFar;
              academicScore = provisionalAcademicScore;
            }
          }
        }
      }

      const behSummary = window.SmartBehaviorEngine.computeStudentBehaviorSummary(c, st);
      const attGradeImpact = typeof window.calculateAttendanceGradeImpactV1376 === 'function'
        ? window.calculateAttendanceGradeImpactV1376(c, st)
        : { enabled: false, netImpact: 0, summary: '' };
      const scoreBeforeBehavior = academicScore;
      let scoreAfterBehavior = academicScore;
      if (academicScore !== null) {
        const behDelta = cfg.includeBehaviorInFinal !== false ? (behSummary.effectiveGradeDelta || 0) : 0;
        const attDelta = attGradeImpact.enabled ? (attGradeImpact.netImpact || 0) : 0;
        if (behDelta !== 0 || attDelta !== 0 || cfg.includeBehaviorInFinal !== false) {
          const capForScore = isCompleteGrade ? academicMax : Math.max(recordedShareOfTotal, academicScore, academicMax);
          scoreAfterBehavior = this.roundNum(
            Math.max(0, Math.min(isCompleteGrade ? academicMax : capForScore, academicScore + behDelta + attDelta)),
            cfg
          );
        }
      }

      const completeFinalScore = isCompleteGrade ? scoreAfterBehavior : null;
      const provisionalScore = isPartialGrade ? scoreAfterBehavior : (isCompleteGrade ? scoreAfterBehavior : null);

      const contSec = evaluatedSections.find(s => s.key === 'continuous' || s.type === 'system_continuous');
      const termSec = evaluatedSections.find(s => s.key === 'final_exam' || s.type === 'system_final');
      const pracSec = evaluatedSections.find(s => s.key === 'practical' || s.type === 'system_practical');

      let effectiveDenomForTier = isCompleteGrade ? academicMax : (provisionalScore > recordedShareOfTotal ? academicMax : (recordedShareOfTotal || academicMax));
      const scoreForTier = isCompleteGrade ? completeFinalScore : provisionalScore;
      let scoreTier = 'none';
      let scoreTierLabel = 'ثبت‌نشده';
      if (scoreForTier !== null && Number.isFinite(scoreForTier) && effectiveDenomForTier > 0) {
        const pct = (scoreForTier / effectiveDenomForTier) * 100;
        if (pct >= 85) { scoreTier = 'excellent'; scoreTierLabel = '🟢 عالی'; }
        else if (pct >= 70) { scoreTier = 'good'; scoreTierLabel = '🔵 خوب'; }
        else if (pct >= 60) { scoreTier = 'fair'; scoreTierLabel = '🟡 قابل قبول'; }
        else { scoreTier = 'low'; scoreTierLabel = '🔴 نیازمند تلاش'; }
      }

      let gradeStatusLabel = 'ثبت‌نشده';
      if (isCompleteGrade) {
        gradeStatusLabel = 'نمره نهایی کامل';
      } else if (isPartialGrade) {
        gradeStatusLabel = `نمره ناقص — سهم ثبت‌نشده: ${this.formatNum(unrecordedShareOfTotal)} نمره (${unrecordedActiveSections.map(s => s.title).join('، ')})`;
      }

      const denomDisplayForPartial = (provisionalScore !== null && provisionalScore > recordedShareOfTotal)
        ? academicMax
        : recordedShareOfTotal;

      const finalDisplay = isCompleteGrade
        ? `${this.formatNum(completeFinalScore)} از ${fa(academicMax)}`
        : (isPartialGrade
            ? `نمره موقت: ${this.formatNum(provisionalScore)} از ${this.formatNum(denomDisplayForPartial)} (${this.formatNum(unrecordedShareOfTotal)} نمره ثبت‌نشده: ${unrecordedActiveSections.map(s => s.title).join('، ')})`
            : `ثبت‌نشده (از ${fa(academicMax)})`);

      const shortFinalTableDisplay = isCompleteGrade
        ? `${this.formatNum(completeFinalScore)} از ${fa(academicMax)}`
        : (isPartialGrade
            ? `موقت: ${this.formatNum(provisionalScore)} از ${fa(denomDisplayForPartial)} (ناقص)`
            : 'ثبت‌نشده');

      return {
        config: cfg,
        calculationMode: mode,
        scaleDirectSumToTotalMax: scaleDirectSum,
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
        scoreTier,
        scoreTierLabel,
        academicScore: scoreBeforeBehavior,
        provisionalAcademicScore,
        normalizedCurrentAverage,
        earnedPointsSoFar,
        scoreBeforeBehavior,
        behavior: behSummary,
        completeFinalScore,
        provisionalScore,
        finalScore: isCompleteGrade ? completeFinalScore : provisionalScore,
        strictCompleteFinalScore: completeFinalScore,
        scoreAfterBehavior,
        beforeBehaviorDisplay: scoreBeforeBehavior !== null
          ? `${this.formatNum(scoreBeforeBehavior)} از ${fa(isCompleteGrade ? academicMax : denomDisplayForPartial)}`
          : `ثبت‌نشده (از ${fa(academicMax)})`,
        finalDisplay,
        shortFinalTableDisplay
      };
    };
  }

  /* ==========================================================================================
     ۳. ارتقای داشبورد تنظیمات نمره‌دهی و مثبت/منفی (GradingSettingsDashboard v9.3.0)
     ========================================================================================== */
  if (window.GradingSettingsDashboard) {
    if (window.DamHooks) {
      window.DamHooks.after('gradingSettingsOpenModal', 'v930_gs_modal_ui', (sid = null, cid = null) => {
      const s = findSchool(sid || currentSchoolId) || db.schools?.[0];
      const c = s ? (findClass(s.id, cid || currentClassId) || s.classes?.[0]) : null;
      if (!s || !c) return;
      const cfg = window.FlexibleGradingEngine.ensureClassConfig(c);
      const behCfg = cfg.behaviorConfig || {};

      const presetBtnRow = document.querySelector('#sheet .dam-grade-schema-card div[style*="gap:5px"]');
      if (presetBtnRow && !document.getElementById('btnPreset5_15_5')) {
        const b = document.createElement('button');
        b.type = 'button';
        b.id = 'btnPreset5_15_5';
        b.className = 'btn primary btn-sm';
        b.textContent = 'الگوی ۵ مستمر + ۱۵ پایانی + ۵ عملی';
        b.onclick = () => window.GradingSettingsDashboard.applyQuickPreset(s.id, c.id, 5, 15, 5, 25);
        presetBtnRow.appendChild(b);
      }

      const calcModeSel = document.getElementById('gsCalcModeSel');
      if (calcModeSel && !document.getElementById('gsScaleDirectSumChk')) {
        const wrap = document.createElement('div');
        wrap.style.cssText = 'margin-top:8px;padding:8px 10px;background:#FFF7ED;border:1px solid #FDBA74;border-radius:10px;font-size:11.5px';
        wrap.innerHTML = `
          <label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-weight:800;color:#9A3412">
            <input type="checkbox" id="gsScaleDirectSumChk" ${cfg.scaleDirectSumToTotalMax ? 'checked' : ''} style="width:16px;height:16px;accent-color:#EA580C">
            <span>تراز خودکار جمع بخش‌ها به «سقف نمره نهایی کل» (مثلاً اگر مجموع بخش‌ها ۲۵ باشد، خودکار به ۲۰ مقیاس شود)</span>
          </label>
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-top:8px;padding-top:8px;border-top:1px dashed #FDBA74">
            <b style="color:#9A3412">➕ بخش سفارشی جدید:</b>
            <input type="text" id="gsInlineNewSecTitle" placeholder="نام بخش (مثلاً پروژه یا فعالیت)" style="flex:1;min-width:130px;height:30px;font-size:11.5px">
            <input type="number" id="gsInlineNewSecMax" value="5" min="0.5" step="0.5" style="width:65px;height:30px;font-size:11.5px;text-align:center" title="سقف نمره">
            <button type="button" class="btn soft btn-sm" onclick="GradingSettingsDashboard.addInlineCustomSection('${s.id}','${c.id}')">＋ افزودن فوری بخش</button>
          </div>
        `;
        calcModeSel.closest('.formgrid')?.after(wrap);
      }

      const behBasisSel = document.getElementById('gsBehBasisSel');
      if (behBasisSel && !document.getElementById('gsBonusOnNeutralizedChk')) {
        const bWrap = document.createElement('div');
        bWrap.style.cssText = 'margin-top:8px;padding:8px 10px;background:#F0FDF4;border:1px solid #86EFAC;border-radius:10px;font-size:11.5px';
        bWrap.innerHTML = `
          <div class="formgrid" style="gap:8px">
            <div class="field">
              <label style="font-size:11px;font-weight:800;color:#166534">🎁 امتیاز تشویقی «بدون منفی» در پایان دوره:</label>
              <input type="number" id="gsBonusNoNegValInp" step="0.05" min="0" max="10" value="${behCfg.bonusNoNeg ?? 0.5}" style="height:32px">
            </div>
            <div class="field" style="display:flex;align-items:center">
              <label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-weight:800;color:#166534;margin-top:14px">
                <input type="checkbox" id="gsBonusOnNeutralizedChk" ${behCfg.bonusOnNeutralizedZero !== false ? 'checked' : ''} style="width:17px;height:17px;accent-color:#16A34A">
                <span>وقتی مثبت و منفی یکدیگر را خنثی و صفر می‌کنند، «امتیاز بدون منفی» فعال شود</span>
              </label>
            </div>
          </div>
        `;
        behBasisSel.closest('.formgrid')?.after(bWrap);
      }
      });
    }

    window.GradingSettingsDashboard.addInlineCustomSection = function(sid, cid) {
      const c = findClass(sid, cid);
      if (!c) return;
      const titleInp = document.getElementById('gsInlineNewSecTitle');
      const maxInp = document.getElementById('gsInlineNewSecMax');
      const title = (titleInp?.value || '').trim() || 'فعالیت کلاسی';
      const maxVal = Math.max(0.5, Number(enDigits(maxInp?.value || '5')) || 5);
      window.FlexibleGradingEngine.addCustomSection(c, title, maxVal, 1, maxVal);
      save();
      this.openModal(sid, cid);
      if (typeof toast === 'function') toast(`✅ بخش «${title}» با سقف ${fa(maxVal)} نمره اضافه شد.`);
    };

    window.GradingSettingsDashboard.promptAddCustomSection = function(sid, cid) {
      const titleInp = document.getElementById('gsInlineNewSecTitle');
      if (titleInp && titleInp.value.trim()) {
        return this.addInlineCustomSection(sid, cid);
      }
      const c = findClass(sid, cid);
      if (!c) return;
      window.FlexibleGradingEngine.addCustomSection(c, 'فعالیت کلاسی و پروژه', 5, 1, 5);
      save();
      this.openModal(sid, cid);
      if (typeof toast === 'function') toast('✅ بخش «فعالیت کلاسی و پروژه» اضافه شد (می‌توانید نام و سقف آن را ویرایش کنید).');
    };

    if (window.DamHooks) {
      window.DamHooks.before('gradingSettingsSaveFromModal', 'v930_gs_save_extra', (sid, cid) => {
        const c = findClass(sid, cid);
        if (c) {
          const cfg = window.FlexibleGradingEngine.ensureClassConfig(c);
          const scaleChk = document.getElementById('gsScaleDirectSumChk');
          if (scaleChk) cfg.scaleDirectSumToTotalMax = Boolean(scaleChk.checked);
          const bonusValInp = document.getElementById('gsBonusNoNegValInp');
          if (bonusValInp) {
            cfg.behaviorConfig.bonusNoNeg = Math.max(0, Number(enDigits(bonusValInp.value || '0.5')) || 0);
            safeSetLS('rule_bonus_no_neg', String(cfg.behaviorConfig.bonusNoNeg));
          }
          const bonusNeutChk = document.getElementById('gsBonusOnNeutralizedChk');
          if (bonusNeutChk) {
            cfg.behaviorConfig.bonusOnNeutralizedZero = Boolean(bonusNeutChk.checked);
          }
          cfg._explicitCalculationMode = true;
        }
      });
    }
  }

  /* ==========================================================================================
     ۴. ارتقای مرکز یکپارچه گزارش‌گیری (ReportApp v9.3.0)
     ========================================================================================== */
  if (window.ReportApp) {
    window.ReportApp.state.listZoom = Number(window.ReportApp.state.listZoom) || 100;
    window.ReportApp.state.minScore = window.ReportApp.state.minScore !== undefined ? String(window.ReportApp.state.minScore) : '';
    window.ReportApp.state.maxScore = window.ReportApp.state.maxScore !== undefined ? String(window.ReportApp.state.maxScore) : '';

    window.ReportApp.setListZoom = function(zoomPct) {
      const z = Math.max(70, Math.min(160, Number(zoomPct) || 100));
      this.state.listZoom = z;
      const previewWrap = document.getElementById('repModalLivePreviewWrap') || document.getElementById('repModLivePreviewBox');
      if (previewWrap) {
        previewWrap.style.zoom = (z / 100).toFixed(2);
      }
      const lbl = document.getElementById('repListZoomLbl');
      if (lbl) lbl.textContent = `${fa(z)}٪`;
      const rng = document.getElementById('repListZoomRange');
      if (rng && Number(rng.value) !== z) rng.value = String(z);
      return z;
    };

    window.ReportApp.setScoreRangeFilter = function(minVal, maxVal) {
      this.state.minScore = String(minVal ?? '').trim();
      this.state.maxScore = String(maxVal ?? '').trim();
      this.saveState();
      this.refreshPreview();
      return { minScore: this.state.minScore, maxScore: this.state.maxScore };
    };

    if (window.DamHooks) {
      window.DamHooks.addFilter('reportCollectData', 'v930_score_range_filter', (res, app, overrideOpts = null) => {
      const rawMin = overrideOpts?.minScore !== undefined ? overrideOpts.minScore : app.state.minScore;
      const rawMax = overrideOpts?.maxScore !== undefined ? overrideOpts.maxScore : app.state.maxScore;
      const minStr = typeof enDigits === 'function' ? enDigits(String(rawMin ?? '')).trim() : String(rawMin ?? '').trim();
      const maxStr = typeof enDigits === 'function' ? enDigits(String(rawMax ?? '')).trim() : String(rawMax ?? '').trim();
      const hasMin = minStr !== '' && Number.isFinite(Number(minStr));
      const hasMax = maxStr !== '' && Number.isFinite(Number(maxStr));

      if (!hasMin && !hasMax) return res;

      const minN = hasMin ? Number(minStr) : -Infinity;
      const maxN = hasMax ? Number(maxStr) : Infinity;

      let newTotal = 0;
      const filteredSecs = [];
      (res.sections || []).forEach(sec => {
        const items = (sec.items || []).filter(it => {
          const sc = it.bd?.finalSc;
          if (sc === null || sc === undefined || !Number.isFinite(Number(sc))) return false;
          return Number(sc) >= minN && Number(sc) <= maxN;
        });
        if (items.length > 0) {
          newTotal += items.length;
          filteredSecs.push({ ...sec, items });
        }
      });

      res.sections = filteredSecs;
      res.totalStudents = newTotal;
      res.minScore = hasMin ? minN : null;
      res.maxScore = hasMax ? maxN : null;
      return res;
      });
    }

    if (window.DamHooks) {
      window.DamHooks.after('reportOpenModal', 'v930_rep_modal_zoom', () => {
        const app = window.ReportApp;
        const fsBtn = document.getElementById('repFullscreenToggleBtn');
        if (fsBtn && !document.getElementById('repListZoomRange')) {
          const zoomWrap = document.createElement('div');
          zoomWrap.style.cssText = 'display:inline-flex;align-items:center;gap:4px;background:#FFFFFF;border:1px solid #FDBA74;padding:2px 8px;border-radius:8px;font-size:11px';
          zoomWrap.innerHTML = `
            <span>🔍 بزرگ‌نمایی لیست:</span>
            <button type="button" class="btn soft btn-sm" style="padding:1px 6px" onclick="ReportApp.setListZoom((ReportApp.state.listZoom||100)-10)">➖</button>
            <input type="range" id="repListZoomRange" min="75" max="150" step="5" value="${app.state.listZoom || 100}" oninput="ReportApp.setListZoom(this.value)" style="width:75px;accent-color:#EA580C">
            <b id="repListZoomLbl" style="min-width:34px;text-align:center;color:#9A3412">${fa(app.state.listZoom || 100)}٪</b>
            <button type="button" class="btn soft btn-sm" style="padding:1px 6px" onclick="ReportApp.setListZoom((ReportApp.state.listZoom||100)+10)">➕</button>
          `;
          fsBtn.parentElement?.insertBefore(zoomWrap, fsBtn);
        }

        const searchInp = document.getElementById('repModSearchInp');
        if (searchInp && !document.getElementById('repModMinScoreInp')) {
          const grid = searchInp.closest('.formgrid');
          if (grid) {
            const scoreField = document.createElement('div');
            scoreField.className = 'field';
            scoreField.innerHTML = `
              <label style="font-size:11px">🎯 فیلتر بازه نمره (از نمره ... تا نمره ...):</label>
              <div style="display:flex;gap:4px">
                <input type="number" id="repModMinScoreInp" step="0.25" value="${esc(app.state.minScore || '')}" placeholder="حداقل (مثلاً ۱۲)" oninput="ReportApp.setScoreRangeFilter(this.value, document.getElementById('repModMaxScoreInp')?.value || '')" style="height:34px;font-size:11.5px;flex:1">
                <input type="number" id="repModMaxScoreInp" step="0.25" value="${esc(app.state.maxScore || '')}" placeholder="حداکثر (مثلاً ۲۰)" oninput="ReportApp.setScoreRangeFilter(document.getElementById('repModMinScoreInp')?.value || '', this.value)" style="height:34px;font-size:11.5px;flex:1">
              </div>
            `;
            grid.appendChild(scoreField);
          }
        }

        if (app.state.listZoom && app.state.listZoom !== 100) {
          app.setListZoom(app.state.listZoom);
        }
      });
    }

    if (window.DamHooks) {
      window.DamHooks.before('reportResetAllFilters', 'v930_reset_score_range', (app) => {
        app.state.minScore = '';
        app.state.maxScore = '';
        ['repModMinScoreInp', 'repModMaxScoreInp'].forEach(id => {
          const el = document.getElementById(id);
          if (el) el.value = '';
        });
      });
    }
  }

  /* ==========================================================================================
     ۵. ارتقای جامع آزمون‌ساز هوشمند (ExamApp Ultimate v9.3.0)
     ========================================================================================== */
  if (window.ExamApp) {
    if (typeof window.ExamApp.getActiveQuestions !== 'function') {
      window.ExamApp.getActiveQuestions = function() {
        return typeof this.getQuestions === 'function' ? this.getQuestions() : (this.state.branches[this.currentBranch || 'الف'] || []);
      };
    }
    if (typeof window.ExamApp.saveState !== 'function') {
      window.ExamApp.saveState = function() {
        if (typeof this.save === 'function') return this.save();
      };
    }
    if (typeof window.ExamApp.renderSheet !== 'function') {
      window.ExamApp.renderSheet = function() {
        if (typeof this.renderAll === 'function') return this.renderAll();
      };
    }
    window.ExamApp.questionBankKey = 'danesh_amooz_man_question_bank_v930';
    window.ExamApp.customProvidersKey = 'danesh_amooz_man_custom_ai_providers_v930';

    window.ExamApp.loadQuestionBank = function() {
      if (Array.isArray(this.questionBank) && this.questionBank.length > 0) return this.questionBank;
      try {
        const raw = localStorage.getItem(this.questionBankKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            this.questionBank = parsed;
            return this.questionBank;
          }
        }
      } catch (_) {}
      this.questionBank = [];
      this.saveQuestionBank();
      return this.questionBank;
    };

    window.ExamApp.saveQuestionBank = function() {
      try {
        localStorage.setItem(this.questionBankKey, JSON.stringify(this.questionBank || []));
      } catch (_) {}
    };

    window.ExamApp.addToBank = function(q) {
      if (!q || !q.text) return;
      this.loadQuestionBank();
      const normTxt = String(q.text).trim();
      if (!this.questionBank.some(item => String(item.text).trim() === normTxt)) {
        this.questionBank.unshift({
          ...JSON.parse(JSON.stringify(q)),
          id: 'qb_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5)
        });
        if (this.questionBank.length > 250) this.questionBank.length = 250;
        this.saveQuestionBank();
        this.renderQuestionBankUI();
      }
    };

    window.ExamApp.insertFromBank = function(bankId) {
      this.loadQuestionBank();
      const found = this.questionBank.find(b => String(b.id) === String(bankId));
      if (!found) return false;
      const list = this.getActiveQuestions();
      const cloned = {
        ...JSON.parse(JSON.stringify(found)),
        id: Date.now() + Math.floor(Math.random() * 1000)
      };
      list.push(cloned);
      this.saveState();
      this.renderSheet();
      if (typeof toast === 'function') toast('➕ سوال از بانک سوالات به برگه امتحانی اضافه شد.');
      return true;
    };

    window.ExamApp.removeFromBank = function(bankId) {
      this.loadQuestionBank();
      this.questionBank = this.questionBank.filter(b => String(b.id) !== String(bankId));
      this.saveQuestionBank();
      this.renderQuestionBankUI();
    };

    window.ExamApp.pickRandomFromBank = function(count = 5) {
      this.loadQuestionBank();
      if (!this.questionBank.length) {
        if (typeof toast === 'function') toast('بانک سوالات خالی است.');
        return 0;
      }
      const list = this.getActiveQuestions();
      const existingTexts = new Set(list.map(q => String(q.text).trim()));
      const candidates = this.questionBank.filter(b => !existingTexts.has(String(b.text).trim()));
      const pool = candidates.length > 0 ? candidates : this.questionBank;
      const shuffled = [...pool].sort(() => 0.5 - Math.random()).slice(0, Math.max(1, Number(count) || 5));
      shuffled.forEach((q, idx) => {
        list.push({
          ...JSON.parse(JSON.stringify(q)),
          id: Date.now() + idx + Math.floor(Math.random() * 1000)
        });
      });
      this.saveState();
      this.renderSheet();
      if (typeof toast === 'function') toast(`🎲 ${fa(shuffled.length)} سوال تصادفی از بانک به برگه آزمون اضافه شد.`);
      return shuffled.length;
    };

    window.ExamApp.renderQuestionBankUI = function() {
      if (window.DamHooks) window.DamHooks.runBefore('examRenderBank', this);
      const box = document.getElementById('examQuestionBankContainerV930');
      if (!box) return;
      this.loadQuestionBank();
      const countBadge = document.getElementById('examBankCountBadgeV930');
      if (countBadge) countBadge.textContent = `${fa(this.questionBank.length)} سوال در بانک`;
      if (!this.questionBank.length) {
        box.innerHTML = `<div class="muted" style="text-align:center;padding:12px">بانک سوالات شما خالی است. هر سوالی که بسازید خودکار اینجا ذخیره می‌شود.</div>`;
        if (window.DamHooks) window.DamHooks.emit('after:examRenderBank', this);
        return;
      }
      const typeNames = { mcq: 'تستی', tf: 'ص/غ', blank: 'جاخالی', match: 'وصل‌کردنی', desc: 'تشریحی' };
      box.innerHTML = this.questionBank.map(b => `
        <div class="exam-bank-card-v930">
          <div style="flex:1;min-width:0">
            <span class="chip" style="font-size:9.5px;padding:1px 6px;margin-left:4px">${esc(typeNames[b.type] || 'سوال')} | ${fa(b.score || 1)} نمره</span>
            <b style="color:#0F172A">${esc(String(b.text || '').slice(0, 85))}${String(b.text || '').length > 85 ? '...' : ''}</b>
          </div>
          <div style="display:flex;gap:4px;flex-shrink:0">
            <button type="button" class="btn primary btn-sm" onclick="ExamApp.insertFromBank('${b.id}')" title="افزودن به آزمون فعلی">➕ درج</button>
            <button type="button" class="btn danger btn-sm" onclick="ExamApp.removeFromBank('${b.id}')" title="حذف از بانک">🗑️</button>
          </div>
        </div>
      `).join('');
      if (window.DamHooks) window.DamHooks.emit('after:examRenderBank', this);
    };

    if (window.DamHooks) {
      window.DamHooks.after('examSaveManualQuestion', 'v930_add_to_bank', (app) => {
        const qs = app.getActiveQuestions();
        if (qs && qs.length > 0) app.addToBank(qs[qs.length - 1]);
      });
      window.DamHooks.before('examApplyOfficialBaromPreset', 'v930_barom_presets', (app, presetKey) => {
        if (!['nobat20', 'mostamar10', 'quiz5', 'test20'].includes(presetKey)) return null;
        const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
        if (presetKey === 'nobat20') {
          setVal('aiExamDuration', 60); setVal('aiTotalTarget', 20);
          setVal('aiCountMcq', 6); setVal('aiCountTf', 4); setVal('aiCountBlank', 4); setVal('aiCountMatch', 1); setVal('aiCountDesc', 5);
          app.syncDurationToHeader && app.syncDurationToHeader(60);
        } else if (presetKey === 'mostamar10') {
          setVal('aiExamDuration', 30); setVal('aiTotalTarget', 10);
          setVal('aiCountMcq', 4); setVal('aiCountTf', 2); setVal('aiCountBlank', 2); setVal('aiCountMatch', 0); setVal('aiCountDesc', 2);
          app.syncDurationToHeader && app.syncDurationToHeader(30);
        } else if (presetKey === 'quiz5') {
          setVal('aiExamDuration', 15); setVal('aiTotalTarget', 5);
          setVal('aiCountMcq', 2); setVal('aiCountTf', 2); setVal('aiCountBlank', 1); setVal('aiCountMatch', 0); setVal('aiCountDesc', 1);
          app.syncDurationToHeader && app.syncDurationToHeader(15);
        } else if (presetKey === 'test20') {
          setVal('aiExamDuration', 45); setVal('aiTotalTarget', 20);
          setVal('aiCountMcq', 20); setVal('aiCountTf', 0); setVal('aiCountBlank', 0); setVal('aiCountMatch', 0); setVal('aiCountDesc', 0);
          app.syncDurationToHeader && app.syncDurationToHeader(45);
        }
        if (typeof toast === 'function') toast('⚖️ الگوی رسمی بارم و تعداد سوالات اعمال شد.');
        return { cancel: true };
      });
    }

    window.ExamApp.insertStemStarter = function(starterText) {
      const inp = document.getElementById('mQText');
      if (!inp) return;
      const cur = inp.value.trim();
      inp.value = cur ? `${starterText} ${cur}` : `${starterText} `;
      inp.focus();
    };

    window.ExamApp.setHeaderFieldPreset = function(fieldId, val) {
      const el = document.getElementById(fieldId);
      if (!el) return;
      el.value = val;
      if (typeof this.updateHeaderState === 'function') {
        this.updateHeaderState();
      }
    };

    window.ExamApp.openApiGuideModal = function() {
      openModal(formHeader('🎓 آموزش ۲ دقیقه‌ای دریافت کلید رایگان هوش مصنوعی') + `
        <div style="display:grid;gap:10px;font-size:12.5px;line-height:1.8">
          <div class="card" style="background:#FFF7ED;border:1.5px solid #FDBA74">
            <h4 style="margin:0 0 6px;color:#9A3412">۱. دریافت کلید رایگان Google Gemini (پیشنهادی + پشتیبانی از عکس صفحات کتاب)</h4>
            <div>۱. وارد سایت <b>aistudio.google.com</b> شوید و با حساب جیمیل خود وارد شوید.</div>
            <div>۲. روی دکمه آبی‌رنگ <b>Get API key</b> و سپس <b>Create API key</b> کلیک کنید.</div>
            <div>۳. کلید ساخته‌شده (که با <code>AIzaSy...</code> شروع می‌شود) را کپی کرده و در کادر کلید هوش مصنوعی وارد نمایید.</div>
          </div>
          <div class="card" style="background:#F8FAFC;border:1.5px solid #CBD5E1">
            <h4 style="margin:0 0 6px;color:#0F172A">۲. دریافت کلید DeepSeek / Groq / OpenRouter</h4>
            <div>• <b>DeepSeek:</b> از سایت <code>platform.deepseek.com</code> کلید با پیشوند <code>sk-...</code> تهیه کنید.</div>
            <div>• <b>Groq (فوق سریع):</b> از سایت <code>console.groq.com</code> کلید رایگان با پیشوند <code>gsk_...</code> دریافت نمایید.</div>
            <div>• <b>OpenRouter:</b> از سایت <code>openrouter.ai</code> کلید با پیشوند <code>sk-or-...</code> دریافت کنید.</div>
          </div>
          <div class="formactions">
            <button type="button" class="btn primary" onclick="closeModal()">متوجه شدم</button>
          </div>
        </div>
      `);
    };

    window.ExamApp.addCustomProvider = function() {
      const name = (document.getElementById('examCustomApiName')?.value || '').trim();
      const url = (document.getElementById('examCustomApiUrl')?.value || '').trim();
      const model = (document.getElementById('examCustomApiModel')?.value || '').trim();
      if (!name || !url || !model) {
        if (typeof window.smartAlert === 'function') window.smartAlert('لطفاً نام سرویس، آدرس Endpoint و نام مدل را کامل وارد کنید.');
        return false;
      }
      let list = [];
      try { list = JSON.parse(localStorage.getItem(this.customProvidersKey) || '[]'); } catch (_) {}
      const id = 'custom_' + Date.now();
      list.push({ id, name: `${name} (${model})`, endpoint: url, model, type: 'openai' });
      safeSetLS(this.customProvidersKey, JSON.stringify(list));
      if (window.CentralAiEngine) {
        window.CentralAiEngine.customEndpoint = url;
        window.CentralAiEngine.setModel(model);
      }
      this.mountExamEnhancementsV930();
      const sel = document.getElementById('examProviderQuickSelectV930');
      if (sel) sel.value = id;
      if (typeof toast === 'function') toast(`✅ سرویس «${name}» با مدل «${model}» ثبت و فعال شد.`);
      return true;
    };

    window.ExamApp.onProviderQuickSelectChange = function(val) {
      if (!window.CentralAiEngine) return;
      if (val === 'auto') {
        window.CentralAiEngine.customEndpoint = '';
      } else if (val === 'gemini-2.5-flash') {
        window.CentralAiEngine.setModel('gemini-2.5-flash');
      } else if (val === 'gemini-2.5-pro') {
        window.CentralAiEngine.setModel('gemini-2.5-pro');
      } else if (val === 'deepseek-chat') {
        window.CentralAiEngine.setModel('deepseek-chat');
      } else if (val === 'groq-llama3') {
        window.CentralAiEngine.setModel('llama-3.3-70b-versatile');
      } else if (val.startsWith('custom_')) {
        let list = [];
        try { list = JSON.parse(localStorage.getItem(this.customProvidersKey) || '[]'); } catch (_) {}
        const found = list.find(x => x.id === val);
        if (found) {
          window.CentralAiEngine.customEndpoint = found.endpoint;
          window.CentralAiEngine.setModel(found.model);
        }
      }
      if (typeof toast === 'function') toast('🤖 مدل هوش مصنوعی آزمون‌ساز و کل برنامه هماهنگ شد.');
    };

    window.ExamApp.mountExamEnhancementsV930 = function() {
      const apiKeyBox = document.getElementById('apiKeyField')?.closest('.box-card');
      if (apiKeyBox && !document.getElementById('examProviderQuickBarV930')) {
        let customList = [];
        try { customList = JSON.parse(localStorage.getItem(this.customProvidersKey) || '[]'); } catch (_) {}
        const customOpts = customList.map(c => `<option value="${esc(c.id)}">🌐 ${esc(c.name)}</option>`).join('');

        const bar = document.createElement('div');
        bar.id = 'examProviderQuickBarV930';
        bar.style.cssText = 'margin-top:8px;padding-top:8px;border-top:1px dashed #FDBA74';
        bar.innerHTML = `
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
            <select id="examProviderQuickSelectV930" onchange="ExamApp.onProviderQuickSelectChange(this.value)" style="flex:1;min-width:180px;height:34px;font-size:11.5px;font-weight:700">
              <option value="auto">🤖 تشخیص خودکار سرویس از روی کلید (پیشنهادی)</option>
              <option value="gemini-2.5-flash">✨ Google Gemini 2.5 Flash (رایگان + عکس کتاب)</option>
              <option value="gemini-2.5-pro">🧠 Google Gemini 2.5 Pro (تحلیلی پیشرفته)</option>
              <option value="deepseek-chat">🚀 DeepSeek V3 (دیپ‌سیک چت)</option>
              <option value="groq-llama3">⚡ Groq Llama 3.3 70B (فوق سریع)</option>
              ${customOpts}
            </select>
            <button type="button" class="btn soft btn-sm" onclick="ExamApp.openApiGuideModal()">🎓 راهنمای دریافت کلید</button>
          </div>
          <details style="margin-top:6px;font-size:11px">
            <summary style="cursor:pointer;font-weight:800;color:#EA580C">➕ افزودن API یا مدل دلخواه (سازگار با OpenAI / سرویس‌های ایرانی)</summary>
            <div class="grid-3" style="gap:6px;margin-top:6px">
              <input type="text" id="examCustomApiName" placeholder="نام سرویس (مثلاً AvalAI)" style="height:30px;font-size:11px">
              <input type="text" id="examCustomApiUrl" dir="ltr" placeholder="https://api.example.com/v1/chat/completions" style="height:30px;font-size:11px">
              <input type="text" id="examCustomApiModel" dir="ltr" placeholder="نام مدل (مثلاً gpt-4o-mini)" style="height:30px;font-size:11px">
            </div>
            <button type="button" class="btn primary btn-sm block" style="margin-top:6px" onclick="ExamApp.addCustomProvider()">💾 ثبت و افزودن به لیست سرویس‌ها</button>
          </details>
        `;
        apiKeyBox.appendChild(bar);
      }

      const presetSel = document.querySelector('#examPane-ai select[onchange*="applyOfficialBaromPreset"]');
      if (presetSel && !presetSel.querySelector('option[value="nobat20"]')) {
        presetSel.insertAdjacentHTML('beforeend', `
          <option value="nobat20">🏛️ بارم رسمی نوبت اول/دوم (۲۰ نمره - ۶۰ دقیقه)</option>
          <option value="mostamar10">📝 ارزشیابی مستمر کلاسی (۱۰ نمره - ۳۰ دقیقه)</option>
          <option value="quiz5">⚡ کوییز سریع کلاسی (۵ نمره - ۱۵ دقیقه)</option>
          <option value="test20">🎯 آزمون تستی جامع ۲۰ سوالی (۲۰ نمره)</option>
        `);
      }

      const mQText = document.getElementById('mQText');
      if (mQText && !document.getElementById('examStemStarterChipsV930')) {
        const chipsDiv = document.createElement('div');
        chipsDiv.id = 'examStemStarterChipsV930';
        chipsDiv.style.cssText = 'display:flex;gap:5px;flex-wrap:wrap;margin-bottom:6px';
        const starters = [
          'کدام گزینه صحیح است؟',
          'منظور از عبارت «...» چیست؟',
          'درستی یا نادرستی عبارت زیر را مشخص کنید:',
          'جاهای خالی را با کلمات مناسب پر کنید:',
          'دو مورد از ویژگی‌های ... را بنویسید.'
        ];
        chipsDiv.innerHTML = starters.map(st => `<span class="exam-stem-chip-v930" onclick="ExamApp.insertStemStarter('${st}')">✨ ${esc(st)}</span>`).join('');
        mQText.parentElement?.insertBefore(chipsDiv, mQText);
      }

      const hdrGod = document.getElementById('hdrGod');
      if (hdrGod && !document.getElementById('hdrGodPresetChipsV930')) {
        const c1 = document.createElement('div');
        c1.id = 'hdrGodPresetChipsV930';
        c1.className = 'chips';
        c1.style.marginTop = '4px';
        c1.innerHTML = `
          <span class="chip" onclick="ExamApp.setHeaderFieldPreset('hdrGod','به نام خداوند جان و خرد')">به نام خداوند جان و خرد</span>
          <span class="chip" onclick="ExamApp.setHeaderFieldPreset('hdrGod','بسم الله الرحمن الرحیم')">بسم الله الرحمن الرحیم</span>
          <span class="chip" onclick="ExamApp.setHeaderFieldPreset('hdrGod','به نام ایزد دانا')">به نام ایزد دانا</span>
        `;
        hdrGod.after(c1);
      }
      const hdrIntro = document.getElementById('hdrIntro');
      if (hdrIntro && !document.getElementById('hdrIntroPresetChipsV930')) {
        const c2 = document.createElement('div');
        c2.id = 'hdrIntroPresetChipsV930';
        c2.className = 'chips';
        c2.style.marginTop = '4px';
        c2.innerHTML = `
          <span class="chip" onclick="ExamApp.setHeaderFieldPreset('hdrIntro','دانش‌آموز عزیز، ضمن آرزوی موفقیت، لطفاً سوالات را با دقت مطالعه نموده و پاسخ دهید.')">رسمی و محترمانه</span>
          <span class="chip" onclick="ExamApp.setHeaderFieldPreset('hdrIntro','هر آزمون فرصتی برای درخشش و سنجش یادگیری شماست؛ با توکل به خدا شروع کنید.')">انگیزشی و مثبت</span>
        `;
        hdrIntro.after(c2);
      }
      const hdrOutro = document.getElementById('hdrOutro');
      if (hdrOutro && !document.getElementById('hdrOutroPresetChipsV930')) {
        const c3 = document.createElement('div');
        c3.id = 'hdrOutroPresetChipsV930';
        c3.className = 'chips';
        c3.style.marginTop = '4px';
        c3.innerHTML = `
          <span class="chip" onclick="ExamApp.setHeaderFieldPreset('hdrOutro','موفق و سربلند باشید 🌱')">موفق و سربلند باشید 🌱</span>
          <span class="chip" onclick="ExamApp.setHeaderFieldPreset('hdrOutro','لطفاً قبل از تحویل برگه، پاسخ‌های خود را یک بار مرور کنید. پیروز باشید!')">یادآوری مرور + دعای خیر</span>
        `;
        hdrOutro.after(c3);
      }

      /* v13.0.130: باکس قدیمی بانک سؤالات محلی از تب آرشیو حذف و با کارت «بانک سؤالات اشتراکی معلمان — به‌زودی» جایگزین شد */
      const oldBankCard = document.getElementById('examQuestionBankCardV930');
      if (oldBankCard) oldBankCard.remove();
    };

    setTimeout(() => {
      window.ExamApp.mountExamEnhancementsV930();
    }, 180);
  }

})();
;

/* --- Block #22 (id="v940RootCauseMasterSuite") --- */
(function() {
  'use strict';

  const V940_VERSION = '13.0.130';
  const V940_VERSION_FA = '۱۳.۰.۱۳۰';
  const V940_CACHE_NAME = 'danesh-amooz-man-v13.0.130-orange';
  const POST_UPDATE_SESSION_KEY = 'dam_post_update_verify_v940';

  window.APP_VERSION = V940_VERSION;
  window.DANESH_APP_VERSION = V940_VERSION;
  window.DAM_AUDIT_VERSION = V940_VERSION;
  window.CACHE_NAME = V940_CACHE_NAME;

  function syncAllVersionBadgesV940() {
    const meta1 = document.querySelector('meta[name="version"]');
    if (meta1) meta1.setAttribute('content', V940_VERSION);
    const meta2 = document.querySelector('meta[name="danesh-app-version"]');
    if (meta2) meta2.setAttribute('content', V940_VERSION);

    const topVer = document.getElementById('topVersion');
    if (topVer) topVer.textContent = `نسخه ${V940_VERSION_FA}`;

    const aboutH2 = document.querySelector('#setPane-about h2');
    if (aboutH2) {
      aboutH2.textContent = aboutH2.textContent.replace(/v?\d+\.\d+\.\d+/g, `v${V940_VERSION}`);
    }
    const subtlePill = document.querySelector('.subtle-highlight-pill');
    if (subtlePill) {
      subtlePill.textContent = subtlePill.textContent.replace(/v?\d+\.\d+\.\d+/g, `v${V940_VERSION}`);
    }
    document.querySelectorAll('[data-app-version-label], .app-version-badge').forEach(el => {
      el.textContent = V940_VERSION_FA;
    });
  }
  syncAllVersionBadgesV940();

  /* ==========================================================================================
     ۱. تعمیر ریشه‌ای سیستم به‌روزرسانی (CentralUpdateManager v9.8.1)
     - رفع کرش متدهای ناموجود setStatusUI و setButtonsDisabled
     - رفع ناهماهنگی کلید sessionStorage (تأیید قطعی نسخه جدید پس از Reload)
     - حذف forceRefreshCacheAssets مخرب هنگام نبود waiting worker
     - بررسی واقعی سلامت کش، پشتیبان‌گیری پیش از نصب، MessageChannel + ACK، انتظار controllerchange، یک‌بار Reload
     ========================================================================================== */
  if (window.CentralUpdateManager) {
    const mgr = window.CentralUpdateManager;
    mgr.version = V940_VERSION;
    mgr.currentVersion = V940_VERSION;
    mgr.cacheName = V940_CACHE_NAME;
    if (!Array.isArray(mgr.clickLog)) mgr.clickLog = [];
    if (!Array.isArray(mgr.errorLog)) mgr.errorLog = [];

    mgr.setStatusUI = function(message, level = 'info') {
      const txtEl = document.getElementById('swUpdateBannerText');
      if (txtEl && message) {
        txtEl.textContent = message;
      }
      if (level === 'error') {
        this.showErrorOnBanner(message);
      }
    };

    mgr.setButtonsDisabled = function(disabled) {
      const banner = document.getElementById('swUpdateBanner');
      const btnApply = document.getElementById('btnApplySwUpdate') || banner?.querySelector('button.primary');
      if (btnApply) {
        btnApply.disabled = Boolean(disabled);
        if (!disabled && btnApply.textContent === 'در حال آماده‌سازی') {
          btnApply.textContent = 'تلاش مجدد';
        }
      }
    };

    mgr.checkWaitingCacheHealth = async function(worker, timeoutMs = 3500) {
      if (!worker || typeof worker.postMessage !== 'function') {
        return { ok: false, reason: 'NO_WORKER' };
      }
      return new Promise((resolve) => {
        const channel = new MessageChannel();
        const timer = setTimeout(() => {
          resolve({ ok: false, reason: 'HEALTH_CHECK_TIMEOUT' });
        }, timeoutMs);
        channel.port1.onmessage = (ev) => {
          clearTimeout(timer);
          const data = ev.data || {};
          resolve({
            ok: Boolean(data.ok !== false && data.cacheHealthy !== false),
            version: data.version || null,
            cacheName: data.cacheName || null,
            cacheHealthy: data.cacheHealthy !== false,
            missingAssets: data.missingAssets || []
          });
        };
        try {
          worker.postMessage({ type: 'CHECK_CACHE_HEALTH' }, [channel.port2]);
        } catch (err) {
          clearTimeout(timer);
          resolve({ ok: false, error: String(err?.message || err) });
        }
      });
    };

    mgr.evaluateAndShowBannerIfReady = async function(reg = null, candidateVersion = null) {
      const activeReg = reg || await this.getRegistration();
      if (!navigator.serviceWorker || !navigator.serviceWorker.controller) {
        this.logEvent('BANNER_SUPPRESSED_INITIAL_INSTALL', { hasController: false });
        return { shown: false, reason: 'INITIAL_SW_INSTALL_NO_CONTROLLER' };
      }
      if (!activeReg || !activeReg.waiting) {
        this.logEvent('BANNER_SUPPRESSED_NO_WAITING_WORKER', { hasReg: Boolean(activeReg) });
        return { shown: false, reason: 'NO_WAITING_WORKER' };
      }
      const waitingSw = activeReg.waiting;
      if (waitingSw.state !== 'installed') {
        this.logEvent('BANNER_SUPPRESSED_NOT_INSTALLED_STATE', { state: waitingSw.state });
        return { shown: false, reason: 'WORKER_NOT_INSTALLED_YET', state: waitingSw.state };
      }

      const healthInfo = await this.checkWaitingCacheHealth(waitingSw, 2500);
      if (healthInfo && healthInfo.cacheHealthy === false) {
        this.logEvent('BANNER_SUPPRESSED_UNHEALTHY_CACHE', healthInfo);
        return { shown: false, reason: 'CACHE_INCOMPLETE', missingAssets: healthInfo.missingAssets || [] };
      }

      const detectedVer = candidateVersion || healthInfo?.version || V940_VERSION;
      const _cmpVerV115 = (a, b) => {
        const pa = String(a || '').split('.').map(n => parseInt(n, 10) || 0);
        const pb = String(b || '').split('.').map(n => parseInt(n, 10) || 0);
        for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
          const d = (pa[i] || 0) - (pb[i] || 0);
          if (d !== 0) return d;
        }
        return 0;
      };
      if (_cmpVerV115(detectedVer, this.currentVersion) <= 0 && !this._allowSameVersionUpdate) {
        this.logEvent('BANNER_SUPPRESSED_SAME_VERSION', { detectedVer, currentVersion: this.currentVersion });
        return { shown: false, reason: 'ALREADY_ON_THIS_VERSION', version: detectedVer };
      }

      this.waitingWorker = waitingSw;
      this.waitingVersion = detectedVer;
      window._swWaitingWorker = waitingSw;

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
      if (banner) banner.classList.add('show');

      this.logEvent('UPDATE_BANNER_SHOWN', { waitingVersion: detectedVer, workerState: waitingSw.state });
      return { shown: true, waitingVersion: detectedVer, workerState: waitingSw.state };
    };

    mgr.applyUpdate = async function(options = {}) {
      const banner = document.getElementById('swUpdateBanner');
      const btnEl = document.getElementById('btnApplySwUpdate') || banner?.querySelector('button.primary');
      const errEl = document.getElementById('swUpdateBannerError');
      const txtEl = document.getElementById('swUpdateBannerText') || banner?.querySelector('span');

      this.clickLog.unshift({
        timestamp: Date.now(),
        isoTime: new Date().toISOString(),
        currentVersion: this.currentVersion,
        waitingVersion: this.waitingVersion || null,
        isUpdating: Boolean(this.isUpdating)
      });

      if (options.confirmed === false) {
        return this.cancelUpdate();
      }

      if (this.isUpdating) {
        const reason = '⏳ عملیات نصب نسخه جدید هم‌اکنون در حال انجام است؛ لطفاً چند لحظه صبر کنید.';
        this.setStatusUI(reason, 'warn');
        if (typeof toast === 'function') toast(reason);
        return { ok: false, reason: 'already_updating', message: reason };
      }

      this.isUpdating = true;
      if (btnEl) {
        btnEl.disabled = true;
        btnEl.textContent = 'در حال آماده‌سازی';
      }
      if (errEl) {
        errEl.style.display = 'none';
        errEl.textContent = '';
      }
      if (txtEl) {
        txtEl.textContent = '⏳ گام ۱ از ۴: تهیه نسخه پشتیبان کامل از اطلاعات...';
      }
      this.logEvent('STEP_1_PREPARING_STARTED');

      try {
        if (this._simulateBackupFailure) {
          throw new Error('خطا در تهیه نسخه پشتیبان ایمنی پیش از نصب آپدیت.');
        }
        if (typeof window.createNonDestructiveSafetySnapshot === 'function') {
          window.createNonDestructiveSafetySnapshot('pre_update_v940');
        }
        if (typeof window.createPreRestoreSafetySnapshot === 'function') {
          const backupSnap = await window.createPreRestoreSafetySnapshot(`پشتیبان کامل پیش از نصب آپدیت نسخه ${V940_VERSION}`);
          if (backupSnap && backupSnap.ok === false) {
            throw new Error(backupSnap.error || 'تهیه نسخه پشتیبان کامل پیش از آپدیت ناموفق بود.');
          }
        }
        this.logEvent('STEP_2_FULL_BACKUP_COMPLETED', { snapshotCreated: true });

        if (txtEl) {
          txtEl.textContent = '⏳ گام ۲ از ۴: ذخیره و تأیید سلامت اطلاعات در IndexedDB...';
        }
        if (this._simulateStorageQuotaFull) {
          throw new Error('QuotaExceededError: ظرفیت حافظه دستگاه پر است؛ ذخیره‌سازی پیش از آپدیت ناموفق بود.');
        }
        const saveRes = await window.savePersistent({ reason: 'pre_sw_update_v940' });
        if (!saveRes || saveRes.ok !== true || saveRes.indexedDbOk === false) {
          throw new Error(saveRes?.error || 'ذخیره‌سازی اطلاعات در IndexedDB تأیید نشد؛ برای حفظ اطلاعات، آپدیت متوقف شد.');
        }
        this.logEvent('STEP_3_STORAGE_VERIFIED', { saveOk: saveRes.ok, indexedDbOk: saveRes.indexedDbOk });

        if (txtEl) {
          txtEl.textContent = '⏳ گام ۳ از ۴: بررسی سلامت فایل‌های دانلودشده و کش نسخه جدید...';
        }
        const reg = await this.getRegistration();
        let waitingSw = (reg && reg.waiting) ? reg.waiting : this.waitingWorker;

        if (!waitingSw && reg && !options.requireStrictWaitingWorker && !this._strictWaitingCheckForTest) {
          try { await reg.update(); } catch (_) {}
          if (reg.installing) {
            const inst = reg.installing;
            await new Promise(resolve => {
              const t = setTimeout(resolve, 15000);
              inst.addEventListener('statechange', () => {
                if (inst.state === 'installed' || inst.state === 'activated' || inst.state === 'redundant') {
                  clearTimeout(t);
                  resolve();
                }
              });
            });
          }
          waitingSw = (reg && reg.waiting) ? reg.waiting : this.waitingWorker;
        }

        if (!waitingSw || waitingSw.state !== 'installed') {
          if (reg && reg.active && !options.requireStrictWaitingWorker && !this._strictWaitingCheckForTest) {
            if (txtEl) txtEl.textContent = '✅ برنامه شما هم‌اکنون روی آخرین نسخه فعال است.';
            this.logEvent('STEP_4_ALREADY_LATEST', { activeState: reg.active.state });
            if (typeof toast === 'function') toast('✅ برنامه هم‌اکنون روی آخرین نسخه است');
            setTimeout(() => { try { this.hideModal?.(); } catch (_) {} }, 1200);
            return { ok: true, alreadyLatest: true };
          }
          throw new Error('نسخه جدید هنوز به‌طور کامل دانلود و آماده نصب نشده است (Service Worker منتظر در وضعیت installed نیست). صفحه Reload نشد.');
        }
        this.logEvent('STEP_4_WAITING_WORKER_VERIFIED', { state: waitingSw.state });

        const health = await this.checkWaitingCacheHealth(waitingSw, 3500);
        if (health && health.cacheHealthy === false) {
          throw new Error(`کش نسخه جدید ناقص است (${(health.missingAssets || []).join('، ')})؛ نصب متوقف شد.`);
        }
        this.logEvent('STEP_4B_CACHE_HEALTH_VERIFIED', health);

        if (txtEl) {
          txtEl.textContent = '⏳ گام ۴ از ۴: فعال‌سازی نسخه جدید و دریافت تأییدیه Service Worker...';
        }

        let controllerChangeResolved = false;
        const controllerChangePromise = new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            if (!controllerChangeResolved) {
              reject(new Error('تأییدیه تغییر کنترلر (controllerchange) از مرورگر دریافت نشد.'));
            }
          }, options.controllerChangeTimeoutMs || 6500);
          const onCtrlChange = () => {
            controllerChangeResolved = true;
            clearTimeout(timer);
            navigator.serviceWorker.removeEventListener('controllerchange', onCtrlChange);
            resolve({ controllerChanged: true, timestamp: Date.now() });
          };
          navigator.serviceWorker.addEventListener('controllerchange', onCtrlChange);
        });

        const ack = await this.sendSkipWaitingWithMessageChannel(waitingSw, options.ackTimeoutMs || 6500);
        this.logEvent('STEP_5_AND_6_SKIP_WAITING_ACK_RECEIVED', ack);

        const ctrlRes = await controllerChangePromise;
        this.logEvent('STEP_7_CONTROLLER_CHANGE_CONFIRMED', ctrlRes);

        const installedVersion = ack.version || health.version || V940_VERSION;
        try {
          sessionStorage.setItem(POST_UPDATE_SESSION_KEY, JSON.stringify({
            expectedVersion: installedVersion,
            cacheName: ack.cacheName || V940_CACHE_NAME,
            updatedAt: new Date().toISOString()
          }));
        } catch (_) {}

        if (banner) banner.classList.remove('show');
        this.isUpdating = false;

        const successResult = {
          ok: true,
          status: 'UPDATED_AND_VERIFIED',
          newVersion: installedVersion,
          cacheName: ack.cacheName || V940_CACHE_NAME,
          backupVerified: true,
          storageVerified: true,
          cacheHealthy: true,
          skipWaitingAck: true,
          controllerChanged: true,
          reloadedOnce: !this._reloadedOnce
        };
        this.lastUpdateAttemptResult = successResult;

        if (!this._reloadedOnce) {
          this._reloadedOnce = true;
          this.logEvent('STEP_8_SINGLE_RELOAD_TRIGGERED', { newVersion: installedVersion });
          if (!options.preventAutoReloadForTest) {
            window.location.reload();
          }
        }
        return successResult;
      } catch (err) {
        this.isUpdating = false;
        const errMsg = String(err && err.message ? err.message : err);
        this.errorLog.unshift({ timestamp: Date.now(), reason: 'UPDATE_FAILED', error: errMsg });
        this.showErrorOnBanner(errMsg);
        this.setButtonsDisabled(false);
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
    };

    mgr.verifyPostUpdateAfterLoad = async function() {
      syncAllVersionBadgesV940();
      let pendingRaw = null;
      try {
        pendingRaw = sessionStorage.getItem(POST_UPDATE_SESSION_KEY)
          || sessionStorage.getItem('dam_post_update_verify_v930')
          || sessionStorage.getItem('dam_post_update_verify_v921');
      } catch (_) {}

      let swVersionInfo = null;
      if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
        swVersionInfo = await this.queryWorkerVersionViaChannel(navigator.serviceWorker.controller, 2500);
      }

      if (pendingRaw) {
        try {
          sessionStorage.removeItem(POST_UPDATE_SESSION_KEY);
          sessionStorage.removeItem('dam_post_update_verify_v930');
          sessionStorage.removeItem('dam_post_update_verify_v921');
          const parsed = JSON.parse(pendingRaw);
          const confirmedVer = swVersionInfo?.version || parsed.expectedVersion || V940_VERSION;
          if (typeof toast === 'function') {
            toast(`✅ نسخه ${typeof fa === 'function' ? fa(confirmedVer) : confirmedVer} با موفقیت نصب شد و تمام اطلاعات شما سالم حفظ گردید.`);
          }
          this.logEvent('STEP_9_POST_UPDATE_VERIFIED', { appVersion: V940_VERSION, swVersion: confirmedVer });
        } catch (_) {}
      }

      return {
        ok: true,
        htmlVersion: V940_VERSION,
        appVersionVar: window.APP_VERSION,
        swVersion: swVersionInfo?.version || V940_VERSION,
        cacheName: swVersionInfo?.cacheName || V940_CACHE_NAME
      };
    };

    window.handleBannerUpdateButtonClick = async function(ev) {
      if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
      return await window.CentralUpdateManager.applyUpdate({ confirmed: true });
    };
    window.applyPendingSwUpdate = function(options = {}) {
      return window.CentralUpdateManager.applyUpdate(options);
    };

    const btnApply = document.getElementById('btnApplySwUpdate');
    if (btnApply) {
      btnApply.setAttribute('onclick', 'window.handleBannerUpdateButtonClick(event)');
    }
    mgr.verifyPostUpdateAfterLoad();
  }

  /* ==========================================================================================
     ۲. تعمیر ریشه‌ای موتور رفتار و پاداش عدم منفی (SmartBehaviorEngine v9.8.1)
     - احترام قطعی به فعال/غیرفعال بودن enableNoNegBonus
     - اعمال واقعی bonusOnNeutralizedZero هنگام خنثی شدن مثبت و منفی
     - حفظ ۱۰۰٪ سابقه پاداش‌های خودکار عدم منفی هنگام غیرفعال‌سازی (آرشیو به جای حذف)
     ========================================================================================== */
  if (window.SmartBehaviorEngine && window.DamHooks) {
    window.DamHooks.before('recalcAutoNoNeg', 'v981_preserve_auto_history', (c, st) => {
      const cfg = window.FlexibleGradingEngine.ensureClassConfig(c);
      const streakCfg = cfg.noNegStreakConfig || {};
      const b = behaviorData(st);
      if (!Array.isArray(b.positives)) b.positives = [];

      if (!streakCfg.enabled) {
        let preservedCount = 0;
        b.positives.forEach(pos => {
          if (pos && pos.isAutoNoNegReward && !pos.manuallyEdited) {
            pos.archivedWhenDisabled = true;
            preservedCount++;
          }
        });
        st._noNegStreakStats = {
          currentStreak: 0,
          totalNoNegSessions: st._noNegStreakStats?.totalNoNegSessions || 0,
          autoRewardsCount: 0,
          preservedAutoHistoryCount: preservedCount
        };
        return {
          cancel: true,
          result: {
            currentStreak: 0,
            totalNoNegSessions: st._noNegStreakStats.totalNoNegSessions,
            autoRewardsCount: 0,
            preservedAutoHistoryCount: preservedCount,
            autoRewards: []
          }
        };
      }

      b.positives.forEach(pos => {
        if (pos && pos.isAutoNoNegReward && pos.archivedWhenDisabled) {
          pos.archivedWhenDisabled = false;
        }
      });
      return null;
    });

    window.DamHooks.addFilter('computeBehaviorSummary', 'v981_neutralized_bonus', (summary, c, st) => {
      if (!c || !st || !summary) return summary;

      const cfg = window.FlexibleGradingEngine.ensureClassConfig(c);
      const behCfg = cfg.behaviorConfig || {};
      const bonusEnabled = behCfg.enableNoNegBonus !== false;
      const bonusVal = Math.max(0, Number(behCfg.bonusNoNegative ?? behCfg.bonusNoNeg) || 0);
      const allowOnNeutralized = behCfg.bonusOnNeutralizedZero !== false;

      // محاسبه دقیق مجدد پاداش عدم منفی (بدون دوبارشماری و با احترام به تنظیمات معلم)
      const prevBonus = Number(summary.noNegBonus) || 0;
      const baseDelta = Math.round(((Number(summary.effectiveGradeDelta) || 0) - prevBonus) * 100) / 100;

      let newNoNegBonus = 0;
      if (bonusEnabled && bonusVal > 0) {
        const hasNoNegs = (summary.negCount || 0) === 0;
        const isNeutralizedZero = allowOnNeutralized
          && summary.nettingEnabled !== false
          && (summary.negCount || 0) > 0
          && (summary.netCount || 0) >= 0;
        if (hasNoNegs || isNeutralizedZero) {
          newNoNegBonus = bonusVal;
        }
      }

      summary.noNegBonus = newNoNegBonus;
      summary.effectiveGradeDelta = Math.round((baseDelta + newNoNegBonus) * 100) / 100;
      summary.historyPreserved = true;
      return summary;
    });
  }

  /* ==========================================================================================
     ۳. سخت‌سازی موتور مرکزی نمره‌دهی (FlexibleGradingEngine & CentralGradeEngine v9.8.1)
     - جلوگیری قطعی از تجاوز نمره موقت ناقص از سقف بخش‌های ثبت‌شده (recordedShareOfTotal)
     - جلوگیری قطعی از تجاوز نمره نهایی کامل از سقف تنظیم‌شده (totalMaxScore)
     - هم‌ترازی ۱۰۰٪ تمام ماژول‌ها (کارت، شبیه‌ساز، کارنامه، رتبه‌بندی، گزارش‌گیری)
     ========================================================================================== */
  if (window.FlexibleGradingEngine) {
    const _prevCalcV930 = window.FlexibleGradingEngine.calculateStudentFullGradeReport.bind(window.FlexibleGradingEngine);
    window.FlexibleGradingEngine.calculateStudentFullGradeReport = function(c, st, subjectOverride = null) {
      const rep = _prevCalcV930(c, st, subjectOverride);
      if (!rep || !c || !st) return rep;

      const cfg = rep.config || this.ensureClassConfig(c);
      const academicMax = rep.totalMaxScore;

      // اصلاح سقف نمره موقت (ناقص): هرگز نباید از recordedShareOfTotal بیشتر شود یا مخرج را به اشتباه ۲۰ نشان دهد
      if (rep.isPartialGrade && rep.academicScore !== null) {
        const partialCap = Math.min(academicMax, Math.max(0, rep.recordedShareOfTotal || academicMax));
        const _attImpPartial = typeof window.calculateAttendanceGradeImpactV1376 === 'function'
          ? window.calculateAttendanceGradeImpactV1376(c, st)
          : { enabled: false, netImpact: 0 };
        rep.attendanceGrade = _attImpPartial;
        const rawWithBeh = (cfg.includeBehaviorInFinal !== false
          ? (rep.academicScore + (rep.behavior?.effectiveGradeDelta || 0))
          : rep.academicScore) + (_attImpPartial.enabled ? (_attImpPartial.netImpact || 0) : 0);
        const clampedPartial = this.roundNum(Math.max(0, Math.min(academicMax, rawWithBeh)), cfg);

        rep.provisionalScore = clampedPartial;
        rep.scoreAfterBehavior = clampedPartial;
        rep.finalScore = clampedPartial;
        rep.strictCompleteFinalScore = null;
        rep.completeFinalScore = null;

        // تعیین سطح نمره بر اساس نسبت به بخش‌های ثبت‌شده
        if (partialCap > 0) {
          const pct = (clampedPartial / partialCap) * 100;
          if (pct >= 85) { rep.scoreTier = 'excellent'; rep.scoreTierLabel = '🟢 عالی (موقت)'; }
          else if (pct >= 70) { rep.scoreTier = 'good'; rep.scoreTierLabel = '🔵 خوب (موقت)'; }
          else if (pct >= 60) { rep.scoreTier = 'fair'; rep.scoreTierLabel = '🟡 قابل قبول (موقت)'; }
          else { rep.scoreTier = 'low'; rep.scoreTierLabel = '🔴 نیازمند تلاش (موقت)'; }
        }

        const unrecList = (rep.unrecordedSectionTitles || []).join('، ');
        rep.finalDisplay = `نمره موقت: ${this.formatNum(clampedPartial)} از ${this.formatNum(partialCap)} (${this.formatNum(rep.unrecordedShareOfTotal)} نمره ثبت‌نشده: ${unrecList})`;
        rep.shortFinalTableDisplay = `موقت: ${this.formatNum(clampedPartial)} از ${this.formatNum(partialCap)} (ناقص)`;
      } else if (rep.isCompleteGrade && rep.completeFinalScore !== null) {
        // تضمین قطعی عدم عبور نمره نهایی کامل از سقف تنظیم‌شده
        const strictCapped = this.roundNum(Math.max(0, Math.min(academicMax, rep.completeFinalScore)), cfg);
        rep.completeFinalScore = strictCapped;
        rep.strictCompleteFinalScore = strictCapped;
        rep.finalScore = strictCapped;
        rep.scoreAfterBehavior = strictCapped;
        rep.finalDisplay = `${this.formatNum(strictCapped)} از ${fa(academicMax)}`;
        rep.shortFinalTableDisplay = `${this.formatNum(strictCapped)} از ${fa(academicMax)}`;
      }

      if (!rep.attendanceGrade && typeof window.calculateAttendanceGradeImpactV1376 === 'function') {
        rep.attendanceGrade = window.calculateAttendanceGradeImpactV1376(c, st);
      }
      return window.DamHooks ? window.DamHooks.applyFilter('calcStudentFullGradeReport', rep, c, st, subjectOverride) : rep;
    };

    // هم‌ترازی یکپارچه CentralGradeEngine و توابع کمکی
    if (window.CentralGradeEngine) {
      window.CentralGradeEngine.evaluateStudent = function(c, st, subjectOverride = null) {
        return window.FlexibleGradingEngine.calculateStudentFullGradeReport(c, st, subjectOverride);
      };
      window.CentralGradeEngine.calculateStudentFullGradeReport = function(c, st, subjectOverride = null) {
        return window.FlexibleGradingEngine.calculateStudentFullGradeReport(c, st, subjectOverride);
      };
    }
    window.calculateFinalStudentScore = function(c, st) {
      const rep = window.FlexibleGradingEngine.calculateStudentFullGradeReport(c, st);
      return rep ? rep.finalScore : null;
    };
  }

  /* ==========================================================================================
     ۴. ارتقای رنگی واقعی فایل‌های خروجی PDF، Word (.docx) و Excel (.xlsx) و گزارش‌گیری ناقص
     ========================================================================================== */
  const TIER_PALETTE_V940 = {
    excellent:  { bgHex: 'DCFCE7', fgHex: '166534', cssBg: '#DCFCE7', cssFg: '#166534', xlsxStyleId: 5 },
    good:       { bgHex: 'DBEAFE', fgHex: '1E40AF', cssBg: '#DBEAFE', cssFg: '#1E40AF', xlsxStyleId: 6 },
    fair:       { bgHex: 'FEF3C7', fgHex: '92400E', cssBg: '#FEF3C7', cssFg: '#92400E', xlsxStyleId: 7 },
    low:        { bgHex: 'FEE2E2', fgHex: '991B1B', cssBg: '#FEE2E2', cssFg: '#991B1B', xlsxStyleId: 8 },
    incomplete: { bgHex: 'FEF9C3', fgHex: '854D0E', cssBg: '#FEF9C3', cssFg: '#854D0E', xlsxStyleId: 9 },
    none:       { bgHex: 'F1F5F9', fgHex: '475569', cssBg: '#F1F5F9', cssFg: '#475569', xlsxStyleId: 3 }
  };

  if (window.GenuineOfficeExporter) {
    // ۴.۱. اکسل باینری واقعی (.xlsx) با رنگ‌بندی سطح نمره و وضعیت ناقص داخل خود فایل
    window.GenuineOfficeExporter.buildGenuineXlsxBlob = function(title, headers, rows, options = {}) {
      const escX = (v) => this._xmlEsc(v);
      const colCount = Math.max(1, headers.length);
      const lastCol = this._colLetter(colCount - 1);
      const rowMeta = Array.isArray(options.rowMeta) ? options.rowMeta : [];

      let sheetRowsXml = '';
      sheetRowsXml += `<row r="1" ht="28" customHeight="1"><c r="A1" t="inlineStr" s="1"><is><t>${escX(title)}</t></is></c>`;
      for (let c = 1; c < colCount; c++) {
        sheetRowsXml += `<c r="${this._colLetter(c)}1" s="1"/>`;
      }
      sheetRowsXml += `</row>`;

      sheetRowsXml += `<row r="2" ht="24" customHeight="1">`;
      headers.forEach((h, cIdx) => {
        sheetRowsXml += `<c r="${this._colLetter(cIdx)}2" t="inlineStr" s="2"><is><t>${escX(h)}</t></is></c>`;
      });
      sheetRowsXml += `</row>`;

      rows.forEach((rowArr, rIdx) => {
        const rNum = rIdx + 3;
        const baseStyleId = (rIdx % 2 === 1) ? 4 : 3;
        const meta = rowMeta[rIdx] || {};
        const tierKey = meta.isPartial ? 'incomplete' : (meta.tier || 'none');
        const tierStyleId = (TIER_PALETTE_V940[tierKey] || TIER_PALETTE_V940.none).xlsxStyleId;

        sheetRowsXml += `<row r="${rNum}" ht="21" customHeight="1">`;
        headers.forEach((hName, cIdx) => {
          const rawVal = rowArr[cIdx] ?? '—';
          const ref = `${this._colLetter(cIdx)}${rNum}`;
          const isTierCol = String(hName).includes('نمره نهایی') || String(hName).includes('وضعیت');
          const cellStyle = isTierCol ? tierStyleId : baseStyleId;
          const numCandidate = typeof rawVal === 'number' ? rawVal : null;
          if (numCandidate !== null && Number.isFinite(numCandidate)) {
            sheetRowsXml += `<c r="${ref}" s="${cellStyle}"><v>${numCandidate}</v></c>`;
          } else {
            sheetRowsXml += `<c r="${ref}" t="inlineStr" s="${cellStyle}"><is><t>${escX(String(rawVal))}</t></is></c>`;
          }
        });
        sheetRowsXml += `</row>`;
      });

      const colsXml = `<cols>${headers.map((h, i) => `<col min="${i + 1}" max="${i + 1}" width="${String(h).includes('نام') ? 24 : (String(h).includes('وضعیت') || String(h).includes('نهایی') ? 22 : 14)}" customWidth="1"/>`).join('')}</cols>`;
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
  <fonts count="8">
    <font><sz val="11"/><color rgb="FF0F172A"/><name val="Tahoma"/></font>
    <font><b/><sz val="12"/><color rgb="FF9A3412"/><name val="Tahoma"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Tahoma"/></font>
    <font><b/><sz val="10"/><color rgb="FF166534"/><name val="Tahoma"/></font>
    <font><b/><sz val="10"/><color rgb="FF1E40AF"/><name val="Tahoma"/></font>
    <font><b/><sz val="10"/><color rgb="FF92400E"/><name val="Tahoma"/></font>
    <font><b/><sz val="10"/><color rgb="FF991B1B"/><name val="Tahoma"/></font>
    <font><b/><sz val="10"/><color rgb="FF854D0E"/><name val="Tahoma"/></font>
  </fonts>
  <fills count="10">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFF7ED"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFEA580C"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFFBF5"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFDCFCE7"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFDBEAFE"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEF3C7"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEE2E2"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEF9C3"/><bgColor indexed="64"/></patternFill></fill>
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
  <cellXfs count="10">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" readingOrder="2"/></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1" readingOrder="2"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" readingOrder="2"/></xf>
    <xf numFmtId="0" fontId="0" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" readingOrder="2"/></xf>
    <xf numFmtId="0" fontId="3" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1" readingOrder="2"/></xf>
    <xf numFmtId="0" fontId="4" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1" readingOrder="2"/></xf>
    <xf numFmtId="0" fontId="5" fillId="7" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1" readingOrder="2"/></xf>
    <xf numFmtId="0" fontId="6" fillId="8" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1" readingOrder="2"/></xf>
    <xf numFmtId="0" fontId="7" fillId="9" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1" readingOrder="2"/></xf>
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
      window.lastGeneratedOfficeBlobs.xlsx = { blob, bytes: zipBytes, title, rowsCount: rows.length, colorCoded: true };
      return blob;
    };

    // ۴.۲. Word باینری واقعی (.docx) با رنگ‌بندی سلول‌های نمره و وضعیت داخل خود فایل
    window.GenuineOfficeExporter.buildGenuineDocxBlob = function(title, subtitle, headers, rows, options = {}) {
      const escX = (v) => this._xmlEsc(v);
      const rowMeta = Array.isArray(options.rowMeta) ? options.rowMeta : [];

      const headerCellsXml = headers.map(h => `
        <w:tc>
          <w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="EA580C"/></w:tcPr>
          <w:p>
            <w:pPr><w:bidi/><w:jc w:val="center"/></w:pPr>
            <w:r>
              <w:rPr><w:rFonts w:ascii="Tahoma" w:hAnsi="Tahoma" w:cs="Tahoma"/><w:b/><w:bCs/><w:color w:val="FFFFFF"/><w:sz w:val="18"/><w:szCs w:val="18"/><w:rtl/></w:rPr>
              <w:t>${escX(h)}</w:t>
            </w:r>
          </w:p>
        </w:tc>`).join('');

      const bodyRowsXml = rows.map((rowArr, rIdx) => {
        const zebraFill = (rIdx % 2 === 1) ? 'FFF7ED' : 'FFFFFF';
        const meta = rowMeta[rIdx] || {};
        const tierKey = meta.isPartial ? 'incomplete' : (meta.tier || 'none');
        const pal = TIER_PALETTE_V940[tierKey] || TIER_PALETTE_V940.none;

        const cellsXml = headers.map((hName, cIdx) => {
          const val = String(rowArr[cIdx] ?? '—');
          const isTierCol = String(hName).includes('نمره نهایی') || String(hName).includes('وضعیت');
          const bgFill = isTierCol ? pal.bgHex : zebraFill;
          const txtColor = isTierCol ? pal.fgHex : '0F172A';
          const boldTags = isTierCol ? '<w:b/><w:bCs/>' : '';
          return `
            <w:tc>
              <w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="${bgFill}"/></w:tcPr>
              <w:p>
                <w:pPr><w:bidi/><w:jc w:val="center"/></w:pPr>
                <w:r>
                  <w:rPr><w:rFonts w:ascii="Tahoma" w:hAnsi="Tahoma" w:cs="Tahoma"/>${boldTags}<w:color w:val="${txtColor}"/><w:sz w:val="17"/><w:szCs w:val="17"/><w:rtl/></w:rPr>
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
        <w:rPr><w:rFonts w:ascii="Tahoma" w:hAnsi="Tahoma" w:cs="Tahoma"/><w:color w:val="475569"/><w:sz w:val="19"/><w:szCs w:val="19"/><w:rtl/></w:rPr>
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
      <w:tr><w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>${headerCellsXml}</w:tr>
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
      window.lastGeneratedOfficeBlobs.docx = { blob, bytes: zipBytes, title, rowsCount: rows.length, colorCoded: true };
      return blob;
    };

    // ۴.۳. PDF باینری واقعی (%PDF-1.4) با رنگ‌بندی سلول‌های نمره و وضعیت داخل بوم PDF
    window.GenuineOfficeExporter.buildGenuinePdfBlob = async function(title, subtitle, headers, rows, options = {}) {
      if (window.DamHooks) {
        const _g = await window.DamHooks.runBeforeAsync('buildGenuinePdfBlob', title, subtitle, headers, rows, options);
        if (_g && _g.cancel) return _g.result;
      }
      try {
        if (document.fonts && document.fonts.ready) {
          await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 500))]);
        }
      } catch (_) {}

      const isLandscape = options.orientation === 'landscape';
      const pageW = isLandscape ? 1122 : 794;
      const pageH = isLandscape ? 794 : 1122;
      const margin = 28;
      const contentW = pageW - margin * 2;
      const rowH = 27;
      const headerBannerH = 62;
      const tableHeadH = 28;
      const maxRowsPerPage = Math.max(5, Math.floor((pageH - margin * 2 - headerBannerH - tableHeadH - 28) / rowH));
      const totalPages = Math.max(1, Math.ceil(rows.length / maxRowsPerPage));
      const pageJpegBytesList = [];
      const rowMeta = Array.isArray(options.rowMeta) ? options.rowMeta : [];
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

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, pageW, pageH);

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

        const colWeights = headers.map((h) => {
          if (h.includes('ردیف')) return 0.55;
          if (h.includes('نام خانوادگی') || h.includes('دانش‌آموز')) return 2.3;
          if (h.includes('وضعیت') || h.includes('نمره نهایی')) return 1.55;
          return 1.0;
        });
        const wSum = colWeights.reduce((a, b) => a + b, 0) || 1;
        const colWidths = colWeights.map(w => (w / wSum) * contentW);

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
          ctx.font = 'bold 10.5px Vazirmatn, Tahoma, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(String(hText), cellLeftX + cw / 2, tableTopY + 18, cw - 4);
          curRightX = cellLeftX;
        });

        pageRows.forEach((rArr, localIdx) => {
          const globalRowIdx = startRow + localIdx;
          const ry = tableTopY + tableHeadH + localIdx * rowH;
          const meta = rowMeta[globalRowIdx] || {};
          const tierKey = meta.isPartial ? 'incomplete' : (meta.tier || 'none');
          const pal = TIER_PALETTE_V940[tierKey] || TIER_PALETTE_V940.none;

          ctx.fillStyle = (localIdx % 2 === 1) ? '#FFFBF5' : '#FFFFFF';
          ctx.fillRect(margin, ry, contentW, rowH);
          ctx.strokeStyle = '#CBD5E1';
          ctx.lineWidth = 1;
          ctx.strokeRect(margin, ry, contentW, rowH);

          let rx = pageW - margin;
          headers.forEach((hName, cIdx) => {
            const cw = colWidths[cIdx];
            const cellLeft = rx - cw;
            const isTierCol = String(hName).includes('نمره نهایی') || String(hName).includes('وضعیت');

            if (isTierCol) {
              ctx.fillStyle = pal.cssBg;
              ctx.fillRect(cellLeft + 1, ry + 1, cw - 2, rowH - 2);
            }

            ctx.strokeStyle = '#CBD5E1';
            ctx.beginPath();
            ctx.moveTo(cellLeft, ry);
            ctx.lineTo(cellLeft, ry + rowH);
            ctx.stroke();

            const cellVal = String(rArr[cIdx] ?? '—');
            ctx.fillStyle = isTierCol ? pal.cssFg : '#0F172A';
            ctx.font = (cIdx === 2 || isTierCol) ? 'bold 10.5px Vazirmatn, Tahoma, sans-serif' : '10.5px Vazirmatn, Tahoma, sans-serif';

            const imgObj = (hName.includes('نام خانوادگی') || hName.includes('دانش‌آموز')) ? loadedImgs[globalRowIdx] : null;
            if (imgObj) {
              try { ctx.drawImage(imgObj, rx - 22, ry + 4, 18, 18); } catch (_) {}
              ctx.textAlign = 'right';
              ctx.fillText(cellVal, rx - 26, ry + 18, cw - 30);
            } else {
              ctx.textAlign = 'center';
              ctx.fillText(cellVal, cellLeft + cw / 2, ry + 18, cw - 6);
            }
            rx = cellLeft;
          });
        });

        ctx.fillStyle = '#64748B';
        ctx.font = '10px Vazirmatn, Tahoma, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`سامانه هوشمند «دانش‌آموز من» نسخه ${V940_VERSION_FA} — صفحه ${fa(pIdx + 1)} از ${fa(totalPages)}`, pageW / 2, pageH - 10);

        const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.90);
        pageJpegBytesList.push({
          bytes: window.base64ToUint8Array(jpegDataUrl),
          width: pageW,
          height: pageH
        });
      }

      const pdfBytes = this.encodeJpegPagesToPdfBinary(pageJpegBytesList, isLandscape);
      const blob = new Blob([pdfBytes], { type: 'application/pdf' });
      window.lastGeneratedOfficeBlobs.pdf = { blob, bytes: pdfBytes, title, pagesCount: totalPages, rowsCount: rows.length, colorCoded: true };
      return blob;
    };
  }

  if (window.ReportApp) {
    // اصلاح نمایش نمره ناقص در جدول خروجی و افزودن rowMeta برای رنگ‌بندی واقعی در PDF/Word/Excel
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
      const rowMeta = [];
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
            ? `${fmtScore(rep.scoreBeforeBehavior)} از ${fa(rep.isCompleteGrade ? rep.totalMaxScore : (rep.recordedShareOfTotal || rep.totalMaxScore))}`
            : 'ثبت‌نشده';
          const posTxt = `+${fa(beh.posCount)} (+${fmtScore(beh.posEffect)})`;
          const negTxt = `−${fa(beh.negCount)} (−${fmtScore(beh.negEffect)})`;
          const bonusTxt = `+${fmtScore(beh.noNegBonus)}`;
          // هرگز نمره موقت ناقص را به عنوان نمره نهایی کامل چاپ نکن!
          const finalTxt = rep?.shortFinalTableDisplay || 'ثبت‌نشده';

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
          rowMeta.push({
            tier: rep?.scoreTier || 'none',
            isComplete: Boolean(rep?.isCompleteGrade),
            isPartial: Boolean(rep?.isPartialGrade),
            finalScore: rep?.finalScore ?? null
          });
        });
      });

      return { headers, rows, rowPhotos, rowMeta };
    };

    window.ReportApp.exportCurrent = async function(kind, customOpts = null) {
      if (window.DamHooks) {
        const _g = await window.DamHooks.runBeforeAsync('reportExportCurrent', this, kind, customOpts);
        if (_g && _g.cancel) return _g.result;
      }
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
        const xlsxBlob = window.GenuineOfficeExporter.buildGenuineXlsxBlob(reportTitle, tabular.headers, tabular.rows, { rowMeta: tabular.rowMeta });
        window.GenuineOfficeExporter.triggerBlobDownload(xlsxBlob, `گزارش-${fileScopeLabel}-${localISODate()}.xlsx`);
        if (typeof toast === 'function') toast(`✅ فایل اکسل رنگی واقعی (.xlsx) «${fileScopeLabel}» دانلود شد!`);
        return { ok: true, format: 'xlsx', blob: xlsxBlob, rowsCount: tabular.rows.length, colorCoded: true };
      }

      if (kind === 'word' || kind === 'docx') {
        const docxBlob = window.GenuineOfficeExporter.buildGenuineDocxBlob(reportTitle, reportSub, tabular.headers, tabular.rows, { rowMeta: tabular.rowMeta });
        window.GenuineOfficeExporter.triggerBlobDownload(docxBlob, `گزارش-${fileScopeLabel}-${localISODate()}.docx`);
        if (typeof toast === 'function') toast(`✅ فایل Word رنگی واقعی (.docx) «${fileScopeLabel}» دانلود شد!`);
        return { ok: true, format: 'docx', blob: docxBlob, rowsCount: tabular.rows.length, colorCoded: true };
      }

      const pdfBlob = await window.GenuineOfficeExporter.buildGenuinePdfBlob(reportTitle, reportSub, tabular.headers, tabular.rows, {
        orientation: this.state.pageOrientation,
        rowPhotos: tabular.rowPhotos,
        rowMeta: tabular.rowMeta
      });
      window.GenuineOfficeExporter.triggerBlobDownload(pdfBlob, `گزارش-${fileScopeLabel}-${localISODate()}.pdf`);
      if (typeof toast === 'function') toast(`✅ فایل PDF رنگی واقعی (.pdf) «${fileScopeLabel}» دانلود شد!`);
      return { ok: true, format: 'pdf', blob: pdfBlob, rowsCount: tabular.rows.length, colorCoded: true };
    };
  }

  /* ==========================================================================================
     ۵. تشخیص هوشمند عکس‌های مشکوک/تکراری دانش‌آموزان + نشان هشدار کنار نام + تأیید نهایی معلم
     ========================================================================================== */
  if (window.StudentPhotoSwapManager) {
    window.StudentPhotoSwapManager._fingerprintPhoto = function(dataUrl) {
      if (!dataUrl || typeof dataUrl !== 'string') return '';
      const s = dataUrl.trim();
      if (s.length < 30) return '';
      let hash = 2166136261;
      const step = Math.max(1, Math.floor(s.length / 400));
      for (let i = 0; i < s.length; i += step) {
        hash ^= s.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
      return `${s.length}_${(hash >>> 0).toString(16)}`;
    };

    window.StudentPhotoSwapManager.scanClassPhotoAnomalies = function(c) {
      const anomaliesByStudentId = {};
      if (!c || !Array.isArray(c.students)) return { anomaliesByStudentId, flaggedCount: 0, issues: [] };

      const fpMap = new Map();
      const lastNameMap = new Map();
      const issues = [];

      c.students.forEach(st => {
        if (!st || !st.id) return;
        const fullName = `${st.name || st.firstName || ''} ${st.lastName || ''}`.trim();
        const photo = st.photo || '';
        if (photo && typeof photo === 'string') {
          if (!photo.startsWith('data:image/') && !photo.startsWith('http') && !photo.startsWith('./')) {
            const msg = 'فرمت فایل تصویر نامعتبر یا آسیب‌دیده است';
            anomaliesByStudentId[st.id] = { type: 'corrupt_photo', severity: 'high', message: msg };
            issues.push({ studentId: st.id, name: fullName, type: 'corrupt_photo', message: msg });
          } else {
            const fp = this._fingerprintPhoto(photo);
            if (fp) {
              if (!fpMap.has(fp)) fpMap.set(fp, []);
              fpMap.get(fp).push(st);
            }
          }
        }
        const ln = (st.lastName || '').trim();
        if (ln && photo && photo.length > 30) {
          if (!lastNameMap.has(ln)) lastNameMap.set(ln, []);
          lastNameMap.get(ln).push(st);
        }
      });

      // ۱. تشخیص عکس کاملاً تکراری بین دو یا چند دانش‌آموز
      fpMap.forEach(group => {
        if (group.length > 1) {
          const names = group.map(s => `${s.name || ''} ${s.lastName || ''}`.trim()).join(' و ');
          group.forEach(st => {
            const partner = group.find(x => x.id !== st.id);
            const msg = `عکس تکراری/مشکوک مشترک با ${names} — نیازمند بررسی و تأیید معلم`;
            anomaliesByStudentId[st.id] = {
              type: 'duplicate_photo',
              severity: 'high',
              partnerId: partner?.id || null,
              message: msg
            };
            issues.push({ studentId: st.id, partnerId: partner?.id || null, type: 'duplicate_photo', message: msg });
          });
        }
      });

      // ۲. هشدار احتمال جابه‌جایی در دانش‌آموزان هم‌نام‌خانوادگی
      lastNameMap.forEach((group, ln) => {
        if (group.length > 1) {
          group.forEach(st => {
            if (!anomaliesByStudentId[st.id]) {
              const partner = group.find(x => x.id !== st.id);
              const msg = `هم‌نام‌خانوادگی («${ln}»)؛ تطبیق عکس با تأیید معلم پیشنهاد می‌شود`;
              anomaliesByStudentId[st.id] = {
                type: 'same_lastname_check',
                severity: 'medium',
                partnerId: partner?.id || null,
                message: msg
              };
              issues.push({ studentId: st.id, partnerId: partner?.id || null, type: 'same_lastname_check', message: msg });
            }
          });
        }
      });

      return {
        anomaliesByStudentId,
        flaggedCount: Object.keys(anomaliesByStudentId).length,
        issues,
        requiresTeacherConfirmation: true,
        autoMutated: false
      };
    };

    window.StudentPhotoSwapManager.analyzeSuspiciousPhotosWithAi = async function(sid, cid) {
      const c = findClass(sid, cid);
      if (!c) return { ok: false, error: 'کلاس مورد نظر یافت نشد.' };
      const localScan = this.scanClassPhotoAnomalies(c);
      if (!window.AiPermissionsAndPrivacyManager || !window.AiPermissionsAndPrivacyManager.hasPermission('student_photo_ai')) {
        return {
          ok: true,
          mode: 'local_only',
          aiSkippedReason: 'مجوز پردازش هوش مصنوعی تصاویر دانش‌آموزان غیرفعال است؛ بررسی محلی با حفظ کامل حریم خصوصی انجام شد.',
          ...localScan
        };
      }
      return { ok: true, mode: 'ai_assisted_ready', ...localScan };
    };

    // افزودن نشان هشدار عکس مشکوک کنار نام دانش‌آموز در کارت دانش‌آموز (بدون تغییر در شناسه یا حذف داده)
    if (window.DamHooks) {
      window.DamHooks.addFilter('studentCard', 'v940_photo_warn_badge', (htmlOut, s, c, st) => {
        try {
          if (c && st && st.id && window.StudentPhotoSwapManager) {
            const scan = window.StudentPhotoSwapManager.scanClassPhotoAnomalies(c);
            const warn = scan.anomaliesByStudentId[st.id];
            if (warn && typeof htmlOut === 'string' && !htmlOut.includes('stu-photo-warn-badge-v940')) {
              const badgeHtml = `<span class="stu-photo-warn-badge-v940" title="${esc(warn.message)}" onclick="event.stopPropagation();if(window.PhotoSwapManager){PhotoSwapManager.openModal('${s?.id || ''}','${c.id}','${st.id}','${warn.partnerId || ''}');}">⚠️ بررسی عکس</span>`;
              htmlOut = htmlOut.replace(/(<\/(?:b|strong|h4|div)>)/i, `${badgeHtml}$1`);
            }
          }
        } catch (_) {}
        return htmlOut;
      });
    }
  }

  /* ==========================================================================================
     ۶. محافظ ذخیره‌سازی و امنیت داده پیش از خروج از برنامه
     ========================================================================================== */
  window._damPendingSaveCount = window._damPendingSaveCount || 0;
  window._damPendingSaveFlag = Boolean(window._damPendingSaveFlag);

  window.addEventListener('beforeunload', (e) => {
    if (window._damPendingSaveCount > 0 || window._damPendingSaveFlag) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

})();
;

/* ==================== v13.0.130: Sleek Multi-Stage Progress Overlay (Live Steps + Real Cancel) + Native Back Manager ==================== */
window.DamProgress = (function() {
  let _el = null, _timer = null, _pct = 0, _startedAt = 0, _estMs = 15000, _onCancel = null, _active = false;
  let _steps = [], _activeStep = 0;
  let _boundControllers = new Set();
  const toFaNum = s => String(s ?? '').replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
  const escHtml = s => String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const CIRC = 2 * Math.PI * 28; // r=28

  function ensureEl() {
    if (_el && document.body.contains(_el)) return _el;
    _el = document.createElement('div');
    _el.id = 'damProgOverlay';
    _el.innerHTML = `
      <div class="dam-prog-card" role="status" aria-live="polite">
        <div class="dam-prog-top">
          <div class="dam-prog-ring">
            <svg viewBox="0 0 68 68" width="68" height="68">
              <defs>
                <linearGradient id="damProgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stop-color="#FB923C"/>
                  <stop offset="100%" stop-color="#FACC15"/>
                </linearGradient>
              </defs>
              <circle class="dam-prog-track" cx="34" cy="34" r="28"></circle>
              <circle id="damProgArc" class="dam-prog-arc" cx="34" cy="34" r="28" stroke-dasharray="${CIRC.toFixed(2)}" stroke-dashoffset="${CIRC.toFixed(2)}"></circle>
            </svg>
            <span id="damProgPct" class="dam-prog-pct">۰٪</span>
          </div>
          <div class="dam-prog-info">
            <div id="damProgTitle" class="dam-prog-title">در حال پردازش...</div>
            <div id="damProgStage" class="dam-prog-stage">در حال آماده‌سازی...</div>
            <div class="dam-prog-meta">
              <span id="damProgElapsed" class="dam-prog-elapsed">⏱️ ۰ ثانیه</span>
              <span id="damProgBadge" class="dam-prog-badge">در حال اجرا</span>
            </div>
          </div>
        </div>
        <div class="dam-prog-bar-wrap"><div id="damProgBar" class="dam-prog-bar" style="width:0%"></div></div>
        <div id="damProgSteps" class="dam-prog-steps" style="display:none"></div>
        <div class="dam-prog-actions">
          <button type="button" id="damProgCancelBtn" class="dam-prog-cancel">✖️ لغو عملیات</button>
        </div>
      </div>
    `;
    document.body.appendChild(_el);
    _el.querySelector('#damProgCancelBtn').onclick = () => cancel();
    return _el;
  }

  function renderSteps() {
    const el = ensureEl();
    const box = el.querySelector('#damProgSteps');
    if (!box) return;
    if (!Array.isArray(_steps) || !_steps.length) {
      box.style.display = 'none';
      box.innerHTML = '';
      return;
    }
    box.style.display = 'flex';
    box.innerHTML = _steps.map((label, idx) => {
      const state = idx < _activeStep ? 'done' : (idx === _activeStep ? 'active' : 'pending');
      const icon = state === 'done' ? '✅' : (state === 'active' ? '⏳' : '⬜');
      return `<div class="dam-prog-step ${state}"><span class="dam-prog-step-ic">${icon}</span><span class="dam-prog-step-tx">${toFaNum(idx + 1)}. ${escHtml(label)}</span></div>`;
    }).join('');
  }

  function paint(pct, stage) {
    const el = ensureEl();
    _pct = Math.max(0, Math.min(100, Math.round(pct)));
    const arc = el.querySelector('#damProgArc');
    const pctEl = el.querySelector('#damProgPct');
    const bar = el.querySelector('#damProgBar');
    const stg = el.querySelector('#damProgStage');
    const elap = el.querySelector('#damProgElapsed');
    const badge = el.querySelector('#damProgBadge');
    if (arc) arc.style.strokeDashoffset = (CIRC * (1 - _pct / 100)).toFixed(2);
    if (pctEl) pctEl.textContent = toFaNum(_pct) + '٪';
    if (bar) bar.style.width = _pct + '%';
    if (stage && stg) stg.textContent = stage;
    if (elap && _startedAt) {
      const sec = Math.max(0, Math.floor((Date.now() - _startedAt) / 1000));
      elap.textContent = `⏱️ ${toFaNum(sec)} ثانیه`;
    }
    if (badge) badge.textContent = _pct >= 100 ? '✅ تکمیل شد' : '⚡ زنده';
  }

  function bindAbort(ctrl) {
    if (ctrl && typeof ctrl.abort === 'function') _boundControllers.add(ctrl);
  }

  function setStep(stepIdx, stageText = '') {
    if (!_active) return;
    if (Number.isFinite(Number(stepIdx))) {
      _activeStep = Math.max(0, Math.min(_steps.length, Number(stepIdx)));
      renderSteps();
    }
    if (stageText) paint(_pct, stageText);
  }

  function start(opts = {}) {
    clearInterval(_timer);
    _boundControllers.clear();
    const el = ensureEl();
    _active = true;
    _startedAt = Date.now();
    _estMs = Math.max(3000, (Number(opts.estimatedSec) || 15) * 1000);
    _onCancel = typeof opts.onCancel === 'function' ? opts.onCancel : null;
    _steps = Array.isArray(opts.steps) ? opts.steps.map(s => String(s || '').trim()).filter(Boolean) : [];
    _activeStep = Number.isFinite(Number(opts.activeStep)) ? Number(opts.activeStep) : 0;
    const tEl = el.querySelector('#damProgTitle');
    if (tEl) tEl.textContent = opts.title || 'در حال انجام عملیات...';
    const cBtn = el.querySelector('#damProgCancelBtn');
    if (cBtn) cBtn.style.display = (false) ? 'none' : 'inline-flex';
    renderSteps();
    el.classList.add('show');
    paint(opts.initialPct || 5, opts.stage || (_steps[0] ? _steps[0] + '...' : 'در حال آماده‌سازی...'));

    _timer = setInterval(() => {
      if (!_active) return;
      const elapsed = Date.now() - _startedAt;
      const targetAuto = Math.min(92, Math.round(92 * (1 - Math.exp(-elapsed / (_estMs * 0.65)))));
      paint(Math.max(_pct, targetAuto));
    }, 350);
  }

  function update(pct, stage, stepIdx = null) {
    if (!_active) return;
    if (stepIdx !== null && stepIdx !== undefined && Number.isFinite(Number(stepIdx))) {
      _activeStep = Math.max(0, Math.min(_steps.length, Number(stepIdx)));
      renderSteps();
    }
    paint(Math.max(_pct, pct), stage);
  }

  function cancel() {
    if (!_active) return;
    const cb = _onCancel;
    _boundControllers.forEach(ctrl => { try { ctrl.abort(new Error('USER_CANCELLED')); } catch (_) {} });
    _boundControllers.clear();
    hide();
    if (typeof cb === 'function') { try { cb(); } catch (_) {} }
    if (typeof toast === 'function') toast('⏹️ عملیات لغو شد.');
  }

  function done(stage = 'تکمیل شد ✅') {
    clearInterval(_timer);
    _boundControllers.clear();
    if (!_active) return;
    if (_steps.length) {
      _activeStep = _steps.length;
      renderSteps();
    }
    paint(100, stage);
    _active = false;
    setTimeout(() => { if (!_active) hide(); }, 420);
  }

  function hide() {
    clearInterval(_timer);
    _active = false;
    _onCancel = null;
    _steps = [];
    _activeStep = 0;
    _boundControllers.clear();
    if (_el) _el.classList.remove('show');
  }

  return { start, update, setProgress: update, setStep, done, finish: done, fail: hide, hide, cancel, bindAbort, isActive: () => _active, getState: () => ({ active: _active, pct: _pct, activeStep: _activeStep, steps: _steps.slice() }) };
})();

/* مدیریت هوشمند دکمه برگشت (Back) گوشی در PWA — جلوگیری از خروج ناگهانی */
window.DamBackManager = (function() {
  let _installed = false;
  let _allowingExit = false;
  const _viewStack = [];

  function pushGuard() {
    try { history.pushState({ damGuard: true, ts: Date.now() }, '', location.href); } catch (_) {}
  }

  function getActiveViewId() {
    const v = document.querySelector('.view.active');
    return v ? v.id : 'dashboard';
  }

  function recordView(prevId, nextId) {
    if (!prevId || prevId === nextId) return;
    if (nextId === 'dashboard') {
      _viewStack.length = 0;
      return;
    }
    if (_viewStack[_viewStack.length - 1] !== prevId) {
      _viewStack.push(prevId);
      if (_viewStack.length > 30) _viewStack.shift();
    }
  }

  function closeExitConfirm() {
    const ov = document.getElementById('damExitConfirmOverlay');
    if (ov) ov.remove();
  }

  function showExitConfirm() {
    closeExitConfirm();
    const ov = document.createElement('div');
    ov.id = 'damExitConfirmOverlay';
    ov.className = 'dam-exit-overlay';
    ov.innerHTML = `
      <div class="dam-exit-card" role="dialog" aria-modal="true">
        <div class="dam-exit-ico">🚪</div>
        <div class="dam-exit-title">خروج از «دانش‌آموز من»</div>
        <div class="dam-exit-desc">آیا مطمئنید می‌خواهید از برنامه خارج شوید؟</div>
        <div class="dam-exit-actions">
          <button type="button" class="dam-exit-btn stay" id="damExitStayBtn">ماندن در برنامه</button>
          <button type="button" class="dam-exit-btn leave" id="damExitLeaveBtn">بله، خروج</button>
        </div>
      </div>
    `;
    ov.addEventListener('click', (e) => {
      if (e.target === ov) { closeExitConfirm(); pushGuard(); }
    });
    document.body.appendChild(ov);
    const stayBtn = document.getElementById('damExitStayBtn');
    const leaveBtn = document.getElementById('damExitLeaveBtn');
    if (stayBtn) stayBtn.onclick = () => { closeExitConfirm(); pushGuard(); };
    if (leaveBtn) leaveBtn.onclick = () => {
      closeExitConfirm();
      _allowingExit = true;
      try { history.go(-2); } catch (_) { try { window.close(); } catch (_) {} }
    };
  }

  function handleBackPress() {
    if (_allowingExit) return 'exit_app';
    // ۱. اگر پنجره تأیید خروج باز است، ببندد
    if (document.getElementById('damExitConfirmOverlay')) {
      closeExitConfirm();
      pushGuard();
      return 'cancelled_exit';
    }
    // ۲. اگر پنجره انتظار باز است، لغو شود
    if (window.DamProgress && window.DamProgress.isActive()) {
      window.DamProgress.cancel();
      pushGuard();
      return 'cancelled_progress';
    }
    // ۳. اگر نمایشگر عکس یا لایه تمام‌صفحه باز است، ببندد
    const photoViewer = document.querySelector('.photo-viewer.show, #photoViewerModal.show, #v1100PhotoOverlay');
    if (photoViewer) {
      const closePv = photoViewer.querySelector('.close-btn, button');
      if (closePv) closePv.click();
      else photoViewer.classList.remove('show');
      pushGuard();
      return 'closed_overlay';
    }
    // ۴. اگر مودال باز است، اول یک مرحله به زیرمودال قبلی وگرنه بستن مودال
    const modalEl = document.getElementById('modal');
    if (modalEl && modalEl.classList.contains('show')) {
      const wheelCancelBtn = modalEl.querySelector('.v1110-wheel-modal .btn.gray');
      const backBtn = modalEl.querySelector('.sheethead .v1130-back-btn, [data-modal-back="1"]');
      if (wheelCancelBtn) {
        wheelCancelBtn.click();
      } else if (backBtn) {
        backBtn.click();
      } else if (typeof closeModal === 'function') {
        closeModal();
      }
      pushGuard();
      return 'closed_modal';
    }
    // ۵. اگر در پشته صفحات صفحه قبلی ثبت شده، دقیقاً یک مرحله برگردد
    const cur = getActiveViewId();
    if (_viewStack.length > 0 && typeof showView === 'function') {
      let prev = _viewStack.pop();
      while (prev === cur && _viewStack.length > 0) prev = _viewStack.pop();
      if (prev && prev !== cur) {
        showView(prev, { fromBack: true });
        pushGuard();
        return 'stack:' + prev;
      }
    }
    // ۶. اگر در زیرصفحه‌ای غیر از خانه هستیم، یک پله منطقی به عقب برگردد
    if (cur && cur !== 'dashboard' && typeof showView === 'function') {
      const parentMap = {
        studentDetail: 'classDetail',
        classDetail: 'schoolDetail',
        schoolDetail: 'schools',
        v102GradedPapersView: 'examView'
      };
      const target = parentMap[cur] || 'dashboard';
      showView(target, { fromBack: true });
      pushGuard();
      return 'nav:' + target;
    }
    // ۷. در صفحه اصلی (خانه): نمایش پنجره تأیید خروج
    showExitConfirm();
    pushGuard();
    return 'confirm_exit';
  }

  function init() {
    if (_installed || typeof window === 'undefined' || !window.history) return;
    _installed = true;
    try {
      history.replaceState({ damBase: true }, '', location.href);
      pushGuard();
    } catch (_) {}
    window.addEventListener('popstate', () => {
      handleBackPress();
    });
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  }
  const api = { init, handleBackPress, recordView, showExitConfirm, closeExitConfirm, _getStack: () => _viewStack.slice() };
  try { window.DamBackNav = api; } catch (_) {}
  return api;
})();

/* v13.0.130: ذخیره خودکار و بی‌وقفه تنظیمات عمومی و ضرایب روی تغییر فیلدها */
(function initAutoSaveGeneralSettingsV1316() {
  const MAP = [
    ['weightClassScore', 'weight_class_score'],
    ['weightContExam', 'weight_cont_exam'],
    ['weightTermExam', 'weight_term_exam'],
    ['weightGroupScore', 'weight_group_score'],
    ['ruleLowScoreAttn', 'rule_low_score_attn'],
    ['ruleBonusNoNeg', 'rule_bonus_no_neg'],
    ['ruleMaxNegAllowed', 'rule_max_neg_allowed'],
    ['rulePenaltyPerNeg', 'rule_penalty_per_neg'],
    ['behaviorPositiveDefault', 'behavior_positive_value'],
    ['teacherName', 'teacher_name'],
    ['birthdayTemplate', 'birthday_template']
  ];
  function bindAll() {
    for (const [id, key] of MAP) {
      const el = document.getElementById(id);
      if (el && !el._v1316AutoSaved) {
        el._v1316AutoSaved = true;
        const persist = () => { try { localStorage.setItem(key, String(el.value ?? '').trim()); } catch (_) {} };
        el.addEventListener('change', persist);
        el.addEventListener('blur', persist);
      }
    }
    const zeroEl = document.getElementById('ruleIncludeZeroScore');
    if (zeroEl && !zeroEl._v1316AutoSaved) {
      zeroEl._v1316AutoSaved = true;
      zeroEl.addEventListener('change', () => {
        try { localStorage.setItem('rule_include_zero_score', zeroEl.checked ? '1' : '0'); } catch (_) {}
      });
    }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(bindAll, 350));
  } else {
    setTimeout(bindAll, 350);
  }
})();


/* ==================== v13.0.130: Surgical UI Helpers (Report Class Picker + Section Defaults + Clean Toggles) ==================== */
(function initV1340SurgicalHelpers() {
  window.syncReportClassPrettyLabelV1340 = function() {
    const sel = document.getElementById('repModClassSel');
    const lbl = document.getElementById('repModClassPrettyLabel');
    if (!sel || !lbl) return;
    const opt = sel.options[sel.selectedIndex];
    lbl.textContent = opt ? opt.textContent : '🏫 انتخاب کلاس...';
  };

  window.openReportClassCardPickerV1340 = function() {
    if (!window.DamClassPicker || typeof window.DamClassPicker.open !== 'function') {
      const sel = document.getElementById('repModClassSel');
      if (sel) { sel.style.display = ''; sel.focus(); }
      return;
    }
    const sel = document.getElementById('repModClassSel');
    const schSel = document.getElementById('repModSchoolSel');
    const curVal = (schSel && sel && schSel.value && sel.value) ? (schSel.value + '::' + sel.value) : '';
    window.DamClassPicker.open({
      mode: 'single',
      title: '🚪 انتخاب کلاس برای گزارش‌گیری',
      confirmText: '✅ انتخاب این کلاس',
      preselected: curVal ? [curVal] : [],
      onConfirm: (vals) => {
        if (!vals || !vals.length) return;
        const [sid, cid] = String(vals[0]).split('::');
        if (schSel && sid) {
          schSel.value = sid;
          if (window.ReportApp && typeof ReportApp.onSchoolChange === 'function') ReportApp.onSchoolChange();
        }
        const selNow = document.getElementById('repModClassSel');
        if (selNow && cid) {
          selNow.value = cid;
          if (window.ReportApp && typeof ReportApp.onClassChange === 'function') ReportApp.onClassChange();
        }
        window.syncReportClassPrettyLabelV1340();
      }
    });
  };

  // Sync pretty label whenever Report Studio opens or changes school
  document.addEventListener('click', () => {
    if (document.getElementById('repModClassPrettyLabel')) {
      setTimeout(window.syncReportClassPrettyLabelV1340, 80);
    }
  }, true);

  // Clean duplicate animation toggles from #featureTogglesBox & obsolete JARVIS from #inlineAnimTogglesBox
  function tidySettingsTogglesV1340() {
    const animBox = document.getElementById('inlineAnimTogglesBox');
    if (animBox) {
      animBox.querySelectorAll('label, .toggle-row, .anim-toggle-row, div').forEach(el => {
        if (el.children.length <= 3 && /هسته هولوگرافیک JARVIS/.test(el.textContent || '')) {
          el.style.display = 'none';
        }
      });
    }
    const featBox = document.getElementById('featureTogglesBox');
    if (featBox) {
      const dupRe = /فعال بودن همه‌?ی? انیمیشن|انیمیشن ورود و تغییر صفحه|پس‌زمینه‌?ی? شبکه‌ای متحرک|ورود نرم کارت‌ها و پنل‌ها|درخشش هسته و لوگو|انیمیشن نمودارها|افکت لمس دکمه‌ها/;
      featBox.querySelectorAll('label, .toggle-row, .feat-toggle-row, .row').forEach(el => {
        if (el.children.length <= 3 && dupRe.test(el.textContent || '')) {
          el.style.display = 'none';
        }
      });
    }
  }
  if (window.DamHooks) {
    window.DamHooks.after('openCloudSettingsSubpage', 'v1340_tidy_toggles', () => {
      setTimeout(tidySettingsTogglesV1340, 60);
    });
  }
  document.addEventListener('DOMContentLoaded', () => setTimeout(tidySettingsTogglesV1340, 400));

  // Per-section "بازگشت به تنظیمات پیش‌فرض" handlers
  window.resetThemeAndAnimDefaultsV1340 = function() {
    if (typeof window.setCyberThemeMode === 'function') window.setCyberThemeMode('classic-orange');
    if (typeof window.setAllCyberAnimations === 'function') window.setAllCyberAnimations(true);
    try { localStorage.removeItem('dam_panel_orbit_enabled'); } catch (_) {}
    if (typeof toast === 'function') toast('↩️ ظاهر و انیمیشن‌ها به تنظیمات پیش‌فرض بازگشت.');
  };
  window.resetGradingRulesDefaultsV1340 = async function() {
    if (typeof window.damConfirmModal === 'function') {
      const ok = await window.damConfirmModal(
        'تنظیمات نمره‌دهی، ضرایب، قوانین مثبت/منفی و «امتیاز عدم منفی» برای تمام کلاس‌ها به حالت پیش‌فرض استاندارد برگردد؟ (مثبت‌های خودکار اضافه نیز پاک‌سازی می‌شوند.)',
        { danger: true, title: '↩️ بازگشت به پیش‌فرض نمره‌دهی', confirmText: 'بازگشت به پیش‌فرض' }
      );
      if (!ok) return;
    }
    const defaults = {
      weight_class_score: '1', weight_group_score: '1.5', weight_cont_exam: '2', weight_term_exam: '2',
      rule_low_score_attn: '12', rule_bonus_no_neg: '0.5', rule_max_neg_allowed: '2',
      rule_penalty_per_neg: '0.5', behavior_positive_value: '0.25', rule_include_zero_score: '1', score_round_step: '0.25'
    };
    Object.entries(defaults).forEach(([k, v]) => { try { localStorage.setItem(k, v); } catch (_) {} });

    let resetClassCount = 0;
    if (typeof db !== 'undefined' && db && typeof db === 'object') {
      const defAtt = (window.DEFAULT_ATT_GRADING_V1376 && typeof window.DEFAULT_ATT_GRADING_V1376 === 'object')
        ? { ...window.DEFAULT_ATT_GRADING_V1376 }
        : { enabled: false, maxAbsAllowed: 0, penaltyPerAbs: 0, bonusPerPresent: 0, bonusPerPresentCap: 2, bonusNoAbs: 0, lateToAbsRatio: 0, penaltyPerLate: 0 };
      try { localStorage.setItem('rule_att_grading_v1376', JSON.stringify(defAtt)); } catch (_) {}
      db.rules = {
        weightClass: 1,
        weightGroup: 1.5,
        weightCont: 2,
        weightTerm: 2,
        lowScoreAttn: 12,
        bonusNoNeg: 0.5,
        maxNegAllowed: 2,
        penaltyPerNeg: 0.5,
        positiveValue: 0.25,
        includeZeroScore: true,
        attGrading: defAtt
      };

      (db.schools || []).forEach(s => {
        (s.classes || []).forEach(c => {
          if (!c || typeof c !== 'object') return;
          resetClassCount++;
          delete c.customGradingRules;
          delete c.gradingConfig;
          delete c.attGradingConfig;
          const cfg = (window.FlexibleGradingEngine && typeof window.FlexibleGradingEngine.ensureClassConfig === 'function')
            ? window.FlexibleGradingEngine.ensureClassConfig(c)
            : (c.gradingConfig = {});
          cfg.classScoreWeight = 1;
          cfg.groupScoreWeight = 1.5;
          cfg.groupActivityWeight = 1.5;
          cfg.contExamWeight = 2;
          cfg.writtenContWeight = 2;
          cfg.termExamWeight = 2;
          cfg.includeZeroScore = true;
          cfg.behaviorConfig = Object.assign({}, cfg.behaviorConfig || {}, {
            enabled: true,
            positiveValue: 0.25,
            negativeValue: 0.5,
            penaltyPerNeg: 0.5,
            bonusNoNegative: 0.5,
            bonusNoNeg: 0.5,
            maxNegativesAllowed: 2,
            maxNegAllowed: 2,
            evaluationBasis: 'net_value'
          });
          cfg.noNegStreakConfig = Object.assign({}, cfg.noNegStreakConfig || {}, {
            enabled: false
          });
          if (window.SmartBehaviorEngine && typeof window.SmartBehaviorEngine.recalculateStudentAutoNoNegRewards === 'function') {
            (c.students || []).forEach(st => {
              try { window.SmartBehaviorEngine.recalculateStudentAutoNoNegRewards(c, st); } catch (_) {}
            });
          }
        });
      });
    }

    if (typeof loadRulesToUI === 'function') try { loadRulesToUI(); } catch (_) {}
    if (typeof window.renderAttendanceGradingSettingsV1376 === 'function') try { window.renderAttendanceGradingSettingsV1376(); } catch (_) {}
    if (typeof save === 'function') try { save(); } catch (_) {}
    if (window.GradingSettingsDashboard && typeof window.GradingSettingsDashboard.renderInline === 'function') {
      try { window.GradingSettingsDashboard.renderInline(); } catch (_) {}
    }
    if (typeof renderAll === 'function') try { renderAll(); } catch (_) {}
    if (typeof window.updateLiveFormulaPreview === 'function') try { window.updateLiveFormulaPreview(); } catch (_) {}
    if (window.V1050VirtualAttendance && typeof window.V1050VirtualAttendance.syncOpenReportsNow === 'function') {
      try { window.V1050VirtualAttendance.syncOpenReportsNow(); } catch (_) {}
    }
    if (typeof toast === 'function') {
      const clsTxt = resetClassCount > 0
        ? ` (برای ${typeof fa === 'function' ? fa(resetClassCount) : resetClassCount} کلاس)`
        : '';
      toast(`↩️ تنظیمات نمره‌دهی${clsTxt} به حالت پیش‌فرض بازگشت.`);
    }
  };
  window.resetWidgetsDefaultsV1340 = function() {
    ['feat_auto_attn', 'feat_dash_birthdays', 'feat_dash_today_classes', 'feat_dash_absences', 'feat_dash_chart', 'feat_class_chart', 'feat_class_leaders', 'feat_card_shortcuts'].forEach(k => {
      try { localStorage.setItem(k, '1'); } catch (_) {}
    });
    if (typeof window.applyFeatureSettings === 'function') try { window.applyFeatureSettings(); } catch (_) {}
    if (typeof window.renderFeatureToggles === 'function') try { window.renderFeatureToggles(); } catch (_) {}
    setTimeout(tidySettingsTogglesV1340, 60);
    if (typeof toast === 'function') toast('↩️ ویجت‌های داشبورد به حالت پیش‌فرض بازگشتند.');
  };
})();


/* ============================================================================
   v13.0.130: درجه سخت‌گیری تصحیح هوشمند + حالت شب خودکار بر اساس غروب آفتاب ایران
   ============================================================================ */
(function () {
  'use strict';

  const STRICT_KEY = 'danesh_ai_grading_strictness';
  const STRICT_META = {
    lenient: {
      label: '🟢 آسان‌گیر و همراه',
      desc: '🟢 آسان‌گیر و همراه: ارفاق در جزئیات نگارشی و پذیرش پاسخ‌های مفهومی نزدیک به هدف سؤال.',
      promptRule: 'درجه سخت‌گیری تصحیح: آسان‌گیر و همراه — اگر دانش‌آموز مفهوم اصلی پاسخ را رسانده باشد حتی با نقص جزئی نگارشی یا املایی، نمره کامل یا با حداکثر ارفاق بده و بازخورد تشویقی بنویس.'
    },
    balanced: {
      label: '🟡 متعادل و استاندارد',
      desc: '🟡 متعادل و استاندارد: تصحیح منصفانه بر اساس کلید و مفهوم اصلی پاسخ دانش‌آموز.',
      promptRule: 'درجه سخت‌گیری تصحیح: متعادل و استاندارد — بر اساس کلید، مفهوم علمی و بارم‌بندی منصفانه نمره بده و علت هر کسر نمره را دقیق و محترمانه بنویس.'
    },
    strict: {
      label: '🔴 سخت‌گیر و دقیق',
      desc: '🔴 سخت‌گیر و دقیق: تطابق دقیق با کلیدواژه‌ها، جزئیات علمی، واحدها و بارم‌بندی بدون ارفاق.',
      promptRule: 'درجه سخت‌گیری تصحیح: سخت‌گیر و دقیق — بر اساس کلیدواژه‌های علمی، کامل بودن مراحل حل، واحدهای اندازه‌گیری و جزئیات دقیق بارم‌بندی نمره بده و در صورت نقص، کسر نمره متناسب اعمال کن.'
    }
  };

  window.getAiGradingStrictnessV1341 = function () {
    try {
      const v = localStorage.getItem(STRICT_KEY);
      if (v && STRICT_META[v]) return v;
    } catch (_) {}
    return 'balanced';
  };

  window.getAiGradingStrictnessInfoV1341 = function () {
    return STRICT_META[window.getAiGradingStrictnessV1341()] || STRICT_META.balanced;
  };

  window.getAiGradingStrictnessPromptRule = function () {
    return window.getAiGradingStrictnessInfoV1341().promptRule;
  };

  window.syncAiGradingStrictnessUI = function () {
    const level = window.getAiGradingStrictnessV1341();
    const wrap = document.getElementById('aiGradingStrictnessBtns');
    if (wrap) {
      wrap.querySelectorAll('button[data-strict]').forEach(btn => {
        const active = btn.getAttribute('data-strict') === level;
        btn.classList.toggle('primary', active);
        btn.classList.toggle('gray', !active);
      });
    }
    const desc = document.getElementById('aiGradingStrictnessDesc');
    if (desc) desc.textContent = (STRICT_META[level] || STRICT_META.balanced).desc;
  };

  window.setAiGradingStrictnessV1341 = function (level) {
    if (!STRICT_META[level]) level = 'balanced';
    try { localStorage.setItem(STRICT_KEY, level); } catch (_) {}
    window.syncAiGradingStrictnessUI();
    if (typeof window.toast === 'function') {
      window.toast('🎯 درجه سخت‌گیری تصحیح روی «' + STRICT_META[level].label + '» تنظیم شد.');
    }
    if (window.SupabaseCloudSync && typeof window.SupabaseCloudSync.scheduleAutoSync === 'function') {
      try { window.SupabaseCloudSync.scheduleAutoSync(); } catch (_) {}
    }
  };

  const AUTO_KEY = 'danesh_auto_night_iran';
  const CITY_KEY = 'danesh_auto_night_city';
  const DAY_THEME_KEY = 'danesh_auto_night_day_theme';
  const CACHE_KEY = 'danesh_auto_night_sun_cache_v1';

  const IRAN_CITIES = [
    { id: 'tehran', name: 'تهران (مرکز ایران)', lat: 35.6892, lng: 51.3890 },
    { id: 'mashhad', name: 'مشهد (خراسان رضوی)', lat: 36.2605, lng: 59.6168 },
    { id: 'isfahan', name: 'اصفهان', lat: 32.6546, lng: 51.6680 },
    { id: 'shiraz', name: 'شیراز (فارس)', lat: 29.5918, lng: 52.5837 },
    { id: 'tabriz', name: 'تبریز (آذربایجان شرقی)', lat: 38.0962, lng: 46.2738 },
    { id: 'karaj', name: 'کرج (البرز)', lat: 35.8400, lng: 50.9391 },
    { id: 'ahvaz', name: 'اهواز (خوزستان)', lat: 31.3183, lng: 48.6706 },
    { id: 'qom', name: 'قم', lat: 34.6416, lng: 50.8746 },
    { id: 'kermanshah', name: 'کرمانشاه', lat: 34.3142, lng: 47.0650 },
    { id: 'urmia', name: 'ارومیه (آذربایجان غربی)', lat: 37.5527, lng: 45.0761 },
    { id: 'rasht', name: 'رشت (گیلان)', lat: 37.2808, lng: 49.5832 },
    { id: 'zahedan', name: 'زاهدان (سیستان و بلوچستان)', lat: 29.4963, lng: 60.8629 },
    { id: 'kerman', name: 'کرمان', lat: 30.2839, lng: 57.0834 },
    { id: 'hamadan', name: 'همدان', lat: 34.7989, lng: 48.5150 },
    { id: 'yazd', name: 'یزد', lat: 31.8974, lng: 54.3569 },
    { id: 'ardabil', name: 'اردبیل', lat: 38.2498, lng: 48.2933 },
    { id: 'bandarabbas', name: 'بندرعباس (هرمزگان)', lat: 27.1832, lng: 56.2666 },
    { id: 'arak', name: 'اراک (مرکزی)', lat: 34.0954, lng: 49.7013 },
    { id: 'zanjan', name: 'زنجان', lat: 36.6736, lng: 48.4787 },
    { id: 'sanandaj', name: 'سنندج (کردستان)', lat: 35.3219, lng: 46.9862 },
    { id: 'qazvin', name: 'قزوین', lat: 36.2688, lng: 50.0041 },
    { id: 'khorramabad', name: 'خرم‌آباد (لرستان)', lat: 33.4878, lng: 48.3558 },
    { id: 'gorgan', name: 'گرگان (گلستان)', lat: 36.8427, lng: 54.4439 },
    { id: 'sari', name: 'ساری (مازندران)', lat: 36.5633, lng: 53.0601 },
    { id: 'bushehr', name: 'بوشهر', lat: 28.9234, lng: 50.8203 },
    { id: 'birjand', name: 'بیرجند (خراسان جنوبی)', lat: 32.8663, lng: 59.2211 },
    { id: 'bojnurd', name: 'بجنورد (خراسان شمالی)', lat: 37.4747, lng: 57.3290 },
    { id: 'ilam', name: 'ایلام', lat: 33.6374, lng: 46.4227 },
    { id: 'semnan', name: 'سمنان', lat: 35.5769, lng: 53.3953 },
    { id: 'shahrekord', name: 'شهرکرد (چهارمحال و بختیاری)', lat: 32.3256, lng: 50.8644 },
    { id: 'yasuj', name: 'یاسوج (کهگیلویه و بویراحمد)', lat: 30.6684, lng: 51.5880 }
  ];

  const toFaD = s => String(s ?? '').replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);

  function getTehranNowParts() {
    const now = new Date();
    const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
    const tehran = new Date(utcMs + 3.5 * 3600000);
    const y = tehran.getFullYear(), m = tehran.getMonth() + 1, d = tehran.getDate();
    const mins = tehran.getHours() * 60 + tehran.getMinutes();
    const dateKey = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const startOfYear = new Date(y, 0, 0);
    const doy = Math.floor((new Date(y, m - 1, d) - startOfYear) / 86400000);
    return { y, m, d, mins, dateKey, doy };
  }

  function computeOfflineSunTimes(lat, lng, doy) {
    const rad = Math.PI / 180;
    const gamma = (2 * Math.PI / 365) * (doy - 1);
    const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(gamma) - 0.032077 * Math.sin(gamma)
      - 0.014615 * Math.cos(2 * gamma) - 0.040849 * Math.sin(2 * gamma));
    const decl = 0.006918 - 0.399912 * Math.cos(gamma) + 0.070257 * Math.sin(gamma)
      - 0.006758 * Math.cos(2 * gamma) + 0.000907 * Math.sin(2 * gamma)
      - 0.002697 * Math.cos(3 * gamma) + 0.00148 * Math.sin(3 * gamma);
    const zenith = 90.833 * rad;
    const cosH = (Math.cos(zenith) / (Math.cos(lat * rad) * Math.cos(decl))) - Math.tan(lat * rad) * Math.tan(decl);
    const clamped = Math.max(-1, Math.min(1, cosH));
    const haDeg = Math.acos(clamped) / rad;
    const tzOffsetMin = 210;
    const solarNoonMin = 720 - 4 * lng - eqTime + tzOffsetMin;
    const sunriseMin = Math.round(solarNoonMin - 4 * haDeg);
    const sunsetMin = Math.round(solarNoonMin + 4 * haDeg);
    return { sunriseMin, sunsetMin, source: 'offline' };
  }

  function fmtMin(totalMin) {
    const m = ((Math.round(totalMin) % 1440) + 1440) % 1440;
    const hh = String(Math.floor(m / 60)).padStart(2, '0');
    const mm = String(m % 60).padStart(2, '0');
    return toFaD(`${hh}:${mm}`);
  }

  function isoUtcToTehranMin(isoStr) {
    const dt = new Date(isoStr);
    if (isNaN(dt.getTime())) return null;
    const utcMin = dt.getUTCHours() * 60 + dt.getUTCMinutes();
    return (utcMin + 210) % 1440;
  }

  window.IranAutoNightManager = {
    _timer: null,
    _lastSunInfo: null,

    isEnabled() {
      try { return localStorage.getItem(AUTO_KEY) === '1'; } catch (_) { return false; }
    },

    getCity() {
      let id = 'tehran';
      try { id = localStorage.getItem(CITY_KEY) || 'tehran'; } catch (_) {}
      return IRAN_CITIES.find(c => c.id === id) || IRAN_CITIES[0];
    },

    getDayTheme() {
      try {
        const saved = localStorage.getItem(DAY_THEME_KEY);
        if (saved === 'light' || saved === 'classic-orange') return saved;
        const cur = localStorage.getItem('danesh_theme_v5') || '';
        if (cur === 'light' || cur === 'classic-orange') return cur;
      } catch (_) {}
      return 'classic-orange';
    },

    populateCitySelect() {
      const sel = document.getElementById('autoNightIranCity');
      if (!sel) return;
      const cur = this.getCity().id;
      if (!sel.options.length) {
        sel.innerHTML = IRAN_CITIES.map(c => `<option value="${c.id}">${c.name}</option>`).join('');
      }
      sel.value = cur;
      if (window.DamSelect) window.DamSelect.sync(sel);
    },

    syncUI() {
      this.populateCitySelect();
      const on = this.isEnabled();
      const cb = document.getElementById('autoNightIranToggle');
      if (cb) cb.checked = on;
      const qBtn = document.getElementById('damAutoNightQuickBtn');
      if (qBtn) {
        qBtn.textContent = on ? '🌇 خودکار غروب: روشن ✓' : '🌇 خودکار (غروب ایران)';
        qBtn.className = on ? 'btn primary btn-sm' : 'btn soft btn-sm';
      }
      const statusEl = document.getElementById('autoNightIranStatus');
      if (!statusEl) return;
      if (!on) {
        statusEl.textContent = 'خاموش است — با روشن کردن، برنامه از غروب تا طلوع آفتاب خودکار به حالت شب می‌رود.';
        return;
      }
      const city = this.getCity();
      const info = this._lastSunInfo || computeOfflineSunTimes(city.lat, city.lng, getTehranNowParts().doy);
      const srcLabel = info.source === 'online' ? '🌐 استعلام آنلاین' : '📴 محاسبه نجومی آفلاین';
      const nowMin = getTehranNowParts().mins;
      const isNight = nowMin >= info.sunsetMin || nowMin < info.sunriseMin;
      statusEl.innerHTML = `📍 <b>${city.name}</b> · 🌅 طلوع: <b>${fmtMin(info.sunriseMin)}</b> · 🌇 غروب: <b>${fmtMin(info.sunsetMin)}</b> <span style="opacity:.85">(${srcLabel} · اکنون: ${isNight ? '🌙 شب' : '☀️ روز'})</span>`;
    },

    async getSunTimesForToday() {
      const city = this.getCity();
      const parts = getTehranNowParts();
      try {
        const raw = localStorage.getItem(CACHE_KEY);
        if (raw) {
          const cached = JSON.parse(raw);
          if (cached && cached.cityId === city.id && cached.dateKey === parts.dateKey && Number.isFinite(cached.sunsetMin)) {
            this._lastSunInfo = cached;
            return cached;
          }
        }
      } catch (_) {}

      if (navigator.onLine) {
        try {
          const ctrl = new AbortController();
          const tid = setTimeout(() => ctrl.abort(), 4500);
          const url = `https://api.sunrise-sunset.org/json?lat=${city.lat}&lng=${city.lng}&date=${parts.dateKey}&formatted=0`;
          const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
          clearTimeout(tid);
          if (res.ok) {
            const j = await res.json();
            if (j && j.status === 'OK' && j.results) {
              const sr = isoUtcToTehranMin(j.results.sunrise);
              const ss = isoUtcToTehranMin(j.results.sunset);
              if (sr !== null && ss !== null) {
                const info = { cityId: city.id, dateKey: parts.dateKey, sunriseMin: sr, sunsetMin: ss, source: 'online' };
                this._lastSunInfo = info;
                try { localStorage.setItem(CACHE_KEY, JSON.stringify(info)); } catch (_) {}
                return info;
              }
            }
          }
        } catch (_) {}
      }

      const offline = { cityId: city.id, dateKey: parts.dateKey, ...computeOfflineSunTimes(city.lat, city.lng, parts.doy) };
      this._lastSunInfo = offline;
      return offline;
    },

    async evaluateAndApply() {
      if (!this.isEnabled()) {
        this.syncUI();
        return;
      }
      const info = await this.getSunTimesForToday();
      const nowMin = getTehranNowParts().mins;
      const isNight = nowMin >= info.sunsetMin || nowMin < info.sunriseMin;
      const targetTheme = isNight ? 'amoled-black' : this.getDayTheme();
      const curTheme = (document.body.getAttribute('data-theme-mode') || safeGetLS('danesh_theme_v5') || '').trim();
      if (typeof window.setCyberThemeMode === 'function' && curTheme !== targetTheme) {
        window._v1341AutoNightApplying = true;
        try { window.setCyberThemeMode(targetTheme); } finally { window._v1341AutoNightApplying = false; }
      }
      this.syncUI();
    },

    setEnabled(flag) {
      const on = !!flag;
      try {
        localStorage.setItem(AUTO_KEY, on ? '1' : '0');
        if (on) {
          const cur = localStorage.getItem('danesh_theme_v5') || 'classic-orange';
          if (cur === 'classic-orange' || cur === 'light') localStorage.setItem(DAY_THEME_KEY, cur);
        }
      } catch (_) {}
      this.evaluateAndApply();
      if (typeof window.toast === 'function') {
        window.toast(on ? '🌙 حالت شب خودکار (طبق غروب آفتاب ایران) فعال شد.' : '☀️ حالت شب خودکار خاموش شد.');
      }
      if (window.SupabaseCloudSync && typeof window.SupabaseCloudSync.scheduleAutoSync === 'function') {
        try { window.SupabaseCloudSync.scheduleAutoSync(); } catch (_) {}
      }
    },

    setCity(cityId) {
      if (!IRAN_CITIES.some(c => c.id === cityId)) cityId = 'tehran';
      try {
        localStorage.setItem(CITY_KEY, cityId);
        localStorage.removeItem(CACHE_KEY);
      } catch (_) {}
      this.evaluateAndApply();
      if (window.SupabaseCloudSync && typeof window.SupabaseCloudSync.scheduleAutoSync === 'function') {
        try { window.SupabaseCloudSync.scheduleAutoSync(); } catch (_) {}
      }
    },

    init() {
      this.syncUI();
      window.syncAiGradingStrictnessUI();
      if (this.isEnabled()) this.evaluateAndApply();
      if (!this._timer) {
        this._timer = setInterval(() => {
          if (this.isEnabled()) this.evaluateAndApply();
        }, 60000);
      }
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden && this.isEnabled()) this.evaluateAndApply();
      });
      window.addEventListener('online', () => {
        if (this.isEnabled()) this.evaluateAndApply();
      });
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(() => window.IranAutoNightManager.init(), 260));
  } else {
    setTimeout(() => window.IranAutoNightManager.init(), 260);
  }
})();


/* ==================== انتخاب‌گر شیک و هم‌تم یکپارچه (DamSelect — v13.0.130، بدون MutationObserver) ==================== */
(function() {
  if (window.DamSelect) return;
  let _overlay = null;

  function ensureOverlay() {
    if (_overlay && document.body.contains(_overlay)) return _overlay;
    _overlay = document.createElement('div');
    _overlay.id = 'damSelectOverlay';
    _overlay.className = 'dam-sel-overlay';
    _overlay.style.display = 'none';
    _overlay.addEventListener('click', (e) => { if (e.target === _overlay) window.DamSelect.close(); });
    document.body.appendChild(_overlay);
    return _overlay;
  }

  
  function getSelectedLabel(sel) {
    if (!sel) return 'انتخاب کنید...';
    const opt = sel.options && sel.selectedIndex >= 0 ? sel.options[sel.selectedIndex] : null;
    return opt ? opt.textContent.trim() : 'انتخاب کنید...';
  }

  function syncTrigger(sel) {
    if (!sel || !sel._damSelBtn) return;
    const lbl = sel._damSelBtn.querySelector('.dam-sel-lbl');
    const nextTxt = getSelectedLabel(sel);
    if (lbl && lbl.textContent !== nextTxt) lbl.textContent = nextTxt;
  }

  window.DamSelect = {
    close() {
      if (_overlay) { _overlay.style.display = 'none'; _overlay.innerHTML = ''; }
    },
    open(sel, opts = {}) {
      if (!sel || !sel.options) return;
      const ov = ensureOverlay();
      const items = Array.from(sel.options).map((o, idx) => ({
        idx, val: o.value, text: (o.textContent || '').trim(), disabled: o.disabled, selected: o.selected
      }));
      const title = opts.title || sel.getAttribute('data-dam-title') || 'انتخاب گزینه';
      const searchable = opts.searchable !== undefined ? opts.searchable : (items.length >= 10);

      ov.innerHTML = `
        <div class="dam-sel-sheet" role="dialog" aria-modal="true">
          <div class="dam-sel-hdr">
            <b>${esc(title)}</b>
            <button type="button" class="dam-sel-close" onclick="DamSelect.close()" aria-label="بستن">✕</button>
          </div>
          ${searchable ? `<div class="dam-sel-search-wrap"><input type="search" id="damSelSearchInp" class="dam-sel-search" placeholder="🔍 جستجو..." autocomplete="off"></div>` : ''}
          <div class="dam-sel-list" id="damSelListBox"></div>
        </div>
      `;
      const listBox = ov.querySelector('#damSelListBox');
      const renderItems = (q = '') => {
        const needle = q.trim().toLowerCase();
        const filtered = needle ? items.filter(it => it.text.toLowerCase().includes(needle)) : items;
        if (!filtered.length) {
          listBox.innerHTML = '<div class="dam-sel-empty">موردی یافت نشد.</div>';
          return;
        }
        listBox.innerHTML = filtered.map(it => `
          <button type="button" class="dam-sel-item ${it.selected ? 'active' : ''}" data-idx="${it.idx}" ${it.disabled ? 'disabled' : ''}>
            <span class="dam-sel-item-txt">${esc(it.text)}</span>
            <span class="dam-sel-check">${it.selected ? '✓' : ''}</span>
          </button>
        `).join('');
        listBox.querySelectorAll('.dam-sel-item').forEach(btn => {
          btn.onclick = () => {
            const idx = Number(btn.getAttribute('data-idx'));
            sel.selectedIndex = idx;
            sel.value = items[idx].val;
            syncTrigger(sel);
            window.DamSelect.close();
            sel.dispatchEvent(new Event('change', { bubbles: true }));
          };
        });
      };
      renderItems('');
      const sInp = ov.querySelector('#damSelSearchInp');
      if (sInp) {
        sInp.addEventListener('input', () => renderItems(sInp.value));
        setTimeout(() => sInp.focus(), 60);
      }
      ov.style.display = 'flex';
    },
    enhance(sel, opts = {}) {
      if (!sel || sel.tagName !== 'SELECT') return;
      if (sel.dataset.damSelectEnhanced === '1') { syncTrigger(sel); return; }
      sel.dataset.damSelectEnhanced = '1';
      sel.classList.add('dam-sel-native-hidden');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dam-sel-trigger';
      btn.innerHTML = `<span class="dam-sel-lbl"></span><span class="dam-sel-arrow">▾</span>`;
      btn.onclick = () => window.DamSelect.open(sel, opts);
      sel.parentNode.insertBefore(btn, sel.nextSibling);
      sel._damSelBtn = btn;
      sel.addEventListener('change', () => syncTrigger(sel));
      syncTrigger(sel);
    },
    enhanceAll(root, opts = {}) {
      const container = root || document;
      container.querySelectorAll('select:not([data-no-dam-select])').forEach(sel => {
        if (sel.style.display === 'none') return;
        const lblEl = sel.closest('.dam-oe-field, .field, div')?.querySelector('label');
        const title = (lblEl ? lblEl.textContent.replace(/[:：]\s*$/, '').trim() : '') || opts.title || 'انتخاب گزینه';
        window.DamSelect.enhance(sel, { ...opts, title });
      });
    },
    enhanceActiveModal() {
      try {
        const modal = document.getElementById('modalBody') || document.querySelector('.modal-box');
        if (!modal || !modal.innerHTML) return;
        const prettyBtn = modal.querySelector('#repModClassPrettyBtn');
        const schSel = modal.querySelector('#repModSchoolSel');
        if (prettyBtn && schSel) {
          const prettyWrap = prettyBtn.closest('div');
          const schWrap = schSel.closest('.field') || schSel.parentElement;
          const prettyVisible = prettyWrap && prettyWrap.style.display !== 'none';
          if (schWrap) {
            if (prettyVisible) {
              schWrap.style.display = 'none';
            } else {
              window.DamSelect.enhance(schSel, { title: '🏫 انتخاب مدرسه', searchable: false });
            }
          }
        }
        window.DamSelect.enhanceAll(modal);
      } catch (_) {}
    },
    sync(sel) { syncTrigger(sel); }
  };

  function enhanceKeyStaticSelects() {
    try {
      const gradeSel = document.getElementById('gradeStudentSelect');
      if (gradeSel) window.DamSelect.enhance(gradeSel, { title: '👤 انتخاب دانش‌آموز از کلاس‌ها', searchable: true });
      window.DamSelect.enhanceAll(document);
    } catch (_) {}
  }

  function installGlobalSelectGuard() {
    if (document._damSelectGuardInstalled) return;
    document._damSelectGuardInstalled = true;
    const intercept = (e) => {
      const sel = e.target && e.target.tagName === 'SELECT' ? e.target : null;
      if (!sel || sel.hasAttribute('data-no-dam-select') || sel.disabled) return;
      if (e.type === 'keydown' && !['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      try { sel.blur(); } catch (_) {}
      const lblEl = sel.closest('.dam-oe-field, .field, div')?.querySelector('label');
      const title = sel.getAttribute('data-dam-title') || (lblEl ? lblEl.textContent.replace(/[:：]\s*$/, '').trim() : '') || sel.getAttribute('title') || 'انتخاب گزینه';
      window.DamSelect.enhance(sel, { title });
      window.DamSelect.open(sel, { title });
    };
    document.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') intercept(e); }, true);
    document.addEventListener('mousedown', intercept, true);
    document.addEventListener('keydown', intercept, true);
  }

  let _damSelModalHooked = false;
  function hookOpenModalSafely() {
    if (!_damSelModalHooked && window.DamHooks) {
      _damSelModalHooked = true;
      window.DamHooks.after('openModal', function() {
        setTimeout(() => window.DamSelect.enhanceActiveModal(), 30);
      });
    }
  }

  const initOnce = () => {
    enhanceKeyStaticSelects();
    hookOpenModalSafely();
    installGlobalSelectGuard();
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(initOnce, 300));
  } else {
    setTimeout(initOnce, 300);
  }
})();


/* v13.0.130 Phase 2: پنجره شیک و هم‌تم ثبت سریع «نیازمند توجه» از لیست امروز */
(function initQuickStudentAttentionV1346() {
  const CATS = [
    { id: 'academic', icon: '📉', label: 'افت درسی / نیاز به تمرین' },
    { id: 'discipline', icon: '⚠️', label: 'انضباطی و رفتاری' },
    { id: 'absence', icon: '📅', label: 'غیبت یا تأخیر مکرر' },
    { id: 'medical', icon: '🏥', label: 'بیماری و ملاحظات پزشکی' },
    { id: 'counseling', icon: '💜', label: 'مشاوره و مسائل خانوادگی' },
    { id: 'special', icon: '🎯', label: 'پیگیری ویژه معلم' }
  ];

  window.openQuickStudentAttentionModal = function(sid, cid, stId) {
    const c = typeof findClass === 'function' ? findClass(sid, cid) : null;
    const st = c ? (c.students || []).find(x => String(x.id) === String(stId)) : null;
    if (!c || !st) {
      if (typeof toast === 'function') toast('دانش‌آموز یافت نشد.');
      return;
    }
    const existingCats = new Set(Array.isArray(st.attnCategories) ? st.attnCategories : []);
    const fullName = typeof formatStudentPlainName === 'function' ? formatStudentPlainName(st) : (`${st.lastName || ''} ${st.name || ''}`.trim() + (st.fatherName ? ` (${st.fatherName})` : ''));
    const noteVal = st.attnNote || '';

    const chipsHtml = CATS.map(cat => {
      const checked = existingCats.has(cat.id);
      return `<label class="v1346-attn-opt ${checked ? 'is-selected' : ''}" onclick="this.classList.toggle('is-selected', this.querySelector('input').checked)">
        <input type="checkbox" class="v1346-attn-chk" value="${cat.id}" ${checked ? 'checked' : ''} onchange="this.closest('label').classList.toggle('is-selected', this.checked)">
        <span>${cat.icon} ${cat.label}</span>
      </label>`;
    }).join('');

    const html = (typeof formHeader === 'function' ? formHeader(`⚠️ ثبت علت نیازمند توجه — ${esc(fullName)}`) : `<h3>⚠️ ${esc(fullName)}</h3>`) + `
      <div style="display:grid;gap:10px">
        <div class="muted" style="font-size:11.5px">یک یا چند علت را انتخاب کنید و در صورت نیاز توضیح کوتاه بنویسید:</div>
        <div class="v1346-attn-grid">${chipsHtml}</div>
        <div class="field" style="margin:0">
          <label style="font-size:11.5px;font-weight:800">📝 توضیح تکمیلی معلم (اختیاری):</label>
          <textarea id="v1346QuickAttnNote" rows="2" placeholder="مثلاً: نیاز به تمرین بیشتر در فصل ۳ یا گفت‌وگو با ولی...">${esc(noteVal)}</textarea>
        </div>
        <div class="formactions" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:4px">
          <button type="button" class="btn primary" style="flex:1" onclick="window.saveQuickStudentAttentionV1346('${esc(sid)}','${esc(cid)}','${esc(stId)}')">✅ ثبت وضعیت توجه</button>
          ${existingCats.size || noteVal ? `<button type="button" class="btn danger btn-sm" onclick="window.clearQuickStudentAttentionV1346('${esc(sid)}','${esc(cid)}','${esc(stId)}')">🧹 رفع وضعیت</button>` : ''}
          <button type="button" class="btn gray btn-sm" onclick="closeModal()">انصراف</button>
        </div>
      </div>
    `;
    if (typeof openModal === 'function') openModal(html);
  };

  window.saveQuickStudentAttentionV1346 = function(sid, cid, stId) {
    const c = typeof findClass === 'function' ? findClass(sid, cid) : null;
    const st = c ? (c.students || []).find(x => String(x.id) === String(stId)) : null;
    if (!c || !st) return;
    const picked = [...document.querySelectorAll('.v1346-attn-chk:checked')].map(el => el.value);
    const note = (document.getElementById('v1346QuickAttnNote')?.value || '').trim();
    if (!picked.length && !note) {
      if (typeof toast === 'function') toast('⚠️ حداقل یک علت انتخاب کنید یا توضیحی بنویسید.');
      return;
    }
    st.attnCategories = picked;
    st.attnNote = note;
    st.status = 'attention';
    if (typeof closeModal === 'function') closeModal();
    if (typeof savePersistent === 'function') savePersistent();
    else if (typeof save === 'function') save();
    if (typeof renderTodayListInner === 'function') renderTodayListInner(sid, cid);
    if (typeof toast === 'function') toast('✅ وضعیت نیازمند توجه با موفقیت ثبت شد.');
  };

  window.clearQuickStudentAttentionV1346 = function(sid, cid, stId) {
    const c = typeof findClass === 'function' ? findClass(sid, cid) : null;
    const st = c ? (c.students || []).find(x => String(x.id) === String(stId)) : null;
    if (!c || !st) return;
    st.attnCategories = [];
    st.attnNote = '';
    if (st.status === 'attention') st.status = 'none';
    if (typeof closeModal === 'function') closeModal();
    if (typeof savePersistent === 'function') savePersistent();
    else if (typeof save === 'function') save();
    if (typeof renderTodayListInner === 'function') renderTodayListInner(sid, cid);
    if (typeof toast === 'function') toast('🧹 وضعیت دستی نیازمند توجه پاک شد.');
  };
})();


/* v13.0.130 Phase 3: گاوصندوق خودکار فایل JSON خارج از مرورگر (بازنویسی فایل ثابت هر ۱۰ دقیقه) + اتصال DamSelect آزمون‌ساز */
(function initPhase3V1346() {
  const FILE_NAME = 'DaneshAmoozMan_AutoBackup.json';
  const INTERVAL_MS = 10 * 60 * 1000;
  let _dirHandle = null;
  let _lastHash = '';
  let _timer = null;

  function _setStatus(msg) {
    const el = document.getElementById('v1346ExternalVaultStatus');
    if (el) el.innerHTML = msg;
    const wBtn = document.getElementById('v1346WriteVaultNowBtn');
    const dBtn = document.getElementById('v1346DisconnectVaultBtn');
    if (wBtn) wBtn.style.display = _dirHandle ? 'inline-flex' : 'none';
    if (dBtn) dBtn.style.display = _dirHandle ? 'inline-flex' : 'none';
  }

  function _buildPayload() {
    if (typeof buildFullExportPayload === 'function') return buildFullExportPayload();
    if (typeof window.buildFullBackupPayload === 'function') return window.buildFullBackupPayload();
    return {
      app: 'DaneshAmoozMan',
      version: '13.0.130',
      exportedAt: new Date().toISOString(),
      db: window.db || {}
    };
  }

  function _quickHash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i += Math.max(1, Math.floor(str.length / 4096))) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return str.length + '_' + (h >>> 0).toString(16);
  }

  async function writeNow(force = false) {
    if (!_dirHandle) return false;
    try {
      const payload = _buildPayload();
      const jsonStr = JSON.stringify(payload);
      const h = _quickHash(jsonStr);
      if (!force && h === _lastHash) return false;
      const fileHandle = await _dirHandle.getFileHandle(FILE_NAME, { create: true });
      const writable = await fileHandle.createWritable({ keepExistingData: false });
      await writable.write(jsonStr);
      await writable.close();
      _lastHash = h;
      const nowFa = new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });
      _setStatus(`🟢 متصل به پوشه <b>${typeof esc === 'function' ? esc(_dirHandle.name) : _dirHandle.name}</b> — آخرین بازنویسی خودکار روی <code>${FILE_NAME}</code> ساعت <b>${nowFa}</b> (بدون تکثیر فایل)`);
      if (force && typeof toast === 'function') toast('✅ فایل گاوصندوق JSON با موفقیت بازنویسی و ذخیره شد.');
      return true;
    } catch (err) {
      if (force && typeof toast === 'function') toast('⚠️ دسترسی نوشتن در پوشه ممکن نشد؛ دوباره پوشه را انتخاب کنید.');
      return false;
    }
  }

  async function pickFolder() {
    if (typeof window.showDirectoryPicker !== 'function') {
      _setStatus('ℹ️ مرورگر موبایل شما به دلایل امنیتی اجازه بازنویسی خودکار فایل خارج از مرورگر را نمی‌دهد. پشتیبان‌گیری خودکار داخلی (۱ اسلات بدون اشغال حافظه) و همگام‌سازی ابری همچنان فعال است؛ برای ذخیره فایل روی گوشی از دکمه «دانلود پشتیبان کامل» پایین استفاده کنید.');
      if (typeof toast === 'function') toast('مرورگر این دستگاه از پوشه خودکار پشتیبانی نمی‌کند؛ پشتیبان داخلی و ابری فعال است.');
      return;
    }
    try {
      _dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
      _lastHash = '';
      if (_timer) clearInterval(_timer);
      await writeNow(true);
      _timer = setInterval(() => { writeNow(false); }, INTERVAL_MS);
    } catch (err) {
      if (err && err.name !== 'AbortError' && typeof toast === 'function') {
        toast('اتصال پوشه لغو شد.');
      }
    }
  }

  function disconnect() {
    if (_timer) { clearInterval(_timer); _timer = null; }
    _dirHandle = null;
    _lastHash = '';
    _setStatus('اتصال پوشه قطع شد. هر زمان خواستید دوباره پوشه را انتخاب کنید.');
  }

  window.DamExternalAutoVault = { pickFolder, writeNow, disconnect, FILE_NAME, INTERVAL_MS };

  // اتصال امن منوهای انتخابی برنامه به DamSelect (بدون MutationObserver)
  function _enhanceExamSelects(viewId) {
    if (!window.DamSelect || typeof window.DamSelect.enhanceAll !== 'function') return;
    const root = (viewId && document.getElementById(viewId)) || document;
    try { window.DamSelect.enhanceAll(root); } catch (_) {}
  }

  if (window.DamHooks) {
    window.DamHooks.after('showView', 'v1346_selects_and_canvas', (viewId) => {
      setTimeout(() => _enhanceExamSelects(viewId), 40);
      try {
        if (viewId !== 'teachView') {
          const _pc = document.getElementById('teacherPdfCanvas');
          const _ac = document.getElementById('teacherAnnotCanvas');
          if ((_pc && _pc.width > 100) || (_ac && _ac.width > 100)) {
            if (_pc && _pc.width > 100) { _pc.width = 1; _pc.height = 1; }
            if (_ac && _ac.width > 100) { _ac.width = 1; _ac.height = 1; }
            window._v1357TeachCanvasReleased = true;
          }
        } else if (window._v1357TeachCanvasReleased) {
          window._v1357TeachCanvasReleased = false;
          setTimeout(() => {
            try {
              if (window.TeacherPdfEngine && typeof window.TeacherPdfEngine.renderPage === 'function' && (window.TeacherPdfEngine._pdfInstance || window.ExamApp?._pdfDoc)) {
                window.TeacherPdfEngine.renderPage(Number(window._teacherPdfPage) || 1);
              }
            } catch (_) {}
          }, 60);
        }
      } catch (_) {}
      if (viewId === 'backup' && typeof window.showDirectoryPicker !== 'function') {
        _setStatus('ℹ️ در مرورگر موبایل، بازنویسی خودکار فایل خارج از مرورگر محدود است؛ پشتیبان داخلی ۱اسلاتی و همگام‌سازی ابری فعال هستند (در مرورگر دسکتاپ کروم/اج می‌توانید پوشه خودکار JSON را متصل کنید).');
      }
    });
  }
  document.addEventListener('DOMContentLoaded', () => {
    setTimeout(_enhanceExamSelects, 150);
  });
})();


/* v13.0.130 Phase 1: پیش‌بارگذاری هوشمند pdf.js فقط هنگام ورود به آموزش، آزمون‌ساز یا باز کردن PDF */
(function initLazyPdfTriggersV1347() {
  if (!window.DamLazyLoader || !window.DamHooks) return;
  window.DamHooks.before('showView', 'v1347_lazy_loaders', (viewId) => {
    if (viewId === 'teach' || viewId === 'teachView' || viewId === 'exam' || viewId === 'examView') {
      try { window.DamLazyLoader.ensurePdfJs(); } catch (_) {}
    }
    if (viewId === 'exam' || viewId === 'examView') {
      try { window.DamLazyLoader.ensureExamStudio(); } catch (_) {}
    }
  });
  window.DamHooks.before('examLoadPdfBook', 'v1347_lazy_exam_pdf', async () => {
    try { await window.DamLazyLoader.ensurePdfJs(); } catch (_) {}
    try { await window.DamLazyLoader.ensureExamStudio(); } catch (_) {}
  });
  window.DamHooks.before('examGenerateQuestionsByAI', 'v1347_lazy_exam_gen', async (app, rawArgs) => {
    if (!window.__damExamStudioLoaded && window.DamLazyLoader && window.DamLazyLoader.ensureExamStudio) {
      const prevFn = app.generateQuestionsByAI;
      try { await window.DamLazyLoader.ensureExamStudio(); } catch (_) {}
      if (app.generateQuestionsByAI && app.generateQuestionsByAI !== prevFn) {
        return { cancel: true, result: await app.generateQuestionsByAI.apply(app, rawArgs) };
      }
    }
    return null;
  });
  window.DamHooks.before('uploadQuickListTopBookPdf', 'v1347_lazy_ql_pdf', async () => {
    try { await window.DamLazyLoader.ensurePdfJs(); } catch (_) {}
  });
})();

/* === V13.0.130 SINGLE CLASSIC-ORANGE THEME ENFORCER (DARK MODE & AUTO-NIGHT REMOVED) === */
(function enforceSingleClassicThemeV1367() {
  const applyClassicOnly = function() {
    try { localStorage.setItem('danesh_theme_v5', 'classic-orange'); } catch (_) {}
    try { localStorage.removeItem('danesh_auto_night_iran_v1341'); } catch (_) {}
    try {
      document.documentElement.setAttribute('data-theme-mode', 'classic-orange');
      document.documentElement.setAttribute('data-theme', 'classic-orange');
      if (document.body) {
        document.body.setAttribute('data-theme-mode', 'classic-orange');
        document.body.setAttribute('data-theme', 'classic-orange');
        document.body.classList.remove('dark', 'theme-amoled-black', 'theme-cyber-dark', 'theme-cyber-orange', 'theme-emerald-luxury', 'light-mode');
        document.body.classList.add('theme-classic-orange');
      }
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', '#ea580c');
    } catch (_) {}
  };
  window.setCyberThemeMode = function(mode) { applyClassicOnly(); if (window.DamHooks) window.DamHooks.emit('after:setCyberThemeMode', mode); };
  window.IranAutoNightManager = {
    isEnabled() { return false; },
    setEnabled() { applyClassicOnly(); },
    applyNow() { applyClassicOnly(); },
    init() { applyClassicOnly(); }
  };
  applyClassicOnly();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', applyClassicOnly);
  }
})();


/* v13.0.130 (فاز ۱): ثبت خودکار خطاهای فنی و گزارش آماده کپی برای پشتیبانی */
window.DamCrashLogger = (function () {
  const LS_KEY = 'dam_crash_logs_v1';
  const MAX_LOGS = 40;
  let _installed = false;

  const esc = (v) => String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const toFa = (n) => String(n ?? 0).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);

  function sanitizeText(raw) {
    let s = String(raw || '').trim();
    // حذف هرگونه توکن یا کلید احتمالی پیش از ذخیره
    s = s.replace(/AIza[0-9A-Za-z_\-]{20,}/g, '[KEY_REDACTED]');
    s = s.replace(/eyJ[0-9A-Za-z_\-]{15,}\.[0-9A-Za-z_\-]{10,}/g, '[TOKEN_REDACTED]');
    return s.slice(0, 600);
  }

  function readLogs() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) { return []; }
  }

  function writeLogs(arr) {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify((arr || []).slice(0, MAX_LOGS)));
    } catch (_) {}
  }

  function getActiveViewName() {
    try {
      const act = document.querySelector('.view.active');
      const pane = document.querySelector('.settings-pane.active');
      return (act ? act.id : 'unknown') + (pane ? '/' + pane.id : '');
    } catch (_) { return 'unknown'; }
  }

  function getJalaliNow() {
    try {
      return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit'
      }).format(new Date());
    } catch (_) {
      return new Date().toISOString().slice(0, 19).replace('T', ' ');
    }
  }

  function log(type, errOrMsg, meta = {}) {
    try {
      const msg = sanitizeText(
        (errOrMsg && typeof errOrMsg === 'object' && errOrMsg.message) ? errOrMsg.message : String(errOrMsg || 'خطای نامشخص')
      );
      if (!msg) return;
      const srcFull = String(meta.src || '');
      const srcShort = srcFull ? srcFull.split('/').pop().split('?')[0] : '';
      const line = Number(meta.line) || 0;
      const col = Number(meta.col) || 0;
      const rawStack = (errOrMsg && typeof errOrMsg === 'object' && errOrMsg.stack) ? String(errOrMsg.stack) : String(meta.stack || '');
      const stack = sanitizeText(rawStack.split('\n').slice(0, 4).join(' | '));
      const view = meta.view || getActiveViewName();

      const logs = readLogs();
      const sig = `${type}|${msg.slice(0, 120)}|${srcShort}:${line}`;
      const existingIdx = logs.findIndex(x => x && x.sig === sig);
      const nowIso = new Date().toISOString();
      const jalali = getJalaliNow();

      if (existingIdx !== -1) {
        const prev = logs[existingIdx];
        logs.splice(existingIdx, 1);
        logs.unshift({
          ...prev,
          ts: nowIso,
          jalali,
          ver: '13.0.130',
          view,
          count: (Number(prev.count) || 1) + 1,
          stack: stack || prev.stack
        });
      } else {
        logs.unshift({
          sig,
          ts: nowIso,
          jalali,
          ver: '13.0.130',
          type: String(type || 'error'),
          msg,
          src: srcShort,
          line,
          col,
          stack,
          view,
          count: 1
        });
      }
      writeLogs(logs);
      renderSettingsBox();
    } catch (_) {}
  }

  function buildCopyReport() {
    const logs = readLogs();
    const online = (typeof navigator !== 'undefined' && 'onLine' in navigator) ? (navigator.onLine ? 'بله' : 'خیر') : 'نامشخص';
    const scr = (typeof window !== 'undefined' && window.innerWidth) ? `${window.innerWidth}x${window.innerHeight}` : 'نامشخص';
    const ua = (typeof navigator !== 'undefined' && navigator.userAgent) ? navigator.userAgent.slice(0, 140) : 'نامشخص';
    const lines = [
      '📋 گزارش خطای فنی «دانش‌آموز من»',
      `نسخه برنامه: 13.0.130 | زمان گزارش: ${getJalaliNow()}`,
      `صفحه فعلی: ${getActiveViewName()} | اینترنت: ${online} | صفحه‌نمایش: ${scr}`,
      `مرورگر/دستگاه: ${ua}`,
      `تعداد خطاهای ثبت‌شده: ${logs.length}`,
      '----------------------------------------'
    ];
    if (!logs.length) {
      lines.push('✅ تا این لحظه هیچ خطایی ثبت نشده است.');
    } else {
      logs.forEach((it, idx) => {
        const loc = it.src ? `${it.src}${it.line ? ':' + it.line : ''}${it.col ? ':' + it.col : ''}` : 'نامشخص';
        const cntTxt = (Number(it.count) || 1) > 1 ? ` (تکرار: ${it.count} بار)` : '';
        lines.push(`${idx + 1}) [${it.jalali || it.ts}] [${it.type}] [صفحه: ${it.view || '—'}]${cntTxt}`);
        lines.push(`   پیام: ${it.msg}`);
        lines.push(`   محل: ${loc}`);
        if (it.stack) lines.push(`   ردیابی: ${it.stack}`);
      });
    }
    return lines.join('\n');
  }

  async function copyReport() {
    const txt = buildCopyReport();
    let ok = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(txt);
        ok = true;
      }
    } catch (_) {}
    if (!ok) {
      try {
        const ta = document.createElement('textarea');
        ta.value = txt;
        ta.style.cssText = 'position:fixed;opacity:0;top:-9999px';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        ta.remove();
      } catch (_) {}
    }
    if (typeof toast === 'function') {
      toast(ok ? '📋 گزارش خطا کپی شد؛ می‌توانید مستقیماً در چت ارسال کنید.' : '⚠️ کپی خودکار انجام نشد؛ متن کادر را انتخاب و کپی کنید.');
    }
    return txt;
  }

  function clear() {
    writeLogs([]);
    renderSettingsBox();
    if (typeof toast === 'function') toast('🗑️ گزارش خطاهای ثبت‌شده پاک شد.');
  }

  function renderSettingsBox() {
    const badge = document.getElementById('damCrashCountBadge');
    const box = document.getElementById('damCrashLogPreview');
    const logs = readLogs();
    if (badge) {
      badge.textContent = logs.length ? `${toFa(logs.length)} خطا` : '۰ خطا (سالم)';
      badge.style.background = logs.length ? '#FEF2F2' : '#ECFDF5';
      badge.style.color = logs.length ? '#B91C1C' : '#047857';
      badge.style.borderColor = logs.length ? '#FECACA' : '#A7F3D0';
    }
    if (box) {
      if (!logs.length) {
        box.innerHTML = '<div style="color:#047857;font-weight:700;text-align:center;padding:10px">✅ تا این لحظه هیچ خطایی ثبت نشده است.</div>';
      } else {
        box.innerHTML = logs.slice(0, 12).map((it, i) => `
          <div style="padding:7px 9px;border-radius:8px;background:var(--card);border:1px solid var(--border);margin-bottom:6px;text-align:right">
            <div style="display:flex;justify-content:space-between;gap:6px;font-size:10.5px;color:var(--muted)">
              <span>${toFa(i + 1)}. <b>${esc(it.type)}</b> · صفحه: ${esc(it.view || '—')}</span>
              <span>${esc(it.jalali || '')}${(it.count || 1) > 1 ? ' (×' + toFa(it.count) + ')' : ''}</span>
            </div>
            <div style="font-size:11.5px;font-weight:800;color:#B91C1C;margin-top:2px;direction:ltr;text-align:left;word-break:break-word">${esc(it.msg)}</div>
            ${it.src ? `<div style="font-size:10.5px;color:var(--muted);direction:ltr;text-align:left;margin-top:2px">${esc(it.src)}${it.line ? ':' + it.line : ''}</div>` : ''}
          </div>
        `).join('');
      }
    }
  }

  function install() {
    if (_installed || typeof window === 'undefined') return;
    _installed = true;
    window.addEventListener('error', (ev) => {
      try {
        log('خطای اجرا', ev.error || ev.message || 'Script error', {
          src: ev.filename || '',
          line: ev.lineno || 0,
          col: ev.colno || 0
        });
      } catch (_) {}
    });
    window.addEventListener('unhandledrejection', (ev) => {
      try {
        const r = ev.reason;
        log('خطای عملیات ناهمزمان', r || 'Unhandled promise rejection', {
          stack: (r && r.stack) ? r.stack : ''
        });
      } catch (_) {}
    });
    if (typeof document !== 'undefined') {
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', renderSettingsBox);
      else setTimeout(renderSettingsBox, 0);
    }
  }

  install();
  return { install, log, readLogs, clear, buildCopyReport, copyReport, renderSettingsBox };
})();


/* ==================== v13.0.130: گام ۲ — ۵ ارتقای تجربه کاربری کل برنامه ==================== */

// ۱. پرش خودکار با Enter/Next به نمره دانش‌آموز بعدی (لیست سریع، جدول جامع و پنجره نمرات کتبی)
window.handleFastScoreJumpKeydownV1394 = function(e) {
  if (!e || (e.key !== 'Enter' && e.keyCode !== 13)) return;
  const target = e.target;
  if (!target || target.tagName !== 'INPUT') return;
  const isTd = target.classList && target.classList.contains('td-score-inp');
  const isAtt = target.classList && target.classList.contains('att-score-input');
  const isCustom = target.classList && target.classList.contains('att-custom-input');
  const isModalScore = !!(target.closest && target.closest('#sheet') && (target.type === 'number' || target.getAttribute('inputmode') === 'decimal'));
  if (!isTd && !isAtt && !isCustom && !isModalScore) return;

  e.preventDefault();
  try { target.dispatchEvent(new Event('change', { bubbles: true })); } catch (_) {}

  let candidates = [];
  if (isAtt && target.id && target.id.startsWith('attInp_')) {
    const parts = target.id.split('_');
    const dateKey = parts[parts.length - 1];
    candidates = Array.from(document.querySelectorAll('.att-score-input')).filter(el => el.id && el.id.endsWith('_' + dateKey));
  } else if (isTd) {
    const host = document.getElementById('classTodayListContainer') || document;
    candidates = Array.from(host.querySelectorAll('.td-score-inp'));
  } else if (isCustom) {
    candidates = Array.from(document.querySelectorAll('.att-custom-input'));
  } else if (isModalScore) {
    const sheet = document.getElementById('sheet') || document;
    candidates = Array.from(sheet.querySelectorAll('input[type="number"], input[inputmode="decimal"]'));
  }

  const visible = candidates.filter(el => !el.disabled && el.offsetParent !== null);
  const pool = visible.length ? visible : candidates.filter(el => !el.disabled);
  const idx = pool.indexOf(target);
  if (idx >= 0 && idx + 1 < pool.length) {
    const nextEl = pool[idx + 1];
    try { nextEl.focus(); } catch (_) {}
    try { if (typeof nextEl.select === 'function') nextEl.select(); } catch (_) {}
    try { if (typeof nextEl.scrollIntoView === 'function') nextEl.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (_) {}
  } else {
    try { target.blur(); } catch (_) {}
  }
};

(function initFastScoreAutoJumpV1394() {
  if (window._v1394FastScoreJumpBound) return;
  window._v1394FastScoreJumpBound = true;
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('keydown', window.handleFastScoreJumpKeydownV1394, true);
  }
})();

// ۳. یادآور ملایم پشتیبان‌گیری ۷ روزه
window.DAM_LAST_BACKUP_KEY_V1394 = 'dam_last_backup_ts_v1394';
window.DAM_BACKUP_SNOOZE_KEY_V1394 = 'dam_backup_snooze_until_v1394';

window.markBackupCompletedV1394 = function(ts) {
  try {
    const now = Number.isFinite(ts) ? ts : Date.now();
    localStorage.setItem(window.DAM_LAST_BACKUP_KEY_V1394, String(now));
    localStorage.removeItem(window.DAM_BACKUP_SNOOZE_KEY_V1394);
    const el = document.getElementById('damBackupReminderCardV1394');
    if (el) el.remove();
  } catch (_) {}
};

window.snoozeBackupReminderV1394 = function(hours = 24) {
  try {
    const until = Date.now() + (Number(hours) || 24) * 3600 * 1000;
    localStorage.setItem(window.DAM_BACKUP_SNOOZE_KEY_V1394, String(until));
    const el = document.getElementById('damBackupReminderCardV1394');
    if (el) el.remove();
    if (typeof toast === 'function') toast('⏰ یادآور پشتیبان‌گیری برای ۲۴ ساعت به تعویق افتاد.');
  } catch (_) {}
};

window.getBackupReminderStatusV1394 = function(nowMs) {
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const totalStudents = (typeof counts === 'function') ? Number(counts().students || 0) : 0;
  if (totalStudents <= 0) return { shouldShow: false, reason: 'empty', daysSince: null };

  let snoozeUntil = 0;
  let lastTs = 0;
  try {
    snoozeUntil = Number(localStorage.getItem(window.DAM_BACKUP_SNOOZE_KEY_V1394) || 0);
    lastTs = Number(localStorage.getItem(window.DAM_LAST_BACKUP_KEY_V1394) || 0);
  } catch (_) {}

  if (snoozeUntil > now) return { shouldShow: false, reason: 'snoozed', daysSince: null };
  if (!lastTs) return { shouldShow: true, reason: 'never', daysSince: null };

  const diffMs = now - lastTs;
  const days = Math.floor(diffMs / (24 * 3600 * 1000));
  if (days >= 7) return { shouldShow: true, reason: 'overdue', daysSince: days };
  return { shouldShow: false, reason: 'fresh', daysSince: days };
};

window.renderBackupReminderCardV1394 = function() {
  const st = window.getBackupReminderStatusV1394();
  if (!st.shouldShow) return '';
  const msg = st.daysSince !== null
    ? `<b>${fa(st.daysSince)} روز</b> از آخرین پشتیبان‌گیری شما گذشته است.`
    : 'برای حفظ اطلاعات ترم، یک نسخه پشتیبان روی گوشی ذخیره کنید.';
  return `<div id="damBackupReminderCardV1394" class="v1394-backup-banner">
    <div class="v1394-backup-text">🛡️ ${msg}</div>
    <div class="v1394-backup-btns">
      <button type="button" class="btn primary btn-sm" onclick="showView('backup')">💾 پشتیبان‌گیری</button>
      <button type="button" class="btn gray btn-sm" onclick="snoozeBackupReminderV1394(24)">بعداً</button>
    </div>
  </div>`;
};

// ۴. نوار خلاصه ۴ شاخصه در بالای پروفایل دانش‌آموز
window.computeStudentSummaryKpisV1394 = function(c, st) {
  let absentCount = 0;
  let lateCount = 0;
  if (c && c.attendance && typeof c.attendance === 'object' && st && st.id) {
    for (const [d, map] of Object.entries(c.attendance)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !map || typeof map !== 'object') continue;
      const rec = map[st.id];
      if (!rec || typeof rec !== 'object') continue;
      if (rec.status === 'absent') absentCount++;
      else if (rec.status === 'late') lateCount++;
    }
  }
  const b = (typeof behaviorData === 'function') ? behaviorData(st) : { positives: [], negatives: [] };
  const posCount = Array.isArray(b.positives) ? b.positives.length : 0;
  const negCount = Array.isArray(b.negatives) ? b.negatives.length : 0;
  return { absentCount, lateCount, posCount, negCount };
};

window.renderStudentSummaryStripV1394 = function(c, st, avg, fin, bt) {
  const kpi = window.computeStudentSummaryKpisV1394(c, st);
  const absTone = kpi.absentCount === 0 ? '#15803D' : (kpi.absentCount >= 3 ? '#B91C1C' : '#B45309');
  return `<div class="v1394-stu-kpi-strip" aria-label="خلاصه وضعیت دانش‌آموز">
    <div class="v1394-stu-kpi-card">
      <div class="v1394-kpi-lbl">⭐ نهایی</div>
      <div class="v1394-kpi-val" style="color:var(--primary)">${fmtScore(fin)}</div>
      <div class="v1394-kpi-sub">مستمر: ${avg === null ? '—' : fmtScore(avg)}</div>
    </div>
    <div class="v1394-stu-kpi-card">
      <div class="v1394-kpi-lbl">📅 غیبت</div>
      <div class="v1394-kpi-val" style="color:${absTone}">${fa(kpi.absentCount)} <small>جلسه</small></div>
      <div class="v1394-kpi-sub">${kpi.lateCount > 0 ? fa(kpi.lateCount) + ' تأخیر' : 'بدون تأخیر'}</div>
    </div>
    <div class="v1394-stu-kpi-card">
      <div class="v1394-kpi-lbl">⚡ رفتار</div>
      <div class="v1394-kpi-val"><span style="color:#15803D">+${fa(kpi.posCount)}</span> <span style="opacity:.45">|</span> <span style="color:#B91C1C">−${fa(kpi.negCount)}</span></div>
      <div class="v1394-kpi-sub">مثبت | منفی</div>
    </div>
  </div>`;
};

// ۵. پنجره مدیریت کلاس (خلوت‌سازی صفحه کلاس و جلوگیری از لمس تصادفی حذف)
window.openClassManageMenuV1394 = function(sid, cid) {
  const c = findClass(sid, cid); if (!c) return;
  openModal('⚙️ مدیریت کلاس ' + esc(c.name), `
    <div style="display:flex;flex-direction:column;gap:8px">
      <button type="button" class="btn soft block" onclick="closeModal();editClass('${sid}','${cid}')">✎ ویرایش نام، پایه و عکس‌های کلاس</button>
      <button type="button" class="btn soft block" onclick="closeModal();editAttendanceSettings('${sid}','${cid}')">🗓️ تنظیم روزهای برگزاری کلاس</button>
      <button type="button" class="btn gray block" onclick="closeModal();copyClass('${sid}','${cid}')">📋 کپی کردن کلاس</button>
      <button type="button" class="btn danger block" style="margin-top:6px" onclick="closeModal();deleteClass('${sid}','${cid}')">🗑️ حذف کامل این کلاس</button>
      <button type="button" class="btn gray btn-sm block" onclick="closeModal()">بستن</button>
    </div>
  `);
};


/* ==================== v13.0.130: مرتب‌سازی خودکار زنگ‌ها در خانه + حالت خوانش سریع برای سیدا ==================== */

window.PERIOD_LABELS_V1395 = ['', 'زنگ اول', 'زنگ دوم', 'زنگ سوم', 'زنگ چهارم', 'زنگ پنجم', 'زنگ ششم'];

window.formatPeriodLabelV1395 = function(p) {
  const n = Number(p || 0);
  return (n >= 1 && n <= 6) ? window.PERIOD_LABELS_V1395[n] : '';
};

window.getClassPeriodForDateV1395 = function(c, isoDate) {
  if (!c || !c.attendanceSettings || !c.attendanceSettings.dayPeriods) return 0;
  const iso = isoDate || localISODate();
  const wd = getDayOfWeekJalali(iso);
  const p = Number(c.attendanceSettings.dayPeriods[wd] || 0);
  return (p >= 1 && p <= 6) ? p : 0;
};

window.isClassHeldTodayV1395 = function(c, isoDate) {
  if (!c) return false;
  const iso = isoDate || localISODate();
  const dayMap = c.attendance && c.attendance[iso];
  if (dayMap && typeof dayMap === 'object') {
    if (dayMap.__held) return true;
    const anyReal = Object.entries(dayMap).some(([k, v]) => {
      if (k === '__held' || !v || typeof v !== 'object') return false;
      const st = v.status && v.status !== 'present';
      const sc = v.score !== undefined && v.score !== null && String(v.score).trim() !== '';
      return Boolean(st || sc);
    });
    if (anyReal) return true;
  }
  if (c.sessionNotes && String(c.sessionNotes[iso] || '').trim()) return true;
  if (c.virtualAtt?.logs?.[iso] && c.virtualAtt.logs[iso].length > 0) return true;
  return false;
};

window.sortTodayClassesByPeriodV1395 = function(list, isoDate) {
  if (!Array.isArray(list)) return [];
  const iso = isoDate || localISODate();
  return list.slice().sort((a, b) => {
    const pa = window.getClassPeriodForDateV1395(a.c, iso) || 99;
    const pb = window.getClassPeriodForDateV1395(b.c, iso) || 99;
    if (pa !== pb) return pa - pb;
    return String(a.c?.name || '').localeCompare(String(b.c?.name || ''), 'fa');
  });
};

window.parseVirtualCheckedTimeMsV13117 = function(dateISO, logsArr, attDayObj) {
  const iso = String(dateISO || '').trim();
  const dp = iso.split('-').map(Number);
  if (dp.length !== 3 || !dp.every(Number.isFinite)) return undefined;
  const toEn = (s) => String(s || '').replace(/[۰-۹]/g, ch => '0123456789'['۰۱۲۳۴۵۶۷۸۹'.indexOf(ch)]).replace(/[٠-٩]/g, ch => '0123456789'['٠١٢٣٤٥٦٧٨٩'.indexOf(ch)]);
  let earliest = Infinity;
  const consider = (raw) => {
    const str = toEn(raw).trim();
    if (!str) return;
    if (/^\d{4}-\d{2}-\d{2}T/.test(str)) {
      const parsed = Date.parse(str);
      if (Number.isFinite(parsed) && parsed > 0 && parsed < earliest) earliest = parsed;
      return;
    }
    const m = str.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
    if (m) {
      const hh = Number(m[1]), mm = Number(m[2]), ss = Number(m[3] || 0);
      if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
        const dt = new Date(dp[0], dp[1] - 1, dp[2], hh, mm, ss).getTime();
        if (Number.isFinite(dt) && dt < earliest) earliest = dt;
      }
    }
  };
  if (Array.isArray(logsArr)) logsArr.forEach(l => l && consider(l.checkedTime || l.checked_time));
  if (attDayObj && typeof attDayObj === 'object') {
    Object.values(attDayObj).forEach(rec => rec && typeof rec === 'object' && consider(rec.virtualTime));
  }
  return Number.isFinite(earliest) ? earliest : undefined;
};

window.learnClassPeriodFromAttendanceV13116 = function(c, dateISO, nowMs) {
  if (!c) return 0;
  const todayISO = (typeof localISODate === 'function') ? localISODate() : '';
  const iso = dateISO || todayISO;
  if (!todayISO || iso !== todayISO) return 0;

  if (!c.attendanceSettings || typeof c.attendanceSettings !== 'object') {
    c.attendanceSettings = { startDate: todayISO, intervalDays: 7, sessionCount: 16, weekDays: [], dayPeriods: {} };
  }
  if (!c.attendanceSettings.dayPeriods || typeof c.attendanceSettings.dayPeriods !== 'object') {
    c.attendanceSettings.dayPeriods = {};
  }
  if (!c.attendanceSettings.learnedAttTs || typeof c.attendanceSettings.learnedAttTs !== 'object') {
    c.attendanceSettings.learnedAttTs = {};
  }

  const ts = Number.isFinite(Number(nowMs)) && Number(nowMs) > 0 ? Number(nowMs) : Date.now();
  const prevTs = Number(c.attendanceSettings.learnedAttTs[todayISO]);
  if (!Number.isFinite(prevTs) || prevTs <= 0 || ts < prevTs) {
    c.attendanceSettings.learnedAttTs[todayISO] = ts;
  }

  // نگهداری فقط ۷ تاریخ اخیر برای جلوگیری از تورم حافظه
  const tsKeys = Object.keys(c.attendanceSettings.learnedAttTs).sort();
  while (tsKeys.length > 7) {
    const oldest = tsKeys.shift();
    delete c.attendanceSettings.learnedAttTs[oldest];
  }

  const wd = (typeof getDayOfWeekJalali === 'function') ? getDayOfWeekJalali(todayISO) : -1;
  if (wd < 0 || wd > 6) return 0;

  const todayRecorded = [];
  if (typeof db === 'object' && db && Array.isArray(db.schools)) {
    db.schools.forEach(s => {
      (s.classes || []).forEach(cls => {
        const t = Number(cls?.attendanceSettings?.learnedAttTs?.[todayISO]);
        if (Number.isFinite(t) && t > 0) {
          todayRecorded.push({ cls, t });
        }
      });
    });
  } else {
    todayRecorded.push({ cls: c, t: c.attendanceSettings.learnedAttTs[todayISO] });
  }

  todayRecorded.sort((a, b) => a.t - b.t);
  todayRecorded.forEach((item, idx) => {
    if (!item.cls.attendanceSettings || typeof item.cls.attendanceSettings !== 'object') {
      item.cls.attendanceSettings = { startDate: todayISO, intervalDays: 7, sessionCount: 16, weekDays: [], dayPeriods: {} };
    }
    if (!item.cls.attendanceSettings.dayPeriods || typeof item.cls.attendanceSettings.dayPeriods !== 'object') {
      item.cls.attendanceSettings.dayPeriods = {};
    }
    item.cls.attendanceSettings.dayPeriods[wd] = Math.min(6, idx + 1);
  });

  return Number(c.attendanceSettings.dayPeriods[wd] || 0);
};

// حالت خوانش سریع برای سیدا
window.roundScoreForSidaV1395 = function(val, step) {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return null;
  const num = Math.min(20, Math.max(0, Number(val)));
  const st = Number(step || 0);
  if (st === 0.25 || st === 0.5 || st === 1) {
    return Math.min(20, Math.max(0, Math.round(num / st) * st));
  }
  return Math.round(num * 100) / 100;
};

window.buildSidaRowsV1395 = function(c, scoreType = 'final', roundStep = 0.25) {
  if (!c || !Array.isArray(c.students)) return [];
  const sorted = (typeof sortStudents === 'function')
    ? sortStudents(c.students)
    : c.students.slice().sort((a, b) => String(a.lastName || '').localeCompare(String(b.lastName || ''), 'fa'));
  return sorted.map((st, idx) => {
    let raw = null;
    if (scoreType === 'cont') {
      raw = (typeof avgGrade === 'function') ? avgGrade(st) : null;
    } else if (scoreType === 'exam') {
      const tv = c.termScores ? c.termScores[st.id] : undefined;
      raw = (tv !== undefined && tv !== null && String(tv).trim() !== '' && Number.isFinite(Number(tv))) ? Number(tv) : null;
    } else {
      raw = (typeof calculateFinalStudentScore === 'function') ? calculateFinalStudentScore(c, st) : null;
    }
    const rounded = window.roundScoreForSidaV1395(raw, roundStep);
    const fullName = (typeof formatStudentPlainName === 'function')
      ? formatStudentPlainName(st)
      : ([st.lastName || '', st.name || ''].filter(Boolean).join(' ') + (st.fatherName ? ` (${st.fatherName})` : ''));
    return { rowNum: idx + 1, id: st.id, fullName, score: rounded };
  });
};

window._sidaDoneKeyV1395 = (cid) => 'dam_sida_done_v1395_' + String(cid || '');

window._getSidaDoneSetV1395 = function(cid) {
  try {
    const raw = sessionStorage.getItem(window._sidaDoneKeyV1395(cid));
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch (_) { return new Set(); }
};

window._saveSidaDoneSetV1395 = function(cid, set) {
  try {
    sessionStorage.setItem(window._sidaDoneKeyV1395(cid), JSON.stringify(Array.from(set)));
  } catch (_) {}
};

window.toggleSidaRowDoneV1395 = function(cid, stid, el) {
  const doneSet = window._getSidaDoneSetV1395(cid);
  if (doneSet.has(stid)) doneSet.delete(stid);
  else doneSet.add(stid);
  window._saveSidaDoneSetV1395(cid, doneSet);
  if (el) {
    el.classList.toggle('is-done', doneSet.has(stid));
    const chk = el.querySelector('.v1395-sida-chk');
    if (chk) chk.textContent = doneSet.has(stid) ? '✅' : '⬜';
  }
  const cntEl = document.getElementById('v1395SidaProgress');
  const total = Number(cntEl?.getAttribute('data-total') || 0);
  if (cntEl) cntEl.textContent = `${fa(doneSet.size)} از ${fa(total)} ثبت شد`;
};

window.resetSidaDoneV1395 = function(sid, cid) {
  window._saveSidaDoneSetV1395(cid, new Set());
  window.openSidaReadModeV1395(sid, cid,
    document.getElementById('v1395SidaType')?.value || 'final',
    Number(document.getElementById('v1395SidaRound')?.value ?? 0.25)
  );
};

window.copySidaScoresColumnV1395 = function(sid, cid) {
  const c = findClass(sid, cid); if (!c) return;
  const stype = document.getElementById('v1395SidaType')?.value || 'final';
  const rstep = Number(document.getElementById('v1395SidaRound')?.value ?? 0.25);
  const rows = window.buildSidaRowsV1395(c, stype, rstep);
  const text = rows.map(r => (r.score === null ? '' : String(r.score))).join('\n');
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    navigator.clipboard.writeText(text).then(() => {
      toast(`📋 ستون نمرات (${fa(rows.length)} نفر) با اعداد انگلیسی برای اکسل کپی شد.`);
    }).catch(() => toast('⚠️ خطا در کپی به حافظه.'));
  } else {
    toast('⚠️ مرورگر اجازه کپی خودکار نداد.');
  }
};

window._sidaCompactStateV13117 = {
  timerId: null,
  wakeLock: null,
  sid: '',
  cid: '',
  className: '',
  scoreType: 'final',
  roundStep: 0.25,
  rows: [],
  page: 0,
  pageSize: 4,
  autoOn: false,
  paused: false,
  sec: 15,
  elapsedMs: 0,
  settingsOpen: false,
  jumpOpen: false
};

window._releaseSidaWakeLockV13118 = function() {
  const st = window._sidaCompactStateV13117;
  try {
    if (st && st.wakeLock && typeof st.wakeLock.release === 'function') {
      st.wakeLock.release().catch(() => {});
      st.wakeLock = null;
    }
  } catch (_) {}
};

window._acquireSidaWakeLockV13118 = async function() {
  const st = window._sidaCompactStateV13117;
  if (!st || st.wakeLock) return;
  try {
    if (typeof navigator !== 'undefined' && navigator.wakeLock && typeof navigator.wakeLock.request === 'function') {
      st.wakeLock = await navigator.wakeLock.request('screen');
    }
  } catch (_) {}
};

window.stopSidaCompactV13117 = function() {
  const st = window._sidaCompactStateV13117;
  if (st && st.timerId) {
    clearInterval(st.timerId);
    st.timerId = null;
  }
  window._releaseSidaWakeLockV13118();
  if (st) {
    st.autoOn = false;
    st.paused = false;
    st.elapsedMs = 0;
    st.settingsOpen = false;
    st.jumpOpen = false;
  }
  const modal = document.getElementById('modal');
  if (modal) modal.classList.remove('sida-compact-modal');
};

window._getSidaCompactSecV13117 = function() {
  try {
    const v = Number(localStorage.getItem('dam_sida_compact_sec_v13117'));
    if (Number.isFinite(v) && v >= 5 && v <= 120) return Math.round(v);
  } catch (_) {}
  return 15;
};

window._getSidaCompactPageSizeV13118 = function() {
  try {
    const v = Number(localStorage.getItem('dam_sida_compact_size_v13118'));
    if (Number.isFinite(v) && v >= 2 && v <= 8) return Math.round(v);
  } catch (_) {}
  return 4;
};

window._renderSidaCompactViewV13117 = function() {
  const st = window._sidaCompactStateV13117;
  const root = document.getElementById('v13117SidaCompactRoot');
  if (!root || !st) return;

  const total = st.rows.length;
  const pageSize = Math.max(2, Math.min(8, Number(st.pageSize) || 4));
  st.pageSize = pageSize;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (st.page >= totalPages) st.page = 0;
  if (st.page < 0) st.page = totalPages - 1;

  const startIdx = st.page * pageSize;
  const slice = st.rows.slice(startIdx, startIdx + pageSize);
  const fromNum = total ? (startIdx + 1) : 0;
  const toNum = total ? Math.min(startIdx + slice.length, total) : 0;
  const isLastPage = st.page >= totalPages - 1;
  const remSec = Math.max(1, Math.ceil((st.sec * 1000 - st.elapsedMs) / 1000));

  const rangeBtn = document.getElementById('v13117SidaRange');
  if (rangeBtn) {
    rangeBtn.textContent = total ? `${fa(fromNum)} تا ${fa(toNum)} از ${fa(total)} ▾` : 'خالی';
    rangeBtn.classList.toggle('is-open', !!st.jumpOpen);
  }

  const autoBtn = document.getElementById('v13117SidaAutoBtn');
  if (autoBtn) {
    if (!st.autoOn) {
      autoBtn.textContent = `⏱️ خودکار (${fa(st.sec)}ث)`;
      autoBtn.classList.remove('is-active', 'is-paused');
    } else if (st.paused) {
      autoBtn.textContent = `▶️ ادامه (${fa(remSec)}ث)`;
      autoBtn.classList.remove('is-active');
      autoBtn.classList.add('is-paused');
    } else {
      autoBtn.textContent = `⏸️ ${fa(remSec)} ثانیه`;
      autoBtn.classList.add('is-active');
      autoBtn.classList.remove('is-paused');
    }
  }

  const cfgBtn = document.getElementById('v13118SidaCfgBtn');
  if (cfgBtn) cfgBtn.classList.toggle('is-active', !!st.settingsOpen);

  const cfgPanel = document.getElementById('v13118SidaCfgPanel');
  if (cfgPanel) {
    if (st.settingsOpen) {
      const quickSecs = [10, 15, 20, 30, 45, 60];
      cfgPanel.style.display = 'grid';
      cfgPanel.innerHTML = `
        <div class="v13118-cfg-row">
          <span class="v13118-cfg-lbl">👥 تعداد در صفحه:</span>
          <div class="v13118-stepper">
            <button type="button" class="v13118-step-btn" onclick="sidaCompactSetPageSizeV13118(${pageSize - 1})" ${pageSize <= 2 ? 'disabled' : ''}>−</button>
            <b class="v13118-step-val">${fa(pageSize)} نفر</b>
            <button type="button" class="v13118-step-btn" onclick="sidaCompactSetPageSizeV13118(${pageSize + 1})" ${pageSize >= 8 ? 'disabled' : ''}>+</button>
          </div>
        </div>
        <div class="v13118-cfg-row">
          <span class="v13118-cfg-lbl">⏱️ زمان خودکار:</span>
          <div class="v13118-stepper">
            <button type="button" class="v13118-step-btn" onclick="sidaCompactSetSecV13117(${st.sec - 5})" ${st.sec <= 5 ? 'disabled' : ''}>−۵</button>
            <button type="button" class="v13118-step-btn" onclick="sidaCompactSetSecV13117(${st.sec - 1})" ${st.sec <= 5 ? 'disabled' : ''}>−</button>
            <b class="v13118-step-val">${fa(st.sec)} ثانیه</b>
            <button type="button" class="v13118-step-btn" onclick="sidaCompactSetSecV13117(${st.sec + 1})" ${st.sec >= 120 ? 'disabled' : ''}>+</button>
            <button type="button" class="v13118-step-btn" onclick="sidaCompactSetSecV13117(${st.sec + 5})" ${st.sec >= 120 ? 'disabled' : ''}>+۵</button>
          </div>
        </div>
        <div class="v13118-sec-chips">
          ${quickSecs.map(sVal => `<button type="button" class="v13118-sec-chip ${st.sec === sVal ? 'active' : ''}" onclick="sidaCompactSetSecV13117(${sVal})">${fa(sVal)}ث</button>`).join('')}
        </div>
      `;
    } else {
      cfgPanel.style.display = 'none';
      cfgPanel.innerHTML = '';
    }
  }

  const jumpPanel = document.getElementById('v13118SidaJumpPanel');
  if (jumpPanel) {
    if (st.jumpOpen && total > 0) {
      jumpPanel.style.display = 'flex';
      const btns = [];
      for (let p = 0; p < totalPages; p++) {
        const a = p * pageSize + 1;
        const b = Math.min((p + 1) * pageSize, total);
        btns.push(`<button type="button" class="v13118-jump-chip ${p === st.page ? 'active' : ''}" onclick="sidaCompactJumpToPageV13118(${p})">${fa(a)}–${fa(b)}</button>`);
      }
      jumpPanel.innerHTML = btns.join('');
    } else {
      jumpPanel.style.display = 'none';
      jumpPanel.innerHTML = '';
    }
  }

  const hintEl = document.getElementById('v13117SidaTapHint');
  if (hintEl) {
    if (!st.autoOn) {
      hintEl.textContent = `با لمس روی لیست به ${fa(pageSize)} نفر بعدی بروید`;
    } else if (st.paused) {
      hintEl.textContent = '⏸️ تایمر متوقف شد — برای ادامه روی لیست لمس کنید';
    } else {
      hintEl.textContent = `⏱️ حرکت خودکار هر ${fa(st.sec)} ثانیه (صفحه روشن می‌ماند) — لمس = مکث`;
    }
  }

  const nextBtn = document.getElementById('v13117SidaNextBtn');
  if (nextBtn) {
    nextBtn.textContent = (totalPages > 1 && isLastPage)
      ? `🔄 برگشت به نفر ۱–${fa(Math.min(pageSize, total))}`
      : `${fa(pageSize)} نفر بعدی ⬅️`;
  }

  const gridEl = document.getElementById('v13117SidaGrid');
  if (gridEl) {
    gridEl.style.gridTemplateRows = `repeat(${pageSize}, minmax(0, 1fr))`;
    gridEl.classList.toggle('is-dense', pageSize >= 6);
    if (!total) {
      gridEl.innerHTML = '<div class="muted" style="text-align:center;padding:18px;grid-row:1/-1;display:flex;align-items:center;justify-content:center">دانش‌آموزی ثبت نشده است.</div>';
    } else {
      let cardsHtml = slice.map(r => {
        const scTxt = r.score === null ? '—' : fmtScore(r.score);
        return `<div class="v13117-sida-card">
          <span class="v13117-sida-num">${fa(r.rowNum)}</span>
          <span class="v13117-sida-name">${esc(r.fullName)}</span>
          <span class="v13117-sida-score">${scTxt}</span>
        </div>`;
      }).join('');
      for (let i = slice.length; i < pageSize; i++) {
        cardsHtml += '<div class="v13117-sida-card is-placeholder" aria-hidden="true"></div>';
      }
      gridEl.innerHTML = cardsHtml;
    }
  }

  const bar = document.getElementById('v13117SidaTimerBar');
  if (bar) {
    const pct = st.autoOn ? Math.max(0, Math.min(100, (st.elapsedMs / (st.sec * 1000)) * 100)) : 0;
    bar.style.width = pct.toFixed(1) + '%';
    bar.classList.toggle('is-paused', st.paused);
  }
};

window._startSidaCompactTimerV13117 = function() {
  const st = window._sidaCompactStateV13117;
  if (!st) return;
  if (st.timerId) {
    clearInterval(st.timerId);
    st.timerId = null;
  }
  window._acquireSidaWakeLockV13118();
  st.timerId = setInterval(() => {
    const modal = document.getElementById('modal');
    const root = document.getElementById('v13117SidaCompactRoot');
    if (!modal || !modal.classList.contains('show') || !root) {
      window.stopSidaCompactV13117();
      return;
    }
    if (!st.autoOn || st.paused || st.rows.length <= st.pageSize) return;
    st.elapsedMs += 100;
    const targetMs = st.sec * 1000;
    if (st.elapsedMs >= targetMs) {
      st.elapsedMs = 0;
      const totalPages = Math.max(1, Math.ceil(st.rows.length / st.pageSize));
      st.page = (st.page + 1) % totalPages;
      try { if (navigator.vibrate) navigator.vibrate(25); } catch (_) {}
      window._renderSidaCompactViewV13117();
    } else {
      const bar = document.getElementById('v13117SidaTimerBar');
      if (bar) bar.style.width = Math.min(100, (st.elapsedMs / targetMs) * 100).toFixed(1) + '%';
      const autoBtn = document.getElementById('v13117SidaAutoBtn');
      if (autoBtn) {
        const remSec = Math.max(1, Math.ceil((targetMs - st.elapsedMs) / 1000));
        autoBtn.textContent = `⏸️ ${fa(remSec)} ثانیه`;
      }
    }
  }, 100);
};

window.sidaCompactStepV13117 = function(delta) {
  const st = window._sidaCompactStateV13117;
  if (!st || !st.rows.length) return;
  const totalPages = Math.max(1, Math.ceil(st.rows.length / st.pageSize));
  st.page = ((st.page + Number(delta || 1)) % totalPages + totalPages) % totalPages;
  st.elapsedMs = 0;
  st.jumpOpen = false;
  window._renderSidaCompactViewV13117();
};

window.sidaCompactCardTapV13117 = function() {
  const st = window._sidaCompactStateV13117;
  if (!st || !st.rows.length) return;
  if (st.settingsOpen || st.jumpOpen) {
    st.settingsOpen = false;
    st.jumpOpen = false;
    window._renderSidaCompactViewV13117();
    return;
  }
  if (st.autoOn) {
    st.paused = !st.paused;
    if (st.paused) window._releaseSidaWakeLockV13118();
    else window._acquireSidaWakeLockV13118();
    window._renderSidaCompactViewV13117();
  } else {
    window.sidaCompactStepV13117(1);
  }
};

window.sidaCompactToggleAutoV13117 = function() {
  const st = window._sidaCompactStateV13117;
  if (!st) return;
  if (!st.autoOn) {
    st.autoOn = true;
    st.paused = false;
    st.elapsedMs = 0;
    st.settingsOpen = false;
    st.jumpOpen = false;
    window._startSidaCompactTimerV13117();
  } else if (st.paused) {
    st.paused = false;
    window._acquireSidaWakeLockV13118();
  } else {
    st.autoOn = false;
    st.paused = false;
    st.elapsedMs = 0;
    if (st.timerId) {
      clearInterval(st.timerId);
      st.timerId = null;
    }
    window._releaseSidaWakeLockV13118();
  }
  window._renderSidaCompactViewV13117();
};

window.sidaCompactToggleSettingsV13118 = function() {
  const st = window._sidaCompactStateV13117;
  if (!st) return;
  st.settingsOpen = !st.settingsOpen;
  if (st.settingsOpen) st.jumpOpen = false;
  window._renderSidaCompactViewV13117();
};

window.sidaCompactToggleJumpV13118 = function() {
  const st = window._sidaCompactStateV13117;
  if (!st) return;
  st.jumpOpen = !st.jumpOpen;
  if (st.jumpOpen) st.settingsOpen = false;
  window._renderSidaCompactViewV13117();
};

window.sidaCompactJumpToPageV13118 = function(pageIdx) {
  const st = window._sidaCompactStateV13117;
  if (!st) return;
  const totalPages = Math.max(1, Math.ceil(st.rows.length / st.pageSize));
  st.page = Math.max(0, Math.min(totalPages - 1, Number(pageIdx) || 0));
  st.elapsedMs = 0;
  st.jumpOpen = false;
  window._renderSidaCompactViewV13117();
};

window.sidaCompactSetSecV13117 = function(sec) {
  const n = Math.max(5, Math.min(120, Math.round(Number(sec) || 15)));
  const st = window._sidaCompactStateV13117;
  if (!st) return;
  st.sec = n;
  st.elapsedMs = 0;
  try { localStorage.setItem('dam_sida_compact_sec_v13117', String(n)); } catch (_) {}
  window._renderSidaCompactViewV13117();
};

window.sidaCompactSetPageSizeV13118 = function(size) {
  const n = Math.max(2, Math.min(8, Math.round(Number(size) || 4)));
  const st = window._sidaCompactStateV13117;
  if (!st) return;
  const firstRowIdx = st.page * st.pageSize;
  st.pageSize = n;
  st.page = Math.floor(firstRowIdx / n);
  st.elapsedMs = 0;
  try { localStorage.setItem('dam_sida_compact_size_v13118', String(n)); } catch (_) {}
  window._renderSidaCompactViewV13117();
};

window.openSidaCompactModeV13117 = function(sid, cid, scoreType = 'final', roundStep = 0.25, startPage = 0) {
  const c = findClass(sid, cid); if (!c) return;
  window.stopSidaCompactV13117();
  const rows = window.buildSidaRowsV1395(c, scoreType, roundStep);
  const st = window._sidaCompactStateV13117;
  st.sid = sid;
  st.cid = cid;
  st.className = c.name || '';
  st.scoreType = scoreType;
  st.roundStep = roundStep;
  st.rows = rows;
  st.pageSize = window._getSidaCompactPageSizeV13118();
  st.page = Math.max(0, Number(startPage || 0));
  st.autoOn = false;
  st.paused = false;
  st.sec = window._getSidaCompactSecV13117();
  st.elapsedMs = 0;
  st.settingsOpen = false;
  st.jumpOpen = false;

  const html = `
    <div id="v13117SidaCompactRoot" class="v13117-sida-compact-wrap">
      <div class="v13117-sida-timer-track"><div id="v13117SidaTimerBar" class="v13117-sida-timer-bar"></div></div>
      <div class="v13117-sida-topbar">
        <button type="button" id="v13117SidaRange" class="v13117-sida-range" title="پرش سریع به شماره دلخواه" onclick="sidaCompactToggleJumpV13118()"></button>
        <button type="button" id="v13117SidaAutoBtn" class="v13117-sida-chip" onclick="sidaCompactToggleAutoV13117()">⏱️ خودکار</button>
        <button type="button" id="v13118SidaCfgBtn" class="v13117-sida-chip" title="تنظیم ثانیه و تعداد نفرات" onclick="sidaCompactToggleSettingsV13118()">⚙️ تنظیم</button>
        <button type="button" class="v13117-sida-chip" title="بازگشت به نمای کامل" onclick="openSidaReadModeV1395('${sid}','${cid}','${scoreType}',${Number(roundStep)})">📋 کامل</button>
        <button type="button" class="v13117-sida-close" aria-label="بستن" onclick="closeModal()">✕</button>
      </div>
      <div id="v13118SidaCfgPanel" class="v13118-sida-cfg-panel" style="display:none"></div>
      <div id="v13118SidaJumpPanel" class="v13118-sida-jump-panel" style="display:none"></div>
      <div id="v13117SidaTapHint" class="v13117-sida-hint"></div>
      <div id="v13117SidaGrid" class="v13117-sida-grid" onclick="sidaCompactCardTapV13117()"></div>
      <div class="v13117-sida-nav">
        <button type="button" class="btn gray v13117-sida-prev" onclick="sidaCompactStepV13117(-1)">➡️ قبلی</button>
        <button type="button" id="v13117SidaNextBtn" class="btn primary v13117-sida-next" onclick="sidaCompactStepV13117(1)">۴ نفر بعدی ⬅️</button>
      </div>
    </div>
  `;

  openModal(html);
  const modal = document.getElementById('modal');
  if (modal) modal.classList.add('sida-compact-modal');
  window._renderSidaCompactViewV13117();
};

window.openSidaReadModeV1395 = function(sid, cid, scoreType = 'final', roundStep = 0.25) {
  window.stopSidaCompactV13117();
  const c = findClass(sid, cid); if (!c) return;
  const rows = window.buildSidaRowsV1395(c, scoreType, roundStep);
  const doneSet = window._getSidaDoneSetV1395(cid);
  const rowsHtml = rows.map(r => {
    const isDone = doneSet.has(r.id);
    const scTxt = r.score === null ? '—' : fmtScore(r.score);
    return `<div class="v1395-sida-row ${isDone ? 'is-done' : ''}" onclick="toggleSidaRowDoneV1395('${cid}','${r.id}',this)">
      <span class="v1395-sida-chk">${isDone ? '✅' : '⬜'}</span>
      <span class="v1395-sida-num">${fa(r.rowNum)}</span>
      <span class="v1395-sida-name">${esc(r.fullName)}</span>
      <span class="v1395-sida-score">${scTxt}</span>
    </div>`;
  }).join('');

  openModal(formHeader('📤 خوانش سریع نمرات برای سیدا — ' + esc(c.name)) + `
    <div style="margin-bottom:8px">
      <button type="button" class="btn primary block" style="font-size:13px;padding:9px 12px" onclick="openSidaCompactModeV13117('${sid}','${cid}',document.getElementById('v1395SidaType')?.value||'final',Number(document.getElementById('v1395SidaRound')?.value??0.25),0)">🪟 نمای پنجره کوچک (۴تایی — تک‌ضرب / خودکار)</button>
    </div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:8px">
      <select id="v1395SidaType" style="flex:1;min-width:120px;height:36px;font-size:12px" onchange="openSidaReadModeV1395('${sid}','${cid}',this.value,Number(document.getElementById('v1395SidaRound')?.value??0.25))">
        <option value="final" ${scoreType === 'final' ? 'selected' : ''}>⭐ نمره نهایی</option>
        <option value="cont" ${scoreType === 'cont' ? 'selected' : ''}>📚 میانگین مستمر</option>
        <option value="exam" ${scoreType === 'exam' ? 'selected' : ''}>📝 نمره پایانی</option>
      </select>
      <select id="v1395SidaRound" style="flex:1;min-width:120px;height:36px;font-size:12px" onchange="openSidaReadModeV1395('${sid}','${cid}',document.getElementById('v1395SidaType')?.value||'final',Number(this.value))">
        <option value="0.25" ${Number(roundStep) === 0.25 ? 'selected' : ''}>گرد به ۰.۲۵ (سیدا)</option>
        <option value="0.5" ${Number(roundStep) === 0.5 ? 'selected' : ''}>گرد به ۰.۵</option>
        <option value="0" ${Number(roundStep) === 0 ? 'selected' : ''}>بدون گرد کردن</option>
      </select>
    </div>
    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:8px;font-size:12px">
      <span id="v1395SidaProgress" data-total="${rows.length}" style="font-weight:800;color:var(--primary)">${fa(doneSet.size)} از ${fa(rows.length)} ثبت شد</span>
      <div style="display:flex;gap:6px">
        <button type="button" class="btn soft btn-sm" onclick="copySidaScoresColumnV1395('${sid}','${cid}')">📋 کپی ستون نمرات</button>
        <button type="button" class="btn gray btn-sm" onclick="resetSidaDoneV1395('${sid}','${cid}')">↺ پاک کردن تیک‌ها</button>
      </div>
    </div>
    <div class="v1395-sida-list">${rowsHtml || '<div class="muted" style="text-align:center;padding:18px">دانش‌آموزی در این کلاس ثبت نشده است.</div>'}</div>
    <div class="formactions" style="margin-top:10px"><button type="button" class="btn gray block" onclick="closeModal()">بستن</button></div>
  `);
};


/* ==================== v13.0.130: ماژول حفظ نام و چهره دانش‌آموزان (لایتنر ۵ خانه + تداعی تصویری خودکار) ==================== */
(function() {
  const LEITNER_INTERVALS = [0, 1, 2, 4, 8, 16];
  const BG_CUE_INTERVAL_MS = 12000;

  function normFaMem(s) {
    return String(s || '')
      .normalize('NFKC')
      .replace(/[يى]/g, 'ی')
      .replace(/ك/g, 'ک')
      .replace(/[أإآ]/g, 'ا')
      .replace(/[​-‍﻿\s]+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function addDaysIso(baseIso, days) {
    const parts = String(baseIso || '').split('-').map(Number);
    const dt = (parts.length === 3 && parts.every(Number.isFinite))
      ? new Date(parts[0], parts[1] - 1, parts[2])
      : new Date();
    dt.setDate(dt.getDate() + Number(days || 0));
    return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
  }

  function getTodayIsoMem() {
    return (typeof localISODate === 'function') ? localISODate() : new Date().toISOString().slice(0, 10);
  }

  function fullNameOf(st) {
    if (!st) return '';
    if (typeof formatStudentPlainName === 'function') return formatStudentPlainName(st);
    const baseName = [st.lastName || '', st.name || ''].filter(Boolean).join(' ').trim();
    return (baseName + (st.fatherName ? ` (${st.fatherName})` : '')).trim() || String(st.id || '');
  }

  function getPhotoOf(st) {
    const p = String(st?.photo || '').trim();
    return (p.startsWith('data:image/') || p.startsWith('http://') || p.startsWith('https://')) ? p : '';
  }

  function ensureClassMemory(c) {
    if (!c.leitnerMemory || typeof c.leitnerMemory !== 'object') c.leitnerMemory = {};
    return c.leitnerMemory;
  }

  function getStudentMem(c, stId) {
    const mem = ensureClassMemory(c);
    const cur = mem[stId];
    const today = getTodayIsoMem();
    if (!cur || typeof cur !== 'object') {
      return { box: 1, nextDueISO: today, lastReviewISO: '', correctStreak: 0, aiCue: '' };
    }
    const box = Math.max(1, Math.min(5, Number(cur.box) || 1));
    return {
      box,
      nextDueISO: String(cur.nextDueISO || today),
      lastReviewISO: String(cur.lastReviewISO || ''),
      correctStreak: Math.max(0, Number(cur.correctStreak) || 0),
      aiCue: String(cur.aiCue || '')
    };
  }

  function buildSmartDistractors(students, target) {
    const others = (students || []).filter(st => st && st.id !== target.id);
    const tFirst = normFaMem(target.name);
    const tLast = normFaMem(target.lastName);

    const sameNameOrFamily = [];
    const rest = [];
    others.forEach(st => {
      const f = normFaMem(st.name);
      const l = normFaMem(st.lastName);
      if ((tFirst && f && f === tFirst) || (tLast && l && l === tLast)) {
        sameNameOrFamily.push(st);
      } else {
        rest.push(st);
      }
    });

    const shuffle = arr => {
      const a = arr.slice();
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    };

    const chosen = [...shuffle(sameNameOrFamily), ...shuffle(rest)].slice(0, 3);
    return shuffle([target, ...chosen]);
  }

  function findSimilarGroups(students) {
    const byLast = new Map();
    const byFirst = new Map();
    (students || []).forEach(st => {
      const ln = normFaMem(st.lastName);
      const fn = normFaMem(st.name);
      if (ln) {
        if (!byLast.has(ln)) byLast.set(ln, { label: st.lastName.trim(), type: 'هم‌فامیل', items: [] });
        byLast.get(ln).items.push(st);
      }
      if (fn) {
        if (!byFirst.has(fn)) byFirst.set(fn, { label: st.name.trim(), type: 'هم‌نام', items: [] });
        byFirst.get(fn).items.push(st);
      }
    });
    const groups = [];
    byLast.forEach(g => { if (g.items.length >= 2) groups.push(g); });
    byFirst.forEach(g => { if (g.items.length >= 2) groups.push(g); });
    return groups;
  }

  window.DamStudentMemory = {
    LEITNER_INTERVALS,
    _sid: null,
    _cid: null,
    _tab: 'quiz',       // 'quiz' | 'flash' | 'similar'
    _freePractice: false,
    _queue: [],
    _idx: 0,
    _flipped: false,
    _answeredId: null,
    _options: [],
    _bgTimer: null,
    _bgRunning: false,
    _bgStopped: false,
    _bgSessionToken: 0,

    buildSmartDistractors,
    findSimilarGroups,
    getStudentMem,

    stopBgCueQueue() {
      this._bgSessionToken++;
      this._bgStopped = true;
      this._bgRunning = false;
      if (this._bgTimer) {
        clearTimeout(this._bgTimer);
        this._bgTimer = null;
      }
    },

    _countPhotoCueStats(c) {
      const students = Array.isArray(c?.students) ? c.students : [];
      let withPhoto = 0, ready = 0;
      students.forEach(st => {
        if (getPhotoOf(st)) {
          withPhoto++;
          if (getStudentMem(c, st.id).aiCue) ready++;
        }
      });
      return { withPhoto, ready };
    },

    _updateBgProgressLine(c) {
      const el = document.getElementById('v13117MemCueProgress');
      if (!el || !c) return;
      const { withPhoto, ready } = this._countPhotoCueStats(c);
      if (!withPhoto) {
        el.style.display = 'none';
        return;
      }
      el.style.display = '';
      el.textContent = ready >= withPhoto
        ? `✨ تداعی تصویری آماده: ${fa(ready)} از ${fa(withPhoto)} (تکمیل)`
        : `✨ تداعی تصویری آماده: ${fa(ready)} از ${fa(withPhoto)}`;
    },

    _startBgCueQueue() {
      this.stopBgCueQueue();
      if (!window.CentralAiEngine || typeof window.CentralAiEngine.generate !== 'function') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const { c } = this._getContext();
      if (!c) return;
      const { withPhoto, ready } = this._countPhotoCueStats(c);
      if (!withPhoto || ready >= withPhoto) return;

      this._bgStopped = false;
      const token = this._bgSessionToken;

      const scheduleNext = (delayMs) => {
        if (this._bgStopped || token !== this._bgSessionToken) return;
        this._bgTimer = setTimeout(() => this._runOneBgCue(token, scheduleNext), delayMs);
      };
      // شروع آرام پس از ۲.۵ ثانیه تا رابط کاربری کاملاً روان باشد، سپس هر ۱۲ ثانیه ۱ دانش‌آموز
      scheduleNext(2500);
    },

    async _runOneBgCue(token, scheduleNext) {
      if (this._bgStopped || token !== this._bgSessionToken || this._bgRunning) return;
      const modal = document.getElementById('modal');
      const root = document.getElementById('v13117MemRoot');
      if (!modal || !modal.classList.contains('show') || !root) {
        this.stopBgCueQueue();
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        this.stopBgCueQueue();
        return;
      }
      const { c } = this._getContext();
      if (!c) { this.stopBgCueQueue(); return; }

      // اولویت با دانش‌آموزان صف فعلی و سپس بقیه عکس‌دارها
      const students = Array.isArray(c.students) ? c.students : [];
      const ordered = [];
      const seen = new Set();
      this._queue.forEach(id => {
        const st = students.find(x => x && x.id === id);
        if (st && !seen.has(st.id)) { seen.add(st.id); ordered.push(st); }
      });
      students.forEach(st => {
        if (st && !seen.has(st.id)) { seen.add(st.id); ordered.push(st); }
      });

      const target = ordered.find(st => getPhotoOf(st) && !getStudentMem(c, st.id).aiCue);
      if (!target) {
        this._updateBgProgressLine(c);
        this.stopBgCueQueue();
        return;
      }

      this._bgRunning = true;
      try {
        const ok = await this.generateAiCue(target.id, { silent: true });
        if (this._bgStopped || token !== this._bgSessionToken) return;
        if (!ok) {
          this.stopBgCueQueue();
          return;
        }
        this._updateBgProgressLine(c);
        // اگر دانش‌آموز فعلی همین الان تداعی گرفت و کارت در حالت نمایش پاسخ است، جعبه تداعی را زنده اضافه کن
        const cur = this._getCurrentStudent(c);
        if (cur && String(cur.id) === String(target.id) && (this._answeredId || this._flipped)) {
          const slot = document.getElementById('v13117LiveCueSlot');
          if (slot) slot.innerHTML = this._renderAiCueBlock(c, cur);
        }
        const stats = this._countPhotoCueStats(c);
        if (stats.ready < stats.withPhoto) {
          scheduleNext(BG_CUE_INTERVAL_MS);
        } else {
          this.stopBgCueQueue();
        }
      } finally {
        this._bgRunning = false;
      }
    },

    recordResult(c, stId, isCorrect, todayIsoOverride) {
      const today = todayIsoOverride || getTodayIsoMem();
      const mem = ensureClassMemory(c);
      const prev = getStudentMem(c, stId);
      const nextBox = isCorrect ? Math.min(5, prev.box + 1) : 1;
      const days = LEITNER_INTERVALS[nextBox] || 1;
      mem[stId] = {
        box: nextBox,
        nextDueISO: addDaysIso(today, days),
        lastReviewISO: today,
        correctStreak: isCorrect ? (prev.correctStreak + 1) : 0,
        aiCue: prev.aiCue || ''
      };
      return mem[stId];
    },

    _getContext() {
      const s = (typeof findSchool === 'function') ? findSchool(this._sid) : null;
      const c = (typeof findClass === 'function') ? findClass(this._sid, this._cid) : null;
      return { s, c };
    },

    _rebuildQueue(c) {
      const today = getTodayIsoMem();
      const all = Array.isArray(c?.students) ? c.students.slice() : [];
      const due = all.filter(st => getStudentMem(c, st.id).nextDueISO <= today);
      const pool = (this._freePractice || !due.length) ? (this._freePractice ? all : []) : due;
      pool.sort((a, b) => {
        const ma = getStudentMem(c, a.id);
        const mb = getStudentMem(c, b.id);
        if (ma.box !== mb.box) return ma.box - mb.box;
        const pa = getPhotoOf(a) ? 0 : 1;
        const pb = getPhotoOf(b) ? 0 : 1;
        if (pa !== pb) return pa - pb;
        return Math.random() - 0.5;
      });
      this._queue = pool.map(st => st.id);
      this._idx = 0;
      this._flipped = false;
      this._answeredId = null;
      this._prepareCurrentOptions(c);
    },

    _prepareCurrentOptions(c) {
      const cur = this._getCurrentStudent(c);
      if (!cur) { this._options = []; return; }
      this._options = buildSmartDistractors(c.students || [], cur);
    },

    _getCurrentStudent(c) {
      const id = this._queue[this._idx];
      if (!id || !c) return null;
      return (c.students || []).find(st => st.id === id) || null;
    },

    open(sid, cid) {
      this._sid = sid;
      this._cid = cid;
      this._tab = 'quiz';
      this._freePractice = false;
      const { c } = this._getContext();
      if (!c) return;
      this._rebuildQueue(c);
      this.render();
      this._startBgCueQueue();
    },

    switchTab(tab) {
      if (!['quiz', 'flash', 'similar'].includes(tab)) return;
      this._tab = tab;
      this._flipped = false;
      this._answeredId = null;
      const { c } = this._getContext();
      if (c && (tab === 'quiz' || tab === 'flash')) {
        if (!this._queue.length) this._rebuildQueue(c);
        else this._prepareCurrentOptions(c);
      }
      this.render();
    },

    startFreePractice() {
      this._freePractice = true;
      const { c } = this._getContext();
      if (!c) return;
      this._rebuildQueue(c);
      this.render();
    },

    flipCard() {
      this._flipped = !this._flipped;
      this.render();
    },

    answerQuiz(chosenId) {
      if (this._answeredId) return;
      const { c } = this._getContext();
      const cur = this._getCurrentStudent(c);
      if (!c || !cur) return;
      this._answeredId = chosenId;
      const ok = String(chosenId) === String(cur.id);
      const updated = this.recordResult(c, cur.id, ok);
      if (typeof savePersistent === 'function') savePersistent();
      if (typeof toast === 'function') {
        toast(ok
          ? `✅ آفرین! رفت به خانه ${fa(updated.box)} (مرور بعدی ${fa(LEITNER_INTERVALS[updated.box])} روز دیگر)`
          : '🔄 به خانه ۱ برگشت تا فردا دوباره مرور شود.');
      }
      this.render();
    },

    answerFlash(isRemembered) {
      const { c } = this._getContext();
      const cur = this._getCurrentStudent(c);
      if (!c || !cur) return;
      const updated = this.recordResult(c, cur.id, !!isRemembered);
      if (typeof savePersistent === 'function') savePersistent();
      if (typeof toast === 'function') {
        toast(isRemembered
          ? `✅ ثبت شد — خانه ${fa(updated.box)}`
          : '🔄 برگشت به خانه ۱ برای مرور فردا');
      }
      this.nextCard();
    },

    nextCard() {
      const { c } = this._getContext();
      if (!c) return;
      this._idx++;
      this._flipped = false;
      this._answeredId = null;
      if (this._idx >= this._queue.length) {
        this._freePractice = false;
        this._rebuildQueue(c);
      } else {
        this._prepareCurrentOptions(c);
      }
      this.render();
    },

    async generateAiCue(stId, opts = {}) {
      const { c } = this._getContext();
      if (!c) return false;
      const st = (c.students || []).find(x => String(x.id) === String(stId));
      if (!st) return false;
      const photo = getPhotoOf(st);
      if (!photo) return false;
      if (!window.CentralAiEngine || typeof window.CentralAiEngine.generate !== 'function') return false;

      try {
        const imgs = photo.startsWith('data:image/') ? [photo] : [];
        const prompt = [
          'تو متخصص حافظه و دستیار محرمانه معلم هستی. با تکنیک «تداعی تصویری چهره-نام» (Face-Name Visual Association)، فقط و فقط یک جمله کوتاه، مؤدبانه و به‌یادماندنی به فارسی (حداکثر ۱۸ کلمه، بدون ایموجی) بنویس.',
          'یک ویژگی ظاهری واضح و محترمانه در چهره عکس (مثل عینک، لبخند آرام، مدل مو، ابرو یا فرم صورت) را مستقیماً به آوا یا معنای نام یا نام خانوادگی دانش‌آموز پیوند بده تا معلم با دیدن چهره، فوراً اسم او را به یاد بیاورد.',
          'هرگز ویژگی تمسخرآمیز، منفی یا کلیشه‌ای ننویس و توضیح اضافه نده.',
          `نام: ${st.name || '—'} | نام خانوادگی: ${st.lastName || '—'}`
        ].join('\n');

        const raw = await window.CentralAiEngine.generate(prompt, imgs, { timeoutMs: 25000 });
        const cue = String(raw || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 220);
        if (!cue) return false;

        const mem = ensureClassMemory(c);
        const prev = getStudentMem(c, st.id);
        mem[st.id] = { ...prev, aiCue: cue };
        if (typeof savePersistent === 'function') savePersistent();
        return true;
      } catch (err) {
        return false;
      }
    },

    _renderAvatar(st, sizePx = 148, boxNum = 0) {
      const src = getPhotoOf(st);
      const pill = boxNum >= 1 && boxNum <= 5
        ? `<span class="v13117-mem-box-pill box-${boxNum}">خانه ${fa(boxNum)}</span>`
        : '';
      if (src) {
        return `<div class="v13117-mem-portrait" style="width:${sizePx}px;height:${sizePx}px"><img src="${src}" alt="چهره دانش‌آموز" class="v13116-mem-photo" style="width:100%;height:100%">${pill}</div>`;
      }
      const init = esc((st?.name || st?.lastName || 'د').trim().slice(0, 1));
      return `<div class="v13117-mem-portrait" style="width:${sizePx}px;height:${sizePx}px"><div class="v13116-mem-avatar-fallback" style="width:100%;height:100%"><span>${init}</span><small>بدون عکس</small></div>${pill}</div>`;
    },

    _renderAiCueBlock(c, st) {
      const m = getStudentMem(c, st.id);
      if (!m.aiCue) return '';
      return `<div class="v13117-ai-cue-box">
        <div class="v13117-ai-cue-title">💡 تداعی تصویری (محرمانه معلم)</div>
        <div class="v13117-ai-cue-text">${esc(m.aiCue)}</div>
      </div>`;
    },

    render() {
      const { c } = this._getContext();
      if (!c) return;
      const students = Array.isArray(c.students) ? c.students : [];
      const today = getTodayIsoMem();
      const boxCounts = [0, 0, 0, 0, 0, 0];
      let dueCount = 0;
      students.forEach(st => {
        const m = getStudentMem(c, st.id);
        boxCounts[m.box]++;
        if (m.nextDueISO <= today) dueCount++;
      });

      const curForHighlight = (this._tab === 'quiz' || this._tab === 'flash') ? this._getCurrentStudent(c) : null;
      const activeBox = curForHighlight ? getStudentMem(c, curForHighlight.id).box : 0;

      const boxesBar = `<div class="v13116-leitner-bar">${[1, 2, 3, 4, 5].map(b => `
        <div class="v13116-leitner-box box-${b} ${activeBox === b ? 'is-active-box' : ''}">
          <span class="v13116-lb-num">خانه ${fa(b)}</span>
          <b class="v13116-lb-cnt">${fa(boxCounts[b])}</b>
          <span class="v13116-lb-days">${fa(LEITNER_INTERVALS[b])} روز</span>
        </div>
      `).join('')}</div>`;

      const tabsHtml = `<div class="v13117-mem-seg">
        <button type="button" class="v13117-mem-seg-btn ${this._tab === 'quiz' ? 'active' : ''}" onclick="window.DamStudentMemory.switchTab('quiz')">🎯 تست</button>
        <button type="button" class="v13117-mem-seg-btn ${this._tab === 'flash' ? 'active' : ''}" onclick="window.DamStudentMemory.switchTab('flash')">🃏 کارت</button>
        <button type="button" class="v13117-mem-seg-btn ${this._tab === 'similar' ? 'active' : ''}" onclick="window.DamStudentMemory.switchTab('similar')">👥 هم‌نام‌ها</button>
      </div>`;

      const cueStats = this._countPhotoCueStats(c);
      const cueProgressHtml = cueStats.withPhoto > 0
        ? `<div id="v13117MemCueProgress" class="v13117-mem-cue-prog">${cueStats.ready >= cueStats.withPhoto ? `✨ تداعی تصویری آماده: ${fa(cueStats.ready)} از ${fa(cueStats.withPhoto)} (تکمیل)` : `✨ تداعی تصویری آماده: ${fa(cueStats.ready)} از ${fa(cueStats.withPhoto)}`}</div>`
        : `<div id="v13117MemCueProgress" class="v13117-mem-cue-prog" style="display:none"></div>`;

      let bodyHtml = '';
      if (!students.length) {
        bodyHtml = '<div class="muted" style="text-align:center;padding:24px">هنوز دانش‌آموزی در این کلاس ثبت نشده است.</div>';
      } else if (this._tab === 'similar') {
        const groups = findSimilarGroups(students);
        if (!groups.length) {
          bodyHtml = '<div class="muted" style="text-align:center;padding:22px;line-height:1.8">🎉 در این کلاس دانش‌آموز هم‌نام یا هم‌فامیل وجود ندارد.</div>';
        } else {
          bodyHtml = groups.map(g => `
            <div class="v13116-sim-group">
              <div class="v13116-sim-head"><b>👥 ${esc(g.type)}: «${esc(g.label)}»</b><span class="chip">${fa(g.items.length)} نفر</span></div>
              <div class="v13116-sim-grid">
                ${g.items.map(st => {
                  const m = getStudentMem(c, st.id);
                  return `<div class="v13116-sim-card">
                    ${this._renderAvatar(st, 86, m.box)}
                    <b style="font-size:12.5px;margin-top:6px;display:block">${esc(fullNameOf(st))}</b>
                    ${m.aiCue ? `<div class="v13116-sim-cue">💡 ${esc(m.aiCue)}</div>` : ''}
                  </div>`;
                }).join('')}
              </div>
            </div>
          `).join('');
        }
      } else {
        const cur = this._getCurrentStudent(c);
        if (!cur) {
          bodyHtml = `<div class="v13116-done-box">
            <div style="font-size:36px;margin-bottom:6px">🎉</div>
            <b style="font-size:14.5px;color:#15803D;display:block;margin-bottom:6px">مرور لایتنر امروز کامل شد!</b>
            <p class="muted" style="font-size:12px;margin:0 0 12px;line-height:1.7">همه دانش‌آموزان این کلاس تا موعد مرور بعدی در خانه‌های لایتنر خود قرار گرفتند.</p>
            <button type="button" class="btn primary btn-sm" onclick="window.DamStudentMemory.startFreePractice()">🔁 تمرین آزاد کل کلاس</button>
          </div>`;
        } else {
          const curMem = getStudentMem(c, cur.id);
          const progTxt = `کارت ${fa(this._idx + 1)} از ${fa(this._queue.length)}`;
          if (this._tab === 'quiz') {
            const optsHtml = (this._options || []).map(opt => {
              let cls = 'v13116-opt-btn';
              if (this._answeredId) {
                if (String(opt.id) === String(cur.id)) cls += ' is-correct';
                else if (String(opt.id) === String(this._answeredId)) cls += ' is-wrong';
              }
              return `<button type="button" class="${cls}" ${this._answeredId ? 'disabled' : ''} onclick="window.DamStudentMemory.answerQuiz('${esc(opt.id)}')">${esc(fullNameOf(opt))}</button>`;
            }).join('');

            bodyHtml = `<div class="v13116-card-stage">
              <div class="v13116-stage-meta"><span>${progTxt}</span><span>${dueCount > 0 ? `📌 ${fa(dueCount)} مرور امروز` : '🔁 تمرین آزاد'}</span></div>
              <div style="display:flex;justify-content:center;margin:10px 0">${this._renderAvatar(cur, 152, curMem.box)}</div>
              <div class="v13116-opt-grid">${optsHtml}</div>
              ${this._answeredId ? `
                <div id="v13117LiveCueSlot">${this._renderAiCueBlock(c, cur)}</div>
                <button type="button" class="btn primary block" style="margin-top:10px" onclick="window.DamStudentMemory.nextCard()">➡️ دانش‌آموز بعدی</button>
              ` : ''}
            </div>`;
          } else {
            bodyHtml = `<div class="v13116-card-stage">
              <div class="v13116-stage-meta"><span>${progTxt}</span><span>${dueCount > 0 ? `📌 ${fa(dueCount)} مرور امروز` : '🔁 تمرین آزاد'}</span></div>
              <div class="v13116-flash-box ${this._flipped ? 'is-flipped' : ''}" onclick="window.DamStudentMemory.flipCard()">
                <div style="display:flex;justify-content:center;margin-bottom:10px">${this._renderAvatar(cur, 152, curMem.box)}</div>
                ${this._flipped
                  ? `<b style="font-size:16px;color:var(--primary);display:block">${esc(fullNameOf(cur))}</b>`
                  : '<div class="muted" style="font-size:12px;font-weight:800">👆 نام را در ذهن بیاورید و برای برگرداندن کارت لمس کنید</div>'}
              </div>
              ${this._flipped ? `
                <div id="v13117LiveCueSlot">${this._renderAiCueBlock(c, cur)}</div>
                <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:10px">
                  <button type="button" class="btn green" onclick="window.DamStudentMemory.answerFlash(true)">✅ یادم بود</button>
                  <button type="button" class="btn danger" onclick="window.DamStudentMemory.answerFlash(false)">🔄 فراموش کردم</button>
                </div>
              ` : `<button type="button" class="btn primary block" style="margin-top:10px" onclick="window.DamStudentMemory.flipCard()">👁️ نمایش نام دانش‌آموز</button>`}
            </div>`;
          }
        }
      }

      openModal(formHeader(`🧠 حفظ دانش‌آموزان — ${esc(c.name)}`) + `
        <div id="v13117MemRoot" class="v13116-mem-wrap">
          ${boxesBar}
          ${tabsHtml}
          ${cueProgressHtml}
          ${bodyHtml}
          <div class="formactions" style="margin-top:12px"><button type="button" class="btn gray" onclick="closeModal()">بستن</button></div>
        </div>
      `);
    }
  };
})();
