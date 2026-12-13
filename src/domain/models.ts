// Базовые доменные типы каркаса (без внешних зависимостей)

export interface RateLimitConfig {
  pageDelayMs: number;
  trackerDelayMs: number;
  coldStartDelayMs: number;
}

export interface TrackerConfig {
  id: string;
  name: string;
  baseUrl: string;
  profileDir: string;
  rateLimit: RateLimitConfig;
}

export interface ReleaseItem {
  trackerId: string;
  title: string;
  url: string;
  publishedAt: string;
}

export interface FilterDecision {
  release: ReleaseItem;
  matched: boolean;
  confidence: number;
  explanation: string;
}
