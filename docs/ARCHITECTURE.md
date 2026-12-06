# Архитектура MAKAM Kitchen Studio

Статус: Этап 0 (инфраструктура). Документ описывает выбранную архитектуру и границы модулей.
Модули, которые ещё не реализованы, помечены **(план)**.

## 1. Цели архитектуры

1. **Расчётное ядро независимо** от UI, базы данных и хостинга. Это чистые TypeScript-функции
   «параметры → детали, материалы, раскрой, стоимость», которые можно вынести в отдельную библиотеку.
2. **Переносимость.** Приложение работает на Vercel (Preview) и на Ubuntu VPS в Docker без
   переписывания бизнес-логики. От Vercel зависят только настройки деплоя.
3. **Модульный монолит.** Одно приложение с чёткими границами доменов, без микросервисов.
   Модуль выделяется в пакет, когда появляется реальный код. Пустые пакеты заранее не создаются.
4. **Единые единицы.** Все длины — целые **миллиметры**, все деньги — **тенге (KZT)**.

## 2. Структура репозитория

```
MAKAM/
  apps/
    web/                    Next.js-приложение (UI, API, доступ к БД)
      prisma/               схема и миграции PostgreSQL
      prisma.config.ts      конфиг Prisma CLI (DIRECT_URL для миграций)
      src/app/              страницы и Route Handlers (App Router)
      src/lib/              серверные утилиты: env, db, health
      src/generated/        Prisma Client (генерируется, не коммитится)
      e2e/                  Playwright-тесты
  packages/                 (план) доменные пакеты, см. раздел 4
  docs/                     документация
  .github/workflows/        CI
  Dockerfile, docker-compose.yml   self-hosted развёртывание
```

npm workspaces (`apps/*`, `packages/*`) с одним `package-lock.json` в корне.

### Отличие от исходного предложения: где лежит `prisma/`

В исходном ТЗ `prisma/` в корне. Я разместил её в `apps/web/prisma`, потому что:

- доступ к БД — забота только приложения; расчётные пакеты по требованию не должны знать о БД;
- Prisma 7 генерирует клиент в каталог приложения (`src/generated/prisma`), и схема рядом с ним
  упрощает сборку на Vercel (Root Directory = `apps/web`) и в Docker;
- если появится второй потребитель БД (например, воркер), схему можно вынести в `packages/db`
  одной миграцией каталогов, без изменения данных.

## 3. Технологии (Этап 0)

| Слой | Технология | Версия |
|---|---|---|
| Фреймворк | Next.js (App Router, Cache Components) | 16.5 |
| UI | React, Tailwind CSS 4, shadcn/ui-конфигурация | 19.3 / 4.3 |
| Язык | TypeScript (strict) | 5.9 |
| БД | PostgreSQL | 16 (локально и в Docker), Neon (план для Vercel) |
| ORM | Prisma ORM + `@prisma/adapter-pg` | 7.10.1 |
| Валидация env | zod | 4 |
| Unit-тесты | Vitest | 5 |
| E2E-тесты | Playwright | 1.63 |
| Деплой | Vercel (Preview) / Docker + docker compose (VPS) | — |

Будут добавлены, когда начнётся соответствующий этап (не раньше, чтобы не тянуть лишние
зависимости): React Konva (2D, Этап 1), Zustand (Этап 1), Three.js + React Three Fiber + Drei (Этап 2),
Auth.js (Этап 5).

Prisma 8 на момент выбора находится в стадии release candidate, поэтому выбрана стабильная 7.10.1.

## 4. Доменные модули и их границы

```
          ┌──────────────── apps/web (Next.js) ────────────────┐
          │  Kitchen Editor UI: 2D Renderer, 3D Renderer,       │
          │  панели каталога и свойств, Project Management API  │
          └──────┬───────────────┬──────────────┬───────────────┘
                 │ использует    │              │ Prisma
                 ▼               ▼              ▼
   packages/domain        packages/calculation-engine     PostgreSQL
   (модель проекта,       (детали, кромка, фурнитура)
    единицы, схемы)              │
         ▲                       ▼
         │              packages/cutting-optimizer, packages/pricing
   packages/cabinet-library (типы шкафов и их конструктивные правила)
```

