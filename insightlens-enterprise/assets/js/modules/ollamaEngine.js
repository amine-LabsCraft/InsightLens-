// InsightLens Enterprise v2.0 — OllamaEngine (NO ES6 modules)
// Bug fix: AbortSignal.timeout replaced by AbortController + setTimeout
// Bug fix: NDJSON buffer handles fragmented chunks
// OLLAMA_CONFIG and OLLAMA_STATUS are globals

class OllamaEngine {
  constructor(config) {
    if (!config) config = OLLAMA_CONFIG;
    this.config = Object.assign({}, OLLAMA_CONFIG, config);
    this.config.options = Object.assign({}, OLLAMA_CONFIG.options, config.options || {});
    this.config.endpoints = Object.assign({}, OLLAMA_CONFIG.endpoints, config.endpoints || {});
    this.status = OLLAMA_STATUS.DISCONNECTED;
    this.availableModels = [];
    this.currentModel = this.config.model;
    this.onStatusChange = null;
    this._pingTimer = null;
    this._abortController = null;
    this.isGenerating = false;
  }

  // Bug fix: No AbortSignal.timeout — use AbortController + setTimeout
  _fetchWithTimeout(url, options, timeoutMs) {
    var controller = new AbortController();
    var tid = setTimeout(function() { controller.abort(); }, timeoutMs || 5000);
    var fetchOptions = Object.assign({}, options, { signal: controller.signal });
    return fetch(url, fetchOptions).finally(function() { clearTimeout(tid); });
  }

  async checkHealth() {
    try {
      var res = await this._fetchWithTimeout(
        this.config.baseUrl + this.config.endpoints.health,
        {},
        3000
      );
      var ok = res.ok;
      this._setStatus(ok ? OLLAMA_STATUS.CONNECTED : OLLAMA_STATUS.ERROR);
      return ok;
    } catch (e) {
      this._setStatus(OLLAMA_STATUS.DISCONNECTED);
      return false;
    }
  }

  async listModels() {
    try {
      var res = await this._fetchWithTimeout(
        this.config.baseUrl + this.config.endpoints.models,
        {},
        5000
      );
      if (!res.ok) return [];
      var data = await res.json();
      this.availableModels = (data.models || []).map(function(m) { return m.name; });
      return this.availableModels;
    } catch (e) { return []; }
  }

  startPingLoop() {
    this.stopPingLoop();
    var self = this;
    var ping = async function() {
      var ok = await self.checkHealth();
      if (ok) await self.listModels();
    };
    ping();
    this._pingTimer = setInterval(ping, this.config.retryInterval);
  }

  stopPingLoop() {
    if (this._pingTimer) { clearInterval(this._pingTimer); this._pingTimer = null; }
  }

  _setStatus(status) {
    if (this.status !== status) {
      this.status = status;
      if (this.onStatusChange) this.onStatusChange(status, this.currentModel);
    }
  }

