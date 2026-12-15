## File: src/application/use-cases/scrape.ts
```typescript
import type { ReleaseItem } from "../../domain/index.js";
import { SystemClock } from "../../infrastructure/clock/system-clock.js";
import { loadTrackersConfig } from "../../infrastructure/config/load-config.js";
import { PlaywrightTrackerAdapter } from "../../infrastructure/playwright/playwright-tracker-adapter.js";

interface ScrapeCliOptions {
  trackerId: string | null;
  days: number;
  headed: boolean;
  pagesProvided: boolean;
}

function parseScrapeArgs(args: string[]): ScrapeCliOptions {
  let trackerId: string | null = null;
  let days = 2;
  let headed = false;
  let pagesProvided = false;

  for (const arg of args) {
    if (arg.startsWith("--tracker=")) {
      trackerId = arg.slice("--tracker=".length).trim() || null;
    } else if (arg.startsWith("--days=")) {
      const parsed = Number.parseInt(arg.slice("--days=".length), 10);
      if (!Number.isNaN(parsed) && parsed >= 0) {
        days = parsed;
      }
    } else if (arg === "--headed") {
      headed = true;
    } else if (arg === "--pages" || arg.startsWith("--pages=")) {
      pagesProvided = true;
    }
  }

  return { trackerId, days, headed, pagesProvided };
}

export async function scrape(args: string[]): Promise<number> {
  const options = parseScrapeArgs(args);

  if (options.pagesProvided) {
    console.warn("⚠️ --pages игнорируется (будет в шаге 4)");
  }

  if (!options.trackerId) {
    console.error("❌ Укажите --tracker=<id>");
    return 1;
  }

  try {
    const trackers = await loadTrackersConfig("config/trackers.json");
    const tracker = trackers.find((item) => item.id === options.trackerId);

    if (!tracker) {
      console.error(`❌ Tracker '${options.trackerId}' not found`);
      return 1;
    }

    if (!tracker.enabled) {
      console.warn(
        `⚠️ Tracker '${tracker.id}' disabled in config, but scrape runs anyway`,
      );
    }

    const clock = new SystemClock();
    const { since } = clock.dateContextMoscow(options.days);

    const adapter = new PlaywrightTrackerAdapter({
      headless: !options.headed,
    });

    const items: ReleaseItem[] = [];
    for await (const release of adapter.scrape(tracker, since, () => {
      // Итоговый заголовок печатаем один раз перед списком
    })) {
      items.push(release);
    }

    console.log(`📄 Page 1: ${items.length} releases`);
    console.log("───────────────────────────────────────────────");

    items.forEach((item, index) => {
      const categoryLabel = item.category ? `[${item.category}] ` : "";
      console.log(
        `${index + 1}. ${categoryLabel}${item.title} | ${item.size} | 🌱 ${item.seeds} | ${item.addedAt}`,
      );
      console.log(`    ${item.url}`);
    });

    console.log(`✅ Собрано: ${items.length} раздач за ${options.days} дн.`);
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`❌ ${message}`);
    return 1;
  }
}
```

## File: src/domain/ports/clock.ts
```typescript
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

## File: src/domain/ports/filter-service.ts
```typescript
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

## File: src/domain/ports/progress-reporter.ts
```typescript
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

## File: src/domain/ports/report-builder.ts
```typescript
import type { ScrapeState } from "../scrape-state.js";

export interface ReportBuilder {
  build(state: ScrapeState, outPath: string): Promise<void>;
}
```

## File: src/domain/ports/state-store.ts
```typescript
import type { ScrapeState } from "../scrape-state.js";

export interface StateStore {
  load(runId: string): Promise<ScrapeState | null>;
  save(state: ScrapeState): Promise<void>;
  latest(): Promise<string | null>;
}
```

## File: src/domain/filter-verdict.ts
```typescript
/**
 * Результат фильтрации одного релиза.
 * Содержит решение и обоснование от LLM.
 */
