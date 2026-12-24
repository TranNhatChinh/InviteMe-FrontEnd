import type { PrintFacts, PrintItem } from "./document";
import { BLEED_MM, MM_PER_PT, SAFE_MM, type CardFormat, type Panel } from "./geometry";

const FRAME_WIDTH = 480;
const HEX = /^#[0-9a-f]{6}$/i;

export type OnlineNodeProps = {
  x?: number | undefined;
  y?: number | undefined;
  width?: number | undefined;
  height?: number | undefined;
  rotation?: number | undefined;
  text?: string | undefined;
  textBinding?: string | undefined;
  background?: string | undefined;
  borderRadius?: number | undefined;
  src?: string | undefined;
  images?: string[] | undefined;
  objectFit?: "cover" | "contain" | undefined;
  imageShape?: string | undefined;
  flipX?: boolean | undefined;
  opacity?: number | undefined;
  color?: string | undefined;
  fontFamily?: string | undefined;
  fontSize?: number | undefined;
  lineHeight?: number | undefined;
  textAlign?: string | undefined;
  bold?: boolean | undefined;
  italic?: boolean | undefined;
  uppercase?: boolean | undefined;
};
export type OnlineNode = {
  type: { resolvedName: string };
  hidden: boolean;
  props: OnlineNodeProps;
};

/** The opening artwork of an online invitation, in back to front order. */
export type OnlineCover = {
  nodes: OnlineNode[];
  /** Lowest point of the artwork in online pixels. */
  bottom: number;
  /** The names shown online, first and second person. */
  names: [string, string] | null;
};
/** The box online details are written in. */
export type OnlinePanel = { fill: string; text: string; radius: number };

const top = (node: OnlineNode) => node.props.y ?? 40;
const bottom = (node: OnlineNode) => top(node) + (node.props.height ?? 70);
const isBox = (node: OnlineNode) =>
  node.type.resolvedName === "StudioText" &&
  !node.props.text?.trim() &&
  !node.props.textBinding &&
  HEX.test(node.props.background ?? "");

export function splitNames(value: string | null | undefined): [string, string] | null {
  const parts = (value ?? "")
    .replace(/\s+/g, " ")
    .split(/\s*(?:&|\+|\svà\s)\s*/i)
    .map((part) => part.trim())
    .filter(Boolean);
  return parts.length === 2 ? [parts[0] as string, parts[1] as string] : null;
}

/** First tall box below the opening: everything from there on is details, not cover artwork. */
export const detailBox = (nodes: OnlineNode[]) =>
  nodes
    .filter((node) => isBox(node) && top(node) >= 300 && (node.props.height ?? 0) >= 400)
    .sort((a, b) => top(a) - top(b))[0];

export function readCover(nodes: OnlineNode[], names: string | undefined): OnlineCover | null {
  const box = detailBox(nodes);
  const heading = nodes.find(
    (node) => top(node) >= 300 && /^thông tin/i.test(node.props.text?.trim() ?? ""),
  );
  const end = Math.min(...[box, heading].flatMap((node) => (node ? [top(node)] : [])), 760);
  const cover = nodes.filter(
    (node) =>
      // dragon-pair has a solid background, so it would print as a grey box.
      (node.type.resolvedName === "StudioImage" &&
        Boolean(node.props.src) &&
        !node.props.src?.includes("dragon-pair")) ||
      node.type.resolvedName === "StudioText",
  );
  const opening = cover.filter((node) => top(node) < end && bottom(node) <= end + 60);
  // Faint decorations may run under the details; they do not decide how much room the cover needs.
  const solid = opening.filter((node) => (node.props.opacity ?? 1) > 0.3);
  if (solid.length < 2) return null;
  const title = splitNames(names);
  const texts = opening.flatMap((node) => (node.props.text?.trim() ? [node.props.text] : []));
  // Some designs show other names than their title; the first "A & B" on the cover is then the couple.
  const shown = texts.some((text) => namesTemplate(text, [title]))
    ? null
    : texts.map(splitNames).find((value) => value?.every((name) => name.length <= 40));
  return {
    nodes: opening,
    bottom: Math.max(...solid.map(bottom)),
    names: shown ?? title,
  };
}

