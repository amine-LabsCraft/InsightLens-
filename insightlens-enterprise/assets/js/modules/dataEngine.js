// InsightLens Enterprise v2.0 — DataEngine (NO ES6 modules)

class DataEngine {
  constructor(fileManager) {
    this.fileManager = fileManager;
  }

  getAllFilesData() {
    return this.fileManager.getAllFiles();
  }

  detectOutliersIQR(values) {
    var nums = values.map(Number).filter(function(n) { return !isNaN(n); });
    if (nums.length < 4) return [];
    var sorted = nums.slice().sort(function(a, b) { return a - b; });
    var q1 = sorted[Math.floor(sorted.length * 0.25)];
    var q3 = sorted[Math.floor(sorted.length * 0.75)];
    var iqr = q3 - q1;
    var lower = q1 - 1.5 * iqr;
    var upper = q3 + 1.5 * iqr;
    return nums.map(function(v, i) { return { index: i, value: v, isOutlier: v < lower || v > upper }; })
               .filter(function(d) { return d.isOutlier; });
  }

  linearRegression(x, y) {
    var n = x.length;
    if (n < 2) return { slope: 0, intercept: 0, r2: 0 };
    var sumX = x.reduce(function(a, b) { return a + b; }, 0);
    var sumY = y.reduce(function(a, b) { return a + b; }, 0);
    var sumXY = x.reduce(function(a, v, i) { return a + v * y[i]; }, 0);
    var sumXX = x.reduce(function(a, v) { return a + v * v; }, 0);
    var sumYY = y.reduce(function(a, v) { return a + v * v; }, 0);
    var denom = n * sumXX - sumX * sumX;
    if (denom === 0) return { slope: 0, intercept: sumY / n, r2: 0 };
    var slope = (n * sumXY - sumX * sumY) / denom;
    var intercept = (sumY - slope * sumX) / n;
    var r = (n * sumXY - sumX * sumY) / Math.sqrt((n * sumXX - sumX * sumX) * (n * sumYY - sumY * sumY));
    return {
      slope: Math.round(slope * 1000) / 1000,
      intercept: Math.round(intercept * 1000) / 1000,
      r2: Math.round(r * r * 1000) / 1000
    };
  }

  pearsonCorrelation(x, y) {
    var n = x.length;
    var meanX = x.reduce(function(a, b) { return a + b; }, 0) / n;
    var meanY = y.reduce(function(a, b) { return a + b; }, 0) / n;
    var num = x.reduce(function(a, v, i) { return a + (v - meanX) * (y[i] - meanY); }, 0);
    var den = Math.sqrt(
      x.reduce(function(a, v) { return a + Math.pow(v - meanX, 2); }, 0) *
      y.reduce(function(a, v) { return a + Math.pow(v - meanY, 2); }, 0)
    );
    return den === 0 ? 0 : Math.round(num / den * 1000) / 1000;
  }

  groupBy(rows, keyCol, valueCol, aggregation) {
    if (!aggregation) aggregation = 'sum';
    var groups = {};
    rows.forEach(function(row) {
      var key = String(row[keyCol] !== undefined && row[keyCol] !== null ? row[keyCol] : 'N/A');
      var val = Number(row[valueCol]) || 0;
      if (!groups[key]) groups[key] = [];
      groups[key].push(val);
    });
    var result = {};
    Object.entries(groups).forEach(function(entry) {
      var key = entry[0];
      var vals = entry[1];
      switch (aggregation) {
        case 'sum':   result[key] = vals.reduce(function(a, b) { return a + b; }, 0); break;
        case 'mean':  result[key] = vals.reduce(function(a, b) { return a + b; }, 0) / vals.length; break;
        case 'count': result[key] = vals.length; break;
        case 'max':   result[key] = Math.max.apply(null, vals); break;
        case 'min':   result[key] = Math.min.apply(null, vals); break;
        default:      result[key] = vals.reduce(function(a, b) { return a + b; }, 0);
      }
    });
    return result;
  }

  prepareChartData(fileName, xCol, yCol) {
    var file = (fileName ? this.fileManager.getFile(fileName) : null) || this.fileManager.getAllFiles()[0];
    if (!file) return null;
    var rows = file.rows.filter(function(r) { return r[xCol] !== null && r[yCol] !== null; });
    var labels = rows.map(function(r) { return String(r[xCol]); });
    var values = rows.map(function(r) { return Number(r[yCol]) || 0; });
    return { labels: labels, values: values, fileName: file.name };
  }

