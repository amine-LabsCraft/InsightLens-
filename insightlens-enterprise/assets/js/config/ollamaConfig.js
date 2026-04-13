// InsightLens Enterprise v2.0 — Ollama Config (NO ES6 modules)

var OLLAMA_CONFIG = {
  baseUrl: 'http://localhost:11434',
  model: 'llama3.2:3b',
  fallbackModel: 'llama3.2:1b',
  timeout: 30000,
  streamingEnabled: true,
  retryInterval: 5000,
  healthCheckInterval: 10000,
  options: {
    temperature: 0.1,
    top_p: 0.9,
    num_ctx: 2048,
    num_predict: 1024,
    stop: null
  },
  endpoints: {
    generate: '/api/generate',
    chat: '/api/chat',
    models: '/api/tags',
    health: '/api/version',
    show: '/api/show'
  }
};
