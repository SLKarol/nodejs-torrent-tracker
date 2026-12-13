`config/trackers.json`
```json
[
  {
    "id": "nnmclub",
    "name": "NNM-Club",
    "baseUrl": "https://nnmclub.to",
    "listUrl": "https://nnmclub.to/forum/tracker.php",
    "profileDir": "./playwright-profile",
    "enabled": true,
    "nsfw": false,
    "authRequired": false,
    "rateLimit": {
      "pageDelayMs": 5000,
      "trackerDelayMs": 30000,
      "coldStartDelayMs": 60000
    },
    "model": "gemma4:12b",
    "maxPagesSafety": 50,
    "selectors": {
      "table": "table.forumline.tablesorter",
      "titleLink": "a.genmed, a.topictitle",
      "categoryLink": "a.gen",
      "sizeColumn": 5,
      "seedsColumn": 7,
      "addedColumn": 9,
      "nextPage": "table.forumline.tablesorter + table td:last-child span.nav"
    }
  },
  {
    "id": "rutracker",
    "name": "RuTracker",
    "baseUrl": "https://rutracker.org",
    "listUrl": "https://rutracker.org",
    "profileDir": "./playwright-profile",
    "enabled": false,
    "nsfw": false,
    "authRequired": true,
    "rateLimit": {
      "pageDelayMs": 5000,
      "trackerDelayMs": 30000,
      "coldStartDelayMs": 60000
    },
    "model": "gemma4:12b",
    "maxPagesSafety": 50,
    "selectors": {
      "table": "",
      "titleLink": "",
      "categoryLink": "",
      "sizeColumn": 0,
      "seedsColumn": 0,
      "addedColumn": 0,
      "nextPage": ""
    }
  },
  {
    "id": "rutor",
    "name": "Rutor",
    "baseUrl": "https://rutor.info",
    "listUrl": "https://rutor.info",
    "profileDir": "./playwright-profiles/rutor",
    "enabled": false,
    "nsfw": false,
    "authRequired": false,
    "rateLimit": {
      "pageDelayMs": 5000,
      "trackerDelayMs": 30000,
      "coldStartDelayMs": 60000
    },
    "model": "gemma4:12b",
    "maxPagesSafety": 50,
    "selectors": {
      "table": "",
      "titleLink": "",
      "categoryLink": "",
      "sizeColumn": 0,
      "seedsColumn": 0,
      "addedColumn": 0,
      "nextPage": ""
    }
  },
  {
    "id": "kinozal",
    "name": "Kinozal",
    "baseUrl": "https://kinozal.tv",
    "listUrl": "https://kinozal.tv",
    "profileDir": "./playwright-profiles/kinozal",
    "enabled": false,
    "nsfw": false,
    "authRequired": true,
    "rateLimit": {
      "pageDelayMs": 5000,
      "trackerDelayMs": 30000,
      "coldStartDelayMs": 60000
    },
    "model": "gemma4:12b",
    "maxPagesSafety": 50,
    "selectors": {
      "table": "",
      "titleLink": "",
      "categoryLink": "",
      "sizeColumn": 0,
      "seedsColumn": 0,
      "addedColumn": 0,
      "nextPage": ""
    }
  },
  {
    "id": "tapochek",
    "name": "Tapochek",
    "baseUrl": "https://tapochek.net",
    "listUrl": "https://tapochek.net",
    "profileDir": "./playwright-profiles/tapochek",
    "enabled": false,
    "nsfw": false,
    "authRequired": true,
    "rateLimit": {
      "pageDelayMs": 5000,
      "trackerDelayMs": 30000,
      "coldStartDelayMs": 60000
    },
    "model": "gemma4:12b",
    "maxPagesSafety": 50,
    "selectors": {
      "table": "",
      "titleLink": "",
      "categoryLink": "",
      "sizeColumn": 0,
      "seedsColumn": 0,
      "addedColumn": 0,
      "nextPage": ""
    }
  },
  {
    "id": "rustorka",
    "name": "Rustorka",
    "baseUrl": "https://rustorka.com",
    "listUrl": "https://rustorka.com",
    "profileDir": "./playwright-profiles/rustorka",
    "enabled": false,
    "nsfw": false,
    "authRequired": false,
    "rateLimit": {
      "pageDelayMs": 5000,
      "trackerDelayMs": 30000,
      "coldStartDelayMs": 60000
    },
    "model": "gemma4:12b",
    "maxPagesSafety": 50,
    "selectors": {
      "table": "",
      "titleLink": "",
      "categoryLink": "",
      "sizeColumn": 0,
      "seedsColumn": 0,
      "addedColumn": 0,
      "nextPage": ""
    }
  },
  {
    "id": "selezen",
    "name": "Selezen",
    "baseUrl": "https://selezen.club",
    "listUrl": "https://selezen.club",
    "profileDir": "./playwright-profiles/selezen",
    "enabled": false,
    "nsfw": false,
    "authRequired": false,
    "rateLimit": {
      "pageDelayMs": 5000,
      "trackerDelayMs": 30000,
      "coldStartDelayMs": 60000
    },
    "model": "gemma4:12b",
    "maxPagesSafety": 50,
    "selectors": {
      "table": "",
      "titleLink": "",
      "categoryLink": "",
      "sizeColumn": 0,
      "seedsColumn": 0,
      "addedColumn": 0,
      "nextPage": ""
    }
  },
  {
    "id": "pornolab",
    "name": "PornoLab",
    "baseUrl": "https://pornolab.net",
    "listUrl": "https://pornolab.net",
    "profileDir": "./playwright-profiles/pornolab",
    "enabled": false,
    "nsfw": true,
    "authRequired": true,
    "rateLimit": {
      "pageDelayMs": 5000,
      "trackerDelayMs": 30000,
      "coldStartDelayMs": 60000
    },
    "model": "gemma4:12b",
    "maxPagesSafety": 50,
    "selectors": {
      "table": "",
      "titleLink": "",
      "categoryLink": "",
      "sizeColumn": 0,
      "seedsColumn": 0,
      "addedColumn": 0,
      "nextPage": ""
    }
  },
  {
    "id": "xxxclub",
    "name": "XXXClub",
    "baseUrl": "https://xxxclub.to",
    "listUrl": "https://xxxclub.to",
    "profileDir": "./playwright-profiles/xxxclub",
    "enabled": false,
    "nsfw": true,
    "authRequired": true,
    "rateLimit": {
      "pageDelayMs": 5000,
      "trackerDelayMs": 30000,
      "coldStartDelayMs": 60000
    },
    "model": "gemma4:12b",
    "maxPagesSafety": 50,
    "selectors": {
      "table": "",
      "titleLink": "",
      "categoryLink": "",
      "sizeColumn": 0,
      "seedsColumn": 0,
      "addedColumn": 0,
      "nextPage": ""
    }
  },
  {
    "id": "sukebei",
    "name": "Sukebei Nyaa",
    "baseUrl": "https://nyaa.si",
    "listUrl": "https://nyaa.si",
    "profileDir": "./playwright-profiles/sukebei",
    "enabled": false,
    "nsfw": true,
    "authRequired": false,
    "rateLimit": {
      "pageDelayMs": 5000,
      "trackerDelayMs": 30000,
      "coldStartDelayMs": 60000
    },
    "model": "gemma4:12b",
    "maxPagesSafety": 50,
    "selectors": {
      "table": "",
      "titleLink": "",
      "categoryLink": "",
      "sizeColumn": 0,
      "seedsColumn": 0,
      "addedColumn": 0,
      "nextPage": ""
    }
  },
  {
    "id": "empornium",
    "name": "Empornium",
    "baseUrl": "https://empornium.is",
    "listUrl": "https://empornium.is",
    "profileDir": "./playwright-profiles/empornium",
    "enabled": false,
    "nsfw": true,
    "authRequired": true,
    "rateLimit": {
      "pageDelayMs": 5000,
      "trackerDelayMs": 30000,
      "coldStartDelayMs": 60000
    },
    "model": "gemma4:12b",
    "maxPagesSafety": 50,
    "selectors": {
      "table": "",
      "titleLink": "",
      "categoryLink": "",
      "sizeColumn": 0,
      "seedsColumn": 0,
      "addedColumn": 0,
      "nextPage": ""
    }
  },
  {
    "id": "happyfappy",
    "name": "HappyFappy",
    "baseUrl": "https://happyfappy.org",
    "listUrl": "https://happyfappy.org",
    "profileDir": "./playwright-profiles/happyfappy",
    "enabled": false,
    "nsfw": true,
    "authRequired": false,
    "rateLimit": {
      "pageDelayMs": 5000,
      "trackerDelayMs": 30000,
      "coldStartDelayMs": 60000
    },
    "model": "gemma4:12b",
    "maxPagesSafety": 50,
    "selectors": {
      "table": "",
      "titleLink": "",
      "categoryLink": "",
      "sizeColumn": 0,
      "seedsColumn": 0,
      "addedColumn": 0,
      "nextPage": ""
    }
  }
]
```
src\domain\ports\clock.ts
```ts
export type MoscowDateContext = {
  since: string;
  until: string;
};

export interface Clock {
  now(): Date;
  todayMoscow(): string;
  dateContextMoscow(days: number): MoscowDateContext;
}
```
src\domain\ports\filter-service.ts
```ts
import type { FilterVerdict } from "../filter-verdict.js";
import type { Preferences } from "../preferences.js";
import type { ReleaseItem } from "../release.js";

export interface FilterService {
  filter(
    releases: ReleaseItem[],
    prefs: Preferences,
    model: string,
  ): AsyncIterable<FilterVerdict[]>;
}
```
src\domain\ports\progress-reporter.ts
```ts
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
```
src\domain\ports\report-builder.ts
```ts
import type { ScrapeState } from "../scrape-state.js";

export interface ReportBuilder {
  build(state: ScrapeState, outPath: string): Promise<void>;
}
```
src\domain\ports\state-store.ts
```ts
import type { ScrapeState } from "../scrape-state.js";

export interface StateStore {
  load(runId: string): Promise<ScrapeState | null>;
  save(state: ScrapeState): Promise<void>;
  latest(): Promise<string | null>;
}
```