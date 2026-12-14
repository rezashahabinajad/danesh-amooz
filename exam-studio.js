/* دانش‌آموز من — استودیو آزمون‌ساز، بارم‌بندی و تصحیح هوشمند (v13.0.116 - فاز ج) */


/* --- Block #37 (id="v1034ExamMakerMasterFix") --- */
(function() {
  'use strict';

  const ORDINALS_FA = ['اول', 'دوم', 'سوم', 'چهارم', 'پنجم', 'ششم'];
  const SECTION_META = [
    { type: 'mcq', label: 'سؤالات چهارگزینه‌ای' },
    { type: 'tf', label: 'سؤالات صحیح و غلط' },
    { type: 'blank', label: 'سؤالات جای خالی' },
    { type: 'match', label: 'سؤالات وصل‌کردنی' },
    { type: 'desc', label: 'سؤالات تشریحی' }
  ];

      function roundQuarter(n) {
    const x = Number(String(n ?? '').replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٫,]/g, '.'));
    if (!Number.isFinite(x) || x <= 0) return 0.5;
    return Math.max(0.25, Math.round(x * 4) / 4);
  }
  function cleanText(s) {
    const raw = String(s ?? '').trim();
    return typeof window.repairSpacedPersianText === 'function' ? window.repairSpacedPersianText(raw) : raw;
  }
  function stripOptionPrefix(opt) {
    return cleanText(opt).replace(/^\s*(?:الف|ب|ج|د|ه|[1-4]|[۱-۴]|[a-dA-D])\s*[\)\.\-:]\s*/, '').trim();
  }

  /**
   * تشخیص هوشمند و بدون خطای نوع سؤال (پوشش کامل معادل‌های انگلیسی، فارسی و استنباط از ساختار)
   */
  function classifyQuestionTypeV1034(it) {
    if (!it || typeof it !== 'object') return 'desc';
    const rawType = String(it.type || it.kind || it.qType || it.category || '')
      .normalize('NFKC')
      .replace(/[يى]/g, 'ی')
      .replace(/ك/g, 'ک')
      .trim()
      .toLowerCase();

    const text = String(it.text || it.q || it.question || '').trim();
    const hasOptions = Array.isArray(it.options) && it.options.filter(o => String(o || '').trim()).length >= 2;
    const hasPairs = Array.isArray(it.pairs) && it.pairs.filter(p => p && (p.a || p.left) && (p.b || p.right)).length >= 2;
    const hasBlankDots = /(\.{3,}|…|_{3,}|ـ{3,}|\(\s*\.\.\.\s*\))/.test(text);
    const hasBlankWord = Boolean(String(it.blankWord || it.blankAnswer || '').trim());
    const hasTfField = it.tfCorrect !== undefined && it.tfCorrect !== null && String(it.tfCorrect).trim() !== '';

    // ۱. تطبیق صریح بر اساس برچسب نوع (انگلیسی و فارسی)
    if (['mcq', 'multiple_choice', 'multiple-choice', 'multiplechoice', 'choice', 'test', 'چهارگزینه‌ای', 'چهارگزینه ای', 'تستی', 'چندگزینه‌ای'].includes(rawType)) {
      return hasOptions ? 'mcq' : (hasBlankDots ? 'blank' : 'desc');
    }
    if (['tf', 'true_false', 'true-false', 'truefalse', 'boolean', 'bool', 'صحیح/غلط', 'صحیح و غلط', 'صحیح غلط', 'ص/غ', 'درست/نادرست', 'درست و نادرست'].includes(rawType)) {
      return 'tf';
    }
    if (['blank', 'fill_blank', 'fill-blank', 'fill_in_the_blank', 'fill-in-the-blank', 'fillinblank', 'fill', 'cloze', 'gap', 'جاخالی', 'جای خالی', 'جای‌خالی', 'کامل کردنی', 'کامل‌کردنی'].includes(rawType)) {
      return 'blank';
    }
    if (['match', 'matching', 'pair', 'pairs', 'وصل‌کردنی', 'وصل کردنی', 'تطبیقی'].includes(rawType)) {
      return hasPairs ? 'match' : 'desc';
    }
    if (['desc', 'descriptive', 'essay', 'short_answer', 'short-answer', 'open', 'تشریحی', 'پاسخ کوتاه', 'پاسخ‌کوتاه'].includes(rawType)) {
      // حتی اگر مدل به اشتباه desc گذاشته ولی سؤال آشکارا جاخالی یا ص/غ یا تستی است، اصلاح کن:
      if (hasOptions) return 'mcq';
      if (hasPairs) return 'match';
      if (hasBlankDots || hasBlankWord) return 'blank';
      if (hasTfField) return 'tf';
      return 'desc';
    }

    // ۲. استنباط خودکار در صورت نبود یا نامشخص بودن فیلد type
    if (hasOptions) return 'mcq';
    if (hasPairs) return 'match';
    if (hasBlankDots || hasBlankWord) return 'blank';
    if (hasTfField || /\(?\s*(?:صحیح|درست)\s*[\/\-ـو]\s*(?:غلط|نادرست)\s*\)?/.test(text)) return 'tf';
    return 'desc';
  }

  function normalizeQuestionItemV1034(it, idx) {
    const t = classifyQuestionTypeV1034(it);
    const defS = t === 'tf' ? 0.25 : (t === 'mcq' || t === 'blank') ? 0.5 : (t === 'match' ? 1.0 : 1.5);
    let txt = cleanText(it.text || it.q || it.question || 'سؤال');

    // پاکسازی پیشوند شماره سؤال تکراری مثل «۱- » یا «5. » از ابتدای متن
    txt = txt.replace(/^\s*(?:\d+|[۰-۹]+)\s*[\.\-\)\:]\s*/, '').trim();

    // استانداردسازی جای خالی برای خوانایی بهتر در برگه A4
    if (t === 'blank') {
      txt = txt.replace(/\.{3,}|…|_{3,}/g, ' ................ ');
      txt = txt.replace(/\s{2,}/g, ' ').trim();
    }

    // پاکسازی برچسب‌های اضافه ص/غ از انتهای متن (چون خود برگه ◯ صحیح ◯ غلط می‌گذارد)
    if (t === 'tf') {
      txt = txt.replace(/\s*[\(\[]?\s*(?:صحیح|درست)\s*[\/\-ـو]\s*(?:غلط|نادرست)\s*[\)\]]?\s*$/u, '').trim();
    }

    const opts = Array.isArray(it.options) && it.options.length >= 2
      ? it.options.slice(0, 4).map(stripOptionPrefix)
      : ['گزینه ۱', 'گزینه ۲', 'گزینه ۳', 'گزینه ۴'];
    while (opts.length < 4) opts.push(`گزینه ${toFa(opts.length + 1)}`);

    let tfAns = 'صحیح';
    const rawTf = String(it.tfCorrect ?? it.answer ?? it.correct ?? '').trim().toLowerCase();
    if (['غلط', 'نادرست', 'false', '0', 'f', 'no'].includes(rawTf)) tfAns = 'غلط';

    const pairs = Array.isArray(it.pairs) && it.pairs.length >= 2
      ? it.pairs.map(p => ({ a: cleanText(p.a ?? p.left ?? ''), b: cleanText(p.b ?? p.right ?? '') }))
      : [{ a: 'مورد ۱', b: 'پاسخ الف' }, { a: 'مورد ۲', b: 'پاسخ ب' }];

    // جلوگیری از قرار گرفتن راهنماهای لو‌دهنده شماره صفحه در برگه امتحان
    let hintTxt = cleanText(it.hint || '');
    if (/صفحه\s*[۰-۹\d]+|پاراگراف/.test(hintTxt)) {
      hintTxt = '';
    }

    return {
      id: Date.now() + idx + Math.floor(Math.random() * 9999),
      type: t,
      text: txt,
      score: roundQuarter(it.score || defS),
      options: opts,
      correctIndex: Math.max(0, Math.min(3, Number(it.correctIndex) || 0)),
      tfCorrect: tfAns,
      blankWord: cleanText(it.blankWord || it.blankAnswer || ''),
      pairs,
      lines: Math.max(1, Math.min(6, Number(it.lines) || (t === 'desc' ? 2 : 1))),
      hint: hintTxt,
      explanation: cleanText(it.explanation || it.answerText || '')
    };
  }

  /**
   * گروه‌بندی پویا با شماره‌گذاری پیوسته (بخش اول، دوم، سوم...) و همگام‌سازی کامل با OMR
   */
  function buildGroupedSectionsV1034(qs, autoGroup) {
    if (!autoGroup) {
      return {
        sections: [{ title: '', type: 'all', items: qs.map((q, i) => ({ q, num: i + 1 })), sum: round2(qs.reduce((s, q) => s + (Number(q.score) || 0), 0)) }],
        ordered: qs.map((q, i) => ({ q, num: i + 1 }))
      };
    }
    const sections = [];
    const ordered = [];
    let num = 1;
    let secIdx = 0;

    SECTION_META.forEach(meta => {
      const list = qs.filter(q => q.type === meta.type);
      if (!list.length) return;
      const ordName = ORDINALS_FA[secIdx] || toFa(secIdx + 1);
      secIdx++;
      const items = list.map(q => {
        const entry = { q, num: num++ };
        ordered.push(entry);
        return entry;
      });
      const sum = round2(list.reduce((s, q) => s + (Number(q.score) || 0), 0));
      sections.push({
        type: meta.type,
        title: `بخش ${ordName}: ${meta.label}`,
        items,
        sum
      });
    });

    // هر سؤالی با نوع ناشناخته هم جا نماند
    const known = new Set(SECTION_META.map(m => m.type));
    const extras = qs.filter(q => !known.has(q.type));
    if (extras.length) {
      const ordName = ORDINALS_FA[secIdx] || toFa(secIdx + 1);
      const items = extras.map(q => {
        const entry = { q, num: num++ };
        ordered.push(entry);
        return entry;
      });
      sections.push({
        type: 'desc',
        title: `بخش ${ordName}: سایر سؤالات`,
        items,
        sum: round2(extras.reduce((s, q) => s + (Number(q.score) || 0), 0))
      });
    }

    return { sections, ordered };
  }

  window.V1034ExamEngine = {
    classifyQuestionType: classifyQuestionTypeV1034,
    normalizeQuestionItem: normalizeQuestionItemV1034,
    buildGroupedSections: buildGroupedSectionsV1034
  };

  function patchExamAppV1034() {
    if (!window.ExamApp || window.ExamApp._v1034Patched) return;
    window.ExamApp._v1034Patched = true;

    // ۱. ارتقای پرامپت رسمی آزمون‌ساز با اسکیما دقیق برای هر ۵ نوع سؤال
    window.ExamApp.buildExamPrompt = function(br = this.currentBranch, note = '') {
      const src = document.getElementById('aiPromptSource')?.value.trim()
        || document.getElementById('cachedPageText')?.value.trim()
        || this._lastExamSourceText
        || 'محتوای درس';
      const mcq = Math.max(0, Number(document.getElementById('aiCountMcq')?.value) || 0);
      const tf = Math.max(0, Number(document.getElementById('aiCountTf')?.value) || 0);
      const blank = Math.max(0, Number(document.getElementById('aiCountBlank')?.value) || 0);
      const match = Math.max(0, Number(document.getElementById('aiCountMatch')?.value) || 0);
      const desc = Math.max(0, Number(document.getElementById('aiCountDesc')?.value) || 0);
      const lvl = document.getElementById('aiLevel')?.value || 'استاندارد امتحانی';
      const target = roundQuarter(document.getElementById('aiTotalTarget')?.value || 10);
      const dur = Number(document.getElementById('aiExamDuration')?.value) || 20;

      return `یک آزمون رسمی، استاندارد و مفهومی برای «شعبه ${br}» با سطح «${lvl}» و زمان «${dur} دقیقه» طراحی کن که جمع بارم کل آن دقیقاً ${target} نمره باشد. ${note}

قوانین الزامی ساختار JSON:
۱. فیلد "type" برای هر سؤال باید دقیقاً یکی از این ۵ مقدار انگلیسی باشد (هیچ مقدار دیگری مجاز نیست):
   - "mcq" برای سؤال چهارگزینه‌ای (حتماً آرایه "options" با ۴ گزینه کوتاه و بدون پیشوند الف/ب و فیلد "correctIndex" از 0 تا 3)
   - "tf" برای سؤال صحیح و غلط (جمله خبری کامل + فیلد "tfCorrect": "صحیح" یا "غلط")
   - "blank" برای سؤال جای خالی (حتماً شامل "........" در متن سؤال + فیلد "blankWord": کلمه پاسخ)
   - "match" برای سؤال وصل‌کردنی (آرایه "pairs": [{"a":"...","b":"..."}])
   - "desc" برای سؤال تشریحی (فیلد "lines": 2 یا 3 + اجباری: پاسخ نمونه کامل و کلید نمره‌دهی دقیق در "explanation" تا تصحیح معلم و هوش مصنوعی کاملاً دقیق باشد)
۲. نمره هر سؤال مضرب رند 0.25 باشد و جمع کل بارم‌ها دقیقاً برابر ${target} شود.
۳. فیلد "hint" را خالی ("") بگذار؛ هرگز شماره صفحه یا پاراگراف کتاب را لو نده.
۴. پایه و نام درس را از متن یا تصویر تشخیص بده و در detectedGrade و detectedSubject بگذار.
۵. تعداد دقیق سؤالات: تستی=${mcq}، صحیح/غلط=${tf}، جای خالی=${blank}، وصل‌کردنی=${match}، تشریحی=${desc}.

منبع درس:
"${src.slice(0, 3400)}"

فقط و فقط یک آبجکت JSON معتبر بدون توضیح اضافه برگردان:
{"detectedGrade":"پایه هشتم","detectedSubject":"پیام‌های آسمان","questions":[{"type":"mcq","text":"...","score":0.5,"options":["...","...","...","..."],"correctIndex":0,"hint":"","explanation":"..."},{"type":"tf","text":"...","score":0.25,"tfCorrect":"صحیح","hint":"","explanation":"..."},{"type":"blank","text":"... ........ ...","score":0.5,"blankWord":"...","hint":"","explanation":"..."},{"type":"desc","text":"...","score":1.5,"lines":2,"hint":"","explanation":"..."}]}`;
    };

    // ۲. مفسر ضدخطا و ریشه‌ای parseAndAddQuestions (v13.0.116 — پشتیبانی از آرایه خالص، آبجکت و بازیابی قطعی JSON نیمه‌کاره)
    function extractQuestionsPayloadV1305(raw) {
      const isQObj = (it) => Boolean(it && typeof it === 'object' && !Array.isArray(it) && (it.text || it.q || it.question || it['صورت'] || it['متن']));
      const pullArr = (node) => {
        if (!node || typeof node !== 'object') return [];
        if (Array.isArray(node)) return node.filter(isQObj);
        for (const k of ['questions', 'items', 'list', 'سوالات', 'سؤالات']) {
          if (Array.isArray(node[k]) && node[k].some(isQObj)) return node[k].filter(isQObj);
        }
        for (const k of ['exam', 'data', 'result']) {
          if (node[k] && typeof node[k] === 'object') {
            const sub = pullArr(node[k]);
            if (sub.length) return sub;
          }
        }
        for (const v of Object.values(node)) {
          if (Array.isArray(v) && v.some(isQObj)) return v.filter(isQObj);
        }
        if (isQObj(node)) return [node];
        return [];
      };

      const meta = { detectedGrade: '', detectedSubject: '', detectedChapter: '', detectedLesson: '', detectedEvalTerm: '', detectedDifficulty: '' };
      const pullMetaFromObj = (obj) => {
        if (!obj || typeof obj !== 'object') return;
        const mObj = (obj.meta && typeof obj.meta === 'object') ? obj.meta : obj;
        if (!meta.detectedGrade && (mObj.grade || obj.detectedGrade)) meta.detectedGrade = String(mObj.grade || obj.detectedGrade || '').trim();
        if (!meta.detectedSubject && (mObj.subject || obj.detectedSubject)) meta.detectedSubject = String(mObj.subject || obj.detectedSubject || '').trim();
        if (!meta.detectedChapter && (mObj.chapter || obj.chapter)) meta.detectedChapter = String(mObj.chapter || obj.chapter || '').trim();
        if (!meta.detectedLesson && (mObj.lesson || obj.lesson)) meta.detectedLesson = String(mObj.lesson || obj.lesson || '').trim();
        if (!meta.detectedEvalTerm && (mObj.evalTerm || obj.evalTerm)) meta.detectedEvalTerm = String(mObj.evalTerm || obj.evalTerm || '').trim();
        if (!meta.detectedDifficulty && (mObj.difficulty || obj.difficulty)) meta.detectedDifficulty = String(mObj.difficulty || obj.difficulty || '').trim();
      };
      if (raw && typeof raw === 'object') {
        pullMetaFromObj(raw);
        return { ...meta, questions: pullArr(raw) };
      }

      const cleaned = String(raw || '')
        .replace(/<think>[\s\S]*?<\/think>/gi, '')
        .replace(/```json\s*/gi, '')
        .replace(/```\s*/g, '')
        .replace(/,\s*([\]}])/g, '$1')
        .trim();

      const gm = cleaned.match(/"detectedGrade"\s*:\s*"([^"]+)"/);
      const sm = cleaned.match(/"detectedSubject"\s*:\s*"([^"]+)"/);
      const cm = cleaned.match(/"chapter"\s*:\s*"([^"]+)"/);
      const lm = cleaned.match(/"lesson"\s*:\s*"([^"]+)"/);
      const tm = cleaned.match(/"evalTerm"\s*:\s*"([^"]+)"/);
      const dm = cleaned.match(/"difficulty"\s*:\s*"([^"]+)"/);
      if (gm) meta.detectedGrade = gm[1];
      if (sm) meta.detectedSubject = sm[1];
      if (cm) meta.detectedChapter = cm[1];
      if (lm) meta.detectedLesson = lm[1];
      if (tm) meta.detectedEvalTerm = tm[1];
      if (dm) meta.detectedDifficulty = dm[1];

      try {
        const direct = JSON.parse(cleaned);
        pullMetaFromObj(direct);
        const arr = pullArr(direct);
        if (arr.length) return { ...meta, questions: arr };
      } catch (_) {}

      const candidates = [];
      const om = cleaned.match(/\{[\s\S]*\}/);
      const am = cleaned.match(/\[[\s\S]*\]/);
      if (om) candidates.push(om[0]);
      if (am) candidates.push(am[0]);
      for (const cand of candidates) {
        try {
          const parsed = JSON.parse(cand.replace(/,\s*([\]}])/g, '$1'));
          pullMetaFromObj(parsed);
          const arr = pullArr(parsed);
          if (arr.length) return { ...meta, questions: arr };
        } catch (_) {}
      }

      const recovered = [];
      const qKeyIdx = cleaned.indexOf('"questions"');
      const scanStr = qKeyIdx >= 0 ? cleaned.slice(qKeyIdx) : cleaned;
      let depth = 0, inStr = false, escCh = false, objStart = -1;
      for (let idx = 0; idx < scanStr.length; idx++) {
        const ch = scanStr[idx];
        if (escCh) { escCh = false; continue; }
        if (ch === '\\') { escCh = true; continue; }
        if (ch === '"') { inStr = !inStr; continue; }
        if (inStr) continue;
        if (ch === '{') {
          if (depth === 0) objStart = idx;
          depth++;
        } else if (ch === '}') {
          depth--;
          if (depth === 0 && objStart >= 0) {
            const slice = scanStr.slice(objStart, idx + 1).replace(/,\s*([\]}])/g, '$1');
            try {
              const item = JSON.parse(slice);
              const subArr = pullArr(item);
              if (subArr.length) recovered.push(...subArr);
            } catch (_) {}
            objStart = -1;
          } else if (depth < 0) {
            depth = 0;
            objStart = -1;
          }
        }
      }
      if (recovered.length) return { ...meta, questions: recovered };

      if (typeof window.extractValidJsonFromAiText === 'function') {
        const gen = window.extractValidJsonFromAiText(cleaned, 'any');
        const arr = pullArr(gen);
        if (arr.length) return { ...meta, questions: arr };
      }

      return { ...meta, questions: [] };
    }
    window._extractQuestionsPayloadV1305 = extractQuestionsPayloadV1305;

    window.ExamApp.parseAndAddQuestions = function(raw, branch = this.currentBranch, replace = true) {
      try {
        const payload = extractQuestionsPayloadV1305(raw);
        if (payload.detectedGrade) this.state.header.grade = cleanText(payload.detectedGrade);
        if (payload.detectedSubject) this.state.header.subject = cleanText(payload.detectedSubject);
        const _selPgsV115 = (window.V1040PageBaromManager && typeof window.V1040PageBaromManager.getSelectedPages === 'function') ? window.V1040PageBaromManager.getSelectedPages() : [];
        const _qPgsV115 = (payload.questions || []).map(q => Number(q?.sourcePage || 0)).filter(n => Number.isFinite(n) && n > 0);
        const _allPgsV115 = Array.from(new Set([..._selPgsV115, ..._qPgsV115].map(Number).filter(n => Number.isFinite(n) && n > 0))).sort((a, b) => a - b);
        const _fmtPgRangeV115 = (nums) => {
          if (!nums.length) return '';
          if (nums.length === 1) return String(nums[0]);
          const isContig = nums.every((n, idx) => idx === 0 || n === nums[idx - 1] + 1);
          return isContig ? `${nums[0]} تا ${nums[nums.length - 1]}` : nums.join('، ');
        };
        const _uiDiffEl = document.getElementById('aiDifficulty');
        this.state.autoTaxonomy = {
          grade: cleanText(payload.detectedGrade || this.state.header?.grade || ''),
          subject: cleanText(payload.detectedSubject || this.state.header?.subject || ''),
          chapter: cleanText(payload.detectedChapter || ''),
          lesson: cleanText(payload.detectedLesson || ''),
          evalTerm: cleanText(payload.detectedEvalTerm || ''),
          difficulty: cleanText(payload.detectedDifficulty || _uiDiffEl?.value || ''),
          pages: _fmtPgRangeV115(_allPgsV115)
        };
        if (typeof this.syncHeaderToInputs === 'function') this.syncHeaderToInputs();

        const arr = payload.questions || [];
        if (!arr.length) throw new Error('سؤالی در پاسخ هوش مصنوعی یافت نشد؛ لطفاً دوباره امتحان کنید.');

        if (replace) this.state.branches[branch] = [];
        const targetList = this.getQuestions(branch);
        arr.forEach((it, i) => {
          const q = normalizeQuestionItemV1034(it, i);
          targetList.push(q);
          if (Array.isArray(this.state.backupPool)) this.state.backupPool.unshift({ ...q });
        });

        this.save();
        this.renderAll();
        return true;
      } catch (e) {
        if (typeof window.smartAlert === 'function') window.smartAlert('⚠️ ' + (e?.message || 'فرمت JSON معتبر نبود.'));
        else if (typeof toast === 'function') toast('⚠️ ' + (e?.message || 'فرمت JSON معتبر نبود.'));
        return false;
      }
    };

    // ۳. ارتقای buildSheetHTML: شماره‌گذاری پیوسته بخش‌ها (اول، دوم، سوم...) + همگام‌سازی کامل OMR + نمایش تمیز hint فقط وقتی متن دارد
    window.ExamApp.buildSheetHTML = function() {
      const h = this.state.header;
      const sw = this.state.switches;
      const isKey = this.sheetMode === 'key';
      const qs = this.getQuestions();
      const total = round2(qs.reduce((s, q) => s + (Number(q.score) || 0), 0));
      const { sections, ordered } = buildGroupedSectionsV1034(qs, !!sw.autoGroup);

      let omrHtml = '';
      if (sw.showOmr) {
        const omrItems = ordered.filter(it => it.q.type === 'mcq' || it.q.type === 'tf');
        if (omrItems.length) {
          omrHtml = `<div class="omr-box"><div class="omr-title"><span>🎯 جدول پاسخنامه مکانیزه — شعبه ${this.currentBranch}</span><span>گزینه صحیح را پر کنید</span></div><div class="omr-grid">${omrItems.map(({ q, num }) => q.type === 'mcq' ? `<div class="omr-cell"><b>${this.toFa(num)}</b><div class="omr-bubbles">${[0,1,2,3].map(i => `<span class="omr-b ${isKey && Number(q.correctIndex) === i ? 'filled' : ''}">${this.toFa(i + 1)}</span>`).join('')}</div></div>` : `<div class="omr-cell"><b>${this.toFa(num)}</b><div class="omr-bubbles"><span class="omr-b ${isKey && q.tfCorrect === 'صحیح' ? 'filled' : ''}">ص</span><span class="omr-b ${isKey && q.tfCorrect === 'غلط' ? 'filled' : ''}">غ</span></div></div>`).join('')}</div></div>`;
        }
      }

      let rowsHtml = '';
      if (!qs.length) {
        rowsHtml = `<tr><td colspan="3" style="text-align:center;padding:30px">سوالی ثبت نشده است.</td></tr>`;
      } else if (sw.autoGroup) {
        sections.forEach(sec => {
          const words = sec.type === 'blank' && sw.showWordBank ? sec.items.map(it => it.q.blankWord).filter(Boolean) : [];
          rowsHtml += `<tr class="section-row"><td colspan="2">◼ ${sec.title} ${words.length ? `<div class="word-bank-bar">📦 بانک کلمات: ( ${words.map(esc).join(' — ')} )</div>` : ''}</td><td style="text-align:center">${this.toFa(sec.sum)}</td></tr>`;
          sec.items.forEach(({ q, num }) => {
            rowsHtml += this.renderQuestionRowHTML(q, num, isKey);
          });
        });
      } else {
        ordered.forEach(({ q, num }) => {
          rowsHtml += this.renderQuestionRowHTML(q, num, isKey);
        });
      }

      return `${sw.showWatermark && h.watermark ? `<div class="sheet-watermark">${esc(h.watermark)}</div>` : ''}<div class="sheet-frame ${h.frame || 'frame-double'}"><div class="sheet-besmellah" contenteditable="true" onblur="ExamApp.onInlineHeaderEdit('god',this.innerText)">${esc(h.god)}</div>${sw.mandatoryNameWarn ? `<div class="mandatory-name-warning" contenteditable="true" onblur="ExamApp.onInlineHeaderEdit('mandatoryWarn',this.innerText)">${esc(h.mandatoryWarn)}</div>` : ''}<table class="official-header-table"><tr>${h.logo ? `<td rowspan="4" class="header-logo-cell"><img src="${h.logo}"></td>` : ''}<td colspan="2" class="official-title-cell"><span contenteditable="true" onblur="ExamApp.onInlineHeaderEdit('mainTitle',this.innerText)">${esc(h.mainTitle)}</span> — <span contenteditable="true" onblur="ExamApp.onInlineHeaderEdit('school',this.innerText)">${esc(h.school)}</span></td><td style="text-align:center;font-weight:900;background:#fff7ed">شعبه: ${this.currentBranch}</td></tr><tr><td><span class="h-lbl">${esc(h.lblName)}</span><span class="h-val" contenteditable="true"></span></td><td><span class="h-lbl">${esc(h.lblSubject)}</span><span class="h-val" contenteditable="true" onblur="ExamApp.onInlineHeaderEdit('subject',this.innerText)">${esc(h.subject)}</span></td><td><span class="h-lbl">${esc(h.lblDate)}</span><span class="h-val" contenteditable="true" onblur="ExamApp.onInlineHeaderEdit('date',this.innerText)">${esc(h.date)}</span></td></tr><tr><td><span class="h-lbl">${esc(h.lblGrade)}</span><span class="h-val" contenteditable="true" onblur="ExamApp.onInlineHeaderEdit('grade',this.innerText)">${esc(h.grade)}</span></td><td><span class="h-lbl">${esc(h.lblTime)}</span><span class="h-val" contenteditable="true" onblur="ExamApp.onInlineHeaderEdit('time',this.innerText)">${esc(h.time)}</span></td><td><span class="h-lbl">${esc(h.lblScore)}</span><span class="h-val">${this.toFa(total)} نمره</span></td></tr><tr><td><span class="h-lbl">${esc(h.lblFather)}</span><span class="h-val" contenteditable="true"></span></td><td><span class="h-lbl">${esc(h.lblTeacher)}</span><span class="h-val" contenteditable="true" onblur="ExamApp.onInlineHeaderEdit('teacher',this.innerText)">${esc(h.teacher)}</span></td><td><span class="h-lbl">${esc(h.lblYear)}</span><span class="h-val" contenteditable="true" onblur="ExamApp.onInlineHeaderEdit('year',this.innerText)">${esc(h.year)}</span></td></tr></table>${sw.showIntro && h.intro ? `<div class="intro-row-box" contenteditable="true" onblur="ExamApp.onInlineHeaderEdit('intro',this.innerText)">${esc(h.intro)}</div>` : ''}${omrHtml}<table class="exam-questions-table"><thead><tr><th style="width:32px">ردیف</th><th>شرح سوالات آزمون (شعبه ${this.currentBranch})</th><th style="width:50px">بارم</th></tr></thead><tbody>${rowsHtml}</tbody></table><div class="quick-add-bar"><button class="btn soft btn-sm" onclick="ExamApp.quickAddQuestionOnSheet('mcq')">+ تستی (۰.۵)</button><button class="btn soft btn-sm" onclick="ExamApp.quickAddQuestionOnSheet('tf')">+ ص/غ (۰.۲۵)</button><button class="btn soft btn-sm" onclick="ExamApp.quickAddQuestionOnSheet('blank')">+ جاخالی (۰.۵)</button><button class="btn soft btn-sm" onclick="ExamApp.quickAddQuestionOnSheet('desc')">+ تشریحی (۱.۵)</button></div>${sw.showOutro ? `<div class="sheet-bottom-bar"><span contenteditable="true" onblur="ExamApp.onInlineHeaderEdit('outro',this.innerText)">${esc(h.outro)}</span><span style="font-size:0.78em;color:#475569;font-weight:700">🎓 طراحی‌شده با سامانه هوشمند «دانش‌آموز من»</span><span>جمع بارم: ${this.toFa(total)} نمره</span></div>` : `<div style="text-align:left;font-size:9px;color:#64748b;margin-top:3px">🎓 طراحی‌شده با سامانه «دانش‌آموز من»</div>`}</div>`;
    };

    // ۴. نمایش hint فقط در صورت غیرخالی بودن (بدون متن پیش‌فرض مزاحم روی هر سؤال)
    const origRenderRow = window.ExamApp.renderQuestionRowHTML.bind(window.ExamApp);
    window.ExamApp.renderQuestionRowHTML = function(q, rowNumber, isKey) {
      const prevShowHints = this.state?.switches?.showQuestionHints;
      if (prevShowHints && (!q.hint || !String(q.hint).trim())) {
        this.state.switches.showQuestionHints = false;
        try { return origRenderRow(q, rowNumber, isKey); }
        finally { this.state.switches.showQuestionHints = prevShowHints; }
      }
      return origRenderRow(q, rowNumber, isKey);
    };

    // رفرش تمیز برگه فعلی اگر سوالی باز باشد
    try {
      if (this.getQuestions && this.getQuestions().length) {
        this.renderAll();
      }
    } catch (_) {}
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(patchExamAppV1034, 240));
  } else {
    setTimeout(patchExamAppV1034, 240);
  }
})();
;

