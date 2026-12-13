import type { FilterDecision, ReleaseItem, TrackerConfig } from "./models.js";

// Контракты портов, которые реализуют адаптеры в infrastructure/

export interface TrackerScraperPort {
  fetchRecentReleases(
    tracker: TrackerConfig,
    lookbackDays: number,
  ): Promise<ReleaseItem[]>;
}

export interface ReleaseFilterPort {
  filterBatch(
    releases: ReleaseItem[],
    minConfidence: number,
  ): Promise<FilterDecision[]>;
}

export interface ReportWriterPort {
  writeHtmlReport(decisions: FilterDecision[]): Promise<string>;
}
