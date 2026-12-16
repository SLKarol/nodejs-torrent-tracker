This file is a merged representation of a subset of the codebase, containing specifically included files, combined into a single document by Repomix.

# File Summary

## Purpose
This file contains a packed representation of a subset of the repository's contents that is considered the most important context.
It is designed to be easily consumable by AI systems for analysis, code review,
or other automated processes.

## File Format
The content is organized as follows:
1. This summary section
2. Repository information
3. Directory structure
4. Repository files (if enabled)
5. Multiple file entries, each consisting of:
  a. A header with the file path (## File: path/to/file)
  b. The full contents of the file in a code block

## Usage Guidelines
- This file should be treated as read-only. Any changes should be made to the
  original repository files, not this packed version.
- When processing this file, use the file path to distinguish
  between different files in the repository.
- Be aware that this file may contain sensitive information. Handle it with
  the same level of security as you would the original repository.

## Notes
- Some files may have been excluded based on .gitignore rules and Repomix's configuration
- Binary files are not included in this packed representation. Please refer to the Repository Structure section for a complete list of file paths, including binary files
- Only files matching these patterns are included: config/trackers.json, src/
- Files matching patterns in .gitignore are excluded
- Files matching default ignore patterns are excluded
- Files are sorted by Git change count (files with more changes are at the bottom)

# Directory Structure
```
config/
  trackers.json
src/
  application/
    use-cases/
      config-check.ts
      run-full-cycle.ts
      scrape-tracker.ts
      scrape.ts
    run-full-cycle.ts
  cli/
    print-ports.ts
    print-tree.ts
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
    clock/
      system-clock.ts
    config/
      load-config.ts
      schemas.ts
    playwright/
      browser-context.ts
      parse-moscow-date.ts
      playwright-tracker-adapter.ts
      README.md
    state/
      json-state-store.ts
  lib/
    browser.ts
    fetchURL.ts
    login.ts
    scraper.ts
    trackerTool.ts
    utils.ts
  index.ts
```

# Files

## File: src/infrastructure/state/json-state-store.ts
```typescript
import { mkdir, open, readFile, rename, unlink } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

import type { ScrapeState } from "../../domain/index.js";
import type { StateStore } from "../../domain/ports/state-store.js";

interface LatestPointer {
  runId: string;
  updatedAt: string;
}

/**
 * Реализация StateStore: атомарная запись JSON.
 * Файлы: state/run-<runId>.json + указатель state/latest.json.
 * Атомарность: tmp (в том же каталоге) + fsync + rename.
 */
export class JsonStateStore implements StateStore {
  constructor(private readonly stateDir: string) {}

  private runPath(runId: string): string {
    return join(this.stateDir, `run-${runId}.json`);
  }

  private latestPath(): string {
    return join(this.stateDir, "latest.json");
  }

  private tmpFor(target: string): string {
    const dir = dirname(target);
    const base = basename(target); // ← было target.split("/").pop()
    return join(dir, `.${base}.${process.pid}.tmp`);
  }

  /** Атомарная запись: tmp → fsync → rename. */
  private async atomicWrite(target: string, content: string): Promise<void> {
    await mkdir(dirname(target), { recursive: true });
    const tmp = this.tmpFor(target);

    let handle: Awaited<ReturnType<typeof open>> | null = null;
    try {
      handle = await open(tmp, "w");
      await handle.writeFile(content, "utf8");
      await handle.sync();
    } finally {
      if (handle) await handle.close();
    }

    try {
      await rename(tmp, target);
    } catch (error) {
      // Убираем tmp, чтобы не копить мусор
      await unlink(tmp).catch(() => {});
      throw error;
    }
  }

  async load(runId: string): Promise<ScrapeState | null> {
    try {
      const raw = await readFile(this.runPath(runId), "utf8");
      return this.parseJson<ScrapeState>(raw, `state/run-${runId}.json`);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ENOENT") return null;
      throw error;
    }
  }

  async save(state: ScrapeState): Promise<void> {
    await mkdir(this.stateDir, { recursive: true });

    const json = JSON.stringify(state, null, 2);
    await this.atomicWrite(this.runPath(state.runId), json);

    const latest: LatestPointer = {
      runId: state.runId,
      updatedAt: new Date().toISOString(),
    };
    await this.atomicWrite(this.latestPath(), JSON.stringify(latest, null, 2));
  }

  async latest(): Promise<string | null> {
    try {
      const raw = await readFile(this.latestPath(), "utf8");
      const parsed = this.parseJson<Partial<LatestPointer>>(
        raw,
        "state/latest.json",
      );
      return typeof parsed.runId === "string" && parsed.runId.length > 0
        ? parsed.runId
        : null;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ENOENT") return null;
      throw error;
    }
  }

  /** Снимает BOM (U+FEFF), который может добавить PowerShell 5.1 / Notepad. */
  private parseJson<T>(raw: string, source: string): T {
    const cleaned = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
    try {
      return JSON.parse(cleaned) as T;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      throw new Error(`${source}: невалидный JSON (${msg})`);
    }
  }
}

/** Хелпер: сгенерировать runId из Date (ISO → безопасно для имён файлов). */
export function makeRunId(now: Date): string {
  return now.toISOString().replace(/[:.]/g, "-");
}
```

## File: src/application/use-cases/run-full-cycle.ts
```typescript
import type { ScrapeState, TrackerScrapeState } from "../../domain/index.js";
import { SystemClock } from "../../infrastructure/clock/system-clock.js";
import { loadTrackersConfig } from "../../infrastructure/config/load-config.js";
import { PlaywrightTrackerAdapter } from "../../infrastructure/playwright/playwright-tracker-adapter.js";
import {
  JsonStateStore,
  makeRunId,
} from "../../infrastructure/state/json-state-store.js";
import { scrapeTrackerWithState } from "./scrape-tracker.js";

interface FullCliOptions {
  days: number;
  headed: boolean;
  resume: boolean;
}

function parseFullArgs(
  args: string[],
): { ok: true; options: FullCliOptions } | { ok: false; error: string } {
  let days = 2;
  let headed = false;
  let resume = false;

  for (const arg of args) {
    if (arg.startsWith("--days=")) {
      const parsed = Number.parseInt(arg.slice("--days=".length), 10);
      if (Number.isNaN(parsed) || parsed < 0) {
        return { ok: false, error: "--days должно быть целым >= 0" };
      }
      days = parsed;
    } else if (arg === "--headed") {
      headed = true;
    } else if (arg === "--resume") {
      resume = true;
    }
  }
  return { ok: true, options: { days, headed, resume } };
}

export async function runFullCycle(args: string[]): Promise<number> {
  const parsed = parseFullArgs(args);
  if (parsed.ok === false) {
    console.error(`❌ ${parsed.error}`);
    return 1;
  }
  const options = parsed.options;

  const stateStore = new JsonStateStore("state");
  const clock = new SystemClock();

  try {
    const trackers = await loadTrackersConfig("config/trackers.json");
    const enabled = trackers.filter((t) => t.enabled);

    if (enabled.length === 0) {
      console.error("❌ Нет enabled-трекеров в config/trackers.json");
      return 1;
    }

    // ── State ────────────────────────────────────────────────────
    let state: ScrapeState;
    if (options.resume) {
      const latestId = await stateStore.latest();
      if (!latestId) {
        console.error(
          "❌ no state to resume (state/latest.json отсутствует). Запустите без --resume.",
        );
        return 1;
      }
      const loaded = await stateStore.load(latestId);
      if (!loaded) {
        console.error(`❌ state file for runId='${latestId}' не найден`);
        return 1;
      }
      if (loaded.days !== options.days) {
        console.error(
          `❌ days mismatch: state=${loaded.days}, cli=${options.days}`,
        );
        return 1;
      }
      state = loaded;
      console.log(`♻️  resume run ${state.runId} (days=${state.days})`);
    } else {
      const now = clock.now();
      state = {
        runId: makeRunId(now),
        startedAt: now.toISOString(),
        days: options.days,
        perTracker: {},
      };
      await stateStore.save(state);
    }

    // ── SIGINT ───────────────────────────────────────────────────
    const onSigint = (): void => {
      console.log(
        `\n🛑 interrupted. State сохранён на каждой странице. Resume: npm start -- --days=${state.days} --resume`,
      );
      process.exit(130);
    };
    process.once("SIGINT", onSigint);

    const adapter = new PlaywrightTrackerAdapter({
      headless: !options.headed,
    });

    let errors = 0;
    try {
      for (const tracker of enabled) {
        const tState: TrackerScrapeState | undefined =
          state.perTracker[tracker.id];

        let resumeFromUrl: string | null = null;
        let resumeFromPage = 1;

        if (options.resume && tState) {
          if (tState.status === "done") {
            console.log(
              `⏭️  skip tracker ${tracker.id} (done, ${tState.releases.length} releases)`,
            );
            continue;
          }
          if (tState.status === "in_progress" && tState.nextPageUrl) {
            resumeFromUrl = tState.nextPageUrl;
            resumeFromPage = tState.lastPage + 1;
            console.log(
              `▶️  resume tracker ${tracker.id} from page ${resumeFromPage}`,
            );
          } else if (tState.status === "error") {
            console.log(
              `🔁 retry tracker ${tracker.id} from page 1 (previous error: ${tState.error})`,
            );
            tState.releases = [];
            tState.verdicts = [];
            tState.error = null;
            tState.lastPage = 0;
            tState.nextPageUrl = null;
          } else {
            console.log(`▶️  start tracker ${tracker.id} (pending)`);
          }
        } else {
          console.log(`▶️  start tracker ${tracker.id}`);
        }

        const result = await scrapeTrackerWithState({
          tracker,
          state,
          stateStore,
          adapter,
          clock,
          resumeFromUrl,
          resumeFromPage,
          log: (line) => console.log(line),
        });

        if (result.status === "error") {
          errors += 1;
          console.error(`❌ ${tracker.id}: ${result.error}`);
        }
      }
    } finally {
      process.removeListener("SIGINT", onSigint);
    }

    console.log("───────────────────────────────────────────────");
    const total = Object.values(state.perTracker).reduce(
      (acc, t) => acc + t.releases.length,
      0,
    );
    console.log(
      `✅ Готово. Трекеров: ${enabled.length}, ошибок: ${errors}, раздач: ${total}`,
    );
    console.log(`   state: state/run-${state.runId}.json`);
    return errors > 0 ? 1 : 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`❌ ${message}`);
    return 1;
  }
}
```

## File: src/application/use-cases/scrape-tracker.ts
```typescript
import type {
  ReleaseItem,
  ScrapeState,
  TrackerConfig,
  TrackerScrapeState,
  TrackerAdapter,
  StateStore,
  Clock,
} from "../../domain/index.js";

export interface ScrapeTrackerOptions {
  tracker: TrackerConfig;
  state: ScrapeState;
  stateStore: StateStore;
  adapter: TrackerAdapter;
  clock: Clock;
  /** URL следующей страницы при resume (null → с начала) */
  resumeFromUrl: string | null;
  /** Номер страницы для resume (1-based) */
  resumeFromPage: number;
  /** Логгер, чтобы не тащить console вглубь */
  log: (line: string) => void;
}

/**
 * Скрапит один трекер, обновляя state после каждой страницы.
 * Возвращает финальный статус трекера (done | error).
 */
export async function scrapeTrackerWithState(
  opts: ScrapeTrackerOptions,
): Promise<{ status: "done" | "error"; error: string | null }> {
  const {
    tracker,
    state,
    stateStore,
    adapter,
    clock,
    resumeFromUrl,
    resumeFromPage,
    log,
  } = opts;

  const since = clock.dateContextMoscow(state.days).since;

  const tState: TrackerScrapeState = state.perTracker[tracker.id] ?? {
    status: "pending",
    lastPage: 0,
    nextPageUrl: null,
    releases: [],
    verdicts: [],
    error: null,
  };
  state.perTracker[tracker.id] = tState;
  tState.status = "in_progress";
  tState.error = null;
  log(
    `   state: lastPage=${tState.lastPage} releases=${tState.releases.length} next=${tState.nextPageUrl ? "set" : "null"}`,
  );
  // Если resume — поднимаем уже собранное
  const existingIds = new Set(tState.releases.map((r) => r.id));

  const onPageComplete = async (
    pageNo: number,
    releases: ReleaseItem[],
    nextPageUrl: string | null,
  ): Promise<void> => {
    // Мержим без дублей (на resume первые страницы уже в state)
    for (const r of releases) {
      if (!existingIds.has(r.id)) {
        existingIds.add(r.id);
        tState.releases.push(r);
      }
    }
    tState.lastPage = Math.max(tState.lastPage, pageNo);
    tState.nextPageUrl = nextPageUrl;
    tState.status = "in_progress";
    await stateStore.save(state);
  };

  try {
    // Прогоняем adapter, чтобы он сам решал, что делать с onPageComplete;
    // здесь — только один раз на страницу (adapter вызывает колбэк).
    // Потребитель (for await) нам не нужен: релизы уже попали в state.
    for await (const _ of adapter.scrape(
      tracker,
      since,
      (progress) => {
        log(
          `📄 ${tracker.id} page ${progress.page}: ${progress.found} releases (total: ${progress.total})`,
        );
      },
      {
        startUrl: resumeFromUrl ?? undefined,
        startPage: resumeFromPage,
        onPageComplete,
      },
    )) {
      // релизы уже в state — молча дренируем итератор
    }

    // Если сюда дошли — пагинация завершилась естественно (sawOlder или next=null)
    tState.status = "done";
    tState.nextPageUrl = null;
    await stateStore.save(state);
    return { status: "done", error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    tState.status = "error";
    tState.error = message;
    await stateStore.save(state);
    return { status: "error", error: message };
  }
}
```

## File: src/cli/print-ports.ts
```typescript
type PortDescription = {
  name: string;
  file: string;
  description: string;
};

const REGISTERED_PORTS: readonly PortDescription[] = [
  {
    name: "TrackerAdapter",
    file: "src/domain/ports/tracker-adapter.ts",
    description: "Потоковый скрапинг раздач трекера страница за страницей",
  },
  {
    name: "FilterService",
    file: "src/domain/ports/filter-service.ts",
    description: "Потоковая фильтрация раздач батчами через LLM с вердиктами",
  },
  {
    name: "StateStore",
    file: "src/domain/ports/state-store.ts",
    description: "Загрузка, сохранение и поиск последнего состояния запуска",
  },
  {
    name: "ReportBuilder",
    file: "src/domain/ports/report-builder.ts",
    description: "Сборка итогового HTML-отчёта по состоянию запуска",
  },
  {
    name: "ProgressReporter",
    file: "src/domain/ports/progress-reporter.ts",
    description: "Уведомления о старте трекера, страницах, завершении и сводке",
  },
  {
    name: "Clock",
    file: "src/domain/ports/clock.ts",
    description: "Текущее время и расчёт диапазона дат по МСК",
  },
];

export function printPorts(): void {
  for (const port of REGISTERED_PORTS) {
    console.log(`${port.name} (${port.file}) — ${port.description}`);
  }
}
```

## File: src/cli/print-tree.ts
```typescript
import { readdirSync } from "node:fs";
import { join, resolve } from "node:path";

// Рекурсивно печатает дерево директории без внешних зависимостей
function formatDirectory(dirPath: string, prefix = ""): string[] {
  const entries = readdirSync(dirPath, { withFileTypes: true }).sort((a, b) => {
    if (a.isDirectory() !== b.isDirectory()) {
      return a.isDirectory() ? -1 : 1;
    }
    return a.name.localeCompare(b.name);
  });

  const lines: string[] = [];

  entries.forEach((entry, index) => {
    const isLast = index === entries.length - 1;
    const connector = isLast ? "└── " : "├── ";
    const suffix = entry.isDirectory() ? "/" : "";
    lines.push(`${prefix}${connector}${entry.name}${suffix}`);

    if (entry.isDirectory()) {
      const nextPrefix = `${prefix}${isLast ? "    " : "│   "}`;
      lines.push(...formatDirectory(join(dirPath, entry.name), nextPrefix));
    }
  });

  return lines;
}

export function printTree(targetDir = "src"): void {
  const absoluteTarget = resolve(process.cwd(), targetDir);
  console.log(`${targetDir}/`);
  for (const line of formatDirectory(absoluteTarget)) {
    console.log(line);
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

## File: src/infrastructure/clock/system-clock.ts
```typescript
import type { Clock, MoscowDateContext } from "../../domain/index.js";

const MSK_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const mskDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Moscow",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function getMoscowDateParts(now: Date): {
  year: number;
  month: number;
  day: number;
} {
  const parts = mskDateFormatter.formatToParts(now);
  const pick = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((p) => p.type === type)?.value ?? "0");

  return {
    year: pick("year"),
    month: pick("month"),
    day: pick("day"),
  };
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }

  todayMoscow(): string {
    const { year, month, day } = getMoscowDateParts(this.now());
    return `${year}-${pad2(month)}-${pad2(day)}`;
  }

  dateContextMoscow(days: number): MoscowDateContext {
    const current = this.now();
    const { year, month, day } = getMoscowDateParts(current);
    const startOfTodayUtcMs =
      Date.UTC(year, month - 1, day, 0, 0, 0, 0) - MSK_OFFSET_MS;
    const safeDays = Math.max(0, Math.floor(days));

    return {
      since: new Date(startOfTodayUtcMs - safeDays * DAY_MS).toISOString(),
      until: current.toISOString(),
    };
  }
}
```

## File: src/infrastructure/playwright/browser-context.ts
```typescript
import { mkdir } from "node:fs/promises";
import { chromium, type BrowserContext } from "playwright";

