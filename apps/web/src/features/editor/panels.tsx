"use client";

import {
  addItems,
  addOpening,
  boundsOf,
  findFreePlacement,
  MAX_DRAWERS,
  MAX_SHELVES,
  pointInPolygon,
  polygonArea,
  removeOpening,
  reorderItems,
  setKitchenSettings,
  setProjectFinishes,
  setRoom,
  setWallLength,
  updateItem,
  updateItemConfig,
  updateOpening,
  wallsOf,
  type CabinetConfig,
  type FrontLayout,
  type Issue,
  type Opening,
  type OpeningKind,
  type PlacedItem,
  type ProjectDocument,
  type ViewSettings,
} from "@makam/domain";
import {
  allowedFronts,
  CABINET_TYPES,
  cabinetFromType,
  cabinetType,
  CATEGORY_NAMES,
  FINISHES,
  FRONT_NAMES,
  type CabinetCategory,
} from "@makam/cabinet-library";
import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import { NumberField, Section, Segmented, SelectField, Swatches, TextField, Toggle, tryChange } from "./fields";
import type { EditorStore } from "./store";

const KIND_LABEL: Record<PlacedItem["kind"], string> = {
  base: "Нижний",
  wall: "Верхний",
  tall: "Пенал",
  appliance: "Техника",
  panel: "Панель",
};

const CATEGORIES: CabinetCategory[] = ["base", "wall", "tall", "appliance"];

const FINISH_OPTIONS = FINISHES.map((f) => ({ value: f.id, label: f.name, color: f.color }));
const PROJECT_DEFAULT = "__project__";

const OPENING_LABEL: Record<OpeningKind, string> = { window: "Окно", door: "Дверь", utility: "Точка подключения" };
/** Past participle agreeing with the gender of OPENING_LABEL (окно — ср., дверь/точка — ж.). */
const OPENING_ADDED: Record<OpeningKind, string> = { window: "добавлено", door: "добавлена", utility: "добавлена" };

/** Default sizes for new openings; the user adjusts them to the measured room. */
const OPENING_DEFAULTS: Record<OpeningKind, Pick<Opening, "width" | "elevation" | "height"> & { label?: string }> = {
  window: { width: 1200, elevation: 850, height: 1400 },
  door: { width: 800, elevation: 0, height: 2100 },
  utility: { width: 100, elevation: 500, height: 100, label: "Вода" },
};

/** A free spot for a new item: the room centre if it is inside the room, else near the first wall. */
function placementPoint(doc: ProjectDocument) {
  const b = boundsOf(doc.room.vertices);
  const c = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
  if (pointInPolygon(c, doc.room.vertices)) return c;
  const w = wallsOf(doc.room)[0]!;
  return { x: (w.start.x + w.end.x) / 2 + w.inwardNormal.x * 600, y: (w.start.y + w.end.y) / 2 + w.inwardNormal.y * 600 };
}

