import type { CanvasLayout, SeatingPlan } from "../api/planning-seating.api";
import { queuePlaceName } from "../components/seating-queue";

export type SeatingPrintMode = "by-table" | "alphabetical" | "floor";

export type SeatingDirectoryOptions = {
  includeDeclined?: boolean;
  includeReserve?: boolean;
};

export type PrintableSeatEntry = {
  seatNumber: number;
  guestName: string;
  invitationName: string;
  isWalkIn: boolean;
  isCheckedIn: boolean;
  isDeclined: boolean;
  side: string | null;
  groupName: string | null;
};

export type PrintableTableGroup = {
  table: SeatingPlan["tables"][number];
  seats: PrintableSeatEntry[];
};

export type AlphabeticalSeatingEntry = {
  guestName: string;
  tableName: string;
  seatNumber: number;
  isWalkIn: boolean;
  isCheckedIn: boolean;
  side: string | null;
};

export type AlphabeticalSeatingBucket = {
  letter: string;
  entries: AlphabeticalSeatingEntry[];
};

function compareTables(a: SeatingPlan["tables"][number], b: SeatingPlan["tables"][number]) {
  const reserveDiff = (a.isReserve ? 1 : 0) - (b.isReserve ? 1 : 0);
  if (reserveDiff !== 0) return reserveDiff;
  const sideOrder = (side?: string | null) => (side === "GROOM" ? 0 : side === "BRIDE" ? 1 : 2);
  const sideDiff = sideOrder(a.side) - sideOrder(b.side);
  if (sideDiff !== 0) return sideDiff;
  const rowDiff = (a.row ?? 9999) - (b.row ?? 9999);
  if (rowDiff !== 0) return rowDiff;
  const colDiff = (a.column ?? 9999) - (b.column ?? 9999);
  if (colDiff !== 0) return colDiff;
  return a.name.localeCompare(b.name, "vi", { numeric: true });
}

export function buildSeatingTableGroups(
  plan: SeatingPlan,
  options: SeatingDirectoryOptions = {},
): PrintableTableGroup[] {
  const includeDeclined = options.includeDeclined ?? false;
  const includeReserve = options.includeReserve ?? true;

  const placesById = new Map(plan.places.map((p) => [p.id, p]));
  const guestsById = new Map(plan.guests.map((g) => [g.id, g]));
  const assignmentsByTable = new Map<string, SeatingPlan["assignments"]>();
  for (const assignment of plan.assignments) {
    const list = assignmentsByTable.get(assignment.tableId) ?? [];
    list.push(assignment);
    assignmentsByTable.set(assignment.tableId, list);
  }
  const arrivalsByTable = new Map<string, NonNullable<SeatingPlan["arrivalSeats"]>>();
  for (const arrival of plan.arrivalSeats ?? []) {
    const list = arrivalsByTable.get(arrival.tableId) ?? [];
    list.push(arrival);
    arrivalsByTable.set(arrival.tableId, list);
  }

  return [...plan.tables]
    .filter((table) => includeReserve || !table.isReserve)
    .sort(compareTables)
    .map((table) => {
      const regular: PrintableSeatEntry[] = [];
      for (const assignment of assignmentsByTable.get(table.id) ?? []) {
        const place = placesById.get(assignment.guestId);
        const guest = place ? guestsById.get(place.receptionInvitationId) : undefined;
        const declined = Boolean(
          place &&
          !place.isCheckedIn &&
          (place.isDeclined || place.person?.attendanceStatus === "DECLINED"),
        );
        if (declined && !includeDeclined) continue;
        const guestName =
          place && guest ? queuePlaceName(place, guest) : place?.person?.fullName || "Chưa có tên";
        const invitationName = guest
          ? `${guest.honorific ? `${guest.honorific.trim()} ` : ""}${guest.recipientName}`
          : "";
        regular.push({
          seatNumber: assignment.seatNumber,
          guestName,
          invitationName,
          isWalkIn: false,
          isCheckedIn: Boolean(place?.isCheckedIn),
          isDeclined: declined,
          side: guest?.side ?? null,
          groupName: guest?.group?.name ?? null,
        });
      }

      const walkIns: PrintableSeatEntry[] = (arrivalsByTable.get(table.id) ?? []).map(
        (arrival) => ({
          seatNumber: arrival.seatNumber,
          guestName: arrival.guestName,
          invitationName: "Khách vãng lai",
          isWalkIn: true,
          isCheckedIn: true,
          isDeclined: false,
          side: null,
          groupName: null,
        }),
      );

      const seats = [...regular, ...walkIns].sort((a, b) => a.seatNumber - b.seatNumber);
      return { table, seats };
    });
}

