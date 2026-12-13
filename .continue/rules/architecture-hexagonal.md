---
name: Hexagonal Architecture Boundaries
description: Enforce layer import rules and forbid rejected frameworks across src/.
globs: ["src/**"]
alwaysApply: false
invokable: false
---

Проект построен по Hexagonal Architecture (Ports & Adapters). Каталоги: `src/domain/`, `src/application/`, `src/infrastructure/`, `src/cli/`, `src/config/`, `src/state/`, `src/reports/`, `config/`.

## Разрешённые импорты между слоями

- `src/domain/**` — не импортирует ничего из `src/application/`, `src/infrastructure/`, `src/cli/`, `src/config/`, `src/state/`, `src/reports/`.
- `src/application/**` — импортирует только из `src/domain/` (сущности, value objects и порты/интерфейсы).
- `src/infrastructure/**` — импортирует из `src/domain/` для реализации портов (адаптеры трекеров, клиент Ollama, хранилище состояния).
- `src/cli/**` — импортирует из `src/application/` и выступает точкой сборки зависимостей (composition root), передавая реализации портов в use cases.

## Жёсткие запреты

- Не импортируй `playwright`, клиент Ollama, `node:fs` и сетевые библиотеки в `src/domain/` и `src/application/`.
- Не допускай знаний о CLI (аргументы командной строки, коды выхода процесса, вывод в консоль) внутри `src/application/`.
- Не добавляй `@openai/agents` и любые агентные фреймворки ни в один слой проекта.
