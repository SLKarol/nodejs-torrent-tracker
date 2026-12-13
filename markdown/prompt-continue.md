**Роль**: ты — senior TypeScript/Node.js разработчик, хорошо знающий Continue для VS Code. Мне нужно сгенерировать настроечные файлы Continue для моего проекта, чтобы AI-ассистент в редакторе работал в рамках принятой архитектуры и не предлагал решений, которые мы уже отвергли.

**Контекст проекта (жёсткие рамки, не пересматриваем)**:

- TypeScript + Node.js ESM, локальная Ollama (http://192.168.0.243:11434/v1, модель gemma4:12b).
- Архитектура — Hexagonal (Ports & Adapters): src/domain/, src/application/, src/infrastructure/, src/cli/, src/config/, src/state/, src/reports/, config/.
- **Правило импортов**: domain не импортирует ничего из infrastructure/application/cli; application импортирует только domain; infrastructure импортирует domain; cli импортирует application.
- **Скрапинг** — детерминированный TS-код, не LLM-агент. LLM вызывается только для фильтрации раздач батчами по 5.
- Модели @openai/agents в проекте нет и не должно быть.
- size у раздачи — строка ("1.5 GB"), не parseInt. addedAt — ISO 8601 UTC, парсится из МСК-строки DD-MM-YYYY HH:mm.
- Порог фильтрации — 0.5; если модель вернула confidence < 0.5, раздача не выводится.
- Rate limit: 5 сек/страница, 30 сек между трекерами, 60 сек на «холодный» трекер.
- Состояние сохраняется после каждой страницы; отчёт — один HTML-файл с секциями по трекерам и объяснением по каждой раздаче.
- 12+ трекеров, конфиги в JSON, у каждого свой profileDir Playwright.

# Что нужно сгенерировать:

Создай в корне проекта каталог .continue/ со следующей структурой (минимум — prompts/ и rules/):
.continue/
├── config.yaml
├── rules/
│   ├── architecture-hexagonal.md
│   ├── domain-model.md
│   ├── scraping-rules.md
│   └── typescript-style.md
└── prompts/
    ├── scaffold-adapter.md
    ├── review-step.md
    └── generate-report.md

# Требования к каждому файлу:

1. config.yaml — минимальный рабочий конфиг Continue: name, version, schema: v1, модель через ollama (base URL http://192.168.0.243:11434/v1, модель gemma4:12b), и ссылки на локальные rules/prompts через uses: file://.... Если для локальных rules/prompts достаточно автоподхвата из .continue/rules/ и .continue/prompts/ — сделай так и не дублируй uses без необходимости, но объясни выбор в комментарии YAML.
2. rules/*.md — каждый файл с YAML-frontmatter:
```yaml
---
name: <человекочитаемое имя>
description: <1 строка, когда применять>
globs: ["src/domain/**", "src/application/**"]   # или alwaysApply: true
alwaysApply: false
invokable: false
---
```

Содержимое — конкретные инструкции, а не общие слова. Например:
- architecture-hexagonal.md — правило импортов между слоями, что нельзя тащить playwright/ollama в domain, что application не знает про CLI.
- domain-model.md — ReleaseItem.size: string, addedAt: ISO UTC, id — hash от trackerId + url, FilterVerdict.confidence 0..1, порог 0.5.
- scraping-rules.md — скрапинг только детерминированный TS, без LLM между страницами; остановка пагинации по первой раздаче старше периода; rate limit 5/30/60 сек; сохранение состояния после каждой страницы.
- typescript-style.md — ESM ("type": "module"), строгий tsconfig, никаких any, комментарии по-русски, size не parseInt.

3. prompts/*.md — каждый файл с frontmatter, у которого обязательно invokable: true (чтобы был слэш-командой):
```yaml
---
name: <имя слэш-команды, латиницей>
description: <1 строка для меню />
invokable: true
---
```
Содержимое — готовый промпт для повторяющейся задачи. Например:
- ```scaffold-adapter.md``` — «создай новый TrackerAdapter по конфигу, не трогая domain, с реализацией scrape(...) как AsyncIterable<ReleaseItem>».
- ```review-step.md``` — «проверь изменения на соответствие Hexagonal: не протёк ли Playwright в domain, не импортирует ли application из cli, size остался строкой».
- ```generate-report.md``` — «собери ReportBuilder для одного HTML-файла: секции по trackerId, таблица с title (ссылка), category, size, addedAt, confidence, reason; без фильтров и поиска».

# Ограничения:

- Только файлы, никаких npm install и правок в src/.
- Frontmatter — строго валидный YAML.
- invokable: true — только у prompts, не у rules (если rule не должен быть слэш-командой).
- Не добавляй rules/prompts, которые дублируют друг друга.
- Если считаешь, что какой-то файл из списка выше лишний — объясни почему и не создавай его, но prompts/ и rules/ должны существовать как каталоги в любом случае.

# Критерий приёмки (что я должен увидеть):

- Полное дерево .continue/ с содержимым каждого файла в одном ответе (или по файлу за сообщение, но без пропусков).
- В каждом .md — frontmatter и тело.
- В config.yaml — рабочая ссылка на модель Ollama.
- Краткое пояснение: почему у каждого файла такой globs / alwaysApply и как Continue будет его подхватывать.

Если что-то в задании неоднозначно — задай вопросы до генерации файлов. Не начинай, пока не получишь ответы.