// InsightLens Enterprise v2.0 — app.js
// Point d'entrée principal (NO ES6 modules — global classes)
// All modules loaded as plain <script> tags before this file

class InsightLensApp {
  constructor() {
    this.storage      = new StorageManager();
    this.fileManager  = new FileManager();
    this.dataEngine   = new DataEngine(this.fileManager);
    this.ollama       = new OllamaEngine(this._loadOllamaConfig());
    this.ui           = new UIController();
    this.charts       = new ChartEngine(this.dataEngine);
    this.pdfExporter  = new PDFExporter(this.dataEngine);
    this.memory       = (typeof MemoryManager !== 'undefined') ? new MemoryManager() : null;
    this.pptxExporter = (typeof PPTXExporter  !== 'undefined') ? new PPTXExporter()  : null;
    this.chat         = new ChatEngine(this.ollama, this.dataEngine, this.charts, this.ui, this.storage);
    // Injecter la mémoire dans chatEngine
    if (this.memory) this.chat.memory = this.memory;
  }

  _loadOllamaConfig() {
    var saved = this.storage.loadSettings();
    return {
      baseUrl: saved.ollamaUrl || OLLAMA_CONFIG.baseUrl,
      model:   saved.ollamaModel || OLLAMA_CONFIG.model,
      options: Object.assign({}, OLLAMA_CONFIG.options, {
        temperature: (saved.temperature !== undefined) ? saved.temperature : OLLAMA_CONFIG.options.temperature
      })
    };
  }

  async init() {
    applyChartDefaults();
    this._setupFileHandlers();
    this._setupChatHandlers();
    this._setupSettingsHandlers();
    this._setupOllamaCallbacks();

    this.ui.updateOllamaStatus(OLLAMA_STATUS.CONNECTING);
    this.ollama.startPingLoop();
    this._restoreSettings();

    console.log('[InsightLens] v2.0 Ollama Edition initialisée');
  }

  _setupFileHandlers() {
    var self = this;
    var fileDropZone = this.ui.elements.fileDropZone;
    var fileInput    = this.ui.elements.fileInput;

    this.fileManager.onFileAdded = function(fileData) {
      self.ui.addFileToList(fileData);
      self.ui.showToast('✓ ' + fileData.name + ' chargé (' + fileData.rowCount + ' lignes)', 'success');

      // Amélioration #1 : Auto-profiling automatique
      if (self.chat && typeof self.chat.autoProfileFile === 'function') {
        self.chat.autoProfileFile(fileData);
      }

      // Amélioration #4 : Détection d'anomalies automatique
      if (self.dataEngine && typeof self.dataEngine.detectAnomaliesAdvanced === 'function') {
        var anomalies = self.dataEngine.detectAnomaliesAdvanced(fileData);
        if (anomalies.length > 0) {
          self.ui.renderAnomalyAlert(anomalies, fileData.name);
        }
      }

      // Amélioration #3 : Mémoriser le schéma du fichier
      if (self.memory && typeof self.memory.cacheFileSchema === 'function') {
        var numCols = fileData.headers.filter(function(h) { return fileData.columnTypes[h] === 'number'; });
        var catCols = fileData.headers.filter(function(h) { return fileData.columnTypes[h] === 'string'; });
        self.memory.cacheFileSchema(fileData.name, { headers: fileData.headers, numericCols: numCols, categoricalCols: catCols });
      }
    };

    this.fileManager.onFileRemoved = function(name) {
      self.ui.removeFileFromList(name);
      self.ui.showToast(name + ' supprimé', 'info');
    };

    this.fileManager.onError = function(name, msg) {
      self.ui.showToast('Erreur : ' + msg, 'error', 5000);
    };

    if (fileDropZone) {
      fileDropZone.addEventListener('click', function() {
        if (fileInput) fileInput.click();
      });
    }

    // BUG #12 fix : file upload queue — traitement séquentiel pour éviter
    // que plusieurs auto-profilings s'affichent simultanément
    var uploadQueue    = [];
    var isUploading    = false;

    function processNextUpload() {
      if (uploadQueue.length === 0) { isUploading = false; return; }
      isUploading = true;
      var fileList = uploadQueue.shift();
      self.fileManager.processFiles(fileList).then(function() {
        // Délai entre auto-profilings pour éviter le chevauchement visuel
        setTimeout(processNextUpload, 400);
      });
    }

    function enqueueFiles(fileList) {
      if (fileList && fileList.length > 0) {
        uploadQueue.push(Array.from(fileList));
        if (!isUploading) processNextUpload();
      }
    }

    if (fileInput) {
      fileInput.addEventListener('change', function(e) {
        enqueueFiles(e.target.files);
        e.target.value = '';
      });
    }

    if (fileDropZone) {
      fileDropZone.addEventListener('dragover', function(e) {
        e.preventDefault();
        fileDropZone.classList.add('drag-over');
      });
      fileDropZone.addEventListener('dragleave', function() {
        fileDropZone.classList.remove('drag-over');
      });
      fileDropZone.addEventListener('drop', function(e) {
        e.preventDefault();
        fileDropZone.classList.remove('drag-over');
        enqueueFiles(e.dataTransfer.files);
      });
    }

    var fileList = document.getElementById('file-list');
    if (fileList) {
      fileList.addEventListener('click', function(e) {
        var btn = e.target.closest('.btn-remove-file');
        if (btn) self.fileManager.removeFile(btn.dataset.filename);
      });
    }
  }

