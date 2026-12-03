// Danesh-Amooz-Man Full-Lesson Smart Iranian Textbook AI Proxy Worker (v10.2.0)
// Pipeline:
//   0. mode === 'ocr_pages': Parallel Cloudflare Workers AI Vision OCR for up to 3 preceding lesson pages
//      in a single call (~4-6s wall-clock), preserving Gemini free-tier quota for final solving.
//   1. Primary Solve: Gemini Pool (Native Vision + Full Lesson Context, VPN-free)
//   2. Fallback Solve for Images:
//      - Stage 2A (Fast OCR-only): Cloudflare Vision (@cf/meta/llama-3.2-11b-vision-instruct, max_tokens: 500)
//        ONLY transcribes exact Persian titles, boxes & numbered questions of the current page.
//      - Stage 2B (Deep 70B Textbook Solver): Groq (qwen3.8-27b / llama-3.3-70b) or Cloudflare 70B
//        (@cf/meta/llama-3.3-70b-instruct-fp8-fast, 100% VPN-free) solves strictly from the provided
//        full lesson text of this textbook and outputs clean structured JSON.

const GEMINI_QUALITY_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-2.5-flash-lite'];
let cachedG = 'gemini-2.5-flash';
let cachedQT = 'llama-3.3-70b-versatile';
let cfVisionAgreed = false;
let groqRegionBlockedUntil = 0;
const keyCooldowns = {};
let geminiRrCursor = 0;
const ipRateBuckets = new Map();
const MAX_REQ_PER_MIN = 60;
const MAX_PROMPT_CHARS = 60000;
const MAX_IMAGE_B64_CHARS = 6 * 1024 * 1024;
const ALLOWED_ORIGINS = new Set([
  'https://rezashahabinajad.github.io',
  'http://localhost:3000',
  'http://localhost:5173',
  'http://localhost:8080',
  'http://127.0.0.1:8080'
]);

function checkRateLimit(request) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const now = Date.now();
  let bucket = ipRateBuckets.get(ip);
  if (!bucket || now - bucket.windowStart >= 60000) {
    bucket = { windowStart: now, count: 1 };
    ipRateBuckets.set(ip, bucket);
    if (ipRateBuckets.size > 1000) {
      for (const [k, v] of ipRateBuckets) {
        if (now - v.windowStart >= 60000) ipRateBuckets.delete(k);
      }
    }
    return { allowed: true, retryAfter: 0 };
  }
  bucket.count += 1;
  if (bucket.count > MAX_REQ_PER_MIN) {
    const retryAfter = Math.max(1, Math.ceil((60000 - (now - bucket.windowStart)) / 1000));
    return { allowed: false, retryAfter };
  }
  return { allowed: true, retryAfter: 0 };
}

function isAuthorizedRequest(request, env) {
  const origin = request.headers.get('Origin') || '';
  const referer = request.headers.get('Referer') || '';
  const sharedToken = String(env?.PROXY_SHARED_TOKEN || '').trim();
  if (sharedToken) {
    const auth = request.headers.get('Authorization') || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    if (token === sharedToken) return true;
  }
  if (origin && ALLOWED_ORIGINS.has(origin)) return true;
  if (!origin && referer) {
    try {
      const refOrigin = new URL(referer).origin;
      if (ALLOWED_ORIGINS.has(refOrigin)) return true;
    } catch (_) {}
  }
  if (String(env?.ALLOW_DIRECT_API || '').toLowerCase() === 'true') return true;
  return false;
}

const CF_VISION_MODEL = '@cf/meta/llama-3.2-11b-vision-instruct';
const CF_TEXT_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const CF_TEXT_LITE = '@cf/meta/llama-3.1-8b-instruct';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': 'https://rezashahabinajad.github.io',
  'Vary': 'Origin',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-AI-No-Training, X-Client-App, X-Forwarded-AI-Key'
};

function jsonResp(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=utf-8' }
  });
}

function stripThinkTags(raw) {
  return String(raw || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^\s*<\/think>\s*/i, '')
    .replace(/کالس/g, 'کلاس')
    .trim();
}

