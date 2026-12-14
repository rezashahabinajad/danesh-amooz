// Danesh-Amooz-Man Full-Lesson Smart Iranian Textbook AI Proxy Worker (v13.0.117)
// Pipeline:
//   0. mode === 'ocr_pages': Parallel Cloudflare Workers AI Vision OCR for up to 3 preceding lesson pages
//      in a single call (~4-6s wall-clock), preserving Gemini free-tier quota for final solving.
//   1. Primary Solve: Gemini Pool (Native Vision + Full Lesson Context, VPN-free)
//   2. Fast OCR-only helper: Cloudflare Vision (@cf/meta/llama-3.2-11b-vision-instruct, max_tokens: 500)
//      ONLY transcribes exact Persian titles, boxes & numbered questions (gemini_high_quality_only policy).

const GEMINI_QUALITY_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.8-flash', 'gemini-2.5-flash-lite'];
let discoveredGeminiModels = [];
let discoveredGeminiAt = 0;
let cachedG = 'gemini-3.5-flash-lite';
let cfVisionAgreed = false;
const keyCooldowns = {};
let geminiRrCursor = 0;
const ipRateBuckets = new Map();
const MAX_REQ_PER_MIN = 60;
const MAX_SB_REQ_PER_MIN = 120;
const MAX_SB_BODY_BYTES = 12 * 1024 * 1024;
const MAX_PROMPT_CHARS = 60000;
const MAX_IMAGE_B64_CHARS = 6 * 1024 * 1024;
const ALLOWED_ORIGINS = new Set([
  'https://rezashahabinajad.github.io',
  'http://localhost:3000',
  'http://localhost:5173',
  'http://localhost:8080',
  'http://127.0.0.1:8080'
]);

