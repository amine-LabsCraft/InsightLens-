// InsightLens Enterprise v2.0 — ChartEngine (NO ES6 modules)
// Bug fix: canvas wrapper has fixed height 280px so Chart.js renders correctly
// CHART_PALETTE and CHART_TYPES are globals from constants.js

// ── Bug #9 fix + Amélioration #2 : plugin dataLabels & formatTitle ──────────

// Plugin Chart.js pour afficher les valeurs au-dessus des barres (verticales)
// ou à côté (barres horizontales) — Amélioration #2
var insightDataLabelsPlugin = {
  id: 'insightDataLabels',
  afterDatasetsDraw: function(chart) {
    if (chart.config.type !== 'bar') return;
    var ctx       = chart.ctx;
    var indexAxis = chart.options.indexAxis || 'x';
    chart.data.datasets.forEach(function(dataset, di) {
      var meta = chart.getDatasetMeta(di);
      meta.data.forEach(function(bar, j) {
        var val = dataset.data[j];
        if (val === null || val === undefined) return;
        var label = val >= 10000
          ? (val / 1000).toFixed(1) + 'k'
          : (val >= 1000 ? val.toLocaleString('fr-FR') : String(val));
        ctx.save();
        ctx.fillStyle = 'rgba(148,163,184,0.85)';
        ctx.font = '10px "IBM Plex Mono", monospace';
        if (indexAxis === 'y') {
          // Barres horizontales : valeur à droite
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, bar.x + 5, bar.y);
        } else {
          // Barres verticales : valeur au-dessus
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillText(label, bar.x, bar.y - 3);
        }
        ctx.restore();
      });
    });
  }
};

// Enregistrer le plugin dès que Chart.js est disponible
if (typeof Chart !== 'undefined') {
  Chart.register(insightDataLabelsPlugin);
}

class ChartEngine {
  constructor(dataEngine) {
    this.dataEngine   = dataEngine;
    this.charts       = new Map();
    this.chartCounter = 0;
    // Amélioration #2 — Cross-filtering
    this.activeFilters   = new Map();  // xCol → valeur filtrée
    this._chartMeta      = new Map();  // chartId → { xCol, labels, values, origLabels, origValues }
  }

  /**
   * ★ Crée un graphique depuis un objet autoChart produit par chatEngine.
   *   - Utilise le fichier EXACT sélectionné par _findRelevantFile() (Bug 1)
   *   - Utilise les colonnes EXACTES détectées par _extractExplicitColumns() (Bug 2)
   *   - Appelle getGroupedDataFromFile() au lieu de getGroupedData()
   *
   * @param {Object} autoChart - { type, xCol, yCol, title, horizontal, file }
   * @param {Element} parentEl - Conteneur DOM
   */
  createFromAutoChart(autoChart, parentEl) {
    if (!autoChart) return null;

    // Si le fichier cible est connu → utiliser getGroupedDataFromFile
    if (autoChart.file && typeof this.dataEngine.getGroupedDataFromFile === 'function') {
      var chartData = this.dataEngine.getGroupedDataFromFile(
        autoChart.file, autoChart.xCol, autoChart.yCol,
        autoChart.aggregation || 'sum'
      );
      if (!chartData || chartData.length === 0) {
        console.warn('[ChartEngine] createFromAutoChart: données vides pour',
          autoChart.xCol, '/', autoChart.yCol, 'dans', autoChart.file.name);
        return null;
      }
      var labels = chartData.map(function(d) { return d.label; });
      var values = chartData.map(function(d) { return d.value; });
      return this._renderChart(
        autoChart.type, labels, values, autoChart.title,
        parentEl, autoChart.xCol, autoChart.yCol,
        autoChart.file.name, autoChart.horizontal || false
      );
    }

    // Fallback : méthode classique (ne devrait pas arriver si Bug 1 est corrigé)
    return this.createFromOllamaInstruction(
      autoChart.type, autoChart.xCol, autoChart.yCol,
      autoChart.title, parentEl, autoChart.horizontal || false
    );
  }

