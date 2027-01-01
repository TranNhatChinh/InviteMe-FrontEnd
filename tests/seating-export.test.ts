import assert from "node:assert/strict";
import test from "node:test";
import type { CanvasLayout, SeatingPlan } from "../src/features/guests/api/planning-seating.api";
import {
  buildAlphabeticalSeatingDirectory,
  buildPrintableSeatingHtml,
  buildSeatingTableGroups,
} from "../src/features/guests/utils/seating-export";

function makePlan(): SeatingPlan {
  return {
    weddingId: "w1",
    version: 5,
    tables: [
      {
        id: "t-reserve",
        name: "DP 01",
        capacity: 10,
        side: "GROOM",
        row: 2,
        column: 1,
        isReserve: true,
        reserveOpenedAt: "2026-12-27T10:00:00Z",
      },
      { id: "t-main", name: "T01", capacity: 10, side: "GROOM", row: 1, column: 1 },
    ],
    guests: [
      {
        id: "g1",
        version: 1,
        recipientName: "Đặng Minh Khôi",
        honorific: "Anh",
        guestCount: 2,
        side: "GROOM",
        group: { id: "FRIENDS", name: "Bạn bè" },
        phone: "0901234567",
        note: null,
      },
      {
        id: "g2",
        version: 1,
        recipientName: "Bùi <script>alert(1)</script> Lan",
        honorific: "Chị",
        guestCount: 1,
        side: "BRIDE",
        group: { id: "FAMILY", name: "Gia đình" },
        phone: null,
        note: null,
      },
    ],
    places: [
      {
        id: "p1",
        receptionInvitationId: "g1",
        position: 1,
        isCheckedIn: true,
        isDeclined: false,
        person: {
          id: "per1",
          fullName: "Đặng Minh Khôi",
          role: "MEMBER",
          attendanceStatus: "ATTENDING",
        },
      },
      {
        id: "p2",
        receptionInvitationId: "g1",
        position: 2,
        isCheckedIn: false,
        isDeclined: true,
        person: {
          id: "per2",
          fullName: "Người Từ Chối",
          role: "MEMBER",
          attendanceStatus: "DECLINED",
        },
      },
      {
        id: "p3",
        receptionInvitationId: "g2",
        position: 1,
        isCheckedIn: false,
        isDeclined: false,
        person: {
          id: "per3",
          fullName: "Bùi <script>alert(1)</script> Lan",
          role: "MEMBER",
          attendanceStatus: "ATTENDING",
        },
      },
    ],
    assignments: [
      { guestId: "p1", tableId: "t-main", seatNumber: 1 },
      { guestId: "p2", tableId: "t-main", seatNumber: 2 },
      { guestId: "p3", tableId: "t-main", seatNumber: 3 },
    ],
    arrivalSeats: [
      { arrivalId: "a1", tableId: "t-reserve", seatNumber: 1, guestName: "An Vãng Lai" },
    ],
  };
}

test("buildSeatingTableGroups orders main tables before reserve, filters declined by default, and includes walk-ins", () => {
  const plan = makePlan();
  const defaultGroups = buildSeatingTableGroups(plan);
  assert.equal(defaultGroups.length, 2);
  assert.equal(defaultGroups[0]?.table.name, "T01");
  assert.deepEqual(
    defaultGroups[0]?.seats.map((s) => s.seatNumber),
    [1, 3],
  );
  assert.equal(defaultGroups[1]?.table.name, "DP 01");
  assert.equal(defaultGroups[1]?.seats[0]?.guestName, "An Vãng Lai");
  assert.equal(defaultGroups[1]?.seats[0]?.isWalkIn, true);

  const withoutReserveWithDeclined = buildSeatingTableGroups(plan, {
    includeDeclined: true,
    includeReserve: false,
  });
  assert.equal(withoutReserveWithDeclined.length, 1);
  assert.equal(withoutReserveWithDeclined[0]?.seats.length, 3);
});