export type BrowserChannel = "chrome" | "chromium";

export async function openPersistentContext(
  profileDir: string,
  headless = true,
  channel: BrowserChannel = "chrome",
): Promise<BrowserContext> {
  await mkdir(profileDir, { recursive: true });

  const args = ["--disable-blink-features=AutomationControlled"];
  if (headless) {
    args.push("--headless=new");
  }

  const context = await chromium.launchPersistentContext(profileDir, {
    headless,
    channel,
    args,
  });

  await context.addInitScript(() => {
    Object.defineProperty(navigator, "webdriver", {
      get: () => undefined,
    });
  });

  return context;
}
```

## File: src/infrastructure/playwright/parse-moscow-date.ts
```typescript
const UNIX_SECONDS_RE = /^\d{10,13}$/;
const MSK_DATE_RE = /^(\d{2})-(\d{2})-(\d{4})\s*(\d{2}):(\d{2})$/;
const MSK_OFFSET_HOURS = 3;

function toIsoFromUnixSeconds(rawDigits: string): string {
  const seconds = Number(rawDigits);
  const date = new Date(seconds * 1000);
  if (!Number.isFinite(date.getTime())) {
    throw new Error(`Invalid Unix timestamp: "${rawDigits}"`);
  }
  return date.toISOString();
}

