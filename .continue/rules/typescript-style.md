---
name: TypeScript & Node.js ESM Conventions
description: Apply strict TypeScript, Node.js ESM imports, Russian comments, and safe parsing rules.
globs: ["src/**/*.ts"]
alwaysApply: false
invokable: false
---

Стандарты TypeScript и Node.js в проекте:

- Проект работает в режиме ESM (`"type": "module"`). Для локальных относительных импортов указывай расширение `.js`, для встроенных модулей Node.js — префикс `node:`.
- Соблюдай строгий `tsconfig`: тип `any` запрещён. Для внешних данных (JSON-конфиги, ответы Ollama, HTML-атрибуты) используй `unknown` с проверкой типов или `zod`-схемы в `src/infrastructure/`.
- Комментарии в коде и JSDoc пиши на русском языке, кратко фиксируя причину решения или инвариант.
- Поле `size` у раздачи всегда остаётся строкой (`"1.5 GB"`) — не применяй к нему `parseInt` или `parseFloat`.
