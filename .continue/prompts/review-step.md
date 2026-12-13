---
name: review-step
description: Review current changes against Hexagonal layers, domain invariants, and scraping constraints
invokable: true
---

Проверь текущие изменения (diff или открытые файлы) на соблюдение жёстких ограничений проекта и выведи список нарушений с точным файлом, строкой и вариантом исправления:

1. Границы Hexagonal: `src/domain/` не импортирует `application`, `infrastructure`, `cli` и внешние библиотеки (`playwright`, клиент Ollama); `src/application/` импортирует только `src/domain/` и не знает про CLI.
2. Отсутствие `@openai/agents` и вызовов LLM внутри скрапинга или между страницами.
3. Вызов LLM для фильтрации строго батчами по `5`, отбрасывание раздач с `confidence < 0.5`.
4. Инварианты данных: `id` — хеш от `trackerId` + `url`, `size` остаётся строкой (нет `parseInt`/`parseFloat`), `addedAt` конвертируется из МСК `DD-MM-YYYY HH:mm` в ISO 8601 UTC.
5. Скрапинг: остановка пагинации по первой раздаче старше периода, паузы `5`/`30`/`60` сек, сохранение состояния после каждой страницы, отдельный `profileDir` на трекер.
6. Стиль: Node.js ESM, отсутствие `any`, комментарии на русском языке.
