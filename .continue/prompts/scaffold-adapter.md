---
name: scaffold-adapter
description: Create a new Playwright TrackerAdapter from a JSON config without changing src/domain/
invokable: true
---

Создай новый `TrackerAdapter` в `src/infrastructure/` на основе переданного JSON-конфига трекера из `config/`.

Требования:
- Не изменяй файлы в `src/domain/`.
- Реализуй метод `scrape(...)`, возвращающий `AsyncIterable<ReleaseItem>`, полностью детерминированным TypeScript-кодом на Playwright без вызовов LLM.
- Используй отдельный `profileDir` трекера из конфига.
- Формируй `id` как хеш от `trackerId` + `url`, оставляй `size` строкой (без `parseInt`/`parseFloat`), парси `addedAt` из МСК `DD-MM-YYYY HH:mm` в ISO 8601 UTC.
- Останавливай пагинацию на первой раздаче старше целевого периода, соблюдай задержки `5` сек/страница (`30` сек между трекерами, `60` сек на «холодный» трекер) и сохраняй состояние после каждой страницы.
- Пиши код в стиле Node.js ESM без `any`, с комментариями на русском языке.
