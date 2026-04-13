// InsightLens Enterprise v3.0 — MemoryManager (NO ES6 modules)
// Amélioration #3 : Mémoire persistante locale par session
// Inspiré de : ChatGPT Project Memory, Hex Context Studio

class MemoryManager {
  constructor() {
    this.MEMORY_KEY = 'il_memory_v3';
    this.memory = this._load();
  }

  _load() {
    try {
      return JSON.parse(localStorage.getItem(this.MEMORY_KEY)) || this._defaultMemory();
    } catch (e) { return this._defaultMemory(); }
  }

  _defaultMemory() {
    return {
      definitions: {},    // terme → définition métier
      preferences: {},    // clé → valeur préférence utilisateur
      keyInsights: [],    // [{ text, source, date }]
      fileSchemas: {},    // fileName → { headers, numericCols, categoricalCols }
      userContext: ''     // description du contexte métier libre
    };
  }

  save() {
    try { localStorage.setItem(this.MEMORY_KEY, JSON.stringify(this.memory)); }
    catch (e) { console.warn('[MemoryManager] Sauvegarde échouée:', e); }
  }

  addDefinition(term, definition) {
    this.memory.definitions[term.toLowerCase()] = definition;
    this.save();
  }

  removeDefinition(term) {
    delete this.memory.definitions[term.toLowerCase()];
    this.save();
  }

  saveInsight(insight, source) {
    this.memory.keyInsights.unshift({
      text: insight, source: source || '', date: new Date().toISOString()
    });
    this.memory.keyInsights = this.memory.keyInsights.slice(0, 20);
    this.save();
  }

  setUserContext(ctx) {
    this.memory.userContext = ctx;
    this.save();
  }

  setPreference(key, value) {
    this.memory.preferences[key] = value;
    this.save();
  }

  cacheFileSchema(fileName, schema) {
    this.memory.fileSchemas[fileName] = schema;
    this.save();
  }

  // Construit la section mémoire à injecter dans le prompt Ollama
  buildMemoryContext() {
    var parts = [];
    if (this.memory.userContext) {
      parts.push('CONTEXTE MÉTIER : ' + this.memory.userContext);
    }
    if (Object.keys(this.memory.definitions).length > 0) {
      var defs = Object.entries(this.memory.definitions)
        .map(function(e) { return '  - "' + e[0] + '" = ' + e[1]; }).join('\n');
      parts.push('DÉFINITIONS MÉTIER CONNUES :\n' + defs);
    }
    if (this.memory.keyInsights.length > 0) {
      var insights = this.memory.keyInsights.slice(0, 5)
        .map(function(i) { return '  - ' + i.text; }).join('\n');
      parts.push('INSIGHTS IMPORTANTS MÉMORISÉS :\n' + insights);
    }
    return parts.join('\n\n');
  }

  // Extrait et mémorise automatiquement les définitions depuis une réponse Ollama
  extractDefinitions(ollamaResponse) {
    var self = this;
    var patterns = [
      /le\s+(\w{3,20})\s+(?:est|représente|correspond à)\s+([^.]{6,100})/gi,
      /(\w{3,20})\s+=\s+([^,\n]{6,80})/gi
    ];
    patterns.forEach(function(regex) {
      var match;
      while ((match = regex.exec(ollamaResponse)) !== null) {
        var term = match[1].trim();
        var def  = match[2].trim();
        // Éviter les faux positifs : termes courants non-métier
        var IGNORE = /^(le|la|les|un|une|des|et|ou|ce|qui|que|il|elle|nous|vous|ils)$/i;
        if (!IGNORE.test(term) && def.length > 8) {
          self.addDefinition(term, def);
        }
      }
    });
  }

  clearAll() {
    this.memory = this._defaultMemory();
    this.save();
  }

  getAll() {
    return JSON.parse(JSON.stringify(this.memory));
  }
}
