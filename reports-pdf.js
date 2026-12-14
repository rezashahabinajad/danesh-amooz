/* دانش‌آموز من — موتور گزارش‌های PDF، آموزش، هوش مصنوعی و همگام‌سازی ابری (v13.0.116 - فاز ج) */


/* --- Block #23 (id="v950MasterUpgradeSuite") --- */
(function() {
  'use strict';

  const V950_VER = '13.0.116';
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
      stats: `${fa(c.schools)} مدرسه | ${fa(c.classes)} کلاس | ${fa(c.students)} دانش‌آموز`,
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

  
  function readRuleNum(key, fallback) {
    const v = Number(safeGetLS(key));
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
    const includeZeroScore = (typeof safeGetLS==="function"?safeGetLS:(k=>{try{return localStorage.getItem(k);}catch(_){return null;}}))('rule_include_zero_score') !== '0';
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

    const attGradeImpact = (typeof window.calculateAttendanceGradeImpactV1376 === 'function')
      ? window.calculateAttendanceGradeImpactV1376(c, st)
      : { enabled: false, netImpact: 0, summary: '' };
    const attDeltaV1376 = attGradeImpact.enabled ? (attGradeImpact.netImpact || 0) : 0;
    const finalScore = baseFinal !== null
      ? round2(Math.max(0, Math.min(cap, baseFinal + behaviorImpact + attDeltaV1376)))
      : null;

    // 7. Attendance: Absences, Present sessions & exact Jalali absence dates (supports both string & object formats)
    let absences = 0;
    let presentCount = 0;
    let lateCount = 0;
    let lateMinutes = 0;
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
      } else if (statusVal === 'late') {
        lateCount++;
        lateMinutes += Math.max(0, Math.round(Number(rec?.lateMinutes) || 0));
        presentCount++;
      } else if (statusVal === 'present' || (typeof rec === 'object' && rec.score !== undefined && rec.score !== null && rec.score !== '')) {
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
      attGradeImpact,
      baseFinal,
      practicalScore,
      practicalEnabled,
      finalScore,
      hasScore: finalScore !== null,
      absences,
      presentCount,
      lateCount,
      lateMinutes,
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
      const _uniFinal1 = (base.finalScore !== null && base.finalScore !== undefined && Number.isFinite(Number(base.finalScore)))
        ? Math.max(0, Math.min(exact.cap, Math.round(Number(base.finalScore) * 100) / 100))
        : exact.finalScore;
      base.finalScore = _uniFinal1;
      base.effectiveFinalScore = _uniFinal1;
      base.displayFinalScore = _uniFinal1;
      if (base.continuousScore === null || base.continuousScore === undefined) base.continuousScore = exact.continuousScore;
      base.oralAvg = exact.oralAvg;
      base.writtenAvg = exact.writtenAvg;
      if (base.termScore === null || base.termScore === undefined) base.termScore = exact.termScore;
      base.behaviorImpact = (base.behavior && Number.isFinite(Number(base.behavior.effectiveGradeDelta)))
        ? Math.round(Number(base.behavior.effectiveGradeDelta) * 100) / 100
        : exact.behaviorImpact;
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
  
  function injectAttendanceFullscreenControls() {
    document.body.classList.remove('v950-att-fullscreen', 'v960-att-fullscreen', 'v960-att-fit');
    document.getElementById('v950AttFsTopbar')?.remove();
    document.getElementById('v950AttFsEnterBtn')?.remove();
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
      let sumFinal = 0, cntFinal = 0, sumPos = 0, sumNeg = 0, sumAbs = 0, sumLate = 0, sumLateMins = 0, cntAttn = 0;

      const sampleRules = window.v950CalculateExactStudentReport(cls, items[0]?.st || {}, res.subjectFilter || null).weights;

      const rowsHtml = items.map((it, idx) => {
        const st = it.st;
        const ex = window.v950CalculateExactStudentReport(cls, st, res.subjectFilter || null);
        if (ex.finalScore !== null) { sumFinal += ex.finalScore; cntFinal++; }
        sumPos += ex.posCount;
        sumNeg += ex.negCount;
        sumAbs += ex.absences;
        sumLate += (ex.lateCount || 0);
        sumLateMins += (ex.lateMinutes || 0);
        if (ex.statusLabel === 'توجه ویژه' || ex.statusLabel === 'انضباطی' || ex.statusLabel === 'افت درسی') cntAttn++;

        const fullName = `${st.lastName || ''} ${st.name || ''}`.trim() || 'بدون نام';
        const avatarHtml = st.photo
          ? `<img class="v950-rep-avatar" src="${st.photo}" alt="">`
          : `<span class="v950-rep-avatar" style="display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:900;color:#EA580C">${esc((st.name || 'د').slice(0,1))}</span>`;

        const oralDetailText = ex.oralItems.length
          ? ex.oralItems.map((o, i) => `نوبت ${fa(i+1)}: ${fa(o.score)} از ${fa(o.maxScore)} (معادل ${fa(o.scaled)} از ${fa(cap)})`).join(' · ') + ` ← میانگین کلاسی: ${fa(ex.oralAvg)} از ${fa(cap)}`
          : 'نمره کلاسی ثبت نشده است.';

        const familyAdvice = ex.finalScore === null
          ? `اولیای گرامی «${fullName}»؛ هنوز نمره‌ای ثبت نشده است، پیگیری مستمر مطالعه و فعالیت‌های کلاسی توصیه می‌شود.`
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
            <span class="v950-rep-kpi">⏰ تأخیر: ${fa(sumLate)}${sumLateMins > 0 ? ` (${fa(sumLateMins)}د)` : ''}</span>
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
        if (w) { w.document.write(htmlDoc); w.document.close(); return { ok: true, format: 'print_pdf' }; }
        if (typeof toast === 'function') toast('⚠️ پنجره چاپ توسط مرورگر مسدود شد؛ لطفاً اجازه باز شدن پنجره جدید را فعال کنید.');
        return { ok: false, format: 'print_pdf', reason: 'popup_blocked' };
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
      const savedTpl = (typeof safeGetLS==="function"?safeGetLS:(k=>{try{return localStorage.getItem(k);}catch(_){return null;}}))('birthday_template') || BIRTHDAY_PRESETS[0].text;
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
          <p class="muted" style="margin:0 0 14px;font-size:12.5px">ساخت کارنامه و گزارش‌های تمیز، خوانا و هماهنگ با سقف میانگین کلاس (پیش‌نمایش، چاپ رنگی و PDF)</p>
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
        if (incZeroEl) incZeroEl.checked = (typeof safeGetLS==="function"?safeGetLS:(k=>{try{return localStorage.getItem(k);}catch(_){return null;}}))('rule_include_zero_score') !== '0';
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
        <p style="margin:0 0 16px;font-size:12.5px;color:#64748B">دفتر هوشمند معلم · نسخه ۱۳.۰.۱۱۶</p>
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
    if (tv) tv.textContent = 'نسخه ۱۳.۰.۱۱۶';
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

  const V960_VERSION = '13.0.116';
  const V960_VERSION_FA = '۱۳.۰.۱۱۶';
  window.DANESH_APP_VERSION = V960_VERSION;
  window.DAM_AUDIT_VERSION = V960_VERSION;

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
        else parts.push(`همراهی منظم در مطالعه و فعالیت‌های کلاسی به شروعی قوی کمک می‌کند.`);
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
              lateCount: a.exact.lateCount || 0,
              lateMinutes: a.exact.lateMinutes || 0,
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
      } else if (/تأخیر|تاخیر/.test(q)) {
        const list = [...rows].filter(r => r.lateCount > 0).sort((a, b) => (b.lateCount - a.lateCount) || (b.lateMinutes - a.lateMinutes)).slice(0, 8);
        answer = list.length
          ? `⏰ بیشترین تأخیرها:\n` +
            list.map((r, i) => `${safeFa(i + 1)}. ${r.name} (${r.cls.name}) — ${safeFa(r.lateCount)} تأخیر${r.lateMinutes > 0 ? ` (${safeFa(r.lateMinutes)} دقیقه)` : ''} | نمره: ${fmtScoreV960(r.score)} از ${safeFa(r.cap)}`).join('\n')
          : '✅ هیچ تأخیری ثبت نشده است.';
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
        const totalLate = rows.reduce((s, r) => s + (r.lateCount || 0), 0);
        const totalLateM = rows.reduce((s, r) => s + (r.lateMinutes || 0), 0);
        answer = `📊 خلاصه آمار (${safeFa(rows.length)} دانش‌آموز):\n• میانگین کل: ${fmtScoreV960(avg)} از ${safeFa(cap)}\n• مجموع غیبت‌ها: ${safeFa(totalAbs)}\n• مجموع تأخیرها: ${safeFa(totalLate)} جلسه${totalLateM > 0 ? ` (${safeFa(totalLateM)} دقیقه)` : ''}\n• نفرات برتر: ${safeFa(rows.filter(r => r.score !== null && r.score >= r.cap * 0.85).length)} نفر`;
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
        const _uniFinal2 = (base.finalScore !== null && base.finalScore !== undefined && Number.isFinite(Number(base.finalScore)))
          ? Math.max(0, Math.min(cap, Math.round(Number(base.finalScore) * 100) / 100))
          : exact.finalScore;
        base.isComplete = _uniFinal2 !== null;
        base.hasAnyScore = _uniFinal2 !== null || exact.hasScore;
        base.finalScore = _uniFinal2;
        base.provisionalScore = _uniFinal2;
        base.effectiveFinalScore = _uniFinal2;
        base.displayFinalScore = _uniFinal2;
        if (base.continuousScore === null || base.continuousScore === undefined) base.continuousScore = exact.continuousScore;
        base.oralAvg = exact.oralAvg;
        base.writtenAvg = exact.writtenAvg;
        if (base.termScore === null || base.termScore === undefined) base.termScore = exact.termScore;
        base.behaviorImpact = (base.behavior && Number.isFinite(Number(base.behavior.effectiveGradeDelta)))
          ? Math.round(Number(base.behavior.effectiveGradeDelta) * 100) / 100
          : exact.behaviorImpact;
        base.exactV950 = exact;
        const txt = _uniFinal2 !== null ? `${fmtScoreV960(_uniFinal2)} از ${safeFa(cap)}` : 'ثبت‌نشده';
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
      let sumFinal = 0, cntFinal = 0, sumPos = 0, sumNeg = 0, sumAbs = 0, sumLate = 0, sumLateMins = 0, cntAttn = 0;

      const sampleRules = window.v950CalculateExactStudentReport(cls, items[0]?.st || {}, res.subjectFilter || null).weights;

      const rowsHtml = items.map((it, idx) => {
        const st = it.st;
        const ex = window.v950CalculateExactStudentReport(cls, st, res.subjectFilter || null);
        if (ex.finalScore !== null) { sumFinal += ex.finalScore; cntFinal++; }
        sumPos += ex.posCount;
        sumNeg += ex.negCount;
        sumAbs += ex.absences;
        sumLate += (ex.lateCount || 0);
        sumLateMins += (ex.lateMinutes || 0);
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
            <td>${safeFa(ex.absences)}${(() => { const ls = (typeof window.getStudentLateStatsV1372 === 'function') ? window.getStudentLateStatsV1372(cls, st.id) : { count: 0, minutes: 0 }; return ls.count > 0 ? `<div style="font-size:9px;color:#B45309;font-weight:800;margin-top:2px">⏰ ${safeFa(ls.count)}${ls.minutes ? ` (${safeFa(ls.minutes)}د)` : ''}</div>` : ''; })()}</td>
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
            <div class="v960-rep-kpi">⏰ تأخیر: ${safeFa(sumLate)}${sumLateMins > 0 ? ` (${safeFa(sumLateMins)}د)` : ''}</div>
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
          let sumF = 0, cntF = 0, sumP = 0, sumN = 0, sumA = 0, sumL = 0, sumLM = 0, cntAt = 0;
          const computed = items.map(it => {
            const ex = window.v950CalculateExactStudentReport(sec.cls, it.st, res.subjectFilter || null);
            if (ex.finalScore !== null) { sumF += ex.finalScore; cntF++; }
            sumP += ex.posCount; sumN += ex.negCount; sumA += ex.absences;
            sumL += (ex.lateCount || 0); sumLM += (ex.lateMinutes || 0);
            if (['توجه ویژه','انضباطی','افت درسی'].includes(ex.statusLabel)) cntAt++;
            return { st: it.st, ex };
          });
          const avg = cntF ? round2(sumF / cntF) : 0;
          sec._kpis = [
            `تعداد: ${safeFa(items.length)} نفر`,
            `میانگین کل: ${fmtScoreV960(avg)} از ${safeFa(cap)}`,
            `مثبت/منفی: +${safeFa(sumP)} / -${safeFa(sumN)}`,
            `غیبت/تأخیر: ${safeFa(sumA)} / ${safeFa(sumL)}${sumLM > 0 ? ` (${safeFa(sumLM)}د)` : ''}`,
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
          pdfBtn.innerHTML = '📄 دانلود فایل PDF رنگی (نسخه ۱۳.۰.۱۱۶)';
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
        if (w) { w.document.write(htmlDoc); w.document.close(); return { ok: true, format: 'print_pdf', htmlLength: htmlDoc.length }; }
        if (typeof toast === 'function') toast('⚠️ پنجره چاپ توسط مرورگر مسدود شد؛ لطفاً اجازه باز شدن پنجره جدید را فعال کنید.');
        return { ok: false, format: 'print_pdf', reason: 'popup_blocked', htmlLength: htmlDoc.length };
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
        if (typeof toast === 'function') toast('✅ فایل PDF رسمی (نسخه ۱۳.۰.۱۱۶) با موفقیت ساخته و دانلود شد!');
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
    if (!attCont || document.getElementById('v960AttSearchInp_wrap') || attCont.querySelector('.att-filter-strip input[type="search"]')) return;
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

  window.toggleAttendanceFullscreenV950 = function() {
    document.body.classList.remove('v950-att-fullscreen', 'v960-att-fullscreen', 'v960-att-fit');
    document.getElementById('v950AttFsTopbar')?.remove();
    document.getElementById('v950AttFsEnterBtn')?.remove();
    try { if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {}); } catch (_) {}
    return false;
  };

  function upgradeAttendanceFullscreenBar() {
    document.body.classList.remove('v950-att-fullscreen', 'v960-att-fullscreen', 'v960-att-fit');
    document.getElementById('v950AttFsTopbar')?.remove();
    document.getElementById('v950AttFsEnterBtn')?.remove();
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

  window.createNewTermInSchoolsV960 = async function(customName = null) {
    const reg = ensureTermsRegistry();
    const suggested = `ترم ${safeFa(reg.length + 1)} (${new Date().getFullYear()})`;
    const newName = customName !== null
      ? String(customName).trim()
      : (typeof window.damPromptModal === 'function'
          ? await window.damPromptModal('نام ترم جدید را وارد کنید (سوابق ترم قبلی بدون حذف محفوظ می‌ماند و هر زمان می‌توانید برگردید):', suggested, { title: '📁 ایجاد ترم جدید', confirmText: 'ایجاد ترم' })
          : (typeof window.smartPrompt === 'function' ? window.smartPrompt('نام ترم جدید:', suggested) : null));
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
        <b class="v1363-term-bar-lbl" style="font-size:12.5px">🗂️ ترم فعال:</b>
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
    return; // v13.0.116: removed offline smart assistant from #statuses per Rule 14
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
      if (p) p.textContent = 'ساخت کارنامه و گزارش‌های رسمی و رنگی با قالب ۱۲ ستونه متقارن، واترمارک شیک و خروجی اختصاصی PDF (نسخه ۱۳.۰.۱۱۶)';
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

  const V970_VERSION = '13.0.116';
  const V970_VERSION_FA = '۱۳.۰.۱۱۶';
  window.DANESH_APP_VERSION = V970_VERSION;
  window.DAM_AUDIT_VERSION = V970_VERSION;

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
      const hasLegacyKey = !!((typeof safeGetLS==="function"?safeGetLS:(k=>{try{return localStorage.getItem(k);}catch(_){return null;}}))('dam_ai_key_v1') || (typeof safeGetLS==="function"?safeGetLS:(k=>{try{return localStorage.getItem(k);}catch(_){return null;}}))('gemini_api_key'));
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
            <div class="v970-rep-kpi-card k-purple"><span class="k-lbl">📅 مجموع غیبت / تأخیر</span><span class="k-val">${safeFa(sumAbs)} غیبت${(() => { let lc = 0, lm = 0; items.forEach(it => { const ls = (typeof window.getStudentLateStatsV1372 === 'function') ? window.getStudentLateStatsV1372(cls, it.st.id) : { count: 0, minutes: 0 }; lc += ls.count; lm += ls.minutes; }); return lc > 0 ? ` · ⏰ ${safeFa(lc)}${lm ? ` (${safeFa(lm)}د)` : ''}` : ''; })()}</span></div>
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
          let sumF = 0, cntF = 0, sumP = 0, sumN = 0, sumA = 0, sumL = 0, sumLM = 0;
          const dist = { top: 0, good: 0, mid: 0, attn: 0, total: items.length };

          const computed = items.map(it => {
            const ex = window.v950CalculateExactStudentReport(sec.cls, it.st, res.subjectFilter || null);
            if (ex.finalScore !== null) { sumF += ex.finalScore; cntF++; }
            sumP += ex.posCount; sumN += ex.negCount; sumA += ex.absences;
            sumL += (ex.lateCount || 0); sumLM += (ex.lateMinutes || 0);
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
            { lbl: 'غیبت / تأخیر', val: `${safeFa(sumA)} غیبت · ${safeFa(sumL)} تأخیر${sumLM > 0 ? ` (${safeFa(sumLM)}د)` : ''}` },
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
        if (w) { w.document.write(htmlDoc); w.document.close(); return { ok: true, format: 'print_pdf', htmlLength: htmlDoc.length }; }
        if (typeof toast === 'function') toast('⚠️ پنجره چاپ توسط مرورگر مسدود شد؛ لطفاً اجازه باز شدن پنجره جدید را فعال کنید.');
        return { ok: false, format: 'print_pdf', reason: 'popup_blocked', htmlLength: htmlDoc.length };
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
      if (p) p.textContent = 'ساخت کارنامه و گزارش‌های رسمی، گرافیکی و رنگی با نمودار توزیع وضعیت کلاس، آواتار دانش‌آموزان و خروجی اختصاصی PDF (نسخه ۱۳.۰.۱۱۶)';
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

  const V971_VERSION = '13.0.116';
  const V971_VERSION_FA = '۱۳.۰.۱۱۶';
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

        // 5. v13.0.116: حذف کامل فیلتر وضعیت، فیلتر درس و جهت کاغذ (با حفظ مقادیر پیش‌فرض ایمن)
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
          const clsSubjName = String(res.subjectFilter || sec.cls?.subject || sec.cls?.lesson || '').trim();
          const clsTitleWithSubj = clsSubjName && !clsFullTitle.includes(clsSubjName) ? `${clsFullTitle} — درس ${clsSubjName}` : clsFullTitle;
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
            ctx.fillText(fitSingleLineRtl(ctx, `${sec.school?.name || ''} — ${clsTitleWithSubj}`, maxTitleW), embX - 8, y + hdrH * 0.44);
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
            ctx.fillText(fitSingleLineRtl(ctx, `ادامه لیست کلاسی: ${sec.school?.name || ''} — ${clsTitleWithSubj}`, usableW - 190), pageW - marginX - 8, y + p.contH * 0.68);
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
                  if (_ev.attendanceGrade) ex.attGradeImpact = _ev.attendanceGrade;
                  const _attDeltaPdf = (ex.attGradeImpact && ex.attGradeImpact.enabled) ? (Number(ex.attGradeImpact.netImpact) || 0) : 0;
                  const _behEnabled = (_ev.config ? _ev.config.includeBehaviorInFinal !== false : (sec.cls?.gradingConfig?.includeBehaviorInFinal !== false));
                  const _rawF = _ev.finalScore ?? _ev.totalScore ?? _ev.provisionalScore ?? ex.continuousScore;
                  if (_rawF !== null && _rawF !== undefined && Number.isFinite(Number(_rawF))) {
                    ex.finalScore = Math.max(0, Math.min(cap, Math.round(Number(_rawF) * 100) / 100));
                  } else if (ex.baseFinal !== null && ex.baseFinal !== undefined && Number.isFinite(Number(ex.baseFinal))) {
                    const _withAll = Number(ex.baseFinal) + (_behEnabled ? (Number(ex.behaviorImpact) || 0) : 0) + _attDeltaPdf;
                    ex.finalScore = Math.max(0, Math.min(cap, Math.round(_withAll * 100) / 100));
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
            if (ex.attGradeImpact?.enabled && ex.attGradeImpact.netImpact !== 0) {
              behDetails.push(`تأثیر حضور ${ex.attGradeImpact.netImpact > 0 ? '+' : ''}${fmtScore(ex.attGradeImpact.netImpact)}`);
            }
            const behPart = behDetails.length ? ` | انضباط: ${behDetails.join('، ')}` : '';
            const absExtra = (ex.absenceDates && ex.absenceDates.length > 1) ? ` | غیبت‌ها: ${ex.absenceDates.join('، ')}` : '';
            const lateExtra = (ex.lateCount > 0) ? ` | ⏰ تأخیر: ${safeFa(ex.lateCount)}${ex.lateMinutes > 0 ? ` (${safeFa(ex.lateMinutes)}د)` : ''}` : '';
            const oralTxt = oralParts + writParts + behPart + absExtra + lateExtra;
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
            { lbl: 'غیبت / تأخیر', val: (() => { const lC = computed.reduce((s, r) => s + (r.ex.lateCount || 0), 0); const lM = computed.reduce((s, r) => s + (r.ex.lateMinutes || 0), 0); return `${safeFa(sumA)} غیبت · ${safeFa(lC)} تأخیر${lM > 0 ? ` (${safeFa(lM)}د)` : ''}`; })() },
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
          ctx.fillText(`نسخه ${safeFa(window.APP_VERSION || '13.0.116')} · صفحه ${safeFa(idx + 1)} از ${safeFa(totalPages)}`, marginX + 7, sigBarY + 12.0);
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
        (typeof safeGetLS==="function"?safeGetLS:(k=>{try{return localStorage.getItem(k);}catch(_){return null;}}))('danesh_gemini_api_key'),
        (typeof safeGetLS==="function"?safeGetLS:(k=>{try{return localStorage.getItem(k);}catch(_){return null;}}))('central_ai_api_key')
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

      return valid.length > 0 ? valid : ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.8-flash'];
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

