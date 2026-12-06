# Roadmap MAKAM Kitchen Studio

Разработка идёт строго по этапам. Этап считается завершённым, только когда его функции проверены
тестами и вручную на Vercel Preview и владелец проекта дал согласие.

## Этап 0 — Инфраструктура ✅ выполнен (ожидает одобрения владельца)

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
- [x] Ветка `develop` на GitHub, CI зелёный
- [x] Проект Vercel `makam`, подключённый к репозиторию (Root Directory `apps/web`)
- [x] База Neon (Preview), переменные окружения в Vercel
- [ ] Миграции в базе Preview: `/api/health` на `68a92c7` показал `schema: missing`;
  добавлено автоматическое `migrate deploy` при сборке Preview — подтвердить `schema: ok`
- [x] Работающий Vercel Preview: `/api/health` → `database: ok`
- [x] `/api/health` проверяет наличие таблиц из миграций (`schema`)
- [ ] Доступ Claude на запись в GitHub (сейчас код отправляется с компьютера владельца)

Известно: до подключения проекта Vercel один раз собрал Production из `main` (только README).
Защита `ignoreCommand` попадёт в `main` вместе со слиянием `develop`; до этого не пушить в `main`.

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
