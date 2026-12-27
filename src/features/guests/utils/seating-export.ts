import type { SeatingPlan } from "../api/planning-seating.api";
import { queuePlaceName } from "../components/seating-queue";

export type SeatingPrintMode = "by-table" | "alphabetical";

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
        const place = placesById.get(assignment.placeId);
        const guest = place ? guestsById.get(place.guestId) : undefined;
        const declined = Boolean(
          place &&
            !place.isCheckedIn &&
            (place.isDeclined || place.person?.attendanceStatus === "DECLINED"),
        );
        if (declined && !includeDeclined) continue;
        const guestName =
          place && guest
            ? queuePlaceName(place, guest)
            : place?.person?.fullName || "Chưa có tên";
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

export function buildPrintableSeatingHtml(
  plan: SeatingPlan,
  options: {
    title: string;
    mode: SeatingPrintMode;
    includeDeclined?: boolean;
    includeReserve?: boolean;
    showCheckInBox?: boolean;
    language?: "vi" | "en";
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
      : isEn
        ? "Alphabetical Guest Directory (A–Z)"
        : "Bảng tra cứu vị trí bàn theo tên (A–Z)";

  let bodyHtml = "";
  if (options.mode === "by-table") {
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
    @page { size: A4; margin: 14mm; }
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
    @media print { body { padding: 0; } }
  </style>
</head>
<body>
  <header class="doc-header">
    <h1>${heading}</h1>
    <p>${escapeHtml(subheading)}</p>
  </header>
  ${bodyHtml}
</body>
</html>`;
}
