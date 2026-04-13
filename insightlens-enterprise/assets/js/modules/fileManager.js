// InsightLens Enterprise v2.0 — FileManager (NO ES6 modules)
// SUPPORTED_FORMATS and MAX_FILE_SIZE_BYTES are globals from constants.js

class FileManager {
  constructor() {
    this.files = new Map();
    this.onFileAdded = null;
    this.onFileRemoved = null;
    this.onError = null;
  }

  _validateFile(file) {
    var ext = '.' + file.name.split('.').pop().toLowerCase();
    if (SUPPORTED_FORMATS.indexOf(ext) === -1) {
      throw new Error('Format non supporté : ' + ext + '. Formats acceptés : ' + SUPPORTED_FORMATS.join(', '));
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      throw new Error('Fichier trop volumineux (' + (file.size / 1024 / 1024).toFixed(1) + ' MB). Maximum : 50 MB');
    }
  }

  async processFiles(fileList) {
    var results = [];
    for (var i = 0; i < fileList.length; i++) {
      var file = fileList[i];
      try {
        this._validateFile(file);
        var data = await this._parseFile(file);
        this.files.set(file.name, data);
        if (this.onFileAdded) this.onFileAdded(data);
        results.push({ success: true, file: data });
      } catch (err) {
        if (this.onError) this.onError(file.name, err.message);
        results.push({ success: false, name: file.name, error: err.message });
      }
    }
    return results;
  }

  async _parseFile(file) {
    var ext = '.' + file.name.split('.').pop().toLowerCase();
    var rawData;
    if (ext === '.csv') {
      rawData = await this._parseCSV(file);
    } else if (ext === '.txt') {
      rawData = await this._parseTXT(file);
    } else if (ext === '.xlsx' || ext === '.xls') {
      rawData = await this._parseExcel(file);
    } else if (ext === '.json') {
      rawData = await this._parseJSON(file);
    }
    return this._processData(file.name, rawData, ext);
  }

