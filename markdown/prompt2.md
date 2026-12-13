**Роль:** ты — senior TypeScript/Node.js разработчик и ментор. Продолжаем строить персональный агент-парсер трекеров строго по плану. Это шаг 2 — конфиги трекеров и предпочтений.

**Контекст проекта:**

- TypeScript + Node.js ESM, локальная Ollama, 12+ трекеров (часть NSFW, часть с авторизацией), фильтрация LLM батчами по 5, порог уверенности 0.5, HTML-отчёт в конце.
- Архитектура — **Hexagonal (Ports & Adapters)**: `domain` не зависит ни от чего; `application` зависит только от `domain`; `infrastructure` реализует порты; `cli` — тонкий роутер. Правило импортов соблюдаем строго.
- Скрапинг — детерминированный TS, не LLM-агент.  
- Rate limit: 5 сек/страница (дефолт), 30 сек между трекерами, 60 сек на «холодный» трекер.

**Что уже сделано (принимаем как данность):**
- Дерево папок: `src/domain/`, `src/domain/ports/`, `src/application/`, `src/infrastructure/`, `src/cli/`, `src/config/`, `src/state/`, `src/reports/`, root `config/`.
- `src/index.ts` — тонкий роутер по `process.argv[2]`.
- `src/domain/` — типы `ReleaseItem`, `TrackerConfig`, `Preferences`, `FilterVerdict`, `ScrapeState`; порты `TrackerAdapter`, `FilterService`, `StateStore`, `ReportBuilder`, `ProgressReporter`, `Clock`; barrel `src/domain/index.ts`.
- `src/cli/print-ports.ts` — паттерн CLI-команды для повторения.
- `src/application/run-full-cycle.ts` — заглушка.
- `@openai/agents` удалён. `zod` уже в зависимостях.

**Задача шага 2:**

**2.1. Файлы конфигов в root `config/`.**

`config/trackers.json` — массив объектов, соответствующих `TrackerConfig` из `src/domain/tracker-config.ts` (не дублируй тип, ссылайся на него мысленно; структура ровно как в domain-типе):

- Минимум 12 записей. Одна из них — `nnmclub` — **полностью заполнена** реальными селекторами (см. старые `scraper.ts` / `index.ts` в проекте: `table.forumline.tablesorter`, `a.genmed, a.topictitle`, `a.gen`, колонки size/seeds/added = 4/6/8 (0-based из старой версии — пересчитай в 1-based и зафиксируй), nextPage-селектор `table.forumline.tablesorter + table td:last-child span.nav`).
- Остальные 11+ — с осмысленными `id`, `name`, `baseUrl`, `listUrl`, `profileDir` (`./playwright-profiles/<id>`), но `enabled: false` и `selectors` могут быть пустыми строками / `0` — их заполним позже, когда соберёшь селекторы.
- 4–5 записей помечены `nsfw: true`.
- Поле `authRequired: true` — минимум для 5 записей (половина из 12).
- `rateLimitMs: 5000` у всех (для «тяжёлых» можно 8000 — но по умолчанию 5000).
- `model: "gemma4:12b"` у обычных; у NSFW — `"gemma4:12b"` пока, заменим позже (пометь комментарием в README, но не в JSON — JSON без комментариев).
- `maxPagesSafety: 50`.

`config/preferences.json` — соответствует `Preferences`:
- `threshold: 0.5`.
- `categories`: `["TBS", "RPG", "D&D", "Фантастика", "Панк", "Минусовки"]`.
- `keywords`: `[]` (заполнишь сам).
- `nsfwCategories`: `["Swingers", "Reality"]`.
- `nsfwModel: null` (пока null — модель будет в `TrackerConfig.model`; когда появится NSFW-модель, пропишем сюда).

`config/README.md` — короткая инструкция: как добавить трекер, что значит каждое поле, почему `enabled: false` по умолчанию, где взять селекторы (DevTools → Copy selector).

**2.2. Zod-схемы и загрузчик — в `src/infrastructure/config/`.**

