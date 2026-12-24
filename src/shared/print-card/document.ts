import { z } from "zod";
import { toLunar } from "./lunar";
import { fillNames, splitNames } from "./online-cover";
import { cardTypes, findFormat, type CardSideName } from "./geometry";

export const printFonts = ["EB Garamond", "Noto Serif", "Be Vietnam Pro", "Great Vibes"] as const;
export const printFields = [
  "couple",
  "initials",
  "invitationTitle",
  "date",
  "time",
  "dateTime",
  "timeWords",
  "weekday",
  "day",
  "month",
  "dayMonth",
  "year",
  "lunarDate",
  "venueName",
  "venueAddress",
] as const;
export const itemTypes = [
  "text",
  "field",
  "image",
  "shape",
  "guestName",
  "wording",
  "checkInQr",
  "giftQr",
] as const;
export type PrintItemType = (typeof itemTypes)[number];
export type PrintField = (typeof printFields)[number];

const colour = z.string().regex(/^#[0-9a-f]{6}$/i);
export const printItemSchema = z.object({
  id: z.string().min(1).max(64),
  type: z.enum(itemTypes),
  x: z.number(),
  y: z.number(),
  width: z.number().min(0.2).max(700),
  height: z.number().min(0.2).max(700),
  rotation: z.number().default(0),
  text: z.string().max(2000).optional(),
  field: z.enum(printFields).optional(),
  font: z.enum(printFonts).optional(),
  fontSize: z.number().min(4).max(200).optional(),
  color: colour.optional(),
  align: z.enum(["left", "center", "right"]).optional(),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  uppercase: z.boolean().optional(),
  lineHeight: z.number().min(0.8).max(3).optional(),
  src: z.string().max(1000).optional(),
  fit: z.enum(["cover", "contain"]).optional(),
  opacity: z.number().min(0).max(1).optional(),
  flipX: z.boolean().optional(),
  shape: z.enum(["rect", "ellipse", "arch", "line"]).optional(),
  /** Corner radius of a rectangle in mm. */
  radius: z.number().min(0).max(350).optional(),
  fill: z.union([colour, z.literal("transparent")]).optional(),
  stroke: colour.optional(),
  strokeWidth: z.number().min(0).max(20).optional(),
  role: z.enum(["BRIDE", "GROOM"]).optional(),
});
export type PrintItem = z.infer<typeof printItemSchema>;

const sideSchema = z.object({
  background: z.object({
    color: colour,
    src: z.string().max(1000).optional(),
    opacity: z.number().min(0).max(1).optional(),
  }),
  items: z.array(printItemSchema).max(100),
});
export type PrintSide = z.infer<typeof sideSchema>;

export const printCardSchema = z
  .object({
    version: z.literal(1),
    cardType: z.enum(cardTypes),
    size: z.string(),
    sides: z.object({ shared: sideSchema, personal: sideSchema }),
  })
  .refine((card) => findFormat(card.cardType, card.size) !== undefined);
export type PrintCard = z.infer<typeof printCardSchema>;

export const isQr = (item: Pick<PrintItem, "type">) =>
  item.type === "checkInQr" || item.type === "giftQr";
/** Text that differs for every guest; drawn as its own layer in the print file. */
export const isGuestText = (item: Pick<PrintItem, "type">) =>
  item.type === "guestName" || item.type === "wording";
export const isGuestItem = (item: Pick<PrintItem, "type">) => isQr(item) || isGuestText(item);
export const isText = (item: Pick<PrintItem, "type">) =>
  item.type === "text" || item.type === "field" || isGuestText(item);

/** True when the outside of the card also carries the guest, so it cannot be printed once for everybody. */
export const outsideIsPersonal = (card: PrintCard) => card.sides.shared.items.some(isGuestText);

/** Room under a code for its caption; the caption cannot be removed so the two codes are never confused. */
export const captionHeight = (type: PrintItemType) => (type === "giftQr" ? 13 : 6);

export function mapCardMedia(card: PrintCard, map: (src: string) => string): PrintCard {
  const side = (value: PrintSide): PrintSide => ({
    background: {
      ...value.background,
      ...(value.background.src ? { src: map(value.background.src) } : {}),
    },
    items: value.items.map((item) => (item.src ? { ...item, src: map(item.src) } : item)),
  });
  return {
    ...card,
    sides: { shared: side(card.sides.shared), personal: side(card.sides.personal) },
  };
}

export const cardImages = (card: PrintCard) => [
  ...new Set(
    [card.sides.shared, card.sides.personal].flatMap((side) =>
      [side.background.src, ...side.items.map((item) => item.src)].filter((src): src is string =>
        Boolean(src),
      ),
    ),
  ),
];

export const updateSide = (
  card: PrintCard,
  side: CardSideName,
  change: (value: PrintSide) => PrintSide,
): PrintCard => ({ ...card, sides: { ...card.sides, [side]: change(card.sides[side]) } });

export type PrintFacts = {
  coupleNames?: string | null | undefined;
  invitationTitle?: string | null | undefined;
  startsAt?: string | null | undefined;
  timezone: string;
  venueName?: string | null | undefined;
  venueAddress?: string | null | undefined;
};
export type PrintGuest = { name: string; wording: string };
export type PrintGift = {
  role: "BRIDE" | "GROOM";
  bankName?: string | null | undefined;
  accountNumber?: string | null | undefined;
  accountName?: string | null | undefined;
  imageUrl?: string | null | undefined;
  qrSvg?: string | null | undefined;
};

/** First letters of the given names, which come last in Vietnamese: "Trung Hiếu & Ánh Nguyệt" is "H & N". */
function initialsOf(coupleNames: string | null | undefined) {
  const letters = splitNames(coupleNames)?.map((name) =>
    (name.trim().split(/\s+/).at(-1) ?? "").normalize("NFC").charAt(0).toLocaleUpperCase("vi"),
  );
  return letters?.every(Boolean) ? letters.join(" & ") : "";
}

/** A field may sit inside a sentence, as in "Tổ chức vào hồi {value}", or put the names in another order. */
function fieldItemText(field: PrintField, template: string | undefined, facts: PrintFacts) {
  if (template && field === "couple") return fillNames(template, facts.coupleNames);
  const value = fieldText(field, facts);
  if (!template || !value) return value;
  if (field === "initials") return fillNames(template, value);
  return template.includes("{value}") ? template.replace("{value}", value) : value;
}

/** Cards are printed in Vietnamese, like the invitation wording. */
export function fieldText(field: PrintField, facts: PrintFacts): string {
  if (field === "couple") return facts.coupleNames ?? "";
  if (field === "initials") return initialsOf(facts.coupleNames);
  if (field === "invitationTitle") return facts.invitationTitle ?? "";
  if (field === "venueName") return facts.venueName ?? "";
  if (field === "venueAddress") return facts.venueAddress ?? "";
  if (!facts.startsAt) return "";
  const at = new Date(facts.startsAt);
  const [year, month, day] = new Intl.DateTimeFormat("en-CA", { timeZone: facts.timezone })
    .format(at)
    .split("-")
    .map(Number) as [number, number, number];
  if (field === "day") return String(day).padStart(2, "0");
  if (field === "dayMonth")
    return `${String(day).padStart(2, "0")}.${String(month).padStart(2, "0")}`;
  if (field === "month") return `Tháng ${month}`;
  if (field === "year") return `Năm ${year}`;
  if (field === "weekday")
    return new Intl.DateTimeFormat("vi-VN", { weekday: "long", timeZone: facts.timezone }).format(
      at,
    );
  if (field === "lunarDate") {
    const lunar = toLunar(year, month, day);
    return `(Tức ngày ${lunar.day} tháng ${lunar.month}${lunar.leap ? " nhuận" : ""} năm ${lunar.name})`;
  }
  const date = new Intl.DateTimeFormat("vi-VN", {
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: facts.timezone,
  }).format(at);
  const time = new Intl.DateTimeFormat("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: facts.timezone,
  }).format(at);
  if (field === "timeWords") return time.replace(":", " giờ ").replace(/ 00$/, "");
  return field === "date" ? date : field === "time" ? time : `${time} – ${date}`;
}

export const guestLabel = (honorific: string | null | undefined, name: string) =>
  [honorific?.trim(), name.trim()].filter(Boolean).join(" ");

export function itemText(item: PrintItem, facts: PrintFacts, guest: PrintGuest): string {
  const text =
    item.type === "text"
      ? (item.text ?? "")
      : item.type === "field" && item.field
        ? fieldItemText(item.field, item.text, facts)
        : item.type === "guestName"
          ? guest.name
          : item.type === "wording"
            ? guest.wording
            : "";
  return (item.uppercase ? text.toLocaleUpperCase("vi") : text).normalize("NFC");
}
