/* دانش‌آموز من — ماژول هوش مصنوعی یکپارچه و همگام‌سازی ابری Supabase (v13.0.130 - فاز ۳ ریفکتور) */
/* --- Block #27 (id="v980TeachMasterSuite") --- */
(function() {
  'use strict';

  const V980_VERSION = '13.0.130';
  const V980_VERSION_FA = '۱۳.۰.۱۳۰';
  const UNIFIED_SOLVE_BTN_LABEL = '✨ حل تمرین‌ها و فعالیت‌های این صفحه';
  const CACHE_MODEL_KEY_V980 = 'v980_cached_gemini_model';
  const CACHE_KEY_SIG_V980 = 'v980_cached_gemini_key_sig';

  window.APP_VERSION = V980_VERSION;

  function getAppDb() {
    try { if (typeof db !== 'undefined' && db) return db; } catch (_) {}
    return window.db || null;
  }

  
  
  // تبدیل هر جدول مارک‌داون احتمالی به سطرهای خوانای راست‌به‌چپ (تضمین عدم نمایش جدول)
  function stripTablesToReadableText(rawText) {
    const text = String(rawText || '').replace(/\r\n/g, '\n');
    const lines = text.split('\n');
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();
      if (/^\|?[\s:\-|\u2014]+(\|[\s:\-|\u2014]+)+\|?$/.test(trimmed)) {
        continue;
      }
      if (trimmed.includes('|') && trimmed.split('|').filter(c => c.trim()).length >= 2) {
        const cells = trimmed.replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim()).filter(Boolean);
        if (cells.length >= 2) {
          out.push('• ' + cells.join(' : '));
          continue;
        }
      }
      out.push(line);
    }
    return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  function cleanDisplayText(s) {
    let txt = String(s == null ? '' : s);
    if (window.V970TextNormalizer && typeof window.V970TextNormalizer.stripRawPdfFilename === 'function') {
      txt = window.V970TextNormalizer.stripRawPdfFilename(txt);
    }
    txt = stripTablesToReadableText(txt);
    txt = txt
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/__([^_]+)__/g, '$1')
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/(^|\n)\s*\*\s+/g, '$1• ')
      .replace(/\s+\*\s+/g, ' • ')
      .replace(/\*{2,}/g, '')
      .replace(/کالس/g, 'کلاس')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return txt;
  }

  function getKeySignature(key) {
    const k = String(key || '').trim();
    if (!k) return '';
    return k.slice(0, 6) + '_' + k.length + '_' + k.slice(-4);
  }

  /* ==========================================================================
     موتور اتصال پایدار به هوش مصنوعی V9.8.0 (الهام از gemini-code-1792066709047.html)
     - کشف خودکار بهترین مدل فعال جمنای (fetchAvailableGeminiModels)
     - کش کردن مدل سالم و تعویض خودکار در خطا یا محدودیت سهمیه (429 / 404 / 400 / 503)
     - پشتیبانی کامل از کلیدهای AIza / AQ. / gsk_ / sk-or- / sk-
     - پیام شفاف راهنما در نبود اینترنت یا کلید معتبر (بدون پاسخ‌های بی‌ربط آفلاین)
     ========================================================================== */
  const V980TeachAiEngine = {
    discoveredGeminiModel: (() => {
      try { return localStorage.getItem(CACHE_MODEL_KEY_V980) || null; } catch (_) { return null; }
    })(),

    getActiveKey() {
      const candidates = [
        window.CentralAiEngine?.getApiKey?.(),
        window.V950AiKeyPool?.getActiveKey?.(),
        window.ExamApp?.state?.apiKey,
        (() => { try { return localStorage.getItem('danesh_gemini_api_key'); } catch (_) { return ''; } })(),
        (() => { try { return localStorage.getItem('central_ai_api_key'); } catch (_) { return ''; } })(),
        (() => { try { return localStorage.getItem('gemini_api_key'); } catch (_) { return ''; } })()
      ];
      for (const k of candidates) {
        const s = String(k || '').trim();
        if (s.length >= 12) return s;
      }
      return '';
    },

    detectProvider(rawKey) {
      const key = String(rawKey || '').trim();
      if (!key || key.length < 12) return null;

      if (key.startsWith('gsk_')) {
        return {
          provider: 'openai',
          id: 'groq',
          name: 'Groq AI ⚡',
          endpoint: 'https://api.groq.com/openai/v1/chat/completions',
          models: ['meta-llama/llama-4-scout-17b-16e-instruct', 'llama-3.3-70b-versatile'],
          visionModels: ['meta-llama/llama-4-scout-17b-16e-instruct'],
          supportsVision: true
        };
      }
      if (key.startsWith('sk-or-')) {
        return {
          provider: 'openai',
          id: 'openrouter',
          name: 'OpenRouter 🌐',
          endpoint: 'https://openrouter.ai/api/v1/chat/completions',
          models: ['google/gemini-2.5-flash', 'google/gemini-2.0-flash-001', 'openai/gpt-4o-mini'],
          visionModels: ['google/gemini-2.5-flash', 'google/gemini-2.0-flash-001', 'openai/gpt-4o-mini'],
          supportsVision: true
        };
      }
      if (key.startsWith('sk-')) {
        const isOpenAi = key.startsWith('sk-proj-') || key.length > 48;
        return {
          provider: 'openai',
          id: isOpenAi ? 'openai' : 'deepseek_or_openai',
          name: isOpenAi ? 'OpenAI Vision 🧠' : 'DeepSeek / OpenAI 🧠',
          endpoint: isOpenAi ? 'https://api.openai.com/v1/chat/completions' : 'https://api.deepseek.com/chat/completions',
          fallbackEndpoint: isOpenAi ? 'https://api.deepseek.com/chat/completions' : 'https://api.openai.com/v1/chat/completions',
          models: isOpenAi ? ['gpt-4o-mini', 'gpt-4o'] : ['deepseek-chat'],
          fallbackModels: isOpenAi ? ['deepseek-chat'] : ['gpt-4o-mini'],
          visionModels: ['gpt-4o-mini', 'gpt-4o'],
          supportsVision: isOpenAi
        };
      }
      if (key.startsWith('AIza') || key.startsWith('AQ.')) {
        const isVertexExpress = key.startsWith('AQ.');
        return {
          provider: 'gemini',
          id: isVertexExpress ? 'vertex_gemini' : 'gemini',
          isVertexExpress,
          name: this.discoveredGeminiModel
            ? `${isVertexExpress ? 'Google Gemini (Vertex)' : 'Google Gemini'} (${this.discoveredGeminiModel})`
            : `${isVertexExpress ? 'Google Gemini / Vertex (AQ)' : 'Google Gemini'} (کشف خودکار مدل فعال)`,
          supportsVision: true
        };
      }
      // کلیدهای جمنای یا سایر کلیدهای طولانی معتبر
      return {
        provider: 'gemini',
        id: 'gemini',
        name: this.discoveredGeminiModel
          ? `Google Gemini (${this.discoveredGeminiModel})`
          : 'Google Gemini (کشف خودکار مدل فعال)',
        supportsVision: true
      };
    },

    getCachedModelForKey(apiKey) {
      try {
        const sig = getKeySignature(apiKey);
        const savedSig = localStorage.getItem(CACHE_KEY_SIG_V980) || '';
        if (sig && savedSig && sig !== savedSig) {
          localStorage.removeItem(CACHE_MODEL_KEY_V980);
          localStorage.setItem(CACHE_KEY_SIG_V980, sig);
          this.discoveredGeminiModel = null;
          return null;
        }
        const m = localStorage.getItem(CACHE_MODEL_KEY_V980) || null;
        this.discoveredGeminiModel = m;
        return m;
      } catch (_) {
        return this.discoveredGeminiModel;
      }
    },

    saveHealthyGeminiModel(model, apiKey) {
      this.discoveredGeminiModel = model || null;
      try {
        if (model) {
          localStorage.setItem(CACHE_MODEL_KEY_V980, model);
          if (apiKey) localStorage.setItem(CACHE_KEY_SIG_V980, getKeySignature(apiKey));
        } else {
          localStorage.removeItem(CACHE_MODEL_KEY_V980);
        }
      } catch (_) {}
      this.updateStatusStripUI();
    },

    async fetchAvailableGeminiModels(apiKey) {
      const url = 'https://generativelanguage.googleapis.com/v1beta/models';
      let res;
      try {
        res = await fetch(url, { headers: { 'x-goog-api-key': apiKey } });
      } catch (netErr) {
        const e = new Error('امکان برقراری ارتباط با سرور جمنای وجود ندارد. اینترنت یا فیلترشکن دستگاه را بررسی کنید.');
        e.code = 'NETWORK_ERROR';
        throw e;
      }

      let data = {};
      try { data = await res.json(); } catch (_) {}

      if (!res.ok) {
        const msg = data.error?.message || `خطای بررسی کلید جمنای (${res.status})`;
        const err = new Error(msg);
        err.status = res.status;
        if (res.status === 400 || res.status === 401 || res.status === 403 || /API.?key|invalid|unauthorized|permission/i.test(msg)) {
          err.code = 'INVALID_KEY';
        } else if (res.status === 429) {
          err.code = 'QUOTA_429';
        } else {
          err.code = 'API_ERROR';
        }
        throw err;
      }

      const valid = (data.models || [])
        .filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map(m => String(m.name || '').replace(/^models\//, ''))
        .filter(name =>
          name.startsWith('gemini') &&
          !name.includes('embedding') &&
          !name.includes('imagen') &&
          !name.includes('veo') &&
          !name.includes('tts') &&
          !name.includes('audio') &&
          !name.includes('aqa') &&
          !name.includes('robotics') &&
          !name.includes('1.0') &&
          !name.includes('1.5')
        );

      valid.sort((a, b) => {
        const score = (n) => {
          let s = 0;
          if (n.includes('gemini-3')) s += 120;
          else if (n.includes('gemini-2.5')) s += 95;
          else if (n.includes('gemini-2.0')) s += 70;
          if (n.includes('flash') && !n.includes('lite')) s += 45;
          else if (n.includes('pro')) s += 35;
          else if (n.includes('lite')) s += 20;
          if (n.includes('preview') || n.includes('exp')) s -= 5;
          return s;
        };
        return score(b) - score(a);
      });

      const defaults = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.8-flash', 'gemini-2.5-flash-lite'];
      const merged = [...valid];
      defaults.forEach(d => { if (!merged.includes(d)) merged.push(d); });
      return merged;
    },

    normalizeImageObj(imgInput) {
      if (!imgInput) return null;
      if (typeof imgInput === 'string') {
        const m = imgInput.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
        if (m) return { mimeType: m[1], base64: m[2] };
        return { mimeType: 'image/jpeg', base64: imgInput };
      }
      if (imgInput.base64) {
        const cleanB64 = String(imgInput.base64).replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
        return { mimeType: imgInput.mimeType || 'image/jpeg', base64: cleanB64 };
      }
      return null;
    },

    async callVisionAI(promptText, imagesArray = [], customKey = null, systemPrompt = '') {
      if (typeof navigator !== 'undefined' && navigator.onLine === false && !this._forceOnline) {
        const err = new Error('دستگاه به اینترنت متصل نیست.');
        err.code = 'OFFLINE';
        throw err;
      }

      const key = String(customKey || this.getActiveKey() || '').trim();
      const info = this.detectProvider(key);
      if (!info) {
        const err = new Error('کلید هوش مصنوعی معتبر ثبت نشده است.');
        err.code = 'NO_KEY';
        throw err;
      }

      const normImages = (Array.isArray(imagesArray) ? imagesArray : [imagesArray])
        .map(x => this.normalizeImageObj(x))
        .filter(Boolean);

      if (info.provider === 'gemini') {
        const cachedModel = this.getCachedModelForKey(key);
        let modelsList = cachedModel ? [cachedModel] : await this.fetchAvailableGeminiModels(key);
        let refreshedList = !cachedModel;
        let firstErr = '';
        let quotaHits = 0;

        for (let i = 0; i < modelsList.length; i++) {
          const model = modelsList[i];
          const parts = [{ text: promptText }];
          normImages.forEach(img => {
            parts.push({ inline_data: { mime_type: img.mimeType || 'image/jpeg', data: img.base64 } });
          });

          const payload = {
            contents: [{ role: 'user', parts }],
            generationConfig: {
              temperature: 0.25,
              maxOutputTokens: 16384
            }
          };
          if (systemPrompt) {
            payload.systemInstruction = { parts: [{ text: systemPrompt }] };
          }

          const url = info.isVertexExpress
            ? `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(model)}:generateContent`
            : `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
          let res;
          try {
            res = await fetch(url, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
              body: JSON.stringify(payload)
            });
          } catch (netErr) {
            const e = new Error('خطا در اتصال شبکه به سرور هوش مصنوعی. اینترنت یا فیلترشکن را بررسی کنید.');
            e.code = 'NETWORK_ERROR';
            throw e;
          }

          let data = {};
          try { data = await res.json(); } catch (_) {}

          if (res.ok) {
            const out = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('\n').trim();
            if (out) {
              this.saveHealthyGeminiModel(model, key);
              return { text: out, provider: 'gemini', model, usedVision: normImages.length > 0 };
            }
            // اگر خروجی خالی بود مدل بعدی را امتحان کن
            this.saveHealthyGeminiModel(null, key);
          } else {
            const msg = data.error?.message || `خطای مدل ${model} (کد ${res.status})`;
            if (!firstErr) firstErr = msg;

            // خطای کلید نامعتبر — نیازی به امتحان مدل‌های دیگر نیست
            if (res.status === 401 || res.status === 403 || /API.?key not valid|API_KEY_INVALID/i.test(msg)) {
              this.saveHealthyGeminiModel(null, key);
              const kErr = new Error(msg);
              kErr.code = 'INVALID_KEY';
              kErr.status = res.status;
              throw kErr;
            }

            // اگر سرور مدل جایگزین پیشنهاد داد، بلافاصله در صف اضافه شود
            const suggested = msg.match(/models\/([a-zA-Z0-9._-]+)/);
            if (suggested && suggested[1] && !modelsList.includes(suggested[1])) {
              modelsList.splice(i + 1, 0, suggested[1]);
            }

            const isQuota = res.status === 429 || /quota|rate.?limit|resource.?exhausted/i.test(msg);
            const isSwitchable = isQuota || res.status === 404 || res.status === 400 || res.status === 500 || res.status === 503 ||
              /no longer available|not found|deprecated|not supported|overloaded|unavailable/i.test(msg);

            if (isQuota) quotaHits++;

            if (isSwitchable) {
              this.saveHealthyGeminiModel(null, key);
              if (!refreshedList) {
                refreshedList = true;
                try {
                  const fresh = await this.fetchAvailableGeminiModels(key);
                  fresh.forEach(fm => { if (!modelsList.includes(fm)) modelsList.push(fm); });
                } catch (_) {}
              }
              continue;
            }

            const apiErr = new Error(msg);
            apiErr.code = 'API_ERROR';
            apiErr.status = res.status;
            throw apiErr;
          }
        }

        const finalErr = new Error(firstErr || 'هیچ مدل فعالی از جمنای پاسخ نداد.');
        finalErr.code = quotaHits > 0 ? 'QUOTA_429' : 'API_ERROR';
        throw finalErr;
      }

      // ارائه‌دهندگان سازگار با OpenAI (Groq gsk_, OpenRouter sk-or-, OpenAI/DeepSeek sk-)
      const tryList = [];
      (info.models || []).forEach(m => tryList.push({ endpoint: info.endpoint, model: m, vision: (info.visionModels || []).includes(m) }));
      if (info.fallbackEndpoint && Array.isArray(info.fallbackModels)) {
        info.fallbackModels.forEach(m => tryList.push({ endpoint: info.fallbackEndpoint, model: m, vision: (info.visionModels || []).includes(m) }));
      }

      let lastErr = null;
      let quotaHits = 0;

      for (let i = 0; i < tryList.length; i++) {
        const item = tryList[i];
        let userContent = promptText;
        if (item.vision && normImages.length > 0) {
          userContent = [
            { type: 'text', text: promptText },
            ...normImages.map(img => ({
              type: 'image_url',
              image_url: { url: `data:${img.mimeType};base64,${img.base64}` }
            }))
          ];
        }

        const messages = [];
        if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
        messages.push({ role: 'user', content: userContent });

        let res;
        try {
          res = await fetch(item.endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${key}`
            },
            body: JSON.stringify({
              model: item.model,
              messages,
              temperature: 0.25,
              max_tokens: 8192
            })
          });
        } catch (netErr) {
          const e = new Error('خطا در اتصال شبکه به سرور هوش مصنوعی.');
          e.code = 'NETWORK_ERROR';
          throw e;
        }

        let d = {};
        try { d = await res.json(); } catch (_) {}

        if (res.ok) {
          const txt = d.choices?.[0]?.message?.content || '';
          if (txt.trim()) {
            return { text: txt.trim(), provider: info.id, model: item.model, usedVision: Boolean(item.vision && normImages.length) };
          }
        } else {
          const msg = d.error?.message || `خطای سرور (${res.status})`;
          lastErr = new Error(msg);
          lastErr.status = res.status;
          if (res.status === 429) {
            quotaHits++;
            lastErr.code = 'QUOTA_429';
            continue;
          }
          if (res.status === 401 || res.status === 403) {
            lastErr.code = 'INVALID_KEY';
            if (i < tryList.length - 1 && tryList[i + 1].endpoint !== item.endpoint) {
              continue;
            }
            throw lastErr;
          }
          if (res.status === 400 || res.status === 404 || res.status === 503) {
            continue;
          }
          lastErr.code = 'API_ERROR';
          throw lastErr;
        }
      }

      if (lastErr) {
        if (quotaHits > 0) lastErr.code = 'QUOTA_429';
        throw lastErr;
      }
      const err = new Error('پاسخی از سرویس هوش مصنوعی دریافت نشد.');
      err.code = 'API_ERROR';
      throw err;
    },

    updateStatusStripUI() {
      const strip = document.getElementById('v971TeachAiStatusStrip');
      if (!strip) return;
      strip.className = 'v980-ai-status-strip';
      const key = this.getActiveKey();
      const info = this.detectProvider(key);
      const online = typeof navigator === 'undefined' ? true : navigator.onLine !== false;

      let pill = strip.querySelector('.v980-ai-status-pill, .v971-teach-ai-pill');
      let lbl = strip.querySelector('.v980-ai-status-label, .v971-teach-ai-label');
      if (!pill || !lbl) {
        strip.innerHTML = `<span class="v980-ai-status-label"></span><span class="v980-ai-status-pill"></span>`;
        lbl = strip.querySelector('.v980-ai-status-label');
        pill = strip.querySelector('.v980-ai-status-pill');
      }

      lbl.className = 'v980-ai-status-label';
      pill.className = 'v980-ai-status-pill';

      if (!online) {
        lbl.textContent = '📡 اینترنت متصل نیست — برای حل دقیق دیداری تمرین‌ها، اتصال شبکه لازم است.';
        pill.textContent = 'آفلاین';
        pill.classList.add('is-warn');
      } else if (!info) {
        lbl.textContent = '🔑 کلید هوش مصنوعی تنظیم نشده — برای حل دقیق تمرین‌ها کلید خود را در تنظیمات وارد کنید.';
        pill.textContent = 'نیاز به کلید API';
        pill.classList.add('is-warn');
      } else {
        lbl.textContent = '🎯 حل تخصصی و دیداری تمرین‌ها و فعالیت‌های کتاب درسی (پاسخ کامل و بدون محدودیت)';
        pill.textContent = info.provider === 'gemini'
          ? (this.discoveredGeminiModel ? `Vision · ${this.discoveredGeminiModel}` : 'Vision · تشخیص خودکار مدل')
          : `${info.name}`;
        pill.classList.add('is-ok');
      }
    }
  };

  window.V980TeachAiEngine = V980TeachAiEngine;
  window.V971TeachAiEngine = V980TeachAiEngine;

  function openAiKeySettingsPanel() {
    try {
      if (typeof window.showView === 'function') {
        window.showView('backup');
      } else {
        const navBtn = document.querySelector('[onclick*="settingsView"], [data-view="settingsView"]');
        if (navBtn) navBtn.click();
      }
      setTimeout(() => {
        const aiBtn = document.querySelector('[data-settab="ai"], [onclick*="setPane-ai"], #setTabBtn-ai');
        if (aiBtn) aiBtn.click();
        const aiPane = document.getElementById('setPane-ai') || document.getElementById('centralAiApiKeyInput');
        if (aiPane && typeof aiPane.scrollIntoView === 'function') {
          aiPane.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 220);
    } catch (_) {}
  }
  window.openV980AiSettings = openAiKeySettingsPanel;

  function buildGuidanceCardHtml(err) {
    const code = err?.code || '';
    let title = '⚠️ خطا در ارتباط با سرویس هوش مصنوعی';
    let body = err?.message || 'امکان دریافت پاسخ از هوش مصنوعی فراهم نشد.';
    let showSettingsBtn = false;

    if (code === 'OFFLINE') {
      title = '📡 اتصال اینترنت برقرار نیست';
      body = 'برای جلوگیری از تولید پاسخ‌های بی‌ربط و اشتباه آفلاین، حل تمرین‌ها فقط با هوش مصنوعی دیداری انجام می‌شود. لطفاً اتصال اینترنت دستگاه خود را برقرار کرده و دوباره روی «✨ حل تمرین‌ها و فعالیت‌های این صفحه» بزنید.';
    } else if (code === 'NO_KEY') {
      title = '🔑 کلید هوش مصنوعی تنظیم نشده است';
      body = 'برای حل دقیق و دیداری تمرین‌ها و فعالیت‌های کتاب، لطفاً یک کلید معتبر (جمنای AIza یا AQ.، OpenRouter با sk-or-، Groq با gsk_ یا OpenAI/DeepSeek با sk-) در بخش تنظیمات برنامه وارد کنید.';
      showSettingsBtn = true;
    } else if (code === 'INVALID_KEY') {
      title = '🔐 کلید هوش مصنوعی نامعتبر یا منقضی است';
      body = `کلید ثبت‌شده توسط سرویس هوش مصنوعی تأیید نشد (${err?.message || 'کلید نامعتبر'}). لطفاً کلید خود را در بخش تنظیمات بررسی یا جایگزین کنید.`;
      showSettingsBtn = true;
    } else if (code === 'QUOTA_429') {
      title = '⏳ سهمیه مدل‌های فعال موقتاً تکمیل شده است';
      body = 'سیستم به‌صورت خودکار تمام مدل‌های فعال موجود را بررسی کرد اما سهمیه درخواست‌های کلید شما در این لحظه پر شده است. لطفاً چند دقیقه دیگر دوباره تلاش کنید یا کلید دیگری در تنظیمات وارد نمایید.';
      showSettingsBtn = true;
    } else if (code === 'NETWORK_ERROR') {
      title = '🌐 خطا در اتصال شبکه به سرور هوش مصنوعی';
      body = 'ارتباط با سرور هوش مصنوعی برقرار نشد. لطفاً وضعیت اینترنت یا فیلترشکن دستگاه را بررسی کرده و دوباره تلاش کنید.';
    } else {
      showSettingsBtn = true;
    }

    return `
      <div class="v980-info-card is-warn" dir="rtl">
        <div style="font-weight:900;font-size:14px;margin-bottom:6px">${safeEsc(title)}</div>
        <div style="white-space:pre-wrap;line-height:1.9">${safeEsc(body)}</div>
        <div class="v980-info-actions">
          ${showSettingsBtn ? `<button type="button" class="btn primary btn-sm" onclick="window.openV980AiSettings()">⚙️ رفتن به تنظیمات کلید هوش مصنوعی</button>` : ''}
          <button type="button" class="btn soft btn-sm" onclick="TeachAssistant.autoSolveAndPreparePage()">🔄 تلاش مجدد</button>
        </div>
      </div>
    `;
  }

  /* ==========================================================================
     تصویربرداری باکیفیت از صفحه فعلی + استخراج متن صفحه فعلی و صفحات مجاور
     ========================================================================== */
  async function getPdfInstanceSafe(TA) {
    let pdfDoc = TA._pdfInstance || window.ExamApp?.pdfDoc || null;
    if (!pdfDoc && window.pdfjsLib) {
      try {
        const buf = TA._pdfBufferCache || (typeof window.loadBookPdfAsset === 'function' ? await window.loadBookPdfAsset(getAppDb()?.cachedBook?.id) : null);
        if (buf) {
          TA._pdfBufferCache = buf;
          const cfg = typeof TA.getPdfDocumentConfig === 'function' ? TA.getPdfDocumentConfig(buf) : { data: buf };
          pdfDoc = await window.pdfjsLib.getDocument(cfg).promise;
          TA._pdfInstance = pdfDoc;
          if (window.ExamApp && !window.ExamApp.pdfDoc) window.ExamApp.pdfDoc = pdfDoc;
        }
      } catch (_) {}
    }
    return pdfDoc;
  }

  async function extractCleanTextFromPdfPage(TA, pdfDoc, pageNum) {
    const key = String(pageNum);
    let raw = getAppDb()?.cachedBook?.pages?.[key] || '';
    if (!raw && pdfDoc && pageNum >= 1 && pageNum <= pdfDoc.numPages) {
      try {
        const page = await pdfDoc.getPage(pageNum);
        const tc = await page.getTextContent();
        if (typeof TA.cleanPersianPdfText === 'function') {
          raw = TA.cleanPersianPdfText(tc.items);
        } else {
          raw = (tc.items || []).map(it => it.str || '').join(' ');
        }
        if (raw && getAppDb()?.cachedBook) {
          if (!(getAppDb() || {}).cachedBook.pages) (getAppDb() || {}).cachedBook.pages = {};
          (getAppDb() || {}).cachedBook.pages[key] = raw;
        }
      } catch (_) {}
    }
    if (window.V970TextNormalizer && typeof window.V970TextNormalizer.normalizeText === 'function') {
      return window.V970TextNormalizer.normalizeText(raw || '');
    }
    return String(raw || '').trim();
  }

  async function captureHighQualityPageAndContext(TA, targetPageNo, opts = {}) {
    const pNo = Math.max(1, Number(targetPageNo || TA.currentPage || window._teacherPdfPage || 1));
    const pdfDoc = await getPdfInstanceSafe(TA);
    let pageImg = null;
    let currentText = '';
    const adjacentBlocks = [];
    const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : null;
    const includeFullLesson = opts.includeFullLesson !== false;

    const LESSON_START_RE = /(?:^|\n|\s)(?:درس\s*(?:اول|دوم|سوم|چهارم|پنجم|ششم|هفتم|هشتم|نهم|دهم|یازدهم|دوازدهم|سیزدهم|چهاردهم|پانزدهم|شانزدهم|هفدهم|هجدهم|نوزدهم|بیستم|[۰-۹0-9]{1,2})|فصل\s*(?:اول|دوم|سوم|چهارم|پنجم|ششم|هفتم|هشتم|نهم|دهم|[۰-۹0-9]{1,2}))/;

    const compressCanvasSmartV993 = (srcCanvas, maxW = 1024, maxB64Len = 280000) => {
      const sc = Math.min(1, maxW / Math.max(1, srcCanvas.width));
      const tmp = document.createElement('canvas');
      tmp.width = Math.max(1, Math.round(srcCanvas.width * sc));
      tmp.height = Math.max(1, Math.round(srcCanvas.height * sc));
      const tctx = tmp.getContext('2d');
      tctx.fillStyle = '#FFFFFF';
      tctx.fillRect(0, 0, tmp.width, tmp.height);
      tctx.drawImage(srcCanvas, 0, 0, tmp.width, tmp.height);
      let dataUrl = tmp.toDataURL('image/jpeg', 0.72);
      if (dataUrl.length > maxB64Len) dataUrl = tmp.toDataURL('image/jpeg', 0.60);
      if (dataUrl.length > maxB64Len) dataUrl = tmp.toDataURL('image/jpeg', 0.48);
      return { mimeType: 'image/jpeg', base64: dataUrl.split(',')[1], dataUrl };
    };

    const renderPdfPageCompressed = async (pageNum, maxW = 780, maxB64Len = 115000) => {
      if (!pdfDoc || pageNum < 1 || pageNum > pdfDoc.numPages) return null;
      try {
        const pg = await pdfDoc.getPage(pageNum);
        const bvp = pg.getViewport({ scale: 1.0 });
        const sc = Math.min(1.4, Math.max(0.9, maxW / Math.max(1, bvp.width)));
        const vp = pg.getViewport({ scale: sc });
        const c = document.createElement('canvas');
        c.width = Math.floor(vp.width);
        c.height = Math.floor(vp.height);
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, c.width, c.height);
        try { ctx.direction = 'ltr'; } catch (_) {}
        await pg.render({ canvasContext: ctx, viewport: vp }).promise;
        return compressCanvasSmartV993(c, maxW, maxB64Len);
      } catch (_) {
        return null;
      }
    };

    if (pdfDoc && pNo >= 1 && pNo <= pdfDoc.numPages) {
      pageImg = await renderPdfPageCompressed(pNo, 1024, 280000);
      currentText = await extractCleanTextFromPdfPage(TA, pdfDoc, pNo);
    } else {
      currentText = await extractCleanTextFromPdfPage(TA, null, pNo);
    }

    // اگر تصویر از pdfDoc گرفته نشد، از بوم فعلی به‌صورت کم‌حجم و بهینه بگیر
    if (!pageImg) {
      const canvas = document.getElementById('teacherPdfCanvas');
      if (canvas && canvas.style.display !== 'none' && canvas.width > 10 && canvas.height > 10) {
        try {
          pageImg = compressCanvasSmartV993(canvas, 1024, 280000);
        } catch (_) {}
      }
    }

    // v9.9.9: خوانش هوشمند کل درس از صفحات قبلی (تا ۶ صفحه قبل؛ با تشخیص خودکار ابتدای درس و کش دائمی)
    if (includeFullLesson && pdfDoc && pNo > 1) {
      const maxLookback = Math.min(6, pNo - 1);
      const foundMap = {};
      const needOcrPages = [];

      for (let off = 1; off <= maxLookback; off++) {
        const prevP = pNo - off;
        const txt = await extractCleanTextFromPdfPage(TA, pdfDoc, prevP);
        if (txt && txt.length >= 45) {
          foundMap[prevP] = txt;
          if (LESSON_START_RE.test(txt)) break;
        } else {
          needOcrPages.push(prevP);
        }
      }

      // اگر کتاب اسکن‌شده (تصویری) است و صفحات قبلی در کش نیستند، در دسته‌های ۳تایی موازی OCR کن تا ابتدای درس پیدا شود
      const canBatchOcr = needOcrPages.length > 0
        && window.UnifiedAiEngine
        && typeof window.UnifiedAiEngine.ocrBookPages === 'function'
        && window.UnifiedAiEngine.isDefaultProxyEnabled();

      if (canBatchOcr) {
        let hitLessonStart = Object.values(foundMap).some(t => LESSON_START_RE.test(t));
        const batches = [];
        for (let i = 0; i < needOcrPages.length; i += 3) {
          batches.push(needOcrPages.slice(i, i + 3));
        }

        let cacheDirty = false;
        for (const batchNums of batches) {
          if (hitLessonStart) break;
          const minP = Math.min(...batchNums);
          const maxP = Math.max(...batchNums);
          if (onProgress) {
            onProgress(minP === maxP
              ? `📖 در حال خواندن متن درس از صفحه ${safeFa(minP)} برای تطابق ۱۰۰٪ با کتاب...`
              : `📖 در حال خواندن متن درس از صفحات ${safeFa(minP)} تا ${safeFa(maxP)} برای تطابق ۱۰۰٪ با کتاب...`);
          }
          const payloadPages = [];
          for (const pgNo of batchNums) {
            const img = await renderPdfPageCompressed(pgNo, 780, 110000);
            if (img && img.base64) {
              payloadPages.push({ pageNo: pgNo, mimeType: img.mimeType, base64: img.base64 });
            }
          }
          if (!payloadPages.length) break;

          const ocrRes = await window.UnifiedAiEngine.ocrBookPages(payloadPages);
          if (!ocrRes || !ocrRes.ok || !ocrRes.pages) break;

          const _adb = getAppDb();
          if (_adb && _adb.cachedBook && !_adb.cachedBook.pages) _adb.cachedBook.pages = {};

          for (const pgNo of batchNums) {
            const rawExtracted = String(ocrRes.pages[String(pgNo)] || '').trim();
            if (rawExtracted.length >= 25) {
              const normTxt = window.V970TextNormalizer
                ? window.V970TextNormalizer.normalizeText(rawExtracted)
                : rawExtracted;
              foundMap[pgNo] = normTxt;
              if (_adb && _adb.cachedBook && _adb.cachedBook.pages) {
                _adb.cachedBook.pages[String(pgNo)] = normTxt;
                cacheDirty = true;
              }
              if (LESSON_START_RE.test(normTxt)) {
                hitLessonStart = true;
              }
            }
          }
        }
        if (cacheDirty && typeof window.savePersistent === 'function') {
          try { window.savePersistent(); } catch (_) {}
        }
      }

      // مرتب‌سازی صفحات درس از ابتدای درس تا صفحه قبل از صفحه فعلی
      const collectedDesc = [];
      for (let off = 1; off <= maxLookback; off++) {
        const prevP = pNo - off;
        if (foundMap[prevP]) {
          collectedDesc.push({ pageNo: prevP, text: foundMap[prevP] });
          if (LESSON_START_RE.test(foundMap[prevP])) break;
        }
      }
      collectedDesc.reverse().forEach(item => adjacentBlocks.push(item));
    }

    if (!currentText) {
      const cachedVal = document.getElementById('cachedPageText')?.value || '';
      currentText = window.V970TextNormalizer ? window.V970TextNormalizer.normalizeText(cachedVal) : cachedVal.trim();
    }

    const cachedInp = document.getElementById('cachedPageText');
    if (cachedInp && currentText) cachedInp.value = currentText;

    return {
      pageNo: pNo,
      pageImg,
      currentText,
      adjacentBlocks,
      bookName: getAppDb()?.cachedBook?.name || window.ExamApp?.state?.header?.subject || 'کتاب درسی'
    };
  }

  /* ==========================================================================
     ساختار پرامپت سیستم دقیق + رندر تمام‌عرض و بدون محدودیت پاسخ‌ها
     ========================================================================== */
  const SYSTEM_PROMPT_SOLVE = `تو معلم رسمی، دقیق و متخصص کتاب‌های درسی ایران (پایه اول ابتدایی تا دوازدهم متوسطه در تمام رشته‌ها و دروس) هستی.
مأموریت تو حل دقیق و کامل پرسش‌ها، فعالیت‌ها، تمرین‌ها، «کار در کلاس»، «خودت را امتحان کن»، «فکر کنید»، «گفت‌وگو کنید»، «پژوهش» و تکالیف موجود در تصویر صفحه کتاب است.

قوانین قطعی و غیرقابل نقض:
1. مرجع اصلی تشخیص تمرین‌ها، «تصویر باکیفیت صفحه فعلی کتاب» است؛ به نمودارها، شکل‌ها، جدول‌ها، فرمول‌ها و متن‌های داخل تصویر دقیق توجه کن.
2. اگر «متن کامل همین درس (صفحات قبلی کتاب)» در پیام آورده شده است، پاسخ هر سؤال را منحصراً و دقیقاً از عبارات، تیترها، شمارش‌ها، آیات و کلیدواژه‌های همان متن درس استخراج کن و هرگز مطالب پایه‌های دیگر (مثل دین و زندگی دبیرستان به‌جای پیام‌های آسمان متوسطه اول) یا دانش عمومی خارج از کتاب را جایگزین متن کتاب نکن.
3. فقط پرسش‌ها، فعالیت‌ها، تمرین‌ها، «کار در کلاس» و «خودت را امتحان کن» موجود در تصویر صفحه را به‌صورت شماره‌بندی‌شده و دقیق حل کن.
4. هرگز متن درس، داستان، شعر یا کادرهای دیگر همان صفحه (مثل کادر «پیشنهاد» یا «بیشتر بدانیم») را به اشتباه به‌جای جواب سؤالات «خودت را امتحان کن» یا «فعالیت» کپی نکن؛ پاسخ هر سؤال را دقیقاً مطابق مفاهیم علمی کتاب درسی رسمی آموزش و پرورش ایران بنویس و هیچ علامت ستاره (**) یا مارک‌داون خام داخل متن نگذار.
5. اگر در تصویر این صفحه هیچ تمرین، فعالیت، «کار در کلاس»، «خودت را امتحان کن» یا پرسشی وجود ندارد (مثلاً صفحه فقط متن داستان، فهرست، عنوان فصل یا تصویر تزئینی بدون سؤال است)، صریحاً مقدار "hasExercises" را false بگذار، آرایه "activities" را خالی ([]) برگردان و در "noExerciseMessage" بنویس: «در این صفحه هیچ تمرین، فعالیت یا پرسشی یافت نشد.»
6. پاسخ هر تمرین را کاملاً کامل، تشریحی، گام‌به‌گام و بدون هیچ‌گونه محدودیت در طول متن یا خلاصه‌سازی بنویس (چه یک‌خطی کوتاه باشد و چه چند پاراگراف مفصل).
7. هرگز جدول (نه Markdown و نه HTML) نساز؛ همه پاسخ‌ها را به صورت متن روان و خوانای فارسی بنویس.
8. فقط یک JSON معتبر با ساختار زیر برگردان (بدون هیچ توضیح اضافی بیرون JSON):
{
  "hasExercises": true,
  "noExerciseMessage": "",
  "subject": "نام درس تشخیص‌داده‌شده",
  "activities": [
    {
      "number": 1,
      "title": "عنوان دقیق تمرین یا فعالیت (مثلاً فعالیت ۱، کار در کلاس، خودت را امتحان کن، تمرین ۲)",
      "promptText": "صورت کامل و دقیق پرسش یا تمرین",
      "solution": "پاسخ کامل، دقیق، مرحله‌به‌مرحله و بدون محدودیت طول متن"
    }
  ],
  "goldenTips": ["نکته آموزشی کوتاه مرتبط (در صورت نیاز)"],
  "questions": [
    {
      "type": "تشریحی",
      "q": "سؤال خط‌به‌خط آموزشی از همین صفحه",
      "a": "پاسخ کامل"
    }
  ]
}`;

  function parseAiSolveResponse(rawText, pageRef, customPrompt) {
    rawText = String(rawText || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    let parsed = null;
    if (typeof window.extractValidJsonFromAiText === 'function') {
      try { parsed = window.extractValidJsonFromAiText(rawText, 'object'); } catch (_) {}
    }
    if (!parsed) {
      try {
        const cleaned = String(rawText || '').replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
        const firstBrace = cleaned.indexOf('{');
        const lastBrace = cleaned.lastIndexOf('}');
        if (firstBrace !== -1 && lastBrace > firstBrace) {
          parsed = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
        }
      } catch (_) {}
    }

    if (parsed && typeof parsed === 'object') {
      const hasEx = parsed.hasExercises !== false;
      const acts = Array.isArray(parsed.activities) ? parsed.activities : [];
      if (!hasEx && acts.length === 0) {
        return {
          hasExercises: false,
          noExerciseMessage: cleanDisplayText(parsed.noExerciseMessage || `در ${pageRef} هیچ تمرین، فعالیت یا پرسشی یافت نشد.`),
          subjectLabel: cleanDisplayText(parsed.subject || ''),
          activities: [],
          goldenTips: Array.isArray(parsed.goldenTips) ? parsed.goldenTips.map(cleanDisplayText).filter(Boolean) : [],
          questions: Array.isArray(parsed.questions) ? parsed.questions : []
        };
      }
      return {
        hasExercises: acts.length > 0,
        noExerciseMessage: acts.length ? '' : cleanDisplayText(parsed.noExerciseMessage || `در ${pageRef} هیچ تمرین، فعالیت یا پرسشی یافت نشد.`),
        subjectLabel: cleanDisplayText(parsed.subject || ''),
        activities: acts.map((a, idx) => ({
          number: a.number || (idx + 1),
          title: cleanDisplayText(a.title || `تمرین ${safeFa(idx + 1)}`),
          promptText: cleanDisplayText(a.promptText || a.question || ''),
          solution: cleanDisplayText(a.solution || a.answer || a.a || ''),
          evidence: pageRef
        })).filter(x => x.solution),
        goldenTips: Array.isArray(parsed.goldenTips) ? parsed.goldenTips.map(cleanDisplayText).filter(Boolean) : [],
        questions: Array.isArray(parsed.questions) ? parsed.questions.map(q => ({
          type: cleanDisplayText(q.type || 'تشریحی'),
          pageRef,
          q: cleanDisplayText(q.q || q.question || ''),
          options: Array.isArray(q.options) && q.options.length >= 2 ? q.options.map(cleanDisplayText) : null,
          a: cleanDisplayText(q.a || q.answer || '')
        })).filter(q => q.q && q.a) : []
      };
    }

    // اگر پاسخ مدل به صورت متن کامل بدون JSON برگشت، تمام متن را بدون برش حفظ کن
    const plain = cleanDisplayText(rawText || '');
    if (/هیچ تمرین|تمرینی یافت نشد|فعالیتی وجود ندارد|پرسشی یافت نشد/.test(plain) && plain.length < 220) {
      return {
        hasExercises: false,
        noExerciseMessage: plain,
        subjectLabel: '',
        activities: [],
        goldenTips: [],
        questions: []
      };
    }

    // تفکیک هوشمند پاسخ‌های شماره‌دار به کارت‌های مجزا و تمیز (در صورت بازگشت متن غیرJSON)
    if (plain) {
      const splitItems = plain.split(/(?=^|\n)(?=(?:[۰-۹0-9]+[\.\)\-]|تمرین\s*[۰-۹0-9]+|پرسش\s*[۰-۹0-9]+|فعالیت\s*[۰-۹0-9]+|پیشنهاد\s*[۰-۹0-9]+))/m)
        .map(x => x.trim())
        .filter(x => x.length >= 12);
      if (splitItems.length >= 2) {
        return {
          hasExercises: true,
          noExerciseMessage: '',
          subjectLabel: '',
          activities: splitItems.map((chunk, i) => {
            const firstNl = chunk.indexOf('\n');
            const head = firstNl > 0 && firstNl < 110 ? chunk.slice(0, firstNl).trim() : `تمرین و فعالیت ${safeFa(i + 1)}`;
            const body = firstNl > 0 && firstNl < 110 ? chunk.slice(firstNl + 1).trim() : chunk;
            return {
              number: i + 1,
              title: cleanDisplayText(head),
              promptText: '',
              solution: cleanDisplayText(body || chunk),
              evidence: pageRef
            };
          }),
          goldenTips: [],
          questions: []
        };
      }
    }

    return {
      hasExercises: Boolean(plain),
      noExerciseMessage: plain ? '' : `در ${pageRef} هیچ تمرین، فعالیت یا پرسشی یافت نشد.`,
      subjectLabel: '',
      activities: plain ? [{
        number: 1,
        title: customPrompt ? `حل تمرین اختصاصی — ${pageRef}` : `پاسخ تمرین‌ها و فعالیت‌های ${pageRef}`,
        promptText: cleanDisplayText(customPrompt || ''),
        solution: plain,
        evidence: pageRef
      }] : [],
      goldenTips: [],
      questions: []
    };
  }

  function applyV980TeachUpgrade() {
    if (!window.TeachAssistant) return;
    const TA = window.TeachAssistant;

    // ۱. دکمه واحد و شیک در بخش آموزش و حذف دکمه‌های پراکنده اضافی
    const btnMain = document.getElementById('btnAutoSolveEverything');
    if (btnMain) {
      btnMain.classList.add('v980-unified-solve-btn');
      if (!btnMain.disabled) {
        btnMain.textContent = UNIFIED_SOLVE_BTN_LABEL;
      }
    }
    const btnBatch = document.getElementById('btnAnalyzeFullLesson');
    if (btnBatch) {
      btnBatch.style.display = 'none';
      btnBatch.setAttribute('aria-hidden', 'true');
    }

    const wb = document.getElementById('v970TeachWorkbenchCard');
    if (wb && !document.getElementById('v971TeachAiStatusStrip')) {
      wb.insertAdjacentHTML('afterbegin', `<div id="v971TeachAiStatusStrip" class="v980-ai-status-strip"></div>`);
    }
    V980TeachAiEngine.updateStatusStripUI();

    // ۲. اتصال تابع اصلی حل تمرین‌ها و فعالیت‌های صفحه به موتور Vision + صفحات مجاور
    TA.autoSolveAndPreparePage = async function(targetPageNo = null, silent = false) {
      if (typeof this.ensureLibraryStructure === 'function') this.ensureLibraryStructure();
      const liveInpPage = Number(document.getElementById('teachPageInput')?.value || document.getElementById('teachPageRange')?.value || 0);
      const pageNo = Math.max(1, Number(targetPageNo || window._teacherPdfPage || liveInpPage || this.currentPage || 1));
      const pageRef = window.V970TextNormalizer ? window.V970TextNormalizer.cleanPageRef(pageNo) : `صفحه ${safeFa(pageNo)}`;
      const customQ = (document.getElementById('customExerciseText')?.value || '').trim();
      const box = document.getElementById('activitiesSolutionBox');
      const progBox = document.getElementById('autoSolveLiveProgressBox');
      const btn = document.getElementById('btnAutoSolveEverything');

      if (btn) {
        btn.disabled = true;
        btn.textContent = `⏳ در حال بررسی متن درس و تمرین‌های ${pageRef}...`;
      }
      if (progBox) {
        progBox.style.display = 'block';
        progBox.textContent = `📖 در حال آماده‌سازی ${pageRef} و بررسی صفحات قبلی درس...`;
      }
      if (!silent && window.DamProgress) {
        window.DamProgress.start({
          title: `حل تمرین‌ها و فعالیت‌های ${pageRef}`,
          stage: 'در حال آماده‌سازی تصویر و متن درس...',
          estimatedSec: 18,
          steps: ['بررسی تصویر و متن صفحه', 'تحلیل و پاسخ‌گویی هوش مصنوعی', 'چیدمان کارت‌های پاسخ'],
          cancellable: true
        });
      }

      const ctx = await captureHighQualityPageAndContext(this, pageNo, {
        includeFullLesson: true,
        onProgress: (msg) => {
          if (progBox) {
            progBox.style.display = 'block';
            progBox.textContent = msg;
          }
        }
      });
      if (!ctx.pageImg && !ctx.currentText && !customQ) {
        if (!silent && window.DamProgress) window.DamProgress.hide();
        if (btn) {
          btn.disabled = false;
          btn.textContent = UNIFIED_SOLVE_BTN_LABEL;
        }
        if (progBox) progBox.style.display = 'none';
        if (!silent && typeof window.toast === 'function') {
          window.toast('ابتدا فایل PDF کتاب را انتخاب کنید یا صورت تمرین را بنویسید.');
        }
        return false;
      }

      const lessonRangeNote = ctx.adjacentBlocks.length
        ? ` (بر اساس متن درس در صفحات ${safeFa(ctx.adjacentBlocks[0].pageNo)} تا ${safeFa(ctx.adjacentBlocks[ctx.adjacentBlocks.length - 1].pageNo)})`
        : '';
      if (progBox) {
        progBox.style.display = 'block';
        progBox.textContent = `🧠 در حال حل دقیق تمرین‌های ${pageRef}${lessonRangeNote}...`;
      }
      if (!silent && window.DamProgress) {
        window.DamProgress.update(45, `در حال حل دقیق تمرین‌های ${pageRef}...`, 1);
      }

      try {
        const lessonContextForDetect = ctx.adjacentBlocks.map(b => b.text).join('\n').slice(0, 1200);
        const subjectObj = window.V970CurriculumKB
          ? window.V970CurriculumKB.detectSubject(`${ctx.currentText}\n${lessonContextForDetect}\n${customQ}`, ctx.bookName)
          : { label: ctx.bookName || 'کتاب درسی' };

        const adjText = ctx.adjacentBlocks.length
          ? ctx.adjacentBlocks.map(b => `--- متن صفحه ${safeFa(b.pageNo)} از همین درس ---\n${b.text}`).join('\n\n').slice(0, 8800)
          : '';

        const userPrompt = [
          `کتاب: ${ctx.bookName} | درس احتمالی: ${subjectObj.label} | موقعیت فعلی: ${pageRef}`,
          adjText ? `=== متن کامل همین درس (استخراج‌شده از صفحات قبلی همین کتاب درسی) ===\n${adjText}` : '',
          ctx.pageImg ? 'تصویر باکیفیت صفحه فعلی پیوست شده است؛ تمام تمرین‌ها، فعالیت‌ها، «کار در کلاس» و «خودت را امتحان کن» را مستقیماً از روی تصویر صفحه بخوان و شماره‌بندی کن.' : '',
          ctx.currentText ? `متن استخراج‌شده ${pageRef} (کمکی):\n${ctx.currentText.slice(0, 2200)}` : '',
          customQ ? `تمرین یا پرسش اختصاصی که معلم نوشته است (پاسخ منحصراً مطابق «متن کامل همین درس» بالا باشد):\n${customQ}` : 'فقط تمرین‌ها، فعالیت‌ها، کار در کلاس، خودت را امتحان کن و پیشنهادهای موجود در تصویر همین صفحه را شماره‌بندی کن و پاسخ هر کدام را منحصراً و دقیقاً بر اساس «متن کامل همین درس» که بالا آورده شده (با همان عبارات، تیترها و کلیدواژه‌های کتاب درسی) بنویس.'
        ].filter(Boolean).join('\n\n');

        const aiRes = await V980TeachAiEngine.callVisionAI(
          userPrompt,
          ctx.pageImg ? [ctx.pageImg] : [],
          null,
          SYSTEM_PROMPT_SOLVE
        );

        if (aiRes && aiRes.extractedMainText && String(aiRes.extractedMainText).length >= 25) {
          const _cdb = getAppDb();
          if (_cdb && _cdb.cachedBook) {
            if (!_cdb.cachedBook.pages) _cdb.cachedBook.pages = {};
            if (!_cdb.cachedBook.pages[String(pageNo)] || _cdb.cachedBook.pages[String(pageNo)].length < 25) {
              _cdb.cachedBook.pages[String(pageNo)] = window.V970TextNormalizer
                ? window.V970TextNormalizer.normalizeText(aiRes.extractedMainText)
                : String(aiRes.extractedMainText).trim();
            }
          }
        }
        const parsed = parseAiSolveResponse(aiRes.text, pageRef, customQ);
        const finalSubject = parsed.subjectLabel || subjectObj.label;

        const _adb = getAppDb();
        if (_adb) {
          if (!_adb.cachedBook) _adb.cachedBook = { name: ctx.bookName, solvedActivities: {}, extractedBank: [] };
          if (!_adb.cachedBook.solvedActivities) _adb.cachedBook.solvedActivities = {};
          if (!_adb.cachedBook.v970GoldenTips) _adb.cachedBook.v970GoldenTips = {};
          if (!_adb.cachedBook.v980PageMeta) _adb.cachedBook.v980PageMeta = {};
          if (!Array.isArray(_adb.cachedBook.extractedBank)) _adb.cachedBook.extractedBank = [];
        }

        const enrichedActs = parsed.activities.map((a, idx) => ({
          ...a,
          number: a.number || (idx + 1),
          subjectLabel: finalSubject,
          modelUsed: aiRes.model || '',
          usedVision: Boolean(aiRes.usedVision),
          mode: 'online_vision_ai'
        }));

        (getAppDb() || {}).cachedBook.solvedActivities[String(pageNo)] = enrichedActs;
        (getAppDb() || {}).cachedBook.v970GoldenTips[String(pageNo)] = parsed.goldenTips || [];
        (getAppDb() || {}).cachedBook.v980PageMeta[String(pageNo)] = {
          hasExercises: parsed.hasExercises,
          noExerciseMessage: parsed.noExerciseMessage || '',
          modelUsed: aiRes.model || '',
          usedVision: Boolean(aiRes.usedVision),
          updatedAt: Date.now()
        };

        if (Array.isArray(parsed.questions) && parsed.questions.length) {
          (getAppDb() || {}).cachedBook.extractedBank = (getAppDb() || {}).cachedBook.extractedBank.filter(x => Number(x.page) !== pageNo);
          parsed.questions.slice().reverse().forEach(q => {
            (getAppDb() || {}).cachedBook.extractedBank.unshift({
              id: typeof window.uid === 'function' ? window.uid() : ('q_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)),
              page: pageNo,
              type: q.type || 'تشریحی',
              q: q.q,
              options: q.options || null,
              a: q.a,
              diff: q.type || 'تشریحی'
            });
          });
        }

        this.currentPage = pageNo;
        if (typeof this.syncActiveToLibrary === 'function') this.syncActiveToLibrary();
        if (typeof window.savePersistent === 'function') window.savePersistent();

        this.renderSavedPageActivities(pageNo);
        if (typeof this.renderExtractedBank === 'function') this.renderExtractedBank();

        if (progBox) {
          if (!parsed.hasExercises) {
            progBox.textContent = `ℹ️ بررسی ${pageRef} با مدل ${aiRes.model || 'AI'} انجام شد: در این صفحه تمرینی یافت نشد.`;
          } else {
            progBox.textContent = `✅ ${safeFa(enrichedActs.length)} تمرین و فعالیت در ${pageRef} با مدل ${aiRes.model || 'AI'} (${aiRes.usedVision ? 'دیداری Vision' : 'متنی'}) به‌طور کامل حل شد.`;
          }
        }
        if (!silent && window.DamProgress) window.DamProgress.done('پاسخ‌ها آماده شد ✅');
        if (!silent && typeof window.toast === 'function') {
          window.toast(parsed.hasExercises ? `✅ تمرین‌های ${pageRef} با موفقیت حل شد.` : `ℹ️ در ${pageRef} تمرینی یافت نشد.`);
        }
        return parsed;
      } catch (err) {
        if (!silent && window.DamProgress) window.DamProgress.hide();
        if (box) box.innerHTML = buildGuidanceCardHtml(err);
        if (progBox) {
          progBox.style.display = 'block';
          progBox.textContent = `⚠️ ${err?.message || 'امکان اتصال به هوش مصنوعی برقرار نشد.'}`;
        }
        if (!silent && typeof window.toast === 'function') {
          window.toast(err?.code === 'NO_KEY' ? 'لطفاً کلید هوش مصنوعی را در تنظیمات وارد کنید.' : (err?.message || 'خطا در اتصال به هوش مصنوعی'));
        }
        return false;
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.textContent = UNIFIED_SOLVE_BTN_LABEL;
        }
        V980TeachAiEngine.updateStatusStripUI();
      }
    };

    // ۳. رندر کارت‌های تمام‌عرض، راست‌به‌چپ، بدون جدول و بدون هیچ محدودیت طول متن
    TA.renderSavedPageActivities = function(pageNo) {
      const box = document.getElementById('activitiesSolutionBox');
      if (!box) return;
      const pNo = Math.max(1, Number(pageNo || this.currentPage || window._teacherPdfPage || 1));
      const pageRef = window.V970TextNormalizer ? window.V970TextNormalizer.cleanPageRef(pNo) : `صفحه ${safeFa(pNo)}`;
      const list = getAppDb()?.cachedBook?.solvedActivities?.[String(pNo)] || [];
      const tips = getAppDb()?.cachedBook?.v970GoldenTips?.[String(pNo)] || [];
      const meta = getAppDb()?.cachedBook?.v980PageMeta?.[String(pNo)] || null;

      if (!list.length) {
        if (meta && meta.hasExercises === false) {
          box.innerHTML = `
            <div class="v980-info-card is-empty" dir="rtl">
              <div style="font-weight:900;font-size:14px;margin-bottom:4px">ℹ️ در ${safeEsc(pageRef)} تمرینی یافت نشد</div>
              <div>${safeEsc(meta.noExerciseMessage || 'در این صفحه هیچ تمرین، فعالیت، «کار در کلاس» یا پرسشی وجود ندارد.')}</div>
            </div>
          `;
          return;
        }
        box.innerHTML = `
          <div class="v980-info-card" dir="rtl" style="text-align:center">
            <div style="font-size:13.5px;font-weight:800;color:#334155">برای حل دقیق و کامل تمرین‌ها و فعالیت‌های ${safeEsc(pageRef)}، روی دکمه <b>«${UNIFIED_SOLVE_BTN_LABEL}»</b> بزنید.</div>
          </div>
        `;
        return;
      }

      const cardsHtml = list.map((item, idx) => {
        const num = item.number || (idx + 1);
        const title = cleanDisplayText(item.title || `تمرین ${safeFa(num)}`);
        const prompt = item.promptText ? cleanDisplayText(item.promptText) : '';
        const sol = cleanDisplayText(item.solution || '');
        return `
          <article class="v980-sol-card" dir="rtl">
            <div class="v980-sol-card-head">
              <div class="v980-sol-title-wrap">
                <span class="v980-sol-num">${safeFa(num)}</span>
                <span class="v980-sol-title">${safeEsc(title)}</span>
              </div>
              <div class="v980-sol-badges">
                ${item.subjectLabel ? `<span class="v980-sol-badge">📘 ${safeEsc(item.subjectLabel)}</span>` : ''}
                ${item.modelUsed ? `<span class="v980-sol-badge model">🤖 ${safeEsc(item.modelUsed)}</span>` : ''}
                <span class="v980-sol-badge">${safeEsc(item.evidence || pageRef)}</span>
              </div>
            </div>
            ${prompt ? `<div class="v980-sol-prompt" dir="rtl">❓ ${safeEsc(prompt)}</div>` : ''}
            <div class="v980-sol-answer" dir="rtl">${safeEsc(sol)}</div>
          </article>
        `;
      }).join('');

      const tipsHtml = tips.length ? `
        <div class="v980-sol-card" dir="rtl" style="border-right-color:#0284C7 !important;border-color:#BAE6FD !important">
          <div style="font-size:13.5px;font-weight:900;color:#0369A1;margin-bottom:8px">⭐ نکات تکمیلی ${safeEsc(pageRef)}</div>
          ${tips.map((t, i) => `<div style="margin-bottom:6px;line-height:1.9;white-space:pre-wrap">• <b>نکته ${safeFa(i + 1)}:</b> ${safeEsc(cleanDisplayText(t))}</div>`).join('')}
        </div>
      ` : '';

      box.innerHTML = cardsHtml + tipsHtml;
    };

    // ۴. ارتقای پرسش آزاد درس با همان موتور پایدار Vision + صفحات مجاور و بدون پاسخ‌های بی‌ربط آفلاین
    TA.askImpromptu = async function() {
      const inp = document.getElementById('impromptuInp');
      const box = document.getElementById('impromptuResultBox');
      const qRaw = (inp?.value || '').trim();
      if (!qRaw) {
        if (typeof window.toast === 'function') window.toast('لطفاً پرسش یا تمرین خود را بنویسید.');
        return;
      }
      const pNo = Math.max(1, Number(this.currentPage || window._teacherPdfPage || 1));
      const pageRef = window.V970TextNormalizer ? window.V970TextNormalizer.cleanPageRef(pNo) : `صفحه ${safeFa(pNo)}`;
      if (box) {
        box.style.display = 'block';
        box.textContent = '⏳ در حال آماده‌سازی پاسخ فوری برای سر کلاس...';
      }
      if (window.DamProgress) {
        window.DamProgress.start({
          title: '⚡ پاسخ‌گوی فوری سر کلاس',
          stage: 'در حال پردازش سؤال با هوش مصنوعی...',
          estimatedSec: 10,
          cancellable: true
        });
      }

      try {
        let ctx = { bookName: '', currentText: '', adjacentBlocks: [], pageImg: null };
        try { ctx = await captureHighQualityPageAndContext(this, pNo); } catch (_) {}
        const adjText = (ctx.adjacentBlocks || []).map(b => `[صفحه ${safeFa(b.pageNo)}]: ${b.text}`).join('\n\n');
        const prompt = [
          ctx.bookName ? `کتاب بازشده در کلاس: ${ctx.bookName} (${pageRef})` : '',
          ctx.currentText ? `متن صفحه فعلی (در صورت ارتباط با سؤال):\n${ctx.currentText.slice(0, 2200)}` : '',
          adjText ? `متن صفحات مجاور:\n${adjText.slice(0, 1800)}` : '',
          `سؤال فوری دانش‌آموز سر کلاس:\n${qRaw}`,
          'به‌عنوان دستیار علمی معلم سر کلاس، پاسخ مستقیم، دقیق، روشن و قابل ارائه برای دانش‌آموز به فارسی روان بنویس (بدون مقدمه‌چینی اضافی و بدون جدول). اگر سؤال خارج از متن کتاب است نیز مستقیماً و علمی پاسخ بده.'
        ].filter(Boolean).join('\n\n');

        const aiRes = await V980TeachAiEngine.callVisionAI(prompt, ctx.pageImg ? [ctx.pageImg] : []);
        const answer = cleanDisplayText(aiRes.text);
        if (window.DamProgress) window.DamProgress.done('پاسخ آماده شد ✅');
        if (box) {
          box.style.display = 'block';
          box.innerHTML = `
            <div style="font-weight:900;color:#9A3412;margin-bottom:8px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px">
              <span>⚡ پاسخ فوری معلم</span>
              ${aiRes.model ? `<span class="v980-sol-badge model">🤖 ${safeEsc(aiRes.model)}</span>` : ''}
            </div>
            <div dir="rtl" style="white-space:pre-wrap;line-height:2;word-break:break-word">${safeEsc(answer)}</div>
          `;
        }
      } catch (err) {
        if (window.DamProgress) window.DamProgress.hide();
        if (box) {
          box.style.display = 'block';
          box.innerHTML = buildGuidanceCardHtml(err);
        }
      }
    };
  }

  function bootV980() {
    applyV980TeachUpgrade();
    const tv = document.getElementById('topVersion');
    if (tv) tv.textContent = `نسخه ${V980_VERSION_FA}`;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(bootV980, 420));
  } else {
    setTimeout(bootV980, 420);
  }
  setTimeout(bootV980, 1100);
  window.addEventListener('online', () => V980TeachAiEngine.updateStatusStripUI());
  window.addEventListener('offline', () => V980TeachAiEngine.updateStatusStripUI());
})();
;

