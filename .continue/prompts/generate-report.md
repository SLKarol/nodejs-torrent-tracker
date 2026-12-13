---
name: generate-report
description: Implement ReportBuilder producing a single self-contained HTML report grouped by trackerId
invokable: true
---

Реализуй `ReportBuilder` в `src/reports/` для генерации одного автономного HTML-файла отчёта.

Требования:
- Включай только раздачи с `confidence >= 0.5`.
- Сгруппируй вывод по секциям для каждого `trackerId`.
- В каждой секции выведи HTML-таблицу со столбцами: `title` (кликабельная ссылка на `url` раздачи), `category`, `size` (исходная строка без числового парсинга), `addedAt` (ISO 8601 UTC), `confidence`, `reason` (объяснение модели по каждой раздаче).
- Экранируй все текстовые поля и проверяй схему URL перед вставкой в HTML.
- Не добавляй клиентские фильтры, поиск, сортировку и внешние JS/CSS-зависимости.
- Соблюдай Node.js ESM, строгую типизацию без `any` и комментарии на русском языке.
