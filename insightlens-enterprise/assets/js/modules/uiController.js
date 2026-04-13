// InsightLens Enterprise v2.0 — UIController (NO ES6 modules)
// Bug fix: CSS.escape replaced by escapeCSSId helper
// Bug fix: avatar shows "IL" text instead of brain icon
// OLLAMA_STATUS is a global from constants.js

// Bug 2 fix: CSS.escape replacement
function escapeCSSId(str) {
  return str.replace(/[^\w-]/g, '_');
}

class UIController {
  constructor() {
    this.elements = {};
    this._initElements();
  }

  _initElements() {
    var g = function(id) { return document.getElementById(id); };
    this.elements = {
      ollamaStatusDot:    g('ollama-status-dot'),
      ollamaStatusText:   g('ollama-status-text'),
      modelSelector:      g('model-selector'),
      modelBadge:         g('model-badge'),
      fileDropZone:       g('file-drop-zone'),
      fileInput:          g('file-input'),
      fileList:           g('file-list'),
      fileCount:          g('file-count'),
      chatContainer:      g('chat-container'),
      chatInput:          g('chat-input'),
      sendBtn:            g('send-btn'),
      stopBtn:            g('stop-btn'),
      clearBtn:           g('clear-btn'),
      exportPdfBtn:       g('export-pdf-btn'),
      exportSessionBtn:   g('export-session-btn'),
      settingsPanel:      g('settings-panel'),
      ollamaUrlInput:     g('ollama-url-input'),
      ollamaModelInput:   g('ollama-model-input'),
      temperatureSlider:  g('temperature-slider'),
      temperatureValue:   g('temperature-value'),
      welcomeMessage:     g('welcome-message'),
      noFileMessage:      g('no-file-message')
    };
  }

  updateOllamaStatus(status, modelName) {
    modelName = modelName || '';
    var dot  = this.elements.ollamaStatusDot;
    var text = this.elements.ollamaStatusText;
    var badge = this.elements.modelBadge;

    if (!dot) return;

    // Reset classes
    dot.className = 'status-dot';

    if (status === OLLAMA_STATUS.CONNECTED) {
      dot.classList.add('connected');
      if (text) text.textContent = 'Ollama connecté' + (modelName ? ' — ' + modelName : '');
      if (badge) badge.textContent = modelName;
    } else if (status === OLLAMA_STATUS.CONNECTING) {
      dot.classList.add('connecting');
      if (text) text.textContent = 'Connexion Ollama...';
    } else if (status === OLLAMA_STATUS.DISCONNECTED) {
      dot.classList.add('disconnected');
      if (text) text.textContent = 'Ollama hors ligne';
      this._showOllamaGuide();
    } else {
      dot.classList.add('error');
      if (text) text.textContent = 'Erreur Ollama';
    }
  }

  _showOllamaGuide() {
    if (document.getElementById('ollama-guide-msg')) return;
    var guide = document.createElement('div');
    guide.id = 'ollama-guide-msg';
    guide.className = 'message-item message-system';
    guide.innerHTML =
      '<div class="ollama-guide">'
      + '<div class="guide-title"><i class="fas fa-exclamation-triangle"></i> Ollama non détecté</div>'
      + '<p style="font-size:13px;color:var(--text-secondary);margin-bottom:12px;">Installez et démarrez Ollama pour utiliser InsightLens.</p>'
      + '<div class="guide-steps">'
      + '<div class="guide-step"><span class="step-num">1</span><span>Télécharger : <code>ollama.com/download</code></span></div>'
      + '<div class="guide-step"><span class="step-num">2</span><span>Installer : <code>ollama pull llama3.2:3b</code></span></div>'
      + '<div class="guide-step"><span class="step-num">3</span><span>Démarrer : <code>ollama serve</code></span></div>'
      + '</div>'
      + '<div class="guide-actions"><button class="btn btn-primary btn-sm" id="retry-ollama-btn"><i class="fas fa-sync"></i> Réessayer</button></div>'
      + '</div>';
    if (this.elements.chatContainer) this.elements.chatContainer.appendChild(guide);
  }

