# Playwright-адаптер трекеров

`PlaywrightTrackerAdapter` открывает persistent-профиль через `openPersistentContext`, загружает `listUrl`, проверяет авторизацию при `authRequired: true` и читает первую страницу таблицы `tbody tr` без LLM.

- **Новый трекер:** добавьте запись в `config/trackers.json`, укажите `selectors` и **1-based** номера колонок (`sizeColumn`, `seedsColumn`, `addedColumn`, как в CSS `td:nth-child(N)`), затем проверьте конфиг через `npm start -- config:check`.
- **Другой формат даты:** вынесите парсер рядом с `parse-moscow-date.ts` и выбирайте стратегию по `config.id` (или по полю формата в конфиге), всегда возвращая ISO 8601 UTC.
- **Другая структура разметки:** если строки лежат не в `tbody tr` и не в `td`, вынесите извлечение строк в отдельный extractor-модуль для этого семейства движков, оставив выходной тип `ReleaseItem` неизменным.
- `rawAdded` — самая надёжная сырая репрезентация даты от трекера: у nnmclub — Unix-секунды из `<u>`, иначе — нормализованная строка `DD-MM-YYYY HH:mm` в МСК.
