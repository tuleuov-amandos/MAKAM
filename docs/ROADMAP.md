# Roadmap MAKAM Kitchen Studio

Разработка идёт строго по этапам. Этап считается завершённым, только когда его функции проверены
тестами и вручную на Vercel Preview и владелец проекта дал согласие.

## Этап 0 — Инфраструктура ⏳ в работе

- [x] Аудит репозитория (ветка `main`, один коммит с README; кода для сохранения нет)
- [x] Архитектурный документ
- [x] Next.js 16 + TypeScript + Tailwind CSS, npm workspaces
- [x] UI foundation: токены темы, `cn()`, `components.json` для shadcn/ui
- [x] Prisma 7 + PostgreSQL, первая миграция (`Project`, `ProjectVersion`)
- [x] `.env.example`, валидация переменных окружения
- [x] `/api/health` с проверкой БД
- [x] Dockerfile + docker-compose (проверено: сборка, миграции, health, backup/restore)
- [x] GitHub Actions CI: lint, typecheck, unit, migrations, build, e2e
- [x] Документация: Vercel, VPS, миграции, backup/restore
- [ ] Доступ Claude на запись в GitHub (нужно действие владельца)
- [ ] Ветка `develop` на GitHub
- [ ] Проект Vercel, подключённый к репозиторию (Root Directory `apps/web`)
- [ ] База Neon (Preview) и переменные окружения в Vercel
- [ ] Работающий Vercel Preview

## Этап 1 — Основной редактор

`packages/domain` (модель проекта v1, единицы, миграции формата), создание проекта,
помещение (прямоугольное, Г-, П-образное), окна, двери, 2D-редактор на React Konva,
сетка, zoom/pan, перетаскивание, поворот, изменение размеров, snap to grid/wall/object,
обнаружение пересечений, размерные линии, multi-select, copy/paste, Undo/Redo (Zustand),
сохранение и версии проекта. Компоненты shadcn/ui. Playwright: Chromium + WebKit + мобильный.

## Этап 2 — 3D и каталог

`packages/cabinet-library`, параметры шкафов, 3D на React Three Fiber, синхронизация 2D/3D,
материалы и фасады.

## Этап 3 — Производственные расчёты

Предварительно: исследование `andyseubert/cabinet-drafter` (лицензия, архитектура, формулы),
документ с выводами. Затем `packages/calculation-engine`: детали, ЛДСП/МДФ/ХДФ, кромка,
фурнитура, столешницы, BOM, документированные формулы, контрольные примеры по каждому
типу шкафа, ручная корректировка технологом. Каталоги материалов и фурнитуры в БД.

## Этап 4 — Раскрой и себестоимость

`packages/cutting-optimizer` (гильотинный раскрой, эвристика; без заявлений об оптимальности),
карты раскроя, отходы, прайсы, `packages/pricing`, себестоимость и цена в KZT.

## Этап 5 — Экспорт и SaaS

PDF, Excel, CSV, PNG, JSON; компании, пользователи, роли, прайсы компаний, Auth.js.
