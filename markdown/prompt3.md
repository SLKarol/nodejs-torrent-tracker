**Роль:** ты — senior TypeScript/Node.js разработчик и ментор. Продолжаем строить персональный агент-парсер трекеров строго по плану. Это шаг 3 — первый работающий адаптер (nnmclub).

**Контекст проекта:**

- TypeScript + Node.js ESM. Архитектура Hexagonal: `domain` (типы + порты) → `application` (use-cases) → `infrastructure` (адаптеры Playwright/Ollama/FS) → `cli` (тонкий роутер).
- Скрапинг — детерминированный TS-код, **никаких LLM-агентов**. LLM вызывается только на фильтрации (позже).
- Rate limit: 5 сек/страница, 30 сек между трекерами, 60 сек на «холодный» трекер. Задаётся в `TrackerConfig.rateLimitMs`.
- `size` в `ReleaseItem` — строка (`"1.5 GB"`), не `parseInt`. `addedAt` — ISO 8601 UTC, парсится из МСК-строки `DD-MM-YYYY HH:mm`. `id` — стабильный hash от `(trackerId + url)`.
- Колонки в `selectors` — **1-based** (соглашение из `config/README.md` шага 2).

**Что уже сделано (принимаем как данность):**
- `src/domain/` — все типы и порты (`TrackerAdapter`, `FilterService`, `StateStore`, `ReportBuilder`, `ProgressReporter`, `Clock`), barrel `src/domain/index.ts`.
- `src/domain/ports/tracker-adapter.ts` — `TrackerAdapter { scrape(config, sinceISO, onProgress): AsyncIterable<ReleaseItem> }`.
- `src/infrastructure/config/load-config.ts` — `loadTrackersConfig()` с zod-валидацией.
- `config/trackers.json` — 12+ трекеров, `nnmclub` заполнен реальными селекторами, остальные — `enabled: false`.
- `src/application/use-cases/config-check.ts` — рабочий use-case + `npm start -- config:check`.
- `src/index.ts` — тонкий роутер, есть `tree`, `ports`, `config:check`, заглушка `runFullCycle`.
- Старые `browser.ts`, `scraper.ts`, `trackerTool.ts`, `fetchURL.ts` в проекте есть, но не подключены к новой архитектуре. Используй их как источник логики и селекторов, **но код переноси в новый слой**, старые файлы не трогай.
- `@openai/agents` удалён.

**Задача шага 3 — только скрапинг, без фильтрации и отчётов.**

**3.1. Playwright-адаптер в `src/infrastructure/playwright/`.**

- `src/infrastructure/playwright/browser-context.ts` — фабрика persistent context. По сути — перенос `browser.ts` из старого проекта, но:
    - параметры приходят снаружи (`profileDir`, `headless`), а не хардкодятся;
    - имя функции другое (например, `openPersistentContext(profileDir, headless): Promise<BrowserContext>`), без глобального состояния;
    - не тащим `channel: "chrome"` вслепую — сделай это **параметром** (`channel: "chrome" | "chromium"`), дефолт `"chrome"` (как в старом проекте). Аргументы по обходу детекта (`--disable-blink-features=AutomationControlled`, `--headless=new`, `addInitScript` с `navigator.webdriver`) — переноси как было;
    - `profileDir` создаётся, если его нет.
- `src/infrastructure/playwright/playwright-tracker-adapter.ts` — реализация `TrackerAdapter`:
    - `async *scrape(config: TrackerConfig, sinceISO: string, onProgress: (page, found) => void): AsyncIterable<ReleaseItem>`
    - Открывает одну страницу через `openPersistentContext(config.profileDir, true)`.
    - Переходит на `config.listUrl`, ждёт `config.selectors.table` (таймаут 15 сек).
    - **Проверка авторизации:** если `config.authRequired === true` и на странице есть маркер «не залогинен» (например, форма логина / отсутствие `config.selectors.table` в течение 5 сек) — бросает `AuthRequiredError` с понятным сообщением: `"tracker <id>: требуются авторизация. Запустите npm run siteAuth"` и предлагает конкретную команду. Не пытайся логиниться автоматически.
    - Парсит строки таблицы: `<tbody> tr`, для каждой строки ищет `titleLink` (по `selectors.titleLink`), `categoryLink` (по `selectors.categoryLink`), берёт `size`/`seeds`/`added` по 1-based индексам колонок (помни: `querySelectorAll("td")` возвращает 0-based массив — конвертируй при чтении).
    - Парсинг даты — отдельная чистая функция в `src/infrastructure/playwright/parse-moscow-date.ts`:
        - вход: строка вида `"11-12-2026 16:43"` (может быть с лишними пробелами, суффиксами);
        - выход: ISO строка UTC (`"2026-12-11T13:43:00.000Z"` — МСК = UTC+3, но **учти**: трекер может быть в MSK, но формат даты не подразумевает timezone. Используй `Intl.DateTimeFormat` или расчёт вручную; **не** `new Date("11-12-2026 16:43")` — он парсит в локальной TZ хоста);
        - тесты не пишем, но сделай функцию детерминированной и понятной.
    - `seeds` — в `ReleaseItem` это `number`. Строка вида `"12"` → `12`; если `"—"` или пусто → `0`. Никаких `parseInt("1.5 GB")` — только для seeds.
    - `id` — стабильный: `createHash("sha1").update(trackerId + "\n" + absoluteUrl).digest("hex").slice(0, 16)` (node:crypto).
    - Пагинации на этом шаге **нет** — берём только первую страницу. `--pages` игнорируется (или ограничиваем одной), чтобы не тянуть логику шага 4 сюда. Если очень хочется — `maxPages` в CLI, но тогда шаг 4 будет тривиальным; **согласуй со мной до реализации**.
    - `onProgress(1, releases.length)` вызывается один раз после парсинга.

