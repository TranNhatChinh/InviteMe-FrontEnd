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
  plannedTableName?: string | null;
  plannedSeatNumber?: number | null;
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
  isReserve?: boolean;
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

export type PositionedGuestAisle = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type GuestFloorScene = {
  tables: PositionedGuestTable[];
  stage: PositionedGuestStage;
  zones: PositionedGuestZone[];
  aisle: PositionedGuestAisle | null;
  objects: PositionedGuestObject[];
  bounds: {
    minX: number;
    minY: number;
    width: number;
    height: number;
  };
};

// Keep 1:1 coordinate parity with SeatingCanvas (seating-canvas.tsx).
const CANVAS_TABLE_SIZE = 234;
const TABLE_SPACING = 270;
const GRID_TOP_OFFSET = 202;
const BRIDE_START_X = 32;
const AISLE_WIDTH = 128;
const SCENE_PADDING = 96;

export function tableDimensionsForShape(shape: string): { width: number; height: number } {
  void shape;
  return { width: CANVAS_TABLE_SIZE, height: CANVAS_TABLE_SIZE };
}

export function objectDimensionsForType(
  type: string,
  width?: number | null,
  height?: number | null,
): { width: number; height: number } {
  if (width && height && width > 0 && height > 0) return { width, height };
  switch (type) {
    case "stage":
      return { width: 250, height: 112 };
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
 * Computes normalized 2D floor coordinates for all visible tables, stage, zones, aisle, and decor objects.
 * Uses the exact same coordinate system as SeatingCanvas (234x234 table cells, 270 spacing, 202 top offset)
 * so the guest map matches the host floor plan 1:1.
 */
export function computeGuestFloorScene(reception: GuestMapReception): GuestFloorScene {
  const { tables, layout } = reception;
  const brideCols = Math.max(1, layout.brideTablesPerRow || 2);
  const groomCols = Math.max(1, layout.groomTablesPerRow || 2);
  const receptionMode = layout.receptionMode ?? "JOINT";
  const single = receptionMode === "BRIDE" || receptionMode === "GROOM";
  const singleCols = receptionMode === "BRIDE" ? brideCols : groomCols;
  const looseCols = single ? singleCols : brideCols;
  const aisleStart = brideCols * TABLE_SPACING + 14;
  const groomStart = aisleStart + AISLE_WIDTH + 18;
  const defaultCenter = single
    ? (singleCols * TABLE_SPACING + BRIDE_START_X) / 2
    : aisleStart + AISLE_WIDTH / 2;

  const looseTables = tables.filter((table) => !table.side || !table.row || !table.column);
  const lastRow = Math.max(0, ...tables.map((table) => table.row ?? 0));

  const positionedTables: PositionedGuestTable[] = tables.map((table) => {
    const dims = tableDimensionsForShape(table.shape);
    let x: number;
    let y: number;

    if (
      table.x !== null &&
      table.y !== null &&
      Number.isFinite(table.x) &&
      Number.isFinite(table.y)
    ) {
      x = table.x;
      y = table.y;
    } else if (table.row !== null && table.column !== null && table.side) {
      const row = Math.max(1, table.row) - 1;
      const col = Math.max(1, table.column) - 1;
      x = (!single && table.side === "GROOM" ? groomStart : BRIDE_START_X) + col * TABLE_SPACING;
      y = GRID_TOP_OFFSET + row * TABLE_SPACING;
    } else {
      const looseIndex = Math.max(0, looseTables.indexOf(table));
      const row = lastRow + Math.floor(looseIndex / looseCols);
      const col = looseIndex % looseCols;
      x = BRIDE_START_X + col * TABLE_SPACING;
      y = GRID_TOP_OFFSET + row * TABLE_SPACING;
    }

    return {
      ...table,
      cx: x + dims.width / 2,
      cy: y + dims.height / 2,
      width: dims.width,
      height: dims.height,
    };
  });

  const explicitZones: PositionedGuestZone[] = Object.entries(layout.zones).map(([side, zone]) => ({
    side,
    x: zone.x,
    y: zone.y,
    width: zone.width,
    height: zone.height,
  }));

  const rawObjects: PositionedGuestObject[] = layout.objects.map((obj) => {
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

  // Avoid rendering a duplicate stage if layout.stage is absent and objects already include a stage.
  const embeddedStageObject = !layout.stage
    ? (rawObjects.find((obj) => obj.type === "stage") ?? null)
    : null;
  const objects = embeddedStageObject
    ? rawObjects.filter((obj) => obj.id !== embeddedStageObject.id)
    : rawObjects;

  // Auto-derive subtle Bride/Groom zones and central aisle in JOINT mode when not explicitly placed.
  const zones: PositionedGuestZone[] = [...explicitZones];
  let aisle: PositionedGuestAisle | null = null;
  const hasExplicitAisle = objects.some((obj) => obj.type === "aisle");

  if (!single && positionedTables.length > 0) {
    const brideTables = positionedTables.filter((t) => t.side === "BRIDE");
    const groomTables = positionedTables.filter((t) => t.side === "GROOM");
    const boxFor = (group: PositionedGuestTable[], side: string): PositionedGuestZone | null => {
      if (group.length === 0) return null;
      const padX = 24;
      const padTop = 44;
      const padBottom = 24;
      const minX = Math.min(...group.map((t) => t.cx - t.width / 2)) - padX;
      const maxX = Math.max(...group.map((t) => t.cx + t.width / 2)) + padX;
      const minY = Math.min(...group.map((t) => t.cy - t.height / 2)) - padTop;
      const maxY = Math.max(...group.map((t) => t.cy + t.height / 2)) + padBottom;
      return { side, x: minX, y: minY, width: maxX - minX, height: maxY - minY };
    };

    const brideZone = boxFor(brideTables, "BRIDE");
    const groomZone = boxFor(groomTables, "GROOM");
    const separated =
      brideZone && groomZone ? groomZone.x > brideZone.x + brideZone.width - 16 : true;

    if (zones.length === 0 && separated) {
      if (brideZone) zones.push(brideZone);
      if (groomZone) zones.push(groomZone);
    }

    if (
      !hasExplicitAisle &&
      brideZone &&
      groomZone &&
      groomZone.x > brideZone.x + brideZone.width
    ) {
      const gapLeft = brideZone.x + brideZone.width;
      const gapRight = groomZone.x;
      const gapWidth = gapRight - gapLeft;
      if (gapWidth >= 32) {
        const w = Math.min(84, Math.max(40, gapWidth - 16));
        const topY = Math.min(brideZone.y, groomZone.y);
        const bottomY = Math.max(brideZone.y + brideZone.height, groomZone.y + groomZone.height);
        aisle = {
          x: gapLeft + (gapWidth - w) / 2,
          y: topY,
          width: w,
          height: Math.max(160, bottomY - topY),
        };
      }
    }
  }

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
  if (aisle) {
    registerBox(aisle.x, aisle.y, aisle.width, aisle.height);
  }
  for (const o of objects) {
    registerBox(o.x, o.y, o.width, o.height);
  }

  const stageWidth = layout.stage?.width && layout.stage.width > 0 ? layout.stage.width : 250;
  const stageHeight = layout.stage?.height && layout.stage.height > 0 ? layout.stage.height : 112;
  const centerX =
    allLefts.length > 0 ? (Math.min(...allLefts) + Math.max(...allRights)) / 2 : defaultCenter;

  const stage: PositionedGuestStage = layout.stage
    ? {
        x: layout.stage.x,
        y: layout.stage.y,
        width: stageWidth,
        height: stageHeight,
      }
    : embeddedStageObject
      ? {
          x: embeddedStageObject.x,
          y: embeddedStageObject.y,
          width: embeddedStageObject.width,
          height: embeddedStageObject.height,
        }
      : {
          x: centerX - stageWidth / 2,
          y: 48,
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
    aisle,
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

  if (shape === "twoSided" || shape === "fourSided") {
    // Match SeatingCanvas tableSeatPoint exactly: top row, bottom row, then left & right ends for fourSided.
    const ends = shape === "fourSided" && count >= 2 ? 2 : 0;
    const longSeats = count - ends;
    const topCount = Math.ceil(longSeats / 2);
    const bottomCount = longSeats - topCount;
    const width = 148;
    for (let i = 0; i < topCount; i++) {
      const ratio = topCount === 1 ? 0.5 : i / (topCount - 1);
      positions.push({ seatNumber: i + 1, x: -width / 2 + ratio * width, y: -62 });
    }
    for (let i = 0; i < bottomCount; i++) {
      const ratio = bottomCount === 1 ? 0.5 : i / (bottomCount - 1);
      positions.push({ seatNumber: topCount + i + 1, x: -width / 2 + ratio * width, y: 62 });
    }
    if (ends === 2) {
      positions.push({ seatNumber: longSeats + 1, x: -94, y: 0 });
      positions.push({ seatNumber: longSeats + 2, x: 94, y: 0 });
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
