---
name: Deterministic Scraping & Rate Limits
description: Enforce deterministic Playwright scraping, 1-based selectors, batch-of-5 LLM filtering, atomic state, and rate limits.
globs: ["src/infrastructure/**", "src/application/**", "src/state/**", "src/config/**", "config/**"]
alwaysApply: false
invokable: false
---

Правила сбора данных, фильтрации и сохранения состояния:

- Скрапинг — полностью детерминированный TypeScript-код (Playwright, `node-html-parser`, `cheerio`). Не вызывай LLM для навигации, пагинации или парсинга DOM.
- Индексы колонок в `TrackerConfig.selectors` — **1-based**. При чтении `querySelectorAll("td")` (0-based) обязательно конвертируй индекс (`index - 1`).
- Парсинг дат (`parse-moscow-date.ts`):
  - Для `nnmclub` (HTML вида `<td><u>1797177880</u> 13-12-2026<br>19:04</td>`) primary-источник — Unix-секунды внутри `<u>`.
  - Fallback / другие трекеры — нормализованная строка `DD-MM-YYYY HH:mm` МСК (`+03:00`) с переводом в UTC через `Intl` или ручной расчёт. Никогда не передавай `"DD-MM-YYYY HH:mm"` напрямую в `new Date()`.
- Пагинация останавливается сразу при встрече первой раздачи старше заданного периода (по умолчанию 2 дня).
- Трекеры обходятся строго **последовательно** (без параллельности). Ошибка одного трекера логируется, но не прерывает обход остальных.
- Обязательные паузы (rate limit):
  - `5` секунд между страницами одного трекера (дефолт, переопределяется через `rateLimitMs`);
  - `30` секунд между трекерами;
  - `60` секунд перед «холодным» трекером.
- Состояние сохраняется после **каждой** страницы атомарно (запись во временный файл `tmp` + `rename`) в `state/run-<timestamp>.json` с обновлением указателя `state/latest.json` (для поддержки `--resume`).
- Конфиги хранятся в JSON (`config/trackers.json`, `config/preferences.json`) и валидируются через `zod` в `src/infrastructure/config/`. У каждого трекера свой `profileDir` Playwright (ручной вход выполняется через `npm run siteAuth`).
- LLM (`http://192.168.0`) вызывается только на этапе фильтрации уже собранных раздач батчами по `5` элементов. Модель берётся из `TrackerConfig.model` (по умолчанию `gemma4:12b`; для NSFW-трекеров предусмотрена маршрутизация на отдельную локальную модель). Не используй `@openai/agents`.
