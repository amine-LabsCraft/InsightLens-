// InsightLens Enterprise v2.0 — ChatEngine
// SOLUTION AUTO-CHART : détecte le type de graphique depuis la question
// SANS attendre qu'Ollama génère une balise [CHART:...]
// Flux : Analyse question → Graphique immédiat → Texte Ollama dessous

class ChatEngine {
  constructor(ollamaEngine, dataEngine, chartEngine, uiController, storageManager) {
    this.ollama   = ollamaEngine;
    this.data     = dataEngine;
    this.charts   = chartEngine;
    this.ui       = uiController;
    this.storage  = storageManager;
    this.conversationHistory = [];
    this._loadHistory();
  }

  _loadHistory() {
    this.conversationHistory = this.storage.loadConversation() || [];
  }

  // ═══════════════════════════════════════════════════════════════════
  //  ENTRÉE PRINCIPALE
  // ═══════════════════════════════════════════════════════════════════

  /**
   * Détecte si la question est une demande de dashboard/graphiques automatiques.
   * Ces mots-clés doivent déclencher generateSyntheticDashboard() au lieu d'Ollama.
   */
  _isDashboardRequest(question) {
    var q = question.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return /tableau de bord|dashboard|synthese|synthetique|vue d.ensemble|overview|graphiques pertinents|graphiques les plus|genere les graphiques|cree les graphiques|visualiser mes donnees|visualise mes donnees|montre tout|affiche tout|tous les graphiques|graphiques automatiques|auto graphiques|resume visuel/.test(q);
  }

  async processMessage(userText) {
    if (!userText || !userText.trim()) return;

    // 1. Afficher la question utilisateur
    this.ui.addUserMessage(userText);

    // ★ DASHBOARD — Intercepter avant Ollama si l'utilisateur demande un dashboard
    if (this._isDashboardRequest(userText)) {
      await this.generateSyntheticDashboard();
      return;
    }

    // 2. Vérifier Ollama
    if (this.ollama.status !== OLLAMA_STATUS.CONNECTED) {
      var ok = await this.ollama.checkHealth();
      if (!ok) {
        this.ui.addSystemMessage(
          'Ollama non disponible. Démarrez <code>ollama serve</code> et réessayez.', 'error'
        );
        return;
      }
    }

    var filesData = this.data.getAllFilesData();

    // 3. ★ AUTO-DETECTION : analyser la question AVANT d'appeler Ollama
    var autoChart = this._detectChartFromQuestion(userText, filesData);

    // 4. Créer le conteneur de message (streaming)
    var messageEl = this.ui.createStreamingMessage();
    var msgBubble = messageEl.querySelector('.message-bubble') || messageEl;
    var textEl    = messageEl.querySelector('.message-text');

    // 5. ★ GRAPHIQUE IMMÉDIAT si une intention a été détectée
    if (autoChart) {
      // Zone dédiée au graphique — insérée AVANT le texte Ollama
      var chartArea = document.createElement('div');
      chartArea.className = 'auto-chart-area';
      if (textEl && textEl.parentNode) {
        textEl.parentNode.insertBefore(chartArea, textEl);
      } else {
        msgBubble.insertBefore(chartArea, msgBubble.firstChild);
      }

      // Badge intent affiché dans le header du graphique
      var intentBadge = this._getIntentBadge(autoChart.intent);

      // Rendre le graphique tout de suite (Bug 1+2 fix: utilise createFromAutoChart
      // qui passe le fichier sélectionné + les colonnes exactes)
      var rendered = this.charts.createFromAutoChart(autoChart, chartArea);

      if (!rendered) {
        // Colonnes non trouvées → afficher un message explicatif
        chartArea.innerHTML =
          '<div class="auto-chart-fallback">' +
          '<i class="fas fa-chart-bar"></i> ' +
          'Colonnes <code>' + autoChart.xCol + '</code> / <code>' + autoChart.yCol +
          '</code> non trouvées dans les données. ' +
          'Ollama va analyser et proposer une alternative.' +
          '</div>';
      } else {
        // Badge intent sur le chart
        var chartHeader = chartArea.querySelector('.chart-header');
        if (chartHeader && intentBadge) {
          var badge = document.createElement('span');
          badge.className = 'chart-intent-badge';
          badge.textContent = intentBadge;
          chartHeader.appendChild(badge);
        }
      }

      // Indicateur "Analyse textuelle en cours..."
      var hint = document.createElement('div');
      hint.className = 'analysis-hint';
      hint.id = 'analysis-hint-' + Date.now();
      hint.innerHTML = '<span class="spinner"></span><span>Analyse textuelle en cours…</span>';
      if (textEl && textEl.parentNode) {
        textEl.parentNode.insertBefore(hint, textEl);
      } else {
        msgBubble.appendChild(hint);
      }
    }

    // 6. Contexte Ollama — filtré sur le SEUL fichier pertinent pour éviter
    //    qu'Ollama mélange les données RH avec les données ventes, etc.
    var contextFiles;
    if (autoChart && autoChart.file) {
      // Graphique auto-détecté → le fichier est déjà connu avec certitude
      contextFiles = [autoChart.file];
    } else if (filesData.length > 1) {
      // Pas de graphique mais plusieurs fichiers → sélectionner le plus pertinent
      var relevantFile = this._findRelevantFile(userText, filesData);
      contextFiles = relevantFile ? [relevantFile] : filesData;
    } else {
      contextFiles = filesData;
    }
    var rawContext   = this.ollama.buildDataContext(contextFiles);
    var dataContext  = this.ollama.truncateContext(rawContext);
    // Bug #1/#4 fix : transmettre le nom du fichier ciblé pour que Ollama
    // n'invente pas de données et ne mélange pas les fichiers chargés
    var targetFileName  = contextFiles.length === 1 ? contextFiles[0].name : null;
    // Amélioration #3 : injecter le contexte mémoire si disponible
    var memCtx = (this.memory && typeof this.memory.buildMemoryContext === 'function')
      ? this.memory.buildMemoryContext()
      : '';
    var systemPrompt = this.ollama.buildSystemPrompt(dataContext, targetFileName, memCtx || null);

    this.conversationHistory.push({ role: 'user', content: userText });
    var recentHistory = this.conversationHistory.slice(-10);
    var messages = [{ role: 'system', content: systemPrompt }].concat(recentHistory);

    var fullResponse = '';
    var self = this;

    // 7. Streamer la réponse Ollama (TEXTE uniquement sous le graphique)
    await this.ollama.chatStream(
      messages,
      function onToken(token, accumulated) {
        // Retirer le hint dès que les premiers tokens arrivent
        var h = document.getElementById(hint ? hint.id : '__none__');
        if (h) h.remove();

        var displayText = self._filterPartialTags(accumulated);
        if (textEl) textEl.innerHTML = self._renderMarkdown(displayText);
        fullResponse = accumulated;
        self._scrollToBottom();
      },
      function onComplete(complete) {
        // Retirer le hint si encore présent (réponse très rapide)
        var h = document.getElementById(hint ? hint.id : '__none__');
        if (h) h.remove();

        fullResponse = complete;
        self._finalizeResponse(complete, messageEl, textEl, autoChart);
        self.conversationHistory.push({ role: 'assistant', content: complete });
        self.storage.saveConversation(self.conversationHistory);
      },
      function onError(error) {
        var h = document.getElementById(hint ? hint.id : '__none__');
        if (h) h.remove();
        self.ui.showOllamaError(messageEl, error);
      }
    );
  }

