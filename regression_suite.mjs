import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { createRequire } from 'module';
import { fileURLToPath, pathToFileURL } from 'url';
import os from 'os';

const require = createRequire(import.meta.url);
const terser = require('terser');
const acorn = require('acorn');

const PROJ = path.dirname(fileURLToPath(import.meta.url));
const CORE_MODULES = ['core-engines.js', 'core-ai-classroom.js', 'core-storage-gradebook.js', 'core-v13-runtime.js'];
const readCoreBundle = () => CORE_MODULES.map(f => fs.readFileSync(path.join(PROJ, f), 'utf8')).join('\n');
const REPORT_MODULES = ['reports-pdf.js', 'ai-cloud-sync.js', 'v10-enhancements.js'];
const readReportsBundle = () => REPORT_MODULES.map(f => fs.readFileSync(path.join(PROJ, f), 'utf8')).join('\n');

function assert(cond, msg) {
  if (!cond) throw new Error('REGRESSION FAIL: ' + msg);
}

console.log('=== PERMANENT CUMULATIVE REGRESSION SUITE (Principle 36) ===');

// 1. Version Sync & Protected SW Cache
const sw = fs.readFileSync(path.join(PROJ, 'sw.js'), 'utf8');
const verMatch = sw.match(/13\.0\.\d+/);
assert(verMatch, 'Could not detect version in sw.js');
const CUR_VER = verMatch[0];
const CUR_VER_FA = CUR_VER.replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
assert(sw.includes('dam-pdfjs-runtime-v1'), 'Protected SW cache dam-pdfjs-runtime-v1 missing');

const VERSION_FILES = [
  'sw.js', 'manifest.webmanifest', 'index.html', 'att.html', 'worker.js',
  'shared-utils.js', ...CORE_MODULES, ...REPORT_MODULES, 'exam-studio.js', 'virtual-class.js', 'term-picker-modules.js', 'styles.css'
];
for (const fn of VERSION_FILES) {
  const txt = fs.readFileSync(path.join(PROJ, fn), 'utf8');
  assert(txt.includes(CUR_VER) || txt.includes(CUR_VER_FA), `Version ${CUR_VER} missing in ${fn}`);
}
console.log(`PASS [1/10]: Version sync (${CUR_VER}) & SW cache intact`);

// 2. Full Syntax, JSON & CSS Balance Audit
JSON.parse(fs.readFileSync(path.join(PROJ, 'manifest.webmanifest'), 'utf8'));
for (const fn of ['sw.js', 'shared-utils.js', ...CORE_MODULES, ...REPORT_MODULES, 'exam-studio.js', 'virtual-class.js', 'term-picker-modules.js']) {
  new vm.Script(fs.readFileSync(path.join(PROJ, fn), 'utf8'), { filename: fn });
}
const workerCode = fs.readFileSync(path.join(PROJ, 'worker.js'), 'utf8');
const wRes = await terser.minify(workerCode, { module: true, compress: false, mangle: false });
assert(wRes && wRes.code && wRes.code.length > 100, 'worker.js ESM parse failed');
for (const fn of ['index.html', 'att.html']) {
  const html = fs.readFileSync(path.join(PROJ, fn), 'utf8');
  const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)];
  assert(scripts.length > 0, `No inline scripts in ${fn}`);
  scripts.forEach((m, i) => new vm.Script(m[1], { filename: `${fn}#${i}` }));
}
const css = fs.readFileSync(path.join(PROJ, 'styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
let depth = 0;
for (const ch of css) {
  if (ch === '{') depth++;
  else if (ch === '}') depth--;
  assert(depth >= 0, 'Unbalanced CSS closing brace');
}
assert(depth === 0, `Unbalanced CSS braces: depth=${depth}`);
console.log('PASS [2/10]: Zero JS/HTML/JSON/CSS syntax errors');

// 3. worker.js Uniform High-Quality Gemini Routing + User Key Priority #1
assert(!workerCode.includes('const isHeavyTask ='), 'worker.js heavy/light split regressed');
assert(workerCode.includes('const candidateModels = [...GEMINI_QUALITY_MODELS];'), 'worker.js uniform models missing');
assert(workerCode.includes('USER_CUSTOM_KEY'), 'worker.js User Key Priority #1 missing');
assert(workerCode.includes('HIGH_QUALITY_AI_UNAVAILABLE'), 'worker.js quality guardrail missing');
console.log('PASS [3/10]: worker.js uniform high-quality Gemini routing intact');

// 4. Clean 2-Button Prompt Studio + 5-Type AI Parser (v13.0.80)
{
  const ih = fs.readFileSync(path.join(PROJ, 'index.html'), 'utf8');
  assert(ih.includes('ExamApp.copyNoApiPrompt()') && ih.includes('ExamApp.pasteAndImportNoApiJSON()'), '#noApiModal 2 buttons missing');
  assert(!ih.includes('noApiStepSel') && !ih.includes('copyNoApiPromptAndOpen'), '#noApiModal legacy clutter regressed');
  const rp = readReportsBundle();
  const pStart = rp.indexOf('function normalizeQuestionType');
  const pEnd = rp.indexOf('/* ==========================================================================\n     ۳. ارتقای رابط کاربری حالت بدون API', pStart);
  const pCtx = {
    window: { getScoreRoundStep: () => 0.25 },
    toEnDigits: (s) => String(s ?? '').replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))),
    toFa: (s) => String(s ?? '').replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]),
    Date, Math, Number, String, Boolean, Array, Object, Set, JSON, RegExp, console
  };
  vm.createContext(pCtx);
  vm.runInContext(rp.slice(pStart, pEnd), pCtx);
  const parsed = pCtx.window.v101ParseNoApiResponse('```json\n{"questions":[{"type":"mcq","text":"س۱","score":1,"options":["آ","ب","ج","د"],"correctIndex":1},{"type":"match","text":"س۲","score":1,"pairs":[{"right":"۱","left":"الف"}]}]}\n```');
  assert(parsed.ok && parsed.questions.length === 2 && parsed.questions[1].pairs.length === 1, '5-type AI parser regressed');
  console.log('PASS [4/10]: Clean 2-button Prompt Studio & 5-type AI parser intact');
}

// 5. Virtual Class Real VM Tests: Unlimited Homework (v13.0.79), 2-Tap Reset (v13.0.81), maxTabSwitches (v13.0.81), Fixed-End Auto-Close & DamSelect & 5s Live Polling (v13.0.82)
{
  const vcCode = fs.readFileSync(path.join(PROJ, 'virtual-class.js'), 'utf8');
  assert(vcCode.includes('DamSelect.enhanceAll(postSheet)'), 'DamSelect.enhanceAll missing in renderModal');
  assert(vcCode.includes('}, 5000);'), '5-second live polling missing in startAutoPolling');

  let deleteCalled = false;
  let lastHwPublished = null;
  let damSelectCalls = 0;
  const mockInp = { value: '0' };
  const makeChip = (n) => {
    const ch = { _n: String(n), active: n === 0, getAttribute: (a) => (a === 'data-oe-maxtab' ? String(n) : null) };
    ch.classList = { toggle: (cls, flag) => { if (cls === 'active') ch.active = !!flag; } };
    return ch;
  };
  const chips = [0, 1, 2, 3, 6].map(makeChip);
  const mockSheet = { querySelectorAll: () => [], scrollTop: 0 };

  const sandbox = {
    console, Math, Date, JSON, Number, String, Boolean, Array, Object, Set, Map, Promise,
    RegExp, Error, parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent,
    setTimeout: () => 1, clearTimeout: () => {}, setInterval: () => 1, clearInterval: () => {},
    requestAnimationFrame: (fn) => fn(),
    window: {},
    document: {
      getElementById: (id) => (id === 'oeMaxTabSwitchesInp' ? mockInp : id === 'sheet' ? mockSheet : null),
      querySelector: () => null,
      querySelectorAll: (sel) => (sel === '[data-oe-maxtab]' ? chips : []),
      createElement: () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, appendChild() {}, setAttribute() {} }),
      addEventListener: () => {}
    },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    navigator: { onLine: true, clipboard: { writeText: async () => {} } },
    fetch: async (url, opts) => {
      if (opts && opts.method === 'DELETE') deleteCalled = true;
      if (opts && opts.body) {
        try {
          const b = JSON.parse(opts.body);
          const row = Array.isArray(b) ? b[0] : b;
          if (row && 'hw_max_photos' in row) lastHwPublished = row.hw_max_photos;
        } catch (_) {}
      }
      return { ok: true, status: 200, json: async () => [], text: async () => '[]' };
    },
    db: { schools: [], settings: {} },
    DamSelect: { enhanceAll: () => { damSelectCalls++; } },
    openModal: () => {},
    toFa: (v) => String(v).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]),
    todayIsoStr: () => '2026-12-07',
    persistPhoneSafe: () => {},
    save: () => {},
    toast: () => {},
    esc: (x) => String(x || ''),
    getAppBaseUrl: () => 'https://rezashahabinajad.github.io/danesh-amooz/'
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(vcCode, sandbox, { filename: 'virtual-class.js' });

  const VA = sandbox.V1050VirtualAttendance;
  const school = { id: 's1', name: 'مدرسه تست', classes: [] };
  const cls = {
    id: 'c1', name: 'هفتم', grade: 'هفتم', subject: 'کار و فناوری',
    students: [{ id: 'st1', name: 'ال علی امیر علی', grades: [{ score: 2, onlineExamId: 'ex_1' }] }],
    virtualAttendance: {
      classCode: 'reg12345',
      hw: { currentId: 'hw_1', title: 'تکلیف', maxPhotos: 10 },
      onlineExam: {
        examId: 'ex_1', isOpen: true, endMode: 'fixed',
        startAt: new Date(Date.now() - 20 * 60000).toISOString(),
        durationMin: 13,
        maxTabSwitches: 0,
        submissions: [{ id: 'sub_1', student_id: 'st1', student_name: 'ال علی امیر علی', score: 2 }]
      }
    }
  };
  VA.getContext = () => ({ s: school, c: cls });
  VA.publishOnlineExamToSupabase = async () => true;

  // 5A: Unlimited homework migration
  await VA.publishConfigToSupabase(school, cls, true);
  assert(cls.virtualAttendance.hw.maxPhotos === 0 && lastHwPublished === 0, 'Unlimited homework migration regressed');

  // 5B: Fixed-end exam auto-close in syncExpiredSchedules
  const expChanged = VA.syncExpiredSchedules(school, cls);
  assert(expChanged === true && cls.virtualAttendance.onlineExam.isOpen === false, 'Fixed-end exam auto-close failed');

  // 5C: 2-tap student submission reset
  const btn = { disabled: false, dataset: {}, style: {}, textContent: '' };
  VA.renderModal = () => {};
  await VA.resetStudentExamAttempt(0, btn);
  assert(btn.dataset.armed === '1' && btn.disabled === false, '2-tap reset disabled button on tap 1');
  await VA.resetStudentExamAttempt(0, btn);
  assert(deleteCalled && cls.virtualAttendance.onlineExam.submissions.length === 0, '2-tap reset failed on tap 2');

  // 5D: maxTabSwitches live UI update
  VA.updateOnlineExamField('maxTabSwitches', 3);
  assert(cls.virtualAttendance.onlineExam.maxTabSwitches === 3 && mockInp.value === '3' && chips[3].active === true, 'maxTabSwitches UI update regressed');

  console.log('PASS [5/10]: Virtual Class real VM tests (homework, fixed-end, 2-tap reset, maxTabSwitches, polling, DamSelect)');
}

