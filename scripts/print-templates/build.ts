/**
 * Lays out the four paper templates that ship with the catalogue, in every card type and size.
 *
 *   npx tsx scripts/print-templates/build.ts <backend>/src/InviteMe.Infrastructure/Persistence/Migrations/PrintCardTemplateSeed.json
 *
 * Afterwards templates are edited in the administration pages; this only produces the first version.
 */
import { writeFileSync } from "node:fs";
import { createCalendar, createDefaultCard } from "../../src/shared/print-card/default-layout";
import type { PrintCard, PrintFacts, PrintItem } from "../../src/shared/print-card/document";
import {
  BLEED_MM,
  FLAP_MM,
  cardFormats,
  type CardFormat,
  type Panel,
} from "../../src/shared/print-card/geometry";
import { validateCard } from "../../src/shared/print-card/validate";

const DARK = "#2b2b2b";
const facts: PrintFacts = {
  coupleNames: "Trung Hiếu & Ánh Nguyệt",
  invitationTitle: "Lễ Thành Hôn",
  startsAt: "2027-11-28T10:00:00Z",
  timezone: "Asia/Ho_Chi_Minh",
  venueName: "Trung tâm tiệc cưới Hoa Sen",
  venueAddress: "120 Nguyễn Văn Linh, Đà Nẵng",
};
const art = (name: string) => `/images/template-studio/collection/print-${name}`;

let count = 0;
type New = Omit<PrintItem, "id" | "rotation"> & { rotation?: number };
const item = (value: New): PrintItem => ({ rotation: 0, ...value, id: `t${++count}` });
const image = (name: string, x: number, y: number, width: number, height = width, more = {}) =>
  item({ type: "image", src: art(name), fit: "contain", x, y, width, height, ...more });
const rect = (x: number, y: number, width: number, height: number, more: Partial<PrintItem>) =>
  item({ type: "shape", shape: "rect", x, y, width, height, strokeWidth: 0, ...more });
type Words = Partial<PrintItem> & { size: number; color: string };
const words = (
  x: number,
  y: number,
  width: number,
  height: number,
  { size, ...value }: Words,
): PrintItem =>
  item({
    type: "text",
    font: "EB Garamond",
    align: "center",
    lineHeight: 1.2,
    x,
    y,
    width,
    height,
    fontSize: size,
    ...value,
  });
const script = { font: "Great Vibes" as const, lineHeight: 1.1 };

/** A coloured page, carried past the outer cut lines. */
function paint(format: CardFormat, panel: Panel, fill: string) {
  const left = panel.x === 0 ? -BLEED_MM : panel.x;
  const end = panel.x + panel.width;
  const right = end >= format.width ? end + BLEED_MM : end;
  return rect(left, -BLEED_MM, right - left, format.height + 2 * BLEED_MM, { fill });
}

type Kit = { format: CardFormat; H: number };
type Design = {
  name: string;
  slug: string;
  paper: string;
  accent: string;
  wreath: string;
  front: (kit: Kit, panel: Panel) => PrintItem[];
  back: (kit: Kit, panel: Panel) => PrintItem[];
  flapOutside: (kit: Kit, panel: Panel) => PrintItem[];
  flapInside: (kit: Kit, panel: Panel) => PrintItem[];
  /** Behind the words. The ceremony page comes first; a flat card only has the party page. */
  page: (kit: Kit, panel: Panel, party: boolean) => PrintItem[];
};

/** "Trân trọng kính mời" and the guest's name over a thin rule, at the foot of the cover. */
const guest = ({ H }: Kit, panel: Panel, color: string): PrintItem[] => {
  const width = 72;
  const x = panel.x + (panel.width - width) / 2;
  return [
    words(x, H - 27, width, 6, { size: 10.5, color, text: "Trân trọng kính mời", uppercase: true }),
    words(x, H - 21, width, 9, { size: 15, color, type: "guestName", bold: true }),
    item({
      type: "shape",
      shape: "line",
      x: x + 4,
      y: H - 12,
      width: width - 8,
      height: 1,
      stroke: color,
      strokeWidth: 0.2,
    }),
  ];
};
const seen = ({ format }: Kit, panel: Panel) =>
  format.cardType === "TRIFOLD" ? panel.width - FLAP_MM : panel.width;
