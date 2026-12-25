import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { PDFDocument } from "pdf-lib";
import {
  createCalendar,
  createDefaultCard,
  findFreeSpot,
  themeFromOnline,
} from "../src/shared/print-card/default-layout";
import { listPrintTemplates } from "../src/shared/api/print-templates";
import { paperArtwork } from "../src/shared/print-card/artwork";
import { sampleFacts, sampleFamily, sampleGift } from "../src/shared/print-card/sample";
import { applyTemplate, familyFromCard } from "../src/shared/print-card/template";
import {
  emptyFamily,
  readCeremony,
  readFamily,
  sampleLines,
} from "../src/shared/print-card/family";
import { toLunar } from "../src/shared/print-card/lunar";
import { fillNames, namesTemplate } from "../src/shared/print-card/online-cover";
import {
  fieldText,
  guestLabel,
  isText,
  itemText,
  printCardSchema,
  updateSide,
  type PrintCard,
  type PrintItem,
} from "../src/shared/print-card/document";
import {
  defaultFormat,
  cardFormats,
  findFormat,
  foldLines,
} from "../src/shared/print-card/geometry";
import { buildCardPdf, planFiles } from "../src/shared/print-card/pdf";
import { parseQrSvg } from "../src/shared/print-card/qr";
import { fitText } from "../src/shared/print-card/text-fit";
import { validateCard, type PrintIssueCode } from "../src/shared/print-card/validate";

const facts = {
  coupleNames: "Minh & Lan",
  invitationTitle: "Lễ Thành Hôn",
  startsAt: "2027-06-18T11:30:00Z",
  timezone: "Asia/Ho_Chi_Minh",
  venueName: "White Palace",
  venueAddress: "194 Hoàng Văn Thụ",
};
const gift = { role: "GROOM" as const, qrSvg: "<svg/>", accountNumber: "0900112233" };
const theme = themeFromOnline(null);
const family = {
  groom: "NHÀ TRAI\nÔng Phạm Văn Hùng\nBà Lê Thị Mai",
  bride: "NHÀ GÁI\nÔng Đỗ Quang Vinh\nBà Vũ Thị Hạnh",
  ceremony: "Lễ thành hôn được cử hành tại tư gia\nvào lúc 09:00, 18/06/2027",
};
const blocking = (card: PrintCard) =>
  validateCard(card)
    .filter((issue) => issue.blocking)
    .map((issue) => issue.code);

test("every card type and size starts from a layout that can be printed", () => {
  assert.equal(cardFormats.length, 8);
  for (const format of cardFormats)
    for (const gifts of [[], [gift]]) {
      const card = createDefaultCard(format, theme, facts, gifts);
      // Parents and ceremony are the only things the system does not know.
      assert.deepEqual(
        validateCard(card).filter((issue) => issue.code !== "PLACEHOLDER_TEXT"),
        [],
        `${format.cardType} ${format.size}`,
      );
      assert.deepEqual(validateCard(createDefaultCard(format, theme, facts, gifts, family)), []);
      assert.ok(printCardSchema.safeParse(card).success);
      const codes = card.sides.personal.items.filter((item) => item.type === "giftQr");
      assert.equal(codes.length, gifts.length);
      for (const item of [...card.sides.shared.items, ...card.sides.personal.items])
        assert.ok(item.y >= 0 && item.y + item.height <= format.height, item.type);
    }
});

test("turning a folded sheet sideways puts each inner panel behind its outer panel", () => {
  for (const format of cardFormats)
    assert.deepEqual(
      format.panels.personal.map((panel) => panel.width),
      format.panels.shared.map((panel) => panel.width).reverse(),
    );
  assert.deepEqual(foldLines(findFormat("TRIFOLD", "120x170")!, "shared"), [40, 160]);
  assert.deepEqual(foldLines(findFormat("TRIFOLD", "120x170")!, "personal"), [118, 238]);
});