  topN(rows, keyCol, valueCol, n, ascending) {
    if (!n) n = 10;
    if (!ascending) ascending = false;
    var grouped = this.groupBy(rows, keyCol, valueCol, 'sum');
    return Object.entries(grouped)
      .sort(function(a, b) { return ascending ? a[1] - b[1] : b[1] - a[1]; })
      .slice(0, n)
      .map(function(e) { return { label: e[0], value: Math.round(e[1] * 100) / 100 }; });
  }

  describe(fileName) {
    var file = this.fileManager.getFile(fileName);
    if (!file) return null;
    return {
      fileName: file.name,
      rowCount: file.rowCount,
      columnCount: file.headers.length,
      columns: file.headers.map(function(h) {
        return { name: h, type: file.columnTypes[h], stats: file.stats[h] || {} };
      })
    };
  }

  computeGroupStats(fileName) {
    const file = this.fileManager.getFile(fileName) || this.getAllFilesData()[0];
    if (!file) return {};
    const result = {};
    const numericCols = file.headers.filter(h => file.columnTypes[h] === 'number');
    const categoricalCols = file.headers.filter(h => file.columnTypes[h] === 'string');
    // Pour chaque paire catégorie × numérique → groupBy sum
    categoricalCols.forEach(cat => {
      numericCols.slice(0, 3).forEach(num => {
        const key = `${cat}_by_${num}`;
        result[key] = this.groupBy(file.rows, cat, num, 'sum');
      });
    });
    return result;
  }

  // ═══════════════════════════════════════════════════════════════════
  //  HELPERS STATISTIQUES (v3.0)
  // ═══════════════════════════════════════════════════════════════════

  standardDeviation(values) {
    if (!values || values.length < 2) return 0;
    var mean = values.reduce(function(a, b) { return a + b; }, 0) / values.length;
    var variance = values.reduce(function(a, v) { return a + Math.pow(v - mean, 2); }, 0) / values.length;
    return Math.sqrt(variance);
  }

  median(values) {
    if (!values || values.length === 0) return 0;
    var sorted = values.slice().sort(function(a, b) { return a - b; });
    var mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }

  quantile(values, q) {
    if (!values || values.length === 0) return 0;
    var sorted = values.slice().sort(function(a, b) { return a - b; });
    var pos = (sorted.length - 1) * q;
    var base = Math.floor(pos);
    var rest = pos - base;
    return sorted[base + 1] !== undefined
      ? sorted[base] + rest * (sorted[base + 1] - sorted[base])
      : sorted[base];
  }

  skewness(values) {
    if (!values || values.length < 3) return 0;
    var mean = values.reduce(function(a, b) { return a + b; }, 0) / values.length;
    var std = this.standardDeviation(values);
    if (std === 0) return 0;
    var sum3 = values.reduce(function(a, v) { return a + Math.pow((v - mean) / std, 3); }, 0);
    return Math.round((sum3 / values.length) * 1000) / 1000;
  }

  getNumericColumns(file) {
    return file.headers.filter(function(h) { return file.columnTypes[h] === 'number'; });
  }

  getCategoricalColumns(file) {
    return file.headers.filter(function(h) { return file.columnTypes[h] === 'string'; });
  }

  getDateColumns(file) {
    return file.headers.filter(function(h) {
      return file.columnTypes[h] === 'date' ||
        /date|mois|month|year|ann[ée]e?|semaine|week|time|p[ée]riode?|quarter|trimestre/i.test(h);
    });
  }

  // ═══════════════════════════════════════════════════════════════════
  //  DÉTECTION D'ANOMALIES (Amélioration #4)
  // ═══════════════════════════════════════════════════════════════════

