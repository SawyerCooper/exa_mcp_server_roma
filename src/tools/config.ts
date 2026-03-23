// Configuration for API
export const API_CONFIG = {
  BASE_URL: 'https://api.exa.ai',
  ENDPOINTS: {
    SEARCH: '/search',
    RESEARCH_TASKS: '/research/v0/tasks',
    CONTEXT: '/context'
  },
  DEFAULT_NUM_RESULTS: 10,
  DEFAULT_MAX_CHARACTERS: 2000,
  // Summary/Highlights defaults for ROMA Deep Research
  DEFAULT_SUMMARY_ENABLED: true,
  DEFAULT_HIGHLIGHTS_ENABLED: true,
  DEFAULT_HIGHLIGHTS_NUM_SENTENCES: 3,
  DEFAULT_HIGHLIGHTS_PER_URL: 3,
} as const; 