test("each printing problem is reported with the backend's code", () => {
  const base = createDefaultCard(findFormat("BIFOLD", "120x170")!, theme, facts, [gift]);
  const inside = updateSide(base, "shared", (side) => ({
    ...side,
    items: side.items.filter((item) => item.type !== "guestName"),
  }));
  // The name on the cover alone is enough.
  assert.ok(
    !blocking(
      updateSide(base, "personal", (side) => ({
        ...side,
        items: side.items.filter((item) => item.type !== "guestName"),
      })),
    ).includes("MISSING_GUEST_NAME"),
  );
  const change = (type: PrintItem["type"], value: Partial<PrintItem> | null) =>
    updateSide(inside, "personal", (side) => ({
      ...side,
      items: side.items.flatMap((item) =>
        item.type === type ? (value ? [{ ...item, ...value }] : []) : [item],
      ),
    }));
  const cases: [PrintIssueCode, PrintCard][] = [
    ["MISSING_CHECKIN_QR", change("checkInQr", null)],
    ["MISSING_GUEST_NAME", change("guestName", null)],
    ["QR_TOO_SMALL", change("checkInQr", { width: 20, height: 26 })],
    ["QR_ROTATED", change("checkInQr", { rotation: 4 })],
    ["QR_OUTSIDE_SAFE_AREA", change("checkInQr", { x: 121 })],
    ["QR_OVERLAPPED", change("wording", { x: 10, height: 120 })],
    ["TEXT_CROSSES_FOLD", change("guestName", { x: 60 })],
  ];
  for (const [code, card] of cases) assert.ok(blocking(card).includes(code), code);
  const codeOnFront = updateSide(base, "shared", (side) => ({
    ...side,
    items: [...side.items, base.sides.personal.items.find((item) => item.type === "checkInQr")!],
  }));
  assert.ok(blocking(codeOnFront).includes("GUEST_BLOCK_ON_SHARED_SIDE"));
});

test("blurry pictures, tiny text and pictures stopping at the cut line only warn", () => {
  const base = createDefaultCard(findFormat("FLAT", "120x170")!, theme, facts, [], family);
  const card = updateSide(base, "shared", (side) => ({
    ...side,
    items: [
      {
        id: "a",
        type: "image",
        src: "/media/a.jpg",
        x: 0,
        y: 0,
        width: 120,
        height: 80,
        rotation: 0,
      } as PrintItem,
      {
        id: "b",
        type: "text",
        text: "nhỏ",
        fontSize: 6,
        x: 20,
        y: 100,
        width: 60,
        height: 10,
        rotation: 0,
      } as PrintItem,
    ],
  }));
  const issues = validateCard(card, {
    imageSizes: new Map([["/media/a.jpg", { width: 600, height: 400 }]]),
  });
  assert.deepEqual(issues.map((issue) => issue.code).sort(), [
    "IMAGE_NOT_IN_BLEED",
    "LOW_RESOLUTION",
    "SMALL_TEXT",
  ]);
  assert.ok(issues.every((issue) => !issue.blocking));
});

test("a long name shrinks but is never cut", () => {
  const measure = (text: string) => text.length * 0.5;
  const box = { width: 60, height: 13 };
  const options = { sizePt: 20, lineHeight: 1.3, shrink: true };
  const long = "Gia đình Giáo sư Tiến sĩ Nguyễn Phúc Hoàng Bảo Long";
  const fitted = fitText(long, box, options, measure);
  assert.ok(fitted.sizePt < 20 && fitted.sizePt >= 8 && !fitted.overflow);
  assert.equal(fitted.lines.join(" "), long);
  const impossible = fitText(long.repeat(6), box, options, measure);
  assert.equal(impossible.overflow, true);
  assert.equal(impossible.lines.join(" ").replace(/\s/g, ""), long.repeat(6).replace(/\s/g, ""));
});

test("time is printed in the reception's timezone", () => {
  assert.match(fieldText("dateTime", facts), /^18:30 – Thứ Sáu/i);
  assert.equal(fieldText("date", { ...facts, startsAt: null }), "");
});