  addFileToList(fileData) {
    var fileList     = this.elements.fileList;
    var fileCount    = this.elements.fileCount;
    var noFileMsg    = this.elements.noFileMessage;
    if (!fileList) return;

    if (noFileMsg) noFileMsg.style.display = 'none';

    // Bug 2 fix: use escapeCSSId instead of CSS.escape
    var safeId = 'file-item-' + escapeCSSId(fileData.name);
    var existing = document.getElementById(safeId);
    if (existing) existing.remove();

    var nc = Object.entries(fileData.columnTypes)
      .filter(function(e) { return e[1] === 'number'; }).length;

    var ext = (fileData.ext || '.csv').replace('.', '').toLowerCase();
    var iconClass = 'file-icon-' + ext;

    var item = document.createElement('div');
    item.className = 'file-item';
    item.id = safeId;
    item.innerHTML =
      '<div class="file-item-header">'
      + '<div class="file-icon ' + iconClass + '"><i class="fas fa-file-alt"></i></div>'
      + '<div class="file-info">'
      + '<div class="file-name" title="' + this._escapeHtml(fileData.name) + '">' + this._escapeHtml(fileData.name) + '</div>'
      + '<div class="file-meta">' + fileData.rowCount.toLocaleString('fr-FR') + ' lignes &middot; ' + nc + ' num. &middot; ' + (fileData.headers.length - nc) + ' text.</div>'
      + '</div>'
      + '<button class="btn-remove-file" data-filename="' + this._escapeAttr(fileData.name) + '" title="Supprimer"><i class="fas fa-times"></i></button>'
      + '</div>'
      + '<div class="file-tags">'
      + '<span class="file-tag">' + nc + ' col. num.</span>'
      + '<span class="file-tag tag-success">&#10003; Chargé</span>'
      + '</div>';

    fileList.appendChild(item);
    if (fileCount) fileCount.textContent = fileList.querySelectorAll('.file-item').length;
  }

  removeFileFromList(name) {
    var safeId = 'file-item-' + escapeCSSId(name);
    var item = document.getElementById(safeId);
    if (item) item.remove();
    var fileList  = this.elements.fileList;
    var fileCount = this.elements.fileCount;
    var noFileMsg = this.elements.noFileMessage;
    var remaining = fileList ? fileList.querySelectorAll('.file-item').length : 0;
    if (fileCount) fileCount.textContent = remaining;
    if (remaining === 0 && noFileMsg) noFileMsg.style.display = '';
  }

  addUserMessage(text) {
    var msg = document.createElement('div');
    msg.className = 'message-item message-user';
    msg.innerHTML =
      '<div class="message-avatar msg-avatar-user"><i class="fas fa-user"></i></div>'
      + '<div class="message-bubble">'
      + '<div class="message-text">' + this._escapeHtml(text) + '</div>'
      + '<div class="message-time">' + this._formatTime() + '</div>'
      + '</div>';
    this._appendToChat(msg);
    return msg;
  }

  createStreamingMessage() {
    var msg = document.createElement('div');
    msg.className = 'message-item message-assistant streaming';
    // Avatar shows "IL" as text (InsightLens)
    msg.innerHTML =
      '<div class="message-avatar" style="border-radius:50%;background:var(--accent-primary);color:white;font-size:11px;font-weight:600;font-family:var(--font-display);">IL</div>'
      + '<div class="message-bubble">'
      + '<div class="message-text" id="streaming-text-' + Date.now() + '"></div>'
      + '<span class="streaming-cursor"></span>'
      + '<div class="message-time">' + this._formatTime() + '</div>'
      + '</div>';
    this._appendToChat(msg);
    this._showStopButton(true);
    return msg;
  }