  // horizontal: true → barres horizontales (classements)
  createFromOllamaInstruction(type, xCol, yCol, title, parentEl, horizontal) {
    if (horizontal === undefined) horizontal = false;
    const filesData = this.dataEngine.getAllFilesData();
    if (!filesData || filesData.length === 0) {
      console.warn('[ChartEngine] Aucune donnée disponible pour le graphique');
      return null;
    }
    let chartData;
    if (typeof this.dataEngine.getGroupedData === 'function') {
      chartData = this.dataEngine.getGroupedData(xCol, yCol);
    } else {
      chartData = this._fallbackData(xCol, yCol, filesData[0]);
    }
    if (!chartData || chartData.length === 0) {
      console.warn('[ChartEngine] Données vides pour', xCol, yCol);
      return null;
    }
    const labels = chartData.map(d => d.label);
    const values = chartData.map(d => d.value);
    return this._renderChart(type, labels, values, title, parentEl, xCol, yCol, filesData[0].name, horizontal);
  }

  _fallbackData(xCol, yCol, file) {
    if (!file) return [];
    const rows = file.rows;
    const realX = file.headers.find(h => h.toLowerCase() === xCol.toLowerCase()) || xCol;
    const realY = file.headers.find(h => h.toLowerCase() === yCol.toLowerCase()) || yCol;
    return rows.slice(0, 20)
      .filter(r => r[realX] !== null && r[realY] !== null)
      .map(r => ({ label: String(r[realX]), value: Number(r[realY]) || 0 }));
  }

  createChart(type, labels, values, title, options) {
    if (!options) options = {};
    var container = document.createElement('div');
    container.className = 'chart-wrapper';
    return this._renderChart(type, labels, values, title, container, options);
  }