export function PalettePanel({ store, onMessage }: { store: EditorStore; onMessage: (m: string) => void }) {
  const apply = useStore(store, (s) => s.apply);
  const selection = useStore(store, (s) => s.selection);

  function addCabinet(typeId: string) {
    const type = cabinetType(typeId)!;
    const doc = store.getState().doc;
    const item = cabinetFromType(type, placementPoint(doc));
    const free = findFreePlacement(doc, item);
    if (!free) onMessage("Свободного места у стен нет — модуль поставлен в центр, переместите его.");
    const placed = free ?? item;
    apply((d) => addItems(d, [placed]), { type: "items", ids: [placed.id] });
  }

  function addOpeningOfKind(kind: OpeningKind) {
    const doc = store.getState().doc;
    const wallIndex = selection.type === "wall" ? selection.index : 0;
    const wall = wallsOf(doc.room)[wallIndex]!;
    const d = OPENING_DEFAULTS[kind];
    const width = Math.min(d.width, Math.floor(wall.length));
    const offset = Math.max(0, Math.round((wall.length - width) / 2));
    const problem = tryChange(() => {
      let id = "";
      apply((current) => {
        const r = addOpening(current, { kind, wallIndex, offset, ...d, width });
        id = r.id;
        return r.doc;
      });
      store.getState().select({ type: "opening", id });
    });
    if (problem) onMessage(problem);
    else if (selection.type !== "wall") onMessage(`${OPENING_LABEL[kind]} ${OPENING_ADDED[kind]} на стену 1. Выберите стену, чтобы добавить на неё.`);
  }

  return (
    <>
      <Section title="Каталог">
        <p className="text-xs text-muted-foreground">
          Размеры и фасады меняются в свойствах шкафа. Детали, кромка и фурнитура — кнопка «Расчёт» (по параметрам на странице «Производство»).
        </p>
        {CATEGORIES.map((category) => (
          <div key={category} className="grid grid-cols-1 gap-1.5">
            <h3 className="text-xs font-medium text-muted-foreground">{CATEGORY_NAMES[category]}</h3>
            {CABINET_TYPES.filter((t) => t.category === category).map((t) => (
              <Button
                key={t.id}
                variant="outline"
                size="sm"
                className="h-auto min-w-0 justify-between py-1.5"
                onClick={() => addCabinet(t.id)}
                title={`${t.name}: ${t.description}`}
                data-testid={`add-${t.id}`}
              >
                <span className="min-w-0 truncate">{t.name}</span>
                <span className="shrink-0 text-muted-foreground tabular-nums">
                  {t.width}×{t.depth}
                </span>
              </Button>
            ))}
          </div>
        ))}
      </Section>
      <Section title="Проёмы и точки">
        <div className="grid gap-1.5">
          {(Object.keys(OPENING_LABEL) as OpeningKind[]).map((kind) => (
            <Button key={kind} variant="outline" size="sm" className="justify-start" onClick={() => addOpeningOfKind(kind)}>
              {OPENING_LABEL[kind]}
            </Button>
          ))}
        </div>
      </Section>
    </>
  );
}

export function PropertiesPanel({ store }: { store: EditorStore }) {
  const doc = useStore(store, (s) => s.doc);
  const selection = useStore(store, (s) => s.selection);

  if (selection.type === "items" && selection.ids.length === 1) {
    const item = doc.items.find((i) => i.id === selection.ids[0]);
    if (item) return <ItemProperties key={item.id} store={store} item={item} />;
  }
  if (selection.type === "items" && selection.ids.length > 1) {
    return <MultiProperties store={store} count={selection.ids.length} />;
  }
  if (selection.type === "wall") return <WallProperties key={selection.index} store={store} index={selection.index} doc={doc} />;
  if (selection.type === "opening") {
    const opening = doc.room.openings.find((o) => o.id === selection.id);
    if (opening) return <OpeningProperties key={opening.id} store={store} opening={opening} doc={doc} />;
  }
  return null;
}

/** True when the selection has its own properties card (else the card is hidden). */
export function hasSelectionCard(doc: ProjectDocument, selection: ReturnType<EditorStore["getState"]>["selection"]) {
  if (selection.type === "items") return selection.ids.some((id) => doc.items.some((i) => i.id === id));
  if (selection.type === "wall") return true;
  if (selection.type === "opening") return doc.room.openings.some((o) => o.id === selection.id);
  return false;
}

function ItemProperties({ store, item }: { store: EditorStore; item: PlacedItem }) {
  const apply = store.getState().apply;
  const set = (patch: Parameters<typeof updateItem>[2]) => tryChange(() => apply((d) => updateItem(d, item.id, patch)));
  const int = (v: number) => (Number.isInteger(v) ? null : "Только целые миллиметры");
  return (
    <Section title={item.config ? item.name : `${KIND_LABEL[item.kind]} модуль`}>
      <TextField label="Название" value={item.name} onCommit={(name) => set({ name })} />
      <div className="grid grid-cols-2 gap-2">
        <NumberField label="Ширина" value={item.width} onCommit={(width) => int(width) ?? set({ width })} testId="prop-width" />
        <NumberField label="Глубина" value={item.depth} onCommit={(depth) => int(depth) ?? set({ depth })} />
        <NumberField label="Высота" value={item.height} onCommit={(height) => int(height) ?? set({ height })} />
        <NumberField label="От пола" value={item.elevation} onCommit={(elevation) => int(elevation) ?? set({ elevation })} />
        <NumberField label="X центра" value={item.x} onCommit={(x) => set({ x })} />
        <NumberField label="Y центра" value={item.y} onCommit={(y) => set({ y })} testId="prop-y" />
        <NumberField label="Поворот" value={item.rotation} suffix="°" onCommit={(rotation) => set({ rotation })} testId="prop-rotation" />
      </div>
      {item.config && <CabinetFields store={store} item={item} config={item.config} />}
      <SelectionActions store={store} />
    </Section>
  );
}

