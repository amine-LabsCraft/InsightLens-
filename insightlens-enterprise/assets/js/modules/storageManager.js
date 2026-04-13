// InsightLens Enterprise v2.0 — StorageManager (NO ES6 modules)
// STORAGE_KEYS is a global var from constants.js

class StorageManager {
  constructor() {
    this.prefix = 'insightlens_';
    this._checkAvailability();
  }

  _checkAvailability() {
    try {
      localStorage.setItem('__il_test__', '1');
      localStorage.removeItem('__il_test__');
      this.available = true;
    } catch (e) {
      this.available = false;
      console.warn('[StorageManager] LocalStorage non disponible — mode session uniquement');
    }
  }

  save(key, value) {
    if (!this.available) return false;
    try {
      var serialized = JSON.stringify({ data: value, ts: Date.now() });
      localStorage.setItem(key, serialized);
      return true;
    } catch (e) {
      // Bug 7: QuotaExceededError handled
      if (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED') {
        console.warn('[StorageManager] LocalStorage plein, nettoyage...');
        try { localStorage.removeItem(STORAGE_KEYS.CONVERSATION); } catch(x) {}
        try { localStorage.setItem(key, JSON.stringify({ data: value, ts: Date.now() })); return true; } catch(x2) {}
      }
      console.error('[StorageManager] Erreur sauvegarde:', e);
      return false;
    }
  }

  load(key, defaultValue) {
    if (defaultValue === undefined) defaultValue = null;
    if (!this.available) return defaultValue;
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return defaultValue;
      var parsed = JSON.parse(raw);
      return (parsed.data !== undefined && parsed.data !== null) ? parsed.data : defaultValue;
    } catch (e) {
      return defaultValue;
    }
  }

  remove(key) {
    if (!this.available) return;
    try { localStorage.removeItem(key); } catch(e) {}
  }

  saveConversation(messages) {
    return this.save(STORAGE_KEYS.CONVERSATION, messages);
  }

  loadConversation() {
    return this.load(STORAGE_KEYS.CONVERSATION, []);
  }

  saveSettings(settings) {
    return this.save(STORAGE_KEYS.SETTINGS, settings);
  }

  loadSettings() {
    return this.load(STORAGE_KEYS.SETTINGS, {});
  }

  saveSession(sessionData) {
    return this.save(STORAGE_KEYS.SESSION, sessionData);
  }

  loadSession() {
    return this.load(STORAGE_KEYS.SESSION, null);
  }

  exportSession(filesData, conversation) {
    var session = {
      version: '2.0',
      exportedAt: new Date().toISOString(),
      files: filesData.map(function(f) {
        return {
          name: f.name,
          headers: f.headers,
          rowCount: f.rowCount,
          columnTypes: f.columnTypes,
          stats: f.stats
        };
      }),
      conversation: conversation
    };

    var blob = new Blob([JSON.stringify(session, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'insightlens-session-' + new Date().toISOString().split('T')[0] + '.insight';
    a.click();
    URL.revokeObjectURL(url);
  }

  async importSession(file) {
    try {
      const text = await file.text();
      const session = JSON.parse(text);
      // Valider la structure minimale
      if (!session.version) {
        throw new Error('Format de session invalide (version manquante)');
      }
      const messages = session.messages || session.conversation || [];
      this.saveConversation(messages);
      return { success: true, messages, files: session.files || [] };
    } catch (e) {
      return { success: false, error: e.message };
    }
  }

  clearAll() {
    var self = this;
    Object.values(STORAGE_KEYS).forEach(function(key) { self.remove(key); });
  }
}