export function parseMoscowDate(input: string | number): string {
  let inputNumber = input as number;
  if (typeof input === "string") {
    const splitInput = input.split(" ");
    if (splitInput.length === 2) {
      const parseNumber = Number.parseInt(splitInput[0], 10);
      if (typeof parseNumber === "number" && Number.isInteger(parseNumber))
        inputNumber = parseNumber;
    }
  }

  if (typeof inputNumber === "number") {
    if (!Number.isInteger(inputNumber) || inputNumber < 0) {
      throw new Error(`Cannot parse MSK date number: ${input}`);
    }
    const digits = String(inputNumber);
    if (UNIX_SECONDS_RE.test(digits)) {
      return toIsoFromUnixSeconds(digits);
    }
    throw new Error(`Cannot parse MSK date number: ${input}`);
  }

  const normalized = (input as string).replace(/\s+/g, " ").trim();

  if (UNIX_SECONDS_RE.test(normalized)) {
    return toIsoFromUnixSeconds(normalized);
  }

  const match = MSK_DATE_RE.exec(normalized);
  if (!match) {
    throw new Error(`Cannot parse MSK date string: "${input}"`);
  }

  const [, ddStr, mmStr, yyyyStr, hhStr, minStr] = match;
  const day = Number(ddStr);
  const month = Number(mmStr);
  const year = Number(yyyyStr);
  const hour = Number(hhStr);
  const minute = Number(minStr);

  // МСК фиксированно UTC+3 (без перехода на летнее время с 2014 года).
  // Проверяем календарную валидность (чтобы 31-02-2026 не прокрутилось в март).
  const check = new Date(Date.UTC(year, month - 1, day, hour, minute, 0, 0));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    check.getUTCHours() !== hour ||
    check.getUTCMinutes() !== minute
  ) {
    throw new Error(`Invalid calendar date in MSK: "${input}"`);
  }

  const utcMs = Date.UTC(
    year,
    month - 1,
    day,
    hour - MSK_OFFSET_HOURS,
    minute,
    0,
    0,
  );
  return new Date(utcMs).toISOString();
}
```

## File: src/infrastructure/playwright/README.md
```markdown
# Playwright-адаптер трекеров