  detectAnomaliesAdvanced(file) {
    var self = this;
    var results = [];
    // BUG #5 fix : minimum de lignes pour éviter les faux positifs sur petits datasets
    var MIN_ROWS = 5;
    if (!file || !file.rows || file.rows.length < MIN_ROWS) return results;

    var numericCols = this.getNumericColumns(file);

    numericCols.forEach(function(col) {
      var values = file.rows
        .map(function(r) { return parseFloat(String(r[col] || '').replace(/[\s,]/g, '')); })
        .filter(function(v) { return !isNaN(v); });
      if (values.length < MIN_ROWS) return;

      var mean = values.reduce(function(a, b) { return a + b; }, 0) / values.length;
      var std  = self.standardDeviation(values);
      if (std === 0) return;

      // Z-Score — seuil adaptatif : 3σ pour grands datasets, 3.5σ pour petits
      var zThreshold = file.rows.length < 20 ? 3.5 : 3;
      var zOutliers = values
        .map(function(v, i) { return { value: v, index: i, zScore: Math.abs((v - mean) / std) }; })
        .filter(function(d) { return d.zScore > zThreshold; });

      // IQR avec multiplicateur adaptatif : 2.5 si < 20 lignes (moins sensible), 1.5 sinon
      var sorted = values.slice().sort(function(a, b) { return a - b; });
      var q1 = sorted[Math.floor(sorted.length * 0.25)];
      var q3 = sorted[Math.floor(sorted.length * 0.75)];
      var iqr = q3 - q1;
      var multiplier = file.rows.length < 20 ? 2.5 : 1.5;
      var lower = q1 - multiplier * iqr;
      var upper = q3 + multiplier * iqr;
      var iqrOutliers = values
        .map(function(v, i) { return { index: i, value: v, isOutlier: v < lower || v > upper }; })
        .filter(function(d) { return d.isOutlier; });

      // BUG #5 fix : ne signaler que si l'écart est significatif (> 30% de la moyenne)
      var allOutliers = [];
      var seen = {};
      zOutliers.forEach(function(o) { seen[o.index] = true; allOutliers.push(o); });
      iqrOutliers.forEach(function(o) { if (!seen[o.index]) allOutliers.push(o); });

      if (allOutliers.length > 0) {
        var maxDeviation = Math.max.apply(null, allOutliers.map(function(o) {
          return mean !== 0 ? Math.abs(o.value - mean) / Math.abs(mean) : 0;
        }));
        if (maxDeviation > 0.3) {
          results.push({
            column: col,
            method: 'statistical',
            outliers: allOutliers.slice(0, 5),
            stats: {
              mean: Math.round(mean * 100) / 100,
              std:  Math.round(std  * 100) / 100,
              min:  Math.min.apply(null, values),
              max:  Math.max.apply(null, values)
            }
          });
        }
      }

      // Variations brusques >50% seulement sur datasets assez larges
      if (file.rows.length >= 10) {
        var spikes = values
          .map(function(v, i) {
            if (i === 0 || values[i - 1] === 0) return null;
            var pct = Math.abs((v - values[i - 1]) / values[i - 1]);
            return pct > 0.5
              ? { index: i, value: v, prevValue: values[i - 1], pct: Math.round(pct * 100) }
              : null;
          })
          .filter(function(d) { return d !== null; });
        if (spikes.length > 0) {
          results.push({ column: col, method: 'spike', outliers: spikes.slice(0, 3) });
        }
      }
    });

    return results;
  }

  // ═══════════════════════════════════════════════════════════════════
  //  FORECASTING LINÉAIRE (Amélioration #8)
  // ═══════════════════════════════════════════════════════════════════

  forecast(file, dateCol, valueCol, periodsAhead) {
    if (!periodsAhead) periodsAhead = 3;

    var data = file.rows
      .map(function(r) { return { x: new Date(r[dateCol]).getTime(), y: parseFloat(r[valueCol]) }; })
      .filter(function(d) { return !isNaN(d.x) && !isNaN(d.y); })
      .sort(function(a, b) { return a.x - b.x; });

    if (data.length < 3) return null;

    var xVals = data.map(function(d) { return d.x; });
    var yVals = data.map(function(d) { return d.y; });
    var reg   = this.linearRegression(xVals, yVals);

    var avgInterval = (xVals[xVals.length - 1] - xVals[0]) / (xVals.length - 1);
    var lastX       = xVals[xVals.length - 1];

    var forecasts = [];
    for (var i = 1; i <= periodsAhead; i++) {
      var futureX = lastX + avgInterval * i;
      var futureY = reg.slope * futureX + reg.intercept;
      forecasts.push({
        x: new Date(futureX).toLocaleDateString('fr-FR'),
        y: Math.max(0, Math.round(futureY * 100) / 100),
        isForecast: true
      });
    }

    return {
      historical: data.map(function(d) {
        return { x: new Date(d.x).toLocaleDateString('fr-FR'), y: d.y };
      }),
      forecast:   forecasts,
      r2:         reg.r2,
      trend:      reg.slope > 0 ? 'hausse' : 'baisse',
      confidence: reg.r2 > 0.8 ? 'élevée' : reg.r2 > 0.5 ? 'modérée' : 'faible'
    };
  }

  // ═══════════════════════════════════════════════════════════════════
  //  STATS COMPLÈTES (Amélioration #7)
  // ═══════════════════════════════════════════════════════════════════