test("theme follows the online invitation and keeps text readable", () => {
  const node = (resolvedName: string, props: object, hidden = false) => ({
    type: { resolvedName },
    hidden,
    props,
  });
  const result = themeFromOnline({
    nodes: {
      ROOT: node("StudioFrame", {
        background: "#faf4ec",
        src: "/images/template-studio/collection/paper.svg",
      }),
      a: node("StudioText", { color: "#7c6a60" }),
      b: node("StudioText", { color: "#fdf9f0" }),
      c: node("StudioText", { color: "#fdf9f0" }),
      d: node("StudioImage", { src: "/images/template-studio/collection/magnolia.webp" }),
      e: node("StudioImage", { src: "/images/template-studio/collection/photo-garden.webp" }),
      f: node("StudioImage", { src: "/media/couple.jpg" }),
    },
  });
  assert.equal(result.background, "#faf4ec");
  assert.equal(result.text, "#7c6a60");
  assert.equal(result.photo, "/media/couple.jpg");
  assert.equal(result.ornament, "/images/template-studio/collection/magnolia.webp");
});

test("QR squares are read back from the backend SVG", () => {
  const qr = parseQrSvg(
    '<svg viewBox="0 0 4 4"><path d="M1 1h1v1h-1zM2 1h1v1h-1zM1 2h1v1h-1z"/></svg>',
  );
  assert.deepEqual(qr, {
    size: 4,
    runs: [
      { x: 1, y: 1, width: 2 },
      { x: 1, y: 2, width: 1 },
    ],
  });
  assert.throws(() => parseQrSvg("<svg/>"));
});

test("the three packages keep both faces of a card on the same guest", () => {
  const names = ["001-An.pdf", "002-An.pdf"];
  const plan = (mode: "COMBINED" | "PER_GUEST" | "SPLIT", outside: boolean) =>
    planFiles(mode, names, outside).map(({ name, pages }) => [
      name,
      pages.map((page) => `${page.side === "shared" ? "out" : "in"}:${page.guest ?? "all"}`),
    ]);
  assert.deepEqual(plan("COMBINED", true), [["thiep-in.pdf", ["out:0", "in:0", "out:1", "in:1"]]]);
  assert.deepEqual(plan("PER_GUEST", true), [
    ["001-An.pdf", ["out:0", "in:0"]],
    ["002-An.pdf", ["out:1", "in:1"]],
  ]);
  assert.deepEqual(plan("SPLIT", true), [
    ["mat-ngoai.pdf", ["out:0", "out:1"]],
    ["mat-trong.pdf", ["in:0", "in:1"]],
  ]);
  // A cover without a name is still printed once.
  assert.deepEqual(plan("SPLIT", false), [
    ["mat-ngoai.pdf", ["out:all"]],
    ["mat-trong.pdf", ["in:0", "in:1"]],
  ]);
});

test("PDF pages declare cut and bleed boxes and embed the artwork once", async () => {
  // Smallest valid JPEG header pdf-lib accepts (1x1 pixel).
  const jpeg = Uint8Array.from(
    Buffer.from(
      "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAA//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AN//Z",
      "base64",
    ),
  );
  const format = findFormat("BIFOLD", "120x170")!;
  const asked: number[] = [];
  const build = (guests: number) =>
    buildCardPdf(
      format,
      { shared: jpeg, personal: jpeg },
      planFiles(
        "COMBINED",
        Array.from({ length: guests }, () => "x"),
        false,
      )[0]!.pages,
      (index) => {
        asked.push(index);
        return {
          layers: [],
          codes: [{ x: 10, y: 10, size: 30, qr: { size: 4, runs: [{ x: 1, y: 1, width: 2 }] } }],
        };
      },
    );
  const pdf = await PDFDocument.load(await build(3));
  assert.deepEqual(asked, [0, 1, 2]);
  assert.equal(pdf.getPageCount(), 6);
  const page = pdf.getPage(1);
  const mm = (points: number) => Math.round((points * 25.4) / 72);
  assert.deepEqual([mm(page.getWidth()), mm(page.getHeight())], [246, 176]);
  const trim = page.getTrimBox();
  assert.deepEqual([mm(trim.x), mm(trim.y), mm(trim.width), mm(trim.height)], [3, 3, 240, 170]);
  const images = pdf.context
    .enumerateIndirectObjects()
    .filter(([, object]) => /\/Subtype \/Image/.test(object.toString().slice(0, 400)));
  assert.equal(images.length, 2);
});