| Модуль | Где будет жить | Зависит от | Этап |
|---|---|---|---|
| Domain (модель проекта, мм, KZT, версии JSON) | `packages/domain` | — | 1 |
| Room Designer, Kitchen Editor, 2D Renderer | `apps/web` | domain | 1 |
| Project Management (сохранение, версии) | `apps/web` + БД | domain | 1 |
| Cabinet Library, Cabinet Configurator | `packages/cabinet-library` | domain | 2 |
| 3D Renderer | `apps/web` | domain, cabinet-library | 2 |
| Calculation Engine | `packages/calculation-engine` | domain, cabinet-library | 3 |
| Materials / Hardware Catalog | `packages/materials`, `packages/hardware` + БД | domain | 3 |
| Cutting Optimizer | `packages/cutting-optimizer` | domain | 4 |
| Pricing Engine | `packages/pricing` | domain | 4 |
| Export Engine | `packages/export` | domain, calculation | 5 |
| User Management (компании, роли) | `apps/web` + БД | — | 5 |

Правило зависимостей: пакеты `packages/*` **не импортируют** Next.js, React, Prisma и `process.env`.
Цены и каталоги передаются в расчёт как данные, а не зашиваются в код.

## 5. Модель данных

### Проект как версионируемый JSON-документ

Весь проект кухни (помещение, шкафы, параметры, настройки) хранится как JSON-документ
в `Project.document`, а `documentSchemaVersion` указывает версию формата документа.
При изменении формата пишется функция миграции `vN → vN+1` (в `packages/domain`), и старые
проекты поднимаются до актуальной версии при открытии. Подробнее: `DATABASE_MIGRATION.md`.

Почему JSON, а не десятки таблиц: структура проекта будет активно меняться на Этапах 1–3,
а редактор всегда читает и пишет проект целиком. Реляционными остаются сущности, по которым
нужны выборки и права доступа: проекты, версии, (позже) компании, пользователи, каталоги, прайсы.

### Таблицы (Этап 0)

- `Project` — id, name, documentSchemaVersion, document (JSONB), createdAt, updatedAt.
- `ProjectVersion` — неизменяемый снимок документа: projectId, versionNumber, label, document.

Мультиарендность (Этап 5): в `Project` и каталоги добавится `companyId`, и каждый запрос
будет фильтроваться по компании пользователя.

## 6. Конфигурация и секреты

- Переменные описаны в `.env.example`; валидация — `apps/web/src/lib/env.ts` (zod).
- Сообщения об ошибках называют только имя переменной и никогда не выводят значение.
- Секреты не имеют префикса `NEXT_PUBLIC_`, поэтому не попадают в браузер.
- Без `DATABASE_URL` приложение собирается и работает, а `/api/health` честно сообщает
  `database: "not_configured"`.

### Подключения к БД

- `DATABASE_URL` — рабочее подключение приложения (на Neon — **pooled**-хост с `-pooler`).
- `DIRECT_URL` — прямое подключение только для Prisma CLI/миграций (на Neon — без `-pooler`).
  В Prisma 7.10 в `prisma.config.ts` нет отдельного `directUrl`, поэтому конфиг CLI использует
  `DIRECT_URL` (с откатом на `DATABASE_URL`), а приложение создаёт клиент с `DATABASE_URL`.

## 7. Наблюдаемость

`GET /api/health` → `{ status, database, schema, commit, environment }`:

- `database` — `ok` / `not_configured` / `error` (пинг `SELECT 1`);
- `schema` — `ok`, если в базе есть таблицы из миграций (`REQUIRED_TABLES` в `src/lib/health.ts`),
  `missing`, если миграции не применены (ответ 503), `unknown`, если проверить нельзя.

Используется Docker HEALTHCHECK, e2e-тестами и для проверки Preview без доступа к секретам.

## 8. Известные ограничения Этапа 0

- shadcn/ui: CLI-реестр (ui.shadcn.com) недоступен из среды разработки, поэтому конфигурация
  (`components.json`, `cn()`, токены темы) создана вручную; компоненты добавляются на Этапе 1.
- Аутентификации нет — она не нужна до появления пользователей и компаний (Этап 5).
- Тесты Safari/Edge не настроены: на Этапе 0 нечего проверять кросс-браузерно; добавить
  WebKit-проект в Playwright на Этапе 1 вместе с редактором.
