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
}

export interface TrackerAdapter {
  scrape(
    config: TrackerConfig,
    sinceISO: string,
    onProgress: (progress: ScrapePageProgress) => void,
    options?: ScrapeOptions,
  ): AsyncIterable<ReleaseItem>;
}
