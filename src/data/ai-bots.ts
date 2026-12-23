// GENERATED from ghost-zero-toolkit/_playbooks/ai-readable-template/ai-bots.ts
// Do not edit this copy. Edit the template, then run: node gen.mjs

export const CONTENT_SIGNAL = 'search=yes, ai-input=yes, ai-train=no';

export const ALLOW_BOTS = [
  // Search engines. Their indexes also feed AI answers.
  'Googlebot',
  'bingbot',
  'Slurp',
  'DuckDuckBot',
  'Applebot',
  'YandexBot',
  // AI search indexers. They index pages so answers can link to them.
  'OAI-SearchBot',
  'PerplexityBot',
  'Claude-SearchBot',
  'Meta-WebIndexer',
  'Amzn-SearchBot',
  'MistralAI-Index',
  'YouBot',
  // Fetches a person asked for.
  'ChatGPT-User',
  'Perplexity-User',
  'Claude-User',
  'Claude-Agent',
  'Google-Agent',
  'Meta-ExternalFetcher',
  'Amzn-User',
  'MistralAI-User',
  'DuckAssistBot',
];

export const BLOCK_BOTS = [
  // Model training.
  'GPTBot',
  'ClaudeBot',
  'anthropic-ai',
  'Google-Extended',
  'Applebot-Extended',
  'CCBot',
  'Meta-ExternalAgent',
  'FacebookBot',
  'Amazonbot',
  'MistralAI-Training',
  'cohere-ai',
  'cohere-training-data-crawler',
  'Bytespider',
  'PetalBot',
  'Diffbot',
  'Omgilibot',
  'Omgili',
  'Timpibot',
  'AI2Bot',
  'AI2Bot-Dolma',
  'ImagesiftBot',
  'Kangaroo Bot',
  'Sidetrade indexer bot',
  // Not a crawler. The shared training opt-out token from an IETF draft, announced 2026-10-30.
  // It needs its own User-agent group because `User-agent: *` does not match it.
  '__usage_ai-training',
];