function checkRateLimit(request, maxPerMin = MAX_REQ_PER_MIN, scope = 'ai') {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const key = scope + ':' + ip;
  const now = Date.now();
  let bucket = ipRateBuckets.get(key);
  if (!bucket || now - bucket.windowStart >= 60000) {
    bucket = { windowStart: now, count: 1 };
    ipRateBuckets.set(key, bucket);
    if (ipRateBuckets.size > 1000) {
      for (const [k, v] of ipRateBuckets) {
        if (now - v.windowStart >= 60000) ipRateBuckets.delete(k);
      }
    }
    return { allowed: true, retryAfter: 0 };
  }
  bucket.count += 1;
  if (bucket.count > maxPerMin) {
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

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': 'https://rezashahabinajad.github.io',
  'Vary': 'Origin',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-AI-No-Training, X-Client-App, X-Forwarded-AI-Key'
};

function buildCorsHeaders(request) {
  const origin = String(request?.headers?.get('Origin') || '').trim();
  const allowOrigin = ALLOWED_ORIGINS.has(origin) ? origin : 'https://rezashahabinajad.github.io';
  return { ...CORS_HEADERS, 'Access-Control-Allow-Origin': allowOrigin };
}

function jsonResp(payload, status = 200, request = null) {
  const cors = request ? buildCorsHeaders(request) : CORS_HEADERS;
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' }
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
  const seenVals = new Set();
  for (const k of Object.keys(env)) {
    const matchExact = (k === prefix || k.startsWith(prefix + '_') || (prefix === 'GEMINI_API_KEY' && /^GEMINI(_API)?_?KEY/i.test(k)));
    if (matchExact) {
      const val = String(env[k] || '').trim();
      if (val.length > 8 && !seenVals.has(val)) {
        seenVals.add(val);
        entries.push({ name: k, key: val });
      }
    }
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  return entries;
}

async function discoverGeminiFlashModels(apiKey, timeoutMs = 6000) {
  const nowTs = Date.now();
  if (discoveredGeminiModels.length && (nowTs - discoveredGeminiAt) < 600000) {
    return discoveredGeminiModels;
  }
  try {
    const r = await fetchWithTimeout(
      'https://generativelanguage.googleapis.com/v1beta/models',
      { method: 'GET', headers: { 'x-goog-api-key': apiKey } },
      timeoutMs
    );
    if (!r.ok) return [];
    const d = await r.json().catch(() => ({}));
    const list = Array.isArray(d?.models) ? d.models : [];
    const found = list
      .filter(m => Array.isArray(m?.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
      .map(m => String(m?.name || '').replace(/^models\//, ''))
      .filter(name => /^gemini-(4|3\.\d+|3|2\.5|flash)/i.test(name) && !/embedding|tts|image|audio|vision-only|aqa|computer-use|live/i.test(name))
      .sort((a, b) => {
        const rank = (n) => /^gemini-4/i.test(n) ? 1 : (/^gemini-3\.8/i.test(n) ? 2 : (/^gemini-3\.5/i.test(n) ? 3 : (/^gemini-3/i.test(n) ? 4 : 5)));
        const dr = rank(a) - rank(b);
        return dr !== 0 ? dr : a.localeCompare(b);
      });
    if (found.length) {
      discoveredGeminiModels = found.slice(0, 6);
      discoveredGeminiAt = nowTs;
    }
    return discoveredGeminiModels;
  } catch (_) {
    return [];
  }
}

async function diagnoseGeminiKeys(gKeys) {
  if (!gKeys.length) {
    return {
      ok: true,
      mode: 'diagnose_keys',
      version: '13.0.117',
      totalKeys: 0,
      workingCount: 0,
      keys: [],
      summaryFa: 'هیچ کلید جمنای در تنظیمات سرور کلادفلر ثبت نشده است.'
    };
  }
  const results = await Promise.all(gKeys.map(async (item, idx) => {
    const t0 = Date.now();
    const probeModels = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.8-flash', 'gemini-2.5-flash-lite'];
    let lastStatus = 0;
    let lastModel = probeModels[0];
    let lastMsg = '';
    for (const mdl of probeModels) {
      lastModel = mdl;
      try {
        const r = await fetchWithTimeout(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(mdl)}:generateContent`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': item.key },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: 'سلام' }] }],
              generationConfig: { maxOutputTokens: 8, temperature: 0 }
            })
          },
          9000
        );
        lastStatus = r.status;
        const d = await r.json().catch(() => ({}));
        lastMsg = String(d?.error?.message || d?.error?.status || '').slice(0, 140);
        if (r.ok) {
          return {
            index: idx + 1,
            envName: item.name,
            ok: true,
            status: 200,
            model: mdl,
            latencyMs: Date.now() - t0,
            reasonFa: 'سالم و آماده پاسخ‌گویی'
          };
        }
        if (r.status === 404 || r.status === 503 || r.status === 429) continue;
        break;
      } catch (e) {
        lastStatus = 0;
        lastMsg = e?.name === 'AbortError' ? 'timeout' : String(e?.message || 'network');
        break;
      }
    }
    let reasonFa = `خطای سرور گوگل (${lastStatus || 'شبکه'})`;
    if (lastStatus === 429) {
      reasonFa = /per\s*day|PerDay|daily/i.test(lastMsg)
        ? 'سهمیه روزانه پر شده (429)'
        : 'سهمیه دقیقه‌ای موقتاً پر شده (429)';
    } else if (lastStatus === 401 || lastStatus === 403) {
      reasonFa = 'کلید نامعتبر، غیرفعال یا محدودشده (403)';
    } else if (lastStatus === 400) {
      reasonFa = 'کلید نامعتبر یا درخواست رد شد (400)';
    } else if (lastStatus === 503) {
      reasonFa = 'سرور گوگل موقتاً شلوغ است (503)';
    } else if (lastStatus === 404) {
      reasonFa = 'مدل جمنای در دسترس نبود (404)';
    } else if (lastMsg === 'timeout') {
      reasonFa = 'پاسخ‌گویی گوگل بیش از حد طول کشید (تایم‌اوت)';
    }
    return {
      index: idx + 1,
      envName: item.name,
      ok: false,
      status: lastStatus,
      model: lastModel,
      latencyMs: Date.now() - t0,
      reasonFa,
      detail: lastMsg
    };
  }));

  const workingCount = results.filter(x => x.ok).length;
  const all429 = results.length > 0 && results.every(x => x.status === 429);
  const allAuth = results.length > 0 && results.every(x => x.status === 401 || x.status === 403 || x.status === 400);
  let summaryFa = workingCount > 0
    ? `${workingCount} کلید از ${results.length} کلید جمنای کاملاً سالم و آماده طراحی آزمون است.`
    : (all429
      ? 'هر ۴ کلید هم‌زمان خطای سهمیه (429) دادند. اگر همه کلیدها در یک پروژه Google Cloud ساخته شده باشند سهمیه‌شان مشترک است؛ کلیدها را در پروژه‌های جداگانه بسازید یا چند دقیقه صبر کنید.'
      : (allAuth
        ? 'کلیدهای ثبت‌شده در کلادفلر توسط گوگل رد شدند (403/400)؛ لطفاً مقدار کلیدها را در کلادفلر بررسی کنید.'
        : 'هیچ‌یک از کلیدهای جمنای در این لحظه پاسخ سالم ندادند؛ جزئیات هر کلید را در لیست زیر ببینید.'));

  return {
    ok: true,
    mode: 'diagnose_keys',
    version: '13.0.117',
    totalKeys: results.length,
    workingCount,
    keys: results,
    summaryFa
  };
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

function buildPersianSummary(errs) {
  const joined = errs.join(' | ');
  if (/429/.test(joined) && /403|Forbidden/i.test(joined)) {
    return 'سهمیه روزانه کلیدهای متصل گوگل پر شده است؛ کمی بعد دوباره تلاش کنید.';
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


const SB_UPSTREAM_ORIGIN = 'https://wazycdrhwlnoylfmsenx.supabase.co';
const SB_ALLOWED_PREFIXES = ['/rest/v1/', '/storage/v1/', '/auth/v1/'];

function buildSbCorsHeaders(request) {
  const origin = String(request.headers.get('Origin') || '').trim();
  const allowOrigin = ALLOWED_ORIGINS.has(origin) ? origin : 'https://rezashahabinajad.github.io';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'apikey, Authorization, Content-Type, Accept, Prefer, Range, X-Client-Info, x-upsert, If-None-Match',
    'Access-Control-Expose-Headers': 'Content-Range, Content-Type',
    'Access-Control-Max-Age': '86400'
  };
}

const SB_EDGE_CACHE_TTL_SEC = 6;
const SB_CACHEABLE_TABLES = ['/rest/v1/virtual_attendance_forms', '/rest/v1/virtual_online_exams'];

async function handleSupabaseProxyV1399(request, ctx) {
  const sbCors = buildSbCorsHeaders(request);
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: sbCors });
  }
  const sbRl = checkRateLimit(request, MAX_SB_REQ_PER_MIN, 'sb');
  if (!sbRl.allowed) {
    return new Response(JSON.stringify({ ok: false, error: 'Too Many Requests' }), {
      status: 429,
      headers: { ...sbCors, 'Content-Type': 'application/json; charset=utf-8', 'Retry-After': String(sbRl.retryAfter) }
    });
  }
  const urlObj = new URL(request.url);
  const subPath = urlObj.pathname.slice(3); // strip '/sb'
  if (subPath.includes('..') || !SB_ALLOWED_PREFIXES.some(p => subPath.startsWith(p))) {
    return new Response(JSON.stringify({ error: 'Forbidden proxy path' }), {
      status: 403,
      headers: { ...sbCors, 'Content-Type': 'application/json; charset=utf-8' }
    });
  }
  const targetUrl = SB_UPSTREAM_ORIGIN + subPath + urlObj.search;
  const fwdHeaders = new Headers();
  const safeNames = ['apikey', 'authorization', 'content-type', 'accept', 'prefer', 'range', 'x-client-info', 'x-upsert', 'if-none-match'];
  for (const h of safeNames) {
    const val = request.headers.get(h);
    if (val !== null) fwdHeaders.set(h, val);
  }
  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  const contentLen = Number(request.headers.get('content-length') || 0);
  if (hasBody && contentLen > MAX_SB_BODY_BYTES) {
    return new Response(JSON.stringify({ ok: false, error: 'Payload Too Large' }), {
      status: 413,
      headers: { ...sbCors, 'Content-Type': 'application/json; charset=utf-8' }
    });
  }
  const bodyBuf = hasBody ? await request.arrayBuffer() : undefined;
  if (bodyBuf && bodyBuf.byteLength > MAX_SB_BODY_BYTES) {
    return new Response(JSON.stringify({ ok: false, error: 'Payload Too Large' }), {
      status: 413,
      headers: { ...sbCors, 'Content-Type': 'application/json; charset=utf-8' }
    });
  }
  const isEdgeCacheable = request.method === 'GET' && SB_CACHEABLE_TABLES.some(t => subPath.startsWith(t)) && !request.headers.get('x-no-cache');
  const edgeCache = (isEdgeCacheable && typeof caches !== 'undefined' && caches.default) ? caches.default : null;
  const cacheReq = edgeCache ? new Request(urlObj.origin + urlObj.pathname + urlObj.search, { method: 'GET' }) : null;
  if (edgeCache && cacheReq) {
    try {
      const cached = await edgeCache.match(cacheReq);
      if (cached) {
        const hitHeaders = new Headers(cached.headers);
        Object.entries(sbCors).forEach(([k, v]) => hitHeaders.set(k, v));
        hitHeaders.set('X-Dam-Edge-Cache', 'HIT');
        return new Response(cached.body, { status: cached.status, headers: hitHeaders });
      }
    } catch (_) {}
  }
  try {
    const upRes = await fetchWithTimeout(targetUrl, {
      method: request.method,
      headers: fwdHeaders,
      body: hasBody ? bodyBuf : undefined
    }, 25000);
    const respHeaders = new Headers(sbCors);
    const ct = upRes.headers.get('content-type');
    if (ct) respHeaders.set('Content-Type', ct);
    const cr = upRes.headers.get('content-range');
    if (cr) respHeaders.set('Content-Range', cr);
    if (edgeCache && cacheReq && upRes.status === 200) {
      const bodyBytes = await upRes.arrayBuffer();
      respHeaders.set('Cache-Control', `public, max-age=${SB_EDGE_CACHE_TTL_SEC}`);
      respHeaders.set('X-Dam-Edge-Cache', 'MISS');
      const finalRes = new Response(bodyBytes, { status: upRes.status, headers: respHeaders });
      const cachePut = edgeCache.put(cacheReq, finalRes.clone()).catch(() => {});
      if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(cachePut);
      return finalRes;
    }
    return new Response(upRes.body, { status: upRes.status, headers: respHeaders });
  } catch (err) {
    return new Response(JSON.stringify({ ok: false, error: 'Upstream Supabase unreachable', detail: String(err?.message || err) }), {
      status: 502,
      headers: { ...sbCors, 'Content-Type': 'application/json; charset=utf-8' }
    });
  }
}

export default {
  async fetch(request, env, ctx) {
    try {
      const _u = new URL(request.url);
      if (_u.pathname.startsWith('/sb/')) {
        return await handleSupabaseProxyV1399(request, ctx);
      }
    } catch (_) {}
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: buildCorsHeaders(request) });
    }

    const gKeys = collectEnvKeys(env, 'GEMINI_API_KEY');
    const hasCfAi = Boolean(env?.AI && typeof env.AI.run === 'function');
    const now = Date.now();

    if (request.method === 'GET') {
      return jsonResp({
        ok: true,
        service: 'danesh-ai-proxy',
        version: '13.0.117',
        status: gKeys.length ? 'ready' : 'unconfigured',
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
        headers: { ...buildCorsHeaders(request), 'Content-Type': 'application/json; charset=utf-8', 'Retry-After': String(rl.retryAfter) }
      });
    }

    const deadline = now + 85000;
    const timeLeft = () => Math.max(0, deadline - Date.now());

    try {
      const b = await request.json().catch(() => null);
      if (!b || typeof b !== 'object') {
        return jsonResp({ ok: false, error: 'Invalid JSON body', faError: 'بدنه درخواست نامعتبر است.' }, 400);
      }

      // 00. Live Per-Key Gemini Health Diagnosis Mode (v13.0.117)
      if (b.mode === 'diagnose_keys') {
        const diag = await diagnoseGeminiKeys(gKeys);
        return jsonResp(diag, 200);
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

      // 1. High-Quality Gemini-Only Pipeline (v13.0.117):
      //    Tries high-quality Gemini models in strict quality order across ALL configured keys:
      //    gemini-2.5-flash -> gemini-2.0-flash -> gemini-2.5-flash-lite
      //    NEVER falls back to weak Cloudflare Llama or Groq models that hurt exam quality.
      const wantJson = Boolean(b.isJson);
      const reqMaxTokens = Math.min(16384, Math.max(1024, Number(b.maxOutputTokens) || 16384));
      const perKeyTimeoutMs = (!imgs.length && reqMaxTokens <= 3000) ? 13000 : 20000;
      const parts = [];
      if (prompt) parts.push({ text: prompt });
      for (const imgObj of imgs) {
        parts.push({ inlineData: { mimeType: imgObj.mimeType || 'image/jpeg', data: imgObj.base64 } });
      }

      const forwardedUserKey = (request.headers.get('X-Forwarded-AI-Key') || '').trim();
      const serverStart = gKeys.length ? (geminiRrCursor++ % gKeys.length) : 0;
      const orderedServerKeys = gKeys.length
        ? gKeys.map((_, idx) => gKeys[(serverStart + idx) % gKeys.length])
        : [];
      // v13.0.117: Strict Priority #1 for user's own API key when supplied via X-Forwarded-AI-Key
      const activeKeys = (forwardedUserKey.length >= 20)
        ? [{ name: 'USER_CUSTOM_KEY', key: forwardedUserKey, isUserKey: true }, ...orderedServerKeys]
        : orderedServerKeys;
      const gStart = 0;
      // v13.0.117: Uniform High-Quality Gemini Routing (no heavy/light split — all keys share the same strict quality order)
      const candidateModels = [...GEMINI_QUALITY_MODELS];
      let triedDiscovery = false;
      for (let mIdx = 0; mIdx < candidateModels.length; mIdx++) {
        const mdl = candidateModels[mIdx];
        if (timeLeft() <= 6000) break;
        let saw404Or400 = false;
        for (let i = 0; i < activeKeys.length && timeLeft() > 6000; i++) {
          const item = activeKeys[i];
          const coolKey = `${item.name}:${mdl}`;
          if (!item.isUserKey) {
            if (keyCooldowns[coolKey] && keyCooldowns[coolKey] > Date.now()) {
              errs.push(`${coolKey}:cooldown`);
              continue;
            }
            if (keyCooldowns[item.name] && keyCooldowns[item.name] > Date.now()) {
              errs.push(`${item.name}:auth_cooldown`);
              continue;
            }
          }
          try {
            const callG = (m, tMs, forceJson = wantJson, disableThinking = true) => {
              const gCfg = { temperature: temp, maxOutputTokens: reqMaxTokens };
              if (forceJson) gCfg.responseMimeType = 'application/json';
              if (disableThinking && /^gemini-2\.5/i.test(String(m || ''))) {
                gCfg.thinkingConfig = { thinkingBudget: 0 };
              }
              const budgetMs = Math.min(tMs, Math.max(7000, Math.floor(timeLeft() * 0.6)));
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
                Math.min(budgetMs, Math.max(4000, timeLeft() - 1500))
              );
            };

            let r = await callG(mdl, perKeyTimeoutMs, wantJson, true);
            let d = await r.json().catch(() => ({}));

            // If 400 occurred on gemini-2.5*, retry once without thinkingConfig
            if (r.status === 400 && /^gemini-2\.5/i.test(mdl) && timeLeft() > 8000) {
              r = await callG(mdl, Math.min(18000, perKeyTimeoutMs), wantJson, false);
              d = await r.json().catch(() => ({}));
            }
            // If still 400 and responseMimeType was forced, retry once without responseMimeType
            if (r.status === 400 && wantJson && timeLeft() > 8000) {
              r = await callG(mdl, Math.min(18000, perKeyTimeoutMs), false, false);
              d = await r.json().catch(() => ({}));
            }
            if (r.status === 404 || r.status === 400) saw404Or400 = true;

            if (!item.isUserKey) {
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
            }

            const txt = stripThinkTags((d?.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join(''));
            if (r.ok && txt) {
              cachedG = mdl;
              return jsonResp({ text: txt, model: mdl, provider: 'gemini', tier: 'uniform', keySource: item.isUserKey ? 'user_custom_key' : 'server_pool' }, 200);
            }
            errs.push(`${coolKey}:${r.status}`);
          } catch (e) {
            errs.push(`${coolKey}:${e?.name === 'AbortError' ? 'timeout' : 'net'}`);
          }
        }
        if (saw404Or400 && !triedDiscovery && mIdx === candidateModels.length - 1 && activeKeys.length && timeLeft() > 10000) {
          triedDiscovery = true;
          const liveModels = await discoverGeminiFlashModels(activeKeys[0].key, Math.min(6000, timeLeft() - 4000));
          for (const lm of liveModels) {
            if (!candidateModels.includes(lm)) candidateModels.push(lm);
          }
        }
      }

      // 2. Quality-Protection Guardrail (v13.0.117):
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