  generateFullStatsReport(file) {
    var self    = this;
    var numCols = this.getNumericColumns(file);
    var catCols = this.getCategoricalColumns(file);

    var numericStats = numCols.map(function(col) {
      var vals = file.rows.map(function(r) { return parseFloat(r[col]); }).filter(function(v) { return !isNaN(v); });
      if (vals.length === 0) return { column: col, count: 0 };
      var mean = vals.reduce(function(a, b) { return a + b; }, 0) / vals.length;
      var std  = self.standardDeviation(vals);
      var cv   = mean !== 0 ? std / mean : 0;
      var skew = self.skewness(vals);
      var notes = [];
      if (cv > 1)    notes.push('très dispersée');
      else if (cv < 0.1) notes.push('homogène');
      if (skew > 1)  notes.push('asymétrie droite');
      else if (skew < -1) notes.push('asymétrie gauche');
      return {
        column:  col,
        count:   vals.length,
        mean:    Math.round(mean * 100) / 100,
        median:  self.median(vals),
        std:     Math.round(std  * 100) / 100,
        min:     Math.min.apply(null, vals),
        max:     Math.max.apply(null, vals),
        q1:      self.quantile(vals, 0.25),
        q3:      self.quantile(vals, 0.75),
        skewness: skew,
        interpretation: notes.join(', ') || 'distribution normale'
      };
    });

    var categoricalStats = catCols.map(function(col) {
      var vals   = file.rows.map(function(r) { return String(r[col] !== null ? r[col] : ''); });
      var freq   = {};
      vals.forEach(function(v) { freq[v] = (freq[v] || 0) + 1; });
      var top5   = Object.entries(freq)
        .sort(function(a, b) { return b[1] - a[1]; })
        .slice(0, 5)
        .map(function(e) { return { value: e[0], count: e[1] }; });
      return {
        column:      col,
        uniqueCount: Object.keys(freq).length,
        top5:        top5
      };
    });

    return {
      overview: {
        rows:            file.rowCount,
        cols:            file.headers.length,
        numericCols:     numCols.length,
        categoricalCols: catCols.length
      },
      numericStats:     numericStats,
      categoricalStats: categoricalStats
    };
  }

  getGroupedData(xCol, yCol) {
    const filesData = this.getAllFilesData();
    if (filesData.length === 0) return [];
    return this.getGroupedDataFromFile(filesData[0], xCol, yCol);
  }

  /**
   * Même logique que getGroupedData() mais sur un fichier précis.
   * Utilisé par createFromAutoChart() pour éviter de mélanger les fichiers.
   * @param {Object} file  - Objet fichier (headers, rows, columnTypes)
   * @param {string} xCol  - Nom de la colonne X (peut être approximatif)
   * @param {string} yCol  - Nom de la colonne Y (peut être approximatif)
   */
  getGroupedDataFromFile(file, xCol, yCol, aggregation) {
    if (!aggregation) aggregation = 'sum';
    if (!file || !file.rows) return [];
    var rows = file.rows;

    // Résolution case-insensitive des noms de colonnes
    var realX = file.headers.find(function(h) { return h === xCol; }) ||
                file.headers.find(function(h) { return h.toLowerCase() === xCol.toLowerCase(); }) ||
                file.headers.find(function(h) {
                  return h.toLowerCase().replace(/[_\-]/g, ' ') ===
                         xCol.toLowerCase().replace(/[_\-]/g, ' ');
                }) ||
                file.headers.find(function(h) { return h.toLowerCase().includes(xCol.toLowerCase()); }) ||
                xCol;

    var realY = file.headers.find(function(h) { return h === yCol; }) ||
                file.headers.find(function(h) { return h.toLowerCase() === yCol.toLowerCase(); }) ||
                file.headers.find(function(h) {
                  return h.toLowerCase().replace(/[_\-]/g, ' ') ===
                         yCol.toLowerCase().replace(/[_\-]/g, ' ');
                }) ||
                file.headers.find(function(h) { return h.toLowerCase().includes(yCol.toLowerCase()); }) ||
                yCol;

    var xType = file.columnTypes[realX];
    var yType = file.columnTypes[realY];

    if (xType === 'string' && yType === 'number') {
      // Colonne catégorielle en X → grouper avec l'agrégation demandée (sum/mean/max/min/count)
      var grouped = this.groupBy(rows, realX, realY, aggregation);
      return Object.entries(grouped)
        .sort(function(a, b) { return b[1] - a[1]; })
        .slice(0, 20)
        .map(function(e) { return { label: e[0], value: Math.round(e[1] * 100) / 100 }; });
    } else {
      // Données brutes (numérique/numérique, ou type inconnu)
      return rows
        .filter(function(r) {
          return r[realX] !== null && r[realX] !== undefined &&
                 r[realY] !== null && r[realY] !== undefined;
        })
        .slice(0, 50)
        .map(function(r) {
          return { label: String(r[realX]), value: Number(r[realY]) || 0 };
        });
    }
  }
}