`PlaywrightTrackerAdapter` открывает persistent-профиль через `openPersistentContext`, загружает `listUrl`, проверяет авторизацию при `authRequired: true` и читает первую страницу таблицы `tbody tr` без LLM.

- **Новый трекер:** добавьте запись в `config/trackers.json`, укажите `selectors` и **1-based** номера колонок (`sizeColumn`, `seedsColumn`, `addedColumn`, как в CSS `td:nth-child(N)`), затем проверьте конфиг через `npm start -- config:check`.
- **Другой формат даты:** вынесите парсер рядом с `parse-moscow-date.ts` и выбирайте стратегию по `config.id` (или по полю формата в конфиге), всегда возвращая ISO 8601 UTC.
- **Другая структура разметки:** если строки лежат не в `tbody tr` и не в `td`, вынесите извлечение строк в отдельный extractor-модуль для этого семейства движков, оставив выходной тип `ReleaseItem` неизменным.
- `rawAdded` — самая надёжная сырая репрезентация даты от трекера: у nnmclub — Unix-секунды из `<u>`, иначе — нормализованная строка `DD-MM-YYYY HH:mm` в МСК.
```

## File: src/lib/browser.ts
```typescript
import { chromium } from "playwright";
import path from "path";

const USER_DATA_DIR = path.resolve("./playwright-profile");

export async function getBrowserContext(headless = true) {
  const args = [
    "--disable-blink-features=AutomationControlled",
    "--no-sandbox",
  ];

  // Вместо стандартного headless: true используем новый безголовый режим самого Chrome
  if (headless) {
    args.push("--headless=new");
  }

  const context = await chromium.launchPersistentContext(USER_DATA_DIR, {
    headless,
    // 1. Используем настоящий установленный Google Chrome вместо встроенного тестового Chromium
    channel: "chrome",
    viewport: { width: 1280, height: 800 },
    // 2. Убираем флаг --enable-automation, который палит Playwright перед Cloudflare
    ignoreDefaultArgs: ["--enable-automation"],
    args,
  });

  // 3. Дополнительно затираем свойство webdriver в JS-окружении страницы
  await context.addInitScript(() => {
    Object.defineProperty(navigator, "webdriver", {
      get: () => undefined,
    });
  });

  return context;
}
```

## File: src/lib/fetchURL.ts
```typescript
import { type BrowserContext } from "playwright";
import { parse } from "node-html-parser";
import { NodeHtmlMarkdown } from "node-html-markdown";
//! Дубль, удалить
// Вспомогательная функция: вырезает блок по селектору и переводит в чистый Markdown
function extractAsMarkdown(fullHtml: string, selector: string): string {
  const root = parse(fullHtml);
  const target = root.querySelector(selector);
  if (!target) return "";

  // Одна строчка вместо ручной чистки атрибутов
  return NodeHtmlMarkdown.translate(target.outerHTML, {
    ignore: ["img", "svg", "script", "style", "iframe"],
  });
}

// Та самая функция из Шага 1, которая вызывается внутри tool()
export async function fetchAndCleanPage(
  context: BrowserContext,
  url: string,
  contentSelector: string,
  paginationSelector?: string,
) {
  const page = await context.newPage();
  try {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 15000 });
    await page.waitForSelector(contentSelector, { timeout: 10000 });

    const fullHtml = await page.content();

    const content = extractAsMarkdown(fullHtml, contentSelector);
    const pagination = paginationSelector
      ? extractAsMarkdown(fullHtml, paginationSelector)
      : "Селектор пагинации не передан";

    return { content, pagination };
  } finally {
    await page.close();
  }
}
```

## File: src/lib/login.ts
```typescript
import { getBrowserContext } from "./browser.js";

async function manualLogin() {
  // Передаем false, чтобы открылось обычное окно браузера
  const context = await getBrowserContext(false);
  const page = await context.newPage();

  // Откройте нужный трекер (или просто перейдите в адресной строке руками)
  await page.goto("https://nnmclub.to/");

  console.log("🌐 Браузер открыт.");
  console.log("👉 Залогиньтесь на всех нужных трекерах, пройдите капчи.");
  console.log("👉 Когда закончите — просто закройте окно браузера.");

  // Скрипт будет висеть и ждать, пока вы сами не закроете браузер крестиком
  await new Promise<void>((resolve) => {
    context.on("close", () => resolve());
  });

  console.log("✅ Сессия успешно сохранена в профиль!");
}

manualLogin();
```

## File: src/lib/scraper.ts
```typescript
import { type BrowserContext } from "playwright";
import { parse } from "node-html-parser";
import { NodeHtmlMarkdown } from "node-html-markdown";

export interface ReleaseItem {
  category: string;
  title: string;
  url: string;
  size: string | number;
  seeds: string;
  added: string;
}

// Превращает относительные ссылки (например, viewtopic.php?t=123) в полные URL
function resolveUrl(href: string, baseUrl: string): string {
  try {
    return new URL(href, baseUrl).toString();
  } catch {
    return href;
  }
}

// Компактное извлечение раздач из таблицы (вставляем сюда!)
function extractReleasesCompact(
  fullHtml: string,
  selector: string,
  baseUrl: string,
): ReleaseItem[] {
  const root = parse(fullHtml);
  const table = root.querySelector(selector);
  if (!table) return [];

  const rows = table.querySelectorAll("tbody tr");
  const items: ReleaseItem[] = [];

  for (const row of rows) {
    const titleLink = row.querySelector("a.genmed, a.topictitle");
    if (!titleLink) continue;

    const title = titleLink.text.trim().replace(/\s+/g, " ");
    const rawHref = titleLink.getAttribute("href") || "";
    const url = resolveUrl(rawHref, baseUrl);

    const formLink = row.querySelector("a.gen");
    const category = formLink?.text.trim().replace(/\s+/g, " ") ?? "";

    const cells = row.querySelectorAll("td");
    // Индексы колонок на nnmclub: обычно 5 — размер, 6 — сиды
    const sizeString = cells[4]?.text.trim().replace(/\s+/g, " ") || "—";
    const size = Number.parseInt(sizeString.trim().split(" ")[0], 10);
    const seeds = cells[6]?.text.trim().replace(/\s+/g, " ") || "0";

    const addedString = cells[8]?.text.trim().replace(/\s+/g, " ") || "—";
    const match = addedString.match(/\d{2}-\d{2}-\d{4} \d{2}:\d{2}/);
    let added = "";
    if (match) {
      const dateStr = match[0]; // "11-12-2026 16:43"

      // Парсим дату
      const date = new Date(dateStr);

      // Выводим в JSON-формате
      added = JSON.stringify(date);
    }

    items.push({ category, title, url, size, seeds, added });
  }

  return items;
}

