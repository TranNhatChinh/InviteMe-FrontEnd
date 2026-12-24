import {
  captionHeight,
  isQr,
  isText,
  type PrintCard,
  type PrintFacts,
  type PrintGift,
  type PrintItem,
} from "./document";
import { createCalendar, createItemId } from "./default-layout";
import { emptyFamily, hasPlaceholder, readCeremony, type FamilyTexts } from "./family";
import { MM_PER_PT } from "./geometry";
import { fillNames } from "./online-cover";
import { toLunar } from "./lunar";

/*
 * A paper template is an ordinary card whose unknown words are still blanks in square brackets. The layouts below are
 * found by what they say, so whoever edits a template can move, restyle or delete any of them.
 */
const CEREMONY_TIME = "[giờ]";
const CEREMONY_DATE = "[ngày . tháng . năm]";
const two = (value: number) => String(value).padStart(2, "0");
const calendarTitle = /^Tháng \d{1,2} \/ \d{4}$/;
const isFamily = (item: PrintItem, side: "TRAI" | "GÁI") =>
  item.type === "text" && new RegExp(`^nhà ${side}\\s*\\n`, "i").test(item.text ?? "");

/** Title, ring and seven weekday columns, in the order createCalendar makes them. */
const CALENDAR_ITEMS = 9;

function withCalendar(items: PrintItem[], facts: PrintFacts): PrintItem[] {
  const at = items.findIndex(
    (item, index) =>
      item.type === "text" &&
      calendarTitle.test(item.text ?? "") &&
      items[index + 1]?.shape === "ellipse",
  );
  const title = items[at];
  const column = items[at + 2];
  if (!title || !column) return items;
  return [
    ...items.slice(0, at),
    ...createCalendar(
      facts,
      { x: title.x, y: title.y, width: title.width },
      {
        color: column.color ?? "#3b2a2a",
        font: column.font ?? "EB Garamond",
        ...(column.fontSize ? { fontSize: column.fontSize } : {}),
      },
    ),
    ...items.slice(at + CALENDAR_ITEMS),
  ];
}

/** The bride's family holds a "vu quy": its child and its parents are named first. */
function forBride(item: PrintItem): PrintItem {
  if (!item.text) return item;
  if (item.type === "field")
    return {
      ...item,
      text: item.text.replace(/\{([12])\}/g, (_, n: string) => (n === "1" ? "{2}" : "{1}")),
    };
  if (item.type !== "text" || isFamily(item, "TRAI") || isFamily(item, "GÁI")) return item;
  return {
    ...item,
    text: item.text
      .replace("Lễ Thành Hôn", "Lễ Vu Quy")
      .replace("LỄ THÀNH HÔN", "LỄ VU QUY")
      .replace("lễ thành hôn", "lễ vu quy")
      .replace("TƯ GIA NHÀ TRAI", "TƯ GIA NHÀ GÁI"),
  };
}

/** Script names keep to one line: a long name gets smaller instead of breaking. */
function fitNames(item: PrintItem, facts: PrintFacts): PrintItem {
  if (item.type !== "field" || item.field !== "couple" || !item.fontSize) return item;
  const shown = item.text ? fillNames(item.text, facts.coupleNames) : (facts.coupleNames ?? "");
  const longest = Math.max(1, ...shown.split("\n").map((line) => line.length));
  const perLetter = item.uppercase ? 0.68 : 0.5;
  const fits = Math.floor(item.width / (longest * perLetter * MM_PER_PT));
  return fits < item.fontSize ? { ...item, fontSize: Math.max(10, fits) } : item;
}

/** The lunar day goes under the ceremony date when there is room before the next words. */
function withLunar(items: PrintItem[], date: { day: number; month: number; year: number }) {
  const height = 5;
  const solar = `${two(date.day)}.${two(date.month)}.${date.year}`;
  const at = items.findIndex((item) => item.type === "text" && item.text === solar);
  const day = items[at];
  if (!day) return items;
  const top = day.y + day.height;
  const crowded = items.some(
    (item) =>
      item.id !== day.id &&
      (isText(item) || isQr(item)) &&
      item.x < day.x + day.width &&
      item.x + item.width > day.x &&
      item.y < top + height &&
      item.y + item.height > top,
  );
  if (crowded) return items;
  const lunar = toLunar(date.year, date.month, date.day);
  const line: PrintItem = {
    ...day,
    id: createItemId(),
    y: top,
    height,
    text: `(Tức ngày ${lunar.day} tháng ${lunar.month}${lunar.leap ? " nhuận" : ""} năm ${lunar.name})`,
    fontSize: 9.5,
    bold: false,
    italic: true,
    lineHeight: 1.3,
  };
  return [...items.slice(0, at + 1), line, ...items.slice(at + 1)];
}