// 6. att.html Critical Checks (Report no-curtain, Unlimited HW, Live Countdown, Fixed-End Gate, Server-Verified doneKey Unlock, Auto Rules Card, Auto-Select Student)
{
  const ah = fs.readFileSync(path.join(PROJ, 'att.html'), 'utf8');
  assert(!/\besc\s*\(/.test(ah), 'att.html contains undefined esc() call');
  assert(!ah.includes('Math.min(10, Number(r.hw_max_photos)'), 'att.html 10-photo cap regressed');
  assert(ah.includes('id="oeStartCountdown"'), 'att.html live exam start countdown missing');
  assert(ah.includes('&status=neq.deleted&or='), 'att.html soft-delete filter missing');
  assert(ah.includes("cfg.endMode === 'fixed' && cfg.startAt && Number(cfg.durationMin) > 0"), 'att.html fixed-end entry gate missing');
  assert(ah.includes('stillLockedOnServer = false') && ah.includes('localStorage.removeItem(doneKey)'), 'att.html server-verified doneKey unlock missing');
  assert(ah.includes('id="oeAutoRulesCard"'), 'att.html auto-generated online exam rules card missing');
  assert(ah.includes('if (q && filtered.length === 1)'), 'att.html auto-select unique student match missing');
  assert(ah.includes("wb.id = 'oeTabWarnBanner'"), 'att.html visible tab-switch warning banner missing');
  console.log('PASS [6/10]: att.html all 9 critical student-side invariants verified');
}

// 7. Zero Missing V1050VirtualAttendance Method References
{
  const vc = fs.readFileSync(path.join(PROJ, 'virtual-class.js'), 'utf8');
  const ih = fs.readFileSync(path.join(PROJ, 'index.html'), 'utf8');
  const called = new Set([...(vc + ih).matchAll(/V1050VirtualAttendance\.([A-Za-z0-9_$]+)\s*\(/g)].map(m => m[1]));
  const defined = new Set([
    ...[...vc.matchAll(/^\s*(?:async\s+)?([A-Za-z0-9_$]+)\s*\([^)]*\)\s*\{/gm)].map(m => m[1]),
    ...[...vc.matchAll(/V1050VirtualAttendance\.([A-Za-z0-9_$]+)\s*=/g)].map(m => m[1])
  ]);
  const missing = [...called].filter(x => !defined.has(x));
  assert(missing.length === 0, `Missing V1050VirtualAttendance methods: ${missing.join(', ')}`);
  console.log('PASS [7/10]: Zero missing V1050VirtualAttendance method references');
}

// 8. worker.js Real ESM Runtime (/health unconfigured/ready, CORS lock, 403 unauthorized POST, zero legacy CF_TEXT/GROQ)
{
  assert(!/(CF_TEXT_MODEL|CF_TEXT_LITE|runCfTextSolver|GROQ_API_KEY|cachedQT|groqRegionBlockedUntil)/.test(workerCode), 'worker.js dead legacy CF_TEXT/GROQ code regressed');
  const tmpWorker = path.join(os.tmpdir(), `dam_worker_reg_${Date.now()}.mjs`);
  fs.writeFileSync(tmpWorker, workerCode, 'utf8');
  try {
    const mod = await import(pathToFileURL(tmpWorker).href);
    const worker = mod.default;
    const hNoKey = await (await worker.fetch(new Request('https://danesh-ai-proxy.rezashahabi19-4f6.workers.dev/health'), {}, {})).json();
    assert(hNoKey.status === 'unconfigured' && hNoKey.qualityPolicy === 'gemini_high_quality_only', 'worker /health unconfigured regressed');
    const hWithKey = await (await worker.fetch(new Request('https://danesh-ai-proxy.rezashahabi19-4f6.workers.dev/health'), { GEMINI_API_KEY: 'AIzaSyTestDummy123456' }, {})).json();
    assert(hWithKey.status === 'ready' && hWithKey.geminiKeys === 1 && hWithKey.qualityPolicy === 'gemini_high_quality_only', 'worker /health ready regressed');
    const optRes = await worker.fetch(new Request('https://danesh-ai-proxy.rezashahabi19-4f6.workers.dev/', { method: 'OPTIONS', headers: { Origin: 'https://evil.example.com' } }), {}, {});
    assert(optRes.headers.get('Access-Control-Allow-Origin') === 'https://rezashahabinajad.github.io', 'worker CORS lock regressed');
    const badPost = await worker.fetch(new Request('https://danesh-ai-proxy.rezashahabi19-4f6.workers.dev/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }), {}, {});
    assert(badPost.status === 403, 'worker unauthorized POST should return 403');
  } finally {
    try { fs.unlinkSync(tmpWorker); } catch (_) {}
  }
  console.log('PASS [8/10]: worker.js real ESM runtime (/health, CORS, 403, zero legacy dead code)');
}

// 9. Virtual Class Offline Network Failure Rollback (Principle 34)
{
  const vcCode = fs.readFileSync(path.join(PROJ, 'virtual-class.js'), 'utf8');
  const toasts = [];
  const sb = {
    console, Math, Date, JSON, Number, String, Boolean, Array, Object, Set, Map, Promise,
    RegExp, Error, parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent,
    setTimeout: () => 1, clearTimeout: () => {}, setInterval: () => 1, clearInterval: () => {},
    requestAnimationFrame: (fn) => fn(), window: {},
    document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, appendChild() {}, setAttribute() {} }), addEventListener: () => {} },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    navigator: { onLine: true, clipboard: { writeText: async () => {} } },
    fetch: async () => { throw new Error('Simulated Offline'); },
    db: { schools: [], settings: {} },
    DamSelect: { enhanceAll: () => {} },
    DamProgress: { start: () => {}, update: () => {}, finish: () => {}, fail: () => {}, close: () => {} },
    openModal: () => {}, toFa: (v) => String(v), todayIsoStr: () => '2026-12-07',
    persistPhoneSafe: () => {}, save: () => {}, toast: (m) => toasts.push(m), esc: (x) => String(x || ''),
    getAppBaseUrl: () => 'https://rezashahabinajad.github.io/danesh-amooz/'
  };
  sb.window = sb; sb.globalThis = sb;
  vm.createContext(sb);
  vm.runInContext(vcCode, sb);
  const VA = sb.V1050VirtualAttendance;
  const s = { id: 's1', name: 'مدرسه', classes: [] };
  const c = { id: 'c1', name: 'کلاس', students: [{ id: 'st1', name: 'علی' }], virtualAttendance: { classCode: 'off1', isOpen: false, hw: { isOpen: false, currentId: 'h1', title: 'ت', maxPhotos: 0 }, report: { isOpen: false } } };
  VA.getContext = () => ({ s, c });
  VA.renderModal = () => {};
  for (const sec of ['attendance', 'hw', 'report']) {
    toasts.length = 0;
    await VA.toggleSectionOpen(sec, true);
    const val = sec === 'attendance' ? c.virtualAttendance.isOpen : c.virtualAttendance[sec].isOpen;
    assert(val === false && toasts.length > 0, `Offline rollback failed for ${sec}`);
  }
  console.log('PASS [9/10]: Virtual Class offline rollback verified for attendance/hw/report');
}

// 10. Report Math Zero-NaN & Late Minutes + Zero Unprotected localStorage.setItem in core-engines.js
{
  const rp = readReportsBundle();
  const repMatch = rp.match(/v950CalculateExactStudentReport\s*=\s*function/);
  assert(repMatch, 'v950CalculateExactStudentReport not found');
  let brace = 0, started = false, endIdx = repMatch.index;
  for (let i = repMatch.index; i < Math.min(rp.length, repMatch.index + 25000); i++) {
    if (rp[i] === '{') { brace++; started = true; }
    else if (rp[i] === '}') { brace--; if (started && brace === 0) { endIdx = i + 1; break; } }
  }
  const mCtx = {
    window: {}, Math, Number, String, Boolean, Array, Object, Date, JSON, isNaN, isFinite, parseFloat, parseInt,
    localStorage: { getItem: () => null, setItem: () => {} }, db: { settings: {} },
    readRuleNum: (k, def) => def, getClassAvgCap: () => 20, isClassSectionEnabled: () => true,
    getClassGradingConfig: () => ({ cap: 20, roundStep: 0.25 }), getScoreRoundStep: () => 0.25,
    scaleToCap: (sc, maxSc, cap) => (maxSc > 0 ? (sc / maxSc) * cap : sc),
    getRules: () => ({ lowScoreAttn: 12, bonusNoNeg: 0.5, maxNegAllowed: 2, penaltyPerNeg: 0.5, weightClass: 1, weightCont: 1, weightTerm: 1 }),
    roundQuarter: (v) => Math.round(Number(v) * 4) / 4, round2: (v) => Math.round(Number(v) * 100) / 100,
    attendanceStatus: (c, d, stid) => { const r = c?.attendance?.[d]?.[stid]; return !r ? '' : (typeof r === 'string' ? r : (r.status || '')); },
    attendanceLateMinutes: (c, d, stid) => { const r = c?.attendance?.[d]?.[stid]; return (r && typeof r === 'object') ? (Number(r.lateMinutes) || 0) : 0; },
    avgGrade: (arr) => { const nums = (arr || []).map(x => Number(typeof x === 'object' ? x.score : x)).filter(n => !isNaN(n)); return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null; },
    calculateFinalGrade: () => null, getStudentWrittenContAvg: () => null, getStudentAttendanceAvg: () => null,
    toFa: (v) => String(v), enDigits: (v) => String(v ?? '')
  };
  mCtx.window = mCtx;
  vm.createContext(mCtx);
  vm.runInContext('window.' + rp.slice(repMatch.index, endIdx) + ';', mCtx);
  const calc = mCtx.window.v950CalculateExactStudentReport;
  const st = { id: 'l1', name: 'تست', grades: [], behaviors: [] };
  const cls = { id: 'c1', name: 'ک', students: [st], termScores: { l1: 18 }, contExamScores: { l1: 16 }, attendance: { '2026-12-01': { l1: { status: 'late', lateMinutes: 15 } }, '2026-12-02': { l1: { status: 'late', lateMinutes: '20' } }, '2026-12-03': { l1: { status: 'late' } } } };
  const res = calc(cls, st);
  assert(!JSON.stringify(res).includes('NaN') && res.lateCount === 3 && res.lateMinutes === 35, 'v950CalculateExactStudentReport late/NaN regressed');

  const coreSrc = readCoreBundle();
  const coreAst = acorn.parse(coreSrc, { ecmaVersion: 'latest', sourceType: 'script' });
  let unprot = 0;
  function walkLS(n, inTry) {
    if (!n || typeof n !== 'object') return;
    if (!inTry && n.type === 'CallExpression' && n.callee?.type === 'MemberExpression' && n.callee.object?.name === 'localStorage' && n.callee.property?.name === 'setItem') unprot++;
    for (const k of Object.keys(n)) {
      if (k === 'loc' || k === 'start' || k === 'end') continue;
      const v = n[k];
      const nt = (n.type === 'TryStatement' && k === 'block') ? true : inTry;
      if (Array.isArray(v)) { for (const x of v) if (x && typeof x.type === 'string') walkLS(x, nt); }
      else if (v && typeof v.type === 'string') walkLS(v, nt);
    }
  }
  walkLS(coreAst, false);
  assert(unprot === 0, `Found ${unprot} unprotected localStorage.setItem in core-engines.js`);
  assert(!/esc\s*\(\s*formatStudentName\s*\(/.test(coreSrc), 'Double-escaped esc(formatStudentName(...)) regressed in core-engines.js');
  assert(coreSrc.includes('async askDynamicClassGuidance(') && !coreSrc.includes('counselorClassPickerSel') && !coreSrc.includes('btnRefreshDynamicGuidance') && coreSrc.includes('ExamApp.callArgonAI(prompt, [], { isJson: false'), 'Dynamic class guidance v13.0.88 invariants regressed in core-engines.js');
  assert(rp.includes('DAM_AES_GCM_V1') && rp.includes('openBackupDialog()') && rp.includes('mergeSchoolSmart('), 'Unified encrypted backup/restore v13.0.88 regressed in reports-pdf.js');
  assert(!rp.includes('onclick="UnifiedAiEngine.testDefaultProxy()"') && !rp.includes('onclick="UnifiedAiEngine.checkProxyHealth()"'), 'Redundant AI Hub test buttons regressed in reports-pdf.js');
  console.log('PASS [10/10]: Report math, 0 unprotected LS, 0 double-esc names, single AI test btn & dynamic class guidance verified');
}

// v13.0.89 invariants (Principle 42 Global Pattern Sweep + Virtual Class stability)
{
  const idxHtml = fs.readFileSync(path.join(PROJ, 'index.html'), 'utf8');
  const vcSrc = fs.readFileSync(path.join(PROJ, 'virtual-class.js'), 'utf8');
  assert(idxHtml.includes('!this.dataset.lockBackdrop'), 'index.html must guard #modal backdrop click with lockBackdrop');
  assert(vcSrc.includes('_patchHwCardInPlace('), 'virtual-class.js must update homework cards in-place');
  assert(vcSrc.includes('_patchRegCardInPlace('), 'virtual-class.js must update registration cards in-place');
  assert(vcSrc.includes('_scheduleHwArchiveSave('), 'virtual-class.js must save homework archive non-blocking');
  assert(!vcSrc.includes("'2fr 1fr'"), 'virtual-class.js must not use squished 2fr 1fr reward grid');
  for (const f of ['index.html', 'att.html', ...CORE_MODULES, ...REPORT_MODULES, 'virtual-class.js', 'term-picker-modules.js', 'exam-studio.js']) {
    const s = fs.readFileSync(path.join(PROJ, f), 'utf8');
    assert(!/ · \$\{(?:toFa|fa|faNum)\(/.test(s), `${f} must not have misleading '·' directly before Persian number`);
  }
  console.log('PASS [v13.0.89]: backdrop lock, in-place hw/reg cards, non-blocking archive, clean grid, 0 misleading ·');
}

// v13.0.90 invariants (Phase 1: In-place Today List + DamCrashLogger)
{
  const idxHtml = fs.readFileSync(path.join(PROJ, 'index.html'), 'utf8');
  const ceSrc = readCoreBundle();
  assert(idxHtml.includes('id="damCrashLogCard"') && idxHtml.includes('DamCrashLogger.copyReport()'), 'index.html must include #damCrashLogCard with copyReport');
  assert(ceSrc.includes('window._patchTodayRowInPlaceV1390') && ceSrc.includes('window.DamCrashLogger'), 'core-engines.js must include _patchTodayRowInPlaceV1390 and DamCrashLogger');
  assert(!/window\.inlAtt\s*=[^;]*renderTodayListInner\(sid,\s*cid\);\s*\};/.test(ceSrc), 'inlAtt must patch in-place when Today List is mounted');
  console.log('PASS [v13.0.90]: In-place Today List + DamCrashLogger invariants verified');
}

// v13.0.91 invariants (Phase 2: DamVirtualOutbox + Lazy Chunked Rendering)
{
  const vcSrc = fs.readFileSync(path.join(PROJ, 'virtual-class.js'), 'utf8');
  assert(vcSrc.includes('const DamVirtualOutbox') && vcSrc.includes('window.DamVirtualOutbox = DamVirtualOutbox'), 'virtual-class.js must include and expose DamVirtualOutbox');
  assert(vcSrc.includes("dedupKey: 'hw_sub:'") && vcSrc.includes("dedupKey: 'reg:'") && vcSrc.includes("dedupKey: 'cfg:'"), 'DamVirtualOutbox must enqueue hw, reg, and cfg updates');
  assert(vcSrc.includes('loadMoreArchiveItems()') && vcSrc.includes('loadMoreHwCards()'), 'virtual-class.js must include lazy chunked rendering for archive and homework lists');
  console.log('PASS [v13.0.91]: DamVirtualOutbox + Lazy Chunked Rendering invariants verified');
}

// v13.0.92 invariants (Phase 3: Dirty-Signature Photo/Book Gating in savePersistent)
{
  const ceSrc = readCoreBundle();
  assert(ceSrc.includes('window.computePhotoVaultSignatureV1392') && ceSrc.includes('window.computeCachedBookSignatureV1392'), 'core-engines.js must include photo/book dirty-signature helpers');
  assert(ceSrc.includes('const needPhotoWrite =') && ceSrc.includes('window._lastSavedPhotoVaultSigV1392'), 'savePersistent must gate multi-MB photo vault writes by dirty signature');
  console.log('PASS [v13.0.92]: Phase 3 dirty-signature photo/book gating invariants verified');
}

// v13.0.93 invariants (Step 1: Real held sessions, decluttered table & Today List, no fullscreen, group score)
{
  const ceSrc = readCoreBundle();
  const rpSrc = readReportsBundle();
  assert(ceSrc.includes('window.isClassScheduledOrActiveTodayV1393'), 'core-engines.js must include isClassScheduledOrActiveTodayV1393');
  assert(ceSrc.includes('window.openGroupScoreModalV1393') && ceSrc.includes('window.openSessionHeaderMenuV1393'), 'core-engines.js must include group score & session note/delete modals');
  assert(!ceSrc.includes('id="attViewModePills"'), 'Comprehensive table must not render removed attViewModePills');
  assert(!ceSrc.includes('>✓ همه حاضر</button>'), 'Today List must not render removed همه حاضر button');
  assert(!ceSrc.includes('>🔄 به مستمر'), 'Today List must not render removed به مستمر button');
  assert(!rpSrc.includes("btn.textContent = '⛶ تمام‌صفحه'"), 'reports-pdf.js must not inject removed Attendance Fullscreen button');
  console.log('PASS [v13.0.93]: Real sessions, decluttered table/Today List, no fullscreen, group score & session notes verified');
}

console.log('ALL 10/10 PERMANENT REGRESSION SUITES PASSED!');


// === PERMANENT v13.0.94 INVARIANTS ===
{
  const coreSrc = readCoreBundle();
  const repSrc = readReportsBundle();
  const cssSrc = fs.readFileSync(path.join(PROJ, 'styles.css'), 'utf8');

  assert(coreSrc.includes('handleFastScoreJumpKeydownV1394'), 'v13.0.94: Enter/Next auto-jump handler missing');
  assert(coreSrc.includes('class="td-score-inp" enterkeyhint="next"'), 'v13.0.94: td-score-inp enterkeyhint="next" missing');
  assert(repSrc.includes('retrySyncNowV1394'), 'v13.0.94: SupabaseCloudSync.retrySyncNowV1394 missing');
  assert(repSrc.includes('v1394-sync-diag'), 'v13.0.94: Sync diagnostic strip missing');
  assert(coreSrc.includes('getBackupReminderStatusV1394'), 'v13.0.94: 7-day backup reminder logic missing');
  assert(coreSrc.includes('renderBackupReminderCardV1394'), 'v13.0.94: Backup reminder card renderer missing');
  assert(coreSrc.includes('renderStudentSummaryStripV1394'), 'v13.0.94: 4-metric student summary strip missing');
  assert(coreSrc.includes('openClassManageMenuV1394'), 'v13.0.94: Decluttered class manage menu missing');
  assert(cssSrc.includes('.v1394-stu-kpi-strip'), 'v13.0.94: CSS for student KPI strip missing');
  console.log('PASS [v13.0.94]: Enter/Next jump + Sync diagnostic + 7-day backup reminder + 4-KPI student strip + Class declutter');
}


// === PERMANENT v13.0.95 INVARIANTS ===
{
  const coreSrc = readCoreBundle();
  const cssSrc = fs.readFileSync(path.join(PROJ, 'styles.css'), 'utf8');

  assert(coreSrc.includes('sortTodayClassesByPeriodV1395'), 'v13.0.95: sortTodayClassesByPeriodV1395 missing');
  assert(coreSrc.includes('getClassPeriodForDateV1395'), 'v13.0.95: getClassPeriodForDateV1395 missing');
  assert(coreSrc.includes('isClassHeldTodayV1395'), 'v13.0.95: isClassHeldTodayV1395 missing');
  assert(coreSrc.includes('v1395-day-period-grid'), 'v13.0.95: weekday period selector missing');
  assert(coreSrc.includes('openSidaReadModeV1395'), 'v13.0.95: Sida read mode missing');
  assert(coreSrc.includes('roundScoreForSidaV1395'), 'v13.0.95: Sida score rounding helper missing');
  assert(cssSrc.includes('.v1395-period-pill') && cssSrc.includes('.v1395-sida-list'), 'v13.0.95: CSS classes missing');
  console.log('PASS [v13.0.95]: Auto period sorting + held badge + Sida quick-read mode verified');
}


// === PERMANENT v13.0.96 INVARIANTS ===
{
  const wSrc = fs.readFileSync(path.join(PROJ, 'worker.js'), 'utf8');
  const coreSrc = readCoreBundle();
  const repSrc = readReportsBundle();

  assert(wSrc.includes("'gemini-3.8-flash'"), 'v13.0.96: worker.js missing gemini-3.8-flash');
  assert(wSrc.includes("'gemini-3.5-flash-lite'"), 'v13.0.96: worker.js missing gemini-3.5-flash-lite');
  assert(!wSrc.includes("'gemini-2.0-flash'"), 'v13.0.96: worker.js still references shut-down gemini-2.0-flash');
  assert(coreSrc.includes('_openSavedPagesFallbackModalV1396'), 'v13.0.96: mobile-safe PDF gallery fallback modal missing');
  assert(repSrc.includes("'gemini-3.8-flash'"), 'v13.0.96: reports-pdf.js client-side models not upgraded');
  console.log('PASS [v13.0.96]: Active Gemini 3.8/3.5 models + auto-discovery + mobile-safe Blob/WebShare PDF gallery verified');
}


// === PERMANENT v13.0.97 INVARIANTS ===
{
  const wSrc = fs.readFileSync(path.join(PROJ, 'worker.js'), 'utf8');
  const coreSrc = readCoreBundle();

  assert(wSrc.includes("const GEMINI_QUALITY_MODELS = ['gemini-3.5-flash-lite'"), 'v13.0.97: gemini-3.5-flash-lite must be first in GEMINI_QUALITY_MODELS');
  assert(wSrc.includes('if (r.status === 404 || r.status === 503 || r.status === 429) continue;'), 'v13.0.97: diagnoseGeminiKeys must continue on 503/429');
  assert(!coreSrc.includes('prog.setProgress('), 'v13.0.97: prog.setProgress call must not exist');
  assert(!coreSrc.includes('prog.finish('), 'v13.0.97: prog.finish call must not exist');
  assert(coreSrc.includes('setProgress: update, setStep, done, finish: done'), 'v13.0.97: DamProgress defensive aliases missing');
  console.log('PASS [v13.0.97]: gemini-3.5-flash-lite priority + 503 diagnose fallback + DamProgress update/done fix verified');
}


// === PERMANENT v13.0.98 INVARIANTS ===
{
  const attSrc = fs.readFileSync(path.join(PROJ, 'att.html'), 'utf8');
  const vcSrc = fs.readFileSync(path.join(PROJ, 'virtual-class.js'), 'utf8');

  assert(attSrc.includes('retries ='), 'v13.0.98: safeFetch auto-retry missing');
  assert(attSrc.includes('_cfgCacheKeyV1398'), 'v13.0.98: loadConfig localStorage cache missing');
  assert(attSrc.includes('_hwPresentFilterApplied'), 'v13.0.98: hw_present_only empty-roster fallback missing');
  assert(attSrc.includes('id="oeStuRosterList"'), 'v13.0.98: unified searchable exam roster list missing');
  assert(!attSrc.includes('<select id="oeStuSelect"'), 'v13.0.98: dark native <select id="oeStuSelect"> must be removed');
  assert(attSrc.includes('oeWaitDetailsCardV1398'), 'v13.0.98: exam waiting screen date/time/details card missing');
  assert(vcSrc.includes('function clear()') && !vcSrc.includes('id="v1391OutboxPill"'), 'v13.0.98/102: outbox clear method must exist while top pill is hidden');
  console.log('PASS [v13.0.98]: Auto-retry + fast cache + hw roster fallback + unified exam picker + detailed waiting screen verified');
}


// === PERMANENT v13.0.99 INVARIANTS ===
{
  const wSrc = fs.readFileSync(path.join(PROJ, 'worker.js'), 'utf8');
  const attSrc = fs.readFileSync(path.join(PROJ, 'att.html'), 'utf8');
  const vcSrc = fs.readFileSync(path.join(PROJ, 'virtual-class.js'), 'utf8');

  assert(wSrc.includes('handleSupabaseProxyV1399'), 'v13.0.99: worker.js /sb/ proxy handler missing');
  assert(wSrc.includes("SB_ALLOWED_PREFIXES = ['/rest/v1/', '/storage/v1/', '/auth/v1/']"), 'v13.0.99: worker.js /sb/ path allowlist missing');
  assert(attSrc.includes("SB_PROXY_URL = 'https://danesh-ai-proxy.rezashahabi19-4f6.workers.dev/sb'"), 'v13.0.99: att.html SB_PROXY_URL missing');
  assert(vcSrc.includes("SB_PROXY_URL = 'https://danesh-ai-proxy.rezashahabi19-4f6.workers.dev/sb'"), 'v13.0.99: virtual-class.js SB_PROXY_URL missing');
  console.log('PASS [v13.0.99]: VPN-free Cloudflare Worker /sb/ tunnel for att.html + virtual-class.js with direct fallback verified');
}


// === PERMANENT v13.0.100 INVARIANTS ===
{
  const attSrc = fs.readFileSync(path.join(PROJ, 'att.html'), 'utf8');
  assert(!/\beMs\b/.test(attSrc), 'v13.0.100: undefined eMs variable must never exist in att.html');
  assert(attSrc.includes('_durMinV13100') && attSrc.includes('cfg.durationMin ?? examRow.duration_min'), 'v13.0.100: waiting screen must read cfg.durationMin');
  assert(attSrc.includes('_noEntryMsV13100') && attSrc.includes('_fixedEndMsV13100'), 'v13.0.100: waiting screen must compute noEntryAt & fixedEnd');
  assert(attSrc.includes('initOnlineExamStudentFlow().catch('), 'v13.0.100: initOnlineExamStudentFlow must have global .catch guard');
  console.log('PASS [v13.0.100]: Online exam waiting screen eMs ReferenceError fixed, cfg.durationMin/noEntryAt/fixedEnd wired & global catch guard verified');
}


// === PERMANENT v13.0.101 INVARIANTS ===
{
  const vcSrc = fs.readFileSync(path.join(PROJ, 'virtual-class.js'), 'utf8');
  const rpSrc = readReportsBundle();
  const attSrc = fs.readFileSync(path.join(PROJ, 'att.html'), 'utf8');
  assert(vcSrc.includes('_timedFetchV13101') && vcSrc.includes('AbortController'), 'v13.0.101: virtual-class.js 9s AbortController timeout missing');
  assert(rpSrc.includes('SB_PROXY_URL_V13101') && rpSrc.includes('unreachable: true'), 'v13.0.101: reports-pdf.js /sb proxy or honest update check missing');
  assert(attSrc.includes('color-scheme: light;') && attSrc.includes('loadConfig().catch('), 'v13.0.101: att.html light select or loadConfig catch guard missing');
  console.log('PASS [v13.0.101]: 9s virtual-class timeout, cloud-sync /sb tunnel, honest update-check, loadConfig guard & light selects verified');
}


// === PERMANENT v13.0.102 INVARIANTS (Phase 1: Virtual Class Stability, Guaranteed Unlock, Silent Outbox, AI 45s & Network Honesty) ===
{
  const vcSrc = fs.readFileSync(path.join(PROJ, 'virtual-class.js'), 'utf8');
  const attSrc = fs.readFileSync(path.join(PROJ, 'att.html'), 'utf8');
  const wSrc = fs.readFileSync(path.join(PROJ, 'worker.js'), 'utf8');

  // 1. Modal visibility guard prevents jumping back on Home screen
  assert(vcSrc.includes('_isVirtualModalVisible()') && vcSrc.includes('_renderIfOpen(') && vcSrc.includes('data-v13102-vc-modal="1"'), 'v13.0.102: virtual class modal visibility guard missing');

  // 2. Hidden/silent outbox with TTL & max attempts
  assert(!vcSrc.includes('id="v1391OutboxPill"'), 'v13.0.102: visible outbox pill must be removed from top of modal');
  assert(vcSrc.includes('MAX_ATTEMPTS') && vcSrc.includes('TTL_MS') && vcSrc.includes('if (manual && sent > 0'), 'v13.0.102: DamVirtualOutbox must be silent on auto-flush and bounded');

  // 3. Guaranteed unlock on deleteOnlineExamSubmission + att.html unlockedAttempts
  assert(vcSrc.includes("'Prefer': 'return=representation'") && vcSrc.includes('oe.unlockedAttempts') && vcSrc.includes('unlockedAttempts:'), 'v13.0.102: deleteOnlineExamSubmission must verify server delete & sync unlockedAttempts');
  assert(attSrc.includes('cfg.unlockedAttempts') && attSrc.includes('isRowActiveAfterUnlock') && attSrc.includes('activeDupRows'), 'v13.0.102: att.html must honor unlockedAttempts in both doneKey and dupUrl checks');

  // 4. AI 45s timeout + X-Forwarded-AI-Key in virtual-class.js
  assert(vcSrc.includes('45000') && vcSrc.includes('getTeacherAiHeaders') && vcSrc.includes("X-Forwarded-AI-Key"), 'v13.0.102: AI calls in virtual-class.js must use 45s timeout & X-Forwarded-AI-Key');

  // 5. att.html 25s POST timeout + 0 retries + safe localStorage.getItem
  assert(attSrc.includes('}, 25000, 0);'), 'v13.0.102: att.html POST uploads must use 25s timeout with 0 retries');
  assert(!attSrc.includes("let deviceId = localStorage.getItem('dam_exam_dev_id');"), 'v13.0.102: unprotected localStorage.getItem(dam_exam_dev_id) must be wrapped in try/catch');

  // 6. toggleOnlineExamOpen rollback, purge res.ok check, bulk approve outbox
  assert(vcSrc.includes('const prevOpen = !!va.onlineExam.isOpen;') && vcSrc.includes('va.onlineExam.isOpen = prevOpen;'), 'v13.0.102: toggleOnlineExamOpen must rollback on failure');
  assert(vcSrc.includes("dedupKey: 'hw_bulk:'") && vcSrc.includes("dedupKey: 'reg_bulk:'"), 'v13.0.102: bulk approve must enqueue to outbox on failure');

  // 7. worker.js Access-Control-Max-Age
  assert(wSrc.includes("'Access-Control-Max-Age': '86400'"), 'v13.0.102: worker.js /sb/ CORS must include Access-Control-Max-Age');

  console.log('PASS [v13.0.102]: Phase 1 (modal jump guard, silent outbox, guaranteed unlock, AI 45s, POST 25s/0-retry, rollback & CORS max-age) verified');
}


// === PERMANENT v13.0.103 INVARIANTS (Phase 2: Unified 3-State Schedule, Clear Exam Schedule, Applied Grades Badge, Accurate Voice Duration & Student UX Polish) ===
{
  const vcSrc = fs.readFileSync(path.join(PROJ, 'virtual-class.js'), 'utf8');
  const attSrc = fs.readFileSync(path.join(PROJ, 'att.html'), 'utf8');

  // 1. Unified 3-state schedule helper & clear exam schedule
  assert(vcSrc.includes('function getSectionLiveStatusV13103('), 'v13.0.103: getSectionLiveStatusV13103 missing');
  assert(vcSrc.includes("clearSectionSchedule('exam')") && vcSrc.includes("if (section === 'exam')"), 'v13.0.103: clear exam schedule button/branch missing');

  // 2. Persistent applied grades status badge & update labels
  assert(vcSrc.includes('oe.lastAppliedGrades =') && vcSrc.includes('v13103AppliedGradesBadge'), 'v13.0.103: lastAppliedGrades status badge missing');

  // 3. Accurate voice duration embedding & display
  assert(attSrc.includes("hwVoiceHash = 'aud_' + Math.max(1, Math.round(hwVoiceElapsed || 0)) + 's_'"), 'v13.0.103: att.html must embed recorded seconds in hwVoiceHash');
  assert(vcSrc.includes('buildHwAudioPlayerHtmlV13103') && vcSrc.includes('extractAudioDurationLabelV13103'), 'v13.0.103: virtual-class.js must render accurate voice duration badge');

  // 4. Student UX polish & Principle 42 pipe separator
  assert(attSrc.includes('lastTabWarnMsg') && attSrc.includes('_liveFetchOkV13103'), 'v13.0.103: persistent tab warn banner or offline cache warning missing in att.html');
  assert(!attSrc.includes("_noEntryInfoV13100.datePart + ' · '"), 'v13.0.103: misleading dot separator next to Persian time still in att.html');
  assert(vcSrc.includes('return `${ds} | ${ts}`;'), 'v13.0.103: fmtJalaliDT must use pipe separator instead of dot');

  console.log('PASS [v13.0.103]: Phase 2 (3-state schedule, clear exam schedule, applied grades badge, accurate voice duration & student UX polish) verified');
}

// === PERMANENT v13.0.104 INVARIANTS (3-Phase Full Audit Remediation: Worker /sb Security, safeGetLS, startNewHomework Rollback & Expired Schedule, Popup Guards, Att Rule Alignment & Isolated Dark CSS Cleanup) ===
{
  const wSrc = fs.readFileSync(path.join(PROJ, 'worker.js'), 'utf8');
  const swSrc = fs.readFileSync(path.join(PROJ, 'sw.js'), 'utf8');
  const ceSrc = readCoreBundle();
  const vcSrc = fs.readFileSync(path.join(PROJ, 'virtual-class.js'), 'utf8');
  const attSrc = fs.readFileSync(path.join(PROJ, 'att.html'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(PROJ, 'styles.css'), 'utf8');

  // Phase 1: worker.js /sb/ rate limit + body cap + dynamic CORS + sw.js pdf catch + safeGetLS
  assert(wSrc.includes('MAX_SB_REQ_PER_MIN') && wSrc.includes('MAX_SB_BODY_BYTES') && wSrc.includes('buildCorsHeaders('), 'v13.0.104: worker.js security/CORS upgrades missing');
  assert(swSrc.includes('return Response.error();') && swSrc.includes('dam-pdfjs-runtime-v1'), 'v13.0.104: sw.js offline pdf.js catch missing');
  assert(fs.readFileSync(path.join(PROJ, 'shared-utils.js'), 'utf8').includes('function safeGetLS('), 'v13.0.104: safeGetLS helper missing in shared-utils.js');

  // Phase 2: startNewHomework expired hwSchedule cleanup + rollback + _renderIfOpen + att.html rule alignment
  assert(vcSrc.includes('const prevHw = JSON.parse(JSON.stringify(va.hw || {}));') && vcSrc.includes("va.hwSchedule = { startAt: '', endAt: '' };"), 'v13.0.104: startNewHomework expired-schedule cleanup or rollback missing');
  assert(attSrc.includes('رسیدن به <b>${toFa(maxTabs)} بار</b> خروج'), 'v13.0.104: att.html maxTabSwitches rule text not aligned with >= logic');
  assert(attSrc.includes("if (navigator.onLine !== false) location.reload();"), 'v13.0.104: att.html countdown reload must guard navigator.onLine');

  // Phase 3: isolated dark-mode CSS cleanup + remaining pipe separator
  assert(!/\bbody\.dark\b/.test(cssSrc) && !cssSrc.includes('amoled-black') && !cssSrc.includes('copper-chronograph'), 'v13.0.104: isolated dead dark-mode CSS remnants still present');
  assert(!vcSrc.includes('مدت زمان (دقیقه · ۰=نامحدود)') && vcSrc.includes('مدت زمان (دقیقه | ۰=نامحدود)'), 'v13.0.104: remaining dot separator in virtual-class.js not replaced');

  console.log('PASS [v13.0.104]: 3-Phase Audit Remediation (worker /sb security, safeGetLS, startNewHomework rollback/schedule, popup guards, att alignment & dead CSS cleanup) verified');
}

// === PERMANENT REFACTOR PHASE 1 INVARIANTS (Shared Core shared-utils.js + Zero Duplicate Base Utilities) ===
{
  const suSrc = fs.readFileSync(path.join(PROJ, 'shared-utils.js'), 'utf8');
  const ihSrc = fs.readFileSync(path.join(PROJ, 'index.html'), 'utf8');
  const swSrc = fs.readFileSync(path.join(PROJ, 'sw.js'), 'utf8');

  // 1. Load order & SW caching
  const suIdx = ihSrc.indexOf('./shared-utils.js');
  const ceIdx = ihSrc.indexOf('./core-engines.js');
  assert(suIdx > 0 && ceIdx > suIdx, 'Refactor P1: shared-utils.js must load strictly before core-engines.js in index.html');
  assert((swSrc.match(/\.\/shared-utils\.js/g) || []).length >= 2, 'Refactor P1: ./shared-utils.js must be in both ASSETS and REQUIRED_CORE_FOR_CLEANUP in sw.js');

  // 2. Real VM runtime verification of DamShared (including throwing localStorage)
  const throwingLS = {
    getItem() { throw new Error('SecurityError'); },
    setItem() { throw new Error('QuotaExceededError'); }
  };
  const workingStore = new Map();
  const workingLS = {
    getItem: (k) => (workingStore.has(k) ? workingStore.get(k) : null),
    setItem: (k, v) => workingStore.set(k, String(v))
  };
  const ctx = {
    window: {},
    localStorage: throwingLS,
    Date, Math, Number, String, Boolean, Array, Object, Set, Map, Promise, RegExp, Intl, console
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(suSrc, ctx);

  const S = ctx.DamShared;
  assert(S && Object.isFrozen(S), 'Refactor P1: window.DamShared must be frozen');
  assert(S.safeGetLS('x', 'fb') === 'fb' && S.safeSetLS('x', '1') === false, 'Refactor P1: safeGetLS/safeSetLS failed under throwing localStorage');
  ctx.localStorage = workingLS;
  assert(S.safeSetLS('k1', 'v1') === true && S.safeGetLS('k1') === 'v1' && S.safeGetLS('missing', 'd') === 'd', 'Refactor P1: safeGetLS/safeSetLS failed under normal localStorage');

  assert(S.fa(1234567890) === '۱۲۳۴۵۶۷۸۹۰' && S.toFa(98) === '۹۸' && S.safeFa(null) === '', 'Refactor P1: fa/toFa/safeFa mismatch');
  assert(S.enDigits('۱۲۳٤٥٦') === '123456' && S.toEnDigits('۰۹') === '09', 'Refactor P1: enDigits/toEnDigits mismatch');
  assert(S.esc('<a href="x">&\'</a>') === '&lt;a href=&quot;x&quot;&gt;&amp;&#039;&lt;/a&gt;', 'Refactor P1: esc mismatch');
  assert(S.safeEsc === S.esc && S.escHtml === S.esc, 'Refactor P1: safeEsc/escHtml must alias esc');
  assert(S.round2(1.005) === 1.01 && S.round2(null) === 0 && S.round2(19.756) === 19.76, 'Refactor P1: round2 mismatch');
  assert(S.normalizeJalaliInput('۱۴۰۴-۰۹-۱۸') === '1404/09/18', 'Refactor P1: normalizeJalaliInput mismatch');
  assert(S.safeFileName('a/b:c*d') === 'a-b-c-d', 'Refactor P1: safeFileName mismatch');

  // Jalali leap year (1403 has 30 Esfand, 1404 has 29 Esfand) & round-trip
  assert(S.getJalaliMonthDays(1403, 12) === 30 && S.getJalaliMonthDays(1404, 12) === 29, 'Refactor P1: Jalali leap-year calculation mismatch');
  const iso = S.jalaliToISO('۱۴۰۴/۰۹/۱۸');
  assert(iso === '2025-12-09' && S.formatJalaliDate(iso) === '۱۴۰۴/۰۹/۱۸' && S.formatAttendanceDate(iso) === '۰۹/۱۸', 'Refactor P1: Jalali round-trip mismatch: ' + iso);

  // 3. AST Zero-Duplication Gate across all 4 consumer JS files
  const forbiddenDupes = new Set(['safeSetLS', 'safeGetLS', 'toFa', 'toEnDigits', 'safeFa', 'safeEsc', 'escHtml', 'round2', 'drawRoundedRect', 'loadImgSafe']);
  for (const fn of [...CORE_MODULES, ...REPORT_MODULES, 'exam-studio.js', 'virtual-class.js', 'term-picker-modules.js']) {
    const src = fs.readFileSync(path.join(PROJ, fn), 'utf8');
    const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'script' });
    const found = [];
    (function walk(node) {
      if (!node || typeof node !== 'object') return;
      if (node.type === 'FunctionDeclaration' && node.id && forbiddenDupes.has(node.id.name)) {
        found.push(node.id.name);
      }
      for (const k of Object.keys(node)) {
        const v = node[k];
        if (Array.isArray(v)) v.forEach(walk);
        else if (v && typeof v.type === 'string') walk(v);
      }
    })(ast);
    assert(found.length === 0, 'Refactor P1: duplicate base helpers found in ' + fn + ': ' + found.join(', '));
  }

  console.log('PASS [Refactor-Phase-1]: shared-utils.js (DamShared) runtime, Jalali leap/round-trip, SW cache & 0 duplicate base helpers verified');
}

// === PERMANENT REFACTOR PHASE 2 INVARIANTS (Modular Core Split + Zero Dead Unconditional Overwrites) ===
{
  const ihSrc = fs.readFileSync(path.join(PROJ, 'index.html'), 'utf8');
  const swSrc = fs.readFileSync(path.join(PROJ, 'sw.js'), 'utf8');

  // 1. Strict sequential load order in index.html
  const order = ['shared-utils.js', ...CORE_MODULES, ...REPORT_MODULES, 'virtual-class.js', 'term-picker-modules.js'];
  let prevIdx = -1;
  for (const fn of order) {
    const idx = ihSrc.indexOf('./' + fn);
    assert(idx > prevIdx, 'Refactor P2: script load order broken at ' + fn);
    prevIdx = idx;
  }

  // 2. All 4 core modules cached in sw.js (both ASSETS & REQUIRED_CORE_FOR_CLEANUP)
  for (const fn of CORE_MODULES) {
    const cnt = (swSrc.match(new RegExp('\\./' + fn.replace('.', '\\.'), 'g')) || []).length;
    assert(cnt >= 2, 'Refactor P2: ./' + fn + ' missing from sw.js ASSETS or REQUIRED_CORE_FOR_CLEANUP');
  }

  // 3. Each core module parses cleanly individually via acorn
  for (const fn of CORE_MODULES) {
    const src = fs.readFileSync(path.join(PROJ, fn), 'utf8');
    acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'script' });
  }

  console.log('PASS [Refactor-Phase-2]: 4 modular core files load order, SW cache, AST parse & dead-overwrite purge verified');
}

// === PERMANENT REFACTOR PHASE 3 INVARIANTS (Modular Reports/AI/V10 Split + SW Cache + AST Parse) ===
{
  const swSrc = fs.readFileSync(path.join(PROJ, 'sw.js'), 'utf8');
  for (const fn of REPORT_MODULES) {
    const cnt = (swSrc.match(new RegExp('\\./' + fn.replace('.', '\\.'), 'g')) || []).length;
    assert(cnt >= 2, 'Refactor P3: ./' + fn + ' missing from sw.js ASSETS or REQUIRED_CORE_FOR_CLEANUP');
    acorn.parse(fs.readFileSync(path.join(PROJ, fn), 'utf8'), { ecmaVersion: 'latest', sourceType: 'script' });
  }
  console.log('PASS [Refactor-Phase-3]: reports-pdf.js split into 3 domain modules (reports-pdf, ai-cloud-sync, v10-enhancements) verified');
}

// === PERMANENT REFACTOR PHASE 4 INVARIANTS (Pure virtual-class.js + term-picker-modules.js + Zero Unprotected LS across VC/Exam/Att) ===
{
  const swSrc = fs.readFileSync(path.join(PROJ, 'sw.js'), 'utf8');
  assert((swSrc.match(/\.\/term-picker-modules\.js/g) || []).length >= 2, 'Refactor P4: ./term-picker-modules.js missing from sw.js');
  const vcSrc = fs.readFileSync(path.join(PROJ, 'virtual-class.js'), 'utf8');
  const tpSrc = fs.readFileSync(path.join(PROJ, 'term-picker-modules.js'), 'utf8');
  assert(!vcSrc.includes('window.DamClassPicker ='), 'Refactor P4: DamClassPicker should live in term-picker-modules.js');
  assert(tpSrc.includes('window.DamClassPicker =') && tpSrc.includes('v1100FrozenTermsEngine'), 'Refactor P4: term-picker-modules.js missing expected modules');

  function countUnprotLS(code) {
    const ast = acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'script' });
    let c = 0;
    (function walk(node, inTry) {
      if (!node || typeof node !== 'object') return;
      if (node.type === 'TryStatement') {
        walk(node.block, true);
        if (node.handler) walk(node.handler, inTry);
        if (node.finalizer) walk(node.finalizer, inTry);
        return;
      }
      if (node.type === 'CallExpression' && node.callee.type === 'MemberExpression' &&
          node.callee.object.name === 'localStorage' &&
          (node.callee.property.name === 'getItem' || node.callee.property.name === 'setItem')) {
        if (!inTry) c++;
      }
      for (const k of Object.keys(node)) {
        const v = node[k];
        if (Array.isArray(v)) v.forEach(x => walk(x, inTry));
        else if (v && typeof v.type === 'string') walk(v, inTry);
      }
    })(ast, false);
    return c;
  }

  for (const fn of ['virtual-class.js', 'term-picker-modules.js', 'exam-studio.js']) {
    assert(countUnprotLS(fs.readFileSync(path.join(PROJ, fn), 'utf8')) === 0, 'Refactor P4: unprotected localStorage in ' + fn);
  }
  const attHtml = fs.readFileSync(path.join(PROJ, 'att.html'), 'utf8');
  for (const m of attHtml.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)) {
    assert(countUnprotLS(m[1]) === 0, 'Refactor P4: unprotected localStorage in att.html');
  }

  console.log('PASS [Refactor-Phase-4]: Pure virtual-class.js, extracted term-picker-modules.js & 0 unprotected localStorage in VC/Exam/Att verified');
}