**3.2. Use-case `scrape` в `src/application/use-cases/scrape.ts`.**

- `export async function scrape(args: string[]): Promise<number>`
- Парсинг argv: `--tracker=<id>`, `--days=<n>` (по умолчанию 2). `--pages` в этом шаге не реализуем — если передан, печатаем `⚠️ --pages игнорируется (будет в шаге 4)`, но не падаем.
- Загружает `loadTrackersConfig()`, находит трекер по `id`. Если не найден — `❌ Tracker '<id>' not found`, exit 1. Если `enabled: false` — `⚠️ Tracker '<id>' disabled in config, but scrape runs anyway` (для отладки).
- `sinceISO` считает через `Clock`-порт: `clock.dateContextMoscow(days).since` — **реализуй clock в `src/infrastructure/clock/system-clock.ts`** (реализация простая: `new Date()` + `Intl.DateTimeFormat` для МСК; используй логику из старого `utils.ts`, но не подключай сам файл).
- Вызывает `adapter.scrape(...)`, собирает результаты в массив, по завершении печатает их.
- **Формат вывода в консоль** (ровно такой, чтобы я видел, что парсинг правильный):
    text
    
    📄 Page 1: 15 releases
    ───────────────────────────────────────────────
    1. [TBS] Название раздачи | 1.5 GB | 🌱 12 | 2026-12-11T13:43:00.000Z
        https://nnmclub.to/forum/viewtopic.php?t=123456
    2. ...
    
    В заголовке — `category`, `title`, `size` как есть, `seeds` с эмодзи, `addedAt` ISO. Под каждой — URL.
    
- Итоговая сводка в конце: `✅ Собрано: N раздач за <N> дн.`.
- Exit code: `0` при успехе, `1` при ошибке.

**3.3. CLI-роутинг.**

- `src/index.ts`: маршрут `scrape` → `scrape(process.argv.slice(3))`, exitCode.
- Не ломай `tree`, `ports`, `config:check`, `runFullCycle`.

**3.4. README-заметка.**

- В `src/infrastructure/playwright/README.md` — 5–10 строк: как устроен адаптер, как добавить новый трекер (что менять в `trackers.json`, что делать, если трекер отдаёт дату в другом формате, что делать, если структура таблицы не как у nnmclub).

**Ограничения:**

- Никакой логики фильтрации, отчётов, `StateStore` (это шаги 5, 6, 9). Только скрапинг + вывод.
- Playwright — только в `infrastructure`. `application` и `domain` не импортируют Playwright.
- `browser.ts` / `scraper.ts` из старого проекта — **не подключай**. Код переноси. Старые файлы можешь оставить как есть (или удалить, если уверен, что шаг 3 стабилен — но по умолчанию не трогай).
- Никаких новых зависимостей (`node:crypto`, `node:fs/promises` — ок, они встроены).
- Никаких `any`. `size` — строка. `addedAt` — ISO UTC. Это ответы на баги старой версии.
- Headless по умолчанию `true` (для CI/автоматизации), но сделай параметром CLI `--headed`, чтобы я мог открыть окно и глазами проверить, что парсится именно то, что нужно.

**Критерий приёмки (что я должен увидеть):**

- `npm run typecheck` проходит.
- `npm start -- scrape --tracker=nnmclub` печатает минимум 10 раздач в формате выше; у всех `size` со единицей измерения (`"1.5 GB"`), `addedAt` в ISO UTC, `url` абсолютный кликабельный.
- **Проверка таймзоны:** в `addedAt` для раздачи с трекера `addedString = "11-12-2026 16:43"` должно быть `2026-12-11T13:43:00.000Z` (16:43 МСК − 3 часа = 13:43 UTC). Покажи мне одну такую строку.
- **Проверка авторизации:** если временно поставить `authRequired: true` у nnmclub без логина в профиле — команда падает с `AuthRequiredError` и подсказкой запустить `npm run siteAuth`. Покажи мне этот вывод.
- `npm start -- scrape --tracker=unknown` → exit 1 с `❌ Tracker 'unknown' not found`.
- `npm start -- scrape --tracker=nnmclub --headed` открывает окно, парсит ту же страницу.
- `npm start -- config:check`, `npm start -- ports`, `npm start -- tree` продолжают работать.
- Ты показываешь мне фрагмент реального вывода `scrape` (5–10 строк) и скриншот/подтверждение проверки таймзоны.

**Если что-то неоднозначно — задай вопросы до начала реализации. Отдельно уточни у меня:**

1. Как определять «не залогинен» на nnmclub — по какому селектору надёжнее (форма логина `form[action*="login"]` или отсутствие блока `<a href="profile.php?...">`)? Предложи вариант.
2. `--pages` в этом шаге игнорируем — согласен? (Я склоняюсь к «да, чтобы не размазывать шаг 4».) Если хочешь минимальную пагинацию здесь — обоснуй, и мы скорректируем план.