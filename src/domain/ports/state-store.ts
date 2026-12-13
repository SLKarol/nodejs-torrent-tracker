import type { ScrapeState } from "../scrape-state.js";

export interface StateStore {
  load(runId: string): Promise<ScrapeState | null>;
  save(state: ScrapeState): Promise<void>;
  latest(): Promise<string | null>;
}
