---
name: Domain Model Invariants
description: Enforce ReleaseItem, FilterVerdict, date normalization, 0.5 threshold, and HTML report format.
globs: ["src/domain/**", "src/application/**", "src/reports/**", "src/infrastructure/**"]
alwaysApply: false
invokable: false
---

Инварианты доменных моделей, фильтрации и отчёта:

- `ReleaseItem.id` — стабильный детерминированный хеш от `(trackerId + url)`. Не используй случайные UUID или автоинкремент.
- `ReleaseItem.size` — строго `string` в исходном человекочитаемом формате (например, `"1.5 GB"`). Не преобразуй размер в число и не вызывай `parseInt` / `parseFloat`.
- `ReleaseItem.addedAt` — строка ISO 8601 в UTC.
- `ReleaseItem.rawAdded` — самая надёжная сырая репрезентация даты: для `nnmclub` это Unix-секунды из тега `<u>`, для остальных трекеров — нормализованная строка `DD-MM-YYYY HH:mm` (МСК).
- `FilterVerdict` — структура `{ releaseId, include, confidence, reason, error }`:
  - `confidence` — число в диапазоне `0..1`.
  - `reason` — 1–2 предложения на русском языке с объяснением решения.
- Порог фильтрации — `0.5`: раздачи с `confidence < 0.5` отбрасываются и не попадают в итоговый отчёт.
- Дедупликация раздач между трекерами и хранение истории между запусками не выполняются.
- HTML-отчёт: один файл на запуск в `reports/`, секции сгруппированы по трекерам в порядке из `config/trackers.json`, внутри — простая таблица `title (link) | category | size | added | confidence | reason` без встроенных фильтров и поиска, с автооткрытием в браузере.
