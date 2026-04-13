// InsightLens Enterprise v3.0 — PPTXExporter (NO ES6 modules)
// Amélioration #9 : Export PowerPoint
// Inspiré de : ChatGPT ADA, Julius AI, Power BI

class PPTXExporter {

  async generatePresentation(filesData, conversation) {
    if (typeof PptxGenJS === 'undefined') {
      throw new Error('PptxGenJS non chargé. Vérifiez votre connexion internet.');
    }

    var pptx = new PptxGenJS();
    pptx.layout = 'LAYOUT_WIDE';

    // ── Slide 1 : Couverture ────────────────────────────────────────────
    var cover = pptx.addSlide();
    cover.background = { color: '0A0C14' };

    cover.addShape(pptx.ShapeType.rect, {
      x: 0, y: 0, w: '100%', h: 0.06, fill: { color: '6C63FF' }
    });

    cover.addText('InsightLens', {
      x: 0.8, y: 1.3, w: 8.4, fontSize: 44, color: '6C63FF', bold: true
    });
    cover.addText('Enterprise v3.0', {
      x: 0.8, y: 2.2, w: 8.4, fontSize: 28, color: 'A5B4FC', bold: false
    });
    cover.addText('Rapport d\'analyse — ' + new Date().toLocaleDateString('fr-FR', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
    }), {
      x: 0.8, y: 3.1, w: 8.4, fontSize: 15, color: '94A3B8'
    });
    cover.addText('Données 100% locales — Aucune transmission externe', {
      x: 0.8, y: 3.7, w: 8.4, fontSize: 11, color: '475569', italic: true
    });

    if (filesData && filesData.length > 0) {
      var srcLines = filesData.map(function(f) {
        return '• ' + f.name + ' — ' + f.rowCount.toLocaleString('fr-FR') + ' lignes, ' + f.headers.length + ' colonnes';
      }).join('\n');
      cover.addText('Sources analysées :', { x: 0.8, y: 4.6, w: 8.4, fontSize: 13, color: '6C63FF', bold: true });
      cover.addText(srcLines, { x: 0.8, y: 5.0, w: 8.4, fontSize: 12, color: 'F1F5F9' });
    }

    // ── Slide résumé stats ──────────────────────────────────────────────
    if (filesData && filesData.length > 0) {
      var statsSlide = pptx.addSlide();
      statsSlide.background = { color: '0A0C14' };
      this._addSlideHeader(pptx, statsSlide, 'Résumé des données');

      var sy = 1.2;
      filesData.forEach(function(f) {
        if (sy > 6.5) return;
        var numCols = f.headers.filter(function(h) { return f.columnTypes[h] === 'number'; });
        var catCols = f.headers.filter(function(h) { return f.columnTypes[h] === 'string'; });
        statsSlide.addText(f.name, { x: 0.5, y: sy, w: 9, fontSize: 14, color: 'A5B4FC', bold: true });
        sy += 0.35;
        statsSlide.addText(
          f.rowCount.toLocaleString('fr-FR') + ' lignes · ' +
          f.headers.length + ' colonnes · ' +
          numCols.length + ' numériques · ' +
          catCols.length + ' catégorielles',
          { x: 0.7, y: sy, w: 8.6, fontSize: 11, color: '94A3B8' }
        );
        sy += 0.3;

        // Stats principales
        numCols.slice(0, 4).forEach(function(col) {
          var s = f.stats[col];
          if (!s || s.type !== 'numeric') return;
          statsSlide.addText(
            col + ' : min=' + s.min + ' · max=' + s.max + ' · moy=' + s.mean,
            { x: 1.0, y: sy, w: 8.3, fontSize: 10, color: '64748B' }
          );
          sy += 0.25;
        });
        sy += 0.2;
      });
    }

    // ── Slides graphiques : 1 graphique par slide ───────────────────────
    var canvases = Array.from(document.querySelectorAll(
      'canvas[id^="chart-"], canvas[id^="dash-"]'
    ));

    for (var ci = 0; ci < canvases.length; ci++) {
      var canvas = canvases[ci];
      try {
        var imgData = canvas.toDataURL('image/png', 1.0);
        if (!imgData || imgData === 'data:,' || imgData.length < 1000) continue;

        // Chercher le titre dans le DOM parent
        var container = canvas.closest('.chart-container') || canvas.closest('.chart-wrapper');
        var titleText = 'Graphique ' + (ci + 1);
        if (container) {
          var titleEl = container.querySelector('.chart-title-text') ||
                        container.querySelector('.chart-title');
          if (titleEl && titleEl.textContent) titleText = titleEl.textContent.trim();
        }

        var chartSlide = pptx.addSlide();
        chartSlide.background = { color: '0A0C14' };
        this._addSlideHeader(pptx, chartSlide, titleText);

        var aspectRatio = canvas.height > 0 ? canvas.height / canvas.width : 0.5;
        var imgW = 9.0;
        var imgH = Math.min(5.2, imgW * aspectRatio);
        chartSlide.addImage({ data: imgData, x: 0.5, y: 0.9, w: imgW, h: imgH });

      } catch (e) {
        console.warn('[PPTXExporter] Erreur capture graphique ' + ci + ':', e);
      }
    }

    // ── Slide insights & conversation ──────────────────────────────────
    var insightSlide = pptx.addSlide();
    insightSlide.background = { color: '0A0C14' };
    this._addSlideHeader(pptx, insightSlide, 'Insights & Recommandations');

    if (conversation && conversation.length > 0) {
      var assistantMsgs = conversation
        .filter(function(m) { return m.role === 'assistant'; })
        .slice(-3);

      var iy = 1.1;
      assistantMsgs.forEach(function(msg) {
        if (iy > 6.5) return;
        var clean = (msg.content || '')
          .replace(/\[CHART:[^\]]+\]/g, '')
          .replace(/\[SUGGEST:[^\]]+\]/g, '')
          .replace(/\[METRIC:[^\]]+\]/g, '')
          .replace(/\*\*/g, '')
          .trim()
          .substring(0, 400);
        if (!clean) return;
        insightSlide.addText(clean, {
          x: 0.5, y: iy, w: 9.2, fontSize: 11, color: '94A3B8', valign: 'top'
        });
        iy += Math.min(2.0, Math.ceil(clean.length / 120) * 0.25 + 0.4);
      });
    } else {
      insightSlide.addText('Aucune conversation enregistrée dans cette session.', {
        x: 0.5, y: 2.5, w: 9, fontSize: 13, color: '475569', italic: true, align: 'center'
      });
    }

    // ── Pied de page sur tous les slides ────────────────────────────────
    var total = pptx.slides.length;
    pptx.slides.forEach(function(slide, idx) {
      slide.addText('InsightLens Enterprise v3.0 — Confidentiel — ' + (idx + 1) + '/' + total, {
        x: 0, y: 7.3, w: '100%', fontSize: 8, color: '1E293B', align: 'center'
      });
    });

    var fileName = 'InsightLens-' + new Date().toISOString().split('T')[0] + '.pptx';
    await pptx.writeFile({ fileName: fileName });
    return fileName;
  }

  _addSlideHeader(pptx, slide, title) {
    slide.addShape(pptx.ShapeType.rect, {
      x: 0, y: 0, w: '100%', h: 0.75, fill: { color: '111827' }
    });
    slide.addText(title, {
      x: 0.5, y: 0.12, w: 9, fontSize: 18, color: 'F1F5F9', bold: true
    });
    slide.addShape(pptx.ShapeType.line, {
      x: 0.5, y: 0.72, w: 9, h: 0, line: { color: '6C63FF', width: 1.5 }
    });
  }
}