function initialLetter(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "#";
  const first = trimmed[0] ?? "#";
  const normalized = first
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/Đ/g, "D")
    .replace(/đ/g, "D")
    .toUpperCase();
  return /[A-Z]/.test(normalized) ? normalized : "#";
}

export function buildAlphabeticalSeatingDirectory(
  plan: SeatingPlan,
  options: SeatingDirectoryOptions = {},
): AlphabeticalSeatingBucket[] {
  const groups = buildSeatingTableGroups(plan, options);
  const all: AlphabeticalSeatingEntry[] = [];
  for (const { table, seats } of groups) {
    for (const seat of seats) {
      all.push({
        guestName: seat.guestName,
        tableName: table.name,
        seatNumber: seat.seatNumber,
        isWalkIn: seat.isWalkIn,
        isCheckedIn: seat.isCheckedIn,
        side: seat.side,
      });
    }
  }
  all.sort(
    (a, b) =>
      a.guestName.localeCompare(b.guestName, "vi") ||
      a.tableName.localeCompare(b.tableName, "vi", { numeric: true }) ||
      a.seatNumber - b.seatNumber,
  );
  const buckets = new Map<string, AlphabeticalSeatingEntry[]>();
  for (const entry of all) {
    const letter = initialLetter(entry.guestName);
    const list = buckets.get(letter) ?? [];
    list.push(entry);
    buckets.set(letter, list);
  }
  return [...buckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b, "en"))
    .map(([letter, entries]) => ({ letter, entries }));
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sideDisplay(side: string | null | undefined, isEn: boolean): string {
  if (side === "GROOM") return isEn ? "Groom's side" : "Nhà trai";
  if (side === "BRIDE") return isEn ? "Bride's side" : "Nhà gái";
  if (side === "MUTUAL") return isEn ? "Shared" : "Chung";
  return "";
}

// Same boxes as the canvas on screen: positions are the top-left corner of these.
const TABLE_BOX = 234;
const OBJECT_SIZE = { width: 190, height: 80 };
const AISLE_SIZE = { width: 128, height: 288 };
const STAGE_SIZE = { width: 250, height: 160 };
const OBJECT_NAMES = {
  stage: ["Sân khấu", "Stage"],
  danceFloor: ["Sàn nhảy", "Dance floor"],
  giftTable: ["Bàn quà", "Gift table"],
  entrance: ["Lối vào", "Entrance"],
  aisle: ["Lối đi", "Aisle"],
} as const;

const OBJECT_LABEL_HEIGHT = 40;
export type FloorPictures = Partial<Record<keyof typeof OBJECT_NAMES, string>>;

function floorTableColors(table: PrintableTableGroup["table"]) {
  if (table.isReserve) return { fill: "#ede9fe", stroke: "#7c3aed" };
  if (table.side === "GROOM") return { fill: "#dbeefb", stroke: "#0284c7" };
  if (table.side === "BRIDE") return { fill: "#ffe0e8", stroke: "#db2777" };
  return { fill: "#f5f5f4", stroke: "#78716c" };
}

/** The largest type that shows the whole name inside a table; only a very long name is cut. */
function fitTableName(name: string) {
  const words = name.trim().split(/\s+/);
  for (const { size, lines: most } of [
    { size: 50, lines: 1 },
    { size: 34, lines: 2 },
    { size: 26, lines: 3 },
  ]) {
    const perLine = Math.floor(180 / (size * 0.56));
    const lines: string[] = [];
    for (const word of words) {
      const last = lines.at(-1);
      if (last !== undefined && `${last} ${word}`.length <= perLine)
        lines[lines.length - 1] = `${last} ${word}`;
      else lines.push(word);
    }
    if (lines.length <= most && lines.every((line) => line.length <= perLine))
      return { size, lines };
    if (size === 26)
      return {
        size,
        lines: lines
          .slice(0, most)
          .map((line, index) =>
            line.length > perLine || (index === most - 1 && lines.length > most)
              ? `${line.slice(0, perLine - 1)}…`
              : line,
          ),
      };
  }
  return { size: 26, lines: [name] };
}