  finalizeStreamingMessage(messageEl) {
    if (!messageEl) return;
    messageEl.classList.remove('streaming');
    var cursor = messageEl.querySelector('.streaming-cursor');
    if (cursor) cursor.remove();
    this._showStopButton(false);
  }

  showOllamaError(messageEl, error) {
    if (!messageEl) return;
    messageEl.classList.remove('streaming');
    var textEl = messageEl.querySelector('.message-text, [id^="streaming-text"]');
    if (textEl) {
      textEl.innerHTML =
        '<div class="error-msg"><i class="fas fa-exclamation-circle"></i> Erreur Ollama : '
        + this._escapeHtml((error && error.message) ? error.message : 'Connexion impossible')
        + '</div>';
    }
    var cursor = messageEl.querySelector('.streaming-cursor');
    if (cursor) cursor.remove();
    this._showStopButton(false);
  }

  addSystemMessage(text, type) {
    type = type || 'info';
    var msg = document.createElement('div');
    msg.className = 'message-item message-system message-' + type;
    var icon = type === 'error' ? 'times-circle' : 'info-circle';
    msg.innerHTML = '<div class="system-text"><i class="fas fa-' + icon + '"></i> ' + this._escapeHtml(text) + '</div>';
    this._appendToChat(msg);
  }

  renderMetricsRow(metrics, parentEl) {
    var row = document.createElement('div');
    row.className = 'metrics-row';
    metrics.forEach(function(m) {
      var card = document.createElement('div');
      card.className = 'metric-card';
      var dc = '';
      if (m.delta && m.delta.charAt(0) === '+') dc = 'positive';
      else if (m.delta && m.delta.charAt(0) === '-') dc = 'negative';
      card.innerHTML =
        '<div class="metric-label">' + m.label + '</div>'
        + '<div class="metric-value">' + m.value + '</div>'
        + '<div class="metric-delta ' + dc + '">' + m.delta + '</div>';
      row.appendChild(card);
    });
    var bubble = parentEl.querySelector('.message-bubble');
    if (bubble) bubble.appendChild(row);
  }

  renderSuggestions(suggestions, parentEl) {
    if (!suggestions || suggestions.length === 0) return;
    var self = this;

    // BUG #2 fix : supprimer les suggestions existantes dans le même message
    if (parentEl) {
      var bubble = parentEl.querySelector('.message-bubble') || parentEl;
      var existing = bubble.querySelector('.suggestions-container');
      if (existing) existing.remove();
    }

    // Dédupliquer et filtrer les suggestions vides/trop courtes
    var seen = {};
    var unique = suggestions.filter(function(s) {
      if (!s || s.trim().length < 10) return false;
      var key = s.toLowerCase().replace(/[?!.,;]/g, '').replace(/\s+/g, ' ').trim();
      if (seen[key]) return false;
      seen[key] = true;
      return true;
    }).slice(0, 3);

    if (unique.length === 0) return;

    var container = document.createElement('div');
    container.className = 'suggestions-container';

    var label = document.createElement('div');
    label.className = 'suggestions-label';
    label.innerHTML = '<i class="fas fa-lightbulb"></i> Questions suggérées';
    container.appendChild(label);

    // Conteneur chips pour wrapping flex
    var chipsWrap = document.createElement('div');
    chipsWrap.className = 'suggestions-chips';
    chipsWrap.style.cssText = 'display:flex;flex-direction:column;gap:6px;';

    unique.forEach(function(s) {
      var btn = document.createElement('button');
      btn.className = 'suggestion-btn';
      btn.textContent = s.trim();
      btn.addEventListener('click', function() {
        var input = self.elements.chatInput;
        if (input) {
          input.value = s.trim();
          input.dispatchEvent(new Event('input'));
          var sendBtn = self.elements.sendBtn;
          if (sendBtn) sendBtn.click();
        }
      });
      chipsWrap.appendChild(btn);
    });

    container.appendChild(chipsWrap);

    // Insérer dans la bulle du message ou directement dans parentEl
    var target = (parentEl && parentEl.querySelector('.message-bubble')) || parentEl;
    if (target) target.appendChild(container);
  }