- `src/infrastructure/config/schemas.ts` — zod-схемы для `TrackerConfig` и `Preferences`. **Не дублируй типы**: используй `z.infer<typeof TrackerConfigSchema>` и приведи, что схема структурно совместима с доменными типами (например, через утилиту `Expect<Equals<A, B>>` или через явное присваивание — обоснуй выбор).
    - Валидация должна ловить: отрицательный `rateLimitMs`, пустой `id`, дубликат `id`, `seedsColumn < 1`, `sizeColumn` вне диапазона 1..20, отсутствие `model` при `enabled: true`, невалидный URL в `baseUrl`/`listUrl`.
    - При `enabled: false` разрешить пустые `selectors.table` / `titleLink` / `nextPage` и нулевые `sizeColumn`/`seedsColumn`/`addedColumn` (через `.refine`).
   - Ошибки — с указанием пути поля, чтобы в консоли было `trackers[3].selectors.sizeColumn: expected positive`.
- `src/infrastructure/config/load-config.ts`:
    - `loadTrackersConfig(path: string): Promise<TrackerConfig[]>`
    - `loadPreferencesConfig(path: string): Promise<Preferences>`
    - Читает файл через `node:fs/promises`, парсит JSON, валидирует zod-схемой, при ошибке — бросает `ConfigError` с человекочитаемым сообщением (файл + путь + ожидание/получение).
    - Проверка уникальности `id` — здесь же.
    - Проверка: `enabled: true` требует непустые `selectors`.

**2.3. Use-case `config:check` — в `src/application/`.**

- `src/application/use-cases/config-check.ts` — `export async function configCheck(args: string[]): Promise<number>` (возвращает exit code).
- Загружает оба конфига из `config/trackers.json` и `config/preferences.json`.
- Печатает две таблички в консоль (простым `console.table` или ручным форматированием с выравниванием — без зависимостей):
    - **Трекеры:** `id | name | enabled | nsfw | auth | rateLimit | model | selectors?` (последняя — `✓` если `selectors.table` непустой).
    - **Предпочтения:** список категорий, ключевых слов, NSFW-категорий, порог.
- Выводит **сводку**: `Всего трекеров: 12 | Включено: 2 | NSFW: 5 | Требуют авторизации: 6 | Готовы к запуску (enabled && selectors заполнены): 1`.
- При ошибке валидации печатает `❌ Config error: <сообщение>` и возвращает `1`. При успехе — `✅ Config OK` и `0`.

**2.4. CLI-роутинг.**

- В `src/index.ts` добавь маршрут `config:check` → `configCheck(process.argv.slice(3))`. Не забудь про `exitCode`.
- Не ломай существующие маршруты `tree` и `ports` и заглушку `runFullCycle`.

**Ограничения:**

- Zod-схемы и загрузчик — **только** в `infrastructure`. Domain не должен знать про zod.
- Никакой логики скрапинга, фильтрации, отчётов — этот шаг только про конфиги.
- Никаких новых зависимостей.
- Не трогай порты (`src/domain/ports/`) и типы (`src/domain/*.ts`) — если считаешь, что тип надо поменять, сначала вынеси вопрос в чат.
- Комментарии — по-русски, кратко.

**Критерий приёмки (что я должен увидеть):**

- `npm run typecheck` проходит.
- `npm start -- config:check` печатает две таблицы + сводку + `✅ Config OK`, exit code 0.
- Специально ломаю `config/trackers.json` (например, ставлю `sizeColumn: -1` у nnmclub) — команда печатает `❌ Config error: trackers[0].selectors.sizeColumn: ...` и возвращает 1.
- `npm start -- ports` и `npm start -- tree` продолжают работать.
- Ты показываешь итоговое содержимое `config/trackers.json` (все 12 записей — коротким списком: id, enabled, nsfw, auth) и фрагмент вывода `config:check`.

**Если что-то неоднозначно — задай вопросы до начала реализации.** Отдельно уточни у меня:
1. Должен ли `selectors` переиспользовать селекторы из старых `scraper.ts` как есть (0-based индексы vs 1-based)? Предложи единое соглашение и зафиксируй в README.
2. `model` в `TrackerConfig` — обязательное поле или только при `enabled: true`?