test("buildAlphabeticalSeatingDirectory buckets Vietnamese Đ under D and sorts A-Z", () => {
  const buckets = buildAlphabeticalSeatingDirectory(makePlan());
  assert.deepEqual(
    buckets.map((b) => b.letter),
    ["A", "B", "D"],
  );
  assert.equal(buckets[0]?.entries[0]?.guestName, "An Vãng Lai");
  assert.equal(buckets[0]?.entries[0]?.tableName, "DP 01");
  assert.equal(buckets[2]?.entries[0]?.guestName, "Đặng Minh Khôi");
});

test("buildPrintableSeatingHtml escapes HTML/XSS safely and renders both by-table and alphabetical modes", () => {
  const plan = makePlan();
  const byTable = buildPrintableSeatingHtml(plan, {
    title: "Tiệc <script>x</script>",
    mode: "by-table",
    showCheckInBox: true,
    language: "vi",
  });
  assert.ok(!byTable.includes("<script>"));
  assert.ok(byTable.includes("&lt;script&gt;"));
  assert.ok(byTable.includes("T01"));
  assert.ok(byTable.includes("☑"));
  assert.ok(byTable.includes("☐"));

  const alpha = buildPrintableSeatingHtml(plan, {
    title: "Reception",
    mode: "alphabetical",
    language: "en",
  });
  assert.ok(alpha.includes("Alphabetical Guest Directory"));
  assert.ok(alpha.includes("T01 · Seat 1"));
});

function floorLayout(overrides: Partial<CanvasLayout> = {}): CanvasLayout {
  return {
    splitZones: false,
    zones: {},
    tables: { "t-main": { x: 32, y: 202 }, "t-reserve": { x: 702, y: 202, shape: "twoSided" } },
    stage: { x: 300, y: 0, width: 400, height: 120 },
    objects: [{ id: "o1", type: "entrance", x: 380, y: 600 }],
    ...overrides,
  };
}
const floor = (
  plan: SeatingPlan,
  options: Partial<Parameters<typeof buildPrintableSeatingHtml>[1]> = {},
) =>
  buildPrintableSeatingHtml(plan, {
    title: "Tiệc",
    mode: "floor",
    layout: floorLayout(),
    ...options,
  });

test("the hall map puts every table where it stands on screen, with its side and its guests", () => {
  const html = floor(makePlan());
  // T01: a round table in a 234px box at 32,202, two of its three guests still coming.
  assert.match(html, /<circle cx="149" cy="319"/);
  assert.match(html, />T01</);
  assert.match(html, />2\/10</);
  assert.match(html, />Nhà trai</);
  // The reserve table is a long one, marked as reserve, and holds one walk-in.
  assert.match(html, /<rect x="702" y="229"[^>]*stroke-dasharray/);
  assert.match(html, />Dự phòng</);
  assert.match(html, />1\/10</);
  assert.match(html, />Sân khấu</);
  assert.match(html, />Lối vào</);
  // Names belong in the lists, not in the map.
  assert.ok(!html.includes("Đặng Minh Khôi"));
});

