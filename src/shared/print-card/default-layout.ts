import { isQr } from "./document";
import type {
  PrintCard,
  PrintFacts,
  PrintField,
  PrintGift,
  PrintItem,
  PrintSide,
} from "./document";
import { captionHeight, fieldText } from "./document";
import { toLunar } from "./lunar";
import { emptyFamily, readCeremony, hasPlaceholder, type FamilyTexts } from "./family";
import {
  coverItems,
  detailBox,
  fillNames,
  readCover,
  type OnlineCover,
  type OnlineNode,
  splitNames,
  type OnlinePanel,
} from "./online-cover";
import {
  BLEED_MM,
  DEFAULT_QR_MM,
  FLAP_MM,
  MM_PER_PT,
  SAFE_MM,
  type CardFormat,
  type Panel,
} from "./geometry";

export type CardTheme = {
  background: string;
  paper?: string;
  text: string;
  photo?: string;
  ornament?: string;
  font: NonNullable<PrintItem["font"]>;
  cover?: OnlineCover;
  /** Box behind the details, taken from the online invitation. */
  panel?: OnlinePanel;
  /** An imported design is one finished picture. */
  page?: string;
};

type OnlineDocument = {
  kind?: string | undefined;
  pages?: { imageUrl: string }[] | undefined;
  nodes: Record<
    string,
    | (OnlineNode & {
        nodes?: string[] | undefined;
        props: { cover?: { names: string } | undefined };
      })
    | undefined
  >;
};