export interface FilterVerdict {
  /** Идентификатор раздачи */
  releaseId: string;
  /** Включать ли в итоговый список */
  include: boolean;
  /** Уверенность модели (0..1) */
  confidence: number;
  /** Объяснение решения на русском */
  reason: string;
  /** Ошибка, если модель вернула невалидный JSON */
  error: string | null;
}
```

## File: src/domain/index.ts
```typescript
export type { ReleaseItem } from "./release.js";
export type { TrackerConfig, TrackerSelectors } from "./tracker-config.js";
export type { Preferences } from "./preferences.js";
export type { FilterVerdict } from "./filter-verdict.js";
export type {
  ScrapeState,
  TrackerRunStatus,
  TrackerScrapeState,
} from "./scrape-state.js";

export type {
  ScrapePageProgress,
  TrackerAdapter,
} from "./ports/tracker-adapter.js";
export type { FilterService } from "./ports/filter-service.js";
export type { StateStore } from "./ports/state-store.js";
export type { ReportBuilder } from "./ports/report-builder.js";
export type {
  ProgressReporter,
  RunSummary,
} from "./ports/progress-reporter.js";
export type { Clock, MoscowDateContext } from "./ports/clock.js";
```

## File: src/domain/ports.ts
```typescript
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
```

## File: src/domain/release.ts
```typescript
/**
 * Представляет раздату (файл) из трекера.
 * Используется для хранения сырых данных перед фильтрацией.
 */
export interface ReleaseItem {
  /** Уникальный идентификатор (hash от trackerId + url) */
  id: string;
  /** Идентификатор трекера, откуда взята раздача */
  trackerId: string;
  /** Категория раздачи */
  category: string;
  /** Название раздачи */
  title: string;
  /** Абсолютная ссылка на страницу раздачи */
  url: string;
  /** Размер файла (строка, например "1.5 GB") */
  size: string;
  /** Количество сидов */
  seeds: number;
  /** Дата добавления в ISO 8601 UTC */
  addedAt: string;
  /** Исходная строка с трекера (как есть) */
  rawAdded: string;
}
```

## File: src/domain/scrape-state.ts
```typescript
import { type FilterVerdict } from "./filter-verdict.js";
import { type ReleaseItem } from "./models.js";

export type TrackerRunStatus =
  | "pending"
  | "in_progress"
  | "done"
  | "error"
  | "skipped";

export interface TrackerScrapeState {
  /** Статус обработки трекера */
  status: TrackerRunStatus;
  /** Номер последней обработанной страницы */
  lastPage: number;
  /** Список найденных релизов */
  releases: ReleaseItem[];
  /** Результаты фильтрации */
  verdicts: FilterVerdict[];
  /** Ошибка обработки (если есть) */
  error: string | null;
}
/**
 * Состояние полного запуска скрапинга.
 * Используется для сохранения прогресса и отладки.
 */
export interface ScrapeState {
  /** Уникальный идентификатор запуска (ISO timestamp) */
  runId: string;
  /** Время старта запуска */
  startedAt: string;
  /** Количество дней скрапинга */
  days: number;
  /** Состояние каждого трекера */
  perTracker: Record<string, TrackerScrapeState>;
}
```

## File: src/domain/tracker-config.ts
```typescript
export interface TrackerSelectors {
  /** Таблица с раздачами */
  table: string;
  /** Ссылка на название */
  titleLink: string;
  /** Ссылка на категорию */
  categoryLink: string;
  /** Номер колонки размера */
  sizeColumn: number;
  /** Номер колонки сидов */
  seedsColumn: number;
  /** Номер колонки даты добавления */
  addedColumn: number;
  /** Селектор следующей страницы */
  nextPage: string;
}

/**
 * Конфигурация одного трекера.
 * Содержит настройки скрапинга, селекторы и параметры фильтрации.
 */
