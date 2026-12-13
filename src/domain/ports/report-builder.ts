import type { ScrapeState } from "../scrape-state.js";

export interface ReportBuilder {
  build(state: ScrapeState, outPath: string): Promise<void>;
}
