import type { ReleaseItem } from "../release.js";
import type { TrackerConfig } from "../tracker-config.js";

export type ScrapePageProgress = {
  page: number;
  found: number;
  total: number;
};

export interface ScrapeOptions {
  /** Жёсткий предел числа страниц (поверх maxPagesSafety) */
  maxPages?: number;
  /** URL первой страницы (для resume). По умолчанию — config.listUrl. */
  startUrl?: string;
  /** Номер первой обрабатываемой страницы (для resume). По умолчанию 1. */
  startPage?: number;
  /**
   * Колбэк после завершения страницы (до yield релизов этой страницы).
   * Используется для персистентности state. Если не задан — state не пишется.
   */
  onPageComplete?: (
    page: number,
    releases: ReleaseItem[],
    nextPageUrl: string | null,
  ) => Promise<void>;
}

export interface TrackerAdapter {
  scrape(
    config: TrackerConfig,
    sinceISO: string,
    onProgress: (progress: ScrapePageProgress) => void,
    options?: ScrapeOptions,
  ): AsyncIterable<ReleaseItem>;
}