  async chatStream(messages, onToken, onComplete, onError) {
    if (!this.config.streamingEnabled) {
      return this._chatNoStream(messages, onComplete, onError);
    }
    this.isGenerating = true;
    this._abortController = new AbortController();
    var self = this;
    try {
      var response = await fetch(this.config.baseUrl + this.config.endpoints.chat, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: this.currentModel,
          messages: messages,
          stream: true,
          options: this.config.options
        }),
        signal: this._abortController.signal
      });

      if (!response.ok) {
        var errText = await response.text();
        throw new Error('Ollama error ' + response.status + ': ' + errText);
      }

      var reader = response.body.getReader();
      var decoder = new TextDecoder();
      var fullResponse = '';
      var buffer = '';

      while (true) {
        var result = await reader.read();
        if (result.done) break;
        // Bug fix: proper NDJSON buffer handling for fragmented chunks
        buffer += decoder.decode(result.value, { stream: true });
        var lines = buffer.split('\n');
        // Keep last possibly-incomplete line in buffer
        buffer = lines.pop();
        for (var i = 0; i < lines.length; i++) {
          var trimmed = lines[i].trim();
          if (!trimmed) continue;
          try {
            var json = JSON.parse(trimmed);
            if (json.message && json.message.content) {
              fullResponse += json.message.content;
              onToken(json.message.content, fullResponse);
            }
            if (json.done) {
              self.isGenerating = false;
              onComplete(fullResponse);
              return;
            }
          } catch (parseErr) {
            // Skip malformed JSON lines
          }
        }
      }

      // Flush remaining buffer
      if (buffer.trim()) {
        try {
          var lastJson = JSON.parse(buffer.trim());
          if (lastJson.message && lastJson.message.content) {
            fullResponse += lastJson.message.content;
          }
        } catch (e) {}
      }

      if (fullResponse) {
        self.isGenerating = false;
        onComplete(fullResponse);
      }
    } catch (err) {
      self.isGenerating = false;
      if (err.name === 'AbortError') {
        onComplete(err._accumulated || '');
        return;
      }
      self._setStatus(OLLAMA_STATUS.ERROR);
      onError(err);
    }
  }

  async _chatNoStream(messages, onComplete, onError) {
    try {
      var res = await fetch(this.config.baseUrl + this.config.endpoints.chat, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: this.currentModel,
          messages: messages,
          stream: false,
          options: this.config.options
        })
      });
      var data = await res.json();
      onComplete(data.message ? data.message.content : '');
    } catch (err) { onError(err); }
  }

  stopGeneration() {
    if (this._abortController) {
      this._abortController.abort();
      this._abortController = null;
    }
    this.isGenerating = false;
  }

  buildSystemPrompt(dataContext, fileName, memoryContext) {
    // Bug #1/#4 fix : restriction explicite sur le fichier ciblé
    var fileRule = fileName
      ? '\n0. Tu analyses UNIQUEMENT le fichier "' + fileName + '". Ignore complètement tout autre fichier.\n'
      : '';

    // Amélioration #3 : injecter la mémoire persistante si disponible
    var memorySection = memoryContext
      ? '\n--- MÉMOIRE DU PROJET ---\n' + memoryContext + '\n--- FIN MÉMOIRE ---\n'
      : '';

    return 'Tu es InsightLens, assistant analytique entreprise. Réponds TOUJOURS en français.\n'
      + fileRule
      + memorySection
      + '\nRÈGLES ABSOLUES:\n'
      + '1. Ne jamais écrire de code (Python, JS, SQL, etc.)\n'
      + '2. Pour chaque graphique demandé, écrire EXACTEMENT: [CHART:type:col_x:col_y:Titre]\n'
      + '   Types valides: bar, line, pie, scatter, histogram\n'
      + '3. Utiliser UNIQUEMENT les chiffres des STATISTIQUES RÉELLES ci-dessous, JAMAIS inventer\n'
      + '4. INTERDIT d\'utiliser des chiffres qui ne viennent pas des statistiques ci-dessous\n'
      + '5. Terminer CHAQUE réponse par une balise SUGGEST contenant 3 vraies questions de suivi:\n'
      + '   [SUGGEST:Première vraie question ?||Deuxième vraie question ?||Troisième vraie question ?]\n'
      + '\nEXEMPLES OBLIGATOIRES:\n'
      + '- "ventes par région" → [CHART:bar:region:revenue:Ventes par région]\n'
      + '- "évolution mensuelle" → [CHART:line:month:revenue:Évolution mensuelle]\n'
      + '- "répartition" → [CHART:pie:category:revenue:Répartition]\n'
      + '\nEXEMPLE SUGGEST (remplace par de vraies questions liées aux données):\n'
      + '[SUGGEST:Quelle région performe le mieux ce trimestre ?||Y a-t-il des anomalies dans les ventes ?||Quelle est la tendance sur les 6 derniers mois ?]\n'
      + '\nDONNÉES DISPONIBLES:\n'
      + dataContext
      + '\n\nFORMAT RÉPONSE:\n'
      + '1. Courte analyse textuelle (3-5 phrases max) avec chiffres réels issus des statistiques\n'
      + '2. Balise [CHART:...] si graphique pertinent\n'
      + '3. Balise [SUGGEST:question réelle 1||question réelle 2||question réelle 3]';
  }

  buildDataContext(filesData) {
    if (!filesData || filesData.length === 0) {
      return 'Aucun fichier chargé.';
    }
    // Bug #1/#4 fix : signaler explicitement le fichier unique analysé
    var header = filesData.length === 1
      ? '⚠ FICHIER CIBLÉ POUR CETTE ANALYSE : ' + filesData[0].name + '\n\n'
      : '';
    return header + filesData.map(file => {
      const numericCols = file.headers.filter(h => {
        const sample = file.rows.slice(0, 10).map(r => r[h]).filter(v => v !== null && v !== undefined && v !== '');
        return sample.length > 0 && sample.filter(v => !isNaN(parseFloat(v))).length / sample.length > 0.7;
      });
      const categoricalCols = file.headers.filter(h => !numericCols.includes(h));
      let statsText = `Fichier: ${file.name} | ${file.rowCount} lignes | Colonnes: ${file.headers.join(', ')}\n`;
      statsText += `Colonnes numériques: ${numericCols.join(', ')}\n`;
      statsText += `Colonnes catégorielles: ${categoricalCols.join(', ')}\n\n`;

      // Vraies statistiques descriptives
      if (numericCols.length > 0) {
        statsText += 'STATISTIQUES RÉELLES (utilise ces chiffres exactement):\n';
        numericCols.forEach(col => {
          const vals = file.rows.map(r => parseFloat(r[col])).filter(v => !isNaN(v));
          if (vals.length === 0) return;
          const sum = vals.reduce((a, b) => a + b, 0);
          const mean = sum / vals.length;
          const min = Math.min(...vals);
          const max = Math.max(...vals);
          statsText += `  ${col}: min=${min.toFixed(2)}, max=${max.toFixed(2)}, moyenne=${mean.toFixed(2)}, total=${sum.toFixed(2)}, n=${vals.length}\n`;
        });
      }

      // Aperçu des données réelles (10 premières lignes)
      const preview = file.rows.slice(0, 10)
        .map(r => file.headers.map(h => `${h}:${r[h]}`).join(' | '))
        .join('\n');
      statsText += `\nAperçu données réelles (10 premières lignes):\n${preview}`;

      // Bug #6 fix : plages de validation avec prohibition explicite
      if (numericCols.length > 0) {
        const maxVals = numericCols.map(col => {
          const vals = file.rows.map(r => parseFloat(r[col])).filter(v => !isNaN(v));
          const colMax = vals.length > 0 ? Math.max(...vals).toFixed(2) : 'N/A';
          const colMin = vals.length > 0 ? Math.min(...vals).toFixed(2) : 'N/A';
          return `${col}=[${colMin}…${colMax}]`;
        }).join(', ');
        statsText += `\n\nPLAGES RÉELLES: ${maxVals}`;
        statsText += '\n⛔ INTERDIT d\'utiliser des chiffres en dehors de ces plages.';
        statsText += '\n⛔ INTERDIT d\'inventer des totaux, moyennes ou pourcentages non calculés ci-dessus.';
      }

      return statsText;
    }).join('\n\n===\n\n');
  }

  truncateContext(context, maxTokens) {
    if (!maxTokens) maxTokens = 3000;
    var maxChars = maxTokens * 4;
    if (context.length <= maxChars) return context;
    return context.substring(0, maxChars) + '\n[... contexte tronqué ...]';
  }

  parseChartInstructions(response) {
    var charts = [];
    var seen = {};
    var VALID_TYPES = { bar:1, line:1, pie:1, scatter:1, histogram:1, heatmap:1, boxplot:1, waterfall:1 };

    function addChart(type, xCol, yCol, title) {
      type = (type || '').trim().toLowerCase();
      if (!VALID_TYPES[type]) return;
      xCol  = (xCol  || '').trim();
      yCol  = (yCol  || '').trim();
      title = (title || yCol + ' par ' + xCol).trim();
      if (!xCol || !yCol) return;
      var key = type + ':' + xCol.toLowerCase() + ':' + yCol.toLowerCase();
      if (!seen[key]) {
        seen[key] = true;
        charts.push({ type: type, xCol: xCol, yCol: yCol, title: title });
      }
    }

    var m;
    // Pattern 1 : [CHART:type:x:y:title]
    var r1 = /\[CHART\s*:\s*(\w+)\s*:\s*([^:\]]+)\s*:\s*([^:\]]+)\s*:\s*([^\]]+)\]/gi;
    while ((m = r1.exec(response)) !== null) addChart(m[1], m[2], m[3], m[4]);

    // Pattern 2 : [CHART:type:x:y]  (sans titre)
    var r2 = /\[CHART\s*:\s*(\w+)\s*:\s*([^:\]]+)\s*:\s*([^\]]+)\]/gi;
    while ((m = r2.exec(response)) !== null) addChart(m[1], m[2], m[3], '');

    // Pattern 3 : [Label : type:x:y] — syntaxe libre qu'Ollama génère souvent
    var r3 = /\[([^\[\]:]{1,60})\s*:\s*(bar|line|pie|scatter|histogram|heatmap|boxplot|waterfall)\s*:\s*([^:\]]+)\s*:\s*([^\]]+)\]/gi;
    while ((m = r3.exec(response)) !== null) addChart(m[2], m[3], m[4], m[1]);

    // Pattern 4 : [type:x:y:title] — sans mot-clé CHART
    var r4 = /\[(bar|line|pie|scatter|histogram|heatmap|boxplot|waterfall)\s*:\s*([^:\]]+)\s*:\s*([^:\]]+)\s*:\s*([^\]]+)\]/gi;
    while ((m = r4.exec(response)) !== null) addChart(m[1], m[2], m[3], m[4]);

    return charts;
  }

  parseMetricInstructions(response) {
    var matches = [];
    var regex = /\[METRIC:([^:\]]+):([^:\]]+):([^\]]+)\]/g;
    var match;
    while ((match = regex.exec(response)) !== null) {
      matches.push({
        label: match[1].trim(),
        value: match[2].trim(),
        delta: match[3].trim()
      });
    }
    return matches;
  }

  parseSuggestions(response) {
    // Filtre : rejeter les placeholders littéraux que llama3.2 peut émettre
    // ex: "Q1", "Q2", "Q3", "Question 1", "question réelle 1", "Première vraie question"
    var PLACEHOLDER = /^(Q\d+|question\s*(de\s*suivi\s*)?\d+|premi[eè]re?\s*(vraie\s*)?question|deuxi[eè]me?\s*(vraie\s*)?question|troisi[eè]me?\s*(vraie\s*)?question|vraie\s*question\s*\d+|question\s*r[eé]elle\s*\d+)$/i;
    var isUsable = function(s) {
      var t = s.trim();
      return t.length >= 12 && !PLACEHOLDER.test(t);
    };

    // Déduplication : compare les questions normalisées (sans casse, sans espaces doubles)
    var seen = {};
    var dedupe = function(arr) {
      return arr.filter(function(s) {
        var key = s.toLowerCase().replace(/\s+/g, ' ').trim();
        if (seen[key]) return false;
        seen[key] = true;
        return true;
      });
    };

    // Tentative 1 : balise [SUGGEST:...]
    var match = response.match(/\[SUGGEST\s*:\s*([^\]]+)\]/i);
    if (match) {
      var parts = dedupe(
        match[1].split('||').map(function(s) { return s.trim(); }).filter(isUsable)
      );
      if (parts.length > 0) return parts;
    }

    // Tentative 2 : liste numérotée "1. Question ?" en fin de réponse
    var numbered = [];
    var lines = response.split('\n');
    for (var i = 0; i < lines.length; i++) {
      var m = lines[i].match(/^[\s]*[1-3][\.\)]\s*(.{12,160}\?)\s*$/);
      if (m && isUsable(m[1])) {
        numbered.push(m[1].trim());
        if (numbered.length >= 3) break;
      }
    }
    if (numbered.length > 0) return dedupe(numbered);

    // Tentative 3 : lignes se terminant par "?" dans la dernière section
    var fromEnd = [];
    var lastLines = lines.slice(-15);
    for (var j = 0; j < lastLines.length; j++) {
      var l = lastLines[j].trim();
      if (l.endsWith('?') && isUsable(l)) {
        fromEnd.push(l);
        if (fromEnd.length >= 3) break;
      }
    }
    return dedupe(fromEnd);
  }

  cleanResponse(response) {
    return response
      .replace(/\[CHART:[^\]]+\]/g, '')
      .replace(/\[METRIC:[^\]]+\]/g, '')
      .replace(/\[SUGGEST:[^\]]+\]/g, '')
      .trim();
  }

  setModel(modelName) { this.currentModel = modelName; }
  setBaseUrl(url) { this.config.baseUrl = url.replace(/\/$/, ''); }
}