test("the hall map follows the same options and language as the lists", () => {
  const html = floor(makePlan(), { includeReserve: false, includeDeclined: true, language: "en" });
  assert.match(html, />3\/10</);
  assert.ok(!html.includes(">DP 01<"));
  assert.match(html, />Groom&#39;s side</);
  assert.match(html, />Stage</);
  assert.match(html, />Entrance</);
});

test("the hall map turns the page to suit the hall and leaves the paper size to the printer", () => {
  assert.match(floor(makePlan()), /@page \{ size: landscape/);
  const tall = floorLayout({
    tables: { "t-main": { x: 0, y: 0 }, "t-reserve": { x: 0, y: 3000 } },
  });
  assert.match(floor(makePlan(), { layout: tall }), /@page \{ size: portrait/);
});

test("no table goes missing from the hall map", () => {
  // Added by someone else after the positions were read.
  const html = floor(makePlan(), {
    layout: floorLayout({ tables: { "t-main": { x: 32, y: 202 } } }),
  });
  assert.match(html, />DP 01</);
  assert.match(floor(makePlan(), { layout: null }), />T01<[\s\S]*>DP 01</);
});

test("the hall map wraps long table names and never prints markup from a name", () => {
  const plan = makePlan();
  plan.tables[1]!.name = "Gia đình họ hàng bên ngoại <b>";
  const html = floor(plan);
  assert.match(html, />Gia đình/);
  assert.match(html, /&lt;b&gt;</);
  assert.ok(!html.includes("<b>"));
  assert.ok(!html.includes(">Gia đình họ hàng bên ngoại"));
});

test("the hall map shows the stage, gate and dance floor as on screen, each with its name", () => {
  const layout = floorLayout({
    objects: [
      { id: "o1", type: "entrance", x: 380, y: 600 },
      { id: "o2", type: "danceFloor", x: 380, y: 450 },
    ],
  });
  const pictures = { stage: "/stage.png?a=1&b=2", entrance: "/gate.png" };
  const html = floor(makePlan(), { layout, pictures });
  // The picture fills the size the couple gave the stage.
  assert.match(
    html,
    /<image href="\/stage\.png\?a=1&amp;b=2" x="300" y="0" width="400" height="120"/,
  );
  assert.match(html, /<image href="\/gate\.png" x="380" y="600" width="190" height="80"/);
  // No picture on screen either: a plain box.
  assert.match(html, /<rect x="380" y="450" width="190" height="80"/);
  for (const name of ["Sân khấu", "Lối vào", "Sàn nhảy"])
    assert.ok(html.includes(`>${name}</text>`));
  // The name above the stage is inside the drawing, not cut off.
  const top = Number(/class="part"[^>]*viewBox="\S+ (\S+)/.exec(html)?.[1]);
  const label = Number(/y="(-?\d+)"[^>]*>Sân khấu</.exec(html)?.[1]);
  assert.ok(top <= label - 14, `${top} ${label}`);
});

test("a hall of 40 tables stays readable on A4 paper", () => {
  const plan = makePlan();
  plan.tables = Array.from({ length: 40 }, (_, index) => ({
    id: `t${index}`,
    name: `Bàn ${index + 1}`,
    capacity: 10,
    side: index % 4 < 2 ? ("BRIDE" as const) : ("GROOM" as const),
  }));
  const tables = Object.fromEntries(
    plan.tables.map(({ id }, index) => [
      id,
      { x: (index % 4) * 270 + (index % 4 < 2 ? 0 : 130), y: 230 + Math.floor(index / 4) * 270 },
    ]),
  );
  const html = floor(plan, { layout: floorLayout({ tables, objects: [] }) });
  const [, width, height] = /viewBox="\S+ \S+ (\S+) ([^"]+)"/.exec(html)!.map(Number);
  // A4 upright, less the margins and the heading: 194 x 264 mm.
  const point = Math.min(194 / width!, 264 / height!) * (72 / 25.4);
  const size = (text: string) =>
    Number(new RegExp(`font-size="(\\d+)"[^>]*>${text}<`).exec(html)?.[1]) * point;
  assert.ok(size("Bàn 40") >= 12, `name ${size("Bàn 40")}`);
  assert.ok(size("0/10") >= 10, `guests ${size("0/10")}`);
  assert.ok(size("Nhà trai") >= 6.5, `side ${size("Nhà trai")}`);
});

/** A hall of `rows` x 4 tables running away from the stage; `turned` lays it on its side. */
function longHall(rows: number, turned = false) {
  const plan = makePlan();
  plan.tables = Array.from({ length: rows * 4 }, (_, index) => ({
    id: `t${index}`,
    name: `Bàn ${index + 1}`,
    capacity: 10,
    side: index % 4 < 2 ? ("BRIDE" as const) : ("GROOM" as const),
  }));
  const tables = Object.fromEntries(
    plan.tables.map(({ id }, index) => {
      // Dragged by hand, so a row is never perfectly straight.
      const across = (index % 4) * 270 + (index % 4 < 2 ? 0 : 130);
      const along = 230 + Math.floor(index / 4) * 270 + (index % 4) * 8;
      return [id, turned ? { x: along, y: across } : { x: across, y: along }];
    }),
  );
  const stage = turned
    ? { x: 0, y: 400, width: 160, height: 250 }
    : { x: 400, y: 0, width: 250, height: 160 };
  return { plan, layout: floorLayout({ tables, stage, objects: [] }) };
}
const parts = (html: string) => html.split('<svg class="part"').slice(1);
const tableNumbers = (part: string) =>
  [...part.matchAll(/>Bàn (\d+)</g)].map((match) => Number(match[1]));

test("a hall too long to read is set in two parts on one sheet, every table once and rows kept whole", () => {
  for (const turned of [false, true]) {
    const { plan, layout } = longHall(25, turned);
    const html = floor(plan, { layout });
    const halves = parts(html);
    assert.equal(halves.length, 2);
    const numbers = halves.map(tableNumbers);
    assert.deepEqual(
      numbers.flat().sort((a, b) => a - b),
      plan.tables.map((_, index) => index + 1),
    );
    // Rows of four: the first part ends with a complete one.
    const [first = [], second = []] = numbers;
    assert.equal(Math.max(...first), first.length);
    assert.equal(first.length % 4, 0);
    assert.ok(second.length > 0);
    assert.match(html, />Phần 1</);
    assert.match(html, />Phần 2 \(nối tiếp phần 1\)</);
    assert.match(halves[0] ?? "", />Sân khấu</);
    assert.doesNotMatch(halves[1] ?? "", />Sân khấu</);

    // The parts stand side by side (or one under the other), inside the sheet and not over each other.
    const [sheetWidth = 0, sheetHeight = 0] = (/viewBox="0 0 ([^"]+)"/.exec(html)?.[1] ?? "")
      .split(" ")
      .map(Number);
    const boxes = halves.map((part) => {
      const [, x = 0, y = 0, width = 0, height = 0] = (
        /^ x="(\S+)" y="(\S+)" width="(\S+)" height="(\S+)"/.exec(part) ?? []
      ).map(Number);
      assert.ok(x >= 0 && y >= 0 && x + width <= sheetWidth && y + height <= sheetHeight);
      return { x, y, width, height };
    });
    const [a, b] = boxes;
    assert.ok(a && b && (turned ? a.y + a.height < b.y : a.x + a.width < b.x));
    // Large enough to read on one A4 page.
    const fit = Math.max(
      Math.min(194 / sheetWidth, 264 / sheetHeight),
      Math.min(281 / sheetWidth, 177 / sheetHeight),
    );
    assert.ok(50 * fit * (72 / 25.4) >= 9.5, `${50 * fit * (72 / 25.4)}`);
  }
});

test("a hall that can be read whole is not divided", () => {
  const { plan, layout } = longHall(12);
  const html = floor(plan, { layout });
  assert.equal(parts(html).length, 1);
  assert.doesNotMatch(html, />Phần \d/);
  const long = longHall(25);
  assert.match(
    floor(long.plan, { layout: long.layout, language: "en" }),
    />Part 2 \(continues part 1\)</,
  );
});

test("an aisle that runs past the cut is drawn in both parts", () => {
  const { plan, layout } = longHall(25);
  layout.objects = Array.from({ length: 22 }, (_, index) => ({
    id: `a${index}`,
    type: "aisle" as const,
    x: 540,
    y: 250 + index * 300,
  }));
  const halves = parts(floor(plan, { layout }));
  const [first = 0, second = 0] = halves.map((part) => part.split(">Lối đi<").length - 1);
  assert.ok(first > 5 && second > 5);
  assert.equal(halves.map(tableNumbers).flat().length, 100);
});