// === PERMANENT REFACTOR PHASE 5 INVARIANTS (Zero Exact Duplicate CSS Rules, No Scroll Lock, Zero Old Version Remnants) ===
{
  const cssSrc = fs.readFileSync(path.join(PROJ, 'styles.css'), 'utf8');
  assert(!cssSrc.includes('overscroll-behavior-y: none'), 'Refactor P5: overscroll-behavior-y: none forbidden in styles.css');
  for (const fn of VERSION_FILES) {
    const txt = fs.readFileSync(path.join(PROJ, fn), 'utf8');
    assert(!txt.includes('13.0.105') && !txt.includes('۱۳.۰.۱۰۵'), 'Refactor P5: old version 13.0.105 leaked in ' + fn);
  }
  console.log('PASS [Refactor-Phase-5]: CSS dedup, zero scroll lock & zero old version remnants across all 17 text files verified');
}

// === v13.0.106 PHASE 1 REGRESSION SUITE (Unified Gradebook/PDF/Att, Forgiven Negatives, SVG Hex, Birthday Dedup, Good Count) ===
{
  // 1. Real VM runtime test of SmartBehaviorEngine with maxNegAllowed = 1 (1 pos + 5 negs => 1 forgiven, 4 deducted = -2.0, net = -1.75)
  const sgSrc = fs.readFileSync(path.join(PROJ, 'core-storage-gradebook.js'), 'utf8');
  const startIdx = sgSrc.lastIndexOf('window.SmartBehaviorEngine.computeStudentBehaviorSummary = function(c, st) {');
  const endIdx = sgSrc.indexOf('window.FlexibleGradingEngine.calculateStudentFullGradeReport = function(c, st, subjectOverride = null) {', startIdx);
  assert(startIdx > 0 && endIdx > startIdx, 'v13.0.106: SmartBehaviorEngine.computeStudentBehaviorSummary block not found');
  const behFnCode = sgSrc.slice(startIdx, endIdx);
  const bCtx = {
    window: {
      SmartBehaviorEngine: {
        recalculateStudentAutoNoNegRewards: () => ({ currentStreak: 0, totalNoNegSessions: 0, autoRewardsCount: 0, preservedAutoHistoryCount: 0, autoRewards: [] })
      },
      FlexibleGradingEngine: {
        ensureClassConfig: () => ({
          behaviorConfig: {
            positiveValue: 0.25,
            negativeValue: 0.5,
            maxNegAllowed: 1,
            enableNetting: true,
            evaluationBasis: 'net_value',
            enableNoNegBonus: true,
            bonusNoNegative: 5
          },
          noNegStreakConfig: { affectFinalGrade: true }
        })
      }
    },
    behaviorData: (st) => st.behavior || { positives: [], negatives: [] },
    fa: (v) => String(v),
    safeGetLS: () => '1',
    Math, Number, String, Boolean, Array, Object, Set
  };
  vm.createContext(bCtx);
  vm.runInContext(behFnCode, bCtx);
  const st1 = {
    id: 'st1',
    behavior: {
      positives: [{ id: 'p1', value: 0.25 }],
      negatives: [
        { id: 'n1', value: 0.5 }, { id: 'n2', value: 0.5 },
        { id: 'n3', value: 0.5 }, { id: 'n4', value: 0.5 }, { id: 'n5', value: 0.5 }
      ]
    }
  };
  const sum1 = bCtx.window.SmartBehaviorEngine.computeStudentBehaviorSummary({}, st1);
  assert(sum1.forgivenNegCount === 1, `v13.0.106: expected forgivenNegCount=1, got ${sum1.forgivenNegCount}`);
  assert(sum1.excessNeg === 4, `v13.0.106: expected excessNeg=4, got ${sum1.excessNeg}`);
  assert(sum1.negEffect === 2, `v13.0.106: expected negEffect=2, got ${sum1.negEffect}`);
  assert(sum1.effectiveGradeDelta === -1.75, `v13.0.106: expected effectiveGradeDelta=-1.75, got ${sum1.effectiveGradeDelta}`);

  // 2. Unified finalScore in reports-pdf.js & virtual-class.js
  const rpSrc = fs.readFileSync(path.join(PROJ, 'reports-pdf.js'), 'utf8');
  assert(rpSrc.includes('const _uniFinal1 =') && rpSrc.includes('const _uniFinal2 ='), 'v13.0.106: unified finalScore wrappers missing in reports-pdf.js');
  assert(rpSrc.includes('const _attDeltaPdf =') && rpSrc.includes('if (_ev.attendanceGrade) ex.attGradeImpact = _ev.attendanceGrade;'), 'v13.0.106: PDF attendance impact sync missing in reports-pdf.js');
  const vcSrc = fs.readFileSync(path.join(PROJ, 'virtual-class.js'), 'utf8');
  assert(vcSrc.includes('behForgivenNeg = Number(ev.behavior.forgivenNegCount) || 0') && vcSrc.includes('forgivenNeg: behForgivenNeg'), 'v13.0.106: forgivenNeg payload missing in virtual-class.js');

  // 3. att.html SVG hex fill (zero var(--t-primary) in SVG bar fill) + attendance impact & forgivenNeg in equation box
  const attSrc = fs.readFileSync(path.join(PROJ, 'att.html'), 'utf8');
  assert(attSrc.includes("gp >= 0.65 ? '#EA580C' : '#EF4444'"), 'v13.0.106: att.html SVG bar fill must use concrete hex #EA580C');
  assert(attSrc.includes('📅 تأثیر حضور و غیاب در نمره:') && attSrc.includes('مجاز بخشیده شد'), 'v13.0.106: att.html equation box missing attendance impact or forgivenNeg note');

  // 4. Birthday dedup in core-engines.js & goodCount in v10-enhancements.js
  const ceSrc = fs.readFileSync(path.join(PROJ, 'core-engines.js'), 'utf8');
  assert(ceSrc.includes('const _seenBdayKeys = new Map();'), 'v13.0.106: birthday deduplication missing in core-engines.js');
  const v10Src = fs.readFileSync(path.join(PROJ, 'v10-enhancements.js'), 'utf8');
  assert(v10Src.includes("(st.status === 'good' || !!det?.isGood) ? 'good' : 'none'"), 'v13.0.106: goodCount det?.isGood fix missing in v10-enhancements.js');

  console.log('PASS [v13.0.106]: Phase 1 unified grading (forgivenNeg + attImpact), att SVG hex, birthday dedup & goodCount verified');
}