export interface TrackerConfig {
  /** Уникальный идентификатор трекера */
  id: string;
  /** Название трекера */
  name: string;
  /** Активен ли трекер в текущем запуске */
  enabled: boolean;
  /** Содержит ли трекер NSFW-контент */
  nsfw: boolean;
  /** Требуется авторизация */
  authRequired: boolean;
  /** Путь к профилю браузера для сессии */
  profileDir: string;
  /** Базовый URL трекера */
  baseUrl: string;
  /** URL списка раздач */
  listUrl: string;
  /** Селекторы таблицы и колонок */
  selectors: TrackerSelectors;
  /** Задержка между запросами (мс) */
  rateLimitMs: number;
  /** Имя модели LLM для фильтрации */
  model: string;
  /** Максимальное количество страниц для безопасности */
  maxPagesSafety: number;
}
```

## File: src/infrastructure/playwright/playwright-tracker-adapter.ts
```typescript
import { createHash } from "node:crypto";
import type { Page } from "playwright";
import type {
  ReleaseItem,
  ScrapePageProgress,
  TrackerAdapter,
} from "../../domain/index.js";
import type { TrackerConfig } from "../../domain/models.js";
import {
  openPersistentContext,
  type BrowserChannel,
} from "./browser-context.js";
import { parseMoscowDate } from "./parse-moscow-date.js";

export class AuthRequiredError extends Error {
  constructor(trackerId: string) {
    super(
      `tracker ${trackerId}: требуется авторизация. Запустите npm run siteAuth`,
    );
    this.name = "AuthRequiredError";
  }
}

export interface PlaywrightTrackerAdapterOptions {
  headless?: boolean;
  channel?: BrowserChannel;
}

interface RawRow {
  title: string;
  href: string;
  category: string;
  size: string;
  seedsText: string;
  rawAdded: string;
}

function parseSeeds(text: string): number {
  const digits = text.replace(/[^\d]/g, "");
  if (digits === "") {
    return 0;
  }
  const value = Number.parseInt(digits, 10);
  return Number.isNaN(value) ? 0 : value;
}

function buildReleaseId(trackerId: string, absoluteUrl: string): string {
  return createHash("sha1")
    .update(`${trackerId}\n${absoluteUrl}`)
    .digest("hex")
    .slice(0, 16);
}

async function hasLoginMarker(page: Page): Promise<boolean> {
  const loginLocator = page.locator(
    'form[action*="login"], input[type="password"]',
  );
  return (await loginLocator.count()) > 0;
}

export class PlaywrightTrackerAdapter implements TrackerAdapter {
  private readonly headless: boolean;
  private readonly channel: BrowserChannel;

  constructor(options: PlaywrightTrackerAdapterOptions = {}) {
    this.headless = options.headless ?? true;
    this.channel = options.channel ?? "chrome";
  }