/* --- Block #28 (id="v982UnifiedAiMasterEngine") --- */
(function() {
  'use strict';

  const V982_VERSION = '13.0.130';
  const V982_VERSION_FA = '۱۳.۰.۱۳۰';
  const MULTI_KEY_STORAGE = 'dam_ai_multi_keys_v950';
  const MODEL_CACHE_STORAGE = 'v982_ai_model_cache_map';
  const ENDPOINT_CACHE_STORAGE = 'v982_ai_endpoint_cache_map';

  window.APP_VERSION = V982_VERSION;

      function notifyToast(msg) {
    try { if (typeof toast === 'function') toast(msg); } catch (_) {}
  }

  function unwrapKeyString(val) {
    if (!val) return '';
    if (typeof val === 'string') {
      const s = val.trim();
      if (!s || s === '[object Object]' || s.includes('••••') || s === 'VAULT_KEY' || s === 'STORED_VAULT_KEY') return '';
      return s;
    }
    if (typeof val === 'object') {
      return unwrapKeyString(val.key || val.apiKey || val.value || '');
    }
    return '';
  }

  function keySignature(key) {
    const s = unwrapKeyString(key);
    if (!s) return '';
    return s.slice(0, 6) + '_' + s.slice(-6) + '_' + s.length;
  }

  function readJsonStorage(storageKey, fallback) {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function writeJsonStorage(storageKey, obj) {
    try { localStorage.setItem(storageKey, JSON.stringify(obj)); } catch (_) {}
  }

  function normalizeImageItem(imgInput) {
    if (!imgInput) return null;
    if (typeof imgInput === 'string') {
      const s = imgInput.trim();
      if (!s) return null;
      const m = s.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (m && m[2] && m[2].length > 24) return { mimeType: m[1], base64: m[2] };
      if (s.length > 32 && !s.startsWith('http')) return { mimeType: 'image/jpeg', base64: s };
      return null;
    }
    if (typeof imgInput === 'object') {
      const raw = String(imgInput.base64 || imgInput.dataUrl || '').trim();
      if (!raw) return null;
      const m = raw.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (m && m[2] && m[2].length > 24) {
        return { mimeType: imgInput.mimeType || m[1], base64: m[2] };
      }
      if (raw.length > 24) {
        return { mimeType: imgInput.mimeType || 'image/jpeg', base64: raw };
      }
    }
    return null;
  }

  /* ==========================================================================
     1. UNIFIED AI CORE ENGINE (Exact Exam-Builder Architecture + AQ. Vertex Express)
     ========================================================================== */
  const UnifiedAiEngine = {
    lastTestResult: null,

    getCachedModel(apiKey) {
      const sig = keySignature(apiKey);
      if (!sig) return null;
      const map = readJsonStorage(MODEL_CACHE_STORAGE, {});
      return map[sig] || null;
    },

    setCachedModel(apiKey, model) {
      const sig = keySignature(apiKey);
      if (!sig) return;
      const map = readJsonStorage(MODEL_CACHE_STORAGE, {});
      if (model) map[sig] = model;
      else delete map[sig];
      writeJsonStorage(MODEL_CACHE_STORAGE, map);
      try {
        if (model) localStorage.setItem('v980_cached_gemini_model', model);
        else localStorage.removeItem('v980_cached_gemini_model');
      } catch (_) {}
      if (window.ExamApp) window.ExamApp.discoveredGeminiModel = model || null;
      if (window.V980TeachAiEngine) window.V980TeachAiEngine.discoveredGeminiModel = model || null;
    },

    getCachedEndpointMode(apiKey) {
      const sig = keySignature(apiKey);
      if (!sig) return null;
      const map = readJsonStorage(ENDPOINT_CACHE_STORAGE, {});
      return map[sig] || null; // 'generativelanguage' | 'vertex_express'
    },

    setCachedEndpointMode(apiKey, mode) {
      const sig = keySignature(apiKey);
      if (!sig) return;
      const map = readJsonStorage(ENDPOINT_CACHE_STORAGE, {});
      if (mode) map[sig] = mode;
      else delete map[sig];
      writeJsonStorage(ENDPOINT_CACHE_STORAGE, map);
    },

    _gettingKey: false,
    getActiveKeyString() {
      if (this._gettingKey) return '';
      this._gettingKey = true;
      try {
      // 1. V950AiKeyPool (primary multi-key source of truth)
      try {
        if (window.V950AiKeyPool && typeof window.V950AiKeyPool.load === 'function') {
          window.V950AiKeyPool.load();
          const activeObj = window.V950AiKeyPool.keys[window.V950AiKeyPool.activeIndex] || window.V950AiKeyPool.keys[0];
          const fromPool = unwrapKeyString(activeObj);
          if (fromPool.length >= 10) return fromPool;
        }
      } catch (_) {}

      // 2. CentralAiEngine internal vault
      try {
        if (window.CentralAiEngine && typeof window.CentralAiEngine._getInternalKeyForFetch === 'function') {
          const fromVault = unwrapKeyString(window.CentralAiEngine._getInternalKeyForFetch());
          if (fromVault.length >= 10) return fromVault;
        }
      } catch (_) {}

      // 3. ExamApp state / input field
      try {
        const fromExam = unwrapKeyString(window.ExamApp?.state?.apiKey);
        if (fromExam.length >= 10) return fromExam;
        const fromField = unwrapKeyString(document.getElementById('apiKeyField')?.value);
        if (fromField.length >= 10) return fromField;
      } catch (_) {}

      // 4. Legacy localStorage keys
      const legacyKeys = ['danesh_gemini_api_key', 'central_ai_api_key', 'gemini_api_key', 'dam_ai_key_v1'];
      for (const lk of legacyKeys) {
        try {
          const v = unwrapKeyString(localStorage.getItem(lk));
          if (v.length >= 10) return v;
        } catch (_) {}
      }
      return '';
      } finally {
        this._gettingKey = false;
      }
    },

    detectProvider(rawKey) {
      const key = unwrapKeyString(rawKey);
      if (!key || key.length < 10) return null;

      if (key.startsWith('gsk_')) {
        return {
          provider: 'openai',
          id: 'groq',
          shortName: 'Groq AI ⚡',
          name: 'Groq AI ⚡',
          endpoint: 'https://api.groq.com/openai/v1/chat/completions',
          models: ['llama-3.3-70b-versatile', 'meta-llama/llama-4-scout-17b-16e-instruct'],
          visionModels: ['meta-llama/llama-4-scout-17b-16e-instruct'],
          supportsVision: true
        };
      }
      if (key.startsWith('sk-or-')) {
        return {
          provider: 'openai',
          id: 'openrouter',
          shortName: 'OpenRouter 🌐',
          name: 'OpenRouter 🌐',
          endpoint: 'https://openrouter.ai/api/v1/chat/completions',
          models: ['google/gemini-2.5-flash', 'google/gemini-2.0-flash-001', 'openai/gpt-4o-mini'],
          visionModels: ['google/gemini-2.5-flash', 'google/gemini-2.0-flash-001', 'openai/gpt-4o-mini'],
          supportsVision: true
        };
      }
      if (key.startsWith('sk-')) {
        const isOpenAi = key.startsWith('sk-proj-') || key.length > 48;
        return {
          provider: 'openai',
          id: isOpenAi ? 'openai' : 'deepseek',
          shortName: isOpenAi ? 'OpenAI 🧠' : 'DeepSeek / OpenAI 🧠',
          name: isOpenAi ? 'OpenAI Vision 🧠' : 'DeepSeek / OpenAI 🧠',
          endpoint: isOpenAi ? 'https://api.openai.com/v1/chat/completions' : 'https://api.deepseek.com/chat/completions',
          fallbackEndpoint: isOpenAi ? 'https://api.deepseek.com/chat/completions' : 'https://api.openai.com/v1/chat/completions',
          models: isOpenAi ? ['gpt-4o-mini', 'gpt-4o'] : ['deepseek-chat'],
          fallbackModels: isOpenAi ? ['deepseek-chat'] : ['gpt-4o-mini'],
          visionModels: ['gpt-4o-mini', 'gpt-4o'],
          supportsVision: isOpenAi
        };
      }

      const cachedModel = this.getCachedModel(key);
      const isVertexExpress = key.startsWith('AQ.');
      return {
        provider: 'gemini',
        id: isVertexExpress ? 'vertex_gemini' : 'gemini',
        isVertexExpress,
        shortName: isVertexExpress ? 'Google Gemini / Vertex (AQ) ✨' : 'Google Gemini ✨',
        name: cachedModel
          ? `${isVertexExpress ? 'Google Gemini (Vertex)' : 'Google Gemini'} (${cachedModel} ✅)`
          : `${isVertexExpress ? 'Google Gemini / Vertex (AQ)' : 'Google Gemini'} (تشخیص خودکار مدل فعال ✅)`,
        supportsVision: true
      };
    },

    async fetchAvailableGeminiModels(apiKey) {
      const key = unwrapKeyString(apiKey);
      const url = 'https://generativelanguage.googleapis.com/v1beta/models';
      let res;
      try {
        res = await fetch(url, { headers: { 'x-goog-api-key': key } });
      } catch (_) {
        const e = new Error('خطا در اتصال اینترنت یا فیلترشکن هنگام ارتباط با سرور جمنای.');
        e.code = 'NETWORK_ERROR';
        throw e;
      }

      let data = {};
      try { data = await res.json(); } catch (_) {}

      if (!res.ok) {
        const msg = data.error?.message || `خطای سرور جمنای (کد ${res.status})`;
        const err = new Error(msg);
        err.status = res.status;
        if (res.status === 429 || /quota|rate.?limit|resource.?exhausted/i.test(msg)) {
          err.code = 'QUOTA_429';
        } else if (res.status === 400 || res.status === 401 || res.status === 403 || /API.?key|invalid|unauthorized|permission/i.test(msg)) {
          err.code = 'INVALID_KEY';
        } else {
          err.code = 'API_ERROR';
        }
        throw err;
      }

      const valid = (data.models || [])
        .filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map(m => String(m.name || '').replace(/^models\//, ''))
        .filter(name =>
          name.startsWith('gemini') &&
          !name.includes('embedding') &&
          !name.includes('imagen') &&
          !name.includes('veo') &&
          !name.includes('tts') &&
          !name.includes('audio') &&
          !name.includes('aqa') &&
          !name.includes('robotics') &&
          !name.includes('1.0') &&
          !name.includes('1.5')
        );

      valid.sort((a, b) => {
        const score = (n) => {
          let s = 0;
          if (n.includes('gemini-3')) s += 120;
          else if (n.includes('gemini-2.5')) s += 95;
          else if (n.includes('gemini-2.0')) s += 70;
          if (n.includes('flash') && !n.includes('lite')) s += 45;
          else if (n.includes('pro')) s += 35;
          else if (n.includes('lite')) s += 20;
          if (n.includes('preview') || n.includes('exp')) s -= 5;
          return s;
        };
        return score(b) - score(a);
      });

      const defaults = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.8-flash', 'gemini-2.5-flash-lite'];
      const merged = [...valid];
      defaults.forEach(d => { if (!merged.includes(d)) merged.push(d); });
      return merged;
    },

    async _callGeminiEndpoint(endpointMode, apiKey, modelsList, promptText, normImages, opts = {}) {
      let firstErr = '';
      let lastStatus = 0;
      let quotaHits = 0;
      let invalidKeyErr = null;
      let refreshedList = endpointMode !== 'generativelanguage' || modelsList.length > 1;

      const queue = [...modelsList];
      for (let i = 0; i < queue.length; i++) {
        const model = queue[i];
        const parts = [{ text: String(promptText || '') }];
        normImages.forEach(img => {
          parts.push({ inline_data: { mime_type: img.mimeType || 'image/jpeg', data: img.base64 } });
        });

        const payload = {
          contents: [{ role: 'user', parts }],
          generationConfig: {
            temperature: typeof opts.temperature === 'number' ? opts.temperature : 0.25,
            maxOutputTokens: opts.maxOutputTokens || (opts.isConnectionTest ? 32 : 16384)
          }
        };
        if (opts.systemPrompt) {
          payload.systemInstruction = { parts: [{ text: String(opts.systemPrompt) }] };
        }

        const url = endpointMode === 'vertex_express'
          ? `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(model)}:generateContent`
          : `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

        let res;
        try {
          res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
            body: JSON.stringify(payload)
          });
        } catch (_) {
          const netErr = new Error('خطا در اتصال شبکه به سرور هوش مصنوعی. اینترنت یا فیلترشکن دستگاه را بررسی کنید.');
          netErr.code = 'NETWORK_ERROR';
          throw netErr;
        }

        lastStatus = res.status;
        let data = {};
        try { data = await res.json(); } catch (_) {}

        if (res.ok) {
          const out = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('\n').trim();
          if (out) {
            this.setCachedModel(apiKey, model);
            this.setCachedEndpointMode(apiKey, endpointMode);
            return {
              text: out,
              provider: endpointMode === 'vertex_express' ? 'vertex_gemini' : 'gemini',
              model,
              endpointMode,
              usedVision: normImages.length > 0
            };
          }
          this.setCachedModel(apiKey, null);
          continue;
        }

        const msg = data.error?.message || `خطای مدل ${model} (کد ${res.status})`;
        if (!firstErr) firstErr = msg;

        const isKeyInvalid = res.status === 401 || res.status === 403 || /API.?key not valid|API_KEY_INVALID|invalid api key/i.test(msg);
        if (isKeyInvalid) {
          this.setCachedModel(apiKey, null);
          invalidKeyErr = new Error(msg);
          invalidKeyErr.code = 'INVALID_KEY';
          invalidKeyErr.status = res.status;
          throw invalidKeyErr;
        }

        const suggested = msg.match(/models\/([a-zA-Z0-9._-]+)/);
        if (suggested && suggested[1] && !queue.includes(suggested[1])) {
          queue.splice(i + 1, 0, suggested[1]);
        }

        const isQuota = res.status === 429 || /quota|rate.?limit|resource.?exhausted/i.test(msg);
        if (isQuota) quotaHits++;

        const isSwitchable = isQuota || res.status === 404 || res.status === 400 || res.status === 500 || res.status === 503 ||
          /no longer available|not found|deprecated|not supported|overloaded|unavailable/i.test(msg);

        if (isSwitchable) {
          this.setCachedModel(apiKey, null);
          if (!refreshedList && endpointMode === 'generativelanguage') {
            refreshedList = true;
            try {
              const fresh = await this.fetchAvailableGeminiModels(apiKey);
              fresh.forEach(fm => { if (!queue.includes(fm)) queue.push(fm); });
            } catch (_) {}
          }
          continue;
        }

        const apiErr = new Error(msg);
        apiErr.code = 'API_ERROR';
        apiErr.status = res.status;
        throw apiErr;
      }

      const finalErr = new Error(firstErr || 'هیچ مدل فعالی از جمنای پاسخ نداد.');
      finalErr.status = lastStatus;
      finalErr.code = quotaHits > 0 ? 'QUOTA_429' : 'API_ERROR';
      throw finalErr;
    },

    async callSingleKey(rawKey, promptText, imagesArray = [], opts = {}) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false && !opts.forceOnline) {
        const err = new Error('دستگاه به اینترنت متصل نیست.');
        err.code = 'OFFLINE';
        throw err;
      }

      const key = unwrapKeyString(rawKey);
      const info = this.detectProvider(key);
      if (!info) {
        const err = new Error('کلید هوش مصنوعی معتبر ثبت نشده است. لطفاً در بخش تنظیمات هوش‌واره یک کلید معتبر اضافه کنید.');
        err.code = 'NO_KEY';
        throw err;
      }

      const normImages = (Array.isArray(imagesArray) ? imagesArray : [imagesArray])
        .map(normalizeImageItem)
        .filter(Boolean);

      if (info.provider === 'gemini') {
        const cachedModel = this.getCachedModel(key);
        const cachedMode = this.getCachedEndpointMode(key);
        const defaultVertexModels = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.8-flash', 'gemini-2.5-flash-lite'];

        // If this AQ. key is already known to work on Vertex Express, try Vertex Express first
        if (info.isVertexExpress && cachedMode === 'vertex_express') {
          const vModels = cachedModel
            ? [cachedModel, ...defaultVertexModels.filter(m => m !== cachedModel)]
            : defaultVertexModels;
          return await this._callGeminiEndpoint('vertex_express', key, vModels, promptText, normImages, opts);
        }

        // Standard Exam-Builder Gemini path (generativelanguage.googleapis.com)
        try {
          let modelsList;
          if (cachedModel) {
            modelsList = [cachedModel];
          } else {
            modelsList = await this.fetchAvailableGeminiModels(key);
          }
          return await this._callGeminiEndpoint('generativelanguage', key, modelsList, promptText, normImages, opts);
        } catch (glErr) {
          // If key is AQ. (Vertex AI Express Mode) and generativelanguage rejected it, try Vertex Express!
          if (info.isVertexExpress && (glErr.code === 'INVALID_KEY' || glErr.status === 400 || glErr.status === 401 || glErr.status === 403)) {
            const vModels = cachedModel
              ? [cachedModel, ...defaultVertexModels.filter(m => m !== cachedModel)]
              : defaultVertexModels;
            return await this._callGeminiEndpoint('vertex_express', key, vModels, promptText, normImages, opts);
          }
          throw glErr;
        }
      }

      // OpenAI-compatible providers: Groq (gsk_), OpenRouter (sk-or-), OpenAI / DeepSeek (sk-)
      const tryList = [];
      const baseModels = (normImages.length > 0 && Array.isArray(info.visionModels) && info.visionModels.length)
        ? [...info.visionModels, ...(info.models || []).filter(m => !info.visionModels.includes(m))]
        : (info.models || []);

      baseModels.forEach(m => tryList.push({
        endpoint: info.endpoint,
        model: m,
        vision: (info.visionModels || []).includes(m)
      }));
      if (info.fallbackEndpoint && Array.isArray(info.fallbackModels)) {
        info.fallbackModels.forEach(m => tryList.push({
          endpoint: info.fallbackEndpoint,
          model: m,
          vision: (info.visionModels || []).includes(m)
        }));
      }

      let lastErr = null;
      let quotaHits = 0;

      for (let i = 0; i < tryList.length; i++) {
        const item = tryList[i];
        let userContent = String(promptText || '');
        if (item.vision && normImages.length > 0) {
          userContent = [
            { type: 'text', text: String(promptText || '') },
            ...normImages.map(img => ({
              type: 'image_url',
              image_url: { url: `data:${img.mimeType};base64,${img.base64}` }
            }))
          ];
        }

        const messages = [];
        if (opts.systemPrompt) messages.push({ role: 'system', content: String(opts.systemPrompt) });
        messages.push({ role: 'user', content: userContent });

        let res;
        try {
          res = await fetch(item.endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${key}`
            },
            body: JSON.stringify({
              model: item.model,
              messages,
              temperature: typeof opts.temperature === 'number' ? opts.temperature : 0.25,
              max_tokens: opts.maxOutputTokens || (opts.isConnectionTest ? 32 : 8192)
            })
          });
        } catch (_) {
          const netErr = new Error('خطا در اتصال شبکه به سرور هوش مصنوعی. اینترنت یا فیلترشکن را بررسی کنید.');
          netErr.code = 'NETWORK_ERROR';
          throw netErr;
        }

        let d = {};
        try { d = await res.json(); } catch (_) {}

        if (res.ok) {
          const txt = String(d.choices?.[0]?.message?.content || '').trim();
          if (txt) {
            return {
              text: txt,
              provider: info.id,
              model: item.model,
              endpointMode: 'openai_compat',
              usedVision: Boolean(item.vision && normImages.length > 0)
            };
          }
          continue;
        }

        const msg = d.error?.message || `خطای سرور (${res.status})`;
        lastErr = new Error(msg);
        lastErr.status = res.status;

        if (res.status === 429 || /quota|rate.?limit/i.test(msg)) {
          quotaHits++;
          lastErr.code = 'QUOTA_429';
          continue;
        }
        if (res.status === 401 || res.status === 403) {
          lastErr.code = 'INVALID_KEY';
          if (i < tryList.length - 1 && tryList[i + 1].endpoint !== item.endpoint) {
            continue;
          }
          throw lastErr;
        }
        if (res.status === 400 || res.status === 404 || res.status === 503) {
          continue;
        }
        lastErr.code = 'API_ERROR';
        throw lastErr;
      }

      if (lastErr) {
        if (quotaHits > 0) lastErr.code = 'QUOTA_429';
        throw lastErr;
      }
      const err = new Error('پاسخی از سرویس هوش مصنوعی دریافت نشد.');
      err.code = 'API_ERROR';
      throw err;
    },

    DEFAULT_PROXY_URL: 'https://danesh-ai-proxy.rezashahabi19-4f6.workers.dev',
    DEFAULT_AI_ENABLED_KEY: 'danesh_default_ai_proxy_enabled',
    PROXY_STATE_KEY: 'danesh_default_ai_proxy_state',
    proxyState: {
      status: 'ready', // 'ready' | 'online' | 'testing' | 'error' | 'offline'
      model: 'gemini-2.5-flash',
      latencyMs: null,
      message: 'متصل به سرور واسط پیش‌فرض',
      checkedAt: null
    },

    loadProxyState() {
      try {
        const saved = readJsonStorage(this.PROXY_STATE_KEY, null);
        if (saved && typeof saved === 'object') {
          this.proxyState = Object.assign({}, this.proxyState, saved);
          if (this.proxyState.status === 'offline') {
            this.proxyState.status = 'ready';
            this.proxyState.message = 'متصل به سرور واسط پیش‌فرض';
          }
        }
      } catch (_) {}
      return this.proxyState;
    },

    saveProxyState() {
      try { writeJsonStorage(this.PROXY_STATE_KEY, this.proxyState); } catch (_) {}
    },

    isDefaultProxyEnabled() {
      try {
        return localStorage.getItem(this.DEFAULT_AI_ENABLED_KEY) !== '0';
      } catch (_) {
        return true;
      }
    },

    setDefaultProxyEnabled(enabled) {
      const on = Boolean(enabled);
      try { localStorage.setItem(this.DEFAULT_AI_ENABLED_KEY, on ? '1' : '0'); } catch (_) {}
      if (window.CentralAiEngine && window.CentralAiEngine.config) {
        window.CentralAiEngine.config.proxyEndpoint = on ? this.getProxyEndpoint() : '';
        window.CentralAiEngine.config.connectionStatus = on ? 'online' : (this.getActiveKeyString().length >= 10 ? 'ready' : 'offline');
        window.CentralAiEngine.config.lastStatusMessage = on
          ? 'هوش مصنوعی پیش‌فرض فعال (متصل به سرور واسط)'
          : 'هوش مصنوعی پیش‌فرض خاموش شد';
        if (typeof window.CentralAiEngine.saveMeta === 'function') window.CentralAiEngine.saveMeta();
        if (typeof window.CentralAiEngine.syncUiElements === 'function') window.CentralAiEngine.syncUiElements();
      }
      this.syncAllUiBadges();
      try {
        if (window.V950AiKeyPool && typeof window.V950AiKeyPool.renderUI === 'function') {
          window.V950AiKeyPool.renderUI();
        }
      } catch (_) {}
      notifyToast(on ? '🟢 هوش مصنوعی پیش‌فرض (سرور واسط) فعال شد' : '⚪ هوش مصنوعی پیش‌فرض غیرفعال شد');
      return on;
    },

    getProxyEndpoint() {
      const custom = String(window.CentralAiEngine?.config?.proxyEndpoint || '').trim();
      return custom && /^https?:\/\//i.test(custom) ? custom : this.DEFAULT_PROXY_URL;
    },

    getEffectiveMode() {
      const key = this.getActiveKeyString();
      if (key && key.length >= 10) return 'personal_key';
      if (this.isDefaultProxyEnabled()) return 'default_proxy';
      return 'disabled';
    },

    getStatusSummary() {
      this.loadProxyState();
      const mode = this.getEffectiveMode();
      if (mode === 'personal_key') {
        const key = this.getActiveKeyString();
        const info = this.detectProvider(key);
        const mdl = this.getCachedModel(key) || '';
        return {
          mode,
          tone: 'key',
          icon: '🔑',
          badge: `🔑 کلید شخصی فعال (${info?.shortName || 'AI'})`,
          text: `کلید شخصی فعال است: ${info?.shortName || 'AI'}${mdl ? ` (${mdl})` : ''}`
        };
      }
      if (mode === 'default_proxy') {
        const st = this.proxyState || {};
        if (st.status === 'testing') {
          return { mode, tone: 'testing', icon: '⏳', badge: '⏳ در حال تست سرور واسط...', text: 'در حال بررسی اتصال زنده به سرور واسط پیش‌فرض...' };
        }
        if (st.status === 'error' || st.status === 'offline') {
          return {
            mode,
            tone: 'err',
            icon: '⚪',
            badge: '⚪ قطع اتصال سرور واسط',
            text: `هوش مصنوعی پیش‌فرض قطع است: ${st.message || 'خطا در ارتباط با سرور واسط'}`
          };
        }
        const mdlTxt = st.model ? ` | مدل ${st.model}` : '';
        const latTxt = st.latencyMs ? (Number(st.latencyMs) >= 1000 ? ` | ${safeFa((Number(st.latencyMs) / 1000).toFixed(1))} ثانیه` : ` | ${safeFa(Math.round(Number(st.latencyMs)))}ms`) : '';
        return {
          mode,
          tone: 'ok',
          icon: '🟢',
          badge: '🟢 هوش مصنوعی پیش‌فرض فعال',
          text: `هوش مصنوعی پیش‌فرض فعال · متصل به سرور واسط${mdlTxt}${latTxt}`
        };
      }
      return {
        mode: 'disabled',
        tone: 'off',
        icon: '⚪',
        badge: '⚪ غیرفعال',
        text: 'هوش مصنوعی پیش‌فرض خاموش است و کلید شخصی ثبت نشده است.'
      };
    },

    normalizeImagesForProxy(imagesArray = []) {
      const out = [];
      const arr = Array.isArray(imagesArray) ? imagesArray : (imagesArray ? [imagesArray] : []);
      for (const item of arr) {
        if (!item) continue;
        if (typeof item === 'string') {
          const m = item.match(/^data:([^;]+);base64,(.+)$/i);
          if (m) out.push({ mimeType: m[1], base64: m[2] });
          else if (item.length > 40) out.push({ mimeType: 'image/jpeg', base64: item });
        } else if (typeof item === 'object') {
          const rawB64 = item.base64 || item.data || item.dataUrl || '';
          if (typeof rawB64 === 'string' && rawB64.length > 20) {
            const m = rawB64.match(/^data:([^;]+);base64,(.+)$/i);
            if (m) out.push({ mimeType: item.mimeType || m[1], base64: m[2] });
            else out.push({ mimeType: item.mimeType || 'image/jpeg', base64: rawB64 });
          }
        }
      }
      return out;
    },

    async callDefaultProxy(promptText, imagesArray = [], opts = {}) {
      // v13.0.130: unified 90s timeout, up to 6 compressed images, isJson passthrough, real AbortSignal cancel
      const externalSignal = opts.signal || null;
      if (externalSignal && externalSignal.aborted) {
        const abortErr = new Error('عملیات توسط کاربر لغو شد.');
        abortErr.name = 'AbortError';
        abortErr.code = 'USER_ABORTED';
        throw abortErr;
      }

      const start = Date.now();
      const endpoint = this.getProxyEndpoint();
      const maxImgs = Math.max(1, Math.min(6, Number(opts.maxImages) || 6));
      const rawNormImages = this.normalizeImagesForProxy(imagesArray).slice(0, maxImgs);
      const normImages = [];
      for (const im of rawNormImages) {
        if (im.base64 && im.base64.length > 280000 && typeof Image !== 'undefined' && typeof document !== 'undefined') {
          try {
            const shrunk = await new Promise((resolve) => {
              const imgEl = new Image();
              imgEl.onload = () => {
                try {
                  const sc = Math.min(1, 960 / Math.max(1, imgEl.width));
                  const cv = document.createElement('canvas');
                  cv.width = Math.max(1, Math.round(imgEl.width * sc));
                  cv.height = Math.max(1, Math.round(imgEl.height * sc));
                  const c2 = cv.getContext('2d');
                  c2.fillStyle = '#FFFFFF';
                  c2.fillRect(0, 0, cv.width, cv.height);
                  c2.drawImage(imgEl, 0, 0, cv.width, cv.height);
                  let du = cv.toDataURL('image/jpeg', 0.68);
                  if (du.length > 260000) du = cv.toDataURL('image/jpeg', 0.56);
                  resolve({ mimeType: 'image/jpeg', base64: du.split(',')[1] });
                } catch (_) { resolve(im); }
              };
              imgEl.onerror = () => resolve(im);
              imgEl.src = `data:${im.mimeType || 'image/jpeg'};base64,${im.base64}`;
            });
            normImages.push(shrunk);
          } catch (_) { normImages.push(im); }
        } else {
          normImages.push(im);
        }
      }
      const sysP = String(opts.systemPrompt || '').trim();
      const finalPrompt = sysP ? `${sysP}\n\n${String(promptText || '')}` : String(promptText || '');
      const model = (opts.model && String(opts.model).startsWith('gemini'))
        ? String(opts.model).trim()
        : '';
      const temperature = typeof opts.temperature === 'number' ? opts.temperature : 0.2;
      const timeoutMs = Math.max(15000, Math.min(95000, Number(opts.timeoutMs) || 90000));

      let resp = null;
      const reqBody = {
        prompt: finalPrompt,
        images: normImages,
        temperature,
        isJson: Boolean(opts.isJson)
      };
      if (model) reqBody.model = model;
      if (Number(opts.maxOutputTokens) > 0) reqBody.maxOutputTokens = Number(opts.maxOutputTokens);
      const payloadStr = JSON.stringify(reqBody);

      let lastNetErr = null;
      let userAborted = false;
      for (let attempt = 0; attempt < 2; attempt++) {
        if (externalSignal && externalSignal.aborted) {
          userAborted = true;
          break;
        }
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        let timedOut = false;
        const onExtAbort = () => {
          userAborted = true;
          try { if (ctrl) ctrl.abort(); } catch (_) {}
        };
        if (externalSignal && typeof externalSignal.addEventListener === 'function') {
          externalSignal.addEventListener('abort', onExtAbort, { once: true });
        }
        const timer = ctrl ? setTimeout(() => { timedOut = true; ctrl.abort(); }, timeoutMs) : null;
        try {
          resp = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Client-App': 'DaneshAmoozMan-v13.0.130'
            },
            body: payloadStr,
            signal: ctrl ? ctrl.signal : undefined
          });
          lastNetErr = null;
          break;
        } catch (netErr) {
          lastNetErr = netErr;
          if (userAborted || (externalSignal && externalSignal.aborted)) {
            userAborted = true;
            break;
          }
          if (attempt === 0 && !timedOut && netErr?.name !== 'AbortError' && (Date.now() - start) < 5000) {
            await new Promise(r => setTimeout(r, 900));
            continue;
          }
          break;
        } finally {
          if (timer) clearTimeout(timer);
          if (externalSignal && typeof externalSignal.removeEventListener === 'function') {
            externalSignal.removeEventListener('abort', onExtAbort);
          }
        }
      }
      if (userAborted) {
        const abortErr = new Error('عملیات توسط کاربر لغو شد.');
        abortErr.name = 'AbortError';
        abortErr.code = 'USER_ABORTED';
        throw abortErr;
      }
      if (!resp || lastNetErr) {
        const isTimeout = lastNetErr && lastNetErr.name === 'AbortError';
        const err = new Error(isTimeout
          ? 'پاسخ‌دهی سرور هوش مصنوعی بیش از ۹۰ ثانیه طول کشید؛ لطفاً دوباره تلاش کنید یا تعداد صفحات انتخابی را کمتر کنید.'
          : 'ارتباط موقتاً با سرور واسط قطع شد. لطفاً یک بار دیگر روی تلاش مجدد بزنید.');
        err.code = 'NETWORK_ERROR';
        this.proxyState = { ...this.proxyState, status: 'error', message: isTimeout ? 'زمان انتظار (۹۰ ثانیه) به پایان رسید' : 'قطع لحظه‌ای شبکه موبایل', checkedAt: Date.now() };
        this.saveProxyState();
        this.syncAllUiBadges();
        throw err;
      }

      let data = null;
      try { data = await resp.json(); } catch (_) {}

      if (!resp.ok) {
        const rawErr = data?.faError || data?.error || data?.detail?.error?.message || `خطای سرور واسط (${resp.status})`;
        const err = new Error(rawErr);
        err.status = resp.status;
        err.faError = data?.faError || '';
        err.code = data?.code || (resp.status === 429 ? 'QUOTA_429' : (resp.status === 401 || resp.status === 403 ? 'INVALID_KEY' : 'PROXY_ERROR'));
        err.detailErrors = Array.isArray(data?.detailErrors) ? data.detailErrors : [];
        this.proxyState = { ...this.proxyState, status: 'error', message: this.formatErrorShort(err), checkedAt: Date.now() };
        this.saveProxyState();
        this.syncAllUiBadges();
        throw err;
      }

      const text = String(data?.text || '').trim();
      if (!text) {
        const err = new Error('پاسخ خالی از سرور واسط دریافت شد.');
        err.code = 'EMPTY_RESPONSE';
        this.proxyState = { ...this.proxyState, status: 'error', message: 'پاسخ خالی از سرور واسط', checkedAt: Date.now() };
        this.saveProxyState();
        this.syncAllUiBadges();
        throw err;
      }

      const latencyMs = Date.now() - start;
      const usedModel = String(data?.model || model);
      this.proxyState = {
        status: 'online',
        model: usedModel,
        provider: String(data?.provider || 'gemini'),
        latencyMs,
        message: 'متصل به سرور واسط پیش‌فرض',
        checkedAt: Date.now()
      };
      this.saveProxyState();
      this.syncAllUiBadges();
      return {
        text,
        model: usedModel,
        provider: 'default_proxy',
        endpointMode: 'cloudflare_proxy',
        usedVision: normImages.length > 0,
        extractedMainText: String(data?.extractedMainText || '').trim(),
        latencyMs
      };
    },

    async ocrBookPages(pagesList = []) {
      const cleanPages = (Array.isArray(pagesList) ? pagesList : [])
        .filter(p => p && p.base64 && Number(p.pageNo) > 0)
        .slice(0, 6)
        .map(p => ({ pageNo: Number(p.pageNo), mimeType: p.mimeType || 'image/jpeg', base64: p.base64 }));
      if (!cleanPages.length) return { ok: true, pages: {} };
      const endpoint = this.getProxyEndpoint();
      const bodyStr = JSON.stringify({ mode: 'ocr_pages', pages: cleanPages });
      for (let attempt = 0; attempt < 2; attempt++) {
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = ctrl ? setTimeout(() => ctrl.abort(), 45000) : null;
        try {
          const r = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Client-App': 'DaneshAmoozMan-v13.0.130'
            },
            body: bodyStr,
            signal: ctrl ? ctrl.signal : undefined
          });
          if (timer) clearTimeout(timer);
          const d = await r.json().catch(() => null);
          if (r.ok && d && d.ok && d.pages) {
            return { ok: true, pages: d.pages, model: d.model || '' };
          }
          return { ok: false, pages: {} };
        } catch (err) {
          if (timer) clearTimeout(timer);
          if (attempt === 0 && err?.name !== 'AbortError') {
            await new Promise(res => setTimeout(res, 700));
            continue;
          }
          return { ok: false, pages: {} };
        }
      }
      return { ok: false, pages: {} };
    },

    async testDefaultProxy() {
      const start = Date.now();
      this.proxyState = { ...this.proxyState, status: 'testing', message: 'در حال تست اتصال...', checkedAt: Date.now() };
      this.syncAllUiBadges();
      try { if (window.V950AiKeyPool?.renderUI) window.V950AiKeyPool.renderUI(); } catch (_) {}

      try {
        const endpoint = this.getProxyEndpoint();
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = ctrl ? setTimeout(() => ctrl.abort(), 8000) : null;
        let resp = null;
        try {
          resp = await fetch(endpoint, { method: 'GET', cache: 'no-store', signal: ctrl ? ctrl.signal : undefined });
        } finally {
          if (timer) clearTimeout(timer);
        }
        const data = await resp.json().catch(() => null);
        if (!resp.ok || !data?.ok || data?.status !== 'ready') {
          throw new Error(data?.faError || data?.error || 'سرور واسط آماده نیست');
        }
        const latencyMs = Date.now() - start;
        const keyBadge = Number(data?.geminiKeys) > 0 ? `${data.geminiKeys} کلید جمنای` : 'آماده';
        const verLabel = data?.version ? `v${data.version}` : 'online';
        this.proxyState = {
          status: 'online',
          model: `${verLabel} (${keyBadge})`,
          latencyMs,
          message: 'متصل به سرور واسط پیش‌فرض',
          checkedAt: Date.now()
        };
        this.saveProxyState();
        this.syncAllUiBadges();
        const out = {
          ok: true,
          provider: 'default_proxy',
          providerName: 'سرور واسط هوشمند پیش‌فرض',
          model: this.proxyState.model,
          endpointMode: 'cloudflare_proxy',
          latencyMs,
          zeroQuotaCheck: true
        };
        this.lastTestResult = out;
        try { if (window.V950AiKeyPool?.renderUI) window.V950AiKeyPool.renderUI(); } catch (_) {}
        notifyToast(`🟢 سرور واسط متصل و آماده است (${keyBadge} • بدون مصرف سهمیه)`);
        return out;
      } catch (err) {
        const isAbort = err?.name === 'AbortError' || /abort|timed?\s*out/i.test(String(err?.message || ''));
        const isNet = /failed to fetch|networkerror|load failed|fetch failed/i.test(String(err?.message || ''));
        const faMsg = isAbort
          ? 'پاسخ از سرور واسط نرسید (محدودیت اینترنت همراه روی دامنه سرور — با وای‌فای یا VPN تست کنید)'
          : (isNet
            ? 'اتصال به سرور واسط برقرار نشد (اینترنت یا VPN را بررسی کنید)'
            : this.formatErrorShort(err));
        this.proxyState = {
          ...this.proxyState,
          status: 'error',
          message: faMsg,
          checkedAt: Date.now()
        };
        this.saveProxyState();
        this.syncAllUiBadges();
        const out = {
          ok: false,
          code: isAbort ? 'PROXY_TIMEOUT' : (err?.code || 'PROXY_ERROR'),
          status: err?.status || 0,
          providerName: 'سرور واسط هوشمند پیش‌فرض',
          error: faMsg,
          shortError: faMsg
        };
        this.lastTestResult = out;
        try { if (window.V950AiKeyPool?.renderUI) window.V950AiKeyPool.renderUI(); } catch (_) {}
        notifyToast(`❌ ${faMsg}`);
        return out;
      }
    },

    async callWithPoolRotation(promptText, imagesArray = [], opts = {}) {
      // Explicit key override (e.g. testing a specific key)
      const explicitKey = unwrapKeyString(opts.apiKey || opts.customKey);
      if (explicitKey) {
        return await this.callSingleKey(explicitKey, promptText, imagesArray, opts);
      }

      const pool = window.V950AiKeyPool;
      if (pool && typeof pool.load === 'function') pool.load();
      const totalKeys = pool && Array.isArray(pool.keys) ? pool.keys.length : 0;

      // Priority 1: Personal API Key(s) if entered by the teacher
      if (totalKeys > 0) {
        let lastErr = null;
        for (let attempt = 0; attempt < totalKeys; attempt++) {
          const curObj = pool.keys[pool.activeIndex] || pool.keys[0];
          const curKey = unwrapKeyString(curObj);
          if (!curKey) break;

          try {
            const result = await this.callSingleKey(curKey, promptText, imagesArray, opts);
            if (curObj) {
              curObj.status = 'ok';
              curObj.lastModel = result.model || curObj.lastModel || '';
              curObj.lastError = '';
              pool.save(false);
            }
            this.syncAllUiBadges();
            return result;
          } catch (err) {
            lastErr = err;
            const isQuota = err?.code === 'QUOTA_429' || err?.status === 429 || /429|quota|rate.?limit|resource.?exhausted/i.test(String(err?.message || ''));
            if (isQuota && curObj) {
              const next = pool.rotateOnQuotaError('سهمیه پر شد (429)');
              if (next && attempt < totalKeys - 1) continue;
            }
            if (err?.code === 'INVALID_KEY' && curObj) {
              curObj.status = 'error';
              curObj.lastError = this.formatErrorShort(err);
              pool.save(false);
              if (totalKeys > 1 && attempt < totalKeys - 1) {
                pool.activeIndex = (pool.activeIndex + 1) % totalKeys;
                pool.save(false);
                continue;
              }
            }
            throw err;
          }
        }
        throw lastErr || new Error('هیچ کلید هوش مصنوعی فعالی پاسخ نداد.');
      }

      const fallbackKey = this.getActiveKeyString();
      if (fallbackKey && fallbackKey.length >= 10) {
        return await this.callSingleKey(fallbackKey, promptText, imagesArray, opts);
      }

      // Priority 2: Default Smart Proxy (Cloudflare Worker) when enabled
      if (this.isDefaultProxyEnabled()) {
        return await this.callDefaultProxy(promptText, imagesArray, opts);
      }

      const err = new Error('هوش مصنوعی پیش‌فرض خاموش است و کلید شخصی ثبت نشده است. از «تنظیمات ← هوش‌واره (AI)» آن را فعال کنید.');
      err.code = 'AI_DISABLED';
      throw err;
    },

    formatErrorShort(err) {
      if (err?.faError) return String(err.faError).slice(0, 95);
      const code = err?.code || '';
      const status = err?.status || '';
      const msg = String(err?.message || '');
      if (code === 'OFFLINE') return 'بدون اینترنت';
      if (err?.name === 'AbortError' || /abort|timed?\s*out/i.test(msg)) return 'پاسخ از سرور نرسید (تایم‌اوت — اینترنت یا VPN را بررسی کنید)';
      if (code === 'NETWORK_ERROR' || /failed to fetch|networkerror|load failed/i.test(msg)) return 'خطای شبکه یا عدم دسترسی به سرور واسط';
      if (code === 'AI_DISABLED') return 'هوش مصنوعی پیش‌فرض خاموش است';
      if (code === 'QUOTA_429' || status === 429 || /exceeded.*quota|429/i.test(msg)) return 'سهمیه رایگان کلیدها موقتاً پر شده است';
      if (code === 'INVALID_KEY' || status === 401 || /Invalid API Key/i.test(msg)) return 'کلید API نامعتبر است';
      if (status === 403 || /Forbidden/i.test(msg)) return 'دسترسی سرویس پشتیبان محدود است (با VPN تست کنید)';
      if (status === 503 && /high demand/i.test(msg)) return 'سرور هوش مصنوعی موقتاً شلوغ است؛ کمی بعد تلاش کنید';
      if (status) return msg ? msg.slice(0, 85) : `خطای سرور (${status})`;
      return msg ? msg.slice(0, 85) : 'خطای نامشخص';
    },

    showKeyDiagnosticsModal(diag) {
      if (typeof document === 'undefined' || !diag) return;
      const old = document.getElementById('damKeyDiagModal');
      if (old) old.remove();
      const esc = (s) => String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      const keys = Array.isArray(diag.keys) ? diag.keys : [];
      const okCount = Number(diag.workingCount || 0);
      const total = Number(diag.totalKeys || keys.length);
      const rowsHtml = keys.length
        ? keys.map((k) => `
            <div class="dam-key-row">
              <div class="dam-key-meta">
                <b>🔑 کلید ${safeFa(k.index || 1)} <span style="opacity:.65;font-weight:600;font-size:11px" dir="ltr">(${esc(k.envName || 'GEMINI')})</span></b>
                <small>${esc(k.reasonFa || '')}${k.latencyMs ? (Number(k.latencyMs) >= 1000 ? ` | ${safeFa((Number(k.latencyMs) / 1000).toFixed(1))} ثانیه` : ` | ${safeFa(Math.round(Number(k.latencyMs)))}ms`) : ''}${k.model ? ` | ${esc(k.model)}` : ''}</small>
              </div>
              <span class="dam-key-badge ${k.ok ? 'ok' : 'err'}">${k.ok ? '✅ سالم' : `❌ کد ${k.status || 'خطا'}`}</span>
            </div>
          `).join('')
        : '<div class="dam-alert-body">هیچ کلید جمنای در سرور کلادفلر پیدا نشد.</div>';

      const wrap = document.createElement('div');
      wrap.id = 'damKeyDiagModal';
      wrap.className = 'dam-alert-backdrop';
      wrap.setAttribute('role', 'dialog');
      wrap.setAttribute('aria-modal', 'true');
      wrap.innerHTML = `
        <div class="dam-alert-card" style="border-color:${okCount > 0 ? 'rgba(16,185,129,0.4)' : 'rgba(244,63,94,0.4)'}">
          <div class="dam-alert-head">
            <div class="dam-alert-shield" style="background:${okCount > 0 ? 'linear-gradient(135deg,#D1FAE5,#A7F3D0);color:#047857' : 'linear-gradient(135deg,#FFE4E6,#FECDD3);color:#BE123C'}">${okCount > 0 ? '✅' : '🔍'}</div>
            <div>
              <h3 class="dam-alert-title">گزارش واقعی سلامت کلیدهای جمنای</h3>
              <p class="dam-alert-sub">سرور واسط v${esc(diag.version || '13.0.130')} | ${safeFa(okCount)} کلید سالم از ${safeFa(total)} کلید</p>
            </div>
          </div>
          <div class="dam-alert-body" style="background:${okCount > 0 ? 'rgba(16,185,129,0.09);border-color:rgba(16,185,129,0.28)' : 'rgba(244,63,94,0.08);border-color:rgba(244,63,94,0.25)'}">${esc(diag.summaryFa || '')}</div>
          <div class="dam-key-list">${rowsHtml}</div>
          <div class="dam-alert-actions">
            <button type="button" class="btn soft" id="damKeyDiagRefreshBtn">🔄 تست مجدد کلیدها</button>
            <button type="button" class="btn primary" id="damKeyDiagCloseBtn">بستن</button>
          </div>
        </div>
      `;
      const close = () => wrap.remove();
      wrap.addEventListener('click', (ev) => { if (ev.target === wrap) close(); });
      document.body.appendChild(wrap);
      const closeBtn = document.getElementById('damKeyDiagCloseBtn');
      const refBtn = document.getElementById('damKeyDiagRefreshBtn');
      if (closeBtn) closeBtn.onclick = close;
      if (refBtn) refBtn.onclick = () => { close(); this.checkProxyHealth(true); };
    },

    async checkProxyHealth(showModal = true) {
      const endpoint = this.getProxyEndpoint();
      notifyToast('🔍 در حال تست واقعی تک‌تک کلیدهای جمنای در سرور...', { type: 'info', duration: 4000 });
      try {
        const r = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Client-App': 'DaneshAmoozMan-v13.0.130' },
          body: JSON.stringify({ mode: 'diagnose_keys' })
        });
        const d = await r.json().catch(() => null);
        if (r.ok && d && d.mode === 'diagnose_keys') {
          const okN = Number(d.workingCount || 0);
          const totN = Number(d.totalKeys || 0);
          const infoTxt = okN > 0
            ? `✅ ${safeFa(okN)} از ${safeFa(totN)} کلید جمنای سالم و آماده است (v${d.version || '13.0.130'})`
            : `⚠️ هیچ‌یک از ${safeFa(totN)} کلید جمنای الان پاسخ سالم نداد (روی گزارش کلیک کنید)`;
          this.proxyState = {
            ...this.proxyState,
            status: okN > 0 ? 'online' : 'error',
            message: infoTxt,
            checkedAt: Date.now()
          };
          this.saveProxyState();
          this.syncAllUiBadges();
          try { if (window.V950AiKeyPool?.renderUI) window.V950AiKeyPool.renderUI(); } catch (_) {}
          if (showModal) this.showKeyDiagnosticsModal(d);
          else notifyToast(infoTxt, { type: okN > 0 ? 'success' : 'warn' });
          return { ok: okN > 0, data: d };
        }
        // Fallback to lightweight GET / if older worker is temporarily cached
        const rg = await fetch(endpoint, { method: 'GET' });
        const dg = await rg.json().catch(() => null);
        if (!rg.ok || !dg || !dg.ok) {
          notifyToast('⚠️ سرور واسط پاسخ سلامت نداد.', { type: 'error' });
          return { ok: false };
        }
        const gN = Number(dg.geminiKeys || 0);
        const infoTxt = `✅ سرور واسط آنلاین (v${dg.version || '13.0.130'}) | کلیدهای جمنای: ${safeFa(gN)}`;
        notifyToast(infoTxt, { type: 'success' });
        return { ok: true, data: dg };
      } catch (_) {
        notifyToast('❌ خطا در بررسی سلامت سرور واسط (اتصال اینترنت را بررسی کنید).', { type: 'error' });
        return { ok: false };
      }
    },

    async testKeyLive(rawKey) {
      const start = Date.now();
      const key = unwrapKeyString(rawKey);
      if (!key || key.length < 10) {
        if (this.isDefaultProxyEnabled()) {
          return await this.testDefaultProxy();
        }
        return {
          ok: false,
          code: 'INVALID_KEY',
          error: 'کلید شخصی ثبت نشده و هوش مصنوعی پیش‌فرض خاموش است.',
          shortError: 'غیرفعال / بدون کلید'
        };
      }
      const info = this.detectProvider(key);
      try {
        const res = await this.callSingleKey(key, 'Reply with only the single word: OK', [], {
          isConnectionTest: true,
          temperature: 0.1,
          maxOutputTokens: 24
        });
        const latencyMs = Date.now() - start;
        const out = {
          ok: true,
          provider: res.provider,
          providerName: info?.shortName || 'AI',
          model: res.model,
          endpointMode: res.endpointMode,
          latencyMs
        };
        this.lastTestResult = out;
        return out;
      } catch (err) {
        const out = {
          ok: false,
          code: err?.code || 'API_ERROR',
          status: err?.status || 0,
          providerName: info?.shortName || 'AI',
          error: err?.message || 'خطا در برقراری اتصال',
          shortError: this.formatErrorShort(err)
        };
        this.lastTestResult = out;
        return out;
      }
    },

    syncKeyAcrossApp(rawKey, skipPoolRender = false) {
      const clean = unwrapKeyString(rawKey);
      // 1. CentralAiEngine vault
      try {
        if (window.CentralAiEngine && typeof window.CentralAiEngine.setApiKeySecurely === 'function') {
          window.CentralAiEngine.setApiKeySecurely(clean);
        }
      } catch (_) {}

      // 2. ExamApp state + input field
      try {
        if (window.ExamApp) {
          if (!window.ExamApp.state) window.ExamApp.state = {};
          window.ExamApp.state.apiKey = clean;
          window.ExamApp.discoveredGeminiModel = this.getCachedModel(clean);
          const field = document.getElementById('apiKeyField');
          if (field && field.value.trim() !== clean) {
            field.value = clean;
          }
          if (typeof window.ExamApp.updateApiStatusUI === 'function') {
            window.ExamApp.updateApiStatusUI();
          }
        }
      } catch (_) {}

      // 3. Education status strip
      try {
        if (window.V980TeachAiEngine && typeof window.V980TeachAiEngine.updateStatusStripUI === 'function') {
          window.V980TeachAiEngine.updateStatusStripUI();
        }
      } catch (_) {}

      // 4. Settings AI pane
      if (!skipPoolRender) {
        try {
          if (window.V950AiKeyPool && typeof window.V950AiKeyPool.renderUI === 'function') {
            window.V950AiKeyPool.renderUI();
          }
        } catch (_) {}
      }
    },

    syncAllUiBadges() {
      try {
        if (window.ExamApp && typeof window.ExamApp.updateApiStatusUI === 'function') {
          window.ExamApp.updateApiStatusUI();
        }
      } catch (_) {}
      try {
        if (window.V980TeachAiEngine && typeof window.V980TeachAiEngine.updateStatusStripUI === 'function') {
          window.V980TeachAiEngine.updateStatusStripUI();
        }
      } catch (_) {}
    }
  };

  window.UnifiedAiEngine = UnifiedAiEngine;

  /* ==========================================================================
     2. UPGRADE V950AiKeyPool (Settings -> AI Tab + Live Test + Full Sync)
     ========================================================================== */
  function upgradeV950AiKeyPool() {
    if (!window.V950AiKeyPool) {
      window.V950AiKeyPool = { keys: [], activeIndex: 0 };
    }
    const pool = window.V950AiKeyPool;

    pool.load = function() {
      if (this._isLoading) return this.keys;
      this._isLoading = true;
      try {
        const rawStored = localStorage.getItem(MULTI_KEY_STORAGE) || '';
        const raw = window._damKeyVaultCodec ? window._damKeyVaultCodec.decode(rawStored) : rawStored;
        let arr = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(arr)) arr = [];
        arr = arr.filter(x => x && unwrapKeyString(x.key).length >= 6).map((x, idx) => ({
          id: x.id || ('ak_' + idx + '_' + Date.now()),
          label: String(x.label || `کلید ${safeFa(idx + 1)}`).trim(),
          key: unwrapKeyString(x.key),
          status: x.status || 'ready',
          lastModel: x.lastModel || UnifiedAiEngine.getCachedModel(x.key) || '',
          lastError: x.lastError || ''
        }));

        // Import active key from ExamApp or CentralAiEngine if pool doesn't have it yet
        const extraSources = [
          unwrapKeyString(window.ExamApp?.state?.apiKey),
          unwrapKeyString(document.getElementById('apiKeyField')?.value),
          unwrapKeyString(window.CentralAiEngine?._getInternalKeyForFetch?.())
        ].filter(k => k.length >= 10);

        extraSources.forEach(k => {
          if (!arr.some(x => x.key === k)) {
            arr.unshift({
              id: 'ak_imp_' + Math.random().toString(36).slice(2, 8),
              label: 'کلید اصلی',
              key: k,
              status: 'ready',
              lastModel: UnifiedAiEngine.getCachedModel(k) || '',
              lastError: ''
            });
          }
        });

        this.keys = arr;
        const savedIdx = (() => { try { return Number(localStorage.getItem('dam_ai_active_idx_v982')); } catch (_) { return 0; } })();
        if (Number.isInteger(savedIdx) && savedIdx >= 0 && savedIdx < this.keys.length) {
          this.activeIndex = savedIdx;
        } else if (this.activeIndex >= this.keys.length || this.activeIndex < 0) {
          this.activeIndex = 0;
        }
      } catch (_) {
        this.keys = [];
        this.activeIndex = 0;
      } finally {
        this._isLoading = false;
      }
      return this.keys;
    };

    pool.getKeys = function() {
      this.load();
      return this.keys;
    };

    pool.getActiveKey = function() {
      this.load();
      if (!this.keys.length) return null;
      return this.keys[this.activeIndex] || this.keys[0];
    };

    pool.getActiveKeyString = function() {
      const obj = this.getActiveKey();
      return unwrapKeyString(obj);
    };

    pool.save = function(syncOthers = true) {
      try {
        const payloadStr = JSON.stringify(this.keys);
        const encoded = window._damKeyVaultCodec ? window._damKeyVaultCodec.encode(payloadStr) : payloadStr;
        localStorage.setItem(MULTI_KEY_STORAGE, encoded);
        localStorage.setItem('dam_ai_active_idx_v982', String(this.activeIndex || 0));
      } catch (_) {}
      if (syncOthers) {
        const active = this.keys[this.activeIndex] || this.keys[0] || null;
        UnifiedAiEngine.syncKeyAcrossApp(active ? active.key : '', true);
      }
    };

    pool.setActiveKey = function(id) {
      this.load();
      const idx = this.keys.findIndex(x => x.id === id);
      if (idx === -1) return false;
      this.activeIndex = idx;
      this.save(true);
      this.renderUI();
      notifyToast(`✅ کلید «${this.keys[idx].label}» برای کل برنامه فعال شد.`);
      return true;
    };

    pool.addKey = function(keyVal, label = '') {
      const clean = unwrapKeyString(keyVal);
      if (!clean || clean.length < 10) {
        notifyToast('⚠️ لطفاً یک کلید API معتبر (حداقل ۱۰ کاراکتر) وارد کنید.');
        return false;
      }
      this.load();
      const existingIdx = this.keys.findIndex(x => x.key === clean);
      if (existingIdx !== -1) {
        this.activeIndex = existingIdx;
        this.save(true);
        this.renderUI();
        notifyToast('ℹ️ این کلید قبلاً ثبت شده بود و اکنون به عنوان کلید فعال انتخاب شد.');
        return true;
      }
      this.keys.push({
        id: 'ak_' + Math.random().toString(36).slice(2, 9),
        label: String(label || '').trim() || `کلید ${safeFa(this.keys.length + 1)}`,
        key: clean,
        status: 'ready',
        lastModel: '',
        lastError: ''
      });
      this.activeIndex = this.keys.length - 1;
      this.save(true);
      this.renderUI();
      return true;
    };

    pool.removeKey = function(id) {
      this.load();
      this.keys = this.keys.filter(x => x.id !== id);
      if (this.activeIndex >= this.keys.length) this.activeIndex = Math.max(0, this.keys.length - 1);
      this.save(true);
      this.renderUI();
      notifyToast('کلید حذف شد.');
    };

    pool.rotateOnQuotaError = function(reason = 'سهمیه پر شد (429)') {
      this.load();
      if (!this.keys.length) return null;
      if (this.keys[this.activeIndex]) {
        this.keys[this.activeIndex].status = 'quota';
        this.keys[this.activeIndex].lastError = reason;
      }
      if (this.keys.length <= 1) {
        this.save(true);
        this.renderUI();
        return null;
      }
      let nextIdx = -1;
      for (let step = 1; step < this.keys.length; step++) {
        const idx = (this.activeIndex + step) % this.keys.length;
        if (this.keys[idx].status !== 'quota' && this.keys[idx].status !== 'error') {
          nextIdx = idx;
          break;
        }
      }
      if (nextIdx === -1) nextIdx = (this.activeIndex + 1) % this.keys.length;
      this.activeIndex = nextIdx;
      this.save(true);
      this.renderUI();
      return this.keys[this.activeIndex];
    };

    pool.testKey = async function(id) {
      this.load();
      const idx = this.keys.findIndex(x => x.id === id);
      if (idx === -1) return { ok: false };
      const targetKey = this.keys[idx].key;
      this.keys[idx].status = 'testing';
      this.keys[idx].lastError = 'در حال تست اتصال واقعی...';
      this.save(false);
      this.renderUI();

      const res = await UnifiedAiEngine.testKeyLive(targetKey);
      this.load();
      const curIdx = this.keys.findIndex(x => x.id === id);
      if (curIdx === -1) return res;
      const item = this.keys[curIdx];
      if (res.ok) {
        item.status = 'ok';
        item.lastModel = res.model || '';
        item.lastError = '';
        this.activeIndex = curIdx;
        this.save(true);
        this.renderUI();
        notifyToast(`✅ اتصال برقرار شد! موتور فعال: ${res.providerName} (${res.model})`);
      } else {
        item.status = res.code === 'QUOTA_429' ? 'quota' : (res.code === 'OFFLINE' || res.code === 'NETWORK_ERROR' ? 'offline' : 'error');
        item.lastError = res.shortError || res.error || 'خطای اتصال';
        this.save(false);
        this.renderUI();
        notifyToast(`❌ تست ناموفق: ${item.lastError}`);
      }
      return res;
    };

    pool.testActiveOrInputKey = async function() {
      this.load();
      const inp = document.getElementById('v950AiKeyValInp');
      const lblInp = document.getElementById('v950AiKeyLabelInp');
      const typed = unwrapKeyString(inp?.value);
      if (typed && typed.length >= 10) {
        this.addKey(typed, lblInp?.value || '');
        if (inp) inp.value = '';
        if (lblInp) lblInp.value = '';
      }
      const active = this.getActiveKey();
      if (!active) {
        if (UnifiedAiEngine.isDefaultProxyEnabled()) {
          return await UnifiedAiEngine.testDefaultProxy();
        }
        notifyToast('⚪ هوش مصنوعی پیش‌فرض خاموش است و کلید شخصی ثبت نشده است.');
        return { ok: false };
      }
      return await this.testKey(active.id);
    };

    pool.toggleInputVisibility = function() {
      const inp = document.getElementById('v950AiKeyValInp');
      if (!inp) return;
      inp.type = inp.type === 'password' ? 'text' : 'password';
    };

    pool.renderUI = function() {
      const pane = document.getElementById('setPane-ai');
      if (!pane) return;
      this.load();

      const active = this.getActiveKey();
      const activeInfo = active ? UnifiedAiEngine.detectProvider(active.key) : null;
      const activeModel = active ? (active.lastModel || UnifiedAiEngine.getCachedModel(active.key) || '') : '';
      const defaultOn = UnifiedAiEngine.isDefaultProxyEnabled();
      const stSum = UnifiedAiEngine.getStatusSummary();
      const proxySt = UnifiedAiEngine.loadProxyState();

      let bannerCls = 'v982-status-banner';
      let bannerText = '';
      if (active) {
        if (active.status === 'testing') {
          bannerCls += ' is-testing';
          bannerText = `⏳ در حال بررسی اتصال زنده و کشف مدل فعال برای «${safeEsc(active.label)}»...`;
        } else if (active.status === 'ok') {
          bannerCls += ' is-ok';
          bannerText = `🔑 کلید شخصی فعال برای کل برنامه: ${safeEsc(activeInfo?.shortName || 'AI')}${activeModel ? ` (${safeEsc(activeModel)} ✅)` : ''}`;
        } else if (active.status === 'error' || active.status === 'quota' || active.status === 'offline') {
          bannerCls += ' is-err';
          bannerText = `⚠️ وضعیت کلید شخصی («${safeEsc(active.label)}»): ${safeEsc(active.lastError || 'خطا در اتصال')}`;
        } else {
          bannerCls += ' is-ok';
          bannerText = `🔑 کلید شخصی فعال آماده برای کل برنامه: ${safeEsc(activeInfo?.shortName || 'AI')}${activeModel ? ` (${safeEsc(activeModel)})` : ' · برای تأیید، روی «تست اتصال» بزنید'}`;
        }
      } else {
        if (stSum.tone === 'ok') bannerCls += ' is-ok';
        else if (stSum.tone === 'testing') bannerCls += ' is-testing';
        else if (stSum.tone === 'err') bannerCls += ' is-err';
        bannerText = `${stSum.icon} ${safeEsc(stSum.text)}`;
      }

      const modePillBg = stSum.mode === 'personal_key'
        ? 'background:rgba(37,99,235,0.12);color:#1D4ED8;border:1px solid rgba(37,99,235,0.30)'
        : (stSum.mode === 'default_proxy' && stSum.tone !== 'err')
          ? 'background:rgba(22,163,74,0.12);color:#15803D;border:1px solid rgba(22,163,74,0.32)'
          : 'background:rgba(100,116,139,0.14);color:#475569;border:1px solid rgba(100,116,139,0.30)';

      const proxyIsTesting = proxySt.status === 'testing';
      const proxyCardStatusHtml = !defaultOn
        ? `<span style="color:#64748B;font-weight:700">⚪ غیرفعال — با روشن کردن سوییچ، هوش مصنوعی بدون نیاز به کلید شخصی فعال می‌شود.</span>`
        : proxyIsTesting
          ? `<span style="color:#B45309;font-weight:700">⏳ در حال تست فوری سرور واسط...</span>`
          : (proxySt.status === 'error' || proxySt.status === 'offline')
            ? `<span style="color:#B91C1C;font-weight:700">⚪ قطع اتصال: ${safeEsc(proxySt.message || 'خطا در ارتباط با سرور واسط')}</span>`
            : active
              ? `<span style="color:#1D4ED8;font-weight:700">🔑 کلید شخصی شما در اولویت است (سرور واسط به‌عنوان پشتیبان آماده است).</span>`
              : `<span style="color:#15803D;font-weight:800">🟢 هوش مصنوعی پیش‌فرض فعال (متصل به سرور واسط${proxySt.model ? ` · ${safeEsc(proxySt.model)}` : ''})</span>`;

      const rows = this.keys.length
        ? this.keys.map((k, i) => {
            const masked = k.key.length > 10 ? k.key.slice(0, 5) + '••••' + k.key.slice(-4) : '••••••';
            const isAct = i === this.activeIndex;
            const info = UnifiedAiEngine.detectProvider(k.key);
            const modelTag = k.lastModel || UnifiedAiEngine.getCachedModel(k.key) || '';

            let stCls = 'v982-pill';
            let stText = isAct ? '✅ فعال' : '⚪ آماده';
            if (k.status === 'ok') { stCls += ' ok'; stText = '🟢 سالم و متصل'; }
            else if (k.status === 'quota') { stCls += ' quota'; stText = '🟠 سهمیه پر (429)'; }
            else if (k.status === 'error') { stCls += ' err'; stText = '🔴 خطا'; }
            else if (k.status === 'offline') { stCls += ' err'; stText = '⚪ خطای اینترنت'; }
            else if (k.status === 'testing') { stCls += ' testing'; stText = '⏳ در حال تست...'; }

            const isTesting = k.status === 'testing';
            return `
              <div class="v982-key-card ${isAct ? 'is-active' : ''}">
                <div class="v982-key-meta">
                  <div class="v982-key-head">
                    <b style="font-size:13px;color:#0F172A">${safeEsc(k.label)}</b>
                    <span class="${stCls}">${stText}</span>
                    ${info ? `<span class="v982-pill provider">${safeEsc(info.shortName)}</span>` : ''}
                    ${modelTag ? `<span class="v982-pill ok" dir="ltr">${safeEsc(modelTag)}</span>` : ''}
                  </div>
                  <div class="v982-key-sub">
                    <span dir="ltr" style="font-family:monospace;color:#64748B">${safeEsc(masked)}</span>
                    ${k.lastError ? `<span style="color:#B91C1C;margin-right:6px">· ${safeEsc(k.lastError)}</span>` : ''}
                  </div>
                </div>
                <div class="v982-key-actions">
                  ${!isAct ? `<button type="button" class="btn soft btn-sm" onclick="V950AiKeyPool.setActiveKey('${safeEsc(k.id)}')">فعال‌سازی</button>` : ''}
                  <button type="button" class="btn primary btn-sm" ${isTesting ? 'disabled' : ''} onclick="V950AiKeyPool.testKey('${safeEsc(k.id)}')">${isTesting ? '⏳...' : '⚡ تست اتصال'}</button>
                  <button type="button" class="btn danger btn-sm" ${isTesting ? 'disabled' : ''} onclick="V950AiKeyPool.removeKey('${safeEsc(k.id)}')">حذف</button>
                </div>
              </div>
            `;
          }).join('')
        : `<div class="muted" style="padding:11px;text-align:center;border:1px dashed var(--border);border-radius:12px;font-size:12px">${defaultOn ? '🟢 کلید شخصی ثبت نشده و برنامه به صورت خودکار از <b>هوش مصنوعی پیش‌فرض (سرور واسط)</b> استفاده می‌کند. در صورت تمایل می‌توانید کلید اختصاصی خود را بالا اضافه کنید.' : '⚪ کلید شخصی ثبت نشده است. سوییچ هوش مصنوعی پیش‌فرض بالا را روشن کنید یا کلید شخصی وارد نمایید.'}</div>`;

      pane.innerHTML = `
        <div class="v982-ai-shell">
          <div class="card" style="margin-bottom:0;border-color:var(--primary)">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px">
              <b style="color:var(--primary);font-size:15px">🤖 هوش‌واره (AI) — مدیریت یکپارچه کل برنامه</b>
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                <span class="chip" style="${modePillBg};font-weight:800">${safeEsc(stSum.badge)}</span>
                <button type="button" class="btn primary btn-sm" id="v982QuickTestBtn" onclick="V950AiKeyPool.testActiveOrInputKey()">⚡ تست اتصال</button>
              </div>
            </div>

            <div id="v982AiGlobalStatusBar" class="${bannerCls}" style="margin-bottom:10px">
              <span>${bannerText}</span>
            </div>

            <div class="v991-default-ai-card">
              <div class="v988-switch-row" style="margin-bottom:8px">
                <div style="min-width:0;flex:1">
                  <b style="font-size:13.5px;color:var(--text-main);display:block">☁️ هوش مصنوعی پیش‌فرض (بدون نیاز به API Key)</b>
                  <div style="font-size:11.5px;margin-top:3px;line-height:1.5">${proxyCardStatusHtml}</div>
                </div>
                <label class="v991-toggle-wrap" title="روشن/خاموش کردن هوش مصنوعی پیش‌فرض">
                  <input type="checkbox" id="v991DefaultAiProxyToggle" ${defaultOn ? 'checked' : ''} onchange="UnifiedAiEngine.setDefaultProxyEnabled(this.checked)">
                  <span class="v991-toggle-slider"></span>
                </label>
              </div>
              <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">
                <span class="muted" style="font-size:11px">آزمون‌ساز، کتاب‌خوان، OCR و تحلیل‌ها</span>
              </div>
            </div>

            <p class="muted" style="margin:10px 0 8px;font-size:12px"><b>کلید شخصی (اختیاری — دارای اولویت):</b> اگر کلید API شخصی ثبت کنید، به‌صورت خودکار در تمام بخش‌ها جایگزین سرور واسط می‌شود.</p>

            <div style="display:flex;gap:7px;flex-wrap:wrap;margin-bottom:12px">
              <input type="text" id="v950AiKeyLabelInp" placeholder="عنوان (اختیاری، مثلاً کلید ۱)" style="flex:1;min-width:130px">
              <div class="v982-key-input-wrap">
                <input type="password" id="v950AiKeyValInp" dir="ltr" placeholder="AIza... / AQ... / gsk_... / sk-or-... / sk-...">
                <button type="button" class="v982-eye-btn" title="نمایش/مخفی کردن کلید" onclick="V950AiKeyPool.toggleInputVisibility()">👁️</button>
              </div>
              <button type="button" class="btn primary btn-sm" id="v950AddAiKeyBtn" onclick="const v=document.getElementById('v950AiKeyValInp');const l=document.getElementById('v950AiKeyLabelInp');if(V950AiKeyPool.addKey(v.value,l.value)){v.value='';l.value='';V950AiKeyPool.testActiveOrInputKey();}">＋ افزودن و تست</button>
            </div>

            <div id="v950AiKeysList" style="display:grid;gap:8px;margin-bottom:10px">${rows}</div>

            <div class="v982-guide-box">
              <b>🎓 پشتیبانی خودکار از سرویس‌ها:</b><br>
              • <b>هوش مصنوعی پیش‌فرض:</b> متصل به سرور واسط اختصاصی بدون نیاز به وارد کردن کلید<br>
              • <b>کلیدهای شخصی:</b> Google Gemini / Vertex (<code>AIza...</code>، <code>AQ...</code>) و Groq / OpenRouter / OpenAI (<code>gsk_...</code>، <code>sk-...</code>)
            </div>
          </div>
        </div>
      `;
    };
  }

  /* ==========================================================================
     3. UNIFY CentralAiEngine, ExamApp, AND V980TeachAiEngine
     ========================================================================== */
  function unifyAllAiConsumers() {
    // A) CentralAiEngine
    if (window.CentralAiEngine) {
      window.CentralAiEngine.getApiKey = function() {
        return UnifiedAiEngine.getActiveKeyString();
      };
      window.CentralAiEngine.hasApiKey = function() {
        return UnifiedAiEngine.getActiveKeyString().length >= 10 || UnifiedAiEngine.isDefaultProxyEnabled();
      };
      window.CentralAiEngine.testRealConnection = async function(opts = {}) {
        const targetKey = unwrapKeyString(opts.apiKey) || UnifiedAiEngine.getActiveKeyString();
        return await UnifiedAiEngine.testKeyLive(targetKey);
      };
      window.CentralAiEngine.generate = async function(promptText, imagesBase64 = [], opts = {}) {
        const startTs = Date.now();
        const imgs = Array.isArray(imagesBase64) ? imagesBase64 : (imagesBase64 ? [imagesBase64] : []);
        try {
          const res = await UnifiedAiEngine.callWithPoolRotation(promptText, imgs, opts);
          this.config.connectionStatus = 'online';
          this.config.lastStatusMessage = `✅ متصل (${res.model})`;
          this.lastResponseMeta = {
            ...(this.lastResponseMeta || {}),
            modelUsed: res.model,
            isOnlineResponse: true,
            isOfflineFallback: false,
            imagesSent: res.usedVision,
            imagesSentCount: imgs.length,
            errorCode: null,
            durationMs: Date.now() - startTs,
            timestamp: new Date().toISOString()
          };
          if (typeof this.syncUiElements === 'function') this.syncUiElements();
          return res.text;
        } catch (err) {
          this.config.connectionStatus = err?.code === 'OFFLINE' ? 'offline' : 'error';
          this.config.lastStatusMessage = UnifiedAiEngine.formatErrorShort(err);
          this.lastResponseMeta = {
            ...(this.lastResponseMeta || {}),
            isOnlineResponse: false,
            errorCode: err?.code || 'API_ERROR',
            httpStatus: err?.status || null,
            durationMs: Date.now() - startTs,
            timestamp: new Date().toISOString()
          };
          if (typeof this.syncUiElements === 'function') this.syncUiElements();
          throw err;
        }
      };
    }

    // B) ExamApp (Two-way sync + unified engine)
    if (window.ExamApp) {
      window.ExamApp.getActiveApiKey = function() {
        return UnifiedAiEngine.getActiveKeyString();
      };
      window.ExamApp.detectProvider = function(rawKey) {
        return UnifiedAiEngine.detectProvider(rawKey || this.getActiveApiKey());
      };
      window.ExamApp.fetchAvailableGeminiModels = async function(apiKey) {
        return await UnifiedAiEngine.fetchAvailableGeminiModels(apiKey || this.getActiveApiKey());
      };
      window.ExamApp.callArgonAI = async function(promptText, secondArg = [], thirdOpts = {}) {
        let imgs = [];
        let opts = thirdOpts || {};
        if (Array.isArray(secondArg)) {
          imgs = secondArg;
        } else if (secondArg && typeof secondArg === 'object') {
          opts = secondArg;
          if (Array.isArray(secondArg.images)) imgs = secondArg.images;
        }
        const res = await UnifiedAiEngine.callWithPoolRotation(promptText, imgs, opts);
        return res.text;
      };
      if (window.DamHooks) {
        window.DamHooks.before('examKeyChange', 'v982-exam-key-pool', (app) => {
          const field = document.getElementById('apiKeyField');
          const val = unwrapKeyString(field?.value);
          if (!app.state) app.state = {};
          app.state.apiKey = val;
          if (val.length >= 10 && window.V950AiKeyPool) {
            window.V950AiKeyPool.load();
            const idx = window.V950AiKeyPool.keys.findIndex(x => x.key === val);
            if (idx !== -1) {
              window.V950AiKeyPool.activeIndex = idx;
            } else {
              window.V950AiKeyPool.keys.push({
                id: 'ak_exam_' + Math.random().toString(36).slice(2, 8),
                label: 'کلید آزمون‌ساز',
                key: val,
                status: 'ready',
                lastModel: '',
                lastError: ''
              });
              window.V950AiKeyPool.activeIndex = window.V950AiKeyPool.keys.length - 1;
            }
            window.V950AiKeyPool.save(false);
            window.V950AiKeyPool.renderUI();
          }
          return null;
        });
        window.DamHooks.after('examKeyChange', 'v982-exam-key-badges', () => {
          UnifiedAiEngine.syncAllUiBadges();
        });
      }
      window.ExamApp.testApiKeyConnection = async function() {
        const btn = document.getElementById('btnTestKey');
        const st = document.getElementById('apiStatusText');
        const bar = document.getElementById('apiStatusBar');
        if (btn) { btn.disabled = true; btn.textContent = '⏳ بررسی...'; }
        try {
          const k = this.getActiveApiKey();
          const res = await UnifiedAiEngine.testKeyLive(k);
          if (res.ok) {
            if (bar) bar.className = 'api-status-bar ok';
            if (st) st.textContent = `✅ موتور هوشمند فعال برای کل برنامه: ${res.providerName} (${res.model} ✅)`;
            notifyToast(`✅ اتصال با موفقیت برقرار شد! مدل فعال: ${res.model}`);
            if (window.V950AiKeyPool) {
              const act = window.V950AiKeyPool.getActiveKey();
              if (act) {
                act.status = 'ok';
                act.lastModel = res.model;
                act.lastError = '';
                window.V950AiKeyPool.save(false);
                window.V950AiKeyPool.renderUI();
              }
            }
          } else {
            if (bar) bar.className = 'api-status-bar';
            if (st) st.textContent = `❌ خطا در اتصال: ${res.shortError || res.error}`;
            notifyToast(`❌ خطا در اتصال: ${res.shortError || res.error}`);
          }
        } finally {
          if (btn) { btn.disabled = false; btn.textContent = 'تست اتصال'; }
        }
      };
      window.ExamApp.testConnection = window.ExamApp.testApiKeyConnection;
      window.ExamApp.updateApiStatusUI = function() {
        const bar = document.getElementById('apiStatusBar');
        const txt = document.getElementById('apiStatusText');
        if (!txt) return;
        const sum = UnifiedAiEngine.getStatusSummary();
        if (bar) bar.className = 'api-status-bar' + ((sum.tone === 'ok' || sum.tone === 'key') ? ' ok' : (sum.tone === 'err' ? ' err' : ''));
        txt.innerHTML = `${sum.icon} <b>${safeEsc(sum.badge)}</b> — ${safeEsc(sum.text)}`;
      };
    }

    // C) V980TeachAiEngine (Fixes [object Object] key bug + adds AQ. Vertex Express + multi-key rotation)
    if (window.V980TeachAiEngine) {
      window.V980TeachAiEngine.getActiveKey = function() {
        return UnifiedAiEngine.getActiveKeyString();
      };
      window.V980TeachAiEngine.detectProvider = function(rawKey) {
        return UnifiedAiEngine.detectProvider(rawKey);
      };
      window.V980TeachAiEngine.fetchAvailableGeminiModels = async function(apiKey) {
        return await UnifiedAiEngine.fetchAvailableGeminiModels(apiKey);
      };
      window.V980TeachAiEngine.callVisionAI = async function(promptText, imagesArray = [], customKey = null, systemPrompt = '') {
        return await UnifiedAiEngine.callWithPoolRotation(promptText, imagesArray, {
          apiKey: customKey,
          systemPrompt
        });
      };
      window.V980TeachAiEngine.updateStatusStripUI = function() {
        const strip = document.getElementById('v971TeachAiStatusStrip');
        if (!strip) return;
        strip.className = 'v980-ai-status-strip';
        let pill = strip.querySelector('.v980-ai-status-pill, .v971-teach-ai-pill');
        let lbl = strip.querySelector('.v980-ai-status-label, .v971-teach-ai-label');
        if (!pill || !lbl) {
          strip.innerHTML = `<span class="v980-ai-status-label"></span><span class="v980-ai-status-pill"></span>`;
          lbl = strip.querySelector('.v980-ai-status-label');
          pill = strip.querySelector('.v980-ai-status-pill');
        }
        lbl.className = 'v980-ai-status-label';
        pill.className = 'v980-ai-status-pill';
        const sum = UnifiedAiEngine.getStatusSummary();
        lbl.textContent = sum.text;
        pill.textContent = sum.badge;
        if (sum.tone === 'ok' || sum.tone === 'key') pill.classList.add('is-ok');
        else pill.classList.add('is-warn');
      };
    }
  }

  function bootV982() {
    upgradeV950AiKeyPool();
    unifyAllAiConsumers();
    const activeKey = UnifiedAiEngine.getActiveKeyString();
    if (activeKey) {
      UnifiedAiEngine.syncKeyAcrossApp(activeKey, false);
    } else {
      if (window.V950AiKeyPool && typeof window.V950AiKeyPool.renderUI === 'function') {
        window.V950AiKeyPool.renderUI();
      }
      UnifiedAiEngine.syncAllUiBadges();
    }
    const tv = document.getElementById('topVersion');
    if (tv) tv.textContent = `نسخه ${V982_VERSION_FA}`;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(bootV982, 520));
  } else {
    setTimeout(bootV982, 520);
  }
  setTimeout(bootV982, 1300);
})();
;

