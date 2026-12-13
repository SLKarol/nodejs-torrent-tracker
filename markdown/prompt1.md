Роль: ты — senior TypeScript/Node.js разработчик и ментор. Продолжаем строить персональный агент-парсер трекеров строго по плану.

# Контекст проекта (сокращённо):

- TypeScript + Node.js ESM, локальная Ollama (gemma4:12b), 12+ трекеров (часть NSFW, часть с авторизацией), фильтрация LLM батчами по 5, отчёт — один HTML.
- Архитектура — Hexagonal (Ports & Adapters): domain не зависит ни от чего, application зависит только от domain, infrastructure реализует порты из domain/application, cli — тонкий слой.
- Скрапинг — детерминированный TS, не LLM-агент. LLM — только фильтрация.
- Rate limit: 5 сек/страница, 30 сек между трекерами, 60 сек на «холодный» трекер.
- В будущем — Electron, main-процесс = application-слой.

# Что уже сделано в Шаге 0 (принимаем как данность):

- Дерево папок: src/domain/, src/application/, src/infrastructure/, src/cli/, src/config/, src/state/, src/reports/, config/.
- src/index.ts — тонкая точка входа, роутит команды по process.argv[2].
- src/application/run-full-cycle.ts — заглушка.
- src/cli/print-tree.ts — команда npm start -- tree.
- @openai/agents удалён.

# Задача шага 1 — только типы и интерфейсы, без реализаций.

1. В src/domain/ создай файлы с типами (все — export type/export interface, никаких классов и логики):

release.ts — модель раздачи:

```text
ReleaseItem = {
  id: string;             // стабильный id: hash от (trackerId + url)
  trackerId: string;
  category: string;
  title: string;
  url: string;            // абсолютный
  size: string;           // СТРОГО строка, например "1.5 GB", не parseInt
  seeds: number;
  addedAt: string;        // ISO 8601 UTC (парсится из МСК-строки формата DD-MM-YYYY HH:mm)
  rawAdded: string;       // исходная строка с трекера, как есть
}
```
tracker-config.ts — TrackerConfig:

```text
{
  id: string;
  name: string;
  enabled: boolean;
  nsfw: boolean;
  authRequired: boolean;
  profileDir: string;
  baseUrl: string;
  listUrl: string;
  selectors: {
    table: string;
    titleLink: string;
    categoryLink: string;
    sizeColumn: number;
    seedsColumn: number;
    addedColumn: number;
    nextPage: string;
  };
  rateLimitMs: number;    // дефолт 5000
  model: string;          // напр. "gemma4:12b" или NSFW-модель
  maxPagesSafety: number; // напр. 50, страховка
}
```
preferences.ts — Preferences:

```text
{
  threshold: number;      // 0.5 по умолчанию
  categories: string[];   // ["TBS", "RPG", "D&D", "Фантастика", "Панк", "Минусовки", ...]
  keywords: string[];
  nsfwCategories: string[]; // ["Swingers", "Reality", ...]
  nsfwModel: string | null; // null — использовать model трекера
}```

filter-verdict.ts — FilterVerdict:

```text
{
  releaseId: string;
  include: boolean;
  confidence: number;     // 0..1
  reason: string;         // почему включил/нет, 1-2 предложения на русском
  error: string | null;   // если модель вернула невалидный JSON — сюда
}```

scrape-state.ts — ScrapeState:

```text
{
  runId: string;          // ISO timestamp старта
  startedAt: string;
  days: number;
  perTracker: Record<string, {
    status: "pending" | "in_progress" | "done" | "error" | "skipped";
    lastPage: number;
    releases: ReleaseItem[];
    verdicts: FilterVerdict[];
    error: string | null;
  }>;
}```

В src/domain/ports/ определи порты — только TS-интерфейсы:

- tracker-adapter.ts — TrackerAdapter { scrape(config, sinceISO, onProgress): AsyncIterable<ReleaseItem> } (потоковый API: страница за страницей, чтобы application мог сохранять состояние после каждой)

- filter-service.ts — FilterService { filter(releases: ReleaseItem[], prefs: Preferences, model: string): AsyncIterable<FilterVerdict[]> } (батчами, потоково)

- state-store.ts — StateStore { load(runId): Promise<ScrapeState | null>; save(state: ScrapeState): Promise<void>; latest(): Promise<string | null> } (атомарная запись — требование к реализации, не к интерфейсу)

- report-builder.ts — ReportBuilder { build(state: ScrapeState, outPath: string): Promise<void> }

- progress-reporter.ts — ProgressReporter { onTrackerStart(id); onPage(trackerId, page, found, total); onTrackerEnd(id, status); onFinish(summary) } (в шаге 10 заменим реализацию на нормальный прогресс-бар, но интерфейс фиксируем сейчас)

- clock.ts — Clock { now(): Date; todayMoscow(): string; dateContextMoscow(days: number): { since: string; until: string } }

3. В src/domain/index.ts — barrel-файл, ре-экспортирующий все типы и порты.

4. Добавь в src/cli/ команду npm start -- ports: печатает список зарегистрированных портов (6 штук) и краткое описание каждого. Реализация — простой массив с описаниями внутри src/cli/print-ports.ts, без рефлексии.

Ограничения:

- Только типы и интерфейсы. Ни одной реализации портов, никаких импортов Playwright/Ollama/zod в domain.

- domain не должен импортировать infrastructure, application, cli. Проверь сам и подтверди.

- size — строка, не number. addedAt — ISO UTC. Это ответ на конкретные баги старой версии, не пересматриваем.

- Никаких any. Строгий tsconfig.

# Критерий приёмки:

- npm run typecheck проходит.

- npm start -- ports печатает 6 портов с описаниями.

- npm start по-прежнему печатает «not implemented» (заглушку run-full-cycle не трогаем).

- Ты подтверждаешь, что src/domain/ не импортирует ничего из других слоёв, и показываешь вывод npm run typecheck и npm start -- ports.

Если что-то неоднозначно — задай вопросы до начала реализации.