type FloorBox = { x: number; y: number; width: number; height: number };
/** Room for the map on A4 in mm: upright and on its side, less the margins and the heading. */
const A4_UPRIGHT = { width: 194, height: 264 };
const A4_SIDEWAYS = { width: 281, height: 177 };
/** Below this many mm for one canvas pixel, table names print smaller than about 9.5pt. */
const READABLE_SCALE = 0.067;
const MOST_PARTS = 6;
const PART_GAP = 90;
const PART_TITLE_HEIGHT = 70;

/**
 * The whole hall in one piece or, when that is too long to read on one page, cut across its long side
 * into parts of equal size that stand next to each other.
 */
function floorParts(standing: FloorBox[], all: FloorBox[]) {
  const left = Math.min(...all.map((box) => box.x)) - 12;
  const top = Math.min(...all.map((box) => box.y)) - 12;
  const width = Math.max(...all.map((box) => box.x + box.width)) + 12 - left;
  const height = Math.max(...all.map((box) => box.y + box.height)) + 12 - top;
  const down = height >= width;
  const from = down ? top : left;
  const length = down ? height : width;
  const along = (box: FloorBox) =>
    down ? { start: box.y, size: box.height } : { start: box.x, size: box.width };
  const items = standing
    .map((box) => {
      const { start, size } = along(box);
      return { start, end: start + size, middle: start + size / 2 };
    })
    .sort((a, b) => a.middle - b.middle);
  // Between two rows, never through one: rows moved by hand are not perfectly straight.
  const gaps = items.slice(1).map((item, index) => {
    const before = items[index]?.middle ?? item.middle;
    return { at: (item.middle + before) / 2, size: item.middle - before };
  });

  const divide = (count: number) => {
    const cuts = Array.from({ length: count - 1 }, (_, index) => {
      const ideal = from + (length * (index + 1)) / count;
      const worth = (gap: { at: number; size: number }) => gap.size - Math.abs(gap.at - ideal) / 2;
      return gaps.reduce((a, b) => (worth(b) > worth(a) ? b : a), gaps[0] ?? { at: ideal, size: 0 })
        .at;
    });
    const edges = [...new Set(cuts)].sort((a, b) => a - b);
    const parts = [...edges, Infinity].flatMap((last, index) => {
      const first = edges[index - 1] ?? -Infinity;
      const own = items.filter((item) => item.middle >= first && item.middle < last);
      if (count > 1 && own.length === 0) return [];
      const start = index === 0 ? from : Math.min(...own.map((item) => item.start)) - 12;
      const end = last === Infinity ? from + length : Math.max(...own.map((item) => item.end)) + 12;
      return [{ start, end, first, last }];
    });
    const size = Math.max(...parts.map((part) => part.end - part.start));
    const view = down ? { width, height: size } : { width: size, height };
    const title = parts.length > 1 ? PART_TITLE_HEIGHT : 0;
    const step = down ? width + PART_GAP : title + height + PART_GAP;
    const sheet = down
      ? { width: step * parts.length - PART_GAP, height: title + size }
      : { width: size, height: step * parts.length - PART_GAP };
    const fit = (paper: { width: number; height: number }) =>
      Math.min(paper.width / sheet.width, paper.height / sheet.height);
    return {
      scale: Math.max(fit(A4_UPRIGHT), fit(A4_SIDEWAYS)),
      landscape: fit(A4_SIDEWAYS) >= fit(A4_UPRIGHT),
      sheet,
      down,
      parts: parts.map(({ start, end, first, last }, index) => ({
        // Where the part goes on the sheet, below its title.
        at: down ? { x: index * step, y: title } : { x: 0, y: index * step + title },
        view: down ? { x: left, y: start, ...view } : { x: start, y: top, ...view },
        holds: (box: FloorBox) => {
          const middle = along(box).start + along(box).size / 2;
          return middle >= first && middle < last;
        },
        touches: (box: FloorBox) =>
          along(box).start < end && along(box).start + along(box).size > start,
      })),
    };
  };

  let best = divide(1);
  for (let count = 2; count <= MOST_PARTS && best.scale < READABLE_SCALE; count++) {
    const next = divide(count);
    // Another cut only when it really makes the text larger.
    if (next.scale > best.scale * 1.05) best = next;
  }
  return best;
}

