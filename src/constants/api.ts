const DEFAULT_API_BASE_URL = 'http://10.10.16.237:9191';

export const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_URL?.trim() || DEFAULT_API_BASE_URL
).replace(/\/+$/, '');