  _renderChart(type, labels, values, title, parentEl, xCol, yCol, fileName, horizontal) {
    if (horizontal === undefined) horizontal = false;
    this.chartCounter++;
    var wrapper   = document.createElement('div');
    wrapper.className = 'chart-container';

    var chartId      = 'chart-' + this.chartCounter;
    // Bug #9 fix : formatter le titre avant affichage
    var displayTitle = this._formatTitle(title || '');
    var safeTitle    = displayTitle.replace(/'/g, '').replace(/"/g, '');
    var counterId    = this.chartCounter; // capture stable

    // Correction #2B — Header attrayant avec badge source séparé et bouton dl stylé
    wrapper.innerHTML =
      '<div class="chart-header" style="display:flex;align-items:center;justify-content:space-between;padding:9px 14px;background:rgba(108,99,255,0.07);border-bottom:1px solid rgba(108,99,255,0.1);">' +
        '<div class="chart-title-text" style="font-size:13px;font-weight:600;color:#F1F5F9;letter-spacing:0.01em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:70%;">' + displayTitle + '</div>' +
        '<div class="chart-actions" style="display:flex;align-items:center;gap:8px;flex-shrink:0;">' +
          '<span class="chart-source-badge" style="font-size:10px;color:#475569;background:rgba(255,255,255,0.05);padding:2px 7px;border-radius:4px;font-family:var(--font-mono,monospace);max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="' + (fileName || '') + '">' + (fileName || 'données') + '</span>' +
          '<button class="chart-action-btn" title="Télécharger PNG" style="background:rgba(108,99,255,0.15);border:1px solid rgba(108,99,255,0.25);border-radius:6px;color:#A5B4FC;width:26px;height:26px;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0;transition:background 150ms;" ' +
            'onmouseenter="this.style.background=\'rgba(108,99,255,0.3)\'" ' +
            'onmouseleave="this.style.background=\'rgba(108,99,255,0.15)\'" ' +
            'onclick="insightLensDownloadChart(\'chart-' + counterId + '\',\'' + safeTitle + '\')">' +
            '<i class="fas fa-download" style="font-size:11px;pointer-events:none;"></i>' +
          '</button>' +
        '</div>' +
      '</div>' +
      '<div class="chart-canvas-wrap" style="position:relative;height:280px;width:100%;display:block;">' +
        '<canvas id="chart-' + counterId + '" style="width:100%;height:100%;"></canvas>' +
      '</div>';

    parentEl.appendChild(wrapper);

    // Stocker les métadonnées de suite (pour cross-filtering)
    this._chartMeta.set(chartId, {
      xCol:       xCol || '',
      origLabels: labels.slice(),
      origValues: values.slice()
    });

    // Correction #1 — Rendu robuste : 20 essais, retry sur erreur, force parent visible
    var self        = this;
    var chartConfig = this._buildConfig(type, labels, values, displayTitle, {}, horizontal, xCol, yCol);

    var MAX_TRIES = 20;
    var tries = 0;

    var attemptRender = function() {
      tries++;

      // Forcer l'affichage du parent au cas où il serait hidden/collapsed
      var parent = wrapper.querySelector('.chart-canvas-wrap') || wrapper;
      if (parent) {
        parent.style.display = 'block';
        if (!parent.style.minHeight) parent.style.minHeight = '260px';
      }

      var canvas = wrapper.querySelector('canvas');

      // Canvas pas encore dans le DOM
      if (!canvas) {
        if (tries < MAX_TRIES) setTimeout(attemptRender, 100);
        return;
      }

      // Vérifier les dimensions via getBoundingClientRect (plus fiable qu'offsetWidth)
      var rect = canvas.getBoundingClientRect();
      if (rect.width === 0 && tries < MAX_TRIES) {
        setTimeout(attemptRender, 100);
        return;
      }

      // Si toujours 0 après MAX_TRIES, forcer une taille minimale
      if (rect.width === 0) {
        canvas.style.width  = '100%';
        canvas.style.height = '260px';
        canvas.width  = (wrapper.offsetWidth || (parent ? parent.offsetWidth : 0) || 600);
        canvas.height = 260;
      }

      // Détruire toute instance Chart.js existante sur ce canvas (prévient "Canvas already in use")
      var existingChart = (typeof Chart !== 'undefined' && Chart.getChart)
        ? Chart.getChart(canvas)
        : null;
      if (existingChart) { try { existingChart.destroy(); } catch(e) {} }

      // Détruire aussi notre propre référence
      if (self.charts.has(chartId)) {
        try { self.charts.get(chartId).destroy(); } catch(e) {}
        self.charts.delete(chartId);
      }

      try {
        var ctx   = canvas.getContext('2d');
        var chart = new Chart(ctx, chartConfig);
        self.charts.set(chartId, chart);
        // Activer le cross-filtering sur les bar charts catégoriels
        if ((type === 'bar' || type === CHART_TYPES.BAR) && xCol) {
          self.enableCrossFiltering(chartId, xCol);
        }
      } catch (err) {
        console.warn('[ChartEngine] Erreur rendu chart-' + counterId + ' (essai ' + tries + '):', err.message);
        // Retry sur erreur Chart.js (ex: canvas still in use, pas encore prêt)
        if (tries < MAX_TRIES) {
          setTimeout(attemptRender, 120);
        } else {
          var wrap = wrapper.querySelector('.chart-canvas-wrap');
          if (wrap) {
            wrap.innerHTML = '<div class="chart-error">' +
              '<i class="fas fa-exclamation-circle"></i> Erreur graphique\u00a0: ' + err.message +
              '</div>';
          }
        }
      }
    };

    // Délai initial 150 ms pour laisser le navigateur effectuer le layout DOM
    setTimeout(attemptRender, 150);

    // Retourner immédiatement le wrapper (chart sera créé de façon asynchrone)
    return { chartId: chartId, chart: null, element: wrapper };
  }

  _buildConfig(type, labels, values, title, extra, horizontal, xCol, yCol) {
    if (!extra) extra = {};
    if (horizontal === undefined) horizontal = false;
    var idx   = this.chartCounter % CHART_PALETTE.length;
    var color = CHART_PALETTE[idx];
    var baseOptions = {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: (type === 'pie' || type === 'doughnut') },
        title: { display: false },
        tooltip: {
          callbacks: {
            label: function(ctx) {
              var val = ctx.parsed !== undefined
                ? (ctx.parsed.y !== undefined ? ctx.parsed.y : ctx.parsed)
                : '';
              // Pour barres horizontales, la valeur est sur l'axe X
              if (horizontal && ctx.parsed !== undefined && ctx.parsed.x !== undefined) {
                val = ctx.parsed.x;
              }
              return '\u00a0' + (typeof val === 'number' ? val.toLocaleString('fr-FR') : val);
            }
          }
        }
      },
      scales: {}
    };