function collectEnvKeys(env, prefix) {
  if (!env || typeof env !== 'object') return [];
  const entries = [];
  for (const k of Object.keys(env)) {
    if (k === prefix || k.startsWith(prefix + '_')) {
      const val = String(env[k] || '').trim();
      if (val.length > 8) entries.push({ name: k, key: val });
    }
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  return entries;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 8000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), Math.max(1500, timeoutMs));
  try {
    return await fetch(url, { ...options, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

function extractCfAiText(res) {
  if (!res) return '';
  if (typeof res === 'string') return stripThinkTags(res);
  const cand = res.response ?? res.result ?? res.text ?? res?.choices?.[0]?.message?.content ?? '';
  return typeof cand === 'string' ? stripThinkTags(cand) : '';
}

async function ensureCfVisionAgreed(env) {
  if (cfVisionAgreed || !env?.AI || typeof env.AI.run !== 'function') return;
  try {
    await env.AI.run(CF_VISION_MODEL, { prompt: 'agree' });
    cfVisionAgreed = true;
  } catch (err) {
    console.warn('[Worker] CF Vision license accept failed:', err?.message || err);
  }
}

async function extractPageTextViaCfVision(env, imgObj, purpose = 'questions') {
  if (!env?.AI || typeof env.AI.run !== 'function' || !imgObj?.base64) return '';
  const dataUri = `data:${imgObj.mimeType || 'image/jpeg'};base64,${imgObj.base64}`;
  const isLesson = purpose === 'lesson_text';
  const messages = isLesson
    ? [
        {
          role: 'system',
          content: 'تو فقط یک دستگاه دقیق استخراج متن (OCR) از صفحات کتاب درسی فارسی هستی. عین متن فارسی درس، عنوان درس (مثل درس اول، درس دوم)، تیترها، شمارش‌ها، تعریف‌ها، نکات کلیدی و ترجمه آیات یا احادیث این صفحه را دقیق، خوانا و بدون هیچ توضیح اضافی تایپ کن.'
        },
        {
          role: 'user',
          content: 'فقط عین متن فارسی و تیترهای اصلی این صفحه از کتاب درسی را دقیق استخراج کن (هیچ توضیح اضافی یا پاسخ از خودت ننویس).'
        }
      ]
    : [
        {
          role: 'system',
          content: 'تو فقط یک دستگاه دقیق تایپ و استخراج متن (OCR) از تصویر کتاب درسی فارسی هستی. هرگز به سؤالات پاسخ نده! فقط عین متن فارسی، تیتر کادرها (مثل «خودت را امتحان کن»، «فعالیت»، «کار در کلاس»، «پیشنهاد») و شماره سؤالات داخل تصویر را دقیق و مرتب تایپ کن.'
        },
        {
          role: 'user',
          content: 'فقط عین متن و سؤالات موجود در این تصویر صفحه کتاب درسی را با حفظ عنوان هر کادر و شماره هر سؤال به فارسی دقیق استخراج کن (پاسخ ننویس).'
        }
      ];
  const maxTokens = isLesson ? 650 : 500;
  try {
    const out = await env.AI.run(CF_VISION_MODEL, { messages, image: dataUri, max_tokens: maxTokens });
    cfVisionAgreed = true;
    return extractCfAiText(out);
  } catch (err) {
    const msg = String(err?.message || err || '');
    if (!cfVisionAgreed && /agree|license|5016|accept/i.test(msg)) {
      try {
        await env.AI.run(CF_VISION_MODEL, { prompt: 'agree' });
        cfVisionAgreed = true;
        const retryOut = await env.AI.run(CF_VISION_MODEL, { messages, image: dataUri, max_tokens: maxTokens });
        return extractCfAiText(retryOut);
      } catch (retryErr) {
        console.warn('[Worker] CF Vision retry failed:', retryErr?.message || retryErr);
      }
    }
    throw err;
  }
}

async function runCfTextSolver(env, promptText, maxTok = 6144) {
  if (!env?.AI || typeof env.AI.run !== 'function') return { text: '', model: '' };
  const messages = [
    {
      role: 'system',
      content: 'تو دبیر رسمی و متخصص کتاب‌های درسی آموزش و پرورش ایران هستی. قوانین قطعی: (۱) فقط و فقط به زبان فارسی معیار و روان بنویس و هرگز حتی یک کاراکتر چینی، انگلیسی غیرضروری یا غلط نگارشی تولید نکن. (۲) تمام سؤالات باید از نظر موضوع کاملاً غیرتکراری باشند و گزینه‌های انحرافی باید منطقی، هم‌جنس و علمی باشند. (۳) پاسخ هر پرسش را منحصراً از متن کتاب درسی استخراج کن. (۴) اگر قالب JSON خواسته شده، فقط JSON معتبر بدون علامت‌های ستاره (**) برگردان.'
    },
    { role: 'user', content: promptText }
  ];
  try {
    const out = await env.AI.run(CF_TEXT_MODEL, { messages, max_tokens: Math.min(6144, Math.max(1024, maxTok)) });
    const txt = extractCfAiText(out);
    if (txt) return { text: txt, model: `cf/${CF_TEXT_MODEL.split('/').pop()}` };
  } catch (err) {
    console.warn('[Worker] CF 70B text model failed:', err?.message || err);
  }
  return { text: '', model: '' };
}

function buildPersianSummary(errs) {
  const joined = errs.join(' | ');
  if (/429/.test(joined) && /403|Forbidden/i.test(joined)) {
    return 'سهمیه روزانه گوگل پر شده و سرویس Groq نیاز به VPN دارد.';
  }
  if (/429/.test(joined)) {
    return 'سهمیه رایگان کلیدهای متصل موقتاً پر شده است؛ کمی بعد دوباره تلاش کنید.';
  }
  if (/401|Invalid API Key/i.test(joined)) {
    return 'کلید API ثبت‌شده در سرور واسط نامعتبر است.';
  }
  if (/timeout|abort/i.test(joined)) {
    return 'پاسخ‌دهی سرور هوش مصنوعی زمان‌بر شد؛ دوباره تلاش کنید.';
  }
  return 'پاسخی از سرویس‌های هوش مصنوعی دریافت نشد؛ لحظاتی بعد دوباره تلاش کنید.';
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const gKeys = collectEnvKeys(env, 'GEMINI_API_KEY');
    const qKeys = collectEnvKeys(env, 'GROQ_API_KEY');
    const hasCfAi = Boolean(env?.AI && typeof env.AI.run === 'function');
    const now = Date.now();

    if (request.method === 'GET') {
      return jsonResp({
        ok: true,
        service: 'danesh-ai-proxy',
        version: '13.0.14',
        status: (gKeys.length || qKeys.length || hasCfAi) ? 'ready' : 'unconfigured',
        geminiKeys: gKeys.length,
        qualityPolicy: 'gemini_high_quality_only'
      }, 200);
    }
    if (request.method !== 'POST') {
      return jsonResp({ ok: false, error: 'Method Not Allowed' }, 405);
    }

    if (!isAuthorizedRequest(request, env)) {
      return jsonResp({ ok: false, error: 'Forbidden', faError: 'دسترسی غیرمجاز به سرور واسط.' }, 403);
    }

    const rl = checkRateLimit(request);
    if (!rl.allowed) {
      return new Response(JSON.stringify({
        ok: false,
        error: 'Too Many Requests',
        faError: 'تعداد درخواست‌ها بیش از حد مجاز است؛ کمی صبر کرده و دوباره تلاش کنید.'
      }), {
        status: 429,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Retry-After': String(rl.retryAfter) }
      });
    }

    const deadline = now + 85000;
    const timeLeft = () => Math.max(0, deadline - Date.now());

    try {
      const b = await request.json().catch(() => null);
      if (!b || typeof b !== 'object') {
        return jsonResp({ ok: false, error: 'Invalid JSON body', faError: 'بدنه درخواست نامعتبر است.' }, 400);
      }

      // 0. Fast Parallel Batch OCR Mode for Full-Lesson Scanning (up to 3 pages in parallel)
      if (b.mode === 'ocr_pages' && Array.isArray(b.pages)) {
        const reqPages = b.pages
          .filter(p => p && typeof p.base64 === 'string' && p.base64.length > 0 && p.base64.length <= MAX_IMAGE_B64_CHARS && Number(p.pageNo) > 0)
          .slice(0, 3);
        if (!reqPages.length) {
          return jsonResp({ ok: true, mode: 'ocr_pages', pages: {}, model: 'none' }, 200);
        }
        const outPages = {};
        if (hasCfAi) {
          if (!cfVisionAgreed) await ensureCfVisionAgreed(env);
          await Promise.all(reqPages.map(async (pg) => {
            try {
              const txt = await extractPageTextViaCfVision(env, pg, 'lesson_text');
              if (txt) outPages[String(pg.pageNo)] = txt;
            } catch (_) {}
          }));
          return jsonResp({
            ok: true,
            mode: 'ocr_pages',
            pages: outPages,
            model: 'cf/llama-3.2-11b-vision-instruct'
          }, 200);
        }
        return jsonResp({ ok: false, mode: 'ocr_pages', pages: outPages, error: 'Workers AI Vision not bound' }, 200);
      }

      const prompt = String(b.prompt || '').trim();
      if (prompt.length > MAX_PROMPT_CHARS) {
        return jsonResp({ ok: false, error: 'Prompt too large', faError: 'متن درخواست بیش از حد طولانی است.' }, 413);
      }
      const MAX_TOTAL_IMAGES_B64_CHARS = 8 * 1024 * 1024;
      const imgs = [];
      let totalImgChars = 0;
      if (Array.isArray(b.images)) {
        for (const x of b.images) {
          if (imgs.length >= 6) break;
          if (x && typeof x.base64 === 'string' && x.base64.length > 0 && x.base64.length <= MAX_IMAGE_B64_CHARS) {
            if (totalImgChars + x.base64.length > MAX_TOTAL_IMAGES_B64_CHARS) break;
            imgs.push({ mimeType: x.mimeType || 'image/jpeg', base64: x.base64 });
            totalImgChars += x.base64.length;
          }
        }
      }
      if (!prompt && !imgs.length) {
        return jsonResp({ ok: false, error: 'Empty request', faError: 'متن یا تصویری برای پردازش ارسال نشده است.' }, 400);
      }
      const rawTemp = Number(b.temperature);
      const temp = Number.isFinite(rawTemp) ? Math.max(0, Math.min(2, rawTemp)) : 0.2;
      const errs = [];

      // 1. High-Quality Gemini-Only Pipeline (v13.0.14):
      //    Tries high-quality Gemini models in strict quality order across ALL configured keys:
      //    gemini-2.5-flash -> gemini-2.0-flash -> gemini-2.5-flash-lite
      //    NEVER falls back to weak Cloudflare Llama or Groq models that hurt exam quality.
      const wantJson = Boolean(b.isJson);
      const reqMaxTokens = Math.min(16384, Math.max(1024, Number(b.maxOutputTokens) || 16384));
      const perKeyTimeoutMs = (!imgs.length && reqMaxTokens <= 3000) ? 14000 : 24000;
      const parts = [];
      if (prompt) parts.push({ text: prompt });
      for (const imgObj of imgs) {
        parts.push({ inlineData: { mimeType: imgObj.mimeType || 'image/jpeg', data: imgObj.base64 } });
      }

      const gStart = gKeys.length ? (geminiRrCursor++ % gKeys.length) : 0;
      for (const mdl of GEMINI_QUALITY_MODELS) {
        if (timeLeft() <= 6000) break;
        for (let i = 0; i < gKeys.length && timeLeft() > 6000; i++) {
          const item = gKeys[(gStart + i) % gKeys.length];
          const coolKey = `${item.name}:${mdl}`;
          if (keyCooldowns[coolKey] && keyCooldowns[coolKey] > Date.now()) {
            errs.push(`${coolKey}:cooldown`);
            continue;
          }
          if (keyCooldowns[item.name] && keyCooldowns[item.name] > Date.now()) {
            errs.push(`${item.name}:auth_cooldown`);
            continue;
          }
          try {
            const callG = (m, tMs, forceJson = wantJson, disableThinking = true) => {
              const gCfg = { temperature: temp, maxOutputTokens: reqMaxTokens };
              if (forceJson) gCfg.responseMimeType = 'application/json';
              if (disableThinking && /^gemini-2\.5/i.test(String(m || ''))) {
                gCfg.thinkingConfig = { thinkingBudget: 0 };
              }
              return fetchWithTimeout(
                `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`,
                {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', 'x-goog-api-key': item.key },
                  body: JSON.stringify({
                    contents: [{ role: 'user', parts }],
                    generationConfig: gCfg
                  })
                },
                Math.min(tMs, Math.max(4000, timeLeft() - 1500))
              );
            };

            let r = await callG(mdl, perKeyTimeoutMs, wantJson, true);
            let d = await r.json().catch(() => ({}));

            // If 400 occurred on gemini-2.5* (e.g., thinkingConfig schema rejection), retry once without thinkingConfig
            if (r.status === 400 && /^gemini-2\.5/i.test(mdl) && timeLeft() > 8000) {
              r = await callG(mdl, Math.min(20000, perKeyTimeoutMs), wantJson, false);
              d = await r.json().catch(() => ({}));
            }

            if (r.status === 429) {
              const errMsg = String(d?.error?.message || d?.error?.status || '');
              const isDailyQuota = /per\s*day|PerDay|GenerateRequestsPerDay|daily/i.test(errMsg);
              const retryHdr = Number(r.headers.get('Retry-After'));
              const coolMs = isDailyQuota
                ? 6 * 3600 * 1000
                : (Number.isFinite(retryHdr) && retryHdr > 0 ? Math.min(180, Math.max(15, retryHdr)) * 1000 : 65000);
              keyCooldowns[coolKey] = Date.now() + coolMs;
            } else if (r.status === 503) {
              keyCooldowns[coolKey] = Date.now() + 40000;
            } else if (r.status === 401 || r.status === 403) {
              keyCooldowns[item.name] = Date.now() + 1800000;
            } else if (r.status === 404) {
              keyCooldowns[coolKey] = Date.now() + 3600000;
            }

            const txt = stripThinkTags((d?.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join(''));
            if (r.ok && txt) {
              cachedG = mdl;
              return jsonResp({ text: txt, model: mdl, provider: 'gemini' }, 200);
            }
            errs.push(`${coolKey}:${r.status}`);
          } catch (e) {
            errs.push(`${coolKey}:${e?.name === 'AbortError' ? 'timeout' : 'net'}`);
          }
        }
      }

      // 2. Quality-Protection Guardrail (v13.0.14):
      //    Never fall back to weak Cloudflare Llama or Groq models; return a clean, respectful Persian notice instead.
      const has429 = errs.some(e => /:429|:cooldown/.test(e));
      const hasAuth = errs.some(e => /:401|:403|:auth_cooldown/.test(e));
      const faQualityMsg = has429
        ? 'سهمیه رایگان مدل‌های باکیفیت جمنای موقتاً پر شده است. برای حفظ کیفیت و اعتبار برگه امتحانی، از مدل‌های ضعیف استفاده نشد؛ لطفاً حدود ۱ دقیقه دیگر دوباره تلاش کنید.'
        : (hasAuth
          ? 'کلیدهای جمنای ثبت‌شده در سرور نیاز به بررسی دارند. برای حفظ کیفیت آزمون، از مدل ضعیف استفاده نشد.'
          : 'مدل‌های باکیفیت جمنای موقتاً پاسخ ندادند. برای جلوگیری از تولید سؤالات ضعیف، عملیات متوقف شد؛ لطفاً کمی بعد دوباره تلاش کنید.');

      return jsonResp({
        ok: false,
        code: 'HIGH_QUALITY_AI_UNAVAILABLE',
        error: 'High-quality Gemini models temporarily unavailable',
        faError: faQualityMsg,
        detailErrors: errs.slice(0, 12)
      }, has429 ? 429 : 503);
    } catch (e) {
      return jsonResp({
        ok: false,
        error: String(e?.message || e || 'Internal Server Error'),
        faError: 'خطای داخلی موقت در سرور هوش مصنوعی رخ داد؛ لطفاً دوباره تلاش کنید.'
      }, 500);
    }
  }
};