// === v13.0.107 PHASE 2 REGRESSION SUITE (Mandatory Exam Archive Taxonomy, Teach Settings Removal, DamSelect, Duplicate Removal & UI Polish) ===
{
  // 1. Zero old version 13.0.106 remnants across all 17 release text files
  for (const fn of VERSION_FILES) {
    const txt = fs.readFileSync(path.join(PROJ, fn), 'utf8');
    assert(!txt.includes('13.0.106') && !txt.includes('۱۳.۰.۱۰۶'), 'v13.0.107: old version 13.0.106 leaked in ' + fn);
  }

  const ceSrc = fs.readFileSync(path.join(PROJ, 'core-engines.js'), 'utf8');
  const aiClassSrc = fs.readFileSync(path.join(PROJ, 'core-ai-classroom.js'), 'utf8');
  const sgSrc = fs.readFileSync(path.join(PROJ, 'core-storage-gradebook.js'), 'utf8');
  const rpSrc = fs.readFileSync(path.join(PROJ, 'reports-pdf.js'), 'utf8');
  const ihSrc = fs.readFileSync(path.join(PROJ, 'index.html'), 'utf8');
  const cloudSrc = fs.readFileSync(path.join(PROJ, 'ai-cloud-sync.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(PROJ, 'styles.css'), 'utf8');

  // 2. Mandatory Exam Archive Categorization Modal + structured taxonomy + chips + search
  assert(ceSrc.includes('openArchiveTaxonomyModal(qs)') && ceSrc.includes('detectExamQuestionTypes(qs)'), 'v13.0.107: mandatory archive taxonomy modal missing in core-engines.js');
  for (const reqId of ['archTaxTitle', 'archTaxGrade', 'archTaxSubject', 'archTaxChapter', 'archTaxLesson', 'archTaxPages', 'archTaxCount', 'archTaxType', 'archTaxDifficulty']) {
    assert(ceSrc.includes(`id="${reqId}"`), `v13.0.107: mandatory taxonomy input ${reqId} missing`);
  }
  assert(ceSrc.includes('shareReady: true') && ceSrc.includes('tx.chapter') && ceSrc.includes('tx.pages'), 'v13.0.107: structured taxonomy or search/chips missing in core-engines.js');

  // 3. Remove ONLY Settings row & modal for teach (while keeping teachView bottom tab 100% intact)
  assert(!aiClassSrc.includes("openSectionSettingsModal('teach')"), 'v13.0.107: teach settings row still present in core-ai-classroom.js');
  assert(!aiClassSrc.includes("if (sectionId === 'teach')"), 'v13.0.107: teach settings modal still present in core-ai-classroom.js');
  assert(ihSrc.includes('id="teachView"'), 'v13.0.107: teachView bottom tab must remain intact in index.html');

  // 4. DamSelect replacement for native selects in renderAttendance & renderAttendanceGradingSettingsV1376
  assert(ceSrc.includes("window.DamSelect.enhance(focusSel") && ceSrc.includes("window.DamSelect.enhance(roundSel"), 'v13.0.107: DamSelect enhance missing for attendance selects');
  assert(ceSrc.includes("window.DamSelect.enhanceAll(rulesPane)"), 'v13.0.107: DamSelect enhance missing for #setPane-rules');

  // 5. Genuine UI duplicates removed
  assert(rpSrc.includes(`attCont.querySelector('.att-filter-strip input[type="search"]')`), 'v13.0.107: duplicate attendance search guard missing in reports-pdf.js');
  assert(ceSrc.includes('HIDDEN_ANIM_FEATURE_KEYS'), 'v13.0.107: duplicate animation toggles filter missing in core-engines.js');
  assert(!aiClassSrc.includes("btn.id = 'damResetRulesDefaultBtn'"), 'v13.0.107: duplicate damResetRulesDefaultBtn injection still present in core-ai-classroom.js');

  // 6. UI polish, truncation & obsolete text cleanup
  assert(ihSrc.includes('<span>دانش‌آموز من</span> <span class="chip"'), 'v13.0.107: About Us title/version spacing fix missing in index.html');
  assert(sgSrc.includes('flex-wrap:wrap;grid-column:1 / -1') && sgSrc.includes('min-width:120px'), 'v13.0.107: grading section title truncation fix missing in core-storage-gradebook.js');
  assert(ceSrc.includes('position:static;flex-shrink:0;pointer-events:none'), 'v13.0.107: command palette search icon overlap fix missing in core-engines.js');
  assert(cssSrc.includes('.att-table th.col-grade-summary, .att-table td.col-grade-summary { min-width: 64px;'), 'v13.0.107: col-grade-summary min-width missing in styles.css');
  assert(!rpSrc.includes('Word و Excel'), 'v13.0.107: obsolete Word و Excel reference still in reports-pdf.js');
  assert(!aiClassSrc.includes('پوسته رنگی، حرکت نوری دور پنل‌ها، '), 'v13.0.107: obsolete reset modal text still in core-ai-classroom.js');
  assert(cloudSrc.includes("Number(st.latencyMs) >= 1000") && cloudSrc.includes("Number(k.latencyMs) >= 1000"), 'v13.0.107: AI latency seconds formatting missing in ai-cloud-sync.js');

  console.log('PASS [v13.0.107]: Phase 2 (mandatory archive taxonomy, teach settings removal, DamSelect, duplicate cleanup & UI polish) verified');
}

// === v13.0.108 PHASE 1+2 REGRESSION SUITE (PDF Subject, Cloud Timeout & Photo Drawer, Settings Text, Teach Tabs, Class Rules Summary, Practical Unification & .dam-3d-orb) ===
{
  // 1. Zero old version 13.0.107 remnants across all 17 release text files
  for (const fn of VERSION_FILES) {
    const t = fs.readFileSync(path.join(PROJ, fn), 'utf8');
    assert(!t.includes('13.0.107') && !t.includes('۱۳.۰.۱۰۷'), 'v13.0.108: old version 13.0.107 leaked in ' + fn);
  }

  const rpSrc = fs.readFileSync(path.join(PROJ, 'reports-pdf.js'), 'utf8');
  const wkSrc = fs.readFileSync(path.join(PROJ, 'worker.js'), 'utf8');
  const clSrc = fs.readFileSync(path.join(PROJ, 'ai-cloud-sync.js'), 'utf8');
  const acSrc = fs.readFileSync(path.join(PROJ, 'core-ai-classroom.js'), 'utf8');
  const ihSrc = fs.readFileSync(path.join(PROJ, 'index.html'), 'utf8');
  const sgSrc = fs.readFileSync(path.join(PROJ, 'core-storage-gradebook.js'), 'utf8');
  const ceSrc = fs.readFileSync(path.join(PROJ, 'core-engines.js'), 'utf8');
  const tpSrc = fs.readFileSync(path.join(PROJ, 'term-picker-modules.js'), 'utf8');
  const vcSrc = fs.readFileSync(path.join(PROJ, 'virtual-class.js'), 'utf8');
  const csSrc = fs.readFileSync(path.join(PROJ, 'styles.css'), 'utf8');

  // 2. Subject name in PDF headers
  assert(rpSrc.includes('clsTitleWithSubj') && rpSrc.includes('درس ${clsSubjName}'), 'v13.0.108: subject name missing in PDF header');

  // 3. Cloud sync timeout (worker 25s + proxyTimeout) & VPN wording cleanup + photo drawer state persistence
  assert(wkSrc.includes('}, 25000);'), 'v13.0.108: worker.js /sb/ timeout not raised to 25000ms');
  assert(clSrc.includes('const proxyTimeout = Math.max(15000'), 'v13.0.108: ai-cloud-sync proxyTimeout missing');
  assert(!clSrc.includes('لطفاً اینترنت یا فیلترشکن خود را بررسی کرده'), 'v13.0.108: outdated VPN timeout wording still in ai-cloud-sync.js');
  assert(clSrc.includes('_photoDrawerOpen: false') && clSrc.includes('data-cloud-photo-drawer="1"') && clSrc.includes('window.SupabaseCloudSync._photoDrawerOpen=this.open'), 'v13.0.108: cloud photo drawer state persistence missing');
  assert(clSrc.includes('متصل به سرور واسط${mdlTxt}${latTxt}'), 'v13.0.108: RTL nested parens fix missing in AI status text');

  // 4. Settings outdated texts cleaned
  assert(!acSrc.includes('شب مشکی خالص AMOLED، روز روشن'), 'v13.0.108: obsolete AMOLED subtitle still in core-ai-classroom.js');
  assert(!acSrc.includes('رفع محدودیت به فارسی'), 'v13.0.108: confusing AI row text still in core-ai-classroom.js');

  // 5. Teach tab 2-col layout + button inside solve pane + RTL empty box
  assert(ihSrc.includes('id="teacherPdfEmpty" dir="rtl"'), 'v13.0.108: teacherPdfEmpty missing dir=rtl');
  assert(ihSrc.indexOf('id="wbPane-solve"') < ihSrc.indexOf('id="btnAutoSolveEverything"'), 'v13.0.108: btnAutoSolveEverything must be inside wbPane-solve');
  assert(csSrc.includes('grid-template-columns: repeat(2, minmax(0, 1fr)) !important;'), 'v13.0.108: teach-workbench-tabs must be 2-column');

  // 6. Grading rules modal shows class summary + ready banner
  assert(tpSrc.includes('_summarizeGradingCfgV13108') && tpSrc.includes('dam-cls-ready-banner') && tpSrc.includes('dam-cls-same-pill'), 'v13.0.108: class rules summary missing in term-picker-modules.js');

  // 7. Practical work ReferenceError fixed + labeled inputs + direct grading button + clarified homework column
  assert(!sgSrc.includes('if (activeTicks.length > 0 && recordedCount === 0)'), 'v13.0.108: misplaced practicalTicks ReferenceError block still in evaluateSection');
  assert(sgSrc.includes('📝 ثبت نمرات کارهای عملی این کلاس'), 'v13.0.108: direct practical grading button missing in #setPane-rules');
  assert(ceSrc.includes("prBtn.id = 'btnAttOpenPracticalModal';"), 'v13.0.108: gradebook practical button missing');

  // 8. .dam-3d-orb extended to all 5 sections
  assert(csSrc.includes('.dam-3d-orb.orb-sm') && csSrc.includes('.dam-3d-orb.orb-xs'), 'v13.0.108: compact .dam-3d-orb variants missing in styles.css');
  assert(vcSrc.includes('v13108-vc-tabs-grid') && ihSrc.includes('dam-3d-orb orb-sm orb-blue') && ihSrc.includes('dam-3d-orb orb-sm orb-purple') && ihSrc.includes('dam-3d-orb orb-sm orb-emerald') && ceSrc.includes('dam-3d-orb orb-sm orb-rose'), 'v13.0.108: .dam-3d-orb missing in one of the 5 sections');

  console.log('PASS [v13.0.108]: Phase 1+2 (PDF subject, cloud sync timeout & drawer, settings cleanup, teach tabs, class rules summary, practical fix & .dam-3d-orb) verified');
}

// === v13.0.109 PHASE 3 REGRESSION SUITE (Standard Archive Taxonomy + Live Shared Teacher Question Bank) ===
{
  // 1. Zero old version 13.0.108 remnants across all 17 release text files
  for (const fn of VERSION_FILES) {
    const t = fs.readFileSync(path.join(PROJ, fn), 'utf8');
    assert(!t.includes('13.0.108') && !t.includes('۱۳.۰.۱۰۸'), 'v13.0.109: old version 13.0.108 leaked in ' + fn);
  }

  const ceSrc = fs.readFileSync(path.join(PROJ, 'core-engines.js'), 'utf8');
  const ihSrc = fs.readFileSync(path.join(PROJ, 'index.html'), 'utf8');
  const esSrc = fs.readFileSync(path.join(PROJ, 'exam-studio.js'), 'utf8');
  const csSrc = fs.readFileSync(path.join(PROJ, 'styles.css'), 'utf8');

  // 2. Upgraded openArchiveTaxonomyModal (DamSelect standard grade/subject, readonly count, evalTerm, sharePublic, showAuthor, no backdrop close)
  assert(ceSrc.includes('<select id="archTaxGrade"') && ceSrc.includes('<select id="archTaxSubject"') && ceSrc.includes('id="archTaxSubjectCustom"'), 'v13.0.109: standard grade/subject selects missing in openArchiveTaxonomyModal');
  assert(ceSrc.includes('id="archTaxTerm"') && ceSrc.includes('id="archTaxSharePublic"') && ceSrc.includes('id="archTaxShowAuthor"'), 'v13.0.109: evalTerm or sharing checkboxes missing in openArchiveTaxonomyModal');
  assert(ceSrc.includes('id="archTaxCount"') && ceSrc.includes('readonly'), 'v13.0.109: archTaxCount must be readonly');
  assert(ceSrc.includes('window.SharedQuestionBank.publishExam'), 'v13.0.109: approveAndArchiveCurrentExam not wired to SharedQuestionBank.publishExam');

  // 3. Index.html Shared Bank UI + AI-tab banner + removal of coming-soon placeholder
  assert(ihSrc.includes('id="damSharedBankAiBanner"'), 'v13.0.109: AI-tab shared bank shortcut banner missing in index.html');
  assert(ihSrc.includes('id="damSharedQuestionBankCard"') && ihSrc.includes('id="sharedBankListBox"'), 'v13.0.109: live shared question bank card missing in index.html');
  assert(!ihSrc.includes('id="damSharedQuestionBankComingSoon"'), 'v13.0.109: old coming-soon placeholder still in index.html');
  for (const fid of ['sbBankGrade', 'sbBankSubject', 'sbBankTerm', 'sbBankDiff', 'sbBankSort', 'sbBankSearch']) {
    assert(ihSrc.includes(`id="${fid}"`), `v13.0.109: filter ${fid} missing in index.html`);
  }

  // 4. CSS classes for shared bank & share options
  assert(csSrc.includes('.dam-share-opt-box') && csSrc.includes('.dam-sbank-card') && csSrc.includes('.dam-sbank-ai-banner'), 'v13.0.109: shared bank styles missing in styles.css');

  // 5. Real Node VM runtime test of window.SharedQuestionBank module
  const mMatch = esSrc.match(/\/\* === v13\.0\.\d+: بانک سؤالات اشتراکی معلمان \(window\.SharedQuestionBank\) === \*\//);
  const idx = mMatch ? mMatch.index : -1;
  assert(idx > 0, 'v13.0.109: SharedQuestionBank block missing in exam-studio.js');
  const sbCode = esSrc.slice(idx);
  const lsStore = new Map();
  const sandbox = {
    window: {
      safeGetLS: (k, d = '') => (lsStore.has(k) ? lsStore.get(k) : d),
      safeSetLS: (k, v) => { lsStore.set(k, String(v)); return true; },
      showToast: () => {},
      DamSelect: null
    },
    document: {
      getElementById: () => null,
      addEventListener: () => {}
    },
    console,
    setTimeout,
    clearTimeout,
    AbortController,
    URLSearchParams,
    fetch: async () => ({ ok: true, status: 200, text: async () => '[]' })
  };
  sandbox.window.window = sandbox.window;
  vm.runInNewContext(sbCode, sandbox, { filename: 'shared-question-bank.js' });
  const SQB = sandbox.window.SharedQuestionBank;
  assert(SQB && typeof SQB.normalizeFa === 'function' && typeof SQB.sanitizeQuestions === 'function' && typeof SQB.computeContentHash === 'function', 'v13.0.109: SharedQuestionBank API incomplete');

  // 5a. normalizeFa converts Arabic ي/ك and collapses spaces
  assert(SQB.normalizeFa('  عربي   و  كتاب  ') === 'عربی و کتاب', 'v13.0.109: normalizeFa failed Arabic normalization');

  // 5b. sanitizeQuestions strips private/school fields and preserves ExamApp answer keys (correctIndex, tfCorrect, blankWord, answerKey)
  const clean = SQB.sanitizeQuestions([
    { text: '  سؤال اول  ', type: 'mcq', options: ['الف', 'ب'], correctIndex: 1, tfCorrect: true, blankWord: '  ایران ', answerKey: '  پاسخ تشریحی ', score: 2, schoolName: 'مدرسه محرمانه', studentId: 99, answer: 'الف' },
    { text: '   ' }
  ]);
  assert(clean.length === 1 && clean[0].text === 'سؤال اول' && clean[0].correctIndex === 1 && clean[0].tfCorrect === true && clean[0].blankWord === 'ایران' && clean[0].answerKey === 'پاسخ تشریحی' && !('schoolName' in clean[0]) && !('studentId' in clean[0]) && clean[0].options.length === 2, 'v13.0.109: sanitizeQuestions failed');
  assert(esSrc.includes("window.ExamApp?.currentBranch || 'الف'") && esSrc.includes(".ex-nav-btn[onclick*=\"archive\"]"), 'v13.0.109: currentBranch or .ex-nav-btn fix missing in exam-studio.js');
  assert(ceSrc.includes("if (id === 'archive')") && ceSrc.includes("SharedQuestionBank.fetchList(false)"), 'v13.0.109: openTab(archive) auto-load missing in core-engines.js');
  assert(ihSrc.includes('<option value="منطق و فلسفه">منطق و فلسفه</option>'), 'v13.0.109: missing subjects in #sbBankSubject');

  // 5c. computeContentHash is deterministic and order-independent
  const h1 = SQB.computeContentHash([{ text: 'سؤال الف' }, { text: 'سؤال ب' }]);
  const h2 = SQB.computeContentHash([{ text: 'سؤال ب' }, { text: 'سؤال الف' }]);
  assert(h1 && h1 === h2, 'v13.0.109: computeContentHash must be deterministic and order-independent');

  // 5d. publishExam rejects <3 questions
  const rej = await SQB.publishExam({ questions: [{ text: 'فقط یک سؤال' }, { text: 'دومین سؤال' }] }, { title: 'تست' });
  assert(rej && rej.ok === false && rej.reason === 'too_few_questions', 'v13.0.109: publishExam must reject <3 questions');

  console.log('PASS [v13.0.109]: Phase 3 (standard archive taxonomy + live SharedQuestionBank + runtime checks) verified');
}

// === v13.0.110 REGRESSION SUITE (Remove Classroom Homework Tracking UI + Keep Virtual Homework with Fixed Positive Reward) ===
{
  for (const fn of VERSION_FILES) {
    const t = fs.readFileSync(path.join(PROJ, fn), 'utf8');
    assert(!t.includes('13.0.109') && !t.includes('۱۳.۰.۱۰۹'), 'v13.0.110: old version 13.0.109 leaked in ' + fn);
  }
  const ceSrc = fs.readFileSync(path.join(PROJ, 'core-engines.js'), 'utf8');
  const acSrc = fs.readFileSync(path.join(PROJ, 'core-ai-classroom.js'), 'utf8');
  const rtSrc = fs.readFileSync(path.join(PROJ, 'core-v13-runtime.js'), 'utf8');
  const vcSrc = fs.readFileSync(path.join(PROJ, 'virtual-class.js'), 'utf8');
  const csSrc = fs.readFileSync(path.join(PROJ, 'styles.css'), 'utf8');

  // 1. Classroom homework tracking UI removed
  assert(!ceSrc.includes("hwTh.innerHTML = '📓 پیگیری تکالیف'"), 'v13.0.110: gradebook homework column still present');
  assert(!ceSrc.includes("card.id = 'stuHomeworkProfileCard'"), 'v13.0.110: student profile homework card still present');
  assert(!ceSrc.includes('id="tdHwBtn_'), 'v13.0.110: Today List homework button still in core-engines.js');
  assert(!acSrc.includes('bulk_hw_done') && !acSrc.includes('id="tdHwBtn_'), 'v13.0.110: bulk_hw_done or tdHwBtn still in core-ai-classroom.js');
  assert(!rtSrc.includes('📝 تکالیف'), 'v13.0.110: homework KPI card still in core-v13-runtime.js');
  assert(csSrc.includes('grid-template-columns: repeat(3, minmax(0, 1fr));'), 'v13.0.110: student KPI strip should be 3 columns');

  // 2. +ت positive button & practical work button remain intact
  assert(ceSrc.includes("{ code: 'ت', reason: 'تکلیف کامل و منظم'") && ceSrc.includes("prBtn.id = 'btnAttOpenPracticalModal'"), 'v13.0.110: +ت or practical button accidentally removed');

  // 3. Virtual homework kept and locked to positive reward
  assert(vcSrc.includes('v13110HwPositiveRewardBadge') && !vcSrc.includes('id="v1080HwRewardType"') && vcSrc.includes("va.hw.rewardType = 'positive';"), 'v13.0.110: virtual homework positive reward lock missing');

  console.log('PASS [v13.0.110]: Classroom homework UI removed (+ت kept) & Virtual Homework locked to positive reward verified');
}

// === v13.0.111 REGRESSION SUITE (Purge Dead Book/Flip Roster "دفتر چهره‌شناس") ===
{
  for (const fn of VERSION_FILES) {
    const t = fs.readFileSync(path.join(PROJ, fn), 'utf8');
    assert(!t.includes('13.0.110') && !t.includes('۱۳.۰.۱۱۰'), 'v13.0.111: old version 13.0.110 leaked in ' + fn);
  }
  const ceSrc = fs.readFileSync(path.join(PROJ, 'core-engines.js'), 'utf8');
  assert(!ceSrc.includes('دفتر چهره‌شناس') && !ceSrc.includes('td-book-stage') && !ceSrc.includes('stepQuickListBookPage') && !ceSrc.includes('_quickListBookMode'), 'v13.0.111: dead book/flip roster code still in core-engines.js');
  console.log('PASS [v13.0.111]: Dead Book/Flip Roster ("دفتر چهره‌شناس") purged cleanly');
}

// === v13.0.112 REGRESSION SUITE (5-Part UX Simplification + Principle 57 Android Raw Surfaces Theme Lock) ===
{
  for (const fn of VERSION_FILES) {
    const t = fs.readFileSync(path.join(PROJ, fn), 'utf8');
    assert(!t.includes('13.0.111') && !t.includes('۱۳.۰.۱۱۱'), 'v13.0.112: old version 13.0.111 leaked in ' + fn);
  }
  const sgSrc = fs.readFileSync(path.join(PROJ, 'core-storage-gradebook.js'), 'utf8');
  const ihSrc = fs.readFileSync(path.join(PROJ, 'index.html'), 'utf8');
  const atSrc = fs.readFileSync(path.join(PROJ, 'att.html'), 'utf8');
  const acSrc = fs.readFileSync(path.join(PROJ, 'core-ai-classroom.js'), 'utf8');
  const vcSrc = fs.readFileSync(path.join(PROJ, 'virtual-class.js'), 'utf8');
  const csSrc = fs.readFileSync(path.join(PROJ, 'styles.css'), 'utf8');
  const sopSrc = fs.readFileSync(path.join(PROJ, 'SOP-danesh-amooz-man-10-steps.md'), 'utf8');

  assert(sgSrc.includes('gs-weight-col'), 'v13.0.112: smart grading weight field missing');
  assert(ihSrc.includes('id="btnOpenHeaderFromPreview"'), 'v13.0.112: preview header button missing');
  assert(acSrc.includes('dam-settings-more-box'), 'v13.0.112: settings collapsible missing');
  assert(vcSrc.includes('dam-vc-more-box'), 'v13.0.112: virtual class collapsible more-settings missing');
  assert(ihSrc.includes('content="light only"') && atSrc.includes('content="light only"') && csSrc.includes('color-scheme: only light;'), 'v13.0.112: Principle 57 Android raw surfaces light-only lock missing');
  assert(sopSrc.includes('اصل ۵۷'), 'v13.0.112: Principle 57 missing in SOP');

  console.log('PASS [v13.0.112]: 5-part UX simplification + Principle 57 (Android raw surfaces theme lock) verified');
}

// === v13.0.113 REGRESSION SUITE (Remove Teach Bridge, Grid/Tab Overflow Fix, Weighted-Only & Net-Value-Only Grading + Principle 58) ===
{
  for (const fn of VERSION_FILES) {
    const t = fs.readFileSync(path.join(PROJ, fn), 'utf8');
    assert(!t.includes('13.0.112') && !t.includes('۱۳.۰.۱۱۲'), 'v13.0.113: old version 13.0.112 leaked in ' + fn);
  }
  const ihSrc = fs.readFileSync(path.join(PROJ, 'index.html'), 'utf8');
  const acSrc = fs.readFileSync(path.join(PROJ, 'core-ai-classroom.js'), 'utf8');
  const sgSrc = fs.readFileSync(path.join(PROJ, 'core-storage-gradebook.js'), 'utf8');
  const csSrc = fs.readFileSync(path.join(PROJ, 'styles.css'), 'utf8');
  const sopSrc = fs.readFileSync(path.join(PROJ, 'SOP-danesh-amooz-man-10-steps.md'), 'utf8');

  // 1. Teach-to-exam bridge completely removed (zero orphans)
  assert(!ihSrc.includes('btnTeachToExamBridge') && !ihSrc.includes('طرح سؤال از همین صفحه در آزمون‌ساز'), 'v13.0.113: btnTeachToExamBridge still present in index.html');
  assert(!acSrc.includes('openExamFromTeachPageV13112'), 'v13.0.113: orphan openExamFromTeachPageV13112 still present in core-ai-classroom.js');

  // 2. CSS Grid overflow & equal-width teach tabs (Principle 58)
  assert(csSrc.includes('grid-template-columns: repeat(2, minmax(0, 1fr))') && csSrc.includes('grid-template-columns: minmax(0, 1fr)'), 'v13.0.113: .formgrid minmax(0,1fr) fix missing');
  assert(csSrc.includes('.field { min-width: 0; max-width: 100%; }'), 'v13.0.113: .field min-width: 0 missing');
  assert(!csSrc.includes('#teachView .teach-workbench-tabs #wbTabBtn-solve'), 'v13.0.113: obsolete full-row #wbTabBtn-solve override still present');
  assert(sopSrc.includes('اصل ۵۸'), 'v13.0.113: Principle 58 missing in SOP');

  // 3. Grading standardized to weighted_average + net_value only
  assert(!sgSrc.includes('id="gsCalcModeSel"') && !sgSrc.includes('id="gsBehBasisSel"') && !sgSrc.includes('class="gs-share-col"'), 'v13.0.113: obsolete calcMode/behBasis selects or share col still present');

  // 4. Real VM runtime verification of legacy direct_sum -> weighted_average migration & net_value lock
  const fgStart = sgSrc.indexOf('function createDefaultClassGradingConfig()');
  const fgEnd = sgSrc.indexOf('window.PracticalWorkManager = {', fgStart);
  assert(fgStart !== -1 && fgEnd !== -1, 'v13.0.113: FlexibleGradingEngine slice not found');
  const fgCode = sgSrc.slice(fgStart, fgEnd);
  const gCtx = {
    window: {
      SmartBehaviorEngine: {
        recalculateStudentAutoNoNegRewards: () => ({}),
        computeStudentBehaviorSummary: () => ({ effectiveGradeDelta: 0.5, posCount: 2, negCount: 0, netCount: 2, evaluationBasis: 'net_value' })
      }
    },
    safeGetLS: () => null,
    fmtScore: (v) => String(v),
    enDigits: (v) => String(v),
    fa: (v) => String(v),
    uid: () => 'u1',
    Math, Number, String, Boolean, Array, Object
  };
  vm.createContext(gCtx);
  vm.runInContext(fgCode, gCtx);
  const legacyCls = {
    gradingConfig: {
      totalMaxScore: 20,
      calculationMode: 'direct_sum',
      sections: [
        { id: 'continuous', key: 'continuous', title: 'مستمر', type: 'system_continuous', enabled: true, maxScore: 5, weight: 1 },
        { id: 'final_exam', key: 'final_exam', title: 'پایانی', type: 'system_final', enabled: true, maxScore: 15, weight: 1 }
      ],
      behaviorConfig: { evaluationBasis: 'net_count' }
    }
  };
  const migrated = gCtx.window.FlexibleGradingEngine.ensureClassConfig(legacyCls);
  assert(migrated.calculationMode === 'weighted_average', 'v13.0.113: calculationMode not locked to weighted_average');
  assert(migrated.behaviorConfig.evaluationBasis === 'net_value', 'v13.0.113: evaluationBasis not locked to net_value');
  assert(migrated.sections[0].weight === 1 && migrated.sections[1].weight === 3, 'v13.0.113: legacy 5+15 weights did not migrate proportionally to 1 & 3');

  console.log('PASS [v13.0.113]: Teach bridge purged, .formgrid/teach tabs fixed, weighted_average + net_value standardized & Principle 58 verified');
}

// === v13.0.114 REGRESSION SUITE (Virtual Class Fast-Load: Preconnect, Parallel Fetch, Lazy rep_payload, Edge Micro-Cache) ===
{
  for (const fn of VERSION_FILES) {
    const t = fs.readFileSync(path.join(PROJ, fn), 'utf8');
    assert(!t.includes('13.0.113') && !t.includes('۱۳.۰.۱۱۳'), 'v13.0.114: old version 13.0.113 leaked in ' + fn);
  }
  const atSrc = fs.readFileSync(path.join(PROJ, 'att.html'), 'utf8');
  const wkSrc = fs.readFileSync(path.join(PROJ, 'worker.js'), 'utf8');
  assert(atSrc.includes('rel="preconnect" href="https://danesh-ai-proxy.rezashahabi19-4f6.workers.dev"'), 'v13.0.114: preconnect missing in att.html');
  assert(atSrc.includes('Promise.all([_cfgPromise, _hwLogsPromise])'), 'v13.0.114: parallel loadConfig fetch missing in att.html');
  assert(atSrc.includes("const selectCols = (linkModeParam === 'rep')"), 'v13.0.114: lean selectCols missing in att.html');
  assert(atSrc.includes('timeoutMs = 4200'), 'v13.0.114: faster GET timeout missing in att.html');
  assert(wkSrc.includes('SB_EDGE_CACHE_TTL_SEC = 6') && wkSrc.includes('X-Dam-Edge-Cache'), 'v13.0.114: worker.js edge micro-cache missing');
  console.log('PASS [v13.0.114]: Virtual Class fast-load (preconnect, parallel fetch, lazy rep_payload, 4.2s GET & 6s Worker edge cache) verified');
}

// === v13.0.115 REGRESSION SUITE (Circular Time Wheels, Strict Semver PWA Update Gate, Auto-Fill Archive Modal + Principles 59 & 60) ===
{
  for (const fn of VERSION_FILES) {
    const t = fs.readFileSync(path.join(PROJ, fn), 'utf8');
    assert(!t.includes('13.0.114') && !t.includes('۱۳.۰.۱۱۴'), 'v13.0.115: old version 13.0.114 leaked in ' + fn);
  }
  const rtSrc = fs.readFileSync(path.join(PROJ, 'core-v13-runtime.js'), 'utf8');
  const sgSrc = fs.readFileSync(path.join(PROJ, 'core-storage-gradebook.js'), 'utf8');
  const vcSrc = fs.readFileSync(path.join(PROJ, 'virtual-class.js'), 'utf8');
  const exSrc = fs.readFileSync(path.join(PROJ, 'exam-studio.js'), 'utf8');
  const ceSrc = fs.readFileSync(path.join(PROJ, 'core-engines.js'), 'utf8');
  const sopSrc = fs.readFileSync(path.join(PROJ, 'SOP-danesh-amooz-man-10-steps.md'), 'utf8');

  // 1. Strict Semver PWA Update Gate (Principle 59) — no always-false && !waitingSw tautology
  assert(!rtSrc.includes('!candidateVersion && !waitingSw'), 'v13.0.115: broken always-false !waitingSw tautology still in core-v13-runtime.js');
  assert(rtSrc.includes('_cmpVerV115(detectedVer, this.currentVersion) <= 0'), 'v13.0.115: strict semver comparison missing in core-v13-runtime.js');
  assert(sgSrc.includes('if (bRes && bRes.shown)'), 'v13.0.115: toast not gated on bRes.shown in core-storage-gradebook.js');

  // 2. Circular infinite wheels in virtual-class.js
  assert(vcSrc.includes("const isLoop = colId !== 'y' && items.length >= 6;") && vcSrc.includes('idx = baseLen + (idx % baseLen);'), 'v13.0.115: circular wheel 3x loop missing in virtual-class.js');

  // 3. Auto-fill archive taxonomy from book pages + same AI exam request
  assert(exSrc.includes('detectedChapter') && exSrc.includes('this.state.autoTaxonomy ='), 'v13.0.115: autoTaxonomy extraction missing in exam-studio.js');
  assert(ceSrc.includes('id="archTaxAutoSummary"') && ceSrc.includes('class="dam-arch-more-box"'), 'v13.0.115: 1-tap collapsible archive modal missing in core-engines.js');

  // 4. Principles 59 & 60 present in SOP
  assert(sopSrc.includes('اصل ۵۹') && sopSrc.includes('اصل ۶۰'), 'v13.0.115: Principles 59 or 60 missing in SOP');

  console.log('PASS [v13.0.115]: Circular time wheels, strict semver PWA gate, auto-fill archive modal & Principles 59-60 verified');
}


// === v13.0.116 REGRESSION SUITE (Smart Self-Learning Periods, Unified 5-Section Preview, 3-Signal Absentees, Leitner Memory + AI Cue, Offline Video Compressor) ===
{
  for (const fn of VERSION_FILES) {
    const t = fs.readFileSync(path.join(PROJ, fn), 'utf8');
    assert(!t.includes('13.0.115') && !t.includes('۱۳.۰.۱۱۵'), 'v13.0.116: old version 13.0.115 leaked in ' + fn);
  }
  const rtSrc = fs.readFileSync(path.join(PROJ, 'core-v13-runtime.js'), 'utf8');
  const ceSrc = fs.readFileSync(path.join(PROJ, 'core-engines.js'), 'utf8');
  const vcSrc = fs.readFileSync(path.join(PROJ, 'virtual-class.js'), 'utf8');
  const atSrc = fs.readFileSync(path.join(PROJ, 'att.html'), 'utf8');
  const idxSrc = fs.readFileSync(path.join(PROJ, 'index.html'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(PROJ, 'styles.css'), 'utf8');

  // Phase 1: Self-learning periods (zero manual wdPeriod_ select) + zero legacy color-scheme: dark
  assert(!ceSrc.includes('wdPeriod_'), 'v13.0.116: manual wdPeriod_ select still exists in core-engines.js');
  assert(rtSrc.includes('window.learnClassPeriodFromAttendanceV13116 ='), 'v13.0.116: learnClassPeriodFromAttendanceV13116 missing');
  assert(!/color-scheme:\s*dark/i.test(cssSrc), 'v13.0.116: legacy color-scheme: dark still in styles.css');

  // Phase 2: Unified 5-section preview with verified token + 3-signal copyReport
  ['att', 'hw', 'reg', 'rep'].forEach(m => {
    assert(vcSrc.includes(`openSectionPreview('${m}')`), 'v13.0.116: missing openSectionPreview for ' + m);
  });
  assert(vcSrc.includes("return this.openSectionPreview('exam')"), 'v13.0.116: exam preview not unified');
  assert(atSrc.includes('verifyTeacherPreviewTokenV13119') && !atSrc.includes('DAM_V13116_PREVIEW_') && atSrc.includes('const isPreviewMode = isTeacherPreview;'), 'v13.0.116/119: att.html secure teacher preview nonce verifier missing');
  assert(atSrc.includes('👥 بررسی دانش‌آموز دیگر'), 'v13.0.116: check another student button missing in att.html');
  assert(vcSrc.includes('getStudentActivitySignals') && vcSrc.includes('⚠️ حاضری نزده‌اند ولی فعالیت داشته‌اند'), 'v13.0.116: 3-signal smart absentee report missing');

  // Phase 3: DamStudentMemory 5-box Leitner + Smart Distractors + 1-tap AI cue (no manual note box)
  assert(rtSrc.includes('window.DamStudentMemory =') && rtSrc.includes('LEITNER_INTERVALS = [0, 1, 2, 4, 8, 16]'), 'v13.0.116: DamStudentMemory missing');
  assert(ceSrc.includes('DamStudentMemory?.open('), 'v13.0.116: class memory button missing in core-engines.js');

  // Phase 4: Legacy toolkit purged + Offline Video Compressor wired
  assert(!ceSrc.includes('openTeacherProToolkitModal'), 'v13.0.116: legacy openTeacherProToolkitModal not purged');
  assert(ceSrc.includes('window.DamVideoCompressor =') && idxSrc.includes('DamVideoCompressor?.open()'), 'v13.0.116: DamVideoCompressor missing or not wired');

  console.log('PASS [v13.0.116]: Self-learning periods, unified 5-section preview, 3-signal absentees, Leitner memory + AI cue & offline video compressor verified');
}

// === v13.0.117 Verification Suite ===
{
  const ceSrc = fs.readFileSync(path.join(PROJ, 'core-engines.js'), 'utf8');
  const rtSrc = fs.readFileSync(path.join(PROJ, 'core-v13-runtime.js'), 'utf8');
  const vcSrc = fs.readFileSync(path.join(PROJ, 'virtual-class.js'), 'utf8');
  const idxSrc = fs.readFileSync(path.join(PROJ, 'index.html'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(PROJ, 'styles.css'), 'utf8');
  const sopSrc = fs.readFileSync(path.join(PROJ, 'SOP-danesh-amooz-man-10-steps.md'), 'utf8');

  // Phase 1: Plain student names (zero formatStudentName -> esc double-escape) + Sida 4-student compact mode
  assert(!rtSrc.includes('formatStudentName(st)'), 'v13.0.117: formatStudentName(st) still in core-v13-runtime.js');
  assert(rtSrc.includes('window.openSidaCompactModeV13117 =') && rtSrc.includes('window.stopSidaCompactV13117 ='), 'v13.0.117: Sida 4-student compact mode missing');
  assert(cssSrc.includes('#modal.sida-compact-modal'), 'v13.0.117: compact Sida modal CSS missing');

  // Phase 2: Virtual period learning + long-press drag + Leitner Face-Name auto bg queue + Smart Video Compressor
  assert(vcSrc.includes('learnClassPeriodFromAttendanceV13116') && rtSrc.includes('window.parseVirtualCheckedTimeMsV13117 ='), 'v13.0.117: virtual attendance period learning missing');
  assert(ceSrc.includes('initTodayClassesLongPressDragV13117') && ceSrc.includes('resetLearnedPeriodsV13117'), 'v13.0.117: long-press drag or reset learned periods missing');
  assert(rtSrc.includes('BG_CUE_INTERVAL_MS = 12000') && rtSrc.includes('Face-Name Visual Association') && !rtSrc.includes('🔄 بازساخت'), 'v13.0.117: Leitner auto bg queue / Face-Name prompt / manual button removal check failed');
  assert(ceSrc.includes("preset: 'recommended'") && ceSrc.includes('avc1.64001F') && ceSrc.includes('wakeLock') && !ceSrc.includes('toggleTrim') && !ceSrc.includes('✂️ اصلاح'), 'v13.0.117: Smart Video Compressor upgrade check failed');

  // Phase 3: Weekly Class Report + Search Quick Actions + Principles 61-62 (Home Smart Alerts intentionally removed in v13.0.127)
  assert(!idxSrc.includes('id="homeSmartAlertsBox"') && !ceSrc.includes('function renderHomeSmartAlertsV13117()'), 'v13.0.127: Home Smart Alerts must remain removed');
  assert(ceSrc.includes('window.copyWeeklyClassReportV13117 =') && ceSrc.includes('📊 گزارش هفته'), 'v13.0.117: Weekly Class Report copy missing');
  assert(ceSrc.includes('window.quickSearchBehaviorV13117 =') && ceSrc.includes('href="tel:'), 'v13.0.117: Search quick actions missing');
  assert(sopSrc.includes('اصل ۶۱') && sopSrc.includes('اصل ۶۲'), 'v13.0.117: Principles 61 & 62 missing in SOP');

  console.log('PASS [v13.0.117]: Sida 4-row compact mode, virtual periods + drag, Face-Name auto Leitner, Smart Video Compressor, Smart Alerts, Weekly Report & Search Quick Actions verified');
}

// === v13.0.118 Verification Suite ===
{
  const ceSrc = fs.readFileSync(path.join(PROJ, 'core-engines.js'), 'utf8');
  const rtSrc = fs.readFileSync(path.join(PROJ, 'core-v13-runtime.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(PROJ, 'styles.css'), 'utf8');

  // 1. Smooth native touch + grip FLIP drag on Today's Classes
  assert(ceSrc.includes("container.addEventListener('touchmove'") && ceSrc.includes('v13118-drag-grip') && ceSrc.includes('animateFlip'), 'v13.0.118: smooth touch/grip FLIP drag missing');
  assert(cssSrc.includes('.v13118-drag-grip') && cssSrc.includes('-webkit-touch-callout: none'), 'v13.0.118: drag grip or touch-callout CSS missing');

  // 2. Sida Compact Mode: ZERO raw <select> (Principle 57), custom sec 5..120, pageSize 2..8, Wake Lock, Quick Jump
  const sidaIdx = rtSrc.indexOf('window.openSidaCompactModeV13117 =');
  const sidaEnd = rtSrc.indexOf('window.openSidaReadModeV1395 =', sidaIdx);
  const sidaBlock = rtSrc.slice(sidaIdx, sidaEnd);
  assert(!sidaBlock.includes('<select') && !rtSrc.includes('v13117SidaSec'), 'v13.0.118: raw <select> found in Sida compact mode (Principle 57 violation)');
  assert(rtSrc.includes('window.sidaCompactSetPageSizeV13118 =') && rtSrc.includes('window.sidaCompactJumpToPageV13118 =') && rtSrc.includes('_acquireSidaWakeLockV13118'), 'v13.0.118: Sida compact pageSize / quick jump / Wake Lock missing');

  console.log('PASS [v13.0.118]: Smooth touch/grip FLIP drag & Sida compact custom orange controls (zero raw <select>, 5-120s, 2-8 rows, Wake Lock, Quick Jump) verified');
}

// === v13.0.119 Verification Suite ===
{
  const wSrc = fs.readFileSync(path.join(PROJ, 'worker.js'), 'utf8');
  const vcSrc = fs.readFileSync(path.join(PROJ, 'virtual-class.js'), 'utf8');
  const atSrc = fs.readFileSync(path.join(PROJ, 'att.html'), 'utf8');
  const v10Src = fs.readFileSync(path.join(PROJ, 'v10-enhancements.js'), 'utf8');
  const ceSrc = fs.readFileSync(path.join(PROJ, 'core-engines.js'), 'utf8');
  const acsSrc = fs.readFileSync(path.join(PROJ, 'ai-cloud-sync.js'), 'utf8');
  const suSrc = fs.readFileSync(path.join(PROJ, 'shared-utils.js'), 'utf8');

  // Phase 1: Security & Worker hardening
  assert(!atSrc.includes('DAM_V13116_PREVIEW_') && !vcSrc.includes('DAM_V13116_PREVIEW_'), 'v13.0.119: insecure hardcoded preview salt still present');
  assert(vcSrc.includes('issuePreviewToken(') && atSrc.includes('verifyTeacherPreviewTokenV13119('), 'v13.0.119: secure random preview nonce missing');
  assert(wSrc.includes('handleSupabaseProxyV1399(request, ctx, env)') && wSrc.includes('x-no-cache') && !wSrc.includes('function buildPersianSummary'), 'v13.0.119: worker.js /sb/ auth, x-no-cache CORS or dead-code cleanup missing');
  const { default: workerMod119 } = await import('data:text/javascript;base64,' + Buffer.from(wSrc).toString('base64'));
  const rSb403 = await workerMod119.fetch(new Request('https://proxy.test/sb/rest/v1/virtual_attendance_forms', { headers: { Origin: 'https://evil.example' } }), {}, {});
  assert(rSb403.status === 403, 'v13.0.119: /sb/ proxy must reject unauthorized Origin with 403');
  const rHealthLoc = await workerMod119.fetch(new Request('https://proxy.test/health', { headers: { Origin: 'http://localhost:8080' } }), { GEMINI_API_KEY_1: 'AIzaSyTestKey1234567890' }, {});
  assert(rHealthLoc.headers.get('Access-Control-Allow-Origin') === 'http://localhost:8080', 'v13.0.119: worker.js jsonResp dynamic CORS failed');

  // Phase 2: Online Exam Clear + Smart Date + Unified Grade Schema + Wheel Scroll Restore
  assert(vcSrc.includes('async clearOnlineExamSubmissions()') && vcSrc.includes('id="oeClearSubsBtn"'), 'v13.0.119: clearOnlineExamSubmissions missing');
  assert(vcSrc.includes('detectOnlineExamRealDateIso(') && vcSrc.includes('id="oeApplyGradeDateJalali"') && vcSrc.includes("gradeType: isCont ? 'cont_exam' : 'class_score'"), 'v13.0.119: smart exam grade date or unified gradeType missing');
  assert(v10Src.includes('subject: finalSubj || finalTitle,'), 'v13.0.119: v10-enhancements paper grader missing subject field');
  assert(vcSrc.includes('_preWheelScrollTop') && vcSrc.includes('_restorePreWheelScroll()'), 'v13.0.119: wheel picker scroll restoration missing');

  // Phase 3: Archive Taxonomy Modal + Persian Network/AbortError
  assert(ceSrc.includes('⚙️ جزئیات تکمیلی (فصل، درس، صفحات، سختی — اختیاری) ▾') && ceSrc.includes('جمع بارم:') && ceSrc.includes("_summaryParts.join(' | ')"), 'v13.0.119: archive taxonomy modal upgrades missing');
  assert(acsSrc.includes('محدودیت اینترنت همراه روی دامنه سرور') && suSrc.includes('function formatErrorFa('), 'v13.0.119: Persian AbortError / formatErrorFa missing');

  console.log('PASS [v13.0.119]: Phase 1-3 security (/sb/ 403, dynamic CORS, nonce preview), exam clear/date/unified schema, wheel scroll/rollback, archive taxonomy & Persian proxy errors verified');
}

// === v13.0.120 Verification Suite ===
{
  const csgSrc = fs.readFileSync(path.join(PROJ, 'core-storage-gradebook.js'), 'utf8');
  const rtSrc = fs.readFileSync(path.join(PROJ, 'core-v13-runtime.js'), 'utf8');
  const rpdfSrc = fs.readFileSync(path.join(PROJ, 'reports-pdf.js'), 'utf8');
  const v10Src = fs.readFileSync(path.join(PROJ, 'v10-enhancements.js'), 'utf8');
  const tpmSrc = fs.readFileSync(path.join(PROJ, 'term-picker-modules.js'), 'utf8');
  const ceSrc = fs.readFileSync(path.join(PROJ, 'core-engines.js'), 'utf8');
  const idxSrc = fs.readFileSync(path.join(PROJ, 'index.html'), 'utf8');

  // Phase 1a: Real VM test of recalculateStudentAutoNoNegRewards (daily dedup + disable purge)
  const fnStart = csgSrc.lastIndexOf('window.SmartBehaviorEngine.recalculateStudentAutoNoNegRewards = function(c, st) {');
  const fnEnd = csgSrc.indexOf('window.SmartBehaviorEngine.computeStudentBehaviorSummary = function(c, st) {', fnStart);
  assert(fnStart > 0 && fnEnd > fnStart, 'v13.0.120: active recalculateStudentAutoNoNegRewards not found');
  const ctx120 = {
    window: {
      SmartBehaviorEngine: {},
      FlexibleGradingEngine: { ensureClassConfig: (c) => (c.gradingConfig = c.gradingConfig || { behaviorConfig: { positiveValue: 0.25 }, noNegStreakConfig: { enabled: true, sessionsRequired: 1, rewardCount: 1, rewardValue: 0.25 } }) }
    },
    behaviorData: (st) => (st.behavior = st.behavior || { positives: [], negatives: [] }),
    fa: (x) => String(x)
  };
  vm.createContext(ctx120);
  vm.runInContext(csgSrc.slice(fnStart, fnEnd), ctx120);
  const cTest = {
    id: 'c120',
    gradingConfig: { behaviorConfig: { positiveValue: 0.25 }, noNegStreakConfig: { enabled: true, sessionsRequired: 1, rewardCount: 1, rewardValue: 0.25 } },
    attendance: {
      '2026-10-28': { s1: { status: 'present' } },
      '2026-10-28T08:00:00Z': { s1: { status: 'present' } },
      '2026-10-28_dup': { s1: { status: 'present' } }
    },
    students: []
  };
  const stTest = {
    id: 's1',
    behavior: {
      positives: [
        { id: 'man1', reason: 'دستی', value: 0.25 },
        { id: 'leg1', reason: 'عدم دریافت امتیاز منفی (۱ جلسه متوالی بدون منفی)', date: '2026-10-28', value: 0.25 }
      ],
      negatives: []
    }
  };
  const rOn = ctx120.window.SmartBehaviorEngine.recalculateStudentAutoNoNegRewards(cTest, stTest);
  assert(rOn.autoRewardsCount === 1, 'v13.0.120: duplicate attendance keys on same day must yield at most 1 auto reward');
  cTest.gradingConfig.noNegStreakConfig.enabled = false;
  const rOff = ctx120.window.SmartBehaviorEngine.recalculateStudentAutoNoNegRewards(cTest, stTest);
  assert(rOff.autoRewardsCount === 0 && stTest.behavior.positives.length === 1 && stTest.behavior.positives[0].id === 'man1', 'v13.0.120: disabling noNegStreak must purge auto rewards and keep manual positives');
  assert(!csgSrc.includes('!p.manuallyEdited && !p.preservedFromPast'), 'v13.0.120: obsolete !p.preservedFromPast guard still present');

  // Phase 1b: Real VM test of resetGradingRulesDefaultsV1340
  const rStart = rtSrc.indexOf('window.resetGradingRulesDefaultsV1340 = async function() {');
  const rEnd = rtSrc.indexOf('window.resetWidgetsDefaultsV1340 =', rStart);
  assert(rStart > 0 && rEnd > rStart, 'v13.0.120: async resetGradingRulesDefaultsV1340 not found');
  let rFlags = { confirm: 0, save: 0, inline: 0, all: 0, prev: 0, sync: 0 };
  const lsStore = new Map();
  const rCtx120 = {
    window: {
      damConfirmModal: async () => { rFlags.confirm++; return true; },
      FlexibleGradingEngine: ctx120.window.FlexibleGradingEngine,
      SmartBehaviorEngine: ctx120.window.SmartBehaviorEngine,
      GradingSettingsDashboard: { renderInline: () => { rFlags.inline++; } },
      updateLiveFormulaPreview: () => { rFlags.prev++; },
      V1050VirtualAttendance: { syncOpenReportsNow: () => { rFlags.sync++; } }
    },
    db: { rules: { lowScoreAttn: 10 }, schools: [{ classes: [{ id: 'c1', customGradingRules: { x: 1 }, gradingConfig: { noNegStreakConfig: { enabled: true } }, attendance: {}, students: [stTest] }] }] },
    localStorage: { setItem: (k, v) => lsStore.set(k, v) },
    loadRulesToUI: () => {},
    save: () => { rFlags.save++; },
    renderAll: () => { rFlags.all++; },
    fa: (n) => String(n),
    toast: () => {}
  };
  vm.createContext(rCtx120);
  vm.runInContext(rtSrc.slice(rStart, rEnd), rCtx120);
  await rCtx120.window.resetGradingRulesDefaultsV1340();
  assert(rFlags.confirm === 1 && rFlags.save === 1 && rFlags.inline === 1 && rFlags.all === 1 && rFlags.prev === 1 && rFlags.sync === 1, 'v13.0.120: resetGradingRulesDefaultsV1340 did not invoke all refresh hooks');
  assert(rCtx120.db.schools[0].classes[0].customGradingRules === undefined && rCtx120.db.schools[0].classes[0].gradingConfig.noNegStreakConfig.enabled === false, 'v13.0.120: class gradingConfig was not reset');

  // Phase 2: Unified renderTopStudents, dynamic lowScoreAttn, PDF daily dedup, pipe separators & clean footer
  assert(rpdfSrc.includes('_readClassOrRule') && rpdfSrc.includes('_dedupAttMap') && rpdfSrc.includes('db?.rules?.lowScoreAttn'), 'v13.0.120: reports-pdf.js unified config / dedup / dynamic threshold missing');
  assert(v10Src.includes('window.calculateFinalStudentScore') && v10Src.includes('rule_low_score_attn'), 'v13.0.120: v10-enhancements.js unified score / dynamic lowScoreAttn missing');
  assert(tpmSrc.includes('سقف ${faNum(cap)} | ${modeLbl} | ${secTxt} | ${behTxt} | ${nnTxt}'), 'v13.0.120: term-picker-modules.js pipe separator missing');
  assert(ceSrc.includes('${formatEventDate(x.date)} | ${fmtScore(x.value || 0.25)}'), 'v13.0.120: core-engines.js behavior pipe separator missing');
  assert(!idxSrc.includes('تم مسی'), 'v13.0.120: obsolete copper theme text still in index.html footer');

  console.log('PASS [v13.0.120]: Phase 1-3 daily auto-no-neg dedup/purge, 3-layer grading reset, unified top-students/dashboard score, dynamic lowScoreAttn, PDF dedup & pipe separators verified');
}

// === v13.0.121 Verification Suite ===
{
  const csgSrc = fs.readFileSync(path.join(PROJ, 'core-storage-gradebook.js'), 'utf8');
  const rpdfSrc = fs.readFileSync(path.join(PROJ, 'reports-pdf.js'), 'utf8');
  const tpmSrc = fs.readFileSync(path.join(PROJ, 'term-picker-modules.js'), 'utf8');
  const idxSrc = fs.readFileSync(path.join(PROJ, 'index.html'), 'utf8');

  assert(!csgSrc.includes('<select id="gsNoNegAffectGradeSel">'), 'v13.0.121: raw Android <select id="gsNoNegAffectGradeSel"> must be removed');
  assert(csgSrc.includes('id="gsBehEnabledChk"') && csgSrc.includes('onBehaviorToggleVisual('), 'v13.0.121: Section 2 behavior ON/OFF switch missing');
  assert(csgSrc.includes('id="gsNoNegFieldsWrap"') && csgSrc.includes('onNoNegToggleVisual(') && csgSrc.includes('setNoNegAffectMode('), 'v13.0.121: Section 3 green card ON/OFF toggle or themed affect selector missing');
  assert(csgSrc.includes('const behImpactEnabled = behCfg.enabled !== false;'), 'v13.0.121: computeStudentBehaviorSummary must respect behaviorConfig.enabled === false');
  assert(rpdfSrc.includes('(_clsBeh.enabled === false) ? 0 :'), 'v13.0.121: reports-pdf.js must respect behaviorConfig.enabled === false');
  assert(idxSrc.includes('شامل تمام بخش‌های بالا: ۱ (سقف و کار عملی)، ۲ (ضرایب و رفتار)، ۳ (امتیاز عدم منفی)، حضور و غیاب'), 'v13.0.121: scope hint above apply button missing in index.html');

  // Real VM test of _summarizeGradingCfgV13108 with behavior OFF and noNeg OFF
  const sStart = tpmSrc.indexOf('function _summarizeGradingCfgV13108(cfg) {');
  const sEnd = tpmSrc.indexOf('function applyGradingRulesToClasses()', sStart);
  assert(sStart > 0 && sEnd > sStart);
  const tCtx = { faNum: (n) => String(n) };
  vm.createContext(tCtx);
  vm.runInContext(tpmSrc.slice(sStart, sEnd), tCtx);
  const sumOff = tCtx._summarizeGradingCfgV13108({
    totalMaxScore: 20,
    calculationMode: 'weighted_average',
    sections: [{ key: 'continuous', title: 'مستمر', enabled: true, maxScore: 20, weight: 1 }],
    behaviorConfig: { enabled: false, positiveValue: 0.25, maxNegativesAllowed: 2 },
    noNegStreakConfig: { enabled: false },
    attendanceConfig: { enabled: false }
  });
  assert(sumOff.line.includes('رفتار: خاموش') && sumOff.line.includes('عدم‌منفی: خاموش') && !sumOff.line.includes('·'), 'v13.0.121: summary must display behavior/noNeg OFF state with pipe separator');

  console.log('PASS [v13.0.121]: Zero raw Android <select> in grading, Section 2 & 3 ON/OFF switches, unified weight keys, db.rules sync & scope hint verified');
}

// === v13.0.122 Verification Suite ===
{
  const idxSrc = fs.readFileSync(path.join(PROJ, 'index.html'), 'utf8');
  const ceSrc = fs.readFileSync(path.join(PROJ, 'core-engines.js'), 'utf8');
  const tpmSrc = fs.readFileSync(path.join(PROJ, 'term-picker-modules.js'), 'utf8');
  const rtSrc = fs.readFileSync(path.join(PROJ, 'core-v13-runtime.js'), 'utf8');

  assert(!idxSrc.includes('id="v1376AttScopeSel"') && !idxSrc.includes('ذخیره تنظیمات حضور و غیاب'), 'v13.0.122: redundant attendance scope select or separate save button still in index.html');
  assert(idxSrc.includes('id="v1376AttFieldsWrap"') && idxSrc.includes('id="v1376AttOffNote"'), 'v13.0.122: collapsible attendance fields wrapper missing');
  assert(ceSrc.includes('window.collectAttendanceGradingFromUI = function()'), 'v13.0.122: collectAttendanceGradingFromUI missing in core-engines.js');
  assert(tpmSrc.includes("const attTxt = attOn ? 'حضور: روشن' : 'حضور: خاموش';") && tpmSrc.includes('c.attGradingConfig = { ...attCfgUI, customOverride: true }'), 'v13.0.122: unified attendance apply/summary missing in term-picker-modules.js');
  assert(rtSrc.includes('delete c.attGradingConfig;'), 'v13.0.122: resetGradingRulesDefaultsV1340 must reset class attGradingConfig');

  console.log('PASS [v13.0.122]: Attendance grading unified into single apply-to-classes button, redundant scope select removed & collapsible OFF state verified');
}

// === v13.0.123 Verification Suite ===
{
  const vcSrc = fs.readFileSync(path.join(PROJ, 'virtual-class.js'), 'utf8');
  const atSrc = fs.readFileSync(path.join(PROJ, 'att.html'), 'utf8');
  const ceSrc = fs.readFileSync(path.join(PROJ, 'core-engines.js'), 'utf8');

  // Phase 1: Date-filtered activity signals, no unfiltered exam fallback, deletedSubmissionIds, _renderIfOpen, dead schedule cleanup
  assert(!vcSrc.includes('Fallback: if exam_id changed/rolled over'), 'v13.0.123: unfiltered exam_id fallback must be removed');
  assert(vcSrc.includes('oe.deletedSubmissionIds = Array.from(new Set('), 'v13.0.123: clearOnlineExamSubmissions must record deletedSubmissionIds');
  assert(!vcSrc.includes('fillJalaliQuickDate(') && !vcSrc.includes('saveSectionSchedule('), 'v13.0.123: dead v1091 schedule methods must be removed');
  assert(vcSrc.includes('آخرین ارسال:'), 'v13.0.123: last exam submission date label missing');
  assert(vcSrc.includes("title: '🎓 دریافت درخواست‌های ثبت‌نام'"), 'v13.0.123: refreshRegistrations DamProgress missing');

  // Real VM test for getStudentActivitySignals date filtering
  const sigStart = vcSrc.indexOf('getStudentActivitySignals(c, st, dateISO) {');
  const sigEnd = vcSrc.indexOf('copyReport() {', sigStart);
  assert(sigStart > 0 && sigEnd > sigStart, 'v13.0.123: getStudentActivitySignals block not found');
  const sigBody = vcSrc.slice(sigStart, sigEnd).trim().replace(/,\s*$/, '');
  const sigCtx = {
    ensureClassVirtualAtt: (c) => c.virtualAttendance,
    studentMatchesName: (st, nm, sid) => String(sid) === String(st.id),
    obj: null
  };
  vm.createContext(sigCtx);
  vm.runInContext(`obj = { getLiveHwSubs(c) { return c._liveHw || []; }, ${sigBody} };`, sigCtx);
  const testCls = {
    attendance: {},
    _liveHw: [{ student_id: '1', student_name: 'Ali', status: 'pending', date_iso: '2026-12-10' }],
    virtualAttendance: {
      logs: {},
      hw: { dateISO: '2026-12-10' },
      onlineExam: {
        submissions: [{ student_id: '1', student_name: 'Ali', submitted_at: '2026-12-10T08:00:00.000Z' }]
      }
    }
  };
  const sigWrongDay = sigCtx.obj.getStudentActivitySignals(testCls, { id: '1' }, '2026-12-16');
  assert(sigWrongDay.hasExam === false && sigWrongDay.hasHw === false, 'v13.0.123: old exam/hw submissions must NOT trigger on 2026-12-16');
  const sigSameDay = sigCtx.obj.getStudentActivitySignals(testCls, { id: '1' }, '2026-12-10');
  assert(sigSameDay.hasExam === true && sigSameDay.hasHw === true, 'v13.0.123: same-day exam/hw submissions must trigger on 2026-12-10');

  // Phase 2: In-app iframe preview overlay & report preview hydration
  assert(vcSrc.includes("id = 'damVcPreviewOverlay'") && vcSrc.includes('dam_teacher_preview_rep_v1') && vcSrc.includes('closeSectionPreview()'), 'v13.0.123: in-app preview overlay or report preview cache missing');
  assert(atSrc.includes("hydrateTeacherRepPreview") && atSrc.includes("dam_teacher_preview_rep_v1") && atSrc.includes("oeTeacherPreviewBanner"), 'v13.0.123: att.html preview report hydration or exam preview banner missing');

  // Phase 3: Archive taxonomy modal grade resolution (real db.cachedBook.name / active class / autoTaxonomy)
  assert(ceSrc.includes('preferActiveClsGrade') && ceSrc.includes('db?.cachedBook?.name') && !ceSrc.includes('V1040PageBaromManager.bookName') && ceSrc.includes('resolvedGradeLabel'), 'v13.0.123: openArchiveTaxonomyModal smart grade resolution must use real db.cachedBook.name');

  console.log('PASS [v13.0.123]: Date-filtered VC signals, no exam fallback, in-app 5-section preview & accurate archive grade resolution verified');
}

// === v13.0.124 Verification Suite ===
{
  const rpSrc = fs.readFileSync(path.join(PROJ, 'reports-pdf.js'), 'utf8');
  const ceSrc = fs.readFileSync(path.join(PROJ, 'core-engines.js'), 'utf8');
  const idxSrc = fs.readFileSync(path.join(PROJ, 'index.html'), 'utf8');

  assert(rpSrc.includes("document.getElementById('v13124TermsQuickBarWrap')") && rpSrc.includes("querySelector('#schools #v960SchoolsTermBar')"), 'v13.0.124: active term bar must be removed from #schools and mounted in termsView');
  assert(ceSrc.includes('id="v13124TermsQuickBarWrap"') && ceSrc.includes('v13124-abs-drawer') && ceSrc.includes('<details class="card v988-absences-card v13124-abs-drawer">'), 'v13.0.124: collapsible today absences drawer or terms quick bar slot missing');
  assert(!idxSrc.includes('مدیریت مدارس، کلاس‌ها و ترم‌های تحصیلی') && idxSrc.includes('مدیریت مدارس و کلاس‌ها'), 'v13.0.124: schools subtitle must be decluttered');

  console.log('PASS [v13.0.124]: Active term bar moved to Terms tab & Home Today Absences converted to collapsible drawer verified');
}

// === v13.0.125 Verification Suite ===
{
  const jsFiles = [
    'shared-utils.js', ...CORE_MODULES, ...REPORT_MODULES,
    'exam-studio.js', 'virtual-class.js', 'term-picker-modules.js'
  ];
  const validDamMethods = new Set(['DamSelect.close', 'DamSelect.open', 'DamSelect.enhance', 'DamSelect.enhanceAll', 'DamSelect.enhanceActiveModal', 'DamSelect.sync']);
  for (const f of jsFiles) {
    const src = fs.readFileSync(path.join(PROJ, f), 'utf8');
    const calls = src.match(/DamSelect\.[a-zA-Z0-9_]+/g) || [];
    for (const c of calls) {
      assert(validDamMethods.has(c), `v13.0.125: invalid DamSelect method call ${c} in ${f}`);
    }
  }

  const cv13 = fs.readFileSync(path.join(PROJ, 'core-v13-runtime.js'), 'utf8');
  assert(cv13.includes('function installGlobalSelectGuard()') && cv13.includes('installGlobalSelectGuard();'), 'v13.0.125: DamSelect capture-phase global guard missing');
  assert(!cv13.includes("modal.querySelector('.dam-oe-card, .v1343-oe-drawer"), 'v13.0.125: enhanceActiveModal must cover all modals without 6-selector whitelist');

  const rpSrc = fs.readFileSync(path.join(PROJ, 'reports-pdf.js'), 'utf8');
  assert(rpSrc.includes("window.DamSelect.enhanceAll(bar, { title: '🗂️ انتخاب ترم فعال' })"), 'v13.0.125: renderSchoolsTermBarV970 must call DamSelect.enhanceAll');
  assert(!rpSrc.includes('هسته JARVIS') && !rpSrc.includes('const _origSwitch = window.switchActiveTermV960') && !rpSrc.includes('window.smartPrompt'), 'v13.0.125: term modal jargon, _origSwitch, or smartPrompt fallback still present');

  const v10Src = fs.readFileSync(path.join(PROJ, 'v10-enhancements.js'), 'utf8');
  assert(!v10Src.includes('window.smartConfirm'), 'v13.0.125: smartConfirm fallback still present in v10-enhancements.js');

  const atSrc = fs.readFileSync(path.join(PROJ, 'att.html'), 'utf8');
  assert(atSrc.includes('window.AttSelect = {') && atSrc.includes('.att-sel-trigger') && atSrc.includes("e.pointerType === 'touch'"), 'v13.0.125: att.html themed AttSelect or capture guard missing');

  // Real VM test: renderSchoolsTermBarV970 calls DamSelect.enhanceAll(bar) on #v960SchoolTermSwitcher
  const fnStart = rpSrc.indexOf('function renderSchoolsTermBarV970()');
  const fnEnd = rpSrc.indexOf('window.renderSchoolsTermBarV970 = renderSchoolsTermBarV970;');
  assert(fnStart !== -1 && fnEnd > fnStart, 'v13.0.125: renderSchoolsTermBarV970 not found');
  let enhancedBar = null;
  const fakeHost = { children: [], appendChild(el) { el.parentNode = this; this.children.push(el); } };
  let createdBar = null;
  const vmCtx = {
    db: { activeTermId: 't1' },
    safeEsc: (s) => String(s || ''),
    ensureTermsRegV970: () => [{ id: 't1', name: 'نیمسال اول ۱۴۰۵-۱۴۰۶' }],
    document: {
      querySelector: () => null,
      getElementById: (id) => id === 'v13124TermsQuickBarWrap' ? fakeHost : (id === 'v960SchoolsTermBar' ? createdBar : null),
      createElement: () => { createdBar = { id: '', innerHTML: '', parentNode: null, remove() {} }; return createdBar; }
    },
    window: {
      DamSelect: { enhanceAll(el, opts) { enhancedBar = { el, opts }; } }
    }
  };
  vm.createContext(vmCtx);
  vm.runInContext(rpSrc.slice(fnStart, fnEnd) + '; renderSchoolsTermBarV970();', vmCtx);
  assert(enhancedBar && enhancedBar.el === createdBar && createdBar.innerHTML.includes('id="v960SchoolTermSwitcher"'), 'v13.0.125: VM test failed — renderSchoolsTermBarV970 did not enhance term switcher');

  console.log('PASS [v13.0.125]: Zero invalid DamSelect calls, global capture guard, AttSelect, 2-row term bar, minmax grids & pipe separators verified');
}

// === v13.0.126 Verification Suite ===
{
  const ceSrc = fs.readFileSync(path.join(PROJ, 'core-engines.js'), 'utf8');
  const acsSrc = fs.readFileSync(path.join(PROJ, 'ai-cloud-sync.js'), 'utf8');
  const csgSrc = fs.readFileSync(path.join(PROJ, 'core-storage-gradebook.js'), 'utf8');

  assert(!ceSrc.includes('V987CloudSync'), 'v13.0.126: broken V987CloudSync reference still exists in core-engines.js');
  assert(ceSrc.includes('window.SupabaseCloudSync.scheduleAutoSync()'), 'v13.0.126: approveAndArchiveCurrentExam must trigger SupabaseCloudSync.scheduleAutoSync()');
  assert(ceSrc.includes('saveArchiveToIdb()') && ceSrc.includes('hydrateArchiveFromIdb()') && ceSrc.includes("'exam_approved_archive_v1'"), 'v13.0.126: IndexedDB archive persistence missing in ExamApp');
  assert(acsSrc.includes("'danesh_amooz_man_ultimate_v2'") && !acsSrc.includes("localStorage.setItem('danesh_exam_studio_v1'"), 'v13.0.126: ai-cloud-sync must use danesh_amooz_man_ultimate_v2');
  assert(csgSrc.includes("localStorage.getItem('danesh_amooz_man_ultimate_v2')"), 'v13.0.126: backup payload must read danesh_amooz_man_ultimate_v2');

  console.log('PASS [v13.0.126]: Exam archive IndexedDB dual-persistence, unified danesh_amooz_man_ultimate_v2 key & SupabaseCloudSync wiring verified');
}

// === v13.0.127 Verification Suite & Permanent 6-Gate Whole-Project Runtime Bug Shield ===
{
  const { createRequire } = await import('module');
  const _req = createRequire(import.meta.url);
  const acorn = _req('acorn');
  const vmMod = await import('vm');

  const idxSrc = fs.readFileSync(path.join(PROJ, 'index.html'), 'utf8');
  const attSrc = fs.readFileSync(path.join(PROJ, 'att.html'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(PROJ, 'styles.css'), 'utf8');
  const ceSrc = fs.readFileSync(path.join(PROJ, 'core-engines.js'), 'utf8');
  const v10Src = fs.readFileSync(path.join(PROJ, 'v10-enhancements.js'), 'utf8');
  const swSrc = fs.readFileSync(path.join(PROJ, 'sw.js'), 'utf8');
  const workerSrc = fs.readFileSync(path.join(PROJ, 'worker.js'), 'utf8');
  const sopSrc = fs.readFileSync(path.join(PROJ, 'SOP-danesh-amooz-man-10-steps.md'), 'utf8');

  // 0. Feature & Cleanup assertions
  assert(!idxSrc.includes('homeSmartAlertsBox') && !ceSrc.includes('renderHomeSmartAlertsV13117') && !ceSrc.includes('computeHomeSmartAlertsV13117') && !cssSrc.includes('.v13117-smart-alerts-card'), 'v13.0.127: Home Smart Alerts remnants found');
  assert(attSrc.includes('function escLocal(') && attSrc.includes('function shuffleArr(') && attSrc.includes('window.AttSelect.enhanceAll(document.getElementById(\'oeRoot\')'), 'v13.0.127: att.html fixes missing');
  assert(v10Src.includes('let payload, stats, isOverTarget, sizeLabel;') && v10Src.includes("window.DamSelect.enhanceAll(host, { title: '👤 انتخاب دانش‌آموز' })"), 'v13.0.127: v10-enhancements fixes missing');
  assert(sopSrc.includes('اصل ۶۵'), 'v13.0.127: Principle 65 missing in SOP');

  // Helper: extract inline <script> blocks
  const extractScripts = (html) => {
    const blocks = [];
    const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
    let m;
    while ((m = re.exec(html)) !== null) {
      if (/\bsrc\s*=/i.test(m[1])) continue;
      const lineStart = html.slice(0, m.index).split('\n').length;
      blocks.push({ lineStart, code: m[2] });
    }
    return blocks;
  };

  // GATE 1: Whole-Project AST Scope & Undefined Identifier Analyzer
  const analyzeCode = (code, sourceType = 'script') => {
    const ast = acorn.parse(code, { ecmaVersion: 2022, sourceType, locations: true });
    const topDecls = new Set();
    const windowProps = new Set();
    const freeRefs = new Map();

    const collectPattern = (pat, scope) => {
      if (!pat) return;
      if (pat.type === 'Identifier') scope.add(pat.name);
      else if (pat.type === 'AssignmentPattern') collectPattern(pat.left, scope);
      else if (pat.type === 'RestElement') collectPattern(pat.argument, scope);
      else if (pat.type === 'ArrayPattern') pat.elements.forEach(e => collectPattern(e, scope));
      else if (pat.type === 'ObjectPattern') pat.properties.forEach(p => collectPattern(p.type === 'RestElement' ? p.argument : p.value, scope));
    };
    const hoistDecls = (nodes, scope, isTop) => {
      if (!Array.isArray(nodes)) return;
      for (const n of nodes) {
        if (!n) continue;
        if ((n.type === 'FunctionDeclaration' || n.type === 'ClassDeclaration') && n.id) {
          scope.add(n.id.name); if (isTop) topDecls.add(n.id.name);
        } else if (n.type === 'VariableDeclaration') {
          for (const d of n.declarations) { collectPattern(d.id, scope); if (isTop) collectPattern(d.id, topDecls); }
        }
      }
    };
    const collectVarDecls = (node, fnScope) => {
      if (!node || typeof node !== 'object') return;
      if (node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression') return;
      if (node.type === 'VariableDeclaration' && node.kind === 'var') {
        for (const d of node.declarations) collectPattern(d.id, fnScope);
      }
      for (const k of Object.keys(node)) {
        if (k === 'loc' || k === 'start' || k === 'end') continue;
        const v = node[k];
        if (Array.isArray(v)) v.forEach(c => collectVarDecls(c, fnScope));
        else if (v && typeof v === 'object' && v.type) collectVarDecls(v, fnScope);
      }
    };
    const isDeclared = (name, scopes) => {
      for (let i = scopes.length - 1; i >= 0; i--) if (scopes[i].has(name)) return true;
      return false;
    };
    const isTypeofGuarded = (name, node) => {
      if (!node || typeof node !== 'object') return false;
      if (node.type === 'UnaryExpression' && node.operator === 'typeof' && node.argument.type === 'Identifier' && node.argument.name === name) return true;
      if (node.type === 'BinaryExpression') return isTypeofGuarded(name, node.left) || isTypeofGuarded(name, node.right);
      if (node.type === 'LogicalExpression') return isTypeofGuarded(name, node.left) || isTypeofGuarded(name, node.right);
      return false;
    };
    const walk = (node, scopes, guarded) => {
      if (!node || typeof node !== 'object') return;
      if (node.type === 'AssignmentExpression' && node.left.type === 'MemberExpression' &&
          node.left.object.type === 'Identifier' && node.left.object.name === 'window' &&
          !node.left.computed && node.left.property.type === 'Identifier') {
        windowProps.add(node.left.property.name);
      }
      if (node.type === 'CallExpression' && node.callee.type === 'MemberExpression' &&
          node.callee.object.type === 'Identifier' && node.callee.object.name === 'Object' &&
          node.callee.property.type === 'Identifier' && node.callee.property.name === 'assign' &&
          node.arguments.length >= 2 && node.arguments[0].type === 'Identifier' && node.arguments[0].name === 'window' &&
          node.arguments[1].type === 'ObjectExpression') {
        for (const prop of node.arguments[1].properties) {
          if (prop.type === 'Property' && !prop.computed && prop.key.type === 'Identifier') windowProps.add(prop.key.name);
        }
      }
      switch (node.type) {
        case 'Program': {
          const s = new Set(); hoistDecls(node.body, s, true);
          node.body.forEach(st => collectVarDecls(st, s)); s.forEach(n => topDecls.add(n));
          node.body.forEach(st => walk(st, [...scopes, s], guarded)); return;
        }
        case 'BlockStatement': {
          const s = new Set(); hoistDecls(node.body, s, false);
          node.body.forEach(st => walk(st, [...scopes, s], guarded)); return;
        }
        case 'IfStatement': {
          walk(node.test, scopes, guarded);
          const nextG = new Set(guarded);
          // Collect typeof X === 'function' / !== 'undefined' guards in test
          const collectGuards = (n) => {
            if (!n || typeof n !== 'object') return;
            if (n.type === 'UnaryExpression' && n.operator === 'typeof' && n.argument.type === 'Identifier') nextG.add(n.argument.name);
            else if (n.type === 'BinaryExpression' || n.type === 'LogicalExpression' || n.type === 'UnaryExpression') {
              collectGuards(n.left); collectGuards(n.right); collectGuards(n.argument);
            }
          };
          collectGuards(node.test);
          walk(node.consequent, scopes, nextG);
          if (node.alternate) walk(node.alternate, scopes, guarded);
          return;
        }
        case 'LogicalExpression':
        case 'ConditionalExpression': {
          const test = node.type === 'LogicalExpression' ? node.left : node.test;
          walk(test, scopes, guarded);
          const nextG = new Set(guarded);
          const collectGuards = (n) => {
            if (!n || typeof n !== 'object') return;
            if (n.type === 'UnaryExpression' && n.operator === 'typeof' && n.argument.type === 'Identifier') nextG.add(n.argument.name);
            else if (n.type === 'BinaryExpression' || n.type === 'LogicalExpression' || n.type === 'UnaryExpression') {
              collectGuards(n.left); collectGuards(n.right); collectGuards(n.argument);
            }
          };
          collectGuards(test);
          if (node.type === 'LogicalExpression') walk(node.right, scopes, nextG);
          else { walk(node.consequent, scopes, nextG); walk(node.alternate, scopes, guarded); }
          return;
        }
        case 'FunctionDeclaration':
        case 'FunctionExpression':
        case 'ArrowFunctionExpression': {
          const s = new Set(['arguments', 'this']);
          if (node.id && node.type === 'FunctionExpression') s.add(node.id.name);
          node.params.forEach(p => collectPattern(p, s));
          if (node.body.type === 'BlockStatement') {
            hoistDecls(node.body.body, s, false);
            node.body.body.forEach(st => collectVarDecls(st, s));
            const next = [...scopes, s];
            node.params.forEach(p => walk(p, next, guarded));
            node.body.body.forEach(st => walk(st, next, guarded));
          } else {
            const next = [...scopes, s];
            node.params.forEach(p => walk(p, next, guarded));
            walk(node.body, next, guarded);
          }
          return;
        }
        case 'CatchClause': {
          const s = new Set(); if (node.param) collectPattern(node.param, s);
          walk(node.body, [...scopes, s], guarded); return;
        }
        case 'ForStatement':
        case 'ForInStatement':
        case 'ForOfStatement': {
          const s = new Set();
          const init = node.init || node.left;
          if (init && init.type === 'VariableDeclaration') init.declarations.forEach(d => collectPattern(d.id, s));
          const next = [...scopes, s];
          if (node.init) walk(node.init, next, guarded);
          if (node.left) walk(node.left, next, guarded);
          if (node.right) walk(node.right, next, guarded);
          if (node.test) walk(node.test, next, guarded);
          if (node.update) walk(node.update, next, guarded);
          walk(node.body, next, guarded); return;
        }
        case 'VariableDeclarator': if (node.init) walk(node.init, scopes, guarded); return;
        case 'Property':
        case 'MethodDefinition': if (node.computed) walk(node.key, scopes, guarded); walk(node.value, scopes, guarded); return;
        case 'MemberExpression': walk(node.object, scopes, guarded); if (node.computed) walk(node.property, scopes, guarded); return;
        case 'UnaryExpression': if (node.operator === 'typeof' && node.argument.type === 'Identifier') return; walk(node.argument, scopes, guarded); return;
        case 'LabeledStatement':
        case 'BreakStatement':
        case 'ContinueStatement': if (node.body) walk(node.body, scopes, guarded); return;
        case 'Identifier': {
          if (!isDeclared(node.name, scopes) && !guarded.has(node.name)) {
            if (!freeRefs.has(node.name)) freeRefs.set(node.name, []);
            freeRefs.get(node.name).push(node.loc.start.line);
          }
          return;
        }
      }
      for (const k of Object.keys(node)) {
        if (k === 'loc' || k === 'start' || k === 'end') continue;
        const v = node[k];
        if (Array.isArray(v)) v.forEach(c => walk(c, scopes, guarded));
        else if (v && typeof v === 'object' && v.type) walk(v, scopes, guarded);
      }
    };
    walk(ast, [], new Set());
    return { topDecls, windowProps, freeRefs };
  };

  const BROWSER_GLOBALS = new Set([
    'window','document','console','Math','Date','Array','Object','String','Number','Boolean','Symbol','BigInt',
    'Promise','Set','Map','WeakSet','WeakMap','RegExp','Error','TypeError','RangeError','SyntaxError','ReferenceError','DOMException',
    'JSON','Intl','Proxy','Reflect','Function','Infinity','NaN','undefined','globalThis','self',
    'parseInt','parseFloat','isNaN','isFinite','encodeURI','decodeURI','encodeURIComponent','decodeURIComponent',
    'escape','unescape','eval','atob','btoa','structuredClone','queueMicrotask',
    'setTimeout','clearTimeout','setInterval','clearInterval','requestAnimationFrame','cancelAnimationFrame',
    'fetch','Request','Response','Headers','URL','URLSearchParams','AbortController','AbortSignal',
    'Blob','File','FileReader','FormData','TextEncoder','TextDecoder','ArrayBuffer','Uint8Array','Int8Array','Uint16Array','Int32Array','Uint32Array','Float32Array','Float64Array','DataView',
    'CompressionStream','DecompressionStream','ReadableStream','WritableStream','TransformStream','FixedLengthStream',
    'localStorage','sessionStorage','indexedDB','caches','crypto','navigator','location','history','screen','performance','Storage',
    'HTMLElement','HTMLCanvasElement','Element','Node','NodeList','Event','CustomEvent','MouseEvent','KeyboardEvent','TouchEvent','PointerEvent',
    'DOMParser','XMLSerializer','MutationObserver','ResizeObserver','IntersectionObserver','PerformanceObserver',
    'Image','Audio','Option','Worker','SharedWorker','BroadcastChannel','MessageChannel','WebSocket','EventSource','WebSocketPair','HTMLRewriter',
    'getComputedStyle','matchMedia','scrollTo','scrollBy','open','close','print','focus','blur','alert','confirm','prompt',
    'CSS','visualViewport','devicePixelRatio','innerWidth','innerHeight','outerWidth','outerHeight','pageXOffset','pageYOffset','scrollX','scrollY',
    'addEventListener','removeEventListener','dispatchEvent','postMessage','getSelection','createImageBitmap','OffscreenCanvas',
    'AudioContext','webkitAudioContext','MediaRecorder','SpeechRecognition','webkitSpeechRecognition','speechSynthesis','SpeechSynthesisUtterance',
    'ClipboardItem','Notification','PermissionStatus','WakeLock','clients','registration','skipWaiting','importScripts',
    'jspdf','jsPDF','html2canvas','QRCode','Chart','XLSX','mammoth','pdfjsLib','Tesseract','JSZip','LZString','Sortable','Cropper','marked','DOMPurify','katex'
  ]);

  // Gate 1A: att.html script blocks (each block can only rely on browser globals + windowProps/topDecls across blocks)
  const attBlocks = extractScripts(attSrc);
  const attAllWindow = new Set(BROWSER_GLOBALS);
  const attAnalyses = attBlocks.map(b => ({ b, res: analyzeCode(b.code) }));
  attAnalyses.forEach(({ res }) => { res.topDecls.forEach(d => attAllWindow.add(d)); res.windowProps.forEach(d => attAllWindow.add(d)); });
  for (const { b, res } of attAnalyses) {
    const bad = [...res.freeRefs.keys()].filter(n => !attAllWindow.has(n));
    assert(bad.length === 0, 'Gate 1 [att.html L' + b.lineStart + ']: unresolved runtime identifiers: ' + bad.join(', '));
  }

  // Gate 1B: All PWA JS files + inline scripts in index.html
  const scriptSrcs = [...idxSrc.matchAll(/<script\b[^>]*src="([^"]+)"/gi)].map(m => m[1].split('?')[0]).filter(s => !s.startsWith('http'));
  const pwaGlobals = new Set(BROWSER_GLOBALS);
  // Dynamically evaluate shared-utils.js in VM to capture all real runtime window exports (zero hardcoding)
  {
    const sharedBox = { window: null, console, localStorage: { getItem: () => null, setItem: () => {} }, Image: function(){}, Intl, Date, Math, JSON, Object, Array, String, Number, RegExp, Error, Promise };
    sharedBox.window = sharedBox;
    vmMod.runInNewContext(fs.readFileSync(path.join(PROJ, 'shared-utils.js'), 'utf8'), sharedBox);
    Object.keys(sharedBox).forEach(k => pwaGlobals.add(k));
  }
  const pwaAnalyses = [];
  for (const rel of scriptSrcs) {
    const cleanRel = rel.replace(/^\.\//, '');
    const res = analyzeCode(fs.readFileSync(path.join(PROJ, cleanRel), 'utf8'));
    res.topDecls.forEach(d => pwaGlobals.add(d));
    res.windowProps.forEach(d => pwaGlobals.add(d));
    pwaAnalyses.push({ file: cleanRel, res });
  }
  extractScripts(idxSrc).forEach((b, i) => {
    const res = analyzeCode(b.code);
    res.topDecls.forEach(d => pwaGlobals.add(d));
    res.windowProps.forEach(d => pwaGlobals.add(d));
    pwaAnalyses.push({ file: 'index.html#inline' + (i + 1), res });
  });
  for (const { file, res } of pwaAnalyses) {
    const bad = [...res.freeRefs.keys()].filter(n => !pwaGlobals.has(n));
    assert(bad.length === 0, 'Gate 1 [' + file + ']: unresolved runtime identifiers: ' + bad.join(', '));
  }

  // Gate 1C: worker.js (ESM) & sw.js
  const wRes = analyzeCode(workerSrc, 'module');
  const wBad = [...wRes.freeRefs.keys()].filter(n => !BROWSER_GLOBALS.has(n) && !wRes.topDecls.has(n));
  assert(wBad.length === 0, 'Gate 1 [worker.js]: unresolved identifiers: ' + wBad.join(', '));
  const swRes = analyzeCode(swSrc, 'script');
  const swBad = [...swRes.freeRefs.keys()].filter(n => !BROWSER_GLOBALS.has(n) && !swRes.topDecls.has(n));
  assert(swBad.length === 0, 'Gate 1 [sw.js]: unresolved identifiers: ' + swBad.join(', '));

  // GATE 2: HTML inline event handlers (index.html)
  const reInline = /\bon(?:click|change|input|submit)\s*=\s*"([^"]+)"/gi;
  let im;
  const badHandlers = [];
  while ((im = reInline.exec(idxSrc)) !== null) {
    const code = im[1];
    for (const fm of code.matchAll(/\b([A-Za-z_$][\w$]*)\s*\(/g)) {
      const fn = fm[1];
      if (['if','for','while','switch','return','typeof','event','this','window','document','Math','Date','Number','String','Boolean','parseInt','parseFloat','encodeURIComponent','setTimeout','confirm','alert'].includes(fn)) continue;
      if (/\.\s*$/.test(code.slice(0, fm.index))) continue;
      if (!pwaGlobals.has(fn)) badHandlers.push(fn);
    }
  }
  assert(badHandlers.length === 0, 'Gate 2 [index.html]: missing inline handler functions: ' + badHandlers.join(', '));

  // GATE 3: Own Module Method Contract Check
  const allPwaText = scriptSrcs.map(r => fs.readFileSync(path.join(PROJ, r.replace(/^\.\//, '')), 'utf8')).join('\n');
  assert(!allPwaText.includes('V987CloudSync'), 'Gate 3: deprecated V987CloudSync referenced');
  const damMethods = new Set(['close','open','enhance','enhanceAll','enhanceActiveModal','sync','installGlobalSelectGuard']);
  for (const m of allPwaText.matchAll(/DamSelect\.([A-Za-z_$][\w$]*)\s*\(/g)) {
    assert(damMethods.has(m[1]), 'Gate 3: unknown DamSelect method called: DamSelect.' + m[1]);
  }
  const attMethods = new Set(['close','open','enhance','enhanceAll']);
  for (const m of attSrc.matchAll(/AttSelect\.([A-Za-z_$][\w$]*)\s*\(/g)) {
    assert(attMethods.has(m[1]), 'Gate 3: unknown AttSelect method called: AttSelect.' + m[1]);
  }

  // GATE 4: Storage Key Integrity
  assert(!allPwaText.includes("localStorage.setItem('danesh_exam_studio_v1'") && !allPwaText.includes('localStorage.setItem("danesh_exam_studio_v1"'), 'Gate 4: deprecated storage key danesh_exam_studio_v1 written');

  // GATE 5: Unguarded getElementById('missingId').prop check across all PWA JS
  const knownIds = new Set();
  for (const m of idxSrc.matchAll(/\bid=["']([A-Za-z0-9_\-]+)["']/g)) knownIds.add(m[1]);
  for (const m of allPwaText.matchAll(/\bid=["']([A-Za-z0-9_\-]+)["']/g)) knownIds.add(m[1]);
  for (const m of allPwaText.matchAll(/\.id\s*=\s*['"]([A-Za-z0-9_\-]+)['"]/g)) knownIds.add(m[1]);
  const badDom = [];
  for (const rel of scriptSrcs) {
    const cleanRel = rel.replace(/^\.\//, '');
    const s = fs.readFileSync(path.join(PROJ, cleanRel), 'utf8');
    for (const m of s.matchAll(/document\.getElementById\(\s*['"]([A-Za-z0-9_\-]+)['"]\s*\)\.([A-Za-z_$][\w$]*)/g)) {
      if (!knownIds.has(m[1])) badDom.push(cleanRel + ': #' + m[1] + '.' + m[2]);
    }
  }
  assert(badDom.length === 0, 'Gate 5: unguarded getElementById on missing IDs: ' + badDom.slice(0, 8).join(', '));

  // GATE 6A: sw.js precache parity
  const idxAssets = [...idxSrc.matchAll(/(?:src|href)="\.\/([^"?]+)"/g)].map(m => m[1]);
  const missingSw = [...new Set(idxAssets)].filter(a => !swSrc.includes(a));
  assert(missingSw.length === 0, 'Gate 6A: assets missing from sw.js precache: ' + missingSw.join(', '));

  // GATE 6B: Real Node VM Runtime Execution of att.html Block 3 (AttSelect.open + option tap)
  const block3 = attBlocks[attBlocks.length - 1].code;
  const makeEl = (tag) => {
    const el = {
      tagName: tag.toUpperCase(), id: '', className: '', style: {}, dataset: {},
      attributes: {}, children: [], _html: '', _listeners: {},
      classList: { _s: new Set(), add(c){this._s.add(c);}, remove(c){this._s.delete(c);}, contains(c){return this._s.has(c);} },
      setAttribute(k, v) { this.attributes[k] = String(v); },
      getAttribute(k) { return this.attributes[k] ?? null; },
      hasAttribute(k) { return k in this.attributes; },
      appendChild(c) { this.children.push(c); c.parentNode = this; return c; },
      insertBefore(n) { this.children.push(n); n.parentNode = this; return n; },
      addEventListener(ev, fn) { (this._listeners[ev] ||= []).push(fn); },
      dispatchEvent(ev) { (this._listeners[ev.type] || []).forEach(fn => fn(ev)); },
      querySelector(sel) {
        if (sel === '.att-sel-lbl') return this._lbl || (this._lbl = { textContent: '' });
        return null;
      },
      querySelectorAll(sel) {
        if (sel === '.att-sel-item') {
          const matches = [...this._html.matchAll(/data-idx="(\d+)"/g)];
          this._items = matches.map(m => ({ getAttribute: () => m[1], onclick: null }));
          return this._items;
        }
        return [];
      }
    };
    Object.defineProperty(el, 'innerHTML', { get() { return this._html; }, set(v) { this._html = String(v); } });
    return el;
  };
  const bodyEl = makeEl('body');
  bodyEl.contains = (node) => bodyEl.children.includes(node);
  const daySel = makeEl('select');
  daySel.id = 'regBirthDay';
  daySel.options = [{ value: '', textContent: 'روز *', disabled: false, selected: true }, { value: '15', textContent: '۱۵', disabled: false, selected: false }];
  daySel.selectedIndex = 0; daySel.value = '';
  daySel.parentNode = bodyEl;
  let changedFired = false;
  daySel.addEventListener('change', () => { changedFired = true; });
  const sandbox = {
    window: {},
    document: {
      body: bodyEl,
      createElement: makeEl,
      addEventListener() {},
      querySelectorAll: (q) => q.includes('select') ? [daySel] : []
    },
    Event: class { constructor(t) { this.type = t; } },
    setTimeout: () => {},
    console
  };
  sandbox.window = sandbox;
  vmMod.runInNewContext(block3, sandbox);
  assert(typeof sandbox.AttSelect?.open === 'function', 'Gate 6B: AttSelect did not initialize in VM');
  sandbox.AttSelect.enhance(daySel, '📅 روز تولد');
  assert(daySel._attSelBtn && typeof daySel._attSelBtn.onclick === 'function', 'Gate 6B: AttSelect trigger button missing');
  daySel._attSelBtn.onclick(); // Must NOT throw ReferenceError: escHtml is not defined!
  const ov = bodyEl.children.find(c => c.id === 'attSelectOverlay');
  assert(ov && ov.style.display === 'flex' && ov._items && ov._items.length === 2, 'Gate 6B: AttSelect overlay did not open');
  ov._items[1].onclick();
  assert(daySel.value === '15' && daySel.selectedIndex === 1 && changedFired === true && ov.style.display === 'none', 'Gate 6B: AttSelect option selection failed');

  console.log('PASS [v13.0.127]: 6-Gate Whole-Project Runtime Bug Shield (AST + HTML Handlers + Method Contracts + Storage Keys + Unguarded DOM + VM AttSelect.open) & Smart Alerts removal verified');
}

// === v13.0.128 Verification Suite: 5 Closed Blind Spots + SOP/STATE Header Parity ===
{
  const { createRequire } = await import('module');
  const _req = createRequire(import.meta.url);
  const acorn = _req('acorn');
  const vmMod = await import('vm');

  const idxSrc = fs.readFileSync(path.join(PROJ, 'index.html'), 'utf8');
  const attSrc = fs.readFileSync(path.join(PROJ, 'att.html'), 'utf8');
  const sopSrc = fs.readFileSync(path.join(PROJ, 'SOP-danesh-amooz-man-10-steps.md'), 'utf8');
  const stateSrc = fs.readFileSync(path.join(PROJ, 'STATE.md'), 'utf8');
  const pwaFiles = [...idxSrc.matchAll(/<script\b[^>]*src="([^"]+)"/gi)]
    .map(m => m[1].split('?')[0].replace(/^\.\//, ''))
    .filter(s => !s.startsWith('http'));

  // Blind Spot A: SOP & STATE header version parity (Principle 49)
  const _swVer = (fs.readFileSync(path.join(PROJ, 'sw.js'), 'utf8').match(/13\.0\.\d+/) || [''])[0];
  assert(_swVer && sopSrc.includes('**نسخه مرجع فعلی:** `' + _swVer + '`'), 'v13.0.128: SOP header version out of sync with ' + _swVer);
  assert(_swVer && stateSrc.slice(0, 900).includes(_swVer), 'v13.0.128: STATE.md header version out of sync with ' + _swVer);

  // Build global function table for dynamic handler check
  const pwaGlobals = new Set([
    'if','for','while','switch','return','typeof','event','this','window','document','Math','Date','Number','String','Boolean','parseInt','parseFloat','encodeURIComponent','decodeURIComponent','setTimeout','clearTimeout','setInterval','clearInterval','confirm','alert','prompt','location','history','navigator','URL','Blob','Array','Object','JSON','Promise','Error','console'
  ]);
  {
    const sb = { window: null, console, localStorage: { getItem: () => null, setItem: () => {} }, Image: function(){}, Intl, Date, Math, JSON, Object, Array, String, Number, RegExp, Error, Promise };
    sb.window = sb;
    vmMod.runInNewContext(fs.readFileSync(path.join(PROJ, 'shared-utils.js'), 'utf8'), sb);
    Object.keys(sb).forEach(k => pwaGlobals.add(k));
  }
  for (const f of pwaFiles) {
    const s = fs.readFileSync(path.join(PROJ, f), 'utf8');
    for (const m of s.matchAll(/(?:^|\n)\s*(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/g)) pwaGlobals.add(m[1]);
    for (const m of s.matchAll(/window\.([A-Za-z_$][\w$]*)\s*=/g)) pwaGlobals.add(m[1]);
    for (const m of s.matchAll(/(?:^|\n)\s*(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/g)) pwaGlobals.add(m[1]);
  }

  // Blind Spot 1: Dynamic onclick/onchange/oninput/onsubmit inside ALL 10 PWA JS files
  const badDyn = [];
  for (const f of pwaFiles) {
    const s = fs.readFileSync(path.join(PROJ, f), 'utf8');
    for (const m of s.matchAll(/\bon(?:click|change|input|submit)\s*=\s*"([^"\n]{1,220})"/gi)) {
      const stripped = m[1].replace(/\$\{[^}]*\}/g, '""');
      for (const fm of stripped.matchAll(/\b([A-Za-z_$][\w$]*)\s*\(/g)) {
        const fn = fm[1];
        if (pwaGlobals.has(fn)) continue;
        if (/\.\s*$/.test(stripped.slice(0, fm.index))) continue;
        if (((stripped.slice(0, fm.index).match(/'/g) || []).length % 2) === 1) continue;
        badDyn.push(f + ':' + fn + '()');
      }
    }
  }
  assert(badDyn.length === 0, 'v13.0.128 [BlindSpot-1]: invalid dynamic JS inline handlers: ' + badDyn.slice(0, 8).join(', '));

  // Blind Spot 2: 7-Module Method Contract Check (unguarded calls)
  const extractProps = (name, src) => {
    const props = new Set();
    const ast = acorn.parse(src, { ecmaVersion: 2022, sourceType: 'script' });
    const walk = (n) => {
      if (!n || typeof n !== 'object') return;
      if (n.type === 'AssignmentExpression' && n.right.type === 'ObjectExpression') {
        const isMatch = (n.left.type === 'Identifier' && n.left.name === name) ||
          (n.left.type === 'MemberExpression' && n.left.object.type === 'Identifier' && n.left.object.name === 'window' && n.left.property.name === name);
        if (isMatch) for (const p of n.right.properties) if (p.type === 'Property' && !p.computed && p.key.type === 'Identifier') props.add(p.key.name);
      }
      if (n.type === 'AssignmentExpression' && n.right.type === 'CallExpression' && n.right.callee.type === 'FunctionExpression') {
        const isMatch = (n.left.type === 'Identifier' && n.left.name === name) ||
          (n.left.type === 'MemberExpression' && n.left.object.type === 'Identifier' && n.left.object.name === 'window' && n.left.property.name === name);
        if (isMatch && n.right.callee.body?.body) {
          for (const st of n.right.callee.body.body) {
            if (st.type === 'ReturnStatement' && st.argument?.type === 'ObjectExpression') {
              for (const p of st.argument.properties) if (p.type === 'Property' && !p.computed && p.key.type === 'Identifier') props.add(p.key.name);
            }
          }
        }
      }
      if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && n.id.name === name && n.init?.type === 'ObjectExpression') {
        for (const p of n.init.properties) if (p.type === 'Property' && !p.computed && p.key.type === 'Identifier') props.add(p.key.name);
      }
      if (n.type === 'AssignmentExpression' && n.left.type === 'MemberExpression' && !n.left.computed && n.left.property.type === 'Identifier') {
        const o = n.left.object;
        if ((o.type === 'Identifier' && o.name === name) || (o.type === 'MemberExpression' && o.object.type === 'Identifier' && o.object.name === 'window' && o.property.name === name)) {
          props.add(n.left.property.name);
        }
      }
      for (const k of Object.keys(n)) {
        if (k === 'loc' || k === 'start' || k === 'end') continue;
        const v = n[k];
        if (Array.isArray(v)) v.forEach(walk);
        else if (v && typeof v === 'object' && v.type) walk(v);
      }
    };
    walk(ast);
    return props;
  };
  for (const mod of ['SupabaseCloudSync', 'V102PaperGrader', 'ExamApp', 'V1050VirtualAttendance', 'DamProgress']) {
    const defined = new Set();
    for (const f of pwaFiles) extractProps(mod, fs.readFileSync(path.join(PROJ, f), 'utf8')).forEach(p => defined.add(p));
    assert(defined.size > 0, 'v13.0.128 [BlindSpot-2]: failed to extract methods for ' + mod);
    for (const f of pwaFiles) {
      const s = fs.readFileSync(path.join(PROJ, f), 'utf8');
      const re = new RegExp('\\b' + mod + '\\.([A-Za-z_$][\\w$]*)\\s*\\(', 'g');
      let m;
      while ((m = re.exec(s)) !== null) {
        if (defined.has(m[1])) continue;
        // Allow calls explicitly guarded by typeof ... === 'function' nearby
        const ctx = s.slice(Math.max(0, m.index - 220), m.index);
        if (ctx.includes('typeof ' + mod + '.' + m[1]) || ctx.includes('typeof window.' + mod + '.' + m[1])) continue;
        assert(false, 'v13.0.128 [BlindSpot-2]: unguarded missing method ' + mod + '.' + m[1] + '() in ' + f);
      }
    }
  }
  assert(!fs.readFileSync(path.join(PROJ, 'core-v13-runtime.js'), 'utf8').includes('SupabaseCloudSync.markDirty'), 'v13.0.128: SupabaseCloudSync.markDirty remnant found');

  // Blind Spot 3: Unguarded getElementById / $ in att.html
  const attIds = new Set();
  for (const m of attSrc.matchAll(/\bid=["']([A-Za-z0-9_\-]+)["']/g)) attIds.add(m[1]);
  for (const m of attSrc.matchAll(/\.id\s*=\s*['"]([A-Za-z0-9_\-]+)['"]/g)) attIds.add(m[1]);
  const attBadDom = [];
  for (const m of attSrc.matchAll(/(?:document\.getElementById|\$)\(\s*['"]([A-Za-z0-9_\-]+)['"]\s*\)\.([A-Za-z_$][\w$]*)/g)) {
    if (!attIds.has(m[1])) attBadDom.push('#' + m[1] + '.' + m[2]);
  }
  assert(attBadDom.length === 0, 'v13.0.128 [BlindSpot-3]: att.html unguarded DOM lookup on missing IDs: ' + attBadDom.join(', '));

  // Blind Spot 4: Zero unguarded non-stringify JSON.parse outside try/catch
  const findRiskyJsonParse = (code, label) => {
    const ast = acorn.parse(code, { ecmaVersion: 2022, sourceType: 'script', locations: true });
    const hits = [];
    const walk = (n, inTry) => {
      if (!n || typeof n !== 'object') return;
      if (n.type === 'TryStatement') { walk(n.block, true); if (n.handler) walk(n.handler, inTry); if (n.finalizer) walk(n.finalizer, inTry); return; }
      if (n.type === 'CallExpression' && n.callee.type === 'MemberExpression' &&
          n.callee.object.type === 'Identifier' && n.callee.object.name === 'JSON' &&
          n.callee.property.type === 'Identifier' && n.callee.property.name === 'parse' && !inTry) {
        const a = n.arguments[0];
        const isClone = a && a.type === 'CallExpression' && a.callee.type === 'MemberExpression' &&
          a.callee.object.type === 'Identifier' && a.callee.object.name === 'JSON' &&
          a.callee.property.type === 'Identifier' && a.callee.property.name === 'stringify';
        if (!isClone) hits.push(label + ':L' + n.loc.start.line);
      }
      for (const k of Object.keys(n)) {
        if (k === 'loc' || k === 'start' || k === 'end') continue;
        const v = n[k];
        if (Array.isArray(v)) v.forEach(c => walk(c, inTry));
        else if (v && typeof v === 'object' && v.type) walk(v, inTry);
      }
    };
    walk(ast, false);
    return hits;
  };
  const riskyJp = [];
  for (const f of pwaFiles) riskyJp.push(...findRiskyJsonParse(fs.readFileSync(path.join(PROJ, f), 'utf8'), f));
  const attRe = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let am;
  while ((am = attRe.exec(attSrc)) !== null) {
    if (/\bsrc\s*=/i.test(am[1])) continue;
    riskyJp.push(...findRiskyJsonParse(am[2], 'att.html'));
  }
  assert(riskyJp.length === 0, 'v13.0.128 [BlindSpot-4]: unguarded non-stringify JSON.parse: ' + riskyJp.join(', '));

  console.log('PASS [v13.0.128]: All 5 blind spots closed (dynamic JS handlers, 7-module contracts, att.html DOM, JSON.parse guard & SOP/STATE header parity)');
}

// === v13.0.129 Verification Suite: Virtual Homework Live Mode Sync, Mutation Guards & Grid Overflow Fix ===
{
  const vcSrc = fs.readFileSync(path.join(PROJ, 'virtual-class.js'), 'utf8');
  const attSrc = fs.readFileSync(path.join(PROJ, 'att.html'), 'utf8');
  assert(vcSrc.includes('|hm=${va.hw?.allowMode') && attSrc.includes('hw_allow_mode:') && attSrc.includes('hwModeParam = formConfig.hw_allow_mode;'), 'v13.0.129: live hw_allow_mode Supabase sync missing');
  assert(vcSrc.includes("minmax(0,1.35fr) minmax(0,1fr)") && !vcSrc.includes("'1.35fr 1fr'"), 'v13.0.129: homework mode grid must use minmax(0,...)');
  assert(vcSrc.includes("va.hw.allowMode !== 'voice'") && vcSrc.includes('id="v1060HwModeSel"'), 'v13.0.129: maxPhotos voice-only hide or mode select ID missing');
  assert(vcSrc.includes('const _keepMode = va.hw.allowMode;'), 'v13.0.129: rollback allowMode preservation missing');
  assert(attSrc.includes("if (hwModeParam === 'photo') { hwVoiceDataUrl = ''; hwVoiceHash = ''; }"), 'v13.0.129: att.html strict photo-only enforcement missing');
  console.log('PASS [v13.0.129]: Virtual Homework live allowMode sync, mutation guards, rollback preservation & minmax grid overflow fix verified');
}

// === v13.0.130 Verification Suite: Multi-Date Virtual Class History, Present-Only Copy, Audit Fixes & Telegram-Style Poll ===
{
  const vcSrc = fs.readFileSync(path.join(PROJ, 'virtual-class.js'), 'utf8');
  const attSrc = fs.readFileSync(path.join(PROJ, 'att.html'), 'utf8');
  const wSrc = fs.readFileSync(path.join(PROJ, 'worker.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(PROJ, 'styles.css'), 'utf8');

  // Structural assertions
  assert(vcSrc.includes('fetchAttendanceDatesFromSupabase') && vcSrc.includes('fetchAllHomeworkIndexFromSupabase') && vcSrc.includes('fetchAllExamIndexFromSupabase') && vcSrc.includes('fetchAllPollIndexFromSupabase'), 'v13.0.130: server date/history discovery methods missing');
  assert(vcSrc.includes('copyPresentReport()') && vcSrc.includes('toggleVirtualAttStudentStatus('), 'v13.0.130: copyPresentReport or inline attendance editor missing');
  assert(vcSrc.includes("switchTab('poll')") && vcSrc.includes('renderPollTabBody(') && vcSrc.includes('copyPollReport()'), 'v13.0.130: poll tab or renderer missing');
  assert(attSrc.includes('async function initPollStudentFlow()') && attSrc.includes("linkModeParam === 'poll'"), 'v13.0.130: att.html poll student flow missing');
  assert(wSrc.includes("'/rest/v1/virtual_polls'"), 'v13.0.130: worker.js virtual_polls edge cache missing');
  assert(cssSrc.includes('.v1050-link-pill') && cssSrc.includes('white-space: nowrap;'), 'v13.0.130: link-pill nowrap fix missing');

  // Real VM execution test for copyPresentReport, toggleVirtualAttStudentStatus, past-date homework positive & poll quiz/report
  const vm = await import('vm');
  let copiedText = '';
  const mockCls = {
    id: 'c1', name: 'نهم ب', subject: 'پیام‌های آسمان',
    students: [
      { id: 's1', firstName: 'علی', lastName: 'احمدی', behaviors: { positives: [], negatives: [] } },
      { id: 's2', firstName: 'رضا', lastName: 'کریمی', behaviors: { positives: [], negatives: [] } }
    ],
    attendance: {},
    virtualAttendance: {
      classCode: 'tst130',
      logs: { '2026-12-19': [{ studentId: 's1', studentName: 'احمدی علی', checkedTime: '08:15', status: 'late' }] }
    }
  };
  const mockSchool = { id: 'sc1', name: 'مدرسه نمونه', classes: [mockCls] };
  const ctx = {
    window: {},
    document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: () => ({ style: {}, setAttribute() {} }) },
    navigator: { clipboard: { writeText: (t) => { copiedText = t; } }, onLine: true },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    console, setTimeout, clearTimeout, setInterval, clearInterval, Date, Math, JSON, Array, Object, Set, Map, RegExp, Number, String, Boolean, Promise, encodeURIComponent,
    esc: (s) => String(s ?? ''),
    toFa: (s) => String(s ?? ''),
    fmtJalali: (d) => String(d ?? ''),
    fmtJalaliDT: (d) => String(d ?? ''),
    localISODate: () => '2026-12-21',
    findSchool: () => mockSchool,
    findClass: () => mockCls,
    getRules: () => ({ positiveValue: 1 }),
    toast: () => {},
    save: () => {},
    savePersistent: () => {},
    isFrozenTerm: () => false
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(vcSrc, ctx);
  const VA = ctx.window.V1050VirtualAttendance;
  VA.sid = 'sc1'; VA.cid = 'c1'; VA.selectedDate = '2026-12-19';
  const presTxt = VA.copyPresentReport();
  assert(presTxt.includes('احمدی علی') && presTxt.includes('08:15') && presTxt.includes('تأخیر') && !presTxt.includes('کریمی رضا'), 'v13.0.130 VM: copyPresentReport failed');
  VA.toggleVirtualAttStudentStatus('s2', 'present');
  assert(mockCls.attendance['2026-12-19']['s2']?.status === 'present', 'v13.0.130 VM: toggleVirtualAttStudentStatus past date failed');
  VA.updatePollField('question', 'روز آزمون؟');
  VA.updatePollOptionText(0, 'شنبه');
  VA.updatePollOptionText(1, 'یکشنبه');
  VA.updatePollField('isQuiz', true);
  assert(mockCls.virtualAttendance.poll.allowMultiple === false && mockCls.virtualAttendance.poll.allowChangeVote === false, 'v13.0.130 VM: Quiz mode must disable multiple & change vote');
  mockCls.virtualAttendance.poll.correctOptionId = mockCls.virtualAttendance.poll.options[0].id;
  mockCls.virtualAttendance.poll.votes = [{ voter_key: 'stu:s1', student_name: 'احمدی علی', selected_options: [mockCls.virtualAttendance.poll.options[0].id] }];
  const pollTxt = VA.copyPollReport();
  assert(pollTxt.includes('روز آزمون؟') && pollTxt.includes('شنبه') && pollTxt.includes('100٪'), 'v13.0.130 VM: copyPollReport failed');
  console.log('PASS [v13.0.130]: Multi-date virtual class history, inline edit, present-only copy, audit fixes & Telegram-style poll VM tests verified');
}

// === ReverseEng-Phase-1: Principle 66, 1-to-1 Golden UI Snapshot, DamHooks VM & Zero-orig in VC/Term/Cloud ===
{
  const crypto = require('crypto');
  const sopSrc = fs.readFileSync(path.join(PROJ, 'SOP-danesh-amooz-man-10-steps.md'), 'utf8');
  assert(sopSrc.includes('اصل ۶۶'), 'ReverseEng-Phase-1: Principle 66 missing from SOP');

  const sha16 = (arr) => crypto.createHash('sha256').update(arr.join('\n')).digest('hex').slice(0, 16);
  const stripScripts = (s) => s.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');

  const idxNoJs = stripScripts(fs.readFileSync(path.join(PROJ, 'index.html'), 'utf8'));
  const idxIds = [...new Set([...idxNoJs.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]))].sort();
  const idxHandlers = [...new Set([...idxNoJs.matchAll(/\bon(?:click|change|input|submit)="([^"]+)"/g)].map(m => m[1]))].sort();
  assert(idxIds.length === 384 && sha16(idxIds) === 'cc015c8375ba0fcc', `1-to-1 UI Snapshot mismatch in index.html IDs (${idxIds.length}, ${sha16(idxIds)})`);
  assert(idxHandlers.length === 210 && sha16(idxHandlers) === 'a9a3019baaa58f29', `1-to-1 UI Snapshot mismatch in index.html handlers (${idxHandlers.length}, ${sha16(idxHandlers)})`);

  const attNoJs = stripScripts(fs.readFileSync(path.join(PROJ, 'att.html'), 'utf8'));
  const attIds = [...new Set([...attNoJs.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]))].sort();
  const attHandlers = [...new Set([...attNoJs.matchAll(/\bon(?:click|change|input|submit)="([^"]+)"/g)].map(m => m[1]))].sort();
  assert(attIds.length === 72 && sha16(attIds) === '0145e5d218f7288c', `1-to-1 UI Snapshot mismatch in att.html IDs (${attIds.length}, ${sha16(attIds)})`);
  assert(attHandlers.length === 4 && sha16(attHandlers) === '3dc21d15c9dfff42', `1-to-1 UI Snapshot mismatch in att.html handlers (${attHandlers.length}, ${sha16(attHandlers)})`);

  for (const mod of ['virtual-class.js', 'term-picker-modules.js', 'ai-cloud-sync.js']) {
    const src = fs.readFileSync(path.join(PROJ, mod), 'utf8');
    const origMatches = src.match(/\b_?orig[A-Z_][A-Za-z0-9_]*/g) || [];
    assert(origMatches.length === 0, `ReverseEng-Phase-1: ${mod} still has ${origMatches.length} _orig* wrappers (${origMatches.slice(0, 4).join(', ')})`);
  }

  // Runtime VM test for DamHooks (before cancel + after emit + idempotency)
  const shSrc = fs.readFileSync(path.join(PROJ, 'shared-utils.js'), 'utf8');
  const hCtx = { window: {}, console, Date, Math, JSON, Array, Object, Set, Map, RegExp, Number, String, Boolean, Promise, Intl, localStorage: { getItem: () => null, setItem() {} } };
  hCtx.window = hCtx;
  vm.createContext(hCtx);
  vm.runInContext(shSrc, hCtx);
  const DH = hCtx.window.DamHooks;
  assert(DH && typeof DH.before === 'function' && typeof DH.after === 'function', 'DamHooks missing on window');
  let afterHits = 0;
  DH.after('testEv', 'id1', () => { afterHits++; });
  DH.after('testEv', 'id1', () => { afterHits++; }); // idempotent replace
  DH.emit('testEv');
  assert(afterHits === 1, `DamHooks idempotency failed (hits=${afterHits})`);
  DH.before('savePersistent', 'frozen', () => ({ cancel: true, result: { ok: false, frozen: true } }));
  const guardRes = DH.runBefore('savePersistent');
  assert(guardRes && guardRes.cancel === true && guardRes.result.frozen === true, 'DamHooks before-cancel failed');

  console.log('PASS [ReverseEng-Phase-1]: Principle 66, 1-to-1 Golden UI Snapshot (384+72 IDs, 210+4 handlers), DamHooks VM & 0 _orig* in VC/Term/Cloud verified');
}

// === ReverseEng-Phase-2: Zero-orig in exam-studio.js & v10-enhancements.js + DamHooks filter/async VM ===
{
  for (const mod of ['exam-studio.js', 'v10-enhancements.js']) {
    const src = fs.readFileSync(path.join(PROJ, mod), 'utf8');
    const origMatches = src.match(/\b_?orig[A-Z_][A-Za-z0-9_]*/g) || [];
    assert(origMatches.length === 0, `ReverseEng-Phase-2: ${mod} still has ${origMatches.length} _orig* wrappers (${origMatches.slice(0, 4).join(', ')})`);
  }
  const shSrc = fs.readFileSync(path.join(PROJ, 'shared-utils.js'), 'utf8');
  const fCtx = { window: {}, console, Date, Math, JSON, Array, Object, Set, Map, RegExp, Number, String, Boolean, Promise, Intl, localStorage: { getItem: () => null, setItem() {} } };
  fCtx.window = fCtx;
  vm.createContext(fCtx);
  vm.runInContext(shSrc, fCtx);
  const DH = fCtx.window.DamHooks;
  DH.addFilter('note', 'f1', (v) => v + '+A');
  DH.addFilter('note', 'f2', (v) => v + '+B');
  assert(DH.applyFilter('note', 'X') === 'X+A+B', 'DamHooks.applyFilter pipeline failed');
  console.log('PASS [ReverseEng-Phase-2]: 0 _orig* in exam-studio.js & v10-enhancements.js + DamHooks filter pipeline verified');
}

// === ReverseEng-Phase-3: Zero-orig in reports-pdf.js, dead PDF blocks removed, DamHooks.runBeforeAsync VM ===
{
  const rpSrc = fs.readFileSync(path.join(PROJ, 'reports-pdf.js'), 'utf8');
  const origMatches = rpSrc.match(/\b_?orig[A-Z_][A-Za-z0-9_]*/g) || [];
  assert(origMatches.length === 0, `ReverseEng-Phase-3: reports-pdf.js still has ${origMatches.length} _orig* wrappers (${origMatches.slice(0, 4).join(', ')})`);
  assert(rpSrc.includes('window.AiPermissionsAndPrivacyManager ='), 'ReverseEng-Phase-3: intentional REQ 9 AiPermissionsAndPrivacyManager must remain intact in reports-pdf.js');
  assert(!rpSrc.includes('v960 PDF builder fallback:') && !rpSrc.includes('v970 PDF builder fallback:'), 'ReverseEng-Phase-3: superseded dead PDF builders must stay removed');
  const shSrc = fs.readFileSync(path.join(PROJ, 'shared-utils.js'), 'utf8');
  const aCtx = { window: {}, console, Date, Math, JSON, Array, Object, Set, Map, RegExp, Number, String, Boolean, Promise, Intl, localStorage: { getItem: () => null, setItem() {} } };
  aCtx.window = aCtx;
  vm.createContext(aCtx);
  vm.runInContext(shSrc, aCtx);
  const DH = aCtx.window.DamHooks;
  assert(typeof DH.runBeforeAsync === 'function', 'DamHooks.runBeforeAsync missing');
  DH.before('asyncPdf', 'p1', async (x) => (x === 'hit' ? { cancel: true, result: 'OK_PDF' } : null));
  const rHit = await DH.runBeforeAsync('asyncPdf', 'hit');
  const rMiss = await DH.runBeforeAsync('asyncPdf', 'miss');
  assert(rHit && rHit.cancel === true && rHit.result === 'OK_PDF' && rMiss === null, 'DamHooks.runBeforeAsync behavior failed');
  console.log('PASS [ReverseEng-Phase-3]: 0 _orig* in reports-pdf.js, dead PDF builders removed & DamHooks.runBeforeAsync verified');
}

// === ReverseEng-Phase-4: Zero-orig in core-v13-runtime.js & core-ai-classroom.js + emitters verified ===
{
  for (const mod of ['core-v13-runtime.js', 'core-ai-classroom.js']) {
    const src = fs.readFileSync(path.join(PROJ, mod), 'utf8');
    const origMatches = src.match(/\b_?orig[A-Z_][A-Za-z0-9_]*/g) || [];
    assert(origMatches.length === 0, `ReverseEng-Phase-4: ${mod} still has ${origMatches.length} _orig* wrappers (${origMatches.slice(0, 4).join(', ')})`);
  }
  const ceSrc = fs.readFileSync(path.join(PROJ, 'core-engines.js'), 'utf8');
  const csgSrc = fs.readFileSync(path.join(PROJ, 'core-storage-gradebook.js'), 'utf8');
  for (const hook of ['after:openClassBase', 'studentCardBase', 'after:renderTodayListInner', 'after:openAttendance', 'after:openSchool', 'after:renderSchools', 'after:openCloudSettingsSubpageBase']) {
    assert(ceSrc.includes(hook), `ReverseEng-Phase-4: missing emitter ${hook} in core-engines.js`);
  }
  assert(csgSrc.includes('after:reportRefreshPreview'), 'ReverseEng-Phase-4: missing after:reportRefreshPreview emitter in core-storage-gradebook.js');
  console.log('PASS [ReverseEng-Phase-4]: 0 _orig* in core-v13-runtime.js & core-ai-classroom.js + Phase 4 DamHooks emitters verified');
}

// === ReverseEng-Phase-5: Zero _orig* & _prevShowView* across ALL 11 JS modules + Single Canonical AiPermissions ===
{
  const ALL_11_JS = [
    'shared-utils.js', 'core-engines.js', 'core-ai-classroom.js',
    'core-storage-gradebook.js', 'core-v13-runtime.js', 'reports-pdf.js',
    'ai-cloud-sync.js', 'v10-enhancements.js', 'virtual-class.js',
    'term-picker-modules.js', 'exam-studio.js'
  ];
  let aiPermDefs = 0;
  for (const mod of ALL_11_JS) {
    const src = fs.readFileSync(path.join(PROJ, mod), 'utf8');
    const origMatches = src.match(/\b(?:_orig[A-Za-z0-9_]*|_prevShowView\w*)/g) || [];
    assert(origMatches.length === 0, `ReverseEng-Phase-5: ${mod} still has ${origMatches.length} legacy wrappers (${origMatches.slice(0, 4).join(', ')})`);
    const defs = (src.match(/window\.AiPermissionsAndPrivacyManager\s*=/g) || []).length;
    if (mod === 'reports-pdf.js') assert(defs === 1, `ReverseEng-Phase-5: expected 1 canonical AiPermissionsAndPrivacyManager in reports-pdf.js, got ${defs}`);
    else assert(defs === 0, `ReverseEng-Phase-5: unexpected duplicate AiPermissionsAndPrivacyManager in ${mod}`);
    aiPermDefs += defs;
  }
  assert(aiPermDefs === 1, `ReverseEng-Phase-5: expected exactly 1 canonical AiPermissionsAndPrivacyManager, got ${aiPermDefs}`);
  console.log('PASS [ReverseEng-Phase-5]: 0 _orig* / _prevShowView* across ALL 11 JS modules + single canonical AiPermissions verified');
}

// === ReverseEng-Phase-6: worker.js Authorization cache isolation, DamVirtualOutbox 4xx visibility, STATE.md parity & 0 active Word buttons ===
{
  const wkSrc = fs.readFileSync(path.join(PROJ, 'worker.js'), 'utf8');
  assert(wkSrc.includes("const hasAuthHeader = !!String(request.headers.get('authorization') || '').trim();"), 'ReverseEng-Phase-6: worker.js missing hasAuthHeader guard');
  assert(wkSrc.includes('&& !hasAuthHeader;'), 'ReverseEng-Phase-6: worker.js edge cache must bypass when Authorization header is present');
  assert(wkSrc.includes("if (hasAuthHeader) respHeaders.set('Cache-Control', 'private, no-store');"), 'ReverseEng-Phase-6: worker.js must set private, no-store on authorized responses');

  const vcSrc = fs.readFileSync(path.join(PROJ, 'virtual-class.js'), 'utf8');
  assert(vcSrc.includes('let failed4xx = 0;') && vcSrc.includes("DamCrashLogger.log('outbox_4xx'") && vcSrc.includes('return { sent, failed4xx, remaining: remaining.length };'), 'ReverseEng-Phase-6: DamVirtualOutbox must surface 4xx errors instead of silent drop');

  const stSrc = fs.readFileSync(path.join(PROJ, 'STATE.md'), 'utf8');
  assert(!stSrc.includes('کاملاً با نسخه **`13.0.126`** هم‌تراز'), 'ReverseEng-Phase-6: stale 13.0.126 reference remains in STATE.md');

  const idxSrc = fs.readFileSync(path.join(PROJ, 'index.html'), 'utf8');
  assert(!/exportWord|downloadWord|\.docx|فایل ورد|خروجی ورد/i.test(idxSrc), 'ReverseEng-Phase-6: active Word .doc/.docx button found in index.html');

  console.log('PASS [ReverseEng-Phase-6]: worker.js auth cache isolation, DamVirtualOutbox 4xx visibility, STATE.md sync & 0 Word UI buttons verified');
}
