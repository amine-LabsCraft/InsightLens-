// InsightLens Enterprise v2.0 — Constants (NO ES6 modules — global variables)

var APP_NAME = 'InsightLens Enterprise';
var APP_VERSION = '2.0.0';
var APP_EDITION = 'Ollama Edition';

var SUPPORTED_FORMATS = ['.csv', '.xlsx', '.xls', '.json', '.txt'];
var MAX_FILE_SIZE_MB = 50;
var MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;

var CHART_TYPES = {
  BAR: 'bar',
  LINE: 'line',
  SCATTER: 'scatter',
  PIE: 'pie',
  HISTOGRAM: 'histogram'
};

var RESPONSE_TAGS = {
  CHART: /\[CHART:(\w+):([^:]+):([^:]+):([^\]]+)\]/g,
  METRIC: /\[METRIC:([^:]+):([^:]+):([^\]]+)\]/g,
  SUGGEST: /\[SUGGEST:([^\]]+)\]/
};

var STORAGE_KEYS = {
  CONVERSATION: 'insightlens_conversation',
  FILES: 'insightlens_files',
  SETTINGS: 'insightlens_settings',
  SESSION: 'insightlens_session'
};

var OLLAMA_STATUS = {
  CONNECTED: 'connected',
  CONNECTING: 'connecting',
  DISCONNECTED: 'disconnected',
  ERROR: 'error'
};

var COLORS = {
  PRIMARY: '#6C63FF',
  SECONDARY: '#10B981',
  DANGER: '#EF4444',
  WARNING: '#F59E0B',
  INFO: '#3B82F6'
};

var CHART_PALETTE = [
  '#6C63FF', '#10B981', '#3B82F6', '#F59E0B',
  '#EF4444', '#8B5CF6', '#EC4899', '#14B8A6',
  '#F97316', '#84CC16'
];
