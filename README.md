# MAKAM Kitchen Studio

Онлайн-конструктор кухонной мебели: проектирование помещения и размещение шкафов в 2D,
синхронная 3D-визуализация, производственный расчёт деталей, кромки, фурнитуры, раскроя
и себестоимости (KZT).

**Статус:** Этап 1 — 2D-редактор помещения и планировки (страница `/projects`). План — [docs/ROADMAP.md](docs/ROADMAP.md).

## Быстрый старт (локально)

Требуется Node.js 22 и PostgreSQL 16 (локально или в Docker).

```bash
npm install
cp .env.example apps/web/.env   # указать свою БД
npm run db:migrate:deploy
npm run dev
```

Откройте http://localhost:3000. Проверка состояния: http://localhost:3000/api/health

Без базы данных приложение тоже запускается — `/api/health` покажет `"database": "not_configured"`.

## Проверки

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
```

## Документация

- [Архитектура](docs/ARCHITECTURE.md)
- [Roadmap](docs/ROADMAP.md)
- [Деплой на Vercel](docs/DEPLOYMENT_VERCEL.md)
- [Деплой на VPS (Docker)](docs/DEPLOYMENT_VPS.md)
- [Миграции БД](docs/DATABASE_MIGRATION.md)
- [Резервное копирование](docs/BACKUP_RESTORE.md)
- [Правила для Claude Code](CLAUDE.md)

## Стек

Next.js 16, React 19, TypeScript, Tailwind CSS 4, shadcn/ui, PostgreSQL, Prisma 7,
Vitest, Playwright, Docker. Далее: React Konva, Zustand, Three.js / React Three Fiber.