test("the printed calendar shows the wedding month in the reception's timezone", () => {
  const items = createCalendar(
    // Already 1 June in Vietnam.
    { startsAt: "2027-05-31T18:00:00Z", timezone: "Asia/Ho_Chi_Minh" },
    { x: 0, y: 0, width: 70 },
    { color: "#000000", font: "EB Garamond" },
  );
  assert.equal(items[0]?.text, "Tháng 6 / 2027");
  const columns = items.slice(2).map((item) => item.text?.split("\n"));
  assert.deepEqual(columns[0], ["T2", "", "7", "14", "21", "28"]);
  assert.deepEqual(columns[1], ["T3", "1", "8", "15", "22", "29"]);
  const ring = items[1];
  assert.equal(Math.floor(((ring?.x ?? 0) + (ring?.width ?? 0) / 2) / 10), 1);
});

test("a new block lands on empty paper instead of on top of the photo", () => {
  const format = defaultFormat;
  const photo = {
    type: "image" as const,
    x: 0,
    y: 0,
    width: format.width,
    height: format.height / 2,
  };
  const size = { width: 70, height: 50 };
  const spot = findFreeSpot(format, "shared", [photo], size);
  assert.ok(spot.y >= photo.height);
  assert.ok(spot.y + size.height <= format.height);
});

test("the paper cover keeps the online artwork and shows the wedding's own names", () => {
  assert.equal(fillNames("{1}\n&\n{2}", "Minh & Lan"), "Minh\n&\nLan");
  const sample: [string, string] = ["Gia Khánh", "Quỳnh Anh"];
  assert.equal(namesTemplate("Gia Khánh\n&\nQuỳnh Anh", [sample]), "{1}\n&\n{2}");
  assert.equal(namesTemplate("Gia Khánh      Quỳnh Anh", [sample]), "{1} & {2}");
  assert.equal(namesTemplate("GIA KHÁNH\nQUỲNH ANH", [sample]), "{1}\n{2}");
  assert.equal(namesTemplate("LOVE NEVER FAILS", [sample]), null);

  const node = (resolvedName: string, props: object) => ({
    type: { resolvedName },
    hidden: false,
    props,
  });
  const online = themeFromOnline({
    nodes: {
      ROOT: node("StudioFrame", {
        background: "#fff8ed",
        cover: { names: "Hoàng Long & Bảo Ngọc" },
      }),
      band: node("StudioText", { x: 0, y: 0, width: 480, height: 80, background: "#970e19" }),
      // The title of this design has other names than its cover.
      names: node("StudioText", { x: 40, y: 100, width: 400, text: "Hoàng Nam & Thảo Vy" }),
      photo: node("StudioImage", { x: 100, y: 180, width: 280, height: 380, src: "/media/a.jpg" }),
      heading: node("StudioText", { y: 590, text: "THÔNG TIN LỄ CƯỚI" }),
      parents: node("StudioText", { y: 620, text: "Ông Bà Nguyễn Văn Sơn" }),
    },
  });
  for (const format of cardFormats) {
    const card = createDefaultCard(format, online, facts, [gift], family);
    assert.deepEqual(blocking(card), [], `${format.cardType} ${format.size}`);
    const items = card.sides.shared.items;
    const words = items.map((item) => itemText(item, facts, { name: "", wording: "" })).join("|");
    assert.match(words, /Minh & Lan/);
    assert.doesNotMatch(words, /Hoàng|Thảo|Nguyễn Văn Sơn|THÔNG TIN/);
    const front = format.panels.shared.find((panel) => panel.role === "front");
    const band = items.find((item) => item.fill === "#970e19");
    // The band runs past the cut line but never onto the back cover.
    assert.ok(band && front && band.x >= (front.x === 0 ? -3 : front.x));
    const edge = front.x + front.width;
    assert.equal(band.x + band.width, edge === format.width ? edge + 3 : edge);
  }
});

