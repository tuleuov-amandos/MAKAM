# Миграции базы данных и формата проекта

В проекте два вида миграций:

1. **Миграции схемы PostgreSQL** — Prisma Migrate (`apps/web/prisma/migrations`).
2. **Миграции формата JSON-документа проекта** — функции `vN → vN+1` (появятся в
   `packages/domain` на Этапе 1).

## 1. Prisma Migrate

### Разработка (локальная БД)

Изменить `apps/web/prisma/schema.prisma`, затем:

```bash
npm run db:migrate:dev -- --name <короткое_имя>
```

Создаётся SQL-файл миграции. **Перед коммитом прочитать SQL**: если он содержит
`DROP TABLE`, `DROP COLUMN` или изменение типа с потерей данных — обсудить с владельцем
и при необходимости разбить на безопасные шаги (добавить новое → перенести данные →
удалить старое отдельной миграцией позже).

### Применение на окружениях (Preview, Production, VPS)

Только `migrate deploy` через прямое подключение (`DIRECT_URL`). На Vercel Preview это
делается автоматически при сборке (`apps/web/scripts/preview-migrate.mjs`,
см. `DEPLOYMENT_VERCEL.md`, п. 5); вручную:

```bash
npm run db:migrate:deploy
```

```bash
npm run db:status
```

Запрещено на общих базах: `prisma migrate reset`, `prisma db push --accept-data-loss`,
ручное удаление записей из `_prisma_migrations`.

### Контроль в CI

CI применяет все миграции к пустой БД и проверяет `prisma migrate diff --exit-code`:
схема и миграции должны совпадать, иначе сборка падает.

### Pooled и direct подключения (Neon)

- Приложение: `DATABASE_URL` (pooled, `-pooler`) — много коротких соединений из serverless.
- Миграции: `DIRECT_URL` (direct) — Prisma Migrate использует advisory locks и
  длительные транзакции, которые не работают корректно через PgBouncer в режиме transaction.

## 2. Миграции формата проекта (план, Этап 1)

- Документ проекта содержит поле `schemaVersion`; оно же хранится в
  `Project.documentSchemaVersion` для выборок.
- Для каждой новой версии формата — чистая функция `migrateVnToVn+1(doc)` с unit-тестами
  на реальных примерах старых документов.
- При открытии проекта документ поднимается до текущей версии цепочкой миграций;
  сохраняется уже в новой версии. Исходная версия остаётся в `ProjectVersion`.
- Миграции формата не удаляют данные пользователя молча: неизвестные поля сохраняются
  или явно логируются.