/** Parameters of a cabinet from the catalogue: fronts, drawers, shelves, finishes. */
function CabinetFields({ store, item, config }: { store: EditorStore; item: PlacedItem; config: CabinetConfig }) {
  const finishes = useStore(store, (s) => s.doc.finishes);
  const set = (patch: Partial<CabinetConfig>) => tryChange(() => store.getState().apply((d) => updateItemConfig(d, item.id, patch)));
  const count = (max: number) => (v: number) => (Number.isInteger(v) && v >= 0 && v <= max ? null : `Целое число от 0 до ${max}`);
  const fronts = allowedFronts(item);
  const isCorner = Boolean(cabinetType(item.catalogId)?.blind || config.blind);
  const finishName = (id: string) => FINISHES.find((f) => f.id === id)?.name ?? id;
  const finishOptions = (projectId: string) => [
    { value: PROJECT_DEFAULT, label: `По проекту: ${finishName(projectId)}`, color: FINISHES.find((f) => f.id === projectId)?.color },
    ...FINISH_OPTIONS,
  ];
  return (
    <div className="grid gap-2 border-t pt-3" data-testid="cabinet-fields">
      {fronts.length > 1 && (
        <SelectField<FrontLayout>
          label="Фасад"
          value={config.front}
          options={fronts.map((f) => ({ value: f, label: FRONT_NAMES[f] }))}
          onChange={(front) => set({ front })}
          testId="prop-front"
        />
      )}
      <div className="grid grid-cols-2 gap-2">
        {config.front === "drawers" && (
          <NumberField
            label="Ящиков"
            suffix=""
            value={config.drawerCount}
            onCommit={(v) => (v === 0 ? `От 1 до ${MAX_DRAWERS}` : count(MAX_DRAWERS)(v) ?? set({ drawerCount: v }))}
            testId="prop-drawers"
          />
        )}
        {config.front !== "drawers" && (
          <NumberField label="Полок" suffix="" value={config.shelves} onCommit={(v) => count(MAX_SHELVES)(v) ?? set({ shelves: v })} testId="prop-shelves" />
        )}
      </div>
      {isCorner && (
        <div className="grid grid-cols-2 gap-2">
          <Segmented<"none" | "left" | "right">
            label="Глухая часть"
            value={config.blind?.side ?? "none"}
            options={[
              { value: "left", label: "Слева" },
              { value: "right", label: "Справа" },
              { value: "none", label: "Нет" },
            ]}
            onChange={(side) =>
              set({
                blind:
                  side === "none"
                    ? null
                    : { side, width: config.blind?.width ?? cabinetType(item.catalogId)?.blind?.width ?? Math.round(item.width / 2) },
              })
            }
            testId="prop-blind-side"
            className="col-span-2"
          />
          {config.blind && (
            <NumberField
              label="Ширина глухой части"
              value={config.blind.width}
              onCommit={(width) =>
                Number.isInteger(width) && width > 0 && width < item.width
                  ? set({ blind: { side: config.blind!.side, width } })
                  : `Целое число от 1 до ${item.width - 1} мм`
              }
              testId="prop-blind-width"
            />
          )}
          <p className="col-span-2 text-xs text-muted-foreground">
            Глухая часть заходит под соседний ряд шкафов (вид спереди); фасад — только на остальной ширине.
          </p>
        </div>
      )}
      {config.front !== "open" && (
        <Swatches
          label="Фасады"
          value={config.frontFinish ?? PROJECT_DEFAULT}
          options={finishOptions(finishes.front)}
          onChange={(v) => set({ frontFinish: v === PROJECT_DEFAULT ? null : v })}
          testId="prop-front-finish"
        />
      )}
      <Swatches
        label="Корпус"
        value={config.carcassFinish ?? PROJECT_DEFAULT}
        options={finishOptions(finishes.carcass)}
        onChange={(v) => set({ carcassFinish: v === PROJECT_DEFAULT ? null : v })}
      />
    </div>
  );
}

function MultiProperties({ store, count }: { store: EditorStore; count: number }) {
  return (
    <Section title={`Выбрано: ${count}`}>
      <SelectionActions store={store} />
    </Section>
  );
}