const escape = (value: string) =>
  value
    .split(/\s+/)
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("\\s+");

/**
 * Turns the names in an online text into {1} and {2}, keeping its line breaks, so the paper card always shows the
 * wedding's own names. Null when the text is not about the names.
 */
export function namesTemplate(text: string, known: ([string, string] | null)[]): string | null {
  const value = text.trim().normalize("NFC");
  for (const names of known) {
    if (!names) continue;
    const [first, second] = names.map((name) => escape(name.normalize("NFC"))) as [string, string];
    if (new RegExp(`^${first}$`, "i").test(value)) return "{1}";
    if (new RegExp(`^${second}$`, "i").test(value)) return "{2}";
    const between = new RegExp(`^${first}(\\s*(?:&|\\+|và)?\\s*)${second}$`, "i").exec(value)?.[1];
    // A row of spaces kept the names apart online; paper needs a visible sign between them.
    if (between !== undefined) return `{1}${/^[^\S\n]*$/.test(between) ? " & " : between}{2}`;
  }
  return null;
}

const bindings: Record<string, Partial<PrintItem>> = {
  "wedding.coupleNames": { type: "field", field: "couple" },
  "reception.invitationTitle": { type: "field", field: "invitationTitle" },
  "reception.date": { type: "field", field: "date" },
  "reception.dateTime": { type: "field", field: "dateTime" },
  "reception.venueName": { type: "field", field: "venueName" },
  "reception.venueAddress": { type: "field", field: "venueAddress" },
};

type NewItem = Omit<PrintItem, "id">;