  _setupChatHandlers() {
    var self = this;
    var chatInput        = this.ui.elements.chatInput;
    var sendBtn          = this.ui.elements.sendBtn;
    var stopBtn          = this.ui.elements.stopBtn;
    var clearBtn         = this.ui.elements.clearBtn;
    var exportPdfBtn     = this.ui.elements.exportPdfBtn;
    var exportSessionBtn = this.ui.elements.exportSessionBtn;

    var sendMessage = async function() {
      var text = chatInput && chatInput.value && chatInput.value.trim();
      if (!text || self.ollama.isGenerating) return;
      chatInput.value = '';
      chatInput.style.height = '';
      await self.chat.processMessage(text);
    };

    if (sendBtn) sendBtn.addEventListener('click', sendMessage);

    if (chatInput) {
      chatInput.addEventListener('keydown', function(e) {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          sendMessage();
        }
      });
      chatInput.addEventListener('input', function() {
        chatInput.style.height = '';
        chatInput.style.height = Math.min(chatInput.scrollHeight, 120) + 'px';
      });
    }

    if (stopBtn) stopBtn.addEventListener('click', function() { self.ollama.stopGeneration(); });

    if (clearBtn) {
      clearBtn.addEventListener('click', function() {
        if (confirm('Effacer toute la conversation ?')) {
          self.chat.clearHistory();
          self.ui.showToast('Conversation effacée', 'info');
        }
      });
    }

    if (exportPdfBtn) {
      exportPdfBtn.addEventListener('click', async function() {
        try {
          self.ui.showToast('Génération du PDF...', 'info', 8000);
          var fileName = await self.pdfExporter.exportReport(
            self.dataEngine.getAllFilesData(),
            self.chat.getHistory(),
            []
          );
          self.ui.showToast('PDF exporté : ' + fileName, 'success');
        } catch (err) {
          self.ui.showToast('Erreur export PDF : ' + err.message, 'error');
        }
      });
    }

    if (exportSessionBtn) {
      exportSessionBtn.addEventListener('click', function() {
        self.storage.exportSession(self.dataEngine.getAllFilesData(), self.chat.getHistory());
        self.ui.showToast('Session exportée', 'success');
      });
    }

    // Amélioration #9 : Export PPTX
    var exportPptxBtn = document.getElementById('export-pptx-btn');
    if (exportPptxBtn) {
      exportPptxBtn.addEventListener('click', async function() {
        if (!self.pptxExporter) {
          self.ui.showToast('PptxGenJS non chargé. Vérifiez la connexion.', 'error');
          return;
        }
        try {
          self.ui.showToast('Génération du PPTX...', 'info', 8000);
          var fileName = await self.pptxExporter.generatePresentation(
            self.dataEngine.getAllFilesData(),
            self.chat.getHistory()
          );
          self.ui.showToast('PPTX exporté : ' + fileName, 'success');
        } catch (err) {
          self.ui.showToast('Erreur export PPTX : ' + err.message, 'error');
        }
      });
    }

    // Dashboard button
    var dashboardBtn = document.getElementById('dashboard-btn');
    if (dashboardBtn) {
      dashboardBtn.addEventListener('click', function() {
        if (self.chat && typeof self.chat.generateSyntheticDashboard === 'function') {
          self.chat.generateSyntheticDashboard();
        }
      });
    }