/** A flat card has the most words on one page, so its frame sits closer to the edge. */
const insetOf = ({ format }: Kit, inset: number) =>
  format.cardType === "FLAT" ? inset - 1 : inset;
const frame = (kit: Kit, panel: Panel, wanted: number, more: Partial<PrintItem>) => {
  const inset = insetOf(kit, wanted);
  return rect(panel.x + inset, inset, panel.width - 2 * inset, kit.H - 2 * inset, more);
};
/** Both corners a printed frame is usually dressed with: top left and bottom right. */
const corners = (kit: Kit, panel: Panel, inset: number, size = 15) => [
  image("corner-red.svg", panel.x + inset, inset, size),
  image("corner-red.svg", panel.x + panel.width - inset - size, kit.H - inset - size, size, size, {
    rotation: 180,
  }),
];

const RED = "#c62a30";
const PINK = "#f5c3d2";
const SKY = "#d8e5f1";
const NAVY = "#2b568f";
const CRIMSON = "#b0213f";
const GOLD = "#8a671f";

const designs: Design[] = [
  {
    name: "Long phụng đỏ",
    slug: "long-phung-do",
    paper: "#ffffff",
    accent: RED,
    wreath: "wreath-red.webp",
    front: (kit, panel) => {
      const { x, width: W } = panel;
      const { H } = kit;
      const dragon = Math.min(W * 0.52, H * 0.36);
      const phoenix = Math.min(W * 0.46, H * 0.36);
      return [
        paint(kit.format, panel, RED),
        image("dragon.webp", x + W - dragon - 3, 4, dragon),
        image("phoenix.webp", x + 3, H - phoenix - 9, phoenix),
        words(x + 7, H * 0.17, W * 0.42, 9, {
          size: 17,
          color: "#ffffff",
          text: "Wedding Invitation",
          ...script,
        }),
        words(x + 7, H * 0.17 + 9, W * 0.42, 11, {
          size: 24,
          color: "#ffffff",
          text: "Thiệp Mời",
          ...script,
        }),
        image("hy-white.svg", x + W / 2 - 13, H * 0.42, 26),
        words(x + W - 64, H - 39, 57, 8, {
          size: 16,
          color: "#ffffff",
          text: "Trân trọng kính mời",
          ...script,
        }),
        rect(x + W - 64, H - 30, 57, 12, { fill: "#ffffff", radius: 2 }),
        words(x + W - 62, H - 29, 53, 10, { size: 14, color: RED, type: "guestName", bold: true }),
      ];
    },
    back: (kit, panel) => {
      const width = seen(kit, panel);
      return [
        paint(kit.format, panel, RED),
        words(panel.x + 8, kit.H / 2 - 8, width - 16, 14, {
          size: 26,
          color: "#ffffff",
          text: "Trân trọng cảm ơn!",
          ...script,
        }),
        image("hy-white.svg", panel.x + width / 2 - 6, kit.H - 26, 12),
      ];
    },
    flapOutside: (kit, panel) => [
      paint(kit.format, panel, RED),
      words(panel.x + 6, kit.H / 2 - 12, panel.width - 12, 24, {
        size: 24,
        color: "#ffffff",
        text: "Thank\nYou!",
        ...script,
      }),
    ],
    flapInside: (kit, panel) => [
      paint(kit.format, panel, RED),
      image("hy-white.svg", panel.x + panel.width / 2 - 12, kit.H / 2 - 12, 24),
    ],
    page: (kit, panel, party) =>
      party
        ? [
            paint(kit.format, panel, "#ffffff"),
            frame(kit, panel, 4, { fill: "transparent", stroke: RED, strokeWidth: 0.35 }),
            ...corners(kit, panel, insetOf(kit, 4)),
          ]
        : [
            paint(kit.format, panel, RED),
            frame(kit, panel, 4, { fill: "#ffffff" }),
            frame(kit, panel, 5, { fill: "transparent", stroke: RED, strokeWidth: 0.35 }),
          ],
  },
  {
    name: "Hoa đào hồng",
    slug: "hoa-dao-hong",
    paper: "#ffffff",
    accent: CRIMSON,
    wreath: "wreath-cherry.webp",
    front: (kit, panel) => {
      const { x, width: W } = panel;
      const { H } = kit;
      // Short of the edge, so cutting never clips the ends of the twig.
      const size = Math.min(W * 0.94, H * 0.7);
      const middle = H * 0.42;
      return [
        image("cherry-branch.webp", x + (W - size) / 2, middle - size / 2, size, size, {
          flipX: true,
        }),
        image("label-pink.svg", x + W / 2 - 36, middle - 21, 72, 42),
        words(x + W / 2 - 33, middle - 13, 66, 13, {
          size: 27,
          color: CRIMSON,
          text: "Thiệp mời",
          uppercase: true,
        }),
        words(x + W / 2 - 30, middle + 2, 60, 9, {
          size: 17,
          color: DARK,
          text: "Wedding Invitation",
          ...script,
        }),
        ...guest(kit, panel, DARK),
      ];
    },
    back: (kit, panel) => {
      const width = seen(kit, panel);
      return [
        image("cherry-spray.webp", panel.x + width / 2 - 24, kit.H - 74, 48, 36),
        words(panel.x + 8, kit.H - 36, width - 16, 13, {
          size: 25,
          color: CRIMSON,
          text: "Trân trọng cảm ơn!",
          ...script,
        }),
      ];
    },
    flapOutside: (kit, panel) => [
      paint(kit.format, panel, PINK),
      image("cherry-spray.webp", panel.x + 4, kit.H - 42, 32, 28),
    ],
    flapInside: (kit, panel) => [
      paint(kit.format, panel, PINK),
      image("cherry-spray.webp", panel.x + 4, 12, 32, 28),
      words(panel.x + 6, kit.H / 2 - 15, panel.width - 12, 30, {
        size: 20,
        color: CRIMSON,
        text: "Save\nthe\nDate",
        uppercase: true,
      }),
      image("cherry-spray.webp", panel.x + 4, kit.H - 42, 32, 28, { flipX: true }),
    ],
    page: (kit, panel, party) =>
      party
        ? [
            paint(kit.format, panel, PINK),
            frame(kit, panel, 5, { fill: "#ffffff", radius: 6 }),
            image("cherry-spray.webp", panel.x + 1, 0, 30, 24),
          ]
        : [paint(kit.format, panel, "#ffffff")],
  },
  {
    name: "Cẩm tú cầu xanh",
    slug: "cam-tu-cau-xanh",
    paper: "#ffffff",
    accent: NAVY,
    wreath: "wreath-blue.webp",
    front: (kit, panel) => {
      const { x, width: W } = panel;
      const { H } = kit;
      const couple = Math.min(W * 0.82, H * 0.54);
      const flowers = Math.min(W * 0.74, H * 0.5);
      const bottom = H - 30;
      return [
        paint(kit.format, panel, SKY),
        image("cloud.svg", x, -BLEED_MM, W, H + 2 * BLEED_MM, {
          fit: "cover",
          ...bleeding(kit.format, panel),
        }),
        image("hydrangea.webp", x === 0 ? -1 : x, -1, flowers),
        words(x + W * 0.55, H * 0.06, W * 0.4, 12, {
          size: 25,
          color: NAVY,
          text: "Thiệp mời",
          ...script,
        }),
        words(x + W * 0.55, H * 0.06 + 11, W * 0.4, 6, {
          size: 11,
          color: NAVY,
          text: "Wedding Invitation",
          italic: true,
        }),
        image("hy-sky.svg", x + W / 2 - 13, bottom - couple * 0.98, 30),
        image("couple.webp", x + (W - couple) / 2, bottom - couple, couple),
        ...guest(kit, panel, DARK),
      ];
    },
    back: (kit, panel) => {
      const width = seen(kit, panel);
      return [
        paint(kit.format, panel, SKY),
        image("hydrangea.webp", panel.x === 0 ? -1 : panel.x, kit.H - 61, 62, 62, {
          rotation: 270,
        }),
        words(panel.x + 8, kit.H * 0.4, width - 16, 14, {
          size: 26,
          color: NAVY,
          text: "Trân trọng cảm ơn!",
          ...script,
        }),
      ];
    },
    flapOutside: (kit, panel) => [
      paint(kit.format, panel, SKY),
      image("hy-white.svg", panel.x + panel.width / 2 - 11, kit.H / 2 - 11, 22),
    ],
    flapInside: (kit, panel) => [
      paint(kit.format, panel, "#ffffff"),
      image("hydrangea.webp", panel.x + 2, 0, 38, 38, { flipX: true }),
      words(panel.x + 5, 46, panel.width - 10, 20, {
        type: "field",
        field: "couple",
        text: "{1}\n&\n{2}",
        size: 14,
        color: NAVY,
        ...script,
      }),
      ...createCalendar(
        facts,
        { x: panel.x + 5, y: 78, width: panel.width - 10 },
        { color: NAVY, font: "EB Garamond", fontSize: 8 },
      ),
    ],
    page: (kit, panel, party) => [
      paint(kit.format, panel, SKY),
      frame(kit, panel, 4.5, { fill: "#ffffff" }),
      ...(party
        ? []
        : [image("hydrangea.webp", panel.x + panel.width - 40, 0, 40, 40, { flipX: true })]),
    ],
  },
  {
    name: "Hoa vàng nét mảnh",
    slug: "hoa-vang-net-manh",
    paper: "#ffffff",
    accent: GOLD,
    wreath: "wreath-gold.webp",
    front: (kit, panel) => {
      const { x, width: W } = panel;
      const { H } = kit;
      const flowers = Math.min(W * 0.95, H * 0.62);
      const names = { size: 23, color: GOLD, type: "field", field: "couple" } as const;
      const from = H * 0.49;
      return [
        image("gold-flowers.webp", x + W - flowers + 1, -2, flowers),
        words(x + 12, from, 60, 7, {
          size: 13,
          color: DARK,
          text: "Thiệp mời",
          uppercase: true,
          bold: true,
          align: "left",
        }),
        words(x + 12, from + 7, W - 24, 11, {
          ...names,
          text: "{1}",
          uppercase: true,
          align: "left",
        }),
        words(x + 12, from + 18, W * 0.72, 11, {
          ...names,
          text: "& {2}",
          uppercase: true,
          align: "right",
        }),
        words(x + 12, from + 30, W * 0.72, 7, {
          size: 12,
          color: DARK,
          type: "field",
          field: "date",
          bold: true,
          align: "right",
        }),
        ...guest(kit, panel, DARK),
      ];
    },
    back: (kit, panel) => {
      const tulip = Math.min(58, kit.H - 106);
      const width = seen(kit, panel);
      return [
        words(panel.x + 8, kit.H * 0.42, width - 16, 13, {
          size: 26,
          color: GOLD,
          text: "Trân trọng cảm ơn!",
          ...script,
        }),
        words(panel.x + width / 2 - 34, kit.H * 0.42 + 14, 68, 18, {
          size: 10,
          color: DARK,
          text: "Sự có mặt của Quý khách làm cho ngày vui của gia đình chúng tôi thêm trọn vẹn.",
          italic: true,
          lineHeight: 1.35,
        }),
        ...(kit.format.cardType === "TRIFOLD"
          ? []
          : [image("gold-tulip.webp", panel.x + 6, kit.H - tulip - 4, 34, tulip)]),
      ];
    },
    flapOutside: (kit, panel) => [
      image("gold-tulip.webp", panel.x + 4, kit.H - 66, panel.width - 8, 60),
    ],
    flapInside: (kit, panel) => [
      image("gold-tulip.webp", panel.x + 3, kit.H - 80, panel.width - 6, 74, { flipX: true }),
    ],
    page: (kit, panel, party) =>
      party
        ? [frame(kit, panel, 4.5, { fill: "transparent", stroke: "#eadfc4", strokeWidth: 2 })]
        : [image("gold-flowers.webp", panel.x + panel.width - 56, -1, 57, 57, { opacity: 0.85 })],
  },
];