/** Redraws the opening of the online invitation on the front panel, leaving `reserve` mm free underneath. */
export function coverItems(
  cover: OnlineCover,
  format: CardFormat,
  panel: Panel,
  facts: PrintFacts,
  reserve: number,
): { items: NewItem[]; bottom: number; fields: Set<string> } {
  const scale = Math.min(
    panel.width / FRAME_WIDTH,
    (format.height - SAFE_MM - reserve) / Math.max(cover.bottom, 1),
  );
  const left = panel.x + (panel.width - FRAME_WIDTH * scale) / 2;
  const right = panel.x + panel.width;
  const outerLeft = panel.x === 0 ? -BLEED_MM : panel.x;
  const outerRight = right >= format.width ? format.width + BLEED_MM : right;
  const couple = splitNames(facts.coupleNames);
  const fields = new Set<string>();

  const items = cover.nodes.flatMap(({ type, props }): NewItem[] => {
    const online = {
      x: props.x ?? 40,
      y: props.y ?? 40,
      width: props.width ?? 220,
      height: props.height ?? 70,
    };
    const fullWidth = online.x <= 0 && online.x + online.width >= FRAME_WIDTH;
    const box = {
      x: left + online.x * scale,
      y: online.y * scale,
      width: online.width * scale,
      height: online.height * scale,
    };
    const rotation = Math.max(-360, Math.min(360, props.rotation ?? 0));
    const radius = Math.min(props.borderRadius ?? 0, online.width / 2, online.height / 2);
    const round = radius >= Math.min(online.width, online.height) * 0.45;
    const opacity = props.opacity === undefined ? {} : { opacity: props.opacity };

    // Bands across the online page must reach past the cut line on paper.
    const stretch = () => {
      if (!fullWidth || rotation) return box;
      const above = online.y <= 0 && !round ? BLEED_MM : 0;
      return {
        x: outerLeft,
        y: box.y - above,
        width: outerRight - outerLeft,
        height: box.height + above,
      };
    };
    // Decoration hanging over the fold would show up on the next page.
    const insidePanel = (value: typeof box) => {
      if (rotation) return value;
      const x = Math.max(outerLeft, Math.min(value.x, outerRight - value.width));
      return x === value.x ? value : { ...value, x };
    };

    if (type.resolvedName === "StudioImage")
      return [
        {
          ...insidePanel(props.objectFit === "contain" ? box : stretch()),
          type: "image",
          rotation,
          src: props.src,
          fit: props.objectFit ?? "cover",
          ...opacity,
          ...(props.flipX ? { flipX: true } : {}),
          ...(props.imageShape === "arch"
            ? { shape: "arch" as const }
            : props.imageShape === "oval"
              ? { shape: "ellipse" as const }
              : {}),
        },
      ];

    const result: NewItem[] = [];
    if (HEX.test(props.background ?? ""))
      result.push({
        ...insidePanel(stretch()),
        type: "shape",
        rotation,
        fill: props.background,
        strokeWidth: 0,
        ...opacity,
        // A circle stays a circle; pills and cards keep their rounded corners.
        ...(round && Math.abs(online.width - online.height) < 0.1 * online.width
          ? { shape: "ellipse" as const }
          : { shape: "rect" as const, ...(radius ? { radius: radius * scale } : {}) }),
      });

    const text = props.text?.trim() ?? "";
    const names = text ? namesTemplate(text, [cover.names, couple]) : null;
    let content: Partial<PrintItem> | undefined;
    let shown = text;
    if (props.textBinding) {
      content = bindings[props.textBinding];
      if (props.textBinding === "wedding.coupleNames") shown = facts.coupleNames ?? "";
      if (props.textBinding === "reception.invitationTitle") shown = facts.invitationTitle ?? "";
    } else if (names) {
      content = { type: "field", field: "couple", text: names };
      shown = fillNames(names, facts.coupleNames);
    } else if (text && !/[{}[\]]/.test(text)) content = { type: "text", text: text.slice(0, 2000) };
    if (!content) return result;
    if (content.field) fields.add(content.field);

    const x = Math.max(box.x, panel.x + SAFE_MM);
    const width = Math.min(box.x + box.width, right - SAFE_MM) - x;
    if (width < 5) return result;
    // Real names can be longer than the sample ones, so the size gives way before the words are cut.
    const longest = Math.max(1, ...shown.split("\n").map((line) => line.length));
    const wanted = (props.fontSize ?? 32) * scale;
    const wraps = !content.field && longest * wanted * 0.5 > width;
    const size = wraps ? wanted : Math.min(wanted, width / (longest * 0.58));
    const lineHeight = props.lineHeight ?? 1.2;
    const lines = shown
      .split("\n")
      .reduce(
        (sum, line) =>
          sum + (wraps ? Math.max(1, Math.ceil((line.length * size * 0.55) / width)) : 1),
        0,
      );
    result.push({
      type: "text",
      ...content,
      x,
      y: Math.max(SAFE_MM, box.y),
      width,
      // Online text starts at the top of its box and may run past it; on paper it is centred in the box.
      height: lines * size * lineHeight + 1,
      rotation,
      font: props.fontFamily === "Arial" ? "Be Vietnam Pro" : "EB Garamond",
      fontSize: Math.max(8, Math.round((size / MM_PER_PT) * 2) / 2),
      color: HEX.test(props.color ?? "") ? props.color : "#493a34",
      align: props.textAlign === "center" || props.textAlign === "right" ? props.textAlign : "left",
      lineHeight,
      ...opacity,
      ...(props.bold ? { bold: true } : {}),
      ...(props.italic ? { italic: true } : {}),
      ...(props.uppercase || (names && text === text.toLocaleUpperCase("vi"))
        ? { uppercase: true }
        : {}),
    });
    return result;
  });
  return { items, bottom: cover.bottom * scale, fields };
}

export function fillNames(template: string, coupleNames: string | null | undefined): string {
  const names = splitNames(coupleNames);
  if (names) return template.replace("{1}", names[0]).replace("{2}", names[1]);
  // Names that cannot be told apart are shown once, as they were typed.
  return template.includes("{1}") ? (coupleNames ?? "") : "";
}