test("lunar dates follow the Vietnamese calendar, leap months included", () => {
  const text = (startsAt: string) => fieldText("lunarDate", { ...facts, startsAt });
  assert.equal(text("2026-01-03T02:00:00Z"), "(Tức ngày 15 tháng 11 năm Ất Tỵ)");
  // Tết: 2025, 2026, 2027 and the year Vietnam and China differed.
  for (const [year, month, day, name] of [
    [2025, 1, 29, "Ất Tỵ"],
    [2026, 2, 17, "Bính Ngọ"],
    [2027, 2, 6, "Đinh Mùi"],
    [2007, 2, 17, "Đinh Hợi"],
  ] as const) {
    const lunar = toLunar(year, month, day);
    assert.deepEqual([lunar.day, lunar.month, lunar.leap, lunar.name], [1, 1, false, name]);
  }
  const leap = toLunar(2025, 7, 25);
  assert.deepEqual([leap.day, leap.month, leap.leap], [1, 6, true]);
});

test("families come first on the inside, and a template's invented parents never get printed", () => {
  const node = (text: string, x: number) => ({
    type: { resolvedName: "StudioText" },
    hidden: false,
    props: { text, x },
  });
  const sample = {
    a: node("NHÀ TRAI\nÔng Nguyễn Văn An\nBà Trần Thu Lan", 43),
    b: node("NHÀ GÁI\nÔng Lê Thanh Minh\nBà Phạm Ngọc Hoa", 250),
    c: node("Lễ thành hôn được cử hành tại tư gia\n09:00 · 27 / 12 / 2026", 50),
  };
  const samples = sampleLines([{ nodes: sample }]);
  const untouched = readFamily(sample, samples);
  assert.doesNotMatch(Object.values(untouched).join(), /Nguyễn Văn An|Lê Thanh Minh|2026/);
  const edited = readFamily(
    { ...sample, a: node("NHÀ TRAI\nÔng Phạm Văn Hùng\nBà Trần Thu Lan", 43) },
    samples,
  );
  assert.equal(edited.groom, "NHÀ TRAI\nÔng Phạm Văn Hùng\nBà [họ tên mẹ]");

  const format = findFormat("BIFOLD", "120x170")!;
  assert.ok(blocking(createDefaultCard(format, theme, facts)).includes("PLACEHOLDER_TEXT"));
  const inside = (invitationTitle: string) =>
    createDefaultCard(format, theme, { ...facts, invitationTitle }, [], family, "ANNOUNCEMENT")
      .sides.personal.items.map((item) =>
        itemText(item, { ...facts, invitationTitle }, { name: "Bác An", wording: "" }),
      )
      .join("|");
  assert.match(
    inside("Lễ Thành Hôn"),
    /NHÀ TRAI[^]*NHÀ GÁI[^]*Trân trọng báo tin[^]*LỄ THÀNH HÔN[^]*Minh\n&\nLan[^]*cử hành[^]*Bác An[^]*18 giờ 30[^]*18.06[^]*Năm 2027[^]*Tức ngày/i,
  );
  assert.match(inside("Tiệc nhà gái"), /NHÀ GÁI[^]*NHÀ TRAI[^]*LỄ VU QUY[^]*Lan\n&\nMinh/);
});

test("words never print over each other on the inside of a new card", () => {
  for (const format of cardFormats)
    for (const [invitationTitle, arrangement, side] of [
      ["Lễ Thành Hôn", "PARTY", "personal"],
      ["Tiệc nhà gái", "PARTY", "personal"],
      ["Tiệc nhà gái", "ANNOUNCEMENT", "personal"],
      ["Lễ Thành Hôn", "PARTY", "shared"],
    ] as const) {
      const card = createDefaultCard(
        format,
        theme,
        { ...facts, invitationTitle },
        [gift],
        family,
        arrangement,
      );
      assert.deepEqual(blocking(card), []);
      const words = card.sides[side].items.filter(isText);
      for (const [index, a] of words.entries())
        for (const b of words.slice(index + 1)) {
          const across = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
          const down = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
          const label = `${format.cardType} ${format.size} ${arrangement} ${side}: ${a.text ?? a.field ?? a.type} / ${b.text ?? b.field ?? b.type}`;
          assert.ok(across < 0.1 || down < 0.6, `${label} overlap ${down.toFixed(1)} mm`);
        }
    }
});