function SelectionActions({ store }: { store: EditorStore }) {
  const s = store.getState();
  const ids = s.selection.type === "items" ? s.selection.ids : [];
  return (
    <div className="grid grid-cols-2 gap-1.5">
      <Button variant="outline" size="sm" onClick={() => s.rotateSelection(-90)} title="Shift+R">
        ⟲ 90°
      </Button>
      <Button variant="outline" size="sm" onClick={() => s.rotateSelection(90)} title="R">
        ⟳ 90°
      </Button>
      <Button variant="outline" size="sm" onClick={() => s.apply((d) => reorderItems(d, ids, "front"))}>
        На передний план
      </Button>
      <Button variant="outline" size="sm" onClick={() => s.apply((d) => reorderItems(d, ids, "back"))}>
        На задний план
      </Button>
      <Button variant="outline" size="sm" onClick={() => s.duplicate()} title="Ctrl+D">
        Дублировать
      </Button>
      <Button variant="destructive" size="sm" onClick={() => s.deleteSelection()} title="Delete" data-testid="delete-selection">
        Удалить
      </Button>
    </div>
  );
}

function WallProperties({ store, index, doc }: { store: EditorStore; index: number; doc: ProjectDocument }) {
  const wall = wallsOf(doc.room)[index];
  if (!wall) return null;
  const apply = store.getState().apply;
  return (
    <Section title={`Стена ${index + 1}`}>
      <NumberField
        label="Длина (по внутренней поверхности)"
        value={Math.round(wall.length)}
        testId="wall-length"
        onCommit={(v) => {
          const room = setWallLength(doc.room, index, v);
          if (!room) return WALL_LENGTH_ERROR;
          apply((d) => ({ ...d, room }));
          return null;
        }}
      />
      <p className="text-xs text-muted-foreground">
        Сдвигается конец стены вместе со следующей стеной. Углы можно перетаскивать на плане.
      </p>
    </Section>
  );
}

function OpeningProperties({ store, opening, doc }: { store: EditorStore; opening: Opening; doc: ProjectDocument }) {
  const apply = store.getState().apply;
  const set = (patch: Partial<Omit<Opening, "id">>) => tryChange(() => apply((d) => updateOpening(d, opening.id, patch)));
  const int = (v: number) => (Number.isInteger(v) ? null : "Только целые миллиметры");
  const wallCount = doc.room.vertices.length;
  return (
    <Section title={OPENING_LABEL[opening.kind]}>
      <div className="grid gap-1">
        <label className="text-xs text-muted-foreground" htmlFor="opening-kind">
          Тип
        </label>
        <select
          id="opening-kind"
          className="h-8 rounded-md border bg-card px-2 text-sm"
          value={opening.kind}
          onChange={(e) => set({ kind: e.target.value as OpeningKind })}
        >
          {(Object.keys(OPENING_LABEL) as OpeningKind[]).map((k) => (
            <option key={k} value={k}>
              {OPENING_LABEL[k]}
            </option>
          ))}
        </select>
      </div>
      <TextField label="Подпись" value={opening.label ?? ""} onCommit={(label) => set({ label: label.trim() || undefined })} />
      <div className="grid grid-cols-2 gap-2">
        <NumberField
          label="Стена"
          suffix=""
          value={opening.wallIndex + 1}
          onCommit={(v) => (Number.isInteger(v) && v >= 1 && v <= wallCount ? set({ wallIndex: v - 1 }) : `От 1 до ${wallCount}`)}
        />
        <NumberField label="От начала стены" value={opening.offset} onCommit={(offset) => int(offset) ?? set({ offset })} />
        <NumberField label="Ширина" value={opening.width} onCommit={(width) => int(width) ?? set({ width })} />
        <NumberField label="От пола" value={opening.elevation} onCommit={(elevation) => int(elevation) ?? set({ elevation })} />
        <NumberField label="Высота" value={opening.height} onCommit={(height) => int(height) ?? set({ height })} />
      </div>
      <Button
        variant="destructive"
        size="sm"
        onClick={() => apply((d) => removeOpening(d, opening.id), { type: "none" })}
      >
        Удалить
      </Button>
    </Section>
  );
}

