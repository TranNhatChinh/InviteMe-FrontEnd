/** Paper sizes in millimetres. Must stay identical to PrintCardFormat in the backend. */
export const BLEED_MM = 3;
export const SAFE_MM = 5;
export const PRINT_DPI = 300;
export const MIN_QR_MM = 25;
export const DEFAULT_QR_MM = 30;
export const MM_PER_PT = 25.4 / 72;

export const cardTypes = ["FLAT", "BIFOLD", "TRIFOLD"] as const;
export type CardType = (typeof cardTypes)[number];
export type CardSideName = "shared" | "personal";
export type PanelRole = "front" | "back" | "flap" | "inside" | "insideLeft" | "insideRight";
export type Panel = { role: PanelRole; x: number; width: number };
export type CardFormat = {
  cardType: CardType;
  size: string;
  width: number;
  height: number;
  /** Panels left to right, as seen when looking at that face of the unfolded sheet. */
  panels: Record<CardSideName, Panel[]>;
};

function panels(...items: [PanelRole, number][]): Panel[] {
  let x = 0;
  return items.map(([role, width]) => {
    const panel = { role, x, width };
    x += width;
    return panel;
  });
}

const flat = (width: number, height: number): CardFormat => ({
  cardType: "FLAT",
  size: `${width}x${height}`,
  width,
  height,
  panels: { shared: panels(["front", width]), personal: panels(["inside", width]) },
});
const bifold = (width: number, height: number): CardFormat => ({
  cardType: "BIFOLD",
  size: `${width}x${height}`,
  width: width * 2,
  height,
  panels: {
    shared: panels(["back", width], ["front", width]),
    personal: panels(["insideLeft", width], ["insideRight", width]),
  },
});

/** The kind print shops sell most: two full pages and a narrow flap that closes over the back. */
export const FLAP_MM = 40;
const trifold = (width: number, height: number): CardFormat => {
  // The page folded inside is 2 mm narrower, otherwise the closed card bulges.
  const inner = width - 2;
  return {
    cardType: "TRIFOLD",
    size: `${width}x${height}`,
    width: width + inner + FLAP_MM,
    height,
    panels: {
      shared: panels(["flap", FLAP_MM], ["front", width], ["back", inner]),
      personal: panels(["insideLeft", inner], ["insideRight", width], ["flap", FLAP_MM]),
    },
  };
};

export const defaultFormat = flat(120, 170);
export const cardFormats: CardFormat[] = [
  defaultFormat,
  flat(150, 150),
  flat(120, 180),
  bifold(120, 170),
  bifold(150, 150),
  bifold(120, 180),
  trifold(120, 170),
  trifold(120, 180),
];

export const findFormat = (cardType: string, size: string) =>
  cardFormats.find((format) => format.cardType === cardType && format.size === size);

export const foldLines = (format: CardFormat, side: CardSideName) =>
  format.panels[side].slice(1).map((panel) => panel.x);

export type Box = { x: number; y: number; width: number; height: number; rotation?: number };
export type Bounds = { left: number; top: number; right: number; bottom: number };

/** The upright rectangle that contains a rotated box. */
export function boundsOf(box: Box): Bounds {
  const angle = ((box.rotation ?? 0) * Math.PI) / 180;
  const [cos, sin] = [Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle))];
  const width = box.width * cos + box.height * sin;
  const height = box.width * sin + box.height * cos;
  const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2];
  return {
    left: cx - width / 2,
    top: cy - height / 2,
    right: cx + width / 2,
    bottom: cy + height / 2,
  };
}
