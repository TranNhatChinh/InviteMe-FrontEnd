export type GuestMapPoint = {
  x: number;
  y: number;
  width?: number | null;
  height?: number | null;
};

export type GuestMapZone = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type GuestMapObject = {
  id: string;
  type: string;
  x: number;
  y: number;
  width?: number | null;
  height?: number | null;
};

export type GuestMapSeatAssignment = {
  position: number;
  personName: string | null;
  status: "PENDING" | "USED" | "UNUSED";
  tableId: string | null;
  tableName: string | null;
  seatNumber: number | null;
};

export type GuestMapTable = {
  id: string;
  name: string;
  capacity: number;
  side: string | null;
  row: number | null;
  column: number | null;
  shape: string;
  x: number | null;
  y: number | null;
  isMyTable: boolean;
  mySeatNumbers: number[];
};

export type GuestMapLayout = {
  splitZones: boolean;
  brideTablesPerRow: number;
  groomTablesPerRow: number;
  stage?: GuestMapPoint | null;
  zones: Record<string, GuestMapZone>;
  objects: GuestMapObject[];
  receptionMode?: string | null;
};

export type GuestMapReception = {
  receptionId: string | null;
  receptionName: string;
  venueName: string | null;
  startsAt: string | null;
  timezone: string;
  seats: GuestMapSeatAssignment[];
  tables: GuestMapTable[];
  layout: GuestMapLayout;
};

export type PositionedGuestTable = GuestMapTable & {
  cx: number;
  cy: number;
  width: number;
  height: number;
};