/** The hall as drawn on screen: where each table stands, whose side it is on and how full it is. */
export function buildSeatingFloorSvg(
  plan: SeatingPlan,
  layout: CanvasLayout | null | undefined,
  options: SeatingDirectoryOptions & { language?: "vi" | "en"; pictures?: FloorPictures } = {},
): { svg: string; landscape: boolean } {
  const isEn = options.language === "en";
  const objects = [
    ...(layout?.stage ? [{ ...layout.stage, type: "stage" as const }] : []),
    ...(layout?.objects ?? []),
  ].map((object) => {
    const size =
      object.type === "stage" ? STAGE_SIZE : object.type === "aisle" ? AISLE_SIZE : OBJECT_SIZE;
    return {
      type: object.type,
      x: object.x,
      y: object.y,
      width: (object.type === "stage" && object.width) || size.width,
      height: (object.type === "stage" && object.height) || size.height,
    };
  });
  const groups = buildSeatingTableGroups(plan, options);
  const placed = Object.values(layout?.tables ?? {});
  const spareTop = Math.max(-270, ...placed.map((point) => point.y)) + 270;
  let spare = 0;
  const tables = groups.map(({ table, seats }) => {
    const saved = layout?.tables[table.id];
    // A table without a position yet still has to be on the paper: put it in rows under the others.
    const point = saved ?? { x: (spare % 6) * 270, y: spareTop + Math.floor(spare++ / 6) * 270 };
    return { table, seats, x: point.x, y: point.y, round: (saved?.shape ?? "round") === "round" };
  });

  const text = (x: number, y: number, size: number, value: string, attributes = "") =>
    `<text x="${x}" y="${y}" font-size="${size}" text-anchor="middle" dominant-baseline="central"${attributes}>${escapeHtml(value)}</text>`;
  const objectShapes = objects.map(({ type, x, y, width: w, height: h }) => {
    const box = `x="${x}" y="${y}" width="${w}" height="${h}"`;
    const picture = options.pictures?.[type];
    const label = OBJECT_NAMES[type][isEn ? 1 : 0];
    const shape = picture
      ? `<g><image href="${escapeHtml(picture)}" ${box}/>${text(x + w / 2, y - 18, 28, label, ' font-weight="600" fill="#881337"')}</g>`
      : `<g><rect ${box} rx="14" fill="#fafaf9" stroke="#a8a29e" stroke-width="2"/>${text(x + w / 2, y + h / 2, 28, label, ' font-weight="600" fill="#57534e"')}</g>`;
    // The name stands above the picture.
    const area = { x, y: y - OBJECT_LABEL_HEIGHT, width: w, height: h + OBJECT_LABEL_HEIGHT };
    return { shape, area, passes: type === "aisle" };
  });
  const tableShapes = tables.map(({ table, seats, x, y, round }) => {
    const { fill, stroke } = floorTableColors(table);
    const paint = `fill="${fill}" stroke="${stroke}" stroke-width="4"${table.isReserve ? ' stroke-dasharray="14 9"' : ""}`;
    const cx = x + TABLE_BOX / 2;
    const cy = y + TABLE_BOX / 2;
    const name = fitTableName(table.name);
    const lineHeight = name.size * 1.1;
    const note = table.isReserve ? (isEn ? "Reserve" : "Dự phòng") : sideDisplay(table.side, isEn);
    // As large as the table allows: a full hall is printed small. Three lines of name leave less room.
    const roomy = name.lines.length < 3;
    const count = roomy ? 44 : 34;
    const noteSize = !roomy ? 23 : note.length > 9 ? 25 : 30;
    // Name, guests and side are centred together.
    let line =
      cy - (name.lines.length * lineHeight + count * 1.1 + (note ? noteSize * 1.15 : 0)) / 2;
    const rows = name.lines.map((value) => {
      line += lineHeight;
      return text(cx, line - lineHeight / 2, name.size, value, ' font-weight="700"');
    });
    rows.push(text(cx, line + count * 0.55, count, `${seats.length}/${table.capacity}`));
    if (note)
      rows.push(text(cx, line + count * 1.1 + noteSize * 0.55, noteSize, note, ' fill="#44403c"'));
    const shape = `<g>${
      round
        ? `<circle cx="${cx}" cy="${cy}" r="112" ${paint}/>`
        : `<rect x="${x}" y="${y + 27}" width="${TABLE_BOX}" height="180" rx="18" ${paint}/>`
    }${rows.join("")}</g>`;
    return { shape, area: { x, y, width: TABLE_BOX, height: TABLE_BOX }, passes: false };
  });
  const drawn = [...objectShapes, ...tableShapes];
  const { parts, sheet, down, landscape } = floorParts(
    drawn.filter((item) => !item.passes).map((item) => item.area),
    drawn.map((item) => item.area),
  );
  const partShapes = parts.map(({ at, view, holds, touches }, index) => {
    // An aisle goes on over the cut; everything else stands in one part only.
    const shapes = drawn
      .filter(({ area, passes }) => (passes ? touches(area) : holds(area)))
      .map(({ shape }) => shape)
      .join("");
    const part = `<svg class="part" x="${at.x}" y="${at.y}" width="${view.width}" height="${view.height}" viewBox="${view.x} ${view.y} ${view.width} ${view.height}">${shapes}</svg>`;
    if (parts.length === 1) return part;
    const title = isEn
      ? `Part ${index + 1}${index ? ` (continues part ${index})` : ""}`
      : `Phần ${index + 1}${index ? ` (nối tiếp phần ${index})` : ""}`;
    const line = down
      ? `x1="${at.x - PART_GAP / 2}" x2="${at.x - PART_GAP / 2}" y1="0" y2="${sheet.height}"`
      : `x1="0" x2="${sheet.width}" y1="${at.y - PART_TITLE_HEIGHT - PART_GAP / 2}" y2="${at.y - PART_TITLE_HEIGHT - PART_GAP / 2}"`;
    return `${index ? `<line ${line} stroke="#a8a29e" stroke-width="4" stroke-dasharray="18 14"/>` : ""}${text(at.x + view.width / 2, at.y - PART_TITLE_HEIGHT / 2, 44, title, ' font-weight="700" fill="#57534e"')}${part}`;
  });
  return {
    landscape,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${sheet.width} ${sheet.height}" fill="#1c1917" font-family="'Be Vietnam Pro', system-ui, -apple-system, sans-serif">${partShapes.join("")}</svg>`,
  };
}