  // ═══════════════════════════════════════════════════════════════════
  //  FINALISATION DE LA RÉPONSE OLLAMA
  // ═══════════════════════════════════════════════════════════════════

  _finalizeResponse(response, messageEl, textEl, autoChart) {
    var self     = this;
    var msgBubble = messageEl.querySelector('.message-bubble') || messageEl;

    // 1. Nettoyer et afficher le texte final
    var cleanText = this._cleanAndPrepareResponse(response);
    if (textEl) textEl.innerHTML = this._renderMarkdown(cleanText);

    // 2. Graphiques supplémentaires issus des balises [CHART:...]
    //    → on filtre ceux qui dupliquent l'autoChart déjà affiché
    var chartInstructions = this.ollama.parseChartInstructions(response);
    var filteredCharts = chartInstructions.filter(function(instr) {
      if (!autoChart) return true;
      // Comparer type + colonnes (case-insensitive)
      var sameType = instr.type.toLowerCase() === autoChart.type.toLowerCase();
      var resolvedX = self._findBestColumn(null, instr.xCol).toLowerCase();
      var resolvedY = self._findBestColumn(null, instr.yCol).toLowerCase();
      var sameX = resolvedX === autoChart.xCol.toLowerCase() ||
                  resolvedX.includes(autoChart.xCol.toLowerCase()) ||
                  autoChart.xCol.toLowerCase().includes(resolvedX);
      var sameY = resolvedY === autoChart.yCol.toLowerCase() ||
                  resolvedY.includes(autoChart.yCol.toLowerCase()) ||
                  autoChart.yCol.toLowerCase().includes(resolvedY);
      return !(sameType && sameX && sameY);
    });

    filteredCharts.forEach(function(instr) {
      var bestX = self._findBestColumn(null, instr.xCol);
      var bestY = self._findBestColumn(null, instr.yCol);
      self.charts.createFromOllamaInstruction(instr.type, bestX, bestY, instr.title, msgBubble, false);
    });

    // 3. Métriques [METRIC:...]
    var metrics = this.ollama.parseMetricInstructions(response);
    if (metrics.length > 0) this.ui.renderMetricsRow(metrics, messageEl);

    // 4. Suggestions [SUGGEST:...] ou fallback liste numérotée
    var suggestions = this.ollama.parseSuggestions(response);
    if (suggestions.length > 0) this.ui.renderSuggestions(suggestions, messageEl);

    // 5. Finaliser le message (retirer curseur clignotant)
    this.ui.finalizeStreamingMessage(messageEl);
    this._scrollToBottom();
  }

  // ═══════════════════════════════════════════════════════════════════
  //  ★ AUTO-DETECTION DU TYPE DE GRAPHIQUE DEPUIS LA QUESTION
  // ═══════════════════════════════════════════════════════════════════

  /**
   * Retourne la table d'intentions : intent → { type, keywords, title_prefix }
   * Ordre = priorité décroissante (le premier match le plus long gagne)
   */
  _intentMap() {
    return [
      {
        intent: 'time_series',
        type: 'line',
        horizontal: false,
        keywords: [
          'evolution', 'évolution', 'tendance', 'progression', 'croissance',
          'historique', 'au fil', 'sur la periode', 'sur la période',
          'par mois', 'mensuel', 'mensuelle', 'par semaine', 'hebdomadaire',
          'par annee', 'par année', 'annuel', 'annuelle', 'trimestriel',
          'par trimestre', 'par date', 'chronologique', 'timeline', 'trend',
          'au cours', 'durant', 'pendant', 'sur la durée', 'serie temporelle',
          'série temporelle', 'evolution temporelle', 'évolution temporelle'
        ],
        title_prefix: 'Évolution de'
      },
      {
        intent: 'proportion',
        type: 'pie',
        horizontal: false,
        keywords: [
          'repartition', 'répartition', 'proportion', 'pourcentage', 'part de',
          'distribution', 'poids', 'contribution', 'quota', 'structure',
          'quel pourcentage', 'quelle part', 'combien de pourcent',
          'secteur', 'camembert', 'pie', 'donut'
        ],
        title_prefix: 'Répartition de'
      },
      {
        intent: 'correlation',
        type: 'scatter',
        horizontal: false,
        keywords: [
          'correlation', 'corrélation', 'lien entre', 'relation entre',
          'impact de', 'influence de', 'lie a', 'lié à', 'depend de',
          'dépend de', 'en fonction de', 'comparaison de deux', 'scatter',
          'nuage de points', 'x vs y', 'versus'
        ],
        title_prefix: 'Corrélation'
      },
      {
        intent: 'ranking',
        type: 'bar',
        horizontal: true,
        keywords: [
          'top 10', 'top 5', 'top 3', 'top n', 'classement', 'ranking',
          'meilleur', 'meilleurs', 'meilleures', 'meilleures performances',
          'pire', 'pires', 'moins bon', 'moins bons', 'premier', 'premiers',
          'dernier', 'derniers', 'plus performant', 'moins performant',
          'classer', 'classifier', 'qui vend le plus', 'qui vend le moins',
          'quel produit', 'quel commercial', 'quel vendeur', 'classé par'
        ],
        title_prefix: 'Classement par'
      },
      {
        intent: 'distribution_cat',
        type: 'bar',
        horizontal: false,
        keywords: [
          'region', 'région', 'regions', 'régions', 'par region', 'par région',
          'ville', 'villes', 'par ville', 'categorie', 'catégorie', 'categories',
          'catégories', 'par categorie', 'par catégorie', 'commercial', 'commerciaux',
          'vendeur', 'vendeurs', 'pays', 'departement', 'département', 'secteur',
          'secteurs', 'produit', 'produits', 'groupe', 'groupes', 'equipe', 'équipe',
          'equipes', 'équipes', 'segment', 'segments', 'type', 'types',
          'compare', 'comparer', 'comparaison', 'par groupe', 'par type',
          'breakdown', 'repartition par', 'répartition par',
          'chiffre par', 'revenu par', 'vente par', 'ventes par',
          'revenue par', 'total par', 'montant par', 'volume par'
        ],
        title_prefix: 'par'
      }
    ];
  }