test("a new block avoids the codes even when the page is full", () => {
  const format = findFormat("BIFOLD", "120x170")!;
  const items = createDefaultCard(format, theme, facts, [gift], family).sides.personal.items;
  const size = { width: 100, height: 12 };
  const spot = findFreeSpot(format, "personal", items, size);
  for (const code of items.filter((item) => item.type === "checkInQr" || item.type === "giftQr"))
    assert.ok(
      spot.x + size.width <= code.x ||
        code.x + code.width <= spot.x ||
        spot.y + size.height <= code.y ||
        code.y + code.height <= spot.y,
    );
});

test("the party arrangement prints the couple large, the parents last and the guest on the cover", () => {
  const guest = { name: guestLabel("Bác", "Nguyễn Văn An"), wording: "Lời mời" };
  const named = { ...facts, coupleNames: "Trung Hiếu & Ánh Nguyệt" };
  for (const format of cardFormats) {
    const card = createDefaultCard(format, theme, named, [], family);
    const say = (side: "shared" | "personal") =>
      card.sides[side].items.map((item) => itemText(item, named, guest)).join("|");
    assert.match(say("shared"), /Trân trọng kính mời\|Bác Nguyễn Văn An/);
    assert.match(
      say("personal"),
      /Bác Nguyễn Văn An[^]*Trung Hiếu[^]*Ánh Nguyệt[^]*18\.06[^]*NĂM 2027[^]*NHÀ TRAI\n[^]*NHÀ GÁI\n/,
    );
    if (format.cardType !== "FLAT")
      assert.match(
        say("personal"),
        /H&N[^]*Lễ Thành Hôn[^]*9 GIỜ 00[^]*18\.06\.2027[^]*Tức ngày 14 tháng 5/i,
      );
  }
  // Names that cannot be split fall back to one line and the double happiness sign.
  const single = { ...facts, coupleNames: "Gia đình Minh Lan" };
  const card = createDefaultCard(findFormat("BIFOLD", "120x170")!, theme, single, [], family);
  const words = card.sides.personal.items.map((item) => itemText(item, single, guest)).join("|");
  assert.match(words, /囍[^]*Gia đình Minh Lan/);
});

test("the ceremony is read from the couple's own words only when it is complete", () => {
  assert.deepEqual(readCeremony("Lễ cử hành\n09:00 · 27 / 12 / 2026"), {
    time: "9 giờ 00",
    date: { day: 27, month: 12, year: 2026 },
  });
  assert.deepEqual(readCeremony("vào lúc 9h, 31/02/2027"), { time: "9 giờ 00", date: null });
  assert.deepEqual(readCeremony("tại tư gia"), { time: null, date: null });
});