  _showStopButton(show) {
    var sendBtn = this.elements.sendBtn;
    var stopBtn = this.elements.stopBtn;
    if (sendBtn) sendBtn.style.display = show ? 'none' : '';
    if (stopBtn) stopBtn.style.display = show ? '' : 'none';
  }

  // Bug 8 fix: HTML entities escaped BEFORE markdown rendering
  _escapeHtml(text) {
    if (!text) return '';
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/\n/g, '<br>');
  }

  _escapeAttr(text) {
    if (!text) return '';
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  _renderMarkdown(text) {
    if (!text) return '';
    // Escape d'abord
    let escaped = text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    // Supprimer blocs de code
    escaped = escaped.replace(/```[\w]*\n[\s\S]*?```/g, '');
    escaped = escaped.replace(/``[\w]*[\s\S]*?``/g, '');

    // Parser les tableaux markdown
    escaped = this._parseMarkdownTables(escaped);

    // Markdown standard
    return escaped
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/`([^`]+)`/g, '<code class="inline-code">$1</code>')
      .replace(/^#### (.+)$/gm, '<h4>$1</h4>')
      .replace(/^### (.+)$/gm, '<h4>$1</h4>')
      .replace(/^## (.+)$/gm, '<h3>$1</h3>')
      .replace(/^# (.+)$/gm, '<h3>$1</h3>')
      .replace(/^- (.+)$/gm, '<li>$1</li>')
      .replace(/^• (.+)$/gm, '<li>$1</li>')
      .replace(/(<li>[\s\S]*?<\/li>)/g, (m) => `<ul>${m}</ul>`)
      .replace(/<\/ul>\s*<ul>/g, '')
      .replace(/\n\n+/g, '</p><p>')
      .replace(/\n/g, '<br>');
  }

  _parseMarkdownTables(text) {
    const lines = text.split('\n');
    const result = [];
    let inTable = false;
    let isFirstRow = true;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();

      // Ligne de séparation |---|---| → skip
      if (trimmed.match(/^\|[\s\-\|:]+\|$/) || trimmed.match(/^[\-\s\|:]+$/)) {
        if (inTable) continue;
        continue;
      }

      if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
        if (!inTable) {
          result.push('<div class="data-table-wrapper"><table class="data-table"><thead>');
          inTable = true;
          isFirstRow = true;
        }
        const cells = trimmed.slice(1, -1).split('|').map(c => c.trim());
        if (isFirstRow) {
          result.push('<tr>' + cells.map(c => `<th>${c}</th>`).join('') + '</tr></thead><tbody>');
          isFirstRow = false;
          // Skip separator line if next line is separator
          if (i + 1 < lines.length && lines[i + 1].match(/^\|[\s\-\|:]+\|$/)) {
            i++;
          }
        } else {
          result.push('<tr>' + cells.map(c => `<td>${c}</td>`).join('') + '</tr>');
        }
      } else {
        if (inTable) {
          result.push('</tbody></table></div>');
          inTable = false;
          isFirstRow = true;
        }
        result.push(line);
      }
    }
    if (inTable) result.push('</tbody></table></div>');
    return result.join('\n');
  }

  cleanResponseText(text) {
    return text
      .replace(/```[\w]*\n[\s\S]*?```/g, '')
      .replace(/``[\w]*[\s\S]*?``/g, '')
      .replace(/\[CHART:[^\]]+\]/g, '')
      .replace(/\[METRIC:[^\]]+\]/g, '')
      .replace(/\[SUGGEST:[^\]]+\]/g, '')
      .replace(/^\s*[\r\n]/gm, '\n')
      .trim();
  }

  _formatTime() {
    return new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  }

  toggleSettings() {
    var p = this.elements.settingsPanel;
    if (p) p.classList.toggle('visible');
  }

  updateModelList(models, currentModel) {
    var select = this.elements.modelSelector;
    if (!select) return;
    select.innerHTML = '';
    var list = (models && models.length > 0) ? models : ['llama3.2:3b'];
    list.forEach(function(m) {
      var opt = document.createElement('option');
      opt.value = m;
      opt.textContent = m;
      if (m === currentModel) opt.selected = true;
      select.appendChild(opt);
    });
  }

  showToast(message, type, duration) {
    type = type || 'info';
    duration = duration || 3000;
    var toast = document.createElement('div');
    toast.className = 'toast toast-' + type;
    var iconMap = { success: 'check-circle', error: 'times-circle', warning: 'exclamation-triangle', info: 'info-circle' };
    var icon = iconMap[type] || 'info-circle';
    toast.innerHTML = '<i class="fas fa-' + icon + '"></i><span>' + message + '</span>';
    document.body.appendChild(toast);
    requestAnimationFrame(function() { toast.classList.add('visible'); });
    setTimeout(function() {
      toast.classList.remove('visible');
      setTimeout(function() { if (toast.parentNode) toast.parentNode.removeChild(toast); }, 300);
    }, duration);
  }

  clearChat() {
    var container = this.elements.chatContainer;
    if (!container) return;
    var welcome = document.getElementById('welcome-message');
    if (welcome) {
      welcome.style.display = '';
      container.innerHTML = '';
      container.appendChild(welcome);
    } else {
      container.innerHTML = '';
    }
  }

  // ═══════════════════════════════════════════════════════════════════
  //  AUTO-PROFILING (Amélioration #1)
  // ═══════════════════════════════════════════════════════════════════

  renderAutoProfileMessage(file, numericCols, categoricalCols, dateCols) {
    var msg = document.createElement('div');
    msg.className = 'message-item message-assistant';

    var numList  = numericCols.slice(0, 5).join(', ') || '—';
    var catList  = categoricalCols.slice(0, 5).join(', ') || '—';
    var dateList = dateCols.slice(0, 3).join(', ') || 'aucune';

    msg.innerHTML =
      '<div class="message-avatar" style="border-radius:50%;background:var(--accent-secondary);color:white;font-size:11px;font-weight:600;">IL</div>' +
      '<div class="message-bubble">' +
        '<div class="auto-profile-header">' +
          '<span class="profile-icon">📊</span>' +
          '<strong>Profil automatique — ' + this._escapeHtml(file.name) + '</strong>' +
        '</div>' +
        '<div class="auto-profile-body">' +
          '<div class="profile-stat-row">' +
            '<span class="profile-badge">' + file.rowCount.toLocaleString('fr-FR') + ' lignes</span>' +
            '<span class="profile-badge">' + file.headers.length + ' colonnes</span>' +
            '<span class="profile-badge profile-num">' + numericCols.length + ' num.</span>' +
            '<span class="profile-badge profile-cat">' + categoricalCols.length + ' catég.</span>' +
          '</div>' +
          '<div class="profile-detail"><strong>Numériques :</strong> ' + this._escapeHtml(numList) + '</div>' +
          '<div class="profile-detail"><strong>Catégorielles :</strong> ' + this._escapeHtml(catList) + '</div>' +
          (dateCols.length > 0 ? '<div class="profile-detail"><strong>Dates :</strong> ' + this._escapeHtml(dateList) + '</div>' : '') +
        '</div>' +
        '<div class="message-time">' + this._formatTime() + '</div>' +
      '</div>';

    this._appendToChat(msg);
    return msg;
  }

  // ═══════════════════════════════════════════════════════════════════
  //  DÉTECTION D'ANOMALIES (Amélioration #4)
  // ═══════════════════════════════════════════════════════════════════

  renderAnomalyAlert(anomalies, fileName) {
    if (!anomalies || anomalies.length === 0) return;
    var msg = document.createElement('div');
    msg.className = 'message-item message-system message-warning';

    var items = anomalies.map(function(a) {
      var badge = a.method === 'spike' ? '📈 Pic' : '📊 Stat';
      var ex    = a.outliers[0]
        ? ' (ex: ' + a.outliers[0].value + ' à la ligne ' + (a.outliers[0].index + 2) + ')'
        : '';
      return '<div class="anomaly-item"><strong>' + a.column + '</strong> — ' +
             a.outliers.length + ' valeur(s) aberrante(s) ' +
             '<span class="anomaly-badge">' + badge + '</span>' + ex + '</div>';
    }).join('');

    msg.innerHTML =
      '<div class="anomaly-alert">' +
        '<div class="anomaly-header">' +
          '<span class="anomaly-icon">⚠</span>' +
          '<strong>' + anomalies.length + ' anomalie(s) détectée(s) automatiquement dans ' + this._escapeHtml(fileName || '') + '</strong>' +
        '</div>' +
        '<div class="anomaly-details">' + items + '</div>' +
        '<button class="btn btn-sm btn-secondary" style="margin-top:8px;" ' +
          'onclick="window.insightLens && window.insightLens.chat.processMessage(\'Montre-moi les anomalies en graphique\')">' +
          '<i class="fas fa-chart-bar"></i> Visualiser les anomalies →</button>' +
      '</div>';

    this._appendToChat(msg);
    return msg;
  }

  // ═══════════════════════════════════════════════════════════════════
  //  DASHBOARD GRID (Amélioration #5)
  // ═══════════════════════════════════════════════════════════════════

  createDashboardMessage(count) {
    var msg = document.createElement('div');
    msg.className = 'message-item message-assistant';
    msg.innerHTML =
      '<div class="message-avatar" style="border-radius:50%;background:var(--accent-primary);color:white;font-size:11px;font-weight:600;">IL</div>' +
      '<div class="message-bubble">' +
        '<div class="auto-profile-header"><span class="profile-icon">🗂</span>' +
          '<strong>Dashboard synthétique — ' + (count || '') + ' graphiques</strong>' +
        '</div>' +
        '<div class="dashboard-grid"></div>' +
        '<div class="message-time">' + this._formatTime() + '</div>' +
      '</div>';
    this._appendToChat(msg);
    return msg;
  }

  // ═══════════════════════════════════════════════════════════════════
  //  COMMAND PALETTE (Amélioration #10)
  // ═══════════════════════════════════════════════════════════════════

  toggleCommandPalette() {
    var existing = document.getElementById('command-palette-overlay');
    if (existing) { existing.remove(); return; }
    this.renderCommandPalette();
  }

  renderCommandPalette(commands) {
    var self = this;
    if (!commands) {
      commands = [
        { icon: '🗂',  label: 'Dashboard complet',    shortcut: 'D', action: function() { window.insightLens && window.insightLens.chat.generateSyntheticDashboard(); } },
        { icon: '⚠',   label: 'Détecter anomalies',   shortcut: 'A', action: function() { window.insightLens && window.insightLens.chat.processMessage('Détecte toutes les anomalies dans mes données'); } },
        { icon: '📈',  label: 'Analyser tendances',   shortcut: 'T', action: function() { window.insightLens && window.insightLens.chat.processMessage('Évolution temporelle des données'); } },
        { icon: '🔮',  label: 'Générer prévisions',   shortcut: 'F', action: function() { window.insightLens && window.insightLens.chat.processMessage('Génère des prévisions pour les 3 prochains mois'); } },
        { icon: '📊',  label: 'Résumé statistique',   shortcut: 'S', action: function() { window.insightLens && window.insightLens.chat.processMessage('Donne-moi un résumé statistique complet'); } },
        { icon: '📄',  label: 'Exporter PDF',         shortcut: 'P', action: function() { document.getElementById('export-pdf-btn') && document.getElementById('export-pdf-btn').click(); } },
        { icon: '📑',  label: 'Exporter PPTX',        shortcut: 'X', action: function() { document.getElementById('export-pptx-btn') && document.getElementById('export-pptx-btn').click(); } },
        { icon: '💾',  label: 'Sauvegarder session',  shortcut: 'W', action: function() { window.insightLens && document.getElementById('export-session-btn').click(); } },
        { icon: '🧹',  label: 'Effacer conversation', shortcut: 'E', action: function() { document.getElementById('clear-btn') && document.getElementById('clear-btn').click(); } },
        { icon: '🔁',  label: 'Recharger Ollama',     shortcut: 'R', action: function() { window.insightLens && window.insightLens.ollama.checkHealth(); } }
      ];
    }

    var overlay = document.createElement('div');
    overlay.id = 'command-palette-overlay';
    overlay.className = 'command-palette-overlay';
    overlay.innerHTML =
      '<div class="command-palette">' +
        '<div class="command-palette-header">' +
          '<i class="fas fa-terminal" style="color:var(--accent-primary);margin-right:8px;"></i>' +
          '<input id="cp-search" type="text" placeholder="Rechercher une commande… (Échap pour fermer)" autocomplete="off">' +
          '<span class="cp-hint">Ctrl+K</span>' +
        '</div>' +
        '<div id="cp-list" class="cp-list">' +
          commands.map(function(c, i) {
            return '<div class="cp-item" data-idx="' + i + '">' +
              '<span class="cp-icon">' + c.icon + '</span>' +
              '<span class="cp-label">' + c.label + '</span>' +
              '<span class="cp-shortcut">' + c.shortcut + '</span>' +
            '</div>';
          }).join('') +
        '</div>' +
        '<div class="cp-footer"><kbd>↑↓</kbd> Naviguer · <kbd>Entrée</kbd> Exécuter · <kbd>Échap</kbd> Fermer</div>' +
      '</div>';

    document.body.appendChild(overlay);

    // Fermer au clic sur l'overlay
    overlay.addEventListener('click', function(e) {
      if (e.target === overlay) overlay.remove();
    });

    // Sélection et exécution
    var items = overlay.querySelectorAll('.cp-item');
    var selected = 0;
    function setSelected(idx) {
      items.forEach(function(el, i) { el.classList.toggle('cp-selected', i === idx); });
      selected = idx;
    }
    setSelected(0);

    items.forEach(function(item, idx) {
      item.addEventListener('click', function() {
        overlay.remove();
        var cmd = commands[idx];
        if (cmd && cmd.action) cmd.action();
      });
    });

    // Search filter
    var searchInput = document.getElementById('cp-search');
    if (searchInput) {
      searchInput.focus();
      searchInput.addEventListener('keydown', function(e) {
        if (e.key === 'Escape') { overlay.remove(); return; }
        if (e.key === 'ArrowDown') { setSelected(Math.min(selected + 1, items.length - 1)); return; }
        if (e.key === 'ArrowUp')   { setSelected(Math.max(selected - 1, 0)); return; }
        if (e.key === 'Enter') {
          overlay.remove();
          var cmd = commands[selected];
          if (cmd && cmd.action) cmd.action();
        }
      });
      searchInput.addEventListener('input', function() {
        var q = searchInput.value.toLowerCase();
        items.forEach(function(item, idx) {
          var match = commands[idx].label.toLowerCase().includes(q);
          item.style.display = match ? '' : 'none';
        });
      });
    }
  }

  // Exposer _appendToChat publiquement pour chatEngine
  _appendToChat(el) {
    var container = this.elements.chatContainer;
    if (!container) return;
    var welcome = document.getElementById('welcome-message');
    if (welcome) welcome.style.display = 'none';
    container.appendChild(el);
    container.scrollTop = container.scrollHeight;
  }
}