  /**
   * Analyse la question et retourne l'instruction de graphique auto-détecté.
   *
   * Ordre de priorité :
   *   1. Trouver le fichier le plus pertinent (Bug 1 fix)
   *   2. Chercher des colonnes EXPLICITEMENT nommées dans la question (Bug 2 fix)
   *   3. Si colonnes explicites → les utiliser directement
   *   4. Sinon → détecter l'intention par mots-clés et résoudre les colonnes
   *
   * @param {string} userText  - Question de l'utilisateur
   * @param {Array}  filesData - Fichiers chargés
   * @returns {Object|null}    - { type, xCol, yCol, title, horizontal, intent, file }
   */
  /**
   * Détecte le type d'agrégation dans la question.
   * "salaire moyen" → 'mean', "total salaires" → 'sum', défaut → 'sum'
   */
  _detectAggregation(question) {
    var q = question.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (/\bmoyen\b|\bmoyenne\b|\bmean\b|\baverage\b|\bponderee\b/.test(q)) return 'mean';
    if (/\bmax\b|\bmaximum\b|\bplus grand\b|\bplus eleve\b/.test(q))       return 'max';
    if (/\bmin\b|\bminimum\b|\bplus bas\b|\bplus petit\b/.test(q))         return 'min';
    if (/\bnombre\b|\bcount\b|\bcompter\b/.test(q))                        return 'count';
    return 'sum'; // défaut : total
  }

  /**
   * PRIORITÉ 1 : Détecter le type de graphique explicitement demandé par l'utilisateur.
   * Retourne le type CSS du chart ou null si aucun type explicite.
   */
  _detectChartType(question, file) {
    var q = question.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    // Types explicitement demandés — priorité maximale
    if (/\bpie\b|\bcamembert\b|\bcirculaire\b|\bdonut\b/.test(q)) return 'pie';
    if (/\bwaterfall\b|\bcascade\b|\bbridge\b/.test(q)) return 'waterfall';
    if (/\bscatter\b|\bcorrelation\b|\bnuage\b/.test(q)) return 'scatter';
    // BUG #8 fix : boite à moustaches / whisker → boxplot (avant histogram)
    if (/\bbox\b|\bboxplot\b|\bbox.?plot\b|\bboite\b|\bmoustache\b|\bwhisker\b|\bquartile\b|\binterquartile\b|\bdispersion stat/.test(q)) return 'boxplot';
    if (/\bhistogramme\b|\bhistogram\b|\bfrequence\b|\bdistribution\b/.test(q)) return 'histogram';
    // Correction #3 — line chart seulement si le fichier a des colonnes avec VRAIES dates
    if (/\bline\b|\bligne\b|\bevolution\b|\btendance\b|\btrend\b|\btemporel\b|\bau fil\b|\bpar mois\b|\bpar an\b|\bchrono\b/.test(q)) {
      if (file && file.headers && file.rows) {
        // Chercher une colonne dont les valeurs sont réellement parsables en dates
        var hasRealDateCol = file.headers.some(function(h) {
          var nameIsDate = /date|mois|an|year|month|time|periode|semaine|trimestre/i.test(h);
          if (nameIsDate) return true;
          // Vérifier les valeurs : au moins 60% doivent être de vraies dates
          var sample = file.rows.slice(0, 5)
            .map(function(r) { return r[h]; })
            .filter(function(v) { return v && v !== ''; });
          if (sample.length === 0) return false;
          var dateCount = sample.filter(function(v) {
            return !isNaN(Date.parse(String(v)));
          }).length;
          return dateCount >= Math.ceil(sample.length * 0.6);
        });
        // Pas de colonne temporelle réelle → bar (jamais line sur des noms)
        return hasRealDateCol ? 'line' : 'bar';
      }
      return 'line';
    }
    if (/\bbar\b|\bbarre\b/.test(q)) return 'bar';
    return null;
  }

  /**
   * Vérifie si une colonne xCol contient de vraies dates (valide pour un line chart).
   * Utilisé par _resolveColumnsForIntent pour éviter line sur noms.
   */
  _isTemporalColumn(xCol, file) {
    if (!xCol || !file || !file.rows) return false;
    if (/date|mois|an|year|month|time|periode|semaine|trimestre/i.test(xCol)) return true;
    var sample = file.rows.slice(0, 5)
      .map(function(r) { return r[xCol]; })
      .filter(function(v) { return v && v !== ''; });
    if (sample.length === 0) return false;
    var dateCount = sample.filter(function(v) {
      return !isNaN(Date.parse(String(v)));
    }).length;
    return dateCount >= Math.ceil(sample.length * 0.6);
  }

  _detectChartFromQuestion(userText, filesData) {
    if (!filesData || filesData.length === 0) return null;

    // ── Bug 1 fix : sélectionner le fichier le plus pertinent ──
    var file = this._findRelevantFile(userText, filesData);
    if (!file) return null;

    var q = userText.toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

    // ── PRIORITÉ 0 : Type explicitement demandé (pie, scatter, line…) ──
    var explicitType  = this._detectChartType(userText, file);
    var aggregation   = this._detectAggregation(userText);

    // ── Bug 2 fix : détecter les colonnes explicitement nommées ──
    var explicitCols = this._extractExplicitColumns(userText, file);

    // ── Détecter l'intention par mots-clés ──
    var bestIntent = null;
    var bestScore  = 0;
    var intents    = this._intentMap();
    for (var i = 0; i < intents.length; i++) {
      var intentDef = intents[i];
      var score = 0;
      for (var j = 0; j < intentDef.keywords.length; j++) {
        var kw = intentDef.keywords[j]
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        if (q.indexOf(kw) !== -1) score += kw.length;
      }
      if (score > bestScore) { bestScore = score; bestIntent = intentDef; }
    }

    // Mapper explicitType vers un intent cohérent
    var typeToIntent = { 'pie': 'proportion', 'line': 'time_series', 'scatter': 'correlation', 'bar': 'distribution_cat', 'histogram': 'distribution_cat' };
    if (explicitType) {
      // Forcer l'intent correspondant au type explicite demandé
      var forcedIntentName = typeToIntent[explicitType] || 'distribution_cat';
      var forcedIntent = intents.find(function(d) { return d.intent === forcedIntentName; })
                      || { intent: forcedIntentName, type: explicitType, horizontal: false };
      bestIntent = forcedIntent;
      bestScore = 99; // Garantit que l'intent forcé gagne
    }

    // ── Cas 1 : colonnes explicites dans la question ──
    if (explicitCols) {
      var chartType  = explicitType || (bestIntent ? bestIntent.type : 'bar');
      var horizontal = bestIntent ? (bestIntent.horizontal || false) : false;
      var intent     = bestIntent ? bestIntent.intent : 'distribution_cat';

      // Si les deux colonnes sont numériques et qu'aucun type explicite → scatter
      if (!explicitType && !bestIntent &&
          file.columnTypes[explicitCols.xCol] === 'number' &&
          file.columnTypes[explicitCols.yCol] === 'number') {
        chartType = 'scatter';
        intent    = 'correlation';
      }

      return {
        type:        chartType,
        xCol:        explicitCols.xCol,
        yCol:        explicitCols.yCol,
        title:       explicitCols.yCol + ' par ' + explicitCols.xCol,
        horizontal:  horizontal,
        intent:      intent,
        file:        file,
        explicit:    true,
        aggregation: aggregation
      };
    }

    // ── Cas 2 : pas de colonnes explicites → intent-based ──
    if (!bestScore || !bestIntent) return null;

    var result = this._resolveColumnsForIntent(bestIntent, file, userText);
    if (result) {
      result.file        = file;
      result.aggregation = aggregation;
      if (explicitType) result.type = explicitType;
    }
    return result;
  }