    if (type === CHART_TYPES.BAR || type === 'bar') {
      if (horizontal) {
        // ★ Barres horizontales pour les classements
        baseOptions.indexAxis = 'y';
        baseOptions.scales = {
          x: { grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#475569' } },
          y: { grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#94A3B8', font: { size: 11 } } }
        };
      } else {
        baseOptions.scales = {
          x: { grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#475569', maxRotation: 45 } },
          y: { grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#475569' } }
        };
      }
      return {
        type: 'bar',
        options: baseOptions,
        data: {
          labels: labels,
          datasets: [{
            label: title,
            data: values,
            backgroundColor: CHART_PALETTE.map(function(c) { return c + '88'; }),
            borderColor: CHART_PALETTE,
            borderWidth: 1.5,
            borderRadius: 4
          }]
        }
      };
    }

    if (type === CHART_TYPES.LINE || type === 'line') {
      baseOptions.scales = {
        x: { grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#475569' } },
        y: { grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#475569' } }
      };
      return {
        type: 'line',
        options: baseOptions,
        data: {
          labels: labels,
          datasets: [{
            label: title,
            data: values,
            borderColor: color,
            backgroundColor: color + '22',
            fill: true,
            tension: 0.3,
            borderWidth: 2,
            pointBackgroundColor: color,
            pointRadius: 4
          }]
        }
      };
    }

    if (type === CHART_TYPES.PIE || type === 'pie') {
      var pieOpts = JSON.parse(JSON.stringify(baseOptions));
      pieOpts.plugins.legend = { display: true, position: 'right', labels: { color: '#94A3B8', padding: 12 } };
      delete pieOpts.scales;
      return {
        type: 'pie',
        options: pieOpts,
        data: {
          labels: labels,
          datasets: [{
            data: values,
            backgroundColor: CHART_PALETTE.map(function(c) { return c + 'cc'; }),
            borderColor: CHART_PALETTE,
            borderWidth: 1
          }]
        }
      };
    }

    if (type === CHART_TYPES.SCATTER || type === 'scatter') {
      // Bug #5 fix : labels d'axes X et Y obligatoires sur scatter
      var xLabel = xCol || 'X';
      var yLabel = yCol || 'Y';
      baseOptions.scales = {
        x: {
          title: { display: true, text: xLabel, color: '#94A3B8', font: { size: 11 } },
          grid: { color: 'rgba(255,255,255,0.04)' },
          ticks: { color: '#475569' }
        },
        y: {
          title: { display: true, text: yLabel, color: '#94A3B8', font: { size: 11 } },
          grid: { color: 'rgba(255,255,255,0.04)' },
          ticks: { color: '#475569' }
        }
      };
      // Scatter fix : utiliser les vraies valeurs X depuis labels[]
      // (getGroupedDataFromFile retourne { label: String(r[realX]), value: r[realY] })
      // → labels contient les valeurs X brutes, values contient les valeurs Y
      var scatterData = labels.map(function(lbl, i) {
        var xVal = parseFloat(lbl);
        return { x: isNaN(xVal) ? i : xVal, y: values[i] };
      });
      return {
        type: 'scatter',
        options: baseOptions,
        data: {
          datasets: [{
            label: title,
            data: scatterData,
            backgroundColor: color + '99',
            borderColor: color,
            pointRadius: 5,
            pointHoverRadius: 7
          }]
        }
      };
    }

    if (type === CHART_TYPES.HISTOGRAM || type === 'histogram') {
      var bins = this._buildHistogramBins(values);
      baseOptions.scales = {
        x: { grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#475569' } },
        y: { grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#475569' } }
      };
      return {
        type: 'bar',
        options: baseOptions,
        data: {
          labels: bins.map(function(b) { return b.label; }),
          datasets: [{
            label: title,
            data: bins.map(function(b) { return b.count; }),
            backgroundColor: color + '88',
            borderColor: color,
            borderWidth: 1,
            borderRadius: 2
          }]
        }
      };
    }

    // Default: bar
    baseOptions.scales = {
      x: { grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#475569' } },
      y: { grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#475569' } }
    };
    return {
      type: 'bar',
      options: baseOptions,
      data: {
        labels: labels,
        datasets: [{
          label: title,
          data: values,
          backgroundColor: color + '88',
          borderColor: color,
          borderWidth: 1.5,
          borderRadius: 4
        }]
      }
    };
  }

  _buildHistogramBins(values, binCount) {
    if (!binCount) binCount = 10;
    var min = Math.min.apply(null, values);
    var max = Math.max.apply(null, values);
    var binSize = (max - min) / binCount;
    var bins = [];
    for (var i = 0; i < binCount; i++) {
      bins.push({ min: min + i * binSize, max: min + (i + 1) * binSize, count: 0, label: (min + i * binSize).toFixed(1) });
    }
    values.forEach(function(v) {
      var idx = Math.min(Math.floor((v - min) / binSize), binCount - 1);
      if (bins[idx]) bins[idx].count++;
    });
    return bins;
  }

  _downloadChart(chartId, title) {
    var chart = this.charts.get(chartId);
    if (!chart) return;
    var a = document.createElement('a');
    a.href = chart.toBase64Image();
    a.download = 'insightlens-' + title.replace(/\s+/g, '-').toLowerCase() + '.png';
    a.click();
  }

  getAllCharts() {
    return this.charts;
  }

  destroyAll() {
    this.charts.forEach(function(chart) { chart.destroy(); });
    this.charts.clear();
    this._chartMeta.clear();
    this.chartCounter = 0;
  }

  // ═══════════════════════════════════════════════════════════════════
  //  CROSS-FILTERING (Amélioration #2)
  // ═══════════════════════════════════════════════════════════════════

  /**
   * Active le cross-filtering sur un graphique déjà rendu.
   * Un clic sur un élément filtre tous les autres graphiques ayant la même colonne X.
   */
  enableCrossFiltering(chartId, xCol) {
    var chart = this.charts.get(chartId);
    if (!chart || !xCol) return;
    var self = this;

    chart.options.onClick = function(event, elements) {
      if (elements.length === 0) {
        // Clic vide → reset
        self.clearAllFilters();
        return;
      }
      var index = elements[0].index;
      var label = chart.data.labels[index];
      if (!label) return;

      // Toggle : si déjà sélectionné → désactiver
      if (self.activeFilters.get(xCol) === label) {
        self.activeFilters.delete(xCol);
      } else {
        self.activeFilters.set(xCol, label);
      }
      self._propagateFilters();
      self._highlightSelected(chartId, self.activeFilters.get(xCol) !== undefined ? index : -1);
    };
    chart.update('none');
  }

  _propagateFilters() {
    var self = this;
    this._chartMeta.forEach(function(meta, chartId) {
      var chart = self.charts.get(chartId);
      if (!chart) return;

      var filterVal = self.activeFilters.get(meta.xCol);
      var labels, values;

      if (filterVal !== undefined) {
        // Filtrer : ne garder que les données correspondant au filtre
        var idxs = [];
        meta.origLabels.forEach(function(l, i) { if (String(l) === String(filterVal)) idxs.push(i); });
        labels = idxs.map(function(i) { return meta.origLabels[i]; });
        values = idxs.map(function(i) { return meta.origValues[i]; });
        if (labels.length === 0) { labels = meta.origLabels; values = meta.origValues; }
      } else {
        labels = meta.origLabels;
        values = meta.origValues;
      }

      chart.data.labels = labels;
      if (chart.data.datasets[0]) chart.data.datasets[0].data = values;
      chart.update('active');
    });

    // Badge filtre actif dans le chat
    this._renderFilterBadge();
  }

  _highlightSelected(chartId, selectedIndex) {
    var chart = this.charts.get(chartId);
    if (!chart || !chart.data.datasets[0]) return;
    var baseColor = (CHART_PALETTE && CHART_PALETTE[0]) ? CHART_PALETTE[0] : '#6C63FF';
    chart.data.datasets[0].backgroundColor = chart.data.labels.map(function(_, i) {
      return i === selectedIndex ? baseColor : baseColor + '44';
    });
    chart.update('none');
  }

  clearAllFilters() {
    this.activeFilters.clear();
    this._propagateFilters();
    var badge = document.getElementById('cf-filter-badge');
    if (badge) badge.remove();
    // Remettre les couleurs normales
    var self = this;
    this.charts.forEach(function(chart, chartId) {
      if (chart.data.datasets[0]) {
        delete chart.data.datasets[0].backgroundColor;
        chart.update('none');
      }
    });
  }

  _renderFilterBadge() {
    var existing = document.getElementById('cf-filter-badge');
    if (existing) existing.remove();
    if (this.activeFilters.size === 0) return;

    var container = document.getElementById('chat-container');
    if (!container) return;

    var badge = document.createElement('div');
    badge.id = 'cf-filter-badge';
    badge.className = 'filter-badge-container';
    var self = this;
    var items = [];
    this.activeFilters.forEach(function(val, col) { items.push(col + ' = ' + val); });
    badge.innerHTML =
      '<div class="filter-badge">' +
      '<i class="fas fa-filter" style="font-size:10px;"></i> Filtre actif : ' +
      items.join(', ') +
      ' <span class="filter-clear-btn" title="Réinitialiser" onclick="window.insightLens && window.insightLens.charts.clearAllFilters()">' +
      '<i class="fas fa-times"></i></span></div>';

    container.appendChild(badge);
    container.scrollTop = container.scrollHeight;
  }

  // ═══════════════════════════════════════════════════════════════════
  //  NOUVEAUX TYPES DE GRAPHIQUES (Amélioration #6)
  // ═══════════════════════════════════════════════════════════════════

  /** Waterfall chart : analyse des contributions cumulées */
  createWaterfallChart(labels, values, title, parentEl) {
    this.chartCounter++;
    var chartId    = 'chart-' + this.chartCounter;
    var displayTitle = this._formatTitle(title || 'Analyse Waterfall');
    var self       = this;

    // Calcul des bases cumulées
    var cumulative = 0;
    var bases  = [];
    var colors = [];
    values.forEach(function(v) {
      bases.push(v >= 0 ? cumulative : cumulative + v);
      colors.push(v >= 0 ? 'rgba(16,185,129,0.75)' : 'rgba(239,68,68,0.75)');
      cumulative += v;
    });

    var wrapper = document.createElement('div');
    wrapper.className = 'chart-container';
    wrapper.innerHTML =
      '<div class="chart-header"><div class="chart-title-text">' + displayTitle + '</div></div>' +
      '<div class="chart-canvas-wrap" style="position:relative;height:280px;width:100%;">' +
        '<canvas id="' + chartId + '"></canvas>' +
      '</div>';
    if (parentEl) parentEl.appendChild(wrapper);

    var canvas = document.getElementById(chartId);
    if (!canvas) return null;
    var ctx = canvas.getContext('2d');

    var chart = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: labels,
        datasets: [
          {
            label: 'Base (invisible)',
            data: bases,
            backgroundColor: 'transparent',
            borderWidth: 0
          },
          {
            label: displayTitle,
            data: values.map(function(v) { return Math.abs(v); }),
            backgroundColor: colors,
            borderColor: colors.map(function(c) { return c.replace('0.75', '1'); }),
            borderWidth: 1,
            borderRadius: 3
          }
        ]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { stacked: true, grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#475569' } },
          y: { stacked: true, grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#475569' } }
        }
      }
    });
    this.charts.set(chartId, chart);
    return { chartId: chartId, chart: chart, element: wrapper };
  }

  /** Box Plot simplifié : Q1, médiane, Q3, min, max */
  createBoxPlot(groupLabels, statsArray, title, parentEl) {
    this.chartCounter++;
    var chartId      = 'chart-' + this.chartCounter;
    var displayTitle = this._formatTitle(title || 'Distribution');

    // Représenter avec barres de range + point médiane
    var minVals    = statsArray.map(function(s) { return s.min; });
    var q1Vals     = statsArray.map(function(s) { return s.q1 - s.min; });
    var medVals    = statsArray.map(function(s) { return s.median - s.q1; });
    var q3Vals     = statsArray.map(function(s) { return s.q3 - s.median; });
    var maxVals    = statsArray.map(function(s) { return s.max - s.q3; });

    var wrapper = document.createElement('div');
    wrapper.className = 'chart-container';
    wrapper.innerHTML =
      '<div class="chart-header"><div class="chart-title-text">' + displayTitle + '</div>' +
      '<span style="font-size:10px;color:var(--text-muted);margin-left:8px;">Min · Q1 · Médiane · Q3 · Max</span></div>' +
      '<div class="chart-canvas-wrap" style="position:relative;height:280px;width:100%;">' +
        '<canvas id="' + chartId + '"></canvas>' +
      '</div>';
    if (parentEl) parentEl.appendChild(wrapper);

    var canvas = document.getElementById(chartId);
    if (!canvas) return null;
    var ctx = canvas.getContext('2d');

    var chart = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: groupLabels,
        datasets: [
          { label: 'Min→Q1',   data: q1Vals,  backgroundColor: 'rgba(100,116,139,0.3)', borderWidth: 0, stack: 'box' },
          { label: 'Q1→Méd',   data: medVals, backgroundColor: 'rgba(108,99,255,0.5)',  borderWidth: 0, stack: 'box' },
          { label: 'Méd→Q3',   data: q3Vals,  backgroundColor: 'rgba(108,99,255,0.3)',  borderWidth: 0, stack: 'box' },
          { label: 'Q3→Max',   data: maxVals, backgroundColor: 'rgba(100,116,139,0.3)', borderWidth: 0, stack: 'box' }
        ]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: true, labels: { color: '#94A3B8', font: { size: 10 } } } },
        scales: {
          x: { stacked: true, grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#475569' } },
          y: { stacked: true, grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#475569' } }
        }
      }
    });
    this.charts.set(chartId, chart);
    return { chartId: chartId, chart: chart, element: wrapper };
  }

  /** Bullet chart : valeur réalisée vs objectif */
  createBulletChart(labels, actualValues, targetValues, title, parentEl) {
    this.chartCounter++;
    var chartId      = 'chart-' + this.chartCounter;
    var displayTitle = this._formatTitle(title || 'KPI vs Objectif');

    var wrapper = document.createElement('div');
    wrapper.className = 'chart-container';
    wrapper.innerHTML =
      '<div class="chart-header"><div class="chart-title-text">' + displayTitle + '</div></div>' +
      '<div class="chart-canvas-wrap" style="position:relative;height:' + Math.max(200, labels.length * 40) + 'px;width:100%;">' +
        '<canvas id="' + chartId + '"></canvas>' +
      '</div>';
    if (parentEl) parentEl.appendChild(wrapper);

    var canvas = document.getElementById(chartId);
    if (!canvas) return null;
    var ctx = canvas.getContext('2d');

    var chart = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: labels,
        datasets: [
          {
            label: 'Objectif',
            data: targetValues,
            backgroundColor: 'rgba(100,116,139,0.25)',
            borderColor: 'rgba(100,116,139,0.6)',
            borderWidth: 1,
            borderRadius: 2,
            barPercentage: 0.9
          },
          {
            label: 'Réalisé',
            data: actualValues,
            backgroundColor: actualValues.map(function(v, i) {
              var ratio = targetValues[i] > 0 ? v / targetValues[i] : 1;
              return ratio >= 1 ? 'rgba(16,185,129,0.8)' : ratio >= 0.75 ? 'rgba(245,158,11,0.8)' : 'rgba(239,68,68,0.8)';
            }),
            borderWidth: 0,
            borderRadius: 2,
            barPercentage: 0.5
          }
        ]
      },
      options: {
        indexAxis: 'y',
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: true, labels: { color: '#94A3B8' } } },
        scales: {
          x: { grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#475569' } },
          y: { grid: { display: false }, ticks: { color: '#94A3B8' } }
        }
      }
    });
    this.charts.set(chartId, chart);
    return { chartId: chartId, chart: chart, element: wrapper };
  }

