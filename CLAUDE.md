# CLAUDE.md — правила работы в репозитории MAKAM

MAKAM Kitchen Studio — онлайн-конструктор кухонной мебели (2D/3D-редактор + производственный
расчёт). Архитектура: `docs/ARCHITECTURE.md`. План: `docs/ROADMAP.md`.

## Текущий этап

Владелец разрешил выполнить этапы 2–5 подряд (кроме переноса на VPS). Этап 1 принят; Этап 2,
этап 3 (производственный расчёт), этап 4 (раскрой, себестоимость) и этап 5 (экспорт, компании,
пользователи, роли) реализованы и ждут проверки. Production — только с явного согласия.

## Команды (из корня репозитория)

| Команда | Что делает |
|---|---|
| `npm install` | зависимости + генерация Prisma Client |
| `npm run dev` | dev-сервер Next.js |
| `npm run lint` | ESLint |
| `npm run typecheck` | Prisma generate + типы маршрутов + `tsc --noEmit` |
| `npm test` | unit-тесты Vitest |
| `npm run build` | production-сборка |
| `npm run test:e2e` | Playwright (нужен `npm run build`; поднимает `next start`) |
| `npm run db:migrate:dev -- --name x` | новая миграция (только локальная БД) |
| `npm run db:migrate:deploy` | применить миграции (`DIRECT_URL`) |

Перед коммитом: `npm run lint && npm run typecheck && npm test && npm run build`.

## Структура

- `apps/web` — Next.js 16 (App Router, Cache Components), Prisma 7 в `apps/web/prisma`.
- `packages/domain` — модель проекта, геометрия, привязки, проверки, операции (чистые функции).
- `packages/cabinet-library` — типы шкафов, параметры, раскладка фасадов, отделки, столешница/цоколь (чистые функции).
- `packages/calculation-engine` — детали, кромка, фурнитура, сводка по параметрам производства (`docs/CALCULATION.md`).
- `packages/cutting-optimizer` — гильотинная эвристика раскроя; `packages/pricing` — себестоимость в KZT (`docs/CUTTING.md`).
- `packages/export` — CSV и XLSX из таблиц (без зависимостей).
- `apps/web/src/features/editor` — редактор: план (Konva), 3D (React Three Fiber), стор (Zustand);
  `src/lib/projects.ts` — работа с БД; `src/lib/auth.ts`, `users.ts` — вход, сессии, сотрудники.
- `packages/*` — доменные пакеты; создаются только когда появляется реальный код.
- `docs/` — документация; обновлять после каждого этапа.

## Обязательные правила

1. Все длины — целые миллиметры; пиксели только при отрисовке. Все деньги — KZT.
2. Пакеты `packages/*` не импортируют Next.js, React, Prisma и `process.env`.
   Расчётное ядро — чистые функции, данные (цены, каталоги) приходят параметрами.
3. Цены не зашиваются в код. Производственные размеры не выдумываются: каждая формула
   документирована и покрыта тестами с контрольными примерами.
4. Никаких фиктивных кнопок, mock-данных под видом реальных расчётов, заявлений об
   «оптимальном» раскрое для эвристик.
5. Секреты: не коммитить, не логировать, не передавать в браузер (`NEXT_PUBLIC_` — только публичное).
6. Не запускать Production deploy, не мёржить в `main`, не выполнять разрушительные
   операции с БД (`migrate reset`, `db push --accept-data-loss`, `DROP`) без разрешения владельца.
7. Новая зависимость — только с обоснованием. Prisma: стабильная 7.x (8.x — RC).
8. Next.js 16 отличается от старых версий: перед использованием API читать
   `node_modules/next/dist/docs/` (см. `apps/web/AGENTS.md`). С Cache Components
   время/случайные значения и запросы в БД — внутри `<Suspense>` с `await connection()`.
9. Небольшие понятные коммиты; после этапа — список изменённых файлов и известные ограничения.

## Ветки

`main` — стабильная (Production только по разрешению), `develop` — разработка (Vercel Preview),
`feature/*`, `hotfix/*` — задачи; PR в `develop`.