/* --- Block #38 (id="v1035SmartCoordinatedExamModule") --- */
(function() {
  'use strict';

  const NOISE_LINE_RE = /(?:وزارت آموزش و پرورش|سازمان پژوهش و برنامه‌ریزی|شابک|ISBN|ناشر|چاپ اول|چاپ دوم|چاپ سوم|دفتر تألیف|کد کتاب|قیمت:|فهرست مطالب|مؤلفان|گروه تألیف|دوره اول متوسطه|دوره دوم متوسطه|پایه\s+(?:هفتم|هشتم|نهم|دهم|یازدهم|دوازدهم)\s+دوره)/i;

  const IRRELEVANT_Q_RE = /(?:کتاب\s+[«"']?[^»"'\n]{2,40}[»"']?\s+مربوط به پایه|این کتاب متعلق به پایه|شماره صفحه|چند صفحه دارد|نام ناشر|شابک کتاب|مؤلفان این کتاب|دوره اول متوسطه است|دوره دوم متوسطه است)/i;

  function cleanNoiseFromPageText(rawText) {
    const lines = String(rawText || '')
      .split(/\r?\n/)
      .map(l => l.trim())
      .filter(l => {
        if (!l || l.length < 4) return false;
        if (/^[۰-۹\d\s\-–—]+$/.test(l)) return false; // فقط شماره صفحه
        if (NOISE_LINE_RE.test(l)) return false;
        return true;
      });
    return lines.join('\n').trim();
  }

  /**
   * نمونه‌برداری متوازن و هوشمند از صفحات زیاد بدون افتادن در جلد/فهرست یا بریده شدن صفحات پایانی
   */
  function prepareSmartExamSourceV1035(rawSrc, maxTotalChars = 7200) {
    const text = String(rawSrc || '').trim();
    if (!text) return 'محتوای درس';

    // اگر متن دارای جداکننده صفحات کتاب باشد (مثلاً --- صفحه ۵ --- یا [صفحه ۵])، بودجه را متوازن بین همه صفحات تقسیم کن
    const pageChunks = text.split(/(?=(?:---\s*صفحه|\[صفحه|صفحه\s+[۰-۹\d]+\s*:))/g)
      .map(ch => cleanNoiseFromPageText(ch))
      .filter(ch => ch.length >= 25);

    if (pageChunks.length > 1) {
      const perPage = Math.max(260, Math.floor(maxTotalChars / pageChunks.length));
      return pageChunks
        .map(ch => ch.length > perPage ? (ch.slice(0, perPage).trim() + ' ...') : ch)
        .join('\n\n')
        .slice(0, maxTotalChars);
    }

    const cleaned = cleanNoiseFromPageText(text);
    if (cleaned.length <= maxTotalChars) return cleaned || text.slice(0, maxTotalChars);

    // اگر متن پیوسته و بسیار طولانی است، از ابتدا، میانه و انتهای متن نمونه‌برداری متوازن کن
    const part = Math.floor(maxTotalChars / 3);
    const midStart = Math.max(part, Math.floor((cleaned.length - part) / 2));
    return (
      cleaned.slice(0, part).trim() +
      '\n...\n' +
      cleaned.slice(midStart, midStart + part).trim() +
      '\n...\n' +
      cleaned.slice(cleaned.length - part).trim()
    );
  }

  function isIrrelevantExamQuestionV1035(q) {
    const txt = String(q?.text || q?.q || '').trim();
    if (!txt || txt.length < 8) return true;
    return IRRELEVANT_Q_RE.test(txt);
  }

  function getLevelRubricV1035(lvl) {
    const v = String(lvl || '').trim();
    if (v.includes('ساده') || v.includes('آسان')) {
      return {
        name: 'ساده (۵ از ۱۰)',
        score: '5/10',
        guide: `سطح دشواری «ساده — دقیقاً ۵ از ۱۰» (اعمال الزامی روی همه ۵ نوع سؤال):
   - تستی (mcq): سنجش فهم پایه و دقیق متن درس؛ ممنوعیت سؤالات بدیهی که بدون خواندن کتاب قابل حدس باشند؛ هر ۴ گزینه از اصطلاحات واقعی خود درس و هم‌طول باشند (بدون گزینه خنده‌دار یا بی‌ربط).
   - صحیح و غلط (tf): جملات علمی دقیق از مفاهیم اصلی درس (نه جملات تابلو)؛ در موارد غلط یک کلیدواژه مفهومی تغییر داده شود.
   - جای خالی (blank): حذف کلیدواژه علمی یا مفهومی اصلی جمله (نه کلمات بدیهی و حروف اضافه).
   - وصل‌کردنی (match): پیوند اصطلاحات، مفاهیم و تعاریف اصلی درس با موارد هم‌خانواده.
   - تشریحی (desc): تعریف، توضیح یا بیان روشن یک مفهوم اصلی درس همراه با کلید نمره‌دهی دقیق.`
      };
    }
    if (v.includes('سخت')) {
      return {
        name: 'سخت / پیشرفته (۱۰ از ۱۰)',
        score: '10/10',
        guide: `سطح دشواری «سخت — دقیقاً ۱۰ از ۱۰ (تیزهوشان، المپیادی و کاملاً چالشی)» (اعمال الزامی روی همه ۵ نوع سؤال):
   - ممنوعیت مطلق کپی عینی جمله کتاب و ممنوعیت سؤالات حفظی سطحی در تمام انواع سؤالات!
   - تستی (mcq): ۱۰۰٪ ترکیبی (پیوند چند بخش مختلف درس)، استدلالی، تحلیل موقعیت جدید یا چندموردی («چند مورد صحیح است؟» / «کدام گزینه نقض‌کننده است؟»)؛ هر ۴ گزینه کاملاً هم‌وزن، هم‌طول و علمی با دام‌های آموزشی ظریف.
   - صحیح و غلط (tf): گزاره‌های ترکیبی دو‌بخشی یا استثناءدار که کوچک‌ترین بی‌دقتی مفهومی پاسخ آن را تغییر می‌دهد.
   - جای خالی (blank): جملات بازنویسی‌شده استنتاجی و ترکیبی که پر کردن آن نیازمند درک عمیق رابطه مفاهیم است.
   - وصل‌کردنی (match): اتصال مفاهیم عمیق، علت‌ها و مصداق‌های جدید با شباهت ظاهری بالا برای سنجش تشخیص دقیق.
   - تشریحی (desc): سناریو یا مسئله جدید، مقایسه و نقد عمیق یا استدلال چندمرحله‌ای همراه با کلید نمره‌دهی دقیق و جزئی.`
      };
    }
    return {
      name: 'متوسط / استاندارد (۸ از ۱۰)',
      score: '8/10',
      guide: `سطح دشواری «متوسط / استاندارد — دقیقاً ۸ از ۱۰ (مفهومی، جدی و امتحانی برتر)» (اعمال الزامی روی همه ۵ نوع سؤال):
   - ممنوعیت مطلق سؤالات حفظی سطحی و تک‌جمله‌ای («چه کسی؟ کجا؟ چه چیزی هدیه داد؟»).
   - تستی (mcq): حداقل ۷۰٪ مفهومی، علت‌ومعلولی، مقایسه‌ای یا کاربردی در موقعیت واقعی؛ هر ۴ گزینه هم‌طول، علمی و نزدیک به هم (حداقل ۲ گزینه انحرافی فریبنده برای دانش‌آموزی که سطحی خوانده؛ هرگز گزینه صحیح همیشه طولانی‌ترین نباشد).
   - صحیح و غلط (tf): جملات مفهومی و استنباطی نیازمند دقت واقعی در متن و روابط درس (نه صرفاً منفی کردن یک فعل ساده).
   - جای خالی (blank): جملات بازنویسی‌شده مفهومی (نه کپی خط‌به‌خط کتاب) که دانش‌آموز باید مفهوم درست را استنباط کند.
   - وصل‌کردنی (match): اتصال مفهوم/علت به نتیجه، مصداق واقعی یا پیام اصلی (نه صرفاً دو نیمه از یک جمله کتاب).
   - تشریحی (desc): سؤالات «چرا و چگونه؟»، مقایسه دو مفهوم یا تحلیل یک موقعیت کاربردی همراه با کلید نمره‌دهی شفاف.`
    };
  }

  window.V1035ExamIntelligence = {
    cleanNoiseFromPageText,
    prepareSmartExamSource: prepareSmartExamSourceV1035,
    isIrrelevantQuestion: isIrrelevantExamQuestionV1035,
    getLevelRubric: getLevelRubricV1035
  };

  function patchExamIntelligenceV1035() {
    if (!window.ExamApp || window.ExamApp._v1035Patched) return;
    window.ExamApp._v1035Patched = true;

    const origBuildPrompt = window.ExamApp.buildExamPrompt.bind(window.ExamApp);
    const origParse = window.ExamApp.parseAndAddQuestions.bind(window.ExamApp);

    // ۱. ارتقای پرامپت به استاندارد آزمون‌های هماهنگ + نمونه‌برداری متوازن از صفحات زیاد
    window.ExamApp.buildExamPrompt = function(br = this.currentBranch, note = '') {
      // اگر صفحات متعددی از کتاب انتخاب شده، متن تمیز و متوازن همه آن‌ها را جمع‌آوری کن
      let combinedSrc = document.getElementById('aiPromptSource')?.value.trim()
        || document.getElementById('cachedPageText')?.value.trim()
        || this._lastExamSourceText
        || '';

      // اتصال به کتاب بخش آموزش حذف شد؛ فقط منبع و صفحات انتخاب‌شده خود آزمون‌ساز بررسی می‌شود.

      const smartSrc = prepareSmartExamSourceV1035(combinedSrc, 7200);
      const mcq = Math.max(0, Number(document.getElementById('aiCountMcq')?.value) || 0);
      const tf = Math.max(0, Number(document.getElementById('aiCountTf')?.value) || 0);
      const blank = Math.max(0, Number(document.getElementById('aiCountBlank')?.value) || 0);
      const match = Math.max(0, Number(document.getElementById('aiCountMatch')?.value) || 0);
      const desc = Math.max(0, Number(document.getElementById('aiCountDesc')?.value) || 0);
      const lvlRaw = document.getElementById('aiLevel')?.value || 'استاندارد';
      const rubric = getLevelRubricV1035(lvlRaw);
      const target = typeof this.roundToQuarter === 'function'
        ? this.roundToQuarter(document.getElementById('aiTotalTarget')?.value || 10)
        : (Number(document.getElementById('aiTotalTarget')?.value) || 10);
      const dur = Number(document.getElementById('aiExamDuration')?.value) || 20;

      return `تو یک طراح ارشد آزمون‌های هماهنگ استانی و کشوری آموزش و پرورش ایران هستی.
یک آزمون رسمی، دقیق و استاندارد برای «شعبه ${br}» در سطح «${rubric.name}» و زمان «${dur} دقیقه» طراحی کن که جمع بارم کل آن دقیقاً ${target} نمره باشد. ${note}

گام اول (تحلیل هوشمند قبل از طرح سؤال):
۱. ابتدا با دقت نوع درس و پایه تحصیلی را از متن/تصاویر تشخیص بده و دقیقاً مطابق سبک و تیپ سؤالات «آزمون‌های هماهنگ آموزش و پرورش» همان درس عمل کن (اگر به جستجوی وب دسترسی داری، از الگوی نمونه سؤالات هماهنگ رسمی همین درس و پایه الهام بگیر):
   - پیام‌های آسمان: تمرکز بر آیات و ترجمه، پیام آیات، احکام و مفاهیم اصلی درس (نه جزئیات بی‌ارزش داستان).
   - عربی: ترجمه دقیق، قواعد، مترادف/متضاد و درک مطلب.
   - علوم و ریاضی: مفاهیم کلیدی، استدلال علمی، روابط و حل مسئله.
   - فارسی: معنی واژگان، آرایه‌های ادبی، دستور زبان و درک مطلب.
   - مطالعات اجتماعی و زبان انگلیسی: مفاهیم اصلی، کاربردی و ساختار رسمی هماهنگ.
۲. سطح دشواری الزامی (معیار عددی ${rubric.score}):
${rubric.guide}
   - نمونه تفاوت کیفیت (الگوی اجباری برای همه انواع سؤال):
     * ❌ بد و ممنوع (سطح ۲/۱۰): «امیرالمؤمنین علاوه بر زره چه چیزی هدیه داد؟ الف) شمشیر ب) سپر ج) اسب د) خانه» (صرفاً حفظ جزئیات بی‌ارزش با گزینه‌های تابلو).
     * ✅ خوب (سطح ۸/۱۰ و ۱۰/۱۰): «در ماجرای دادگاه امیرالمؤمنین و مرد مسیحی، کدام عامل بیشترین نقش را در تغییر نگرش مرد مسیحی داشت و در کدام موقعیت امروزی دقیقاً همان اصل رعایت شده است؟» (سنجش فهم عمیق + کاربرد در موقعیت واقعی با ۴ گزینه هم‌وزن و علمی).
   - قانون ضدحدس (برای همه انواع سؤال): طول گزینه درست نباید به شکل تکراری از بقیه گزینه‌ها بیشتر باشد؛ هیچ گزینه بی‌ربط، خنده‌دار یا خارج از منطق درس مجاز نیست.
۳. پوشش متوازن همه صفحات انتخاب‌شده: سؤالات را به‌صورت هوشمند و متعادل بین تمام بخش‌ها و صفحات مهم منبع پخش کن؛ فقط از یک صفحه یا یک پاراگراف سؤال نده.
۴. خط قرمز مطلق (ممنوعیت سؤالات نامربوط و بی‌ربط):
   - هرگز از روی جلد کتاب، نام کتاب، پایه تحصیلی کتاب (مثل «کتاب پیام‌های آسمان مربوط به پایه هفتم است»)، فهرست، نام مؤلفان، شابک، ناشر یا شماره صفحه سؤال طرح نکن.
   - هرگز جملات ناقص، مبهم یا بی‌ارزش امتحانی نساز؛ هر سؤال باید یک هدف آموزشی واقعی را بسنجد.

قوانین الزامی ساختار JSON:
۱. فیلد "type" برای هر سؤال باید دقیقاً یکی از این ۵ مقدار انگلیسی باشد:
   - "mcq" (چهارگزینه‌ای با آرایه "options" دارای ۴ گزینه کوتاه بدون پیشوند الف/ب + "correctIndex" از 0 تا 3)
   - "tf" (صحیح و غلط: جمله خبری علمی کامل + "tfCorrect": "صحیح" یا "غلط")
   - "blank" (جای خالی: شامل "........" در متن سؤال + "blankWord": کلمه پاسخ)
   - "match" (وصل‌کردنی: آرایه "pairs": [{"a":"...","b":"..."}])
   - "desc" (تشریحی: "lines": 2 یا 3 + اجباری: پاسخ نمونه کامل و کلید نمره‌دهی دقیق در "explanation")
۲. نمره هر سؤال مضرب رند 0.25 باشد و جمع کل دقیقاً برابر ${target} شود.
۳. فیلد "hint" را خالی ("") بگذار و هرگز شماره صفحه را لو نده.
۴. تعداد دقیق سؤالات: تستی=${mcq}، صحیح/غلط=${tf}، جای خالی=${blank}، وصل‌کردنی=${match}، تشریحی=${desc}.

محتوای پالایش‌شده صفحات انتخابی درس:
"${smartSrc}"

فقط و فقط یک آبجکت JSON معتبر بدون توضیح اضافه برگردان:
{"detectedGrade":"پایه هفتم","detectedSubject":"پیام‌های آسمان","questions":[{"type":"mcq","text":"...","score":0.5,"options":["...","...","...","..."],"correctIndex":0,"hint":"","explanation":"..."},{"type":"tf","text":"...","score":0.25,"tfCorrect":"صحیح","hint":"","explanation":"..."},{"type":"blank","text":"... ........ ...","score":0.5,"blankWord":"...","hint":"","explanation":"..."},{"type":"desc","text":"...","score":1.5,"lines":2,"hint":"","explanation":"..."}]}`;
    };

    // ۲. فیلتر هوشمند سؤالات نامربوط پس از دریافت خروجی هوش مصنوعی
    window.ExamApp.parseAndAddQuestions = function(raw, branch = this.currentBranch, replace = true) {
      const ok = origParse(raw, branch, replace);
      if (ok) {
        const list = this.getQuestions(branch);
        const before = list.length;
        const filtered = list.filter(q => !isIrrelevantExamQuestionV1035(q));
        if (filtered.length > 0 && filtered.length < before) {
          this.state.branches[branch] = filtered;
          this.save();
          this.renderAll();
          if (typeof toast === 'function') {
            toast(`🛡️ ${before - filtered.length} سؤال نامربوط (جلد/شناسنامه کتاب) به‌صورت خودکار حذف شد.`);
          }
        }
      }
      return ok;
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(patchExamIntelligenceV1035, 280));
  } else {
    setTimeout(patchExamIntelligenceV1035, 280);
  }
})();
;

/* --- Block #39 (id="v1037StratifiedAndLiveReplaceModule") --- */
(function() {
  'use strict';

  /**
   * انتخاب یکنواخت و پراکنده صفحات در کل بازه انتخاب‌شده (ابتدا، میانه و انتها)
   */
  function pickSpreadPagesV1037(sortedPages, maxCount) {
    const arr = Array.from(new Set((sortedPages || []).map(Number).filter(n => Number.isFinite(n) && n >= 1))).sort((a, b) => a - b);
    if (arr.length <= maxCount) return arr;
    if (maxCount <= 1) return [arr[0]];
    const picked = [];
    const step = (arr.length - 1) / (maxCount - 1);
    for (let i = 0; i < maxCount; i++) {
      const idx = Math.round(i * step);
      const val = arr[Math.min(arr.length - 1, Math.max(0, idx))];
      if (!picked.includes(val)) picked.push(val);
    }
    return picked;
  }

  function normQKey(txt) {
    return String(txt || '')
      .normalize('NFKC')
      .replace(/[يى]/g, 'ی')
      .replace(/ك/g, 'ک')
      .replace(/[^\u0600-\u06FFa-zA-Z0-9]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function deduplicateQuestionsV1037(list) {
    const seen = new Set();
    const out = [];
    for (const q of (list || [])) {
      const k = normQKey(q?.text);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      out.push(q);
    }
    return out;
  }

  window.V1037ExamDistribution = {
    pickSpreadPages: pickSpreadPagesV1037,
    deduplicateQuestions: deduplicateQuestionsV1037
  };

  function patchExamV1037() {
    if (!window.ExamApp || window.ExamApp._v1037Patched) return;
    window.ExamApp._v1037Patched = true;

    const origParse = window.ExamApp.parseAndAddQuestions.bind(window.ExamApp);

    // ۱. حذف خودکار سؤالات تکراری پس از تولید
    window.ExamApp.parseAndAddQuestions = function(raw, branch = this.currentBranch, replace = true) {
      const ok = origParse(raw, branch, replace);
      if (ok) {
        const list = this.getQuestions(branch);
        const deduped = deduplicateQuestionsV1037(list);
        if (deduped.length < list.length) {
          this.state.branches[branch] = deduped;
          this.save();
          this.renderAll();
        }
      }
      return ok;
    };

    // ۲. بازنویسی generateQuestionsByAI برای پوشش واقعی، تازه و پراکنده همه صفحات انتخابی (بدون گیر کردن روی صفحه اول یا کش قدیمی)
    window.ExamApp.generateQuestionsByAI = async function() {
      const btn = document.getElementById('btnRunAi');
      const oldHtml = btn ? btn.innerHTML : '';
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = '⏳ در حال بررسی پراکنده صفحات انتخابی و طراحی آزمون...';
      }
      try {
        const allSelected = (this.selectedPdfPages && this.selectedPdfPages.size > 0)
          ? [...this.selectedPdfPages].sort((a, b) => a - b)
          : [];

        let spreadNote = '';
        if (allSelected.length > 0 && this.pdfDoc) {
          const textPages = pickSpreadPagesV1037(allSelected, 24);
          const visionPages = new Set(pickSpreadPagesV1037(allSelected, 5));
          const freshImgs = [];
          const pageChunks = [];

          for (const p of textPages) {
            if (p < 1 || p > this.pdfDoc.numPages) continue;
            try {
              const page = await this.pdfDoc.getPage(p);
              const tc = await page.getTextContent();
              let cleanP = window.TeachAssistant && typeof window.TeachAssistant.cleanPersianPdfText === 'function'
                ? window.TeachAssistant.cleanPersianPdfText(tc.items)
                : (typeof window.repairSpacedPersianText === 'function'
                    ? window.repairSpacedPersianText(tc.items.map(i => i.str).join(' '))
                    : tc.items.map(i => i.str).join(' '));
              if (window.V1035ExamIntelligence) {
                cleanP = window.V1035ExamIntelligence.cleanNoiseFromPageText(cleanP);
              }
              if (cleanP && cleanP.length >= 20) {
                pageChunks.push(`--- صفحه ${p} ---\n${cleanP}`);
              }
              if (visionPages.has(p)) {
                const vp = page.getViewport({ scale: 1.15 });
                const c = document.createElement('canvas');
                c.width = Math.floor(vp.width);
                c.height = Math.floor(vp.height);
                await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
                freshImgs.push({ mimeType: 'image/jpeg', base64: c.toDataURL('image/jpeg', 0.78).split(',')[1] });
              }
            } catch (_) {}
          }

          const perPageCharBudget = Math.max(450, Math.floor(8800 / Math.max(1, allEduPagesForText.length)));
          allEduPagesForText.forEach(ep => {
            const t = String(ep.text || '').trim();
            if (t.length >= 15) {
              pageChunks.push(`--- صفحه ${ep.page} ---\n${t.length > perPageCharBudget ? (t.slice(0, perPageCharBudget).trim() + ' ...') : t}`);
            }
          });
          this.tempAiImages = freshImgs;
          this._v1037PageChunks = pageChunks;
          this._lastExamSourceText = pageChunks.join('\n\n');
          spreadNote = `\nتوزیع الزامی و پراکنده صفحات: معلم ${allSelected.length} صفحه (از صفحه ${allSelected[0]} تا ${allSelected[allSelected.length - 1]}) را انتخاب کرده است. سؤالات را به‌صورت کاملاً پراکنده و متعادل بین تمام صفحات و درس‌های ارائه‌شده پخش کن؛ از یک صفحه بیش از ۱ تا ۲ سؤال نده و هیچ دو سؤالی تکراری یا هم‌معنا نباشد.`;
        }

        const prompt = this.buildExamPrompt(this.currentBranch, spreadNote);
        if (window.DamProgress) window.DamProgress.update(34, 'ارسال به سرور هوش مصنوعی و طراحی سؤالات (تا ۹۰ ثانیه)...');
        if (userCancelled) throw new Error('USER_CANCELLED');
        const raw = await this.callArgonAI(prompt, this.tempAiImages || [], aiCancelCtrl ? { signal: aiCancelCtrl.signal } : {});
        if (window.DamProgress) window.DamProgress.update(82, 'پارس و تراز کردن سؤالات و بارم‌بندی...');
        if (this.parseAndAddQuestions(raw, this.currentBranch, this.state.switches.clearBeforeAi)) {
          this.balanceScoresTo();
          const targetPagesFit = Number(document.getElementById('aiTargetPages')?.value ?? 1);
          if (targetPagesFit > 0 && typeof this.fitSheetToPages === 'function') {
            this.fitSheetToPages(targetPagesFit);
          }
          if (typeof this.autoSyncToOnlineExam === 'function') {
            this.autoSyncToOnlineExam(false);
          }
          this.openTab('preview', document.getElementById('mobPreviewTabBtn'));
          if (typeof toast === 'function') toast('✅ آزمون استاندارد و پراکنده از همه صفحات انتخابی طراحی شد ✨');
        }
      } catch (e) {
        if (window.DamProgress) window.DamProgress.fail();
        const em = String(e?.faError || e?.message || e || '');
        if (!userCancelled && em !== 'USER_CANCELLED' && e?.name !== 'AbortError') {
          if (typeof openModal === 'function') {
            const det = Array.isArray(e?.detailErrors) && e.detailErrors.length
              ? `<div style="margin-top:8px;padding:6px 9px;border-radius:9px;background:var(--panel);border:1px dashed var(--border);font-size:10.5px;color:var(--muted);direction:ltr;text-align:left;word-break:break-all">${e.detailErrors.slice(0, 4).map(x => String(x).replace(/[<>&]/g, '')).join(' • ')}</div>`
              : '';
            const safeMsg = em.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            openModal(`
              <div style="text-align:center;padding:8px 4px">
                <div style="width:52px;height:52px;margin:0 auto 10px;border-radius:16px;background:linear-gradient(135deg,#f97316,#ea580c);color:#fff;display:flex;align-items:center;justify-content:center;font-size:24px;box-shadow:0 8px 20px rgba(234,88,12,0.28)">🛡️</div>
                <h3 style="margin:0 0 8px;font-size:15px;font-weight:900;color:var(--text)">حفظ کیفیت و اعتبار برگه امتحانی</h3>
                <p style="margin:0 0 10px;font-size:12.5px;line-height:1.85;color:var(--text);background:var(--panel);border:1px solid var(--border);border-radius:12px;padding:10px 12px;text-align:right">${safeMsg}</p>
                ${det}
                <div style="display:flex;gap:8px;margin-top:14px">
                  <button type="button" class="btn primary" style="flex:1" onclick="closeModal();ExamApp.generateQuestionsByAI()">🔄 تلاش مجدد با جمنای</button>
                  <button type="button" class="btn gray" onclick="closeModal()">بستن</button>
                </div>
              </div>
            `);
          } else if (typeof toast === 'function') {
            toast('🛡️ ' + em);
          }
        }
      } finally {
        if (window.DamProgress) setTimeout(() => window.DamProgress.hide(), 450);
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = oldHtml;
        }
      }
    };

    // ۳. جایگزینی زنده تک‌سؤال مستقیم از هوش مصنوعی (بدون استفاده از سؤالات تکراری حافظه)
    window.ExamApp._v1037ReplaceCursor = 0;
    window.ExamApp.replaceQuestionSmart = async function(qId) {
      const list = this.getQuestions();
      const idx = list.findIndex(x => x.id === qId);
      if (idx === -1) return;
      const oldQ = list[idx];
      const lvl = document.getElementById('aiLevel')?.value || 'استاندارد';
      const existingList = list.map((x, i) => `${i + 1}. ${x.text}`).join('\n');

      // انتخاب چرخشی یک بخش تازه از صفحات انتخاب‌شده تا سؤال جدید تکراری نباشد
      let srcSlice = '';
      if (Array.isArray(this._v1037PageChunks) && this._v1037PageChunks.length) {
        const startIdx = (this._v1037ReplaceCursor++) % this._v1037PageChunks.length;
        const picked = [];
        for (let k = 0; k < Math.min(3, this._v1037PageChunks.length); k++) {
          picked.push(this._v1037PageChunks[(startIdx + k) % this._v1037PageChunks.length]);
        }
        srcSlice = picked.join('\n\n').slice(0, 3200);
      } else {
        srcSlice = String(this._lastExamSourceText || '').slice(0, 3200);
      }

      if (typeof toast === 'function') toast('⏳ در حال دریافت سؤال جایگزین جدید از هوش مصنوعی...');

      const typeNames = {
        mcq: 'چهارگزینه‌ای ("mcq" با ۴ گزینه کوتاه و correctIndex)',
        tf: 'صحیح و غلط ("tf" با tfCorrect: "صحیح" یا "غلط")',
        blank: 'جای خالی ("blank" دارای ........ و blankWord)',
        match: 'وصل‌کردنی ("match" با آرایه pairs)',
        desc: 'تشریحی ("desc" با lines و explanation)'
      };

      const singlePrompt = `یک سؤال امتحانی جدید، استاندارد (در سبک آزمون‌های هماهنگ) و کاملاً متفاوت برای جایگزینی در درس «${this.state.header.subject || 'درس'}» پایه «${this.state.header.grade || ''}» در سطح «${lvl}» طراحی کن.
نوع الزامی سؤال: ${typeNames[oldQ.type] || oldQ.type}
بارم الزامی: ${oldQ.score}
قوانین مهم:
۱. این سؤال نباید شبیه یا تکراری با هیچ‌کدام از سؤالات فعلی زیر باشد:
${existingList}
۲. هرگز از جلد کتاب، نام کتاب، پایه یا شماره صفحه سؤال نده و فیلد hint را خالی ("") بگذار.
منبع درس:
"${srcSlice}"
فقط یک آبجکت JSON معتبر برگردان:
{"type":"${oldQ.type}","text":"...","score":${oldQ.score},"options":["...","...","...","..."],"correctIndex":0,"tfCorrect":"صحیح","blankWord":"...","lines":${oldQ.lines || 2},"hint":"","explanation":"..."}`;

      try {
        const imgs = Array.isArray(this.tempAiImages) ? this.tempAiImages.slice(0, 2) : [];
        const raw = await this.callArgonAI(singlePrompt, imgs);
        let parsed = null;
        if (typeof window.extractValidJsonFromAiText === 'function') {
          parsed = window.extractValidJsonFromAiText(raw, 'any');
        }
        if (!parsed && typeof raw === 'string') {
          const cleaned = raw.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
          const m = cleaned.match(/\{[\s\S]*\}/);
          if (m) parsed = JSON.parse(m[0]);
        }
        const rawQ = parsed?.questions?.[0] || (Array.isArray(parsed) ? parsed[0] : parsed);
        if (!rawQ || !rawQ.text) throw new Error('پاسخ معتبر از هوش مصنوعی دریافت نشد.');

        rawQ.type = oldQ.type;
        rawQ.score = oldQ.score;
        const normalized = window.V1034ExamEngine
          ? window.V1034ExamEngine.normalizeQuestionItem(rawQ, idx)
          : { ...oldQ, ...rawQ, id: Date.now() };
        normalized.type = oldQ.type;
        normalized.score = oldQ.score;

        list[idx] = normalized;
        this.save();
        this.renderAll();
        if (typeof toast === 'function') toast('✅ سؤال جدید به‌صورت زنده از هوش مصنوعی جایگزین شد ✨');
      } catch (err) {
        if (typeof toast === 'function') toast('⚠️ خطا در دریافت سؤال جایگزین زنده: ' + (err?.message || 'اتصال برقرار نشد'));
      }
    };

    window.ExamApp.handleQuestionDelete = async function(qId, force = false) {
      if (!force) {
        return await this.replaceQuestionSmart(qId);
      }
      const list = this.getQuestions();
      const idx = list.findIndex(x => x.id === qId);
      if (idx !== -1) {
        list.splice(idx, 1);
        this.save();
        this.renderAll();
        if (typeof toast === 'function') toast('🗑️ سؤال حذف شد.');
      }
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(patchExamV1037, 320));
  } else {
    setTimeout(patchExamV1037, 320);
  }
})();
;

/* --- Block #40 (id="v1038ExamProToolsModule") --- */
(function() {
  'use strict';

      function normWords(txt) {
    return String(txt || '')
      .normalize('NFKC')
      .replace(/[يى]/g, 'ی')
      .replace(/ك/g, 'ک')
      .replace(/[^\u0600-\u06FFa-zA-Z0-9]+/g, ' ')
      .split(/\s+/)
      .filter(w => w.length >= 3);
  }

  /**
   * تشخیص هوشمند شماره صفحه منبع سؤال از روی فیلد sourcePage یا تطبیق واژگانی با صفحات انتخابی
   */
  function inferSourcePageV1038(q, pageChunks) {
    if (q && q.sourcePage && Number(q.sourcePage) > 0) return Number(q.sourcePage);
    if (!Array.isArray(pageChunks) || !pageChunks.length) return null;
    const qWords = normWords(q?.text);
    if (!qWords.length) return null;

    let bestPage = null;
    let bestHits = 0;
    for (const chunk of pageChunks) {
      const pm = String(chunk).match(/---\s*صفحه\s*(\d+)\s*---/);
      if (!pm) continue;
      const pNum = Number(pm[1]);
      const bodyNorm = String(chunk).normalize('NFKC').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک');
      let hits = 0;
      for (const w of qWords) {
        if (bodyNorm.includes(w)) hits++;
      }
      if (hits > bestHits) {
        bestHits = hits;
        bestPage = pNum;
      }
    }
    return bestHits >= 2 ? bestPage : null;
  }

  /**
   * ساخت HTML آماده چاپ A4 برای «کلید رسمی معلم با ریزبارم هر قسمت»
   */
  function buildTeacherKeyPrintHtmlV1038(header, branch, orderedItems, totalScore) {
    const lbls = ['الف', 'ب', 'ج', 'د'];
    const typeFa = { mcq: 'تستی', tf: 'صحیح/غلط', blank: 'جای خالی', match: 'وصل‌کردنی', desc: 'تشریحی' };
    const rows = orderedItems.map(({ q, num }) => {
      let ansHtml = '';
      if (q.type === 'mcq') {
        const idx = Math.max(0, Math.min(3, Number(q.correctIndex) || 0));
        const optTxt = (q.options && q.options[idx]) ? q.options[idx] : '';
        ansHtml = `<b>گزینه صحیح: ${lbls[idx]}) ${escHtml(optTxt)}</b>`;
      } else if (q.type === 'tf') {
        ansHtml = `<b>پاسخ: ${escHtml(q.tfCorrect || 'صحیح')}</b>`;
      } else if (q.type === 'blank') {
        ansHtml = `<b>کلمه جای خالی: ${escHtml(q.blankWord || '—')}</b>`;
      } else if (q.type === 'match') {
        ansHtml = (q.pairs || []).map((p, i) => `${toFa(i + 1)}) ${escHtml(p.a)} ⬅️ ${escHtml(p.b)}`).join(' | ');
      }
      const exp = String(q.explanation || '').trim();
      const rubricHtml = exp
        ? `<div style="margin-top:4px;font-size:11.5px;color:#1E293B;line-height:1.7">📌 <b>پاسخ تشریحی و ریزبارم:</b> ${escHtml(exp)}</div>`
        : (q.type === 'desc' ? `<div style="margin-top:4px;font-size:11px;color:#64748B">📌 راهنمای تصحیح: نمره (${toFa(q.score)}) بین نکات کلیدی پاسخ به‌صورت مضرب ۰.۲۵ تقسیم شود.</div>` : '');
      const srcNote = q.sourcePage ? `<span style="font-size:10px;color:#9A3412;margin-right:6px">(منبع: ص ${toFa(q.sourcePage)})</span>` : '';

      return `
        <tr>
          <td style="text-align:center;font-weight:900;width:36px">${toFa(num)}</td>
          <td style="text-align:center;font-size:11px;width:66px">${typeFa[q.type] || 'سؤال'}</td>
          <td>
            <div style="font-weight:800;margin-bottom:4px">${escHtml(q.text)} ${srcNote}</div>
            <div style="color:#047857">${ansHtml}</div>
            ${rubricHtml}
          </td>
          <td style="text-align:center;font-weight:900;width:54px">${toFa(q.score)}</td>
        </tr>
      `;
    }).join('');

    return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8">
<title>کلید رسمی و ریزبارم تصحیح — ${escHtml(header?.subject || 'آزمون')}</title>
<style>
  @page { size: A4 portrait; margin: 12mm; }
  body { font-family: Vazirmatn, Tahoma, Arial, sans-serif; direction: rtl; color: #0F172A; margin: 0; padding: 16px; background: #fff; }
  .head-box { border: 2px solid #0F172A; border-radius: 10px; padding: 10px 14px; margin-bottom: 12px; }
  .head-title { text-align: center; font-size: 16px; font-weight: 900; margin-bottom: 6px; color: #C2410C; }
  .meta-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; font-size: 12px; font-weight: 700; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th, td { border: 1px solid #334155; padding: 7px 8px; vertical-align: top; }
  th { background: #FFF7ED; color: #7C2D12; font-weight: 900; }
  .foot { margin-top: 12px; display: flex; justify-content: space-between; font-size: 11.5px; font-weight: 800; color: #334155; }
  .no-print { margin-bottom: 12px; text-align: left; }
  .no-print button { padding: 7px 14px; border-radius: 8px; border: none; background: #EA580C; color: #fff; font-family: inherit; font-weight: 900; cursor: pointer; }
  @media print { .no-print { display: none !important; } body { padding: 0; } }
</style>
</head>
<body>
  <div class="no-print"><button onclick="window.print()">🖨️ چاپ یا ذخیره PDF کلید معلم</button></div>
  <div class="head-box">
    <div class="head-title">🔑 کلید رسمی پاسخنامه و راهنمای ریزبارم تصحیح معلم</div>
    <div class="meta-grid">
      <div>مدرسه: ${escHtml(header?.school || '—')}</div>
      <div>درس: ${escHtml(header?.subject || '—')}</div>
      <div>پایه: ${escHtml(header?.grade || '—')}</div>
      <div>شعبه: ${escHtml(branch || 'الف')}</div>
      <div>تاریخ: ${escHtml(header?.date || '—')}</div>
      <div>جمع بارم: ${toFa(totalScore)} نمره</div>
    </div>
  </div>
  <table>
    <thead>
      <tr><th>ردیف</th><th>نوع</th><th>سؤال، پاسخ صحیح و ریزبارم تصحیح</th><th>بارم</th></tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="foot">
    <span>نام دبیر: ${escHtml(header?.teacher || '—')}</span>
    <span>امضای دبیر: ............................</span>
  </div>
</body>
</html>`;
  }

  window.V1038ExamProTools = {
    inferSourcePage: inferSourcePageV1038,
    buildTeacherKeyPrintHtml: buildTeacherKeyPrintHtmlV1038
  };

  function patchExamProToolsV1038() {
    if (!window.ExamApp || window.ExamApp._v1038Patched) return;
    window.ExamApp._v1038Patched = true;

    const origBuildPrompt = window.ExamApp.buildExamPrompt.bind(window.ExamApp);
    const origParse = window.ExamApp.parseAndAddQuestions.bind(window.ExamApp);
    const origRenderRow = window.ExamApp.renderQuestionRowHTML.bind(window.ExamApp);

    // ۱. افزودن درخواست sourcePage و ریزبارم دقیق در explanation به پرامپت اصلی
    window.ExamApp.buildExamPrompt = function(br = this.currentBranch, note = '') {
      const extraInstruction = `\nنکته تکمیلی کلید معلم و منبع: برای هر سؤال، عدد شماره صفحه منبع را در فیلد عددی "sourcePage" قرار بده (اگر صفحه مشخص است) و در فیلد "explanation" پاسخ دقیق به همراه ریزبارم هر قسمت (مثلاً ۰.۵ + ۰.۵ نمره) را بنویس تا برای کلید معلم و پاسخ به اعتراض آماده باشد.`;
      return origBuildPrompt(br, (note || '') + extraInstruction);
    };

    // ۲. ذخیره یا استنباط خودکار sourcePage پس از پارس سؤالات
    window.ExamApp.parseAndAddQuestions = function(raw, branch = this.currentBranch, replace = true) {
      const ok = origParse(raw, branch, replace);
      if (ok) {
        const list = this.getQuestions(branch);
        const chunks = this._v1037PageChunks || [];
        list.forEach(q => {
          if (!q.sourcePage) {
            const p = inferSourcePageV1038(q, chunks);
            if (p) q.sourcePage = p;
          }
        });
        this.save();
        this.renderAll();
      }
      return ok;
    };

    // ۳. تغییر سطح زنده یک سؤال خاص (سخت‌تر / ساده‌تر)
    window.ExamApp.adjustQuestionDifficultyLive = async function(qId, direction = 'harder') {
      const list = this.getQuestions();
      const idx = list.findIndex(x => x.id === qId);
      if (idx === -1) return;
      const oldQ = list[idx];
      const isHarder = direction === 'harder';
      const isReplace = direction === 'replace';
      const dirLabel = isReplace
        ? 'یک سؤال کاملاً جدید، استاندارد و غیرتکراری از همین بخش کتاب (با موضوع متفاوت از سؤال فعلی و گزینه‌های منطقی و فارسی خالص)'
        : (isHarder ? 'سخت‌تر (مفهومی و تحلیلی‌تر)' : 'ساده‌تر (روان و مستقیم‌تر)');

      if (typeof toast === 'function') toast(`⏳ در حال بازنویسی سؤال به‌صورت ${dirLabel}...`);

      const prompt = `سؤال زیر را از درس «${this.state.header.subject || 'درس'}» با حفظ دقیق نوع سؤال ("${oldQ.type}")، موضوع اصلی و بارم (${oldQ.score})، به‌صورت «${dirLabel}» و مطابق استاندارد آزمون‌های هماهنگ بازنویسی کن.
سؤال فعلی: "${oldQ.text}"
${oldQ.type === 'mcq' ? `گزینه‌های فعلی: ${JSON.stringify(oldQ.options)}` : ''}
قوانین:
- فیلد "hint" خالی ("") باشد.
- در فیلد "explanation" پاسخ دقیق و ریزبارم هر قسمت را بنویس.
فقط یک آبجکت JSON معتبر برگردان:
{"type":"${oldQ.type}","text":"...","score":${oldQ.score},"options":["...","...","...","..."],"correctIndex":0,"tfCorrect":"صحیح","blankWord":"...","lines":${oldQ.lines || 2},"sourcePage":${oldQ.sourcePage || 0},"hint":"","explanation":"..."}`;

      try {
        const raw = await this.callArgonAI(prompt, [], { isJson: true, maxOutputTokens: 1536, timeoutMs: 25000, temperature: isReplace ? 0.55 : 0.35, feature: 'single_question' });
        let parsed = null;
        if (typeof window.extractValidJsonFromAiText === 'function') {
          parsed = window.extractValidJsonFromAiText(raw, 'any');
        }
        if (!parsed && typeof raw === 'string') {
          const cleaned = raw.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
          const m = cleaned.match(/\{[\s\S]*\}/);
          if (m) parsed = JSON.parse(m[0]);
        }
        const rawQ = parsed?.questions?.[0] || (Array.isArray(parsed) ? parsed[0] : parsed);
        if (!rawQ || !rawQ.text) throw new Error('پاسخ معتبر دریافت نشد.');

        rawQ.type = oldQ.type;
        rawQ.score = oldQ.score;
        const normalized = window.V1034ExamEngine
          ? window.V1034ExamEngine.normalizeQuestionItem(rawQ, idx)
          : { ...oldQ, ...rawQ, id: Date.now() };
        normalized.type = oldQ.type;
        normalized.score = oldQ.score;
        normalized.sourcePage = Number(rawQ.sourcePage) || oldQ.sourcePage || null;

        list[idx] = normalized;
        this.save();
        this.renderAll();
        if (window.DamExamQualityV1312) {
          window.DamExamQualityV1312.sanitizeQuestion(normalized);
          if (normalized.type === 'mcq') window.DamExamQualityV1312.balanceMcqOptions([normalized]);
        }
        if (typeof toast === 'function') toast(isReplace ? '✅ سؤال جدید با موفقیت جایگزین شد 🔄' : `✅ سؤال با موفقیت ${isHarder ? 'سخت‌تر' : 'ساده‌تر'} شد ✨`);
      } catch (err) {
        if (typeof toast === 'function') toast('⚠️ خطا در تغییر سطح سؤال: ' + (err?.message || 'اتصال برقرار نشد'));
      }
    };

    // ۴. چاپ کلید رسمی معلم با ریزبارم هر قسمت
    window.ExamApp.printTeacherKeyWithRubric = function() {
      const qs = this.getQuestions();
      if (!qs.length) {
        if (typeof toast === 'function') toast('⚠️ ابتدا سؤالات آزمون را طراحی کنید.');
        return;
      }
      const sw = this.state.switches || {};
      const grouped = window.V1034ExamEngine
        ? window.V1034ExamEngine.buildGroupedSections(qs, !!sw.autoGroup)
        : { ordered: qs.map((q, i) => ({ q, num: i + 1 })) };
      const total = Math.round(qs.reduce((s, q) => s + (Number(q.score) || 0), 0) * 100) / 100;
      const docHtml = buildTeacherKeyPrintHtmlV1038(this.state.header, this.currentBranch, grouped.ordered, total);
      const w = window.open('', '_blank');
      if (w) {
        w.document.open();
        w.document.write(docHtml);
        w.document.close();
      } else {
        const blob = new Blob([docHtml], { type: 'text/html;charset=utf-8' });
        const a = document.createElement('a');
        a.href = (typeof window.damSafeBlobUrl === 'function' ? window.damSafeBlobUrl : URL.createObjectURL)(blob);
        a.download = `کلید-معلم-${(this.state.header?.subject || 'آزمون').replace(/\s+/g, '-')}.html`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        if (typeof toast === 'function') toast('🔑 فایل کلید معلم دانلود شد.');
      }
    };

    // ۵. تزریق دکمه‌های «⬆️سخت‌تر» / «⬇️ساده‌تر» و برچسب غیرقابل‌چاپ «📄 منبع: صفحه ...» روی هر ردیف سؤال
    window.ExamApp.renderQuestionRowHTML = function(q, rowNumber, isKey) {
      let rowHtml = origRenderRow(q, rowNumber, isKey);
      const diffBtns = `<button class="act-icon v1038-diff-btn" title="تعویض این سؤال با یک سؤال جدید" onclick="ExamApp.adjustQuestionDifficultyLive(${Number(q.id)},'replace')">🔄جایگزین</button><button class="act-icon v1038-diff-btn" title="سخت‌تر کردن این سؤال با هوش مصنوعی" onclick="ExamApp.adjustQuestionDifficultyLive(${Number(q.id)},'harder')">⬆️سخت‌تر</button><button class="act-icon v1038-diff-btn" title="ساده‌تر کردن این سؤال با هوش مصنوعی" onclick="ExamApp.adjustQuestionDifficultyLive(${Number(q.id)},'easier')">⬇️ساده‌تر</button>`;
      rowHtml = rowHtml.replace('<div class="row-actions">', '<div class="row-actions">' + diffBtns);

      const srcPage = q.sourcePage || inferSourcePageV1038(q, this._v1037PageChunks || []);
      if (srcPage) {
        const pill = `<div class="v1038-src-page-pill">📄 منبع: صفحه ${toFa(srcPage)} (فقط در پیش‌نمایش معلم)</div>`;
        rowHtml = rowHtml.replace('</td><td class="q-td-score"', pill + '</td><td class="q-td-score"');
      }
      return rowHtml;
    };

    // ۶. افزودن دکمه «🔑 چاپ کلید و ریزبارم» در نوار ابزار پیش‌نمایش
    const injectKeyBtn = () => {
      const targetBar = document.querySelector('#examPane-preview .actions, #examPane-preview .preview-toolbar, #examView .exam-actions-grid');
      if (targetBar && !document.getElementById('v1038PrintTeacherKeyBtn')) {
        const b = document.createElement('button');
        b.type = 'button';
        b.id = 'v1038PrintTeacherKeyBtn';
        b.className = 'btn soft btn-sm';
        b.style.gridColumn = '1 / -1';
        b.textContent = '🔑 چاپ کلید معلم (با ریزبارم)';
        b.addEventListener('click', () => window.ExamApp.printTeacherKeyWithRubric());
        targetBar.appendChild(b);
      }
    };
    injectKeyBtn();
    setTimeout(injectKeyBtn, 700);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(patchExamProToolsV1038, 360));
  } else {
    setTimeout(patchExamProToolsV1038, 360);
  }
})();
;

/* --- Block #41 (id="v1039SmartAdaptivePagePickerModule") --- */
(function() {
  'use strict';

  const NON_EDU_PAGE_RE = /(?:وزارت آموزش و پرورش|سازمان پژوهش و برنامه‌ریزی|دفتر تألیف|شابک|ISBN|فهرست مطالب|پیشگفتار|سخن با معلم|سخن با همکاران|سخن با دانش‌آموز|شیوه‌نامه ارزشیابی|ارزشیابی پایانی نوبت اول|ارزشیابی پایانی نوبت دوم|بارم‌بندی ارزشیابی|تقدیم به|سرود ملی|وصیت‌نامه|مؤلفان و ویراستاران|ناظر علمی|صفحه‌آرا|طراح جلد|چاپ و نشر)/i;

  const STRICT_IRRELEVANT_Q_RE = /(?:کتاب\s+[«"']?[^»"'\n]{2,45}[»"']?\s+(?:مربوط به|برای|شامل|متعلق به)|دوره\s*(?:اول|اوّل|دوم)\s*متوسطه|تعلیم و تربیت اسلامی در چه پایه|ارزشیابی پایانی نوبت|شماره صفحه|چند صفحه دارد|نام ناشر|شابک|مؤلفان این کتاب|پیشگفتار کتاب|فهرست کتاب)/i;

  function cleanPageForEduCheck(rawText) {
    return String(rawText || '')
      .normalize('NFKC')
      .replace(/[يى]/g, 'ی')
      .replace(/ك/g, 'ک')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * تشخیص خودکار آیا این صفحه واقعاً «مطلب آموزشی درس» است یا صفحه غیرآموزشی (جلد، فهرست، پیشگفتار، راهنمای ارزشیابی، خالی)
   */
  function isEducationalLessonPageV1039(rawText, pageNum = 0, totalPages = 0) {
    const clean = cleanPageForEduCheck(rawText);
    // ۱. صفحات خالی یا بسیار کم‌متن (جلد، تصویر تمام‌صفحه، صفحه سفید)
    if (clean.length < 130) return false;

    // ۲. تشخیص فهرست مطالب (تعداد زیاد نقطه‌چین یا عدد در برابر متن)
    const dotLeaders = (clean.match(/\.{4,}|…{2,}/g) || []).length;
    if (dotLeaders >= 4) return false;

    // ۳. تشخیص صفحات شناسنامه، پیشگفتار، راهنمای معلم و شیوه‌نامه ارزشیابی
    const hits = clean.match(new RegExp(NON_EDU_PAGE_RE.source, 'gi')) || [];
    if (hits.length >= 2) return false;
    if (hits.length === 1 && (clean.length < 480 || (pageNum > 0 && pageNum <= 10 && totalPages >= 30))) {
      return false;
    }

    // ۴. در کتاب‌های بالای ۳۰ صفحه، صفحات ۱ تا ۴ تقریباً همیشه جلد/شناسنامه/سرود/فهرست هستند مگر متن بسیار غنی درسی داشته باشند
    if (totalPages >= 30 && pageNum >= 1 && pageNum <= 4 && !/(?:درس\s+(?:اول|یکم|۱)|بخوانیم|بیندیشیم|فعالیت|قرآن|آیه|مفهوم|تعریف)/.test(clean)) {
      return false;
    }

    return true;
  }

  /**
   * انتخاب تصادفی لایه‌ای برای صفحات زیاد (>۱۰ صفحه) بدون نیاز به اسکن همه صفحات:
   * بازه را به چند لایه مساوی تقسیم می‌کند و در هر لایه به‌صورت تصادفی صفحه برمی‌دارد؛
   * اگر صفحه تصادفی غیرآموزشی بود، خودکار صفحه تصادفی دیگری در همان لایه انتخاب می‌کند!
   */
  async function selectAdaptiveEducationalPagesV1039(allSelected, readPageTextFn, totalBookPages) {
    const sorted = Array.from(new Set((allSelected || []).map(Number).filter(n => Number.isFinite(n) && n >= 1))).sort((a, b) => a - b);
    if (!sorted.length) return [];

    // حالت ۱: انتخاب کم (مثلاً ۱ درس، تا ۱۰ صفحه) -> همه صفحات را بررسی و فقط صفحات آموزشی را متوازن نگه‌دار
    if (sorted.length <= 10) {
      const results = [];
      for (const p of sorted) {
        const txt = await readPageTextFn(p);
        if (isEducationalLessonPageV1039(txt, p, totalBookPages)) {
          results.push({ page: p, text: txt });
        }
      }
      // اگر کل بازه انتخابی کوتاه بود و فیلتر سخت‌گیرانه همه را رد کرد، حداقل صفحات با بیشترین متن را نگه‌دار
      if (!results.length) {
        for (const p of sorted) {
          const txt = await readPageTextFn(p);
          if (cleanPageForEduCheck(txt).length >= 50) results.push({ page: p, text: txt });
        }
      }
      return results;
    }

    // حالت ۲: انتخاب زیاد (مثلاً ۲۰ تا ۸۰ صفحه) -> بدون اسکن همه صفحات، ۶ تا ۸ صفحه تصادفی پراکنده در کل بازه
    const targetCount = Math.min(8, Math.max(6, Math.ceil(sorted.length / 12)));
    const strataSize = sorted.length / targetCount;
    const pickedPages = [];
    const usedSet = new Set();

    for (let s = 0; s < targetCount; s++) {
      const startIdx = Math.floor(s * strataSize);
      const endIdx = Math.min(sorted.length - 1, Math.floor((s + 1) * strataSize) - 1);
      const bucket = sorted.slice(startIdx, Math.max(startIdx + 1, endIdx + 1));

      // شافل تصادفی کاندیداهای این لایه (حداکثر ۵ تلاش سریع در هر لایه بدون اسکن کل کتاب)
      const shuffled = [...bucket].sort(() => Math.random() - 0.5);
      let foundInBucket = null;
      const maxTries = Math.min(5, shuffled.length);

      for (let t = 0; t < maxTries; t++) {
        const candPage = shuffled[t];
        if (usedSet.has(candPage)) continue;
        usedSet.add(candPage);
        const txt = await readPageTextFn(candPage);
        if (isEducationalLessonPageV1039(txt, candPage, totalBookPages)) {
          foundInBucket = { page: candPage, text: txt };
          break;
        }
      }
      if (foundInBucket) pickedPages.push(foundInBucket);
    }

    return pickedPages.sort((a, b) => a.page - b.page);
  }

  function isStrictlyIrrelevantQuestionV1039(q) {
    const txt = cleanPageForEduCheck(q?.text || q?.q || '');
    if (txt.length < 8) return true;
    return STRICT_IRRELEVANT_Q_RE.test(txt);
  }

  window.V1039AdaptiveExam = {
    isEducationalLessonPage: isEducationalLessonPageV1039,
    selectAdaptiveEducationalPages: selectAdaptiveEducationalPagesV1039,
    isStrictlyIrrelevantQuestion: isStrictlyIrrelevantQuestionV1039
  };

  function patchExamV1039() {
    if (!window.ExamApp || window.ExamApp._v1039Patched) return;
    window.ExamApp._v1039Patched = true;

    const origParse = window.ExamApp.parseAndAddQuestions.bind(window.ExamApp);

    // ۱. مسدودسازی قطعی سؤالات غیرآموزشی (مقدمه، ارزشیابی، دوره متوسطه، نام کتاب)
    window.ExamApp.parseAndAddQuestions = function(raw, branch = this.currentBranch, replace = true) {
      const ok = origParse(raw, branch, replace);
      if (ok) {
        const list = this.getQuestions(branch);
        const cleaned = list.filter(q => !isStrictlyIrrelevantQuestionV1039(q));
        if (cleaned.length > 0 && cleaned.length < list.length) {
          this.state.branches[branch] = cleaned;
          this.save();
          this.renderAll();
        }
      }
      return ok;
    };

    // ۲. جایگزینی هوشمند موتور خوانش صفحات در generateQuestionsByAI
    window.ExamApp.generateQuestionsByAI = async function() {
      const btn = document.getElementById('btnRunAi');
      const oldHtml = btn ? btn.innerHTML : '';
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = '⏳ انتخاب هوشمند صفحات آموزشی و طراحی آزمون...';
      }
      try {
        const allSelected = (this.selectedPdfPages && this.selectedPdfPages.size > 0)
          ? [...this.selectedPdfPages].sort((a, b) => a - b)
          : [];

        let spreadNote = '';
        if (allSelected.length > 0 && this.pdfDoc) {
          const totalBookPages = this.pdfDoc.numPages || 0;
          const pageTextCache = new Map();

          const readPageText = async (p) => {
            if (pageTextCache.has(p)) return pageTextCache.get(p);
            if (p < 1 || p > totalBookPages) return '';
            try {
              const page = await this.pdfDoc.getPage(p);
              const tc = await page.getTextContent();
              let cleanP = window.TeachAssistant && typeof window.TeachAssistant.cleanPersianPdfText === 'function'
                ? window.TeachAssistant.cleanPersianPdfText(tc.items)
                : (typeof window.repairSpacedPersianText === 'function'
                    ? window.repairSpacedPersianText(tc.items.map(i => i.str).join(' '))
                    : tc.items.map(i => i.str).join(' '));
              if (window.V1035ExamIntelligence) {
                cleanP = window.V1035ExamIntelligence.cleanNoiseFromPageText(cleanP);
              }
              pageTextCache.set(p, cleanP);
              return cleanP;
            } catch (_) {
              return '';
            }
          };

          const eduPages = await selectAdaptiveEducationalPagesV1039(allSelected, readPageText, totalBookPages);
          if (!eduPages.length) {
            throw new Error('در صفحات انتخاب‌شده متن آموزشی معتبری یافت نشد؛ لطفاً صفحات اصلی درس‌ها را انتخاب کنید.');
          }

          // رندر تصویر فقط برای حداکثر ۴ صفحه آموزشیِ تأییدشده (هرگز صفحه جلد یا پیشگفتار!)
          const visionTargets = eduPages.length <= 4
            ? eduPages
            : [eduPages[0], eduPages[Math.floor(eduPages.length / 3)], eduPages[Math.floor((2 * eduPages.length) / 3)], eduPages[eduPages.length - 1]];

          const freshImgs = [];
          for (const item of visionTargets) {
            try {
              const page = await this.pdfDoc.getPage(item.page);
              const vp = page.getViewport({ scale: 1.1 });
              const c = document.createElement('canvas');
              c.width = Math.floor(vp.width);
              c.height = Math.floor(vp.height);
              await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
              freshImgs.push({ mimeType: 'image/jpeg', base64: c.toDataURL('image/jpeg', 0.76).split(',')[1] });
            } catch (_) {}
          }

          const pageChunks = eduPages.map(it => `--- صفحه ${it.page} ---\n${it.text}`);
          this.tempAiImages = freshImgs;
          this._v1037PageChunks = pageChunks;
          this._lastExamSourceText = pageChunks.join('\n\n');

          const pageListStr = eduPages.map(it => it.page).join('، ');
          spreadNote = `\nتوزیع هوشمند صفحات آموزشی: صفحات آموزشی تأییدشده (${pageListStr}) به‌صورت متوازن از کل بازه انتخابی برگزیده شده‌اند. از هر صفحه به‌صورت پراکنده و متناسب سؤال طرح کن، هیچ سؤال تکراری نساز و اکیداً فقط از مفاهیم علمی و آموزشی متن درس‌ها سؤال بده (هرگز درباره مقدمه، شیوه‌نامه ارزشیابی، نام کتاب یا پایه تحصیلی سؤال طرح نکن).`;
        }

        const prompt = this.buildExamPrompt(this.currentBranch, spreadNote);
        const raw = await this.callArgonAI(prompt, this.tempAiImages || []);
        if (this.parseAndAddQuestions(raw, this.currentBranch, this.state.switches.clearBeforeAi)) {
          this.balanceScoresTo();
          const targetPagesFit = Number(document.getElementById('aiTargetPages')?.value ?? 1);
          if (targetPagesFit > 0 && typeof this.fitSheetToPages === 'function') {
            this.fitSheetToPages(targetPagesFit);
          }
          if (typeof this.autoSyncToOnlineExam === 'function') {
            this.autoSyncToOnlineExam(false);
          }
          this.openTab('preview', document.getElementById('mobPreviewTabBtn'));
          if (typeof toast === 'function') toast('✅ آزمون هوشمند فقط از صفحات آموزشی تأییدشده طراحی شد ✨');
        }
      } catch (e) {
        if (typeof toast === 'function') toast('⚠️ ' + (e?.message || e));
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = oldHtml;
        }
      }
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(patchExamV1039, 400));
  } else {
    setTimeout(patchExamV1039, 400);
  }
})();
;

/* --- Block #42 (id="v1040PerPageBaromAndCleanPdfModule") --- */
(function() {
  'use strict';

  const TYPE_LABELS = {
    auto: '🎲 خودکار',
    mcq: 'تستی',
    tf: 'ص/غ',
    blank: 'جاخالی',
    match: 'وصل‌کردنی',
    desc: 'تشریحی'
  };

      function parseScoreQuarter(raw) {
    if (raw === null || raw === undefined || String(raw).trim() === '' || String(raw).trim() === 'auto') return null;
    const n = Number(String(raw).replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٫,]/g, '.'));
    if (!Number.isFinite(n) || n <= 0) return null;
    return Math.max(0.25, Math.round(n * 4) / 4);
  }

  /**
   * تراز هوشمند بارم با احترام مطلق به قفل بارم صفحاتی که معلم دستی تعیین کرده است
   */
  function balanceScoresWithLocksV1040(qs, targetTotal, customStep = null) {
    // v13.0.116: بارم‌بندی هوشمند بر اساس نوع و حجم پاسخ + احترام واقعی به گام رُندسازی نمره
    if (!Array.isArray(qs) || !qs.length) return qs;
    let rawStep = Number(customStep);
    if (!rawStep || rawStep <= 0) {
      rawStep = (typeof window !== 'undefined' && typeof window.getScoreRoundStep === 'function')
        ? Number(window.getScoreRoundStep())
        : Number((typeof document !== 'undefined' ? document.getElementById('aiScoreRoundStep')?.value : 0.25) || 0.25);
    }
    let step = [0.25, 0.5, 0.75, 1].includes(rawStep) ? rawStep : 0.25;
    const rawTarget = Math.max(0.25, Number(targetTotal) || 10);

    // اگر تعداد سؤالات آزاد با گام انتخابی از جمع کل بیشتر می‌شود یا جمع کل بر گام بخش‌پذیر نیست، گام را به 0.5 یا 0.25 سازگار کن
    const lockedQs = qs.filter(q => q && q._lockedScore && Number(q.score) > 0);
    const autoQs = qs.filter(q => q && !(q._lockedScore && Number(q.score) > 0));
    const lockedSum = lockedQs.reduce((s, q) => s + Math.max(0.25, Number(q.score) || 0.25), 0);
    const remTarget = Math.max(0.25, round2(rawTarget - lockedSum));
    if (autoQs.length > 0 && (autoQs.length * step > remTarget + 0.001 || Math.abs((remTarget / step) - Math.round(remTarget / step)) > 0.01)) {
      if (autoQs.length * 0.5 <= remTarget + 0.001 && Math.abs((remTarget / 0.5) - Math.round(remTarget / 0.5)) <= 0.01) step = 0.5;
      else step = 0.25;
    }

    const totalUnits = Math.max(1, Math.round(rawTarget / step));
    let lockedUnits = 0;
    lockedQs.forEach(q => {
      const u = Math.max(1, Math.round((Number(q.score) || step) / step));
      q.score = round2(u * step);
      lockedUnits += u;
    });

    if (!autoQs.length) return qs;

    const remUnits = Math.max(autoQs.length, totalUnits - lockedUnits);

    // محاسبه وزن هوشمند هر سؤال بر اساس نوع و حجم واقعی پاسخ (نه وزن کورکورانه 6 برای همه تشریحی‌ها!)
    const getSmartWeight = (q) => {
      const t = String(q?.type || 'mcq').toLowerCase();
      if (t === 'tf') return 1.0;
      if (t === 'mcq') return 1.5;
      if (t === 'blank') return 1.5;
      if (t === 'match') {
        const pairCnt = Array.isArray(q.pairs) && q.pairs.length ? q.pairs.length : 3;
        return Math.min(4.5, Math.max(2.0, pairCnt * 0.9));
      }
      if (t === 'desc') {
        const lines = Number(q.lines) || 0;
        const ansLen = String(q.explanation || q.answer || '').trim().length;
        const txtLen = String(q.text || '').trim().length;
        // سؤال کوتاه‌جواب (۱ خط یا پاسخ کوتاه)
        if ((lines > 0 && lines <= 1) || (ansLen > 0 && ansLen <= 45 && lines <= 2)) return 2.0;
        // سؤال تشریحی متوسط (۲ خط یا پاسخ متوسط)
        if (lines === 2 || (ansLen > 45 && ansLen <= 120) || txtLen < 95) return 3.0;
        // سؤال تشریحی بلند یا چندبخشی
        return 4.2;
      }
      return 1.5;
    };

    // سقف نرم منطقی برای هر نوع سؤال (تا مثلاً یک تست ساده یا تشریحی ۱ خطی به 3.5 نمره نرسد مگر چاره‌ای نباشد)
    const getSoftCapUnits = (q) => {
      const t = String(q?.type || 'mcq').toLowerCase();
      const capScore = t === 'tf' ? 1.0 : t === 'mcq' ? 1.5 : t === 'blank' ? 1.5 : t === 'match' ? 3.0 : 3.0;
      return Math.max(1, Math.round(capScore / step));
    };

    const allSameType = autoQs.every(q => (q.type || 'mcq') === (autoQs[0].type || 'mcq')) && (autoQs[0].type !== 'desc');
    const shares = allSameType ? autoQs.map(() => 1) : autoQs.map(getSmartWeight);
    const sumS = shares.reduce((a, b) => a + b, 0) || autoQs.length;

    let units = autoQs.map((q, i) => {
      const rawU = Math.max(1, Math.round((shares[i] / sumS) * remUnits));
      return Math.min(rawU, getSoftCapUnits(q));
    });

    let diff = remUnits - units.reduce((a, b) => a + b, 0);
    // اولویت پخشِ اضافه به سؤالاتی که هنوز زیر سقف نرم هستند
    let guard = 0;
    let ptr = autoQs.length - 1;
    while (diff > 0 && guard < 600) {
      guard++;
      const hasBelowCap = units.some((u, idx) => u < getSoftCapUnits(autoQs[idx]));
      if (!hasBelowCap || units[ptr] < getSoftCapUnits(autoQs[ptr])) {
        units[ptr]++;
        diff--;
      }
      ptr = (ptr - 1 + autoQs.length) % autoQs.length;
    }
    guard = 0;
    ptr = autoQs.length - 1;
    while (diff < 0 && guard < 600) {
      guard++;
      if (units[ptr] > 1) {
        units[ptr]--;
        diff++;
      }
      ptr = (ptr - 1 + autoQs.length) % autoQs.length;
      if (units.every(u => u <= 1)) break;
    }

    autoQs.forEach((q, i) => {
      q.score = round2(units[i] * step);
    });
    return qs;
  }

  /**
   * ساخت قرارداد دقیق صفحه‌به‌صفحه برای ارسال به هوش مصنوعی
   */
  function buildPerPageContractTextV1040(pageRulesMap, selectedPages) {
    const lines = [];
    for (const p of (selectedPages || [])) {
      const r = pageRulesMap && pageRulesMap[String(p)];
      if (!r || ((r.type === 'auto' || !r.type) && !r.score)) continue;
      const typePart = (r.type && r.type !== 'auto') ? `نوع الزامی "${r.type}" (${TYPE_LABELS[r.type] || r.type})` : 'نوع متناسب';
      const scorePart = r.score ? `با بارم دقیق ${r.score} نمره` : 'با بارم خودکار';
      lines.push(`- از «صفحه ${p}» دقیقاً یک سؤال با ${typePart} و ${scorePart} طراحی کن و فیلد "sourcePage": ${p} را حتماً درج کن.`);
    }
    if (!lines.length) return '';
    return `\nقرارداد الزامی بارم‌بندی صفحه‌به‌صفحه معلم (حتماً دقیق رعایت شود):\n${lines.join('\n')}`;
  }

  const V1040PageBaromManager = {
    rules: {}, // { [pageNumStr]: { type: 'auto'|'mcq'|..., score: null|number } }

    getTargetTotal() {
      const raw = document.getElementById('aiTotalTarget')?.value || document.getElementById('pdfTotalTarget')?.value || 10;
      return parseScoreQuarter(raw) || 10;
    },

    getSelectedPages() {
      if (!window.ExamApp || !window.ExamApp.selectedPdfPages) return [];
      return [...window.ExamApp.selectedPdfPages].map(Number).filter(n => n >= 1).sort((a, b) => a - b);
    },

    getRule(p) {
      return this.rules[String(p)] || { type: 'auto', score: null };
    },

    setRule(p, type, score) {
      const cleanType = TYPE_LABELS[type] ? type : 'auto';
      const cleanScore = parseScoreQuarter(score);
      if (cleanType === 'auto' && cleanScore === null) {
        delete this.rules[String(p)];
      } else {
        this.rules[String(p)] = { type: cleanType, score: cleanScore };
      }
      this.renderStrip();
    },

    clearAllSelections() {
      if (window.ExamApp && window.ExamApp.selectedPdfPages) {
        window.ExamApp.selectedPdfPages.clear();
        this.rules = {};
        document.querySelectorAll('#pdfGalleryGrid .pdf-thumb-card.selected, #pdfGalleryGrid .selected').forEach(el => el.classList.remove('selected'));
        if (typeof window.ExamApp.updateSelectedPagesBadge === 'function') {
          window.ExamApp.updateSelectedPagesBadge();
        }
        this.renderStrip();
        if (typeof toast === 'function') toast('🧹 انتخاب همه صفحات پاک شد.');
      }
    },

    resetAllToAuto() {
      this.rules = {};
      this.renderStrip();
      if (typeof toast === 'function') toast('🎲 همه صفحات به حالت خودکار و تصادفی برگشتند.');
    },

    replaceRangeBoxWithCleanGuide() {
      const fromInp = document.getElementById('pdfRangeFrom');
      if (fromInp) {
        const rangeRow = fromInp.closest('div[style*="display:flex"]') || fromInp.parentElement?.parentElement;
        if (rangeRow && !rangeRow.dataset.v1040Replaced) {
          rangeRow.dataset.v1040Replaced = '1';
          rangeRow.style.display = 'none';
          const guide = document.createElement('div');
          guide.id = 'v1040CleanPdfGuideBar';
          guide.className = 'v1040-guide-bar';
          guide.innerHTML = `
            <div style="flex:1;min-width:200px">
              💡 برای بهترین کیفیت امتحان، از هر درس <b>۱ تا ۲ صفحه مهم آموزشی</b> را با لمس انتخاب کنید (در امتحانات نوبت هم انتخاب ۱۰ تا ۱۵ صفحه پراکنده کاملاً کافی است).
            </div>
            <div style="display:flex;align-items:center;gap:6px">
              <span id="v1040SelectedCountChip" class="chip" style="font-size:11px;font-weight:900">۰ صفحه انتخاب‌شده</span>
              <button type="button" class="btn gray btn-sm" onclick="V1040PageBaromManager.clearAllSelections()">🧹 پاک کردن</button>
            </div>
          `;
          rangeRow.parentElement?.insertBefore(guide, rangeRow);
        }
      }

      // تزریق ظرف نوار تنظیم سریع نوع و بارم هر صفحه زیر گالری
      const viewport = document.getElementById('pdfInfiniteScrollViewport') || document.getElementById('pdfGalleryGrid');
      if (viewport && !document.getElementById('v1040PageRulesStrip')) {
        const strip = document.createElement('div');
        strip.id = 'v1040PageRulesStrip';
        strip.className = 'v1040-rules-strip';
        strip.style.display = 'none';
        viewport.parentElement?.insertBefore(strip, viewport.nextSibling);
      }
    },

    renderStrip() {
      this.replaceRangeBoxWithCleanGuide();
      const pages = this.getSelectedPages();
      const cntChip = document.getElementById('v1040SelectedCountChip');
      if (cntChip) cntChip.textContent = `${toFa(pages.length)} صفحه انتخاب‌شده`;

      const strip = document.getElementById('v1040PageRulesStrip');
      if (!strip) return;
      if (!pages.length) {
        strip.style.display = 'none';
        return;
      }

      const target = this.getTargetTotal();
      let allocated = 0;
      pages.forEach(p => {
        const r = this.getRule(p);
        if (r.score) allocated = round2(allocated + r.score);
      });
      const remaining = round2(target - allocated);
      const isOver = allocated > target + 0.001;

      const statusHtml = isOver
        ? `<div class="v1040-barom-line warn"><span>⚠️ مجموع بارم صفحات (${toFa(allocated)}) از جمع کل آزمون (${toFa(target)}) بیشتر است!</span></div>`
        : `<div class="v1040-barom-line ok"><span>⚖️ بارم تخصیص‌داده‌شده: <b>${toFa(allocated)}</b> از <b>${toFa(target)}</b> نمره (${toFa(Math.max(0, remaining))} نمره باقیمانده خودکار بین بقیه صفحات تقسیم می‌شود)</span></div>`;

      const chipsHtml = pages.map(p => {
        const r = this.getRule(p);
        const isCust = (r.type && r.type !== 'auto') || r.score !== null;
        const parts = [`📄 ص ${toFa(p)}`];
        if (r.type && r.type !== 'auto') parts.push(TYPE_LABELS[r.type] || r.type);
        if (r.score !== null) parts.push(`${toFa(r.score)} نمره`);
        if (!isCust) parts.push('🎲 خودکار');
        return `<button type="button" class="v1040-page-chip ${isCust ? 'customized' : ''}" onclick="V1040PageBaromManager.openChipConfig(${p})">${parts.join(' · ')}</button>`;
      }).join('');

      const customCnt = pages.filter(p => {
        const r = this.getRule(p);
        return (r.type && r.type !== 'auto') || r.score !== null;
      }).length;
      const modeHeaderHtml = customCnt === 0
        ? `<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;margin-bottom:6px">
             <span style="font-size:11.5px;font-weight:900;color:var(--primary)">🎯 تنظیم هر صفحه (اختیاری)</span>
             <span class="chip" style="font-size:10.5px;font-weight:900;background:rgba(16,185,129,0.14);color:#059669;border-color:rgba(16,185,129,0.38)">🎲 خودکار و تصادفی (فعال)</span>
           </div>`
        : `<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;margin-bottom:6px">
             <span style="font-size:11.5px;font-weight:900;color:var(--primary)">🎯 ترکیبی (${toFa(customCnt)} دستی · بقیه 🎲 خودکار)</span>
             <button type="button" class="btn soft btn-sm" style="padding:3px 9px;font-size:10.5px" onclick="V1040PageBaromManager.resetAllToAuto()">↩️ همه خودکار</button>
           </div>`;

      strip.style.display = 'block';
      strip.innerHTML = `
        ${modeHeaderHtml}
        ${statusHtml}
        <div class="v1040-chips-wrap">${chipsHtml}</div>
      `;
    },

    openChipConfig(pageNum) {
      const r = this.getRule(pageNum);
      const types = ['auto', 'mcq', 'tf', 'blank', 'match', 'desc'];
      const scores = ['auto', 0.25, 0.5, 0.75, 1, 1.5, 2];
      const hdr = typeof formHeader === 'function'
        ? formHeader(`📄 تنظیم نوع و بارم صفحه ${toFa(pageNum)}`)
        : `<h3>📄 تنظیم صفحه ${toFa(pageNum)}</h3>`;

      openModal(hdr + `
        <div style="font-size:12px;font-weight:900;margin-bottom:4px">۱. نوع سؤال برای صفحه ${toFa(pageNum)}:</div>
        <div class="v1040-quick-grid" id="v1040TypeBtns">
          ${types.map(t => `<button type="button" class="btn ${r.type === t ? 'primary' : 'soft'} btn-sm" data-val="${t}" onclick="V1040PageBaromManager._pickType('${t}')">${TYPE_LABELS[t]}</button>`).join('')}
        </div>

        <div style="font-size:12px;font-weight:900;margin-bottom:4px">۲. بارم اختصاصی این صفحه (مضرب ۰.۲۵):</div>
        <div class="v1040-quick-grid" id="v1040ScoreBtns">
          ${scores.map(sc => {
            const active = (sc === 'auto' && r.score === null) || (sc !== 'auto' && r.score === sc);
            return `<button type="button" class="btn ${active ? 'primary' : 'soft'} btn-sm" data-val="${sc}" onclick="V1040PageBaromManager._pickScore('${sc}')">${sc === 'auto' ? '🎲 خودکار' : toFa(sc)}</button>`;
          }).join('')}
        </div>

        <div style="margin-bottom:10px">
          <label style="font-size:11px;color:var(--muted)">یا عدد دلخواه (مثلاً ۱.۲۵ یا ۲.۵):</label>
          <input type="text" id="v1040CustomScoreInp" inputmode="decimal" value="${r.score !== null ? r.score : ''}" placeholder="خالی = خودکار">
        </div>

        <div style="font-size:11px;color:var(--muted);margin-bottom:9px;line-height:1.55">
          💡 حالت <b>«🎲 خودکار»</b> نوع و بارم این صفحه را تصادفی و هماهنگ با تنظیمات کل آزمون تعیین می‌کند.
        </div>
        <div class="formactions">
          <button type="button" class="btn primary" onclick="V1040PageBaromManager._saveModal(${pageNum})">✅ ذخیره</button>
          <button type="button" class="btn gray" onclick="closeModal()">انصراف</button>
        </div>
      `);
      this._tmpType = r.type || 'auto';
      this._tmpScore = r.score;
    },

    _pickType(t) {
      this._tmpType = t;
      document.querySelectorAll('#v1040TypeBtns button').forEach(b => {
        b.className = `btn ${b.getAttribute('data-val') === t ? 'primary' : 'soft'} btn-sm`;
      });
    },

    _pickScore(sc) {
      const inp = document.getElementById('v1040CustomScoreInp');
      if (sc === 'auto') {
        this._tmpScore = null;
        if (inp) inp.value = '';
      } else {
        this._tmpScore = Number(sc);
        if (inp) inp.value = String(sc);
      }
      document.querySelectorAll('#v1040ScoreBtns button').forEach(b => {
        b.className = `btn ${b.getAttribute('data-val') === String(sc) ? 'primary' : 'soft'} btn-sm`;
      });
    },

    _saveModal(pageNum) {
      const customRaw = document.getElementById('v1040CustomScoreInp')?.value;
      const finalScore = (customRaw && String(customRaw).trim() !== '') ? parseScoreQuarter(customRaw) : this._tmpScore;
      this.setRule(pageNum, this._tmpType, finalScore);
      closeModal();
      if (typeof toast === 'function') toast(`✅ تنظیم صفحه ${toFa(pageNum)} ذخیره شد.`);
    },

    renderCoverageBanner() {
      const sheet = document.getElementById('a4Sheet');
      if (!sheet || !window.ExamApp) return;
      let banner = document.getElementById('v1040CoverageBanner');
      const qs = window.ExamApp.getQuestions ? window.ExamApp.getQuestions() : [];
      if (!qs.length) {
        if (banner) banner.style.display = 'none';
        return;
      }
      if (!banner) {
        banner = document.createElement('div');
        banner.id = 'v1040CoverageBanner';
        banner.className = 'v1040-coverage-banner';
        sheet.parentElement?.insertBefore(banner, sheet);
      }
      const uniquePages = Array.from(new Set(qs.map(q => Number(q.sourcePage)).filter(n => n > 0))).sort((a, b) => a - b);
      const total = round2(qs.reduce((s, q) => s + (Number(q.score) || 0), 0));
      const lockedCnt = qs.filter(q => q._lockedScore).length;
      const pageSummary = uniquePages.length
        ? `پوشش ${toFa(uniquePages.length)} صفحه آموزشی (ص ${uniquePages.map(toFa).join('، ')})`
        : 'طراحی استاندارد و بدون تکرار';
      const lockNote = lockedCnt ? ` · 🔒 ${toFa(lockedCnt)} بارم قفل‌شده` : '';
      banner.style.display = 'flex';
      banner.innerHTML = `<span>✅ ${pageSummary} | ${toFa(qs.length)} سؤال${lockNote}</span><span>جمع بارم: ${toFa(total)} نمره</span>`;
    }
  };

  window.V1040PageBaromManager = V1040PageBaromManager;
  window.V1040ExamCore = {
    balanceScoresWithLocks: balanceScoresWithLocksV1040,
    buildPerPageContractText: buildPerPageContractTextV1040
  };

  function patchExamV1040() {
    if (!window.ExamApp || window.ExamApp._v1040Patched) return;
    window.ExamApp._v1040Patched = true;

    const origUpdateBadge = typeof window.ExamApp.updateSelectedPagesBadge === 'function'
      ? window.ExamApp.updateSelectedPagesBadge.bind(window.ExamApp) : null;
    const origRenderAll = typeof window.ExamApp.renderAll === 'function'
      ? window.ExamApp.renderAll.bind(window.ExamApp) : null;
    const origGenerate = typeof window.ExamApp.generateQuestionsByAI === 'function'
      ? window.ExamApp.generateQuestionsByAI.bind(window.ExamApp) : null;
    const origBuildPrompt = typeof window.ExamApp.buildExamPrompt === 'function'
      ? window.ExamApp.buildExamPrompt.bind(window.ExamApp) : null;

    // ۱. هر زمان صفحه جدیدی تیک خورد، نوار چیپ‌های بارم‌بندی صفحه‌به‌صفحه را فوراً به‌روزرسانی کن
    window.ExamApp.updateSelectedPagesBadge = function() {
      const r = origUpdateBadge ? origUpdateBadge.apply(this, arguments) : undefined;
      V1040PageBaromManager.renderStrip();
      return r;
    };

    // ۲. تراز بارم با احترام به قفل بارم صفحات تخصیص‌یافته توسط معلم
    window.ExamApp.balanceScoresTo = function(custom = null) {
      const target = custom || document.getElementById('aiTotalTarget')?.value || 10;
      const qs = this.getQuestions();
      if (!qs.length) return;
      balanceScoresWithLocksV1040(qs, target);
      this.save();
      this.renderAll();
    };

    // ۳. افزودن قرارداد دقیق صفحه‌به‌صفحه به پرامپت هوش مصنوعی
    window.ExamApp.buildExamPrompt = function(br = this.currentBranch, note = '') {
      const selected = V1040PageBaromManager.getSelectedPages();
      const contract = buildPerPageContractTextV1040(V1040PageBaromManager.rules, selected);
      const metaNote = '\n[فراداده دقیق کتاب]: در کنار آرایه questions، آبجکت کوتاه "meta":{"chapter":"نام یا شماره فصل/بخش از متن صفحات","lesson":"نام یا شماره درس/مبحث دقیق","evalTerm":"مستمر / کلاسی یا نوبت اول (دی‌ماه) یا نوبت دوم (خردادماه)","difficulty":"آسان یا متوسط یا دشوار"} را نیز در JSON خروجی برگردان.';
      return origBuildPrompt(br, (note || '') + contract + metaNote);
    };

    // ۴. پس از تولید آزمون: اعمال قفل بارم روی صفحات تخصیص‌یافته + جبران خودکار سؤال حذف‌شده (در صورت کم شدن تعداد)
    window.ExamApp.generateQuestionsByAI = async function() {
      const selected = V1040PageBaromManager.getSelectedPages();
      const targetTotal = V1040PageBaromManager.getTargetTotal();
      let allocated = 0;
      selected.forEach(p => {
        const r = V1040PageBaromManager.getRule(p);
        if (r.score) allocated = round2(allocated + r.score);
      });
      if (allocated > targetTotal + 0.001) {
        if (typeof toast === 'function') toast(`⚠️ مجموع بارم صفحات (${toFa(allocated)}) از جمع کل آزمون (${toFa(targetTotal)}) بیشتر است؛ لطفاً اصلاح کنید.`);
        return;
      }

      await origGenerate.apply(this, arguments);

      // اعمال قفل بارم روی سؤالات منطبق با صفحات تخصیص‌یافته
      const list = this.getQuestions();
      const usedRules = new Set();
      list.forEach(q => {
        const pKey = q.sourcePage ? String(q.sourcePage) : '';
        const rule = pKey ? V1040PageBaromManager.rules[pKey] : null;
        if (rule && !usedRules.has(pKey)) {
          if (rule.score) {
            q.score = rule.score;
            q._lockedScore = true;
          }
          usedRules.add(pKey);
        }
      });

      // جبران خودکار در صورت کم شدن تعداد سؤالات پس از فیلتر سؤالات نامربوط/تکراری
      const expectedTotal =
        (Number(document.getElementById('aiCountMcq')?.value) || 0) +
        (Number(document.getElementById('aiCountTf')?.value) || 0) +
        (Number(document.getElementById('aiCountBlank')?.value) || 0) +
        (Number(document.getElementById('aiCountMatch')?.value) || 0) +
        (Number(document.getElementById('aiCountDesc')?.value) || 0);

      const missing = Math.max(0, Math.min(3, expectedTotal - list.length));
      if (missing > 0 && list.length > 0 && typeof this.callArgonAI === 'function') {
        try {
          if (typeof toast === 'function') toast(`🔄 جبران خودکار ${toFa(missing)} سؤال حذف‌شده برای تکمیل تعداد دقیق...`);
          const existingTxt = list.map((x, i) => `${i + 1}. ${x.text}`).join('\n');
          const topUpPrompt = `دقیقاً ${missing} سؤال استاندارد و جدید (در سبک آزمون‌های هماهنگ) از درس «${this.state.header?.subject || 'درس'}» طراحی کن که با هیچ‌کدام از سؤالات زیر تکراری نباشد و از جلد/مقدمه/نام کتاب نباشد:\n${existingTxt}\nمنبع:\n"${String(this._lastExamSourceText || '').slice(0, 2800)}"\nفقط JSON معتبر برگردان: {"questions":[{"type":"desc","text":"...","score":1,"lines":2,"hint":"","explanation":"..."}]}`;
          const rawTop = await this.callArgonAI(topUpPrompt, []);
          this.parseAndAddQuestions(rawTop, this.currentBranch, false);
        } catch (_) {}
      }

      this.balanceScoresTo(targetTotal);
    };

    // ۵. رندر نوار آمار پوشش صفحات بالای پیش‌نمایش معلم
    window.ExamApp.renderAll = function() {
      const r = origRenderAll ? origRenderAll.apply(this, arguments) : undefined;
      V1040PageBaromManager.renderCoverageBanner();
      return r;
    };

    // گوش دادن به تغییر جمع کل بارم برای آپدیت زنده نوار تخصیص
    const totalInp = document.getElementById('aiTotalTarget');
    if (totalInp && !totalInp.dataset.v1040Wired) {
      totalInp.dataset.v1040Wired = '1';
      totalInp.addEventListener('input', () => V1040PageBaromManager.renderStrip());
    }

    // اجرای اولیه و نظارت سبک روی ساخته شدن گالری PDF
    V1040PageBaromManager.renderStrip();
    V1040PageBaromManager.renderCoverageBanner();
    setTimeout(() => V1040PageBaromManager.renderStrip(), 800);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(patchExamV1040, 440));
  } else {
    setTimeout(patchExamV1040, 440);
  }
})();
;

/* --- Block #43 (id="v1042UnifiedCleanExamEngine") --- */
(function() {
  'use strict';

    
  function buildCleanSinglePromptV1042(opts) {
    const br = opts.branch || 'الف';
    const lvl = opts.level || 'استاندارد';
    const dur = opts.duration || 20;
    const target = opts.target || 10;
    const mcq = opts.mcq || 0;
    const tf = opts.tf || 0;
    const blank = opts.blank || 0;
    const match = opts.match || 0;
    const desc = opts.desc || 0;
    const pageList = Array.isArray(opts.pageNumbers) && opts.pageNumbers.length
      ? opts.pageNumbers.join('، ')
      : '';
    const contractText = opts.contractText || '';
    const srcText = String(opts.sourceText || '').trim();
    const subjectHint = String(opts.subjectHint || '').trim();

    let levelDesc = 'استاندارد (هم‌سطح و هم‌سبک آزمون‌های هماهنگ استانی و کشوری آموزش و پرورش)';
    if (String(lvl).includes('آسان')) levelDesc = 'آسان (مستقیم، روان و یادآوری مفاهیم اصلی درس)';
    else if (String(lvl).includes('سخت')) levelDesc = 'سخت (مفهومی، تحلیلی و استدلالی در سطح آزمون‌های برتر)';

    const sourceBlock = srcText
      ? `متن استخراج‌شده از صفحات انتخابی (${pageList ? 'صفحات ' + pageList : 'صفحات پیوست'}):\n---\n${srcText.slice(0, 9000)}\n---`
      : 'محتوای دقیق تصاویر صفحات کتاب درسی پیوست‌شده را مبنا قرار بده.';

    const schemaSamples = [];
    const reqList = [];
    const zeroList = [];
    if (mcq > 0) {
      reqList.push(`تستی چهارگزینه‌ای (type="mcq"): دقیقاً ${mcq} سؤال`);
      schemaSamples.push('{"type":"mcq","text":"صورت سوال","score":1,"options":["گزینه ۱","گزینه ۲","گزینه ۳","گزینه ۴"],"correctIndex":0,"sourcePage":12,"explanation":"پاسخ کوتاه"}');
    } else zeroList.push('mcq');
    if (tf > 0) {
      reqList.push(`صحیح/غلط (type="tf"): دقیقاً ${tf} سؤال`);
      schemaSamples.push('{"type":"tf","text":"جمله","score":0.5,"tfCorrect":"صحیح","sourcePage":14,"explanation":"علت کوتاه"}');
    } else zeroList.push('tf');
    if (blank > 0) {
      reqList.push(`جای خالی (type="blank"): دقیقاً ${blank} سؤال`);
      schemaSamples.push('{"type":"blank","text":"جمله با ........","score":0.5,"blankWord":"کلمه","sourcePage":16,"explanation":"پاسخ"}');
    } else zeroList.push('blank');
    if (match > 0) {
      reqList.push(`وصل‌کردنی (type="match"): دقیقاً ${match} سؤال`);
      schemaSamples.push('{"type":"match","text":"وصل کنید:","score":1,"pairs":[{"a":"مورد ۱","b":"جواب ۱"},{"a":"مورد ۲","b":"جواب ۲"}],"sourcePage":16,"explanation":"کلید"}');
    } else zeroList.push('match');
    if (desc > 0) {
      reqList.push(`تشریحی (type="desc"): دقیقاً ${desc} سؤال`);
      schemaSamples.push('{"type":"desc","text":"صورت سوال تشریحی","score":1.5,"lines":2,"sourcePage":18,"explanation":"پاسخ کلیدی کوتاه"}');
    } else zeroList.push('desc');

    const totalReq = mcq + tf + blank + match + desc;
    const stepVal = (typeof window !== 'undefined' && typeof window.getScoreRoundStep === 'function')
      ? window.getScoreRoundStep()
      : 0.25;

    return `تو طراح رسمی آزمون‌های هماهنگ آموزش و پرورش ایران هستی.
یک آزمون دقیق و استاندارد برای «شعبه ${br}»${subjectHint ? ` (درس: ${subjectHint})` : ''} با سطح «${levelDesc}» و زمان «${dur} دقیقه» طراحی کن که جمع کل بارم آن دقیقاً ${target} نمره شود.

قوانین قطعی و غیرقابل‌تخطی:
۱. تمام سؤالات باید **فقط و فقط** از روی تصاویر و متن همین صفحات پیوست‌شده طراحی شوند. هرگز موضوعی خارج از این صفحات نساز.
۲. هرگز در متن سؤال (فیلد "text") شماره صفحه یا عباراتی مانند «در صفحه ۷۵»، «در روایت صفحه ۸۲»، «طبق صفحه» یا «در تصویر کتاب» ننویس؛ دانش‌آموز سر جلسه کتاب ندارد! عدد صفحه را فقط در فیلد "sourcePage" بگذار.
۳. هرگز از جلد کتاب، نام کتاب، پایه تحصیلی کتاب، فهرست مطالب یا پیشگفتار سؤال طرح نکن و هیچ دو سؤالی تکراری نباشد.
۴. **توزیع متوازن و هوشمند متناسب با بافت واقعی منبع**:
   - سؤالات را به‌صورت کاملاً متوازن بین **تمام** صفحات انتخاب‌شده (${pageList || 'پیوست‌شده'}) پخش کن؛ از هیچ صفحه‌ای بیشتر از ${Math.max(1, Math.ceil(totalReq / Math.max(1, (Array.isArray(opts.pageNumbers) && opts.pageNumbers.length) ? opts.pageNumbers.length : 4)))} سؤال پشت‌سرهم طرح نکن.
   - **توازن هوشمند بین داستان و سایر بخش‌ها (شرطی)**: اگر در صفحات انتخاب‌شده در کنار داستان یا حکایت، بخش‌های آموزشی دیگر (مانند مفاهیم اصلی، تعاریف، آیات/احادیث، قواعد، جدول‌ها یا تمرین‌ها) نیز وجود دارد، سؤالات را متناسب با سهم واقعی هر بخش پخش کن و روی جزئیات حاشیه‌ای داستان متمرکز نشو؛ اما اگر متن منبع عمدتاً یا کاملاً داستان، حکایت یا متن روایی است (مثل کتاب داستان یا درس‌های ادبیات)، بدون هیچ محدودیتی از جنبه‌های مختلف همان داستان (درک مطلب، پیام، شخصیت‌ها، واژگان و تحلیل) سؤال طرح کن.
۵. تعداد و نوع دقیق سؤالات (مجموعاً دقیقاً ${totalReq} سؤال):
   - ${reqList.join('\n   - ')}${zeroList.length ? `\n   - انواع ممنوعه (اصلاً تولید نکن): ${zeroList.join('، ')}` : ''}
۶. بارم هر سؤال مضرب رند ${stepVal} باشد، متناسب با کوتاهی/بلندی پاسخ باشد و جمع کل دقیقاً برابر ${target} شود.
۷. در "sourcePage" عدد صفحه منبع و در "explanation" پاسخ کلیدی بسیار کوتاه (حداکثر ۱ خط) بنویس تا تمام ${totalReq} سؤال کامل در خروجی JSON جا شوند.
${contractText}

${sourceBlock}

فقط و فقط JSON خالص و معتبر بدون هیچ متن اضافه برگردان:
{"detectedGrade":"پایه","detectedSubject":"نام درس","questions":[${schemaSamples.join(',')}]}`;
  }

  window.V1042UnifiedExamCore = {
    buildCleanSinglePrompt: buildCleanSinglePromptV1042
  };

  function patchUnifiedExamV1042() {
    if (!window.ExamApp || window.ExamApp._v1042Patched) return;
    window.ExamApp._v1042Patched = true;

    // ۱. پرامپت واحد، کوتاه و تمیز (بدون خواندن از #cachedPageText قدیمی و بدون لایه‌های تودرتو!)
    window.ExamApp.buildExamPrompt = function(br = this.currentBranch, extraNote = '') {
      const selected = window.V1040PageBaromManager ? window.V1040PageBaromManager.getSelectedPages() : [];
      const rulesMap = window.V1040PageBaromManager ? window.V1040PageBaromManager.rules : {};
      const contractText = (window.V1040ExamCore && selected.length)
        ? window.V1040ExamCore.buildPerPageContractText(rulesMap, selected)
        : '';

      const pageNums = Array.isArray(this._v1042ActivePageNums) && this._v1042ActivePageNums.length
        ? this._v1042ActivePageNums
        : selected;

      const target = typeof this.roundToQuarter === 'function'
        ? this.roundToQuarter(document.getElementById('aiTotalTarget')?.value || 10)
        : (Number(document.getElementById('aiTotalTarget')?.value) || 10);

      return buildCleanSinglePromptV1042({
        branch: br,
        level: document.getElementById('aiLevel')?.value || 'استاندارد',
        duration: Number(document.getElementById('aiExamDuration')?.value) || 20,
        target,
        mcq: Math.max(0, Number(document.getElementById('aiCountMcq')?.value) || 0),
        tf: Math.max(0, Number(document.getElementById('aiCountTf')?.value) || 0),
        blank: Math.max(0, Number(document.getElementById('aiCountBlank')?.value) || 0),
        match: Math.max(0, Number(document.getElementById('aiCountMatch')?.value) || 0),
        desc: Math.max(0, Number(document.getElementById('aiCountDesc')?.value) || 0),
        pageNumbers: pageNums,
        subjectHint: this.state?.header?.subject || '',
        contractText: (contractText + (extraNote ? '\n' + extraNote : '')).trim(),
        sourceText: this._lastExamSourceText || ''
      });
    };

    // ۲. موتور واحد تولید آزمون (تصویرمحور با کیفیت 1.25 مثل gemini-code + حفظ صفحات قفل‌شده و حذف صفحات غیرآموزشی)
    window.ExamApp.generateQuestionsByAI = async function() {
      const selected = (this.selectedPdfPages && this.selectedPdfPages.size > 0)
        ? [...this.selectedPdfPages].map(Number).filter(n => n >= 1).sort((a, b) => a - b)
        : [];

      const targetTotal = window.V1040PageBaromManager
        ? window.V1040PageBaromManager.getTargetTotal()
        : (Number(document.getElementById('aiTotalTarget')?.value) || 10);

      // بررسی سقف بارم صفحه‌به‌صفحه قبل از ارسال
      if (window.V1040PageBaromManager && selected.length) {
        let allocated = 0;
        selected.forEach(p => {
          const r = window.V1040PageBaromManager.getRule(p);
          if (r.score) allocated = round2(allocated + r.score);
        });
        if (allocated > targetTotal + 0.001) {
          if (typeof toast === 'function') toast(`⚠️ مجموع بارم صفحات (${toFa(allocated)}) از جمع کل آزمون (${toFa(targetTotal)}) بیشتر است.`);
          return;
        }
      }

      if (!selected.length && (!this.tempAiImages || !this.tempAiImages.length)) {
        if (typeof toast === 'function') toast('⚠️ لطفاً ابتدا صفحات موردنظر درس را از گالری کتاب PDF انتخاب کنید.');
        return;
      }

      const btn = document.getElementById('btnRunAi');
      const oldHtml = btn ? btn.innerHTML : '';
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = '⏳ در حال تصویربرداری دقیق از صفحات درس و طراحی آزمون...';
      }

      const aiCancelCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      let userCancelled = false;
      let finishedOk = false;
      if (window.DamProgress) {
        window.DamProgress.start({
          title: '✨ طراحی هوشمند آزمون',
          stage: 'شروع خوانش و فشرده‌سازی صفحات انتخاب‌شده...',
          estimatedSec: 28,
          initialPct: 6,
          steps: [
            'خواندن و فشرده‌سازی صفحات انتخاب‌شده',
            'ارسال صفحات به سرور جمنای',
            'منتظر دریافت پاسخ و طراحی سؤالات',
            'اعتبارسنجی سؤالات و چیدمان برگه A4'
          ],
          activeStep: 0,
          onCancel: () => { userCancelled = true; try { aiCancelCtrl?.abort(new Error('USER_CANCELLED')); } catch (_) {} }
        });
        if (aiCancelCtrl) window.DamProgress.bindAbort(aiCancelCtrl);
      }
      try {
        // همیشه منبع قبلی را پاک کن تا هیچ متن کهنه‌ای از کتاب/صفحه دیگر وارد نشود
        this._lastExamSourceText = '';
        this._v1042ActivePageNums = [];
        this._v1037PageChunks = [];

        if (selected.length > 0 && this.pdfDoc) {
          const totalBookPages = this.pdfDoc.numPages || 0;
          const pageTextCache = new Map();

          const readPageText = async (p) => {
            if (pageTextCache.has(p)) return pageTextCache.get(p);
            if (p < 1 || p > totalBookPages) return '';
            try {
              const page = await this.pdfDoc.getPage(p);
              const tc = await page.getTextContent();
              let cleanP = window.TeachAssistant && typeof window.TeachAssistant.cleanPersianPdfText === 'function'
                ? window.TeachAssistant.cleanPersianPdfText(tc.items)
                : (typeof window.repairSpacedPersianText === 'function'
                    ? window.repairSpacedPersianText(tc.items.map(i => i.str).join(' '))
                    : tc.items.map(i => i.str).join(' '));
              if (window.V1035ExamIntelligence) {
                cleanP = window.V1035ExamIntelligence.cleanNoiseFromPageText(cleanP);
              }
              pageTextCache.set(p, cleanP);
              return cleanP;
            } catch (_) {
              return '';
            }
          };

          // ۱. احترام کامل به انتخاب دقیق معلم (تا ۸ صفحه دقیقاً همان صفحات انتخابی معلم؛ فقط برای بازه‌های خیلی بزرگ نمونه‌برداری لایه‌ای)
          let eduPages = [];
          if (selected.length <= 8) {
            for (const p of selected) {
              const txt = await readPageText(p);
              eduPages.push({ page: p, text: txt });
            }
          } else if (window.V1039AdaptiveExam) {
            eduPages = await window.V1039AdaptiveExam.selectAdaptiveEducationalPages(selected, readPageText, totalBookPages);
          }

          // ۲. تضمین حضور قطعی صفحاتی که معلم برای آن‌ها بارم یا نوع دستی تعیین کرده است
          const rulesMap = window.V1040PageBaromManager ? window.V1040PageBaromManager.rules : {};
          const existingNums = new Set(eduPages.map(x => x.page));
          for (const p of selected) {
            const r = rulesMap[String(p)];
            if (r && ((r.type && r.type !== 'auto') || r.score !== null) && !existingNums.has(p)) {
              const txt = await readPageText(p);
              eduPages.push({ page: p, text: txt });
              existingNums.add(p);
            }
          }
          eduPages.sort((a, b) => a.page - b.page);

          // اگر PDF اسکن‌شده (تصویری بدون لایه متن) بود، خود صفحات انتخابی را مستقیم به صورت تصویر بفرست!
          if (!eduPages.length) {
            const fallbackPages = selected.slice(0, 8);
            eduPages = fallbackPages.map(p => ({ page: p, text: '' }));
          }

          // v13.0.116: استخراج متن متوازن از تمام صفحات انتخابی (بدون حذف نیمی از صفحات) + حداکثر ۶ تصویر کلیدی برای سرعت موبایل
          const allEduPagesForText = eduPages.slice();
          const finalPages = eduPages.length <= 6
            ? eduPages
            : Array.from({ length: 6 }, (_, i) => eduPages[Math.min(eduPages.length - 1, Math.round(i * (eduPages.length - 1) / 5))])
                .filter((v, i, a) => a.findIndex(x => x.page === v.page) === i);

          const freshImgs = [];
          const pageChunks = [];
          let _pgDone = 0;
          const renderOnePageFast = async (item) => {
            if (userCancelled || aiCancelCtrl?.signal?.aborted) return null;
            let page = null, c = null, imgRes = null;
            try {
              page = await this.pdfDoc.getPage(item.page);
              const baseVp = page.getViewport({ scale: 1.0 });
              const maxDim = Math.max(baseVp.width || 1, baseVp.height || 1);
              const fitScale = Math.min(1.0, 840 / maxDim);
              const vp = page.getViewport({ scale: fitScale });
              c = document.createElement('canvas');
              c.width = Math.max(1, Math.floor(vp.width));
              c.height = Math.max(1, Math.floor(vp.height));
              const renderTask = page.render({ canvasContext: c.getContext('2d'), viewport: vp });
              await Promise.race([
                renderTask.promise,
                new Promise((_, rej) => setTimeout(() => { try { renderTask.cancel?.(); } catch (_) {} rej(new Error('PAGE_RENDER_TIMEOUT')); }, 10000))
              ]);
              imgRes = { mimeType: 'image/jpeg', base64: c.toDataURL('image/jpeg', 0.62).split(',')[1] };
            } catch (_) {
            } finally {
              if (c) { c.width = 0; c.height = 0; }
              try { page?.cleanup?.(); } catch (_) {}
            }
            _pgDone++;
            if (window.DamProgress) {
              const pgPct = 8 + Math.round((_pgDone / Math.max(1, finalPages.length)) * 26);
              window.DamProgress.update(pgPct, `آماده‌سازی سریع صفحه ${toFa(_pgDone)} از ${toFa(finalPages.length)} (ص ${toFa(item.page)})...`, 0);
            }
            return { imgRes, item };
          };
          for (let bi = 0; bi < finalPages.length; bi += 3) {
            if (userCancelled || aiCancelCtrl?.signal?.aborted) break;
            const batchOut = await Promise.all(finalPages.slice(bi, bi + 3).map(renderOnePageFast));
            batchOut.forEach(res => {
              if (!res) return;
              if (res.imgRes) freshImgs.push(res.imgRes);
              // متن کامل صفحات به‌صورت متوازن از allEduPagesForText در ادامه اضافه می‌شود
            });
          }

          this.tempAiImages = freshImgs;
          this._v1037PageChunks = pageChunks;
          this._v1042ActivePageNums = finalPages.map(x => x.page);
          this._lastExamSourceText = pageChunks.join('\n\n');
        }

        if (userCancelled || aiCancelCtrl?.signal?.aborted) throw new Error('USER_CANCELLED');

        if (window.DamProgress) {
          const imgCnt = (this.tempAiImages || []).length;
          window.DamProgress.update(36, imgCnt ? `در حال ارسال ${toFa(imgCnt)} صفحه به سرور جمنای...` : 'در حال ارسال متن درس به سرور جمنای...', 1);
        }

        // ذخیره خودکار بازه صفحات اخیر این کتاب برای انتخاب تک‌لمسی در دفعات بعد
        if (selected.length > 0 && typeof this.saveRecentPdfRange === 'function') {
          this.saveRecentPdfRange(selected[0], selected[selected.length - 1]);
        }

        const prompt = this.buildExamPrompt(this.currentBranch);
        const waitRecvTimer = setTimeout(() => {
          if (!userCancelled && !aiCancelCtrl?.signal?.aborted && window.DamProgress && window.DamProgress.isActive()) {
            window.DamProgress.update(48, 'ارسال انجام شد — منتظر دریافت پاسخ از جمنای...', 2);
          }
        }, 600);
        let raw = null;
        try {
          raw = await this.callArgonAI(prompt, this.tempAiImages || [], {
            signal: aiCancelCtrl?.signal,
            temperature: 0.35,
            isJson: true,
            maxOutputTokens: 16384,
            feature: 'exam_builder'
          });
        } finally {
          clearTimeout(waitRecvTimer);
        }

        if (userCancelled || aiCancelCtrl?.signal?.aborted) throw new Error('USER_CANCELLED');
        if (window.DamProgress) {
          window.DamProgress.update(78, 'اعتبارسنجی سؤالات، رفع تکرار و تراز بارم...', 2);
        }

        const stripPageRefFromStem = (txt) => {
          let s = String(txt || '').trim();
          s = s.replace(/^(?:در\s+(?:روایت|داستان|متن|فعالیت|جدول|تصویر|درس)?\s*صفحه[‌\s]*[\d۰-۹]+[،,:\-\s]*)/u, '');
          s = s.replace(/^(?:بر\s+اساس|مطابق|طبق)\s+(?:متن|تصویر|روایت)?\s*صفحه[‌\s]*[\d۰-۹]+[،,:\-\s]*/u, '');
          s = s.replace(/\s*\(?\s*(?:در\s+)?صفحه[‌\s]*[\d۰-۹]+\s*\)?\s*[،,]?/gu, ' ');
          return s.replace(/\s{2,}/g, ' ').replace(/^[،,:؛\-\s]+/, '').trim() || String(txt || '').trim();
        };

        if (this.parseAndAddQuestions(raw, this.currentBranch, this.state.switches.clearBeforeAi)) {
          // ۱. پاک‌سازی «در صفحه ۷۵...» از متن سؤالات و اعمال قفل بارم
          let list = this.getQuestions();
          const reqCounts = {
            mcq: Math.max(0, Number(document.getElementById('aiCountMcq')?.value) || 0),
            tf: Math.max(0, Number(document.getElementById('aiCountTf')?.value) || 0),
            blank: Math.max(0, Number(document.getElementById('aiCountBlank')?.value) || 0),
            match: Math.max(0, Number(document.getElementById('aiCountMatch')?.value) || 0),
            desc: Math.max(0, Number(document.getElementById('aiCountDesc')?.value) || 0)
          };
          const expectedTotal = reqCounts.mcq + reqCounts.tf + reqCounts.blank + reqCounts.match + reqCounts.desc;

          // اگر معلم پاک کردن سؤالات قبلی را روشن کرده، انواع ناخواسته (تعداد ۰) را حذف کن تا برگه دقیقاً مطابق تنظیمات باشد
          if (this.state?.switches?.clearBeforeAi && expectedTotal > 0) {
            const kept = list.filter(q => (reqCounts[q?.type] || 0) > 0);
            if (kept.length > 0 && kept.length !== list.length) {
              this.state.branches[this.currentBranch] = kept;
              list = kept;
            }
          }

          const rulesMap = window.V1040PageBaromManager ? window.V1040PageBaromManager.rules : {};
          const usedRules = new Set();
          list.forEach(q => {
            if (q && q.text) q.text = stripPageRefFromStem(q.text);
            const pKey = q.sourcePage ? String(q.sourcePage) : '';
            const rule = pKey ? rulesMap[pKey] : null;
            if (rule && !usedRules.has(pKey)) {
              if (rule.score) {
                q.score = rule.score;
                q._lockedScore = true;
              }
              usedRules.add(pKey);
            }
          });

          // ۲. جبران هوشمند دقیقاً بر اساس نوعِ کم‌آمده (هرگز تشریحی ناخواسته اضافه نمی‌کند!)
          const gotCounts = { mcq: 0, tf: 0, blank: 0, match: 0, desc: 0 };
          list.forEach(q => { if (q && q.type in gotCounts) gotCounts[q.type]++; });
          const deficits = [];
          const schemaByType = {
            mcq: '{"type":"mcq","text":"صورت سوال","score":1,"options":["گزینه ۱","گزینه ۲","گزینه ۳","گزینه ۴"],"correctIndex":0,"sourcePage":12,"explanation":"پاسخ کوتاه"}',
            tf: '{"type":"tf","text":"جمله","score":0.5,"tfCorrect":"صحیح","sourcePage":14,"explanation":"علت کوتاه"}',
            blank: '{"type":"blank","text":"جمله با ........","score":0.5,"blankWord":"کلمه","sourcePage":16,"explanation":"پاسخ"}',
            match: '{"type":"match","text":"وصل کنید:","score":1,"pairs":[{"a":"مورد ۱","b":"جواب ۱"},{"a":"مورد ۲","b":"جواب ۲"}],"sourcePage":16,"explanation":"کلید"}',
            desc: '{"type":"desc","text":"صورت سوال تشریحی","score":1.5,"lines":2,"sourcePage":18,"explanation":"پاسخ کلیدی کوتاه"}'
          };
          const typeNamesFa = { mcq: 'تستی چهارگزینه‌ای (mcq)', tf: 'صحیح/غلط (tf)', blank: 'جای خالی (blank)', match: 'وصل‌کردنی (match)', desc: 'تشریحی (desc)' };
          let totalMissing = 0;
          const topSchemas = [];
          for (const t of ['mcq', 'tf', 'blank', 'match', 'desc']) {
            const need = Math.max(0, reqCounts[t] - gotCounts[t]);
            if (need > 0) {
              const capped = Math.min(need, 12 - totalMissing);
              if (capped > 0) {
                deficits.push(`${typeNamesFa[t]}: دقیقاً ${capped} سؤال`);
                topSchemas.push(schemaByType[t]);
                totalMissing += capped;
              }
            }
          }

          if (totalMissing > 0 && list.length > 0 && !userCancelled && typeof this.callArgonAI === 'function') {
            try {
              if (window.DamProgress) window.DamProgress.update(84, `تکمیل دقیق ${toFa(totalMissing)} سؤال باقی‌مانده مطابق تنظیمات...`, 2);
              const existingTxt = list.map((x, i) => `${i + 1}. ${x.text}`).join('\n');
              const srcChunk = (this._lastExamSourceText && this._lastExamSourceText.length >= 40)
                ? `متن درس:\n${this._lastExamSourceText.slice(0, 4200)}`
                : 'از همان تصاویر صفحات انتخابی کتاب استفاده کن.';
              const topUpPrompt = `دقیقاً سؤالات باقی‌مانده زیر را با همان نوعِ مشخص‌شده طراحی کن تا هیچ تکراری با سؤالات قبلی نداشته باشد و در متن سؤال شماره صفحه ننویس:\n- ${deficits.join('\n- ')}\nسؤالات قبلی (تکرار نشود):\n${existingTxt}\n${srcChunk}\nفقط JSON معتبر برگردان: {"questions":[${topSchemas.join(',')}]}`;
              const topImgs = (this._lastExamSourceText && this._lastExamSourceText.length >= 40) ? [] : (this.tempAiImages || []).slice(0, 4);
              const rawTop = await this.callArgonAI(topUpPrompt, topImgs, { signal: aiCancelCtrl?.signal, temperature: 0.35, isJson: true, maxOutputTokens: 16384, feature: 'exam_builder' });
              this.parseAndAddQuestions(rawTop, this.currentBranch, false);
              // پاک‌سازی مجدد متن و حذف هر نوع غیرمجازِ احتمالی
              const afterList = this.getQuestions();
              afterList.forEach(q => { if (q && q.text) q.text = stripPageRefFromStem(q.text); });
              if (this.state?.switches?.clearBeforeAi && expectedTotal > 0) {
                const keptFinal = afterList.filter(q => (reqCounts[q?.type] || 0) > 0);
                if (keptFinal.length > 0) this.state.branches[this.currentBranch] = keptFinal;
              }
            } catch (_) {}
          }

          if (window.DamProgress) {
            window.DamProgress.update(92, 'چیدمان نهایی برگه A4 و آماده‌سازی پیش‌نمایش...', 3);
          }

          if (window.DamExamQualityV1312) {
            const curBranchList = this.getQuestions();
            const cleaned = window.DamExamQualityV1312.processExamQuestions(curBranchList);
            if (cleaned.length > 0) this.state.branches[this.currentBranch] = cleaned;
          }
          this._lastAiEngineLabel = (window.V950AiTransport?.proxyState?.provider === 'cloudflare_ai')
            ? '☁️ پشتیبان کلادفلر'
            : '✨ جمنای';
          this.balanceScoresTo(targetTotal);
          const targetPagesFit = Number(document.getElementById('aiTargetPages')?.value ?? 1);
          if (targetPagesFit > 0 && typeof this.fitSheetToPages === 'function') {
            this.fitSheetToPages(targetPagesFit);
          }
          if (typeof this.autoSyncToOnlineExam === 'function') {
            this.autoSyncToOnlineExam(false);
          }
          this.openTab('preview', document.getElementById('mobPreviewTabBtn'));
          finishedOk = true;
          if (window.DamProgress) window.DamProgress.done('آزمون با موفقیت طراحی شد ✨');
          if (typeof toast === 'function') toast('✅ آزمون دقیق و استاندارد فقط از صفحات انتخاب‌شده طراحی شد ✨');
        } else {
          if (window.DamProgress) window.DamProgress.fail();
        }
      } catch (e) {
        if (window.DamProgress) window.DamProgress.fail();
        const em = String(e?.faError || e?.message || e || '');
        if (!userCancelled && em !== 'USER_CANCELLED' && e?.name !== 'AbortError') {
          const isQualityOrQuota = e?.code === 'HIGH_QUALITY_AI_UNAVAILABLE'
            || e?.status === 429
            || e?.status === 503
            || /کیفیت|سهمیه|جمنای|429/.test(em);
          if (isQualityOrQuota && typeof window.showDamQualityAlertModal === 'function') {
            window.showDamQualityAlertModal(e, () => {
              const b = document.getElementById('btnAiGenExam');
              if (b && !b.disabled) b.click();
            });
          } else if (typeof toast === 'function') {
            toast('⚠️ ' + em, { type: 'error', duration: 7500 });
          }
        }
      } finally {
        if (!finishedOk && window.DamProgress && window.DamProgress.isActive()) {
          window.DamProgress.hide();
        }
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = oldHtml;
        }
      }
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(patchUnifiedExamV1042, 520));
  } else {
    setTimeout(patchUnifiedExamV1042, 520);
  }
})();
;

// ============================================================================
// v13.0.116: میان‌بُرهای نوع سؤال، نوار راهنمای زنده و تاریخچه بازه صفحات هر کتاب
// ============================================================================
(function initExamStudioV1307Helpers() {
  const toFa = (v) => String(v ?? '').replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
  const RECENT_RANGES_KEY = 'dam_recent_pdf_ranges_v1';

  function getActiveBookRangeKey() {
    const id = (typeof db !== 'undefined' && db?.cachedBook?.id) || '';
    const name = (typeof db !== 'undefined' && db?.cachedBook?.name) || '';
    return id || name || 'default_pdf_book';
  }

  function installHelpers() {
    if (!window.ExamApp || window.ExamApp._v1307HelpersInstalled) return;
    window.ExamApp._v1307HelpersInstalled = true;

    window.ExamApp.updateLiveExamSummary = function() {
      const bar = document.getElementById('examLiveSummaryBar');
      if (!bar) return;
      const mcq = Math.max(0, Number(document.getElementById('aiCountMcq')?.value) || 0);
      const tf = Math.max(0, Number(document.getElementById('aiCountTf')?.value) || 0);
      const blank = Math.max(0, Number(document.getElementById('aiCountBlank')?.value) || 0);
      const match = Math.max(0, Number(document.getElementById('aiCountMatch')?.value) || 0);
      const desc = Math.max(0, Number(document.getElementById('aiCountDesc')?.value) || 0);
      const totalQ = mcq + tf + blank + match + desc;
      const target = Math.max(0.25, Number(document.getElementById('aiTotalTarget')?.value) || 10);
      const estMin = Math.max(5, Math.round(mcq * 1.0 + tf * 0.6 + blank * 1.0 + match * 2.0 + desc * 3.0));
      const avgScore = totalQ > 0 ? (Math.round((target / totalQ) * 100) / 100) : 0;
      if (totalQ === 0) {
        bar.textContent = '⚠️ لطفاً تعداد حداقل یک نوع سؤال را وارد کنید.';
        return;
      }
      bar.textContent = `📊 جمع: ${toFa(totalQ)} سؤال | ⏱️ زمان پیشنهادی: ${toFa(estMin)} دقیقه | ⚖️ میانگین هر سؤال: ${toFa(avgScore)} نمره`;
    };

    window.ExamApp.applyQuestionTypePreset = function(mode) {
      const m = Math.max(5, Math.min(180, parseInt(String(document.getElementById('aiExamDuration')?.value || '20').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))) || 20));
      const setV = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
      if (mode === 'mcq_only') {
        const cnt = Math.max(4, Math.min(30, Math.round(m)));
        setV('aiCountMcq', cnt); setV('aiCountTf', 0); setV('aiCountBlank', 0); setV('aiCountMatch', 0); setV('aiCountDesc', 0);
      } else if (mode === 'desc_only') {
        const cnt = Math.max(2, Math.min(15, Math.round(m / 3)));
        setV('aiCountMcq', 0); setV('aiCountTf', 0); setV('aiCountBlank', 0); setV('aiCountMatch', 0); setV('aiCountDesc', cnt);
      } else {
        const cfg = m <= 15 ? [4, 2, 1, 0, 1] : m <= 25 ? [4, 2, 2, 0, 2] : [6, 4, 2, 1, 3];
        setV('aiCountMcq', cfg[0]); setV('aiCountTf', cfg[1]); setV('aiCountBlank', cfg[2]); setV('aiCountMatch', cfg[3]); setV('aiCountDesc', cfg[4]);
      }
      this.updateLiveExamSummary();
      if (typeof this.syncPdfInlineFromMain === 'function') this.syncPdfInlineFromMain();
    };

    window.ExamApp.saveRecentPdfRange = function(fromP, toP) {
      const f = Math.max(1, Number(fromP) || 1);
      const t = Math.max(f, Number(toP) || f);
      try {
        const all = JSON.parse(localStorage.getItem(RECENT_RANGES_KEY) || '{}') || {};
        const key = getActiveBookRangeKey();
        const arr = Array.isArray(all[key]) ? all[key] : [];
        const label = f === t ? `ص ${toFa(f)}` : `ص ${toFa(f)} تا ${toFa(t)}`;
        const filtered = arr.filter(x => !(x.from === f && x.to === t));
        filtered.unshift({ from: f, to: t, label });
        all[key] = filtered.slice(0, 5);
        localStorage.setItem(RECENT_RANGES_KEY, JSON.stringify(all));
      } catch (_) {}
      this.renderRecentPdfRanges();
    };

    window.ExamApp.renderRecentPdfRanges = function() {
      const box = document.getElementById('pdfRecentRangesBar');
      if (!box) return;
      let arr = [];
      try {
        const all = JSON.parse(localStorage.getItem(RECENT_RANGES_KEY) || '{}') || {};
        arr = Array.isArray(all[getActiveBookRangeKey()]) ? all[getActiveBookRangeKey()] : [];
      } catch (_) {}
      if (!arr.length) {
        box.style.display = 'none';
        box.innerHTML = '';
        return;
      }
      box.style.display = 'flex';
      box.innerHTML = '<span style="font-size:11px;font-weight:700;color:var(--muted)">📌 بازه‌های اخیر:</span>' +
        arr.map(r => `<button type="button" class="btn soft btn-sm" style="font-size:11px;padding:4px 8px" onclick="ExamApp.applyRecentPdfRange(${Number(r.from)},${Number(r.to)})">${r.label}</button>`).join('');
    };

    window.ExamApp.applyRecentPdfRange = function(fromP, toP) {
      if (!this.pdfDoc) return;
      const f = Math.max(1, Math.min(this.pdfDoc.numPages, Number(fromP) || 1));
      const t = Math.max(f, Math.min(this.pdfDoc.numPages, Number(toP) || f));
      const fEl = document.getElementById('pdfRangeFrom');
      const tEl = document.getElementById('pdfRangeTo');
      if (fEl) fEl.value = f;
      if (tEl) tEl.value = t;
      this.selectedPdfPages.clear();
      for (let p = f; p <= t; p++) this.selectedPdfPages.add(p);
      this.renderPdfGallery();
      if (typeof toast === 'function') toast(`بازه صفحات ${toFa(f)} تا ${toFa(t)} انتخاب شد 📚`);
    };

    // Hook selectPdfRange to also save range history
    const origSelectRange = window.ExamApp.selectPdfRange;
    if (typeof origSelectRange === 'function') {
      window.ExamApp.selectPdfRange = function() {
        const res = origSelectRange.apply(this, arguments);
        const f = parseInt(document.getElementById('pdfRangeFrom')?.value) || 1;
        const t = parseInt(document.getElementById('pdfRangeTo')?.value) || f;
        this.saveRecentPdfRange(f, t);
        return res;
      };
    }

    // Bind live summary updates on total target & duration inputs
    ['aiTotalTarget', 'aiExamDuration'].forEach(id => {
      const el = document.getElementById(id);
      if (el && !el._v1307Bound) {
        el._v1307Bound = true;
        el.addEventListener('input', () => window.ExamApp.updateLiveExamSummary());
      }
    });
    window.ExamApp.updateLiveExamSummary();
    window.ExamApp.renderRecentPdfRanges();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(installHelpers, 120));
  } else {
    setTimeout(installHelpers, 120);
  }
})();


/* ==================== v13.0.116: نگهبان کیفیت سؤالات (پاک‌سازی غیرفارسی، حذف تکراری، بُر زدن متعادل گزینه‌ها) ==================== */
(function initDamExamQualityV1312() {
  const CJK_RE = /[\u3000-\u303F\u3040-\u309F\u30A0-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF]+/g;
  const STOP_WORDS = new Set(['از', 'در', 'به', 'با', 'که', 'این', 'آن', 'است', 'را', 'می', 'برای', 'چه', 'کدام', 'چگونه', 'چرا', 'چیست', 'شود', 'دارد', 'بود', 'های', 'بر', 'اساس', 'متن', 'درس', 'زیر', 'یک', 'دو', 'او', 'وی', 'خود']);

  function sanitizePersianText(str) {
    if (typeof str !== 'string') return str;
    let s = str.replace(CJK_RE, ' ').replace(/đúng/gi, 'درست').replace(/[\u0100-\u024F\u1E00-\u1EFF]+/g, ' ');
    s = s.replace(/چیزیرا/g, 'چیزی را').replace(/کسیرا/g, 'کسی را').replace(/آنرا/g, 'آن را').replace(/اینرا/g, 'این را');
    s = s.replace(/\s{2,}/g, ' ').trim();
    return s;
  }

  function sanitizeQuestion(q) {
    if (!q || typeof q !== 'object') return q;
    if (q.text) q.text = sanitizePersianText(q.text);
    if (q.explanation) q.explanation = sanitizePersianText(q.explanation);
    if (q.blankWord) q.blankWord = sanitizePersianText(q.blankWord);
    if (Array.isArray(q.options)) {
      q.options = q.options.map(o => sanitizePersianText(String(o || '')));
    }
    return q;
  }

  function tokenizeStem(text) {
    const clean = String(text || '')
      .replace(/[؟?!.,،؛:()«»"'\-]/g, ' ')
      .replace(/[ي]/g, 'ی').replace(/[ك]/g, 'ک')
      .toLowerCase();
    return new Set(clean.split(/\s+/).filter(w => w.length >= 2 && !STOP_WORDS.has(w)));
  }

  function jaccardSimilarity(setA, setB) {
    if (!setA.size || !setB.size) return 0;
    let inter = 0;
    for (const w of setA) if (setB.has(w)) inter++;
    const union = setA.size + setB.size - inter;
    return union > 0 ? inter / union : 0;
  }

  function deduplicateQuestions(list, threshold = 0.62) {
    if (!Array.isArray(list)) return [];
    const kept = [];
    const keptTokens = [];
    for (const q of list) {
      if (!q || !String(q.text || '').trim()) continue;
      const tok = tokenizeStem(q.text);
      let isDup = false;
      for (let i = 0; i < keptTokens.length; i++) {
        if (jaccardSimilarity(tok, keptTokens[i]) >= threshold) {
          isDup = true;
          break;
        }
      }
      if (!isDup) {
        kept.push(q);
        keptTokens.push(tok);
      }
    }
    return kept;
  }

  function balanceMcqOptions(list) {
    if (!Array.isArray(list)) return list;
    let slotPool = [];
    const nextBalancedSlot = () => {
      if (!slotPool.length) {
        slotPool = [0, 1, 2, 3];
        for (let i = slotPool.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [slotPool[i], slotPool[j]] = [slotPool[j], slotPool[i]];
        }
      }
      return slotPool.pop();
    };

    for (const q of list) {
      if (!q || q.type !== 'mcq' || !Array.isArray(q.options) || q.options.length !== 4) continue;
      const hasPositional = q.options.some(o => /همه موارد|همه گزینه‌ها|گزینه|هیچ‌کدام|هیچکدام|الف و ب|ب و ج/i.test(String(o || '')));
      if (hasPositional) continue;
      const curIdx = Number.isInteger(q.correctIndex) ? q.correctIndex : (Number.isInteger(q.ans) ? q.ans : 0);
      if (curIdx < 0 || curIdx > 3) continue;

      const targetIdx = nextBalancedSlot();
      const correctText = q.options[curIdx];
      const others = q.options.filter((_, idx) => idx !== curIdx);
      for (let i = others.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [others[i], others[j]] = [others[j], others[i]];
      }
      const newOpts = [];
      let oi = 0;
      for (let k = 0; k < 4; k++) {
        newOpts.push(k === targetIdx ? correctText : others[oi++]);
      }
      q.options = newOpts;
      if ('correctIndex' in q) q.correctIndex = targetIdx;
      if ('ans' in q) q.ans = targetIdx;
    }
    return list;
  }

  function processExamQuestions(list) {
    if (!Array.isArray(list)) return [];
    list.forEach(sanitizeQuestion);
    const unique = deduplicateQuestions(list, 0.62);
    balanceMcqOptions(unique);
    return unique;
  }

  window.DamExamQualityV1312 = {
    sanitizePersianText,
    sanitizeQuestion,
    deduplicateQuestions,
    balanceMcqOptions,
    processExamQuestions
  };
})();

/* v13.0.116: کارت هشدار شیک «حفظ کیفیت آزمون» با گزارش شفاف وضعیت کلیدهای جمنای */
window.showDamQualityAlertModal = function (errObj, onRetry) {
  try {
    const existing = document.getElementById('damQualityAlertModal');
    if (existing) existing.remove();
    const esc = (s) => String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const msg = String(errObj?.faError || errObj?.message || 'مدل‌های باکیفیت جمنای در این لحظه پاسخ ندادند. برای حفظ اعتبار برگه امتحانی، از مدل‌های ضعیف استفاده نشد.');
    const details = Array.isArray(errObj?.detailErrors) ? errObj.detailErrors.filter(Boolean) : [];
    const has429 = errObj?.status === 429 || details.some(x => /:429|:cooldown/.test(String(x)));
    const tipText = has429
      ? '💡 نکته: سهمیه رایگان گوگل دقیقه‌ای است و معمولاً ۶۰ ثانیه بعد دوباره باز می‌شود. همچنین می‌توانید با دکمه «سلامت کلیدها» وضعیت تک‌تک ۴ کلید جمنای را همین الان ببینید.'
      : '💡 نکته: برای دیدن علت دقیق پاسخ ندادن هر کدام از کلیدهای جمنای، روی «بررسی سلامت کلیدها» بزنید یا کمی بعد دوباره تلاش کنید.';

    const wrap = document.createElement('div');
    wrap.id = 'damQualityAlertModal';
    wrap.className = 'dam-alert-backdrop';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.innerHTML = `
      <div class="dam-alert-card">
        <div class="dam-alert-head">
          <div class="dam-alert-shield">🛡️</div>
          <div>
            <h3 class="dam-alert-title">توقف برای حفظ کیفیت آزمون</h3>
            <p class="dam-alert-sub">سیاست سخت‌گیرانه جمنای باکیفیت · بدون مدل ضعیف</p>
          </div>
        </div>
        <div class="dam-alert-body">${esc(msg)}</div>
        <p class="dam-alert-tip">${esc(tipText)}</p>
        ${details.length ? `
          <details class="dam-alert-details">
            <summary>🔍 جزئیات فنی وضعیت کلیدها (${details.length} مورد)</summary>
            <div class="dam-alert-errchips">
              ${details.map(d => `<span class="dam-alert-errchip">${esc(d)}</span>`).join('')}
            </div>
          </details>
        ` : ''}
        <div class="dam-alert-actions">
          <button type="button" class="btn primary" id="damQualRetryBtn">🔄 تلاش مجدد</button>
          <button type="button" class="btn soft" id="damQualDiagBtn">🔍 سلامت کلیدها</button>
          <button type="button" class="btn gray" id="damQualCloseBtn">متوجه شدم</button>
        </div>
      </div>
    `;
    const close = () => wrap.remove();
    wrap.addEventListener('click', (ev) => { if (ev.target === wrap) close(); });
    document.body.appendChild(wrap);
    const retryBtn = document.getElementById('damQualRetryBtn');
    const diagBtn = document.getElementById('damQualDiagBtn');
    const closeBtn = document.getElementById('damQualCloseBtn');
    if (closeBtn) closeBtn.onclick = close;
    if (retryBtn) {
      retryBtn.onclick = () => {
        close();
        if (typeof onRetry === 'function') setTimeout(onRetry, 120);
      };
    }
    if (diagBtn) {
      diagBtn.onclick = () => {
        close();
        if (window.UnifiedAiEngine && typeof window.UnifiedAiEngine.checkProxyHealth === 'function') {
          window.UnifiedAiEngine.checkProxyHealth(true);
        }
      };
    }
  } catch (_) {
    if (typeof toast === 'function') toast('⚠️ ' + String(errObj?.faError || errObj?.message || 'خطای کیفیت هوش مصنوعی'), { type: 'warn', duration: 8000 });
  }
};

/* v13.0.116: ذخیره دائمی و لحظه‌ای تنظیمات آزمون‌ساز (مقاوم در برابر رفرش و بروزرسانی PWA) */
(function initDamExamPrefsV1316() {
  const EXAM_PREFS_KEY = 'dam_exam_prefs_v1';
  const VALUE_IDS = [
    'aiExamDuration', 'aiTotalTarget', 'aiScoreRoundStep', 'aiTargetPages',
    'aiCountMcq', 'aiCountTf', 'aiCountBlank', 'aiCountMatch', 'aiCountDesc',
    'aiLevel', 'pdfTotalTarget', 'pdfLevelSelect', 'pdfRoundStepSelect',
    'pdfCountMcq', 'pdfCountTf', 'pdfCountBlank', 'pdfCountMatch', 'pdfCountDesc'
  ];
  const CHECK_IDS = ['swClearBeforeAi'];

  function saveExamFormPrefs() {
    try {
      const snap = { values: {}, checks: {}, updatedAt: Date.now() };
      for (const id of VALUE_IDS) {
        const el = document.getElementById(id);
        if (el && el.value !== undefined) snap.values[id] = String(el.value);
      }
      for (const id of CHECK_IDS) {
        const el = document.getElementById(id);
        if (el) snap.checks[id] = Boolean(el.checked);
      }
      if (window.ExamApp && typeof window.ExamApp.targetFitPages === 'number') {
        snap.targetFitPages = window.ExamApp.targetFitPages;
      }
      localStorage.setItem(EXAM_PREFS_KEY, JSON.stringify(snap));
      if (window.ExamApp && window.ExamApp.state) {
        window.ExamApp.state.savedFormPrefs = snap;
        if (typeof window.ExamApp.save === 'function') window.ExamApp.save();
      }
    } catch (_) {}
  }

  function restoreExamFormPrefs() {
    try {
      let snap = null;
      const raw = localStorage.getItem(EXAM_PREFS_KEY);
      if (raw) snap = JSON.parse(raw);
      if (!snap && window.ExamApp?.state?.savedFormPrefs) {
        snap = window.ExamApp.state.savedFormPrefs;
      }
      if (!snap || typeof snap !== 'object') return false;
      const vals = snap.values || {};
      const chks = snap.checks || {};
      for (const id of VALUE_IDS) {
        if (Object.prototype.hasOwnProperty.call(vals, id)) {
          const el = document.getElementById(id);
          if (el) el.value = vals[id];
        }
      }
      for (const id of CHECK_IDS) {
        if (Object.prototype.hasOwnProperty.call(chks, id)) {
          const el = document.getElementById(id);
          if (el) {
            el.checked = Boolean(chks[id]);
            if (id === 'swClearBeforeAi' && window.ExamApp?.state?.switches) {
              window.ExamApp.state.switches.clearBeforeAi = Boolean(chks[id]);
            }
          }
        }
      }
      if (typeof snap.targetFitPages === 'number' && window.ExamApp) {
        window.ExamApp.targetFitPages = snap.targetFitPages;
        document.getElementById('btnFit1')?.classList.toggle('active', snap.targetFitPages === 1);
        document.getElementById('btnFit2')?.classList.toggle('active', snap.targetFitPages === 2);
        document.getElementById('btnFitFree')?.classList.toggle('active', snap.targetFitPages === 0);
      }
      if (window.ExamApp && typeof window.ExamApp.updateLiveExamSummary === 'function') {
        window.ExamApp.updateLiveExamSummary();
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  function bindExamFormPrefsPersistence() {
    if (window.ExamApp) {
      window.ExamApp.saveExamFormPrefs = saveExamFormPrefs;
      window.ExamApp.restoreExamFormPrefs = restoreExamFormPrefs;
      if (typeof window.ExamApp.applyQuestionTypePreset === 'function' && !window.ExamApp.applyQuestionTypePreset._v1316Wrapped) {
        const origPreset = window.ExamApp.applyQuestionTypePreset;
        window.ExamApp.applyQuestionTypePreset = function() {
          const res = origPreset.apply(this, arguments);
          saveExamFormPrefs();
          return res;
        };
        window.ExamApp.applyQuestionTypePreset._v1316Wrapped = true;
      }
      if (typeof window.ExamApp.fitSheetToPages === 'function' && !window.ExamApp.fitSheetToPages._v1316Wrapped) {
        const origFit = window.ExamApp.fitSheetToPages;
        window.ExamApp.fitSheetToPages = function() {
          const res = origFit.apply(this, arguments);
          saveExamFormPrefs();
          return res;
        };
        window.ExamApp.fitSheetToPages._v1316Wrapped = true;
      }
    }

    const allIds = [...VALUE_IDS, ...CHECK_IDS];
    for (const id of allIds) {
      const el = document.getElementById(id);
      if (el && !el._v1316PrefBound) {
        el._v1316PrefBound = true;
        el.addEventListener('change', saveExamFormPrefs);
        el.addEventListener('input', saveExamFormPrefs);
      }
    }
    restoreExamFormPrefs();
  }

  window.damSaveExamFormPrefs = saveExamFormPrefs;
  window.damRestoreExamFormPrefs = restoreExamFormPrefs;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      setTimeout(bindExamFormPrefsPersistence, 200);
      setTimeout(bindExamFormPrefsPersistence, 750);
    });
  } else {
    setTimeout(bindExamFormPrefsPersistence, 200);
    setTimeout(bindExamFormPrefsPersistence, 750);
  }
})();

/* === v13.0.116: بانک سؤالات اشتراکی معلمان (window.SharedQuestionBank) === */
(function() {
  'use strict';
  const SB_URL = 'https://wazycdrhwlnoylfmsenx.supabase.co';
  const SB_PROXY = 'https://danesh-ai-proxy.rezashahabi19-4f6.workers.dev/sb';
  const SB_KEY = 'sb_publishable_SjneXL0bzHA-mXFfdQwklw_0x9fwo0N';
  const TABLE = 'shared_exam_bank';
  const LS_LIKES = 'dam_sbank_liked_v1';
  const LS_REPORTS = 'dam_sbank_reported_v1';

  const STANDARD_GRADES = [
    'اول ابتدایی', 'دوم ابتدایی', 'سوم ابتدایی', 'چهارم ابتدایی', 'پنجم ابتدایی', 'ششم ابتدایی',
    'هفتم', 'هشتم', 'نهم', 'دهم', 'یازدهم', 'دوازدهم'
  ];
  const STANDARD_SUBJECTS = [
    'پیام‌های آسمان', 'آموزش قرآن', 'عربی', 'فارسی', 'نگارش', 'ریاضی', 'علوم تجربی',
    'مطالعات اجتماعی', 'زبان انگلیسی', 'کار و فناوری', 'تفکر و سبک زندگی', 'فرهنگ و هنر',
    'فیزیک', 'شیمی', 'زیست‌شناسی', 'دین و زندگی', 'تاریخ', 'جغرافیا', 'منطق و فلسفه', 'سایر'
  ];

  const SETUP_SQL = `create table if not exists public.shared_exam_bank (
  id bigint generated always as identity primary key,
  content_hash text unique not null,
  title text not null,
  grade text not null,
  subject text not null,
  eval_term text default 'مستمر / کلاسی',
  chapter text default '',
  lesson text default '',
  pages text default '',
  question_type text default 'ترکیبی (تستی و تشریحی)',
  difficulty text default 'متوسط',
  question_count integer not null default 0,
  author_name text not null default 'همکار ناشناس',
  questions_json jsonb not null,
  likes_count integer not null default 0,
  uses_count integer not null default 0,
  reports_count integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists idx_sbank_grade_subj on public.shared_exam_bank (grade, subject);
create index if not exists idx_sbank_likes on public.shared_exam_bank (likes_count desc, uses_count desc);
alter table public.shared_exam_bank enable row level security;
drop policy if exists "sbank_read_public" on public.shared_exam_bank;
create policy "sbank_read_public" on public.shared_exam_bank for select using (reports_count < 3);
drop policy if exists "sbank_insert_public" on public.shared_exam_bank;
create policy "sbank_insert_public" on public.shared_exam_bank for insert with check (question_count >= 3);
drop policy if exists "sbank_update_counters" on public.shared_exam_bank;
create policy "sbank_update_counters" on public.shared_exam_bank for update using (true) with check (true);`;

  function escS(v) {
    if (typeof window.esc === 'function') return window.esc(v);
    return String(v == null ? '' : v).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }
  function faN(v) {
    if (typeof window.fa === 'function') return window.fa(v);
    return String(v == null ? '' : v).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
  }
  function normalizeFa(v) {
    return String(v == null ? '' : v)
      .replace(/ي/g, 'ی')
      .replace(/ك/g, 'ک')
      .replace(/ة/g, 'ه')
      .replace(/[\u200B\u200E\u200F]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function getSetLS(key) {
    try {
      const raw = typeof window.safeGetLS === 'function' ? window.safeGetLS(key) : localStorage.getItem(key);
      const arr = JSON.parse(raw || '[]');
      return new Set(Array.isArray(arr) ? arr.map(String) : []);
    } catch (_) { return new Set(); }
  }
  function saveSetLS(key, setObj) {
    const val = JSON.stringify(Array.from(setObj).slice(-200));
    try {
      if (typeof window.safeSetLS === 'function') window.safeSetLS(key, val);
      else localStorage.setItem(key, val);
    } catch (_) {}
  }

  function sanitizeQuestions(rawList) {
    const out = [];
    (Array.isArray(rawList) ? rawList : []).forEach(q => {
      if (!q || typeof q !== 'object') return;
      const text = normalizeFa(q.text || q.question || '');
      if (text.length < 4) return;
      const clean = {
        type: String(q.type || 'desc'),
        text,
        score: Number(q.score) > 0 ? Number(q.score) : 1,
        lines: Number(q.lines) > 0 ? Number(q.lines) : 2
      };
      if (Array.isArray(q.options) && q.options.length) {
        clean.options = q.options.map(o => normalizeFa(o)).filter(Boolean);
      }
      if (q.correct !== undefined && q.correct !== null && q.correct !== '') clean.correct = q.correct;
      if (q.correctIndex !== undefined && q.correctIndex !== null && q.correctIndex !== '') clean.correctIndex = Number(q.correctIndex);
      if (q.tfCorrect !== undefined && q.tfCorrect !== null && q.tfCorrect !== '') clean.tfCorrect = q.tfCorrect;
      if (q.blankWord) clean.blankWord = normalizeFa(q.blankWord);
      if (q.blankAnswer) clean.blankAnswer = normalizeFa(q.blankAnswer);
      if (q.answerKey) clean.answerKey = normalizeFa(q.answerKey);
      if (q.answer) clean.answer = normalizeFa(q.answer);
      if (q.explanation) clean.explanation = normalizeFa(q.explanation);
      if (q.hint) clean.hint = normalizeFa(q.hint);
      if (Array.isArray(q.pairs) && q.pairs.length) clean.pairs = q.pairs;
      out.push(clean);
    });
    return out;
  }

  function computeContentHash(cleanQuestions) {
    const canonical = (cleanQuestions || []).map(q => normalizeFa(q.text).toLowerCase()).sort().join('|');
    let h = 2166136261;
    for (let i = 0; i < canonical.length; i++) {
      h ^= canonical.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return 'sbank_' + (h >>> 0).toString(16) + '_' + (cleanQuestions || []).length;
  }

  async function sbFetch(subPath, options = {}, timeoutMs = 15000) {
    const run = async (baseUrl, tMs) => {
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const tid = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (_) {} }, tMs) : null;
      try {
        return await fetch(baseUrl + subPath, {
          ...options,
          headers: {
            apikey: SB_KEY,
            Authorization: `Bearer ${SB_KEY}`,
            'Content-Type': 'application/json',
            ...(options.headers || {})
          },
          signal: ctrl ? ctrl.signal : undefined
        });
      } finally {
        if (tid) clearTimeout(tid);
      }
    };
    try {
      const r = await run(SB_PROXY, timeoutMs);
      if (r && (r.status === 404 || r.status === 502)) {
        try { return await run(SB_URL, Math.min(timeoutMs, 10000)); } catch (_) { return r; }
      }
      return r;
    } catch (_) {
      return await run(SB_URL, Math.min(timeoutMs, 10000));
    }
  }

  const SharedQuestionBank = {
    STANDARD_GRADES,
    STANDARD_SUBJECTS,
    SETUP_SQL,
    normalizeFa,
    sanitizeQuestions,
    computeContentHash,
    _items: [],
    _loaded: false,
    _loading: false,
    _cacheDetail: {},

    async publishExam(archiveItem, tax) {
      const branches = archiveItem?.branchesSnapshot || (window.ExamApp?.state?.branches) || {};
      const activeBr = window.ExamApp?.currentBranch || 'الف';
      const rawQs = Array.isArray(branches[activeBr]) && branches[activeBr].length
        ? branches[activeBr]
        : (Object.values(branches).find(arr => Array.isArray(arr) && arr.length) || []);
      const cleanQs = sanitizeQuestions(rawQs);
      if (cleanQs.length < 3) {
        if (typeof toast === 'function') toast('⚠️ برای انتشار در بانک اشتراکی معلمان، آزمون باید حداقل ۳ سؤال معتبر داشته باشد.');
        return { ok: false, reason: 'too_few_questions' };
      }
      const authorRaw = tax?.showAuthor
        ? normalizeFa(archiveItem?.headerSnapshot?.teacher || (typeof window.safeGetLS === 'function' ? window.safeGetLS('teacher_name') : '') || '')
        : '';
      const authorName = (tax?.showAuthor && authorRaw) ? authorRaw : 'همکار ناشناس';
      const hash = computeContentHash(cleanQs);
      const body = [{
        content_hash: hash,
        title: normalizeFa(tax?.title || archiveItem?.title || 'آزمون اشتراکی'),
        grade: normalizeFa(tax?.grade || 'هفتم'),
        subject: normalizeFa(tax?.subject || 'عمومی'),
        eval_term: normalizeFa(tax?.evalTerm || 'مستمر / کلاسی'),
        chapter: normalizeFa(tax?.chapter || ''),
        lesson: normalizeFa(tax?.lesson || ''),
        pages: normalizeFa(tax?.pages || ''),
        question_type: normalizeFa(tax?.questionType || 'ترکیبی (تستی و تشریحی)'),
        difficulty: normalizeFa(tax?.difficulty || 'متوسط'),
        question_count: cleanQs.length,
        author_name: authorName,
        questions_json: cleanQs
      }];
      try {
        const res = await sbFetch(`/rest/v1/${TABLE}`, {
          method: 'POST',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify(body)
        }, 20000);
        if (res.status === 409) {
          if (typeof toast === 'function') toast('ℹ️ این مجموعه سؤال قبلاً در بانک اشتراکی ثبت شده است.');
          return { ok: true, duplicate: true };
        }
        if (res.status === 404) {
          this.openSqlSetupModal();
          return { ok: false, reason: 'table_missing' };
        }
        if (!res.ok) {
          const errTxt = await res.text().catch(() => '');
          if (/relation .* does not exist|could not find the table/i.test(errTxt)) {
            this.openSqlSetupModal();
            return { ok: false, reason: 'table_missing' };
          }
          if (typeof toast === 'function') toast(`⚠️ انتشار در بانک اشتراکی انجام نشد (کد ${faN(res.status)}). آزمون در آرشیو شخصی محفوظ است.`);
          return { ok: false, status: res.status };
        }
        if (typeof toast === 'function') toast('🌐 آزمون با موفقیت (بدون نام مدرسه) در بانک سؤالات اشتراکی معلمان منتشر شد!');
        this.fetchList(true).catch(() => {});
        return { ok: true };
      } catch (_) {
        if (typeof toast === 'function') toast('⚠️ خطای شبکه در انتشار عمومی؛ آزمون در آرشیو شخصی شما ذخیره شد.');
        return { ok: false, reason: 'network' };
      }
    },

    onFilterChange() {
      if (!this._loaded) this.fetchList(false);
      else this.renderList();
    },

    async fetchList(force = false) {
      if (this._loading) return;
      if (this._loaded && !force) { this.renderList(); return; }
      const box = document.getElementById('sharedBankListBox');
      if (box) box.innerHTML = '<div class="muted" style="text-align:center;padding:16px;font-size:12px">⏳ در حال دریافت فهرست سبک بانک سؤالات اشتراکی معلمان...</div>';
      this._loading = true;
      try {
        const cols = 'id,title,grade,subject,eval_term,chapter,lesson,pages,question_type,difficulty,question_count,author_name,likes_count,uses_count,reports_count,created_at';
        const res = await sbFetch(`/rest/v1/${TABLE}?select=${cols}&reports_count=lt.3&order=likes_count.desc,uses_count.desc,created_at.desc&limit=80`, { method: 'GET' }, 15000);
        if (res.status === 404) {
          this._renderTableMissing(box);
          return;
        }
        if (!res.ok) {
          const t = await res.text().catch(() => '');
          if (/relation .* does not exist|could not find the table/i.test(t)) {
            this._renderTableMissing(box);
            return;
          }
          if (box) box.innerHTML = `<div class="muted" style="text-align:center;padding:14px;color:#B91C1C">⚠️ خطا در دریافت بانک اشتراکی (کد ${faN(res.status)}). اینترنت را بررسی و دوباره تلاش کنید.</div>`;
          return;
        }
        const data = await res.json().catch(() => []);
        this._items = Array.isArray(data) ? data : [];
        this._loaded = true;
        this.renderList();
      } catch (_) {
        if (box) box.innerHTML = '<div class="muted" style="text-align:center;padding:14px;color:#B91C1C">⚠️ ارتباط با سرور برقرار نشد؛ اتصال اینترنت را بررسی کرده و دوباره روی «بروزرسانی» بزنید.</div>';
      } finally {
        this._loading = false;
      }
    },

    _renderTableMissing(box) {
      if (!box) return;
      box.innerHTML = `
        <div style="text-align:center;padding:14px;border:1px dashed var(--primary);border-radius:12px;background:var(--panel)">
          <b style="display:block;font-size:12.5px;color:var(--primary-dark);margin-bottom:6px">🛠️ جدول «بانک اشتراکی معلمان» هنوز در Supabase ساخته نشده است</b>
          <p class="muted" style="margin:0 0 10px;font-size:11.5px">برای فعال‌سازی دائمی، یک‌بار کد SQL استاندارد را در SQL Editor سوپابیس اجرا کنید.</p>
          <button type="button" class="btn primary btn-sm" onclick="SharedQuestionBank.openSqlSetupModal()">📋 مشاهده و کپی کد SQL راه‌اندازی</button>
        </div>`;
    },

    renderList() {
      const box = document.getElementById('sharedBankListBox');
      if (!box) return;
      const g = normalizeFa(document.getElementById('sbBankGrade')?.value || '');
      const subj = normalizeFa(document.getElementById('sbBankSubject')?.value || '');
      const term = normalizeFa(document.getElementById('sbBankTerm')?.value || '');
      const diff = normalizeFa(document.getElementById('sbBankDiff')?.value || '');
      const sort = document.getElementById('sbBankSort')?.value || 'likes';
      const q = normalizeFa(document.getElementById('sbBankSearch')?.value || '').toLowerCase();

      let list = (this._items || []).filter(it => {
        if ((Number(it.reports_count) || 0) >= 3) return false;
        if (g && normalizeFa(it.grade) !== g) return false;
        if (subj && normalizeFa(it.subject) !== subj) return false;
        if (term && normalizeFa(it.eval_term) !== term) return false;
        if (diff && normalizeFa(it.difficulty) !== diff) return false;
        if (q) {
          const hay = normalizeFa(`${it.title} ${it.grade} ${it.subject} ${it.chapter} ${it.lesson} ${it.pages} ${it.eval_term}`).toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      list = list.slice().sort((a, b) => {
        if (sort === 'uses') return (Number(b.uses_count) || 0) - (Number(a.uses_count) || 0);
        if (sort === 'newest') return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
        return ((Number(b.likes_count) || 0) - (Number(a.likes_count) || 0)) || ((Number(b.uses_count) || 0) - (Number(a.uses_count) || 0));
      });

      if (!list.length) {
        box.innerHTML = '<div class="muted" style="text-align:center;padding:16px;font-size:12px">آزمونی با این فیلترها در بانک اشتراکی یافت نشد. می‌توانید اولین همکار باشید و آزمون خود را به اشتراک بگذارید 🌱</div>';
        return;
      }

      const likedSet = getSetLS(LS_LIKES);
      box.innerHTML = list.map(it => {
        const isLiked = likedSet.has(String(it.id));
        return `
          <div class="dam-sbank-item">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
              <b style="font-size:13px;color:var(--text);line-height:1.5">${escS(it.title)}</b>
              <span class="chip" style="flex-shrink:0;font-size:10.5px;font-weight:900">${faN(it.question_count || 0)} سؤال</span>
            </div>
            <div class="dam-sbank-chips">
              <span class="chip">🎓 ${escS(it.grade)}</span>
              <span class="chip">📘 ${escS(it.subject)}</span>
              ${it.eval_term ? `<span class="chip">🗓️ ${escS(it.eval_term)}</span>` : ''}
              ${it.chapter ? `<span class="chip">📑 ${escS(it.chapter)}</span>` : ''}
              ${it.difficulty ? `<span class="chip">⚡ ${escS(it.difficulty)}</span>` : ''}
            </div>
            <div class="dam-sbank-foot">
              <span class="muted" style="font-size:11px">👤 ${escS(it.author_name || 'همکار ناشناس')} · 👍 ${faN(it.likes_count || 0)} · 📥 ${faN(it.uses_count || 0)} استفاده</span>
              <div style="display:flex;gap:5px">
                <button type="button" class="btn ${isLiked ? 'primary' : 'soft'} btn-sm" onclick="SharedQuestionBank.toggleLike('${escS(it.id)}')">👍 ${faN(it.likes_count || 0)}</button>
                <button type="button" class="btn primary btn-sm" onclick="SharedQuestionBank.openPreviewModal('${escS(it.id)}')">👁️ پیش‌نمایش و انتخاب</button>
              </div>
            </div>
          </div>`;
      }).join('');
    },

    async openPreviewModal(id) {
      const key = String(id);
      let detail = this._cacheDetail[key];
      if (!detail) {
        if (window.DamProgress) {
          window.DamProgress.start({ title: '🌐 دریافت سؤالات آزمون', stage: 'در حال دریافت متن سؤالات از بانک اشتراکی...', estimatedSec: 4, cancellable: true });
        }
        try {
          const res = await sbFetch(`/rest/v1/${TABLE}?id=eq.${encodeURIComponent(key)}&select=id,title,grade,subject,eval_term,chapter,lesson,pages,author_name,questions_json,likes_count,uses_count&limit=1`, { method: 'GET' }, 15000);
          if (!res.ok) throw new Error('HTTP ' + res.status);
          const rows = await res.json();
          detail = Array.isArray(rows) ? rows[0] : null;
          if (detail) this._cacheDetail[key] = detail;
        } catch (_) {
          if (typeof toast === 'function') toast('⚠️ خطا در دریافت سؤالات آزمون؛ دوباره تلاش کنید.');
          return;
        } finally {
          if (window.DamProgress) window.DamProgress.done();
        }
      }
      if (!detail || !Array.isArray(detail.questions_json) || !detail.questions_json.length) {
        if (typeof toast === 'function') toast('⚠️ سؤالی در این آزمون یافت نشد.');
        return;
      }

      const qs = detail.questions_json;
      const hdr = typeof formHeader === 'function' ? formHeader(`🌐 ${detail.title}`) : `<h3>${escS(detail.title)}</h3>`;
      const qRows = qs.map((q, idx) => `
        <label class="dam-sbank-qrow">
          <input type="checkbox" class="sbank-q-chk" data-qidx="${idx}" checked style="width:17px;height:17px;margin-top:2px;flex-shrink:0;accent-color:var(--primary)">
          <div style="flex:1;min-width:0">
            <div style="font-size:12.5px;font-weight:700;line-height:1.65">${faN(idx + 1)}. ${escS(q.text)}</div>
            ${Array.isArray(q.options) && q.options.length ? `<div class="muted" style="font-size:11px;margin-top:3px">${q.options.map((op, oi) => `${faN(oi + 1)}) ${escS(op)}`).join(' · ')}</div>` : ''}
            <div class="muted" style="font-size:10.5px;margin-top:2px">بارم: ${faN(q.score || 1)} نمره</div>
          </div>
        </label>
      `).join('');

      openModal(hdr + `
        <div style="font-size:11.5px;color:var(--muted);margin-bottom:8px">
          🎓 ${escS(detail.grade)} · 📘 ${escS(detail.subject)} ${detail.chapter ? `· 📑 ${escS(detail.chapter)}` : ''} · 👤 ${escS(detail.author_name || 'همکار ناشناس')}
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:6px;flex-wrap:wrap">
          <span style="font-size:11.5px;font-weight:800">سؤالات دلخواه را تیک بزنید (${faN(qs.length)} سؤال):</span>
          <div style="display:flex;gap:5px">
            <button type="button" class="btn soft btn-sm" onclick="document.querySelectorAll('.sbank-q-chk').forEach(c=>c.checked=true)">انتخاب همه</button>
            <button type="button" class="btn gray btn-sm" onclick="document.querySelectorAll('.sbank-q-chk').forEach(c=>c.checked=false)">لغو همه</button>
          </div>
        </div>
        <div style="max-height:46vh;overflow-y:auto;display:grid;gap:6px;margin-bottom:12px">${qRows}</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="btn primary" style="flex:1" onclick="SharedQuestionBank.importSelectedQuestions('${escS(key)}')">📥 افزودن سؤالات تیک‌خورده به برگه فعلی</button>
          <button type="button" class="btn soft btn-sm" onclick="SharedQuestionBank.toggleLike('${escS(key)}')">👍 مفید بود</button>
          <button type="button" class="btn danger btn-sm" onclick="SharedQuestionBank.reportExam('${escS(key)}')">🚩 گزارش اشکال</button>
        </div>
      `, { lockBackdrop: true });
    },

    async importSelectedQuestions(id) {
      const detail = this._cacheDetail[String(id)];
      if (!detail || !Array.isArray(detail.questions_json)) return;
      const chks = Array.from(document.querySelectorAll('.sbank-q-chk:checked'));
      if (!chks.length) {
        if (typeof toast === 'function') toast('⚠️ حداقل یک سؤال را تیک بزنید.');
        return;
      }
      const targetQs = window.ExamApp && typeof window.ExamApp.getQuestions === 'function' ? window.ExamApp.getQuestions() : null;
      if (!targetQs) return;
      const now = Date.now();
      chks.forEach((chk, i) => {
        const q = detail.questions_json[Number(chk.dataset.qidx)];
        if (!q) return;
        targetQs.push({
          ...JSON.parse(JSON.stringify(q)),
          id: now + i + Math.floor(Math.random() * 999)
        });
      });
      window.ExamApp.save();
      window.ExamApp.renderAll();
      if (typeof closeModal === 'function') closeModal();
      if (typeof toast === 'function') toast(`✅ ${faN(chks.length)} سؤال از بانک اشتراکی به برگه آزمون اضافه شد!`);
      this._incrementCounter(id, 'uses_count').catch(() => {});
    },

    async _incrementCounter(id, col) {
      const item = this._items.find(x => String(x.id) === String(id));
      const nextVal = (Number(item?.[col]) || 0) + 1;
      if (item) item[col] = nextVal;
      await sbFetch(`/rest/v1/${TABLE}?id=eq.${encodeURIComponent(String(id))}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ [col]: nextVal })
      }, 10000);
      this.renderList();
    },

    async toggleLike(id) {
      const key = String(id);
      const liked = getSetLS(LS_LIKES);
      if (liked.has(key)) {
        if (typeof toast === 'function') toast('👍 قبلاً به این آزمون رأی مفید داده‌اید.');
        return;
      }
      liked.add(key);
      saveSetLS(LS_LIKES, liked);
      try {
        await this._incrementCounter(key, 'likes_count');
        if (typeof toast === 'function') toast('👍 سپاس! رأی شما ثبت شد.');
      } catch (_) {}
    },

    async reportExam(id) {
      const key = String(id);
      const rep = getSetLS(LS_REPORTS);
      if (rep.has(key)) {
        if (typeof toast === 'function') toast('🚩 گزارش شما برای این آزمون قبلاً ثبت شده است.');
        return;
      }
      rep.add(key);
      saveSetLS(LS_REPORTS, rep);
      try {
        await this._incrementCounter(key, 'reports_count');
        if (typeof closeModal === 'function') closeModal();
        if (typeof toast === 'function') toast('🚩 گزارش اشکال ثبت شد؛ در صورت تأیید همکاران، این آزمون خودکار مخفی می‌شود.');
      } catch (_) {}
    },

    openFromAiTab() {
      const archBtn = document.querySelector('.ex-nav-btn[onclick*="archive"]');
      if (window.ExamApp && typeof window.ExamApp.openTab === 'function') {
        window.ExamApp.openTab('archive', archBtn || undefined);
      }
      const hdr = window.ExamApp?.state?.header || {};
      const gSel = document.getElementById('sbBankGrade');
      const sSel = document.getElementById('sbBankSubject');
      if (gSel && hdr.grade) {
        const ng = normalizeFa(String(hdr.grade).replace(/^پایه\s+/, ''));
        const hitG = STANDARD_GRADES.find(x => normalizeFa(x) === ng || ng.includes(normalizeFa(x)));
        if (hitG) gSel.value = hitG;
      }
      if (sSel && hdr.subject) {
        const ns = normalizeFa(hdr.subject);
        const hitS = STANDARD_SUBJECTS.find(x => x !== 'سایر' && (normalizeFa(x) === ns || ns.includes(normalizeFa(x))));
        if (hitS) sSel.value = hitS;
      }
      const card = document.getElementById('damSharedQuestionBankCard');
      if (card) {
        if (window.DamSelect && typeof window.DamSelect.enhanceAll === 'function') {
          try { window.DamSelect.enhanceAll(card); } catch (_) {}
        }
        setTimeout(() => { try { card.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (_) {} }, 120);
      }
      this.fetchList(false);
    },

    openSqlSetupModal() {
      const hdr = typeof formHeader === 'function' ? formHeader('🛠️ کد SQL راه‌اندازی بانک اشتراکی معلمان') : '<h3>راه‌اندازی SQL</h3>';
      openModal(hdr + `
        <p class="muted" style="font-size:11.5px;line-height:1.65;margin:0 0 8px">
          این کد SQL را یک‌بار در بخش <b>SQL Editor</b> پنل Supabase خود کپی و اجرا (Run) کنید تا جدول <code>shared_exam_bank</code> و قوانین دسترسی آن فعال شود:
        </p>
        <textarea id="sbankSqlTextarea" readonly dir="ltr" style="width:100%;height:210px;font-family:monospace;font-size:11px;padding:8px;border-radius:10px;background:var(--panel)">${escS(SETUP_SQL)}</textarea>
        <div style="display:flex;gap:8px;margin-top:10px">
          <button type="button" class="btn primary" style="flex:1" onclick="navigator.clipboard && navigator.clipboard.writeText(SharedQuestionBank.SETUP_SQL).then(()=>toast('✅ کد SQL کپی شد!')).catch(()=>toast('کد را از کادر بالا کپی کنید'))">📋 کپی کد SQL</button>
          <button type="button" class="btn gray" onclick="closeModal()">بستن</button>
        </div>
      `);
    }
  };

  window.SharedQuestionBank = SharedQuestionBank;
})();
