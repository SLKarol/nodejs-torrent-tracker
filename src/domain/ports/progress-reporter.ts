import type { TrackerRunStatus } from "../scrape-state.js";

export type RunSummary = {
  runId: string;
  totalTrackers: number;
  doneTrackers: number;
  errorTrackers: number;
  skippedTrackers: number;
  totalReleases: number;
  includedReleases: number;
};

export interface ProgressReporter {
  onTrackerStart(id: string): void;
  onPage(trackerId: string, page: number, found: number, total: number): void;
  onTrackerEnd(id: string, status: TrackerRunStatus): void;
  onFinish(summary: RunSummary): void;
}