/** True for a 4-wall room whose walls are parallel to the axes. */
function isAxisRectangle(vertices: ProjectDocument["room"]["vertices"]) {
  return (
    vertices.length === 4 &&
    vertices.every((p, i) => {
      const q = vertices[(i + 1) % 4]!;
      return p.x === q.x || p.y === q.y;
    })
  );
}

const WALL_LENGTH_ERROR = "Нельзя: контур станет некорректным или проём не поместится на стене";

/**
 * Room size: width and depth for a rectangular room, otherwise the length of
 * every wall. Changing a wall moves its end and the next wall with it.
 */
function RoomSizeFields({ store, doc }: { store: EditorStore; doc: ProjectDocument }) {
  const apply = store.getState().apply;
  const walls = wallsOf(doc.room);
  const setLength = (index: number, v: number) => {
    if (!Number.isInteger(v) || v <= 0) return "Целое число миллиметров больше 0";
    const room = setWallLength(doc.room, index, v);
    if (!room) return WALL_LENGTH_ERROR;
    apply((d) => ({ ...d, room }));
    return null;
  };
  const fields = isAxisRectangle(doc.room.vertices)
    ? [
        { index: 0, label: "Ширина" },
        { index: 1, label: "Глубина" },
      ]
    : walls.map((w) => ({ index: w.index, label: `Стена ${w.index + 1}` }));
  return (
    <>
      <div className="grid grid-cols-2 gap-2" data-testid="room-size">
        {fields.map((f) => (
          <NumberField
            key={f.index}
            label={f.label}
            value={Math.round(walls[f.index]!.length)}
            onCommit={(v) => setLength(f.index, v)}
            testId={`room-wall-${f.index}`}
          />
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        Внутренние размеры. Стену можно также выбрать на плане и перетащить её углы.
      </p>
    </>
  );
}

export function RoomPanel({ store }: { store: EditorStore }) {
  const doc = useStore(store, (s) => s.doc);
  const apply = store.getState().apply;
  const { room, view } = doc;
  const perimeter = wallsOf(room).reduce((s, w) => s + w.length, 0);
  const setView = (patch: Partial<ViewSettings>) => apply((d) => ({ ...d, view: { ...d.view, ...patch } }));
  const int = (v: number) => (Number.isInteger(v) && v > 0 ? null : "Целое число миллиметров больше 0");
  return (
    <>
      <Section title="Помещение">
        <dl className="grid grid-cols-2 gap-1 text-sm">
          <dt className="text-muted-foreground">Площадь</dt>
          <dd className="tabular-nums">{(polygonArea(room.vertices) / 1e6).toFixed(2)} м²</dd>
          <dt className="text-muted-foreground">Периметр</dt>
          <dd className="tabular-nums">{Math.round(perimeter)} мм</dd>
          <dt className="text-muted-foreground">Стен</dt>
          <dd className="tabular-nums">{room.vertices.length}</dd>
        </dl>
        <div className="grid grid-cols-2 gap-2">
          <NumberField
            label="Толщина стен"
            value={room.wallThickness}
            onCommit={(wallThickness) => int(wallThickness) ?? tryChange(() => apply((d) => setRoom(d, { ...d.room, wallThickness })))}
          />
          <NumberField
            label="Высота потолка"
            value={room.height}
            onCommit={(height) => int(height) ?? tryChange(() => apply((d) => setRoom(d, { ...d.room, height })))}
          />
        </div>
        <RoomSizeFields store={store} doc={doc} />
      </Section>
      <Section title="Сетка и привязки">
        <NumberField
          label="Шаг сетки"
          value={view.gridSize}
          onCommit={(gridSize) =>
            Number.isInteger(gridSize) && gridSize >= 1 && gridSize <= 1000 ? (setView({ gridSize }), null) : "От 1 до 1000 мм"
          }
        />
        <Toggle label="Показывать сетку" checked={view.showGrid} onChange={(showGrid) => setView({ showGrid })} />
        <Toggle label="Привязка к сетке" checked={view.snapToGrid} onChange={(snapToGrid) => setView({ snapToGrid })} />
        <Toggle label="Привязка к стенам" checked={view.snapToWalls} onChange={(snapToWalls) => setView({ snapToWalls })} />
        <Toggle label="Привязка к модулям" checked={view.snapToObjects} onChange={(snapToObjects) => setView({ snapToObjects })} />
      </Section>
    </>
  );
}

/** Project finishes and the countertop, plinth and cornice over the cabinet runs. */
export function KitchenPanel({ store }: { store: EditorStore }) {
  const doc = useStore(store, (s) => s.doc);
  const apply = store.getState().apply;
  return (
    <>
      <Section title="Отделка по умолчанию">
        <p className="text-xs text-muted-foreground">Цвет для 3D и согласования с клиентом. Шкаф может переопределить её в своих свойствах.</p>
        <Swatches
          label="Фасады"
          value={doc.finishes.front}
          options={FINISH_OPTIONS}
          onChange={(front) => tryChange(() => apply((d) => setProjectFinishes(d, { front })))}
          testId="project-front-finish"
        />
        <Swatches
          label="Корпуса"
          value={doc.finishes.carcass}
          options={FINISH_OPTIONS}
          onChange={(carcass) => tryChange(() => apply((d) => setProjectFinishes(d, { carcass })))}
        />
      </Section>
      <KitchenSettingsFields store={store} doc={doc} />
    </>
  );
}

/**
 * Countertop, plinth and cornice: drawn over runs of cabinets in 3D. The sizes
 * are planning values; production sizes come from the calculation (Этап 3).
 */
function KitchenSettingsFields({ store, doc }: { store: EditorStore; doc: ProjectDocument }) {
  const apply = store.getState().apply;
  const { countertop, plinth, cornice } = doc.kitchen;
  const change = (patch: Parameters<typeof setKitchenSettings>[1]) => tryChange(() => apply((d) => setKitchenSettings(d, patch)));
  const range = (min: number, max: number, commit: (v: number) => string | null) => (v: number) =>
    Number.isInteger(v) && v >= min && v <= max ? commit(v) : `Целое число от ${min} до ${max} мм`;
  return (
    <Section title="Столешница, цоколь, карниз">
      <p className="text-xs text-muted-foreground">
        Рисуются над рядами шкафов в 3D. Размеры — для планировки; производственные считаются на этапе расчёта.
      </p>
      <Toggle label="Столешница" checked={countertop.enabled} onChange={(enabled) => change({ countertop: { enabled } })} />
      {countertop.enabled && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <NumberField
              label="Толщина"
              value={countertop.thickness}
              onCommit={range(10, 200, (thickness) => change({ countertop: { thickness } }))}
              testId="kitchen-countertop-thickness"
            />
            <NumberField
              label="Свес за фасады"
              value={countertop.overhang}
              onCommit={range(0, 500, (overhang) => change({ countertop: { overhang } }))}
            />
          </div>
          <Swatches
            label="Отделка столешницы"
            value={countertop.finish}
            options={FINISH_OPTIONS}
            onChange={(finish) => change({ countertop: { finish } })}
          />
        </>
      )}
      <Toggle label="Цоколь" checked={plinth.enabled} onChange={(enabled) => change({ plinth: { enabled } })} />
      {plinth.enabled && (
        <NumberField
          label="Отступ цоколя от фасадов"
          value={plinth.setback}
          onCommit={range(0, 300, (setback) => change({ plinth: { setback } }))}
        />
      )}
      <Toggle label="Карниз на верхних шкафах" checked={cornice.enabled} onChange={(enabled) => change({ cornice: { enabled } })} />
      {cornice.enabled && (
        <NumberField label="Высота карниза" value={cornice.height} onCommit={range(10, 500, (height) => change({ cornice: { height } }))} />
      )}
    </Section>
  );
}

export function IssuesPanel({ issues, store }: { issues: Issue[]; store: EditorStore }) {
  return (
    <Section title={`Проверка${issues.length ? ` (${issues.length})` : ""}`}>
      {issues.length === 0 ? (
        <p className="text-sm text-success" data-testid="issues-none">
          Пересечений и ошибок не найдено
        </p>
      ) : (
        <ul className="grid gap-1.5" data-testid="issues">
          {issues.map((issue, i) => (
            <li key={i}>
              <button
                type="button"
                className="w-full rounded-md px-2 py-1 text-left text-sm hover:bg-secondary"
                onClick={() => issue.itemIds.length > 0 && store.getState().select({ type: "items", ids: issue.itemIds })}
              >
                <span className={issue.severity === "error" ? "text-destructive" : "text-warning"}>●</span> {issue.message}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