    // Amélioration #10 : Keyboard shortcuts
    document.addEventListener('keydown', function(e) {
      // Ctrl+K → Command palette
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        self.ui.toggleCommandPalette();
      }
      // Ctrl+Enter → Envoyer message
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        var input = self.ui.elements.chatInput;
        if (input && input.value.trim()) {
          e.preventDefault();
          var text = input.value.trim();
          input.value = '';
          self.chat.processMessage(text);
        }
      }
      // Escape → Fermer overlays
      if (e.key === 'Escape') {
        var cp = document.getElementById('command-palette-overlay');
        if (cp) { cp.remove(); }
      }
    });

    // Import session .insight
    var importSessionInput = document.getElementById('import-session-input');
    var importSessionBtn = document.getElementById('import-session-btn');
    if (importSessionBtn && importSessionInput) {
      importSessionBtn.addEventListener('click', function() { importSessionInput.click(); });
      importSessionInput.addEventListener('change', async function(e) {
        var file = e.target.files[0];
        if (!file) return;
        var result = await self.storage.importSession(file);
        if (result.success) {
          result.messages.forEach(function(msg) {
            if (msg.role === 'user') self.ui.addUserMessage(msg.content);
            // Les messages assistant sont affichés simplement
          });
          self.chat.conversationHistory = result.messages;
          self.ui.showToast('Session importée avec succès', 'success');
        } else {
          self.ui.showToast('Erreur import : ' + result.error, 'error');
        }
        e.target.value = '';
      });
    }

    // Global retry Ollama button
    document.addEventListener('click', function(e) {
      if (e.target.closest('#retry-ollama-btn')) {
        var guide = document.getElementById('ollama-guide-msg');
        if (guide && guide.parentNode) guide.parentNode.removeChild(guide);
        self.ollama.startPingLoop();
      }
    });
  }

  _setupSettingsHandlers() {
    var self = this;

    var settingsBtn = document.getElementById('settings-btn');
    if (settingsBtn) settingsBtn.addEventListener('click', function() { self.ui.toggleSettings(); });

    var closeBtn = document.getElementById('close-settings-btn');
    if (closeBtn) closeBtn.addEventListener('click', function() { self.ui.toggleSettings(); });

    var closeBtn2 = document.getElementById('close-settings-btn-2');
    if (closeBtn2) closeBtn2.addEventListener('click', function() { self.ui.toggleSettings(); });

    var applyBtn = document.getElementById('apply-settings-btn');
    if (applyBtn) {
      applyBtn.addEventListener('click', function() {
        var urlInput   = self.ui.elements.ollamaUrlInput;
        var modelInput = self.ui.elements.ollamaModelInput;
        var tempSlider = self.ui.elements.temperatureSlider;

        var newUrl   = urlInput   && urlInput.value   ? urlInput.value.trim()   : '';
        var newModel = modelInput && modelInput.value ? modelInput.value.trim() : '';
        var newTemp  = parseFloat((tempSlider && tempSlider.value) ? tempSlider.value : '0.3');

        if (newUrl)   self.ollama.setBaseUrl(newUrl);
        if (newModel) self.ollama.setModel(newModel);
        self.ollama.config.options.temperature = newTemp;

        self.storage.saveSettings({
          ollamaUrl:   newUrl   || self.ollama.config.baseUrl,
          ollamaModel: newModel || self.ollama.currentModel,
          temperature: newTemp
        });

        self.ui.showToast('Paramètres sauvegardés', 'success');
        self.ui.toggleSettings();
        self.ollama.checkHealth();
      });
    }

    var tempSlider = this.ui.elements.temperatureSlider;
    var tempValue  = this.ui.elements.temperatureValue;
    if (tempSlider) {
      tempSlider.addEventListener('input', function() {
        if (tempValue) tempValue.textContent = tempSlider.value;
      });
    }

    var refreshModelsBtn = document.getElementById('refresh-models-btn');
    if (refreshModelsBtn) {
      refreshModelsBtn.addEventListener('click', async function() {
        var models = await self.ollama.listModels();
        self.ui.updateModelList(models, self.ollama.currentModel);
        self.ui.showToast(models.length + ' modèle(s) trouvé(s)', 'success');
      });
    }

    var modelSelector = this.ui.elements.modelSelector;
    if (modelSelector) {
      modelSelector.addEventListener('change', function() {
        self.ollama.setModel(modelSelector.value);
      });
    }
  }

  _setupOllamaCallbacks() {
    var self = this;
    this.ollama.onStatusChange = async function(status, model) {
      self.ui.updateOllamaStatus(status, model || self.ollama.currentModel);
      if (status === OLLAMA_STATUS.CONNECTED) {
        var models = await self.ollama.listModels();
        self.ui.updateModelList(models, self.ollama.currentModel);
      }
    };
  }

  _restoreSettings() {
    var settings   = this.storage.loadSettings();
    var urlInput   = this.ui.elements.ollamaUrlInput;
    var modelInput = this.ui.elements.ollamaModelInput;
    var tempSlider = this.ui.elements.temperatureSlider;
    var tempValue  = this.ui.elements.temperatureValue;
    if (urlInput   && settings.ollamaUrl)   urlInput.value   = settings.ollamaUrl;
    if (modelInput && settings.ollamaModel) modelInput.value = settings.ollamaModel;
    if (tempSlider && settings.temperature !== undefined) {
      tempSlider.value = settings.temperature;
      if (tempValue) tempValue.textContent = settings.temperature;
    }
  }
}

// ── Startup ──
document.addEventListener('DOMContentLoaded', async function() {
  var app = new InsightLensApp();
  await app.init();
  window.insightLens = app; // expose for debug

  // ★ v3.0 — Exposer le chatEngine globalement pour les handlers inline
  // Utilisé par window._sendSuggestion et les boutons de suggestions HTML
  window._chatEngine = app.chat;

  // ★ v3.0 — Handler global pour les boutons de suggestions (inline onclick)
  // Appelé par : <button onclick="window._sendSuggestion(this)" data-question="...">
  window._sendSuggestion = function(btnOrQuestion) {
    var question = (typeof btnOrQuestion === 'string')
      ? btnOrQuestion
      : (btnOrQuestion && btnOrQuestion.getAttribute
          ? (btnOrQuestion.getAttribute('data-question') || btnOrQuestion.textContent || '').trim()
          : String(btnOrQuestion || '').trim());
    if (!question) return;
    if (window._chatEngine && typeof window._chatEngine.processMessage === 'function') {
      window._chatEngine.processMessage(question);
    } else if (app.chat) {
      app.chat.processMessage(question);
    }
  };
});