  async *scrape(
    config: TrackerConfig,
    _sinceISO: string,
    onProgress: (progress: ScrapePageProgress) => void,
  ): AsyncIterable<ReleaseItem> {
    const context = await openPersistentContext(
      config.profileDir,
      this.headless,
      this.channel,
    );

    try {
      const page = context.pages()[0] ?? (await context.newPage());
      await page.goto(config.listUrl, { waitUntil: "domcontentloaded" });

      if (config.authRequired) {
        if (await hasLoginMarker(page)) {
          throw new AuthRequiredError(config.id);
        }
        try {
          await page.waitForSelector(config.selectors.table, {
            timeout: 5_000,
          });
        } catch {
          throw new AuthRequiredError(config.id);
        }
      } else {
        await page.waitForSelector(config.selectors.table, { timeout: 15_000 });
      }

      const rawRows = await page.evaluate(
        ({ selectors }): RawRow[] => {
          const table = document.querySelector(selectors.table);
          if (!table) {
            return [];
          }

          const rows = Array.from(table.querySelectorAll("tbody tr"));
          const sizeIdx = selectors.sizeColumn - 1;
          const seedsIdx = selectors.seedsColumn - 1;
          const addedIdx = selectors.addedColumn - 1;

          const extracted: RawRow[] = [];
          for (const row of rows) {
            const titleEl = row.querySelector<HTMLAnchorElement>(
              selectors.titleLink,
            );
            if (!titleEl) {
              continue;
            }

            const href = titleEl.getAttribute("href")?.trim() ?? "";
            const title =
              titleEl.textContent?.replace(/\s+/g, " ").trim() ?? "";
            if (!href || !title) {
              continue;
            }

            const categoryEl = selectors.categoryLink
              ? row.querySelector(selectors.categoryLink)
              : null;
            const category =
              categoryEl?.textContent?.replace(/\s+/g, " ").trim() ?? "";

            const cells = Array.from(row.querySelectorAll("td"));
            const size =
              sizeIdx >= 0
                ? (cells[sizeIdx]?.textContent?.replace(/\s+/g, " ").trim() ??
                  "")
                : "";
            const seedsText =
              seedsIdx >= 0
                ? (cells[seedsIdx]?.textContent?.replace(/\s+/g, " ").trim() ??
                  "")
                : "";
            const rawAdded =
              addedIdx >= 0
                ? (cells[addedIdx]?.textContent?.replace(/\s+/g, " ").trim() ??
                  "")
                : "";

            extracted.push({
              title,
              href,
              category,
              size,
              seedsText,
              rawAdded,
            });
          }

          return extracted;
        },
        { selectors: config.selectors },
      );

      const releases: ReleaseItem[] = rawRows.map((row) => {
        const absoluteUrl = new URL(row.href, config.baseUrl).toString();
        return {
          id: buildReleaseId(config.id, absoluteUrl),
          trackerId: config.id,
          category: row.category,
          title: row.title,
          url: absoluteUrl,
          size: row.size,
          seeds: parseSeeds(row.seedsText),
          addedAt: parseMoscowDate(row.rawAdded),
          rawAdded: row.rawAdded,
        };
      });

      onProgress({
        page: 1,
        found: releases.length,
        total: releases.length,
      });

      for (const release of releases) {
        yield release;
      }
    } finally {
      await context.close();
    }
  }
}
```

## File: config/trackers.json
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

## File: src/domain/ports/tracker-adapter.ts
```typescript
import type { ReleaseItem } from "../release.js";
import type { TrackerConfig } from "../models.js";

export type ScrapePageProgress = {
  page: number;
  found: number;
  total: number;
};

export interface TrackerAdapter {
  scrape(
    config: TrackerConfig,
    sinceISO: string,
    onProgress: (progress: ScrapePageProgress) => void,
  ): AsyncIterable<ReleaseItem>;
}
```

## File: src/domain/preferences.ts
```typescript
/**
 * Глобальные предпочтения для фильтрации.
 * Используется для настройки порогов и категорий.
 */
export interface Preferences {
  /** Порог уверенности для включения релиза (0..1) */
  threshold: number;
  /** Интересующие категории */
  categories: string[];
  /** Ключевые слова для поиска */
  keywords: string[];
  /** NSFW-категории */
  nsfwCategories: string[];
  /** Модель для NSFW-контента (null — использовать модель трекера) */
  nsfwModel?: string | null;
}
```

## File: src/domain/models.ts
```typescript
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
```

## File: src/index.ts
```typescript
import { runFullCycle } from "./application/run-full-cycle.js";
import { configCheck } from "./application/use-cases/config-check.js";
import { scrape } from "./application/use-cases/scrape.js";
import { printTree } from "./cli/print-tree.js";
import { printPorts } from "./cli/print-ports.js";
import {
  loadPreferencesConfig,
  loadTrackersConfig,
} from "./infrastructure/config/load-config.js";

// Тонкая CLI-точка входа без бизнес-логики
async function main(): Promise<void> {
  const command = process.argv[2];

  if (command === "tree") {
    printTree("src");
    process.exitCode = 0;
    return;
  }

  if (command === "ports") {
    printPorts();
    return;
  }

  if (command === "config:check") {
    process.exitCode = await configCheck(process.argv.slice(3), {
      loadTrackers: loadTrackersConfig,
      loadPreferences: loadPreferencesConfig,
    });
    return;
  }

  if (command === "scrape") {
    process.exitCode = await scrape(process.argv.slice(3));
    return;
  }

  await runFullCycle(process.argv.slice(2));
  process.exitCode = 0;
}

void main();
```