test("a catalogue template takes the wedding's own details and keeps what was typed", () => {
  const blank = createDefaultCard(cardFormats[6] ?? defaultFormat, theme, facts, [gift]);
  const texts = (card: PrintCard) =>
    card.sides.personal.items.flatMap((item) => (item.type === "text" ? [item.text ?? ""] : []));

  const typed = applyTemplate(blank, facts, [gift], {
    ...family,
    ceremony: "vào lúc 09:00, 18/06/2027",
  });
  assert.ok(texts(typed).includes(family.groom));
  assert.ok(texts(typed).includes("Vào hồi 9 giờ 00"));
  assert.ok(texts(typed).includes("18.06.2027"));
  assert.equal(texts(typed).filter((text) => /\[/.test(text)).length, 0);
  assert.deepEqual(blocking(typed), []);

  // The next template starts from the same parents and ceremony without asking again.
  const kept = familyFromCard(typed, emptyFamily);
  assert.equal(kept.groom, family.groom);
  assert.equal(kept.bride, family.bride);
  assert.deepEqual(readCeremony(kept.ceremony), {
    time: "9 giờ 00",
    date: { day: 18, month: 6, year: 2027 },
  });
  // Blanks are not mistaken for something the couple typed.
  assert.deepEqual(familyFromCard(blank, family), family);
});

test("a catalogue template fits weddings without an account, with long names or held by the bride", () => {
  const blank = createDefaultCard(defaultFormat, theme, facts, [gift]);
  const alone = applyTemplate(blank, facts, [], family);
  const codes = alone.sides.personal.items.filter((item) => /Qr$/.test(item.type));
  assert.deepEqual(
    codes.map((item) => item.type),
    ["checkInQr"],
  );
  assert.equal((codes[0]?.x ?? 0) + (codes[0]?.width ?? 0) / 2, defaultFormat.width / 2);
  assert.ok(!blocking(alone).some((code) => code.startsWith("QR_")));

  const size = (card: PrintCard) =>
    Math.max(
      ...card.sides.personal.items.flatMap((item) =>
        item.field === "couple" ? [item.fontSize ?? 0] : [],
      ),
    );
  const long = { ...facts, coupleNames: "Nguyễn Hoàng Phương Thảo & Trần Lê Nguyễn Minh Khôi" };
  assert.ok(size(applyTemplate(blank, long, [gift], family)) < size(blank));

  const trifold = createDefaultCard(cardFormats[6] ?? defaultFormat, theme, facts, [gift]);
  const bride = applyTemplate(
    trifold,
    { ...facts, invitationTitle: "Tiệc nhà gái" },
    [gift],
    family,
  );
  const items = bride.sides.personal.items;
  assert.ok(items.some((item) => item.text === "Lễ Vu Quy"));
  assert.ok(items.some((item) => item.text === "TẠI TƯ GIA NHÀ GÁI"));
  const [first, second] = ["NHÀ GÁI", "NHÀ TRAI"].map((title) =>
    items.find((item) => item.text?.startsWith(title)),
  );
  assert.ok(first && second && first.x < second.x);
});

test("the calendar of a template moves to the wedding's own month", () => {
  const style = { color: "#2b568f", font: "EB Garamond" as const, fontSize: 8 };
  const blank = updateSide(createDefaultCard(defaultFormat, theme, facts), "shared", (side) => ({
    ...side,
    items: [...side.items, ...createCalendar(facts, { x: 5, y: 78, width: 30 }, style)],
  }));
  const titles = (card: PrintCard) =>
    card.sides.shared.items.flatMap((item) => (/^Tháng/.test(item.text ?? "") ? [item.text] : []));
  const later = applyTemplate(blank, { ...facts, startsAt: "2028-02-05T04:00:00Z" }, [], family);
  assert.deepEqual(titles(later), ["Tháng 2 / 2028"]);
  assert.equal(later.sides.shared.items.length, blank.sides.shared.items.length);
  // Without a date there is no month to show.
  assert.deepEqual(titles(applyTemplate(blank, { ...facts, startsAt: null }, [], family)), []);
});

test("built-in artwork offered in the studio is really there", () => {
  for (const src of paperArtwork) assert.ok(existsSync(`public${src}`), src);
});

test("the preview for visitors has no blanks left", () => {
  for (const format of cardFormats) {
    const blank = createDefaultCard(format, theme, sampleFacts, [sampleGift]);
    const card = applyTemplate(blank, sampleFacts, [sampleGift], sampleFamily);
    assert.doesNotMatch(JSON.stringify(card.sides), /\[(giờ|ngày|họ tên)/);
  }
});

test("visitors read the paper catalogue without signing in", async () => {
  const calls: { path: string; auth: unknown }[] = [];
  const api = {
    request: async (path: string, options: { auth?: unknown }) => {
      calls.push({ path, auth: options.auth });
      return [];
    },
  } as unknown as Parameters<typeof listPrintTemplates>[0];
  await listPrintTemplates(api, defaultFormat);
  assert.deepEqual(calls, [
    {
      path: `/print-templates?cardType=${defaultFormat.cardType}&size=${defaultFormat.size}`,
      auth: "none",
    },
  ]);
});
