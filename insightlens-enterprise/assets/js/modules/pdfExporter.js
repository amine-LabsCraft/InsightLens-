// InsightLens Enterprise v2.0 — PDFExporter (NO ES6 modules)
// Bug fix: jsPDF namespace — handle both window.jspdf.jsPDF and window.jsPDF
// Bug fix: html2canvas — canvas must be in DOM before export

class PDFExporter {
  constructor(dataEngine) {
    this.dataEngine = dataEngine;
  }

  _getJsPDF() {
    if (window.jspdf && window.jspdf.jsPDF) return window.jspdf.jsPDF;
    if (window.jsPDF) return window.jsPDF;
    if (typeof jspdf !== 'undefined' && jspdf.jsPDF) return jspdf.jsPDF;
    console.error('[PDFExporter] jsPDF non disponible');
    return null;
  }

  async exportReport(filesData, conversation, charts) {
    var jsPDFClass = this._getJsPDF();
    var doc = new jsPDFClass({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    var pageW = doc.internal.pageSize.getWidth();
    var pageH = doc.internal.pageSize.getHeight();
    var margin = 15;
    var contentW = pageW - 2 * margin;
    var y = margin;
    var self = this;

    function addPage() {
      doc.addPage();
      doc.setFillColor(10, 12, 20);
      doc.rect(0, 0, pageW, pageH, 'F');
      y = margin;
      self._addPageHeader(doc, pageW, margin);
      y = 35;
    }

    function checkY(needed) {
      if (!needed) needed = 20;
      if (y + needed > pageH - margin) addPage();
    }

    // ── Cover page ──
    doc.setFillColor(10, 12, 20);
    doc.rect(0, 0, pageW, pageH, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(28);
    doc.setTextColor(108, 99, 255);
    doc.text('InsightLens', pageW / 2, 60, { align: 'center' });
    doc.setFontSize(14);
    doc.setTextColor(241, 245, 249);
    doc.text('Enterprise v2.0 — Rapport d\'analyse', pageW / 2, 72, { align: 'center' });
    doc.setFontSize(10);
    doc.setTextColor(148, 163, 184);
    doc.text(
      'Généré le ' + new Date().toLocaleDateString('fr-FR', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }),
      pageW / 2, 85, { align: 'center' }
    );
    doc.text('Données 100% confinées — Aucune transmission externe', pageW / 2, 92, { align: 'center' });

    if (filesData && filesData.length > 0) {
      doc.setFontSize(11);
      doc.setTextColor(108, 99, 255);
      doc.text('Sources de données :', pageW / 2, 115, { align: 'center' });
      filesData.forEach(function(f, i) {
        doc.setFontSize(10);
        doc.setTextColor(241, 245, 249);
        doc.text('• ' + f.name + ' (' + f.rowCount + ' lignes, ' + f.headers.length + ' colonnes)', pageW / 2, 124 + i * 7, { align: 'center' });
      });
    }

    // ── Stats page ──
    doc.addPage();
    doc.setFillColor(10, 12, 20);
    doc.rect(0, 0, pageW, pageH, 'F');
    y = margin;
    this._addPageHeader(doc, pageW, margin);
    y = 35;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(108, 99, 255);
    doc.text('Résumé des données', margin, y);
    y += 8;

    if (filesData) {
      filesData.forEach(function(file) {
        checkY(40);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.setTextColor(241, 245, 249);
        doc.text('Fichier : ' + file.name, margin, y);
        y += 6;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(148, 163, 184);
        doc.text(file.rowCount + ' lignes · ' + file.headers.length + ' colonnes', margin + 5, y);
        y += 5;
        doc.text('Colonnes : ' + file.headers.join(', '), margin + 5, y, { maxWidth: contentW - 5 });
        y += 10;
        var numericCols = file.headers.filter(function(h) { return file.columnTypes[h] === 'number'; });
        numericCols.slice(0, 5).forEach(function(col) {
          checkY(10);
          var s = file.stats[col];
          if (!s || s.type !== 'numeric') return;
          doc.text(col + ': min=' + s.min + ' · max=' + s.max + ' · moy=' + s.mean, margin + 8, y, { maxWidth: contentW - 8 });
          y += 5;
        });
        y += 5;
      });
    }

    // ── Conversation page ──
    if (conversation && conversation.length > 0) {
      addPage();
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.setTextColor(108, 99, 255);
      doc.text('Historique de l\'analyse', margin, y);
      y += 10;
      conversation.filter(function(m) { return m.role === 'user' || m.role === 'assistant'; })
        .slice(-10)
        .forEach(function(msg) {
          checkY(20);
          if (msg.role === 'user') {
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(9);
            doc.setTextColor(165, 180, 252);
            doc.text('Question :', margin, y);
            y += 5;
            doc.setFont('helvetica', 'normal');
            doc.setTextColor(241, 245, 249);
            var lines = doc.splitTextToSize(msg.content || '', contentW - 5);
            doc.text(lines, margin + 5, y);
            y += lines.length * 4 + 3;
          } else {
            var cleanText = (msg.content || '')
              .replace(/\[CHART:[^\]]+\]/g, '[Graphique]')
              .replace(/\[METRIC:[^\]]+\]/g, '')
              .replace(/\[SUGGEST:[^\]]+\]/g, '')
              .trim();
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(9);
            doc.setTextColor(16, 185, 129);
            doc.text('Analyse InsightLens :', margin, y);
            y += 5;
            doc.setFont('helvetica', 'normal');
            doc.setTextColor(148, 163, 184);
            var aLines = doc.splitTextToSize(cleanText.substring(0, 800), contentW - 5);
            doc.text(aLines, margin + 5, y);
            y += aLines.length * 4 + 6;
          }
        });
    }