/** Puts one wedding's own words, codes and calendar into a template from the catalogue. */
export function applyTemplate(
  template: PrintCard,
  facts: PrintFacts,
  gifts: PrintGift[],
  family: FamilyTexts,
): PrintCard {
  const byBride = /nhà gái|vu quy/i.test(facts.invitationTitle ?? "");
  const ceremony = readCeremony(hasPlaceholder(family.ceremony) ? "" : family.ceremony);
  const words = (item: PrintItem): PrintItem => {
    if (isFamily(item, "TRAI")) return { ...item, text: byBride ? family.bride : family.groom };
    if (isFamily(item, "GÁI")) return { ...item, text: byBride ? family.groom : family.bride };
    if (item.type !== "text" || !item.text) return item;
    let text = item.text;
    if (ceremony.time) text = text.replace(CEREMONY_TIME, ceremony.time);
    if (ceremony.date) {
      const { day, month, year } = ceremony.date;
      text = text.replace(CEREMONY_DATE, `${two(day)}.${two(month)}.${year}`);
    }
    return text === item.text ? item : { ...item, text };
  };
  const gift = gifts.find((value) => value.qrSvg || value.imageUrl);
  const codes = (items: PrintItem[]): PrintItem[] => {
    const checkIn = items.find((item) => item.type === "checkInQr");
    const giftQr = items.find((item) => item.type === "giftQr");
    if (!giftQr) return items;
    if (gift)
      return items.map((item) => (item.id === giftQr.id ? { ...item, role: gift.role } : item));
    // Without an account the check-in code takes the middle of the space both codes had.
    const middle = checkIn
      ? (Math.min(checkIn.x, giftQr.x) +
          Math.max(checkIn.x + checkIn.width, giftQr.x + giftQr.width)) /
        2
      : 0;
    return items
      .filter((item) => item.id !== giftQr.id)
      .map((item) =>
        item.id === checkIn?.id
          ? {
              ...item,
              x: middle - item.width / 2,
              y: item.y + captionHeight("giftQr") - captionHeight("checkInQr"),
            }
          : item,
      );
  };
  const side = (items: PrintItem[]) => {
    const filled = withCalendar(codes(items), facts).map((item) => ({
      ...fitNames(words(byBride ? forBride(item) : item), facts),
      id: createItemId(),
    }));
    return ceremony.date ? withLunar(filled, ceremony.date) : filled;
  };
  return {
    ...template,
    sides: {
      shared: { ...template.sides.shared, items: side(template.sides.shared.items) },
      personal: { ...template.sides.personal, items: side(template.sides.personal.items) },
    },
  };
}

/** Parents and ceremony already typed on this card, so changing the template does not ask for them again. */
export function familyFromCard(card: PrintCard, fallback: FamilyTexts): FamilyTexts {
  const items = [...card.sides.personal.items, ...card.sides.shared.items];
  const parents = (which: "TRAI" | "GÁI") =>
    items.find((item) => isFamily(item, which) && !hasPlaceholder(item.text))?.text;
  const texts = items.flatMap((item) =>
    item.type === "text" && item.text && !hasPlaceholder(item.text) ? [item.text.trim()] : [],
  );
  const time = texts.find((text) => /^vào hồi/i.test(text));
  const date = texts.find((text) => /^\d{1,2}\s*[./]\s*\d{1,2}\s*[./]\s*\d{4}$/.test(text));
  const typed = [time, date].filter(Boolean).join("\n");
  // Half a ceremony still helps: the other half stays a blank.
  const ceremony = typed && (time || date) ? typed : fallback.ceremony;
  return {
    groom: parents("TRAI") ?? fallback.groom ?? emptyFamily.groom,
    bride: parents("GÁI") ?? fallback.bride ?? emptyFamily.bride,
    ceremony,
  };
}