  // ───────────────────────────────────────────────────────────────────
  //  Bug 1 — Sélection du fichier le plus pertinent
  // ───────────────────────────────────────────────────────────────────

  /**
   * Choisit, parmi tous les fichiers chargés, celui dont les colonnes
   * correspondent le mieux aux mots de la question.
   * → résout le problème de "toujours prendre filesData[0]"
   */
  _findRelevantFile(userText, filesData) {
    if (!filesData || filesData.length === 0) return null;
    if (filesData.length === 1) return filesData[0]; // optimisation

    var bestFile  = null;
    var bestScore = -1;

    for (var i = 0; i < filesData.length; i++) {
      var file  = filesData[i];
      var score = 0;

      // Bonus si le nom du fichier (sans extension) apparaît dans la question
      var fileBaseName = file.name
        .replace(/\.[^.]+$/, '')          // retirer l'extension
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[_\-]/g, ' ');
      if (this._colFoundInQuestion(fileBaseName, userText)) score += 30;

      // Score par colonne : plus le nom est long et présent dans la question, mieux c'est
      for (var j = 0; j < file.headers.length; j++) {
        if (this._colFoundInQuestion(file.headers[j], userText)) {
          // Bonus proportionnel à la longueur (colonnes longues = plus spécifiques)
          score += file.headers[j].length * 2;
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestFile  = file;
      }
    }

    return bestFile || filesData[0];
  }

  // ───────────────────────────────────────────────────────────────────
  //  Bug 2 — Extraction des colonnes explicitement mentionnées
  // ───────────────────────────────────────────────────────────────────

  /**
   * Cherche dans la question des noms de colonnes appartenant au fichier donné.
   * Si au moins 2 colonnes sont trouvées (dont 1 numérique pour Y),
   * retourne { xCol, yCol } en utilisant le pattern "Y par X" si présent.
   *
   * Exemple : "salaire par employe_id"
   *   → xCol = "employe_id"  (après "par")
   *   → yCol = "salaire"     (avant  "par", colonne numérique)
   */
  _extractExplicitColumns(userText, file) {
    var self     = this;
    var mentioned = [];

    // Trouver toutes les colonnes du fichier mentionnées dans la question
    for (var i = 0; i < file.headers.length; i++) {
      var col = file.headers[i];
      if (self._colFoundInQuestion(col, userText)) {
        if (mentioned.indexOf(col) === -1) mentioned.push(col);
      }
    }

    if (mentioned.length < 2) return null; // besoin d'au moins X et Y

    // Il faut au moins une colonne numérique pour l'axe Y
    var numericMentioned = mentioned.filter(function(h) {
      return file.columnTypes[h] === 'number';
    });
    if (numericMentioned.length === 0) return null;

    // ── Détecter le pattern "Y par X" / "Y by X" / "Y selon X" ──
    var parPatterns = [' par ', ' by ', ' selon ', ' pour chaque ', ' en fonction de '];
    for (var p = 0; p < parPatterns.length; p++) {
      var pat    = parPatterns[p];
      var qLow   = userText.toLowerCase();
      var patIdx = qLow.indexOf(pat);
      if (patIdx === -1) continue;

      var beforePat = userText.substring(0, patIdx);
      var afterPat  = userText.substring(patIdx + pat.length);

      var xColFound = null;
      var yColFound = null;

      for (var m = 0; m < mentioned.length; m++) {
        var col = mentioned[m];
        if (self._colFoundInQuestion(col, afterPat)  && !xColFound) xColFound = col;
        if (self._colFoundInQuestion(col, beforePat) && !yColFound) yColFound = col;
      }

      if (xColFound && yColFound && xColFound !== yColFound) {
        return { xCol: xColFound, yCol: yColFound };
      }
    }

    // ── Pas de "par" → heuristique : numérique = Y, autre = X ──
    var catMentioned = mentioned.filter(function(h) {
      return file.columnTypes[h] !== 'number';
    });
    var yCol = numericMentioned[0];
    var xCol = catMentioned.length > 0
      ? catMentioned[0]
      : (numericMentioned.length > 1 ? numericMentioned[1] : null);

    if (!xCol || xCol === yCol) return null;
    return { xCol: xCol, yCol: yCol };
  }

  // ───────────────────────────────────────────────────────────────────
  //  Normalisation pour la comparaison de noms de colonnes
  // ───────────────────────────────────────────────────────────────────