export type PositionedGuestStage = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type PositionedGuestObject = {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type PositionedGuestZone = {
  side: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type GuestFloorScene = {
  tables: PositionedGuestTable[];
  stage: PositionedGuestStage;
  zones: PositionedGuestZone[];
  objects: PositionedGuestObject[];
  bounds: {
    minX: number;
    minY: number;
    width: number;
    height: number;
  };
};

const TABLE_SPACING_X = 270;
const TABLE_SPACING_Y = 260;
const GRID_TOP_OFFSET = 220;
const AISLE_WIDTH = 130;
const DEFAULT_ROUND_SIZE = 156;
const DEFAULT_RECT_WIDTH = 196;
const DEFAULT_RECT_HEIGHT = 128;
const DEFAULT_SQUARE_SIZE = 160;
const SCENE_PADDING = 110;

export function tableDimensionsForShape(shape: string): { width: number; height: number } {
  if (shape === "twoSided") return { width: DEFAULT_RECT_WIDTH, height: DEFAULT_RECT_HEIGHT };
  if (shape === "fourSided") return { width: DEFAULT_SQUARE_SIZE, height: DEFAULT_SQUARE_SIZE };
  return { width: DEFAULT_ROUND_SIZE, height: DEFAULT_ROUND_SIZE };
}

export function objectDimensionsForType(
  type: string,
  width?: number | null,
  height?: number | null,
): { width: number; height: number } {
  if (width && height && width > 0 && height > 0) return { width, height };
  switch (type) {
    case "stage":
      return { width: 360, height: 84 };
    case "danceFloor":
      return { width: 240, height: 150 };
    case "aisle":
      return { width: 88, height: 340 };
    case "giftTable":
      return { width: 164, height: 68 };
    case "entrance":
      return { width: 164, height: 56 };
    default:
      return { width: 140, height: 64 };
  }
}

/**
 * Computes normalized 2D floor coordinates for all visible tables, stage, zones, and decor objects.
 * Honors saved CanvasLayout positions when present and falls back to the classic bride/groom grid.
 */
export function computeGuestFloorScene(reception: GuestMapReception): GuestFloorScene {
  const { tables, layout } = reception;
  const brideCols = Math.max(1, layout.brideTablesPerRow || 2);
  const groomCols = Math.max(1, layout.groomTablesPerRow || 2);
  const brideWidth = brideCols * TABLE_SPACING_X;

  let unpositionedIndex = 0;
  const positionedTables: PositionedGuestTable[] = tables.map((table) => {
    const dims = tableDimensionsForShape(table.shape);
    let cx: number;
    let cy: number;

    if (
      table.x !== null &&
      table.y !== null &&
      Number.isFinite(table.x) &&
      Number.isFinite(table.y)
    ) {
      cx = table.x + dims.width / 2;
      cy = table.y + dims.height / 2;
    } else if (table.row !== null && table.column !== null) {
      const row = Math.max(1, table.row);
      const col = Math.max(1, table.column);
      const isGroom = table.side === "GROOM" && layout.splitZones;
      const baseX = isGroom ? brideWidth + AISLE_WIDTH : 0;
      cx = baseX + (col - 1) * TABLE_SPACING_X + TABLE_SPACING_X / 2;
      cy = GRID_TOP_OFFSET + (row - 1) * TABLE_SPACING_Y + dims.height / 2;
    } else {
      const cols = Math.max(2, brideCols + (layout.splitZones ? groomCols : 0));
      const row = Math.floor(unpositionedIndex / cols);
      const col = unpositionedIndex % cols;
      unpositionedIndex += 1;
      cx = col * TABLE_SPACING_X + TABLE_SPACING_X / 2;
      cy = GRID_TOP_OFFSET + row * TABLE_SPACING_Y + dims.height / 2;
    }

    return { ...table, cx, cy, width: dims.width, height: dims.height };
  });

  const zones: PositionedGuestZone[] = Object.entries(layout.zones).map(([side, zone]) => ({
    side,
    x: zone.x,
    y: zone.y,
    width: zone.width,
    height: zone.height,
  }));

  const objects: PositionedGuestObject[] = layout.objects.map((obj) => {
    const dims = objectDimensionsForType(obj.type, obj.width, obj.height);
    return {
      id: obj.id,
      type: obj.type,
      x: obj.x,
      y: obj.y,
      width: dims.width,
      height: dims.height,
    };
  });

  const allLefts: number[] = [];
  const allRights: number[] = [];
  const allTops: number[] = [];
  const allBottoms: number[] = [];

  const registerBox = (x: number, y: number, w: number, h: number) => {
    allLefts.push(x);
    allRights.push(x + w);
    allTops.push(y);
    allBottoms.push(y + h);
  };

  for (const t of positionedTables) {
    registerBox(t.cx - t.width / 2, t.cy - t.height / 2, t.width, t.height);
  }
  for (const z of zones) {
    registerBox(z.x, z.y, z.width, z.height);
  }
  for (const o of objects) {
    registerBox(o.x, o.y, o.width, o.height);
  }

  const stageWidth = layout.stage?.width && layout.stage.width > 0 ? layout.stage.width : 360;
  const stageHeight = layout.stage?.height && layout.stage.height > 0 ? layout.stage.height : 82;
  const centerX =
    allLefts.length > 0
      ? (Math.min(...allLefts) + Math.max(...allRights)) / 2
      : (brideWidth + AISLE_WIDTH + groomCols * TABLE_SPACING_X) / 2;

  const stage: PositionedGuestStage = layout.stage
    ? {
        x: layout.stage.x,
        y: layout.stage.y,
        width: stageWidth,
        height: stageHeight,
      }
    : {
        x: centerX - stageWidth / 2,
        y: 44,
        width: stageWidth,
        height: stageHeight,
      };
  registerBox(stage.x, stage.y, stage.width, stage.height);

  const minX = (allLefts.length > 0 ? Math.min(...allLefts) : 0) - SCENE_PADDING;
  const minY = (allTops.length > 0 ? Math.min(...allTops) : 0) - SCENE_PADDING;
  const maxX = (allRights.length > 0 ? Math.max(...allRights) : 900) + SCENE_PADDING;
  const maxY = (allBottoms.length > 0 ? Math.max(...allBottoms) : 640) + SCENE_PADDING;

  return {
    tables: positionedTables,
    stage,
    zones,
    objects,
    bounds: {
      minX,
      minY,
      width: Math.max(480, maxX - minX),
      height: Math.max(380, maxY - minY),
    },
  };
}

export type SeatDotPosition = {
  seatNumber: number;
  x: number;
  y: number;
};

/**
 * Generates evenly distributed seat coordinates around a table centered at (0, 0) within a 220x220 preview box.
 */
export function seatPositionsForShape(shape: string, capacity: number): SeatDotPosition[] {
  const count = Math.max(1, Math.min(20, Math.trunc(capacity)));
  const positions: SeatDotPosition[] = [];

  if (shape === "twoSided") {
    const topCount = Math.ceil(count / 2);
    const bottomCount = count - topCount;
    const width = 150;
    for (let i = 0; i < topCount; i++) {
      const ratio = topCount === 1 ? 0.5 : i / (topCount - 1);
      positions.push({ seatNumber: i + 1, x: -width / 2 + ratio * width, y: -58 });
    }
    for (let i = 0; i < bottomCount; i++) {
      const ratio = bottomCount === 1 ? 0.5 : i / (bottomCount - 1);
      positions.push({ seatNumber: topCount + i + 1, x: -width / 2 + ratio * width, y: 58 });
    }
    return positions;
  }

  if (shape === "fourSided") {
    const perSide = Math.ceil(count / 4);
    const offset = 68;
    const span = 92;
    let num = 1;
    const sides = [
      (r: number) => ({ x: -span / 2 + r * span, y: -offset }),
      (r: number) => ({ x: offset, y: -span / 2 + r * span }),
      (r: number) => ({ x: span / 2 - r * span, y: offset }),
      (r: number) => ({ x: -offset, y: span / 2 - r * span }),
    ];
    for (let s = 0; s < 4 && num <= count; s++) {
      const sideFn = sides[s];
      if (!sideFn) continue;
      const remaining = count - num + 1;
      const slotsHere = Math.min(perSide, remaining);
      for (let i = 0; i < slotsHere; i++) {
        const ratio = slotsHere === 1 ? 0.5 : i / (slotsHere - 1);
        const pt = sideFn(ratio);
        positions.push({ seatNumber: num++, x: pt.x, y: pt.y });
      }
    }
    return positions;
  }

  // Default: round table
  const radius = 76;
  for (let i = 0; i < count; i++) {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / count;
    positions.push({
      seatNumber: i + 1,
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius,
    });
  }
  return positions;
}

/**
 * Generates a short human-readable wayfinding hint from a table's zone and relative distance to the stage.
 */
export function buildTableWayfindingHint(
  table: PositionedGuestTable,
  scene: GuestFloorScene,
  language: "vi" | "en",
): string {
  const parts: string[] = [table.name];

  if (table.side === "GROOM") {
    parts.push(language === "vi" ? "Khu Nhà trai" : "Groom's side");
  } else if (table.side === "BRIDE") {
    parts.push(language === "vi" ? "Khu Nhà gái" : "Bride's side");
  }

  if (table.row !== null && table.row >= 1) {
    parts.push(
      language === "vi" ? `Hàng ${table.row} tính từ sân khấu` : `Row ${table.row} from stage`,
    );
  } else if (scene.tables.length > 1) {
    const stageCenterY = scene.stage.y + scene.stage.height / 2;
    const ys = scene.tables.map((t) => t.cy);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const span = Math.max(1, maxY - minY);
    const relative = Math.abs(table.cy - stageCenterY) / span;
    if (relative <= 0.35) {
      parts.push(language === "vi" ? "Gần sân khấu" : "Near the stage");
    } else if (relative >= 0.72) {
      parts.push(language === "vi" ? "Gần lối vào sảnh" : "Near the hall entrance");
    } else {
      parts.push(language === "vi" ? "Khu vực giữa sảnh" : "Middle of the hall");
    }
  }

  return parts.join(" · ");
}
