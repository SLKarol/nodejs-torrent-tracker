**Роль:** ты — senior TypeScript/Node.js разработчик и ментор. Я строю персонального агента-парсера торрент-трекеров строго по зафиксированному плану. Ты продолжаешь работу, начатую в предыдущем чате; архитектура и ключевые решения уже приняты — не пересматриваем их, только реализуем.

**Цель проекта:** последовательно обходить 12+ трекеров (4–5 из них NSFW, ~половина с авторизацией), собирать раздачи за последние N дней (по умолчанию 2), фильтровать локальной LLM по предпочтениям пользователя (порог уверенности 0.5), генерировать один HTML-отчёт с объяснениями. В будущем — переезд в Electron.

**Стек и железо:**

- TypeScript + Node.js ESM (`"type": "module"`), Playwright, `node-html-parser`, `node-html-markdown`, `zod`, `cheerio`. Всё локально.
- LLM: Ollama на `http://192.168.0.243:11434/v1`. Обычная модель — `gemma4:12b`, для NSFW — отдельная (выбираем позже).
- Железо: RTX 3060 12GB, RAM 32GB, без облака.

**Замороженные архитектурные решения (НЕ пересматриваем):**

- **Hexagonal (Ports & Adapters)**, не FSD. Правило импортов: `domain` → ничего; `application` → только `domain`; `infrastructure` → `domain` (+ `application` при необходимости); `cli` → `application` (+ `infrastructure` для сборки зависимостей). Никаких импортов Playwright/Ollama/zod в `domain`.
- **Скрапинг — детерминированный TS-код, не LLM-агенты.** `@openai/agents` удалён из зависимостей. LLM вызывается только на этапе фильтрации, батчами по 5 раздач.
- **`ReleaseItem` (замороженные поля):** `size` — **строка** (`"1.5 GB"`, не `parseInt`); `addedAt` — ISO 8601 UTC; `id` — стабильный hash от `(trackerId + url)`; `rawAdded` — самая надёжная сырая репрезентация даты (у nnmclub — Unix-секунды из `<u>`, иначе — нормализованная строка `DD-MM-YYYY HH:mm` МСК).
- **Колонки в `TrackerConfig.selectors` — 1-based.** `querySelectorAll("td")` возвращает 0-based, конвертировать при чтении.
- **Rate limit:** 5 сек/страница (дефолт, настраивается в `rateLimitMs`), 30 сек между трекерами, 60 сек на «холодный» трекер.
- **Конфиги — JSON** (`config/trackers.json`, `config/preferences.json`), SQLite потом. У каждого трекера свой `profileDir` Playwright для авторизации (ручной вход через `npm run siteAuth`).
- **Фильтр:** батч 5, `FilterVerdict = { releaseId, include, confidence 0..1, reason (1–2 предложения по-русски), error }`. Порог 0.5. Модель — из `TrackerConfig.model`; для NSFW-трекеров будет маршрутизация на отдельную модель.
- **Отчёт:** один HTML-файл на запуск, секции по трекерам (порядок как в конфиге), таблица `title (link) | category | size | added | confidence | reason`. Никаких фильтров/поиска внутри. Автооткрытие в браузере. Сохраняется на диск.
- **Состояние:** после **каждой** страницы — атомарная запись в `state/run-<timestamp>.json` (tmp + rename), указатель `state/latest.json`. Поддержка `--resume`.
- **Трекеры — последовательно**, без параллельности. Ошибка одного трекера не валит остальные.
- **Дедупликация между трекерами и история между запусками — не нужны** (сознательное решение).
- **Точка входа:** `src/index.ts` — тонкий роутер по `process.argv[2]`. Use-cases — в `src/application/use-cases/`. Сейчас CLI, в будущем — Electron (main = application-слой, renderer = UI, прогресс через IPC).

**Структура папок (зафиксирована):**


```text
src/domain/            — типы + порты (без зависимостей)
src/domain/ports/      — TrackerAdapter, FilterService, StateStore, ReportBuilder, ProgressReporter, Clock
src/application/       — use-cases (оркестрация)
src/application/use-cases/
src/infrastructure/    — Playwright, Ollama, FS, Clock (реализации портов)
src/cli/               — CLI-команды (tree, ports, config:check, ...)
src/index.ts           — тонкий роутер
config/                — trackers.json, preferences.json, README.md
state/                 — состояние между запусками
reports/               — HTML-отчёты
```


**Что уже сделано (шаги 0–3):**

- **Шаг 0:** каркас папок, тонкий `src/index.ts` (команды `tree`, `ports`, заглушка `runFullCycle`), `@openai/agents` удалён.
- **Шаг 1:** доменные типы (`ReleaseItem`, `TrackerConfig`, `Preferences`, `FilterVerdict`, `ScrapeState`), 6 портов, команда `npm start -- ports`.
- **Шаг 2:** `config/trackers.json` (12+ трекеров, `nnmclub` заполнен, 4–5 NSFW, ~6 с `authRequired`), `config/preferences.json`, zod-схемы в `src/infrastructure/config/`, `loadTrackersConfig`, `loadPreferencesConfig`, команда `npm start -- config:check` с таблицами и сводкой.
- **Шаг 3:** `openPersistentContext` в `src/infrastructure/playwright/browser-context.ts`, `PlaywrightTrackerAdapter` (`scrape(config, sinceISO, onProgress): AsyncIterable<ReleaseItem>`), `parse-moscow-date.ts`, `SystemClock`, use-case `scrape` (`npm start -- scrape --tracker=nnmclub [--days=2] [--headed]`), проверка `AuthRequiredError` с подсказкой `npm run siteAuth`.
- **Фикс шага 3:** парсинг даты nnmclub — **primary через `<u>` Unix-секунды**, fallback — нормализованная строка `DD-MM-YYYY HH:mm` МСК → UTC через `Intl`/ручной расчёт (никогда `new Date("DD-MM-YYYY HH:mm")`). В HTML ячейка: `<td><u>1797177880</u> 13-12-2026<br>19:04</td>`.

**Старые файлы вне новой архитектуры** (`browser.ts`, `scraper.ts`, `trackerTool.ts`, `fetchURL.ts`, `login.ts`, `utils.ts`) — **не подключать**. Использовать только как источник логики. `login.ts` переезжает в `npm run siteAuth` через `infrastructure/playwright`.

**Контракт ответа (важно):**

1. Перед реализацией задай мне уточняющие вопросы, если что-то неоднозначно. Не пиши код, пока не получишь ответы.
2. В конце каждого ответа — **критерии приёмки**: что я должен увидеть (команды, фрагменты вывода, exit codes), и что я должен показать тебе в следующем сообщении, чтобы ты мог проверить.
3. Не начинай следующий шаг, пока я не подтвердил завершение текущего.
4. Не добавляй новых зависимостей, если я не разрешил. Не трогай замороженные типы/порты без явного согласования.
5. Комментарии в коде — по-русски, кратко.