  async _parseCSV(file) {
    var self = this;
    return new Promise(function(resolve, reject) {
      // Lire d'abord le texte brut pour détecter BOM et header manquant
      var textReader = new FileReader();
      textReader.onload = function(te) {
        // BUG #10 fix : strip BOM UTF-8 (\uFEFF), UTF-16 LE (\uFFFE), UTF-32 (\u0000\uFEFF)
        var rawText = te.target.result
          .replace(/^\u0000\uFEFF/, '')  // UTF-32 BOM (doit être en premier)
          .replace(/^\uFFFE/, '')        // UTF-16 LE BOM
          .replace(/^\uFEFF/, '');       // UTF-8 BOM

        // T-CSV-09 : Détection header manquant (si toutes les valeurs de la 1ère ligne sont numériques)
        var firstLine = rawText.split('\n')[0] || '';
        var separator = (firstLine.match(/;/) ? ';' : (firstLine.match(/\t/) ? '\t' : ','));
        var firstCells = firstLine.split(separator).map(function(c) { return c.trim().replace(/"/g, ''); });
        var allNumeric = firstCells.length > 0 && firstCells.every(function(c) {
          return c !== '' && !isNaN(parseFloat(c.replace(/[\s,]/g, '')));
        });

        Papa.parse(file, {
          header: !allNumeric,  // Pas de header si première ligne = nombres
          dynamicTyping: false, // On gère nous-mêmes (T-CSV-12 : "1 234,56")
          skipEmptyLines: true,
          encoding: 'UTF-8',
          complete: function(results) {
            if (results.errors && results.errors.length > 0) {
              console.warn('[FileManager] Avertissements CSV:', results.errors);
            }
            var headers, rows;
            if (allNumeric) {
              // T-CSV-09 : Générer headers "Colonne1", "Colonne2"...
              var colCount = (results.data[0] || []).length;
              headers = Array.from({ length: colCount }, function(_, i) { return 'Colonne' + (i + 1); });
              rows = results.data.map(function(row) {
                var obj = {};
                headers.forEach(function(h, i) { obj[h] = row[i] !== undefined ? String(row[i]) : ''; });
                return obj;
              });
            } else {
              headers = results.meta.fields || [];
              rows = results.data;
            }
            // T-CSV-12 : Nettoyer les nombres formatés dans toutes les valeurs
            // "1 234,56" → "1234.56", "1 234" → "1234"
            rows = rows.map(function(row) {
              var cleaned = {};
              headers.forEach(function(h) {
                var val = String(row[h] !== undefined && row[h] !== null ? row[h] : '').trim();
                // Supprimer espace-milliers + remplacer virgule décimale par point
                var numVal = val.replace(/\s/g, '').replace(/,(\d{2})$/, '.$1');
                // Si le résultat ressemble à un nombre propre, le garder nettoyé
                cleaned[h] = (!isNaN(parseFloat(numVal)) && numVal !== '' && /^-?[\d.]+$/.test(numVal))
                  ? numVal : val;
              });
              return cleaned;
            });
            resolve({ headers: headers, rows: rows });
          },
          error: function(err) { reject(new Error('Erreur parsing CSV : ' + err.message)); }
        });
      };
      textReader.onerror = function() { reject(new Error('Erreur lecture CSV')); };
      textReader.readAsText(file, 'UTF-8');
    });
  }

  async _parseTXT(file) {
    return new Promise(function(resolve, reject) {
      var reader = new FileReader();
      reader.onload = function(e) {
        try {
          // T-TXT-06 : Supprimer le BOM UTF-8 (ï»¿ / \uFEFF) en début de fichier
          var content = e.target.result.replace(/^\uFEFF/, '');
          var lines = content.split('\n').map(function(l) { return l.trim(); }).filter(function(l) { return l.length > 0; });

          // Ignorer les lignes de décoration (uniquement =, -, |, +, espaces)
          var dataLines = lines.filter(function(l) { return !/^[=\-|+\s]+$/.test(l); });

          if (dataLines.length === 0) {
            resolve({ headers: ['contenu'], rows: [] });
            return;
          }

          // Détecter le séparateur dominant
          var separators = ['|', '\t', ';', ','];
          var bestSep = null;
          var bestCount = 0;
          separators.forEach(function(sep) {
            var count = dataLines.reduce(function(acc, l) { return acc + (l.split(sep).length - 1); }, 0);
            if (count > bestCount) { bestCount = count; bestSep = sep; }
          });

          // Pas de séparateur → retourner comme texte brut
          if (!bestSep || bestCount === 0) {
            resolve({ headers: ['contenu'], rows: dataLines.map(function(l) { return { contenu: l }; }) });
            return;
          }

          // Première ligne de données (avec séparateur, non décorée)
          var headerLineIdx = dataLines.findIndex(function(l) {
            return l.includes(bestSep) && !/^[\-|+\s]+$/.test(l);
          });
          if (headerLineIdx === -1) {
            resolve({ headers: [], rows: [], rowCount: 0 });
            return;
          }

          // Parser les headers — nettoyer les espaces autour du séparateur
          var rawHeaders = dataLines[headerLineIdx].split(bestSep).map(function(h) { return h.trim(); });
          // Si séparateur '|' : enlever les cellules vides en début/fin
          if (bestSep === '|') {
            if (rawHeaders[0] === '') rawHeaders.shift();
            if (rawHeaders[rawHeaders.length - 1] === '') rawHeaders.pop();
          }
          var headers = rawHeaders.filter(function(h) { return h.length > 0; });

          // Parser les lignes de données (ignorer les lignes de tirets ----)
          var rows = dataLines
            .slice(headerLineIdx + 1)
            .filter(function(l) { return l.includes(bestSep) && !/^[\-|+\s]+$/.test(l); })
            .map(function(l) {
              var cells = l.split(bestSep).map(function(c) { return c.trim(); });
              // Si séparateur '|' : enlever les cellules vides en début/fin
              if (bestSep === '|') {
                if (cells[0] === '') cells.shift();
                if (cells[cells.length - 1] === '') cells.pop();
              }
              var row = {};
              headers.forEach(function(h, i) {
                var val = (cells[i] !== undefined ? cells[i] : '').trim();
                // Nettoyer les virgules dans les nombres (12,000 → 12000)
                var numClean = val.replace(/,/g, '');
                row[h] = (!isNaN(parseFloat(numClean)) && numClean !== '') ? numClean : val;
              });
              return row;
            })
            .filter(function(row) { return Object.values(row).some(function(v) { return v !== ''; }); });

          resolve({ headers: headers, rows: rows });
        } catch (err) {
          reject(new Error('Erreur parsing TXT : ' + err.message));
        }
      };
      reader.onerror = function() { reject(new Error('Erreur lecture fichier')); };
      reader.readAsText(file, 'UTF-8');
    });
  }

  async _parseExcel(file) {
    return new Promise(function(resolve, reject) {
      var reader = new FileReader();
      reader.onload = function(e) {
        try {
          // BUG #3 fix : cellDates:false + raw:true évite que SheetJS convertisse
          // les nombres (ex: Salaire=12000) en objets Date JavaScript
          var workbook = XLSX.read(e.target.result, { type: 'array', cellDates: false, raw: true });
          var firstSheet = workbook.Sheets[workbook.SheetNames[0]];
          var rows = XLSX.utils.sheet_to_json(firstSheet, {
            header: 1,
            defval: null,
            raw: true,
            blankrows: false
          });
          if (rows.length < 2) {
            reject(new Error('Fichier Excel vide ou sans données'));
            return;
          }
          var headers = rows[0].map(function(h) { return String(h || '').trim(); });
          var dataRows = rows.slice(1)
            .filter(function(row) { return row.some(function(c) { return c !== null && c !== undefined && c !== ''; }); })
            .map(function(row) {
              var obj = {};
              headers.forEach(function(h, i) {
                var cell = (row[i] !== undefined && row[i] !== null) ? row[i] : '';
                // Si la cellule est un number natif (ex: 12000, 44927...)
                if (typeof cell === 'number') {
                  // Détecter serial Excel de date : plage 25000–70000 ET header contenant date/mois/an
                  var isDateHeader = /date|ann[ée]e?|mois|month|year|time/i.test(h);
                  if (isDateHeader && cell > 25000 && cell < 70000) {
                    var d = new Date(Math.round((cell - 25569) * 86400 * 1000));
                    obj[h] = d.toLocaleDateString('fr-FR');
                  } else {
                    obj[h] = String(cell);
                  }
                  return;
                }
                // String → nettoyer séparateurs milliers et décimales
                var str = String(cell).trim();
                var cleaned = str.replace(/\s/g, '').replace(/,(\d{1,2})$/, '.$1');
                obj[h] = (!isNaN(parseFloat(cleaned)) && cleaned !== '') ? cleaned : str;
              });
              return obj;
            });

          // BUG #9 fix : exclure les lignes de total/résumé en bas du tableau
          dataRows = dataRows.filter(function(row) {
            var firstVal = String(row[headers[0]] || '').trim();
            return !/^(total|totaux|somme|sum|grand total|sous-total|subtotal|moyenne|mean|résumé|summary)$/i.test(firstVal);
          });

          resolve({ headers: headers, rows: dataRows });
        } catch (err) {
          reject(new Error('Erreur lecture Excel : ' + err.message));
        }
      };
      reader.onerror = function() { reject(new Error('Erreur lecture fichier')); };
      reader.readAsArrayBuffer(file);
    });
  }

  async _parseJSON(file) {
    var self = this;
    return new Promise(function(resolve, reject) {
      var reader = new FileReader();
      reader.onload = function(e) {
        try {
          var text = e.target.result.replace(/^\uFEFF/, ''); // BOM strip
          var parsed;

          // T-JSON-05 : Tenter NDJSON (une ligne = un objet JSON)
          if (text.trim().charAt(0) !== '[' && text.trim().charAt(0) !== '{') {
            resolve({ headers: [], rows: [] });
            return;
          }
          // Essayer d'abord le JSON standard
          try {
            parsed = JSON.parse(text);
          } catch (_e) {
            // Fallback NDJSON : chaque ligne est un objet JSON séparé
            var ndjsonLines = text.split('\n')
              .map(function(l) { return l.trim(); })
              .filter(function(l) { return l.length > 0 && l.charAt(0) === '{'; });
            if (ndjsonLines.length > 0) {
              var ndjsonArr = ndjsonLines.map(function(l) {
                try { return JSON.parse(l); } catch(e2) { return null; }
              }).filter(Boolean);
              resolve(self._normalizeJSONArray(ndjsonArr));
              return;
            }
            throw new Error('JSON invalide');
          }

          var result;
          if (Array.isArray(parsed)) {
            result = self._normalizeJSONArray(parsed);
          } else if (typeof parsed === 'object' && parsed !== null) {
            // Stratégie : trouver le premier array dans les clés
            var arrayKey = Object.keys(parsed).find(function(k) { return Array.isArray(parsed[k]); });
            if (arrayKey) {
              result = self._normalizeJSONArray(parsed[arrayKey]);
            } else {
              result = self._normalizeJSONArray([parsed]);
            }
          } else {
            result = { headers: [], rows: [] };
          }
          resolve(result);
        } catch (err) {
          reject(new Error('JSON invalide : ' + err.message));
        }
      };
      reader.onerror = function() { reject(new Error('Erreur lecture fichier')); };
      reader.readAsText(file, 'UTF-8');
    });
  }

  /**
   * Aplatit un objet JSON imbriqué en utilisant la notation "parent.enfant"
   * T-JSON-03 : {"nom":"X", "adresse": {"ville":"Casa"}} → {"nom":"X", "adresse.ville":"Casa"}
   */
  _flattenObject(obj, prefix) {
    prefix = prefix || '';
    var result = {};
    for (var key in obj) {
      if (!Object.prototype.hasOwnProperty.call(obj, key)) continue;
      var newKey = prefix ? prefix + '.' + key : key;
      var val = obj[key];
      if (val !== null && typeof val === 'object' && !Array.isArray(val)) {
        // Objet imbriqué → aplatir récursivement
        var nested = this._flattenObject(val, newKey);
        for (var nk in nested) {
          if (Object.prototype.hasOwnProperty.call(nested, nk)) result[nk] = nested[nk];
        }
      } else if (Array.isArray(val)) {
        // Tableau → convertir en string JSON (ex: [1,2,3] → "[1,2,3]")
        result[newKey] = JSON.stringify(val);
      } else {
        result[newKey] = val;
      }
    }
    return result;
  }

  _normalizeJSONArray(arr) {
    if (!arr || arr.length === 0) return { headers: [], rows: [] };
    var self = this;

    // Aplatir tous les objets (T-JSON-03 : nested → dot notation)
    var flatArr = arr
      .filter(function(item) { return typeof item === 'object' && item !== null; })
      .map(function(item) { return self._flattenObject(item); });

    // Collecter tous les headers depuis toutes les lignes (pas seulement la première)
    var headersSet = new Set();
    flatArr.forEach(function(item) {
      Object.keys(item).forEach(function(k) { headersSet.add(k); });
    });
    var headers = Array.from(headersSet);

    var rows = flatArr.map(function(item) {
      var row = {};
      headers.forEach(function(h) {
        var raw = item[h];
        // T-JSON-04 : boolean → "true"/"false", null → ''
        var val = (raw === null || raw === undefined) ? '' : String(raw).trim();
        // Nettoyer les nombres avec virgules
        var cleaned = val.replace(/,/g, '');
        row[h] = (!isNaN(parseFloat(cleaned)) && cleaned !== '') ? cleaned : val;
      });
      return row;
    });

    return { headers: headers, rows: rows };
  }

  _processData(name, rawData, ext) {
    var headers = rawData.headers;
    var rows = rawData.rows;
    var columnTypes = {};
    var stats = {};
    var self = this;

    headers.forEach(function(header) {
      var values = rows.map(function(r) { return r[header]; })
                       .filter(function(v) { return v !== null && v !== undefined && v !== ''; });
      columnTypes[header] = self._detectType(values);

      if (columnTypes[header] === 'number') {
        var nums = values.map(Number).filter(function(n) { return !isNaN(n); });
        stats[header] = self._calcNumericStats(nums);
      } else if (columnTypes[header] === 'string') {
        var unique = new Set(values.map(String));
        stats[header] = {
          type: 'categorial',
          uniqueCount: unique.size,
          mostFrequent: self._getMostFrequent(values.map(String))
        };
      }
    });

    return {
      name: name,
      ext: ext,
      headers: headers,
      rows: rows,
      rowCount: rows.length,
      columnTypes: columnTypes,
      stats: stats,
      loadedAt: new Date().toISOString()
    };
  }

  _detectType(values) {
    if (values.length === 0) return 'unknown';
    var numCount = values.filter(function(v) { return !isNaN(Number(v)) && v !== ''; }).length;
    if (numCount / values.length > 0.8) return 'number';
    var dateCount = values.filter(function(v) { return !isNaN(Date.parse(String(v))); }).length;
    if (dateCount / values.length > 0.8) return 'date';
    return 'string';
  }

  _calcNumericStats(nums) {
    if (nums.length === 0) return {};
    var sorted = nums.slice().sort(function(a, b) { return a - b; });
    var sum = nums.reduce(function(a, b) { return a + b; }, 0);
    var mean = sum / nums.length;
    var q1 = sorted[Math.floor(sorted.length * 0.25)];
    var median = sorted[Math.floor(sorted.length * 0.5)];
    var q3 = sorted[Math.floor(sorted.length * 0.75)];
    return {
      type: 'numeric',
      count: nums.length,
      sum: Math.round(sum * 100) / 100,
      mean: Math.round(mean * 100) / 100,
      min: sorted[0],
      max: sorted[sorted.length - 1],
      q1: q1, median: median, q3: q3,
      stdDev: Math.round(Math.sqrt(nums.reduce(function(a, v) { return a + Math.pow(v - mean, 2); }, 0) / nums.length) * 100) / 100
    };
  }

  _getMostFrequent(arr) {
    var freq = {};
    arr.forEach(function(v) { freq[v] = (freq[v] || 0) + 1; });
    return Object.entries(freq).sort(function(a, b) { return b[1] - a[1]; }).slice(0, 3).map(function(e) { return e[0] + '(' + e[1] + ')'; }).join(', ');
  }

  removeFile(name) {
    this.files.delete(name);
    if (this.onFileRemoved) this.onFileRemoved(name);
  }

  getAllFiles() {
    return Array.from(this.files.values());
  }

  getFile(name) {
    return this.files.get(name);
  }

  clearAll() {
    this.files.clear();
  }
}