// Извлечение блока пагинации с преобразованием относительных ссылок в полные
function extractPagination(
  fullHtml: string,
  selector: string,
  baseUrl: string,
): string {
  const root = parse(fullHtml);
  const target = root.querySelector(selector);
  if (!target) return "";

  // Превращаем все относительные href в пагинации в абсолютные URL,
  // чтобы агент не ошибался при следующем вызове инструмента
  for (const link of target.querySelectorAll("a")) {
    const href = link.getAttribute("href");
    if (href) {
      link.setAttribute("href", resolveUrl(href, baseUrl));
    }
  }

  return NodeHtmlMarkdown.translate(target.outerHTML, {
    ignore: ["img", "svg", "script", "style", "iframe"],
  });
}

export async function fetchAndCleanPage(
  context: BrowserContext,
  url: string,
  contentSelector: string,
  paginationSelector?: string,
) {
  const page = await context.newPage();
  try {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 15000 });
    await page.waitForSelector(contentSelector, { timeout: 10000 });

    const finalUrl = page.url();
    const fullHtml = await page.content();

    const releases = extractReleasesCompact(
      fullHtml,
      contentSelector,
      finalUrl,
    );
    const pagination = paginationSelector
      ? extractPagination(fullHtml, paginationSelector, finalUrl)
      : "Селектор пагинации не передан";

    return { releases, pagination };
  } finally {
    await page.close();
  }
}
```

## File: src/lib/trackerTool.ts
```typescript
import { tool } from "@openai/agents";
import { z } from "zod";
import { type BrowserContext } from "playwright";
import { fetchAndCleanPage, type ReleaseItem } from "./scraper.js";

export function createFetchPageTool(
  context: BrowserContext,
  collectedReleases: ReleaseItem[],
) {
  let pageCount = 0;

  return tool({
    name: "fetch_tracker_page",
    description:
      "Загружает одну страницу трекера, автоматически сохраняет найденные раздачи в итоговый отчёт и возвращает блок пагинации.",
    parameters: z.object({
      url: z.string().url().describe("Полный URL страницы для парсинга"),
      contentSelector: z.string().describe("CSS-селектор блока с раздачами"),
      paginationSelector: z
        .string()
        .optional()
        .describe("CSS-селектор блока со ссылками на страницы (1, 2, След.)"),
    }),
    execute: async ({ url, contentSelector, paginationSelector }) => {
      try {
        const { releases, pagination } = await fetchAndCleanPage(
          context,
          url,
          contentSelector,
          paginationSelector,
        );

        pageCount += 1;
        collectedReleases.push(...releases);

        // Для контроля агенту отдаём только превью первых 3 раздач и пагинацию
        const preview = releases
          .map(
            (r) => `- ${r.title} | ${r.added} | ${r.size} | сидов: ${r.seeds}`,
          )
          .join("\n");

        return [
          `Страница #${pageCount} успешно обработана (${url}).`,
          `Сохранено раздач с этой страницы: ${releases.length} (всего собрано: ${collectedReleases.length}).`,
          `Примеры со страницы:\n${preview}`,
          `\n=== PAGINATION ===\n${pagination}`,
        ].join("\n");
      } catch (err) {
        return `Ошибка загрузки ${url}: ${err instanceof Error ? err.message : String(err)}`;
      }
    },
  });
}
```

## File: src/lib/utils.ts
```typescript
export function getDateContext(timeZone = "Europe/Moscow") {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  const now = new Date();
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  return {
    today: fmt.format(now),
    yesterday: fmt.format(yesterday),
  };
}
```

## File: src/application/use-cases/config-check.ts
```typescript
import type { TrackerConfig } from "../../domain/tracker-config.js";
import type { Preferences } from "../../domain/preferences.js";

export interface ConfigCheckDeps {
  loadTrackers: (path: string) => Promise<TrackerConfig[]>;
  loadPreferences: (path: string) => Promise<Preferences>;
}

const DEFAULT_TRACKERS_PATH = "config/trackers.json";
const DEFAULT_PREFERENCES_PATH = "config/preferences.json";

function formatTable(headers: string[], rows: string[][]): string {
  const widths = headers.map((header, columnIndex) =>
    Math.max(
      header.length,
      ...rows.map((row) => (row[columnIndex] ?? "").length),
    ),
  );
  const renderRow = (cells: string[]): string =>
    cells.map((cell, index) => cell.padEnd(widths[index] ?? 0)).join(" | ");
  const separator = widths.map((width) => "-".repeat(width)).join("-+-");
  return [renderRow(headers), separator, ...rows.map(renderRow)].join("\n");
}

function isSelectorsFilled(tracker: TrackerConfig): boolean {
  const {
    table,
    titleLink,
    categoryLink,
    nextPage,
    sizeColumn,
    seedsColumn,
    addedColumn,
  } = tracker.selectors;
  return (
    table.trim().length > 0 &&
    titleLink.trim().length > 0 &&
    categoryLink.trim().length > 0 &&
    nextPage.trim().length > 0 &&
    sizeColumn >= 1 &&
    seedsColumn >= 1 &&
    addedColumn >= 1
  );
}

export async function configCheck(
  args: string[],
  deps: ConfigCheckDeps,
): Promise<number> {
  const trackersPath = args[0] ?? DEFAULT_TRACKERS_PATH;
  const preferencesPath = args[1] ?? DEFAULT_PREFERENCES_PATH;

  try {
    const [trackers, preferences] = await Promise.all([
      deps.loadTrackers(trackersPath),
      deps.loadPreferences(preferencesPath),
    ]);

    const trackerRows = trackers.map((tracker) => [
      tracker.id,
      tracker.name,
      String(tracker.enabled),
      String(tracker.nsfw),
      String(tracker.authRequired),
      `${tracker.rateLimit.pageDelayMs}/${tracker.rateLimit.trackerDelayMs}/${tracker.rateLimit.coldStartDelayMs}`,
      tracker.model ?? "null",
      tracker.selectors.table.trim().length > 0 ? "✓" : "—",
    ]);

    console.log("Трекеры:");
    console.log(
      formatTable(
        [
          "id",
          "name",
          "enabled",
          "nsfw",
          "auth",
          "rateLimit",
          "model",
          "selectors?",
        ],
        trackerRows,
      ),
    );
    console.log("");

    const prefRows = [
      ["threshold", String(preferences.threshold)],
      ["categories", preferences.categories.join(", ") || "—"],
      ["keywords", preferences.keywords.join(", ") || "—"],
      ["nsfwCategories", preferences.nsfwCategories.join(", ") || "—"],
      ["nsfwModel", preferences.nsfwModel ?? "null"],
    ];

    console.log("Предпочтения:");
    console.log(formatTable(["field", "value"], prefRows));
    console.log("");

    const enabledCount = trackers.filter((item) => item.enabled).length;
    const nsfwCount = trackers.filter((item) => item.nsfw).length;
    const authCount = trackers.filter((item) => item.authRequired).length;
    const readyCount = trackers.filter(
      (item) => item.enabled && isSelectorsFilled(item),
    ).length;

    console.log(
      `Всего трекеров: ${trackers.length} | Включено: ${enabledCount} | NSFW: ${nsfwCount} | Требуют авторизации: ${authCount} | Готовы к запуску (enabled && selectors заполнены): ${readyCount}`,
    );
    console.log("✅ Config OK");
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`❌ Config error: ${message}`);
    return 1;
  }
}
```

## File: src/application/run-full-cycle.ts
```typescript
import type { ScrapeState, TrackerScrapeState } from "../domain/index.js";
import { SystemClock } from "../infrastructure/clock/system-clock.js";
import { loadTrackersConfig } from "../infrastructure/config/load-config.js";
import { PlaywrightTrackerAdapter } from "../infrastructure/playwright/playwright-tracker-adapter.js";
import {
  JsonStateStore,
  makeRunId,
} from "../infrastructure/state/json-state-store.js";
import { scrapeTrackerWithState } from "./use-cases/scrape-tracker.js";

