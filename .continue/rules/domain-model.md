---
name: Domain Model Invariants
description: Enforce ReleaseItem, FilterVerdict, date normalization, and 0.5 confidence threshold.
globs: ["src/domain/**", "src/application/**", "src/reports/**"]
alwaysApply: false
invokable: false
---

Инварианты доменных моделей и фильтрации:

- `ReleaseItem.id` — детерминированный хеш от пары `trackerId` и `url`. Не используй случайные UUID или автоинкремент.
- `ReleaseItem.size` — строго `string` в исходном человекочитаемом формате (например, `"1.5 GB"`). Не преобразуй размер в число и не вызывай `parseInt` / `parseFloat`.
- `ReleaseItem.addedAt` — строка ISO 8601 в UTC. Исходная дата со страниц трекеров приходит в формате МСК `DD-MM-YYYY HH:mm` и должна парситься с явным учётом смещения `+03:00` перед конвертацией в UTC.
- `FilterVerdict.confidence` — число в диапазоне `0..1`.
- Порог фильтрации — `0.5`: раздачи с `confidence < 0.5` отбрасываются и не попадают в итоговый отчёт.