  /** Forecast line chart : données historiques + projection */
  createForecastChart(forecastData, title, valueCol, parentEl) {
    if (!forecastData) return null;
    this.chartCounter++;
    var chartId      = 'chart-' + this.chartCounter;
    var displayTitle = this._formatTitle(title || 'Prévision');

    var histLabels = forecastData.historical.map(function(d) { return d.x; });
    var histValues = forecastData.historical.map(function(d) { return d.y; });
    var fcLabels   = forecastData.forecast.map(function(d) { return d.x; });
    var fcValues   = forecastData.forecast.map(function(d) { return d.y; });

    var allLabels = histLabels.concat(fcLabels);
    var histFull  = histValues.concat(fcValues.map(function() { return null; }));
    var fcFull    = histValues.map(function() { return null; }).concat(fcValues);
    // Relier historique et prévision
    if (histValues.length > 0 && fcValues.length > 0) {
      fcFull[histValues.length - 1] = histValues[histValues.length - 1];
    }

    var wrapper = document.createElement('div');
    wrapper.className = 'chart-container';
    wrapper.innerHTML =
      '<div class="chart-header">' +
        '<div class="chart-title-text">' + displayTitle + '</div>' +
        '<span style="font-size:10px;color:var(--accent-secondary);margin-left:8px;">' +
          'Confiance : ' + forecastData.confidence + ' (R²=' + forecastData.r2 + ')' +
        '</span>' +
      '</div>' +
      '<div class="chart-canvas-wrap" style="position:relative;height:280px;width:100%;">' +
        '<canvas id="' + chartId + '"></canvas>' +
      '</div>';
    if (parentEl) parentEl.appendChild(wrapper);

    var canvas = document.getElementById(chartId);
    if (!canvas) return null;
    var ctx = canvas.getContext('2d');

    var chart = new Chart(ctx, {
      type: 'line',
      data: {
        labels: allLabels,
        datasets: [
          {
            label: valueCol || 'Historique',
            data: histFull,
            borderColor: '#6C63FF',
            backgroundColor: 'rgba(108,99,255,0.08)',
            borderWidth: 2,
            pointRadius: 3,
            tension: 0.3,
            spanGaps: false
          },
          {
            label: 'Prévision',
            data: fcFull,
            borderColor: '#F59E0B',
            backgroundColor: 'rgba(245,158,11,0.08)',
            borderWidth: 2,
            borderDash: [6, 4],
            pointRadius: 4,
            pointStyle: 'triangle',
            tension: 0.3,
            spanGaps: false
          }
        ]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: {
          legend: { display: true, labels: { color: '#94A3B8' } },
          tooltip: { enabled: true }
        },
        scales: {
          x: { grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#475569', maxRotation: 45 } },
          y: { grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#475569' } }
        }
      }
    });
    this.charts.set(chartId, chart);
    return { chartId: chartId, chart: chart, element: wrapper };
  }

  /**
   * Bug #9 fix : convertit un titre snake_case / raw en Title Case lisible.
   * Ex : "heures_formation par poste" → "Heures Formation Par Poste"
   *      "revenue par region"         → "Revenue Par Region"
   */
  _formatTitle(raw) {
    if (!raw) return '';
    return raw
      .replace(/_/g, ' ')
      .replace(/-/g, ' ')
      .replace(/\b\w/g, function(l) { return l.toUpperCase(); });
  }
}

function insightLensDownloadChart(canvasId, title) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  a.download = `insightlens-${(title || 'chart').replace(/\s+/g, '-').toLowerCase()}.png`;
  a.click();
}