    // ── Chart pages ──
    // Collecter tous les canvas AVANT génération PDF
    const chartCanvases = [...document.querySelectorAll('canvas[id^="chart-"], .chart-canvas-wrap canvas, .chart-container canvas')];

    if (chartCanvases.length > 0) {
      for (const canvas of chartCanvases) {
        try {
          // Attendre que Chart.js finisse de rendre
          await new Promise(resolve => setTimeout(resolve, 500));

          // Dimensions fixes pour capture correcte
          const origW = canvas.style.width;
          const origH = canvas.style.height;

          const jsPDFLib = this._getJsPDF();
          if (!jsPDFLib) continue;

          doc.addPage();
          doc.setFillColor(10, 12, 20);
          doc.rect(0, 0, pageW, pageH, 'F');
          y = margin;
          this._addPageHeader(doc, pageW, margin);
          y = 35;

          // Utiliser toDataURL directement sur le canvas Chart.js
          let imgData = null;
          try {
            imgData = canvas.toDataURL('image/png', 1.0);
          } catch (e) {
            console.warn('[PDFExporter] toDataURL échoué, tentative html2canvas:', e);
            if (typeof html2canvas !== 'undefined') {
              try {
                const captured = await html2canvas(canvas.closest('.chart-wrapper') || canvas, {
                  backgroundColor: '#1C2035',
                  scale: 2,
                  useCORS: true,
                  allowTaint: true,
                  logging: false
                });
                imgData = captured.toDataURL('image/png');
              } catch (e2) {
                console.warn('[PDFExporter] html2canvas échoué:', e2);
              }
            }
          }

          if (imgData && imgData !== 'data:,') {
            const imgW = contentW;
            const aspectRatio = canvas.height / (canvas.width || 1);
            const imgH = Math.min(imgW * aspectRatio, pageH - y - margin - 10);
            doc.addImage(imgData, 'PNG', margin, y, imgW, imgH > 0 ? imgH : 80);
            y += (imgH > 0 ? imgH : 80) + 8;
          }

          canvas.style.width = origW;
          canvas.style.height = origH;
        } catch (err) {
          console.warn('[PDFExporter] Erreur export graphique:', err);
        }
      }
    }

    // ── Page footers ──
    var totalPages = doc.internal.getNumberOfPages();
    for (var pi = 1; pi <= totalPages; pi++) {
      doc.setPage(pi);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(71, 85, 105);
      doc.text(
        'InsightLens Enterprise v2.0 — Confidentiel — Page ' + pi + '/' + totalPages,
        pageW / 2, pageH - 8, { align: 'center' }
      );
    }

    var fileName = 'insightlens-rapport-' + new Date().toISOString().split('T')[0] + '.pdf';
    doc.save(fileName);
    return fileName;
  }

  _addPageHeader(doc, pageW, margin) {
    doc.setFillColor(10, 12, 20);
    doc.rect(0, 0, pageW, 25, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(108, 99, 255);
    doc.text('InsightLens Enterprise', margin, 16);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(new Date().toLocaleDateString('fr-FR'), pageW - margin, 16, { align: 'right' });
  }
}
