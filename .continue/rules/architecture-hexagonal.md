---
name: Hexagonal Architecture Boundaries
description: Enforce layer import rules, folder structure, and forbid rejected/legacy frameworks across src/.
globs: ["src/**"]
alwaysApply: false
invokable: false
---

Проект построен по Hexagonal Architecture (Ports & Adapters), без FSD. Будущий переезд в Electron: `main` = `application`-слой, `renderer` = UI, прогресс через IPC.

## Структура проекта

- `src/domain/` — типы + порты (без зависимостей)
- `src/domain/ports/` — `TrackerAdapter`, `FilterService`, `StateStore`, `ReportBuilder`, `ProgressReporter`, `Clock`
- `src/application/` — use-cases (оркестрация) в `src/application/use-cases/`
- `src/infrastructure/` — Playwright, Ollama, FS, Clock, Zod-схемы (реализации портов)
- `src/cli/` — CLI-команды (`tree`, `ports`, `config:check`, `scrape`, ...)
- `src/index.ts` — тонкий роутер по `process.argv[2]`
- `config/` — `trackers.json`, `preferences.json`, `README.md`
- `state/` — состояние между запусками (`run-<timestamp>.json`, `latest.json`)
- `reports/` — итоговые HTML-отчёты

## Разрешённые импорты между слоями

- `src/domain/**` — не импортирует ничего из других слоёв и внешних библиотек.
- `src/application/**` — импортирует только из `src/domain/` (сущности, value objects и порты/интерфейсы).
- `src/infrastructure/**` — импортирует из `src/domain/` (и `src/application/` при необходимости) для реализации портов.
- `src/cli/**` — импортирует из `src/application/` и `src/infrastructure/` (composition root), передавая реализации портов в use-cases.

## Жёсткие запреты

- Не импортируй `playwright`, клиент Ollama, `zod`, `node:fs` и сетевые библиотеки в `src/domain/` и `src/application/`.
- Не допускай знаний о CLI (аргументы командной строки, коды выхода процесса, вывод в консоль) внутри `src/application/`.
- Не добавляй `@openai/agents` и любые агентные фреймворки ни в один слой проекта.
- Не подключай и не импортируй legacy-файлы вне новой архитектуры (`browser.ts`, `scraper.ts`, `trackerTool.ts`, `fetchURL.ts`, `login.ts`, `utils.ts`). Их можно использовать только как справочник логики.