interface FullCliOptions {
  days: number;
  headed: boolean;
  resume: boolean;
}

function parseFullArgs(
  args: string[],
): { ok: true; options: FullCliOptions } | { ok: false; error: string } {
  let days = 2;
  let headed = false;
  let resume = false;

  for (const arg of args) {
    if (arg.startsWith("--days=")) {
      const parsed = Number.parseInt(arg.slice("--days=".length), 10);
      if (Number.isNaN(parsed) || parsed < 0) {
        return { ok: false, error: "--days должно быть целым >= 0" };
      }
      days = parsed;
    } else if (arg === "--headed") {
      headed = true;
    } else if (arg === "--resume") {
      resume = true;
    }
  }
  return { ok: true, options: { days, headed, resume } };
}

export async function runFullCycle(args: string[]): Promise<number> {
  const parsed = parseFullArgs(args);
  if (parsed.ok === false) {
    console.error(`❌ ${parsed.error}`);
    return 1;
  }
  const options = parsed.options;

  const stateStore = new JsonStateStore("state");
  const clock = new SystemClock();

  try {
    const trackers = await loadTrackersConfig("config/trackers.json");
    const enabled = trackers.filter((t) => t.enabled);

    if (enabled.length === 0) {
      console.error("❌ Нет enabled-трекеров в config/trackers.json");
      return 1;
    }

    // ── State: новый run или resume ─────────────────────────────
    let state: ScrapeState;
    if (options.resume) {
      const latestId = await stateStore.latest();
      if (!latestId) {
        console.error(
          "❌ no state to resume (state/latest.json отсутствует). Запустите без --resume.",
        );
        return 1;
      }
      const loaded = await stateStore.load(latestId);
      if (!loaded) {
        console.error(`❌ state file for runId='${latestId}' не найден`);
        return 1;
      }
      if (loaded.days !== options.days) {
        console.error(
          `❌ days mismatch: state=${loaded.days}, cli=${options.days}`,
        );
        return 1;
      }
      state = loaded;
      console.log(`♻️  resume run ${state.runId} (days=${state.days})`);
    } else {
      const now = clock.now();
      state = {
        runId: makeRunId(now),
        startedAt: now.toISOString(),
        days: options.days,
        perTracker: {},
      };
      await stateStore.save(state);
    }

    // ── SIGINT: короткое сообщение; state уже на диске ──────────
    const onSigint = (): void => {
      console.log(
        `\n🛑 interrupted. State сохранён на каждой странице. Resume: npm start -- --days=${state.days} --resume`,
      );
      process.exit(130);
    };
    process.once("SIGINT", onSigint);

    const adapter = new PlaywrightTrackerAdapter({
      headless: options.headed ? false : null,
    });

    let errors = 0;
    try {
      for (const tracker of enabled) {
        const tState: TrackerScrapeState | undefined =
          state.perTracker[tracker.id];

        let resumeFromUrl: string | null = null;
        let resumeFromPage = 1;

        if (options.resume && tState) {
          if (tState.status === "done") {
            console.log(
              `⏭️  skip tracker ${tracker.id} (done, ${tState.releases.length} releases)`,
            );
            continue;
          }
          if (tState.status === "in_progress" && tState.nextPageUrl) {
            resumeFromUrl = tState.nextPageUrl;
            resumeFromPage = tState.lastPage + 1;
            console.log(
              `▶️  resume tracker ${tracker.id} from page ${resumeFromPage}`,
            );
          } else if (tState.status === "error") {
            console.log(
              `🔁 retry tracker ${tracker.id} from page 1 (previous error: ${tState.error})`,
            );
            tState.releases = [];
            tState.verdicts = [];
            tState.error = null;
            tState.lastPage = 0;
            tState.nextPageUrl = null;
          } else {
            console.log(`▶️  start tracker ${tracker.id} (pending)`);
          }
        } else {
          console.log(`▶️  start tracker ${tracker.id}`);
        }

        const result = await scrapeTrackerWithState({
          tracker,
          state,
          stateStore,
          adapter,
          clock,
          resumeFromUrl,
          resumeFromPage,
          log: (line) => console.log(line),
        });

        if (result.status === "error") {
          errors += 1;
          console.error(`❌ ${tracker.id}: ${result.error}`);
        }
      }
    } finally {
      process.removeListener("SIGINT", onSigint);
    }

    console.log("───────────────────────────────────────────────");
    const total = Object.values(state.perTracker).reduce(
      (acc, t) => acc + t.releases.length,
      0,
    );
    console.log(
      `✅ Готово. Трекеров: ${enabled.length}, ошибок: ${errors}, раздач: ${total}`,
    );
    console.log(`   state: state/run-${state.runId}.json`);
    return errors > 0 ? 1 : 0;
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

## File: src/infrastructure/config/load-config.ts
```typescript
import { readFile } from "node:fs/promises";
import type { z } from "zod";
import type { TrackerConfig } from "../../domain/tracker-config.js";
import type { Preferences } from "../../domain/preferences.js";
import { PreferencesSchema, TrackersConfigSchema } from "./schemas.js";

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

function formatIssuePath(root: string, path: PropertyKey[]): string {
  let result = root;
  for (const segment of path) {
    if (typeof segment === "number") {
      result += `[${segment}]`;
    } else {
      result += `.${String(segment)}`;
    }
  }
  return result;
}

function formatZodIssues(
  root: string,
  filePath: string,
  error: z.ZodError,
): string {
  const details = error.issues.map((issue) => {
    const fieldPath = formatIssuePath(root, issue.path);
    return `${fieldPath}: ${issue.message}`;
  });
  return `${details.join("; ")} (file: ${filePath})`;
}

async function readJsonFile(filePath: string): Promise<unknown> {
  let raw: string;
  try {
    raw = await readFile(filePath, "utf8");
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new ConfigError(`${filePath}: cannot read file (${reason})`);
  }

  try {
    return JSON.parse(raw) as unknown;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new ConfigError(`${filePath}: invalid JSON (${reason})`);
  }
}

export async function loadTrackersConfig(
  path: string,
): Promise<TrackerConfig[]> {
  const data = await readJsonFile(path);
  const parsed = TrackersConfigSchema.safeParse(data);
  if (!parsed.success) {
    throw new ConfigError(formatZodIssues("trackers", path, parsed.error));
  }
  return parsed.data;
}

export async function loadPreferencesConfig(
  path: string,
): Promise<Preferences> {
  const data = await readJsonFile(path);
  const parsed = PreferencesSchema.safeParse(data);
  if (!parsed.success) {
    throw new ConfigError(formatZodIssues("preferences", path, parsed.error));
  }
  return parsed.data;
}
```

## File: src/application/use-cases/scrape.ts
```typescript
import type { ScrapeState, TrackerScrapeState } from "../../domain/index.js";
import { SystemClock } from "../../infrastructure/clock/system-clock.js";
import { loadTrackersConfig } from "../../infrastructure/config/load-config.js";
import { PlaywrightTrackerAdapter } from "../../infrastructure/playwright/playwright-tracker-adapter.js";
import {
  JsonStateStore,
  makeRunId,
} from "../../infrastructure/state/json-state-store.js";
import { scrapeTrackerWithState } from "./scrape-tracker.js";

interface ScrapeCliOptions {
  trackerId: string | null;
  days: number;
  headed: boolean;
  maxPages: number | null;
  resume: boolean;
}

function parseScrapeArgs(
  args: string[],
): { ok: true; options: ScrapeCliOptions } | { ok: false; error: string } {
  let trackerId: string | null = null;
  let days = 2;
  let headed = false;
  let maxPages: number | null = null;
  let resume = false;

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
    } else if (arg === "--resume") {
      resume = true;
    }
  }

  return { ok: true, options: { trackerId, days, headed, maxPages, resume } };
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

  const stateStore = new JsonStateStore("state");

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

    // ── State: новый run или resume ─────────────────────────────
    let state: ScrapeState;
    if (options.resume) {
      const latestId = await stateStore.latest();
      if (!latestId) {
        console.error(
          "❌ no state to resume (state/latest.json отсутствует). Запустите без --resume.",
        );
        return 1;
      }
      const loaded = await stateStore.load(latestId);
      if (!loaded) {
        console.error(`❌ state file for runId='${latestId}' не найден`);
        return 1;
      }
      if (loaded.days !== options.days) {
        console.error(
          `❌ days mismatch: state=${loaded.days}, cli=${options.days}`,
        );
        return 1;
      }
      state = loaded;
      console.log(`♻️  resume run ${state.runId} (days=${state.days})`);
    } else {
      const now = clock.now();
      state = {
        runId: makeRunId(now),
        startedAt: now.toISOString(),
        days: options.days,
        perTracker: {},
      };
      await stateStore.save(state);
    }

    // ── Резолвим статус трекера на resume ────────────────────────
    const tState: TrackerScrapeState | undefined = state.perTracker[tracker.id];

    let resumeFromUrl: string | null = null;
    let resumeFromPage = 1;

    if (options.resume && tState) {
      if (tState.status === "done") {
        console.log(
          `⏭️  skip tracker ${tracker.id} (done, ${tState.releases.length} releases)`,
        );
        printReleases(tState.releases);
        return 0;
      }
      if (tState.status === "in_progress" && tState.nextPageUrl) {
        resumeFromUrl = tState.nextPageUrl;
        resumeFromPage = tState.lastPage + 1;
        console.log(
          `▶️  resume tracker ${tracker.id} from page ${resumeFromPage}`,
        );
      } else if (tState.status === "error") {
        console.log(
          `🔁 retry tracker ${tracker.id} from page 1 (previous error: ${tState.error})`,
        );
        // сбрасываем накопленное, чтобы не смешивать с упавшей попыткой
        tState.releases = [];
        tState.verdicts = [];
        tState.error = null;
        tState.lastPage = 0;
        tState.nextPageUrl = null;
      } else {
        console.log(`▶️  start tracker ${tracker.id} (pending)`);
      }
    } else {
      console.log(`▶️  start tracker ${tracker.id}`);
    }

    // ── SIGINT: короткое сообщение; state уже на диске ──────────
    const onSigint = (): void => {
      console.log(
        `\n🛑 interrupted. State сохранён на каждой странице. Resume: npm start -- scrape --tracker=${tracker.id} --days=${state.days} --resume`,
      );
      process.exit(130);
    };
    process.once("SIGINT", onSigint);

    const adapter = new PlaywrightTrackerAdapter({
      headless: options.headed ? false : null,
    });

    try {
      const result = await scrapeTrackerWithState({
        tracker,
        state,
        stateStore,
        adapter,
        clock,
        resumeFromUrl,
        resumeFromPage,
        log: (line) => console.log(line),
      });

      console.log("───────────────────────────────────────────────");

      const finalState = state.perTracker[tracker.id];
      printReleases(finalState?.releases ?? []);

      if (result.status === "error") {
        console.error(`❌ ${result.error}`);
        return 1;
      }

      console.log(
        `✅ Собрано: ${finalState?.releases.length ?? 0} раздач за ${options.days} дн.`,
      );
      return 0;
    } finally {
      process.removeListener("SIGINT", onSigint);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`❌ ${message}`);
    return 1;
  }
}

function printReleases(
  releases: {
    category: string;
    title: string;
    size: string;
    seeds: number;
    addedAt: string;
    url: string;
  }[],
): void {
  releases.forEach((item, index) => {
    const categoryLabel = item.category ? `[${item.category}] ` : "";
    console.log(
      `${index + 1}. ${categoryLabel}${item.title} | ${item.size} | 🌱 ${item.seeds} | ${item.addedAt}`,
    );
    console.log(`    ${item.url}`);
  });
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
  /** Номер последней полностью обработанной страницы */
  lastPage: number;
  /** URL следующей страницы для resume (null — пагинация завершена) */
  nextPageUrl: string | null;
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
  /** Запускать ли браузер в headless для этого трекера. По умолчанию true. */
  headless?: boolean;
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
  /** Override: true/false — принудительно; null — брать из TrackerConfig.headless */
  headless?: boolean | null;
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
  private readonly headlessOverride: boolean | null;
  private readonly channel: BrowserChannel;

  constructor(options: PlaywrightTrackerAdapterOptions = {}) {
    this.headlessOverride = options.headless ?? null;
    this.channel = options.channel ?? "chrome";
  }

  async *scrape(
    config: TrackerConfig,
    sinceISO: string,
    onProgress: (progress: ScrapePageProgress) => void,
    options: ScrapeOptions = {},
  ): AsyncIterable<ReleaseItem> {
    const headless = this.headlessOverride ?? config.headless ?? true;

    const context = await openPersistentContext(
      config.profileDir,
      headless,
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

      // Resume: стартуем с переданного URL и номера страницы
      let nextUrl: string | null = options.startUrl ?? config.listUrl;
      let pageNo = (options.startPage ?? 1) - 1; // дальше pageNo += 1 → startPage
      let total = 0;

      while (nextUrl !== null) {
        if (pageNo >= safetyMax) {
          hitSafetyLimit = true;
          break;
        }

        // Rate limit между страницами (первый goto — без паузы)
        if (pageNo > (options.startPage ?? 1) - 1) {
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
          // Сообщаем state, что дальше идти некуда
          if (options.onPageComplete) {
            await options.onPageComplete(pageNo, [], null);
          }
          break;
        }

        const releases: ReleaseItem[] = rows.map((row) => {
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

        // Куда идти дальше (для state и для следующей итерации)
        const resolvedNextUrl: string | null =
          sawOlder || !nextHref ? null : new URL(nextHref, pageUrl).toString();

        // Персистентность: страница полностью обработана → отдаём наружу
        if (options.onPageComplete) {
          await options.onPageComplete(pageNo, releases, resolvedNextUrl);
        }

        for (const r of releases) {
          yield r;
        }

        // Пограничная страница — все строки включили, дальше не идём
        if (sawOlder) break;

        nextUrl = resolvedNextUrl;
      }

      if (hitSafetyLimit) {
        console.warn(
          `⚠️ ${config.id}: достигнут предел страниц (${safetyMax}), пагинация остановлена`,
        );
      } else if (
        !sawOlder &&
        pageNo === 1 &&
        total > 0 &&
        !finalNextHref &&
        (options.startPage ?? 1) === 1
      ) {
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
    "headless": false,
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
```

## File: src/infrastructure/config/schemas.ts
```typescript
import { z } from "zod";
import type { Preferences } from "../../domain/preferences.js";
import type { TrackerConfig } from "../../domain/tracker-config.js";

// Проверка структурной эквивалентности типов на этапе компиляции без дублирования интерфейсов
type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false;
type Expect<T extends true> = T;

const nonNegativeInt = z.number().int().min(0, "expected non-negative integer");

export const RateLimitConfigSchema = z.object({
  pageDelayMs: nonNegativeInt,
  trackerDelayMs: nonNegativeInt,
  coldStartDelayMs: nonNegativeInt,
});

export const TrackerSelectorsSchema = z.object({
  table: z.string(),
  titleLink: z.string(),
  categoryLink: z.string(),
  sizeColumn: z
    .number()
    .int("expected integer")
    .refine((value) => value === 0 || (value >= 1 && value <= 20), {
      message: "expected 0 (disabled) or integer in range 1..20",
    }),
  seedsColumn: z
    .number()
    .int("expected integer")
    .refine((value) => value === 0 || value >= 1, {
      message: "expected 0 (disabled) or positive integer (>= 1)",
    }),
  addedColumn: z
    .number()
    .int("expected integer")
    .refine((value) => value === 0 || value >= 1, {
      message: "expected 0 (disabled) or positive integer (>= 1)",
    }),
  nextPage: z.string(),
});

export const TrackerConfigSchema = z
  .object({
    id: z.string().trim().min(1, "expected non-empty id"),
    name: z.string().trim().min(1, "expected non-empty name"),
    baseUrl: z.string().url("expected valid URL"),
    listUrl: z.string().url("expected valid URL"),
    profileDir: z.string().trim().min(1, "expected non-empty profileDir"),
    enabled: z.boolean(),
    nsfw: z.boolean(),
    authRequired: z.boolean(),
    rateLimit: RateLimitConfigSchema,
    model: z
      .string()
      .trim()
      .min(1, "expected non-empty model name")
      .nullable()
      .optional(),
    maxPagesSafety: z.number().int().min(1, "expected positive integer"),
    /** Запускать ли браузер в headless для этого трекера. По умолчанию true. */
    headless: z.boolean().optional(),
    selectors: TrackerSelectorsSchema,
  })
  .superRefine((tracker, ctx) => {
    if (!tracker.enabled) {
      return;
    }

    // Учитываем как null, так и undefined, если поле model отсутствует в JSON
    if (!tracker.model || tracker.model.trim().length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["model"],
        message: "expected non-empty model when enabled is true",
      });
    }

    const requiredStrings: Array<keyof typeof tracker.selectors> = [
      "table",
      "titleLink",
      "categoryLink",
      "nextPage",
    ];
    for (const key of requiredStrings) {
      const value = tracker.selectors[key];
      if (typeof value === "string" && value.trim().length === 0) {
        ctx.addIssue({
          code: "custom",
          path: ["selectors", key],
          message: "expected non-empty selector when enabled is true",
        });
      }
    }

    if (tracker.selectors.sizeColumn < 1 || tracker.selectors.sizeColumn > 20) {
      ctx.addIssue({
        code: "custom",
        path: ["selectors", "sizeColumn"],
        message: "expected integer in range 1..20 when enabled is true",
      });
    }

    if (tracker.selectors.seedsColumn < 1) {
      ctx.addIssue({
        code: "custom",
        path: ["selectors", "seedsColumn"],
        message: "expected positive integer (>= 1) when enabled is true",
      });
    }

    if (tracker.selectors.addedColumn < 1) {
      ctx.addIssue({
        code: "custom",
        path: ["selectors", "addedColumn"],
        message: "expected positive integer (>= 1) when enabled is true",
      });
    }
  });

export const TrackersConfigSchema = z
  .array(TrackerConfigSchema)
  .min(1, "expected at least one tracker")
  .superRefine((trackers, ctx) => {
    const seen = new Map<string, number>();
    trackers.forEach((tracker, index) => {
      const firstIndex = seen.get(tracker.id);
      if (firstIndex !== undefined) {
        ctx.addIssue({
          code: "custom",
          path: [index, "id"],
          message: `duplicate tracker id "${tracker.id}" (already defined at index ${firstIndex})`,
        });
        return;
      }
      seen.set(tracker.id, index);
    });
  });

export const PreferencesSchema = z.object({
  threshold: z
    .number()
    .min(0, "expected number >= 0")
    .max(1, "expected number <= 1"),
  categories: z.array(z.string().trim().min(1, "expected non-empty category")),
  keywords: z.array(z.string().trim().min(1, "expected non-empty keyword")),
  nsfwCategories: z.array(
    z.string().trim().min(1, "expected non-empty NSFW category"),
  ),
  nsfwModel: z
    .string()
    .trim()
    .min(1, "expected non-empty model name")
    .nullable()
    .optional(),
});

type InferredTrackerConfig = z.infer<typeof TrackerConfigSchema>;
type InferredPreferences = z.infer<typeof PreferencesSchema>;

// Expect<Equals<...>> гарантирует двустороннее совпадение ключей и типов с domain
export type _AssertTrackerConfigMatchesDomain = Expect<
  Equals<InferredTrackerConfig, TrackerConfig>
>;
export type _AssertPreferencesMatchesDomain = Expect<
  Equals<InferredPreferences, Preferences>
>;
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

  process.exitCode = await runFullCycle(process.argv.slice(2));
}

void main();
```