export function buildPrintableSeatingHtml(
  plan: SeatingPlan,
  options: {
    title: string;
    mode: SeatingPrintMode;
    includeDeclined?: boolean;
    includeReserve?: boolean;
    showCheckInBox?: boolean;
    language?: "vi" | "en";
    /** Where everything stands on the canvas right now; used by the hall map. */
    layout?: CanvasLayout | null;
    pictures?: FloorPictures;
  },
): string {
  const isEn = options.language === "en";
  const showBox = Boolean(options.showCheckInBox);
  const heading = escapeHtml(options.title || (isEn ? "Seating Chart" : "Sơ đồ chỗ ngồi"));
  const subheading =
    options.mode === "by-table"
      ? isEn
        ? "Guest List by Table"
        : "Danh sách khách theo từng bàn"
      : options.mode === "floor"
        ? isEn
          ? "Hall map · guests seated / seats at each table"
          : "Sơ đồ sảnh · số khách đã xếp / số ghế của từng bàn"
        : isEn
          ? "Alphabetical Guest Directory (A–Z)"
          : "Bảng tra cứu vị trí bàn theo tên (A–Z)";

  let bodyHtml = "";
  let page = "size: A4; margin: 14mm;";
  if (options.mode === "floor") {
    const map = buildSeatingFloorSvg(plan, options.layout, options);
    // Only the direction: a big hall can then be printed on A3 from the print window.
    page = `size: ${map.landscape ? "landscape" : "portrait"}; margin: 8mm;`;
    bodyHtml = `<div class="floor">${map.svg}</div>`;
  } else if (options.mode === "by-table") {
    const groups = buildSeatingTableGroups(plan, options);
    const cards = groups
      .map(({ table, seats }) => {
        const sideText = table.isReserve
          ? isEn
            ? table.reserveOpenedAt
              ? "Reserve · Open"
              : "Reserve · Closed"
            : table.reserveOpenedAt
              ? "Dự phòng · Đã mở"
              : "Dự phòng · Chưa mở"
          : sideDisplay(table.side, isEn);
        const rows = seats.length
          ? seats
              .map(
                (seat) => `
            <tr>
              <td class="seat-num">${seat.seatNumber}</td>
              <td class="guest-name">${escapeHtml(seat.guestName)}${
                seat.isWalkIn
                  ? ` <span class="tag">${isEn ? "Walk-in" : "Vãng lai"}</span>`
                  : seat.isDeclined
                    ? ` <span class="tag tag-muted">${isEn ? "Declined" : "Từ chối"}</span>`
                    : ""
              }</td>
              ${showBox ? `<td class="check-col">${seat.isCheckedIn ? "☑" : "☐"}</td>` : ""}
            </tr>`,
              )
              .join("")
          : `<tr><td colspan="${showBox ? 3 : 2}" class="empty">${isEn ? "No guests assigned" : "Chưa có khách"}</td></tr>`;
        return `
        <section class="card${table.isReserve ? " card-reserve" : ""}">
          <header class="card-head">
            <div>
              <h2>${escapeHtml(table.name)}</h2>
              ${sideText ? `<span class="meta">${escapeHtml(sideText)}</span>` : ""}
            </div>
            <span class="count">${seats.length}/${table.capacity}</span>
          </header>
          <table>
            <tbody>${rows}</tbody>
          </table>
        </section>`;
      })
      .join("");
    bodyHtml = `<div class="grid">${cards}</div>`;
  } else {
    const buckets = buildAlphabeticalSeatingDirectory(plan, options);
    const sections = buckets
      .map(
        ({ letter, entries }) => `
      <section class="card">
        <header class="card-head">
          <h2>${escapeHtml(letter)}</h2>
          <span class="count">${entries.length}</span>
        </header>
        <table>
          <tbody>
            ${entries
              .map(
                (entry) => `
              <tr>
                <td class="guest-name">${escapeHtml(entry.guestName)}</td>
                <td class="table-ref">${escapeHtml(entry.tableName)} · ${isEn ? "Seat" : "Ghế"} ${entry.seatNumber}</td>
                ${showBox ? `<td class="check-col">${entry.isCheckedIn ? "☑" : "☐"}</td>` : ""}
              </tr>`,
              )
              .join("")}
          </tbody>
        </table>
      </section>`,
      )
      .join("");
    bodyHtml = `<div class="grid">${sections}</div>`;
  }

  return `<!doctype html>
<html lang="${isEn ? "en" : "vi"}">
<head>
  <meta charset="utf-8" />
  <title>${heading} — ${escapeHtml(subheading)}</title>
  <style>
    @page { ${page} }
    * { box-sizing: border-box; }
    body { font-family: "Be Vietnam Pro", system-ui, -apple-system, sans-serif; color: #1c1917; margin: 0; padding: 16px; background: #fff; }
    .doc-header { text-align: center; border-bottom: 1px solid #e7e5e4; padding-bottom: 12px; margin-bottom: 16px; }
    .doc-header h1 { margin: 0; font-size: 20px; letter-spacing: 0.02em; }
    .doc-header p { margin: 4px 0 0; font-size: 12px; color: #57534e; }
    .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
    .card { border: 1px solid #d6d3d1; border-radius: 10px; overflow: hidden; break-inside: avoid; page-break-inside: avoid; }
    .card-reserve { border-style: dashed; border-color: #8b5cf6; }
    .card-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; padding: 8px 12px; background: #fafaf9; border-bottom: 1px solid #e7e5e4; }
    .card-reserve .card-head { background: #f5f3ff; }
    .card-head h2 { margin: 0; font-size: 14px; font-weight: 700; }
    .meta { display: block; font-size: 11px; color: #57534e; margin-top: 2px; }
    .count { font-size: 11px; font-weight: 600; color: #44403c; white-space: nowrap; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    td { padding: 5px 10px; border-bottom: 1px solid #f5f5f4; vertical-align: middle; }
    tr:last-child td { border-bottom: none; }
    .seat-num { width: 26px; text-align: center; color: #78716c; font-variant-numeric: tabular-nums; }
    .guest-name { font-weight: 500; }
    .table-ref { text-align: right; color: #44403c; font-weight: 600; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .check-col { width: 26px; text-align: center; font-size: 13px; color: #44403c; }
    .empty { color: #a8a29e; font-style: italic; text-align: center; padding: 10px; }
    .tag { display: inline-block; margin-left: 4px; padding: 1px 5px; border-radius: 999px; font-size: 10px; background: #ede9fe; color: #5b21b6; }
    .tag-muted { background: #fee2e2; color: #991b1b; }
    /* Pinned to the page, so the map fills one sheet of any paper size and never spills onto a second. */
    .floor-page { position: fixed; inset: 0; display: flex; flex-direction: column; }
    .floor { flex: 1; min-height: 0; }
    .floor > svg { display: block; width: 100%; height: 100%; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    .floor-page .doc-header { padding-bottom: 6px; margin-bottom: 8px; }
    @media print { body { padding: 0; } }
  </style>
</head>
<body${options.mode === "floor" ? ' class="floor-page"' : ""}>
  <header class="doc-header">
    <h1>${heading}</h1>
    <p>${escapeHtml(subheading)}</p>
  </header>
  ${bodyHtml}
</body>
</html>`;
}
