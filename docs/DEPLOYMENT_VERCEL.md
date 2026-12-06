# Развёртывание на Vercel (Preview)

Production **не запускается** без отдельного разрешения владельца проекта.

## Схема веток и окружений

| Ветка | Vercel | База данных |
|---|---|---|
| `feature/*`, `hotfix/*` | Preview для каждого push / PR | Neon, ветка/база `preview` |
| `develop` | Preview (основной для проверки) | Neon, `preview` |
| `main` | Production — **отключён до разрешения** | Neon, `production` (отдельная) |

Процесс: feature-ветка → Pull Request в `develop` → CI зелёный → merge → Vercel Preview →
проверка владельцем → (только с разрешения) merge `develop` → `main`.

## 1. Создать проект в Vercel

1. Vercel → **Add New → Project** → импортировать `tuleuov-amandos/MAKAM`
   (Vercel GitHub App должен иметь доступ к репозиторию).
2. **Root Directory:** `apps/web`. Включить «Include files outside the root directory»
   (нужно для npm workspaces и корневого `package-lock.json`).
3. Framework Preset: **Next.js**. Install/Build Command — по умолчанию
   (`npm install`, затем `npm run build` = `prisma generate && next build`).
4. Node.js Version: **22.x**.

## 2. Отключить автоматический Production

Защита уже в коде: `apps/web/vercel.json` содержит `ignoreCommand`, который пропускает
любую сборку с `VERCEL_ENV=production` (у Vercel выход 0 = «пропустить сборку»,
выход 1 = «собирать»). Preview-сборки идут как обычно. Поэтому даже случайный push в `main`
не выпустит Production.

Чтобы разрешить Production (только после согласия владельца): удалить `ignoreCommand`
из `apps/web/vercel.json` отдельным коммитом через PR.

Дополнительно в Settings → Git → **Production Branch** оставить `main`.

## 3. База данных Neon

1. Создать проект в Neon (регион ближе к пользователям, например `aws-eu-central-1`).
2. Создать две базы/ветки: `preview` и `production`.
3. Для каждой взять две строки подключения:
   - **pooled** (хост содержит `-pooler`) → `DATABASE_URL`;
   - **direct** (без `-pooler`) → `DIRECT_URL`.
   Обе с `?sslmode=require`.

Альтернатива: Vercel Marketplace → Neon (переменные добавятся автоматически; проверить,
что имена совпадают с `DATABASE_URL` / `DIRECT_URL`).

## 4. Переменные окружения (Settings → Environment Variables)

| Переменная | Preview | Production |
|---|---|---|
| `DATABASE_URL` | pooled URL базы `preview` | pooled URL `production` |
| `DIRECT_URL` | direct URL базы `preview` | direct URL `production` |
| `AUTH_SECRET` | пока не нужен (Этап 5) | — |
| `NEXT_PUBLIC_APP_URL` | URL Preview (необязательно) | домен |

Значения не коммитятся и не пишутся в логи. `VERCEL_ENV` и `VERCEL_GIT_COMMIT_SHA`
Vercel задаёт сам.

## 5. Миграции базы

Миграции **не запускаются автоматически** при сборке на Vercel — это осознанное решение:
сборка Preview не должна менять схему БД неожиданно.

Применить миграции к базе Preview (с компьютера или CI), используя direct URL:

```bash
cd apps/web
DIRECT_URL="<direct url preview>" npx prisma migrate deploy
```

`migrate deploy` применяет только новые миграции и никогда не сбрасывает данные.
Никогда не запускать `prisma migrate reset` и `prisma db push --accept-data-loss` на Neon.

## 6. Проверка Preview

1. Открыть URL Preview → страница «Kitchen Studio».
2. `GET <preview-url>/api/health` → `{"status":"ok","database":"ok","schema":"ok", ...}`.
   До подключения Neon будет `"database":"not_configured"` — это ожидаемо.
   `"schema":"missing"` (HTTP 503) значит, что база подключена, но миграции не применены (п. 5).
3. E2E-тесты против Preview:

```bash
cd apps/web
E2E_BASE_URL="https://<preview-url>" E2E_EXPECT_DATABASE=1 npx playwright test
```

Если Preview защищён Vercel Authentication, для автотестов нужен Protection Bypass.

## 7. Что не зависит от Vercel

Бизнес-логика, расчёты, Prisma и API не используют Vercel-специфичных API.
`output: "standalone"` в `next.config.ts` используется только Docker-сборкой; Vercel его игнорирует.
