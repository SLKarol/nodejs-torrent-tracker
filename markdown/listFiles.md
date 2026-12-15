# Directory Structure
```
config/
  trackers.json
src/
  application/
    use-cases/
      scrape.ts
  domain/
    ports/
      clock.ts
      filter-service.ts
      progress-reporter.ts
      report-builder.ts
      state-store.ts
      tracker-adapter.ts
    filter-verdict.ts
    index.ts
    preferences.ts
    release.ts
    scrape-state.ts
    tracker-config.ts
  infrastructure/
    playwright/
      playwright-tracker-adapter.ts
  index.ts
```

# Files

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
  maxPages: number | null;
}

function parseScrapeArgs(
  args: string[],
): { ok: true; options: ScrapeCliOptions } | { ok: false; error: string } {
  let trackerId: string | null = null;
  let days = 2;
  let headed = false;
  let maxPages: number | null = null;

  for (const arg of args) {
    if (arg.startsWith("--tracker=")) {
      trackerId = arg.slice("--tracker=".length).trim() || null;
    } else if (arg.startsWith("--days=")) {
      const parsed = Number.parseInt(arg.slice("--days=".length), 10);
      if (Number.isNaN(parsed) || parsed < 0) {
        return { ok: false, error: "--days должно быть целым >= 0" };
      }
      days = parsed;
    } else if (arg === "--headed") {
      headed = true;
    } else if (arg.startsWith("--pages=")) {
      const parsed = Number.parseInt(arg.slice("--pages=".length), 10);
      if (Number.isNaN(parsed) || parsed < 1) {
        return { ok: false, error: "--pages должно быть целым >= 1" };
      }
      maxPages = parsed;
    } else if (arg === "--pages") {
      return { ok: false, error: "--pages требует значение: --pages=<N>" };
    }
  }

  return { ok: true, options: { trackerId, days, headed, maxPages } };
}