  /** Forme canonique d'une chaîne : minuscules, sans accents, _ et - → espace */
  _normalize(str) {
    return (str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[_\-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Retourne true si le nom de colonne est trouvé dans la question,
   * en essayant 4 combinaisons de normalisation pour couvrir :
   *   - "employe_id" dans la question, colonne "employe_id"
   *   - "employe id" dans la question, colonne "employe_id"
   *   - "salaire"    dans la question, colonne "Salaire"
   */
  _colFoundInQuestion(colName, question) {
    var colNorm = this._normalize(colName);          // "employe id"
    var colRaw  = colName.toLowerCase()              // "employe_id"
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

    var qNorm   = this._normalize(question);         // question normalisée
    var qRaw    = question.toLowerCase()             // question brute (minusc. + accents)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

    // Vérification de présence dans les 4 combinaisons
    return qNorm.indexOf(colNorm) !== -1 ||
           qRaw.indexOf(colRaw)   !== -1 ||
           qNorm.indexOf(colRaw)  !== -1 ||
           qRaw.indexOf(colNorm)  !== -1;
  }

  /**
   * BUG #A — Correction DÉFINITIVE : Trouve la colonne de groupement (dimension)
   * la plus pertinente par rapport à la question.
   *
   * PRIORITÉ 1 : Colonne nommée mot pour mot dans la question (catégorielle)
   * PRIORITÉ 2 : Correspondance partielle via keywords sémantiques étendus
   * PRIORITÉ 3 : Meilleure colonne catégorielle par uniqueRatio bas (dept > nom)
   *
   * Le critère uniqueRatio < 0.8 permet de préférer "Département" (4 valeurs/8 lignes = 0.5)
   * à "Nom" (8 valeurs/8 lignes = 1.0) sans que l'utilisateur ait à le préciser.
   */
  _findGroupColumn(question, file) {
    var q = question.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    var headers = file.headers;
    var rows = file.rows;

    // ── Priorité 1 : mention explicite mot pour mot dans la question ──────────
    for (var i = 0; i < headers.length; i++) {
      var h = headers[i];
      // Normaliser le nom de colonne : supprimer parenthèses, accents, casse
      var hNorm = h.toLowerCase()
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[()]/g, '').trim();
      if (q.indexOf(hNorm) !== -1) {
        // Vérifier que c'est bien une colonne catégorielle (pas numérique)
        var sample = rows.slice(0, 5).filter(function(r) {
          return r[h] !== '' && r[h] !== null && r[h] !== undefined;
        });
        var numericCol = sample.length > 0 && sample.every(function(r) {
          return !isNaN(parseFloat(String(r[h]).replace(/[\s,]/g, '')));
        });
        if (!numericCol) return h;
      }
    }

    // ── Priorité 2 : correspondance partielle via keywords sémantiques ────────
    var keywords = {
      'depart':    ['departement', 'dept', 'service', 'division', 'equipe'],
      'region':    ['region', 'zone', 'territoire', 'localite'],
      'categor':   ['categorie', 'type', 'classe', 'famille', 'groupe'],
      'produit':   ['produit', 'article', 'item', 'reference', 'ref'],
      'nom':       ['nom', 'name', 'employe', 'client', 'fournisseur'],
      'prenom':    ['prenom', 'firstname', 'givenname'],
      'poste':     ['poste', 'titre', 'fonction', 'role', 'grade'],
      'ville':     ['ville', 'city', 'commune', 'localisation'],
      'statut':    ['statut', 'status', 'etat', 'phase'],
      'commercial':['commercial', 'vendeur', 'agent', 'representant'],
      'pays':      ['pays', 'country', 'nation'],
      'segment':   ['segment', 'tier', 'niveau'],
      'methode':   ['methode', 'mode', 'canal', 'moyen'],
      'marque':    ['marque', 'brand', 'fabricant']
    };
    for (var kw in keywords) {
      if (q.indexOf(kw) !== -1) {
        var aliases = keywords[kw];
        for (var a = 0; a < aliases.length; a++) {
          var alias = aliases[a];
          var matchH = headers.find(function(hh) {
            var hhNorm = hh.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
            return hhNorm.indexOf(alias) !== -1;
          });
          if (matchH) return matchH;
        }
      }
    }

    // ── Priorité 3 : meilleure colonne catégorielle par uniqueRatio bas ───────
    // uniqueRatio = nb valeurs uniques / nb lignes
    // Faible ratio = bonne dimension de groupement (département, catégorie…)
    // Ratio élevé → c'est plutôt un identifiant ou un nom propre → moins bon groupeur
    var catCols = headers.filter(function(hh) {
      var vals = rows.slice(0, 10).map(function(r) { return r[hh]; })
        .filter(function(v) { return v !== '' && v !== null && v !== undefined; });
      if (vals.length === 0) return false;
      var isNum = vals.every(function(v) {
        return !isNaN(parseFloat(String(v).replace(/[\s,]/g, '')));
      });
      return !isNum;
    });

    if (catCols.length === 0) return headers[0];

    // Calculer uniqueRatio pour chaque colonne catégorielle et trier par ratio croissant
    var sampleSize = Math.min(rows.length, 20);
    var scored = catCols.map(function(hh) {
      var vals = rows.slice(0, sampleSize).map(function(r) { return String(r[hh] || ''); });
      var uniqueCount = new Set(vals).size;
      var ratio = vals.length > 0 ? uniqueCount / vals.length : 1;
      return { col: hh, ratio: ratio };
    });
    scored.sort(function(a, b) { return a.ratio - b.ratio; });

    // Préférer les colonnes "département/catégorie/zone" sur "nom/prénom"
    var preferred = scored.find(function(s) {
      return /depart|dept|service|categor|type|region|zone|statut|grade|poste/i
        .test(s.col.normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
    });

    return (preferred || scored[0]).col;
  }

  /**
   * Sélectionne les meilleures colonnes X et Y selon l'intention et la question
   */
  _resolveColumnsForIntent(intentDef, file, originalQuestion) {
    var numericCols = file.headers.filter(function(h) {
      return file.columnTypes[h] === 'number';
    });
    var categoricalCols = file.headers.filter(function(h) {
      return file.columnTypes[h] === 'string';
    });
    var dateCols = file.headers.filter(function(h) {
      return file.columnTypes[h] === 'date' ||
        /date|mois|month|year|ann[ée]e?|semaine|week|time|p[ée]riode?|quarter|trimestre/i.test(h);
    });

    if (numericCols.length === 0) return null;

    // Colonne numérique la plus pertinente par rapport à la question
    var bestNumeric = this._findMostRelevantColumn(originalQuestion, numericCols)
                   || numericCols[0];

    switch (intentDef.intent) {

      // ── Série temporelle → line chart (Correction #3 : seulement si xCol est vraiment temporelle) ──
      case 'time_series': {
        var dateCol = this._findMostRelevantColumn(originalQuestion, dateCols)
                   || dateCols[0]
                   || categoricalCols.find(function(c) {
                        return /date|mois|month|year|ann[ée]e?|semaine|week|time|p[ée]riode?|q[0-9]|trim/i.test(c);
                      });
        // Si aucune colonne vraiment temporelle trouvée → bar chart (pas line sur noms)
        if (!dateCol || !this._isTemporalColumn(dateCol, file)) {
          var bestCatFallback = this._findGroupColumn(originalQuestion, file) || categoricalCols[0];
          if (!bestCatFallback) return null;
          return {
            type: 'bar',
            xCol: bestCatFallback,
            yCol: bestNumeric,
            title: bestNumeric + ' par ' + bestCatFallback,
            horizontal: false,
            intent: 'distribution_cat'
          };
        }
        return {
          type: 'line',
          xCol: dateCol,
          yCol: bestNumeric,
          title: 'Évolution de ' + bestNumeric + ' par ' + dateCol,
          horizontal: false,
          intent: intentDef.intent
        };
      }

      // ── Proportions → pie chart ──
      case 'proportion': {
        var catCol = this._findGroupColumn(originalQuestion, file)
                  || this._findMostRelevantColumn(originalQuestion, categoricalCols)
                  || categoricalCols[0];
        if (!catCol) return null;
        return {
          type: 'pie',
          xCol: catCol,
          yCol: bestNumeric,
          title: 'Répartition de ' + bestNumeric + ' par ' + catCol,
          horizontal: false,
          intent: intentDef.intent
        };
      }

      // ── Corrélation → scatter plot ──
      case 'correlation': {
        if (numericCols.length < 2) {
          // Pas assez de colonnes numériques → fallback bar
          var catFallback = categoricalCols[0];
          if (!catFallback) return null;
          return {
            type: 'bar',
            xCol: catFallback,
            yCol: bestNumeric,
            title: bestNumeric + ' par ' + catFallback,
            horizontal: false,
            intent: 'distribution_cat'
          };
        }
        // Trouver deux colonnes numériques différentes
        var xNum = this._findMostRelevantColumn(originalQuestion, numericCols) || numericCols[0];
        var yNum = numericCols.find(function(c) { return c !== xNum; }) || numericCols[1];
        return {
          type: 'scatter',
          xCol: xNum,
          yCol: yNum,
          title: 'Corrélation ' + xNum + ' / ' + yNum,
          horizontal: false,
          intent: intentDef.intent
        };
      }

      // ── Classement → bar horizontal ──
      case 'ranking': {
        var rankCat = this._findGroupColumn(originalQuestion, file)
                   || this._findMostRelevantColumn(originalQuestion, categoricalCols)
                   || categoricalCols[0];
        if (!rankCat) return null;
        return {
          type: 'bar',
          xCol: rankCat,
          yCol: bestNumeric,
          title: 'Top ' + rankCat + ' par ' + bestNumeric,
          horizontal: true,
          intent: intentDef.intent
        };
      }

      // ── Distribution catégorielle → bar vertical ──
      case 'distribution_cat':
      default: {
        var distCat = this._findGroupColumn(originalQuestion, file)
                   || this._findMostRelevantColumn(originalQuestion, categoricalCols)
                   || categoricalCols[0];
        if (!distCat) return null;
        return {
          type: 'bar',
          xCol: distCat,
          yCol: bestNumeric,
          title: bestNumeric + ' par ' + distCat,
          horizontal: false,
          intent: intentDef.intent
        };
      }
    }
  }

  /**
   * Mapping mot-clé question → alias de colonnes connus.
   * Permet de résoudre "revenue" → colonne "revenue" même si d'autres colonnes
   * numériques (ex: "quantite") auraient pu être choisies par défaut.
   */
  _getColMap() {
    return {
      'revenue':      ['revenue', 'ca', 'chiffre'],
      'chiffre':      ['revenue', 'ca', 'chiffre'],
      'profit':       ['profit', 'benefice', 'marge'],
      'benefice':     ['profit', 'benefice', 'marge'],
      'cout':         ['cout', 'cost'],
      'quantite':     ['quantite', 'qte', 'quantity'],
      'qte':          ['quantite', 'qte', 'quantity'],
      'prix':         ['prix', 'price', 'tarif', 'unitaire'],
      'salaire':      ['salaire', 'salary', 'remuneration'],
      'salary':       ['salaire', 'salary', 'remuneration'],
      'performance':  ['score performance', 'score_performance', 'performance', 'score'],
      'score':        ['score performance', 'score_performance', 'performance', 'score'],
      'formation':    ['heures formation', 'heures_formation', 'formation'],
      'heures':       ['heures formation', 'heures_formation'],
      'satisfaction': ['satisfaction', 'note'],
      'anciennete':   ['annees anciennete', 'annees_anciennete', 'anciennete'],
      'anciennété':   ['annees anciennete', 'annees_anciennete', 'anciennete']
    };
  }

  /**
   * Parmi une liste de colonnes, retourne celle dont le nom est
   * le plus proche des mots de la question.
   * Priorité 1 : colMap (keyword → alias) pour les colonnes nommées explicitement
   * Priorité 2 : _colFoundInQuestion (4 combinaisons)
   * Priorité 3 : match partiel mot par mot
   */
  _findMostRelevantColumn(question, columns) {
    if (!columns || columns.length === 0) return null;

    var self   = this;
    var qNorm  = this._normalize(question);
    var colMap = this._getColMap();

    // ── Priorité 1 : colMap ──────────────────────────────────────────
    // Chercher si un mot-clé du mapping est présent dans la question
    for (var keyword in colMap) {
      if (qNorm.indexOf(keyword) !== -1) {
        var aliases = colMap[keyword];
        for (var a = 0; a < aliases.length; a++) {
          var alias = self._normalize(aliases[a]);
          var hit = null;
          for (var ci = 0; ci < columns.length; ci++) {
            var cNorm = self._normalize(columns[ci]);
            if (cNorm === alias || cNorm.indexOf(alias) !== -1 || alias.indexOf(cNorm) !== -1) {
              hit = columns[ci];
              break;
            }
          }
          if (hit) return hit;
        }
      }
    }

    // ── Priorité 2 : _colFoundInQuestion (4 combinaisons) ────────────
    var best      = null;
    var bestScore = 0;

    for (var i = 0; i < columns.length; i++) {
      var col   = columns[i];
      var score = 0;

      if (self._colFoundInQuestion(col, question)) {
        score = self._normalize(col).length * 3;
      } else {
        // ── Priorité 3 : match partiel mot par mot ──
        var colNorm = self._normalize(col);
        var parts   = colNorm.split(/\s+/);
        for (var j = 0; j < parts.length; j++) {
          var part = parts[j];
          if (part.length > 2 && qNorm.indexOf(part) !== -1) {
            score += part.length;
          }
        }
      }

      if (score > bestScore) {
        bestScore = score;
        best      = col;
      }
    }

    return best;
  }

  /**
   * Retourne un libellé court pour le badge d'intention
   */
  _getIntentBadge(intent) {
    var badges = {
      'time_series':       '📈 Série temporelle',
      'proportion':        '🥧 Répartition',
      'correlation':       '🔗 Corrélation',
      'ranking':           '🏆 Classement',
      'distribution_cat':  '📊 Distribution'
    };
    return badges[intent] || null;
  }

  // ═══════════════════════════════════════════════════════════════════
  //  HELPERS — colonnes, nettoyage, markdown
  // ═══════════════════════════════════════════════════════════════════

  _findBestColumn(fileName, colName) {
    var file = (this.data.fileManager && fileName)
      ? this.data.fileManager.getFile(fileName)
      : null;
    if (!file) {
      var allFiles = this.data.getAllFilesData();
      if (allFiles.length === 0) return colName;
      file = allFiles[0];
    }
    var headers = file.headers;
    var exact   = headers.find(function(h) { return h === colName; });
    if (exact) return exact;
    var ci = headers.find(function(h) {
      return h.toLowerCase() === colName.toLowerCase();
    });
    if (ci) return ci;
    var partial = headers.find(function(h) {
      return h.toLowerCase().includes(colName.toLowerCase()) ||
             colName.toLowerCase().includes(h.toLowerCase());
    });
    return partial || colName;
  }

  _filterPartialTags(text) {
    return text
      .replace(/\[CHART[^\]]*$/g, '')
      .replace(/\[METRIC[^\]]*$/g, '')
      .replace(/\[SUGGEST[^\]]*$/g, '')
      // Syntaxes libres Ollama partielles (en cours de streaming)
      .replace(/\[[^\]]{0,80}:\s*(bar|line|pie|scatter|histogram|heatmap|boxplot|waterfall)[^\]]*$/gi, '')
      // Balises contenant mots-clés graphique/statistique partielles
      .replace(/\[[^\]]*(?:statistique|graphique|diagramme|chart|histogramme|analyse|courbe|barre)[^\]]*$/gi, '');
  }

  _cleanAndPrepareResponse(response) {
    return response
      .replace(/```[\w\s]*\n[\s\S]*?```/g, '')   // blocs ``` ... ```
      .replace(/``[\w]*[\s\S]*?``/g, '')           // doubles backticks
      // Supprimer TOUTES les variantes de balises graphiques / métriques / suggestions
      .replace(/\[CHART\s*:[^\]]+\]/gi, '')
      .replace(/\[METRIC\s*:[^\]]+\]/gi, '')
      .replace(/\[SUGGEST\s*:[^\]]+\]/gi, '')
      // Correction #2A — Syntaxe libre Ollama : [Titre : type:col:col] ou [type:col:col:titre]
      .replace(/\[[^\[\]]{1,80}:\s*(bar|line|pie|scatter|histogram|heatmap|boxplot|waterfall)\s*:[^\]]+\]/gi, '')
      .replace(/\[(bar|line|pie|scatter|histogram|heatmap|boxplot|waterfall)\s*:[^\]]+\]/gi, '')
      // Correction #2A — Balises contenant des mots-clés de graphique/statistique en format libre
      // ex: [Statistiques de Salaire par Département : employes.xlsx]
      // ex: [Évolution des ventes : graphique en courbe]
      .replace(/\[[^\]]*(?:statistique|graphique|diagramme|chart|histogramme|analyse|rapport|courbe|barre|camembert|nuage)[^\]]*\]/gi, '')
      // Supprimer tout bracket restant qui contient un ":" (pattern balise non reconnue)
      .replace(/\[[^\]]{5,120}:[^\]]{2,80}\]/g, '')
      // Bug fix : supprimer les **** (markdown bold non fermé)
      .replace(/\*{4,}/g, '')
      .replace(/^\s*[\r\n]/gm, '\n')
      .trim();
  }

  _renderMarkdown(text) {
    if (!text) return '';

    // 1. Échapper le HTML (anti-XSS)
    var s = text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    // 2. Supprimer les blocs de code Python/JS
    s = s.replace(/```[\w\s]*\n[\s\S]*?```/g, '');
    s = s.replace(/``[\w]*[\s\S]*?``/g, '');

    // 3. Tableaux Markdown |col|col| → <table>
    s = this._parseMarkdownTables(s);

    // 4. Markdown standard
    return s
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, '<em>$1</em>')
      .replace(/`([^`]+)`/g, '<code class="inline-code">$1</code>')
      .replace(/^#### (.+)$/gm, '<h4>$1</h4>')
      .replace(/^### (.+)$/gm,  '<h4>$1</h4>')
      .replace(/^## (.+)$/gm,   '<h3>$1</h3>')
      .replace(/^# (.+)$/gm,    '<h3>$1</h3>')
      .replace(/^[•\-\*] (.+)$/gm, '<li>$1</li>')
      .replace(/(<li>[\s\S]*?<\/li>\n?)+/g, function(m) { return '<ul>' + m + '</ul>'; })
      .replace(/<\/ul>\s*<ul>/g, '')
      .replace(/\n\n+/g, '</p><p>')
      .replace(/\n/g, '<br>');
  }

  _parseMarkdownTables(text) {
    var lines  = text.split('\n');
    var result = [];
    var inTable    = false;
    var headerDone = false;

    for (var i = 0; i < lines.length; i++) {
      var line    = lines[i];
      var trimmed = line.trim();

      // Ligne séparatrice |---|---| → skip
      if (/^\|[\s\-\|:]+\|$/.test(trimmed) || /^[\-\s\|:]+$/.test(trimmed)) {
        if (inTable) continue;
        continue;
      }

      if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
        if (!inTable) {
          result.push('<div class="data-table-wrapper"><table class="data-table"><thead>');
          inTable    = true;
          headerDone = false;
        }
        var cells = trimmed.slice(1, -1).split('|').map(function(c) { return c.trim(); });
        if (!headerDone) {
          result.push('<tr>' + cells.map(function(c) { return '<th>' + c + '</th>'; }).join('') + '</tr></thead><tbody>');
          headerDone = true;
          // Skip la ligne suivante si c'est le séparateur
          if (i + 1 < lines.length && /^\|[\s\-\|:]+\|$/.test(lines[i + 1].trim())) i++;
        } else {
          result.push('<tr>' + cells.map(function(c) { return '<td>' + c + '</td>'; }).join('') + '</tr>');
        }
      } else {
        if (inTable) {
          result.push('</tbody></table></div>');
          inTable    = false;
          headerDone = false;
        }
        result.push(line);
      }
    }
    if (inTable) result.push('</tbody></table></div>');
    return result.join('\n');
  }

  _scrollToBottom() {
    var container = this.ui.elements.chatContainer
                 || document.getElementById('chat-area')
                 || document.getElementById('chat-container');
    if (container) container.scrollTop = container.scrollHeight;
  }

  // ═══════════════════════════════════════════════════════════════════
  //  PARSERS (délégation vers ollamaEngine mais aussi locaux)
  // ═══════════════════════════════════════════════════════════════════

  parseChartInstructions(response) {
    return this.ollama.parseChartInstructions(response);
  }

  parseSuggestions(response) {
    return this.ollama.parseSuggestions(response);
  }

  // ═══════════════════════════════════════════════════════════════════
  //  API PUBLIQUE
  // ═══════════════════════════════════════════════════════════════════

  clearHistory() {
    this.conversationHistory = [];
    this.storage.saveConversation([]);
    this.ui.clearChat();
    this.charts.destroyAll();
  }

  getHistory() {
    return this.conversationHistory.slice();
  }

  // ═══════════════════════════════════════════════════════════════════
  //  AUTO-PROFILING À L'UPLOAD (Amélioration #1)
  // ═══════════════════════════════════════════════════════════════════

  autoProfileFile(fileData) {
    var self = this;
    var numericCols     = fileData.headers.filter(function(h) { return fileData.columnTypes[h] === 'number'; });
    var categoricalCols = fileData.headers.filter(function(h) { return fileData.columnTypes[h] === 'string'; });
    var dateCols        = fileData.headers.filter(function(h) {
      return fileData.columnTypes[h] === 'date' ||
        /date|mois|month|year|ann[ée]e?|semaine|week|time|p[ée]riode?/i.test(h);
    });

    // Message d'accueil dans le chat
    var msgEl = this.ui.renderAutoProfileMessage(fileData, numericCols, categoricalCols, dateCols);
    if (!msgEl) return;

    // Générer jusqu'à 3 graphiques automatiques dans le message
    var msgBubble = msgEl.querySelector('.message-bubble') || msgEl;
    var chartsArea = document.createElement('div');
    chartsArea.className = 'auto-charts-grid';
    msgBubble.insertBefore(chartsArea, msgBubble.firstChild);

    // BUG #11 fix : choisir la meilleure colonne catégorielle pour l'axe X
    // en utilisant uniqueRatio — préférer département/catégorie sur nom/prénom
    var bestCatForProfile = (function() {
      if (categoricalCols.length === 0) return null;
      // Priorité 1 : colonne sémantique (département, catégorie, etc.)
      var semantic = categoricalCols.find(function(c) {
        return /depart|dept|service|categor|type|region|zone|statut|grade|poste|marque|produit/i
          .test(c.normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
      });
      if (semantic) return semantic;
      // Priorité 2 : uniqueRatio le plus bas
      var scored = categoricalCols.map(function(h) {
        var uniq = new Set(fileData.rows.slice(0, 20).map(function(r) { return r[h]; })).size;
        return { col: h, ratio: uniq / Math.min(fileData.rows.length, 20) };
      }).sort(function(a, b) { return a.ratio - b.ratio; });
      return scored[0].col;
    })();

    var autoCharts = [];
    if (bestCatForProfile && numericCols.length > 0) {
      autoCharts.push({ type: 'bar', xCol: bestCatForProfile, yCol: numericCols[0], horizontal: false });
    }
    if (dateCols.length > 0 && numericCols.length > 0) {
      autoCharts.push({ type: 'line', xCol: dateCols[0], yCol: numericCols[0], horizontal: false });
    }
    if (numericCols.length >= 2) {
      autoCharts.push({ type: 'scatter', xCol: numericCols[0], yCol: numericCols[1], horizontal: false });
    }

    autoCharts.slice(0, 3).forEach(function(ac) {
      var autoChartObj = {
        type:       ac.type,
        xCol:       ac.xCol,
        yCol:       ac.yCol,
        horizontal: ac.horizontal,
        title:      ac.yCol + ' par ' + ac.xCol,
        intent:     ac.type === 'line' ? 'time_series' : ac.type === 'scatter' ? 'correlation' : 'distribution_cat',
        file:       fileData
      };
      self.charts.createFromAutoChart(autoChartObj, chartsArea);
    });

    // Suggestions de questions contextuelles
    var suggestions = [];
    if (numericCols.length > 0) suggestions.push('Quelle est la tendance de ' + numericCols[0] + ' ?');
    if (bestCatForProfile) suggestions.push('Top 5 par ' + bestCatForProfile + ' ?');
    if (numericCols.length > 0) suggestions.push('Y a-t-il des anomalies dans ' + numericCols[0] + ' ?');
    if (suggestions.length > 0) this.ui.renderSuggestions(suggestions, msgEl);

    this._scrollToBottom();
  }

  // ═══════════════════════════════════════════════════════════════════
  //  DASHBOARD SYNTHÉTIQUE (Amélioration #5)
  // ═══════════════════════════════════════════════════════════════════

  async generateSyntheticDashboard() {
    var files = this.data.getAllFilesData();
    if (files.length === 0) {
      this.ui.addSystemMessage('Chargez d\'abord un fichier de données.', 'error');
      return;
    }

    var plan    = this._planDashboard(files);
    var msgEl   = this.ui.createDashboardMessage(plan.length);
    var gridEl  = msgEl ? msgEl.querySelector('.dashboard-grid') : null;
    if (!gridEl) return;

    var self = this;
    plan.forEach(function(item) {
      self.charts.createFromAutoChart(item, gridEl);
    });

    this._scrollToBottom();
  }

  _planDashboard(files) {
    var plan = [];
    files.forEach(function(file) {
      if (!file || !file.headers || !file.rows) return;

      // BUG #4 fix : utiliser _detectNumeric robuste au lieu de se fier uniquement à columnTypes
      var numCols = file.headers.filter(function(h) {
        if (file.columnTypes && file.columnTypes[h] === 'number') return true;
        // Fallback : tester les vraies valeurs si columnTypes manquant
        var sample = file.rows.slice(0, 5)
          .map(function(r) { return r[h]; })
          .filter(function(v) { return v !== null && v !== undefined && v !== ''; });
        return sample.length > 0 && sample.every(function(v) {
          return !isNaN(parseFloat(String(v).replace(/[\s,]/g, '')));
        });
      });

      var catCols = file.headers.filter(function(h) {
        return numCols.indexOf(h) === -1;
      });

      var dateCols = catCols.filter(function(h) {
        return (file.columnTypes && file.columnTypes[h] === 'date') ||
          /date|mois|month|year|ann[ée]e?|semaine|week/i.test(h) ||
          file.rows.slice(0, 3).some(function(r) { return !isNaN(Date.parse(r[h])); });
      });
      catCols = catCols.filter(function(h) { return dateCols.indexOf(h) === -1; });

      // Préférer une colonne catégorielle avec faible uniqueRatio (département > nom)
      var bestCat = catCols.find(function(c) {
        return /depart|dept|service|categor|type|region|zone|statut|grade|poste|marque|produit/i
          .test(c.normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
      }) || (function() {
        if (catCols.length === 0) return null;
        var scored = catCols.map(function(h) {
          var uniq = new Set(file.rows.slice(0, 20).map(function(r) { return r[h]; })).size;
          return { col: h, ratio: uniq / Math.min(file.rows.length, 20) };
        }).sort(function(a, b) { return a.ratio - b.ratio; });
        return scored[0].col;
      })();

      if (bestCat && numCols[0]) plan.push({
        type: 'bar', file: file, xCol: bestCat, yCol: numCols[0], horizontal: false,
        title: numCols[0] + ' par ' + bestCat, intent: 'distribution_cat'
      });
      if (dateCols[0] && numCols[0]) plan.push({
        type: 'line', file: file, xCol: dateCols[0], yCol: numCols[0], horizontal: false,
        title: 'Évolution de ' + numCols[0], intent: 'time_series'
      });
      var pieCat = (catCols[1] || catCols[0]);
      if (pieCat && numCols[0]) plan.push({
        type: 'pie', file: file, xCol: pieCat, yCol: numCols[0], horizontal: false,
        title: 'Répartition par ' + pieCat, intent: 'proportion'
      });
      if (numCols.length >= 2) plan.push({
        type: 'scatter', file: file, xCol: numCols[0], yCol: numCols[1], horizontal: false,
        title: 'Corrélation ' + numCols[0] + ' / ' + numCols[1], intent: 'correlation'
      });
      if (bestCat && numCols.length > 1) plan.push({
        type: 'bar', file: file, xCol: bestCat, yCol: numCols[1], horizontal: true,
        title: 'Top ' + bestCat + ' par ' + numCols[1], intent: 'ranking'
      });
    });
    return plan.slice(0, 6);
  }

  // ═══════════════════════════════════════════════════════════════════
  //  FORECASTING (Amélioration #8 — intent dans processMessage)
  // ═══════════════════════════════════════════════════════════════════

  handleForecastIntent(userText, filesData) {
    var file = this._findRelevantFile(userText, filesData);
    if (!file) return null;
    var dateCols  = file.headers.filter(function(h) {
      return file.columnTypes[h] === 'date' ||
        /date|mois|month|year|ann[ée]e?|semaine|week|time|p[ée]riode?/i.test(h);
    });
    var numCols   = file.headers.filter(function(h) { return file.columnTypes[h] === 'number'; });
    if (dateCols.length === 0 || numCols.length === 0) return null;

    var dateCol  = this._findMostRelevantColumn(userText, dateCols) || dateCols[0];
    var valueCol = this._findMostRelevantColumn(userText, numCols)  || numCols[0];
    var forecast = this.data.forecast(file, dateCol, valueCol, 3);
    if (!forecast) return null;

    return { forecast: forecast, dateCol: dateCol, valueCol: valueCol, file: file };
  }
}
