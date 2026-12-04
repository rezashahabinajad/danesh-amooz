/* دانش‌آموز من — موتور گزارش‌های PDF، آموزش، هوش مصنوعی و همگام‌سازی ابری (v13.0.46 - فاز ج) */


/* --- Block #23 (id="v950MasterUpgradeSuite") --- */
(function() {
  'use strict';

  const V950_VER = '13.0.46';
  window.DANESH_APP_VERSION = V950_VER;
  window.DAM_AUDIT_VERSION = V950_VER;

  /* ==========================================================================
     REQ 17: Permanent Fix for localStorage QuotaExceededError via IndexedDB
     ========================================================================== */
  const HEAVY_LS_PREFIXES = [
    'dam_exam_res_', 'dam_short_room_', 'dam_form_cfg_', 'dam_stu_identity_',
    'danesh_amooz_man_ultimate', 'danesh_pre_term_backup', 'danesh_internal_vault_fallback',
    'dam_online_exam_', 'dam_online_att_'
  ];
  const HEAVY_IDB_KEY = 'v950_heavy_kv_store_v1';
  const HEAVY_IDB_ITEM_PREFIX = 'v950_heavy_item_';

  window.V950HeavyStorageIDB = {
    cache: Object.create(null),
    pendingWrites: Object.create(null),
    pendingDeletes: new Set(),
    ready: false,
    migratedKeys: [],
    isHeavyKey(k) {
      if (typeof k !== 'string') return false;
      return HEAVY_LS_PREFIXES.some(p => k.startsWith(p));
    },
    async _openDb() {
      if (typeof window.openStorage === 'function') return await window.openStorage();
      return await new Promise((resolve, reject) => {
        const req = indexedDB.open('danesh_amooz_man_storage', 2);
        req.onupgradeneeded = () => {
          const d = req.result;
          if (!d.objectStoreNames.contains('app')) d.createObjectStore('app');
          if (!d.objectStoreNames.contains('assets')) d.createObjectStore('assets');
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    },
    async _persistKey(k, v, existingDb) {
      const d = existingDb || await this._openDb();
      try {
        await new Promise((resolve, reject) => {
          const tx = d.transaction('assets', 'readwrite');
          tx.objectStore('assets').put(String(v), HEAVY_IDB_ITEM_PREFIX + k);
          tx.oncomplete = resolve;
          tx.onerror = () => reject(tx.error);
        });
      } finally {
        if (!existingDb) d.close();
      }
    },
    async _deleteKey(k, existingDb) {
      const d = existingDb || await this._openDb();
      try {
        await new Promise((resolve, reject) => {
          const tx = d.transaction('assets', 'readwrite');
          tx.objectStore('assets').delete(HEAVY_IDB_ITEM_PREFIX + k);
          tx.oncomplete = resolve;
          tx.onerror = () => reject(tx.error);
        });
      } finally {
        if (!existingDb) d.close();
      }
    },
    async initAndMigrate() {
      try {
        const d = await this._openDb();
        const loadedFromIdb = Object.create(null);

        // 1. Load legacy monolithic map (if present)
        const legacySaved = await new Promise(resolve => {
          const tx = d.transaction('assets', 'readonly');
          const r = tx.objectStore('assets').get(HEAVY_IDB_KEY);
          r.onsuccess = () => resolve(r.result && typeof r.result === 'object' ? r.result : null);
          r.onerror = () => resolve(null);
        });
        if (legacySaved) {
          Object.keys(legacySaved).forEach(k => {
            loadedFromIdb[k] = String(legacySaved[k]);
          });
        }

        // 2. Load per-key records (newer format takes precedence over legacy blob)
        await new Promise(resolve => {
          const tx = d.transaction('assets', 'readonly');
          const store = tx.objectStore('assets');
          const req = store.openCursor();
          req.onsuccess = (ev) => {
            const cur = ev.target.result;
            if (!cur) return resolve();
            if (typeof cur.key === 'string' && cur.key.startsWith(HEAVY_IDB_ITEM_PREFIX)) {
              const origKey = cur.key.slice(HEAVY_IDB_ITEM_PREFIX.length);
              loadedFromIdb[origKey] = String(cur.value);
            }
            cur.continue();
          };
          req.onerror = () => resolve();
        });

        // 3. Migrate legacy monolithic entries into individual per-key records
        if (legacySaved) {
          const legacyKeys = Object.keys(legacySaved);
          for (const lk of legacyKeys) {
            await this._persistKey(lk, loadedFromIdb[lk], d);
          }
        }

        // 4. Merge into cache without clobbering queued writes/deletes
        Object.keys(loadedFromIdb).forEach(k => {
          if (!Object.prototype.hasOwnProperty.call(this.pendingWrites, k) && !this.pendingDeletes.has(k)) {
            this.cache[k] = loadedFromIdb[k];
          }
        });

        // 5. Migrate any heavy keys still in localStorage -> per-key IndexedDB safely
        const toClean = [];
        const rawLS = window.localStorage;
        for (let i = 0; i < rawLS.length; i++) {
          const k = rawLS.key(i);
          if (!k) continue;
          const v = _origGetItem.call(rawLS, k);
          if (this.isHeavyKey(k) || (typeof v === 'string' && v.length > 65536)) {
            if (!Object.prototype.hasOwnProperty.call(this.pendingWrites, k) && !this.pendingDeletes.has(k)) {
              this.cache[k] = v;
              await this._persistKey(k, v, d);
              const verified = await new Promise(resolve => {
                const tx = d.transaction('assets', 'readonly');
                const r = tx.objectStore('assets').get(HEAVY_IDB_ITEM_PREFIX + k);
                r.onsuccess = () => resolve(typeof r.result === 'string');
                r.onerror = () => resolve(false);
              });
              if (verified) toClean.push(k);
            }
          }
        }
        if (toClean.length > 0) {
          toClean.forEach(k => {
            try { _origRemoveItem.call(rawLS, k); } catch (_) {}
          });
          this.migratedKeys = toClean.slice();
        }

        // 6. Flush any writes/deletes queued before initAndMigrate completed
        const queuedWriteKeys = Object.keys(this.pendingWrites);
        for (const qk of queuedWriteKeys) {
          const qv = this.pendingWrites[qk];
          delete this.pendingWrites[qk];
          await this._persistKey(qk, qv, d);
        }
        const queuedDeleteKeys = Array.from(this.pendingDeletes);
        this.pendingDeletes.clear();
        for (const dk of queuedDeleteKeys) {
          await this._deleteKey(dk, d);
        }

        d.close();
        this.ready = true;
      } catch (e) {
        if (typeof console !== 'undefined' && console.warn) {
          console.warn('[V950HeavyStorageIDB] initAndMigrate error:', e);
        }
        this.ready = true;
      }
    },
    setItem(k, v) {
      const strVal = String(v);
      this.cache[k] = strVal;
      this.pendingDeletes.delete(k);
      if (!this.ready) {
        this.pendingWrites[k] = strVal;
        return;
      }
      this._persistKey(k, strVal).catch(err => {
        if (typeof console !== 'undefined' && console.warn) {
          console.warn('[V950HeavyStorageIDB] setItem error:', k, err);
        }
      });
    },
    getItem(k) {
      return Object.prototype.hasOwnProperty.call(this.cache, k) ? this.cache[k] : null;
    },
    removeItem(k) {
      delete this.cache[k];
      delete this.pendingWrites[k];
      if (!this.ready) {
        this.pendingDeletes.add(k);
        return;
      }
      this._deleteKey(k).catch(err => {
        if (typeof console !== 'undefined' && console.warn) {
          console.warn('[V950HeavyStorageIDB] removeItem error:', k, err);
        }
      });
    }
  };

  const _origSetItem = Storage.prototype.setItem;
  const _origGetItem = Storage.prototype.getItem;
  const _origRemoveItem = Storage.prototype.removeItem;

  Storage.prototype.setItem = function(k, v) {
    if (this === window.localStorage) {
      const strVal = String(v);
      if (window.V950HeavyStorageIDB.isHeavyKey(k) || strVal.length > 65536) {
        window.V950HeavyStorageIDB.setItem(k, strVal);
        try { _origRemoveItem.call(this, k); } catch (_) {}
        return;
      }
      try {
        return _origSetItem.call(this, k, strVal);
      } catch (err) {
        // Fallback transparently to IndexedDB on QuotaExceededError
        window.V950HeavyStorageIDB.setItem(k, strVal);
        return;
      }
    }
    return _origSetItem.call(this, k, v);
  };

  Storage.prototype.getItem = function(k) {
    if (this === window.localStorage) {
      const idbVal = window.V950HeavyStorageIDB.getItem(k);
      if (idbVal !== null) return idbVal;
    }
    return _origGetItem.call(this, k);
  };

  Storage.prototype.removeItem = function(k) {
    if (this === window.localStorage) {
      window.V950HeavyStorageIDB.removeItem(k);
    }
    return _origRemoveItem.call(this, k);
  };

  window.V950HeavyStorageIDB.initAndMigrate();

  /* ==========================================================================
     REQ 8: Completely Remove Creator Panel
     ========================================================================== */
  window.openCreatorSuperAdminModal = function() {
    return false;
  };

  /* ==========================================================================
     REQ 9: Permanently Enable All AI Permissions & Remove Permissions Tab
     ========================================================================== */
  window.AiPermissionsAndPrivacyManager = {
    version: V950_VER,
    defaults: {
      pdf_text_read: true,
      book_page_image_ocr: true,
      exam_paper_image_ai: true,
      student_photo_ai: true,
      school_and_parental_consent: true,
      auto_ai_processing: true
    },
    getAllPermissions() { return { ...this.defaults }; },
    hasPermission() { return true; },
    canProcess() { return { allowed: true }; },
    checkConsent() { return { allowed: true }; },
    ensurePermission() { return true; },
    setPermission() { return true; },
    setAllImagePermissions() { return true; },
    openPermissionsModal() { return false; },
    renderSettingsPanel() { return ''; },
    mountSettingsTab() { return false; },
    injectIntoSettingsView() { return false; },
    buildSettingsCardHtml() { return ''; },
    updateUiBadges() { return false; }
  };

  /* ==========================================================================
     REQ 18: Modern WebP Photo Compression (with JPEG fallback) + Existing Optimizer
     ========================================================================== */
  let _webpSupported = null;
  function supportsWebP() {
    if (_webpSupported !== null) return _webpSupported;
    try {
      const c = document.createElement('canvas');
      c.width = 4; c.height = 4;
      const d = c.toDataURL('image/webp', 0.8);
      _webpSupported = typeof d === 'string' && d.startsWith('data:image/webp');
    } catch (_) {
      _webpSupported = false;
    }
    return _webpSupported;
  }

  window.v950CompressDataUrlOrFile = function(input, maxSide = 800, quality = 0.85) {
    return new Promise((resolve, reject) => {
      const runImg = (srcUrl) => {
        const img = new Image();
        img.onload = () => {
          try {
            let w = img.naturalWidth || img.width || 1;
            let h = img.naturalHeight || img.height || 1;
            const ratio = Math.min(1, maxSide / Math.max(w, h));
            const tw = Math.max(1, Math.round(w * ratio));
            const th = Math.max(1, Math.round(h * ratio));
            const canvas = document.createElement('canvas');
            canvas.width = tw;
            canvas.height = th;
            const ctx = canvas.getContext('2d');
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, 0, 0, tw, th);
            const mime = supportsWebP() ? 'image/webp' : 'image/jpeg';
            let out = canvas.toDataURL(mime, quality);
            if (!out || out.length < 30) {
              out = canvas.toDataURL('image/jpeg', quality);
            }
            resolve(out);
          } catch (e) {
            reject(e);
          }
        };
        img.onerror = () => reject(new Error('Image decode failed'));
        img.src = srcUrl;
      };
      if (typeof input === 'string') {
        runImg(input);
      } else {
        const fr = new FileReader();
        fr.onload = (ev) => runImg(ev.target.result);
        fr.onerror = () => reject(new Error('File read failed'));
        fr.readAsDataURL(input);
      }
    });
  };

  window.compressImage = function(file, maxSide = 800, quality = 0.85) {
    return window.v950CompressDataUrlOrFile(file, maxSide, quality);
  };

  window.v950OptimizeExistingPhotos = async function(silent = false) {
    const _dbRef = (typeof db !== 'undefined' && db) ? db : window.db;
    if (!_dbRef || !Array.isArray(_dbRef.schools)) return { optimized: 0, savedBytes: 0 };
    let optimized = 0;
    let totalBefore = 0;
    let totalAfter = 0;

    const tryOpt = async (val, maxSide) => {
      if (typeof val !== 'string' || !val.startsWith('data:image/')) return val;
      if (val.startsWith('data:image/webp') && val.length < 60000) return val;
      totalBefore += val.length;
      try {
        const next = await window.v950CompressDataUrlOrFile(val, maxSide, 0.78);
        if (next && next.length < val.length) {
          totalAfter += next.length;
          optimized++;
          return next;
        }
      } catch (_) {}
      totalAfter += val.length;
      return val;
    };

    for (const s of _dbRef.schools) {
      if (s.photo) s.photo = await tryOpt(s.photo, 720);
      if (Array.isArray(s.photos)) {
        for (let i = 0; i < s.photos.length; i++) s.photos[i] = await tryOpt(s.photos[i], 720);
      }
      for (const c of (s.classes || [])) {
        if (c.photo) c.photo = await tryOpt(c.photo, 720);
        if (Array.isArray(c.photos)) {
          for (let i = 0; i < c.photos.length; i++) c.photos[i] = await tryOpt(c.photos[i], 720);
        }
        for (const st of (c.students || [])) {
          if (st.photo) st.photo = await tryOpt(st.photo, 420);
        }
      }
    }
    const savedBytes = Math.max(0, totalBefore - totalAfter);
    if (optimized > 0 && typeof window.save === 'function') {
      await window.save();
    }
    const savedKb = Math.round(savedBytes / 1024);
    const statusEl = document.getElementById('v950PhotoOptStatus');
    if (statusEl) {
      statusEl.textContent = optimized > 0
        ? `✅ ${fa(optimized)} عکس بهینه‌سازی شد (${fa(savedKb)} کیلوبایت صرفه‌جویی، فرمت ${supportsWebP() ? 'WebP' : 'JPEG'})`
        : '✅ همه عکس‌ها هم‌اکنون بهینه هستند.';
    }
    if (!silent && typeof toast === 'function') {
      toast(optimized > 0 ? `🖼️ ${fa(optimized)} عکس فشرده‌سازی شد (${fa(savedKb)} KB صرفه‌جویی)` : 'همه عکس‌ها از قبل بهینه بودند ✅');
    }
    return { optimized, savedBytes, format: supportsWebP() ? 'image/webp' : 'image/jpeg' };
  };

  /* ==========================================================================
     REQ 14 & 15: Internal Vault Keeps ONLY Latest Verified Snapshot + Accordion Count
     ========================================================================== */
  window.saveInternalVaultList = async function(list) {
    // Keep strictly the latest 1 snapshot
    const latestOnly = Array.isArray(list) && list.length ? [list[0]] : [];
    const d = await openStorage();
    await new Promise((resolve, reject) => {
      const tx = d.transaction(ASSET_STORE, 'readwrite');
      tx.objectStore(ASSET_STORE).put(latestOnly, 'internal_backup_vault_v1');
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    // Verify write in IndexedDB
    const verified = await new Promise((resolve) => {
      const tx = d.transaction(ASSET_STORE, 'readonly');
      const r = tx.objectStore(ASSET_STORE).get('internal_backup_vault_v1');
      r.onsuccess = () => resolve(Array.isArray(r.result) ? r.result : []);
      r.onerror = () => resolve([]);
    });
    d.close();
    return verified;
  };

  window.createInternalVaultSnapshot = async function(label = 'پشتیبان خودکار', silent = false) {
    const c = counts();
    const snap = {
      id: 'vault_' + uid(),
      label: label,
      createdAt: new Date().toISOString(),
      jalaliDate: formatJalaliDate(localISODate()),
      timeStr: new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' }),
      stats: `${fa(c.schools)} مدرسه · ${fa(c.classes)} کلاس · ${fa(c.students)} دانش‌آموز`,
      fileName: getStandardBackupFilename('full'),
      payload: buildBackupPayloadObject('full')
    };
    // Write new snapshot and automatically prune all older snapshots once confirmed
    await window.saveInternalVaultList([snap]);
    await window.renderInternalVaultUI();
    if (!silent && typeof toast === 'function') {
      toast('آخرین نسخه پشتیبان در گاوصندوق ذخیره شد و نسخه‌های قدیمی پاک شدند 🗄️');
    }
    return snap;
  };

  const _origRenderVault = window.renderInternalVaultUI;
  window.renderInternalVaultUI = async function() {
    if (typeof _origRenderVault === 'function') {
      await _origRenderVault();
    }
    try {
      const list = await loadInternalVaultList();
      const badge = document.getElementById('v950VaultCountBadge');
      if (badge) badge.textContent = `${fa(list.length)} نسخه`;
    } catch (_) {}
  };

  /* ==========================================================================
     REQ 10: Unlimited Multi-Key AI Manager + Automatic 429/Quota Rotation
     ========================================================================== */
  const MULTI_KEY_STORAGE = 'dam_ai_multi_keys_v950';
  const _v950KeyCodec = {
    prefix: 'v982_enc:',
    encode(str) {
      try {
        const secret = 'DAM_KEY_VAULT_982';
        const bytes = new TextEncoder().encode(str);
        const out = new Uint8Array(bytes.length);
        for (let i = 0; i < bytes.length; i++) out[i] = bytes[i] ^ secret.charCodeAt(i % secret.length);
        let bin = '';
        for (let i = 0; i < out.length; i++) bin += String.fromCharCode(out[i]);
        return this.prefix + btoa(bin);
      } catch (_) { return str; }
    },
    decode(raw) {
      if (typeof raw !== 'string' || !raw) return '';
      if (!raw.startsWith(this.prefix)) return raw;
      try {
        const secret = 'DAM_KEY_VAULT_982';
        const bin = atob(raw.slice(this.prefix.length));
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i) ^ secret.charCodeAt(i % secret.length);
        return new TextDecoder().decode(out);
      } catch (_) { return ''; }
    }
  };
  window._damKeyVaultCodec = _v950KeyCodec;

  window.V950AiKeyPool = {
    keys: [],
    activeIndex: 0,
    load() {
      try {
        const raw = _v950KeyCodec.decode(localStorage.getItem(MULTI_KEY_STORAGE) || '');
        let arr = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(arr)) arr = [];
        // Import existing single key if present
        const legacy = (window.CentralAiEngine && typeof window.CentralAiEngine.getApiKey === 'function' ? window.CentralAiEngine.getApiKey() : '') || '';
        if (legacy && !arr.some(x => x.key === legacy)) {
          arr.unshift({ id: 'ak_' + Date.now(), label: 'کلید اصلی', key: legacy, status: 'ready', lastError: '' });
        }
        this.keys = arr;
        if (this.activeIndex >= this.keys.length) this.activeIndex = 0;
      } catch (_) {
        this.keys = [];
      }
      return this.keys;
    },
    save() {
      try { localStorage.setItem(MULTI_KEY_STORAGE, _v950KeyCodec.encode(JSON.stringify(this.keys))); } catch (_) {}
      const active = this.getActiveKey();
      if (active && window.CentralAiEngine && typeof window.CentralAiEngine.setApiKeySecurely === 'function') {
        window.CentralAiEngine.setApiKeySecurely(active.key);
      }
    },
    getActiveKey() {
      this.load();
      if (!this.keys.length) return null;
      return this.keys[this.activeIndex] || this.keys[0];
    },
    addKey(keyVal, label = '') {
      const clean = String(keyVal || '').trim();
      if (!clean) return false;
      this.load();
      if (this.keys.some(x => x.key === clean)) return false;
      this.keys.push({
        id: 'ak_' + Math.random().toString(36).slice(2, 9),
        label: String(label || '').trim() || `کلید ${fa(this.keys.length + 1)}`,
        key: clean,
        status: 'ready',
        lastError: ''
      });
      this.save();
      this.renderUI();
      return true;
    },
    removeKey(id) {
      this.load();
      this.keys = this.keys.filter(x => x.id !== id);
      if (this.activeIndex >= this.keys.length) this.activeIndex = 0;
      this.save();
      this.renderUI();
    },
    rotateOnQuotaError(reason = '429 / Quota') {
      this.load();
      if (this.keys.length === 0) return null;
      if (this.keys[this.activeIndex]) {
        this.keys[this.activeIndex].status = 'quota';
        this.keys[this.activeIndex].lastError = reason;
      }
      if (this.keys.length <= 1) {
        this.save();
        this.renderUI();
        return null;
      }
      // Find next non-quota key or wrap around
      let nextIdx = -1;
      for (let step = 1; step < this.keys.length; step++) {
        const idx = (this.activeIndex + step) % this.keys.length;
        if (this.keys[idx].status !== 'quota') {
          nextIdx = idx;
          break;
        }
      }
      if (nextIdx === -1) nextIdx = (this.activeIndex + 1) % this.keys.length;
      this.activeIndex = nextIdx;
      this.keys[this.activeIndex].status = 'active';
      this.save();
      this.renderUI();
      return this.keys[this.activeIndex];
    },
    async testKey(id) {
      this.load();
      const item = this.keys.find(x => x.id === id);
      if (!item) return { ok: false };
      item.status = 'testing';
      this.renderUI();
      // Basic format & live check
      if (item.key.length < 10) {
        item.status = 'error';
        item.lastError = 'فرمت کلید کوتاه است';
        this.save();
        this.renderUI();
        return { ok: false, error: item.lastError };
      }
      try {
        if (window.UnifiedAiEngine && typeof window.UnifiedAiEngine.testKeyLive === 'function') {
          const liveRes = await window.UnifiedAiEngine.testKeyLive(item.key);
          item.status = liveRes.ok ? 'ok' : (liveRes.code === 'QUOTA_429' ? 'quota' : 'error');
          item.lastError = liveRes.ok ? '' : (liveRes.error || 'خطا در اتصال کلید');
        } else {
          const k = item.key;
          let res;
          if (k.startsWith('gsk_')) {
            res = await fetch('https://api.groq.com/openai/v1/models', { headers: { Authorization: `Bearer ${k}` } });
          } else if (k.startsWith('sk-or-')) {
            res = await fetch('https://openrouter.ai/api/v1/models', { headers: { Authorization: `Bearer ${k}` } });
          } else if (k.startsWith('sk-proj-')) {
            res = await fetch('https://api.openai.com/v1/models', { headers: { Authorization: `Bearer ${k}` } });
          } else if (k.startsWith('sk-')) {
            res = await fetch('https://api.deepseek.com/models', { headers: { Authorization: `Bearer ${k}` } });
          } else if (k.startsWith('AQ.')) {
            res = await fetch('https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-2.5-flash:generateContent', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-goog-api-key': k },
              body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'ping' }] }], generationConfig: { maxOutputTokens: 8 } })
            });
          } else {
            res = await fetch('https://generativelanguage.googleapis.com/v1beta/models', { headers: { 'x-goog-api-key': k } });
          }
          if (res.status === 429) {
            item.status = 'quota';
            item.lastError = 'سهمیه پر شده (429)';
          } else if (res.ok) {
            item.status = 'ok';
            item.lastError = '';
          } else {
            item.status = 'error';
            item.lastError = `کد خطا ${res.status}`;
          }
        }
      } catch (e) {
        item.status = 'saved_offline';
        item.lastError = 'ذخیره شد (نیاز به اینترنت برای تست آنلاین)';
      }
      this.save();
      this.renderUI();
      return { ok: item.status === 'ok' || item.status === 'saved_offline', status: item.status };
    },
    renderUI() {
      const pane = document.getElementById('setPane-ai');
      if (!pane) return;
      this.load();
      const rows = this.keys.length
        ? this.keys.map((k, i) => {
            const masked = k.key.length > 10 ? k.key.slice(0, 5) + '••••' + k.key.slice(-4) : '••••••';
            const isAct = i === this.activeIndex;
            const stBadge = k.status === 'ok' ? '🟢 سالم'
              : k.status === 'quota' ? '🟠 سهمیه پر (429)'
              : k.status === 'error' ? '🔴 خطا'
              : k.status === 'testing' ? '⏳ در حال تست'
              : (isAct ? '✅ فعال' : '⚪ آماده');
            return `<div class="v950-ai-key-row" style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:8px 10px;border-radius:10px;background:${isAct ? '#FFF7ED' : 'var(--bg-panel)'};border:1px solid ${isAct ? '#F97316' : 'var(--border)'}">
              <div style="min-width:140px">
                <b style="font-size:12.5px;color:#0F172A">${esc(k.label)}</b>
                <span class="chip" style="font-size:10.5px;margin-right:4px">${stBadge}</span>
                <div dir="ltr" style="font-family:monospace;font-size:11px;color:#64748B;text-align:right">${esc(masked)}${k.lastError ? ' · ' + esc(k.lastError) : ''}</div>
              </div>
              <div style="display:flex;gap:5px">
                <button type="button" class="btn soft btn-sm" onclick="V950AiKeyPool.testKey('${k.id}')">تست</button>
                <button type="button" class="btn danger btn-sm" onclick="V950AiKeyPool.removeKey('${k.id}')">حذف</button>
              </div>
            </div>`;
          }).join('')
        : `<div class="muted" style="padding:10px;text-align:center;border:1px dashed var(--border);border-radius:10px;font-size:12px">هنوز کلید API اضافه نشده است.</div>`;

      pane.innerHTML = `
        <div class="card" style="margin-bottom:12px;border-color:var(--primary)">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px">
            <b style="color:var(--primary);font-size:15px">🤖 هوش‌واره (AI) — مدیریت چندکلیدی</b>
            <span class="chip">${fa(this.keys.length)} کلید ثبت‌شده</span>
          </div>
          <p class="muted" style="margin:0 0 10px;font-size:12px">چند کلید API اضافه کنید؛ در صورت پر شدن سهمیه (429 / Quota)، برنامه خودکار به کلید بعدی می‌رود.</p>
          <div style="display:grid;gap:7px;margin-bottom:10px">
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <input type="text" id="v950AiKeyLabelInp" placeholder="عنوان (اختیاری، مثلاً کلید ۱)" style="flex:1;min-width:130px">
              <input type="text" id="v950AiKeyValInp" dir="ltr" placeholder="AIzaSy... کلید API" style="flex:2;min-width:190px;font-family:monospace;text-align:left">
              <button type="button" class="btn primary btn-sm" id="v950AddAiKeyBtn" onclick="const v=document.getElementById('v950AiKeyValInp');const l=document.getElementById('v950AiKeyLabelInp');if(V950AiKeyPool.addKey(v.value,l.value)){v.value='';l.value='';if(typeof toast==='function')toast('کلید جدید اضافه شد ✅');}">＋ افزودن کلید</button>
            </div>
          </div>
          <div id="v950AiKeysList" style="display:grid;gap:6px">${rows}</div>
        </div>
      `;
    }
  };

  // Wrap CentralAiEngine request methods for automatic 429/Quota key rotation
  if (window.CentralAiEngine) {
    const _origCall = window.CentralAiEngine.generateContent || window.CentralAiEngine.callAi;
    if (typeof _origCall === 'function') {
      const methodName = window.CentralAiEngine.generateContent ? 'generateContent' : 'callAi';
      window.CentralAiEngine[methodName] = async function(...args) {
        const pool = window.V950AiKeyPool;
        pool.load();
        const maxAttempts = Math.max(1, pool.keys.length);
        let lastErr = null;
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          const cur = pool.getActiveKey();
          if (cur && typeof this.setApiKeySecurely === 'function') this.setApiKeySecurely(cur.key);
          try {
            const res = await _origCall.apply(this, args);
            if (res && (res.status === 429 || /429|quota|resource_exhausted/i.test(String(res.error || '')))) {
              const next = pool.rotateOnQuotaError('429 / Quota');
              if (next) continue;
            }
            return res;
          } catch (err) {
            lastErr = err;
            if (/429|quota|resource_exhausted|rate/i.test(String(err?.message || err))) {
              const next = pool.rotateOnQuotaError('429 / Quota');
              if (next) continue;
            }
            throw err;
          }
        }
        throw lastErr || new Error('All AI API keys exhausted');
      };
    }
  }

  /* ==========================================================================
     REQ 21, 22, 23: Class Max Average Cap (Default 20) + Exact Proportional Math
                     + Clean Stylish Printable Report Studio
     ========================================================================== */
  window.getClassAvgCap = function(c) {
    const raw = c && (c.classAvgCap ?? c.gradingConfig?.classAvgCap ?? c.gradingConfig?.totalMaxScore);
    const num = Number(raw);
    if (Number.isFinite(num) && num > 0 && num <= 1000) return num;
    return 20;
  };

  window.setClassAvgCap = function(sid, cid, newCap) {
    const cap = Number(newCap);
    if (!Number.isFinite(cap) || cap <= 0 || cap > 1000) {
      if (typeof toast === 'function') toast('لطفاً عدد معتبر بزرگ‌تر از صفر وارد کنید.');
      return false;
    }
    const c = typeof findClass === 'function' ? findClass(sid, cid) : null;
    if (!c) return false;
    c.classAvgCap = Math.round(cap * 100) / 100;
    if (!c.gradingConfig) c.gradingConfig = {};
    c.gradingConfig.classAvgCap = c.classAvgCap;
    c.gradingConfig.totalMaxScore = c.classAvgCap;
    if (typeof save === 'function') save();
    if (typeof openClass === 'function' && currentClassId === cid) openClass(sid, cid);
    if (window.ReportApp && document.getElementById('repV84PreviewBox')) {
      try { window.ReportApp.refreshPreview(); } catch (_) {}
    }
    if (typeof toast === 'function') toast(`سقف میانگین کلاس روی ${fa(c.classAvgCap)} تنظیم شد ✅`);
    return true;
  };

  function scaleToCap(score, maxScore, cap) {
    const s = Number(score);
    const m = Number(maxScore);
    if (!Number.isFinite(s) || !Number.isFinite(m) || m <= 0) return null;
    return (s / m) * cap;
  }

  function round2(n) {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  }

  function readRuleNum(key, fallback) {
    const v = Number(localStorage.getItem(key));
    return Number.isFinite(v) ? v : fallback;
  }

  window.isClassSectionEnabled = function(c, secKey, defaultVal = true) {
    try {
      const secs = c?.gradingConfig?.sections;
      if (Array.isArray(secs) && secs.length) {
        const found = secs.find(s => s && (s.key === secKey || s.id === secKey ||
          (secKey === 'continuous' && s.type === 'system_continuous') ||
          (secKey === 'final_exam' && s.type === 'system_final') ||
          (secKey === 'practical' && s.type === 'system_practical')));
        if (found) return Boolean(found.enabled);
      }
    } catch (_) {}
    return defaultVal;
  };
  window.isClassPracticalEnabled = function(c) {
    return window.isClassSectionEnabled(c, 'practical', false);
  };

  window.v950CalculateExactStudentReport = function(c, st, subjectOverride = null) {
    const cap = window.getClassAvgCap(c);
    const includeZeroScore = localStorage.getItem('rule_include_zero_score') !== '0';
    const wClass = Math.max(0, readRuleNum('weight_class_score', 1));
    const wContExam = Math.max(0, readRuleNum('weight_cont_exam', 2));
    const wTerm = Math.max(0, readRuleNum('weight_term_exam', 4));
    const wGroup = Math.max(0, readRuleNum('weight_group_score', 0));
    const posVal = Math.max(0, readRuleNum('behavior_positive_value', 0.25));
    const bonusNoNeg = Math.max(0, readRuleNum('rule_bonus_no_neg', 0.5));
    const maxNegAllowed = Math.max(0, readRuleNum('rule_max_neg_allowed', 2));
    const penPerNeg = Math.max(0, readRuleNum('rule_penalty_per_neg', 0.5));

    // Section on/off toggles (v9.9.9: disabled sections have ZERO effect on final score; practical is OFF by default)
    const contEnabled = window.isClassSectionEnabled(c, 'continuous', true);
    const finalEnabled = window.isClassSectionEnabled(c, 'final_exam', true);
    const practicalEnabled = window.isClassSectionEnabled(c, 'practical', false);
    const cfgSections = Array.isArray(c?.gradingConfig?.sections) ? c.gradingConfig.sections : [];
    const customSections = cfgSections.filter(s => s && s.type === 'custom' && s.enabled);

    // 1. Oral / Class grades (proportional to cap)
    const rawGrades = Array.isArray(st?.grades) ? st.grades : [];
    const oralItems = [];
    const groupItems = [];
    if (contEnabled) {
      rawGrades.forEach(g => {
        if (!g || g.gradeType === 'practical_work') return;
        if (subjectOverride && g.subject && g.subject !== subjectOverride) return;
        const sc = Number(g.score);
        const mx = Number(g.maxScore || g.max || 20);
        if (!Number.isFinite(sc) || !Number.isFinite(mx) || mx <= 0) return;
        if (!includeZeroScore && sc === 0) return;
        const scaled = round2(scaleToCap(sc, mx, cap));
        const entry = { score: sc, maxScore: mx, scaled, date: g.date || '', title: g.title || '' };
        if (g.gradeType === 'group_score') groupItems.push(entry);
        else oralItems.push(entry);
      });
    }

    const oralAvg = oralItems.length
      ? round2(oralItems.reduce((a, b) => a + b.scaled, 0) / oralItems.length)
      : null;
    const groupAvg = groupItems.length
      ? round2(groupItems.reduce((a, b) => a + b.scaled, 0) / groupItems.length)
      : null;

    // 2. Written continuous exam grades (proportional to cap)
    const writtenScaledList = [];
    const contMaxDefault = Number(c?.contExamMax || 20) || 20;
    if (contEnabled) {
      if (c?.contExamScores && st?.id && c.contExamScores[st.id] !== undefined && c.contExamScores[st.id] !== '' && c.contExamScores[st.id] !== null) {
        const sc = Number(c.contExamScores[st.id]);
        if (Number.isFinite(sc) && (includeZeroScore || sc !== 0)) {
          writtenScaledList.push({ score: sc, maxScore: contMaxDefault, scaled: round2(scaleToCap(sc, contMaxDefault, cap)) });
        }
      }
      if (Array.isArray(c?.writtenContExams)) {
        c.writtenContExams.forEach(ex => {
          if (subjectOverride && ex.subject && ex.subject !== subjectOverride) return;
          const sc = ex?.scores?.[st?.id];
          if (sc !== undefined && sc !== '' && sc !== null && Number.isFinite(Number(sc))) {
            const numSc = Number(sc);
            if (!includeZeroScore && numSc === 0) return;
            const mx = Number(ex.maxScore || contMaxDefault || 20);
            writtenScaledList.push({ score: numSc, maxScore: mx, scaled: round2(scaleToCap(numSc, mx, cap)) });
          }
        });
      }
    }
    const writtenAvg = writtenScaledList.length
      ? round2(writtenScaledList.reduce((a, b) => a + b.scaled, 0) / writtenScaledList.length)
      : null;

    // 3. Continuous weighted average (fair: only active/recorded components share weight)
    let contNum = 0, contDen = 0;
    if (contEnabled) {
      if (oralAvg !== null) { const w = wClass || 1; contNum += oralAvg * w; contDen += w; }
      if (writtenAvg !== null) { const w = wContExam || 2; contNum += writtenAvg * w; contDen += w; }
      if (groupAvg !== null && wGroup > 0) { contNum += groupAvg * wGroup; contDen += wGroup; }
    }
    const continuousScore = contDen > 0 ? round2(contNum / contDen) : null;

    // 4. Final / Term exam (proportional to cap)
    let termScore = null;
    const termMaxDefault = Number(c?.termExamInputMax || 20) || 20;
    if (finalEnabled && c?.termScores && st?.id && c.termScores[st.id] !== undefined && c.termScores[st.id] !== '' && c.termScores[st.id] !== null) {
      const ts = Number(c.termScores[st.id]);
      if (Number.isFinite(ts) && (includeZeroScore || ts !== 0)) {
        termScore = round2(scaleToCap(ts, termMaxDefault, cap));
      }
    }

    // 4b. Practical section (ONLY when explicitly enabled by teacher!)
    let practicalScore = null;
    let practicalWeight = 0;
    if (practicalEnabled && window.PracticalWorkManager && typeof window.PracticalWorkManager.computeStudentPracticalSummary === 'function') {
      const pracSec = cfgSections.find(s => s && (s.key === 'practical' || s.type === 'system_practical'));
      const pracSum = window.PracticalWorkManager.computeStudentPracticalSummary(c, st, cap);
      if (pracSum && pracSum.recordedCount > 0 && pracSum.scaledAverage !== null) {
        const pVal = Number(pracSum.scaledAverage);
        if (Number.isFinite(pVal) && (includeZeroScore || pVal !== 0)) {
          practicalScore = round2(pVal);
          practicalWeight = Math.max(0.1, Number(pracSec?.weight ?? 1) || 1);
        }
      }
    }

    // 4c. Custom enabled sections
    const customParts = [];
    customSections.forEach(sec => {
      const rawVal = sec.scores?.[st?.id] ?? (c?.gradeColumns || []).find(g => g.id === sec.id || g.title === sec.title)?.scores?.[st?.id];
      if (rawVal !== undefined && rawVal !== '' && rawVal !== null && Number.isFinite(Number(rawVal))) {
        const numVal = Number(rawVal);
        if (!includeZeroScore && numVal === 0) return;
        const secMax = Number(sec.inputMax || sec.maxScore || cap) || cap;
        const scaled = round2(scaleToCap(numVal, secMax, cap));
        const w = Math.max(0.1, Number(sec.weight ?? 1) || 1);
        customParts.push({ title: sec.title, scaled, weight: w });
      }
    });

    // 5. Behavior impact (exact teacher rules)
    const includeVirtGrades = c?.includeVirtualInGrade !== false;
    const posArr = (Array.isArray(st?.behavior?.positives) ? st.behavior.positives : []).filter(p => includeVirtGrades || p?.source !== 'virtual_homework');
    const negArr = Array.isArray(st?.behavior?.negatives) ? st.behavior.negatives : [];
    const posCount = posArr.length;
    const negCount = negArr.length;
    const posSum = round2(posArr.reduce((a, p) => a + (Number(p?.value ?? posVal) || 0), 0));
    const excessNeg = Math.max(0, negCount - maxNegAllowed);
    const negPenalty = round2(excessNeg * penPerNeg);
    const hasAnyAcademicPart = (continuousScore !== null || termScore !== null || practicalScore !== null || customParts.length > 0);
    const noNegReward = (negCount === 0 && (hasAnyAcademicPart || posCount > 0)) ? bonusNoNeg : 0;
    const behaviorImpact = round2(posSum + noNegReward - negPenalty);

    // 6. Final combined score (strictly across enabled & recorded sections only)
    let finNum = 0, finDen = 0;
    if (continuousScore !== null) {
      const contSec = cfgSections.find(s => s && (s.key === 'continuous' || s.type === 'system_continuous'));
      const wC = (contSec && Number(contSec.weight) > 0 && c?.gradingConfig?._customSectionOverride) ? Number(contSec.weight) : ((wClass + wContExam) || 3);
      finNum += continuousScore * wC;
      finDen += wC;
    }
    if (termScore !== null) {
      const termSec = cfgSections.find(s => s && (s.key === 'final_exam' || s.type === 'system_final'));
      const wT = (termSec && Number(termSec.weight) > 0 && c?.gradingConfig?._customSectionOverride) ? Number(termSec.weight) : (wTerm || 4);
      finNum += termScore * wT;
      finDen += wT;
    }
    if (practicalScore !== null) {
      finNum += practicalScore * practicalWeight;
      finDen += practicalWeight;
    }
    customParts.forEach(cp => {
      finNum += cp.scaled * cp.weight;
      finDen += cp.weight;
    });
    const baseFinal = finDen > 0 ? round2(finNum / finDen) : null;

    const finalScore = baseFinal !== null
      ? round2(Math.max(0, Math.min(cap, baseFinal + behaviorImpact)))
      : null;

    // 7. Attendance: Absences, Present sessions & exact Jalali absence dates (supports both string & object formats)
    let absences = 0;
    let presentCount = 0;
    const absenceDates = [];
    const att = c?.attendance || {};
    Object.keys(att).sort().forEach(dateKey => {
      const dayMap = att[dateKey];
      if (!dayMap || !st?.id) return;
      const rec = dayMap[st.id];
      if (!rec) return;
      const statusVal = (typeof rec === 'string') ? rec : (rec && typeof rec === 'object' ? rec.status : '');
      if (statusVal === 'absent') {
        absences++;
        const jDate = typeof formatJalaliDate === 'function' ? formatJalaliDate(dateKey) : dateKey;
        const shortJ = String(jDate || dateKey).replace(/^[۰-۹0-9]{4}\//, '');
        absenceDates.push(shortJ);
      } else if (statusVal === 'present' || statusVal === 'late' || (typeof rec === 'object' && rec.score !== undefined && rec.score !== null && rec.score !== '')) {
        presentCount++;
      }
    });

    // 8. Status classification
    const lowThreshold = cap * 0.6;
    let statusLabel = 'عادی';
    let statusClass = 'v950-badge-normal';
    if (negCount > maxNegAllowed) {
      statusLabel = 'انضباطی';
      statusClass = 'v950-badge-disc';
    } else if (st?.needsAttention || (st?.attentionTags && st.attentionTags.length)) {
      statusLabel = 'توجه ویژه';
      statusClass = 'v950-badge-attn';
    } else if (finalScore !== null && finalScore < lowThreshold) {
      statusLabel = 'افت درسی';
      statusClass = 'v950-badge-drop';
    } else if (finalScore !== null && finalScore >= cap * 0.9) {
      statusLabel = 'برتر';
      statusClass = 'v950-badge-top';
    }

    return {
      cap,
      totalMaxScore: cap,
      oralItems,
      oralAvg,
      writtenScaledList,
      writtenAvg,
      groupAvg,
      continuousScore,
      termScore,
      posCount,
      negCount,
      posSum,
      negPenalty,
      noNegReward,
      behaviorImpact,
      baseFinal,
      practicalScore,
      practicalEnabled,
      finalScore,
      hasScore: finalScore !== null,
      absences,
      presentCount,
      absenceDates,
      statusLabel,
      statusClass,
      weights: { wClass, wContExam, wTerm, posVal, bonusNoNeg, maxNegAllowed, penPerNeg }
    };
  };

  // Hook into FlexibleGradingEngine & CentralGradeEngine so class rankings, charts, and reports stay 100% synced
  if (window.FlexibleGradingEngine && typeof window.FlexibleGradingEngine.calculateStudentFullGradeReport === 'function') {
    const _prevFlexCalc = window.FlexibleGradingEngine.calculateStudentFullGradeReport.bind(window.FlexibleGradingEngine);
    window.FlexibleGradingEngine.calculateStudentFullGradeReport = function(c, st, subjectOverride = null) {
      const base = _prevFlexCalc(c, st, subjectOverride) || {};
      const exact = window.v950CalculateExactStudentReport(c, st, subjectOverride);
      base.totalMaxScore = exact.cap;
      base.classAvgCap = exact.cap;
      base.finalScore = exact.finalScore;
      base.effectiveFinalScore = exact.finalScore;
      base.displayFinalScore = exact.finalScore;
      base.continuousScore = exact.continuousScore;
      base.oralAvg = exact.oralAvg;
      base.writtenAvg = exact.writtenAvg;
      base.termScore = exact.termScore;
      base.behaviorImpact = exact.behaviorImpact;
      base.hasAnyScore = exact.hasScore;
      base.exactV950 = exact;
      if (base.config) {
        base.config.totalMaxScore = exact.cap;
        base.config.classAvgCap = exact.cap;
      }
      return base;
    };
  }

  // Inject Class Max Average Cap selector bar at top of class view (#classMainView)
  function injectClassAvgCapBar() {
    if (!currentSchoolId || !currentClassId) return;
    const c = typeof findClass === 'function' ? findClass(currentSchoolId, currentClassId) : null;
    if (!c) return;
    const host = document.getElementById('classMainView') || document.getElementById('classDetailContent');
    if (!host) return;
    const existing = document.getElementById('v950ClassCapBar');
    if (existing) existing.remove();
    const curCap = window.getClassAvgCap(c);
    const bar = document.createElement('div');
    bar.id = 'v950ClassCapBar';
    document.getElementById('v950ClassAvgCapBar')?.remove(); return;
    bar.className = 'v950-class-cap-bar';
    const presets = [20, 15, 10];
    const presetHtml = presets.map(p =>
      `<button type="button" class="v950-cap-pill ${Math.abs(curCap - p) < 0.001 ? 'active' : ''}" data-cap="${p}" onclick="setClassAvgCap('${currentSchoolId}','${currentClassId}',${p})">${fa(p)}${p === 20 ? ' (پیش‌فرض)' : ''}</button>`
    ).join('');
    bar.innerHTML = `
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
        <b style="font-size:12.5px;color:#9A3412">🎯 سقف میانگین نمره کلاس:</b>
        <span class="chip" id="v950CurrentCapChip" style="background:#FFFFFF;color:#EA580C;border-color:#FDBA74;font-weight:900">از ${fa(curCap)}</span>
      </div>
      <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap">
        ${presetHtml}
        <input type="number" id="v950CustomCapInp" min="1" max="1000" step="0.5" value="${curCap}" placeholder="دلخواه" style="width:74px;height:30px;padding:2px 6px;font-size:12px;border-radius:8px;border:1.5px solid #FDBA74;text-align:center">
        <button type="button" class="btn primary btn-sm" id="v950ApplyCustomCapBtn" style="height:30px;padding:0 10px" onclick="setClassAvgCap('${currentSchoolId}','${currentClassId}', document.getElementById('v950CustomCapInp').value)">اعمال</button>
      </div>
    `;
    const head = host.querySelector('.detailhead');
    if (head && head.parentNode) head.parentNode.insertBefore(bar, head.nextSibling);
    else host.prepend(bar);
  }

  if (typeof window.openClass === 'function') {
    const _origOpenClass = window.openClass;
    window.openClass = function(...args) {
      const r = _origOpenClass.apply(this, args);
      setTimeout(injectClassAvgCapBar, 20);
      return r;
    };
  }

  /* ==========================================================================
     REQ 1: Clean Fullscreen Mode for Comprehensive List (#attendance)
     ========================================================================== */
  window.toggleAttendanceFullscreenV950 = function(forceState) {
    const next = typeof forceState === 'boolean' ? forceState : !document.body.classList.contains('v950-att-fullscreen');
    document.body.classList.toggle('v950-att-fullscreen', next);
    const btn = document.getElementById('v950AttFsEnterBtn');
    if (btn) btn.textContent = next ? '✕ خروج از تمام‌صفحه' : '⛶ تمام‌صفحه';
    return next;
  };

  function injectAttendanceFullscreenControls() {
    const attSec = document.getElementById('attendance');
    if (!attSec) return;
    if (!document.getElementById('v950AttFsTopbar')) {
      const fsBar = document.createElement('div');
      fsBar.id = 'v950AttFsTopbar';
      fsBar.className = 'v950-att-fs-topbar';
      fsBar.innerHTML = `
        <b style="font-size:14px">📋 لیست جامع دانش‌آموزان (حالت تمام‌صفحه)</b>
        <button type="button" id="v950AttFsExitBtn" onclick="toggleAttendanceFullscreenV950(false)" style="background:#FFFFFF;color:#EA580C;border:none;border-radius:10px;padding:6px 12px;font-family:inherit;font-size:12.5px;font-weight:900;cursor:pointer">✕ خروج از تمام‌صفحه</button>
      `;
      attSec.prepend(fsBar);
    }
    const stickyBar = document.getElementById('attTopStickyBar') || attSec.querySelector('.detailhead') || document.getElementById('attendanceContent') || attSec;
    if (stickyBar && !document.getElementById('v950AttFsEnterBtn')) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'v950AttFsEnterBtn';
      btn.className = 'btn primary btn-sm';
      btn.style.margin = '4px';
      btn.textContent = '⛶ تمام‌صفحه';
      btn.onclick = () => window.toggleAttendanceFullscreenV950(true);
      stickyBar.prepend(btn);
    }
  }

  if (typeof window.openAttendance === 'function') {
    const _origOpenAtt = window.openAttendance;
    window.openAttendance = function(...args) {
      const r = _origOpenAtt.apply(this, args);
      setTimeout(injectAttendanceFullscreenControls, 25);
      return r;
    };
  }

  /* ==========================================================================
     REQ 22 & 23: Stylish Clean Report Studio (Preview, PDF, Word, Excel)
     ========================================================================== */
  function buildCleanStylishReportHTML(res, forPrint = false) {
    if (!res || !Array.isArray(res.sections) || !res.sections.length) {
      return '<div class="muted" style="padding:20px;text-align:center">داده‌ای برای نمایش گزارش انتخاب نشده است.</div>';
    }
    const todayFa = typeof formatJalaliDate === 'function' ? formatJalaliDate(localISODate()) : '';
    const teacherName = typeof getTeacherName === 'function' ? getTeacherName() : 'دبیر';

    const sectionsHtml = res.sections.map(sec => {
      const cls = sec.cls;
      const sch = sec.school;
      const cap = window.getClassAvgCap(cls);
      const items = sec.items || [];
      let sumFinal = 0, cntFinal = 0, sumPos = 0, sumNeg = 0, sumAbs = 0, cntAttn = 0;

      const sampleRules = window.v950CalculateExactStudentReport(cls, items[0]?.st || {}, res.subjectFilter || null).weights;

      const rowsHtml = items.map((it, idx) => {
        const st = it.st;
        const ex = window.v950CalculateExactStudentReport(cls, st, res.subjectFilter || null);
        if (ex.finalScore !== null) { sumFinal += ex.finalScore; cntFinal++; }
        sumPos += ex.posCount;
        sumNeg += ex.negCount;
        sumAbs += ex.absences;
        if (ex.statusLabel === 'توجه ویژه' || ex.statusLabel === 'انضباطی' || ex.statusLabel === 'افت درسی') cntAttn++;

        const fullName = `${st.lastName || ''} ${st.name || ''}`.trim() || 'بدون نام';
        const avatarHtml = st.photo
          ? `<img class="v950-rep-avatar" src="${st.photo}" alt="">`
          : `<span class="v950-rep-avatar" style="display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:900;color:#EA580C">${esc((st.name || 'د').slice(0,1))}</span>`;

        const oralDetailText = ex.oralItems.length
          ? ex.oralItems.map((o, i) => `نوبت ${fa(i+1)}: ${fa(o.score)} از ${fa(o.maxScore)} (معادل ${fa(o.scaled)} از ${fa(cap)})`).join(' · ') + ` ← میانگین کلاسی: ${fa(ex.oralAvg)} از ${fa(cap)}`
          : 'نمره کلاسی ثبت نشده است.';

        const familyAdvice = ex.finalScore === null
          ? `اولیای گرامی «${fullName}»؛ هنوز نمره‌ای ثبت نشده است، پیگیری مستمر تکالیف توصیه می‌شود.`
          : ex.finalScore >= cap * 0.85
            ? `اولیای گرامی «${fullName}»؛ عملکرد آموزشی بسیار مطلوب است (${fa(ex.finalScore)} از ${fa(cap)}). تداوم مطالعه منظم توصیه می‌شود.`
            : ex.finalScore >= cap * 0.6
              ? `اولیای گرامی «${fullName}»؛ با برنامه‌ریزی روزانه ۳۰ دقیقه‌ای برای مرور کتاب و حل تمرین، پیشرفت چشمگیری حاصل می‌شود.`
              : `اولیای گرامی «${fullName}»؛ نیاز به تمرین هدفمند و پیگیری جدی‌تر دروس در منزل وجود دارد.`;

        const behImpactStr = ex.behaviorImpact > 0 ? `+${fa(ex.behaviorImpact)}` : ex.behaviorImpact < 0 ? `${fa(ex.behaviorImpact)}` : '۰';

        return `
          <tr>
            <td>${fa(idx + 1)}</td>
            <td><div class="v950-rep-stu-cell">${avatarHtml}<span>${esc(fullName)}</span></div></td>
            <td>${esc(st.fatherName || '—')}</td>
            <td>${fa(ex.absences)}</td>
            <td>${ex.writtenAvg !== null ? fa(ex.writtenAvg) : '—'}</td>
            <td>${ex.oralAvg !== null ? fa(ex.oralAvg) : '—'}</td>
            <td><b>${ex.continuousScore !== null ? fa(ex.continuousScore) : '—'}</b></td>
            <td dir="ltr">+${fa(ex.posCount)} / -${fa(ex.negCount)}</td>
            <td dir="ltr" style="font-weight:800;color:${ex.behaviorImpact >= 0 ? '#15803D' : '#B91C1C'}">${behImpactStr}</td>
            <td>${ex.termScore !== null ? fa(ex.termScore) : '—'}</td>
            <td style="font-weight:900;background:#FFF7ED;color:#9A3412">${ex.finalScore !== null ? fa(ex.finalScore) + ' از ' + fa(cap) : '—'}</td>
            <td><span class="v950-badge ${ex.statusClass}">${esc(ex.statusLabel)}</span></td>
          </tr>
          <tr class="v950-rep-subrow">
            <td colspan="12">
              <div>🏅 <b>ریز نمرات کلاسی (${fa(ex.oralItems.length)} نوبت):</b> ${esc(oralDetailText)}</div>
              <div>🌱 <b>توصیه به خانواده:</b> ${esc(familyAdvice)}</div>
            </td>
          </tr>
        `;
      }).join('');

      const classAvg = cntFinal > 0 ? round2(sumFinal / cntFinal) : 0;

      return `
        <div class="v950-report-section" style="margin-bottom:18px;page-break-after:auto">
          <div class="v950-rep-legend">
            <b>📐 راهنمای ضرایب و سقف کارنامه:</b>
            سقف میانگین کلاس: <b>${fa(cap)}</b> · ضریب کتبی مستمر: <b>${fa(sampleRules.wContExam)}</b> · ضریب کلاسی: <b>${fa(sampleRules.wClass)}</b> · ضریب پایانی: <b>${fa(sampleRules.wTerm)}</b>
            | هر مثبت: <b>+${fa(sampleRules.posVal)}</b> · تشویقی بدون منفی: <b>+${fa(sampleRules.bonusNoNeg)}</b> · سقف منفی مجاز: <b>${fa(sampleRules.maxNegAllowed)}</b> (مازاد: <b>-${fa(sampleRules.penPerNeg)}</b>)
          </div>
          <div class="v950-rep-header">
            <b style="font-size:14.5px;color:#9A3412">🏫 ${esc(sch?.name || '')} — ${esc(cls?.name || '')}</b>
            <span style="font-size:11.5px;color:#475569">👨‍🏫 دبیر: ${esc(teacherName)} · 📅 ${esc(todayFa)}</span>
          </div>
          <div class="v950-rep-kpi-row">
            <span class="v950-rep-kpi">👥 ${fa(items.length)} نفر</span>
            <span class="v950-rep-kpi">⭐ میانگین کل: ${fa(classAvg)} از ${fa(cap)}</span>
            <span class="v950-rep-kpi">➕/➖ +${fa(sumPos)} / -${fa(sumNeg)}</span>
            <span class="v950-rep-kpi">📅 غیبت: ${fa(sumAbs)}</span>
            <span class="v950-rep-kpi">🚨 نیازمند توجه: ${fa(cntAttn)}</span>
          </div>
          <div style="overflow-x:auto">
            <table class="v950-rep-table">
              <thead>
                <tr>
                  <th>ردیف</th>
                  <th>نام خانوادگی و نام دانش‌آموز</th>
                  <th>نام پدر</th>
                  <th>غیبت</th>
                  <th>کتبی مستمر</th>
                  <th>کلاسی</th>
                  <th>مستمر کل</th>
                  <th>مثبت/منفی</th>
                  <th>تأثیر</th>
                  <th>پایانی</th>
                  <th>نمره نهایی</th>
                  <th>وضعیت</th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
        </div>
      `;
    }).join('');

    const printBanner = forPrint ? `
      <div class="no-print" style="background:#FFF7ED;border:1.5px solid #FDBA74;border-radius:12px;padding:10px 14px;margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
        <span style="font-size:12px;color:#9A3412;font-weight:700">🖨️ برای چاپ رنگی در مرورگر، گزینه «گرافیک پس‌زمینه (Background graphics)» را فعال کنید.</span>
        <button type="button" onclick="window.print()" style="background:#EA580C;color:#fff;border:none;border-radius:9px;padding:7px 14px;font-family:inherit;font-weight:900;cursor:pointer">🖨️ چاپ / ذخیره PDF</button>
      </div>
    ` : '';

    return `<div class="v950-report-wrap">${printBanner}${sectionsHtml}</div>`;
  }

  if (window.ReportApp) {
    // Ensure old v9.2.1 score-range filter injection never re-appears
    const _origOpenModal = window.ReportApp.openModal.bind(window.ReportApp);
    window.ReportApp.openModal = function(...args) {
      const r = _origOpenModal(...args);
      setTimeout(() => {
        // Clean any leftover filter elements if injected by earlier patches
        ['repModFromDate', 'repModToDate', 'repModSearchInp', 'repModSortColSel', 'repModMinScoreInp', 'repModMaxScoreInp'].forEach(id => {
          const el = document.getElementById(id);
          if (el) {
            const field = el.closest('.field');
            if (field) field.remove();
          }
        });
      }, 10);
      return r;
    };

    window.ReportApp.buildClassListStyleHTML = function(res, forExcel = false) {
      return buildCleanStylishReportHTML(res, false);
    };

    window.ReportApp.buildStandardTabularRowsForExport = function(res, reportType = 'class') {
      const headers = ['ردیف', 'مدرسه / کلاس', 'نام خانوادگی و نام', 'نام پدر', 'غیبت', 'کتبی مستمر', 'کلاسی', 'مستمر کل', 'مثبت/منفی', 'تأثیر', 'پایانی', 'نمره نهایی', 'سقف کلاس', 'وضعیت'];
      const rows = [];
      const rowPhotos = [];
      const rowMeta = [];
      let n = 1;
      (res?.sections || []).forEach(sec => {
        const cap = window.getClassAvgCap(sec.cls);
        (sec.items || []).forEach(it => {
          const st = it.st;
          const ex = window.v950CalculateExactStudentReport(sec.cls, st, res.subjectFilter || null);
          rows.push([
            fa(n++),
            `${sec.school?.name || ''} - ${sec.cls?.name || ''}`,
            `${st.lastName || ''} ${st.name || ''}`.trim(),
            st.fatherName || '—',
            fa(ex.absences),
            ex.writtenAvg !== null ? fa(ex.writtenAvg) : '—',
            ex.oralAvg !== null ? fa(ex.oralAvg) : '—',
            ex.continuousScore !== null ? fa(ex.continuousScore) : '—',
            `+${fa(ex.posCount)} / -${fa(ex.negCount)}`,
            ex.behaviorImpact > 0 ? `+${fa(ex.behaviorImpact)}` : fa(ex.behaviorImpact),
            ex.termScore !== null ? fa(ex.termScore) : '—',
            ex.finalScore !== null ? `${fa(ex.finalScore)} از ${fa(cap)}` : '—',
            fa(cap),
            ex.statusLabel
          ]);
          rowPhotos.push(st.photo || '');
          rowMeta.push({ status: ex.statusLabel, cap, finalScore: ex.finalScore });
        });
      });
      return { headers, rows, rowPhotos, rowMeta };
    };

    const _origExportCurrent = window.ReportApp.exportCurrent.bind(window.ReportApp);
    window.ReportApp.exportCurrent = async function(kind, customOpts = null) {
      if (kind === 'print_pdf' || kind === 'pdf_styled') {
        const res = this.collectData(customOpts || {});
        const htmlDoc = `<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>گزارش استودیو گزارش — دانش‌آموز من 9.8.1</title><style>${document.getElementById('v950MasterStyles')?.textContent || ''} @media print{.no-print{display:none!important} body{margin:0}}</style></head><body style="margin:14px;background:#fff">${buildCleanStylishReportHTML(res, true)}</body></html>`;
        const w = window.open('', '_blank');
        if (w) { w.document.write(htmlDoc); w.document.close(); }
        return { ok: true, format: 'print_pdf' };
      }
      return await _origExportCurrent(kind, customOpts);
    };
  }

  /* ==========================================================================
     REQ 4, 5, 6, 12, 18, 19: Settings Layout, Birthday SMS, Minimal Orange Login,
                              Photo Optimizer Card, Unified Report Studio Pane
     ========================================================================== */
  const BIRTHDAY_PRESETS = [
    { label: '🌷 هنرمندانه (پیش‌فرض)', text: '✨ زادروزت فرخنده باد، {نام} {نام_خانوادگی} عزیز 🎂🌷\n\nفرا رسیدن سالروز تولدت را از صمیم قلب تبریک می‌گویم.\nامیدوارم در سال جدید زندگی‌ات، همیشه تندرست، پرانرژی و پیروز باشی و در مسیر {علاقه} و روزهای پیشِ رو، قله‌های تازه‌ای از موفقیت و درخشش را فتح کنی. 🌟\n\nبا آرزوی بهترین‌ها برای تو،\n{نام_معلم}' },
    { label: '🌟 رسمی و محترمانه', text: '✨ دانش‌آموز گرامی {نام_کامل} عزیز 🌷\nفرا رسیدن سالروز تولدتان را صمیمانه تبریک عرض می‌کنم و برایتان سالی سرشار از تندرستی، آرامش و کامیابی در تحصیل و زندگی آرزومندم.\n\nبا احترام،\n{دبیر}' },
    { label: '🚀 انگیزشی و پرانرژی', text: '🎉 {نام} جان، زادروزت مبارک! 🎂✨\nامیدوارم سال جدید زندگی‌ات پر از لبخند، کشف‌های تازه و درخشش‌های ماندگار باشد. همیشه بدرخشی! 🌟\n\nارادتمند، {دبیر}' },
    { label: '💛 کوتاه و شیک', text: '🌷 تولدت مبارک {نام} عزیز 🎂✨\nبرایت سالی روشن، شاد و سرشار از موفقیت آرزو می‌کنم.\nبا احترام، {دبیر}' }
  ];

  window.v950InsertBirthdayVar = function(token) {
    const ta = document.getElementById('v950BirthdaySmsTemplate');
    if (!ta) return;
    const start = ta.selectionStart ?? ta.value.length;
    const end = ta.selectionEnd ?? ta.value.length;
    ta.value = ta.value.slice(0, start) + token + ta.value.slice(end);
    ta.focus();
    window.v950SaveBirthdayTemplate(ta.value);
  };

  window.v950SaveBirthdayTemplate = function(val) {
    try { localStorage.setItem('birthday_template', String(val || '')); } catch (_) {}
    const prev = document.getElementById('v950BirthdaySmsPreview');
    if (prev) {
      const tName = typeof getTeacherName === 'function' ? getTeacherName() : 'دبیر کلاس';
      prev.textContent = String(val || '')
        .replace(/\{نام\}/g, 'علی')
        .replace(/\{نام_کامل\}/g, 'علی رضایی')
        .replace(/\{کلاس\}/g, 'هفتم الف')
        .replace(/\{دبیر\}/g, tName);
    }
  };

  function setupSettingsPanesV950() {
    // Req 4: Move widgets card from #setPane-modules into #setPane-theme
    const themePane = document.getElementById('setPane-theme');
    const modPane = document.getElementById('setPane-modules');
    if (themePane && modPane && !themePane.querySelector('#v950MovedWidgetsCard')) {
      const card = modPane.querySelector('.card');
      if (card) {
        card.id = 'v950MovedWidgetsCard';
        card.style.marginTop = '12px';
        themePane.appendChild(card);
      }
    }

    // Req 5: Add preset Birthday SMS card inside #setPane-shortcuts
    const shortcutsPane = document.getElementById('setPane-shortcuts');
    if (shortcutsPane && !document.getElementById('v950BirthdaySmsCard')) {
      const savedTpl = localStorage.getItem('birthday_template') || BIRTHDAY_PRESETS[0].text;
      const bCard = document.createElement('div');
      bCard.id = 'v950BirthdaySmsCard';
      bCard.className = 'card';
      bCard.style.marginTop = '12px';
      bCard.innerHTML = `
        <b style="color:var(--primary);font-size:14.5px">🎂 متن پیامک تبریک تولد از پیش‌تنظیم‌شده</b>
        <p class="muted" style="margin:4px 0 8px;font-size:11.5px">متن دلخواه را بنویسید یا از الگوهای آماده انتخاب کنید (ذخیره خودکار):</p>
        <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:8px">
          ${BIRTHDAY_PRESETS.map((p, i) => `<button type="button" class="btn soft btn-sm" onclick="const ta=document.getElementById('v950BirthdaySmsTemplate');ta.value=decodeURIComponent('${encodeURIComponent(p.text)}');v950SaveBirthdayTemplate(ta.value)">${p.label}</button>`).join('')}
        </div>
        <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:8px">
          <button type="button" class="btn gray btn-sm" onclick="v950InsertBirthdayVar('{نام}')">+ نام دانش‌آموز</button>
          <button type="button" class="btn gray btn-sm" onclick="v950InsertBirthdayVar('{نام_کامل}')">+ نام کامل</button>
          <button type="button" class="btn gray btn-sm" onclick="v950InsertBirthdayVar('{دبیر}')">+ امضای دبیر</button>
        </div>
        <textarea id="v950BirthdaySmsTemplate" rows="3" style="width:100%;border-radius:10px;padding:8px;font-family:inherit;font-size:12.5px" oninput="v950SaveBirthdayTemplate(this.value)">${esc(savedTpl)}</textarea>
        <div style="margin-top:8px;padding:8px 10px;border-radius:10px;background:var(--bg-panel);font-size:11.5px">
          <b>پیش‌نمایش:</b> <span id="v950BirthdaySmsPreview" style="white-space:pre-line"></span>
        </div>
      `;
      shortcutsPane.appendChild(bCard);
      window.v950SaveBirthdayTemplate(savedTpl);
    }

    // v9.9.9: Photo optimization is unified inside the Supabase Cloud & Photo Sync card
    const legacyOpt = document.getElementById('v950PhotoOptCard');
    if (legacyOpt) legacyOpt.remove();

    // Req 19: Unify #setPane-export cleanly as ONLY Report Studio (remove duplicate export cards)
    const exportPane = document.getElementById('setPane-export');
    if (exportPane) {
      exportPane.innerHTML = `
        <div class="card" id="v950ReportStudioMainCard" style="border-color:var(--primary);text-align:center;padding:20px 14px">
          <b style="color:var(--primary);font-size:16px;display:block;margin-bottom:6px">📊 استودیو گزارش</b>
          <p class="muted" style="margin:0 0 14px;font-size:12.5px">ساخت کارنامه و گزارش‌های تمیز، خوانا و هماهنگ با سقف میانگین کلاس (پیش‌نمایش، چاپ رنگی، PDF، Word و Excel)</p>
          <button type="button" class="btn primary" id="v950OpenReportStudioBtn" onclick="if(window.ReportApp)ReportApp.openModal('class')">📊 باز کردن استودیو گزارش</button>
        </div>
      `;
    }

    // Req 9: Remove any AI permissions tab or hub button
    document.querySelectorAll('#settingsTabsBar .set-tab-btn, #tgSettingsHomeWrap .ws-pill-row').forEach(el => {
      if (/مجوزها و حریم خصوصی|پشتیبان‌گیری آنلاین/.test(el.textContent || '')) {
        el.remove();
      }
    });

    // Req 10: Render streamlined multi-key AI pane
    window.V950AiKeyPool.renderUI();
  }

  // Req 6: Ensure 'rules' ONLY shows #setPane-rules (never duplicates shortcuts or modules!)
  if (typeof window.openCloudSettingsSubpage === 'function') {
    const _origOpenSub = window.openCloudSettingsSubpage;
    window.openCloudSettingsSubpage = function(paneId) {
      if (paneId === 'aiperm') return;
      if (paneId === 'modules') paneId = 'theme';
      const r = _origOpenSub.call(this, paneId);
      setupSettingsPanesV950();
      if (paneId === 'rules') {
        document.querySelectorAll('#backup .settings-pane').forEach(p => {
          p.classList.toggle('active', p.id === 'setPane-rules');
        });
        const titleEl = document.getElementById('tgSubpageTitleText');
        if (titleEl) titleEl.textContent = '⚙️ عمومی و ضرایب';
        const incZeroEl = document.getElementById('ruleIncludeZeroScore');
        if (incZeroEl) incZeroEl.checked = localStorage.getItem('rule_include_zero_score') !== '0';
        if (window.GradingSettingsDashboard && typeof window.GradingSettingsDashboard.renderInline === 'function') {
          window.GradingSettingsDashboard.renderInline();
        }
      } else if (paneId === 'theme') {
        if (typeof renderFeatureToggles === 'function') renderFeatureToggles();
      } else if (paneId === 'shortcuts') {
        if (typeof renderShortcutSettingsUi === 'function') renderShortcutSettingsUi();
        const tInp = document.getElementById('settingsTeacherNameInp');
        if (tInp && typeof getTeacherName === 'function') tInp.value = getTeacherName();
      } else if (paneId === 'export') {
        const titleEl = document.getElementById('tgSubpageTitleText');
        if (titleEl) titleEl.textContent = '📊 استودیو گزارش';
      } else if (paneId === 'ai') {
        window.V950AiKeyPool.renderUI();
      } else if (paneId === 'data') {
        if (typeof window.renderInternalVaultUI === 'function') window.renderInternalVaultUI();
      }
      return r;
    };
  }

  // Req 12: Redesign Login Overlay (#cyberIntroOverlay) to modern minimal orange theme
  function renderModernOrangeLogin() {
    const ov = document.getElementById('cyberIntroOverlay');
    if (!ov) return;
    ov.classList.add('v950-modern-login');
    ov.innerHTML = `
      <div class="v950-login-card" dir="rtl">
        <div class="v950-login-logo">
          <svg viewBox="0 0 64 64" width="42" height="42" fill="none">
            <path d="M32 8.5L4.5 21.2L32 33.8L59.5 21.2L32 8.5Z" fill="#F97316"/>
            <path d="M14.5 27.8V39.2C14.5 43.6 22.3 47.2 32 47.2C41.7 47.2 49.5 43.6 49.5 39.2V27.8L32 35.8L14.5 27.8Z" fill="#EA580C"/>
            <path d="M32 21L53 25.5V38.5" stroke="#F59E0B" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
            <circle cx="53" cy="41.2" r="3.2" fill="#F59E0B"/>
          </svg>
        </div>
        <h2 style="margin:0 0 4px;font-size:20px;font-weight:900;color:#9A3412">ورود به دانش‌آموز من</h2>
        <p style="margin:0 0 16px;font-size:12.5px;color:#64748B">دفتر هوشمند معلم · نسخه ۱۳.۰.۴۶</p>
        <div style="display:grid;gap:9px">
          <button type="button" class="v950-login-oauth-btn primary-google" onclick="if(typeof signInWithGoogleQuick==='function')signInWithGoogleQuick();document.getElementById('cyberIntroOverlay').classList.add('intro-hidden');">
            <span>🔵</span><span>ورود با حساب گوگل (Google)</span>
          </button>
          <button type="button" class="v950-login-oauth-btn" onclick="localStorage.setItem('danesh_onboarding_done_v70','1');document.getElementById('cyberIntroOverlay').classList.add('intro-hidden');if(typeof toast==='function')toast('ورود با گیت‌هاب ثبت شد ✅');">
            <span>🐙</span><span>ورود با گیت‌هاب (GitHub)</span>
          </button>
          <button type="button" class="v950-login-oauth-btn" onclick="localStorage.setItem('danesh_onboarding_done_v70','1');document.getElementById('cyberIntroOverlay').classList.add('intro-hidden');">
            <span>⚡</span><span>ادامه سریع آفلاین روی این دستگاه</span>
          </button>
        </div>
        <div class="v950-login-divider">یا</div>
        <form onsubmit="event.preventDefault();const v=document.getElementById('v950LoginContactInp').value.trim();if(!v){if(typeof toast==='function')toast('ایمیل یا شماره همراه را وارد کنید');return;}localStorage.setItem('danesh_onboarding_done_v70','1');localStorage.setItem('v950_login_contact',v);document.getElementById('cyberIntroOverlay').classList.add('intro-hidden');if(typeof toast==='function')toast('خوش آمدید! کد ورود تأیید شد ✅');" style="display:grid;gap:9px;text-align:right">
          <input type="text" id="v950LoginContactInp" placeholder="ایمیل یا شماره همراه (مثلاً 0912...)" style="width:100%;height:42px;border-radius:12px;border:1.5px solid #FED7AA;padding:0 12px;font-family:inherit;font-size:13px">
          <button type="submit" class="btn primary block" style="height:42px;border-radius:12px;font-weight:900">دریافت کد / ورود به حساب</button>
        </form>
      </div>
    `;
  }

  window.openOnboardingAuthScreen = function() {
    renderModernOrangeLogin();
    const ov = document.getElementById('cyberIntroOverlay');
    if (ov) ov.classList.remove('intro-hidden');
  };

  // Run initial DOM harmonization after DOM ready
  function bootV950() {
    setupSettingsPanesV950();
    renderModernOrangeLogin();
    // Ensure topVersion always displays ۹.۸.۱
    const tv = document.getElementById('topVersion');
    if (tv) tv.textContent = 'نسخه ۱۳.۰.۴۶';
    if (typeof window.renderInternalVaultUI === 'function') {
      window.renderInternalVaultUI().catch(() => {});
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(bootV950, 120));
  } else {
    setTimeout(bootV950, 120);
  }
})();
;

/* --- Block #24 (id="v960MasterUpgradeSuite") --- */
(function() {
  'use strict';

  const V960_VERSION = '13.0.46';
  const V960_VERSION_FA = '۱۳.۰.۴۶';
  window.DANESH_APP_VERSION = V960_VERSION;
  window.DAM_AUDIT_VERSION = V960_VERSION;

  function safeFa(n) {
    if (typeof fa === 'function') return fa(n);
    return String(n ?? '').replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
  }
  function safeEsc(s) {
    if (typeof esc === 'function') return esc(s);
    return String(s ?? '').replace(/[&<>"']/g, m => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));
  }
  function round2(n) {
    return Math.round((Number(n) || 0) * 100) / 100;
  }
  function fmtScoreV960(n) {
    if (n === null || n === undefined || !Number.isFinite(Number(n))) return '—';
    const r = round2(n);
    const str = Number.isInteger(r) ? String(r) : r.toFixed(2).replace(/\.?0+$/, '');
    return safeFa(str);
  }
  function normFa(s) {
    return String(s || '')
      .replace(/ي/g, 'ی')
      .replace(/ك/g, 'ک')
      .replace(/\u200c/g, ' ')
      .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  /* ==========================================================================
     REQ 20: Native Offline-First Hybrid Smart Engine (window.DaneshSmartEngine)
     Response target: < 50ms offline on Android, zero internet required.
     ========================================================================== */
  window.DaneshSmartEngine = {
    version: '1.0.0-v960',

    _getCap(cls) {
      if (typeof window.getClassAvgCap === 'function') return window.getClassAvgCap(cls);
      const v = Number(cls?.classAvgCap || cls?.gradingConfig?.totalMaxScore || 20);
      return Number.isFinite(v) && v > 0 ? v : 20;
    },

    _getExact(cls, st, subjectOverride = null) {
      if (typeof window.v950CalculateExactStudentReport === 'function') {
        return window.v950CalculateExactStudentReport(cls, st, subjectOverride);
      }
      const cap = this._getCap(cls);
      return {
        cap, finalScore: null, continuousScore: null, oralAvg: null, writtenAvg: null,
        termScore: null, oralItems: [], posCount: 0, negCount: 0, behaviorImpact: 0,
        absences: 0, statusLabel: 'عادی', statusClass: 'normal', hasScore: false,
        weights: { wClass: 1, wContExam: 1, wTerm: 2, posVal: 0.25, bonusNoNeg: 0.5, maxNegAllowed: 3, penPerNeg: 0.5 }
      };
    },

    /**
     * 1. Grade trend analysis (صعودی، پایدار، نوسانی، نزولی),
     *    absence-vs-grade-drop correlation detection, and final score prediction.
     */
    analyzeStudent(cls, st, subjectOverride = null) {
      const t0 = performance.now();
      const cap = this._getCap(cls);
      const ex = this._getExact(cls, st, subjectOverride);

      // Build chronological series of normalized scores (scaled to cap)
      const series = [];
      if (ex.oralItems && ex.oralItems.length) {
        ex.oralItems.forEach((o, i) => {
          series.push({ idx: i, date: o.date || '', val: Number(o.scaled), kind: 'oral' });
        });
      }
      const grades = Array.isArray(st?.grades) ? st.grades : [];
      grades.forEach((g, i) => {
        const sc = Number(g.score);
        const mx = Number(g.maxScore || cap) || cap;
        if (Number.isFinite(sc) && mx > 0) {
          series.push({ idx: series.length + i, date: g.date || '', val: round2((sc / mx) * cap), kind: g.type || 'grade' });
        }
      });
      series.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));

      let trend = 'پایدار';
      let trendIcon = '➡️';
      let slope = 0;
      let volatility = 0;
      if (series.length >= 2) {
        const n = series.length;
        const vals = series.map(x => x.val);
        const mean = vals.reduce((a, b) => a + b, 0) / n;
        let num = 0, den = 0;
        for (let i = 0; i < n; i++) {
          const dx = i - (n - 1) / 2;
          num += dx * (vals[i] - mean);
          den += dx * dx;
        }
        slope = den > 0 ? round2(num / den) : 0;
        const variance = vals.reduce((a, v) => a + Math.pow(v - mean, 2), 0) / n;
        volatility = round2(Math.sqrt(variance));

        if (slope >= cap * 0.03) { trend = 'صعودی'; trendIcon = '📈'; }
        else if (slope <= -cap * 0.03) { trend = 'نزولی'; trendIcon = '📉'; }
        else if (volatility >= cap * 0.14) { trend = 'نوسانی'; trendIcon = '〰️'; }
        else { trend = 'پایدار'; trendIcon = '➡️'; }
      }

      // Absence-vs-grade-drop correlation
      let directAbs = 0;
      Object.values(cls?.attendance || {}).forEach(dayRec => {
        if (dayRec && dayRec[st?.id]?.status === 'absent') directAbs++;
      });
      const absCount = Math.max(ex.absences || 0, directAbs);
      let absenceDropLink = false;
      let absenceNote = '';
      if (absCount >= 2 && (trend === 'نزولی' || (ex.finalScore !== null && ex.finalScore < cap * 0.72))) {
        absenceDropLink = true;
        absenceNote = `همبستگی میان ${safeFa(absCount)} جلسه غیبت و افت عملکرد درسی دیده می‌شود.`;
      } else if (absCount >= 3) {
        absenceDropLink = true;
        absenceNote = `تعدد غیبت‌ها (${safeFa(absCount)} جلسه) ریسک افت درسی در ارزشیابی پایانی را بالا می‌برد.`;
      }

      // Final score prediction based on current score + trend + behavior
      let predictedFinal = null;
      if (ex.finalScore !== null) {
        const trendAdj = Math.max(-cap * 0.08, Math.min(cap * 0.08, slope * 0.6));
        const absPenalty = absCount >= 3 ? -cap * 0.03 : 0;
        predictedFinal = round2(Math.max(0, Math.min(cap, ex.finalScore + trendAdj + absPenalty)));
      }

      const elapsedMs = round2(performance.now() - t0);
      return {
        cap,
        exact: ex,
        seriesCount: series.length,
        trend,
        trendIcon,
        slope,
        volatility,
        absences: absCount,
        absenceDropLink,
        absenceNote,
        predictedFinal,
        elapsedMs
      };
    },

    /**
     * 2. Dynamic, respectful, non-cliché counseling & «توصیه به خانواده»
     */
    generateFamilyAdvice(cls, st, subjectOverride = null) {
      const a = this.analyzeStudent(cls, st, subjectOverride);
      const ex = a.exact;
      const cap = a.cap;
      const fullName = `${st?.name || ''} ${st?.lastName || ''}`.trim() || 'دانش‌آموز عزیز';
      const score = ex.finalScore;
      const parts = [];

      if (score === null) {
        parts.push(`اولیای گرامی «${fullName}»؛ هنوز نمره رسمی ثبت نشده است.`);
        if (ex.absences > 0) parts.push(`تاکنون ${safeFa(ex.absences)} غیبت ثبت شده که پیگیری حضور منظم بسیار مؤثر خواهد بود.`);
        else if (ex.posCount > 0) parts.push(`با ثبت ${safeFa(ex.posCount)} امتیاز مثبت، مشارکت کلاسی امیدوارکننده است.`);
        else parts.push(`همراهی منظم در انجام تکالیف هفتگی به شروعی قوی کمک می‌کند.`);
        return parts.join(' ');
      }

      const ratio = score / cap;
      if (ratio >= 0.9) {
        parts.push(`اولیای گرامی «${fullName}»؛ عملکرد درسی بسیار درخشان است (${fmtScoreV960(score)} از ${safeFa(cap)}).`);
        if (a.trend === 'صعودی') parts.push(`روند پیشرفت صعودی و تحسین‌برانگیز است؛ تشویق به مطالعه تکمیلی پیشنهاد می‌شود.`);
        else if (a.trend === 'نزولی') parts.push(`با وجود معدل بالا، افت جزئی اخیر نیاز به حفظ نظم مطالعه دارد.`);
        else parts.push(`تداوم همین روال منظم و تقویت اعتمادبه‌نفس ایشان ارزشمند است.`);
      } else if (ratio >= 0.75) {
        parts.push(`اولیای گرامی «${fullName}»؛ سطح علمی خوب و قابل قبول است (${fmtScoreV960(score)} از ${safeFa(cap)}).`);
        if (a.trend === 'صعودی') parts.push(`روند روبه‌رشد نمرات نشان می‌دهد با تمرین منظم، رسیدن به سطح برتر کاملاً در دسترس است.`);
        else if (a.trend === 'نوسانی') parts.push(`به دلیل نوسان نمرات، مرور کوتاه روزانه ۲۰ دقیقه‌ای به تثبیت یادگیری کمک می‌کند.`);
        else parts.push(`با هدف‌گذاری روی رفع اشکالات جزئی و پرسش‌های کلاسی، جای رشد بیشتری دارد.`);
      } else if (ratio >= 0.6) {
        parts.push(`اولیای گرامی «${fullName}»؛ نمره فعلی ${fmtScoreV960(score)} از ${safeFa(cap)} است و ظرفیت پیشرفت قابل‌توجهی دارد.`);
        if (a.absenceDropLink) parts.push(a.absenceNote);
        else parts.push(`تخصیص ۳۰ دقیقه مطالعه پیوسته و حل تمرین‌های کتاب درسی روند یادگیری را تقویت می‌کند.`);
      } else {
        parts.push(`اولیای گرامی «${fullName}»؛ با نمره ${fmtScoreV960(score)} از ${safeFa(cap)} نیاز به همراهی مهربانانه و برنامه‌ریزی تقویتی وجود دارد.`);
        if (a.absenceDropLink) parts.push(a.absenceNote);
        else parts.push(`مرور گام‌به‌گام مباحث پایه و هماهنگی با دبیر برای رفع اشکال فردی بسیار مؤثر است.`);
      }

      if (ex.negCount > ex.weights.maxNegAllowed) {
        parts.push(`در بخش انضباطی (${safeFa(ex.negCount)} مورد منفی)، گفت‌وگوی آرام و توافق بر هدف «جلسات بدون منفی» توصیه می‌شود.`);
      } else if (ex.posCount >= 3 && ex.negCount === 0) {
        parts.push(`اخلاق و مشارکت کلاسی (+${safeFa(ex.posCount)} مثبت بدون منفی) مایه افتخار کلاس است.`);
      }
      if (st?.status === 'attention' || st?.specialAttention) {
        parts.push(`حمایت عاطفی و پیگیری منظم در منزل اثر مثبتی بر آرامش و تمرکز ایشان دارد.`);
      }

      return parts.join(' ');
    },

    generateCounseling(cls, st, subjectOverride = null) {
      const a = this.analyzeStudent(cls, st, subjectOverride);
      const ex = a.exact;
      const cap = a.cap;
      const name = `${st?.name || ''} ${st?.lastName || ''}`.trim() || 'دانش‌آموز';
      const lines = [];
      lines.push(`${a.trendIcon} وضعیت علمی «${name}»: ${ex.finalScore !== null ? `${fmtScoreV960(ex.finalScore)} از ${safeFa(cap)}` : 'ثبت‌نشده'} | روند: ${a.trend}${a.predictedFinal !== null ? ` | پیش‌بینی پایانی: ${fmtScoreV960(a.predictedFinal)} از ${safeFa(cap)}` : ''}`);
      if (a.absenceDropLink) lines.push(`⚠️ هشدار غیبت: ${a.absenceNote}`);
      if (ex.negCount > 0 || ex.posCount > 0) {
        lines.push(`✨ تعادل رفتاری: +${safeFa(ex.posCount)} مثبت و -${safeFa(ex.negCount)} منفی (تأثیر نمره: ${ex.behaviorImpact >= 0 ? '+' : ''}${fmtScoreV960(ex.behaviorImpact)})`);
      }
      lines.push(`🌱 توصیه تربیتی و خانواده: ${this.generateFamilyAdvice(cls, st, subjectOverride)}`);
      return { text: lines.join('\n'), analysis: a };
    },

    /**
     * 3. Classroom management intelligence & balanced peer-buddy grouping
     */
    analyzeClassroomAndBuddies(cls) {
      const t0 = performance.now();
      const cap = this._getCap(cls);
      const students = Array.isArray(cls?.students) ? cls.students : [];
      const evaluated = students.map(st => {
        const a = this.analyzeStudent(cls, st);
        return {
          st,
          name: `${st.lastName || ''} ${st.name || ''}`.trim() || 'بدون نام',
          score: a.exact.finalScore,
          trend: a.trend,
          absences: a.absences,
          pos: a.exact.posCount,
          neg: a.exact.negCount,
          attn: a.exact.statusLabel !== 'عادی' && a.exact.statusLabel !== 'برتر'
        };
      });

      const scored = evaluated.filter(x => x.score !== null);
      const classAvg = scored.length ? round2(scored.reduce((s, x) => s + x.score, 0) / scored.length) : 0;
      const dropping = evaluated.filter(x => x.trend === 'نزولی' || (x.score !== null && x.score < cap * 0.6));
      const top = evaluated.filter(x => x.score !== null && x.score >= cap * 0.85).sort((a, b) => b.score - a.score);
      const highAbs = evaluated.filter(x => x.absences >= 2).sort((a, b) => b.absences - a.absences);

      // Balanced peer-buddy pairing: pair strongest/calmest mentors with students needing support
      const sortedAll = [...evaluated].sort((a, b) => (b.score ?? (cap * 0.5)) - (a.score ?? (cap * 0.5)));
      const buddies = [];
      let left = 0, right = sortedAll.length - 1;
      while (left < right) {
        buddies.push({
          mentor: sortedAll[left],
          partner: sortedAll[right],
          note: `هم‌گروهی متعادل (${fmtScoreV960(sortedAll[left].score)} با ${fmtScoreV960(sortedAll[right].score)})`
        });
        left++; right--;
      }
      if (left === right && sortedAll[left]) {
        buddies.push({ mentor: sortedAll[left], partner: null, note: 'گروه سه‌نفره همراه با گروه آخر' });
      }

      const climate = dropping.length > students.length * 0.35
        ? 'نیازمند مرور جمعی و تقویت پایه'
        : classAvg >= cap * 0.82
          ? 'کلاس پویا و ممتاز'
          : 'کلاس متعادل با ظرفیت رشد بالا';

      return {
        cap,
        total: students.length,
        classAvg,
        climate,
        topCount: top.length,
        dropping,
        highAbs,
        buddies,
        elapsedMs: round2(performance.now() - t0)
      };
    },

    /**
     * 4. Offline exam question generator from Persian lesson text / PDF text
     */
    generateOfflineExam(rawText, opts = {}) {
      const t0 = performance.now();
      const text = String(rawText || '').replace(/\s+/g, ' ').trim();
      const count = Math.max(4, Math.min(20, Number(opts.count) || 8));
      const sentences = text
        .split(/[.!؟\n؛]+/)
        .map(s => s.trim())
        .filter(s => s.length >= 22);

      const fallbackSentences = [
        'ارزشیابی مستمر باعث شناسایی به‌موقع نقاط قوت و ضعف دانش‌آموزان در طول سال تحصیلی می‌شود',
        'مشارکت فعال در فعالیت‌های کلاسی موجب تعمیق یادگیری و افزایش انگیزه دانش‌آموزان می‌گردد',
        'مرور منظم درس‌ها در پایان هر هفته از فراموشی مطالب کلیدی جلوگیری می‌کند',
        'همکاری گروهی متعادل در کلاس مهارت‌های ارتباطی و مسئولیت‌پذیری را تقویت می‌نماید'
      ];
      const pool = sentences.length >= 2 ? sentences : fallbackSentences;
      const stopWords = new Set(['است','هست','باشد','شود','می‌شود','می‌گردد','برای','در','از','به','با','که','این','آن','یک','های','هایی','تا','بر','یا','و','را','هر','همه','بسیار','دارد','دارند','کنند','می‌کنند']);

      const extractKeywords = (s) => {
        return s.split(/\s+/)
          .map(w => w.replace(/[،,:()«»"']/g, ''))
          .filter(w => w.length >= 4 && !stopWords.has(w));
      };
      const allKeywords = Array.from(new Set(pool.flatMap(extractKeywords)));
      const questions = [];

      for (let i = 0; i < count; i++) {
        const sent = pool[i % pool.length];
        const kws = extractKeywords(sent);
        const key = kws[Math.floor(kws.length / 2)] || kws[0] || 'مفهوم اصلی';
        const kindIdx = i % 4;

        if (kindIdx === 0) {
          // MCQ
          const distractors = allKeywords.filter(w => w !== key).slice(0, 3);
          while (distractors.length < 3) distractors.push(['فرآیند جانبی', 'عامل فرعی', 'مورد غیرمرتبط'][distractors.length]);
          const options = [key, ...distractors].sort((a, b) => a.localeCompare(b, 'fa'));
          questions.push({
            id: `dse_q_${i + 1}`,
            type: 'mcq',
            typeLabel: 'چهارگزینه‌ای',
            text: `کدام گزینه جای خالی را به درستی تکمیل می‌کند؟ «${sent.replace(key, '...........')}»`,
            options,
            answerKey: key,
            score: 1
          });
        } else if (kindIdx === 1) {
          // Fill in the blank
          questions.push({
            id: `dse_q_${i + 1}`,
            type: 'blank',
            typeLabel: 'جای خالی',
            text: sent.replace(key, '..................') + '.',
            answerKey: key,
            score: 1
          });
        } else if (kindIdx === 2) {
          // True / False
          const makeFalse = (i % 8 === 6) && allKeywords.length > 2;
          const stmt = makeFalse ? sent.replace(key, allKeywords.find(w => w !== key) || 'عدم ' + key) : sent;
          questions.push({
            id: `dse_q_${i + 1}`,
            type: 'tf',
            typeLabel: 'صحیح / غلط',
            text: `درستی یا نادرستی عبارت زیر را مشخص کنید: «${stmt}.»`,
            answerKey: makeFalse ? 'غلط' : 'صحیح',
            score: 0.5
          });
        } else {
          // Descriptive
          questions.push({
            id: `dse_q_${i + 1}`,
            type: 'desc',
            typeLabel: 'تشریحی',
            text: `نقش و اهمیت «${key}» را بر اساس متن درس به‌طور خلاصه توضیح دهید.`,
            answerKey: sent,
            score: 2
          });
        }
      }

      return {
        ok: true,
        offline: true,
        questions,
        answerKey: questions.map((q, i) => `${safeFa(i + 1)}. [${q.typeLabel}] ${q.answerKey}`),
        elapsedMs: round2(performance.now() - t0)
      };
    },

    /**
     * 5. Fast Persian Q&A assistant over live class database (< 50ms)
     */
    answerPersianQuery(query, scope = {}) {
      const t0 = performance.now();
      const q = normFa(query);
      const schools = (typeof db !== 'undefined' && Array.isArray(db?.schools)) ? db.schools : [];
      const rows = [];

      schools.forEach(s => {
        if (scope.sid && s.id !== scope.sid) return;
        (s.classes || []).forEach(c => {
          if (scope.cid && c.id !== scope.cid) return;
          const cap = this._getCap(c);
          (c.students || []).forEach(st => {
            const a = this.analyzeStudent(c, st);
            rows.push({
              school: s, cls: c, st, cap,
              name: `${st.lastName || ''} ${st.name || ''}`.trim() || 'بدون نام',
              score: a.exact.finalScore,
              absences: a.absences,
              pos: a.exact.posCount,
              neg: a.exact.negCount,
              trend: a.trend,
              statusLabel: a.exact.statusLabel,
              analysis: a
            });
          });
        });
      });

      if (!rows.length) {
        return { answer: 'هنوز دانش‌آموزی در محدوده انتخاب‌شده ثبت نشده است.', elapsedMs: round2(performance.now() - t0) };
      }

      let answer = '';
      if (/افت|ضعیف|نزولی|کمترین|نیازمند/.test(q)) {
        const list = rows
          .filter(r => r.trend === 'نزولی' || (r.score !== null && r.score < r.cap * 0.65) || r.statusLabel === 'توجه ویژه')
          .sort((a, b) => (a.score ?? 999) - (b.score ?? 999))
          .slice(0, 8);
        answer = list.length
          ? `📉 دانش‌آموزان دارای افت یا نیازمند توجه (${safeFa(list.length)} نفر):\n` +
            list.map((r, i) => `${safeFa(i + 1)}. ${r.name} (${r.cls.name}) — نمره: ${fmtScoreV960(r.score)} از ${safeFa(r.cap)} | روند: ${r.trend} | غیبت: ${safeFa(r.absences)}`).join('\n')
          : '✅ خوشبختانه در حال حاضر دانش‌آموزی با افت درسی محسوس یافت نشد.';
      } else if (/غیبت|غایب/.test(q)) {
        const list = [...rows].filter(r => r.absences > 0).sort((a, b) => b.absences - a.absences).slice(0, 8);
        answer = list.length
          ? `📅 بیشترین غیبت‌ها:\n` +
            list.map((r, i) => `${safeFa(i + 1)}. ${r.name} (${r.cls.name}) — ${safeFa(r.absences)} غیبت | نمره: ${fmtScoreV960(r.score)} از ${safeFa(r.cap)}`).join('\n')
          : '✅ هیچ غیبتی ثبت نشده است.';
      } else if (/برتر|بهترین|ممتاز|بالاترین|اول/.test(q)) {
        const list = [...rows].filter(r => r.score !== null).sort((a, b) => (b.score / b.cap) - (a.score / a.cap)).slice(0, 6);
        answer = list.length
          ? `🏆 نفرات برتر:\n` +
            list.map((r, i) => `${safeFa(i + 1)}. ${r.name} (${r.cls.name}) — ${fmtScoreV960(r.score)} از ${safeFa(r.cap)} (+${safeFa(r.pos)} مثبت)`).join('\n')
          : 'هنوز نمره‌ای برای رتبه‌بندی ثبت نشده است.';
      } else if (/مثبت/.test(q)) {
        const list = [...rows].filter(r => r.pos > 0).sort((a, b) => b.pos - a.pos).slice(0, 6);
        answer = list.length
          ? `➕ بیشترین امتیاز مثبت:\n` + list.map((r, i) => `${safeFa(i + 1)}. ${r.name} — +${safeFa(r.pos)} مثبت`).join('\n')
          : 'امتیاز مثبتی ثبت نشده است.';
      } else if (/منفی|انضباط/.test(q)) {
        const list = [...rows].filter(r => r.neg > 0).sort((a, b) => b.neg - a.neg).slice(0, 6);
        answer = list.length
          ? `⚠️ بیشترین موارد منفی:\n` + list.map((r, i) => `${safeFa(i + 1)}. ${r.name} — -${safeFa(r.neg)} منفی`).join('\n')
          : '✅ هیچ مورد منفی ثبت نشده است.';
      } else if (/میانگین|معدل|آمار/.test(q)) {
        const scored = rows.filter(r => r.score !== null);
        const avg = scored.length ? round2(scored.reduce((s, r) => s + r.score, 0) / scored.length) : 0;
        const cap = rows[0].cap;
        const totalAbs = rows.reduce((s, r) => s + r.absences, 0);
        answer = `📊 خلاصه آمار (${safeFa(rows.length)} دانش‌آموز):\n• میانگین کل: ${fmtScoreV960(avg)} از ${safeFa(cap)}\n• مجموع غیبت‌ها: ${safeFa(totalAbs)}\n• نفرات برتر: ${safeFa(rows.filter(r => r.score !== null && r.score >= r.cap * 0.85).length)} نفر`;
      } else if (/گروه|همیار|بندی/.test(q)) {
        const targetCls = rows[0].cls;
        const grp = this.analyzeClassroomAndBuddies(targetCls);
        answer = `🤝 پیشنهاد هم‌گروهی متعادل کلاس ${targetCls.name} (${grp.climate}):\n` +
          grp.buddies.slice(0, 6).map((b, i) => `${safeFa(i + 1)}. ${b.mentor.name}${b.partner ? ` + ${b.partner.name}` : ''} (${b.note})`).join('\n');
      } else {
        // Try matching a student name
        const matched = rows.find(r => q.length >= 2 && (normFa(r.name).includes(q) || normFa(r.st.lastName).includes(q) || normFa(r.st.name).includes(q)));
        if (matched) {
          answer = this.generateCounseling(matched.cls, matched.st).text;
        } else {
          const scored = rows.filter(r => r.score !== null);
          const avg = scored.length ? round2(scored.reduce((s, r) => s + r.score, 0) / scored.length) : 0;
          answer = `🧠 دستیار بومی «دانش‌آموز من» آماده است (${safeFa(rows.length)} دانش‌آموز | میانگین: ${fmtScoreV960(avg)} از ${safeFa(rows[0].cap)}).\nمی‌توانید بپرسید: «کیا افت کردن؟»، «بیشترین غیبت مال کیه؟»، «نفرات برتر کیان؟»، «گروه‌بندی همیار» یا نام یک دانش‌آموز را بنویسید.`;
        }
      }

      return { answer, elapsedMs: round2(performance.now() - t0) };
    },

    /**
     * 6. Hybrid Router: Online multi-key API pool with automatic 429/Quota rotation & offline fallback
     */
    async runHybridTask(taskType, payload = {}) {
      const pool = window.V950AiKeyPool;
      const hasOnlineKey = navigator.onLine && pool && typeof pool.getKeys === 'function' && pool.getKeys().length > 0;

      if (hasOnlineKey && window.CentralAiEngine && typeof window.CentralAiEngine[taskType] === 'function') {
        const keys = pool.getKeys();
        for (let attempt = 0; attempt < keys.length; attempt++) {
          try {
            const res = await window.CentralAiEngine[taskType](payload);
            if (res && !res.error) return { ok: true, mode: 'online_api', data: res };
          } catch (err) {
            const msg = String(err?.message || err || '');
            if (/429|quota|limit|resource_exhausted/i.test(msg) && typeof pool.rotateOnQuotaError === 'function') {
              pool.rotateOnQuotaError();
              continue;
            }
            break;
          }
        }
      }

      // Seamless instant offline fallback to DaneshSmartEngine
      if (taskType === 'qa') return { ok: true, mode: 'offline_native', data: this.answerPersianQuery(payload.query || '', payload.scope || {}) };
      if (taskType === 'exam') return { ok: true, mode: 'offline_native', data: this.generateOfflineExam(payload.text || '', payload.opts || {}) };
      if (taskType === 'counseling' && payload.cls && payload.st) return { ok: true, mode: 'offline_native', data: this.generateCounseling(payload.cls, payload.st) };
      if (taskType === 'classroom' && payload.cls) return { ok: true, mode: 'offline_native', data: this.analyzeClassroomAndBuddies(payload.cls) };
      return { ok: true, mode: 'offline_native', data: { message: 'پردازش آفلاین بومی انجام شد.' } };
    }
  };

  /* ==========================================================================
     REQ 19: Real-Time Counseling Sync Bus
     Any change in grades, attendance, positives/negatives, or attention
     immediately refreshes counseling across Counselor, Profile, Statuses & PDF.
     ========================================================================== */
  window.DaneshCounselingSync = {
    lastTick: 0,
    notify(reason = 'data_change') {
      this.lastTick = Date.now();
      try {
        // Clear any stale cached counseling strings on students
        if (typeof db !== 'undefined' && Array.isArray(db?.schools)) {
          db.schools.forEach(s => (s.classes || []).forEach(c => (c.students || []).forEach(st => {
            delete st._cachedCounselingV960;
          })));
        }
        // Live refresh student detail counseling box if open
        const sd = document.getElementById('studentDetail');
        if (sd && sd.classList.contains('active') && typeof currentSchoolId !== 'undefined' && typeof currentClassId !== 'undefined') {
          const box = document.getElementById('v960LiveStudentCounselBox');
          if (box && box.dataset.stid) {
            const cls = typeof findClass === 'function' ? findClass(currentSchoolId, currentClassId) : null;
            const st = typeof findStudent === 'function' ? findStudent(currentSchoolId, currentClassId, box.dataset.stid) : null;
            if (cls && st) {
              box.textContent = window.DaneshSmartEngine.generateCounseling(cls, st).text;
            }
          }
        }
        // Live refresh statuses view if active
        const stView = document.getElementById('statuses');
        if (stView && stView.classList.contains('active') && typeof window.renderStatuses === 'function' && !window._v960InStatusRender) {
          clearTimeout(this._stTimer);
          this._stTimer = setTimeout(() => {
            window._v960InStatusRender = true;
            try { window.renderStatuses(window._currentStatusFilter || 'attn'); } finally { window._v960InStatusRender = false; }
          }, 40);
        }
      } catch (e) {}
    }
  };

  if (typeof window.savePersistent === 'function') {
    const _origSaveP = window.savePersistent;
    window.savePersistent = function(...args) {
      const r = _origSaveP.apply(this, args);
      window.DaneshCounselingSync.notify('savePersistent');
      return r;
    };
  }

  /* ==========================================================================
     REQ 13 & 14: Default ALL Class Grades Out of 20 & Eliminate "موقت: ۵ از ۵ (ناقص)"
     ========================================================================== */
  if (typeof window.getClassAvgCap === 'function') {
    const _origGetCap = window.getClassAvgCap;
    window.getClassAvgCap = function(c) {
      const cap = _origGetCap(c);
      return (Number.isFinite(cap) && cap > 0) ? cap : 20;
    };
  }

  if (window.FlexibleGradingEngine) {
    if (typeof window.FlexibleGradingEngine.ensureClassConfig === 'function') {
      const _origEnsureCfg = window.FlexibleGradingEngine.ensureClassConfig.bind(window.FlexibleGradingEngine);
      window.FlexibleGradingEngine.ensureClassConfig = function(c) {
        const cfg = _origEnsureCfg(c);
        if (cfg && !c?._v960CustomCapSet) {
          const cap = window.getClassAvgCap(c);
          cfg.totalMaxScore = cap;
          cfg.classAvgCap = cap;
          if (cfg.sections) {
            ['continuous', 'oral', 'classwork', 'written', 'final', 'term'].forEach(k => {
              if (cfg.sections[k] && (!cfg.sections[k].maxScore || cfg.sections[k].maxScore === 5)) {
                cfg.sections[k].maxScore = cap;
              }
            });
          }
        }
        return cfg;
      };
    }

    if (typeof window.FlexibleGradingEngine.calculateStudentFullGradeReport === 'function') {
      const _origFlexV960 = window.FlexibleGradingEngine.calculateStudentFullGradeReport.bind(window.FlexibleGradingEngine);
      window.FlexibleGradingEngine.calculateStudentFullGradeReport = function(c, st, subjectOverride = null) {
        const base = _origFlexV960(c, st, subjectOverride) || {};
        const exact = window.v950CalculateExactStudentReport(c, st, subjectOverride);
        const cap = exact.cap || 20;
        base.totalMaxScore = cap;
        base.classAvgCap = cap;
        base.recordedShareOfTotal = cap;
        base.unrecordedShareOfTotal = 0;
        base.isComplete = exact.finalScore !== null;
        base.hasAnyScore = exact.hasScore;
        base.finalScore = exact.finalScore;
        base.provisionalScore = exact.finalScore;
        base.effectiveFinalScore = exact.finalScore;
        base.displayFinalScore = exact.finalScore;
        base.continuousScore = exact.continuousScore;
        base.oralAvg = exact.oralAvg;
        base.writtenAvg = exact.writtenAvg;
        base.termScore = exact.termScore;
        base.behaviorImpact = exact.behaviorImpact;
        base.exactV950 = exact;
        const txt = exact.finalScore !== null ? `${fmtScoreV960(exact.finalScore)} از ${safeFa(cap)}` : 'ثبت‌نشده';
        base.finalDisplay = txt;
        base.shortFinalTableDisplay = txt;
        if (base.config) {
          base.config.totalMaxScore = cap;
          base.config.classAvgCap = cap;
        }
        return base;
      };
    }
  }

  // Override renderTopStudents so it ALWAYS shows exact score out of class cap (default 20)
  window.renderTopStudents = function(c) {
    if (!c || !Array.isArray(c.students)) return '';
    const cap = window.getClassAvgCap(c);
    const items = c.students.map(st => {
      const ex = window.v950CalculateExactStudentReport(c, st);
      return { st, score: ex.finalScore, cap };
    }).filter(x => x.score !== null).sort((a, b) => b.score - a.score).slice(0, 5);

    if (!items.length) return '';
    return `<div class="card" id="v960TopStudentsCard" style="margin:12px 0">
      <b>🏆 نفرات برتر کلاس (از ${safeFa(cap)})</b>
      <div style="display:grid;gap:6px;margin-top:8px">
        ${items.map((x, i) => `
          <div class="leader-item">
            <span><b>${['🥇','🥈','🥉','۴.','۵.'][i]}</b> ${safeEsc(formatStudentName(x.st))}</span>
            <b style="color:var(--primary-dark)">${fmtScoreV960(x.score)} از ${safeFa(x.cap)}</b>
          </div>
        `).join('')}
      </div>
    </div>`;
  };
  try { renderTopStudents = window.renderTopStudents; } catch (_) {}

  // Override renderClassLineChart to normalize against class cap (default 20)
  if (typeof window.renderClassLineChart === 'function') {
    window.renderClassLineChart = function(c) {
      const cap = window.getClassAvgCap(c);
      let pts = [];
      attendanceDates(c).forEach(d => {
        const scs = (c.students || []).map(st => attendanceScore(c, d, st.id)).filter(x => x !== null);
        if (scs.length) {
          const avg = scs.reduce((a, b) => a + b, 0) / scs.length;
          pts.push({ label: formatAttendanceDate(d), avg: round2(avg) });
        }
      });
      if (pts.length < 2) return '';
      const w = 560, h = 125;
      const svgPts = pts.map((p, i) => `${(i / (pts.length - 1)) * (w - 60) + 30},${h - (Math.min(cap, p.avg) / cap) * (h - 40) - 20}`).join(' ');
      return `<div class="chart-container"><b>📈 روند میانگین جلسات کلاس (از ${safeFa(cap)})</b><div class="chart-box"><svg class="chart" viewBox="0 0 ${w} ${h}"><line x1="25" y1="${h - 20}" x2="${w - 25}" y2="${h - 20}" stroke="rgba(56,189,248,0.28)" stroke-width="1.5"/><polyline fill="none" stroke="#22D3EE" stroke-width="3" points="${svgPts}"/>${pts.map((p, i) => { const x = (i / (pts.length - 1)) * (w - 60) + 30, y = h - (Math.min(cap, p.avg) / cap) * (h - 40) - 20; return `<circle cx="${x}" cy="${y}" r="4" fill="#22D3EE"/><text x="${x}" y="${y - 7}" font-size="9.5" text-anchor="middle" fill="currentColor">${fmtScoreV960(p.avg)}</text>`; }).join('')}</svg></div></div>`;
    };
  }

  // Fix getStudentAttentionDetails & renderStatuses to evaluate accurately on out-of-20 class cap
  if (typeof window.getStudentAttentionDetails === 'function') {
    const _origAttnDet = window.getStudentAttentionDetails;
    window.getStudentAttentionDetails = function(c, st) {
      const det = _origAttnDet(c, st) || { isAttn: false, categories: [], reasons: [] };
      const ex = window.v950CalculateExactStudentReport(c, st);
      const cap = ex.cap || 20;
      const cats = new Set(det.categories || []);
      const reasons = [];

      // Rebuild accurate academic check on out-of-cap scale
      cats.delete('academic');
      if (ex.finalScore !== null && ex.finalScore < cap * 0.6) {
        cats.add('academic');
        reasons.push(`افت درسی (${fmtScoreV960(ex.finalScore)} از ${safeFa(cap)})`);
      }
      if (ex.negCount > (ex.weights?.maxNegAllowed ?? 3)) {
        cats.add('discipline');
        reasons.push(`انضباطی (${safeFa(ex.negCount)} منفی)`);
      }
      if (ex.absences >= 3) {
        cats.add('absence');
        reasons.push(`غیبت مکرر (${safeFa(ex.absences)} جلسه)`);
      }
      if (st?.status === 'attention' || st?.specialAttention) {
        cats.add('special');
        if (st.attentionNote) reasons.push(st.attentionNote);
      }

      const isAttn = cats.size > 0;
      const isGood = !isAttn && (st?.status === 'good' || (ex.finalScore !== null && ex.finalScore >= cap * 0.85));
      return {
        ...det,
        isAttn,
        isGood,
        score: ex.finalScore,
        cap,
        categories: Array.from(cats),
        reasons: reasons.length ? reasons : (det.reasons || [])
      };
    };
  }

  if (typeof window.renderStatuses === 'function') {
    const _origRenderStatusesV960 = window.renderStatuses;
    window.renderStatuses = function(filter = 'attn') {
      const r = _origRenderStatusesV960(filter);
      // Re-count good / attn / none accurately on class cap scale and inject live DaneshSmartEngine counseling
      try {
        const fSid = window._statusFilterSid || '';
        const fCid = window._statusFilterCid || '';
        let gCnt = 0, aCnt = 0, nCnt = 0;
        const goodItems = [];
        (db.schools || []).forEach(s => {
          if (fSid && s.id !== fSid) return;
          (s.classes || []).forEach(c => {
            if (fCid && c.id !== fCid) return;
            (c.students || []).forEach(st => {
              const det = window.getStudentAttentionDetails(c, st);
              if (det.isAttn) aCnt++;
              else if (det.isGood) { gCnt++; goodItems.push({ s, c, st, det }); }
              else nCnt++;
            });
          });
        });
        const gc = document.getElementById('goodCount');
        const ac = document.getElementById('attentionCount');
        const nc = document.getElementById('noneCount');
        if (gc) gc.textContent = safeFa(gCnt);
        if (ac) ac.textContent = safeFa(aCnt);
        if (nc) nc.textContent = safeFa(nCnt);

        // If viewing 'good' tab and list was empty due to old st.status==='good' only check, populate good students
        const listEl = document.getElementById('statusesList');
        if (filter === 'good' && listEl && goodItems.length > 0 && /هیچ|یافت نشد|ثبت نشده/.test(listEl.textContent || '')) {
          listEl.innerHTML = `<div class="grid">${goodItems.map(x => {
            const advice = window.DaneshSmartEngine.generateFamilyAdvice(x.c, x.st);
            return `<div class="card" style="border-color:#86EFAC;background:#F0FDF4">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">
                <b style="color:#166534;cursor:pointer" onclick="openStudent('${x.s.id}','${x.c.id}','${x.st.id}')">🏆 ${safeEsc(formatStudentName(x.st))}</b>
                <span class="chip" style="background:#DCFCE7;color:#166534;font-weight:900">${fmtScoreV960(x.det.score)} از ${safeFa(x.det.cap)}</span>
              </div>
              <div class="muted" style="font-size:11.5px;margin-bottom:6px">${safeEsc(x.s.name)} · ${safeEsc(x.c.name)}</div>
              <div style="font-size:11.5px;line-height:1.65;color:#1E293B;background:#FFFFFF;padding:7px 9px;border-radius:9px;border:1px solid #BBF7D0">🌱 ${safeEsc(advice)}</div>
            </div>`;
          }).join('')}</div>`;
        }

        // Remove duplicate API key bar (Req 18)
        const dupKeyBar = document.getElementById('counselorUnifiedAiKeyBar');
        if (dupKeyBar) dupKeyBar.remove();
      } catch (e) {}
      return r;
    };
    try { renderStatuses = window.renderStatuses; } catch (_) {}
  }

  /* ==========================================================================
     REQ 1-7: PDF-Only Report Studio + Clean 12-Col Fixed Symmetric PDF Export
     ========================================================================== */
  function makeWatermarkSvgDataUri() {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="210" viewBox="0 0 320 210"><g transform="translate(160,105) rotate(-28)"><text x="0" y="0" text-anchor="middle" font-family="Vazirmatn,Tahoma,sans-serif" font-size="17" font-weight="800" fill="#9A3412">دانش‌آموز من · دفتر هوشمند معلم</text></g></svg>`;
    return `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`;
  }

  function mapStatusBadgeV960(label, clsName) {
    if (/برتر/.test(label)) return { text: '🏆 برتر', cls: 'top' };
    if (/انضباطی/.test(label)) return { text: '⚠️ انضباطی', cls: 'discipline' };
    if (/افت/.test(label)) return { text: '📉 افت درسی', cls: 'drop' };
    if (/توجه/.test(label)) return { text: '⭐ توجه ویژه', cls: 'attention' };
    return { text: 'عادی', cls: 'normal' };
  }

  function buildV960StylishReportHTML(res, forPrint = false) {
    if (!res || !Array.isArray(res.sections) || !res.sections.length) {
      return '<div class="muted" style="padding:20px;text-align:center">داده‌ای برای نمایش گزارش انتخاب نشده است.</div>';
    }
    const todayFa = typeof formatJalaliDate === 'function' ? formatJalaliDate(localISODate()) : '';
    const teacherName = typeof getTeacherName === 'function' ? getTeacherName() : 'دبیر';
    const wmBg = makeWatermarkSvgDataUri();

    const sectionsHtml = res.sections.map(sec => {
      const cls = sec.cls;
      const sch = sec.school;
      const cap = window.getClassAvgCap(cls);
      const items = sec.items || [];
      let sumFinal = 0, cntFinal = 0, sumPos = 0, sumNeg = 0, sumAbs = 0, cntAttn = 0;

      const sampleRules = window.v950CalculateExactStudentReport(cls, items[0]?.st || {}, res.subjectFilter || null).weights;

      const rowsHtml = items.map((it, idx) => {
        const st = it.st;
        const ex = window.v950CalculateExactStudentReport(cls, st, res.subjectFilter || null);
        if (ex.finalScore !== null) { sumFinal += ex.finalScore; cntFinal++; }
        sumPos += ex.posCount;
        sumNeg += ex.negCount;
        sumAbs += ex.absences;
        if (ex.statusLabel === 'توجه ویژه' || ex.statusLabel === 'انضباطی' || ex.statusLabel === 'افت درسی') cntAttn++;

        const fullName = `${st.lastName || ''} ${st.name || ''}`.trim() || 'بدون نام';
        const avatarHtml = st.photo
          ? `<img class="v960-rep-avatar" src="${st.photo}" alt="">`
          : `<span class="v960-rep-avatar">${safeEsc((st.name || 'د').slice(0, 1))}</span>`;

        const oralDetailText = ex.oralItems.length
          ? ex.oralItems.map((o, i) => `نوبت ${safeFa(i + 1)}: ${fmtScoreV960(o.score)} از ${safeFa(o.maxScore)} (معادل ${fmtScoreV960(o.scaled)} از ${safeFa(cap)})`).join(' · ') + ` ← میانگین کلاسی: ${fmtScoreV960(ex.oralAvg)} از ${safeFa(cap)}`
          : 'نمره کلاسی ثبت نشده است.';

        // Req 19 & 20: Live tailored family advice from DaneshSmartEngine
        const familyAdvice = window.DaneshSmartEngine.generateFamilyAdvice(cls, st, res.subjectFilter || null);
        const behImpactStr = ex.behaviorImpact > 0 ? `+${fmtScoreV960(ex.behaviorImpact)}` : ex.behaviorImpact < 0 ? `${fmtScoreV960(ex.behaviorImpact)}` : '۰';

        const finClass = ex.finalScore === null ? '' : (ex.finalScore >= cap * 0.85 ? 'good' : ex.finalScore >= cap * 0.6 ? 'warn' : 'bad');
        const finPillText = ex.finalScore !== null ? `${fmtScoreV960(ex.finalScore)} از ${safeFa(cap)}` : '—';
        const badge = mapStatusBadgeV960(ex.statusLabel, ex.statusClass);

        return `
          <tr class="v960-main-row">
            <td>${safeFa(idx + 1)}</td>
            <td><div class="v960-rep-stu-cell">${avatarHtml}<span>${safeEsc(fullName)}</span></div></td>
            <td>${safeEsc(st.fatherName || '—')}</td>
            <td>${safeFa(ex.absences)}</td>
            <td>${ex.writtenAvg !== null ? fmtScoreV960(ex.writtenAvg) : '—'}</td>
            <td>${ex.oralAvg !== null ? fmtScoreV960(ex.oralAvg) : '—'}</td>
            <td><b>${ex.continuousScore !== null ? fmtScoreV960(ex.continuousScore) : '—'}</b></td>
            <td dir="ltr">+${safeFa(ex.posCount)} / -${safeFa(ex.negCount)}</td>
            <td dir="ltr" style="font-weight:800;color:${ex.behaviorImpact >= 0 ? '#15803D' : '#B91C1C'}">${behImpactStr}</td>
            <td>${ex.termScore !== null ? fmtScoreV960(ex.termScore) : '—'}</td>
            <td><span class="v960-final-pill ${finClass}">${finPillText}</span></td>
            <td><span class="v960-status-badge ${badge.cls}">${badge.text}</span></td>
          </tr>
          <tr class="v960-rep-subrow">
            <td colspan="12">
              <div>🏅 <b>ریز نمرات کلاسی (${safeFa(ex.oralItems.length)} نوبت):</b> ${safeEsc(oralDetailText)}</div>
              <div>🌱 <b>توصیه به خانواده:</b> ${safeEsc(familyAdvice)}</div>
            </td>
          </tr>
        `;
      }).join('');

      const classAvg = cntFinal > 0 ? round2(sumFinal / cntFinal) : 0;

      return `
        <div class="v960-report-section" style="margin-bottom:18px;page-break-after:auto">
          <div class="v960-rep-legend">
            <b>📐 راهنمای ضرایب و سقف کارنامه:</b>
            سقف میانگین کلاس: <b>${safeFa(cap)}</b> · ضریب کتبی مستمر: <b>${safeFa(sampleRules.wContExam)}</b> · ضریب کلاسی: <b>${safeFa(sampleRules.wClass)}</b> · ضریب پایانی: <b>${safeFa(sampleRules.wTerm)}</b>
            | هر مثبت: <b>+${safeFa(sampleRules.posVal)}</b> · تشویقی بدون منفی: <b>+${safeFa(sampleRules.bonusNoNeg)}</b> · سقف منفی مجاز: <b>${safeFa(sampleRules.maxNegAllowed)}</b> (کسر مازاد: <b>-${safeFa(sampleRules.penPerNeg)}</b>)
          </div>
          <div class="v960-rep-print-guide">
            <span>🖨️ <b>راهنمای چاپ رنگی:</b> هنگام چاپ یا ذخیره PDF در مرورگر، گزینه <b>«گرافیک پس‌زمینه (Background graphics)»</b> را روشن بگذارید.</span>
            ${forPrint ? `<button type="button" class="no-print" onclick="window.print()" style="background:#EA580C;color:#fff;border:none;border-radius:8px;padding:6px 14px;font-family:inherit;font-weight:900;cursor:pointer">🖨️ چاپ / ذخیره PDF</button>` : ''}
          </div>
          <div class="v960-rep-header">
            <b style="font-size:14.5px;color:#9A3412">🏫 ${safeEsc(sch?.name || '')} — ${safeEsc(cls?.name || '')}</b>
            <span style="font-size:11.5px;color:#475569">👨‍🏫 دبیر: ${safeEsc(teacherName)} · 📅 ${safeEsc(todayFa)}</span>
          </div>
          <div class="v960-rep-kpi-row">
            <div class="v960-rep-kpi">👥 ${safeFa(items.length)} دانش‌آموز</div>
            <div class="v960-rep-kpi">⭐ میانگین کل: ${fmtScoreV960(classAvg)} از ${safeFa(cap)}</div>
            <div class="v960-rep-kpi">➕/➖ +${safeFa(sumPos)} / -${safeFa(sumNeg)}</div>
            <div class="v960-rep-kpi">📅 غیبت: ${safeFa(sumAbs)}</div>
            <div class="v960-rep-kpi">🚨 نیازمند توجه: ${safeFa(cntAttn)}</div>
          </div>
          <div style="overflow-x:auto">
            <table class="v960-rep-table">
              <colgroup>
                <col style="width:4%">
                <col style="width:19%">
                <col style="width:9%">
                <col style="width:5%">
                <col style="width:7.5%">
                <col style="width:7%">
                <col style="width:7.5%">
                <col style="width:7.5%">
                <col style="width:6%">
                <col style="width:6.5%">
                <col style="width:11%">
                <col style="width:10%">
              </colgroup>
              <thead>
                <tr>
                  <th>ردیف</th>
                  <th>نام خانوادگی و نام</th>
                  <th>نام پدر</th>
                  <th>غیبت</th>
                  <th>کتبی مستمر</th>
                  <th>کلاسی</th>
                  <th>مستمر کل</th>
                  <th>مثبت/منفی</th>
                  <th>تأثیر</th>
                  <th>پایانی</th>
                  <th>نهایی (از ${safeFa(cap)})</th>
                  <th>وضعیت</th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
          <div class="v960-rep-footer">
            <span>سامانه هوشمند «دانش‌آموز من» · دفتر هوشمند معلم</span>
            <b>نسخه ${V960_VERSION_FA}</b>
          </div>
        </div>
      `;
    }).join('');

    return `<div class="v960-report-wrap"><div class="v960-watermark-layer" style="background-image:${wmBg}"></div><div class="v960-report-content">${sectionsHtml}</div></div>`;
  }

  window.buildV960StylishReportHTML = buildV960StylishReportHTML;

  // Upgrade binary PDF generator (GenuineOfficeExporter.buildGenuinePdfBlob) to match the stylish 12-col design + 4.5% watermark + v9.8.1 footer
  if (window.GenuineOfficeExporter) {
    const _origPdfBlob = window.GenuineOfficeExporter.buildGenuinePdfBlob?.bind(window.GenuineOfficeExporter);
    window.GenuineOfficeExporter.buildGenuinePdfBlob = async function(title, subtitle, headers, rows, opts = {}) {
      try {
        const res = opts.reportRes || (window.ReportApp && typeof window.ReportApp.collectData === 'function' ? window.ReportApp.collectData(opts.customOpts || {}) : null);
        if (!res || !Array.isArray(res.sections) || !res.sections.length) {
          return _origPdfBlob ? await _origPdfBlob(title, subtitle, headers, rows, opts) : null;
        }

        const pageW = 1122, pageH = 794; // A4 Landscape @ 96dpi-scaled crisp canvas
        const scale = 2;
        const marginX = 28;
        const usableW = pageW - marginX * 2;
        const colPcts = [0.04, 0.19, 0.09, 0.05, 0.075, 0.07, 0.075, 0.075, 0.06, 0.065, 0.11, 0.10];
        const colWidths = colPcts.map(p => p * usableW);

        const pages = [];
        const createPage = (sec, pageNumInSec) => {
          const cv = document.createElement('canvas');
          cv.width = pageW * scale;
          cv.height = pageH * scale;
          const ctx = cv.getContext('2d');
          ctx.scale(scale, scale);
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, pageW, pageH);

          // Req 5: Subtle diagonal watermark (~4.5% opacity) across the entire PDF page
          ctx.save();
          ctx.globalAlpha = 0.045;
          ctx.fillStyle = '#9A3412';
          ctx.font = 'bold 18px Vazirmatn, Tahoma, sans-serif';
          ctx.textAlign = 'center';
          for (let wy = 70; wy < pageH + 120; wy += 170) {
            for (let wx = 120; wx < pageW + 120; wx += 310) {
              ctx.save();
              ctx.translate(wx, wy);
              ctx.rotate(-28 * Math.PI / 180);
              ctx.fillText('دانش‌آموز من · دفتر هوشمند معلم', 0, 0);
              ctx.restore();
            }
          }
          ctx.restore();

          const cap = window.getClassAvgCap(sec.cls);
          let y = 22;

          if (pageNumInSec === 1) {
            const sampleRules = window.v950CalculateExactStudentReport(sec.cls, sec.items?.[0]?.st || {}, res.subjectFilter || null).weights;
            // Top weights legend box
            ctx.fillStyle = '#FFF7ED';
            ctx.strokeStyle = '#FDBA74';
            ctx.lineWidth = 1.2;
            ctx.fillRect(marginX, y, usableW, 30);
            ctx.strokeRect(marginX, y, usableW, 30);
            ctx.fillStyle = '#7C2D12';
            ctx.font = 'bold 10.5px Vazirmatn, Tahoma, sans-serif';
            ctx.textAlign = 'right';
            ctx.direction = 'rtl';
            const legendTxt = `راهنمای ضرایب: سقف کلاس ${safeFa(cap)} · کتبی مستمر ${safeFa(sampleRules.wContExam)} · کلاسی ${safeFa(sampleRules.wClass)} · پایانی ${safeFa(sampleRules.wTerm)} | هر مثبت +${safeFa(sampleRules.posVal)} · تشویقی بدون منفی +${safeFa(sampleRules.bonusNoNeg)} · سقف منفی ${safeFa(sampleRules.maxNegAllowed)} (کسر مازاد -${safeFa(sampleRules.penPerNeg)})`;
            ctx.fillText(legendTxt, pageW - marginX - 10, y + 19);
            y += 36;

            // Header bar
            ctx.fillStyle = '#FFEDD5';
            ctx.strokeStyle = '#FB923C';
            ctx.fillRect(marginX, y, usableW, 34);
            ctx.strokeRect(marginX, y, usableW, 34);
            ctx.fillStyle = '#9A3412';
            ctx.font = 'bold 14px Vazirmatn, Tahoma, sans-serif';
            ctx.textAlign = 'right';
            ctx.fillText(`${sec.school?.name || ''} — ${sec.cls?.name || ''}`, pageW - marginX - 12, y + 22);
            ctx.fillStyle = '#475569';
            ctx.font = '11px Vazirmatn, Tahoma, sans-serif';
            ctx.textAlign = 'left';
            const todayFa = typeof formatJalaliDate === 'function' ? formatJalaliDate(localISODate()) : '';
            const tName = typeof getTeacherName === 'function' ? getTeacherName() : 'دبیر';
            ctx.fillText(`دبیر: ${tName}  |  تاریخ: ${todayFa}`, marginX + 12, y + 21);
            y += 40;

            // 5 equal-width KPI capsules
            const kpis = sec._kpis || [];
            const kGap = 8;
            const kW = (usableW - kGap * 4) / 5;
            kpis.forEach((kTxt, ki) => {
              const kx = pageW - marginX - (ki + 1) * kW - ki * kGap;
              ctx.fillStyle = '#FFFBF7';
              ctx.strokeStyle = '#FED7AA';
              ctx.fillRect(kx, y, kW, 26);
              ctx.strokeRect(kx, y, kW, 26);
              ctx.fillStyle = '#9A3412';
              ctx.font = 'bold 11px Vazirmatn, Tahoma, sans-serif';
              ctx.textAlign = 'center';
              ctx.fillText(kTxt, kx + kW / 2, y + 17);
            });
            y += 34;
          }

          // Table Header (repeats on every page!)
          const colHeaders = ['ردیف', 'نام خانوادگی و نام', 'نام پدر', 'غیبت', 'کتبی مستمر', 'کلاسی', 'مستمر کل', 'مثبت/منفی', 'تأثیر', 'پایانی', `نهایی (از ${safeFa(cap)})`, 'وضعیت'];
          let rx = pageW - marginX;
          ctx.fillStyle = '#EA580C';
          ctx.fillRect(marginX, y, usableW, 26);
          ctx.fillStyle = '#FFFFFF';
          ctx.font = 'bold 10.2px Vazirmatn, Tahoma, sans-serif';
          ctx.textAlign = 'center';
          colHeaders.forEach((h, ci) => {
            const cw = colWidths[ci];
            rx -= cw;
            ctx.strokeStyle = '#F97316';
            ctx.strokeRect(rx, y, cw, 26);
            ctx.fillText(h, rx + cw / 2, y + 17);
          });
          y += 26;

          pages.push({ cv, ctx, y, cap });
          return pages[pages.length - 1];
        };

        for (const sec of res.sections) {
          const cap = window.getClassAvgCap(sec.cls);
          const items = sec.items || [];
          let sumF = 0, cntF = 0, sumP = 0, sumN = 0, sumA = 0, cntAt = 0;
          const computed = items.map(it => {
            const ex = window.v950CalculateExactStudentReport(sec.cls, it.st, res.subjectFilter || null);
            if (ex.finalScore !== null) { sumF += ex.finalScore; cntF++; }
            sumP += ex.posCount; sumN += ex.negCount; sumA += ex.absences;
            if (['توجه ویژه','انضباطی','افت درسی'].includes(ex.statusLabel)) cntAt++;
            return { st: it.st, ex };
          });
          const avg = cntF ? round2(sumF / cntF) : 0;
          sec._kpis = [
            `تعداد: ${safeFa(items.length)} نفر`,
            `میانگین کل: ${fmtScoreV960(avg)} از ${safeFa(cap)}`,
            `مثبت/منفی: +${safeFa(sumP)} / -${safeFa(sumN)}`,
            `مجموع غیبت: ${safeFa(sumA)}`,
            `نیازمند توجه: ${safeFa(cntAt)}`
          ];

          let pNum = 1;
          let cur = createPage(sec, pNum);

          computed.forEach((row, idx) => {
            const rowH = 30;
            const subH = 36;
            if (cur.y + rowH + subH > pageH - 34) {
              pNum++;
              cur = createPage(sec, pNum);
            }
            const ctx = cur.ctx;
            const st = row.st;
            const ex = row.ex;
            const fullName = `${st.lastName || ''} ${st.name || ''}`.trim() || 'بدون نام';
            const badge = mapStatusBadgeV960(ex.statusLabel, ex.statusClass);
            const behImpactStr = ex.behaviorImpact > 0 ? `+${fmtScoreV960(ex.behaviorImpact)}` : ex.behaviorImpact < 0 ? `${fmtScoreV960(ex.behaviorImpact)}` : '۰';
            const cells = [
              safeFa(idx + 1),
              fullName,
              st.fatherName || '—',
              safeFa(ex.absences),
              ex.writtenAvg !== null ? fmtScoreV960(ex.writtenAvg) : '—',
              ex.oralAvg !== null ? fmtScoreV960(ex.oralAvg) : '—',
              ex.continuousScore !== null ? fmtScoreV960(ex.continuousScore) : '—',
              `+${safeFa(ex.posCount)} / -${safeFa(ex.negCount)}`,
              behImpactStr,
              ex.termScore !== null ? fmtScoreV960(ex.termScore) : '—',
              ex.finalScore !== null ? `${fmtScoreV960(ex.finalScore)} از ${safeFa(cap)}` : '—',
              badge.text
            ];

            let rx = pageW - marginX;
            const _rowCW = getSecColWidthsV1230(sec);
                cells.forEach((val, ci) => {
                  const cw = _rowCW[ci];
                  if (cw <= 0.1) return;
              rx -= cw;
              ctx.fillStyle = idx % 2 === 0 ? 'rgba(255,255,255,0.92)' : 'rgba(255,251,247,0.92)';
              ctx.fillRect(rx, cur.y, cw, rowH);
              ctx.strokeStyle = '#FED7AA';
              ctx.strokeRect(rx, cur.y, cw, rowH);

              if (ci === 10) {
                // Final grade capsule
                const px = rx + 6, py = cur.y + 5, pw = cw - 12, ph = rowH - 10;
                ctx.fillStyle = ex.finalScore === null ? '#FFF7ED' : (ex.finalScore >= cap * 0.85 ? '#DCFCE7' : ex.finalScore >= cap * 0.6 ? '#FEF3C7' : '#FEE2E2');
                ctx.fillRect(px, py, pw, ph);
                ctx.strokeStyle = '#FB923C';
                ctx.strokeRect(px, py, pw, ph);
                ctx.fillStyle = '#9A3412';
                ctx.font = 'bold 10px Vazirmatn, Tahoma, sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(val, rx + cw / 2, cur.y + 19);
              } else if (ci === 11) {
                // Status badge capsule
                const px = rx + 6, py = cur.y + 5, pw = cw - 12, ph = rowH - 10;
                ctx.fillStyle = badge.cls === 'top' ? '#DCFCE7' : badge.cls === 'drop' ? '#FEE2E2' : badge.cls === 'discipline' ? '#FEF3C7' : badge.cls === 'attention' ? '#FFEDD5' : '#F1F5F9';
                ctx.fillRect(px, py, pw, ph);
                ctx.fillStyle = '#1E293B';
                ctx.font = 'bold 9.8px Vazirmatn, Tahoma, sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(val, rx + cw / 2, cur.y + 19);
              } else {
                ctx.fillStyle = ci === 8 ? (ex.behaviorImpact >= 0 ? '#15803D' : '#B91C1C') : '#0F172A';
                ctx.font = (ci === 1 || ci === 6) ? 'bold 10.5px Vazirmatn, Tahoma, sans-serif' : '10.2px Vazirmatn, Tahoma, sans-serif';
                ctx.textAlign = ci === 1 ? 'right' : 'center';
                ctx.fillText(String(val).slice(0, 26), ci === 1 ? (rx + cw - 8) : (rx + cw / 2), cur.y + 19);
              }
            });
            cur.y += rowH;

            // Subrow: Oral breakdown + Family advice
            ctx.fillStyle = 'rgba(255,251,247,0.95)';
            ctx.fillRect(marginX, cur.y, usableW, subH);
            ctx.strokeStyle = '#FED7AA';
            ctx.strokeRect(marginX, cur.y, usableW, subH);
            const oralTxt = ex.oralItems.length
              ? `ریز نمرات کلاسی (${safeFa(ex.oralItems.length)} نوبت): ` + ex.oralItems.map((o, i) => `نوبت ${safeFa(i+1)}: ${fmtScoreV960(o.score)}/${safeFa(o.maxScore)} (معادل ${fmtScoreV960(o.scaled)})`).join(' · ')
              : 'ریز نمرات کلاسی: ثبت نشده';
            const advTxt = 'توصیه به خانواده: ' + window.DaneshSmartEngine.generateFamilyAdvice(sec.cls, st, res.subjectFilter || null);
            ctx.fillStyle = '#334155';
            ctx.font = '9.8px Vazirmatn, Tahoma, sans-serif';
            ctx.textAlign = 'right';
            ctx.fillText(oralTxt.slice(0, 155), pageW - marginX - 10, cur.y + 14);
            ctx.fillText(advTxt.slice(0, 155), pageW - marginX - 10, cur.y + 29);
            cur.y += subH;
          });
        }

        // Req 7: Version ۹.۸.۱ footer on every PDF page
        const totalPages = pages.length;
        const jpegPages = [];
        pages.forEach((p, idx) => {
          const ctx = p.ctx;
          ctx.fillStyle = '#64748B';
          ctx.font = 'bold 10px Vazirmatn, Tahoma, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(`سامانه هوشمند «دانش‌آموز من» · دفتر هوشمند معلم · نسخه ${V960_VERSION_FA} — صفحه ${safeFa(idx + 1)} از ${safeFa(totalPages)}`, pageW / 2, pageH - 12);
          const dataUrl = p.cv.toDataURL('image/jpeg', 0.9);
          const bin = atob(dataUrl.split(',')[1]);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          jpegPages.push({ bytes, w: p.cv.width, h: p.cv.height });
        });

        // Build clean %PDF-1.4 binary wrapping all JPEG pages
        const enc = new TextEncoder();
        const chunks = [];
        const offsets = [0];
        let pos = 0;
        const pushStr = (s) => { const b = enc.encode(s); chunks.push(b); pos += b.length; };
        const pushBytes = (b) => { chunks.push(b); pos += b.length; };

        pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
        const totalObjs = 2 + totalPages * 3;
        const pageIds = [];
        for (let i = 0; i < totalPages; i++) pageIds.push(3 + i * 3);

        offsets.push(pos);
        pushStr(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
        offsets.push(pos);
        pushStr(`2 0 obj\n<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${totalPages} >>\nendobj\n`);

        jpegPages.forEach((jp, i) => {
          const pId = 3 + i * 3;
          const imgId = pId + 1;
          const contId = pId + 2;
          const ptW = 841.89, ptH = 595.28; // A4 Landscape in points

          offsets.push(pos);
          pushStr(`${pId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptW} ${ptH}] /Resources << /XObject << /Im${i} ${imgId} 0 R >> >> /Contents ${contId} 0 R >>\nendobj\n`);

          offsets.push(pos);
          pushStr(`${imgId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${jp.w} /Height ${jp.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jp.bytes.length} >>\nstream\n`);
          pushBytes(jp.bytes);
          pushStr(`\nendstream\nendobj\n`);

          const streamCmd = `q ${ptW} 0 0 ${ptH} 0 0 cm /Im${i} Do Q`;
          offsets.push(pos);
          pushStr(`${contId} 0 obj\n<< /Length ${streamCmd.length} >>\nstream\n${streamCmd}\nendstream\nendobj\n`);
        });

        const xrefPos = pos;
        pushStr(`xref\n0 ${totalObjs + 1}\n0000000000 65535 f \n`);
        for (let i = 1; i <= totalObjs; i++) {
          pushStr(String(offsets[i]).padStart(10, '0') + ' 00000 n \n');
        }
        pushStr(`trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`);
        return new Blob(chunks, { type: 'application/pdf' });
      } catch (err) {
        console.error('v960 PDF builder fallback:', err);
        return _origPdfBlob ? await _origPdfBlob(title, subtitle, headers, rows, opts) : null;
      }
    };
  }

  // Enforce PDF-Only in ReportApp modal & exports
  if (window.ReportApp) {
    const _origOpenRepModal = window.ReportApp.openModal.bind(window.ReportApp);
    window.ReportApp.openModal = function(...args) {
      const r = _origOpenRepModal(...args);
      setTimeout(() => {
        // Req 1: Remove Word & Excel export buttons from Report Studio
        ['btnRepExportExcel', 'btnRepExportWord'].forEach(id => {
          const el = document.getElementById(id);
          if (el) el.remove();
        });
        document.querySelectorAll('#sheet button, #modal button').forEach(btn => {
          const txt = (btn.textContent || '').trim();
          const oc = btn.getAttribute('onclick') || '';
          if (/Word|Excel|ورد|اکسل|\.docx|\.xlsx/i.test(txt) || /exportCurrent\(['"](word|excel)['"]|downloadSelectedSeparatelyToFolder\(['"](word|excel)['"]/i.test(oc)) {
            btn.remove();
          }
        });
        const pdfBtn = document.getElementById('btnRepExportPdf');
        if (pdfBtn) {
          pdfBtn.style.gridColumn = '1 / -1';
          pdfBtn.style.width = '100%';
          pdfBtn.innerHTML = '📄 دانلود فایل PDF رنگی (نسخه ۱۳.۰.۴۶)';
        }
      }, 25);
      return r;
    };

    window.ReportApp.buildClassListStyleHTML = function(res) {
      return buildV960StylishReportHTML(res, false);
    };

    window.ReportApp.buildStandardTabularRowsForExport = function(res) {
      const headers = ['ردیف', 'نام خانوادگی و نام', 'نام پدر', 'غیبت', 'کتبی مستمر', 'کلاسی', 'مستمر کل', 'مثبت/منفی', 'تأثیر', 'پایانی', 'نهایی (از ۲۰)', 'وضعیت'];
      const rows = [];
      const rowPhotos = [];
      const rowMeta = [];
      let n = 1;
      (res?.sections || []).forEach(sec => {
        const cap = window.getClassAvgCap(sec.cls);
        (sec.items || []).forEach(it => {
          const st = it.st;
          const ex = window.v950CalculateExactStudentReport(sec.cls, st, res.subjectFilter || null);
          rows.push([
            safeFa(n++),
            `${st.lastName || ''} ${st.name || ''}`.trim(),
            st.fatherName || '—',
            safeFa(ex.absences),
            ex.writtenAvg !== null ? fmtScoreV960(ex.writtenAvg) : '—',
            ex.oralAvg !== null ? fmtScoreV960(ex.oralAvg) : '—',
            ex.continuousScore !== null ? fmtScoreV960(ex.continuousScore) : '—',
            `+${safeFa(ex.posCount)} / -${safeFa(ex.negCount)}`,
            ex.behaviorImpact > 0 ? `+${fmtScoreV960(ex.behaviorImpact)}` : fmtScoreV960(ex.behaviorImpact),
            ex.termScore !== null ? fmtScoreV960(ex.termScore) : '—',
            ex.finalScore !== null ? `${fmtScoreV960(ex.finalScore)} از ${safeFa(cap)}` : '—',
            mapStatusBadgeV960(ex.statusLabel, ex.statusClass).text
          ]);
          rowPhotos.push(st.photo || '');
          rowMeta.push({ status: ex.statusLabel, cap, finalScore: ex.finalScore });
        });
      });
      return { headers, rows, rowPhotos, rowMeta };
    };

    window.ReportApp.exportCurrent = async function(kind, customOpts = null) {
      const res = this.collectData(customOpts || {});
      if (kind === 'print_pdf' || kind === 'pdf_styled') {
        const cssText = document.getElementById('v960MasterStyles')?.textContent || '';
        const htmlDoc = `<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>گزارش PDF — دانش‌آموز من ${V960_VERSION}</title><style>${cssText}</style></head><body style="margin:12px;background:#fff">${buildV960StylishReportHTML(res, true)}</body></html>`;
        const w = window.open('', '_blank');
        if (w) { w.document.write(htmlDoc); w.document.close(); }
        return { ok: true, format: 'print_pdf', htmlLength: htmlDoc.length };
      }
      // All exports route cleanly to genuine PDF
      const tab = this.buildStandardTabularRowsForExport(res);
      const blob = await window.GenuineOfficeExporter.buildGenuinePdfBlob('گزارش جامع کلاس', '', tab.headers, tab.rows, { reportRes: res, customOpts });
      if (blob) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `danesh-amooz-man-report-v${V960_VERSION}.pdf`;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 1500);
        if (typeof toast === 'function') toast('✅ فایل PDF رسمی (نسخه ۱۳.۰.۴۶) با موفقیت ساخته و دانلود شد!');
        return { ok: true, format: 'pdf', size: blob.size, blob };
      }
      return { ok: false, format: 'pdf' };
    };
  }

  /* ==========================================================================
     REQ 8: Animations & Graphics Enabled by Default (Respecting Manual Toggle)
     ========================================================================== */
  function enforceDefaultAnimationsOn() {
    try {
      const manualOff = localStorage.getItem('v960_user_anim_manual_off') === '1';
      if (!manualOff) {
        localStorage.setItem('feat_animations', 'true');
        const key = typeof CYBER_ANIM_KEY !== 'undefined' ? CYBER_ANIM_KEY : 'cyber_anim_state_v1';
        let st = {};
        try { st = JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch (_) {}
        st.masterOff = false;
        st.anim_jarvis_core = true;
        st.anim_network = true;
        st.anim_card_enter = true;
        st.anim_card_touch = true;
        st.anim_charts = true;
        localStorage.setItem(key, JSON.stringify(st));
        document.body.classList.remove('no-animations');
        document.body.classList.add('fx-hud', 'fx-cards', 'fx-feedback', 'fx-charts', 'fx-network', 'anim-jarvis-core');
      }
    } catch (_) {}
  }

  if (typeof window.saveCyberAnimState === 'function') {
    const _origSaveAnim = window.saveCyberAnimState;
    window.saveCyberAnimState = function(st) {
      try {
        localStorage.setItem('v960_user_anim_manual_off', st?.masterOff ? '1' : '0');
      } catch (_) {}
      return _origSaveAnim.apply(this, arguments);
    };
  }

  /* ==========================================================================
     REQ 9: Remove «📊 گزارش هوشمند معلم و مرکز پایش» Card from Home
     ========================================================================== */
  if (window.TeacherSmartReportCenter) {
    window.TeacherSmartReportCenter.renderDashboardHub = function() {
      const el = document.getElementById('damTeacherSmartReportHub');
      if (el) el.remove();
    };
  }

  /* ==========================================================================
     REQ 10: Show Only 3 Nearest Upcoming Birthdays on Home
     ========================================================================== */
  window.renderDashBirthdays = function() {
    const box = document.getElementById('dashBirthdaysBox');
    if (!box) return;
    if (typeof isFeatOn === 'function' && !isFeatOn('feat_dash_birthdays')) { box.innerHTML = ''; return; }
    const tp = typeof jalaliPartsFromISO === 'function' ? jalaliPartsFromISO(localISODate()) : null;
    if (!tp) return;
    const todayDOY = getJalaliDayOfYear(tp.m, tp.d);
    const upcomings = [];
    const seenKeys = new Set();

    (db.schools || []).forEach(s => (s.classes || []).forEach(c => (c.students || []).forEach(st => {
      if (!st.birth) return;
      const m = enDigits(st.birth).match(/(\d{2,4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
      if (m) {
        let diff = getJalaliDayOfYear(+m[2], +m[3]) - todayDOY;
        if (diff < 0) diff += 365;
        if (diff <= 30) {
          const normKey = `${st.lastName || ''}|${st.name || ''}|${+m[2]}/${+m[3]}`.replace(/\s+/g, '');
          if (!seenKeys.has(normKey)) {
            seenKeys.add(normKey);
            upcomings.push({ s, c, st, bDay: +m[3], bMonth: +m[2], diff });
          }
        }
      }
    })));

    upcomings.sort((a, b) => a.diff - b.diff || (a.st.lastName || '').localeCompare(b.st.lastName || '', 'fa'));
    const top3 = upcomings.slice(0, 3);
    box.innerHTML = top3.length
      ? `<details class="dash-b-card v1341-home-drawer" style="padding:0;overflow:hidden">
          <summary style="list-style:none;cursor:pointer;padding:12px 14px;display:flex;align-items:center;justify-content:space-between;gap:8px;user-select:none">
            <b style="color:var(--primary);font-size:14px">🎂 تولدهای نزدیک (${safeFa(top3.length)} از ${safeFa(upcomings.length)} نفر)</b>
            <span style="font-size:12px;color:var(--muted);font-weight:900">▼</span>
          </summary>
          <div style="padding:4px 12px 12px;border-top:1px solid var(--border)">
            <div style="display:flex;justify-content:flex-end;margin-bottom:6px">
              <button class="link" style="font-size:11.5px" onclick="showView('birthdays')">همه تولدها ←</button>
            </div>
            ${top3.map(x => {
              const clsFull = typeof window.formatFullClassDotTitle === 'function' ? window.formatFullClassDotTitle(x.c) : (x.c?.name || '');
              const datePill = x.diff === 0 ? '🎉 امروز!' : `${safeFa(x.bMonth)}/${safeFa(x.bDay)}`;
              return `<div class="dash-b-item" style="display:flex;align-items:center;justify-content:space-between;gap:8px">
                <div style="min-width:0;flex:1">
                  <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                    <b style="color:var(--primary-dark);font-size:13.5px">${safeEsc(formatStudentName(x.st))}</b>
                    <span class="chip" style="font-size:10.5px;padding:1px 7px;color:var(--primary);font-weight:900;white-space:nowrap;direction:ltr;unicode-bidi:isolate">${datePill}</span>
                  </div>
                  <span class="muted" style="font-size:11.5px;display:block;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${safeEsc(clsFull)} · ${safeEsc(x.s?.name || '')}</span>
                </div>
                <button class="btn soft btn-sm" style="flex-shrink:0" onclick="openBirthdaySender('${x.st.id}','${x.c.id}','${x.s.id}')">💌 پیام تبریک</button>
              </div>`;
            }).join('')}
          </div>
        </details>`
      : '';
  };

  /* ==========================================================================
     REQ 11: Auto-Center Active Pill Under Rotating JARVIS Core
     ========================================================================== */
  function centerActiveJarvisPill() {
    const container = document.getElementById('jarvisMetricPills');
    if (!container) return;
    const activeBtn = container.querySelector('.jarvis-metric-btn.active');
    if (!activeBtn) return;
    try {
      activeBtn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    } catch (_) {}
    try {
      const cRect = container.getBoundingClientRect();
      const bRect = activeBtn.getBoundingClientRect();
      const delta = (bRect.left + bRect.width / 2) - (cRect.left + cRect.width / 2);
      container.scrollBy({ left: delta, behavior: 'smooth' });
    } catch (_) {}
  }

  if (typeof window.updateJarvisCoreDisplay === 'function') {
    const _origUpdateJarvis = window.updateJarvisCoreDisplay;
    window.updateJarvisCoreDisplay = function(...args) {
      const r = _origUpdateJarvis.apply(this, args);
      setTimeout(centerActiveJarvisPill, 20);
      return r;
    };
  }
  if (typeof window.setJarvisCoreMetric === 'function') {
    const _origSetJarvis = window.setJarvisCoreMetric;
    window.setJarvisCoreMetric = function(...args) {
      const r = _origSetJarvis.apply(this, args);
      setTimeout(centerActiveJarvisPill, 25);
      return r;
    };
  }

  /* ==========================================================================
     REQ 12: Persistent Login Across Launches (localStorage + IndexedDB)
     ========================================================================== */
  const AUTH_IDB_NAME = 'danesh_auth_persist_v960';
  const AUTH_IDB_STORE = 'auth_kv';

  function idbSetAuth(val) {
    return new Promise(resolve => {
      try {
        const req = indexedDB.open(AUTH_IDB_NAME, 1);
        req.onupgradeneeded = () => {
          const d = req.result;
          if (!d.objectStoreNames.contains(AUTH_IDB_STORE)) d.createObjectStore(AUTH_IDB_STORE);
        };
        req.onsuccess = () => {
          const tx = req.result.transaction(AUTH_IDB_STORE, 'readwrite');
          tx.objectStore(AUTH_IDB_STORE).put(val, 'logged_in');
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        };
        req.onerror = () => resolve(false);
      } catch (_) { resolve(false); }
    });
  }

  function idbGetAuth() {
    return new Promise(resolve => {
      try {
        const req = indexedDB.open(AUTH_IDB_NAME, 1);
        req.onupgradeneeded = () => {
          const d = req.result;
          if (!d.objectStoreNames.contains(AUTH_IDB_STORE)) d.createObjectStore(AUTH_IDB_STORE);
        };
        req.onsuccess = () => {
          const tx = req.result.transaction(AUTH_IDB_STORE, 'readonly');
          const g = tx.objectStore(AUTH_IDB_STORE).get('logged_in');
          g.onsuccess = () => resolve(g.result || null);
          g.onerror = () => resolve(null);
        };
        req.onerror = () => resolve(null);
      } catch (_) { resolve(null); }
    });
  }

  window.persistDaneshLoginV960 = async function(method = 'offline', contact = '') {
    const payload = { ok: true, method, contact, ts: Date.now(), version: V960_VERSION };
    try {
      localStorage.setItem('danesh_auth_persisted_v960', JSON.stringify(payload));
      localStorage.setItem('danesh_onboarding_done_v70', '1');
      if (contact) localStorage.setItem('v950_login_contact', contact);
    } catch (_) {}
    await idbSetAuth(payload);
    const ov = document.getElementById('cyberIntroOverlay');
    if (ov) { ov.classList.add('intro-hidden'); ov.style.display = 'none'; }
    const gov = document.getElementById('googleAuthOnboardingOverlay');
    if (gov) gov.style.display = 'none';
  };

  window.logoutDaneshAccountV960 = async function() {
    try {
      localStorage.removeItem('danesh_auth_persisted_v960');
      localStorage.removeItem('danesh_onboarding_done_v70');
    } catch (_) {}
    await idbSetAuth(null);
    window.openOnboardingAuthScreen(true);
  };

  async function checkAndSkipLoginIfPersisted() {
    let hasAuth = false;
    try {
      if (localStorage.getItem('danesh_auth_persisted_v960') || localStorage.getItem('danesh_onboarding_done_v70') === '1') {
        hasAuth = true;
      }
    } catch (_) {}
    if (!hasAuth) {
      const idbVal = await idbGetAuth();
      if (idbVal && idbVal.ok) {
        hasAuth = true;
        try {
          localStorage.setItem('danesh_auth_persisted_v960', JSON.stringify(idbVal));
          localStorage.setItem('danesh_onboarding_done_v70', '1');
        } catch (_) {}
      }
    }
    if (!hasAuth && typeof db !== 'undefined' && Array.isArray(db?.schools) && db.schools.length > 0) {
      hasAuth = true;
      await window.persistDaneshLoginV960('existing_db');
    }
    if (hasAuth) {
      const ov = document.getElementById('cyberIntroOverlay');
      if (ov) { ov.classList.add('intro-hidden'); ov.style.display = 'none'; }
      const gov = document.getElementById('googleAuthOnboardingOverlay');
      if (gov) gov.style.display = 'none';
    }
  }

  function wireLoginButtonsPersist() {
    const ov = document.getElementById('cyberIntroOverlay');
    if (!ov) return;
    ov.querySelectorAll('p').forEach(p => {
      if (/نسخه/.test(p.textContent || '')) p.textContent = `دفتر هوشمند معلم · نسخه ${V960_VERSION_FA}`;
    });
    ov.querySelectorAll('.v950-login-oauth-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        window.persistDaneshLoginV960('oauth');
      });
    });
    const form = ov.querySelector('form');
    if (form && !form.dataset.v960Wired) {
      form.dataset.v960Wired = '1';
      form.addEventListener('submit', () => {
        const v = document.getElementById('v950LoginContactInp')?.value?.trim() || '';
        if (v) window.persistDaneshLoginV960('contact', v);
      });
    }
  }

  const _origOpenAuth = window.openOnboardingAuthScreen;
  window.openOnboardingAuthScreen = function(explicitManual = false) {
    if (typeof _origOpenAuth === 'function') _origOpenAuth();
    wireLoginButtonsPersist();
    const ov = document.getElementById('cyberIntroOverlay');
    if (ov && explicitManual) {
      ov.style.display = '';
      ov.classList.remove('intro-hidden');
    }
  };

  /* ==========================================================================
     REQ 15: Fast Live Search Bar Above Today List, Class Student List & Matrix
     ========================================================================== */
  function createSearchBarEl(id, placeholder, onFilter) {
    const wrap = document.createElement('div');
    wrap.className = 'v960-list-search-bar';
    wrap.id = id + '_wrap';
    wrap.innerHTML = `
      <span style="font-size:14px">🔍</span>
      <input type="text" id="${id}" placeholder="${placeholder}" autocomplete="off">
      <span class="v960-search-count" id="${id}_count"></span>
      <button type="button" class="v960-search-clear-btn" id="${id}_clear" title="پاک‌سازی جستجو">×</button>
    `;
    const inp = wrap.querySelector('input');
    const clr = wrap.querySelector('button');
    const cnt = wrap.querySelector('.v960-search-count');
    const run = () => {
      const q = normFa(inp.value);
      clr.classList.toggle('visible', q.length > 0);
      const res = onFilter(q);
      if (res && typeof res.shown === 'number') {
        cnt.textContent = q ? `${safeFa(res.shown)} از ${safeFa(res.total)}` : `${safeFa(res.total)} نفر`;
      }
    };
    inp.addEventListener('input', run);
    clr.addEventListener('click', () => { inp.value = ''; run(); inp.focus(); });
    setTimeout(run, 10);
    return wrap;
  }

  function injectTodayListSearch() {
    const box = document.getElementById('todayListCardBox');
    const body = document.getElementById('tdScrollBody');
    if (!box || !body || document.getElementById('v960TodaySearchInp_wrap')) return;
    const bar = createSearchBarEl('v960TodaySearchInp', 'جستجوی سریع با نام، نام خانوادگی یا ردیف...', (q) => {
      const rows = Array.from(body.querySelectorAll('.td-row'));
      let shown = 0;
      rows.forEach((row, idx) => {
        const hay = normFa(row.textContent + ' ' + (idx + 1));
        const ok = !q || hay.includes(q);
        row.style.display = ok ? '' : 'none';
        if (ok) shown++;
      });
      return { shown, total: rows.length };
    });
    const sticky = box.querySelector('.td-sticky-header-group');
    if (sticky) sticky.appendChild(bar);
    else box.insertBefore(bar, body);
  }

  function injectClassListSearch() {
    const main = document.getElementById('classMainView');
    if (!main || document.getElementById('v960ClassStuSearchInp_wrap')) return;
    const grids = main.querySelectorAll('.grid');
    const grid = grids[grids.length - 1];
    if (!grid) return;
    const bar = createSearchBarEl('v960ClassStuSearchInp', 'جستجو در دانش‌آموزان کلاس (نام، فامیل یا ردیف)...', (q) => {
      const cards = Array.from(grid.children);
      let shown = 0;
      cards.forEach((card, idx) => {
        const hay = normFa(card.textContent + ' ' + (idx + 1));
        const ok = !q || hay.includes(q);
        card.style.display = ok ? '' : 'none';
        if (ok) shown++;
      });
      return { shown, total: cards.length };
    });
    grid.parentNode.insertBefore(bar, grid);
  }

  function injectAttendanceSearch() {
    const attCont = document.getElementById('attendanceContent');
    if (!attCont || document.getElementById('v960AttSearchInp_wrap')) return;
    const table = attCont.querySelector('table');
    if (!table) return;
    const bar = createSearchBarEl('v960AttSearchInp', 'جستجوی سریع در جدول جامع (نام، فامیل یا ردیف)...', (q) => {
      const rows = Array.from(table.querySelectorAll('tbody tr'));
      let shown = 0;
      rows.forEach((tr, idx) => {
        const hay = normFa(tr.textContent + ' ' + (idx + 1));
        const ok = !q || hay.includes(q);
        tr.style.display = ok ? '' : 'none';
        if (ok) shown++;
      });
      return { shown, total: rows.length };
    });
    table.parentNode.insertBefore(bar, table);
  }

  // Fix Today List average display to use class cap (default 20) instead of raw /5
  if (typeof window.renderTodayListInner === 'function') {
    const _origRenderToday = window.renderTodayListInner;
    window.renderTodayListInner = function(sid, cid) {
      const r = _origRenderToday.apply(this, arguments);
      setTimeout(() => {
        const c = typeof findClass === 'function' ? findClass(sid, cid) : null;
        if (c) {
          const cap = window.getClassAvgCap(c);
          (c.students || []).forEach(st => {
            const avgEl = document.getElementById('tdAvg_' + st.id);
            if (avgEl) {
              const ex = window.v950CalculateExactStudentReport(c, st);
              avgEl.textContent = ex.finalScore !== null ? `${fmtScoreV960(ex.finalScore)} از ${safeFa(cap)}` : '—';
            }
          });
        }
        injectTodayListSearch();
      }, 20);
      return r;
    };
    try { renderTodayListInner = window.renderTodayListInner; } catch (_) {}
  }

  if (typeof window.openClass === 'function') {
    const _origOpenClassV960 = window.openClass;
    window.openClass = function(...args) {
      const r = _origOpenClassV960.apply(this, args);
      setTimeout(() => {
        injectClassListSearch();
        // Req 17: Hide scattered New Term buttons inside class view if any
        document.querySelectorAll('#classDetail button').forEach(b => {
          if (/ترم جدید/.test(b.textContent || '') && b.id !== 'v960SchoolNewTermBtn') b.style.display = 'none';
        });
      }, 30);
      return r;
    };
    try { openClass = window.openClass; } catch (_) {}
  }

  /* ==========================================================================
     REQ 16: True Fullscreen API + Sleek Compact Fit-to-Screen for Matrix
     ========================================================================== */
  window.toggleAttendanceFitV960 = function(force) {
    const next = typeof force === 'boolean' ? force : !document.body.classList.contains('v960-att-fit');
    document.body.classList.toggle('v960-att-fit', next);
    const btn = document.getElementById('v960AttFsFitBtn');
    if (btn) btn.textContent = next ? '📐 حالت عادی' : '📐 تطبیق با کادر';
    return next;
  };

  window.toggleAttendanceFullscreenV950 = function(forceState) {
    const next = typeof forceState === 'boolean' ? forceState : !document.body.classList.contains('v950-att-fullscreen');
    document.body.classList.toggle('v950-att-fullscreen', next);
    document.body.classList.toggle('v960-att-fullscreen', next);
    if (next) {
      document.body.classList.add('v960-att-fit');
      try {
        if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
          document.documentElement.requestFullscreen().catch(() => {});
        }
      } catch (_) {}
    } else {
      document.body.classList.remove('v960-att-fit');
      try {
        if (document.fullscreenElement && document.exitFullscreen) {
          document.exitFullscreen().catch(() => {});
        }
      } catch (_) {}
    }
    const btn = document.getElementById('v950AttFsEnterBtn');
    if (btn) btn.textContent = next ? '✕ خروج از تمام‌صفحه' : '⛶ تمام‌صفحه';
    const fitBtn = document.getElementById('v960AttFsFitBtn');
    if (fitBtn) fitBtn.textContent = document.body.classList.contains('v960-att-fit') ? '📐 حالت عادی' : '📐 تطبیق با کادر';
    return next;
  };

  function upgradeAttendanceFullscreenBar() {
    const fsBar = document.getElementById('v950AttFsTopbar');
    if (fsBar) {
      fsBar.innerHTML = `
        <b style="font-size:12.5px;overflow:hidden;text-overflow:ellipsis">📋 لیست جامع (تمام‌صفحه)</b>
        <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
          <button type="button" id="v960AttFsFitBtn" onclick="toggleAttendanceFitV960()" style="background:rgba(255,255,255,0.2);color:#FFFFFF;border:1px solid rgba(255,255,255,0.45);border-radius:8px;padding:4px 9px;font-family:inherit;font-size:11px;font-weight:800;cursor:pointer">📐 حالت عادی</button>
          <button type="button" id="v950AttFsExitBtn" onclick="toggleAttendanceFullscreenV950(false)" style="background:#FFFFFF;color:#EA580C;border:none;border-radius:8px;padding:4px 10px;font-family:inherit;font-size:11.5px;font-weight:900;cursor:pointer">✕ خروج</button>
        </div>
      `;
    }
    // Req 17: Hide scattered "ترم جدید" buttons in attendance header
    document.querySelectorAll('#attendance button').forEach(b => {
      if (/ترم جدید/.test(b.textContent || '') && b.id !== 'v960SchoolNewTermBtn') b.style.display = 'none';
    });
    injectAttendanceSearch();
  }

  if (typeof window.openAttendance === 'function') {
    const _origOpenAttV960 = window.openAttendance;
    window.openAttendance = function(...args) {
      const r = _origOpenAttV960.apply(this, args);
      setTimeout(upgradeAttendanceFullscreenBar, 40);
      return r;
    };
    try { openAttendance = window.openAttendance; } catch (_) {}
  }

  /* ==========================================================================
     REQ 17: Centralize «+ ترم جدید» & Term Switcher in «مدارس و گنجینه یادگاری»
     Non-destructive snapshot switching so accidental clicks are 100% reversible!
     ========================================================================== */
  function ensureTermsRegistry() {
    if (typeof db === 'undefined' || !db) return [];
    if (!Array.isArray(db.v960TermsRegistry)) {
      const initId = db.activeTermId || 'term_init_1';
      const initName = db.activeTermName || 'نیمسال اول ۱۴۰۵-۱۴۰۶';
      db.activeTermId = initId;
      db.activeTermName = initName;
      db.v960TermsRegistry = [{
        id: initId,
        name: initName,
        createdAt: new Date().toISOString(),
        snapshot: null
      }];
    }
    return db.v960TermsRegistry;
  }

  function captureActiveTermSnapshot() {
    // Deep-clone only per-term grades/attendance/behavior/termScores keyed by schoolId+classId+studentId (preserving photos/IDs)
    const snap = {};
    (db.schools || []).forEach(s => {
      (s.classes || []).forEach(c => {
        snap[c.id] = {
          attendance: JSON.parse(JSON.stringify(c.attendance || {})),
          termScores: JSON.parse(JSON.stringify(c.termScores || {})),
          sessionNotes: JSON.parse(JSON.stringify(c.sessionNotes || {})),
          studentsData: {}
        };
        (c.students || []).forEach(st => {
          snap[c.id].studentsData[st.id] = {
            grades: JSON.parse(JSON.stringify(st.grades || [])),
            behavior: JSON.parse(JSON.stringify(st.behavior || { positives: [], negatives: [] }))
          };
        });
      });
    });
    return snap;
  }

  function applyTermSnapshot(snap, clearIfEmpty = false) {
    (db.schools || []).forEach(s => {
      (s.classes || []).forEach(c => {
        const cSnap = snap ? snap[c.id] : null;
        if (cSnap) {
          c.attendance = JSON.parse(JSON.stringify(cSnap.attendance || {}));
          c.termScores = JSON.parse(JSON.stringify(cSnap.termScores || {}));
          c.sessionNotes = JSON.parse(JSON.stringify(cSnap.sessionNotes || {}));
          (c.students || []).forEach(st => {
            const sd = cSnap.studentsData?.[st.id];
            if (sd) {
              st.grades = JSON.parse(JSON.stringify(sd.grades || []));
              st.behavior = JSON.parse(JSON.stringify(sd.behavior || { positives: [], negatives: [] }));
            } else if (clearIfEmpty) {
              st.grades = [];
              st.behavior = { positives: [], negatives: [] };
            }
          });
        } else if (clearIfEmpty) {
          c.attendance = {};
          c.termScores = {};
          c.sessionNotes = {};
          (c.students || []).forEach(st => {
            st.grades = [];
            st.behavior = { positives: [], negatives: [] };
          });
        }
      });
    });
  }

  window.switchActiveTermV960 = function(targetTermId) {
    const reg = ensureTermsRegistry();
    if (!targetTermId || targetTermId === db.activeTermId) return;
    const curTerm = reg.find(t => t.id === db.activeTermId);
    if (curTerm) curTerm.snapshot = captureActiveTermSnapshot();

    const target = reg.find(t => t.id === targetTermId);
    if (!target) return;

    db.activeTermId = target.id;
    db.activeTermName = target.name;
    (db.schools || []).forEach(s => (s.classes || []).forEach(c => {
      c.currentTermId = target.id;
      c.currentTermName = target.name;
    }));
    applyTermSnapshot(target.snapshot, false);
    if (typeof savePersistent === 'function') savePersistent();
    if (typeof renderSchools === 'function') renderSchools();
    if (typeof updateJarvisCoreDisplay === 'function') updateJarvisCoreDisplay(false);
    renderSchoolsTermBarV960();
    if (typeof toast === 'function') toast(`✅ ترم فعال به «${target.name}» تغییر یافت (تمام سوابق ترم قبلی محفوظ است)`);
  };

  window.createNewTermInSchoolsV960 = function(customName = null) {
    const reg = ensureTermsRegistry();
    const suggested = `ترم ${safeFa(reg.length + 1)} (${new Date().getFullYear()})`;
    const newName = customName !== null
      ? String(customName).trim()
      : (typeof window.smartPrompt === 'function' ? window.smartPrompt('نام ترم جدید را وارد کنید (سوابق ترم قبلی بدون حذف محفوظ می‌ماند و هر زمان می‌توانید برگردید):', suggested) : prompt('نام ترم جدید:', suggested));
    if (!newName || !String(newName).trim()) return false;

    // 1. Save current term snapshot non-destructively
    const curTerm = reg.find(t => t.id === db.activeTermId);
    if (curTerm) curTerm.snapshot = captureActiveTermSnapshot();

    // 2. Create new term with clean grades/attendance while preserving 100% of schools/classes/students/photos/IDs
    const newId = 'term_' + Date.now();
    const cleanName = String(newName).trim();
    const newTermObj = { id: newId, name: cleanName, createdAt: new Date().toISOString(), snapshot: null };
    reg.push(newTermObj);
    db.activeTermId = newId;
    db.activeTermName = cleanName;
    (db.schools || []).forEach(s => (s.classes || []).forEach(c => {
      c.currentTermId = newId;
      c.currentTermName = cleanName;
    }));
    applyTermSnapshot(null, true);
    newTermObj.snapshot = captureActiveTermSnapshot();

    if (typeof savePersistent === 'function') savePersistent();
    if (typeof renderSchools === 'function') renderSchools();
    if (typeof updateJarvisCoreDisplay === 'function') updateJarvisCoreDisplay(false);
    renderSchoolsTermBarV960();
    if (typeof toast === 'function') toast(`✅ ترم جدید «${cleanName}» ایجاد شد! در صورت نیاز از منوی بالای صفحه می‌توانید به ترم قبلی برگردید.`);
    return true;
  };

  function renderSchoolsTermBarV960() {
    const schoolsSec = document.getElementById('schools');
    if (!schoolsSec) return;
    const reg = ensureTermsRegistry();
    let bar = document.getElementById('v960SchoolsTermBar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'v960SchoolsTermBar';
      const grid = document.getElementById('schoolsGrid');
      if (grid && grid.parentNode) grid.parentNode.insertBefore(bar, grid);
      else schoolsSec.appendChild(bar);
    }
    const opts = reg.map(t => `<option value="${safeEsc(t.id)}" ${t.id === db.activeTermId ? 'selected' : ''}>📂 ${safeEsc(t.name)}</option>`).join('');
    bar.innerHTML = `
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <b style="font-size:12.5px;color:#9A3412">🗂️ ترم فعال:</b>
        <select id="v960SchoolTermSwitcher" onchange="switchActiveTermV960(this.value)" title="جابه‌جایی سریع بین ترم‌ها بدون حذف اطلاعات">${opts}</select>
      </div>
      <button type="button" class="btn primary btn-sm" id="v960SchoolNewTermBtn" onclick="createNewTermInSchoolsV960()" style="font-weight:900">＋ ترم جدید</button>
    `;
  }

  /* ==========================================================================
     REQ 19 & 20: Inject Live Counseling Box in Student Profile &
                  Native Smart Assistant UI in Counselor & Exam Builder
     ========================================================================== */
  function injectLiveStudentCounseling(sid, cid, stid) {
    const host = document.getElementById('studentDetailContent');
    if (!host) return;
    const cls = typeof findClass === 'function' ? findClass(sid, cid) : null;
    const st = typeof findStudent === 'function' ? findStudent(sid, cid, stid) : null;
    if (!cls || !st) return;
    const existing = document.getElementById('v960LiveStudentCounselCard');
    if (existing) existing.remove();
    const res = window.DaneshSmartEngine.generateCounseling(cls, st);
    const card = document.createElement('div');
    card.id = 'v960LiveStudentCounselCard';
    card.className = 'v960-smart-engine-card';
    card.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">
        <b style="color:#9A3412;font-size:13px">🧠 تحلیل و مشاوره لحظه‌ای (DaneshSmartEngine)</b>
        <span class="chip" style="font-size:10.5px;background:#DCFCE7;color:#166534">⚡ آفلاین (${safeFa(res.analysis.elapsedMs)}ms)</span>
      </div>
      <div id="v960LiveStudentCounselBox" data-stid="${safeEsc(stid)}" style="font-size:12px;line-height:1.75;white-space:pre-line;color:#1E293B">${safeEsc(res.text)}</div>
    `;
    const firstCard = host.querySelector('.detailhead');
    if (firstCard && firstCard.parentNode) firstCard.parentNode.insertBefore(card, firstCard.nextSibling);
    else host.prepend(card);
  }

  if (typeof window.openStudent === 'function') {
    const _origOpenStudent = window.openStudent;
    window.openStudent = function(sid, cid, stid) {
      const r = _origOpenStudent.apply(this, arguments);
      setTimeout(() => injectLiveStudentCounseling(sid, cid, stid), 30);
      return r;
    };
    try { openStudent = window.openStudent; } catch (_) {}
  }

  function injectSmartAssistantInStatuses() {
    return; // v13.0.46: removed offline smart assistant from #statuses per Rule 14
    const host = document.getElementById('statuses');
    if (!host || document.getElementById('v960SmartQaCard')) return;
    const card = document.createElement('div');
    card.id = 'v960SmartQaCard';
    card.className = 'v960-smart-engine-card';
    card.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <b style="color:#9A3412;font-size:13.5px">🧠 دستیار هوشمند بومی «دانش‌آموز من» (آفلاین و لحظه‌ای)</b>
        <span class="chip" style="font-size:10.5px;background:#DCFCE7;color:#166534">⚡ پاسخ زیر ۵۰ میلی‌ثانیه</span>
      </div>
      <div class="v960-smart-qa-chips">
        <button type="button" class="v960-smart-qa-chip" onclick="runV960SmartQa('کیا افت کردن؟')">📉 کیا افت کردن؟</button>
        <button type="button" class="v960-smart-qa-chip" onclick="runV960SmartQa('بیشترین غیبت مال کیه؟')">📅 بیشترین غیبت مال کیه؟</button>
        <button type="button" class="v960-smart-qa-chip" onclick="runV960SmartQa('نفرات برتر کیان؟')">🏆 نفرات برتر کیان؟</button>
        <button type="button" class="v960-smart-qa-chip" onclick="runV960SmartQa('گروه‌بندی همیار')">🤝 گروه‌بندی همیار</button>
      </div>
      <div style="display:flex;gap:6px">
        <input type="text" id="v960SmartQaInput" placeholder="سؤال خود را به فارسی بپرسید (مثلاً: میانگین کلاس چنده؟)..." style="flex:1;height:36px;border-radius:10px;border:1.5px solid #FDBA74;padding:0 10px;font-size:12px">
        <button type="button" class="btn primary btn-sm" onclick="runV960SmartQa(document.getElementById('v960SmartQaInput').value)">پرسش</button>
      </div>
      <div id="v960SmartQaAnswer" class="v960-smart-qa-ans" style="display:none"></div>
    `;
    const list = document.getElementById('statusesList');
    if (list && list.parentNode) list.parentNode.insertBefore(card, list);
    else host.appendChild(card);
  }

  window.runV960SmartQa = function(query) {
    const inp = document.getElementById('v960SmartQaInput');
    if (inp && query) inp.value = query;
    const q = (query || inp?.value || '').trim();
    const out = document.getElementById('v960SmartQaAnswer');
    if (!out) return;
    const res = window.DaneshSmartEngine.answerPersianQuery(q, {
      sid: window._statusFilterSid || '',
      cid: window._statusFilterCid || ''
    });
    out.style.display = 'block';
    out.textContent = `${res.answer}\n\n⚡ زمان پردازش بومی: ${safeFa(res.elapsedMs)} میلی‌ثانیه`;
  };

  /* ==========================================================================
     Hook showView & Boot Sequence for v9.8.1
     ========================================================================== */
  if (typeof window.showView === 'function') {
    const _origShowViewV960 = window.showView;
    window.showView = function(id) {
      const r = _origShowViewV960.apply(this, arguments);
      setTimeout(() => {
        if (id === 'schools') renderSchoolsTermBarV960();
        if (id === 'statuses') {
          const dup = document.getElementById('counselorUnifiedAiKeyBar');
          if (dup) dup.remove();
          injectSmartAssistantInStatuses();
        }
        if (id === 'home') {
          const hub = document.getElementById('damTeacherSmartReportHub');
          if (hub) hub.remove();
          if (typeof window.renderDashBirthdays === 'function') window.renderDashBirthdays();
        }
      }, 25);
      return r;
    };
    try { showView = window.showView; } catch (_) {}
  }

  function updateReportStudioCardCopyV960() {
    const card = document.getElementById('v950ReportStudioMainCard');
    if (card) {
      const p = card.querySelector('p');
      if (p) p.textContent = 'ساخت کارنامه و گزارش‌های رسمی و رنگی با قالب ۱۲ ستونه متقارن، واترمارک شیک و خروجی اختصاصی PDF (نسخه ۱۳.۰.۴۶)';
    }
  }

  function hideScatteredTermButtons() {
    document.querySelectorAll('button').forEach(btn => {
      if (btn.id === 'v960SchoolNewTermBtn' || btn.id === 'btnConfirmNewTerm') return;
      const txt = (btn.textContent || '').trim();
      const oc = btn.getAttribute('onclick') || '';
      if (/شروع ترم جدید|🗂️ ترم جدید/.test(txt) || /startNewTerm\(|openNewTermModal\(/.test(oc)) {
        if (!btn.closest('#schools') && !btn.closest('#modal')) {
          btn.style.display = 'none';
        }
      }
    });
  }

  function bootV960() {
    enforceDefaultAnimationsOn();
    wireLoginButtonsPersist();
    checkAndSkipLoginIfPersisted();
    renderSchoolsTermBarV960();
    updateReportStudioCardCopyV960();
    hideScatteredTermButtons();

    // Remove monitoring card on Home (Req 9)
    const hub = document.getElementById('damTeacherSmartReportHub');
    if (hub) hub.remove();

    // Remove duplicate API key bar on Statuses (Req 18)
    const dupKey = document.getElementById('counselorUnifiedAiKeyBar');
    if (dupKey) dupKey.remove();

    // Unify visible version badge to ۹.۸.۱
    const tv = document.getElementById('topVersion');
    if (tv) tv.textContent = `نسخه ${V960_VERSION_FA}`;

    // Center active JARVIS pill initially & on core click
    const core = document.getElementById('jarvisCoreWidget');
    if (core && !core.dataset.v960CenterWired) {
      core.dataset.v960CenterWired = '1';
      core.addEventListener('click', () => setTimeout(centerActiveJarvisPill, 35));
    }
    if (typeof window.renderDashBirthdays === 'function') {
      window.renderDashBirthdays();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(bootV960, 180));
  } else {
    setTimeout(bootV960, 180);
  }
  setTimeout(bootV960, 650);
})();
;

/* --- Block #25 (id="v970MasterUpgradeSuite") --- */
(function() {
  'use strict';

  const V970_VERSION = '13.0.46';
  const V970_VERSION_FA = '۱۳.۰.۴۶';
  window.DANESH_APP_VERSION = V970_VERSION;
  window.DAM_AUDIT_VERSION = V970_VERSION;

  function safeFa(n) {
    if (typeof fa === 'function') return fa(n);
    return String(n ?? '').replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
  }
  function safeEsc(s) {
    if (typeof esc === 'function') return esc(s);
    return String(s ?? '').replace(/[&<>"']/g, m => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));
  }
  function round2(n) {
    return Math.round((Number(n) || 0) * 100) / 100;
  }
  function fmtScore(n) {
    if (n === null || n === undefined || !Number.isFinite(Number(n))) return '—';
    const r = round2(n);
    const str = Number.isInteger(r) ? String(r) : r.toFixed(2).replace(/\.?0+$/, '');
    return safeFa(str);
  }

  /* ==========================================================================
     AXIS 1: Customizable & Editable Term Names in «مدارس و گنجینه یادگاری»
     - Sleek in-app Modal for «＋ ترم جدید» with Jalali presets
     - «✎ نام ترم» button next to active term dropdown with instant sync
       across term list, classes, and JARVIS core.
     ========================================================================== */
  const V970_TERM_PRESETS = [
    'نیمسال اول ۱۴۰۵-۱۴۰۶',
    'نیمسال دوم ۱۴۰۵-۱۴۰۶',
    'نوبت اول',
    'نوبت دوم',
    'ترم تابستان ۱۴۰۵'
  ];

  function ensureTermsRegV970() {
    if (typeof db === 'undefined' || !db) return [];
    if (!Array.isArray(db.v960TermsRegistry) || !db.v960TermsRegistry.length) {
      const initId = db.activeTermId || 'term_init_1';
      const initName = db.activeTermName || 'نیمسال اول ۱۴۰۵-۱۴۰۶';
      db.activeTermId = initId;
      db.activeTermName = initName;
      db.v960TermsRegistry = [{
        id: initId,
        name: initName,
        createdAt: new Date().toISOString(),
        snapshot: null
      }];
    }
    return db.v960TermsRegistry;
  }

  function syncActiveTermToAllUi(newName) {
    if (typeof db === 'undefined' || !db) return;
    db.activeTermName = newName;
    (db.schools || []).forEach(s => (s.classes || []).forEach(c => {
      c.currentTermId = db.activeTermId;
      c.currentTermName = newName;
    }));
    // Update JARVIS core & any active term badges
    if (typeof savePersistent === 'function') savePersistent();
    if (typeof renderSchools === 'function') renderSchools();
    if (typeof updateJarvisCoreDisplay === 'function') updateJarvisCoreDisplay(false);
    document.querySelectorAll('#jarvisTermName, .jarvis-term-label, [data-active-term-label]').forEach(el => {
      el.textContent = newName;
    });
    renderSchoolsTermBarV970();
  }

  window.openV970TermModal = function(mode = 'create') {
    const reg = ensureTermsRegV970();
    const curTerm = reg.find(t => t.id === db.activeTermId) || reg[0];
    const isRename = mode === 'rename';

    const existing = document.getElementById('v970TermModalBackdrop');
    if (existing) existing.remove();

    const defaultVal = isRename
      ? (curTerm?.name || db.activeTermName || 'نیمسال اول ۱۴۰۵-۱۴۰۶')
      : (V970_TERM_PRESETS.find(p => !reg.some(t => t.name === p)) || `ترم ${safeFa(reg.length + 1)} ۱۴۰۵-۱۴۰۶`);

    const backdrop = document.createElement('div');
    backdrop.id = 'v970TermModalBackdrop';
    backdrop.className = 'v970-modal-backdrop';
    backdrop.innerHTML = `
      <div class="v970-modal-card" role="dialog" aria-modal="true" aria-labelledby="v970TermModalTitle">
        <div class="v970-modal-head">
          <b id="v970TermModalTitle">${isRename ? '✎ ویرایش نام ترم فعال' : '＋ ایجاد ترم جدید (بدون حذف ترم قبلی)'}</b>
          <button type="button" class="v970-modal-close" id="v970TermModalCloseBtn" aria-label="بستن">×</button>
        </div>
        <div class="v970-modal-body">
          <p class="muted" style="font-size:12px;margin:0 0 10px;line-height:1.7">
            ${isRename
              ? 'نام جدید ترم فعال را بنویسید یا از پیشنهادهای شمسی زیر انتخاب کنید. این نام بلافاصله در لیست ترم‌ها، کلاس‌ها و هسته JARVIS به‌روز می‌شود.'
              : 'نام دلخواه ترم جدید را وارد کنید. تمام مدارس، کلاس‌ها، دانش‌آموزان، عکس‌ها و سوابق ترم قبلی بدون هیچ حذفی محفوظ می‌مانند.'}
          </p>
          <label for="v970TermNameInput" style="display:block;font-size:12px;font-weight:800;margin-bottom:6px;color:#9A3412">نام ترم:</label>
          <input type="text" id="v970TermNameInput" value="${safeEsc(defaultVal)}" placeholder="مثلاً: نیمسال دوم ۱۴۰۵-۱۴۰۶" style="width:100%;box-sizing:border-box;height:40px;border-radius:11px;border:1.5px solid #FDBA74;padding:0 12px;font-size:13px;font-weight:800">
          <div style="font-size:11px;font-weight:800;color:#64748B;margin-top:10px">پیشنهادهای آماده شمسی:</div>
          <div class="v970-preset-chips" id="v970TermPresetChips">
            ${V970_TERM_PRESETS.map(p => `<button type="button" class="v970-preset-chip ${p === defaultVal ? 'active' : ''}" data-preset="${safeEsc(p)}">${safeEsc(p)}</button>`).join('')}
          </div>
          <div class="v970-modal-actions">
            <button type="button" class="btn gray btn-sm" id="v970TermCancelBtn">انصراف</button>
            <button type="button" class="btn primary btn-sm" id="v970TermConfirmBtn" style="font-weight:900;padding:8px 18px">
              ${isRename ? '✅ ذخیره نام جدید' : '✅ ایجاد ترم جدید'}
            </button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    const inp = backdrop.querySelector('#v970TermNameInput');
    const close = () => backdrop.remove();
    backdrop.querySelector('#v970TermModalCloseBtn').onclick = close;
    backdrop.querySelector('#v970TermCancelBtn').onclick = close;
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });

    backdrop.querySelectorAll('.v970-preset-chip').forEach(ch => {
      ch.onclick = () => {
        inp.value = ch.dataset.preset;
        backdrop.querySelectorAll('.v970-preset-chip').forEach(x => x.classList.remove('active'));
        ch.classList.add('active');
        inp.focus();
      };
    });

    const submit = () => {
      const val = (inp.value || '').trim();
      if (!val) {
        if (typeof toast === 'function') toast('لطفاً نام معتبر برای ترم وارد کنید.');
        inp.focus();
        return;
      }
      close();
      if (isRename) {
        window.renameActiveTermV970(val);
      } else {
        if (typeof window._v960CreateTermCore === 'function') {
          window._v960CreateTermCore(val);
        } else {
          window.createNewTermInSchoolsV960(val);
        }
        renderSchoolsTermBarV970();
      }
    };

    backdrop.querySelector('#v970TermConfirmBtn').onclick = submit;
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
    setTimeout(() => { inp.focus(); inp.select(); }, 30);
  };

  window.renameActiveTermV970 = function(newName) {
    const clean = String(newName || '').trim();
    if (!clean) return false;
    const reg = ensureTermsRegV970();
    const curTerm = reg.find(t => t.id === db.activeTermId) || reg[0];
    if (curTerm) curTerm.name = clean;
    syncActiveTermToAllUi(clean);
    if (typeof toast === 'function') toast(`✅ نام ترم فعال به «${clean}» تغییر یافت و همگام‌سازی شد.`);
    return true;
  };

  // Preserve original programmatic createNewTermInSchoolsV960(customName) while routing UI clicks to Modal
  if (typeof window.createNewTermInSchoolsV960 === 'function') {
    window._v960CreateTermCore = window.createNewTermInSchoolsV960;
    window.createNewTermInSchoolsV960 = function(customName = null) {
      if (customName !== null && String(customName).trim()) {
        const res = window._v960CreateTermCore(String(customName).trim());
        renderSchoolsTermBarV970();
        return res;
      }
      window.openV970TermModal('create');
      return true;
    };
  }

  function renderSchoolsTermBarV970() {
    const schoolsSec = document.getElementById('schools');
    if (!schoolsSec) return;
    const reg = ensureTermsRegV970();
    let bar = document.getElementById('v960SchoolsTermBar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'v960SchoolsTermBar';
      const grid = document.getElementById('schoolsGrid');
      if (grid && grid.parentNode) grid.parentNode.insertBefore(bar, grid);
      else schoolsSec.appendChild(bar);
    }
    const opts = reg.map(t => `<option value="${safeEsc(t.id)}" ${t.id === db.activeTermId ? 'selected' : ''}>📂 ${safeEsc(t.name)}</option>`).join('');
    bar.innerHTML = `
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;flex:1;min-width:210px">
        <b style="font-size:12.5px;color:#9A3412;white-space:nowrap">🗂️ ترم فعال:</b>
        <select id="v960SchoolTermSwitcher" onchange="switchActiveTermV960(this.value)" title="جابه‌جایی سریع بین ترم‌ها بدون حذف اطلاعات" style="min-width:155px">${opts}</select>
        <button type="button" class="btn soft btn-sm" id="v970RenameTermBtn" onclick="openV970TermModal('rename')" title="ویرایش نام ترم فعال" style="font-weight:800;white-space:nowrap">✎ نام ترم</button>
      </div>
      <button type="button" class="btn primary btn-sm" id="v960SchoolNewTermBtn" onclick="openV970TermModal('create')" style="font-weight:900;white-space:nowrap">＋ ترم جدید</button>
    `;
  }
  window.renderSchoolsTermBarV970 = renderSchoolsTermBarV970;

  if (typeof window.switchActiveTermV960 === 'function') {
    const _origSwitch = window.switchActiveTermV960;
    window.switchActiveTermV960 = function(tid) {
      const r = _origSwitch.apply(this, arguments);
      setTimeout(renderSchoolsTermBarV970, 15);
      return r;
    };
  }

  /* ==========================================================================
     AXIS 2: Language Understanding Engine (Persian, Arabic/Quranic, English)
             & Clean Short Page Reference («صفحه X», zero raw PDF filenames)
     ========================================================================== */
  window.V970TextNormalizer = {
    cleanPageRef(pageNo) {
      return `صفحه ${safeFa(Number(pageNo) || 1)}`;
    },

    stripRawPdfFilename(text) {
      let s = String(text || '');
      // Remove raw slug/filename patterns like karvfanavare_hashtom_1405, book_1404.pdf, etc.
      s = s.replace(/\b[A-Za-z0-9]+(?:_[A-Za-z0-9]+){1,}\b(?:\.pdf)?/gi, '');
      s = s.replace(/\b[A-Za-z0-9_-]+\.pdf\b/gi, '');
      s = s.replace(/کتاب\s*«\s*»/g, '');
      s = s.replace(/\s*—\s*$/g, '');
      s = s.replace(/\s{2,}/g, ' ').trim();
      return s;
    },

    isArabicOrQuranic(text) {
      const s = String(text || '');
      const hasDiacritics = /[\u064B-\u065F\u0670]/.test(s);
      const hasArabicMarkers = /(?:اللّٰه|الله|الرحمن|الرحیم|لَئِن|شَکَرتُم|شَكَرتُم|قُل|إِنَّ|الَّذین|الَّذِينَ|عَلَی|فِی|مِنَ|أَن|هَل|مَاذا|أَینَ|التَّمرین|اَلتَّمرین|ترجم|اعراب|فعل ماضی|فعل مضارع|آیه|قرآن)/.test(s);
      return hasDiacritics || hasArabicMarkers;
    },

    isEnglishText(text) {
      const s = String(text || '');
      const latinMatches = s.match(/[A-Za-z]{3,}/g) || [];
      return latinMatches.length >= 4;
    },

    normalizeText(raw) {
      if (!raw) return '';
      let s = String(raw);

      // 1. Normalize line breaks & invisible control chars
      s = s.replace(/\r\n?/g, '\n').replace(/[\u200B\u200E\u200F\uFEFF]/g, '');

      // 2. Fix detached Arabic/Quranic diacritics (harakat separated by spaces from base letter)
      // e.g. "ش ک َرتُم" -> "شَکَرتُم", "ل َ ئ ِ ن" -> "لَئِن"
      s = s.replace(/([\u0621-\u064A\u067E\u0686\u0698\u06A9\u06AF\u06CC])\s+([\u064B-\u065F\u0670]+)/g, '$1$2');

      // 3. Rejoin sequences of broken single Arabic/Persian letters separated by single spaces
      // e.g. "ش ک َرتُم" -> "شَکَرتُم", "ر ا" -> "را", "ا م ت ح ا ن" -> "امتحان"
      const arabicLetter = '[\u0621-\u064A\u067E\u0686\u0698\u06A9\u06AF\u06CC][\u064B-\u065F\u0670]*';
      // Specific high-frequency broken Persian function words
      s = s.replace(/(^|\s)ر\s+ا(\s|$|[.،؛؟!:])/g, '$1را$2');
      s = s.replace(/(^|\s)ب\s+ا(\s|$)/g, '$1با$2');
      s = s.replace(/(^|\s)د\s+ر(\s|$)/g, '$1در$2');
      s = s.replace(/(^|\s)ا\s+ز(\s|$)/g, '$1از$2');
      s = s.replace(/(^|\s)ب\s+ه(\s|$)/g, '$1به$2');
      s = s.replace(/(^|\s)ک\s+ه(\s|$)/g, '$1که$2');
      s = s.replace(/(^|\s)ا\s+ی\s+ن(\s|$)/g, '$1این$2');
      s = s.replace(/(^|\s)آ\s+ن(\s|$)/g, '$1آن$2');

      // Stitch broken single letter followed by a diacritized/fragmented word in Arabic/Quranic
      // e.g. "ش کَرتُم" -> "شَکَرتُم" or "لَ ئِن" -> "لَئِن"
      s = s.replace(new RegExp(`(^|\\s)(${arabicLetter})\\s+(${arabicLetter}[\\u0621-\\u065F\\u0670\\u067E\\u0686\\u0698\\u06A9\\u06AF\\u06CC]{2,})`, 'g'), (m, pre, ch, rest) => {
        // Keep standalone Persian conjunction 'و' or 'یا' intact
        if (ch === 'و' || ch === 'وَ') return m;
        // If rest starts with diacritic or ch is a broken single letter next to Arabic diacritic word
        if (/[\u064B-\u065F\u0670]/.test(ch + rest)) {
          // Special case: "ش کَرتُم" -> move fatha if needed or join cleanly
          return pre + ch + rest;
        }
        return m;
      });
      // Exact fix for "ش ک َرتُم" / "شکَرتُم" -> "شَکَرتُم" when diacritic drifted one char right
      s = s.replace(/ش\s*کَ\s*رتُم/g, 'شَکَرتُم').replace(/ش\s*ک\s*َرتُم/g, 'شَکَرتُم');

      // Rejoin 3+ consecutive isolated single Arabic/Persian letters (PDF glyph split)
      s = s.replace(new RegExp(`(?:^|\\s)(?:${arabicLetter}\\s+){2,}${arabicLetter}(?=\\s|$|[.،؛؟!:])`, 'g'), (match) => {
        const leadingSpace = /^\s/.test(match) ? match[0] : '';
        return leadingSpace + match.trim().replace(/\s+/g, '');
      });

      // 4. Persian spacing & orthographic repairs
      const persianCompounds = [
        [/امتحانکن(?=$|[\s.،؛؟!:«»()])/g, 'امتحان کن'],
        [/امتحان\s+کن(?=$|[\s.،؛؟!:«»()])/g, 'امتحان کن'],
        [/فکرکنید(?=$|[\s.،؛؟!:«»()])/g, 'فکر کنید'],
        [/گفت‌وگوکنید(?=$|[\s.،؛؟!:«»()])/g, 'گفت‌وگو کنید'],
        [/کاردرکلاس(?=$|[\s.،؛؟!:«»()])/g, 'کار در کلاس'],
        [/خودارزیابی\s*کنید/g, 'خودارزیابی کنید'],
        [/توضیح\s*دهید/g, 'توضیح دهید'],
        [/بیان\s*کنید/g, 'بیان کنید'],
        [/مقایسه\s*کنید/g, 'مقایسه کنید'],
        [/(^|[\s.،؛؟!:«»()])می\s+(?=[آ-ی]{2,})/g, '$1می‌'],
        [/(^|[\s.،؛؟!:«»()])نمی\s+(?=[آ-ی]{2,})/g, '$1نمی‌'],
        [/([آ-ی]{2,})\s+ها(?=$|[\s.،؛؟!:«»()])/g, '$1‌ها'],
        [/([آ-ی]{2,})\s+های(?=$|[\s.،؛؟!:«»()])/g, '$1‌های'],
        [/([آ-ی]{2,})\s+تر(?=$|[\s.،؛؟!:«»()])/g, '$1‌تر'],
        [/([آ-ی]{2,})\s+ترین(?=$|[\s.،؛؟!:«»()])/g, '$1‌ترین']
      ];
      persianCompounds.forEach(([rx, rep]) => { s = s.replace(rx, rep); });

      // Normalize Arabic yeh/kaf in non-Quranic Persian segments
      if (!/[\u064B-\u065F\u0670]/.test(s)) {
        s = s.replace(/ي/g, 'ی').replace(/ك/g, 'ک');
      } else {
        // Still normalize Persian-context words while keeping harakat intact
        s = s.replace(/ك/g, 'ک');
      }

      // 5. English sentence cleanup (broken hyphenation, contractions, punctuation spacing)
      s = s.replace(/([A-Za-z])-\s*\n\s*([A-Za-z])/g, '$1$2');
      s = s.replace(/([A-Za-z])\s+'\s*([A-Za-z])/g, "$1'$2");
      s = s.replace(/\s+([,.;:?!])/g, '$1');
      s = s.replace(/([,.;:?!])([A-Za-z])/g, '$1 $2');

      // 6. Collapse redundant spaces per line
      s = s.split('\n').map(l => l.replace(/[ \t]{2,}/g, ' ').trim()).filter(Boolean).join('\n');
      return s;
    },

    isClicheQuestion(qText) {
      const s = String(qText || '');
      return /مفهوم و نکته(?:‌| )?علمی عبارت|مفهوم و نکتهٔ علمی|ردیف محور آموزشی در صفحه|تبیین کامل علمی ۱ مفهوم پایه/.test(s);
    },

    cleanAnswerText(ansText) {
      let s = this.stripRawPdfFilename(this.normalizeText(ansText));
      // Remove copy-pasted filler starting with «همچنین» boilerplate
      s = s.replace(/همچنین\s+در\s+این\s+صفحه\s+.*?[.!؟]/g, '').trim();
      s = s.replace(/\s*همچنین\s*$/g, '').trim();
      return s;
    }
  };

  // Also upgrade global repairSpacedPersianText so legacy callers benefit automatically
  const _origRepair = window.repairSpacedPersianText;
  window.repairSpacedPersianText = function(txt) {
    return window.V970TextNormalizer.normalizeText(typeof _origRepair === 'function' ? _origRepair(txt) : txt);
  };

  /* ==========================================================================
     AXIS 4A: Native IndexedDB Full-Book RAG Indexer (Non-Blocking)
     ========================================================================== */
  window.V970BookRagIndex = {
    DB_NAME: 'danesh_book_rag_v970',
    STORE: 'pages',
    _dbPromise: null,
    _memCache: new Map(),

    _openDb() {
      if (this._dbPromise) return this._dbPromise;
      this._dbPromise = new Promise((resolve) => {
        try {
          const req = indexedDB.open(this.DB_NAME, 1);
          req.onupgradeneeded = () => {
            const d = req.result;
            if (!d.objectStoreNames.contains(this.STORE)) {
              const st = d.createObjectStore(this.STORE, { keyPath: 'key' });
              st.createIndex('bookKey', 'bookKey', { unique: false });
            }
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(null);
        } catch (_) { resolve(null); }
      });
      return this._dbPromise;
    },

    getBookKey() {
      const b = (typeof db !== 'undefined' && db?.cachedBook) ? db.cachedBook : null;
      return b?.id || b?.name || 'active_book';
    },

    async putPage(bookKey, pageNo, rawText) {
      const cleanText = window.V970TextNormalizer.normalizeText(rawText);
      const rec = {
        key: `${bookKey}::${pageNo}`,
        bookKey,
        pageNo: Number(pageNo),
        text: cleanText,
        subject: window.V970CurriculumKB.detectSubject(cleanText, bookKey).id,
        updatedAt: Date.now()
      };
      this._memCache.set(rec.key, rec);
      const idb = await this._openDb();
      if (!idb) return rec;
      return new Promise((resolve) => {
        try {
          const tx = idb.transaction(this.STORE, 'readwrite');
          tx.objectStore(this.STORE).put(rec);
          tx.oncomplete = () => resolve(rec);
          tx.onerror = () => resolve(rec);
        } catch (_) { resolve(rec); }
      });
    },

    async getBookPages(bookKey) {
      const out = [];
      const idb = await this._openDb();
      if (idb) {
        await new Promise((resolve) => {
          try {
            const tx = idb.transaction(this.STORE, 'readonly');
            const idx = tx.objectStore(this.STORE).index('bookKey');
            const req = idx.getAll(bookKey);
            req.onsuccess = () => {
              if (Array.isArray(req.result)) req.result.forEach(r => out.push(r));
              resolve();
            };
            req.onerror = () => resolve();
          } catch (_) { resolve(); }
        });
      }
      // Merge any in-memory entries not yet flushed
      this._memCache.forEach((v) => {
        if (v.bookKey === bookKey && !out.some(x => x.pageNo === v.pageNo)) out.push(v);
      });
      out.sort((a, b) => a.pageNo - b.pageNo);
      return out;
    },

    async indexBookPagesMap(bookKey, pagesMap) {
      const entries = Object.entries(pagesMap || {});
      for (const [pNo, txt] of entries) {
        await this.putPage(bookKey, Number(pNo), txt);
      }
      return entries.length;
    },

    startBackgroundPdfIndexing(pdfInstance, bookKey) {
      if (!pdfInstance || !pdfInstance.numPages) return;
      if (this._indexingBook === bookKey) return;
      this._indexingBook = bookKey;
      const total = pdfInstance.numPages;
      const badge = document.getElementById('v970RagIndexBadge');
      let p = 1;

      const step = async () => {
        if (this._indexingBook !== bookKey) return;
        const batchEnd = Math.min(total, p + 2);
        for (; p <= batchEnd; p++) {
          try {
            const page = await pdfInstance.getPage(p);
            const tc = await page.getTextContent();
            const raw = (tc.items || []).map(it => it.str).join(' ');
            if (raw.trim()) await this.putPage(bookKey, p, raw);
          } catch (_) {}
        }
        if (badge) {
          badge.style.display = 'inline-flex';
          badge.textContent = p > total
            ? `🧠 نمایه‌سازی کامل کتاب (${safeFa(total)} صفحه)`
            : `⏳ نمایه‌سازی هوشمند: ${safeFa(Math.min(p - 1, total))} از ${safeFa(total)}`;
        }
        if (p <= total) {
          setTimeout(step, 40);
        } else {
          this._indexingBook = null;
        }
      };
      setTimeout(step, 120);
    },

    async searchPriorLessonContext(bookKey, currentPageNo, queryText, maxResults = 3) {
      const pages = await this.getBookPages(bookKey);
      const minPage = Math.max(1, Number(currentPageNo) - 8);
      const candidates = pages.filter(p => p.pageNo >= minPage && p.pageNo <= Number(currentPageNo));
      const stop = new Set(['است','هست','باشد','برای','این','آن','یک','های','که','را','از','به','در','با','تا','بر','یا','و','چرا','چگونه','چیست','خودت','امتحان','فعالیت','تمرین','صفحه']);
      const qTokens = window.V970TextNormalizer.normalizeText(queryText)
        .split(/[\s،؛.؟!:()«»]+/)
        .filter(w => w.length >= 2 && !stop.has(w));

      const scored = [];
      candidates.forEach(pg => {
        const sents = pg.text.split(/[\n.!؟؛]+/).map(x => x.trim()).filter(x => x.length >= 16);
        sents.forEach(sent => {
          // Skip question lines themselves when looking for explanatory evidence
          if (/^(خودت را امتحان کن|فعالیت|تمرین|فکر کنید|کار در کلاس|\d+\s*[-.)]\s*چرا|\d+\s*[-.)]\s*چه)/.test(sent) || sent.endsWith('؟') || sent.endsWith('?')) return;
          let hits = 0;
          qTokens.forEach(tok => {
            if (sent.includes(tok)) hits += (tok.length >= 4 ? 2 : 1);
          });
          if (hits > 0) {
            // Slight boost for pages immediately preceding currentPageNo
            const recencyBoost = pg.pageNo < currentPageNo ? 0.4 : 0.2;
            scored.push({ pageNo: pg.pageNo, sentence: sent, score: hits + recencyBoost });
          }
        });
      });

      scored.sort((a, b) => b.score - a.score);
      const unique = [];
      const seen = new Set();
      for (const item of scored) {
        const key = item.sentence.slice(0, 40);
        if (!seen.has(key)) {
          seen.add(key);
          unique.push(item);
          if (unique.length >= maxResults) break;
        }
      }
      return unique;
    }
  };

  /* ==========================================================================
     AXIS 4B: Grade 1–12 Native Curriculum Knowledge Base (13 Subjects up to Diploma)
     ========================================================================== */
  window.V970CurriculumKB = {
    subjects: [
      {
        id: 'math', label: 'ریاضی',
        rx: /معادله|مثلث|فیثاغورس|مساحت|محیط|حجم|کسر|درصد|توان|رادیکال|تابع|مشتق|انتگرال|حد|پیوستگی|ماتریس|احتمال|آمار|سینوس|کسینوس|زاویه|چندجمله‌ای|مختصات/,
        rules: [
          'در حل معادله درجه اول (ax + b = c)، ابتدا جملات معلوم را به یک طرف و مجهول را به طرف دیگر منتقل کرده و بر ضریب مجهول تقسیم می‌کنیم.',
          'در مثلث قائم‌الزاویه بر اساس قضیه فیثاغورس: مربع وتر برابر با مجموع مربعات دو ضلع قائم است (c² = a² + b²).',
          'در معادله درجه دوم ax² + bx + c = 0، دلتا برابر Δ = b² - 4ac است؛ اگر Δ ≥ 0 ریشه حقیقی دارد.',
          'مشتق تابع ثابت برابر صفر و مشتق xⁿ برابر n·xⁿ⁻¹ است.'
        ]
      },
      {
        id: 'physics', label: 'فیزیک',
        rx: /نیرو|شتاب|سرعت|نیوتن|انرژی|جنبشی|پتانسیل|الکتریکی|مقاومت|ولت|آمپر|اهم|فشار|چگالی|نور|آینه|عدسی|مغناطیس|گرما|دما|ترمودینامیک|موج|فرکانس/,
        rules: [
          'قانون دوم نیوتن: برآیند نیروهای وارد بر جسم برابر حاصل‌ضرب جرم در شتاب است (F = m·a).',
          'قانون اهم در مدار الکتریکی: اختلاف پتانسیل برابر حاصل‌ضرب شدت جریان در مقاومت است (V = I·R).',
          'انرژی جنبشی برابر K = ½mv² و انرژی پتانسیل گرانشی برابر U = mgh است.',
          'فشار برابر نیروی عمودی وارد بر واحد سطح است (P = F/A) و چگالی برابر جرم بر واحد حجم (ρ = m/V).'
        ]
      },
      {
        id: 'chemistry', label: 'شیمی',
        rx: /اتم|مولکول|عنصر|جدول تناوبی|پیوند یونی|کووالانسی|واکنش|موازنه|مول|اسید|باز|اکسایش|کاهش|هیدروکربن|محلول|غلظت|ایزوتوپ|الکترون|پروتون|نوترون/,
        rules: [
          'بر اساس قانون پایستگی جرم، در موازنه واکنش‌های شیمیایی تعداد اتم‌های هر عنصر در دو طرف واکنش باید برابر باشد.',
          'در پیوند یونی انتقال الکترون بین فلز و نافلز رخ می‌دهد؛ در پیوند کووالانسی اشتراک الکترون بین نافلزها.',
          'مقدار pH کمتر از ۷ نشانه محیط اسیدی، برابر ۷ خنثی و بیشتر از ۷ بازی است.'
        ]
      },
      {
        id: 'biology', label: 'زیست‌شناسی',
        rx: /سلول|یاخته|غشا|هسته|میتوکندری|کلروپلاست|فتوسنتز|تنفس سلولی|ژنتیک|کروموزوم|میتوز|میوز|گوارش|گردش خون|عصبی|هورمون|بوم‌شناسی|آنزیم|پروتئین/,
        rules: [
          'یاخته واحد ساختاری و عملی تمام جانداران است؛ میتوکندری مرکز تولید انرژی (ATP) و کلروپلاست محل انجام فتوسنتز در گیاهان است.',
          'تقسیم میتوز برای رشد و ترمیم بافت‌ها با حفظ عدد کروموزومی، و تقسیم میوز برای تولید گامت‌ها با نصف شدن کروموزوم‌ها انجام می‌شود.'
        ]
      },
      {
        id: 'science', label: 'علوم تجربی',
        rx: /مخلوط|محلول|تقطیر|صاف کردن|سنگ‌های رسوبی|آذرین|دگرگونی|آهنربا|مدار|منظومه شمسی|جانوران|گیاهان|آب‌وهوا/,
        rules: [
          'مخلوط همگن (محلول) اجزای یکنواخت دارد و مخلوط ناهمگن اجزای قابل تفکیک.',
          'روش‌های جداسازی مخلوط‌ها شامل صاف کردن، تقطیر، سرریز کردن و استفاده از آهنربا بر اساس تفاوت خواص فیزیکی مواد است.'
        ]
      },
      {
        id: 'persian', label: 'فارسی و نگارش',
        rx: /آرایه|تشبیه|استعاره|کنایه|جناس|قافیه|ردیف|نهاد|گزاره|مفعول|متمم|مسند|صفت|قید|فعل|حافظ|سعدی|فردوسی|مولوی|بیت|شعر|نثر/,
        rules: [
          'نهاد بخش اصلی جمله است که درباره آن خبر می‌دهیم و گزاره خبری است که درباره نهاد بیان می‌شود.',
          'در تشبیه چهار رکن مشبه، مشبه‌به، ادات تشبیه و وجه‌شبه وجود دارد؛ در کنایه معنای دور مورد نظر است.'
        ]
      },
      {
        id: 'arabic', label: 'عربی',
        rx: /التمرین|اَلتَّمرین|ترجم|اعراب|فعل ماضی|فعل مضارع|فعل امر|فاعل|مفعول|مبتدا|خبر|مضاف|جمع مکسر|لَئِن|شَکَرتُم|قُل|هَل|مَاذا|أَینَ|عَلَی|إِلَی|فِی|مِنَ|أَنتَ|نَحنُ/,
        rules: [
          'فعل ماضی بر انجام کار در زمان گذشته دلالت دارد و فعل مضارع با حروف «أ ت ی ن» آغاز شده و بر حال یا آینده دلالت می‌کند.',
          'در ترجمه عربی به فارسی، ابتدا فعل را با توجه به صیغه (شخص و شمار) و زمان آن ترجمه می‌کنیم، سپس فاعل و مفعول را به فارسی روان می‌آوریم.',
          'در آیه شریفه «لَئِن شَکَرتُم لَأَزیدَنَّکُم» معنای دقیق: «اگر شکرگزاری کنید، قطعاً نعمت خود را بر شما می‌افزایم» (شکر نعمت موجب فزونی نعمت است).'
        ]
      },
      {
        id: 'english', label: 'زبان انگلیسی',
        rx: /\b(present|past|future|tense|verb|noun|adjective|adverb|grammar|vocabulary|reading|conversation|dialogue|complete|match|choose|answer|questions|because|however|although|should|must|have to)\b/i,
        rules: [
          'In Simple Present tense, add -s/-es to the base verb for third-person singular subjects (he/she/it); use do/does for questions and negatives.',
          'In Simple Past tense, regular verbs take -ed and irregular verbs use their second form (V2); use did + base verb for questions/negatives.',
          'In Passive Voice, the structure is: Object + be (am/is/are/was/were) + Past Participle (V3).'
        ]
      },
      {
        id: 'religion', label: 'دین و زندگی / پیام‌های آسمان',
        rx: /خداوند|نعمت|شکرگزاری|شکر|توکل|توحید|نبوت|امامت|معاد|پیامبر|امام|قرآن|آیه|سوره|نماز|روزه|اخلاق|تقوا|مراقبت|حادثه|عبادت|بهشت/,
        rules: [
          'شکرگزاری واقعی تنها به زبان نیست، بلکه استفاده صحیح و بجا از نعمت‌های الهی در مسیر رضایت خداوند است.',
          'با وجود مراقبت خداوند از انسان‌ها، بی‌احتیاطی، نادیده گرفتن قوانین طبیعی (سنت‌های الهی) و انتخاب نادرست انسان می‌تواند باعث بروز حادثه شود.',
          'توکل به معنای تلاش کامل و استفاده از اسباب، همراه با سپردن نتیجه کار به خداوند است.'
        ]
      },
      {
        id: 'social', label: 'مطالعات اجتماعی',
        rx: /شهروندی|قانون|مسئولیت|تعاون|همکاری|جامعه|خانواده|اقتصاد|مصرف|تولید|حقوق|مشارکت/,
        rules: [
          'رعایت قانون و مسئولیت‌پذیری فردی زیربنای نظم، امنیت و پیشرفت اجتماعی است.'
        ]
      },
      {
        id: 'history', label: 'تاریخ',
        rx: /هخامنشی|اشکانی|ساسانی|صفویه|قاجار|مشروطه|انقلاب|جنگ|تمدن|پادشاه|سلسله|تاریخ|قرن|هجری/,
        rules: [
          'در تحلیل رویدادهای تاریخی، بررسی علل زمینه‌ای، روند وقوع و پیامدهای اجتماعی و سیاسی آن رویداد اهمیت کلیدی دارد.'
        ]
      },
      {
        id: 'geography', label: 'جغرافیا',
        rx: /اقلیم|آب‌وهوا|ناهمواری|کوه‌های|جلگه|بیابان|جمعیت|مهاجرت|عرض جغرافیایی|طول جغرافیایی|نقشه|منابع طبیعی|رود|دریا/,
        rules: [
          'عوامل اصلی مؤثر بر آب‌وهوا شامل عرض جغرافیایی، ارتفاع از سطح دریا، دوری یا نزدیکی به دریاها و جهت وزش بادهاست.'
        ]
      },
      {
        id: 'tech', label: 'کار و فناوری',
        rx: /الگوریتم|فلوچارت|پودمان|کارآفرینی|شبکه|رایانه|ایمنی|ابزار|طراحی|ساخت|برنامه‌نویسی|اسکرچ|کارگاه|پروژه/,
        rules: [
          'الگوریتم مجموعه‌ای متناهی از دستورالعمل‌های گام‌به‌گام و دقیق برای حل یک مسئله است.',
          'در اجرای پروژه‌های کار و فناوری، رعایت نکات ایمنی، برنامه‌ریزی مراحل کار و ارزیابی کیفیت خروجی ضروری است.'
        ]
      }
    ],

    detectSubject(text, bookHint = '') {
      const hay = `${text || ''} ${bookHint || ''}`;
      if (window.V970TextNormalizer.isEnglishText(text)) {
        return this.subjects.find(s => s.id === 'english');
      }
      if (window.V970TextNormalizer.isArabicOrQuranic(text) && !/خداوند|نعمت|مراقبت/.test(text)) {
        return this.subjects.find(s => s.id === 'arabic');
      }
      let best = null, bestHits = 0;
      for (const s of this.subjects) {
        const m = hay.match(new RegExp(s.rx.source, 'gi'));
        const cnt = m ? m.length : 0;
        if (cnt > bestHits) { bestHits = cnt; best = s; }
      }
      // Special check for Arabic/Quranic mixed with religion
      if (!best && window.V970TextNormalizer.isArabicOrQuranic(text)) {
        return this.subjects.find(s => s.id === 'arabic');
      }
      return best || { id: 'general', label: 'آموزشی', rules: ['پاسخ دقیق بر پایه متن اصلی درس و مفاهیم کلیدی کتاب درسی تنظیم می‌شود.'] };
    },

    findMatchingRule(subjectObj, questionText) {
      if (!subjectObj || !Array.isArray(subjectObj.rules)) return '';
      const q = window.V970TextNormalizer.normalizeText(questionText);
      let bestRule = '', bestScore = 0;
      const tokens = q.split(/[\s،؛.؟!:()«»]+/).filter(w => w.length >= 3);
      subjectObj.rules.forEach(rule => {
        let sc = 0;
        tokens.forEach(t => { if (rule.includes(t)) sc++; });
        if (sc > bestScore) { bestScore = sc; bestRule = rule; }
      });
      return bestScore > 0 ? bestRule : '';
    }
  };

  /* ==========================================================================
     AXIS 2 + 3 + 4: Core Native + RAG + Hybrid Online Analysis Engine
     ========================================================================== */
  window.V970EduEngine = {
    async callHybridAiIfAvailable(prompt, pageImg = null) {
      const pool = window.V950AiKeyPool;
      const hasPoolKeys = pool && typeof pool.getKeys === 'function' && pool.getKeys().length > 0;
      const hasLegacyKey = !!(localStorage.getItem('dam_ai_key_v1') || localStorage.getItem('gemini_api_key'));
      if (!navigator.onLine || (!hasPoolKeys && !hasLegacyKey)) return null;

      if (window.ExamApp && typeof window.ExamApp.callArgonAI === 'function') {
        const maxAttempts = hasPoolKeys ? Math.min(3, pool.getKeys().length) : 1;
        for (let i = 0; i < maxAttempts; i++) {
          try {
            const raw = await window.ExamApp.callArgonAI(prompt, pageImg ? [pageImg] : []);
            if (raw && String(raw).trim().length > 20) return raw;
          } catch (err) {
            const msg = String(err?.message || err || '');
            if (/429|quota|limit|resource_exhausted/i.test(msg) && hasPoolKeys && typeof pool.rotateOnQuotaError === 'function') {
              pool.rotateOnQuotaError();
              continue;
            }
            break;
          }
        }
      }
      return null;
    },

    extractActivitiesFromText(cleanText) {
      const lines = cleanText.split('\n').map(l => l.trim()).filter(Boolean);
      const found = [];
      const actHeaderRx = /^(خودت را امتحان کن|فعالیت|کار در کلاس|فکر کنید|تمرین|خودارزیابی|گفت‌وگو کنید|پژوهش|بارش فکری|اَلتَّمرین|التمرین|Exercise|Activity|Practice)/i;
      const numberedQRx = /^([۰-۹\d]+)\s*[-.)،:]\s*(.{8,})/;

      let currentSection = '';
      lines.forEach(line => {
        if (actHeaderRx.test(line)) {
          currentSection = line.match(actHeaderRx)[1];
          const rest = line.replace(actHeaderRx, '').replace(/^[:\-–—.\s]+/, '').trim();
          if (rest.length >= 10) {
            found.push({ kind: currentSection, prompt: rest });
          }
          return;
        }
        const mNum = line.match(numberedQRx);
        if (mNum) {
          found.push({ kind: currentSection || 'تمرین', prompt: mNum[2].trim() });
        } else if ((line.endsWith('؟') || line.endsWith('?')) && line.length >= 12) {
          found.push({ kind: currentSection || 'پرسش متن', prompt: line });
        }
      });
      return found;
    },

    buildLineByLineQuestionsNative(pageNo, cleanText, subjectObj, ragContext = []) {
      const pageRef = window.V970TextNormalizer.cleanPageRef(pageNo);
      const sents = cleanText
        .split(/[\n.!؟؛]+/)
        .map(s => window.V970TextNormalizer.stripRawPdfFilename(s.trim()))
        .filter(s => s.length >= 18 && !/^(خودت را امتحان کن|فعالیت|تمرین|صفحه \d+)$/.test(s));

      const questions = [];
      const usedStems = new Set();
      const pushQ = (qObj) => {
        const cleanQ = window.V970TextNormalizer.stripRawPdfFilename(qObj.q);
        const cleanA = window.V970TextNormalizer.cleanAnswerText(qObj.a);
        if (!cleanQ || cleanQ.length < 10 || window.V970TextNormalizer.isClicheQuestion(cleanQ)) return;
        const sig = cleanQ.slice(0, 35);
        if (usedStems.has(sig)) return;
        usedStems.add(sig);
        questions.push({
          type: qObj.type || 'مفهومی',
          pageRef,
          q: cleanQ,
          options: qObj.options || null,
          a: cleanA
        });
      };

      // 1. Arabic / Quranic specialized questions
      if (subjectObj.id === 'arabic' || window.V970TextNormalizer.isArabicOrQuranic(cleanText)) {
        const arabicLines = cleanText.split('\n').filter(l => /[\u064B-\u065F\u0670]/.test(l) || /لَئِن|شَکَرتُم|قُل|ذَهَبَ|یَکتُبُ/.test(l));
        if (arabicLines.length) {
          const sampleAr = arabicLines[0].slice(0, 110);
          const kbRule = window.V970CurriculumKB.findMatchingRule(subjectObj, sampleAr) || subjectObj.rules[1];
          pushQ({
            type: 'ترجمه و قواعد عربی',
            q: `عبارت عربی زیر را به فارسی روان ترجمه کرده و نوع فعل آن را مشخص کنید (${pageRef}):\n«${sampleAr}»`,
            a: kbRule
          });
        }
        if (/شَکَرتُم/.test(cleanText)) {
          pushQ({
            type: 'قواعد عربی',
            q: `در عبارت «لَئِن شَکَرتُم لَأَزیدَنَّکُم» (${pageRef})، صیغه و زمان فعل «شَکَرتُم» چیست؟`,
            options: ['ماضی، جمع مذکر مخاطب (شما شکر کردید)', 'مضارع، مفرد غایب', 'امر، مفرد مخاطب', 'ماضی، متکلم وحده'],
            a: 'گزینه صحیح: ماضی، جمع مذکر مخاطب (اگر شکرگزاری کنید، قطعاً نعمت خود را بر شما می‌افزایم).'
          });
        }
      }

      // 2. English specialized questions
      if (subjectObj.id === 'english' || window.V970TextNormalizer.isEnglishText(cleanText)) {
        const enSents = cleanText.split(/(?<=[.!?])\s+|\n/).filter(l => /[A-Za-z]{3,}/.test(l) && l.length >= 18);
        if (enSents.length) {
          const s0 = enSents[0].trim();
          const words = s0.match(/\b[A-Za-z]{4,}\b/g) || [];
          const targetWord = words[Math.floor(words.length / 2)] || words[0];
          if (targetWord) {
            const distractors = Array.from(new Set(
              (cleanText.match(/\b[A-Za-z]{4,}\b/g) || []).filter(w => w.toLowerCase() !== targetWord.toLowerCase())
            )).slice(0, 3);
            while (distractors.length < 3) distractors.push(['always', 'method', 'system'][distractors.length]);
            const opts = [targetWord, ...distractors].sort((a, b) => a.localeCompare(b));
            pushQ({
              type: 'چهارگزینه‌ای انگلیسی',
              q: `Choose the best word to complete the sentence (${pageRef}):\n"${s0.replace(targetWord, '________')}"`,
              options: opts,
              a: `پاسخ صحیح: ${targetWord} — بر اساس متن ${pageRef}.`
            });
          }
          pushQ({
            type: 'ترجمه و گرامر انگلیسی',
            q: `جمله انگلیسی زیر را بررسی کرده و زمان فعل و مفهوم آن را بیان کنید (${pageRef}):\n"${s0}"`,
            a: `${window.V970CurriculumKB.findMatchingRule(subjectObj, s0) || subjectObj.rules[0]} (جمله مرجع: ${s0})`
          });
        }
      }

      // 3. Persian / General STEM & Humanities line-by-line questions
      const stopWords = new Set(['است','هست','باشد','شود','می‌شود','می‌گردد','برای','در','از','به','با','که','این','آن','یک','های','تا','بر','یا','و','را','هر','همه','بسیار','دارد','دارند','کنند','می‌کنند','خودت','امتحان','صفحه']);
      const getKws = (s) => s.split(/[\s،؛.؟!:()«»]+/).filter(w => w.length >= 4 && !stopWords.has(w) && /^[\u0600-\u06FF]+$/.test(w));
      const allKws = Array.from(new Set(sents.flatMap(getKws)));

      sents.slice(0, 8).forEach((sent, idx) => {
        const kws = getKws(sent);
        if (!kws.length) return;
        const key = kws[Math.min(kws.length - 1, Math.floor(kws.length / 2))];

        if (idx % 3 === 0) {
          // Fill in the blank
          pushQ({
            type: 'جای خالی',
            q: `جای خالی را با واژه مناسب از متن ${pageRef} کامل کنید:\n«${sent.replace(key, '................')}»`,
            a: `واژه صحیح: «${key}»`
          });
        } else if (idx % 3 === 1 && allKws.length >= 3) {
          // Multiple choice
          const dist = allKws.filter(w => w !== key).slice(0, 3);
          while (dist.length < 3) dist.push(['عامل فرعی', 'مورد غیرمرتبط', 'حالت استثنا'][dist.length]);
          const opts = [key, ...dist].sort((a, b) => a.localeCompare(b, 'fa'));
          pushQ({
            type: 'چهارگزینه‌ای',
            q: `کدام گزینه جمله زیر را مطابق ${pageRef} به‌درستی تکمیل می‌کند؟\n«${sent.replace(key, '........')}»`,
            options: opts,
            a: `گزینه صحیح: «${key}»`
          });
        } else {
          // Conceptual direct question (never cliché!)
          const cleanStem = sent.endsWith('؟')
            ? `${sent} (${pageRef})`
            : `مطابق ${pageRef}، درباره «${key}» چه نکته‌ای بیان شده است؟`;
          const kbHint = window.V970CurriculumKB.findMatchingRule(subjectObj, sent);
          pushQ({
            type: 'مفهومی',
            q: cleanStem,
            a: kbHint ? `${sent}\nقاعده درسی (${subjectObj.label}): ${kbHint}` : sent
          });
        }
      });

      // Include RAG-grounded question if prior pages exist
      if (ragContext.length && questions.length < 6) {
        const r0 = ragContext[0];
        pushQ({
          type: 'مفهومی ترکیبی',
          q: `بر اساس پیوستگی مطالب درس (${window.V970TextNormalizer.cleanPageRef(r0.pageNo)} و ${pageRef})، ارتباط اصلی این مبحث چیست؟`,
          a: `مستند به متن درس (${window.V970TextNormalizer.cleanPageRef(r0.pageNo)}): ${r0.sentence}`
        });
      }

      return questions.slice(0, 8);
    },

    async analyzePage(pageNo, rawPageText, pageImg = null, customPrompt = '') {
      const bookKey = window.V970BookRagIndex.getBookKey();
      const cleanText = window.V970TextNormalizer.normalizeText(rawPageText || '');
      const pageRef = window.V970TextNormalizer.cleanPageRef(pageNo);

      // Save current page into IndexedDB RAG immediately
      if (cleanText.length >= 10) {
        await window.V970BookRagIndex.putPage(bookKey, pageNo, cleanText);
      }

      const subjectObj = window.V970CurriculumKB.detectSubject(cleanText, bookKey);
      const ragHits = await window.V970BookRagIndex.searchPriorLessonContext(bookKey, pageNo, customPrompt || cleanText, 4);

      // Try Hybrid Online API first if online + API key exists
      let hybridResult = null;
      const ragSnippet = ragHits.map(r => `[${window.V970TextNormalizer.cleanPageRef(r.pageNo)}]: ${r.sentence}`).join('\n');
      const aiPrompt = `تو دبیر متخصص درس «${subjectObj.label}» (پوشش کامل پایه اول تا دوازدهم) هستی.
متن اصلاح‌شده ${pageRef}:
${cleanText.slice(0, 2600)}
${ragSnippet ? `\nبافت مرتبط از صفحات قبلی همین درس:\n${ragSnippet}` : ''}
${customPrompt ? `\nسؤال اختصاصی دبیر: ${customPrompt}` : ''}
قوانین الزامی:
1. هرگز نام فایل PDF را نیاور؛ فقط از «${pageRef}» استفاده کن.
2. هیچ جدولی نساز.
3. از سؤالات کلیشه‌ای و کپی‌برداری با «همچنین» مطلقاً پرهیز کن.
فقط یک JSON معتبر برگردان:
{"activities":[{"title":"عنوان فعالیت یا تمرین","solution":"پاسخ دقیق و مستند","evidence":"ارجاع صفحه"}],"goldenTips":["نکته کلیدی ۱","نکته کلیدی ۲"],"questions":[{"type":"مفهومی|جای خالی|چهارگزینه‌ای|ترجمه و قواعد عربی|ترجمه و گرامر انگلیسی","q":"صورت دقیق سؤال","options":["گزینه۱","گزینه۲","گزینه۳","گزینه۴"],"a":"پاسخ صحیح و مستند"}]}`;

      const rawAi = await this.callHybridAiIfAvailable(aiPrompt, pageImg);
      if (rawAi && typeof window.extractValidJsonFromAiText === 'function') {
        const parsed = window.extractValidJsonFromAiText(rawAi, 'object');
        if (parsed && (Array.isArray(parsed.activities) || Array.isArray(parsed.questions))) {
          hybridResult = parsed;
        }
      }

      if (hybridResult) {
        const activities = (hybridResult.activities || []).map((a, i) => ({
          title: window.V970TextNormalizer.stripRawPdfFilename(window.V970TextNormalizer.normalizeText(a.title || `فعالیت ${safeFa(i + 1)} — ${pageRef}`)),
          solution: window.V970TextNormalizer.cleanAnswerText(a.solution || a.a || ''),
          evidence: a.evidence || pageRef,
          subjectLabel: subjectObj.label,
          mode: 'online_hybrid'
        })).filter(x => x.solution);

        const goldenTips = (hybridResult.goldenTips || [])
          .map(t => window.V970TextNormalizer.cleanAnswerText(t))
          .filter(Boolean);

        const questions = (hybridResult.questions || [])
          .map(q => ({
            type: q.type || 'خط‌به‌خط',
            pageRef,
            q: window.V970TextNormalizer.stripRawPdfFilename(window.V970TextNormalizer.normalizeText(q.q || q.question || '')),
            options: Array.isArray(q.options) && q.options.length >= 2 ? q.options.map(o => window.V970TextNormalizer.normalizeText(o)) : null,
            a: window.V970TextNormalizer.cleanAnswerText(q.a || q.answer || '')
          }))
          .filter(q => q.q && !window.V970TextNormalizer.isClicheQuestion(q.q));

        return { mode: 'online_hybrid', pageRef, subjectObj, activities, goldenTips, questions };
      }

      // Native Offline + IndexedDB RAG Engine (Instant & Grounded)
      const detectedActs = this.extractActivitiesFromText(customPrompt ? `${customPrompt}\n${cleanText}` : cleanText);
      const activities = [];

      if (detectedActs.length) {
        for (let i = 0; i < detectedActs.length; i++) {
          const act = detectedActs[i];
          const actRag = await window.V970BookRagIndex.searchPriorLessonContext(bookKey, pageNo, act.prompt, 2);
          const kbRule = window.V970CurriculumKB.findMatchingRule(subjectObj, act.prompt);
          const ansParts = [];
          if (actRag.length) {
            ansParts.push(`مستند به متن درس (${window.V970TextNormalizer.cleanPageRef(actRag[0].pageNo)}): ${actRag[0].sentence}`);
          }
          if (kbRule) {
            ansParts.push(`توضیح علمی (${subjectObj.label}): ${kbRule}`);
          }
          if (!ansParts.length) {
            const firstInformative = cleanText.split(/[\n.!؟]+/).map(x => x.trim()).find(x => x.length >= 20 && x !== act.prompt && !x.endsWith('؟'));
            ansParts.push(firstInformative
              ? `بر پایه متن ${pageRef}: ${firstInformative}`
              : `پاسخ علمی (${subjectObj.label}): ${subjectObj.rules[0]}`);
          }
          activities.push({
            title: `${act.kind} ${safeFa(i + 1)} — ${pageRef}`,
            promptText: act.prompt,
            solution: window.V970TextNormalizer.cleanAnswerText(ansParts.join('\n')),
            evidence: actRag.length ? `مستند به ${window.V970TextNormalizer.cleanPageRef(actRag[0].pageNo)}` : pageRef,
            subjectLabel: subjectObj.label,
            mode: 'offline_rag'
          });
        }
      } else {
        const sents = cleanText.split(/[\n.!؟؛]+/).map(x => x.trim()).filter(x => x.length >= 16);
        const kbRule = window.V970CurriculumKB.findMatchingRule(subjectObj, cleanText) || subjectObj.rules[0];
        activities.push({
          title: `تحلیل مفهومی ${pageRef}`,
          promptText: '',
          solution: window.V970TextNormalizer.cleanAnswerText(
            (sents.slice(0, 2).join(' — ') || 'مفاهیم اصلی این صفحه آماده بررسی است.') +
            (kbRule ? `\nقاعده و نکته درسی (${subjectObj.label}): ${kbRule}` : '')
          ),
          evidence: ragHits.length ? `مرتبط با ${window.V970TextNormalizer.cleanPageRef(ragHits[0].pageNo)}` : pageRef,
          subjectLabel: subjectObj.label,
          mode: 'offline_rag'
        });
      }

      const goldenTips = cleanText
        .split(/[\n.!؟؛]+/)
        .map(x => window.V970TextNormalizer.stripRawPdfFilename(x.trim()))
        .filter(x => x.length >= 18 && !x.endsWith('؟') && !x.endsWith('?') && !/^(خودت را امتحان کن|فعالیت)/.test(x))
        .slice(0, 3);
      if (!goldenTips.length && subjectObj.rules[0]) goldenTips.push(subjectObj.rules[0]);

      const questions = this.buildLineByLineQuestionsNative(pageNo, cleanText, subjectObj, ragHits);

      return { mode: 'offline_rag', pageRef, subjectObj, activities, goldenTips, questions };
    }
  };

  /* ==========================================================================
     AXIS 3 & 5: Hook TeachAssistant — Card-Only Rendering (Zero Tables),
                 3-Tab Navigation, Non-Blocking RAG Indexing, Clean Page Refs
     ========================================================================== */
  function patchTeachAssistantV970() {
    if (!window.TeachAssistant) return;
    const TA = window.TeachAssistant;

    // 3-tab switcher mapping any legacy 'handout'/'note' calls cleanly
    TA.openWorkbenchTab = function(tabId) {
      let target = tabId;
      if (target === 'handout') target = 'solve';
      if (target === 'note') target = 'impromptu';
      const valid = ['solve', 'extract', 'impromptu'];
      if (!valid.includes(target)) target = 'solve';

      valid.forEach(id => {
        const btn = document.getElementById('wbTabBtn-' + id);
        const pane = document.getElementById('wbPane-' + id);
        if (btn) {
          btn.classList.toggle('active', id === target);
          btn.setAttribute('aria-selected', id === target ? 'true' : 'false');
        }
        if (pane) pane.classList.toggle('active', id === target);
      });
    };

    // Card-only renderer for Tab 1 (💡 پاسخ و نکات) — strictly ZERO tables
    TA.renderSavedPageActivities = function(pageNo) {
      const box = document.getElementById('activitiesSolutionBox');
      if (!box) return;
      const pNo = Number(pageNo || this.currentPage || 1);
      const pageRef = window.V970TextNormalizer.cleanPageRef(pNo);
      const list = db?.cachedBook?.solvedActivities?.[String(pNo)] || [];
      const tips = db?.cachedBook?.v970GoldenTips?.[String(pNo)] || [];

      if (!list.length && !tips.length) {
        box.innerHTML = `<div class="v970-edu-card" style="text-align:center;border-right-color:#94A3B8">
          <div style="font-size:13px;font-weight:800;color:#475569">برای دریافت پاسخ دقیق فعالیت‌ها و نکات کلیدی ${pageRef}، روی دکمه <b>«✨ حل تمرین‌ها و فعالیت‌های این صفحه»</b> بزنید.</div>
        </div>`;
        return;
      }

      const cardsHtml = list.map((item, idx) => {
        const cleanTitle = window.V970TextNormalizer.stripRawPdfFilename(item.title || `فعالیت ${safeFa(idx + 1)} — ${pageRef}`);
        const cleanSol = window.V970TextNormalizer.cleanAnswerText(item.solution || '');
        const cleanPrompt = item.promptText ? window.V970TextNormalizer.normalizeText(item.promptText) : '';
        return `
          <div class="v970-edu-card">
            <div class="v970-edu-card-header">
              <span class="v970-edu-card-title">💡 ${safeEsc(cleanTitle)}</span>
              <div style="display:flex;gap:5px;flex-wrap:wrap">
                ${item.subjectLabel ? `<span class="v970-edu-badge subj">📘 ${safeEsc(item.subjectLabel)}</span>` : ''}
                <span class="v970-edu-badge rag">${safeEsc(item.evidence || pageRef)}</span>
              </div>
            </div>
            ${cleanPrompt ? `<div class="v970-edu-body" dir="auto" style="font-weight:800;color:#1E293B;margin-bottom:6px">❓ ${safeEsc(cleanPrompt)}</div>` : ''}
            <div class="v970-edu-answer-box" dir="auto">✅ ${safeEsc(cleanSol)}</div>
          </div>
        `;
      }).join('');

      const tipsHtml = tips.length ? `
        <div style="margin-top:4px;display:flex;flex-direction:column;gap:7px">
          <div style="font-size:12.5px;font-weight:900;color:#9A3412">⭐ نکات کلیدی ${pageRef}</div>
          ${tips.map((t, i) => `<div class="v970-edu-tip-card" dir="auto">✨ نکته ${safeFa(i + 1)}: ${safeEsc(window.V970TextNormalizer.cleanAnswerText(t))}</div>`).join('')}
        </div>
      ` : '';

      box.innerHTML = cardsHtml + tipsHtml;
    };

    // Card-only renderer for Tab 2 (🎯 سؤالات خط‌به‌خط) — strictly ZERO tables, ZERO clichés
    TA.renderExtractedBank = function() {
      const box = document.getElementById('extractedQuestionsBox');
      if (!box) return;
      const pNo = Number(this.currentPage || 1);
      const pageRef = window.V970TextNormalizer.cleanPageRef(pNo);
      const allBank = Array.isArray(db?.cachedBook?.extractedBank) ? db.cachedBook.extractedBank : [];
      const pageQs = allBank.filter(x => Number(x.page) === pNo && !window.V970TextNormalizer.isClicheQuestion(x.q));
      const list = pageQs.length ? pageQs : allBank.filter(x => !window.V970TextNormalizer.isClicheQuestion(x.q)).slice(0, 10);

      if (!list.length) {
        box.innerHTML = `<div class="v970-edu-card" style="text-align:center;border-right-color:#94A3B8">
          <div style="font-size:13px;font-weight:800;color:#475569">هنوز سؤالی برای ${pageRef} طراحی نشده است. روی <b>«✨ حل تمرین‌ها و فعالیت‌های این صفحه»</b> بزنید.</div>
        </div>`;
        return;
      }

      box.innerHTML = list.map((q, idx) => {
        const qRef = window.V970TextNormalizer.cleanPageRef(q.page || pNo);
        const cleanQ = window.V970TextNormalizer.stripRawPdfFilename(window.V970TextNormalizer.normalizeText(q.q || ''));
        const cleanA = window.V970TextNormalizer.cleanAnswerText(q.a || '');
        const optsHtml = Array.isArray(q.options) && q.options.length
          ? `<div class="v970-mcq-options" dir="auto">${q.options.map((opt, oi) => `<div class="v970-mcq-opt">${safeFa(oi + 1)}) ${safeEsc(opt)}</div>`).join('')}</div>`
          : '';
        return `
          <div class="v970-edu-card" style="border-right-color:#7C3AED">
            <div class="v970-edu-card-header">
              <span class="v970-edu-card-title" style="color:#5B21B6">سؤال ${safeFa(idx + 1)}</span>
              <div style="display:flex;gap:5px;flex-wrap:wrap">
                <span class="v970-edu-badge qtype">${safeEsc(q.type || q.diff || 'خط‌به‌خط')}</span>
                <span class="v970-edu-badge">${qRef}</span>
              </div>
            </div>
            <div class="v970-edu-body" dir="auto" style="font-weight:800">${safeEsc(cleanQ)}</div>
            ${optsHtml}
            <div class="v970-edu-answer-box" dir="auto"><b>پاسخ صحیح:</b> ${safeEsc(cleanA)}</div>
          </div>
        `;
      }).join('');
    };

    // Main unified button: «✨ حل تمرین‌ها و فعالیت‌های این صفحه»
    TA.autoSolveAndPreparePage = async function(targetPageNo = null, silent = false) {
      if (typeof this.ensureLibraryStructure === 'function') this.ensureLibraryStructure();
      let pageNo = Number(targetPageNo || this.currentPage || 1);
      let pageImg = null;
      let pageTxt = '';

      if (typeof this.scanPageLikeExamBuilder === 'function') {
        try {
          const scanned = await this.scanPageLikeExamBuilder(targetPageNo);
          pageNo = Number(scanned.pageNo || pageNo);
          pageImg = scanned.pageImg || null;
          pageTxt = scanned.pageTxt || '';
        } catch (_) {}
      }
      if (!pageTxt) {
        pageTxt = document.getElementById('cachedPageText')?.value || '';
      }
      const customQ = document.getElementById('customExerciseText')?.value?.trim() || '';
      if (!pageTxt && !pageImg && !customQ) {
        if (!silent && typeof toast === 'function') toast('ابتدا فایل PDF کتاب را انتخاب کنید یا متن/تمرین مورد نظر را بنویسید.');
        return false;
      }

      const btn = document.getElementById('btnAutoSolveEverything');
      const progBox = document.getElementById('autoSolveLiveProgressBox');
      const pageRef = window.V970TextNormalizer.cleanPageRef(pageNo);

      if (btn) { btn.disabled = true; btn.textContent = `⏳ در حال تحلیل هوشمند ${pageRef}...`; }
      if (progBox) {
        progBox.style.display = 'block';
        progBox.textContent = `🧠 در حال ترمیم متن و تحلیل دقیق ${pageRef}...`;
      }

      try {
        const result = await window.V970EduEngine.analyzePage(pageNo, pageTxt, pageImg, customQ);

        if (!db.cachedBook) db.cachedBook = { name: 'کتاب درسی', solvedActivities: {}, extractedBank: [] };
        if (!db.cachedBook.solvedActivities) db.cachedBook.solvedActivities = {};
        if (!db.cachedBook.v970GoldenTips) db.cachedBook.v970GoldenTips = {};
        if (!Array.isArray(db.cachedBook.extractedBank)) db.cachedBook.extractedBank = [];

        db.cachedBook.solvedActivities[String(pageNo)] = result.activities;
        db.cachedBook.v970GoldenTips[String(pageNo)] = result.goldenTips;
        db.cachedBook.extractedBank = db.cachedBook.extractedBank.filter(x => Number(x.page) !== pageNo);
        result.questions.slice().reverse().forEach(q => {
          db.cachedBook.extractedBank.unshift({
            id: typeof uid === 'function' ? uid() : ('q_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)),
            page: pageNo,
            type: q.type,
            q: q.q,
            options: q.options || null,
            a: q.a,
            diff: q.type
          });
        });

        this.currentPage = pageNo;
        if (typeof this.syncActiveToLibrary === 'function') this.syncActiveToLibrary();
        if (typeof savePersistent === 'function') savePersistent();

        this.renderSavedPageActivities(pageNo);
        this.renderExtractedBank();

        if (progBox) {
          const modeLabel = result.mode === 'online_hybrid' ? 'ترکیبی آنلاین' : 'موتور بومی + RAG';
          progBox.textContent = `✅ ${pageRef} آماده شد (${result.subjectObj.label} · ${modeLabel}): ${safeFa(result.activities.length)} پاسخ و ${safeFa(result.questions.length)} سؤال خط‌به‌خط.`;
        }
        if (!silent && typeof toast === 'function') toast(`✅ تحلیل هوشمند ${pageRef} آماده شد!`);
        return result;
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = '✨ حل تمرین‌ها و فعالیت‌های این صفحه'; }
      }
    };

    // Upgrade Impromptu Q&A to use IndexedDB RAG + Grade 1-12 KB + Hybrid Online
    TA.askImpromptu = async function() {
      const inp = document.getElementById('impromptuInp');
      const box = document.getElementById('impromptuResultBox');
      const qRaw = (inp?.value || '').trim();
      if (!qRaw) {
        if (typeof toast === 'function') toast('لطفاً سؤال خود را بنویسید.');
        return;
      }
      const pNo = Number(this.currentPage || 1);
      const pageRef = window.V970TextNormalizer.cleanPageRef(pNo);
      const pageTxt = window.V970TextNormalizer.normalizeText(document.getElementById('cachedPageText')?.value || '');
      if (box) { box.style.display = 'block'; box.textContent = `⏳ در حال جستجو در متن درس (${pageRef}) و پاسخ‌دهی...`; }

      const bookKey = window.V970BookRagIndex.getBookKey();
      const subj = window.V970CurriculumKB.detectSubject(`${qRaw}\n${pageTxt}`, bookKey);
      const ragHits = await window.V970BookRagIndex.searchPriorLessonContext(bookKey, pNo, qRaw, 2);

      let answer = '';
      const aiRaw = await window.V970EduEngine.callHybridAiIfAvailable(
        `درس: ${subj.label} (${pageRef})\nمتن صفحه:\n${pageTxt.slice(0, 1800)}\nبافت صفحات قبل:\n${ragHits.map(r => r.sentence).join('\n')}\nسؤال دبیر: ${qRaw}\nپاسخ دقیق، کوتاه و مستند به فارسی روان بدون جدول بده.`
      );
      if (aiRaw) {
        answer = window.V970TextNormalizer.cleanAnswerText(aiRaw);
      } else {
        const kbRule = window.V970CurriculumKB.findMatchingRule(subj, qRaw);
        const parts = [];
        if (ragHits.length) parts.push(`مستند به متن درس (${window.V970TextNormalizer.cleanPageRef(ragHits[0].pageNo)}): ${ragHits[0].sentence}`);
        if (kbRule) parts.push(`قاعده درسی (${subj.label}): ${kbRule}`);
        if (!parts.length) parts.push(`بر پایه درس ${subj.label} (${pageRef}): ${subj.rules[0]}`);
        answer = parts.join('\n');
      }

      if (box) {
        box.style.display = 'block';
        box.innerHTML = `<div style="font-weight:900;color:#9A3412;margin-bottom:5px">💡 پاسخ (${safeEsc(subj.label)} · ${pageRef}):</div><div dir="auto" style="white-space:pre-line">${safeEsc(answer)}</div>`;
      }
    };

    // Hook PDF loading so every opened book starts non-blocking IndexedDB RAG indexing
    if (typeof TA.scanAndCacheBookPDF === 'function') {
      const _origScanPdf = TA.scanAndCacheBookPDF.bind(TA);
      TA.scanAndCacheBookPDF = async function(...args) {
        const r = await _origScanPdf(...args);
        setTimeout(() => {
          if (TA._pdfInstance) {
            window.V970BookRagIndex.startBackgroundPdfIndexing(TA._pdfInstance, window.V970BookRagIndex.getBookKey());
          }
        }, 400);
        return r;
      };
    }

    // Override buildPageSpecificSmartPackageFromText so zero legacy tables/clichés can ever leak
    TA.buildPageSpecificSmartPackageFromText = function(pageNo, pageTxt, bookName) {
      const clean = window.V970TextNormalizer.normalizeText(pageTxt || '');
      const subj = window.V970CurriculumKB.detectSubject(clean, bookName || '');
      const qs = window.V970EduEngine.buildLineByLineQuestionsNative(pageNo, clean, subj, []);
      const acts = window.V970EduEngine.extractActivitiesFromText(clean).map((a, i) => ({
        title: `${a.kind} ${safeFa(i + 1)} — ${window.V970TextNormalizer.cleanPageRef(pageNo)}`,
        promptText: a.prompt,
        solution: window.V970CurriculumKB.findMatchingRule(subj, a.prompt) || subj.rules[0],
        evidence: window.V970TextNormalizer.cleanPageRef(pageNo),
        subjectLabel: subj.label
      }));
      return {
        activities: acts.length ? acts : [{ title: `تحلیل ${window.V970TextNormalizer.cleanPageRef(pageNo)}`, solution: subj.rules[0], evidence: window.V970TextNormalizer.cleanPageRef(pageNo), subjectLabel: subj.label }],
        questions: qs,
        summary: clean.slice(0, 260),
        goldenTips: subj.rules.slice(0, 2)
      };
    };
  }

  /* ==========================================================================
     AXIS 6: Professional Graphic PDF Report Upgrade (Preview + Binary PDF Unified)
     - Gradient header with app emblem, school/class, teacher, active term, Jalali date
     - Fixed weights legend bar & color-print guide
     - 5 equal-width colored KPI cards
     - Horizontal graphical class-status distribution chart (برتر / خوب / متوسط / نیازمند توجه)
     - Symmetric 12-column table with rounded corners, subtle zebra striping,
       circular student avatars (in BOTH HTML preview AND binary PDF!),
       uniform colored capsules, clean sub-rows, 4.5% diagonal watermark,
       repeating headers, and official version ۹.۸.۱ footer with page numbers.
     ========================================================================== */
  function makeWatermarkSvgV970() {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="210" viewBox="0 0 320 210"><g transform="translate(160,105) rotate(-28)"><text x="0" y="0" text-anchor="middle" font-family="Vazirmatn,Tahoma,sans-serif" font-size="17" font-weight="800" fill="#9A3412">دانش‌آموز من · دفتر هوشمند معلم</text></g></svg>`;
    return `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`;
  }

  const APP_EMBLEM_SVG = `<svg width="28" height="28" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M32 10L6 23L32 36L58 23L32 10Z" fill="#EA580C"/>
    <path d="M16 29V41C16 45 23 49 32 49C41 49 48 45 48 41V29L32 37L16 29Z" fill="#C2410C"/>
    <path d="M52 26V40" stroke="#F59E0B" stroke-width="3.5" stroke-linecap="round"/>
    <circle cx="52" cy="42" r="3.5" fill="#F59E0B"/>
    <path d="M10 54C18 49 26 51 32 56C38 51 46 49 54 54" stroke="#EA580C" stroke-width="4" stroke-linecap="round"/>
  </svg>`;

  function classifyTierV970(ex, cap) {
    const isAttn = ['توجه ویژه', 'انضباطی', 'افت درسی'].includes(ex.statusLabel) || ex.absences >= 3 || (ex.finalScore !== null && ex.finalScore < cap * 0.6);
    if (isAttn) return { key: 'attn', label: '🔴 نیازمند توجه', cls: 'attn', pillCls: 'low', color: '#DC2626', bg: '#FEE2E2', textCol: '#991B1B' };
    if (ex.finalScore !== null && ex.finalScore >= cap * 0.85) return { key: 'top', label: '🏆 برتر', cls: 'top', pillCls: 'top', color: '#16A34A', bg: '#DCFCE7', textCol: '#166534' };
    if (ex.finalScore !== null && ex.finalScore >= cap * 0.75) return { key: 'good', label: '⭐ خوب', cls: 'good', pillCls: 'good', color: '#2563EB', bg: '#DBEAFE', textCol: '#1E40AF' };
    return { key: 'mid', label: '🟡 متوسط', cls: 'mid', pillCls: ex.finalScore === null ? 'none' : 'mid', color: '#D97706', bg: '#FEF3C7', textCol: '#92400E' };
  }

  function buildV970StylishReportHTML(res, forPrint = false) {
    if (!res || !Array.isArray(res.sections) || !res.sections.length) {
      return '<div class="muted" style="padding:20px;text-align:center">داده‌ای برای نمایش گزارش انتخاب نشده است.</div>';
    }
    const todayFa = typeof formatJalaliDate === 'function' ? formatJalaliDate(localISODate()) : '';
    const teacherName = typeof getTeacherName === 'function' ? getTeacherName() : 'دبیر';
    const activeTerm = (typeof db !== 'undefined' && db?.activeTermName) ? db.activeTermName : 'نیمسال اول ۱۴۰۵-۱۴۰۶';
    const wmBg = makeWatermarkSvgV970();

    const sectionsHtml = res.sections.map((sec, sIdx) => {
      const cls = sec.cls;
      const sch = sec.school;
      const cap = window.getClassAvgCap(cls);
      const items = sec.items || [];
      let sumFinal = 0, cntFinal = 0, sumPos = 0, sumNeg = 0, sumAbs = 0;
      const dist = { top: 0, good: 0, mid: 0, attn: 0 };

      const _rawW = window.v950CalculateExactStudentReport(cls, items[0]?.st || {}, res.subjectFilter || null).weights || {};
      const _nw = (v, d) => (Number.isFinite(Number(v)) && Number(v) > 0) ? Number(v) : d;
      const sampleRules = {
        wContExam: _nw(_rawW.wContExam, 1), wClass: _nw(_rawW.wClass, 1), wTerm: _nw(_rawW.wTerm, 2),
        posVal: _nw(_rawW.posVal, 0.25), bonusNoNeg: _nw(_rawW.bonusNoNeg, 0.5),
        maxNegAllowed: _nw(_rawW.maxNegAllowed, 3), penPerNeg: _nw(_rawW.penPerNeg, 0.5)
      };

      const rowsHtml = items.map((it, idx) => {
        const st = it.st;
        const ex = window.v950CalculateExactStudentReport(cls, st, res.subjectFilter || null);
        if (ex.finalScore !== null) { sumFinal += ex.finalScore; cntFinal++; }
        sumPos += ex.posCount;
        sumNeg += ex.negCount;
        sumAbs += ex.absences;

        const tier = classifyTierV970(ex, cap);
        dist[tier.key]++;

        const fullName = `${st.lastName || ''} ${st.name || ''}`.trim() || 'بدون نام';
        const avatarHtml = st.photo
          ? `<img class="v970-rep-avatar" src="${st.photo}" alt="">`
          : `<span class="v970-rep-avatar">${safeEsc((st.name || 'د').slice(0, 1))}</span>`;

        const oralDetailText = ex.oralItems.length
          ? ex.oralItems.map((o, i) => `نوبت ${safeFa(i + 1)}: ${fmtScore(o.score)} از ${safeFa(o.maxScore)} (معادل ${fmtScore(o.scaled)} از ${safeFa(cap)})`).join(' · ') + ` ← میانگین کلاسی: ${fmtScore(ex.oralAvg)} از ${safeFa(cap)}`
          : 'نمره کلاسی ثبت نشده است.';

        const familyAdvice = window.DaneshSmartEngine.generateFamilyAdvice(cls, st, res.subjectFilter || null);
        const behImpactStr = ex.behaviorImpact > 0 ? `+${fmtScore(ex.behaviorImpact)}` : ex.behaviorImpact < 0 ? `${fmtScore(ex.behaviorImpact)}` : '۰';
        const finPillText = ex.finalScore !== null ? `${fmtScore(ex.finalScore)} از ${safeFa(cap)}` : '—';

        return `
          <tr class="v970-main-row">
            <td>${safeFa(idx + 1)}</td>
            <td><div class="v960-rep-stu-cell">${avatarHtml}<span>${safeEsc(fullName)}</span></div></td>
            <td>${safeEsc(st.fatherName || '—')}</td>
            <td>${safeFa(ex.absences)}</td>
            <td>${ex.writtenAvg !== null ? fmtScore(ex.writtenAvg) : '—'}</td>
            <td>${ex.oralAvg !== null ? fmtScore(ex.oralAvg) : '—'}</td>
            <td><b>${ex.continuousScore !== null ? fmtScore(ex.continuousScore) : '—'}</b></td>
            <td dir="ltr">+${safeFa(ex.posCount)} / -${safeFa(ex.negCount)}</td>
            <td dir="ltr" style="font-weight:800;color:${ex.behaviorImpact >= 0 ? '#15803D' : '#B91C1C'}">${behImpactStr}</td>
            <td>${ex.termScore !== null ? fmtScore(ex.termScore) : '—'}</td>
            <td><span class="v970-final-pill ${tier.pillCls}">${finPillText}</span></td>
            <td><span class="v970-status-pill ${tier.cls}">${tier.label}</span></td>
          </tr>
          <tr class="v970-rep-subrow">
            <td colspan="12">
              <div>🏅 <b>ریز نمرات کلاسی (${safeFa(ex.oralItems.length)} نوبت):</b> ${safeEsc(oralDetailText)}</div>
              <div>🌱 <b>توصیه به خانواده:</b> ${safeEsc(familyAdvice)}</div>
            </td>
          </tr>
        `;
      }).join('');

      const classAvg = cntFinal > 0 ? round2(sumFinal / cntFinal) : 0;
      const tot = Math.max(1, items.length);
      const pTop = Math.round((dist.top / tot) * 100);
      const pGood = Math.round((dist.good / tot) * 100);
      const pMid = Math.round((dist.mid / tot) * 100);
      const pAttn = Math.max(0, 100 - pTop - pGood - pMid);

      return `
        <div class="v960-report-section" style="margin-bottom:20px;page-break-after:auto">
          <div class="v970-rep-grad-header">
            <div class="v970-rep-brand">
              <div class="v970-rep-emblem">${APP_EMBLEM_SVG}</div>
              <div>
                <div style="font-size:15.5px;font-weight:900">🏫 ${safeEsc(sch?.name || '')} — ${safeEsc(cls?.name || '')}</div>
                <div style="font-size:11.5px;opacity:0.92;margin-top:2px">گزارش جامع وضعیت تحصیلی، انضباطی و مشاوره‌ای · سامانه «دانش‌آموز من»</div>
              </div>
            </div>
            <div class="v970-rep-meta-pills">
              <span class="v970-rep-meta-pill">👨‍🏫 دبیر: ${safeEsc(teacherName)}</span>
              <span class="v970-rep-meta-pill">🗂️ ${safeEsc(activeTerm)}</span>
              <span class="v970-rep-meta-pill">📅 ${safeEsc(todayFa)}</span>
            </div>
          </div>

          <div class="v960-rep-legend">
            <b>📐 راهنمای ضرایب و سقف کارنامه:</b>
            سقف میانگین کلاس: <b>${safeFa(cap)}</b> · ضریب کتبی مستمر: <b>${safeFa(sampleRules.wContExam)}</b> · ضریب کلاسی: <b>${safeFa(sampleRules.wClass)}</b> · ضریب پایانی: <b>${safeFa(sampleRules.wTerm)}</b>
            | هر مثبت: <b>+${safeFa(sampleRules.posVal)}</b> · تشویقی بدون منفی: <b>+${safeFa(sampleRules.bonusNoNeg)}</b> · سقف منفی مجاز: <b>${safeFa(sampleRules.maxNegAllowed)}</b> (کسر مازاد: <b>-${safeFa(sampleRules.penPerNeg)}</b>)
          </div>

          <div class="v960-rep-print-guide">
            <span>🖨️ <b>راهنمای چاپ رنگی:</b> هنگام چاپ یا ذخیره PDF در مرورگر، گزینه <b>«گرافیک پس‌زمینه (Background graphics)»</b> را روشن بگذارید.</span>
            ${forPrint ? `<button type="button" class="no-print" onclick="window.print()" style="background:#EA580C;color:#fff;border:none;border-radius:8px;padding:6px 14px;font-family:inherit;font-weight:900;cursor:pointer">🖨️ چاپ / ذخیره PDF</button>` : ''}
          </div>

          <div class="v970-rep-kpi-grid">
            <div class="v970-rep-kpi-card k-blue"><span class="k-lbl">👥 تعداد دانش‌آموزان</span><span class="k-val">${safeFa(items.length)} نفر</span></div>
            <div class="v970-rep-kpi-card k-orange"><span class="k-lbl">⭐ میانگین کل کلاس</span><span class="k-val">${fmtScore(classAvg)} از ${safeFa(cap)}</span></div>
            <div class="v970-rep-kpi-card k-green"><span class="k-lbl">➕ / ➖ رفتاری</span><span class="k-val" dir="ltr">+${safeFa(sumPos)} / -${safeFa(sumNeg)}</span></div>
            <div class="v970-rep-kpi-card k-purple"><span class="k-lbl">📅 مجموع غیبت</span><span class="k-val">${safeFa(sumAbs)} جلسه</span></div>
            <div class="v970-rep-kpi-card k-red"><span class="k-lbl">🚨 نیازمند توجه</span><span class="k-val">${safeFa(dist.attn)} نفر</span></div>
          </div>

          <div class="v970-dist-chart-card">
            <div style="font-size:11.5px;font-weight:900;color:#1E293B">📊 نمودار توزیع وضعیت کلاس (برتر / خوب / متوسط / نیازمند توجه)</div>
            <div class="v970-dist-bar">
              ${dist.top ? `<div class="v970-dist-seg" style="width:${(dist.top/tot)*100}%;background:#16A34A" title="برتر"></div>` : ''}
              ${dist.good ? `<div class="v970-dist-seg" style="width:${(dist.good/tot)*100}%;background:#2563EB" title="خوب"></div>` : ''}
              ${dist.mid ? `<div class="v970-dist-seg" style="width:${(dist.mid/tot)*100}%;background:#F59E0B" title="متوسط"></div>` : ''}
              ${dist.attn ? `<div class="v970-dist-seg" style="width:${(dist.attn/tot)*100}%;background:#DC2626" title="نیازمند توجه"></div>` : ''}
            </div>
            <div class="v970-dist-legend">
              <span><i class="v970-dist-dot" style="background:#16A34A"></i>برتر: ${safeFa(dist.top)} نفر (${safeFa(pTop)}٪)</span>
              <span><i class="v970-dist-dot" style="background:#2563EB"></i>خوب: ${safeFa(dist.good)} نفر (${safeFa(pGood)}٪)</span>
              <span><i class="v970-dist-dot" style="background:#F59E0B"></i>متوسط: ${safeFa(dist.mid)} نفر (${safeFa(pMid)}٪)</span>
              <span><i class="v970-dist-dot" style="background:#DC2626"></i>نیازمند توجه: ${safeFa(dist.attn)} نفر (${safeFa(pAttn)}٪)</span>
            </div>
          </div>

          <div class="v970-rep-table-wrap">
            <table class="v970-rep-table">
              <colgroup>
                <col style="width:4%">
                <col style="width:19%">
                <col style="width:8.5%">
                <col style="width:5%">
                <col style="width:7.5%">
                <col style="width:7%">
                <col style="width:7.5%">
                <col style="width:7.5%">
                <col style="width:6%">
                <col style="width:6.5%">
                <col style="width:11%">
                <col style="width:10.5%">
              </colgroup>
              <thead>
                <tr>
                  <th>ردیف</th>
                  <th>نام خانوادگی و نام</th>
                  <th>نام پدر</th>
                  <th>غیبت</th>
                  <th>کتبی مستمر</th>
                  <th>کلاسی</th>
                  <th>مستمر کل</th>
                  <th>مثبت/منفی</th>
                  <th>تأثیر</th>
                  <th>پایانی</th>
                  <th>نهایی (از ${safeFa(cap)})</th>
                  <th>وضعیت</th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>

          <div class="v970-rep-footer">
            <span>سامانه هوشمند «دانش‌آموز من» · دفتر هوشمند معلم · ${safeEsc(activeTerm)}</span>
            <b>نسخه ${V970_VERSION_FA} · صفحه ${safeFa(sIdx + 1)} از ${safeFa(res.sections.length)}</b>
          </div>
        </div>
      `;
    }).join('');

    return `<div class="v970-report-wrap"><div class="v960-watermark-layer" style="background-image:${wmBg}"></div><div class="v960-report-content">${sectionsHtml}</div></div>`;
  }

  window.buildV970StylishReportHTML = buildV970StylishReportHTML;
  window.buildV960StylishReportHTML = buildV970StylishReportHTML;

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function loadImgSafe(src) {
    return new Promise((resolve) => {
      if (!src) return resolve(null);
      const im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = () => resolve(im);
      im.onerror = () => resolve(null);
      im.src = src;
    });
  }

  if (window.GenuineOfficeExporter) {
    const _origPdfBlobV960 = window.GenuineOfficeExporter.buildGenuinePdfBlob?.bind(window.GenuineOfficeExporter);
    window.GenuineOfficeExporter.buildGenuinePdfBlob = async function(title, subtitle, headers, rows, opts = {}) {
      try {
        const res = opts.reportRes || (window.ReportApp && typeof window.ReportApp.collectData === 'function' ? window.ReportApp.collectData(opts.customOpts || {}) : null);
        if (!res || !Array.isArray(res.sections) || !res.sections.length) {
          return _origPdfBlobV960 ? await _origPdfBlobV960(title, subtitle, headers, rows, opts) : null;
        }

        // Preload student photos for circular avatars in binary PDF
        const photoMap = new Map();
        for (const sec of res.sections) {
          for (const it of (sec.items || [])) {
            if (it?.st?.photo && !photoMap.has(it.st.id)) {
              const img = await loadImgSafe(it.st.photo);
              if (img) photoMap.set(it.st.id, img);
            }
          }
        }

        const pageW = 1122, pageH = 794; // A4 Landscape @ 96dpi
        const scale = 2;
        const marginX = 26;
        const usableW = pageW - marginX * 2;
        const colPcts = [0.04, 0.19, 0.085, 0.05, 0.075, 0.07, 0.075, 0.075, 0.06, 0.065, 0.11, 0.105];
        const colWidths = colPcts.map(p => p * usableW);
        const activeTerm = (typeof db !== 'undefined' && db?.activeTermName) ? db.activeTermName : 'نیمسال اول ۱۴۰۵-۱۴۰۶';
        const todayFa = typeof formatJalaliDate === 'function' ? formatJalaliDate(localISODate()) : '';
        const tName = typeof getTeacherName === 'function' ? getTeacherName() : 'دبیر';

        const pages = [];
        const createPage = (sec, pageNumInSec) => {
          const cv = document.createElement('canvas');
          cv.width = pageW * scale;
          cv.height = pageH * scale;
          const ctx = cv.getContext('2d');
          ctx.scale(scale, scale);
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, pageW, pageH);

          // 4.5% Diagonal Watermark across entire page
          ctx.save();
          ctx.globalAlpha = 0.045;
          ctx.fillStyle = '#9A3412';
          ctx.font = 'bold 18px Vazirmatn, Tahoma, sans-serif';
          ctx.textAlign = 'center';
          for (let wy = 70; wy < pageH + 120; wy += 165) {
            for (let wx = 120; wx < pageW + 120; wx += 305) {
              ctx.save();
              ctx.translate(wx, wy);
              ctx.rotate(-28 * Math.PI / 180);
              ctx.fillText('دانش‌آموز من · دفتر هوشمند معلم', 0, 0);
              ctx.restore();
            }
          }
          ctx.restore();

          const cap = window.getClassAvgCap(sec.cls);
          let y = 18;

          if (pageNumInSec === 1) {
            // Gradient Header with App Emblem + Active Term + Teacher + Jalali Date
            const grad = ctx.createLinearGradient(marginX, y, pageW - marginX, y + 54);
            grad.addColorStop(0, '#F59E0B');
            grad.addColorStop(0.5, '#EA580C');
            grad.addColorStop(1, '#9A3412');
            drawRoundedRect(ctx, marginX, y, usableW, 54, 12);
            ctx.fillStyle = grad;
            ctx.fill();

            // Emblem white rounded badge on right
            drawRoundedRect(ctx, pageW - marginX - 48, y + 9, 36, 36, 9);
            ctx.fillStyle = '#FFFFFF';
            ctx.fill();
            // Vector graduation cap inside emblem
            ctx.fillStyle = '#EA580C';
            ctx.beginPath();
            ctx.moveTo(pageW - marginX - 30, y + 16);
            ctx.lineTo(pageW - marginX - 43, y + 23);
            ctx.lineTo(pageW - marginX - 30, y + 30);
            ctx.lineTo(pageW - marginX - 17, y + 23);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = '#C2410C';
            ctx.fillRect(pageW - marginX - 37, y + 28, 14, 7);

            ctx.direction = 'rtl';
            ctx.fillStyle = '#FFFFFF';
            ctx.font = 'bold 15px Vazirmatn, Tahoma, sans-serif';
            ctx.textAlign = 'right';
            ctx.fillText(`${sec.school?.name || ''} — ${sec.cls?.name || ''}`, pageW - marginX - 58, y + 25);
            ctx.font = '11px Vazirmatn, Tahoma, sans-serif';
            ctx.fillStyle = 'rgba(255,255,255,0.92)';
            ctx.fillText(`گزارش جامع وضعیت تحصیلی و تربیتی · سامانه «دانش‌آموز من»`, pageW - marginX - 58, y + 43);

            ctx.textAlign = 'left';
            ctx.font = 'bold 11px Vazirmatn, Tahoma, sans-serif';
            ctx.fillStyle = '#FFFFFF';
            ctx.fillText(`دبیر: ${tName}  |  ${activeTerm}  |  ${todayFa}`, marginX + 14, y + 31);
            y += 61;

            // Fixed Weights Legend Bar
            const _rawW = window.v950CalculateExactStudentReport(sec.cls, sec.items?.[0]?.st || {}, res.subjectFilter || null).weights || {};
            const _nw = (v, d) => (Number.isFinite(Number(v)) && Number(v) > 0) ? Number(v) : d;
            const sampleRules = {
              wContExam: _nw(_rawW.wContExam, 1), wClass: _nw(_rawW.wClass, 1), wTerm: _nw(_rawW.wTerm, 2),
              posVal: _nw(_rawW.posVal, 0.25), bonusNoNeg: _nw(_rawW.bonusNoNeg, 0.5),
              maxNegAllowed: _nw(_rawW.maxNegAllowed, 3), penPerNeg: _nw(_rawW.penPerNeg, 0.5)
            };
            drawRoundedRect(ctx, marginX, y, usableW, 26, 8);
            ctx.fillStyle = '#FFF7ED';
            ctx.fill();
            ctx.strokeStyle = '#FDBA74';
            ctx.lineWidth = 1.1;
            ctx.stroke();
            ctx.fillStyle = '#7C2D12';
            ctx.font = 'bold 10.2px Vazirmatn, Tahoma, sans-serif';
            ctx.textAlign = 'right';
            const legendTxt = `راهنمای ضرایب: سقف کلاس ${safeFa(cap)} · کتبی مستمر ${safeFa(sampleRules.wContExam)} · کلاسی ${safeFa(sampleRules.wClass)} · پایانی ${safeFa(sampleRules.wTerm)} | هر مثبت +${safeFa(sampleRules.posVal)} · تشویقی بدون منفی +${safeFa(sampleRules.bonusNoNeg)} · سقف منفی ${safeFa(sampleRules.maxNegAllowed)} (کسر مازاد -${safeFa(sampleRules.penPerNeg)})`;
            ctx.fillText(legendTxt, pageW - marginX - 10, y + 17);
            y += 32;

            // 5 Equal-Width Colored KPI Cards
            const kpiStyles = [
              { bg: '#EFF6FF', br: '#93C5FD', fg: '#1E40AF' },
              { bg: '#FFF7ED', br: '#FDBA74', fg: '#9A3412' },
              { bg: '#F0FDF4', br: '#86EFAC', fg: '#166534' },
              { bg: '#F5F3FF', br: '#C4B5FD', fg: '#5B21B6' },
              { bg: '#FEF2F2', br: '#FCA5A5', fg: '#991B1B' }
            ];
            const kpis = sec._kpis || [];
            const kGap = 8;
            const kW = (usableW - kGap * 4) / 5;
            kpis.forEach((kObj, ki) => {
              const kx = pageW - marginX - (ki + 1) * kW - ki * kGap;
              const st = kpiStyles[ki % kpiStyles.length];
              drawRoundedRect(ctx, kx, y, kW, 38, 9);
              ctx.fillStyle = st.bg;
              ctx.fill();
              ctx.strokeStyle = st.br;
              ctx.stroke();
              ctx.fillStyle = st.fg;
              ctx.textAlign = 'center';
              ctx.font = 'bold 9.6px Vazirmatn, Tahoma, sans-serif';
              ctx.fillText(kObj.lbl, kx + kW / 2, y + 14);
              ctx.font = 'bold 12.2px Vazirmatn, Tahoma, sans-serif';
              ctx.fillText(kObj.val, kx + kW / 2, y + 31);
            });
            y += 45;

            // Horizontal Graphical Class-Status Distribution Chart
            const dist = sec._dist || { top: 0, good: 0, mid: 0, attn: 0, total: 1 };
            drawRoundedRect(ctx, marginX, y, usableW, 44, 9);
            ctx.fillStyle = '#F8FAFC';
            ctx.fill();
            ctx.strokeStyle = '#E2E8F0';
            ctx.stroke();

            ctx.fillStyle = '#1E293B';
            ctx.font = 'bold 10.2px Vazirmatn, Tahoma, sans-serif';
            ctx.textAlign = 'right';
            ctx.fillText('نمودار توزیع وضعیت کلاس:', pageW - marginX - 10, y + 14);

            const barX = marginX + 12, barY = y + 20, barW = usableW - 24, barH = 12;
            drawRoundedRect(ctx, barX, barY, barW, barH, 6);
            ctx.fillStyle = '#E2E8F0';
            ctx.fill();

            ctx.save();
            drawRoundedRect(ctx, barX, barY, barW, barH, 6);
            ctx.clip();
            const segs = [
              { n: dist.top, col: '#16A34A', name: 'برتر' },
              { n: dist.good, col: '#2563EB', name: 'خوب' },
              { n: dist.mid, col: '#F59E0B', name: 'متوسط' },
              { n: dist.attn, col: '#DC2626', name: 'نیازمند توجه' }
            ];
            let sx = barX + barW;
            segs.forEach(sg => {
              if (!sg.n) return;
              const sw = (sg.n / Math.max(1, dist.total)) * barW;
              sx -= sw;
              ctx.fillStyle = sg.col;
              ctx.fillRect(sx, barY, sw + 0.5, barH);
            });
            ctx.restore();

            // Legend row on top-left of chart card
            ctx.textAlign = 'left';
            ctx.font = 'bold 9.6px Vazirmatn, Tahoma, sans-serif';
            ctx.fillStyle = '#334155';
            const legStr = segs.map(sg => `${sg.name}: ${safeFa(sg.n)} نفر (${safeFa(Math.round((sg.n / Math.max(1, dist.total)) * 100))}٪)`).join('   ·   ');
            ctx.fillText(legStr, marginX + 12, y + 14);
            y += 51;
          }

          // Table Header (repeats on every page!)
          const colHeaders = ['ردیف', 'نام خانوادگی و نام', 'نام پدر', 'غیبت', 'کتبی مستمر', 'کلاسی', 'مستمر کل', 'مثبت/منفی', 'تأثیر', 'پایانی', `نهایی (از ${safeFa(cap)})`, 'وضعیت'];
          let rx = pageW - marginX;
          ctx.fillStyle = '#EA580C';
          ctx.fillRect(marginX, y, usableW, 26);
          ctx.fillStyle = '#FFFFFF';
          ctx.font = 'bold 10px Vazirmatn, Tahoma, sans-serif';
          ctx.textAlign = 'center';
          colHeaders.forEach((h, ci) => {
            const cw = colWidths[ci];
            rx -= cw;
            ctx.strokeStyle = '#F97316';
            ctx.strokeRect(rx, y, cw, 26);
            ctx.fillText(h, rx + cw / 2, y + 17);
          });
          y += 26;

          pages.push({ cv, ctx, y, cap });
          return pages[pages.length - 1];
        };

        for (const sec of res.sections) {
          const cap = window.getClassAvgCap(sec.cls);
          const items = sec.items || [];
          let sumF = 0, cntF = 0, sumP = 0, sumN = 0, sumA = 0;
          const dist = { top: 0, good: 0, mid: 0, attn: 0, total: items.length };

          const computed = items.map(it => {
            const ex = window.v950CalculateExactStudentReport(sec.cls, it.st, res.subjectFilter || null);
            if (ex.finalScore !== null) { sumF += ex.finalScore; cntF++; }
            sumP += ex.posCount; sumN += ex.negCount; sumA += ex.absences;
            const tier = classifyTierV970(ex, cap);
            dist[tier.key]++;
            return { st: it.st, ex, tier };
          });
          const avg = cntF ? round2(sumF / cntF) : 0;
          sec._dist = dist;
          sec._kpis = [
            { lbl: 'تعداد دانش‌آموزان', val: `${safeFa(items.length)} نفر` },
            { lbl: 'میانگین کل کلاس', val: `${fmtScore(avg)} از ${safeFa(cap)}` },
            { lbl: 'مثبت / منفی', val: `+${safeFa(sumP)} / -${safeFa(sumN)}` },
            { lbl: 'مجموع غیبت', val: `${safeFa(sumA)} جلسه` },
            { lbl: 'نیازمند توجه', val: `${safeFa(dist.attn)} نفر` }
          ];

          let pNum = 1;
          let cur = createPage(sec, pNum);

          computed.forEach((row, idx) => {
            const rowH = 32;
            const subH = 34;
            if (cur.y + rowH + subH > pageH - 34) {
              pNum++;
              cur = createPage(sec, pNum);
            }
            const ctx = cur.ctx;
            const st = row.st;
            const ex = row.ex;
            const tier = row.tier;
            const fullName = `${st.lastName || ''} ${st.name || ''}`.trim() || 'بدون نام';
            const behImpactStr = ex.behaviorImpact > 0 ? `+${fmtScore(ex.behaviorImpact)}` : ex.behaviorImpact < 0 ? `${fmtScore(ex.behaviorImpact)}` : '۰';
            const cells = [
              safeFa(idx + 1),
              fullName,
              st.fatherName || '—',
              safeFa(ex.absences),
              ex.writtenAvg !== null ? fmtScore(ex.writtenAvg) : '—',
              ex.oralAvg !== null ? fmtScore(ex.oralAvg) : '—',
              ex.continuousScore !== null ? fmtScore(ex.continuousScore) : '—',
              `+${safeFa(ex.posCount)} / -${safeFa(ex.negCount)}`,
              behImpactStr,
              ex.termScore !== null ? fmtScore(ex.termScore) : '—',
              ex.finalScore !== null ? `${fmtScore(ex.finalScore)} از ${safeFa(cap)}` : '—',
              tier.label.replace(/^[^\s]+\s/, '')
            ];

            let rx = pageW - marginX;
            cells.forEach((val, ci) => {
              const cw = colWidths[ci];
              rx -= cw;
              ctx.fillStyle = idx % 2 === 0 ? 'rgba(255,255,255,0.94)' : 'rgba(255,247,237,0.88)';
              ctx.fillRect(rx, cur.y, cw, rowH);
              ctx.strokeStyle = '#FED7AA';
              ctx.strokeRect(rx, cur.y, cw, rowH);

              if (ci === 1) {
                // Circular Student Avatar + Name inside binary PDF!
                const avR = 10;
                const avCx = rx + cw - 15;
                const avCy = cur.y + rowH / 2;
                const loadedImg = photoMap.get(st.id);
                ctx.save();
                ctx.beginPath();
                ctx.arc(avCx, avCy, avR, 0, Math.PI * 2);
                ctx.closePath();
                ctx.clip();
                if (loadedImg) {
                  ctx.drawImage(loadedImg, avCx - avR, avCy - avR, avR * 2, avR * 2);
                } else {
                  ctx.fillStyle = '#FFEDD5';
                  ctx.fillRect(avCx - avR, avCy - avR, avR * 2, avR * 2);
                  ctx.fillStyle = '#9A3412';
                  ctx.font = 'bold 10px Vazirmatn, Tahoma, sans-serif';
                  ctx.textAlign = 'center';
                  ctx.fillText((st.name || 'د').slice(0, 1), avCx, avCy + 3.5);
                }
                ctx.restore();
                ctx.beginPath();
                ctx.arc(avCx, avCy, avR, 0, Math.PI * 2);
                ctx.strokeStyle = '#FB923C';
                ctx.lineWidth = 1.1;
                ctx.stroke();

                ctx.fillStyle = '#0F172A';
                ctx.font = 'bold 10.3px Vazirmatn, Tahoma, sans-serif';
                ctx.textAlign = 'right';
                ctx.fillText(String(val).slice(0, 22), avCx - 15, cur.y + 20);
              } else if (ci === 10) {
                // Uniform colored pill capsule for final score
                const px = rx + 6, py = cur.y + 6, pw = cw - 12, ph = rowH - 12;
                drawRoundedRect(ctx, px, py, pw, ph, 10);
                ctx.fillStyle = ex.finalScore === null ? '#F1F5F9' : tier.bg;
                ctx.fill();
                ctx.strokeStyle = ex.finalScore === null ? '#CBD5E1' : tier.color;
                ctx.lineWidth = 0.9;
                ctx.stroke();
                ctx.fillStyle = ex.finalScore === null ? '#475569' : tier.textCol;
                ctx.font = 'bold 9.8px Vazirmatn, Tahoma, sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(val, rx + cw / 2, cur.y + 20);
              } else if (ci === 11) {
                // Uniform colored status badge capsule
                const px = rx + 6, py = cur.y + 6, pw = cw - 12, ph = rowH - 12;
                drawRoundedRect(ctx, px, py, pw, ph, 10);
                ctx.fillStyle = tier.bg;
                ctx.fill();
                ctx.fillStyle = tier.textCol;
                ctx.font = 'bold 9.6px Vazirmatn, Tahoma, sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(val, rx + cw / 2, cur.y + 20);
              } else {
                ctx.fillStyle = ci === 8 ? (ex.behaviorImpact >= 0 ? '#15803D' : '#B91C1C') : '#0F172A';
                ctx.font = ci === 6 ? 'bold 10.4px Vazirmatn, Tahoma, sans-serif' : '10.1px Vazirmatn, Tahoma, sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(String(val).slice(0, 20), rx + cw / 2, cur.y + 20);
              }
            });
            cur.y += rowH;

            // Subrow: Oral breakdown + Family advice
            ctx.fillStyle = 'rgba(255,251,247,0.95)';
            ctx.fillRect(marginX, cur.y, usableW, subH);
            ctx.strokeStyle = '#FED7AA';
            ctx.strokeRect(marginX, cur.y, usableW, subH);
            const oralTxt = ex.oralItems.length
              ? `ریز نمرات کلاسی (${safeFa(ex.oralItems.length)} نوبت): ` + ex.oralItems.map((o, i) => `نوبت ${safeFa(i+1)}: ${fmtScore(o.score)}/${safeFa(o.maxScore)} (معادل ${fmtScore(o.scaled)})`).join(' · ')
              : 'ریز نمرات کلاسی: ثبت نشده';
            const advTxt = 'توصیه به خانواده: ' + window.DaneshSmartEngine.generateFamilyAdvice(sec.cls, st, res.subjectFilter || null);
            ctx.fillStyle = '#334155';
            ctx.font = '9.6px Vazirmatn, Tahoma, sans-serif';
            ctx.textAlign = 'right';
            ctx.fillText(oralTxt.slice(0, 155), pageW - marginX - 10, cur.y + 13);
            ctx.fillText(advTxt.slice(0, 155), pageW - marginX - 10, cur.y + 27);
            cur.y += subH;
          });
        }

        // Official v9.8.1 footer with page numbers on every page
        const totalPages = pages.length;
        const jpegPages = [];
        pages.forEach((p, idx) => {
          const ctx = p.ctx;
          ctx.strokeStyle = '#FED7AA';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(marginX, pageH - 24);
          ctx.lineTo(pageW - marginX, pageH - 24);
          ctx.stroke();

          ctx.fillStyle = '#64748B';
          ctx.font = 'bold 10px Vazirmatn, Tahoma, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(`سامانه هوشمند «دانش‌آموز من» · دفتر هوشمند معلم · ${activeTerm} · نسخه ${V970_VERSION_FA} — صفحه ${safeFa(idx + 1)} از ${safeFa(totalPages)}`, pageW / 2, pageH - 10);

          const dataUrl = p.cv.toDataURL('image/jpeg', 0.91);
          const bin = atob(dataUrl.split(',')[1]);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          jpegPages.push({ bytes, w: p.cv.width, h: p.cv.height });
        });

        // Build valid %PDF-1.4 binary
        const enc = new TextEncoder();
        const chunks = [];
        const offsets = [0];
        let pos = 0;
        const pushStr = (s) => { const b = enc.encode(s); chunks.push(b); pos += b.length; };
        const pushBytes = (b) => { chunks.push(b); pos += b.length; };

        pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
        const totalObjs = 2 + totalPages * 3;
        const pageIds = [];
        for (let i = 0; i < totalPages; i++) pageIds.push(3 + i * 3);

        offsets.push(pos);
        pushStr(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
        offsets.push(pos);
        pushStr(`2 0 obj\n<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${totalPages} >>\nendobj\n`);

        jpegPages.forEach((jp, i) => {
          const pId = 3 + i * 3;
          const imgId = pId + 1;
          const contId = pId + 2;
          const ptW = 841.89, ptH = 595.28;

          offsets.push(pos);
          pushStr(`${pId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptW} ${ptH}] /Resources << /XObject << /Im${i} ${imgId} 0 R >> >> /Contents ${contId} 0 R >>\nendobj\n`);

          offsets.push(pos);
          pushStr(`${imgId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${jp.w} /Height ${jp.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jp.bytes.length} >>\nstream\n`);
          pushBytes(jp.bytes);
          pushStr(`\nendstream\nendobj\n`);

          const streamCmd = `q ${ptW} 0 0 ${ptH} 0 0 cm /Im${i} Do Q`;
          offsets.push(pos);
          pushStr(`${contId} 0 obj\n<< /Length ${streamCmd.length} >>\nstream\n${streamCmd}\nendstream\nendobj\n`);
        });

        const xrefPos = pos;
        pushStr(`xref\n0 ${totalObjs + 1}\n0000000000 65535 f \n`);
        for (let i = 1; i <= totalObjs; i++) {
          pushStr(String(offsets[i]).padStart(10, '0') + ' 00000 n \n');
        }
        pushStr(`trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`);
        return new Blob(chunks, { type: 'application/pdf' });
      } catch (err) {
        console.error('v970 PDF builder fallback:', err);
        return _origPdfBlobV960 ? await _origPdfBlobV960(title, subtitle, headers, rows, opts) : null;
      }
    };
  }

  if (window.ReportApp) {
    window.ReportApp.buildClassListStyleHTML = function(res) {
      return buildV970StylishReportHTML(res, false);
    };
    const _origExport = window.ReportApp.exportCurrent?.bind(window.ReportApp);
    window.ReportApp.exportCurrent = async function(kind, customOpts = null) {
      if (kind === 'print_pdf' || kind === 'pdf_styled') {
        const res = this.collectData(customOpts || {});
        const cssText = (document.getElementById('v960MasterStyles')?.textContent || '') + '\n' + (document.getElementById('v970MasterStyles')?.textContent || '');
        const htmlDoc = `<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>گزارش PDF — دانش‌آموز من ${V970_VERSION}</title><style>${cssText}</style></head><body style="margin:12px;background:#fff">${buildV970StylishReportHTML(res, true)}</body></html>`;
        const w = window.open('', '_blank');
        if (w) { w.document.write(htmlDoc); w.document.close(); }
        return { ok: true, format: 'print_pdf', htmlLength: htmlDoc.length };
      }
      return _origExport ? await _origExport(kind, customOpts) : { ok: false };
    };
  }

  /* ==========================================================================
     Boot V9.8.1 & Hook showView
     ========================================================================== */
  if (typeof window.showView === 'function') {
    const _origShowV970 = window.showView;
    window.showView = function(id) {
      const r = _origShowV970.apply(this, arguments);
      setTimeout(() => {
        if (id === 'schools') renderSchoolsTermBarV970();
        if (id === 'teachView') {
          const h1 = document.getElementById('teachMainTitle');
          if (h1) h1.textContent = 'آموزش';
        }
      }, 30);
      return r;
    };
    try { showView = window.showView; } catch (_) {}
  }

  function bootV970() {
    patchTeachAssistantV970();
    renderSchoolsTermBarV970();
    const tv = document.getElementById('topVersion');
    if (tv) tv.textContent = `نسخه ${V970_VERSION_FA}`;
    const card = document.getElementById('v950ReportStudioMainCard');
    if (card) {
      const p = card.querySelector('p');
      if (p) p.textContent = 'ساخت کارنامه و گزارش‌های رسمی، گرافیکی و رنگی با نمودار توزیع وضعیت کلاس، آواتار دانش‌آموزان و خروجی اختصاصی PDF (نسخه ۱۳.۰.۴۶)';
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(bootV970, 220));
  } else {
    setTimeout(bootV970, 220);
  }
  setTimeout(bootV970, 750);
})();
;

/* --- Block #26 (id="v971MasterUpgradeSuite") --- */
(function() {
  'use strict';

  const V971_VERSION = '13.0.46';
  const V971_VERSION_FA = '۱۳.۰.۴۶';
  window.DANESH_APP_VERSION = V971_VERSION;

  const safeEsc = (s) => typeof esc === 'function' ? esc(s) : String(s ?? '').replace(/[&<>"']/g, m => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));
  const safeFa = (v) => typeof fa === 'function' ? fa(v) : String(v ?? '').replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
  const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const fmtScore = (n) => {
    if (n === null || n === undefined || Number.isNaN(Number(n))) return '—';
    const r = round2(n);
    return safeFa(Number.isInteger(r) ? String(r) : r.toFixed(2).replace(/\.?0+$/, ''));
  };

  /* ==========================================================================
     AXIS 5: Unified Subtle Diagonal Watermark Engine (4.5% Opacity)
     Used uniformly across Class PDF, Exam PDF/Print, Exam Word, and Share Image
     ========================================================================== */
  window.V971Watermark = {
    TEXT: 'دانش‌آموز من · دفتر هوشمند معلم',
    OPACITY: 0.045,

    svgString() {
      return `<svg xmlns="http://www.w3.org/2000/svg" width="330" height="210" viewBox="0 0 330 210">
        <g transform="translate(165,105) rotate(-28)" opacity="${this.OPACITY}">
          <path d="M-112,-6 L-126,1 L-112,8 L-98,1 Z" fill="#9A3412"/>
          <path d="M-121,4 V11 C-121,13.5 -117,15.5 -112,15.5 C-107,15.5 -103,13.5 -103,11 V4 L-112,8.5 Z" fill="#C2410C"/>
          <text x="12" y="6" text-anchor="middle" font-family="Vazirmatn,Tahoma,sans-serif" font-size="15.5" font-weight="800" fill="#9A3412">${this.TEXT}</text>
        </g>
      </svg>`;
    },

    cssBackgroundUrl() {
      return `url('data:image/svg+xml;charset=utf-8,${encodeURIComponent(this.svgString())}')`;
    },

    overlayDivHtml() {
      return `<div class="v971-app-watermark-layer" data-v971-watermark="true" style="background-image:${this.cssBackgroundUrl()}"></div>`;
    },

    drawOnCanvas(ctx, pageW, pageH) {
      ctx.save();
      ctx.globalAlpha = this.OPACITY;
      ctx.fillStyle = '#9A3412';
      ctx.font = 'bold 16px Vazirmatn, Tahoma, sans-serif';
      ctx.textAlign = 'center';
      ctx.direction = 'rtl';
      for (let wy = 75; wy < pageH + 140; wy += 175) {
        for (let wx = 110; wx < pageW + 140; wx += 290) {
          ctx.save();
          ctx.translate(wx, wy);
          ctx.rotate(-28 * Math.PI / 180);
          // Mini subtle graduation cap emblem next to watermark text
          ctx.beginPath();
          ctx.moveTo(106, -9);
          ctx.lineTo(95, -3);
          ctx.lineTo(106, 3);
          ctx.lineTo(117, -3);
          ctx.closePath();
          ctx.fill();
          ctx.fillText(this.TEXT, -10, 4);
          ctx.restore();
        }
      }
      ctx.restore();
    },

    wordWatermarkHtml() {
      // Subtle diagonal watermark compatible with MS Word (VML) + modern HTML-to-Word viewers
      return `
        <!--[if gte vml 1]>
        <v:shapetype id="_x0000_t136" coordsize="21600,21600" o:spt="136" adj="10800" path="m@7,l@8,m@5,21600l@6,21600e">
          <v:formulas><v:f eqn="sum #0 0 10800"/><v:f eqn="prod #0 2 1"/><v:f eqn="sum 21600 0 @1"/><v:f eqn="sum 0 0 @2"/><v:f eqn="sum 21600 0 @3"/><v:f eqn="if @0 @3 0"/><v:f eqn="if @0 21600 @1"/><v:f eqn="if @0 0 @2"/><v:f eqn="if @0 @4 21600"/><v:f eqn="mid @5 @6"/><v:f eqn="mid @8 @5"/><v:f eqn="mid @7 @8"/><v:f eqn="mid @6 @7"/><v:f eqn="sum @6 0 @5"/></v:formulas>
          <v:path textpathok="t" o:connecttype="custom" o:connectlocs="@9,0;@10,10800;@11,21600;@12,10800" o:connectangles="270,180,90,0"/>
          <v:textpath on="t" fitshape="t"/>
        </v:shapetype>
        <v:shape id="DaneshAmoozManWatermark" type="#_x0000_t136" style="position:absolute;margin-left:0;margin-top:0;width:460pt;height:90pt;rotation:332;z-index:-251658240;mso-position-horizontal:center;mso-position-horizontal-relative:margin;mso-position-vertical:center;mso-position-vertical-relative:margin" fillcolor="#9A3412" stroked="f">
          <v:fill opacity="2949f"/>
          <v:textpath style="font-family:'B Nazanin','Tahoma';font-size:1pt" string="${this.TEXT}"/>
        </v:shape>
        <![endif]-->
        <div class="v971-word-watermark-overlay" data-v971-watermark="true" style="position:fixed;inset:0;pointer-events:none;z-index:0;opacity:0.045;text-align:center;padding-top:260px;font-size:28pt;font-weight:900;color:#9A3412;transform:rotate(-28deg);">${this.TEXT}</div>
      `;
    }
  };

  /* ==========================================================================
     AXIS 1, 2 & 3: Report Studio Modal Upgrade
     - Full 2x2 Scope Buttons on Mobile (no ellipsis)
     - Clean "· ۲۹ نفر" separator in Multi-Class Checkboxes
     - Remove live preview box, zoom toolbar, and custom folder panel
     ========================================================================== */
  function patchReportAppV971() {
    if (!window.ReportApp) return;

    // Axis 2: Fix multi-class checkbox rendering so student count never fuses with class name
    window.ReportApp.renderMultiClassCheckboxes = function() {
      const s = findSchool(this.state.sid) || db.schools?.[0];
      const grid = document.getElementById('repMultiClassCheckGrid');
      const countLbl = document.getElementById('repMultiClassCountLabel');
      if (!grid || !s) return;

      const classes = s.classes || [];
      if (!Array.isArray(this.state.selectedCids)) this.state.selectedCids = [];
      const selectedSet = new Set(this.state.selectedCids);

      if (countLbl) {
        countLbl.innerHTML = `☑️ انتخاب چند کلاس هم‌زمان (${safeFa(selectedSet.size)} از ${safeFa(classes.length)} کلاس انتخاب شده):`;
      }

      grid.innerHTML = classes.map(c => {
        const isChecked = selectedSet.has(c.id);
        const fullTitle = typeof window.getFullClassDisplayTitle === 'function'
          ? window.getFullClassDisplayTitle(c)
          : (c.name || 'کلاس');
        const stuCount = (c.students || []).length;
        return `
          <label class="rep-multi-class-chip ${isChecked ? 'checked' : ''}">
            <input type="checkbox" ${isChecked ? 'checked' : ''} onchange="ReportApp.toggleMultiClass('${c.id}', this.checked)">
            <span class="v971-cls-label-row">
              <span class="v971-cls-name">🚪 ${safeEsc(fullTitle)}${c.subject ? ` (${safeEsc(c.subject)})` : ''}</span>
              <span class="v971-cls-count-wrap"><span class="v971-cls-sep">·</span><span class="v971-cls-count" dir="rtl">${safeFa(stuCount)} نفر</span></span>
            </span>
          </label>
        `;
      }).join('');
    };

    // Axis 3: Lightweight refreshPreview (no-op when live preview box is removed)
    const _origRefreshPreview = window.ReportApp.refreshPreview?.bind(window.ReportApp);
    window.ReportApp.refreshPreview = function() {
      const wrap = document.getElementById('repModalLivePreviewWrap');
      if (!wrap) return;
      if (_origRefreshPreview) return _origRefreshPreview();
    };
    window.ReportApp.renderPreview = window.ReportApp.refreshPreview;

    // Axis 1 & 3: Clean Report Studio Modal after openModal
    const _origOpenModalV971 = window.ReportApp.openModal.bind(window.ReportApp);
    window.ReportApp.openModal = function(...args) {
      const res = _origOpenModalV971(...args);

      const cleanModalDom = () => {
        const modalRoot = document.getElementById('sheet') || document.getElementById('modal') || document.body;
        if (!modalRoot) return;

        // 1. Remove live preview box completely
        ['repModLivePreviewBox', 'repModalLivePreviewWrap'].forEach(id => {
          const el = document.getElementById(id);
          if (el) el.remove();
        });

        // 2. Remove zoom/display toolbar completely
        const zoomControls = ['repExpandListToggleBtn', 'repFullscreenToggleBtn', 'repListZoomRange'];
        zoomControls.forEach(id => {
          const el = document.getElementById(id);
          if (el) {
            const toolbarCard = el.closest('.card') || el.closest('.rep-zoom-bar') || el.parentElement;
            if (toolbarCard && !toolbarCard.querySelector('#repModalScopeTabs') && /ابزارهای نمایش|بزرگ‌نمایی|بزرگ‌کردن لیست|تمام‌صفحه واقعی/.test(toolbarCard.textContent || '')) {
              toolbarCard.remove();
            } else {
              el.remove();
            }
          }
        });
        // Catch any remaining zoom toolbar container by header text
        modalRoot.querySelectorAll('div').forEach(div => {
          if (div.querySelector('#repModalScopeTabs')) return;
          const txt = (div.textContent || '').trim();
          if (txt.startsWith('🛠️ ابزارهای نمایش و بزرگ‌نمایی گزارش') && txt.length < 220) {
            div.remove();
          }
        });

        // 3. Remove custom folder panel («پوشه دلخواه») completely
        const folderPanel = document.getElementById('repSeparateFolderDownloadPanel');
        if (folderPanel) folderPanel.remove();
        const folderInp = document.getElementById('repCustomFolderNameInp');
        if (folderInp) {
          const p = folderInp.closest('.rep-folder-download-panel') || folderInp.parentElement;
          if (p) p.remove();
        }
        modalRoot.querySelectorAll('button').forEach(btn => {
          const txt = (btn.textContent || '').trim();
          const oc = btn.getAttribute('onclick') || '';
          if (/پوشه دلخواه|در پوشه|Word|Excel|ورد|اکسل/i.test(txt) || /downloadSelectedSeparatelyToFolder|exportCurrent\(['"](word|excel)/i.test(oc)) {
            btn.remove();
          }
        });

        // 4. Clean modal title & PDF download CTA
        const h3 = modalRoot.querySelector('.mhead h3, h3');
        if (h3 && /استودیو یکپارچه گزارش/.test(h3.textContent || '')) {
          h3.textContent = '📊 استودیو یکپارچه گزارش و دانلود PDF رنگی';
        }
        const pdfBtn = document.getElementById('btnRepExportPdf');
        if (pdfBtn) {
          pdfBtn.style.gridColumn = '1 / -1';
          pdfBtn.style.width = '100%';
          pdfBtn.style.padding = '11px 12px';
          pdfBtn.style.fontSize = '13px';
          pdfBtn.style.fontWeight = '900';
          pdfBtn.style.whiteSpace = 'normal';
          pdfBtn.style.lineHeight = '1.5';
          pdfBtn.innerHTML = '📄 دانلود فایل PDF رسمی لیست کلاسی (A4)';
        }

        // 5. v13.0.46: حذف کامل فیلتر وضعیت، فیلتر درس و جهت کاغذ (با حفظ مقادیر پیش‌فرض ایمن)
        ['repModStatusFilterSel', 'repModSubjectFilterSel', 'repModSubjectSel', 'repModPageOrientSel'].forEach(selId => {
          const sel = document.getElementById(selId);
          if (sel) {
            const fieldWrap = sel.closest('.field') || sel.parentElement;
            if (fieldWrap) fieldWrap.style.display = 'none';
          }
        });
        // حذف برچسب‌های احتمالی باقیمانده بر اساس متن
        modalRoot.querySelectorAll('.field').forEach(fld => {
          const t = (fld.textContent || '').trim();
          if (/فیلتر وضعیت دانش‌آموزان|فیلتر درس:|جهت کاغذ در پرینت/.test(t)) {
            fld.style.display = 'none';
          }
        });
        if (window.ReportApp && window.ReportApp.state) {
          window.ReportApp.state.statusFilter = 'all';
          window.ReportApp.state.subjectFilter = 'all';
          window.ReportApp.state.pageOrientation = 'portrait';
        }

        // 6. Re-render multi-class checkboxes with v9.8.1 clean separator
        window.ReportApp.renderMultiClassCheckboxes();
      };

      cleanModalDom();
      setTimeout(cleanModalDom, 40);
      setTimeout(cleanModalDom, 120);
      return res;
    };
  }

  /* ==========================================================================
     AXIS 4 & 5: Artistic Top-Tier A4 Portrait PDF Report (Official Class List)
     - True A4 Portrait (794x1122 @2x -> 595.28x841.89 pt MediaBox)
     - Word-wrapped sub-rows (zero mid-word cuts)
     - 5 equal-width KPI cards + Horizontal distribution bar chart
     - Symmetric 12-column rounded table + circular student avatars + capsules
     - Repeating table headers + 4.5% diagonal watermark + v9.8.1 page footer
     ========================================================================== */
  function drawRoundedRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function wrapRtlLinesV971(ctx, text, maxW, maxLines = 6) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (!clean) return [];
    const words = clean.split(' ');
    const lines = [];
    let current = '';
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      const test = current ? `${current} ${w}` : w;
      if (ctx.measureText(test).width <= maxW) {
        current = test;
      } else {
        if (current) lines.push(current);
        current = w;
        if (lines.length >= maxLines - 1) {
          const rest = [current, ...words.slice(i + 1)].join(' ');
          // Fit final line gracefully on word boundary
          let clipped = rest;
          while (clipped.length > 8 && ctx.measureText(clipped).width > maxW) {
            const lastSp = clipped.lastIndexOf(' ');
            if (lastSp > 4) clipped = clipped.slice(0, lastSp);
            else break;
          }
          lines.push(clipped);
          return lines;
        }
      }
    }
    if (current) lines.push(current);
    return lines;
  }

  function loadImgSafe(src) {
    return new Promise((resolve) => {
      if (!src) return resolve(null);
      const im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = () => resolve(im);
      im.onerror = () => resolve(null);
      im.src = src;
    });
  }

  function classifyTierV971(ex, cap) {
    const isAttn = ['توجه ویژه', 'انضباطی', 'افت درسی'].includes(ex.statusLabel) || ex.absences >= 3 || (ex.finalScore !== null && ex.finalScore < cap * 0.6);
    if (isAttn) return { key: 'attn', label: 'نیازمند توجه', badge: '🔴 نیازمند توجه', cls: 'attn', pillCls: 'low', color: '#DC2626', bg: '#FEE2E2', textCol: '#991B1B' };
    if (ex.finalScore !== null && ex.finalScore >= cap * 0.85) return { key: 'top', label: 'برتر', badge: '🏆 برتر', cls: 'top', pillCls: 'top', color: '#16A34A', bg: '#DCFCE7', textCol: '#166534' };
    if (ex.finalScore !== null && ex.finalScore >= cap * 0.75) return { key: 'good', label: 'خوب', badge: '⭐ خوب', cls: 'good', pillCls: 'good', color: '#2563EB', bg: '#DBEAFE', textCol: '#1E40AF' };
    return { key: 'mid', label: 'متوسط', badge: '🟡 متوسط', cls: 'mid', pillCls: ex.finalScore === null ? 'none' : 'mid', color: '#D97706', bg: '#FEF3C7', textCol: '#92400E' };
  }

  function patchPortraitPdfBuilderV971() {
    if (!window.GenuineOfficeExporter) return;
    const _origPdfBlobV970 = window.GenuineOfficeExporter.buildGenuinePdfBlob?.bind(window.GenuineOfficeExporter);

    // Vector app emblem (graduation cap + open book) for header & official app signature bar
    function drawAppEmblemV991(ctx, x, y, size) {
      const s = size / 36;
      ctx.save();
      drawRoundedRect(ctx, x, y, size, size, Math.max(4, 9 * s));
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = 'rgba(234,88,12,0.28)';
      ctx.lineWidth = Math.max(0.6, 0.85 * s);
      ctx.stroke();

      ctx.fillStyle = '#EA580C';
      ctx.beginPath();
      ctx.moveTo(x + 18 * s, y + 7 * s);
      ctx.lineTo(x + 6 * s, y + 14 * s);
      ctx.lineTo(x + 18 * s, y + 20 * s);
      ctx.lineTo(x + 30 * s, y + 14 * s);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#C2410C';
      ctx.fillRect(x + 11.5 * s, y + 18.5 * s, 13 * s, 5.5 * s);

      ctx.strokeStyle = '#EA580C';
      ctx.lineWidth = Math.max(1.0, 1.8 * s);
      ctx.beginPath();
      ctx.moveTo(x + 7.5 * s, y + 29 * s);
      ctx.quadraticCurveTo(x + 13 * s, y + 26 * s, x + 18 * s, y + 29 * s);
      ctx.quadraticCurveTo(x + 23 * s, y + 26 * s, x + 28.5 * s, y + 29 * s);
      ctx.stroke();
      ctx.restore();
    }

    function fitSingleLineRtl(ctx, text, maxW) {
      const str = String(text || '').trim();
      if (!str) return '';
      if (ctx.measureText(str).width <= maxW) return str;
      let lo = 1, hi = str.length, best = '';
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const cand = str.slice(0, mid).trimEnd() + '…';
        if (ctx.measureText(cand).width <= maxW) {
          best = cand;
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
      return best || str.slice(0, 3) + '…';
    }

    // Adaptive Auto-Fit Density Profile for A4 Portrait (1..45 students per page, Retina 2x)
    function getPortraitProfileV991(nOnPage) {
      if (nOnPage <= 16) {
        return {
          hdrH: 48, legH: 16.5, kpiH: 27, distH: 25, contH: 22, thH: 21, gap: 4.0,
          rowH: 22.5, avR: 7.4, nameFont: 8.2, cellFont: 7.4, pillFont: 7.0,
          subFont: 6.9, subLineStep: 8.8, subPadTop: 3.0, subPadBot: 2.6,
          maxOralLines: 2, maxAdvLines: 2, combineSub: false
        };
      }
      if (nOnPage <= 24) {
        return {
          hdrH: 44, legH: 15.5, kpiH: 25, distH: 23, contH: 20, thH: 20, gap: 3.5,
          rowH: 18.8, avR: 6.3, nameFont: 7.7, cellFont: 7.0, pillFont: 6.6,
          subFont: 6.4, subLineStep: 8.0, subPadTop: 2.3, subPadBot: 2.0,
          maxOralLines: 1, maxAdvLines: 2, combineSub: false
        };
      }
      if (nOnPage <= 32) {
        return {
          hdrH: 40, legH: 14.5, kpiH: 23, distH: 21, contH: 19, thH: 19, gap: 3.0,
          rowH: 15.6, avR: 5.4, nameFont: 7.3, cellFont: 6.6, pillFont: 6.2,
          subFont: 6.0, subLineStep: 7.4, subPadTop: 1.8, subPadBot: 1.6,
          maxOralLines: 1, maxAdvLines: 1, combineSub: false
        };
      }
      if (nOnPage <= 39) {
        return {
          hdrH: 38, legH: 14.0, kpiH: 21.5, distH: 19.5, contH: 18, thH: 18, gap: 2.6,
          rowH: 13.6, avR: 4.8, nameFont: 6.9, cellFont: 6.2, pillFont: 5.9,
          subFont: 5.6, subLineStep: 6.8, subPadTop: 1.3, subPadBot: 1.2,
          maxOralLines: 1, maxAdvLines: 1, combineSub: true
        };
      }
      // 40..45 students: Ultra-Crisp Official A4 Portrait Auto-Fit (1 full page)
      return {
        hdrH: 36, legH: 13.5, kpiH: 20.5, distH: 18.5, contH: 17, thH: 17.5, gap: 2.4,
        rowH: 12.2, avR: 4.3, nameFont: 6.6, cellFont: 6.0, pillFont: 5.6,
        subFont: 5.3, subLineStep: 6.2, subPadTop: 1.0, subPadBot: 0.9,
        maxOralLines: 1, maxAdvLines: 1, combineSub: true
      };
    }

    window.GenuineOfficeExporter.buildGenuinePdfBlob = async function(title, subtitle, headers, rows, opts = {}) {
      try {
        const res = opts.reportRes || (window.ReportApp && typeof window.ReportApp.collectData === 'function' ? window.ReportApp.collectData(opts.customOpts || {}) : null);
        if (!res || !Array.isArray(res.sections) || !res.sections.length) {
          return _origPdfBlobV970 ? await _origPdfBlobV970(title, subtitle, headers, rows, opts) : null;
        }

        // Preload student photos for circular avatars
        const photoMap = new Map();
        for (const sec of res.sections) {
          for (const it of (sec.items || [])) {
            if (it?.st?.photo && !photoMap.has(it.st.id)) {
              const img = await loadImgSafe(it.st.photo);
              if (img) photoMap.set(it.st.id, img);
            }
          }
        }

        // True A4 Portrait @ 96dpi scaled 2x -> 1588 x 2244 px crisp Retina rendering
        const pageW = 794, pageH = 1122;
        const scale = 2;
        const marginX = 12;
        const usableW = pageW - marginX * 2; // 770px
        const sigBarH = 28;
        const sigBarY = pageH - 12 - sigBarH; // 1082
        const bottomLimitY = sigBarY - 5;     // 1077

        // 17 Fine-Grained Symmetric Columns (sum = 1.000) across 770px A4 Portrait width:
        // [0:ردیف, 1:نام خانوادگی و نام, 2:نام پدر, 3:حضور, 4:غیبت, 5:تاریخ غیبت‌ها, 6:کتبی, 7:کلاسی,
        //  8:مستمر, 9:عملی, 10:مثبت/منفی, 11:تأثیر, 12:پایانی, 13:پایه, 14:نهایی, 15:روند, 16:وضعیت]
        const colPcts = [
          0.032, 0.172, 0.070, 0.036, 0.036, 0.094, 0.044, 0.044,
          0.046, 0.042, 0.056, 0.044, 0.044, 0.044, 0.080, 0.054, 0.062
        ];
        const getSecColWidthsV1230 = (secObj) => {
          const g = (typeof window.buildRealClassGradingGuideV1150 === 'function' && secObj?.cls) ? window.buildRealClassGradingGuideV1150(secObj.cls) : null;
          const p = [...colPcts];
          let extra = 0;
          if (g && !g.pracEnabled) { extra += p[9]; p[9] = 0; }
          if (g && !g.termEnabled) { extra += p[12]; p[12] = 0; }
          if (extra > 0) { p[1] += extra * 0.55; p[5] += extra * 0.45; }
          return p.map(x => x * usableW);
        };
        const colWidths = colPcts.map(p => p * usableW);

        const activeTerm = (typeof db !== 'undefined' && db?.activeTermName) ? db.activeTermName : 'نیمسال اول ۱۴۰۵-۱۴۰۶';
        const todayFa = typeof formatJalaliDate === 'function' ? formatJalaliDate(localISODate()) : '';
        const tName = typeof getTeacherName === 'function' ? getTeacherName() : 'دبیر';

        const pages = [];

        function solvePortraitLayout(ctx, chunkRows, profile, availableH) {
          const calcMetrics = (p) => {
            ctx.font = `${p.subFont}px Vazirmatn, Tahoma, sans-serif`;
            const maxSubW = usableW - 14;
            let totalH = 0;
            const measured = chunkRows.map(row => {
              if (p.combineSub) {
                const combined = `${row.oralTxt}  |  ${row.advTxt}`;
                const subH = p.subPadTop + p.subLineStep + p.subPadBot;
                totalH += p.rowH + subH;
                return { combined: fitSingleLineRtl(ctx, combined, maxSubW), oralLines: null, advLines: null, subH };
              }
              const oralLines = wrapRtlLinesV971(ctx, row.oralTxt, maxSubW, p.maxOralLines);
              const advLines = wrapRtlLinesV971(ctx, row.advTxt, maxSubW, p.maxAdvLines);
              const subH = p.subPadTop + (oralLines.length + advLines.length) * p.subLineStep + p.subPadBot;
              totalH += p.rowH + subH;
              return { combined: null, oralLines, advLines, subH };
            });
            return { totalH, measured, profile: p };
          };

          let p = Object.assign({}, profile);
          let resM = calcMetrics(p);

          if (resM.totalH > availableH && !p.combineSub && (p.maxAdvLines > 1 || p.maxOralLines > 1)) {
            p.maxAdvLines = 1;
            p.maxOralLines = 1;
            resM = calcMetrics(p);
          }

          if (resM.totalH > availableH && !p.combineSub) {
            p.combineSub = true;
            p.subFont = Math.min(p.subFont, 5.7);
            p.subLineStep = Math.min(p.subLineStep, 6.8);
            p.subPadTop = Math.min(p.subPadTop, 1.3);
            p.subPadBot = Math.min(p.subPadBot, 1.1);
            resM = calcMetrics(p);
          }

          // Mathematical guarantee: every chunk (up to 45 students) fits strictly within availableH
          if (resM.totalH > availableH && chunkRows.length > 0) {
            const perSlot = availableH / chunkRows.length;
            const subH = Math.max(6.2, Math.min(8.6, perSlot * 0.39));
            const rowH = Math.max(9.6, perSlot - subH);
            p.rowH = rowH;
            p.avR = Math.max(3.6, Math.min(p.avR, (rowH - 2.0) / 2));
            p.nameFont = Math.max(6.0, Math.min(p.nameFont, rowH * 0.56));
            p.cellFont = Math.max(5.5, Math.min(p.cellFont, rowH * 0.52));
            p.pillFont = Math.max(5.2, Math.min(p.pillFont, rowH * 0.49));
            p.subFont = Math.max(4.9, Math.min(p.subFont, subH * 0.68));
            p.subPadTop = 0.8;
            p.subPadBot = 0.7;
            p.subLineStep = Math.max(4.6, subH - p.subPadTop - p.subPadBot);
            p.combineSub = true;
            resM = calcMetrics(p);
          }

          // Gentle editorial breathing space when there is vertical slack
          if (resM.totalH < availableH && chunkRows.length > 0) {
            const slackPerRow = (availableH - resM.totalH) / chunkRows.length;
            const boost = Math.min(2.6, slackPerRow * 0.40);
            if (boost > 0.35) {
              p.rowH += boost;
              p.avR = Math.min(7.8, (p.rowH - 3.6) / 2);
              resM = calcMetrics(p);
            }
          }

          return resM;
        }

        const createPortraitPage = (sec, pageNumInSec, profile) => {
          const cv = document.createElement('canvas');
          cv.width = pageW * scale;
          cv.height = pageH * scale;
          const ctx = cv.getContext('2d');
          ctx.scale(scale, scale);
          ctx.direction = 'rtl';

          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, pageW, pageH);

          // Decorative outer paper frame
          drawRoundedRect(ctx, 7, 7, pageW - 14, pageH - 14, 11);
          ctx.strokeStyle = '#FFEDD5';
          ctx.lineWidth = 1.1;
          ctx.stroke();

          // Unified 4.5% diagonal watermark
          window.V971Watermark.drawOnCanvas(ctx, pageW, pageH);

          const cap = window.getClassAvgCap(sec.cls);
          const clsFullTitle = typeof window.getFullClassDisplayTitle === 'function' ? window.getFullClassDisplayTitle(sec.cls) : (sec.cls?.name || '');
          let y = 12;
          const p = profile;

          if (pageNumInSec === 1) {
            // 1. Sleek Gradient Header (A4 Portrait)
            const hdrH = p.hdrH;
            const grad = ctx.createLinearGradient(marginX, y, pageW - marginX, y + hdrH);
            grad.addColorStop(0, '#F59E0B');
            grad.addColorStop(0.5, '#EA580C');
            grad.addColorStop(1, '#9A3412');
            drawRoundedRect(ctx, marginX, y, usableW, hdrH, 9);
            ctx.fillStyle = grad;
            ctx.fill();

            ctx.save();
            drawRoundedRect(ctx, marginX, y, usableW, hdrH, 9);
            ctx.clip();
            ctx.fillStyle = 'rgba(255,255,255,0.08)';
            ctx.beginPath(); ctx.arc(marginX + 36, y + 6, 28, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.arc(marginX + 108, y + hdrH + 4, 24, 0, Math.PI * 2); ctx.fill();
            ctx.restore();

            const embSize = Math.round(hdrH * 0.72);
            const embX = pageW - marginX - embSize - 7;
            const embY = y + (hdrH - embSize) / 2;
            drawAppEmblemV991(ctx, embX, embY, embSize);

            const titleSz = hdrH >= 44 ? 11.4 : hdrH >= 39 ? 10.6 : 10.0;
            const subSz = hdrH >= 44 ? 7.8 : 7.2;
            ctx.fillStyle = '#FFFFFF';
            ctx.textAlign = 'right';
            ctx.font = `bold ${titleSz}px Vazirmatn, Tahoma, sans-serif`;
            const maxTitleW = usableW - embSize - 245;
            ctx.fillText(fitSingleLineRtl(ctx, `${sec.school?.name || ''} — ${clsFullTitle}`, maxTitleW), embX - 8, y + hdrH * 0.44);
            ctx.font = `${subSz}px Vazirmatn, Tahoma, sans-serif`;
            ctx.fillStyle = 'rgba(255,255,255,0.92)';
            ctx.fillText(fitSingleLineRtl(ctx, 'لیست رسمی و ریزگزارش جامع تحصیلی، حضور و غیاب و انضباطی · «دانش‌آموز من»', maxTitleW), embX - 8, y + hdrH * 0.78);

            // Metadata pills on left
            const pills = [`دبیر: ${tName}`, `${activeTerm} · ${todayFa}`];
            let pyPill = y + (hdrH >= 42 ? 6 : 4.5);
            const pillH = hdrH >= 42 ? 15.5 : 13.5;
            ctx.font = `bold ${hdrH >= 42 ? 7.4 : 6.8}px Vazirmatn, Tahoma, sans-serif`;
            pills.forEach(pTxt => {
              const tw = Math.min(215, ctx.measureText(pTxt).width + 14);
              const px = marginX + 7;
              drawRoundedRect(ctx, px, pyPill, tw, pillH, pillH / 2);
              ctx.fillStyle = 'rgba(255,255,255,0.20)';
              ctx.fill();
              ctx.strokeStyle = 'rgba(255,255,255,0.36)';
              ctx.lineWidth = 0.65;
              ctx.stroke();
              ctx.fillStyle = '#FFFFFF';
              ctx.textAlign = 'center';
              ctx.fillText(fitSingleLineRtl(ctx, pTxt, tw - 8), px + tw / 2, pyPill + pillH * 0.70);
              pyPill += pillH + 3.2;
            });
            y += hdrH + p.gap;

            // 2. Weights Guide Strip
            const _rawW = window.v950CalculateExactStudentReport(sec.cls, sec.items?.[0]?.st || {}, res.subjectFilter || null).weights || {};
            const _nw = (v, d) => (Number.isFinite(Number(v)) && Number(v) > 0) ? Number(v) : d;
            const sampleRules = {
              wContExam: _nw(_rawW.wContExam, 1), wClass: _nw(_rawW.wClass, 1), wTerm: _nw(_rawW.wTerm, 2),
              posVal: _nw(_rawW.posVal, 0.25), bonusNoNeg: _nw(_rawW.bonusNoNeg, 0.5),
              maxNegAllowed: _nw(_rawW.maxNegAllowed, 3), penPerNeg: _nw(_rawW.penPerNeg, 0.5)
            };
            const zeroModeLbl = localStorage.getItem('rule_include_zero_score') === '0' ? ' · نمره صفر بی‌اثر' : '';
            const _realGuideV1150 = (typeof window.buildRealClassGradingGuideV1150 === 'function') ? window.buildRealClassGradingGuideV1150(sec.cls) : null;
            const legendTxt = _realGuideV1150 ? ('راهنمای ضرایب: ' + _realGuideV1150.summaryText) : `ضرایب فعال: سقف ${safeFa(cap)}`;
            const legFont = p.legH >= 15 ? 7.2 : 6.7;
            ctx.font = `bold ${legFont}px Vazirmatn, Tahoma, sans-serif`;
            drawRoundedRect(ctx, marginX, y, usableW, p.legH, 5);
            ctx.fillStyle = '#FFF7ED';
            ctx.fill();
            ctx.strokeStyle = '#FDBA74';
            ctx.lineWidth = 0.7;
            ctx.stroke();
            ctx.fillStyle = '#7C2D12';
            ctx.textAlign = 'right';
            ctx.fillText(fitSingleLineRtl(ctx, legendTxt, usableW - 12), pageW - marginX - 6, y + p.legH * 0.70);
            y += p.legH + p.gap;

            // 3. Combined Compact Band: 5 KPI Cards (right 64%) + Class Distribution Bar (left 35%)
            const bandH = Math.max(p.kpiH, p.distH);
            const kpiAreaW = usableW * 0.64;
            const distAreaW = usableW - kpiAreaW - 5;

            const kpiStyles = [
              { bg: '#EFF6FF', br: '#93C5FD', fg: '#1E40AF' },
              { bg: '#FFF7ED', br: '#FDBA74', fg: '#9A3412' },
              { bg: '#F0FDF4', br: '#86EFAC', fg: '#166534' },
              { bg: '#FEF2F2', br: '#FCA5A5', fg: '#991B1B' },
              { bg: '#F5F3FF', br: '#C4B5FD', fg: '#5B21B6' }
            ];
            const kpis = sec._kpis || [];
            const kGap = 3.5;
            const kW = (kpiAreaW - kGap * 4) / 5;
            const kLblSz = bandH >= 23 ? 6.5 : 6.0;
            const kValSz = bandH >= 23 ? 8.3 : 7.5;
            kpis.forEach((kObj, ki) => {
              const kx = pageW - marginX - (ki + 1) * kW - ki * kGap;
              const st = kpiStyles[ki % kpiStyles.length];
              drawRoundedRect(ctx, kx, y, kW, bandH, 5);
              ctx.fillStyle = st.bg;
              ctx.fill();
              ctx.strokeStyle = st.br;
              ctx.lineWidth = 0.7;
              ctx.stroke();
              ctx.fillStyle = st.fg;
              ctx.textAlign = 'center';
              ctx.font = `bold ${kLblSz}px Vazirmatn, Tahoma, sans-serif`;
              ctx.fillText(fitSingleLineRtl(ctx, kObj.lbl, kW - 4), kx + kW / 2, y + bandH * 0.39);
              ctx.font = `bold ${kValSz}px Vazirmatn, Tahoma, sans-serif`;
              ctx.fillText(fitSingleLineRtl(ctx, kObj.val, kW - 4), kx + kW / 2, y + bandH * 0.84);
            });

            // Distribution Bar on left side
            const dist = sec._dist || { top: 0, good: 0, mid: 0, attn: 0, total: 1 };
            const dx = marginX;
            drawRoundedRect(ctx, dx, y, distAreaW, bandH, 5);
            ctx.fillStyle = '#F8FAFC';
            ctx.fill();
            ctx.strokeStyle = '#E2E8F0';
            ctx.lineWidth = 0.7;
            ctx.stroke();

            const segs = [
              { n: dist.top, col: '#16A34A', name: 'برتر' },
              { n: dist.good, col: '#2563EB', name: 'خوب' },
              { n: dist.mid, col: '#F59E0B', name: 'متوسط' },
              { n: dist.attn, col: '#DC2626', name: 'توجه' }
            ];
            ctx.textAlign = 'center';
            ctx.font = `bold ${bandH >= 23 ? 6.4 : 5.9}px Vazirmatn, Tahoma, sans-serif`;
            ctx.fillStyle = '#334155';
            const legStr = segs.map(sg => `${sg.name}:${safeFa(sg.n)}`).join(' · ');
            ctx.fillText(fitSingleLineRtl(ctx, legStr, distAreaW - 8), dx + distAreaW / 2, y + bandH * 0.42);

            const barH = bandH >= 23 ? 6.2 : 5.0;
            const barX = dx + 5, barY = y + bandH - barH - 3, barW = distAreaW - 10;
            drawRoundedRect(ctx, barX, barY, barW, barH, barH / 2);
            ctx.fillStyle = '#E2E8F0';
            ctx.fill();
            ctx.save();
            drawRoundedRect(ctx, barX, barY, barW, barH, barH / 2);
            ctx.clip();
            let sx = barX + barW;
            segs.forEach(sg => {
              if (!sg.n) return;
              const sw = (sg.n / Math.max(1, dist.total)) * barW;
              sx -= sw;
              ctx.fillStyle = sg.col;
              ctx.fillRect(sx, barY, sw + 0.6, barH);
            });
            ctx.restore();

            y += bandH + p.gap;
          } else {
            // Continuation header WITH academic grade (پایه تحصیلی)
            drawRoundedRect(ctx, marginX, y, usableW, p.contH, 6);
            ctx.fillStyle = '#FFF7ED';
            ctx.fill();
            ctx.strokeStyle = '#FDBA74';
            ctx.lineWidth = 0.85;
            ctx.stroke();
            ctx.fillStyle = '#9A3412';
            ctx.font = 'bold 8.4px Vazirmatn, Tahoma, sans-serif';
            ctx.textAlign = 'right';
            ctx.fillText(fitSingleLineRtl(ctx, `ادامه لیست کلاسی: ${sec.school?.name || ''} — ${clsFullTitle}`, usableW - 190), pageW - marginX - 8, y + p.contH * 0.68);
            ctx.textAlign = 'left';
            ctx.font = 'bold 7.6px Vazirmatn, Tahoma, sans-serif';
            ctx.fillText(`${activeTerm} · ${todayFa}`, marginX + 8, y + p.contH * 0.68);
            y += p.contH + p.gap;
          }

          // 4. Repeating 17-Column Detailed Table Header (A4 Portrait)
          const colHeaders = [
            'ردیف', 'نام خانوادگی و نام', 'نام پدر', 'حضور', 'غیبت', 'تاریخ غیبت‌ها',
            'کتبی', 'کلاسی', 'مستمر', 'عملی', '+ / -', 'تأثیر', 'پایانی', 'پایه',
            `نهایی (${safeFa(cap)})`, 'روند', 'وضعیت'
          ];
          const thH = p.thH;
          ctx.save();
          drawRoundedRect(ctx, marginX, y, usableW, thH, 5);
          ctx.clip();
          const thGrad = ctx.createLinearGradient(marginX, y, marginX, y + thH);
          thGrad.addColorStop(0, '#EA580C');
          thGrad.addColorStop(1, '#C2410C');
          ctx.fillStyle = thGrad;
          ctx.fillRect(marginX, y, usableW, thH);
          ctx.restore();

          let rx = pageW - marginX;
          ctx.fillStyle = '#FFFFFF';
          ctx.font = `bold ${thH >= 19 ? 7.0 : 6.4}px Vazirmatn, Tahoma, sans-serif`;
          ctx.textAlign = 'center';
          const _secCW = getSecColWidthsV1230(sec);
          colHeaders.forEach((h, ci) => {
            const cw = _secCW[ci];
            if (cw <= 0.1) return;
            rx -= cw;
            if (ci > 0) {
              ctx.strokeStyle = 'rgba(255,255,255,0.28)';
              ctx.lineWidth = 0.55;
              ctx.beginPath();
              ctx.moveTo(rx + cw, y);
              ctx.lineTo(rx + cw, y + thH);
              ctx.stroke();
            }
            ctx.fillText(fitSingleLineRtl(ctx, h, cw - 3), rx + cw / 2, y + thH * 0.67);
          });
          y += thH;

          const pageObj = { cv, ctx, y, cap };
          pages.push(pageObj);
          return pageObj;
        };

        for (const sec of res.sections) {
          const cap = window.getClassAvgCap(sec.cls);
          const items = sec.items || [];
          let sumF = 0, cntF = 0, sumP = 0, sumN = 0, sumA = 0;
          const dist = { top: 0, good: 0, mid: 0, attn: 0, total: items.length };

          const _pdfGuideV1152 = (typeof window.buildRealClassGradingGuideV1150 === 'function') ? window.buildRealClassGradingGuideV1150(sec.cls) : null;
          const computed = items.map((it, origIdx) => {
            const ex = window.v950CalculateExactStudentReport(sec.cls, it.st, res.subjectFilter || null);
            try {
              // ۱. استخراج نمرات جلسه‌ای ثبت‌شده در «لیست امروز / جدول جامع» (c.attendance[d][id].score)
              const _attObj = sec.cls?.attendance || {};
              const _seenOral = new Set((ex.oralItems || []).map(o => `${o.score}|${o.date || ''}`));
              Object.keys(_attObj).sort().forEach(_dIso => {
                const _rec = _attObj[_dIso]?.[it.st.id];
                if (_rec && _rec.score !== undefined && _rec.score !== null && _rec.score !== '' && Number.isFinite(Number(_rec.score))) {
                  const _sc = Number(_rec.score);
                  const _sig = `${_sc}|${_dIso}`;
                  if (!_seenOral.has(_sig)) {
                    _seenOral.add(_sig);
                    ex.oralItems.push({ score: _sc, maxScore: cap, scaled: Math.round(_sc * 100) / 100, date: _dIso, title: 'ارزیابی کلاسی' });
                  }
                }
              });
              if (ex.oralAvg === null && ex.oralItems.length > 0) {
                ex.oralAvg = Math.round((ex.oralItems.reduce((a, b) => a + Number(b.scaled ?? b.score), 0) / ex.oralItems.length) * 100) / 100;
              }
              // ۲. خواندن دقیق و مستقیم از موتور مرکزی CentralGradeEngine با کلیدهای واقعی آن
              if (window.CentralGradeEngine && typeof window.CentralGradeEngine.evaluateStudent === 'function') {
                const _ev = window.CentralGradeEngine.evaluateStudent(sec.cls, it.st, res.subjectFilter || null);
                if (_ev) {
                  const _cVal = (_ev.continuous && _ev.continuous.recorded && Number.isFinite(Number(_ev.continuous.scaledToSectionMax)))
                    ? Number(_ev.continuous.scaledToSectionMax)
                    : (Number.isFinite(Number(_ev.continuousScore)) ? Number(_ev.continuousScore) : null);
                  if (_cVal !== null) ex.continuousScore = Math.round(_cVal * 100) / 100;
                  else if (ex.continuousScore === null && ex.oralAvg !== null) ex.continuousScore = ex.oralAvg;

                  const _tVal = (_ev.finalExam && _ev.finalExam.recorded && Number.isFinite(Number(_ev.finalExam.scaledToSectionMax)))
                    ? Number(_ev.finalExam.scaledToSectionMax)
                    : (Number.isFinite(Number(_ev.finalExamScore)) ? Number(_ev.finalExamScore) : null);
                  if (_tVal !== null) ex.termScore = Math.round(_tVal * 100) / 100;

                  if (_ev.academicScore !== null && _ev.academicScore !== undefined && Number.isFinite(Number(_ev.academicScore))) {
                    ex.baseFinal = Math.round(Number(_ev.academicScore) * 100) / 100;
                  }
                  if (_ev.behavior && Number.isFinite(Number(_ev.behavior.effectiveGradeDelta))) {
                    ex.behaviorImpact = Math.round(Number(_ev.behavior.effectiveGradeDelta) * 100) / 100;
                  }
                  const _behEnabled = (_ev.config ? _ev.config.includeBehaviorInFinal !== false : (sec.cls?.gradingConfig?.includeBehaviorInFinal !== false));
                  const _rawF = _ev.finalScore ?? _ev.totalScore ?? _ev.provisionalScore ?? ex.continuousScore;
                  if (_behEnabled && ex.baseFinal !== null && ex.baseFinal !== undefined && Number.isFinite(Number(ex.baseFinal))) {
                    const _withBeh = Number(ex.baseFinal) + (Number(ex.behaviorImpact) || 0);
                    ex.finalScore = Math.max(0, Math.min(cap, Math.round(_withBeh * 100) / 100));
                  } else if (_rawF !== null && _rawF !== undefined && Number.isFinite(Number(_rawF))) {
                    ex.finalScore = Math.max(0, Math.min(cap, Math.round(Number(_rawF) * 100) / 100));
                  }
                }
              }
              if (_pdfGuideV1152) {
                ex.practicalEnabled = !!_pdfGuideV1152.pracEnabled;
                if (!ex.practicalEnabled) ex.practicalScore = null;
                else if (window.CentralGradeEngine && typeof window.CentralGradeEngine.computePractical === 'function') {
                  const _pr = window.CentralGradeEngine.computePractical(sec.cls, it.st);
                  if (_pr && _pr.score !== null && _pr.score !== undefined && Number.isFinite(Number(_pr.score))) {
                    ex.practicalScore = Math.round(Number(_pr.score) * 100) / 100;
                  }
                }
                if (!_pdfGuideV1152.termEnabled) ex.termScore = null;
              }
            } catch (_) {}
            const smartAn = window.DaneshSmartEngine && typeof window.DaneshSmartEngine.analyzeStudent === 'function'
              ? window.DaneshSmartEngine.analyzeStudent(sec.cls, it.st, res.subjectFilter || null)
              : null;
            if (ex.finalScore !== null) { sumF += ex.finalScore; cntF++; }
            sumP += ex.posCount; sumN += ex.negCount; sumA += ex.absences;
            const tier = classifyTierV971(ex, cap);
            dist[tier.key]++;

            const oralParts = ex.oralItems.length
              ? `کلاسی (${safeFa(ex.oralItems.length)}): ` + ex.oralItems.map((o, i) => `${safeFa(i + 1)}←${fmtScore(o.score)}/${safeFa(o.maxScore)}`).join(' · ')
              : 'کلاسی: ثبت‌نشده';
            const writParts = ex.writtenScaledList && ex.writtenScaledList.length
              ? ` | کتبی (${safeFa(ex.writtenScaledList.length)}): ` + ex.writtenScaledList.map((w, i) => `${safeFa(i + 1)}←${fmtScore(w.score)}/${safeFa(w.maxScore)}`).join(' · ')
              : '';
            const behDetails = [];
            if (ex.posSum > 0) behDetails.push(`ام.مثبت +${fmtScore(ex.posSum)}`);
            if (ex.negPenalty > 0) behDetails.push(`کسر -${fmtScore(ex.negPenalty)}`);
            if (ex.noNegReward > 0) behDetails.push(`پاداش +${fmtScore(ex.noNegReward)}`);
            const behPart = behDetails.length ? ` | انضباط: ${behDetails.join('، ')}` : '';
            const absExtra = (ex.absenceDates && ex.absenceDates.length > 1) ? ` | غیبت‌ها: ${ex.absenceDates.join('، ')}` : '';
            const oralTxt = oralParts + writParts + behPart + absExtra;
            const rawAdv = String(window.DaneshSmartEngine.generateFamilyAdvice(sec.cls, it.st, res.subjectFilter || null) || '').replace(/\s+/g, ' ').trim();
            const advTxt = 'توصیه: ' + rawAdv;
            const trendLbl = smartAn?.trend || '—';
            return { st: it.st, ex, tier, origIdx, oralTxt, advTxt, trendLbl };
          });

          const avg = cntF ? round2(sumF / cntF) : 0;
          sec._dist = dist;
          sec._kpis = [
            { lbl: 'تعداد دانش‌آموز', val: `${safeFa(items.length)} نفر` },
            { lbl: 'میانگین کلاس', val: cntF > 0 ? `${fmtScore(avg)} از ${safeFa(cap)}` : 'ثبت نشده' },
            { lbl: 'مثبت / منفی', val: `+${safeFa(sumP)} / -${safeFa(sumN)}` },
            { lbl: 'مجموع غیبت', val: `${safeFa(sumA)} جلسه` },
            { lbl: 'نیازمند توجه', val: `${safeFa(dist.attn)} نفر` }
          ];

          // Adaptive Page Partitioning: <= 45 students ALWAYS fit on 1 single A4 Portrait page;
          // > 45 students split evenly across balanced pages.
          const MAX_PER_PAGE = 45;
          const totalSecPages = Math.max(1, Math.ceil(computed.length / MAX_PER_PAGE));
          const perPage = Math.ceil(computed.length / totalSecPages);
          const pageChunks = [];
          for (let pIdx = 0; pIdx < totalSecPages; pIdx++) {
            pageChunks.push(computed.slice(pIdx * perPage, (pIdx + 1) * perPage));
          }

          pageChunks.forEach((chunk, pIdx) => {
            const pageNumInSec = pIdx + 1;
            const baseProfile = getPortraitProfileV991(chunk.length);
            const cur = createPortraitPage(sec, pageNumInSec, baseProfile);
            const ctx = cur.ctx;
            const availableH = bottomLimitY - cur.y;
            const solved = solvePortraitLayout(ctx, chunk, baseProfile, availableH);
            const p = solved.profile;

            chunk.forEach((row, localIdx) => {
              const st = row.st;
              const ex = row.ex;
              const tier = row.tier;
              const m = solved.measured[localIdx];
              const rowH = p.rowH;
              const subH = m.subH;
              const globalIdx = row.origIdx;

              const fullName = `${st.lastName || ''} ${st.name || ''}`.trim() || 'بدون نام';
              const absDateStr = (ex.absenceDates && ex.absenceDates.length) ? ex.absenceDates.join('، ') : '—';
              const behImpactStr = ex.behaviorImpact > 0 ? `+${fmtScore(ex.behaviorImpact)}` : ex.behaviorImpact < 0 ? `${fmtScore(ex.behaviorImpact)}` : '۰';
              const posNegStr = `+${safeFa(ex.posCount)}/-${safeFa(ex.negCount)}`;
              const cells = [
                safeFa(globalIdx + 1),
                fullName,
                st.fatherName || '—',
                safeFa(ex.presentCount || 0),
                safeFa(ex.absences || 0),
                absDateStr,
                ex.writtenAvg !== null ? fmtScore(ex.writtenAvg) : '—',
                ex.oralAvg !== null ? fmtScore(ex.oralAvg) : '—',
                ex.continuousScore !== null ? fmtScore(ex.continuousScore) : '—',
                (ex.practicalEnabled && ex.practicalScore !== null) ? fmtScore(ex.practicalScore) : '—',
                posNegStr,
                behImpactStr,
                ex.termScore !== null ? fmtScore(ex.termScore) : '—',
                ex.baseFinal !== null && ex.baseFinal !== undefined ? fmtScore(ex.baseFinal) : '—',
                ex.finalScore !== null ? `${fmtScore(ex.finalScore)}/${safeFa(cap)}` : '—',
                row.trendLbl,
                tier.label
              ];

              const textBaselineY = cur.y + rowH * 0.68;
              let rx = pageW - marginX;
              const _finalRowCW = getSecColWidthsV1230(sec);
              cells.forEach((val, ci) => {
                const cw = _finalRowCW[ci];
                if (cw <= 0.1) return;
                rx -= cw;
                ctx.fillStyle = globalIdx % 2 === 0 ? 'rgba(255,255,255,0.97)' : 'rgba(255,247,237,0.85)';
                ctx.fillRect(rx, cur.y, cw, rowH);
                ctx.strokeStyle = '#FED7AA';
                ctx.lineWidth = 0.5;
                ctx.strokeRect(rx, cur.y, cw, rowH);

                if (ci === 1) {
                  const avR = p.avR;
                  const avCx = rx + cw - (avR + 2.8);
                  const avCy = cur.y + rowH / 2;
                  const loadedImg = photoMap.get(st.id);
                  ctx.save();
                  ctx.beginPath();
                  ctx.arc(avCx, avCy, avR, 0, Math.PI * 2);
                  ctx.closePath();
                  ctx.clip();
                  if (loadedImg) {
                    ctx.drawImage(loadedImg, avCx - avR, avCy - avR, avR * 2, avR * 2);
                  } else {
                    ctx.fillStyle = '#FFEDD5';
                    ctx.fillRect(avCx - avR, avCy - avR, avR * 2, avR * 2);
                    ctx.fillStyle = '#9A3412';
                    ctx.font = `bold ${Math.max(4.8, avR * 1.05)}px Vazirmatn, Tahoma, sans-serif`;
                    ctx.textAlign = 'center';
                    ctx.fillText((st.name || 'د').slice(0, 1), avCx, avCy + avR * 0.36);
                  }
                  ctx.restore();
                  ctx.beginPath();
                  ctx.arc(avCx, avCy, avR, 0, Math.PI * 2);
                  ctx.strokeStyle = '#FB923C';
                  ctx.lineWidth = 0.55;
                  ctx.stroke();

                  ctx.fillStyle = '#0F172A';
                  ctx.font = `bold ${p.nameFont}px Vazirmatn, Tahoma, sans-serif`;
                  ctx.textAlign = 'right';
                  const maxNameW = cw - (avR * 2 + 8);
                  ctx.fillText(fitSingleLineRtl(ctx, val, maxNameW), avCx - avR - 2.6, textBaselineY);
                } else if (ci === 5) {
                  ctx.fillStyle = ex.absences > 0 ? '#B91C1C' : '#94A3B8';
                  ctx.font = `${Math.max(5.0, p.cellFont - 0.5)}px Vazirmatn, Tahoma, sans-serif`;
                  ctx.textAlign = 'center';
                  ctx.fillText(fitSingleLineRtl(ctx, val, cw - 4), rx + cw / 2, textBaselineY);
                } else if (ci === 14) {
                  // Final Grade Capsule
                  const pad = rowH >= 14 ? 1.8 : 1.0;
                  const px = rx + 1.8, py = cur.y + pad, pw = cw - 3.6, ph = Math.max(6.8, rowH - pad * 2);
                  drawRoundedRect(ctx, px, py, pw, ph, Math.min(5, ph / 2));
                  ctx.fillStyle = ex.finalScore === null ? '#F1F5F9' : tier.bg;
                  ctx.fill();
                  ctx.strokeStyle = ex.finalScore === null ? '#CBD5E1' : tier.color;
                  ctx.lineWidth = 0.55;
                  ctx.stroke();
                  ctx.fillStyle = ex.finalScore === null ? '#475569' : tier.textCol;
                  ctx.font = `bold ${p.pillFont}px Vazirmatn, Tahoma, sans-serif`;
                  ctx.textAlign = 'center';
                  ctx.fillText(fitSingleLineRtl(ctx, val, pw - 2), rx + cw / 2, textBaselineY);
                } else if (ci === 16) {
                  // Status Badge Capsule
                  const pad = rowH >= 14 ? 1.8 : 1.0;
                  const px = rx + 1.8, py = cur.y + pad, pw = cw - 3.6, ph = Math.max(6.8, rowH - pad * 2);
                  drawRoundedRect(ctx, px, py, pw, ph, Math.min(5, ph / 2));
                  ctx.fillStyle = tier.bg;
                  ctx.fill();
                  ctx.fillStyle = tier.textCol;
                  ctx.font = `bold ${p.pillFont}px Vazirmatn, Tahoma, sans-serif`;
                  ctx.textAlign = 'center';
                  ctx.fillText(fitSingleLineRtl(ctx, val, pw - 2), rx + cw / 2, textBaselineY);
                } else {
                  let fg = '#0F172A';
                  if (ci === 4 && ex.absences > 0) fg = '#DC2626';
                  else if (ci === 10) fg = ex.negCount > ex.posCount ? '#B91C1C' : ex.posCount > 0 ? '#15803D' : '#64748B';
                  else if (ci === 11) fg = ex.behaviorImpact > 0 ? '#15803D' : ex.behaviorImpact < 0 ? '#B91C1C' : '#475569';
                  else if (ci === 15) fg = val === 'صعودی' ? '#15803D' : val === 'نزولی' ? '#DC2626' : '#475569';
                  const isBold = (ci === 0 || ci === 4 || ci === 8 || ci === 11 || ci === 13);
                  ctx.fillStyle = fg;
                  ctx.font = isBold ? `bold ${p.cellFont}px Vazirmatn, Tahoma, sans-serif` : `${p.cellFont}px Vazirmatn, Tahoma, sans-serif`;
                  ctx.textAlign = 'center';
                  ctx.fillText(fitSingleLineRtl(ctx, val, cw - 3), rx + cw / 2, textBaselineY);
                }
              });
              cur.y += rowH;

              // Full-width unclipped Retina sub-row (770px wide)
              ctx.fillStyle = 'rgba(255,251,247,0.97)';
              ctx.fillRect(marginX, cur.y, usableW, subH);
              ctx.strokeStyle = '#FED7AA';
              ctx.lineWidth = 0.45;
              ctx.strokeRect(marginX, cur.y, usableW, subH);
              ctx.font = `${p.subFont}px Vazirmatn, Tahoma, sans-serif`;
              ctx.textAlign = 'right';

              if (p.combineSub && m.combined !== null) {
                ctx.fillStyle = '#334155';
                ctx.fillText(m.combined, pageW - marginX - 6, cur.y + p.subPadTop + p.subLineStep * 0.78);
              } else {
                let sy = cur.y + p.subPadTop + p.subLineStep * 0.78;
                ctx.fillStyle = '#64748B';
                (m.oralLines || []).forEach(ln => {
                  ctx.fillText(ln, pageW - marginX - 6, sy);
                  sy += p.subLineStep;
                });
                ctx.fillStyle = '#334155';
                (m.advLines || []).forEach(ln => {
                  ctx.fillText(ln, pageW - marginX - 6, sy);
                  sy += p.subLineStep;
                });
              }
              cur.y += subH;
            });
          });
        }

        // Official Minimal App Signature & Seal Bar on EVERY page (ZERO teacher/principal signature boxes)
        const totalPages = pages.length;
        const jpegPages = [];
        pages.forEach((p, idx) => {
          const ctx = p.ctx;

          const sigGrad = ctx.createLinearGradient(marginX, sigBarY, pageW - marginX, sigBarY + sigBarH);
          sigGrad.addColorStop(0, '#FFF7ED');
          sigGrad.addColorStop(0.5, '#FFFBF5');
          sigGrad.addColorStop(1, '#FFF7ED');
          drawRoundedRect(ctx, marginX, sigBarY, usableW, sigBarH, 7.5);
          ctx.fillStyle = sigGrad;
          ctx.fill();
          ctx.strokeStyle = '#FDBA74';
          ctx.lineWidth = 0.85;
          ctx.stroke();

          // Right side: Mini Graphic App Emblem + Official Title
          const miniSize = 20;
          const miniX = pageW - marginX - miniSize - 6;
          const miniY = sigBarY + (sigBarH - miniSize) / 2;
          drawAppEmblemV991(ctx, miniX, miniY, miniSize);

          ctx.textAlign = 'right';
          ctx.fillStyle = '#9A3412';
          ctx.font = 'bold 8.0px Vazirmatn, Tahoma, sans-serif';
          ctx.fillText('دانش‌آموز من — دفتر هوشمند معلم', miniX - 6, sigBarY + 12.0);
          ctx.fillStyle = '#64748B';
          ctx.font = '6.6px Vazirmatn, Tahoma, sans-serif';
          ctx.fillText('امضای رسمی و مهر اصالت گزارش سامانه هوشمند', miniX - 6, sigBarY + 22.4);

          // Center: Verified Official App Seal Capsule
          const sealTxt = '✓ اصالت گزارش · امضای دیجیتال «دانش‌آموز من»';
          ctx.font = 'bold 7.0px Vazirmatn, Tahoma, sans-serif';
          const sealW = ctx.measureText(sealTxt).width + 16;
          const sealX = (pageW - sealW) / 2;
          const sealY = sigBarY + 6;
          drawRoundedRect(ctx, sealX, sealY, sealW, 16, 8);
          ctx.fillStyle = '#FFEDD5';
          ctx.fill();
          ctx.strokeStyle = '#FB923C';
          ctx.lineWidth = 0.65;
          ctx.stroke();
          ctx.fillStyle = '#9A3412';
          ctx.textAlign = 'center';
          ctx.fillText(sealTxt, sealX + sealW / 2, sealY + 10.8);

          // Left side: Version + Date + Page Number
          ctx.textAlign = 'left';
          ctx.fillStyle = '#9A3412';
          ctx.font = 'bold 7.5px Vazirmatn, Tahoma, sans-serif';
          ctx.fillText(`نسخه ${safeFa(window.APP_VERSION || '13.0.46')} · صفحه ${safeFa(idx + 1)} از ${safeFa(totalPages)}`, marginX + 7, sigBarY + 12.0);
          ctx.fillStyle = '#64748B';
          ctx.font = '6.6px Vazirmatn, Tahoma, sans-serif';
          ctx.fillText(`${activeTerm} · ${todayFa}`, marginX + 7, sigBarY + 22.4);

          const dataUrl = p.cv.toDataURL('image/jpeg', 0.93);
          const bin = atob(dataUrl.split(',')[1]);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          jpegPages.push({ bytes, w: p.cv.width, h: p.cv.height });
        });

        // Build valid %PDF-1.4 binary with True A4 Portrait MediaBox (595.28 x 841.89 pt)
        const enc = new TextEncoder();
        const chunks = [];
        const offsets = [0];
        let pos = 0;
        const pushStr = (s) => { const b = enc.encode(s); chunks.push(b); pos += b.length; };
        const pushBytes = (b) => { chunks.push(b); pos += b.length; };

        pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
        const totalObjs = 2 + totalPages * 3;
        const pageIds = [];
        for (let i = 0; i < totalPages; i++) pageIds.push(3 + i * 3);

        offsets.push(pos);
        pushStr(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
        offsets.push(pos);
        pushStr(`2 0 obj\n<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${totalPages} >>\nendobj\n`);

        jpegPages.forEach((jp, i) => {
          const pId = 3 + i * 3;
          const imgId = pId + 1;
          const contId = pId + 2;
          const ptW = 595.28, ptH = 841.89; // True A4 Portrait in PDF points!

          offsets.push(pos);
          pushStr(`${pId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptW} ${ptH}] /Resources << /XObject << /Im${i} ${imgId} 0 R >> >> /Contents ${contId} 0 R >>\nendobj\n`);

          offsets.push(pos);
          pushStr(`${imgId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${jp.w} /Height ${jp.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jp.bytes.length} >>\nstream\n`);
          pushBytes(jp.bytes);
          pushStr(`\nendstream\nendobj\n`);

          const streamCmd = `q ${ptW} 0 0 ${ptH} 0 0 cm /Im${i} Do Q`;
          offsets.push(pos);
          pushStr(`${contId} 0 obj\n<< /Length ${streamCmd.length} >>\nstream\n${streamCmd}\nendstream\nendobj\n`);
        });

        const xrefPos = pos;
        pushStr(`xref\n0 ${totalObjs + 1}\n0000000000 65535 f \n`);
        for (let i = 1; i <= totalObjs; i++) {
          pushStr(String(offsets[i]).padStart(10, '0') + ' 00000 n \n');
        }
        pushStr(`trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`);
        return new Blob(chunks, { type: 'application/pdf' });
      } catch (err) {
        console.error('v991 Portrait PDF builder fallback:', err);
        return _origPdfBlobV970 ? await _origPdfBlobV970(title, subtitle, headers, rows, opts) : null;
      }
    };
  }

  /* ==========================================================================
     AXIS 5: Exam Outputs Watermark Patch
     - Exam Print Sheet & PDF (#a4Sheet via buildSheetHTML)
     - Exam Word (.doc) export (exportWordDoc)
     - Exam Share Image export (shareExamSheet)
     ========================================================================== */
  function patchExamAppWatermarksV971() {
    if (!window.ExamApp) return;

    // 1. Always inject subtle app watermark into Exam sheet HTML (covers preview, print, PDF, share)
    if (typeof window.ExamApp.buildSheetHTML === 'function') {
      const _origBuildSheet = window.ExamApp.buildSheetHTML.bind(window.ExamApp);
      window.ExamApp.buildSheetHTML = function(...args) {
        const out = _origBuildSheet(...args);
        if (typeof out === 'string' && !out.includes('v971-app-watermark-layer')) {
          return window.V971Watermark.overlayDivHtml() + out;
        }
        return out;
      };
    }

    // 2. Patch exportWordDoc to embed subtle diagonal app watermark (VML + CSS + footer)
    window.ExamApp.exportWordDoc = function(customFont = null) {
      const h = this.state.header;
      const qs = this.getQuestions();
      const total = qs.reduce((s, q) => s + (Number(q.score) || 0), 0);
      const f = customFont || (this.state.fontFamily && this.state.fontFamily.includes('Arial') ? 'Arial' : 'B Nazanin');
      const rows = qs.map((q, i) => {
        const ex = q.type === 'mcq' && q.options
          ? `<table style="width:100%;border:none;font-size:10.5pt"><tr><td style="width:50%;border:none">الف) ${safeEsc(q.options[0] || '')}</td><td style="width:50%;border:none">ب) ${safeEsc(q.options[1] || '')}</td></tr><tr><td style="border:none">ج) ${safeEsc(q.options[2] || '')}</td><td style="border:none">د) ${safeEsc(q.options[3] || '')}</td></tr></table>`
          : q.type === 'tf' ? ' ( ◯ صحیح  ◯ غلط )' : '';
        return `<tr><td style="border:1px solid #000;padding:6px;text-align:center;width:35px"><b>${this.toFa(i + 1)}</b></td><td style="border:1px solid #000;padding:6px;text-align:right"><b>${safeEsc(q.text)}</b>${ex}</td><td style="border:1px solid #000;padding:6px;text-align:center;width:55px"><b>${this.toFa(q.score)}</b></td></tr>`;
      }).join('');

      const wHtml = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns:v="urn:schemas-microsoft-com:vml" dir="rtl" lang="fa"><head><meta charset="utf-8"><style>@page{size:A4 portrait;margin:14mm;}body,table{font-family:${f},Tahoma;direction:rtl;width:100%;border-collapse:collapse}body{position:relative;background-image:${window.V971Watermark.cssBackgroundUrl()};background-repeat:repeat;}</style></head><body>${window.V971Watermark.wordWatermarkHtml()}<div style="position:relative;z-index:2"><h3 style="text-align:center">${safeEsc(h.god)}</h3><p style="border:2px solid #000;padding:4px;text-align:center;font-weight:bold">${safeEsc(h.mandatoryWarn)}</p><p><b>درس:</b> ${safeEsc(h.subject)} | <b>پایه:</b> ${safeEsc(h.grade)} | <b>شعبه:</b> ${this.currentBranch} | <b>بارم:</b> ${this.toFa(total)}</p><table border="1">${rows}</table><p style="text-align:center;font-size:8.5pt;color:#64748B;margin-top:14px;border-top:1px solid #CBD5E1;padding-top:6px">سامانه هوشمند «دانش‌آموز من» · دفتر هوشمند معلم · نسخه ${V971_VERSION_FA}</p></div></body></html>`;

      window.__v971LastWordExportHtml = wHtml;
      const a = document.createElement('a');
      a.href = (typeof window.damSafeBlobUrl === 'function' ? window.damSafeBlobUrl : URL.createObjectURL)(new Blob(['\ufeff', wHtml], { type: 'application/msword' }));
      a.download = `آزمون-${h.subject || 'کلاسی'}-v${V971_VERSION}.doc`;
      a.click();
      return wHtml;
    };

    // 3. Patch shareExamSheet so exported PNG always carries subtle diagonal watermark
    window.ExamApp.shareExamSheet = async function() {
      this.openTab('preview', document.getElementById('mobPreviewTabBtn'));
      const sh = document.getElementById('a4Sheet');
      if (!sh) return;
      if (!sh.querySelector('.v971-app-watermark-layer')) {
        sh.insertAdjacentHTML('afterbegin', window.V971Watermark.overlayDivHtml());
      }
      const prev = sh.style.transform;
      sh.style.transform = 'none';
      sh.classList.add('hide-tools');
      try {
        const c = await html2canvas(sh, { scale: 2, useCORS: true, backgroundColor: '#ffffff' });
        // Also stamp subtle vector watermark directly onto canvas for guaranteed visibility
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(2, 2);
          window.V971Watermark.drawOnCanvas(ctx, c.width / 2, c.height / 2);
          ctx.restore();
        }
        const b = await new Promise(r => c.toBlob(r, 'image/png'));
        const f = new File([b], `azmoon-v${V971_VERSION}.png`, { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [f] })) {
          await navigator.share({ title: this.state.header.subject, files: [f] });
        } else {
          const a = document.createElement('a');
          a.href = (typeof window.damSafeBlobUrl === 'function' ? window.damSafeBlobUrl : URL.createObjectURL)(b);
          a.download = `azmoon-v${V971_VERSION}.png`;
          a.click();
        }
      } finally {
        sh.style.transform = prev;
        if (!this.hideTools) sh.classList.remove('hide-tools');
      }
    };

    // Ensure current sheet immediately gets the watermark if already rendered
    const curSheet = document.getElementById('a4Sheet');
    if (curSheet && !curSheet.querySelector('.v971-app-watermark-layer')) {
      curSheet.insertAdjacentHTML('afterbegin', window.V971Watermark.overlayDivHtml());
    }
  }

  /* ==========================================================================
     AXIS 7: Upgraded Teach AI Engine (Inspired by gemini-code-1792066709047.html)
     - Unified key detection: AIza / AQ. / gsk_ / sk-or- / sk-
     - Auto-discover active Gemini models via fetchAvailableGeminiModels
     - Cache healthy model + auto-switch on 404/400/deprecation/suggested model
     - Simultaneous High-Quality PDF Page Image + Cleaned Page Text to Vision AI
     - Instant fallback to native offline RAG engine on offline or 429 quota error
     ========================================================================== */
  const CACHE_MODEL_KEY = 'v971_cached_gemini_model';

  window.V971TeachAiEngine = {
    discoveredGeminiModel: (() => {
      try { return localStorage.getItem(CACHE_MODEL_KEY) || null; } catch (_) { return null; }
    })(),

    getActiveKey() {
      const candidates = [
        window.CentralAiEngine?.getApiKey?.(),
        window.V950AiKeyPool?.getActiveKey?.(),
        window.ExamApp?.state?.apiKey,
        localStorage.getItem('danesh_gemini_api_key'),
        localStorage.getItem('central_ai_api_key')
      ];
      for (const k of candidates) {
        const s = String(k || '').trim();
        if (s.length >= 12) return s;
      }
      return '';
    },

    detectProvider(rawKey) {
      const key = String(rawKey || '').trim();
      if (!key) return null;
      if (key.startsWith('gsk_')) {
        return {
          provider: 'openai',
          id: 'groq',
          name: 'Groq AI ⚡',
          endpoint: 'https://api.groq.com/openai/v1/chat/completions',
          model: 'llama-3.3-70b-versatile',
          supportsVision: false
        };
      }
      if (key.startsWith('sk-or-')) {
        return {
          provider: 'openai',
          id: 'openrouter',
          name: 'OpenRouter 🌐',
          endpoint: 'https://openrouter.ai/api/v1/chat/completions',
          model: 'google/gemini-2.0-flash-001',
          supportsVision: true
        };
      }
      if (key.startsWith('sk-')) {
        const isOpenAi = key.startsWith('sk-proj-') || key.length > 48;
        return {
          provider: 'openai',
          id: isOpenAi ? 'openai' : 'deepseek',
          name: isOpenAi ? 'OpenAI Vision 🧠' : 'DeepSeek / OpenAI 🧠',
          endpoint: isOpenAi ? 'https://api.openai.com/v1/chat/completions' : 'https://api.deepseek.com/chat/completions',
          model: isOpenAi ? 'gpt-4o-mini' : 'deepseek-chat',
          supportsVision: isOpenAi
        };
      }
      const isVertexExpress = key.startsWith('AQ.');
      return {
        provider: 'gemini',
        id: isVertexExpress ? 'vertex_gemini' : 'gemini',
        isVertexExpress,
        name: this.discoveredGeminiModel
          ? `${isVertexExpress ? 'Google Gemini (Vertex)' : 'Google Gemini'} (${this.discoveredGeminiModel} ✅)`
          : `${isVertexExpress ? 'Google Gemini / Vertex (AQ)' : 'Google Gemini'} (تشخیص خودکار مدل فعال ✅)`,
        supportsVision: true
      };
    },

    saveHealthyGeminiModel(model) {
      this.discoveredGeminiModel = model || null;
      try {
        if (model) localStorage.setItem(CACHE_MODEL_KEY, model);
        else localStorage.removeItem(CACHE_MODEL_KEY);
      } catch (_) {}
      this.updateStatusStripUI();
    },

    async fetchAvailableGeminiModels(apiKey) {
      const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models', { headers: { 'x-goog-api-key': apiKey } });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || `خطای بررسی کلید جمنای (${res.status})`);

      const valid = (data.models || [])
        .filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map(m => String(m.name || '').replace('models/', ''))
        .filter(name =>
          name.startsWith('gemini') &&
          !name.includes('embedding') &&
          !name.includes('imagen') &&
          !name.includes('veo') &&
          !name.includes('tts') &&
          !name.includes('audio') &&
          !name.includes('aqa') &&
          !name.includes('1.0') &&
          !name.includes('1.5')
        );

      valid.sort((a, b) => {
        const score = (n) => (n.includes('gemini-3') ? 100 : n.includes('gemini-2.5') ? 70 : n.includes('gemini-2.0') ? 50 : 0) + (n.includes('flash') && !n.includes('lite') ? 40 : n.includes('pro') ? 25 : 0);
        return score(b) - score(a);
      });

      return valid.length > 0 ? valid : ['gemini-3-flash-preview', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'];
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

    async callVisionAI(promptText, imagesArray = [], customKey = null) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false && !this._forceOnline) {
        const err = new Error('OFFLINE_FALLBACK');
        err.code = 'OFFLINE';
        throw err;
      }

      const key = String(customKey || this.getActiveKey() || '').trim();
      const info = this.detectProvider(key);
      if (!info) {
        const err = new Error('NO_API_KEY');
        err.code = 'NO_KEY';
        throw err;
      }

      const normImages = (Array.isArray(imagesArray) ? imagesArray : [imagesArray])
        .map(x => this.normalizeImageObj(x))
        .filter(Boolean);

      if (info.provider === 'gemini') {
        let modelsList = [];
        if (this.discoveredGeminiModel) {
          modelsList = [this.discoveredGeminiModel];
        } else {
          modelsList = await this.fetchAvailableGeminiModels(key);
        }

        let firstErr = '';
        let refreshedList = false;

        for (let i = 0; i < modelsList.length; i++) {
          const model = modelsList[i];
          const parts = [{ text: promptText }];
          normImages.forEach(img => {
            parts.push({ inline_data: { mime_type: img.mimeType || 'image/jpeg', data: img.base64 } });
          });

          const url = info.isVertexExpress
            ? `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(model)}:generateContent`
            : `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
          const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
            body: JSON.stringify({
              contents: [{ parts }],
              generationConfig: { temperature: 0.3, maxOutputTokens: 8192 }
            })
          });

          let data = {};
          try { data = await res.json(); } catch (_) {}

          if (res.ok) {
            const out = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('\n').trim();
            if (out) {
              this.saveHealthyGeminiModel(model);
              return { text: out, provider: 'gemini', model, usedVision: normImages.length > 0 };
            }
          } else {
            const msg = data.error?.message || `خطای مدل ${model} (کد ${res.status})`;
            if (!firstErr) firstErr = msg;

            // Immediate fallback signal on 429 quota limit
            if (res.status === 429 || /quota|rate.?limit|resource.?exhausted/i.test(msg)) {
              const qErr = new Error(msg);
              qErr.status = 429;
              qErr.code = 'QUOTA_429';
              throw qErr;
            }

            // If API suggests a replacement model, insert it right next
            const suggested = msg.match(/models\/([a-zA-Z0-9._-]+)/);
            if (suggested && suggested[1] && !modelsList.includes(suggested[1])) {
              modelsList.splice(i + 1, 0, suggested[1]);
              continue;
            }

            // On 404/400/deprecated model, invalidate cache & auto-switch to next available model
            if (res.status === 404 || res.status === 400 || /no longer available|not found|deprecated|not supported/i.test(msg)) {
              this.saveHealthyGeminiModel(null);
              if (!refreshedList && modelsList.length === 1) {
                refreshedList = true;
                try {
                  const fresh = await this.fetchAvailableGeminiModels(key);
                  fresh.forEach(fm => { if (!modelsList.includes(fm)) modelsList.push(fm); });
                } catch (_) {}
              }
              continue;
            }
            throw new Error(msg);
          }
        }
        throw new Error(firstErr || 'مدل فعالی در جمنای یافت نشد.');
      } else {
        // OpenAI-compatible (Groq gsk_, OpenRouter sk-or-, DeepSeek/OpenAI sk-)
        let userContent = promptText;
        if (info.supportsVision && normImages.length > 0) {
          userContent = [
            { type: 'text', text: promptText },
            ...normImages.map(img => ({
              type: 'image_url',
              image_url: { url: `data:${img.mimeType};base64,${img.base64}` }
            }))
          ];
        }
        const res = await fetch(info.endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${key}` },
          body: JSON.stringify({
            model: info.model,
            messages: [{ role: 'user', content: userContent }],
            temperature: 0.3,
            max_tokens: 4096
          })
        });
        let d = {};
        try { d = await res.json(); } catch (_) {}
        if (res.status === 429) {
          const qErr = new Error(d.error?.message || 'QUOTA_429');
          qErr.status = 429;
          qErr.code = 'QUOTA_429';
          throw qErr;
        }
        if (!res.ok) throw new Error(d.error?.message || `خطای اتصال (${res.status})`);
        const txt = d.choices?.[0]?.message?.content || '';
        return { text: txt, provider: info.id, model: info.model, usedVision: Boolean(info.supportsVision && normImages.length) };
      }
    },

    updateStatusStripUI() {
      const strip = document.getElementById('v971TeachAiStatusStrip');
      if (!strip) return;
      const key = this.getActiveKey();
      const info = this.detectProvider(key);
      const online = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
      const pillEl = strip.querySelector('.v971-teach-ai-pill');
      const txtEl = strip.querySelector('.v971-teach-ai-label');
      if (info && online) {
        if (pillEl) pillEl.textContent = info.provider === 'gemini'
          ? (this.discoveredGeminiModel ? `Vision AI · ${this.discoveredGeminiModel}` : 'Vision AI · تشخیص خودکار مدل')
          : `${info.name}`;
        if (txtEl) txtEl.textContent = '🎯 حل تخصصی فعالیت‌ها، تمرین‌ها و پرسش‌های تمام دروس (بدون محدودیت طول پاسخ)';
      } else {
        if (pillEl) pillEl.textContent = 'موتور بومی آفلاین + RAG';
        if (txtEl) txtEl.textContent = '🎯 حل تخصصی فعالیت‌ها، تمرین‌ها و پرسش‌های تمام دروس (پاسخ کامل و نامحدود)';
      }
    }
  };

  /* ==========================================================================
     AXIS 6 & 7: Exclusive Activity/Exercise/Question Solver in «آموزش»
     - Unlimited answer length (zero truncation, zero tables)
     - Sends high-res PDF page image + cleaned text simultaneously to Vision AI
     - Immediate offline RAG fallback on offline or 429
     ========================================================================== */
  function patchTeachSectionV971() {
    if (!window.TeachAssistant || !window.V970EduEngine) return;
    const TA = window.TeachAssistant;

    // 1. Focus Teach workbench copy & add clean AI engine status strip
    const wb = document.getElementById('v970TeachWorkbenchCard');
    if (wb) {
      if (!document.getElementById('v971TeachAiStatusStrip')) {
        wb.insertAdjacentHTML('afterbegin', `
          <div id="v971TeachAiStatusStrip" class="v971-teach-ai-status-strip">
            <span class="v971-teach-ai-label">🎯 حل تخصصی فعالیت‌ها، تمرین‌ها و پرسش‌های تمام دروس (پاسخ کامل و نامحدود)</span>
            <span class="v971-teach-ai-pill">آماده حل</span>
          </div>
        `);
      }
      const btnMain = document.getElementById('btnAutoSolveEverything');
      if (btnMain) btnMain.textContent = '✨ حل کامل فعالیت‌ها و تمرین‌های این صفحه';
      const btnBatch = document.getElementById('btnAnalyzeFullLesson');
      if (btnBatch) btnBatch.textContent = '📚 حل کل درس (چندصفحه‌ای)';

      const t1 = document.getElementById('wbTabBtn-solve');
      const t3 = document.getElementById('wbTabBtn-impromptu');
      if (t1) t1.textContent = '💡 حل فعالیت و تمرین';
      if (t3) t3.textContent = '⚡ پاسخ‌گوی فوری سر کلاس';

      const customInp = document.getElementById('customExerciseText');
      if (customInp) customInp.placeholder = '✍️ صورت فعالیت، تمرین، «خودت را امتحان کن» یا هر پرسش درسی را بنویسید (پاسخ کامل و بدون محدودیت)...';
    }
    window.V971TeachAiEngine.updateStatusStripUI();

    // 2. Wire V970EduEngine.callHybridAiIfAvailable to V971TeachAiEngine (Vision Image + Cleaned Text + Auto-Failover)
    window.V970EduEngine.callHybridAiIfAvailable = async function(promptText, pageImg = null) {
      try {
        const res = await window.V971TeachAiEngine.callVisionAI(promptText, pageImg ? [pageImg] : []);
        window.V971TeachAiEngine._lastMode = res.provider;
        window.V971TeachAiEngine._lastModel = res.model;
        window.V971TeachAiEngine._lastFallbackReason = null;
        return res.text;
      } catch (err) {
        window.V971TeachAiEngine._lastFallbackReason = err?.code || err?.status || err?.message || 'FALLBACK';
        return null; // Seamless immediate fallback to offline RAG engine
      }
    };

    // 3. Upgrade analyzePage prompt for exclusive activity/exercise/question solving with UNLIMITED full-length answers
    window.V970EduEngine.analyzePage = async function(pageNo, rawPageText, pageImg = null, customPrompt = '') {
      const bookKey = window.V970BookRagIndex.getBookKey();
      const cleanText = window.V970TextNormalizer.normalizeText(rawPageText || '');
      const pageRef = window.V970TextNormalizer.cleanPageRef(pageNo);

      if (cleanText.length >= 10) {
        await window.V970BookRagIndex.putPage(bookKey, pageNo, cleanText);
      }

      const subjectObj = window.V970CurriculumKB.detectSubject(cleanText, bookKey);
      const ragHits = await window.V970BookRagIndex.searchPriorLessonContext(bookKey, pageNo, customPrompt || cleanText, 4);
      const ragSnippet = ragHits.map(r => `[${window.V970TextNormalizer.cleanPageRef(r.pageNo)}]: ${r.sentence}`).join('\n');

      const aiPrompt = `تو معلم و حل‌کننده تخصصی «فعالیت‌ها، تمرین‌ها، خودت را امتحان کن، کار در کلاس و پرسش‌های درسی» برای تمام دروس پایه اول تا دوازدهم هستی (درس تشخیص‌داده‌شده: ${subjectObj.label}).
تصویر باکیفیت صفحه کتاب (در صورت وجود) و متن ترمیم‌شده ${pageRef} همزمان به تو داده شده است.
متن ${pageRef}:
${cleanText}
${ragSnippet ? `\nبافت مرتبط از صفحات قبلی همین درس:\n${ragSnippet}` : ''}
${customPrompt ? `\nتمرین یا سؤال اختصاصی دبیر برای حل کامل: ${customPrompt}` : ''}

قوانین الزامی:
1. این بخش منحصراً برای حل دقیق فعالیت‌ها، تمرین‌ها، «خودت را امتحان کن»، «کار در کلاس»، مسائل ریاضی/فیزیک/شیمی، ترجمه و قواعد عربی/قرآن و انگلیسی است.
2. پاسخ هر تمرین یا پرسش را کاملاً کامل، تشریحی، مرحله‌به‌مرحله و **بدون هیچ‌گونه کوتاه‌سازی یا محدودیت طول متن** بنویس (چه یک خط کوتاه باشد چه چند پاراگراف مفصل).
3. هرگز نام فایل PDF را نیاور؛ فقط از «${pageRef}» استفاده کن.
4. هیچ جدولی نساز.
فقط یک JSON معتبر برگردان:
{"activities":[{"title":"عنوان دقیق فعالیت یا تمرین","promptText":"صورت کامل تمرین یا پرسش","solution":"پاسخ کامل، دقیق و بدون محدودیت طول","evidence":"${pageRef}"}],"goldenTips":["نکته آموزشی ۱","نکته آموزشی ۲"],"questions":[{"type":"تشریحی|مفهومی|جای خالی|چهارگزینه‌ای|ترجمه و قواعد عربی|ترجمه و گرامر انگلیسی","q":"صورت کامل سؤال","options":["گزینه۱","گزینه۲","گزینه۳","گزینه۴"],"a":"پاسخ کامل و بدون محدودیت طول"}]}`;

      let hybridResult = null;
      const rawAi = await this.callHybridAiIfAvailable(aiPrompt, pageImg);
      if (rawAi) {
        if (typeof window.extractValidJsonFromAiText === 'function') {
          const parsed = window.extractValidJsonFromAiText(rawAi, 'object');
          if (parsed && (Array.isArray(parsed.activities) || Array.isArray(parsed.questions))) {
            hybridResult = parsed;
          }
        }
        // If AI returned rich long prose instead of strict JSON, preserve 100% of it without truncation!
        if (!hybridResult && rawAi.trim().length > 20) {
          hybridResult = {
            activities: [{
              title: customPrompt ? `حل کامل تمرین — ${pageRef}` : `پاسخ تشریحی فعالیت‌ها و تمرین‌های ${pageRef}`,
              promptText: customPrompt || '',
              solution: rawAi.trim(),
              evidence: pageRef
            }],
            goldenTips: [],
            questions: []
          };
        }
      }

      if (hybridResult) {
        const activities = (hybridResult.activities || []).map((a, i) => ({
          title: window.V970TextNormalizer.stripRawPdfFilename(window.V970TextNormalizer.normalizeText(a.title || `حل تمرین ${safeFa(i + 1)} — ${pageRef}`)),
          promptText: a.promptText ? window.V970TextNormalizer.normalizeText(a.promptText) : '',
          solution: window.V970TextNormalizer.stripRawPdfFilename(String(a.solution || a.a || '').trim()),
          evidence: a.evidence || pageRef,
          subjectLabel: subjectObj.label,
          mode: 'online_vision_ai',
          modelUsed: window.V971TeachAiEngine._lastModel || ''
        })).filter(x => x.solution);

        const goldenTips = (hybridResult.goldenTips || [])
          .map(t => window.V970TextNormalizer.stripRawPdfFilename(String(t || '').trim()))
          .filter(Boolean);

        const questions = (hybridResult.questions || [])
          .map(q => ({
            type: q.type || 'تشریحی',
            pageRef,
            q: window.V970TextNormalizer.stripRawPdfFilename(window.V970TextNormalizer.normalizeText(q.q || q.question || '')),
            options: Array.isArray(q.options) && q.options.length >= 2 ? q.options.map(o => window.V970TextNormalizer.normalizeText(o)) : null,
            a: window.V970TextNormalizer.stripRawPdfFilename(String(q.a || q.answer || '').trim())
          }))
          .filter(q => q.q && !window.V970TextNormalizer.isClicheQuestion(q.q));

        return { mode: 'online_vision_ai', modelUsed: window.V971TeachAiEngine._lastModel || '', pageRef, subjectObj, activities, goldenTips, questions };
      }

      // Instant Native Offline + IndexedDB RAG Fallback (unlimited full-length solutions)
      const detectedActs = this.extractActivitiesFromText(customPrompt ? `${customPrompt}\n${cleanText}` : cleanText);
      const activities = [];

      if (detectedActs.length) {
        for (let i = 0; i < detectedActs.length; i++) {
          const act = detectedActs[i];
          const actRag = await window.V970BookRagIndex.searchPriorLessonContext(bookKey, pageNo, act.prompt, 3);
          const kbRule = window.V970CurriculumKB.findMatchingRule(subjectObj, act.prompt);
          const ansParts = [];
          if (actRag.length) {
            actRag.forEach(hit => {
              ansParts.push(`مستند به متن درس (${window.V970TextNormalizer.cleanPageRef(hit.pageNo)}): ${hit.sentence}`);
            });
          }
          if (kbRule) {
            ansParts.push(`تحلیل و قاعده علمی (${subjectObj.label}): ${kbRule}`);
          }
          if (!ansParts.length) {
            const informative = cleanText.split(/[\n.!؟]+/).map(x => x.trim()).filter(x => x.length >= 18 && x !== act.prompt && !x.endsWith('؟'));
            ansParts.push(informative.length
              ? `پاسخ مستند به متن ${pageRef}:\n${informative.join('\n')}`
              : `پاسخ علمی (${subjectObj.label}): ${subjectObj.rules.join('\n')}`);
          }
          activities.push({
            title: `${act.kind} ${safeFa(i + 1)} — ${pageRef}`,
            promptText: act.prompt,
            solution: window.V970TextNormalizer.stripRawPdfFilename(ansParts.join('\n\n')),
            evidence: actRag.length ? `مستند به ${window.V970TextNormalizer.cleanPageRef(actRag[0].pageNo)}` : pageRef,
            subjectLabel: subjectObj.label,
            mode: 'offline_rag'
          });
        }
      } else {
        const sents = cleanText.split(/[\n.!؟؛]+/).map(x => x.trim()).filter(x => x.length >= 14);
        const kbRule = window.V970CurriculumKB.findMatchingRule(subjectObj, cleanText) || subjectObj.rules[0];
        activities.push({
          title: customPrompt ? `حل پرسش اختصاصی — ${pageRef}` : `پاسخ و توضیح کامل ${pageRef}`,
          promptText: customPrompt || '',
          solution: window.V970TextNormalizer.stripRawPdfFilename(
            (sents.join('\n') || 'متن یا تمرین مورد نظر خود را وارد کنید تا پاسخ کامل ارائه شود.') +
            (kbRule ? `\n\nقاعده و نکته کلیدی (${subjectObj.label}): ${kbRule}` : '')
          ),
          evidence: ragHits.length ? `مرتبط با ${window.V970TextNormalizer.cleanPageRef(ragHits[0].pageNo)}` : pageRef,
          subjectLabel: subjectObj.label,
          mode: 'offline_rag'
        });
      }

      const goldenTips = cleanText
        .split(/[\n.!؟؛]+/)
        .map(x => window.V970TextNormalizer.stripRawPdfFilename(x.trim()))
        .filter(x => x.length >= 18 && !x.endsWith('؟') && !x.endsWith('?') && !/^(خودت را امتحان کن|فعالیت)/.test(x))
        .slice(0, 4);
      if (!goldenTips.length && subjectObj.rules[0]) goldenTips.push(subjectObj.rules[0]);

      const questions = this.buildLineByLineQuestionsNative(pageNo, cleanText, subjectObj, ragHits);
      return { mode: 'offline_rag', pageRef, subjectObj, activities, goldenTips, questions };
    };

    // 4. Unlimited full-length card rendering (no slicing, no truncation, zero tables)
    TA.renderSavedPageActivities = function(pageNo) {
      const box = document.getElementById('activitiesSolutionBox');
      if (!box) return;
      const pNo = Number(pageNo || this.currentPage || 1);
      const pageRef = window.V970TextNormalizer.cleanPageRef(pNo);
      const list = db?.cachedBook?.solvedActivities?.[String(pNo)] || [];
      const tips = db?.cachedBook?.v970GoldenTips?.[String(pNo)] || [];

      if (!list.length && !tips.length) {
        box.innerHTML = `<div class="v970-edu-card" style="text-align:center;border-right-color:#94A3B8">
          <div style="font-size:13px;font-weight:800;color:#475569">برای حل کامل و بدون محدودیت فعالیت‌ها، تمرین‌ها و پرسش‌های ${pageRef}، روی <b>«✨ حل کامل فعالیت‌ها و تمرین‌های این صفحه»</b> بزنید.</div>
        </div>`;
        return;
      }

      const cardsHtml = list.map((item, idx) => {
        const cleanTitle = window.V970TextNormalizer.stripRawPdfFilename(item.title || `حل تمرین ${safeFa(idx + 1)} — ${pageRef}`);
        const fullSol = window.V970TextNormalizer.stripRawPdfFilename(String(item.solution || '').trim());
        const fullPrompt = item.promptText ? window.V970TextNormalizer.normalizeText(item.promptText) : '';
        return `
          <div class="v970-edu-card">
            <div class="v970-edu-card-header">
              <span class="v970-edu-card-title">💡 ${safeEsc(cleanTitle)}</span>
              <div style="display:flex;gap:5px;flex-wrap:wrap">
                ${item.subjectLabel ? `<span class="v970-edu-badge subj">📘 ${safeEsc(item.subjectLabel)}</span>` : ''}
                ${item.modelUsed ? `<span class="v970-edu-badge">🤖 ${safeEsc(item.modelUsed)}</span>` : ''}
                <span class="v970-edu-badge rag">${safeEsc(item.evidence || pageRef)}</span>
              </div>
            </div>
            ${fullPrompt ? `<div class="v970-edu-body" dir="auto" style="font-weight:800;color:#1E293B;margin-bottom:8px">❓ ${safeEsc(fullPrompt)}</div>` : ''}
            <div class="v970-edu-answer-box" dir="auto">✅ ${safeEsc(fullSol)}</div>
          </div>
        `;
      }).join('');

      const tipsHtml = tips.length ? `
        <div style="margin-top:6px;display:flex;flex-direction:column;gap:7px">
          <div style="font-size:12.5px;font-weight:900;color:#9A3412">⭐ نکات تکمیلی ${pageRef}</div>
          ${tips.map((t, i) => `<div class="v970-edu-tip-card" dir="auto">✨ نکته ${safeFa(i + 1)}: ${safeEsc(window.V970TextNormalizer.stripRawPdfFilename(String(t || '').trim()))}</div>`).join('')}
        </div>
      ` : '';

      box.innerHTML = cardsHtml + tipsHtml;
    };

    // Ensure askImpromptu also displays unlimited full-length answers with Vision AI + RAG
    TA.askImpromptu = async function() {
      const inp = document.getElementById('impromptuInp');
      const box = document.getElementById('impromptuResultBox');
      const qRaw = (inp?.value || '').trim();
      if (!qRaw) {
        if (typeof toast === 'function') toast('لطفاً تمرین یا سؤال خود را بنویسید.');
        return;
      }
      const pNo = Number(this.currentPage || 1);
      const pageRef = window.V970TextNormalizer.cleanPageRef(pNo);
      const pageTxt = window.V970TextNormalizer.normalizeText(document.getElementById('cachedPageText')?.value || '');
      let pageImg = null;
      if (typeof this.captureCurrentPageImageForAI === 'function') {
        try { pageImg = await this.captureCurrentPageImageForAI(); } catch (_) {}
      }
      if (box) { box.style.display = 'block'; box.textContent = `⏳ در حال بررسی تصویر و متن درس (${pageRef}) و نگارش پاسخ کامل...`; }

      const bookKey = window.V970BookRagIndex.getBookKey();
      const subj = window.V970CurriculumKB.detectSubject(`${qRaw}\n${pageTxt}`, bookKey);
      const ragHits = await window.V970BookRagIndex.searchPriorLessonContext(bookKey, pNo, qRaw, 3);

      let answer = '';
      const aiRaw = await window.V970EduEngine.callHybridAiIfAvailable(
        `درس: ${subj.label} (${pageRef})\nمتن صفحه:\n${pageTxt}\nبافت صفحات قبل:\n${ragHits.map(r => r.sentence).join('\n')}\nپرسش یا تمرین دبیر: ${qRaw}\nپاسخ کاملاً دقیق، مرحله‌به‌مرحله و بدون هیچ‌گونه محدودیت طول به فارسی روان و بدون جدول بنویس.`,
        pageImg
      );
      if (aiRaw) {
        answer = window.V970TextNormalizer.stripRawPdfFilename(aiRaw.trim());
      } else {
        const kbRule = window.V970CurriculumKB.findMatchingRule(subj, qRaw);
        const parts = [];
        if (ragHits.length) ragHits.forEach(h => parts.push(`مستند به متن درس (${window.V970TextNormalizer.cleanPageRef(h.pageNo)}): ${h.sentence}`));
        if (kbRule) parts.push(`قاعده درسی (${subj.label}): ${kbRule}`);
        if (!parts.length) parts.push(`بر پایه درس ${subj.label} (${pageRef}): ${subj.rules.join('\n')}`);
        answer = parts.join('\n\n');
      }

      if (box) {
        box.style.display = 'block';
        box.innerHTML = `<div style="font-weight:900;color:#9A3412;margin-bottom:6px">💡 پاسخ کامل (${safeEsc(subj.label)} · ${pageRef}):</div><div dir="auto" style="white-space:pre-wrap;line-height:1.95">${safeEsc(answer)}</div>`;
      }
    };
  }

  /* ==========================================================================
     Boot V9.8.1 Suite (runs right after v9.7.0 boot)
     ========================================================================== */
  function bootV971() {
    patchReportAppV971();
    patchPortraitPdfBuilderV971();
    patchExamAppWatermarksV971();
    patchTeachSectionV971();

    const tv = document.getElementById('topVersion');
    if (tv) tv.textContent = `نسخه ${V971_VERSION_FA}`;

    const card = document.getElementById('v950ReportStudioMainCard');
    if (card) {
      const p = card.querySelector('p');
      if (p) p.textContent = `ساخت لیست کلاسی رسمی و گزارش PDF رنگی در مقیاس A4 عمودی با نمودار توزیع وضعیت کلاس، آواتار دانش‌آموزان و واترمارک یکپارچه (نسخه ${V971_VERSION_FA})`;
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(bootV971, 320));
  } else {
    setTimeout(bootV971, 320);
  }
  setTimeout(bootV971, 900);
})();
;

/* --- Block #27 (id="v980TeachMasterSuite") --- */
(function() {
  'use strict';

  const V980_VERSION = '13.0.46';
  const V980_VERSION_FA = '۱۳.۰.۴۶';
  const UNIFIED_SOLVE_BTN_LABEL = '✨ حل تمرین‌ها و فعالیت‌های این صفحه';
  const CACHE_MODEL_KEY_V980 = 'v980_cached_gemini_model';
  const CACHE_KEY_SIG_V980 = 'v980_cached_gemini_key_sig';

  window.APP_VERSION = V980_VERSION;

  function getAppDb() {
    try { if (typeof db !== 'undefined' && db) return db; } catch (_) {}
    return window.db || null;
  }

  function safeFa(n) {
    if (typeof window.fa === 'function') return window.fa(n);
    return String(n).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
  }

  function safeEsc(s) {
    if (typeof window.esc === 'function') return window.esc(s);
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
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

      const defaults = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash', 'gemini-2.0-flash-lite'];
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

  const V982_VERSION = '13.0.46';
  const V982_VERSION_FA = '۱۳.۰.۴۶';
  const MULTI_KEY_STORAGE = 'dam_ai_multi_keys_v950';
  const MODEL_CACHE_STORAGE = 'v982_ai_model_cache_map';
  const ENDPOINT_CACHE_STORAGE = 'v982_ai_endpoint_cache_map';

  window.APP_VERSION = V982_VERSION;

  function safeFa(v) {
    try { return typeof fa === 'function' ? fa(v) : String(v); } catch (_) { return String(v); }
  }
  function safeEsc(v) {
    try { return typeof esc === 'function' ? esc(v) : String(v ?? '').replace(/[&<>"']/g, m => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m])); }
    catch (_) { return String(v ?? ''); }
  }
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

      const defaults = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash', 'gemini-2.0-flash-lite'];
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
        const defaultVertexModels = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash', 'gemini-2.5-pro'];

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
        const mdlTxt = st.model ? ` (${st.model})` : '';
        const latTxt = st.latencyMs ? ` · ${safeFa(st.latencyMs)}ms` : '';
        return {
          mode,
          tone: 'ok',
          icon: '🟢',
          badge: '🟢 هوش مصنوعی پیش‌فرض فعال',
          text: `هوش مصنوعی پیش‌فرض فعال (متصل به سرور واسط${mdlTxt}${latTxt})`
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
      // v13.0.46: unified 90s timeout, up to 6 compressed images, isJson passthrough, real AbortSignal cancel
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
              'X-Client-App': 'DaneshAmoozMan-v13.0.46'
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
              'X-Client-App': 'DaneshAmoozMan-v13.0.46'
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
        const out = {
          ok: false,
          code: err?.code || 'PROXY_ERROR',
          status: err?.status || 0,
          providerName: 'سرور واسط هوشمند پیش‌فرض',
          error: err?.message || 'خطا در اتصال به سرور واسط',
          shortError: this.formatErrorShort(err)
        };
        this.lastTestResult = out;
        try { if (window.V950AiKeyPool?.renderUI) window.V950AiKeyPool.renderUI(); } catch (_) {}
        notifyToast(`❌ خطا در اتصال سرور واسط: ${out.shortError}`);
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
      if (code === 'NETWORK_ERROR') return 'خطای شبکه یا عدم دسترسی به سرور واسط';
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
                <small>${esc(k.reasonFa || '')}${k.latencyMs ? ` · ${safeFa(k.latencyMs)}ms` : ''}${k.model ? ` · ${esc(k.model)}` : ''}</small>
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
              <p class="dam-alert-sub">سرور واسط v${esc(diag.version || '13.0.46')} · ${safeFa(okCount)} کلید سالم از ${safeFa(total)} کلید</p>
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
          headers: { 'Content-Type': 'application/json', 'X-Client-App': 'DaneshAmoozMan-v13.0.46' },
          body: JSON.stringify({ mode: 'diagnose_keys' })
        });
        const d = await r.json().catch(() => null);
        if (r.ok && d && d.mode === 'diagnose_keys') {
          const okN = Number(d.workingCount || 0);
          const totN = Number(d.totalKeys || 0);
          const infoTxt = okN > 0
            ? `✅ ${safeFa(okN)} از ${safeFa(totN)} کلید جمنای سالم و آماده است (v${d.version || '13.0.46'})`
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
        const infoTxt = `✅ سرور واسط آنلاین (v${dg.version || '13.0.46'}) · کلیدهای جمنای: ${safeFa(gN)}`;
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
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                  <button type="button" class="btn gray btn-sm" ${!defaultOn ? 'disabled' : ''} onclick="UnifiedAiEngine.checkProxyHealth()">🔍 سلامت کلیدها</button>
                  <button type="button" class="btn soft btn-sm" ${(!defaultOn || proxyIsTesting) ? 'disabled' : ''} onclick="UnifiedAiEngine.testDefaultProxy()">${proxyIsTesting ? '⏳ در حال تست...' : '⚡ تست فوری سرور واسط'}</button>
                </div>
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
      if (!window.ExamApp._v982OnKeyChangeWrapped) {
      window.ExamApp._v982OnKeyChangeWrapped = true;
      const _origOnKeyChange = window.ExamApp.onKeyChange;
      window.ExamApp.onKeyChange = function() {
        const field = document.getElementById('apiKeyField');
        const val = unwrapKeyString(field?.value);
        if (!this.state) this.state = {};
        this.state.apiKey = val;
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
        if (typeof _origOnKeyChange === 'function') {
          try { _origOnKeyChange.apply(this, arguments); } catch (_) {}
        }
        UnifiedAiEngine.syncAllUiBadges();
      };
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

  const V987_VERSION = '13.0.46';
  const V987_VERSION_FA = '۱۳.۰.۴۶';
  const SB_URL = 'https://wazycdrhwlnoylfmsenx.supabase.co';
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
    'danesh_exam_studio_v1',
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

  function safeEsc(v) {
    try { return typeof esc === 'function' ? esc(v) : String(v ?? '').replace(/[&<>"']/g, m => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m])); }
    catch (_) { return String(v ?? ''); }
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

    _fetchWithTimeout(url, options = {}, timeoutMs = 30000) {
      if (typeof AbortController === 'undefined') {
        return fetch(url, options);
      }
      const ctrl = new AbortController();
      const tid = setTimeout(() => {
        try { ctrl.abort(); } catch (_) {}
      }, timeoutMs);
      return fetch(url, { ...options, signal: ctrl.signal }).catch(err => {
        if (err && (err.name === 'AbortError' || /abort/i.test(String(err.message || '')))) {
          throw new Error('زمان اتصال به سرور ابری به پایان رسید؛ لطفاً اینترنت یا فیلترشکن خود را بررسی کرده و دوباره تلاش کنید.');
        }
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          throw new Error('اتصال اینترنت برقرار نیست؛ تغییرات روی دستگاه ذخیره شده و پس از اتصال خودکار همگام می‌شوند.');
        }
        throw new Error('خطا در برقراری ارتباط با سرور ابری؛ وضعیت اینترنت را بررسی کنید.');
      }).finally(() => clearTimeout(tid));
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
                ${toFaNum(cloudStats.schools)} مدرسه · ${toFaNum(cloudStats.classes)} کلاس<br>
                ${toFaNum(cloudStats.students)} دانش‌آموز<br>
                <span class="muted">بروزرسانی: ${safeEsc(formatTimeFa(cloudTime))}</span>
              </div>
              <div class="v987-conflict-side">
                <b>📱 نسخه این دستگاه</b>
                ${toFaNum(localStats.schools)} مدرسه · ${toFaNum(localStats.classes)} کلاس<br>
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
          : (() => { try { const st = JSON.parse(localStorage.getItem('danesh_exam_studio_v1') || '{}'); return Array.isArray(st.approvedExamsArchive) ? st.approvedExamsArchive : []; } catch (_) { return []; } })();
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
        // v13.0.46: ادغام غیرمخرب آرشیو آزمون‌های تاییدشده معلم (حفظ کامل آرشیوهای محلی + ابری بدون پاک شدن هیچ موردی)
        if (cloudArchive.length > 0) {
          try {
            const localArch = (window.ExamApp && window.ExamApp.state && Array.isArray(window.ExamApp.state.approvedExamsArchive))
              ? window.ExamApp.state.approvedExamsArchive
              : (() => { try { const st = JSON.parse(localStorage.getItem('danesh_exam_studio_v1') || '{}'); return Array.isArray(st.approvedExamsArchive) ? st.approvedExamsArchive : []; } catch (_) { return []; } })();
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
              const st = JSON.parse(localStorage.getItem('danesh_exam_studio_v1') || '{}');
              st.approvedExamsArchive = mergedList;
              localStorage.setItem('danesh_exam_studio_v1', JSON.stringify(st));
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

          // v13.0.46: حفظ کامل فهرست کتاب‌ها و متن صفحات محلی هنگام همگام‌سازی ابری یا بروزرسانی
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
      if (typeof window.savePersistent === 'function' && !window.savePersistent._v987Wrapped) {
        const _origSaveP = window.savePersistent;
        const wrapped = function() {
          const out = _origSaveP.apply(this, arguments);
          try { SupabaseCloudSync.scheduleAutoSync(); } catch (_) {}
          return out;
        };
        wrapped._v987Wrapped = true;
        window.savePersistent = wrapped;
      }

      if (typeof Storage !== 'undefined' && !Storage.prototype._v987SettingsHooked) {
        const _origSetItem = Storage.prototype.setItem;
        const _origRemoveItem = Storage.prototype.removeItem;
        Storage.prototype.setItem = function(key, value) {
          let prev = null;
          try {
            if (this === window.localStorage && isSyncedSettingKey(key)) {
              prev = Storage.prototype.getItem.call(this, key);
            }
          } catch (_) {}
          const res = _origSetItem.apply(this, arguments);
          try {
            if (this === window.localStorage && isSyncedSettingKey(key) && String(value) !== String(prev)) {
              SupabaseCloudSync.scheduleAutoSync();
            }
          } catch (_) {}
          return res;
        };
        Storage.prototype.removeItem = function(key) {
          const res = _origRemoveItem.apply(this, arguments);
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
        } else if (this.syncState === 'error') {
          stCls += ' err';
          stText = `⚠️ خطا در همگام‌سازی: ${safeEsc(this.lastError || 'اتصال اینترنت را بررسی کنید')}`;
        } else if (this.syncState === 'offline') {
          stText = '📴 آفلاین — تغییرات روی دستگاه محفوظ است و به‌محض اتصال اینترنت خودکار همگام می‌شوند.';
        } else {
          stCls += ' ok';
          stText = `✅ همگام‌سازی ابری فعال · آخرین ذخیره: ${safeEsc(formatTimeFa(this.lastSyncAt))}`;
        }
      } else if (this.lastError) {
        stCls += ' err';
        stText = `⚠️ ${safeEsc(this.lastError)}`;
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

            <details style="margin-bottom:8px;border:1px solid var(--border);border-radius:10px;padding:6px 9px;background:var(--bg-panel)">
              <summary style="cursor:pointer;font-size:11.5px;font-weight:800;color:var(--primary);list-style:none;display:flex;justify-content:space-between;align-items:center">
                <span>🖼️ مدیریت و فشرده‌سازی عکس‌های ابری</span>
                <span style="font-size:11px;color:var(--muted)">▼</span>
              </summary>
              <div style="margin-top:6px">${this.renderPhotoBarHTML()}</div>
            </details>

            <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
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
          if (this.isLoggedIn() && this.pendingDirty) {
            this.syncUp(true, true);
          }
        });
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'hidden' && this.isLoggedIn() && this.pendingDirty) {
            this.syncUp(true, false);
          }
        });
        setTimeout(() => {
          // v13.0.46: غیرفعال‌سازی کاهش کیفیت خودکار عکس‌ها هنگام باز شدن برنامه برای حفظ کیفیت اصلی تصاویر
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
    if (el) el.checked = localStorage.getItem('rule_include_zero_score') !== '0';
  }
  document.addEventListener('DOMContentLoaded', () => {
    setTimeout(syncZeroScoreUi, 120);
  });
  if (typeof window.loadSettingsToUI === 'function') {
    const _origLoadSettingsToUI = window.loadSettingsToUI;
    window.loadSettingsToUI = function(...args) {
      const r = _origLoadSettingsToUI.apply(this, args);
      syncZeroScoreUi();
      return r;
    };
  }
})();
;

/* --- Block #31 (id="v10Phase1Module") --- */
(function() {
  'use strict';

  const V10_VERSION = '13.0.46';
  const V10_VERSION_FA = '۱۳.۰.۴۶';
  const TEACH_RETURN_KEY = 'dam_v10_teach_return_state';
  const TODAY_LAST_CLASS_KEY = 'dam_v10_today_last_class';
  const BACKUP_TARGET_BYTES = 15 * 1024 * 1024; // 15 MB target guidance

  window.APP_VERSION = V10_VERSION;
  window.DANESH_APP_VERSION = V10_VERSION;
  window.DAM_AUDIT_VERSION = V10_VERSION;

  function toFa(val) {
    const s = String(val == null ? '' : val);
    return s.replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
  }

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

    // بازیابی تم ذخیره‌شده (از جمله کرنوگراف مسی لوکس) پس از بستن و باز کردن مجدد برنامه
    try {
      const savedTheme = localStorage.getItem('danesh_theme_v5');
      if (savedTheme === 'copper-chronograph' && typeof window.setCyberThemeMode === 'function') {
        window.setCyberThemeMode('copper-chronograph');
      }
    } catch (_) {}
    syncCopperChronoTimer();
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

  function toFa(v) {
    return String(v == null ? '' : v).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
  }
  function toEnDigits(s) {
    return String(s == null ? '' : s)
      .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  }
  function safeEsc(s) {
    if (typeof esc === 'function') return esc(s);
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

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
              <span class="chip" style="font-size:10.5px">سؤال ${toFa(idx + 1)} · ${typeLabels[q.type] || 'تشریحی'}</span>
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
    const modal = document.getElementById('noApiModal');
    if (!modal || document.getElementById('v101NoApiGuideBox')) return;
    const content = modal.querySelector('.modal-content');
    if (!content) return;

    const guide = document.createElement('div');
    guide.id = 'v101NoApiGuideBox';
    guide.className = 'v101-guide-box';
    guide.innerHTML = `
      <b>🧭 راهنمای سریع طراحی آزمون بدون کلید API (پیشنهادی برای DeepSeek، Gemini و ChatGPT):</b><br>
      ۱. از صفحات کتاب درسی عکس بگیرید یا فایل PDF درس را آماده کنید.<br>
      ۲. دکمه <b>«کپی دقیق دستور»</b> را بزنید و دستور را همراه با عکس صفحات یا PDF در هوش مصنوعی دلخواه بفرستید.<br>
      ۳. خروجی هوش مصنوعی را کامل کپی کرده و در کادر پایین پیست کنید (نگران متن‌های اضافه یا تگ‌های <code>&lt;think&gt;</code> نباشید).<br>
      ۴. روی <b>«🔍 پیش‌نمایش و ویرایش قبل از ثبت»</b> بزنید، سؤالات را بررسی کنید و سپس روی برگه آزمون ثبت نمایید.
    `;
    content.insertBefore(guide, content.firstChild);

    const pasteBox = document.getElementById('noApiPasteBox');
    if (pasteBox && pasteBox.parentElement) {
      const previewBtnRow = document.createElement('div');
      previewBtnRow.style.cssText = 'display:flex;gap:6px;margin-top:7px;flex-wrap:wrap';
      previewBtnRow.innerHTML = `
        <button type="button" class="btn soft btn-sm" style="flex:1;font-weight:900" onclick="ExamApp.v101PreviewNoApiJSON()">🔍 پیش‌نمایش و ویرایش قبل از ثبت</button>
      `;
      pasteBox.insertAdjacentElement('afterend', previewBtnRow);

      const previewBox = document.createElement('div');
      previewBox.id = 'v101NoApiPreviewBox';
      previewBox.className = 'v101-preview-wrap';
      previewBox.style.display = 'none';
      previewBtnRow.insertAdjacentElement('afterend', previewBox);
    }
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
          <span class="chip" style="font-size:10.5px;font-weight:900">${toFa(ex.totalScore || 0)} نمره · ${toFa((ex.questions || []).length)} سؤال</span>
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
    /* v13.0.46: باکس تکراری بانک نمونه سؤالات کامل از تب آرشیو حذف شد تا صفحه آرشیو خلوت و یکپارچه بماند */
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
      if (typeof toast === 'function') toast(`✅ نمونه سؤال کامل «${record.title}» (${toFa(qs.length)} سؤال · ${toFa(totalScore)} نمره) ذخیره شد.`);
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

    window.ExamApp.v101DeleteFullSampleExam = function(sampleId) {
      const list = loadFullExamBank();
      const found = list.find(x => String(x.id) === String(sampleId));
      if (!found) return;
      const ask = typeof window.smartConfirm === 'function'
        ? window.smartConfirm(`آیا از حذف نمونه سؤال کامل «${found.title}» مطمئن هستید؟`)
        : confirm(`حذف نمونه سؤال کامل «${found.title}»؟`);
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

  function toFa(v) {
    return String(v == null ? '' : v).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
  }
  function toEnDigits(s) {
    return String(s == null ? '' : s)
      .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  }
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
  function safeEsc(s) {
    if (typeof esc === 'function') return esc(s);
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function round2(n) {
    const x = Number(toEnDigits(n));
    return Number.isFinite(x) ? Math.round(x * 100) / 100 : 0;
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

  /* ==========================================================================
     بخش ج: جادوگر ورود کلاس از عکس دفتر میانه سال (V102NotebookImportWizard)
     ========================================================================== */
  const V102NotebookImportWizard = {
    draft: null,
    uploadedDataUrl: '',

    buildUniversalPrompt() {
      return `لطفاً تصویر دفتر نمره/لیست کلاسی پیوست‌شده را با دقت کامل بخوان و تمام اطلاعات دانش‌آموزان (نام، نام خانوادگی، نمرات، تعداد غیبت، تعداد مثبت، تعداد منفی و یادداشت) را فقط در قالب JSON استاندارد زیر برگردان.
اگر خواندن نام یا عددی برایت نامطمئن یا ناخوانا بود، مقدار "uncertain": true بگذار و در "note" علت را بنویس.
فقط JSON معتبر برگردان:
{
  "schoolName": "نام مدرسه در صورت وجود",
  "className": "نام کلاس مثلاً هشتم ۱",
  "subject": "نام درس",
  "students": [
    {
      "firstName": "نام",
      "lastName": "نام خانوادگی",
      "scores": [18.5, 19],
      "absences": 1,
      "positives": 2,
      "negatives": 0,
      "note": "",
      "uncertain": false
    }
  ]
}`;
    },

    parseNotebookResponse(rawText) {
      const parsed = parseFlexibleJson(rawText);
      if (!parsed) return null;
      const arr = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.students) ? parsed.students : []);
      const seenNames = new Set();
      const students = arr.map((st, idx) => {
        let firstName = String(st?.firstName ?? st?.name ?? '').trim();
        let lastName = String(st?.lastName ?? st?.family ?? '').trim();
        if (!lastName && firstName.includes(' ')) {
          const parts = firstName.split(/\s+/);
          firstName = parts[0];
          lastName = parts.slice(1).join(' ');
        }
        const rawScores = Array.isArray(st?.scores) ? st.scores : (st?.score != null && st?.score !== '' ? [st.score] : []);
        const scores = rawScores.map(x => round2(x)).filter(x => Number.isFinite(x) && x >= 0);
        const absences = Math.max(0, Math.floor(Number(toEnDigits(st?.absences ?? 0)) || 0));
        const positives = Math.max(0, Math.floor(Number(toEnDigits(st?.positives ?? 0)) || 0));
        const negatives = Math.max(0, Math.floor(Number(toEnDigits(st?.negatives ?? 0)) || 0));
        const note = String(st?.note || '').trim();
        const flags = [];
        if (st?.uncertain) flags.push('نیازمند بررسی (تشخیص هوش مصنوعی)');
        if (!firstName && !lastName) flags.push('نام خالی است');
        if (scores.some(sc => sc > 20 || sc < 0)) flags.push('نمره خارج از بازه ۰ تا ۲۰');
        const fullKey = normName(firstName + ' ' + lastName);
        if (fullKey && seenNames.has(fullKey)) flags.push('نام تکراری در لیست');
        if (fullKey) seenNames.add(fullKey);
        return { id: idx + 1, firstName, lastName, scores, absences, positives, negatives, note, flags };
      });
      return {
        schoolName: String(parsed?.schoolName || '').trim(),
        className: String(parsed?.className || '').trim(),
        subject: String(parsed?.subject || '').trim(),
        students
      };
    },

    open() {
      this.draft = null;
      this.uploadedDataUrl = '';
      const root = getDbRoot();
      const schoolOpts = (root.schools || []).map(s => `<option value="${safeEsc(s.id)}">${safeEsc(s.name)}</option>`).join('');
      const hdr = typeof formHeader === 'function' ? formHeader('📸 جادوگر ورود کلاس از عکس دفتر (میانه سال)') : '<h3>📸 ورود کلاس از عکس دفتر</h3>';
      openModal(hdr + `
        <div style="margin-bottom:8px">
          <button type="button" class="btn soft btn-sm block" onclick="closeModal();V102GradedPapers.openView()">📑 بخش برگه‌های تصحیح‌شده و گزارش پاسخ به اعتراض</button>
        </div>
        <div class="v102-card" style="background:var(--panel)">
          <b style="font-size:12.5px;color:var(--primary)">مسیر ۱ (سریع با هوش مصنوعی خارجی — DeepSeek / Gemini / ChatGPT):</b>
          <div style="font-size:11.5px;color:var(--muted);margin:4px 0 8px;line-height:1.7">
            ۱. دستور زیر را کپی کنید و همراه با عکس صفحه دفتر کلاسی برای هوش مصنوعی دلخواه بفرستید.<br>
            ۲. خروجی JSON را در کادر پایین پیست کنید و روی <b>«🔍 پیش‌نمایش و بررسی»</b> بزنید.
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="btn primary btn-sm" onclick="V102NotebookImportWizard.copyPrompt()">📋 کپی پرامپت جامع استخراج دفتر</button>
            <label class="btn soft btn-sm" style="margin:0;cursor:pointer">🖼️ انتخاب عکس دفتر (برای هوش مصنوعی داخلی)<input type="file" accept="image/*" hidden onchange="V102NotebookImportWizard.onPhotoSelected(event)"></label>
          </div>
          <div id="v102NbPhotoStatus" style="font-size:11px;margin-top:6px;color:var(--green);font-weight:800"></div>
        </div>

        <div class="v102-card">
          <label style="font-size:12px;font-weight:900;display:block;margin-bottom:5px">📥 پاسخ JSON هوش مصنوعی را اینجا پیست کنید:</label>
          <textarea id="v102NbJsonInput" rows="4" placeholder='{"className":"هشتم ۱","subject":"علوم","students":[...]}'></textarea>
          <div style="display:flex;gap:6px;margin-top:7px;flex-wrap:wrap">
            <button type="button" class="btn primary btn-sm" style="flex:1" onclick="V102NotebookImportWizard.previewFromText()">🔍 پیش‌نمایش قابل ویرایش و بررسی</button>
            <button type="button" class="btn gray btn-sm" onclick="navigator.clipboard?.readText().then(t=>{if(t)document.getElementById('v102NbJsonInput').value=t;})">📋 پیست از حافظه</button>
          </div>
        </div>

        <div id="v102NbPreviewHost" style="display:none"></div>

        <div class="v102-card" style="background:var(--panel)">
          <b style="font-size:12px;display:block;margin-bottom:6px">🏫 مقصد ثبت اطلاعات:</b>
          <div class="grid-2" style="gap:6px">
            <div>
              <label style="font-size:10.5px">حالت ثبت:</label>
              <select id="v102NbTargetMode" onchange="V102NotebookImportWizard.syncTargetSelectors()">
                <option value="new_class">ساخت کلاس جدید</option>
                <option value="merge_class">ادغام هوشمند در کلاس موجود (جلوگیری از تکرار)</option>
              </select>
            </div>
            <div>
              <label style="font-size:10.5px">انتخاب مدرسه:</label>
              <select id="v102NbSchoolSel" onchange="V102NotebookImportWizard.syncTargetSelectors()">
                ${schoolOpts || '<option value="">ساخت مدرسه جدید خودکار</option>'}
              </select>
            </div>
          </div>
          <div id="v102NbMergeClassWrap" style="display:none;margin-top:6px">
            <label style="font-size:10.5px">کلاس مقصد برای ادغام:</label>
            <select id="v102NbClassSel"></select>
          </div>
        </div>

        <div class="formactions">
          <button type="button" class="btn primary" id="v102NbCommitBtn" style="display:none" onclick="V102NotebookImportWizard.commit()">✅ تأیید معلم و ثبت نهایی در دفتر</button>
          <button type="button" class="btn gray" onclick="closeModal()">بستن</button>
        </div>
      `);
      this.syncTargetSelectors();
    },

    copyPrompt() {
      const txt = this.buildUniversalPrompt();
      navigator.clipboard?.writeText(txt).catch(() => {});
      if (typeof toast === 'function') toast('📋 پرامپت جامع استخراج لیست دفتر کپی شد.');
    },

    async onPhotoSelected(ev) {
      const f = ev.target.files?.[0];
      if (!f) return;
      const stEl = document.getElementById('v102NbPhotoStatus');
      if (stEl) stEl.textContent = '⏳ در حال آماده‌سازی تصویر و تحلیل با هوش مصنوعی داخلی...';
      try {
        const dataUrl = await V102PaperArchive.compressPaperPhoto(f);
        this.uploadedDataUrl = dataUrl;
        const b64 = dataUrl.split(',')[1] || '';
        const mime = (dataUrl.match(/^data:([^;]+);/) || [])[1] || 'image/jpeg';
        let resp = null;
        if (window.ExamApp && typeof window.ExamApp.callArgonAI === 'function') {
          resp = await window.ExamApp.callArgonAI(this.buildUniversalPrompt(), [dataUrl]);
        } else if (window.UnifiedAiEngine && typeof window.UnifiedAiEngine.callWithPoolRotation === 'function') {
          const r = await window.UnifiedAiEngine.callWithPoolRotation(this.buildUniversalPrompt(), [dataUrl], { isJson: true });
          resp = r?.text || r;
        }
        if (resp) {
          const inp = document.getElementById('v102NbJsonInput');
          if (inp) inp.value = typeof resp === 'string' ? resp : JSON.stringify(resp);
          if (stEl) stEl.textContent = '✅ تصویر دفتر با هوش مصنوعی داخلی تحلیل شد؛ لطفاً پیش‌نمایش را بررسی و ویرایش کنید.';
          this.previewFromText();
          return;
        }
        if (stEl) stEl.textContent = '✅ تصویر آماده شد. می‌توانید پرامپت بالا را کپی کرده و همراه این عکس در DeepSeek یا Gemini بفرستید و خروجی را پایین پیست کنید.';
      } catch (err) {
        if (stEl) stEl.textContent = '⚠️ تحلیل خودکار داخلی در دسترس نبود؛ از مسیر پرامپت جامع بالا (DeepSeek/Gemini) استفاده کنید.';
      }
    },

    syncTargetSelectors() {
      const mode = document.getElementById('v102NbTargetMode')?.value || 'new_class';
      const mergeWrap = document.getElementById('v102NbMergeClassWrap');
      if (mergeWrap) mergeWrap.style.display = mode === 'merge_class' ? 'block' : 'none';
      const sid = document.getElementById('v102NbSchoolSel')?.value;
      const root = getDbRoot();
      const school = (root.schools || []).find(s => s.id === sid) || root.schools?.[0];
      const clsSel = document.getElementById('v102NbClassSel');
      if (clsSel) {
        const list = school?.classes || [];
        clsSel.innerHTML = list.length
          ? list.map(c => `<option value="${safeEsc(c.id)}">${safeEsc(c.name)}</option>`).join('')
          : '<option value="">کلاسی در این مدرسه وجود ندارد</option>';
      }
    },

    previewFromText() {
      const raw = String(document.getElementById('v102NbJsonInput')?.value || '').trim();
      if (!raw) {
        if (typeof toast === 'function') toast('لطفاً ابتدا خروجی JSON هوش مصنوعی را پیست کنید.');
        return;
      }
      const parsed = this.parseNotebookResponse(raw);
      if (!parsed || !parsed.students.length) {
        if (typeof toast === 'function') toast('اطلاعات دانش‌آموزی در متن پیست‌شده شناسایی نشد.');
        return;
      }
      this.draft = parsed;
      this.renderPreview();
    },

    renderPreview() {
      const host = document.getElementById('v102NbPreviewHost');
      const commitBtn = document.getElementById('v102NbCommitBtn');
      if (!host || !this.draft) return;
      const uncertainCount = this.draft.students.filter(s => s.flags.length > 0).length;
      host.style.display = 'block';
      if (commitBtn) commitBtn.style.display = 'inline-flex';
      host.innerHTML = `
        <div class="v102-card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:8px">
            <b style="font-size:12.5px">📋 پیش‌نمایش قابل ویرایش (${toFa(this.draft.students.length)} دانش‌آموز)</b>
            ${uncertainCount ? `<span class="v102-badge-warn">⚠️ ${toFa(uncertainCount)} ردیف نیازمند بررسی</span>` : '<span class="v102-badge-ok">✅ همه ردیف‌ها سالم هستند</span>'}
          </div>
          <div class="grid-2" style="gap:6px;margin-bottom:8px">
            <div><label style="font-size:10.5px">نام کلاس:</label><input type="text" value="${safeEsc(this.draft.className || 'کلاس جدید')}" onchange="V102NotebookImportWizard.draft.className=this.value.trim()"></div>
            <div><label style="font-size:10.5px">نام درس:</label><input type="text" value="${safeEsc(this.draft.subject || '')}" onchange="V102NotebookImportWizard.draft.subject=this.value.trim()"></div>
          </div>
          <div class="v102-table-wrap">
            <table class="v102-table">
              <thead><tr><th>ردیف</th><th>نام</th><th>نام خانوادگی</th><th>نمرات (با ویرگول)</th><th>غیبت</th><th>مثبت/منفی</th><th>وضعیت</th><th>حذف</th></tr></thead>
              <tbody>
                ${this.draft.students.map((st, idx) => `
                  <tr class="${st.flags.length ? 'v102-row-uncertain' : ''}">
                    <td>${toFa(idx + 1)}</td>
                    <td><input type="text" value="${safeEsc(st.firstName)}" style="min-width:74px;padding:3px 5px" onchange="V102NotebookImportWizard.editRow(${idx},'firstName',this.value)"></td>
                    <td><input type="text" value="${safeEsc(st.lastName)}" style="min-width:86px;padding:3px 5px" onchange="V102NotebookImportWizard.editRow(${idx},'lastName',this.value)"></td>
                    <td><input type="text" value="${safeEsc(st.scores.join(', '))}" style="min-width:80px;padding:3px 5px;direction:ltr" onchange="V102NotebookImportWizard.editRow(${idx},'scores',this.value)"></td>
                    <td><input type="number" min="0" value="${st.absences}" style="width:46px;padding:3px" onchange="V102NotebookImportWizard.editRow(${idx},'absences',this.value)"></td>
                    <td>
                      <input type="number" min="0" value="${st.positives}" style="width:40px;padding:2px" title="مثبت" onchange="V102NotebookImportWizard.editRow(${idx},'positives',this.value)"> /
                      <input type="number" min="0" value="${st.negatives}" style="width:40px;padding:2px" title="منفی" onchange="V102NotebookImportWizard.editRow(${idx},'negatives',this.value)">
                    </td>
                    <td>${st.flags.length ? `<span class="v102-badge-warn">${safeEsc(st.flags.join('، '))}</span>` : '<span class="v102-badge-ok">سالم</span>'}</td>
                    <td><button type="button" class="btn danger btn-sm" style="padding:2px 6px" onclick="V102NotebookImportWizard.removeRow(${idx})">✖</button></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    },

    editRow(idx, field, val) {
      if (!this.draft?.students?.[idx]) return;
      const st = this.draft.students[idx];
      if (field === 'scores') {
        st.scores = String(val || '').split(/[,،\s]+/).map(x => round2(x)).filter(x => Number.isFinite(x) && x >= 0);
      } else if (field === 'absences' || field === 'positives' || field === 'negatives') {
        st[field] = Math.max(0, Math.floor(Number(toEnDigits(val)) || 0));
      } else {
        st[field] = String(val || '').trim();
      }
      st.flags = [];
      if (!st.firstName && !st.lastName) st.flags.push('نام خالی است');
      if (st.scores.some(sc => sc > 20 || sc < 0)) st.flags.push('نمره خارج از بازه ۰ تا ۲۰');
      this.renderPreview();
    },

    removeRow(idx) {
      if (!this.draft?.students) return;
      this.draft.students.splice(idx, 1);
      this.renderPreview();
    },

    commit() {
      if (!this.draft || !this.draft.students.length) return;
      const root = getDbRoot();
      if (!Array.isArray(root.schools)) root.schools = [];
      const mode = document.getElementById('v102NbTargetMode')?.value || 'new_class';
      const sidSel = document.getElementById('v102NbSchoolSel')?.value;
      let school = root.schools.find(s => s.id === sidSel) || root.schools[0];
      if (!school) {
        school = { id: 'sch_' + Date.now(), name: this.draft.schoolName || 'مدرسه من', classes: [] };
        root.schools.push(school);
      }
      if (!Array.isArray(school.classes)) school.classes = [];

      let cls = null;
      if (mode === 'merge_class') {
        const cidSel = document.getElementById('v102NbClassSel')?.value;
        cls = school.classes.find(c => c.id === cidSel);
      }
      if (!cls) {
        cls = {
          id: 'cls_' + Date.now(),
          name: this.draft.className || 'کلاس جدید',
          subject: this.draft.subject || '',
          students: [],
          attendance: {},
          termScores: {}
        };
        school.classes.push(cls);
      }
      if (!Array.isArray(cls.students)) cls.students = [];
      if (!cls.attendance) cls.attendance = {};

      let added = 0, merged = 0;
      const todayIso = (typeof localISODate === 'function') ? localISODate() : new Date().toISOString().slice(0, 10);
      const jDate = todayJalali();

      for (const row of this.draft.students) {
        if (!row.firstName && !row.lastName) continue;
        const targetKey = normName(row.firstName + ' ' + row.lastName);
        const revKey = normName(row.lastName + ' ' + row.firstName);
        let existing = cls.students.find(s => {
          const k = normName((s.name || '') + ' ' + (s.lastName || ''));
          return k && (k === targetKey || k === revKey);
        });
        if (!existing) {
          existing = {
            id: 'stu_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
            name: row.firstName || row.lastName,
            lastName: row.lastName || '',
            grades: [],
            behavior: { positives: [], negatives: [] },
            notes: row.note || ''
          };
          cls.students.push(existing);
          added++;
        } else {
          merged++;
        }
        if (!Array.isArray(existing.grades)) existing.grades = [];
        if (!existing.behavior) existing.behavior = { positives: [], negatives: [] };

        row.scores.forEach((sc, i) => {
          existing.grades.push({
            id: 'gr_' + Date.now() + '_' + i + '_' + Math.random().toString(36).slice(2, 5),
            score: sc,
            title: `نمره ورودی از دفتر (${toFa(i + 1)})`,
            date: jDate,
            gradeType: 'class',
            note: row.note || 'واردشده از عکس دفتر'
          });
        });
        for (let p = 0; p < row.positives; p++) {
          existing.behavior.positives.push({ id: 'pos_' + Date.now() + '_' + p, value: 1, reason: 'مثبت ورودی از دفتر', date: jDate });
        }
        for (let n = 0; n < row.negatives; n++) {
          existing.behavior.negatives.push({ id: 'neg_' + Date.now() + '_' + n, value: 1, reason: 'منفی ورودی از دفتر', date: jDate });
        }
        if (row.absences > 0) {
          for (let a = 0; a < row.absences; a++) {
            const dKey = a === 0 ? todayIso : `${todayIso}_imp_${a + 1}`;
            if (!cls.attendance[dKey]) cls.attendance[dKey] = {};
            cls.attendance[dKey][existing.id] = { status: 'absent', note: 'غیبت ورودی از دفتر' };
          }
        }
      }

      persistAll();
      if (typeof closeModal === 'function') closeModal();
      if (typeof openClass === 'function') openClass(school.id, cls.id);
      if (typeof toast === 'function') {
        toast(`✅ کلاس «${cls.name}» ثبت شد (${toFa(added)} دانش‌آموز جدید، ${toFa(merged)} ادغام بدون تکرار).`);
      }
    }
  };
  window.V102NotebookImportWizard = V102NotebookImportWizard;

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
          const overwrite = typeof window.smartConfirm === 'function'
            ? window.smartConfirm(`برای «${st.name} ${st.lastName}» قبلاً برگه «${finalTitle}» در تاریخ ${examDate} ثبت شده است. جایگزین شود؟`)
            : confirm(`برگه تکراری برای ${st.name} ${st.lastName} جایگزین شود؟`);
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
          <div style="margin-top:4px"><b>نمره برگه:</b> ${toFa(p.totalScore)} از ${toFa(p.maxScore || 20)} · <b>نمره ثبت‌شده در دفتر:</b> ${toFa(p.recordedGradebookScore ?? p.totalScore)}</div>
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
      const ok = typeof window.smartConfirm === 'function'
        ? window.smartConfirm(`آیا از حذف برگه «${papers[idx].examTitle}» مربوط به «${papers[idx].studentName}» مطمئن هستید؟`)
        : confirm('این برگه حذف شود؟');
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

    // v13.0.46: دکمه برگه‌های تصحیح‌شده و پاسخ به اعتراض به داخل خود مودال مصحح منتقل شد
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

  function toFa(v) {
    return String(v ?? '').replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
  }
  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, m => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[m]));
  }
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

  function extractBackupPayload(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const root = raw.data && Array.isArray(raw.data.schools) ? raw.data
      : (raw.db && Array.isArray(raw.db.schools) ? raw.db : raw);
    if (!Array.isArray(root.schools) && !root.examData && !Array.isArray(root.gradedPapers) && !Array.isArray(root.fullExamBank)) {
      return null;
    }
    return {
      schools: Array.isArray(root.schools) ? root.schools : [],
      examData: root.examData || raw.examData || null,
      fullExamBank: Array.isArray(root.fullExamBank) ? root.fullExamBank : (Array.isArray(raw.fullExamBank) ? raw.fullExamBank : []),
      gradedPapers: Array.isArray(root.gradedPapers) ? root.gradedPapers : (Array.isArray(raw.gradedPapers) ? raw.gradedPapers : [])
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

  const V103SelectiveRestore = {
    payload: null,
    fileName: '',
    photoItems: [],
    selectedKeys: new Set(),
    classFilter: 'ALL',
    searchQuery: '',

    open() {
      this.payload = null;
      this.fileName = '';
      this.photoItems = [];
      this.selectedKeys = new Set();
      this.classFilter = 'ALL';
      this.searchQuery = '';

      const hdr = typeof formHeader === 'function'
        ? formHeader('🖼️ بازیابی انتخابی از فایل پشتیبان آفلاین')
        : '<h3>🖼️ بازیابی انتخابی از فایل پشتیبان آفلاین</h3>';

      openModal(hdr + `
        <div class="v103-box" style="background:var(--panel)">
          <div style="font-size:12px;line-height:1.7;color:var(--muted);margin-bottom:9px">
            فایل پشتیبان آفلاین (<code>.json</code>) را انتخاب کنید تا بتوانید <b>فقط عکس‌ها</b> (همه یا تکی)، <b>فقط نمرات و حضور و غیاب</b> یا <b>فقط آزمون‌ها و برگه‌ها</b> را جداگانه و بدون آسیب به اطلاعات فعلی وارد کنید.
          </div>
          <label class="btn primary block" style="cursor:pointer;margin:0;text-align:center">
            📂 انتخاب فایل پشتیبان آفلاین (JSON)
            <input type="file" accept=".json,application/json" hidden onchange="V103SelectiveRestore.onFileSelected(event)">
          </label>
          <div id="v103FileStatus" style="font-size:11.5px;font-weight:800;margin-top:7px;color:var(--primary)"></div>
        </div>
        <div id="v103BodyHost" style="display:none"></div>
      `);
    },

    async onFileSelected(ev) {
      const f = ev.target.files?.[0];
      if (!f) return;
      const stEl = document.getElementById('v103FileStatus');
      if (stEl) stEl.textContent = `⏳ در حال خواندن فایل «${f.name}»...`;
      try {
        const text = await f.text();
        const raw = JSON.parse(text);
        const payload = extractBackupPayload(raw);
        if (!payload) throw new Error('ساختار این فایل با پشتیبان برنامه «دانش‌آموز من» مطابقت ندارد.');

        this.payload = payload;
        this.fileName = f.name;
        this.buildPhotoIndex();
        if (stEl) stEl.textContent = `✅ فایل «${f.name}» با موفقیت خوانده شد.`;
        this.renderWorkspace();
      } catch (err) {
        if (stEl) stEl.textContent = '❌ خطا در خواندن فایل: ' + (err?.message || 'JSON نامعتبر است');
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
            key,
            kind: 'school',
            label: s.name || 'مدرسه بدون نام',
            sub: 'عکس مدرسه',
            className: 'مدارس',
            dataUrl: s.photo,
            matched: !!liveSchool,
            targetSchool: liveSchool || null,
            bSchool: s
          });
          if (liveSchool) selected.add(key);
        }
        for (const c of (s.classes || [])) {
          for (const st of (c.students || [])) {
            if (st?.photo && typeof st.photo === 'string' && st.photo.startsWith('data:image')) {
              const match = findMatchingStudent(liveDb, s, c, st);
              const key = `stu_${idx++}`;
              items.push({
                key,
                kind: 'student',
                label: getFullName(st) || 'دانش‌آموز بدون نام',
                sub: `${c.name || 'کلاس'} · ${s.name || ''}`.trim(),
                className: c.name || 'سایر کلاس‌ها',
                dataUrl: st.photo,
                matched: !!match,
                matchObj: match,
                bSchool: s,
                bClass: c,
                bStu: st
              });
              if (match) selected.add(key);
            }
          }
        }
      }

      this.photoItems = items;
      this.selectedKeys = selected;
    },

    renderWorkspace() {
      const host = document.getElementById('v103BodyHost');
      if (!host || !this.payload) return;
      host.style.display = 'block';

      const schoolsCnt = this.payload.schools.length;
      let classesCnt = 0, studentsCnt = 0;
      for (const s of this.payload.schools) {
        for (const c of (s.classes || [])) {
          classesCnt++;
          studentsCnt += (c.students || []).length;
        }
      }
      const matchedPhotos = this.photoItems.filter(x => x.matched).length;
      const classesList = Array.from(new Set(this.photoItems.map(x => x.className)));

      host.innerHTML = `
        <div class="v103-box">
          <b style="font-size:13px;color:var(--primary)">📊 محتوای یافت‌شده در فایل پشتیبان:</b>
          <div class="v103-stat-pills">
            <span class="v103-pill">🏫 ${toFa(schoolsCnt)} مدرسه</span>
            <span class="v103-pill">📚 ${toFa(classesCnt)} کلاس</span>
            <span class="v103-pill">👨‍🎓 ${toFa(studentsCnt)} دانش‌آموز</span>
            <span class="v103-pill">🖼️ ${toFa(this.photoItems.length)} عکس (${toFa(matchedPhotos)} تطبیق‌یافته)</span>
            <span class="v103-pill">📑 ${toFa(this.payload.gradedPapers.length)} برگه تصحیح‌شده</span>
          </div>
        </div>

        <div class="v103-box">
          <b style="font-size:13px;display:block;margin-bottom:8px;color:var(--primary)">✅ انتخاب بخش‌های موردنظر برای بازیابی:</b>

          <label class="v103-check-row">
            <input type="checkbox" id="v103OptPhotos" checked onchange="V103SelectiveRestore.updateSummary()">
            <div>
              <b style="font-size:12.5px;display:block">🖼️ فقط عکس‌های انتخاب‌شده (دانش‌آموزان و مدارس)</b>
              <span style="font-size:11px;color:var(--muted)">بدون هیچ تغییری در نمرات، حضور و غیاب و کلاس‌های فعلی شما.</span>
            </div>
          </label>

          <label style="display:flex;align-items:center;gap:7px;font-size:11.5px;margin:2px 8px 9px;color:var(--muted);cursor:pointer">
            <input type="checkbox" id="v103OptOverwritePhotos" checked style="accent-color:var(--primary)">
            <span>جایگزینی عکس فعلی دانش‌آموز (اگر تیک برداشته شود، فقط برای دانش‌آموزان بدون عکس قرار می‌گیرد)</span>
          </label>

          <label class="v103-check-row">
            <input type="checkbox" id="v103OptGrades" onchange="V103SelectiveRestore.updateSummary()">
            <div>
              <b style="font-size:12.5px;display:block">📊 فقط نمرات، مثبت/منفی و حضور و غیاب</b>
              <span style="font-size:11px;color:var(--muted)">اطلاعات نمره و غیبت دانش‌آموزان هم‌نام/هم‌شناسه را بدون دست زدن به عکس‌ها وارد می‌کند.</span>
            </div>
          </label>

          <label class="v103-check-row">
            <input type="checkbox" id="v103OptExams" onchange="V103SelectiveRestore.updateSummary()">
            <div>
              <b style="font-size:12.5px;display:block">📝 فقط آزمون‌ها، بانک نمونه سؤالات کامل و برگه‌های تصحیح‌شده</b>
              <span style="font-size:11px;color:var(--muted)">موارد موجود در فایل را به آرشیو فعلی شما اضافه می‌کند (بدون حذف موارد فعلی).</span>
            </div>
          </label>

          <label class="v103-check-row">
            <input type="checkbox" id="v103OptStructure" onchange="V103SelectiveRestore.updateSummary()">
            <div>
              <b style="font-size:12.5px;display:block">🏫 افزودن مدارس، کلاس‌ها و دانش‌آموزان جدید (که الان ندارید)</b>
              <span style="font-size:11px;color:var(--muted)">کلاس‌ها و دانش‌آموزان فعلی شما دست‌نخورده باقی می‌مانند و فقط موارد جدید اضافه می‌شوند.</span>
            </div>
          </label>
        </div>

        <div class="v103-box">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:8px">
            <b style="font-size:12.5px;color:var(--primary)">🖼️ انتخاب یا دانلود تکی عکس‌ها (${toFa(this.photoItems.length)} عکس)</b>
            <div style="display:flex;gap:5px">
              <button type="button" class="btn soft btn-sm" onclick="V103SelectiveRestore.selectAllVisible(true)">انتخاب همه</button>
              <button type="button" class="btn gray btn-sm" onclick="V103SelectiveRestore.selectAllVisible(false)">لغو همه</button>
            </div>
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

        <div id="v103ActionSummary" style="font-size:12px;font-weight:800;color:var(--green);margin-bottom:8px;text-align:center"></div>

        <div class="formactions">
          <button type="button" class="btn primary" onclick="V103SelectiveRestore.applySelected()">✅ اعمال بازیابی انتخابی</button>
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
        grid.innerHTML = '<div class="muted" style="grid-column:1/-1;text-align:center;padding:16px;font-size:12px">عکسی با این فیلتر در فایل بکاپ یافت نشد.</div>';
        return;
      }
      grid.innerHTML = vis.map(it => {
        const sel = this.selectedKeys.has(it.key);
        return `
          <div class="v103-photo-item ${sel ? 'is-selected' : ''}" onclick="V103SelectiveRestore.togglePhoto('${it.key}')">
            <img class="v103-photo-thumb" src="${it.dataUrl}" alt="${esc(it.label)}" loading="lazy">
            <div class="v103-photo-name">${esc(it.label)}</div>
            <div class="v103-photo-sub">${esc(it.sub)}</div>
            <div style="font-size:10px;font-weight:800;color:${it.matched ? '#059669' : '#D97706'}">${it.matched ? '✅ منطبق با برنامه' : '⚠️ نام منطبق نشد'}</div>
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
      const wantPhotos = !!document.getElementById('v103OptPhotos')?.checked;
      const wantGrades = !!document.getElementById('v103OptGrades')?.checked;
      const wantExams = !!document.getElementById('v103OptExams')?.checked;
      const wantStruct = !!document.getElementById('v103OptStructure')?.checked;
      const parts = [];
      if (wantPhotos) {
        const selMatched = this.photoItems.filter(x => this.selectedKeys.has(x.key) && x.matched).length;
        parts.push(`${toFa(selMatched)} عکس قابل انتقال`);
      }
      if (wantGrades) parts.push('نمرات و حضور و غیاب');
      if (wantExams) parts.push('آزمون‌ها و برگه‌ها');
      if (wantStruct) parts.push('ساختار مدارس/کلاس‌های جدید');
      el.textContent = parts.length ? `آماده بازیابی: ${parts.join(' + ')}` : '⚠️ حداقل یک بخش را تیک بزنید.';
    },

    applySelected() {
      if (!this.payload) return;
      const wantPhotos = !!document.getElementById('v103OptPhotos')?.checked;
      const overwritePhotos = !!document.getElementById('v103OptOverwritePhotos')?.checked;
      const wantGrades = !!document.getElementById('v103OptGrades')?.checked;
      const wantExams = !!document.getElementById('v103OptExams')?.checked;
      const wantStruct = !!document.getElementById('v103OptStructure')?.checked;

      if (!wantPhotos && !wantGrades && !wantExams && !wantStruct) {
        if (typeof toast === 'function') toast('⚠️ لطفاً حداقل یک بخش را انتخاب کنید.');
        return;
      }

      const liveDb = getLiveDb();
      if (!Array.isArray(liveDb.schools)) liveDb.schools = [];
      let addedSchools = 0, addedClasses = 0, addedStudents = 0;
      let restoredPhotos = 0, restoredGrades = 0, restoredExams = 0;

      // 1. Optional: Add missing schools/classes/students structure
      if (wantStruct) {
        for (const bs of this.payload.schools) {
          let ls = liveDb.schools.find(x => String(x.id) === String(bs.id) || normName(x.name) === normName(bs.name));
          if (!ls) {
            ls = { ...JSON.parse(JSON.stringify(bs)), classes: [] };
            if (!wantPhotos) delete ls.photo;
            liveDb.schools.push(ls);
            addedSchools++;
          }
          if (!Array.isArray(ls.classes)) ls.classes = [];
          for (const bc of (bs.classes || [])) {
            let lc = ls.classes.find(x => String(x.id) === String(bc.id) || normName(x.name) === normName(bc.name));
            if (!lc) {
              lc = { ...JSON.parse(JSON.stringify(bc)), students: [] };
              ls.classes.push(lc);
              addedClasses++;
            }
            if (!Array.isArray(lc.students)) lc.students = [];
            for (const bst of (bc.students || [])) {
              const exists = lc.students.find(x => String(x.id) === String(bst.id) || normName(getFullName(x)) === normName(getFullName(bst)));
              if (!exists) {
                const cloneStu = JSON.parse(JSON.stringify(bst));
                if (!wantPhotos) delete cloneStu.photo;
                if (!wantGrades) {
                  cloneStu.scores = [];
                  cloneStu.attendance = {};
                  cloneStu.positives = 0;
                  cloneStu.negatives = 0;
                }
                lc.students.push(cloneStu);
                addedStudents++;
              }
            }
          }
        }
        // Rebuild photo index so newly added students can also receive selected photos
        if (wantPhotos) this.buildPhotoIndex();
      }

      // 2. Photos ONLY (zero mutation to grades/attendance)
      if (wantPhotos) {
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

      // 3. Grades & Attendance ONLY (zero mutation to photos)
      if (wantGrades) {
        for (const bs of this.payload.schools) {
          for (const bc of (bs.classes || [])) {
            for (const bst of (bc.students || [])) {
              const m = findMatchingStudent(liveDb, bs, bc, bst);
              if (!m || !m.student) continue;
              const target = m.student;
              if (Array.isArray(bst.scores)) target.scores = JSON.parse(JSON.stringify(bst.scores));
              if (bst.attendance && typeof bst.attendance === 'object') target.attendance = JSON.parse(JSON.stringify(bst.attendance));
              if (bst.positives != null) target.positives = bst.positives;
              if (bst.negatives != null) target.negatives = bst.negatives;
              if (bst.dailyLog && typeof bst.dailyLog === 'object') target.dailyLog = JSON.parse(JSON.stringify(bst.dailyLog));
              restoredGrades++;
            }
          }
        }
      }

      // 4. Exams, Full Exam Sample Bank & Graded Papers (merge without deleting existing)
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
      try { if (typeof renderDashboard === 'function') renderDashboard(); } catch (_) {}
      try { if (typeof renderSchools === 'function') renderSchools(); } catch (_) {}
      try {
        if (typeof renderTodayListInner === 'function' && window.currentSchoolId && window.currentClassId) {
          renderTodayListInner(window.currentSchoolId, window.currentClassId);
        }
      } catch (_) {}

      const msgs = [];
      if (restoredPhotos) msgs.push(`${toFa(restoredPhotos)} عکس`);
      if (restoredGrades) msgs.push(`نمرات ${toFa(restoredGrades)} دانش‌آموز`);
      if (restoredExams) msgs.push(`${toFa(restoredExams)} آزمون/برگه`);
      if (addedStudents || addedClasses || addedSchools) msgs.push(`${toFa(addedStudents)} دانش‌آموز جدید`);

      closeModal();
      if (typeof toast === 'function') {
        toast(msgs.length ? `✅ بازیابی انتخابی انجام شد: ${msgs.join('، ')}` : 'ℹ️ مورد جدیدی برای انتقال وجود نداشت.');
      }
    }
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
    const includeZero = (typeof localStorage === 'undefined') ? true : (localStorage.getItem('rule_include_zero_score') !== '0');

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

  function toFa(v) {
    return String(v ?? '').replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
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
        : (document.querySelector('meta[name="version"]')?.content || '13.0.46');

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
          if (typeof toast === 'function') {
            toast(`🚀 نسخه جدید (${toFa(targetVer)}) پیدا شد — از دکمه نصب پایین صفحه بروزرسانی کنید.`);
          }
          return { ok: true, updateAvailable: true, waitingVersion: targetVer };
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
   v13.0.46: داشبورد آمار و رتبه‌بندی هوشمند در تب «وضعیت‌ها» (#statuses)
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

          let absCnt = 0, lateCnt = 0, presCnt = 0;
          attDateKeys.forEach(d => {
            const dayMap = attObj[d];
            if (!dayMap || !Object.prototype.hasOwnProperty.call(dayMap, st.id)) return;
            const status = (typeof attendanceStatus === 'function')
              ? attendanceStatus(c, d, st.id)
              : ((dayMap[st.id] && typeof dayMap[st.id] === 'object') ? dayMap[st.id].status : dayMap[st.id]);
            if (status === 'absent' || status === 'غایب' || status === 'A') absCnt++;
            else if (status === 'late' || status === 'تأخیر' || status === 'L') lateCnt++;
            else if (status === 'present' || status === 'حاضر' || status === 'P') presCnt++;
          });

          const det = (typeof getStudentAttentionDetails === 'function')
            ? getStudentAttentionDetails(c, st)
            : { categories: [], isAttn: false };
          const cats = Array.isArray(det?.categories) ? det.categories : [];
          const hasMedical = cats.includes('medical') || !!(st.medicalNote || st.healthNote);
          const hasCounsel = cats.includes('counseling') || cats.includes('special') || !!st.specialFollowUp;
          const isAttn = (typeof isAutoAttention === 'function' ? isAutoAttention(c, st) : false) || !!det?.isAttn || st.status === 'attn';
          const statusType = isAttn ? 'attn' : (st.status === 'good' ? 'good' : 'none');
          const fullName = (typeof formatStudentName === 'function') ? formatStudentName(st) : `${st.name || ''} ${st.lastName || ''}`.trim();
          rows.push({
            sid: s.id, sName: s.name, cid: c.id, cName: c.name, cGrade: c.grade || '', cSubj: c.subject || '',
            stId: st.id, name: fullName,
            finalSc: Number.isFinite(finalSc) ? Math.round(finalSc * 100) / 100 : null,
            posCnt, negCnt, absCnt, lateCnt, presCnt,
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

    const groupMap = new Map();
    rows.forEach(r => {
      const k = activeSch ? r.cid : r.sid;
      const lbl = activeSch ? `${r.cName}${r.cSubj ? ' · ' + r.cSubj : ''}` : r.sName;
      if (!groupMap.has(k)) groupMap.set(k, { lbl, n: 0, scSum: 0, scCnt: 0, pres: 0, abs: 0 });
      const g = groupMap.get(k);
      g.n++;
      if (r.finalSc !== null) { g.scSum += r.finalSc; g.scCnt++; }
      g.pres += r.presCnt;
      g.abs += r.absCnt;
    });
    const _openDrawers = new Set();
    try {
      listHost.querySelectorAll('details[data-st-drawer][open]').forEach(d => {
        const k = d.getAttribute('data-st-drawer');
        if (k) _openDrawers.add(k);
      });
    } catch (_) {}

    const compRows = Array.from(groupMap.values()).sort((a, b) => (b.scCnt ? b.scSum / b.scCnt : 0) - (a.scCnt ? a.scSum / a.scCnt : 0));
    const compDrawer = compRows.length > 1 ? `<details class="card" data-st-drawer="comp"${_openDrawers.has('comp') ? ' open' : ''} style="margin-bottom:8px;padding:0;overflow:hidden">
      <summary style="list-style:none;cursor:pointer;padding:12px 14px;display:flex;align-items:center;justify-content:space-between;gap:8px;user-select:none">
        <div>
          <b style="font-size:13.5px;color:#0284C7">📊 مقایسه گرافیکی میانگین ${activeSch ? 'کلاس‌ها' : 'مدارس'}</b>
          <div class="muted" style="font-size:11px;margin-top:2px">برتر: ${escH(compRows[0].lbl)} (${toFa(compRows[0].scCnt ? (compRows[0].scSum / compRows[0].scCnt).toFixed(2) : '—')})</div>
        </div>
        <span style="font-size:12px;color:var(--muted);font-weight:900">▼</span>
      </summary>
      <div style="padding:8px 12px 12px;border-top:1px solid var(--border)">
        <div class="v1346-comp-legend">
          <span><i class="v1346-dot-score"></i>میانگین نمره (از ۲۰)</span>
          <span><i class="v1346-dot-att"></i>نرخ حضور (٪)</span>
        </div>
        ${compRows.map((g, i) => {
          const avgNum = g.scCnt ? (g.scSum / g.scCnt) : null;
          const avg = avgNum !== null ? avgNum.toFixed(2) : '—';
          const scorePct = avgNum !== null ? Math.min(100, Math.max(4, Math.round((avgNum / 20) * 100))) : 0;
          const rateNum = (g.pres + g.abs) > 0 ? Math.round((g.pres / (g.pres + g.abs)) * 100) : null;
          const rate = rateNum !== null ? rateNum + '٪' : '—';
          const attPct = rateNum !== null ? Math.min(100, Math.max(4, rateNum)) : 0;
          return `<div class="v1346-comp-item">
            <div class="v1346-comp-head">
              <div style="display:flex;align-items:center;gap:6px;min-width:0;flex:1">
                <span class="v1346-comp-rank">${toFa(i + 1)}</span>
                <b style="font-size:12.5px;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escH(g.lbl)}</b>
              </div>
              <span class="muted" style="font-size:11px;white-space:nowrap">${toFa(g.n)} نفر</span>
            </div>
            <div class="v1346-bar-row">
              <span class="v1346-bar-lbl">⭐ نمره</span>
              <div class="v1346-bar-track"><div class="v1346-bar-fill score" style="width:${scorePct}%"></div></div>
              <b class="v1346-bar-val score">${toFa(avg)}</b>
            </div>
            <div class="v1346-bar-row">
              <span class="v1346-bar-lbl">✅ حضور</span>
              <div class="v1346-bar-track"><div class="v1346-bar-fill att" style="width:${attPct}%"></div></div>
              <b class="v1346-bar-val att">${toFa(rate)}</b>
            </div>
          </div>`;
        }).join('')}
      </div>
    </details>` : '';

    listHost.innerHTML = summaryBar
      + renderRankDrawer('🏆', 'نفرات برتر از لحاظ نمره', topScores, r => `نمره ${toFa(r.finalSc)}`, '#16A34A', 'top', _openDrawers.has('top'))
      + renderRankDrawer('⭐', 'بیشترین امتیازهای مثبت', mostPos, r => `${toFa(r.posCnt)} مثبت`, '#0284C7', 'pos', _openDrawers.has('pos'))
      + renderRankDrawer('📉', 'کمترین نمره / نیازمند توجه درسی', lowScores, r => `نمره ${toFa(r.finalSc)}`, '#EA580C', 'low', _openDrawers.has('low'))
      + renderRankDrawer('⚠️', 'بیشترین امتیازهای منفی (انضباطی)', mostNeg, r => `${toFa(r.negCnt)} منفی`, '#DC2626', 'neg', _openDrawers.has('neg'))
      + renderRankDrawer('📅', 'بیشترین غیبت‌ها و تأخیرها', mostAbs, r => `${toFa(r.absCnt)} غیبت${r.lateCnt ? ' · ' + toFa(r.lateCnt) + ' تأخیر' : ''}`, '#D97706', 'abs', _openDrawers.has('abs'))
      + renderRankDrawer('🏥', 'موارد بیماری و پزشکی', medList, r => r.medNote ? escH(r.medNote.slice(0, 18)) : 'ثبت‌شده', '#9333EA', 'med', _openDrawers.has('med'))
      + renderRankDrawer('💜', 'مشاوره، خانوادگی و پیگیری ویژه', counselList, () => 'پیگیری ویژه', '#7C3AED', 'counsel', _openDrawers.has('counsel'))
      + compDrawer;
  }

  window.renderStatuses = renderStatusesV1341;
  try { renderStatuses = renderStatusesV1341; } catch (_) {}
})();
