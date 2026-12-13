export interface RateLimitConfig {
  pageDelayMs: number; // 5000
  trackerDelayMs: number; // 30000
  coldStartDelayMs: number; // 60000
}

export interface TrackerSelectors {
  table: string;
  titleLink: string; // a.genmed, a.topictitle
  categoryLink: string; // a.gen  (это КАТЕГОРИЯ, не автор)
  sizeColumn: number; // 1-based, 5 для nnmclub
  seedsColumn: number; // 1-based, 7
  addedColumn: number; // 1-based, 9
  nextPage: string;
}

export interface TrackerConfig {
  id: string;
  name: string;
  baseUrl: string;
  listUrl: string;
  profileDir: string;
  enabled: boolean;
  nsfw: boolean;
  authRequired: boolean;
  rateLimit: RateLimitConfig; // ← оставляем объект, не rateLimitMs
  model?: string | null; // обязателен при enabled: true — проверяет zod
  maxPagesSafety: number;
  selectors: TrackerSelectors;
}

export interface ReleaseItem {
  id: string; // hash(trackerId + "|" + url), hex, 16 символов
  trackerId: string;
  category: string;
  title: string;
  url: string; // абсолютный
  size: string; // "1.5 GB", НЕ number
  seeds: number;
  publishedAt: string; // ISO 8601 UTC
  rawAdded: string; // "13-12-2026 16:43", как есть с трекера
}

export interface FilterDecision {
  release: ReleaseItem; // пока оставляем вложенным — упрощает отчёт; вынесем при необходимости
  matched: boolean;
  confidence: number; // 0..1
  explanation: string; // 1–2 предложения по-русски
  error: string | null; // null — модель отработала; строка — сбой LLM/JSON
}

export interface TrackerRunState {
  status: "pending" | "in_progress" | "done" | "error" | "skipped";
  lastPage: number;
  releases: ReleaseItem[];
  decisions: FilterDecision[];
  error: string | null;
}

export interface ScrapeState {
  runId: string; // ISO timestamp старта
  startedAt: string; // ISO UTC
  days: number;
  perTracker: Record<string, TrackerRunState>;
}