function bleeding(format: CardFormat, panel: Panel) {
  const box = paint(format, panel, "#ffffff");
  return { x: box.x, y: box.y, width: box.width, height: box.height };
}

/** Words of the inside pages come from the same layout couples get by default, then take the colours of the design. */
function inside(design: Design, kit: Kit): PrintItem[] {
  const { format } = kit;
  const base = createDefaultCard(
    format,
    { background: "#ffffff", text: DARK, font: "EB Garamond" },
    facts,
    [{ role: "GROOM", qrSvg: "<svg/>" }],
  ).sides.personal.items;
  const flap = format.panels.personal.find((panel) => panel.role === "flap");
  const pages = format.panels.personal.filter((panel) => panel.role !== "flap");
  const accents = new Set(["couple", "initials", "weekday", "dayMonth", "year"]);
  const text = base
    .filter((value) => !flap || value.x < flap.x)
    .flatMap((value): PrintItem[] => {
      if (value.shape === "ellipse") {
        // The double ring round the initials becomes the wreath of the design.
        if (value.strokeWidth !== 0.35) return [];
        const size = 27;
        const shift = (size - value.width) / 2;
        return [image(design.wreath, value.x - shift, value.y - shift, size)];
      }
      const accent =
        (value.field && accents.has(value.field)) ||
        value.type === "guestName" ||
        /^\[ngày/.test(value.text ?? "");
      return [
        item({
          ...value,
          ...(accent ? { color: design.accent } : {}),
          ...(value.type === "shape"
            ? {
                ...(value.stroke ? { stroke: design.accent } : {}),
                ...(value.fill && value.fill !== "transparent" ? { fill: design.accent } : {}),
              }
            : {}),
        }),
      ];
    });
  return [
    ...pages.flatMap((panel, index) => design.page(kit, panel, pages.length === 1 || index === 1)),
    ...(flap ? design.flapInside(kit, flap) : []),
    ...text,
  ];
}

const seed = designs.map((design) => ({
  name: design.name,
  slug: design.slug,
  layouts: cardFormats.map((format): PrintCard => {
    const kit = { format, H: format.height };
    const background = { color: design.paper };
    const card: PrintCard = {
      version: 1,
      cardType: format.cardType,
      size: format.size,
      sides: {
        shared: {
          background,
          items: format.panels.shared.flatMap((panel) =>
            panel.role === "front"
              ? design.front(kit, panel)
              : panel.role === "back"
                ? design.back(kit, panel)
                : design.flapOutside(kit, panel),
          ),
        },
        personal: { background, items: inside(design, kit) },
      },
    };
    for (const issue of validateCard(card))
      if (issue.code !== "PLACEHOLDER_TEXT")
        console.log(design.slug, format.cardType, format.size, issue.code, issue.side);
    return card;
  }),
}));

const target = process.argv[2];
if (!target) throw new Error("Pass the path of PrintCardTemplateSeed.json.");
const round = (_: string, value: unknown) =>
  typeof value === "number" ? Math.round(value * 100) / 100 : value;
const json = JSON.stringify(seed, round);
writeFileSync(target, `${json}\n`);
console.log(`${seed.length} templates, ${Math.round(json.length / 1024)} KB`);