const luminance = (hex: string) => {
  const channel = (at: number) => {
    const value = parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
};
export function contrast(a: string, b: string) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

const mostUsed = <T>(values: T[]) => {
  const counts = new Map<T, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
};

/** Takes colours, main photo and flower from the online invitation so both cards look like one set. */
export function themeFromOnline(document: OnlineDocument | null | undefined): CardTheme {
  const theme: CardTheme = { background: "#fffaf5", text: "#5c3a3a", font: "EB Garamond" };
  if (!document) return theme;
  if (document.kind === "IMPORTED") {
    const photo = document.pages?.[0]?.imageUrl;
    return photo ? { ...theme, background: "#ffffff", page: photo } : theme;
  }
  const root = document.nodes.ROOT?.props;
  if (root?.background && /^#[0-9a-f]{6}$/i.test(root.background))
    theme.background = root.background;
  if (root?.src) theme.paper = root.src;
  // The order of the children is the order they are painted in.
  const order = document.nodes.ROOT?.nodes ?? Object.keys(document.nodes);
  const nodes = order.flatMap((id) => {
    const node = document.nodes[id];
    return id !== "ROOT" && node && !node.hidden ? [node] : [];
  });
  const cover = readCover(nodes, root?.cover?.names);
  if (cover) theme.cover = cover;
  const texts = nodes.filter((node) => node.type.resolvedName === "StudioText");
  const colours = texts
    .map((node) => node.props.color)
    .filter((value): value is string => !!value && contrast(value, theme.background) >= 4.5);
  theme.text =
    mostUsed(colours) ?? (contrast(theme.text, theme.background) >= 4.5 ? theme.text : "#ffffff");
  if (mostUsed(texts.map((node) => node.props.fontFamily)) === "Arial")
    theme.font = "Be Vietnam Pro";
  const images = nodes
    .filter((node) => node.type.resolvedName === "StudioImage")
    .map((node) => node.props.src)
    .filter((src): src is string => Boolean(src));
  const builtin = (src: string) => src.startsWith("/images/");
  const photo =
    images.find((src) => !builtin(src)) ??
    [...images, ...nodes.flatMap((node) => node.props.images ?? [])].find(
      (src) => /photo|portrait/.test(src) && !/bride|groom/.test(src),
    ) ??
    images.find((src) => /photo|portrait/.test(src));
  if (photo) theme.photo = photo;
  // dragon-pair has a solid background, so it would print as a grey box.
  const ornament = mostUsed(
    images.filter(
      (src) =>
        builtin(src) &&
        src !== photo &&
        !/photo|portrait|paper|envelope|polaroid|dragon-pair|wave|gate|silk|water|arch|cake|frame|house/.test(
          src,
        ),
    ),
  );
  if (ornament) theme.ornament = ornament;
  const box = detailBox(nodes);
  const fill = box?.props.background;
  if (box && fill) {
    const from = box.props.y ?? 0;
    const inside = texts.filter((node) => {
      const y = node.props.y ?? 0;
      return node.props.text && y > from && y < from + (box.props.height ?? 0);
    });
    const ink = mostUsed(inside.flatMap((node) => (node.props.color ? [node.props.color] : [])));
    theme.panel = {
      fill,
      text:
        ink && contrast(ink, fill) >= 4.5
          ? ink
          : contrast(theme.text, fill) >= 4.5
            ? theme.text
            : "#ffffff",
      radius: Math.min(6, (box.props.borderRadius ?? 0) / 4),
    };
    if (contrast(theme.panel.text, fill) < 4.5) delete theme.panel;
  }
  return theme;
}

export const createItemId = () =>
  `i${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/**
 * Two ways Vietnamese print shops arrange the inside. PARTY: the ceremony on one page, the party invitation with the
 * names large on the other, parents last. ANNOUNCEMENT: parents and the news first, then the invitation.
 */
export const arrangements = ["PARTY", "ANNOUNCEMENT"] as const;
export type Arrangement = (typeof arrangements)[number];
/** Room at the foot of the cover for "Trân trọng kính mời" and the guest. */
const COVER_GUEST_MM = 21;

/** A first layout that already passes every blocking check, so couples start from a printable card. */
export function createDefaultCard(
  format: CardFormat,
  theme: CardTheme,
  facts: PrintFacts,
  gifts: PrintGift[] = [],
  family: FamilyTexts = emptyFamily,
  arrangement: Arrangement = "PARTY",
): PrintCard {
  const H = format.height;
  const item = (value: Omit<PrintItem, "id" | "rotation"> & { rotation?: number }): PrintItem => ({
    rotation: 0,
    ...value,
    id: createItemId(),
  });
  // Inside, words sit on the box taken from the online design and use its ink.
  let ink = theme.text;
  const text = (
    panel: Panel,
    top: number,
    height: number,
    fontSize: number,
    value: Partial<PrintItem> & Pick<PrintItem, "type">,
  ) =>
    item({
      x: panel.x + SAFE_MM + 3,
      y: top,
      width: panel.width - 2 * (SAFE_MM + 3),
      height,
      fontSize,
      font: theme.font,
      color: ink,
      align: "center",
      lineHeight: 1.3,
      ...value,
    });
  const flower = (panel: Panel, y: number, side: "left" | "right", height = 36) =>
    theme.ornament
      ? [
          item({
            type: "image",
            src: theme.ornament,
            fit: "contain",
            opacity: 0.8,
            x: side === "right" ? panel.x + panel.width - (height * 26) / 36 - 1 : panel.x + 1,
            y,
            width: (height * 26) / 36,
            height,
            ...(side === "left" ? { flipX: true } : {}),
          }),
        ]
      : [];
  /** Box, frame and flowers behind the words of one inner page. */
  const page = (panel: Panel, index: number): PrintItem[] => [
    ...(theme.panel && panel.role !== "flap"
      ? [
          item({
            type: "shape",
            shape: "rect",
            x: panel.x + 4,
            y: 4,
            width: panel.width - 8,
            height: H - 8,
            fill: theme.panel.fill,
            stroke: theme.panel.text,
            strokeWidth: 0.25,
            radius: theme.panel.radius,
          }),
        ]
      : []),
    ...pageFlower(panel, index),
  ];
  // With room to spare the second flower goes to the opposite corner, under the closing words.
  const lowFlower = arrangement === "PARTY" && theme.ornament !== undefined && H >= 165;
  /** One flower a page, in corners the words leave free. */
  const pageFlower = (panel: Panel, index: number) => {
    if (panel.role === "flap") return [];
    if (arrangement === "ANNOUNCEMENT")
      return index === 0 ? flower(panel, H - 37, "left") : flower(panel, 1, "right");
    // A single page starts with the guest right away, so its flower is smaller.
    if (format.cardType === "FLAT") return flower(panel, 1, "left", 25);
    return index === 0 ? flower(panel, 1, "left") : flower(panel, lowFlower ? H - 37 : 1, "right");
  };
  const line = (panel: Panel, y: number) =>
    item({
      type: "shape",
      shape: "line",
      x: panel.x + panel.width / 2 - 14,
      y,
      width: 28,
      height: 1,
      stroke: ink,
      strokeWidth: 0.3,
    });
  const has = (field: "date" | "initials" | "lunarDate" | "venueAddress") =>
    fieldText(field, facts) !== "";

  /** The guest's name on the cover, with the form of address, like the line shops leave for handwriting. */
  const coverGuest = (panel: Panel, plate: boolean): PrintItem[] => {
    const top = H - SAFE_MM - COVER_GUEST_MM + 1;
    const width = Math.min(84, panel.width - 2 * (SAFE_MM + 3));
    const x = panel.x + (panel.width - width) / 2;
    return [
      ...(plate
        ? [
            item({
              type: "shape",
              shape: "rect",
              x,
              y: top - 1,
              width,
              height: COVER_GUEST_MM - 2,
              fill: theme.background,
              strokeWidth: 0,
              opacity: 0.92,
              radius: 3,
            }),
          ]
        : []),
      text(panel, top, 6, 10.5, {
        type: "text",
        text: "Trân trọng kính mời",
        italic: true,
        x: x + 3,
        width: width - 6,
      }),
      text(panel, top + 6, 9.5, 16, { type: "guestName", bold: true, x: x + 3, width: width - 6 }),
      line(panel, top + 15.5),
    ];
  };
  const front = (panel: Panel): PrintItem[] => {
    if (theme.page)
      return [
        item({
          type: "image",
          src: theme.page,
          fit: "contain",
          ...panelWithBleed(format, panel),
        }),
        ...coverGuest(panel, true),
      ];
    if (theme.cover) return onlineFront(panel, theme.cover);
    const photoHeight = Math.min(H * 0.52, H - SAFE_MM - COVER_GUEST_MM - 58);
    // Without a photo the names take the middle of the cover.
    const top = theme.photo ? 14 + photoHeight : H / 2 - 21;
    return [
      ...flower(panel, 2, "right"),
      ...(theme.photo
        ? [
            item({
              type: "image",
              src: theme.photo,
              fit: "cover",
              shape: "arch",
              x: panel.x + panel.width * 0.2,
              y: 14,
              width: panel.width * 0.6,
              height: photoHeight - 4,
            }),
          ]
        : []),
      text(panel, top, 9, 12, {
        type: "field",
        field: "invitationTitle",
        uppercase: true,
      }),
      text(panel, top + 10, 22, 24, { type: "field", field: "couple", italic: true }),
      ...(has("date") ? [text(panel, top + 34, 8, 12, { type: "field", field: "date" })] : []),
      ...coverGuest(panel, false),
    ];
  };
  const onlineFront = (panel: Panel, cover: OnlineCover): PrintItem[] => {
    const art = coverItems(cover, format, panel, facts, 14 + COVER_GUEST_MM);
    const photo = theme.photo;
    const limit = H - SAFE_MM - COVER_GUEST_MM;
    let next = art.bottom + 3;
    const extra: PrintItem[] = [];
    if (!art.fields.has("couple")) {
      const covered = limit - next < 20;
      if (!covered) {
        extra.push(text(panel, next, 14, 22, { type: "field", field: "couple", italic: true }));
        next += 16;
      }
    }
    // A short opening leaves room for the couple's photo.
    if (photo && limit - next > 70 && !cover.nodes.some((node) => node.props.src === photo)) {
      const height = limit - next - 26;
      const width = Math.min(panel.width * 0.62, height * 0.8);
      extra.push(
        item({
          type: "image",
          src: photo,
          fit: "cover",
          shape: "arch",
          x: panel.x + (panel.width - width) / 2,
          y: next,
          width,
          height,
        }),
      );
      next += height + 3;
    }
    const lines = [
      ...(!art.fields.has("invitationTitle") && facts.invitationTitle && limit - next >= 19
        ? [{ height: 8, size: 12, field: "invitationTitle" as const }]
        : []),
      ...(has("date") && !art.fields.has("date")
        ? [{ height: 8, size: 12, field: "date" as const }]
        : []),
    ];
    const total = lines.reduce((sum, value) => sum + value.height, 0);
    // Flower paintings are too busy to read small words on.
    const busy = theme.paper !== undefined && !theme.paper.split("?")[0]?.endsWith(".svg");
    let y = Math.max(art.bottom, Math.min(limit - total, next + (limit - next - total) / 2));
    if (busy && lines.length)
      extra.push(
        item({
          type: "shape",
          shape: "rect",
          x: panel.x + panel.width / 2 - 32,
          y: y - 1,
          width: 64,
          height: total + 2,
          fill: theme.background,
          strokeWidth: 0,
          opacity: 0.9,
          radius: 4,
        }),
      );
    for (const value of lines) {
      extra.push(
        text(panel, y, value.height, value.size, {
          type: "field",
          field: value.field,
          ...(value.field === "invitationTitle" ? { uppercase: true } : {}),
        }),
      );
      y += value.height;
    }
    return [
      // The pattern is faint on the whole sheet but at full strength on the cover, as it is online.
      ...(theme.paper
        ? [
            item({
              type: "image",
              src: theme.paper,
              fit: "cover",
              ...panelWithBleed(format, panel),
            }),
          ]
        : []),
      ...art.items.map((value) => item(value)),
      ...extra,
      ...coverGuest(panel, busy),
    ];
  };
  /** Shops keep the back almost empty: a thank you and one small flower. */
  const thanks = (panel: Panel): PrintItem[] => {
    // The flap covers the outer edge of the closed card, so the words stay centred on what is visible.
    const seen = format.cardType === "TRIFOLD" ? { ...panel, width: panel.width - FLAP_MM } : panel;
    return [
      text(seen, H / 2 - 14, 14, 24, {
        type: "text",
        text: "Trân trọng cảm ơn!",
        font: "Great Vibes",
      }),
      line(seen, H / 2 + 3),
      ...(theme.ornament
        ? [
            item({
              type: "image",
              src: theme.ornament,
              fit: "contain",
              opacity: 0.8,
              x: seen.x + seen.width / 2 - 10,
              y: H - 40,
              width: 20,
              height: 28,
            }),
          ]
        : []),
    ];
  };
  const printable = gifts.filter((gift) => gift.qrSvg || gift.imageUrl).slice(0, 1);
  const codesTop =
    H - SAFE_MM - 2 - DEFAULT_QR_MM - captionHeight(printable.length ? "giftQr" : "checkInQr");
  const codes = (panel: Panel): PrintItem[] => {
    const gap = 10;
    const count = 1 + printable.length;
    const left = panel.x + (panel.width - count * DEFAULT_QR_MM - (count - 1) * gap) / 2;
    const qr = (type: "checkInQr" | "giftQr", index: number, role?: PrintGift["role"]) =>
      item({
        type,
        x: left + index * (DEFAULT_QR_MM + gap),
        y: codesTop,
        width: DEFAULT_QR_MM,
        height: DEFAULT_QR_MM + captionHeight(type),
        ...(role ? { role } : {}),
      });
    return [
      qr("checkInQr", 0),
      ...printable.map((gift, index) => qr("giftQr", index + 1, gift.role)),
    ];
  };
  // The hosting family stands on the left and its child is named first; a bride's party is a "vu quy".
  const byBride = /nhà gái|vu quy/i.test(facts.invitationTitle ?? "");
  const hosts = byBride ? [family.bride, family.groom] : [family.groom, family.bride];
  const ceremonyName = byBride ? "LỄ VU QUY" : "LỄ THÀNH HÔN";
  const names = splitNames(facts.coupleNames) !== null;
  const lineCount = (value: string) => value.split("\n").length;
  type Block = { height: number; draw: (y: number) => PrintItem[] };
  /** Keeps the words together in the middle of the page instead of spreading them over it. */
  const stack = (from: number, to: number, blocks: Block[], widest = 6): PrintItem[] => {
    const total = blocks.reduce((sum, block) => sum + block.height, 0);
    const gap = Math.min(widest, Math.max(0, (to - from - total) / Math.max(1, blocks.length - 1)));
    let y = from + Math.max(0, (to - from - total - gap * (blocks.length - 1)) / 2);
    return blocks.flatMap((block) => {
      const items = block.draw(y);
      y += block.height + gap;
      return items;
    });
  };
  const words = (
    panel: Panel,
    height: number,
    size: number,
    value: Partial<PrintItem> & Pick<PrintItem, "type">,
  ): Block => ({ height, draw: (y) => [text(panel, y, height, size, value)] });
  const say = (panel: Panel, height: number, size: number, value: string, more = {}) =>
    words(panel, height, size, { type: "text", text: value, ...more });
  const middle = (panel: Panel) => panel.x + panel.width / 2;
  const bar = (x: number, y: number, height: number) =>
    item({ type: "shape", shape: "rect", x, y, width: 0.25, height, fill: ink, strokeWidth: 0 });
  /** A thin line with a small diamond, the usual divider on printed cards. */
  const divider = (panel: Panel): Block => ({
    height: 3,
    draw: (y) => [
      ...[-17, 3].map((offset) =>
        item({
          type: "shape",
          shape: "line",
          x: middle(panel) + offset,
          y: y + 1,
          width: 14,
          height: 1,
          stroke: ink,
          strokeWidth: 0.25,
        }),
      ),
      item({
        type: "shape",
        shape: "rect",
        x: middle(panel) - 0.8,
        y: y + 0.7,
        width: 1.6,
        height: 1.6,
        rotation: 45,
        fill: ink,
        strokeWidth: 0,
      }),
    ],
  });
  const families = (panel: Panel, size: number): Block => {
    const height = Math.max(...hosts.map(lineCount)) * size * MM_PER_PT * 1.35 + 1;
    const width = (panel.width - 2 * (SAFE_MM + 2) - 4) / 2;
    return {
      height,
      draw: (y) => [
        ...hosts.map((value, index) =>
          text(panel, y, lineCount(value) * size * MM_PER_PT * 1.35 + 1, size, {
            type: "text",
            text: value,
            x: panel.x + SAFE_MM + 2 + index * (width + 4),
            width,
            lineHeight: 1.35,
          }),
        ),
        bar(middle(panel), y + 1, height - 2),
      ],
    };
  };
  const script = (panel: Panel, height: number, wanted: number, oneLine = false): Block => {
    const order = byBride ? ["{2}", "{1}"] : ["{1}", "{2}"];
    const template = names ? order.join(oneLine ? " & " : "\n&\n") : "";
    const shown = names ? fillNames(template, facts.coupleNames) : (facts.coupleNames ?? "");
    const longest = Math.max(1, ...shown.split("\n").map((value) => value.length));
    const fits = (panel.width - 2 * (SAFE_MM + 3)) / (longest * 0.5 * MM_PER_PT);
    return words(panel, height, Math.max(10, Math.min(wanted, Math.floor(fits))), {
      type: "field",
      field: "couple",
      font: "Great Vibes",
      lineHeight: 1.12,
      ...(names ? { text: template } : {}),
    });
  };
  /** Both families, the news, the couple, then the ceremony: the order printed cards use. */
  const announcement = (panel: Panel): PrintItem[] =>
    stack(10, H - 12, [
      say(panel, 11, 24, "囍"),
      families(panel, 10),
      say(panel, 6, 11, "Trân trọng báo tin", { italic: true }),
      say(panel, 8, 15, ceremonyName, { bold: true }),
      say(panel, 6, 11, "của con chúng tôi", { italic: true }),
      script(panel, H < 165 ? 33 : 41, H < 165 ? 26 : 33),
      divider(panel),
      say(panel, lineCount(family.ceremony) * 10.5 * MM_PER_PT * 1.4 + 1, 10.5, family.ceremony, {
        lineHeight: 1.4,
      }),
    ]);
  /** The day largest, weekday and year beside it between two thin rules, as on printed cards. */
  const dateRow = (panel: Panel): Block => ({
    height: 10,
    draw: (y) => {
      const x = middle(panel);
      const side = Math.min(28, panel.width / 2 - 17 - SAFE_MM - 2);
      const cell = (left: number, field: PrintField) => [
        ...[1.2, 7.8].map((top) =>
          item({
            type: "shape",
            shape: "line",
            x: left,
            y: y + top,
            width: side,
            height: 1,
            stroke: ink,
            strokeWidth: 0.25,
          }),
        ),
        text(panel, y + 2, 6, 10.5, {
          type: "field",
          field,
          x: left,
          width: side,
          bold: true,
          uppercase: true,
        }),
      ];
      return [
        ...cell(x - 17 - side, "weekday"),
        text(panel, y, 10, 23, {
          type: "field",
          field: "dayMonth",
          x: x - 16,
          width: 32,
          bold: true,
          lineHeight: 1.1,
        }),
        ...cell(x + 17, "year"),
      ];
    },
  });
  const when = (panel: Panel): Block[] => [
    ...(has("date")
      ? [
          words(panel, 5.5, 10.5, {
            type: "field",
            field: "timeWords",
            text: "Tổ chức vào hồi {value}",
            uppercase: true,
          }),
          dateRow(panel),
        ]
      : []),
    ...(has("lunarDate")
      ? [words(panel, 5, 9.5, { type: "field", field: "lunarDate", italic: true })]
      : []),
  ];
  const where = (panel: Panel): Block[] => [
    words(panel, 7.5, 14, { type: "field", field: "venueName", bold: true }),
    ...(has("venueAddress") ? [words(panel, 9, 10, { type: "field", field: "venueAddress" })] : []),
  ];
  const invite = (panel: Panel, wordingHeight: number): Block[] => [
    say(panel, 5.5, 11, "Kính gửi", { italic: true }),
    words(panel, 10, 18, { type: "guestName", bold: true }),
    words(panel, wordingHeight, 11, { type: "wording" }),
  ];
  /** Both initials in a double ring; the double happiness sign when the names cannot be told apart. */
  const monogram = (panel: Panel, size = 23): Block => ({
    height: size,
    draw: (y) => [
      ...[0, 1.2].map((inset) =>
        item({
          type: "shape",
          shape: "ellipse",
          x: middle(panel) - size / 2 + inset,
          y: y + inset,
          width: size - 2 * inset,
          height: size - 2 * inset,
          fill: "transparent",
          stroke: ink,
          strokeWidth: inset ? 0.15 : 0.35,
        }),
      ),
      text(panel, y + size * 0.2, size * 0.6, has("initials") ? size * 0.8 : size, {
        x: middle(panel) - size / 2 + 2,
        width: size - 4,
        lineHeight: 1.1,
        ...(has("initials")
          ? {
              type: "field",
              field: "initials",
              font: "Great Vibes",
              text: byBride ? "{2}&{1}" : "{1}&{2}",
            }
          : { type: "text", text: "囍" }),
      }),
    ],
  });
  /** One name to the left, the other to the right below it. */
  const bigNames = (panel: Panel): Block => {
    if (!names) return script(panel, 14, 26, true);
    const width = (panel.width - 2 * (SAFE_MM + 3)) * 0.66;
    const [left, right] = [panel.x + SAFE_MM + 3, panel.x + panel.width - SAFE_MM - 3 - width];
    const order = byBride ? ["{2}", "{1}"] : ["{1}", "{2}"];
    const longest = Math.max(...order.map((value) => fillNames(value, facts.coupleNames).length));
    const size = Math.max(12, Math.min(29, Math.floor(width / (longest * 0.46 * MM_PER_PT))));
    const name = (y: number, x: number, value: string | undefined) =>
      text(panel, y, 12.5, size, {
        type: "field",
        field: "couple",
        text: value ?? "",
        font: "Great Vibes",
        x,
        width,
        lineHeight: 1.1,
      });
    return {
      height: 30,
      draw: (y) => [
        name(y, left, order[0]),
        text(panel, y + 12.5, 5, 12, {
          type: "text",
          text: "&",
          font: "Great Vibes",
          lineHeight: 1,
        }),
        name(y + 17.5, right, order[1]),
      ],
    };
  };
  const given = readCeremony(hasPlaceholder(family.ceremony) ? "" : family.ceremony);
  const lunar = given.date && toLunar(given.date.year, given.date.month, given.date.day);
  const two = (value: number) => String(value).padStart(2, "0");
  const ceremony = (panel: Panel): Block[] => [
    monogram(panel),
    say(panel, 11, 24, byBride ? "Lễ Vu Quy" : "Lễ Thành Hôn", {
      font: "Great Vibes",
      lineHeight: 1.1,
    }),
    say(panel, 5.5, 10.5, `Vào hồi ${given.time ?? "[giờ]"}`, { uppercase: true }),
    say(
      panel,
      9,
      19,
      given.date
        ? `${two(given.date.day)}.${two(given.date.month)}.${given.date.year}`
        : "[ngày . tháng . năm]",
      { bold: true, lineHeight: 1.15, ...(given.date ? {} : { fontSize: 14 }) },
    ),
    ...(lunar
      ? [
          say(
            panel,
            5,
            9.5,
            `(Tức ngày ${lunar.day} tháng ${lunar.month}${lunar.leap ? " nhuận" : ""} năm ${lunar.name})`,
            { italic: true },
          ),
        ]
      : []),
    say(panel, 6, 11.5, `TẠI TƯ GIA NHÀ ${byBride ? "GÁI" : "TRAI"}`, { bold: true }),
    divider(panel),
    say(panel, 10, 10, "Sự hiện diện của Quý vị là niềm vinh hạnh\ncho gia đình chúng tôi!", {
      italic: true,
      lineHeight: 1.35,
    }),
  ];
  const party = (panel: Panel): Block[] => [
    ...invite(panel, 12),
    say(panel, 5.5, 10.5, `Mừng ${byBride ? "lễ vu quy" : "lễ thành hôn"} của hai con chúng tôi`),
    bigNames(panel),
    ...when(panel),
    ...where(panel),
    families(panel, 9),
  ];
  const closing = (panel: Panel) =>
    say(panel, 6, 13, "Rất hân hạnh được đón tiếp!", { font: "Great Vibes" });
  /** Same sign on both faces of the flap, small enough for its width. */
  const flap = (panel: Panel): PrintItem[] => {
    const [before, size] = [ink, 24];
    ink = theme.text;
    const items = [
      ...[0, 1.2].map((inset) =>
        item({
          type: "shape",
          shape: "ellipse",
          x: middle(panel) - size / 2 + inset,
          y: H / 2 - size / 2 + inset,
          width: size - 2 * inset,
          height: size - 2 * inset,
          fill: "transparent",
          stroke: ink,
          strokeWidth: inset ? 0.15 : 0.35,
        }),
      ),
      text(panel, H / 2 - 7, 14, 30, {
        type: "text",
        text: "囍",
        x: middle(panel) - 9,
        width: 18,
        lineHeight: 1.1,
      }),
    ];
    ink = before;
    return items;
  };
  const title = (panel: Panel) =>
    say(panel, 12, 24, "Thiệp Mời", { font: "Great Vibes", lineHeight: 1.1 });

  // The flap of a trifold comes after the two pages.
  const [first, second] = format.panels.personal.filter((panel) => panel.role !== "flap") as [
    Panel,
    Panel | undefined,
  ];
  if (theme.panel) ink = theme.panel.text;
  const pages = format.panels.personal.flatMap(page);
  let personal: PrintItem[];
  const end = codesTop - 2;
  if (second && arrangement === "PARTY") {
    personal = [
      ...stack(9, end, ceremony(first), 5),
      ...codes(first),
      ...(lowFlower
        ? [...stack(8, H - 37, party(second), 4), ...stack(H - 26, H - 14, [closing(second)])]
        : stack(8, H - 9, [...party(second), closing(second)], 4)),
    ];
  } else if (second) {
    personal = [
      ...announcement(first),
      ...stack(
        8,
        end,
        [
          ...(H < 165 ? [] : [title(second)]),
          ...invite(second, H < 165 ? 17 : 22),
          ...when(second),
          ...where(second),
        ],
        4,
      ),
      ...codes(second),
    ];
  } else if (arrangement === "PARTY") {
    personal = [
      ...stack(
        6,
        end,
        [
          ...invite(first, 10),
          script(first, 10, 24, true),
          ...when(first),
          ...where(first),
          families(first, 9),
        ],
        4,
      ),
      ...codes(first),
    ];
  } else {
    personal = [
      ...stack(
        6,
        end,
        [
          families(first, 9),
          say(
            first,
            5,
            9.5,
            `Trân trọng báo tin ${byBride ? "lễ vu quy" : "lễ thành hôn"} của con chúng tôi`,
            { italic: true },
          ),
          script(first, 10, 22, true),
          ...invite(first, H < 165 ? 10 : 16),
          ...when(first),
          ...where(first),
        ],
        4,
      ),
      ...codes(first),
    ];
  }
  personal.push(...format.panels.personal.filter((panel) => panel.role === "flap").flatMap(flap));
  personal = [...pages, ...personal];
  ink = theme.text;

  const background = {
    color: theme.background,
    // Faint, so words stay readable wherever the pattern falls.
    ...(theme.paper ? { src: theme.paper, opacity: 0.35 } : {}),
  };
  const shared: PrintSide = {
    background,
    items: format.panels.shared.flatMap((panel) =>
      panel.role === "front" ? front(panel) : panel.role === "back" ? thanks(panel) : flap(panel),
    ),
  };
  return {
    version: 1,
    cardType: format.cardType,
    size: format.size,
    sides: { shared, personal: { background: { ...background }, items: personal } },
  };
}

/** Fills one panel with a picture up to the bleed on its outer edges. */
export function panelWithBleed(format: CardFormat, panel: Panel) {
  const left = panel.x === 0 ? -BLEED_MM : panel.x;
  const right =
    panel.x + panel.width >= format.width ? format.width + BLEED_MM : panel.x + panel.width;
  return { x: left, y: -BLEED_MM, width: right - left, height: format.height + 2 * BLEED_MM };
}

/** The emptiest spot for a new block, searched panel by panel inside the safe area. */
export function findFreeSpot(
  format: CardFormat,
  side: "shared" | "personal",
  items: Pick<PrintItem, "type" | "x" | "y" | "width" | "height">[],
  size: { width: number; height: number },
): { x: number; y: number } {
  let best = { x: SAFE_MM, y: SAFE_MM, covered: Infinity };
  for (const panel of format.panels[side]) {
    const x = panel.x + (panel.width - size.width) / 2;
    // The page frame is a backdrop to write on, not something in the way.
    const inTheWay = items.filter(
      (item) =>
        item.type !== "shape" || item.width * item.height < (panel.width * format.height) / 2,
    );
    for (let y = SAFE_MM; y + size.height <= format.height - SAFE_MM; y += 2) {
      const covered = inTheWay.reduce((sum, item) => {
        const w = Math.min(x + size.width, item.x + item.width) - Math.max(x, item.x);
        const h = Math.min(y + size.height, item.y + item.height) - Math.max(y, item.y);
        // A covered code stops working, so any other overlap is better.
        return sum + Math.max(0, w) * Math.max(0, h) * (isQr(item) ? 100 : 1);
      }, 0);
      if (covered < best.covered) best = { x, y, covered };
    }
  }
  return { x: best.x, y: best.y };
}

/** Month grid around the wedding day: one text block per weekday, Monday first. */
export function createCalendar(
  facts: Pick<PrintFacts, "startsAt" | "timezone">,
  area: { x: number; y: number; width: number },
  style: { color: string; font: CardTheme["font"]; fontSize?: number },
): PrintItem[] {
  if (!facts.startsAt) return [];
  const size = style.fontSize ?? 10;
  const [year, month, day] = new Intl.DateTimeFormat("en-CA", { timeZone: facts.timezone })
    .format(new Date(facts.startsAt))
    .split("-")
    .map(Number) as [number, number, number];
  const lead = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const weeks = Math.ceil((lead + days) / 7);
  const column = area.width / 7;
  const row = size * 1.6 * MM_PER_PT;
  const base = {
    type: "text" as const,
    rotation: 0,
    font: style.font,
    color: style.color,
    fontSize: size,
    lineHeight: 1.6,
    align: "center" as const,
  };
  const position = lead + day - 1;
  const ring = Math.min(column, row) * 1.15;
  return [
    {
      ...base,
      id: createItemId(),
      text: `Tháng ${month} / ${year}`,
      fontSize: size * 1.2,
      bold: true,
      x: area.x,
      y: area.y,
      width: area.width,
      height: 9,
    },
    {
      id: createItemId(),
      type: "shape",
      shape: "ellipse",
      fill: "transparent",
      stroke: style.color,
      strokeWidth: 0.4,
      rotation: 0,
      x: area.x + (position % 7) * column + (column - ring) / 2,
      y: area.y + 10 + (Math.floor(position / 7) + 1.5) * row - ring / 2,
      width: ring,
      height: ring,
    },
    ...["T2", "T3", "T4", "T5", "T6", "T7", "CN"].map((name, weekday) => ({
      ...base,
      id: createItemId(),
      text: [
        name,
        ...Array.from({ length: weeks }, (_, week) => {
          const value = week * 7 + weekday - lead + 1;
          return value >= 1 && value <= days ? String(value) : "";
        }),
      ].join("\n"),
      x: area.x + weekday * column,
      y: area.y + 10,
      width: column,
      height: (weeks + 1) * row + 0.1,
    })),
  ];
}