/* --- Block #29 (id="v987SupabaseCloudSyncEngine") --- */
(function() {
  'use strict';

  const V987_VERSION = '13.0.130';
  const V987_VERSION_FA = '۱۳.۰.۱۳۰';
  const SB_URL = 'https://wazycdrhwlnoylfmsenx.supabase.co';
  const SB_PROXY_URL_V13101 = 'https://danesh-ai-proxy.rezashahabi19-4f6.workers.dev/sb';
  const SB_KEY = 'sb_publishable_SjneXL0bzHA-mXFfdQwklw_0x9fwo0N';
  const SESSION_STORAGE_KEY = 'dam_sb_session_v983';
  const SYNC_META_KEY = 'dam_sb_sync_meta_v985';
  const MIGRATION_FLAG_KEY = 'dam_photo_migrated_v985';
  const PKCE_STORAGE_KEY = 'dam_sb_pkce_v987';
  const TABLE_NAME = 'teacher_backups';
  const PHOTO_BUCKET = 'student-photos';
  const PHOTO_MAX_SIDE = 640;
  const PHOTO_QUALITY = 0.84;
  const PHOTO_TARGET_MAX_BYTES = 55000;
  const PHOTO_CONCURRENCY = 4;

  /* فهرست کامل تمام تنظیمات، ظاهر، پروفایل و کلیدهای هوش مصنوعی همگام‌شده با سرور */
  const SYNCED_SETTINGS_KEYS = [
    'weight_class_score',
    'weight_group_score',
    'weight_cont_exam',
    'weight_term_exam',
    'rule_low_score_attn',
    'rule_bonus_no_neg',
    'rule_max_neg_allowed',
    'rule_penalty_per_neg',
    'behavior_positive_value',
    'rule_include_zero_score',
    'score_round_step',
    'dam_absence_grade_policy',
    'dam_absence_grade_policy_v9',
    'behavior_shortcuts_v2',
    'birthday_template',
    'teacher_name',
    'danesh_teacher_account_v59',
    'danesh_teacher_desk_scratchpad',
    'danesh_subtle_brand',
    'danesh_theme_v5', 'danesh_ai_grading_strictness', 'danesh_auto_night_iran', 'danesh_auto_night_city', 'danesh_auto_night_day_theme',
    'danesh_theme',
    'cyber_anim_settings_v1',
    'danesh_cyber_anims_v3',
    'danesh_master_anim_off_v3',
    'v960_user_anim_manual_off',
    'danesh_show_list_photos',
    'danesh_hide_list_photos',
    'danesh_haptic_vibrate',
    'dam_panel_orbit_enabled',
    'danesh_section_prefs_v86',
    'danesh_notif_settings_v59',
    'danesh_jarvis_collapsed',
    'danesh_auto_solve_page_turn',
    'feat_animations',
    'feat_auto_attn',
    'feat_card_shortcuts',
    'feat_class_chart',
    'feat_class_leaders',
    'feat_dash_absences',
    'feat_dash_birthdays',
    'feat_dash_chart',
    'feat_dash_today_classes',
    'dam_online_exam_defaults_v1',
    'dam_exam_form_prefs_v1316',
    'dam_recent_classes_v1312',
    'danesh_amooz_man_ultimate_v2',
    // کلیدهای شخصی API برای امنیت بیشتر به ابر همگام‌سازی نمی‌شوند و فقط به‌صورت محلی روی دستگاه باقی می‌مانند
    'dam_teacher_image_ai_consent_v9',
    'v980_cached_gemini_model'
  ];
  const SYNCED_SETTINGS_SET = new Set(SYNCED_SETTINGS_KEYS);

  function isSyncedSettingKey(k) {
    if (!k || typeof k !== 'string') return false;
    return SYNCED_SETTINGS_SET.has(k) || k.startsWith('feat_');
  }

  window.APP_VERSION = V987_VERSION;
  window.DANESH_APP_VERSION = V987_VERSION;
  window.DAM_AUDIT_VERSION = V987_VERSION;

  const EYE_OPEN_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
  const EYE_OFF_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
  const GOOGLE_LOGO_SVG = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';

  function safeLsGet(k) {
    try { return localStorage.getItem(k); } catch (_) { return null; }
  }
  function safeLsSet(k, v) {
    try { localStorage.setItem(k, v); } catch (_) {}
  }
  function safeLsRemove(k) {
    try { localStorage.removeItem(k); } catch (_) {}
  }
  function safeSsGet(k) {
    try { return sessionStorage.getItem(k); } catch (_) { return null; }
  }
  function safeSsSet(k, v) {
    try { sessionStorage.setItem(k, v); } catch (_) {}
  }
  function safeSsRemove(k) {
    try { sessionStorage.removeItem(k); } catch (_) {}
  }

    function notify(msg) {
    try { if (typeof toast === 'function') toast(msg); } catch (_) {}
  }
  function toFaNum(n) {
    try { return typeof fa === 'function' ? fa(n) : String(n); } catch (_) { return String(n); }
  }
  function formatTimeFa(ts) {
    if (!ts) return '—';
    try {
      return new Date(ts).toLocaleString('fa-IR', { dateStyle: 'short', timeStyle: 'short' });
    } catch (_) {
      return new Date(ts).toLocaleString();
    }
  }
  function validateEmailFormat(raw) {
    const clean = String(raw || '').trim().toLowerCase();
    const valid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean);
    return { clean, valid };
  }
  function evaluatePasswordStrength(pass) {
    const p = String(pass || '');
    const hasMinLen = p.length >= 8;
    const hasLetter = /[A-Za-z\u0600-\u06FF]/.test(p);
    const hasNumber = /\d/.test(p);
    const hasUpperOrSymbol = /[A-Z!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?~`]/.test(p);
    const meetsMinimum = hasMinLen && hasLetter && hasNumber;

    if (!p) {
      return { level: 'empty', score: 0, label: '—', meetsMinimum: false, hint: 'حداقل ۸ کاراکتر شامل حرف و عدد' };
    }
    if (!meetsMinimum) {
      const missing = [];
      if (!hasMinLen) missing.push('حداقل ۸ کاراکتر');
      if (!hasLetter) missing.push('حرف');
      if (!hasNumber) missing.push('عدد');
      return {
        level: 'weak',
        score: 1,
        label: 'ضعیف',
        meetsMinimum: false,
        hint: 'نیازمند: ' + missing.join('، ')
      };
    }
    if (p.length >= 10 && hasUpperOrSymbol) {
      return { level: 'strong', score: 3, label: 'قوی', meetsMinimum: true, hint: 'استاندارد امنیتی عالی ✅' };
    }
    return { level: 'medium', score: 2, label: 'متوسط', meetsMinimum: true, hint: 'قابل قبول · برای قدرت بیشتر از حروف بزرگ یا نماد استفاده کنید' };
  }
  function estimateDataUrlBytes(dataUrl) {
    if (typeof dataUrl !== 'string') return 0;
    const idx = dataUrl.indexOf(',');
    if (idx < 0) return dataUrl.length;
    const b64Len = dataUrl.length - idx - 1;
    return Math.floor(b64Len * 0.75);
  }
  function fnv1aHash(str) {
    let h = 2166136261;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36) + '_' + s.length.toString(36);
  }
  function dataUrlToBlob(dataUrl) {
    const parts = String(dataUrl || '').split(',');
    const mimeMatch = (parts[0] || '').match(/data:([^;]+);base64/i);
    const mime = mimeMatch ? mimeMatch[1] : 'image/webp';
    const binStr = atob(parts[1] || '');
    const len = binStr.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) bytes[i] = binStr.charCodeAt(i);
    return { blob: new Blob([bytes], { type: mime }), mime };
  }
  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result || ''));
      fr.onerror = () => reject(new Error('خطا در خواندن فایل عکس'));
      fr.readAsDataURL(blob);
    });
  }
  function countDbItems(obj) {
    if (!obj || !Array.isArray(obj.schools)) return { schools: 0, classes: 0, students: 0, total: 0 };
    let classes = 0, students = 0;
    obj.schools.forEach(s => {
      const cls = Array.isArray(s.classes) ? s.classes : [];
      classes += cls.length;
      cls.forEach(c => {
        students += Array.isArray(c.students) ? c.students.length : 0;
      });
    });
    return { schools: obj.schools.length, classes, students, total: obj.schools.length + classes + students };
  }
  function iterateAllStudents(targetDb) {
    const list = [];
    const root = targetDb || ((typeof db !== 'undefined' && db) ? db : window.db);
    if (!root || !Array.isArray(root.schools)) return list;
    for (const s of root.schools) {
      if (!s || !Array.isArray(s.classes)) continue;
      for (const c of s.classes) {
        if (!c || !Array.isArray(c.students)) continue;
        for (const st of c.students) {
          if (st && st.id) list.push({ school: s, cls: c, student: st });
        }
      }
    }
    return list;
  }

  /* ==================== ۱. ابزارهای رمزنگاری PKCE برای OAuth 2.1 ==================== */
  function base64UrlEncode(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  async function generatePkcePair() {
    if (typeof crypto === 'undefined' || !crypto.getRandomValues) return null;
    const raw = new Uint8Array(48);
    crypto.getRandomValues(raw);
    const verifier = base64UrlEncode(raw);
    if (!crypto.subtle || typeof crypto.subtle.digest !== 'function') {
      return null;
    }
    const enc = new TextEncoder().encode(verifier);
    const digest = await crypto.subtle.digest('SHA-256', enc);
    const challenge = base64UrlEncode(new Uint8Array(digest));
    return { verifier, challenge };
  }

  function getCanonicalRedirectUrl() {
    try {
      const origin = window.location.origin;
      const pathname = window.location.pathname || '/';
      if (!origin || origin === 'null' || !/^https?:\/\//i.test(origin)) return '';
      return origin + pathname;
    } catch (_) {
      return '';
    }
  }

  function cleanAuthParamsFromUrl() {
    try {
      if (typeof window === 'undefined' || !window.history || !window.history.replaceState) return;
      const url = new URL(window.location.href);
      ['code', 'error', 'error_code', 'error_description', 'state', 'provider_token', 'type'].forEach(p => {
        url.searchParams.delete(p);
      });
      const hashStr = String(url.hash || '');
      const hasAuthHash = /(access_token|refresh_token|error_description|provider_token|type=recovery)/i.test(hashStr);
      const nextUrl = url.pathname + (url.searchParams.toString() ? ('?' + url.searchParams.toString()) : '') + (hasAuthHash ? '' : hashStr);
      window.history.replaceState({}, document.title, nextUrl || './');
    } catch (_) {}
  }

  function normalizeUserProfile(rawUser, fallbackEmail = '') {
    const u = rawUser || {};
    const meta = u.user_metadata || {};
    const appMeta = u.app_metadata || {};
    const provider = appMeta.provider || (Array.isArray(appMeta.providers) && appMeta.providers.includes('google') ? 'google' : 'email');
    return {
      id: u.id || '',
      email: u.email || fallbackEmail || '',
      name: meta.full_name || meta.name || u.name || '',
      avatar: meta.avatar_url || meta.picture || u.avatar || '',
      provider
    };
  }

  /* ==================== ۲. موتور فشرده‌سازی 320×320 WebP (با fallback JPEG 75%) ==================== */
  let _webpEncodeSupported = null;
  function supportsWebpEncode() {
    if (_webpEncodeSupported !== null) return _webpEncodeSupported;
    try {
      const c = document.createElement('canvas');
      c.width = 4; c.height = 4;
      const d = c.toDataURL('image/webp', 0.75);
      _webpEncodeSupported = typeof d === 'string' && d.startsWith('data:image/webp');
    } catch (_) {
      _webpEncodeSupported = false;
    }
    return _webpEncodeSupported;
  }

  async function compressStudentPhotoV987(input, maxSide = PHOTO_MAX_SIDE, quality = PHOTO_QUALITY) {
    const loadDataUrl = () => new Promise((resolve, reject) => {
      if (typeof input === 'string') {
        if (!input.startsWith('data:image/')) return reject(new Error('فرمت عکس معتبر نیست.'));
        return resolve(input);
      }
      if (input instanceof Blob) {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result || ''));
        fr.onerror = () => reject(new Error('خطا در خواندن فایل عکس'));
        fr.readAsDataURL(input);
        return;
      }
      reject(new Error('ورودی عکس نامعتبر است.'));
    });

    const srcUrl = await loadDataUrl();
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        try {
          const nw = img.naturalWidth || img.width || 1;
          const nh = img.naturalHeight || img.height || 1;
          const scale = Math.min(1, maxSide / Math.max(nw, nh));
          const w = Math.max(1, Math.round(nw * scale));
          const h = Math.max(1, Math.round(nh * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d', { alpha: false });
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, w, h);

          const useWebp = supportsWebpEncode();
          const mime = useWebp ? 'image/webp' : 'image/jpeg';
          let out = canvas.toDataURL(mime, quality);
          if (useWebp && !out.startsWith('data:image/webp')) {
            out = canvas.toDataURL('image/jpeg', quality);
          }
          let bytes = estimateDataUrlBytes(out);
          if (bytes > PHOTO_TARGET_MAX_BYTES && quality > 0.74) {
            const out2 = canvas.toDataURL(out.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg', 0.76);
            const b2 = estimateDataUrlBytes(out2);
            if (b2 < bytes) {
              out = out2;
              bytes = b2;
            }
          }
          const finalMime = out.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg';
          resolve({
            dataUrl: out,
            mimeType: finalMime,
            format: finalMime === 'image/webp' ? 'webp' : 'jpeg',
            bytes,
            width: w,
            height: h,
            hash: fnv1aHash(out)
          });
        } catch (err) {
          reject(err);
        }
      };
      img.onerror = () => reject(new Error('تصویر انتخاب‌شده قابل پردازش نیست.'));
      img.src = srcUrl;
    });
  }

  window.v985CompressStudentPhoto = compressStudentPhotoV987;
  window.v986CompressStudentPhoto = compressStudentPhotoV987;
  window.v987CompressStudentPhoto = compressStudentPhotoV987;

  /* ==================== ۳. موتور جامع همگام‌سازی ابری + Google OAuth PKCE + احراز هویت حرفه‌ای ==================== */
  const SupabaseCloudSync = {
    session: null,
    syncState: 'idle',
    photoSyncState: 'idle',
    photoProgressText: '',
    photoProgressPct: 0,
    lastSyncAt: 0,
    lastSettingsSyncCount: 0,
    lastError: '',
    pendingDirty: false,
    _debounceTimer: null,
    _isRestoring: false,
    _isPhotoSyncing: false,
    _isMigrating: false,
    _isSyncingUp: false,
    _resyncQueued: false,
    _refreshPromise: null,
    _authBusy: false,
    _changePassOpen: false,
    _photoDrawerOpen: false,
    _changePassBusy: false,
    _modalMode: 'login',
    _booted: false,
    _eventsBound: false,
    _conflictResolver: null,
    compressStudentPhoto: compressStudentPhotoV987,
    evaluatePasswordStrength,
    validateEmailFormat,
    generatePkcePair,
    SYNCED_SETTINGS_KEYS,

    _uploadedMapKey() {
      const uid = this.session?.user?.id || 'guest';
      return 'dam_sb_uploaded_photos_v985_' + uid;
    },

    getUploadedPhotoMap() {
      try { return JSON.parse(safeLsGet(this._uploadedMapKey()) || '{}') || {}; }
      catch (_) { return {}; }
    },
    saveUploadedPhotoMap(map) {
      safeLsSet(this._uploadedMapKey(), JSON.stringify(map || {}));
    },

    collectAppSettings() {
      const values = {};
      try {
        for (const k of SYNCED_SETTINGS_KEYS) {
          const val = localStorage.getItem(k);
          if (val !== null && val !== undefined) values[k] = val;
        }
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith('feat_') && !(k in values)) {
            const val = localStorage.getItem(k);
            if (val !== null && val !== undefined) values[k] = val;
          }
        }
      } catch (_) {}
      const keys = Object.keys(values).sort();
      return {
        version: V987_VERSION,
        updatedAt: Date.now(),
        count: keys.length,
        hash: fnv1aHash(JSON.stringify(values)),
        values
      };
    },

    applyAppSettings(settingsObj) {
      if (!settingsObj || !settingsObj.values || typeof settingsObj.values !== 'object') return 0;
      const vals = settingsObj.values;
      const entries = Object.entries(vals);
      if (entries.length === 0) return 0;

      const prevRestoring = this._isRestoring;
      this._isRestoring = true;
      let applied = 0;
      try {
        for (const [k, v] of entries) {
          if (!isSyncedSettingKey(k)) continue;
          if (typeof v === 'string') {
            try { localStorage.setItem(k, v); applied++; } catch (_) {}
          }
        }
        this.lastSettingsSyncCount = applied;

        try {
          const themeV5 = vals.danesh_theme_v5 || vals.danesh_theme;
          if (themeV5) {
            if (typeof window.setCyberThemeMode === 'function') window.setCyberThemeMode(themeV5);
            else if (typeof applyTheme === 'function') applyTheme(themeV5);
          }
        } catch (_) {}

        try {
          if (typeof window.applyCyberAnimSettings === 'function') window.applyCyberAnimSettings();
          if (typeof window.applyFeatureVisibility === 'function') window.applyFeatureVisibility();
          if (typeof window.applyFeatureSettings === 'function') window.applyFeatureSettings();
          if (typeof window.renderAnimSettingsPage === 'function') window.renderAnimSettingsPage();
        } catch (_) {}

        try {
          if (window.V950AiKeyPool && typeof window.V950AiKeyPool.load === 'function') {
            window.V950AiKeyPool.load();
            if (typeof window.V950AiKeyPool.renderUI === 'function') window.V950AiKeyPool.renderUI();
          }
          if (typeof window.v982RenderAiKeyManager === 'function') window.v982RenderAiKeyManager();
        } catch (_) {}

        try {
          if (vals.teacher_name) {
            const tnInp = document.getElementById('teacherNameInput');
            if (tnInp) tnInp.value = vals.teacher_name;
          }
          if (vals.danesh_teacher_desk_scratchpad !== undefined) {
            const sp = document.getElementById('teacherDeskScratchpad') || document.getElementById('deskScratchpad');
            if (sp) sp.value = vals.danesh_teacher_desk_scratchpad;
          }
          if (typeof window.loadSettingsToUI === 'function') window.loadSettingsToUI();
          if (typeof window.renderSettings === 'function') window.renderSettings();
          if (typeof window.renderDashboard === 'function') window.renderDashboard();
          if (typeof renderAll === 'function') renderAll();
        } catch (_) {}
      } finally {
        this._isRestoring = prevRestoring;
      }
      return applied;
    },

    loadSession() {
      try {
        const raw = safeLsGet(SESSION_STORAGE_KEY);
        if (!raw) { this.session = null; return null; }
        const parsed = JSON.parse(raw);
        if (parsed && parsed.access_token && parsed.user && parsed.user.id) {
          this.session = parsed;
        } else {
          this.session = null;
        }
      } catch (_) {
        this.session = null;
      }
      try {
        const meta = JSON.parse(safeLsGet(SYNC_META_KEY) || '{}');
        this.lastSyncAt = Number(meta.lastSyncAt) || 0;
        this.pendingDirty = Boolean(meta.pendingDirty);
        this.lastSettingsSyncCount = Number(meta.lastSettingsSyncCount) || 0;
      } catch (_) {}
      return this.session;
    },

    saveSession(sess) {
      this.session = sess || null;
      if (sess) safeLsSet(SESSION_STORAGE_KEY, JSON.stringify(sess));
      else safeLsRemove(SESSION_STORAGE_KEY);
      this.updateAllUI(true);
    },

    saveSyncMeta() {
      safeLsSet(SYNC_META_KEY, JSON.stringify({
        lastSyncAt: this.lastSyncAt,
        pendingDirty: this.pendingDirty,
        lastSettingsSyncCount: this.lastSettingsSyncCount
      }));
    },

    isLoggedIn() {
      return Boolean(this.session && this.session.access_token && this.session.user && this.session.user.id);
    },

    getPhotoStats() {
      const all = iterateAllStudents();
      const uploadedMap = this.isLoggedIn() ? this.getUploadedPhotoMap() : {};
      let withLocalPhoto = 0;
      let optimizedCount = 0;
      let needsOptimize = 0;
      let syncedCount = 0;
      let pendingUpload = 0;
      let pendingDownload = 0;
      let totalPhotoKB = 0;

      for (const { student: st } of all) {
        const hasLocal = typeof st.photo === 'string' && st.photo.startsWith('data:image/');
        if (hasLocal) {
          withLocalPhoto++;
          const bytes = estimateDataUrlBytes(st.photo);
          totalPhotoKB += bytes / 1024;
          const isCompact = (st.photo.startsWith('data:image/webp') && bytes <= 26000) || (st.photo.startsWith('data:image/jpeg') && bytes <= 24000);
          if (isCompact) optimizedCount++;
          else needsOptimize++;

          const h = st._photoHash || fnv1aHash(st.photo);
          if (this.isLoggedIn()) {
            if (uploadedMap[st.id] === h) syncedCount++;
            else pendingUpload++;
          }
        } else if (st._hasCloudPhoto || st._photoHash) {
          pendingDownload++;
        }
      }
      return {
        totalStudents: all.length,
        withLocalPhoto,
        optimizedCount,
        needsOptimize,
        syncedCount,
        pendingUpload,
        pendingDownload,
        totalPhotoKB: Math.round(totalPhotoKB)
      };
    },

    async _fetchWithTimeout(url, options = {}, timeoutMs = 30000) {
      const _runOnce = async (targetUrl, tMs) => {
        if (typeof AbortController === 'undefined') return fetch(targetUrl, options);
        const ctrl = new AbortController();
        const tid = setTimeout(() => { try { ctrl.abort(); } catch (_) {} }, tMs);
        try {
          return await fetch(targetUrl, { ...options, signal: ctrl.signal });
        } finally {
          clearTimeout(tid);
        }
      };
      const uStr = String(url || '');
      const isSbApi = uStr.startsWith(SB_URL + '/');
      try {
        if (isSbApi) {
          const proxyUrl = SB_PROXY_URL_V13101 + uStr.slice(SB_URL.length);
          const proxyTimeout = Math.max(15000, Math.min(Number(timeoutMs) || 25000, 30000));
          const directTimeout = Math.max(12000, Math.min(Number(timeoutMs) || 18000, 18000));
          try {
            const pRes = await _runOnce(proxyUrl, proxyTimeout);
            if (pRes && (pRes.status === 404 || pRes.status === 405 || pRes.status === 502)) {
              try { return await _runOnce(uStr, directTimeout); } catch (_) { return pRes; }
            }
            return pRes;
          } catch (_) {
            return await _runOnce(uStr, directTimeout);
          }
        }
        return await _runOnce(uStr, timeoutMs);
      } catch (err) {
        if (err && (err.name === 'AbortError' || /abort/i.test(String(err.message || '')))) {
          throw new Error('زمان اتصال به سرور ابری به پایان رسید؛ به دلیل کندی اینترنت پاسخ سرور دریافت نشد، چند لحظه بعد دوباره تلاش کنید.');
        }
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          throw new Error('اتصال اینترنت برقرار نیست؛ تغییرات روی دستگاه ذخیره شده و پس از اتصال خودکار همگام می‌شوند.');
        }
        throw new Error('خطا در برقراری ارتباط با سرور ابری؛ وضعیت اینترنت را بررسی کنید.');
      }
    },

    _translateAuthError(rawMsg, status) {
      const msg = String(rawMsg || '');
      if (/invalid login credentials/i.test(msg)) return 'ایمیل یا رمز عبور اشتباه است.';
      if (/email not confirmed/i.test(msg)) return 'ایمیل شما هنوز تأیید نشده است؛ لطفاً لینک تأیید در ایمیل خود را بزنید.';
      if (/already registered|user already/i.test(msg)) return 'این ایمیل قبلاً ثبت‌نام شده است؛ از بخش «ورود به حساب» یا «ورود با گوگل» استفاده کنید.';
      if (/same password|different from the old/i.test(msg)) return 'رمز عبور جدید باید با رمز قبلی متفاوت باشد.';
      if (/password.*at least|weak_password/i.test(msg)) return 'رمز عبور استاندارد امنیتی را ندارد (حداقل ۸ کاراکتر شامل حرف و عدد).';
      if (/invalid.*email|unable to validate email/i.test(msg)) return 'فرمت نشانی ایمیل واردشده معتبر نیست.';
      if (/rate limit|too many requests|for security purposes/i.test(msg)) return 'تعداد درخواست‌ها زیاد بود؛ لطفاً چند دقیقه دیگر دوباره تلاش کنید.';
      if (/jwt expired|invalid jwt|session.*not found/i.test(msg)) return 'نشست کاربری منقضی شده است؛ لطفاً دوباره وارد حساب شوید.';
      if (/access_denied|cancelled|canceled/i.test(msg)) return 'ورود با حساب گوگل توسط کاربر لغو شد.';
      if (/provider is not enabled|unsupported provider/i.test(msg)) return 'ورود با گوگل در تنظیمات سرور فعال نیست.';
      if (/redirect_uri_mismatch|redirect.*not allowed/i.test(msg)) return 'نشانی بازگشت (Redirect URL) در تنظیمات Supabase ثبت نشده است.';
      if (/code verifier|invalid.*code|bad_oauth/i.test(msg)) return 'کد امنیتی ورود با گوگل منقضی شد؛ لطفاً دوباره روی دکمه ورود با گوگل بزنید.';
      return msg || `خطای سرور (کد ${status || 'نامشخص'})`;
    },

    async _authFetch(path, bodyObj, method = 'POST', authToken = null) {
      const headers = {
        'apikey': SB_KEY,
        'Content-Type': 'application/json'
      };
      if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
      const opts = { method, headers };
      if (method !== 'GET' && bodyObj !== undefined && bodyObj !== null) {
        opts.body = JSON.stringify(bodyObj);
      }
      const res = await this._fetchWithTimeout(`${SB_URL}${path}`, opts, 25000);
      let data = {};
      try { data = await res.json(); } catch (_) {}
      if (!res.ok) {
        const rawMsg = data.msg || data.error_description || data.message || data.error || `خطای سرور (${res.status})`;
        const err = new Error(this._translateAuthError(rawMsg, res.status));
        err.status = res.status;
        throw err;
      }
      return data;
    },

    /* قفل یکپارچه (Single-Flight Mutex) برای جلوگیری از ابطال هم‌زمان Refresh Token */
    async ensureFreshToken() {
      if (!this.isLoggedIn()) return false;
      const nowSec = Math.floor(Date.now() / 1000);
      const exp = Number(this.session.expires_at) || 0;
      if (exp && exp - nowSec > 90) return true;
      if (!this.session.refresh_token) return true;

      if (this._refreshPromise) {
        return await this._refreshPromise;
      }

      this._refreshPromise = (async () => {
        try {
          const data = await this._authFetch('/auth/v1/token?grant_type=refresh_token', {
            refresh_token: this.session.refresh_token
          });
          if (data && data.access_token) {
            this.saveSession({
              access_token: data.access_token,
              refresh_token: data.refresh_token || this.session.refresh_token,
              expires_at: data.expires_at || (Math.floor(Date.now() / 1000) + (Number(data.expires_in) || 3600)),
              user: data.user ? normalizeUserProfile(data.user, this.session.user?.email) : this.session.user
            });
            return true;
          }
          return true;
        } catch (err) {
          if (err && (err.status === 400 || err.status === 401)) {
            this.lastError = 'نشست کاربری منقضی شد؛ لطفاً دوباره وارد حساب شوید.';
            this.saveSession(null);
            return false;
          }
          return true;
        } finally {
          this._refreshPromise = null;
        }
      })();

      return await this._refreshPromise;
    },

    /* ==================== ورود امن با حساب گوگل (OAuth 2.1 PKCE + Fallback) ==================== */
    async signInWithGoogle() {
      if (this._authBusy) return false;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        notify('📴 برای ورود با گوگل به اتصال اینترنت نیاز است.');
        return false;
      }
      const redirectTo = getCanonicalRedirectUrl();
      if (!redirectTo) {
        const msg = 'ورود با گوگل فقط روی نسخه تحت وب (HTTPS مانند GitHub Pages) فعال است؛ در حالت فایل محلی از ایمیل و رمز عبور استفاده کنید.';
        this.lastError = msg;
        this.updateAllUI(true);
        notify('⚠️ ' + msg);
        return false;
      }

      this._authBusy = true;
      this.syncState = 'syncing';
      this.lastError = '';
      this.updateAllUI(true);

      try {
        const pkce = await generatePkcePair();
        const params = new URLSearchParams();
        params.set('provider', 'google');
        params.set('redirect_to', redirectTo);
        params.set('prompt', 'select_account');

        if (pkce && pkce.verifier && pkce.challenge) {
          const payload = JSON.stringify({
            verifier: pkce.verifier,
            createdAt: Date.now(),
            redirectTo
          });
          safeLsSet(PKCE_STORAGE_KEY, payload);
          safeSsSet(PKCE_STORAGE_KEY, payload);
          params.set('code_challenge', pkce.challenge);
          params.set('code_challenge_method', 's256');
        } else {
          safeLsRemove(PKCE_STORAGE_KEY);
          safeSsRemove(PKCE_STORAGE_KEY);
        }

        const authorizeUrl = `${SB_URL}/auth/v1/authorize?${params.toString()}`;
        window.location.assign(authorizeUrl);
        return true;
      } catch (err) {
        this._authBusy = false;
        this.syncState = 'error';
        this.lastError = err?.message || 'خطا در شروع ورود با گوگل';
        this.updateAllUI(true);
        notify('❌ ' + this.lastError);
        return false;
      }
    },

    /* پردازشگر خودکار بازگشت OAuth (PKCE ?code=... | Implicit #access_token=... | بازیابی رمز #type=recovery) */
    async handleOAuthCallbackOnBoot() {
      try {
        const searchParams = new URLSearchParams(window.location.search || '');
        const rawHash = String(window.location.hash || '').replace(/^#/, '');
        const hashParams = new URLSearchParams(rawHash);

        // ۱. بررسی خطای بازگشتی از گوگل یا Supabase
        const errCode = searchParams.get('error') || hashParams.get('error');
        const errDesc = searchParams.get('error_description') || hashParams.get('error_description');
        if (errCode || errDesc) {
          cleanAuthParamsFromUrl();
          const friendly = this._translateAuthError(errDesc || errCode, 400);
          this.syncState = 'error';
          this.lastError = friendly;
          this.updateAllUI(true);
          notify('❌ ' + friendly);
          return { handled: true, ok: false };
        }

        // ۲. جریان استاندارد PKCE (?code=...)
        const authCode = searchParams.get('code');
        if (authCode) {
          this._authBusy = true;
          this.syncState = 'syncing';
          this.lastError = '';
          this.updateAllUI(true);

          let verifier = '';
          try {
            const rawPkce = safeSsGet(PKCE_STORAGE_KEY) || safeLsGet(PKCE_STORAGE_KEY);
            if (rawPkce) {
              const parsed = JSON.parse(rawPkce);
              if (parsed && parsed.verifier) verifier = String(parsed.verifier);
            }
          } catch (_) {}
          safeSsRemove(PKCE_STORAGE_KEY);
          safeLsRemove(PKCE_STORAGE_KEY);
          cleanAuthParamsFromUrl();

          try {
            if (!verifier) {
              throw new Error('code verifier missing');
            }
            const data = await this._authFetch('/auth/v1/token?grant_type=pkce', {
              auth_code: authCode,
              code_verifier: verifier
            });
            if (!data || !data.access_token || !data.user) {
              throw new Error('پاسخ احراز هویت گوگل کامل نبود.');
            }
            const profile = normalizeUserProfile(data.user);
            this._applyTeacherProfileFallback(profile);
            this.saveSession({
              access_token: data.access_token,
              refresh_token: data.refresh_token || '',
              expires_at: data.expires_at || (Math.floor(Date.now() / 1000) + (Number(data.expires_in) || 3600)),
              user: profile
            });
            notify('✅ ورود با حساب گوگل با موفقیت انجام شد! در حال همگام‌سازی...');
            await this.reconcileOnSignIn();
            return { handled: true, ok: true, mode: 'pkce' };
          } catch (err) {
            this.syncState = 'error';
            this.lastError = err?.message || 'خطا در تکمیل ورود با گوگل';
            this.updateAllUI(true);
            notify('❌ ' + this.lastError);
            return { handled: true, ok: false };
          } finally {
            this._authBusy = false;
            this.updateAllUI(true);
          }
        }

        // ۳. جریان Implicit یا لینک بازیابی رمز عبور (#access_token=...)
        const hashToken = hashParams.get('access_token');
        if (hashToken) {
          const refreshToken = hashParams.get('refresh_token') || '';
          const expiresIn = Number(hashParams.get('expires_in')) || 3600;
          const expiresAt = Number(hashParams.get('expires_at')) || (Math.floor(Date.now() / 1000) + expiresIn);
          const flowType = hashParams.get('type') || '';

          cleanAuthParamsFromUrl();
          this._authBusy = true;
          this.syncState = 'syncing';
          this.lastError = '';
          this.updateAllUI(true);

          try {
            const userData = await this._authFetch('/auth/v1/user', null, 'GET', hashToken);
            if (!userData || !userData.id) {
              throw new Error('اطلاعات حساب کاربری دریافت نشد.');
            }
            const profile = normalizeUserProfile(userData);
            this._applyTeacherProfileFallback(profile);
            this.saveSession({
              access_token: hashToken,
              refresh_token: refreshToken,
              expires_at: expiresAt,
              user: profile
            });

            if (flowType === 'recovery') {
              this._changePassOpen = true;
              this.syncState = 'synced';
              this.openModal();
              notify('🔑 لینک بازیابی تأیید شد؛ لطفاً رمز عبور جدید خود را ثبت کنید.');
              return { handled: true, ok: true, mode: 'recovery' };
            }

            notify('✅ ورود با حساب گوگل انجام شد! در حال همگام‌سازی...');
            await this.reconcileOnSignIn();
            return { handled: true, ok: true, mode: 'implicit' };
          } catch (err) {
            this.syncState = 'error';
            this.lastError = err?.message || 'خطا در تکمیل ورود ابری';
            this.updateAllUI(true);
            notify('❌ ' + this.lastError);
            return { handled: true, ok: false };
          } finally {
            this._authBusy = false;
            this.updateAllUI(true);
          }
        }
      } catch (_) {}
      return { handled: false };
    },

    _applyTeacherProfileFallback(profile) {
      if (!profile) return;
      try {
        if (profile.name && !safeLsGet('teacher_name')) {
          safeLsSet('teacher_name', profile.name);
        }
        const acc = JSON.parse(safeLsGet('danesh_teacher_account_v59') || '{}') || {};
        if (profile.name && !acc.name) acc.name = profile.name;
        if (profile.email) acc.gmail = profile.email;
        if (profile.avatar) acc.avatar = profile.avatar;
        safeLsSet('danesh_teacher_account_v59', JSON.stringify(acc));
      } catch (_) {}
    },

    async signUp(email, password, confirmPassword, teacherName = '') {
      const { clean: cleanEmail, valid: emailValid } = validateEmailFormat(email);
      const cleanPass = String(password || '');
      const cleanConfirm = String(confirmPassword !== undefined ? confirmPassword : password);
      const cleanName = String(teacherName || '').trim();

      if (!emailValid) throw new Error('لطفاً یک نشانی ایمیل معتبر وارد کنید.');
      const strength = evaluatePasswordStrength(cleanPass);
      if (!strength.meetsMinimum) {
        throw new Error('رمز عبور باید حداقل ۸ کاراکتر و شامل ترکیب حرف و عدد باشد.');
      }
      if (cleanPass !== cleanConfirm) {
        throw new Error('رمز عبور و تکرار رمز عبور یکسان نیستند.');
      }

      this._authBusy = true;
      this.syncState = 'syncing';
      this.lastError = '';
      this.updateAllUI(true);
      try {
        const payload = { email: cleanEmail, password: cleanPass };
        if (cleanName) payload.data = { full_name: cleanName };
        const data = await this._authFetch('/auth/v1/signup', payload);

        if (cleanName) {
          safeLsSet('teacher_name', cleanName);
          this._applyTeacherProfileFallback({ name: cleanName, email: cleanEmail });
        }

        if (data && data.access_token && data.user) {
          this.saveSession({
            access_token: data.access_token,
            refresh_token: data.refresh_token || '',
            expires_at: data.expires_at || (Math.floor(Date.now() / 1000) + (Number(data.expires_in) || 3600)),
            user: normalizeUserProfile(data.user, cleanEmail)
          });
          notify('✅ ثبت‌نام انجام شد و حساب ابری فعال گردید!');
          await this.syncUp(false, true);
          return { ok: true, needsConfirm: false };
        }
        this.syncState = 'idle';
        this.updateAllUI(true);
        notify('📧 حساب ساخته شد! لطفاً ایمیل خود را چک کرده و پس از تأیید وارد شوید.');
        return { ok: true, needsConfirm: true };
      } catch (err) {
        this.syncState = 'error';
        this.lastError = err.message || 'خطا در ثبت‌نام';
        this.updateAllUI(true);
        throw err;
      } finally {
        this._authBusy = false;
        this.updateAllUI(true);
      }
    },

    async signIn(email, password) {
      const { clean: cleanEmail, valid: emailValid } = validateEmailFormat(email);
      const cleanPass = String(password || '');
      if (!emailValid) throw new Error('لطفاً نشانی ایمیل معتبر وارد کنید.');
      if (!cleanPass) throw new Error('لطفاً رمز عبور را وارد کنید.');

      this._authBusy = true;
      this.syncState = 'syncing';
      this.lastError = '';
      this.updateAllUI(true);
      try {
        const data = await this._authFetch('/auth/v1/token?grant_type=password', { email: cleanEmail, password: cleanPass });
        const profile = normalizeUserProfile(data.user, cleanEmail);
        this._applyTeacherProfileFallback(profile);
        this.saveSession({
          access_token: data.access_token,
          refresh_token: data.refresh_token || '',
          expires_at: data.expires_at || (Math.floor(Date.now() / 1000) + (Number(data.expires_in) || 3600)),
          user: profile
        });
        notify('✅ ورود موفق! در حال همگام‌سازی کامل داده‌ها و تنظیمات...');
        await this.reconcileOnSignIn();
        return { ok: true };
      } catch (err) {
        this.syncState = 'error';
        this.lastError = err.message || 'خطا در ورود به حساب';
        this.updateAllUI(true);
        throw err;
      } finally {
        this._authBusy = false;
        this.updateAllUI(true);
      }
    },

    async changePassword(newPassword, confirmPassword) {
      if (!this.isLoggedIn()) throw new Error('ابتدا وارد حساب کاربری خود شوید.');
      const p1 = String(newPassword || '');
      const p2 = String(confirmPassword || '');
      const strength = evaluatePasswordStrength(p1);
      if (!strength.meetsMinimum) {
        throw new Error('رمز عبور جدید باید حداقل ۸ کاراکتر و شامل ترکیب حرف و عدد باشد.');
      }
      if (p1 !== p2) {
        throw new Error('رمز عبور جدید و تکرار آن یکسان نیستند.');
      }
      const ok = await this.ensureFreshToken();
      if (!ok) throw new Error('نشست کاربری منقضی شده است؛ لطفاً دوباره وارد شوید.');

      this._changePassBusy = true;
      this.updateAllUI(true);
      try {
        await this._authFetch('/auth/v1/user', { password: p1 }, 'PUT', this.session.access_token);
        this._changePassOpen = false;
        notify('✅ رمز عبور حساب کاربری با موفقیت ثبت شد.');
        return { ok: true };
      } finally {
        this._changePassBusy = false;
        this.updateAllUI(true);
      }
    },

    async resetPassword(email) {
      const { clean: cleanEmail, valid: emailValid } = validateEmailFormat(email);
      if (!emailValid) throw new Error('ابتدا یک نشانی ایمیل معتبر در کادر ایمیل وارد کنید.');
      this._authBusy = true;
      this.updateAllUI(true);
      try {
        const redirectTo = getCanonicalRedirectUrl();
        const path = redirectTo
          ? `/auth/v1/recover?redirect_to=${encodeURIComponent(redirectTo)}`
          : '/auth/v1/recover';
        await this._authFetch(path, { email: cleanEmail });
        notify('📧 لینک بازیابی رمز عبور به ایمیل شما ارسال شد.');
        return true;
      } finally {
        this._authBusy = false;
        this.updateAllUI(true);
      }
    },

    async wipeLocalDeviceData() {
      this._isRestoring = true;
      try {
        try {
          if (typeof db !== 'undefined') db = { version: 1, schools: [], bookLibrary: [], cachedBook: null };
          else window.db = { version: 1, schools: [], bookLibrary: [], cachedBook: null };
        } catch (_) {}

        try {
          if (typeof indexedDB !== 'undefined') {
            await new Promise((resolve) => {
              const req = indexedDB.deleteDatabase('danesh_amooz_man_storage');
              req.onsuccess = resolve;
              req.onerror = resolve;
              req.onblocked = resolve;
            });
          }
        } catch (_) {}

        try { localStorage.clear(); } catch (_) {}
        try { sessionStorage.clear(); } catch (_) {}
      } finally {
        this._isRestoring = false;
      }
    },

    async signOut(wipeLocal = false) {
      try {
        if (this.session && this.session.access_token) {
          fetch(`${SB_URL}/auth/v1/logout`, {
            method: 'POST',
            headers: {
              'apikey': SB_KEY,
              'Authorization': `Bearer ${this.session.access_token}`
            }
          }).catch(() => {});
        }
      } catch (_) {}

      clearTimeout(this._debounceTimer);
      this.syncState = 'idle';
      this.photoSyncState = 'idle';
      this.photoProgressText = '';
      this.lastError = '';
      this._changePassOpen = false;
      this.closeLogoutModal();

      if (wipeLocal) {
        this.session = null;
        await this.wipeLocalDeviceData();
        this.updateAllUI(true);
        if (typeof renderAll === 'function') {
          try { renderAll(); } catch (_) {}
        }
        notify('🧹 خروج امن انجام شد و تمام کش و داده‌های این دستگاه پاک‌سازی شدند.');
      } else {
        this.saveSession(null);
        notify('✅ از حساب ابری خارج شدید (اطلاعات و عکس‌های دستگاه دست‌نخورده باقی ماند).');
      }
    },

    openLogoutModal() {
      let bd = document.getElementById('v986LogoutChoiceModal');
      if (!bd) {
        bd = document.createElement('div');
        bd.id = 'v986LogoutChoiceModal';
        bd.className = 'v985-modal-backdrop';
        bd.style.zIndex = '99995';
        bd.onclick = (e) => { if (e.target === bd) this.closeLogoutModal(); };
        bd.innerHTML = `
          <div class="v985-modal-card" style="max-width:420px">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
              <b style="font-size:15px;color:#B91C1C">🚪 خروج امن از حساب ابری</b>
              <button type="button" class="btn soft btn-sm" onclick="SupabaseCloudSync.closeLogoutModal()">انصراف ✕</button>
            </div>
            <p class="muted" style="font-size:12.5px;line-height:1.7;margin:0 0 12px">
              نوع خروج از حساب را انتخاب کنید. تمام اطلاعات همگام‌شده شما در سرور ابری امن باقی می‌مانند:
            </p>
            <div style="display:flex;flex-direction:column;gap:8px">
              <button type="button" id="v986BtnLogoutKeep" class="btn primary btn-sm" style="padding:11px;text-align:right" onclick="SupabaseCloudSync.signOut(false)">
                📱 خروج با حفظ داده‌های این دستگاه (مناسب گوشی شخصی)
              </button>
              <button type="button" id="v986BtnLogoutWipe" class="btn danger btn-sm" style="padding:11px;text-align:right" onclick="SupabaseCloudSync.signOut(true)">
                🧹 خروج و پاک‌سازی کامل کش دستگاه (مناسب گوشی یا رایانه اشتراکی)
              </button>
              <button type="button" class="btn soft btn-sm" onclick="SupabaseCloudSync.closeLogoutModal()">بازگشت</button>
            </div>
          </div>
        `;
        document.body.appendChild(bd);
      }
      bd.classList.add('open');
    },

    closeLogoutModal() {
      const bd = document.getElementById('v986LogoutChoiceModal');
      if (bd) bd.classList.remove('open');
    },

    /* مودال غیرمسدودکننده رفع تعارض داده ابری و محلی */
    openConflictModal(localStats, cloudStats, localTime, cloudTime) {
      return new Promise((resolve) => {
        this._conflictResolver = resolve;
        let bd = document.getElementById('v987ConflictModal');
        if (!bd) {
          bd = document.createElement('div');
          bd.id = 'v987ConflictModal';
          bd.className = 'v985-modal-backdrop';
          bd.style.zIndex = '99996';
          document.body.appendChild(bd);
        }
        bd.innerHTML = `
          <div class="v985-modal-card" style="max-width:460px">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
              <b style="font-size:15px;color:var(--primary,#EA580C)">⚖️ انتخاب نسخه اصلی همگام‌سازی</b>
            </div>
            <p class="muted" style="font-size:12.5px;line-height:1.7;margin:0 0 8px">
              هم روی این دستگاه و هم در حساب ابری اطلاعات ثبت شده است و نسخه ابری جدیدتر است. کدام نسخه را می‌خواهید نگه‌داری کنید؟
            </p>
            <div class="v987-conflict-box">
              <div class="v987-conflict-side">
                <b>☁️ نسخه ابری (جدیدتر)</b>
                ${toFaNum(cloudStats.schools)} مدرسه | ${toFaNum(cloudStats.classes)} کلاس<br>
                ${toFaNum(cloudStats.students)} دانش‌آموز<br>
                <span class="muted">بروزرسانی: ${safeEsc(formatTimeFa(cloudTime))}</span>
              </div>
              <div class="v987-conflict-side">
                <b>📱 نسخه این دستگاه</b>
                ${toFaNum(localStats.schools)} مدرسه | ${toFaNum(localStats.classes)} کلاس<br>
                ${toFaNum(localStats.students)} دانش‌آموز<br>
                <span class="muted">بروزرسانی: ${safeEsc(formatTimeFa(localTime))}</span>
              </div>
            </div>
            <div style="display:flex;flex-direction:column;gap:8px">
              <button type="button" class="btn primary btn-sm" style="padding:11px;text-align:right" onclick="SupabaseCloudSync._resolveConflict('cloud')">
                ⬇️ بارگذاری نسخه ابری (جایگزینی این دستگاه)
              </button>
              <button type="button" class="btn soft btn-sm" style="padding:11px;text-align:right" onclick="SupabaseCloudSync._resolveConflict('local')">
                ⬆️ حفظ اطلاعات این دستگاه و ذخیره روی ابر
              </button>
              <button type="button" class="btn soft btn-sm" onclick="SupabaseCloudSync._resolveConflict('cancel')">
                فعلاً تغییری نده
              </button>
            </div>
          </div>
        `;
        bd.classList.add('open');
      });
    },

    _resolveConflict(choice) {
      const bd = document.getElementById('v987ConflictModal');
      if (bd) bd.classList.remove('open');
      const fn = this._conflictResolver;
      this._conflictResolver = null;
      if (typeof fn === 'function') fn(choice);
    },

    _buildTextOnlyDbForCloud(sourceDb) {
      try {
        if (typeof TeacherBookLibrary !== 'undefined' && typeof TeacherBookLibrary.syncActiveToLibrary === 'function') {
          TeacherBookLibrary.syncActiveToLibrary();
        }
      } catch (_) {}

      const clone = JSON.parse(JSON.stringify(sourceDb || { version: 1, schools: [] }, (key, val) => {
        if (key === 'pdfBytes' || key === 'pageImages' || key === 'pdfData' || key === 'rawPdfBuffer' || key === 'arrayBuffer') {
          return undefined;
        }
        return val;
      }));

      const scrubBookObj = (bk) => {
        if (!bk || typeof bk !== 'object') return;
        delete bk.pdfBytes;
        delete bk.pageImages;
        delete bk.pdfData;
        if (typeof bk.cover === 'string' && bk.cover.length > 24000) bk.cover = '';
      };
      if (clone.cachedBook) scrubBookObj(clone.cachedBook);
      if (Array.isArray(clone.bookLibrary)) clone.bookLibrary.forEach(scrubBookObj);

      if (Array.isArray(clone.schools)) {
        for (const s of clone.schools) {
          if (typeof s.photo === 'string' && s.photo.startsWith('data:image/') && s.photo.length > 24000) s.photo = '';
          if (Array.isArray(s.photos)) s.photos = [];
          if (!Array.isArray(s.classes)) continue;
          for (const c of s.classes) {
            if (!Array.isArray(c.students)) continue;
            for (const st of c.students) {
              if (typeof st.photo === 'string' && st.photo.startsWith('data:image/')) {
                st._photoHash = st._photoHash || fnv1aHash(st.photo);
                st._hasCloudPhoto = true;
                st.photo = '';
              }
              if (Array.isArray(st.photos)) st.photos = [];
            }
          }
        }
      }
      return clone;
    },

    buildPayload() {
      const currentDb = (typeof db !== 'undefined' && db) ? db : { version: 1, schools: [] };
      const textOnlyDb = this._buildTextOnlyDbForCloud(currentDb);
      const settings = this.collectAppSettings();
      this.lastSettingsSyncCount = settings.count;

      let approvedArchiveSnapshot = [];
      try {
        const rawArch = (window.ExamApp && window.ExamApp.state && Array.isArray(window.ExamApp.state.approvedExamsArchive))
          ? window.ExamApp.state.approvedExamsArchive
          : (() => { try { const st = JSON.parse(localStorage.getItem('danesh_amooz_man_ultimate_v2') || localStorage.getItem('danesh_exam_studio_v1') || '{}'); return Array.isArray(st.approvedExamsArchive) ? st.approvedExamsArchive : []; } catch (_) { return []; } })();
        approvedArchiveSnapshot = JSON.parse(JSON.stringify(rawArch, (k, v) => (k === 'logo' && typeof v === 'string' && v.length > 24000) ? '' : v));
      } catch (_) {}

      return {
        appVersion: V987_VERSION,
        schema: 'complete-sync-v2',
        updatedAt: Math.max(Number(currentDb._updatedAt) || 0, settings.updatedAt || Date.now()),
        savedAtIso: new Date().toISOString(),
        approvedExamsArchive: approvedArchiveSnapshot,
        fullSampleExamBankV101: (() => { try { return JSON.parse(localStorage.getItem('danesh_full_sample_exam_bank_v101') || '[]'); } catch (_) { return []; } })(),
        gradedPapersV102: (() => { try { return JSON.parse(localStorage.getItem('danesh_amooz_man_graded_papers_v102') || '[]'); } catch (_) { return []; } })(),
        db: textOnlyDb,
        settings
      };
    },

    async fetchCloudRecord() {
      if (!this.isLoggedIn()) return null;
      const ok = await this.ensureFreshToken();
      if (!ok) return null;
      const uid = encodeURIComponent(this.session.user.id);
      const res = await this._fetchWithTimeout(`${SB_URL}/rest/v1/${TABLE_NAME}?user_id=eq.${uid}&select=payload,updated_at&limit=1`, {
        method: 'GET',
        headers: {
          'apikey': SB_KEY,
          'Authorization': `Bearer ${this.session.access_token}`,
          'Accept': 'application/json'
        }
      }, 20000);
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        if (res.status === 404 || /relation .* does not exist/i.test(txt)) {
          throw new Error('جدول teacher_backups در Supabase هنوز ساخته نشده است.');
        }
        throw new Error(`خطای دریافت اطلاعات متنی از ابر (کد ${res.status})`);
      }
      const rows = await res.json();
      return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
    },

    async uploadSingleStudentPhoto(studentId, dataUrl) {
      const uid = encodeURIComponent(this.session.user.id);
      const sid = encodeURIComponent(String(studentId));
      const { blob, mime } = dataUrlToBlob(dataUrl);
      const url = `${SB_URL}/storage/v1/object/${PHOTO_BUCKET}/${uid}/${sid}.webp`;
      const res = await this._fetchWithTimeout(url, {
        method: 'POST',
        headers: {
          'apikey': SB_KEY,
          'Authorization': `Bearer ${this.session.access_token}`,
          'Content-Type': mime,
          'x-upsert': 'true',
          'cache-control': '3600'
        },
        body: blob
      }, 25000);
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        if (res.status === 404 || /bucket not found/i.test(txt)) {
          throw new Error('باکت خصوصی student-photos در Supabase ساخته نشده است.');
        }
        if (res.status === 403 || /row-level security|policy/i.test(txt)) {
          throw new Error('دسترسی ذخیره در باکت student-photos (سیاست RLS) تنظیم نشده است.');
        }
        throw new Error(`خطای آپلود عکس (کد ${res.status})`);
      }
      return true;
    },

    async downloadSingleStudentPhoto(studentId) {
      const uid = encodeURIComponent(this.session.user.id);
      const sid = encodeURIComponent(String(studentId));
      const url = `${SB_URL}/storage/v1/object/${PHOTO_BUCKET}/${uid}/${sid}.webp`;
      const res = await this._fetchWithTimeout(url, {
        method: 'GET',
        headers: {
          'apikey': SB_KEY,
          'Authorization': `Bearer ${this.session.access_token}`
        }
      }, 25000);
      if (res.status === 404 || res.status === 400) return null;
      if (!res.ok) throw new Error(`خطای دریافت عکس (کد ${res.status})`);
      const blob = await res.blob();
      if (!blob || blob.size < 20) return null;
      return await blobToDataUrl(blob);
    },

    async migrateExistingPhotosToWebP320(silent = true, force = false) {
      if (this._isMigrating) return { converted: 0, savedKB: 0 };
      if (!force && safeLsGet(MIGRATION_FLAG_KEY) === '1') {
        return { converted: 0, savedKB: 0, skipped: true };
      }
      const students = iterateAllStudents();
      const candidates = students.filter(({ student: st }) => {
        if (typeof st.photo !== 'string' || !st.photo.startsWith('data:image/')) return false;
        const b = estimateDataUrlBytes(st.photo);
        if (b <= 60000) return false;
        return true;
      });
      if (candidates.length === 0) {
        safeLsSet(MIGRATION_FLAG_KEY, '1');
        if (!silent) notify('✅ تمام عکس‌های موجود هم‌اکنون بهینه و کم‌حجم هستند.');
        this.updateAllUI();
        return { converted: 0, savedKB: 0 };
      }

      this._isMigrating = true;
      this.photoSyncState = 'migrating';
      let converted = 0;
      let savedBytes = 0;
      try {
        for (let i = 0; i < candidates.length; i++) {
          const { student: st } = candidates[i];
          this.photoProgressPct = Math.round(((i + 1) / candidates.length) * 100);
          this.photoProgressText = `در حال فشرده‌سازی عکس ${toFaNum(i + 1)} از ${toFaNum(candidates.length)}...`;
          if (i % 4 === 0) this.updateAllUI();

          const beforeBytes = estimateDataUrlBytes(st.photo);
          try {
            const res = await compressStudentPhotoV987(st.photo, PHOTO_MAX_SIDE, PHOTO_QUALITY);
            if (res && res.dataUrl && (res.bytes < beforeBytes || !st.photo.startsWith('data:image/webp'))) {
              st.photo = res.dataUrl;
              st._photoHash = res.hash;
              savedBytes += Math.max(0, beforeBytes - res.bytes);
              converted++;
            } else {
              st._photoHash = st._photoHash || fnv1aHash(st.photo);
            }
          } catch (_) {}

          if (i % 5 === 4) {
            await new Promise(r => setTimeout(r, 15));
          }
        }
        safeLsSet(MIGRATION_FLAG_KEY, '1');
        if (converted > 0) {
          this._isRestoring = true;
          try {
            if (typeof savePersistent === 'function') await savePersistent();
          } finally {
            this._isRestoring = false;
          }
          if (typeof renderAll === 'function') renderAll();
        }
        const savedKB = Math.round(savedBytes / 1024);
        this.photoSyncState = 'idle';
        this.photoProgressText = converted > 0
          ? `✅ ${toFaNum(converted)} عکس بهینه شد (${toFaNum(savedKB)} کیلوبایت صرفه‌جویی)`
          : '';
        this.updateAllUI();
        if (!silent) {
          notify(converted > 0
            ? `⚡ ${toFaNum(converted)} عکس به فرمت کم‌حجم 320×320 تبدیل شد (${toFaNum(savedKB)} کیلوبایت آزاد شد).`
            : '✅ تمام عکس‌ها از قبل بهینه بودند.');
        }
        return { converted, savedKB };
      } finally {
        this._isMigrating = false;
      }
    },

    async syncPhotosIncremental(silent = true) {
      if (!this.isLoggedIn() || this._isPhotoSyncing) return { uploaded: 0, failed: 0 };
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return { uploaded: 0, failed: 0 };
      const ok = await this.ensureFreshToken();
      if (!ok) return { uploaded: 0, failed: 0 };

      const uploadedMap = this.getUploadedPhotoMap();
      const all = iterateAllStudents();
      const queue = [];

      for (const { student: st } of all) {
        if (typeof st.photo !== 'string' || !st.photo.startsWith('data:image/')) continue;
        const h = st._photoHash || fnv1aHash(st.photo);
        st._photoHash = h;
        if (uploadedMap[st.id] !== h) {
          queue.push({ student: st, hash: h });
        }
      }

      if (queue.length === 0) {
        this.photoSyncState = 'synced';
        this.photoProgressText = '';
        this.updateAllUI();
        if (!silent) notify('✅ همه عکس‌ها هم‌اکنون با ابر همگام هستند.');
        return { uploaded: 0, failed: 0 };
      }

      this._isPhotoSyncing = true;
      this.photoSyncState = 'uploading';
      let uploaded = 0;
      let failed = 0;
      let firstErr = '';
      let cursor = 0;

      const worker = async () => {
        while (cursor < queue.length) {
          const idx = cursor++;
          const item = queue[idx];
          try {
            let photoToSend = item.student.photo;
            if (estimateDataUrlBytes(photoToSend) > 26000 || (!photoToSend.startsWith('data:image/webp') && supportsWebpEncode())) {
              const comp = await compressStudentPhotoV987(photoToSend, PHOTO_MAX_SIDE, PHOTO_QUALITY);
              photoToSend = comp.dataUrl;
              item.student.photo = comp.dataUrl;
              item.student._photoHash = comp.hash;
              item.hash = comp.hash;
            }
            await this.uploadSingleStudentPhoto(item.student.id, photoToSend);
            uploadedMap[item.student.id] = item.hash;
            item.student._hasCloudPhoto = true;
            uploaded++;
            this.saveUploadedPhotoMap(uploadedMap);
          } catch (err) {
            failed++;
            if (!firstErr) firstErr = err?.message || 'خطا در آپلود عکس';
            if (/باکت خصوصی|سیاست RLS/.test(firstErr)) {
              cursor = queue.length;
              break;
            }
          }
          const done = uploaded + failed;
          this.photoProgressPct = Math.round((done / queue.length) * 100);
          this.photoProgressText = `☁️ آپلود تفاضلی عکس‌ها: ${toFaNum(done)} از ${toFaNum(queue.length)}`;
          this.updateAllUI();
        }
      };

      try {
        const workers = [];
        for (let w = 0; w < Math.min(PHOTO_CONCURRENCY, queue.length); w++) workers.push(worker());
        await Promise.all(workers);

        if (failed > 0) {
          this.photoSyncState = 'error';
          this.lastError = firstErr;
          this.photoProgressText = `⚠️ ${toFaNum(uploaded)} عکس آپلود شد، ${toFaNum(failed)} مورد ناموفق: ${firstErr}`;
          if (!silent) notify('⚠️ ' + this.photoProgressText);
        } else {
          this.photoSyncState = 'synced';
          this.photoProgressText = `✅ ${toFaNum(uploaded)} عکس جدید در فضای ابری ذخیره شد`;
          if (!silent) notify(`☁️ ${toFaNum(uploaded)} عکس جدید/تغییریافته در ابر ذخیره شد.`);
        }
        this.updateAllUI();
        return { uploaded, failed };
      } finally {
        this._isPhotoSyncing = false;
      }
    },

    async restorePhotosInBackground(silent = true) {
      if (!this.isLoggedIn() || this._isPhotoSyncing) return { downloaded: 0, failed: 0 };
      const ok = await this.ensureFreshToken();
      if (!ok) return { downloaded: 0, failed: 0 };

      const all = iterateAllStudents();
      const missing = all.filter(({ student: st }) => {
        const hasLocal = typeof st.photo === 'string' && st.photo.startsWith('data:image/');
        return !hasLocal && (st._hasCloudPhoto || st._photoHash);
      });
      if (missing.length === 0) return { downloaded: 0, failed: 0 };

      this._isPhotoSyncing = true;
      this.photoSyncState = 'downloading';
      const uploadedMap = this.getUploadedPhotoMap();
      let downloaded = 0;
      let failed = 0;
      let cursor = 0;

      const worker = async () => {
        while (cursor < missing.length) {
          const idx = cursor++;
          const { student: st } = missing[idx];
          try {
            const dataUrl = await this.downloadSingleStudentPhoto(st.id);
            if (dataUrl && dataUrl.startsWith('data:image/')) {
              st.photo = dataUrl;
              st._photoHash = st._photoHash || fnv1aHash(dataUrl);
              st._hasCloudPhoto = true;
              uploadedMap[st.id] = st._photoHash;
              downloaded++;
            }
          } catch (_) {
            failed++;
          }
          const done = downloaded + failed;
          this.photoProgressPct = Math.round((done / missing.length) * 100);
          this.photoProgressText = `⬇️ دریافت پس‌زمینه عکس‌ها: ${toFaNum(done)} از ${toFaNum(missing.length)}`;
          if (downloaded > 0 && downloaded % 10 === 0) {
            this.saveUploadedPhotoMap(uploadedMap);
            this._isRestoring = true;
            try { if (typeof savePersistent === 'function') await savePersistent(); } finally { this._isRestoring = false; }
            if (typeof renderAll === 'function') renderAll();
          }
          this.updateAllUI();
        }
      };

      try {
        const workers = [];
        for (let w = 0; w < Math.min(PHOTO_CONCURRENCY, missing.length); w++) workers.push(worker());
        await Promise.all(workers);

        this.saveUploadedPhotoMap(uploadedMap);
        if (downloaded > 0) {
          this._isRestoring = true;
          try { if (typeof savePersistent === 'function') await savePersistent(); } finally { this._isRestoring = false; }
          if (typeof renderAll === 'function') renderAll();
        }
        this.photoSyncState = failed > 0 ? 'error' : 'synced';
        this.photoProgressText = downloaded > 0
          ? `✅ ${toFaNum(downloaded)} عکس بازیابی و آفلاین ذخیره شد`
          : '';
        this.updateAllUI();
        if (!silent && downloaded > 0) {
          notify(`🖼️ ${toFaNum(downloaded)} عکس دانش‌آموز در پس‌زمینه دریافت و آفلاین ذخیره شد.`);
        }
        return { downloaded, failed };
      } finally {
        this._isPhotoSyncing = false;
      }
    },

    /* سینک امن با قفل ترتیبی (Single-Flight Queue) جهت جلوگیری از تداخل آپدیت‌های هم‌زمان */
    async syncUp(silent = false, includeMedia = true) {
      if (window.__V1100_FROZEN_ACTIVE) {
        if (!silent) notify('🧊 در حالت آرشیو فریز‌شده (فقط خواندنی) همگام‌سازی ابری برای حفظ داده‌های ترم فعال متوقف است.');
        return false;
      }
      if (!this.isLoggedIn()) return false;
      const _useProgUp = !silent && !!window.DamProgress && !(typeof navigator !== 'undefined' && navigator.onLine === false);
      if (_useProgUp) {
        window.DamProgress.start({
          title: '☁️ ذخیره اطلاعات در ابر',
          stage: 'در حال بسته‌بندی و ارسال اطلاعات به سرور ابری...',
          estimatedSec: 12,
          cancellable: true
        });
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        this.pendingDirty = true;
        this.syncState = 'offline';
        this.saveSyncMeta();
        this.updateAllUI();
        if (!silent) notify('📴 آفلاین هستید؛ اطلاعات و تنظیمات روی دستگاه محفوظ است و پس از اتصال خودکار همگام می‌شوند.');
        return false;
      }
      if (this._isSyncingUp) {
        this._resyncQueued = true;
        return true;
      }

      this._isSyncingUp = true;
      this.syncState = 'syncing';
      this.lastError = '';
      this.updateAllUI();
      try {
        const ok = await this.ensureFreshToken();
        if (!ok) return false;
        const payload = this.buildPayload();
        const res = await this._fetchWithTimeout(`${SB_URL}/rest/v1/${TABLE_NAME}?on_conflict=user_id`, {
          method: 'POST',
          headers: {
            'apikey': SB_KEY,
            'Authorization': `Bearer ${this.session.access_token}`,
            'Content-Type': 'application/json',
            'Prefer': 'resolution=merge-duplicates,return=minimal'
          },
          body: JSON.stringify([{
            user_id: this.session.user.id,
            payload,
            updated_at: new Date().toISOString()
          }])
        }, 25000);
        if (!res.ok) {
          const txt = await res.text().catch(() => '');
          if (res.status === 404 || /relation .* does not exist/i.test(txt)) {
            throw new Error('جدول teacher_backups در Supabase هنوز ساخته نشده است.');
          }
          throw new Error(`خطای ذخیره اطلاعات در ابر (کد ${res.status})`);
        }
        this.lastSyncAt = Date.now();
        this.pendingDirty = false;
        this.syncState = 'synced';
        this.lastError = '';
        this.saveSyncMeta();
        this.updateAllUI();
        if (!silent) notify(`☁️ اطلاعات متنی و ${toFaNum(this.lastSettingsSyncCount)} مورد تنظیمات سریع ذخیره شد.`);
        if (includeMedia) {
          this.syncPhotosIncremental(silent).catch(() => {});
        }
        return true;
      } catch (err) {
        this.pendingDirty = true;
        this.syncState = 'error';
        this.lastError = err.message || 'خطا در همگام‌سازی ابری';
        this.saveSyncMeta();
        this.updateAllUI();
        if (!silent) notify('❌ ' + this.lastError);
        return false;
      } finally {
        if (_useProgUp && window.DamProgress) window.DamProgress.done('همگام‌سازی ابری کامل شد ✅');
        this._isSyncingUp = false;
        if (this._resyncQueued) {
          this._resyncQueued = false;
          setTimeout(() => this.syncUp(true, includeMedia), 300);
        }
      }
    },

    async applyCloudPayload(payload) {
      if (!payload) return false;
      const cloudDb = payload.db;
      const cloudSettings = payload.settings;
      const cloudArchive = Array.isArray(payload.approvedExamsArchive) ? payload.approvedExamsArchive : [];
      try {
        if (Array.isArray(payload.fullSampleExamBankV101) && payload.fullSampleExamBankV101.length) {
          const curBank = JSON.parse(localStorage.getItem('danesh_full_sample_exam_bank_v101') || '[]');
          const m = new Map();
          [...(Array.isArray(curBank) ? curBank : []), ...payload.fullSampleExamBankV101].forEach(it => { if (it && it.id) m.set(it.id, it); });
          localStorage.setItem('danesh_full_sample_exam_bank_v101', JSON.stringify(Array.from(m.values())));
        }
        if (Array.isArray(payload.gradedPapersV102) && payload.gradedPapersV102.length) {
          const curP = JSON.parse(localStorage.getItem('danesh_amooz_man_graded_papers_v102') || '[]');
          const mp = new Map();
          [...(Array.isArray(curP) ? curP : []), ...payload.gradedPapersV102].forEach(it => { if (it && it.id) mp.set(it.id, it); });
          localStorage.setItem('danesh_amooz_man_graded_papers_v102', JSON.stringify(Array.from(mp.values())));
        }
      } catch (_) {}

      this._isRestoring = true;
      try {
        // v13.0.130: ادغام غیرمخرب آرشیو آزمون‌های تاییدشده معلم (حفظ کامل آرشیوهای محلی + ابری بدون پاک شدن هیچ موردی)
        if (cloudArchive.length > 0) {
          try {
            const localArch = (window.ExamApp && window.ExamApp.state && Array.isArray(window.ExamApp.state.approvedExamsArchive))
              ? window.ExamApp.state.approvedExamsArchive
              : (() => { try { const st = JSON.parse(localStorage.getItem('danesh_amooz_man_ultimate_v2') || localStorage.getItem('danesh_exam_studio_v1') || '{}'); return Array.isArray(st.approvedExamsArchive) ? st.approvedExamsArchive : []; } catch (_) { return []; } })();
            const mergedMap = new Map();
            [...localArch, ...cloudArchive].forEach(it => {
              if (!it || typeof it !== 'object') return;
              const k = String(it.archiveId || `${it.title}_${it.savedDate}`);
              if (!mergedMap.has(k)) mergedMap.set(k, it);
            });
            const mergedList = Array.from(mergedMap.values()).sort((a, b) => (Number(b.archiveId) || 0) - (Number(a.archiveId) || 0));
            if (window.ExamApp && window.ExamApp.state) {
              window.ExamApp.state.approvedExamsArchive = mergedList;
              if (typeof window.ExamApp.save === 'function') window.ExamApp.save();
              if (typeof window.ExamApp.renderApprovedArchiveList === 'function') window.ExamApp.renderApprovedArchiveList();
            } else {
              const st = JSON.parse(localStorage.getItem('danesh_amooz_man_ultimate_v2') || '{}');
              st.approvedExamsArchive = mergedList;
              localStorage.setItem('danesh_amooz_man_ultimate_v2', JSON.stringify(st));
            }
          } catch (_) {}
        }
        if (cloudDb && Array.isArray(cloudDb.schools)) {
          const existingPhotoById = new Map();
          for (const { student: st } of iterateAllStudents()) {
            if (typeof st.photo === 'string' && st.photo.startsWith('data:image/')) {
              existingPhotoById.set(st.id, { photo: st.photo, hash: st._photoHash || fnv1aHash(st.photo) });
            }
          }
          const prevCachedBook = (typeof db !== 'undefined' && db && db.cachedBook) ? db.cachedBook : null;
          const prevBookLibrary = (typeof db !== 'undefined' && db && Array.isArray(db.bookLibrary)) ? db.bookLibrary : [];
          const clean = typeof sanitizeDb === 'function' ? sanitizeDb(cloudDb) : cloudDb;

          // v13.0.130: حفظ کامل فهرست کتاب‌ها و متن صفحات محلی هنگام همگام‌سازی ابری یا بروزرسانی
          const hasRealBookData = (b) => Boolean(
            b && typeof b === 'object' && (
              (b.name && String(b.name).trim().length > 0) ||
              (Number(b.pageCount) > 0) ||
              (b.pages && typeof b.pages === 'object' && Object.keys(b.pages).length > 0)
            )
          );
          const mergeBookRecords = (cloudB, localB) => {
            if (!hasRealBookData(localB)) return cloudB;
            if (!hasRealBookData(cloudB)) return { ...localB };
            const mergedPages = { ...(localB.pages || {}), ...(cloudB.pages || {}) };
            return {
              ...localB,
              ...cloudB,
              pages: mergedPages,
              pageCount: Math.max(Number(localB.pageCount) || 0, Number(cloudB.pageCount) || 0, Object.keys(mergedPages).length),
              notes: { ...(localB.notes || {}), ...(cloudB.notes || {}) },
              solvedActivities: { ...(localB.solvedActivities || {}), ...(cloudB.solvedActivities || {}) },
              bookmarks: (Array.isArray(cloudB.bookmarks) && cloudB.bookmarks.length) ? cloudB.bookmarks : (Array.isArray(localB.bookmarks) ? localB.bookmarks : []),
              extractedBank: (Array.isArray(cloudB.extractedBank) && cloudB.extractedBank.length) ? cloudB.extractedBank : (Array.isArray(localB.extractedBank) ? localB.extractedBank : [])
            };
          };

          if (hasRealBookData(prevCachedBook)) {
            if (!hasRealBookData(clean.cachedBook)) {
              clean.cachedBook = { ...prevCachedBook };
            } else if ((prevCachedBook.id && prevCachedBook.id === clean.cachedBook.id) || (prevCachedBook.name && prevCachedBook.name === clean.cachedBook.name)) {
              clean.cachedBook = mergeBookRecords(clean.cachedBook, prevCachedBook);
            }
          }

          if (prevBookLibrary.length > 0) {
            const cloudLib = Array.isArray(clean.bookLibrary) ? clean.bookLibrary : [];
            const mergedLib = [];
            const seenKeys = new Set();
            const bookKey = (b) => (b?.id && b.id !== 'default_book') ? ('id:' + b.id) : ('name:' + String(b?.name || '').trim());
            for (const cb of cloudLib) {
              if (!hasRealBookData(cb)) continue;
              const k = bookKey(cb);
              const localMatch = prevBookLibrary.find(lb => hasRealBookData(lb) && ((cb.id && lb.id === cb.id) || (cb.name && lb.name === cb.name)));
              mergedLib.push(localMatch ? mergeBookRecords(cb, localMatch) : cb);
              seenKeys.add(k);
              if (cb.name) seenKeys.add('name:' + String(cb.name).trim());
            }
            for (const lb of prevBookLibrary) {
              if (!hasRealBookData(lb)) continue;
              const k = bookKey(lb);
              const nk = lb.name ? ('name:' + String(lb.name).trim()) : '';
              if (!seenKeys.has(k) && (!nk || !seenKeys.has(nk))) {
                mergedLib.push({ ...lb });
                seenKeys.add(k);
                if (nk) seenKeys.add(nk);
              }
            }
            clean.bookLibrary = mergedLib;
          }

          for (const { student: st } of iterateAllStudents(clean)) {
            const localRec = existingPhotoById.get(st.id);
            if (localRec && (!st.photo || !st.photo.startsWith('data:image/'))) {
              if (!st._photoHash || st._photoHash === localRec.hash) {
                st.photo = localRec.photo;
                st._photoHash = localRec.hash;
              }
            }
          }

          if (typeof db !== 'undefined') db = clean;
          else window.db = clean;

          if (typeof savePersistent === 'function') await savePersistent();
        }

        if (cloudSettings) {
          this.applyAppSettings(cloudSettings);
        }

        if (typeof renderAll === 'function') renderAll();
        if (window.TeachAssistant && typeof window.TeachAssistant.renderCachedBookUI === 'function') {
          try { window.TeachAssistant.renderCachedBookUI(); } catch (_) {}
        }
        return true;
      } finally {
        this._isRestoring = false;
      }
    },

    async syncDown(silent = false) {
      if (!this.isLoggedIn()) return false;
      const _useProgDown = !silent && !!window.DamProgress;
      if (_useProgDown) {
        window.DamProgress.start({
          title: '⬇️ بازیابی اطلاعات از ابر',
          stage: 'در حال دریافت آخرین نسخه اطلاعات از سرور ابری...',
          estimatedSec: 12,
          cancellable: true
        });
      }
      this.syncState = 'syncing';
      this.lastError = '';
      this.updateAllUI();
      try {
        const rec = await this.fetchCloudRecord();
        if (!rec || !rec.payload || (!rec.payload.db && !rec.payload.settings)) {
          this.syncState = 'synced';
          this.updateAllUI();
          if (!silent) notify('ℹ️ هنوز نسخه‌ای در حساب ابری ذخیره نشده است؛ روی «ذخیره فوری در ابر» بزنید.');
          return false;
        }
        const stats = countDbItems(rec.payload.db);
        const ok = await this.applyCloudPayload(rec.payload);
        if (ok) {
          this.lastSyncAt = Date.now();
          this.pendingDirty = false;
          this.syncState = 'synced';
          this.saveSyncMeta();
          this.updateAllUI();
          if (!silent) notify(`☁️ داده‌ها و تنظیمات کامل بارگذاری شد (${toFaNum(stats.schools)} مدرسه، ${toFaNum(stats.students)} دانش‌آموز). عکس‌ها در پس‌زمینه دریافت می‌شوند...`);
          this.restorePhotosInBackground(silent).catch(() => {});
          return true;
        }
        return false;
      } catch (err) {
        this.syncState = 'error';
        this.lastError = err.message || 'خطا در بازیابی ابری';
        this.updateAllUI();
        if (!silent) notify('❌ ' + this.lastError);
        return false;
      } finally {
        if (_useProgDown && window.DamProgress) window.DamProgress.done('بازیابی ابری انجام شد ✅');
      }
    },

    async optimizeAndSyncPhotosManual() {
      this._photoDrawerOpen = true;
      await this.migrateExistingPhotosToWebP320(false, true);
      if (this.isLoggedIn()) {
        await this.syncPhotosIncremental(false);
        await this.restorePhotosInBackground(false);
      }
    },

    async reconcileOnSignIn() {
      try {
        const rec = await this.fetchCloudRecord();
        const localDb = (typeof db !== 'undefined' && db) ? db : { schools: [] };
        const localStats = countDbItems(localDb);
        const cloudPayload = rec?.payload || null;
        const cloudDb = cloudPayload?.db || null;
        const cloudStats = countDbItems(cloudDb);

        if (cloudStats.total > 0 && localStats.total === 0) {
          await this.applyCloudPayload(cloudPayload);
          this.lastSyncAt = Date.now();
          this.syncState = 'synced';
          this.saveSyncMeta();
          this.updateAllUI();
          notify(`☁️ داده‌ها و تنظیمات حساب ابری بازیابی شد (${toFaNum(cloudStats.schools)} مدرسه، ${toFaNum(cloudStats.students)} دانش‌آموز).`);
          this.restorePhotosInBackground(false).catch(() => {});
          return;
        }
        if (cloudStats.total === 0 && localStats.total > 0) {
          if (cloudPayload?.settings && !safeLsGet('danesh_theme_v5')) {
            this.applyAppSettings(cloudPayload.settings);
          }
          await this.syncUp(false, true);
          return;
        }
        if (cloudStats.total > 0 && localStats.total > 0) {
          const cloudTime = Number(cloudPayload?.updatedAt) || new Date(rec?.updated_at || 0).getTime() || 0;
          const localTime = Number(localDb._updatedAt) || 0;
          if (cloudTime > localTime) {
            const choice = await this.openConflictModal(localStats, cloudStats, localTime, cloudTime);
            if (choice === 'cloud') {
              await this.applyCloudPayload(cloudPayload);
              this.lastSyncAt = Date.now();
              this.syncState = 'synced';
              this.saveSyncMeta();
              this.updateAllUI();
              notify('☁️ نسخه جدیدتر (داده‌ها و تنظیمات) از ابر بارگذاری شد.');
              this.restorePhotosInBackground(false).catch(() => {});
              return;
            }
            if (choice === 'cancel') {
              this.syncState = 'idle';
              this.updateAllUI();
              return;
            }
          }
          await this.syncUp(false, true);
          return;
        }
        if (cloudPayload?.settings) {
          this.applyAppSettings(cloudPayload.settings);
        }
        this.syncState = 'synced';
        this.updateAllUI();
      } catch (err) {
        this.syncState = 'error';
        this.lastError = err.message || 'خطا در بررسی نسخه ابری';
        this.updateAllUI();
        notify('⚠️ ' + this.lastError);
      }
    },

    scheduleAutoSync() {
      if (window.__V1100_FROZEN_ACTIVE || this._isRestoring || !this.isLoggedIn()) return;
      this.pendingDirty = true;
      this.saveSyncMeta();
      clearTimeout(this._debounceTimer);
      this._debounceTimer = setTimeout(() => {
        this.syncUp(true, true);
      }, 2200);
    },

    hookAppPipelines() {
      if (window.DamHooks) {
        window.DamHooks.after('savePersistent', 'v987-cloud-auto-sync', () => {
          SupabaseCloudSync.scheduleAutoSync();
        });
      }

      if (typeof Storage !== 'undefined' && !Storage.prototype._v987SettingsHooked) {
        const nativeSetItem = Storage.prototype.setItem;
        const nativeRemoveItem = Storage.prototype.removeItem;
        Storage.prototype.setItem = function(key, value) {
          let prev = null;
          try {
            if (this === window.localStorage && isSyncedSettingKey(key)) {
              prev = Storage.prototype.getItem.call(this, key);
            }
          } catch (_) {}
          const res = nativeSetItem.apply(this, arguments);
          try {
            if (this === window.localStorage && isSyncedSettingKey(key) && String(value) !== String(prev)) {
              SupabaseCloudSync.scheduleAutoSync();
            }
          } catch (_) {}
          return res;
        };
        Storage.prototype.removeItem = function(key) {
          const res = nativeRemoveItem.apply(this, arguments);
          try {
            if (this === window.localStorage && isSyncedSettingKey(key)) {
              SupabaseCloudSync.scheduleAutoSync();
            }
          } catch (_) {}
          return res;
        };
        Storage.prototype._v987SettingsHooked = true;
      }

      window.previewStudentPhoto = async function(e) {
        const f = e?.target?.files?.[0];
        if (!f) return;
        try {
          const res = await compressStudentPhotoV987(f, PHOTO_MAX_SIDE, PHOTO_QUALITY);
          const prevEl = document.getElementById('photoPreview');
          const dataEl = document.getElementById('photoData');
          if (prevEl) prevEl.innerHTML = `<img src="${res.dataUrl}">`;
          if (dataEl) dataEl.value = res.dataUrl;
          const kb = Math.max(1, Math.round(res.bytes / 1024));
          notify(`📸 عکس بهینه‌سازی شد (${res.width}×${res.height} · ${toFaNum(kb)} کیلوبایت ${res.format.toUpperCase()})`);
        } catch (err) {
          notify('⚠️ خطا در فشرده‌سازی عکس دانش‌آموز: ' + (err?.message || err));
        }
        if (e?.target) e.target.value = '';
      };
      try { previewStudentPhoto = window.previewStudentPhoto; } catch (_) {}

      window.quickUploadStudentPhotoInline = async function(sid, cid, stid, ev) {
        try { if (ev && ev.stopPropagation) ev.stopPropagation(); } catch (_) {}
        const f = ev?.target?.files?.[0];
        if (!f) return;
        try {
          const res = await compressStudentPhotoV987(f, PHOTO_MAX_SIDE, PHOTO_QUALITY);
          const found = iterateAllStudents().find(x => x.school.id === sid && x.cls.id === cid && x.student.id === stid);
          if (found) {
            found.student.photo = res.dataUrl;
            found.student._photoHash = res.hash;
            if (typeof save === 'function') save();
            const kb = Math.max(1, Math.round(res.bytes / 1024));
            notify(`✅ عکس دانش‌آموز ذخیره شد (${toFaNum(kb)} کیلوبایت ${res.format.toUpperCase()})`);
          }
        } catch (err) {
          notify('⚠️ خطا در ذخیره عکس: ' + (err?.message || err));
        }
        if (ev?.target) ev.target.value = '';
      };

      /* اتصال مستقیم تمام دکمه‌های «ورود با گوگل» در کل برنامه به جریان واقعی OAuth */
      window.signInWithGoogleQuick = function() {
        if (SupabaseCloudSync.isLoggedIn()) {
          SupabaseCloudSync.openModal();
        } else {
          SupabaseCloudSync.signInWithGoogle();
        }
      };
      window.v950OptimizeExistingPhotos = function(silent) {
        return SupabaseCloudSync.migrateExistingPhotosToWebP320(Boolean(silent), true);
      };
    },

    /* ==================== ۴. تعاملات هوشمند فرم احراز هویت ==================== */
    togglePasswordVisibility(inputId, btnEl) {
      const inp = document.getElementById(inputId);
      if (!inp) return;
      const isHidden = inp.type === 'password';
      inp.type = isHidden ? 'text' : 'password';
      if (btnEl) {
        btnEl.innerHTML = isHidden ? EYE_OFF_SVG : EYE_OPEN_SVG;
        btnEl.setAttribute('aria-pressed', isHidden ? 'true' : 'false');
        btnEl.title = isHidden ? 'مخفی کردن رمز عبور' : 'نمایش رمز عبور';
      }
    },

    updateAuthFormLiveValidation(prefix) {
      const emailEl = document.getElementById(prefix + '_sbEmail');
      const passEl = document.getElementById(prefix + '_sbPass');
      const confirmEl = document.getElementById(prefix + '_sbPassConfirm');
      const strengthFill = document.getElementById(prefix + '_strengthFill');
      const strengthLabel = document.getElementById(prefix + '_strengthLabel');
      const strengthHint = document.getElementById(prefix + '_strengthHint');
      const matchMsg = document.getElementById(prefix + '_matchMsg');
      const submitBtn = document.getElementById(prefix + '_sbSubmit');

      const emailRes = validateEmailFormat(emailEl ? emailEl.value : '');
      if (emailEl && emailEl.value.trim().length > 0) {
        emailEl.classList.toggle('is-invalid', !emailRes.valid);
        emailEl.classList.toggle('is-valid', emailRes.valid);
      } else if (emailEl) {
        emailEl.classList.remove('is-invalid', 'is-valid');
      }

      if (this._modalMode !== 'signup') {
        if (submitBtn) submitBtn.disabled = this._authBusy;
        return;
      }

      const passVal = passEl ? passEl.value : '';
      const confirmVal = confirmEl ? confirmEl.value : '';
      const st = evaluatePasswordStrength(passVal);

      if (strengthFill) {
        strengthFill.className = 'v986-strength-fill' + (st.level !== 'empty' ? (' ' + st.level) : '');
      }
      if (strengthLabel) {
        const color = st.level === 'strong' ? '#059669' : (st.level === 'medium' ? '#D97706' : (st.level === 'weak' ? '#DC2626' : '#64748B'));
        strengthLabel.style.color = color;
        strengthLabel.textContent = st.label;
      }
      if (strengthHint) strengthHint.textContent = st.hint;

      let passwordsMatch = false;
      if (confirmVal.length === 0) {
        if (matchMsg) { matchMsg.className = 'v986-inline-msg'; matchMsg.textContent = ''; }
        if (confirmEl) confirmEl.classList.remove('is-invalid', 'is-valid');
      } else if (passVal !== confirmVal) {
        if (matchMsg) { matchMsg.className = 'v986-inline-msg err'; matchMsg.textContent = '❌ رمز عبور و تکرار آن یکسان نیستند.'; }
        if (confirmEl) { confirmEl.classList.add('is-invalid'); confirmEl.classList.remove('is-valid'); }
      } else {
        passwordsMatch = true;
        if (matchMsg) { matchMsg.className = 'v986-inline-msg ok'; matchMsg.textContent = '✅ دو رمز عبور کاملاً مطابقت دارند.'; }
        if (confirmEl) { confirmEl.classList.remove('is-invalid'); confirmEl.classList.add('is-valid'); }
      }

      const canSubmit = !this._authBusy && emailRes.valid && st.meetsMinimum && passwordsMatch;
      if (submitBtn) {
        submitBtn.disabled = !canSubmit;
        submitBtn.classList.toggle('v986-btn-disabled', !canSubmit);
      }
    },

    updateChangePassLiveValidation(prefix) {
      const p1El = document.getElementById(prefix + '_sbNewPass');
      const p2El = document.getElementById(prefix + '_sbNewPassConfirm');
      const fillEl = document.getElementById(prefix + '_chgStrengthFill');
      const lblEl = document.getElementById(prefix + '_chgStrengthLabel');
      const hintEl = document.getElementById(prefix + '_chgStrengthHint');
      const matchEl = document.getElementById(prefix + '_chgMatchMsg');
      const btnEl = document.getElementById(prefix + '_chgSubmit');

      const p1 = p1El ? p1El.value : '';
      const p2 = p2El ? p2El.value : '';
      const st = evaluatePasswordStrength(p1);

      if (fillEl) fillEl.className = 'v986-strength-fill' + (st.level !== 'empty' ? (' ' + st.level) : '');
      if (lblEl) {
        const color = st.level === 'strong' ? '#059669' : (st.level === 'medium' ? '#D97706' : (st.level === 'weak' ? '#DC2626' : '#64748B'));
        lblEl.style.color = color;
        lblEl.textContent = st.label;
      }
      if (hintEl) hintEl.textContent = st.hint;

      let matched = false;
      if (!p2) {
        if (matchEl) { matchEl.className = 'v986-inline-msg'; matchEl.textContent = ''; }
        if (p2El) p2El.classList.remove('is-invalid', 'is-valid');
      } else if (p1 !== p2) {
        if (matchEl) { matchEl.className = 'v986-inline-msg err'; matchEl.textContent = '❌ رمز جدید و تکرار آن یکسان نیستند.'; }
        if (p2El) { p2El.classList.add('is-invalid'); p2El.classList.remove('is-valid'); }
      } else {
        matched = true;
        if (matchEl) { matchEl.className = 'v986-inline-msg ok'; matchEl.textContent = '✅ دو رمز عبور جدید مطابقت دارند.'; }
        if (p2El) { p2El.classList.remove('is-invalid'); p2El.classList.add('is-valid'); }
      }

      const canSubmit = !this._changePassBusy && st.meetsMinimum && matched;
      if (btnEl) {
        btnEl.disabled = !canSubmit;
        btnEl.classList.toggle('v986-btn-disabled', !canSubmit);
      }
    },

    renderPasswordFieldHTML(id, placeholder, autocomplete, onInputJs) {
      return `
        <div class="v986-pass-wrap">
          <input type="password" id="${id}" class="v985-field" dir="ltr" placeholder="${safeEsc(placeholder)}" autocomplete="${autocomplete}" oninput="${onInputJs}">
          <button type="button" class="v986-eye-btn" aria-label="نمایش یا مخفی کردن رمز عبور" title="نمایش رمز عبور" onclick="SupabaseCloudSync.togglePasswordVisibility('${id}', this)">
            ${EYE_OPEN_SVG}
          </button>
        </div>
      `;
    },

    renderPhotoBarHTML() {
      const ps = this.getPhotoStats();
      const logged = this.isLoggedIn();
      const showProgress = this.photoSyncState === 'migrating' || this.photoSyncState === 'uploading' || this.photoSyncState === 'downloading';
      const syncSummary = logged
        ? `همگام در ابر: <b>${toFaNum(ps.syncedCount)}</b> از <b>${toFaNum(ps.withLocalPhoto)}</b> عکس` +
          (ps.pendingUpload > 0 ? ` · <span style="color:#C2410C">${toFaNum(ps.pendingUpload)} در صف آپلود</span>` : '') +
          (ps.pendingDownload > 0 ? ` · <span style="color:#1D4ED8">${toFaNum(ps.pendingDownload)} در صف دریافت</span>` : '')
        : `فشرده‌شده (WebP/JPEG): <b>${toFaNum(ps.optimizedCount)}</b> از <b>${toFaNum(ps.withLocalPhoto)}</b> عکس`;

      return `
        <div class="v985-photo-bar">
          <div class="v985-photo-stats">
            <div>
              <b style="color:var(--primary,#EA580C)">🖼️ مدیریت هوشمند عکس‌ها (۳۲۰×۳۲۰ WebP)</b>
              <div class="muted" style="font-size:11.5px;margin-top:2px">
                ${toFaNum(ps.withLocalPhoto)} عکس روی دستگاه (~${toFaNum(ps.totalPhotoKB)} کیلوبایت) · ${syncSummary}
              </div>
            </div>
            <button type="button" class="btn soft btn-sm" onclick="SupabaseCloudSync.optimizeAndSyncPhotosManual()">
              ${logged ? '⚡ فشرده‌سازی و همگام‌سازی عکس‌ها' : '⚡ فشرده‌سازی عکس‌های موجود'}
            </button>
          </div>
          ${showProgress ? `
            <div>
              <div style="font-size:11.5px;font-weight:700;color:#1D4ED8;margin-bottom:4px">${safeEsc(this.photoProgressText)}</div>
              <div class="v985-progress-track"><div class="v985-progress-fill" style="width:${Math.max(6, Math.min(100, this.photoProgressPct))}%"></div></div>
            </div>
          ` : (this.photoProgressText ? `<div style="font-size:11.5px;font-weight:700;color:${this.photoSyncState === 'error' ? '#B91C1C' : '#047857'}">${safeEsc(this.photoProgressText)}</div>` : '')}
        </div>
      `;
    },

    _friendlySyncError(rawErr) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return 'دستگاه آفلاین است؛ پس از اتصال به اینترنت به‌صورت خودکار دوباره همگام می‌شود.';
      }
      const msg = String(rawErr || '').trim();
      if (!msg) return 'اتصال اینترنت را بررسی کرده و چند لحظه بعد دوباره تلاش کنید.';
      if (/failed to fetch|networkerror|load failed|network request failed|err_internet|err_connection/i.test(msg)) {
        return 'ارتباط با سرور ابری برقرار نشد؛ پایداری اتصال اینترنت را بررسی کرده و دوباره تلاش کنید.';
      }
      if (/abort|timeout|timed out|504|502|503/i.test(msg)) {
        return 'پاسخ‌گویی سرور زمان‌بر شد (تایم‌اوت شبکه)؛ چند لحظه بعد دوباره تلاش کنید.';
      }
      if (/401|jwt|expired|invalid.*token|not authorized|unauthenticated/i.test(msg)) {
        return 'نشست ابری منقضی شده است؛ لطفاً یک‌بار خارج شده و دوباره وارد شوید.';
      }
      if (/413|payload|too large|quota/i.test(msg)) {
        return 'حجم داده‌ها یا عکس‌ها زیاد است؛ از بخش پشتیبان‌گیری یک نسخه محلی ذخیره کنید.';
      }
      return msg;
    },

    renderCardHTML(prefix) {
      const logged = this.isLoggedIn();
      const email = this.session?.user?.email || '';
      const teacherName = this.session?.user?.name || safeLsGet('teacher_name') || '';
      const avatar = this.session?.user?.avatar || '';
      const isGoogleUser = this.session?.user?.provider === 'google';

      let stCls = 'v985-status-box';
      let stText = '☁️ برای همگام‌سازی کامل داده‌ها، تنظیمات، کلیدهای هوش مصنوعی و عکس‌ها روی سرور، با گوگل یا ایمیل وارد شوید.';

      if (logged) {
        if (this.syncState === 'syncing') {
          stText = '⏳ در حال همگام‌سازی سریع داده‌های متنی و تنظیمات با سرور ابری...';
        } else if (this.syncState === 'error' || this.photoSyncState === 'error') {
          stCls += ' err';
          const friendlyReason = this._friendlySyncError(this.lastError);
          const lastOkNote = this.lastSyncAt ? `<div style="font-size:11px;opacity:.85;margin-top:4px">آخرین ذخیره موفق: ${safeEsc(formatTimeFa(this.lastSyncAt))}</div>` : '';
          const netOnline = (typeof navigator === 'undefined' || navigator.onLine !== false);
          const outboxCnt = (window.DamVirtualOutbox && typeof window.DamVirtualOutbox.count === 'function') ? window.DamVirtualOutbox.count() : 0;
          stText = `<div class="v1394-sync-diag">
            <div style="font-weight:900;color:#B91C1C">⚠️ علت خطای همگام‌سازی</div>
            <div style="font-size:12.5px;line-height:1.6">${safeEsc(friendlyReason)}</div>
            <div class="v1394-sync-meta">
              <span>اتصال: <b>${netOnline ? '🟢 آنلاین' : '🔴 آفلاین'}</b></span>
              <span>صف آفلاین: <b>${toFaNum(outboxCnt)} مورد</b></span>
            </div>
            ${lastOkNote}
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px">
              <button type="button" class="btn sm primary" onclick="window.SupabaseCloudSync && window.SupabaseCloudSync.retrySyncNowV1394()">🔄 تلاش مجدد همگام‌سازی</button>
            </div>
          </div>`;
        } else if (this.syncState === 'offline') {
          stText = '📴 آفلاین — تغییرات روی دستگاه محفوظ است و به‌محض اتصال اینترنت خودکار همگام می‌شوند.';
        } else {
          stCls += ' ok';
          stText = `✅ همگام‌سازی ابری فعال · آخرین ذخیره: ${safeEsc(formatTimeFa(this.lastSyncAt))}`;
        }
      } else if (this.lastError) {
        stCls += ' err';
        stText = `⚠️ ${safeEsc(this._friendlySyncError(this.lastError))}`;
      }

      if (logged) {
        const dbStats = countDbItems((typeof db !== 'undefined' && db) ? db : window.db);
        const ps = this.getPhotoStats();
        const setCount = this.lastSettingsSyncCount || this.collectAppSettings().count;

        return `
          <div class="v985-sync-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px">
              <b style="color:var(--primary,#EA580C);font-size:14.5px">☁️ همگام‌سازی ۱۰۰٪ کامل ابری (Supabase)</b>
              <span class="chip" style="background:#ECFDF5;color:#047857;border-color:#6EE7B7">متصل · v${V987_VERSION}</span>
            </div>

            <div class="v987-user-banner">
              ${avatar ? `<img src="${safeEsc(avatar)}" alt="" class="v987-user-avatar" referrerpolicy="no-referrer" onerror="this.style.display='none'">` : ''}
              <div style="min-width:0;flex:1">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                  <b style="font-size:13px">${safeEsc(teacherName || 'حساب معلم')}</b>
                  ${isGoogleUser ? `<span class="v987-provider-badge">${GOOGLE_LOGO_SVG} گوگل</span>` : ''}
                </div>
                <div class="muted" style="font-size:11.5px;overflow:hidden;text-overflow:ellipsis" dir="ltr">${safeEsc(email)}</div>
              </div>
            </div>

            <div class="${stCls}">${stText}</div>

            <div style="display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 8px;font-size:11px">
              <span class="chip" style="background:#FFF7ED;color:#9A3412;border-color:#FDBA74">📝 ${toFaNum(dbStats.schools)} مدرسه · ${toFaNum(dbStats.classes)} کلاس · ${toFaNum(dbStats.students)} دانش‌آموز</span>
              <span class="chip" style="background:#EFF6FF;color:#1D4ED8;border-color:#BFDBFE">⚙️ ${toFaNum(setCount)} تنظیم + آرشیوها</span>
              <span class="chip" style="background:#ECFDF5;color:#047857;border-color:#A7F3D0">🖼️ ${toFaNum(ps.syncedCount)}/${toFaNum(ps.withLocalPhoto)} عکس</span>
            </div>

            <details data-cloud-photo-drawer="1" ${this._photoDrawerOpen ? 'open' : ''} ontoggle="if(window.SupabaseCloudSync){window.SupabaseCloudSync._photoDrawerOpen=this.open;}" style="margin-bottom:8px;border:1px solid var(--border);border-radius:10px;padding:6px 9px;background:var(--bg-panel)">
              <summary style="cursor:pointer;font-size:11.5px;font-weight:800;color:var(--primary);list-style:none;display:flex;justify-content:space-between;align-items:center">
                <span>🖼️ مدیریت و فشرده‌سازی عکس‌های ابری</span>
                <span style="font-size:11px;color:var(--muted)">▼</span>
              </summary>
              <div style="margin-top:6px">${this.renderPhotoBarHTML()}</div>
            </details>

            <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px">
              <button type="button" class="btn primary btn-sm" onclick="SupabaseCloudSync.syncUp(false, true)">☁️ ذخیره فوری در ابر</button>
              <button type="button" class="btn soft btn-sm" onclick="SupabaseCloudSync.syncDown(false)">⬇️ بازیابی از ابر</button>
              <button type="button" class="btn soft btn-sm" onclick="SupabaseCloudSync.toggleChangePasswordPanel()">${isGoogleUser ? '🔑 تنظیم رمز عبور' : '🔑 تغییر رمز عبور'}</button>
              <button type="button" class="btn danger btn-sm" onclick="SupabaseCloudSync.openLogoutModal()">🚪 خروج امن</button>
            </div>

            ${this._changePassOpen ? `
              <form class="v986-chgpass-panel" onsubmit="event.preventDefault(); SupabaseCloudSync.handleChangePassSubmit('${prefix}')">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
                  <b style="font-size:13px;color:var(--primary,#EA580C)">🔑 ${isGoogleUser ? 'تنظیم رمز عبور پشتیبان' : 'تغییر رمز عبور حساب کاربری'}</b>
                  <button type="button" class="btn soft btn-sm" style="padding:3px 8px;font-size:11px" onclick="SupabaseCloudSync.toggleChangePasswordPanel()">بستن</button>
                </div>
                <label class="v986-field-label" for="${prefix}_sbNewPass">رمز عبور جدید</label>
                ${this.renderPasswordFieldHTML(prefix + '_sbNewPass', 'حداقل ۸ کاراکتر شامل حرف و عدد', 'new-password', `SupabaseCloudSync.updateChangePassLiveValidation('${prefix}')`)}
                <div class="v986-strength-box">
                  <div style="display:flex;justify-content:space-between;align-items:center">
                    <span>قدرت رمز عبور جدید:</span>
                    <b id="${prefix}_chgStrengthLabel">—</b>
                  </div>
                  <div class="v986-strength-track"><div id="${prefix}_chgStrengthFill" class="v986-strength-fill"></div></div>
                  <div id="${prefix}_chgStrengthHint" class="muted" style="font-size:11px">حداقل ۸ کاراکتر شامل حرف و عدد</div>
                </div>
                <label class="v986-field-label" for="${prefix}_sbNewPassConfirm">تکرار رمز عبور جدید</label>
                ${this.renderPasswordFieldHTML(prefix + '_sbNewPassConfirm', 'رمز عبور جدید را دوباره وارد کنید', 'new-password', `SupabaseCloudSync.updateChangePassLiveValidation('${prefix}')`)}
                <div id="${prefix}_chgMatchMsg" class="v986-inline-msg"></div>
                <button type="submit" id="${prefix}_chgSubmit" class="btn primary btn-sm v986-submit-btn v986-btn-disabled" style="width:100%" disabled>
                  ${this._changePassBusy ? '⏳ در حال ذخیره رمز جدید...' : '✅ ثبت رمز عبور جدید'}
                </button>
              </form>
            ` : ''}
          </div>
        `;
      }

      const isSignup = this._modalMode === 'signup';
      const defaultName = safeLsGet('teacher_name') || '';

      return `
        <div class="v985-sync-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px">
            <b style="color:var(--primary,#EA580C);font-size:14.5px">☁️ حساب کاربری حرفه‌ای و همگام‌سازی ابری</b>
          </div>
          <div class="${stCls}">${stText}</div>

          <button type="button" class="v987-google-btn" ${this._authBusy ? 'disabled' : ''} onclick="SupabaseCloudSync.signInWithGoogle()">
            ${GOOGLE_LOGO_SVG}
            <span>${this._authBusy ? '⏳ در حال انتقال به گوگل...' : 'ورود سریع و امن با حساب گوگل (Google)'}</span>
          </button>

          <div class="v987-divider">یا با ایمیل و رمز عبور</div>

          <div style="display:flex;gap:6px;margin-bottom:10px">
            <button type="button" class="btn ${!isSignup ? 'primary' : 'soft'} btn-sm" style="flex:1" onclick="SupabaseCloudSync.setAuthMode('login')">🔐 ورود با ایمیل</button>
            <button type="button" class="btn ${isSignup ? 'primary' : 'soft'} btn-sm" style="flex:1" onclick="SupabaseCloudSync.setAuthMode('signup')">✨ ساخت حساب جدید</button>
          </div>
          <form onsubmit="event.preventDefault(); SupabaseCloudSync.handleFormSubmit('${prefix}')">
            ${isSignup ? `
              <label class="v986-field-label" for="${prefix}_sbName">نام و نام خانوادگی دبیر</label>
              <input type="text" id="${prefix}_sbName" class="v985-field" placeholder="مثلاً استاد رضایی" value="${safeEsc(defaultName)}" autocomplete="name">
            ` : ''}
            <label class="v986-field-label" for="${prefix}_sbEmail">نشانی ایمیل</label>
            <input type="email" id="${prefix}_sbEmail" class="v985-field" dir="ltr" placeholder="name@gmail.com" autocomplete="email" oninput="SupabaseCloudSync.updateAuthFormLiveValidation('${prefix}')">

            <label class="v986-field-label" for="${prefix}_sbPass">رمز عبور</label>
            ${this.renderPasswordFieldHTML(
              prefix + '_sbPass',
              isSignup ? 'حداقل ۸ کاراکتر شامل حرف و عدد' : 'رمز عبور خود را وارد کنید',
              isSignup ? 'new-password' : 'current-password',
              `SupabaseCloudSync.updateAuthFormLiveValidation('${prefix}')`
            )}

            ${isSignup ? `
              <div class="v986-strength-box">
                <div style="display:flex;justify-content:space-between;align-items:center">
                  <span>قدرت رمز عبور:</span>
                  <b id="${prefix}_strengthLabel">—</b>
                </div>
                <div class="v986-strength-track"><div id="${prefix}_strengthFill" class="v986-strength-fill"></div></div>
                <div id="${prefix}_strengthHint" class="muted" style="font-size:11px">حداقل ۸ کاراکتر شامل حرف و عدد</div>
              </div>

              <label class="v986-field-label" for="${prefix}_sbPassConfirm">تکرار رمز عبور</label>
              ${this.renderPasswordFieldHTML(
                prefix + '_sbPassConfirm',
                'رمز عبور را دوباره وارد کنید',
                'new-password',
                `SupabaseCloudSync.updateAuthFormLiveValidation('${prefix}')`
              )}
              <div id="${prefix}_matchMsg" class="v986-inline-msg"></div>
            ` : ''}

            <div class="v985-btn-row">
              <button type="submit" id="${prefix}_sbSubmit" class="btn primary btn-sm v986-submit-btn ${isSignup ? 'v986-btn-disabled' : ''}" style="flex:1" ${(this._authBusy || isSignup) ? 'disabled' : ''}>
                ${this._authBusy
                  ? '⏳ در حال ارتباط با سرور...'
                  : (isSignup ? '✨ ثبت‌نام و فعال‌سازی همگام‌سازی' : '🔐 ورود و همگام‌سازی کامل')}
              </button>
              ${!isSignup ? `<button type="button" class="btn soft btn-sm" ${this._authBusy ? 'disabled' : ''} onclick="SupabaseCloudSync.handleResetFromForm('${prefix}')">فراموشی رمز</button>` : ''}
            </div>
          </form>
          ${this.renderPhotoBarHTML()}
        </div>
      `;
    },

    setAuthMode(mode) {
      this._modalMode = mode === 'signup' ? 'signup' : 'login';
      this.lastError = '';
      this.updateAllUI(true);
    },

    toggleChangePasswordPanel() {
      this._changePassOpen = !this._changePassOpen;
      this.updateAllUI(true);
    },

    async handleFormSubmit(prefix) {
      if (this._authBusy) return;
      const nameEl = document.getElementById(prefix + '_sbName');
      const emailEl = document.getElementById(prefix + '_sbEmail');
      const passEl = document.getElementById(prefix + '_sbPass');
      const confirmEl = document.getElementById(prefix + '_sbPassConfirm');
      const teacherName = nameEl ? nameEl.value : '';
      const email = emailEl ? emailEl.value : '';
      const pass = passEl ? passEl.value : '';
      const confirmPass = confirmEl ? confirmEl.value : pass;
      try {
        if (this._modalMode === 'signup') await this.signUp(email, pass, confirmPass, teacherName);
        else await this.signIn(email, pass);
      } catch (err) {
        notify('❌ ' + (err.message || 'خطا در ارتباط با سرور'));
      }
    },

    async handleChangePassSubmit(prefix) {
      if (this._changePassBusy) return;
      const p1El = document.getElementById(prefix + '_sbNewPass');
      const p2El = document.getElementById(prefix + '_sbNewPassConfirm');
      try {
        await this.changePassword(p1El ? p1El.value : '', p2El ? p2El.value : '');
      } catch (err) {
        notify('❌ ' + (err.message || 'خطا در تغییر رمز عبور'));
      }
    },

    async handleResetFromForm(prefix) {
      if (this._authBusy) return;
      const emailEl = document.getElementById(prefix + '_sbEmail');
      const email = emailEl ? emailEl.value : '';
      try {
        await this.resetPassword(email);
      } catch (err) {
        notify('❌ ' + (err.message || 'خطا در ارسال لینک بازیابی'));
      }
    },

    openModal() {
      let bd = document.getElementById('v985CloudSyncModal');
      if (!bd) {
        bd = document.createElement('div');
        bd.id = 'v985CloudSyncModal';
        bd.className = 'v985-modal-backdrop';
        bd.onclick = (e) => { if (e.target === bd) this.closeModal(); };
        bd.innerHTML = `
          <div class="v985-modal-card">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
              <b style="font-size:15px">☁️ حساب کاربری و همگام‌سازی ابری</b>
              <button type="button" class="btn soft btn-sm" onclick="SupabaseCloudSync.closeModal()">بستن ✕</button>
            </div>
            <div id="v985CloudSyncModalBody"></div>
          </div>
        `;
        document.body.appendChild(bd);
      }
      this.updateAllUI(true);
      bd.classList.add('open');
    },

    closeModal() {
      const bd = document.getElementById('v985CloudSyncModal');
      if (bd) bd.classList.remove('open');
    },

    async retrySyncNowV1394() {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        if (typeof toast === 'function') toast('📴 اینترنت دستگاه قطع است. پس از اتصال دوباره تلاش کنید.');
        this.updateAllUI(true);
        return { ok: false, reason: 'offline' };
      }
      try {
        if (window.DamVirtualOutbox && typeof window.DamVirtualOutbox.flush === 'function') {
          await window.DamVirtualOutbox.flush();
        }
      } catch (_) {}
      if (!this.isLoggedIn()) {
        if (typeof toast === 'function') toast('☁️ ابتدا وارد حساب ابری خود شوید.');
        return { ok: false, reason: 'guest' };
      }
      if (typeof toast === 'function') toast('🔄 در حال تلاش مجدد برای همگام‌سازی...');
      try {
        await this.syncUp(false, true);
        this.updateAllUI(true);
        return { ok: this.syncState !== 'error' };
      } catch (err) {
        this.lastError = String(err?.message || err || 'خطای نامشخص');
        this.syncState = 'error';
        this.updateAllUI(true);
        return { ok: false, reason: this.lastError };
      }
    },

    injectHeaderButton() {
      const row = document.getElementById('topbarSyncSlot') || document.querySelector('.brand-sub-row');
      if (!row || document.getElementById('btnTopCloudSync')) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'btnTopCloudSync';
      btn.className = 'top-ver-pill v985-cloud-pill is-guest';
      btn.onclick = () => this.openModal();
      btn.textContent = '☁️ ورود ابری';
      row.appendChild(btn);
    },

    _hasFocusedInput(container) {
      if (!container) return false;
      try {
        const ae = document.activeElement;
        return Boolean(ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA') && container.contains(ae));
      } catch (_) {
        return false;
      }
    },

    injectSettingsCards(forceRender = false) {
      ['setPane-account', 'setPane-data'].forEach(paneId => {
        const pane = document.getElementById(paneId);
        if (!pane) return;
        let host = document.getElementById('v985Host_' + paneId);
        if (!host) {
          host = document.createElement('div');
          host.id = 'v985Host_' + paneId;
          pane.insertBefore(host, pane.firstChild);
        }
        if (!forceRender && this._hasFocusedInput(host)) return;
        host.innerHTML = this.renderCardHTML('pane_' + paneId);
      });
    },

    unifyVersionBadges() {
      const tv = document.getElementById('topVersion');
      if (tv) tv.textContent = `نسخه ${V987_VERSION_FA}`;
      document.querySelectorAll('.subtle-highlight-pill').forEach(el => {
        if (/دانش‌آموز من/.test(el.textContent || '')) {
          el.textContent = `✨ دانش‌آموز من · v${V987_VERSION} Pro`;
        }
      });
      const metaVer = document.querySelector('meta[name="version"]');
      if (metaVer) metaVer.setAttribute('content', V987_VERSION);
      const metaDan = document.querySelector('meta[name="danesh-app-version"]');
      if (metaDan) metaDan.setAttribute('content', V987_VERSION);
    },

    updateAllUI(forceRender = false) {
      this.injectHeaderButton();
      const btn = document.getElementById('btnTopCloudSync');
      if (btn) {
        btn.classList.remove('is-guest', 'is-syncing', 'is-err');
        if (!this.isLoggedIn()) {
          btn.classList.add('is-guest');
          btn.textContent = '☁️ ورود ابری';
          btn.title = 'ورود با گوگل یا ایمیل برای همگام‌سازی کامل داده‌ها، تنظیمات و عکس‌ها';
        } else if (this.syncState === 'syncing' || this.photoSyncState === 'uploading' || this.photoSyncState === 'downloading') {
          btn.classList.add('is-syncing');
          btn.textContent = '⏳ در حال سینک...';
        } else if (this.syncState === 'error' || this.photoSyncState === 'error') {
          btn.classList.add('is-err');
          btn.textContent = '⚠️ خطای سینک';
          btn.title = '⚠️ ' + this._friendlySyncError(this.lastError) + ' — برای مشاهده علت و تلاش مجدد کلیک کنید';
        } else {
          const ps = this.getPhotoStats();
          btn.textContent = ps.withLocalPhoto > 0
            ? `☁️ سینک (${toFaNum(ps.syncedCount)}/${toFaNum(ps.withLocalPhoto)} عکس)`
            : '☁️ سینک کامل';
          btn.title = `متصل: ${this.session.user.email}`;
        }
      }
      const modalBody = document.getElementById('v985CloudSyncModalBody');
      if (modalBody && (forceRender || !this._hasFocusedInput(modalBody))) {
        modalBody.innerHTML = this.renderCardHTML('modal');
      }
      this.injectSettingsCards(forceRender);
      this.unifyVersionBadges();
    },

    async boot() {
      if (this._booted) {
        this.injectHeaderButton();
        this.unifyVersionBadges();
        return;
      }
      this._booted = true;
      this.loadSession();
      this.hookAppPipelines();
      this.updateAllUI(true);

      const cbResult = await this.handleOAuthCallbackOnBoot();

      if (!this._eventsBound) {
        this._eventsBound = true;
        window.addEventListener('online', () => {
          if (this.isLoggedIn() && (this.pendingDirty || this.syncState === 'error')) {
            this.syncUp(true, true);
          }
        });
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'hidden' && this.isLoggedIn() && this.pendingDirty) {
            this.syncUp(true, false);
          }
        });
        setTimeout(() => {
          // v13.0.130: غیرفعال‌سازی کاهش کیفیت خودکار عکس‌ها هنگام باز شدن برنامه برای حفظ کیفیت اصلی تصاویر
        }, 2500);

        if (!cbResult?.handled && this.isLoggedIn() && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
          setTimeout(() => {
            this.ensureFreshToken().then(ok => {
              if (!ok) return;
              if (this.pendingDirty) this.syncUp(true, true);
              else {
                this.restorePhotosInBackground(true).catch(() => {});
              }
            }).catch(() => {});
          }, 1800);
        }
      }
    }
  };

  window.SupabaseCloudSync = SupabaseCloudSync;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(() => SupabaseCloudSync.boot(), 350));
  } else {
    setTimeout(() => SupabaseCloudSync.boot(), 350);
  }
})();
;

/* --- Block #30 (id="v988CleanGlueHelpers") --- */
(function() {
  'use strict';

  function resolveActiveSchoolAndClass() {
    const s = (typeof findSchool === 'function' ? findSchool(window.currentSchoolId) : null) || (typeof db !== 'undefined' && db?.schools?.[0]) || null;
    const c = s ? ((typeof findClass === 'function' ? findClass(s.id, window.currentClassId) : null) || s.classes?.[0] || null) : null;
    return { s, c };
  }

  window.onToggleIncludeZeroScore = function(checked) {
    try {
      localStorage.setItem('rule_include_zero_score', checked ? '1' : '0');
    } catch (_) {}
    if (typeof window.saveRules === 'function') {
      window.saveRules();
    } else if (typeof window.updateLiveFormulaPreview === 'function') {
      window.updateLiveFormulaPreview();
    }
  };

  window.openMovedPracticalTool = function() {
    const { s, c } = resolveActiveSchoolAndClass();
    if (!s || !c) {
      if (typeof toast === 'function') toast('ابتدا یک مدرسه و کلاس ایجاد کنید.');
      return;
    }
    if (window.PracticalWorkManager && typeof window.PracticalWorkManager.openClassPracticalModal === 'function') {
      window.PracticalWorkManager.openClassPracticalModal(s.id, c.id);
    }
  };

  window.scrollToEmbeddedGradingDashboard = function() {
    const el = document.getElementById('v988EmbeddedGradingDashboard');
    if (window.GradingSettingsDashboard && typeof window.GradingSettingsDashboard.renderInline === 'function') {
      window.GradingSettingsDashboard.renderInline();
    }
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  window.openMovedPhotoSwapTool = function() {
    const { s, c } = resolveActiveSchoolAndClass();
    if (!s || !c) {
      if (typeof toast === 'function') toast('ابتدا یک مدرسه و کلاس ایجاد کنید.');
      return;
    }
    if (window.PhotoSwapManager && typeof window.PhotoSwapManager.openModal === 'function') {
      window.PhotoSwapManager.openModal(s.id, c.id);
    }
  };

  window.openMovedPhotoInspectorTool = function() {
    const { s, c } = resolveActiveSchoolAndClass();
    if (!s || !c) {
      if (typeof toast === 'function') toast('ابتدا یک مدرسه و کلاس ایجاد کنید.');
      return;
    }
    if (window.ClassPhotoInspectorAI && typeof window.ClassPhotoInspectorAI.openModal === 'function') {
      window.ClassPhotoInspectorAI.openModal(s.id, c.id);
    }
  };

  // Sync zero-score toggle checkbox on initial load and after cloud settings restore
  function syncZeroScoreUi() {
    const el = document.getElementById('ruleIncludeZeroScore');
    if (el) el.checked = (typeof safeGetLS==="function"?safeGetLS:(k=>{try{return localStorage.getItem(k);}catch(_){return null;}}))('rule_include_zero_score') !== '0';
  }
  document.addEventListener('DOMContentLoaded', () => {
    setTimeout(syncZeroScoreUi, 120);
  });
  window.syncZeroScoreUi = syncZeroScoreUi;
  if (window.DamHooks) {
    window.DamHooks.after('settingsRestored', 'v987-sync-zero-score', syncZeroScoreUi);
  }
})();
;

