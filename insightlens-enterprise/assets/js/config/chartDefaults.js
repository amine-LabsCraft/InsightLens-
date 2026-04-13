// InsightLens Enterprise v2.0 — Chart.js dark theme defaults (NO ES6 modules)

function applyChartDefaults() {
  if (typeof Chart === 'undefined') return;

  Chart.defaults.color = '#94A3B8';
  Chart.defaults.borderColor = 'rgba(255,255,255,0.06)';
  Chart.defaults.font.family = "'IBM Plex Mono', monospace";
  Chart.defaults.font.size = 11;

  Chart.defaults.plugins.legend.labels.color = '#94A3B8';
  Chart.defaults.plugins.legend.labels.padding = 16;
  Chart.defaults.plugins.legend.labels.usePointStyle = true;
  Chart.defaults.plugins.legend.labels.pointStyleWidth = 8;

  // Bug #7 fix : activer explicitement les tooltips + displayColors
  Chart.defaults.plugins.tooltip.enabled = true;
  Chart.defaults.plugins.tooltip.backgroundColor = 'rgba(22,25,41,0.97)';
  Chart.defaults.plugins.tooltip.borderColor = 'rgba(108,99,255,0.4)';
  Chart.defaults.plugins.tooltip.borderWidth = 1;
  Chart.defaults.plugins.tooltip.titleColor = '#F1F5F9';
  Chart.defaults.plugins.tooltip.bodyColor = '#94A3B8';
  Chart.defaults.plugins.tooltip.padding = 12;
  Chart.defaults.plugins.tooltip.cornerRadius = 8;
  Chart.defaults.plugins.tooltip.displayColors = true;
  Chart.defaults.plugins.tooltip.callbacks = {
    label: function(context) {
      var val = context.parsed !== undefined
        ? (context.parsed.y !== undefined ? context.parsed.y : context.parsed)
        : context.formattedValue;
      if (context.parsed !== undefined && context.parsed.x !== undefined && context.chart.options.indexAxis === 'y') {
        val = context.parsed.x;
      }
      return '\u00a0' + (typeof val === 'number' ? val.toLocaleString('fr-FR') : val);
    }
  };

  Chart.defaults.scale.grid.color = 'rgba(255,255,255,0.04)';
  Chart.defaults.scale.ticks.color = '#475569';
}

var CHART_COLORS = CHART_PALETTE;

var BASE_DATASET_STYLE = {
  borderRadius: 4,
  borderWidth: 1.5
};

function getDatasetColors(index) {
  return {
    backgroundColor: CHART_PALETTE[index % CHART_PALETTE.length] + '33',
    borderColor: CHART_PALETTE[index % CHART_PALETTE.length],
    pointBackgroundColor: CHART_PALETTE[index % CHART_PALETTE.length],
    pointBorderColor: '#0A0C14',
    pointRadius: 4
  };
}