export async function scrape(args: string[]): Promise<number> {
  const parsed = parseScrapeArgs(args);
  if (parsed.ok === false) {
    console.error(`❌ ${parsed.error}`);
    return 1;
  }
  const options = parsed.options;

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
    for await (const release of adapter.scrape(
      tracker,
      since,
      (progress) => {
        console.log(
          `📄 Page ${progress.page}: ${progress.found} releases (total: ${progress.total})`,
        );
      },
      { maxPages: options.maxPages ?? undefined },
    )) {
      items.push(release);
    }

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

## File: src/domain/index.ts
```typescript
export type { ReleaseItem } from "./release.js";
export type {
  RateLimitConfig,
  TrackerConfig,
  TrackerSelectors,
} from "./tracker-config.js";
export type { Preferences } from "./preferences.js";
export type { FilterVerdict } from "./filter-verdict.js";
export type {
  ScrapeState,
  TrackerRunStatus,
  TrackerScrapeState,
} from "./scrape-state.js";

export type {
  ScrapePageProgress,
  ScrapeOptions,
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

## File: src/domain/scrape-state.ts
```typescript
import { type FilterVerdict } from "./filter-verdict.js";
import { type ReleaseItem } from "./release.js";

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
export interface RateLimitConfig {
  /** Задержка между страницами списка раздач (мс) */
  pageDelayMs: number;
  /** Задержка между трекерами (мс) */
  trackerDelayMs: number;
  /** Задержка холодного старта трекера (мс) */
  coldStartDelayMs: number;
}

export interface TrackerSelectors {
  /** Таблица с раздачами */
  table: string;
  /** Ссылка на название */
  titleLink: string;
  /** Ссылка на категорию */
  categoryLink: string;
  /** Номер колонки размера (1-based) */
  sizeColumn: number;
  /** Номер колонки сидов (1-based) */
  seedsColumn: number;
  /** Номер колонки даты добавления (1-based) */
  addedColumn: number;
  /**
   * Контейнер пагинации.
   * Семантика: не «прямая ссылка на следующую», а контейнер,
   * внутри которого адаптер ищет next-ссылку (см. шаг 4).
   */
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
  /** Настройки rate limit */
  rateLimit: RateLimitConfig;
  /** Имя модели LLM для фильтрации */
  model?: string | null;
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
  ScrapeOptions,
  ScrapePageProgress,
  TrackerAdapter,
} from "../../domain/index.js";
import type { TrackerConfig } from "../../domain/tracker-config.js";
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

interface RawPage {
  rows: RawRow[];
  nextHref: string | null;
}

function parseSeeds(text: string): number {
  const digits = text.replace(/[^\d]/g, "");
  if (digits === "") return 0;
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

async function waitForListReady(
  page: Page,
  config: TrackerConfig,
): Promise<void> {
  if (config.authRequired) {
    if (await hasLoginMarker(page)) {
      throw new AuthRequiredError(config.id);
    }
    try {
      await page.waitForSelector(config.selectors.table, { timeout: 5_000 });
    } catch {
      throw new AuthRequiredError(config.id);
    }
  } else {
    await page.waitForSelector(config.selectors.table, { timeout: 15_000 });
  }
}

async function extractPage(
  page: Page,
  config: TrackerConfig,
): Promise<RawPage> {
  return page.evaluate(
    ({ selectors }): RawPage => {
      // Ссылка «След.»/«Вперёд»/«→» в контейнере пагинации
      const nextRe = /^\s*(след|вперёд|next|›|»|→|>)/i;

      const table = document.querySelector(selectors.table);
      if (!table) {
        return { rows: [], nextHref: null };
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
        if (!titleEl) continue;

        const href = titleEl.getAttribute("href")?.trim() ?? "";
        const title = titleEl.textContent?.replace(/\s+/g, " ").trim() ?? "";
        if (!href || !title) continue;

        const categoryEl = selectors.categoryLink
          ? row.querySelector(selectors.categoryLink)
          : null;
        const category =
          categoryEl?.textContent?.replace(/\s+/g, " ").trim() ?? "";

        const cells = Array.from(row.querySelectorAll("td"));

        // size: ячейка вида "<u>1425013680</u> 1.33 GB" → вытаскиваем "1.33 GB"
        const sizeCell = sizeIdx >= 0 ? cells[sizeIdx] : undefined;
        const sizeRaw =
          sizeCell?.textContent?.replace(/\s+/g, " ").trim() ?? "";
        const sizeMatch = sizeRaw.match(/(\d+(?:[.,]\d+)?\s*[KMGTP]?i?B)/i);
        const size = sizeMatch
          ? sizeMatch[1].replace(",", ".").trim()
          : sizeRaw;

        const seedsText =
          seedsIdx >= 0
            ? (cells[seedsIdx]?.textContent?.replace(/\s+/g, " ").trim() ?? "")
            : "";

        // added: primary — Unix-секунды из <u>, fallback — весь текст ячейки
        const addedCell = addedIdx >= 0 ? cells[addedIdx] : undefined;
        let rawAdded = "";
        if (addedCell) {
          const u = addedCell.querySelector("u");
          const uText = u?.textContent?.trim() ?? "";
          if (/^\d{9,11}$/.test(uText)) {
            rawAdded = uText;
          } else {
            rawAdded = addedCell.textContent?.replace(/\s+/g, " ").trim() ?? "";
          }
        }

        extracted.push({ title, href, category, size, seedsText, rawAdded });
      }

      // Пагинация: ищем в контейнере nextPage <a> с текстом «След.»
      let nextHref: string | null = null;
      if (selectors.nextPage) {
        const container = document.querySelector(selectors.nextPage);
        if (container) {
          const links = Array.from(container.querySelectorAll("a"));
          const nextLink = links.find((a) =>
            nextRe.test((a.textContent ?? "").trim()),
          );
          if (nextLink) {
            nextHref = nextLink.getAttribute("href")?.trim() || null;
          }
        }
      }

      return { rows: extracted, nextHref };
    },
    { selectors: config.selectors },
  );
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
    sinceISO: string,
    onProgress: (progress: ScrapePageProgress) => void,
    options: ScrapeOptions = {},
  ): AsyncIterable<ReleaseItem> {
    const context = await openPersistentContext(
      config.profileDir,
      this.headless,
      this.channel,
    );

    try {
      const page = context.pages()[0] ?? (await context.newPage());

      const sinceMs = Date.parse(sinceISO);
      if (Number.isNaN(sinceMs)) {
        throw new Error(`invalid sinceISO: ${sinceISO}`);
      }

      // maxPages: жёсткий предел поверх maxPagesSafety
      const safetyMax =
        options.maxPages !== undefined
          ? Math.min(options.maxPages, config.maxPagesSafety)
          : config.maxPagesSafety;

      let hitSafetyLimit = false;
      let sawOlder = false;
      let finalNextHref: string | null = null;

      let nextUrl: string | null = config.listUrl;
      let pageNo = 0;
      let total = 0;

      while (nextUrl !== null) {
        if (pageNo >= safetyMax) {
          hitSafetyLimit = true;
          break;
        }

        // Rate limit между страницами (первый goto — без паузы)
        if (pageNo > 0) {
          await page.waitForTimeout(config.rateLimit.pageDelayMs);
        }

        await page.goto(nextUrl, { waitUntil: "domcontentloaded" });
        await waitForListReady(page, config);

        pageNo += 1;

        const { rows, nextHref } = await extractPage(page, config);
        const pageUrl = page.url();
        finalNextHref = nextHref;

        if (rows.length === 0) {
          if (pageNo === 1) {
            onProgress({ page: 1, found: 0, total: 0 });
            throw new Error(
              `tracker ${config.id}: страница 1 пуста — проверьте селекторы`,
            );
          }
          onProgress({ page: pageNo, found: 0, total });
          console.warn(
            `⚠️ ${config.id}: страница ${pageNo} пуста, останавливаем пагинацию`,
          );
          break;
        }

        const releases: ReleaseItem[] = rows.map((row) => {
          // Резолвим относительно page.url() — чтобы /forum/ сохранился
          const absoluteUrl = new URL(row.href, pageUrl).toString();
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

        // Стоп-правило: на этой странице встретилась раздача старше since?
        for (const r of releases) {
          if (Date.parse(r.addedAt) < sinceMs) {
            sawOlder = true;
            break;
          }
        }

        total += releases.length;
        onProgress({ page: pageNo, found: releases.length, total });

        for (const r of releases) {
          yield r;
        }

        // Пограничная страница — все строки включили, дальше не идём
        if (sawOlder) break;

        nextUrl = nextHref ? new URL(nextHref, pageUrl).toString() : null;
      }

      if (hitSafetyLimit) {
        console.warn(
          `⚠️ ${config.id}: достигнут предел страниц (${safetyMax}), пагинация остановлена`,
        );
      } else if (!sawOlder && pageNo === 1 && total > 0 && !finalNextHref) {
        console.warn(
          `⚠️ ${config.id}: пагинация не найдена после страницы 1 — проверьте селектор nextPage`,
        );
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
      "seedsColumn": 6,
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
