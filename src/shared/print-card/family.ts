import type { OnlineNode } from "./online-cover";

/** What Vietnamese printed cards put before the invitation itself: both families and the ceremony. */
export type FamilyTexts = { groom: string; bride: string; ceremony: string };

export const emptyFamily: FamilyTexts = {
  groom: "NHÀ TRAI\nÔng [họ tên cha]\nBà [họ tên mẹ]",
  bride: "NHÀ GÁI\nÔng [họ tên cha]\nBà [họ tên mẹ]",
  ceremony: "Lễ được cử hành tại tư gia\nvào lúc [giờ], ngày [ngày / tháng / năm]",
};

/** Square brackets mark words the couple still has to fill in; a card with any left cannot be finalised. */
export const hasPlaceholder = (text: string | undefined) => /\[[^\]\n]+\]/.test(text ?? "");

const linesOf = (text: string) =>
  text
    .normalize("NFC")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
const heading = /^(nhà trai|nhà gái|ông bà|ông|bà|lễ .*|vào lúc.*)$/i;

/** Every line of the ready-made templates, so their invented names never reach a real card. */
export function sampleLines(documents: { nodes: Record<string, OnlineNode | undefined> }[]) {
  return new Set(
    documents.flatMap(({ nodes }) =>
      Object.values(nodes).flatMap((node) => (node?.props.text ? linesOf(node.props.text) : [])),
    ),
  );
}

/** Takes the families from the couple's own online invitation; lines still equal to a sample become blanks. */
export function readFamily(
  nodes: Record<string, OnlineNode | undefined> | undefined,
  samples: ReadonlySet<string>,
): FamilyTexts {
  const texts = Object.values(nodes ?? {})
    .filter((node): node is OnlineNode => Boolean(node && !node.hidden && node.props.text?.trim()))
    .sort((a, b) => (a.props.x ?? 0) - (b.props.x ?? 0))
    .map((node) => linesOf(node.props.text ?? ""));
  const parents = texts.filter((lines) => /^ông bà$/i.test(lines[0] ?? ""));
  const own = (lines: string[] | undefined, title: string, fallback: string) => {
    if (!lines) return fallback;
    const rest = lines.filter((line) => !/^(nhà trai|nhà gái|ông bà)$/i.test(line));
    const real = rest.filter((line) => !samples.has(line));
    if (!real.length) return fallback;
    const blanks = rest.map((line) => {
      if (!samples.has(line)) return line;
      return /^bà\s/i.test(line)
        ? "Bà [họ tên mẹ]"
        : /^ông\s/i.test(line)
          ? "Ông [họ tên cha]"
          : "";
    });
    return [title, ...blanks.filter(Boolean)].join("\n");
  };
  const find = (title: RegExp) =>
    texts.find((lines) => lines.length > 1 && title.test(lines[0] ?? ""));
  const ceremony = texts.find((lines) => /cử hành/i.test(lines[0] ?? "") && lines.length > 1);
  return {
    groom: own(find(/^nhà trai/i) ?? parents[0], "NHÀ TRAI", emptyFamily.groom),
    bride: own(find(/^nhà gái/i) ?? parents[1], "NHÀ GÁI", emptyFamily.bride),
    ceremony:
      ceremony && !ceremony.some((line) => !heading.test(line) && samples.has(line))
        ? ceremony.join("\n")
        : emptyFamily.ceremony,
  };
}

/** Hour and day of the ceremony when the couple already wrote them online, for example "09:00 · 27 / 12 / 2026". */
export function readCeremony(text: string) {
  const time = /(\d{1,2})\s*(?::|h|giờ)\s*(\d{2})?(?!\s*[/.]\s*\d)/i.exec(text);
  const date = /(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{4})/.exec(text);
  const [day, month, year] = (date?.slice(1).map(Number) ?? []) as (number | undefined)[];
  const at = day && month && year ? new Date(Date.UTC(year, month - 1, day)) : null;
  const real = at !== null && at.getUTCDate() === day && at.getUTCMonth() + 1 === month;
  return {
    time: time ? `${Number(time[1])} giờ ${time[2] ?? "00"}` : null,
    date: real && day && month && year ? { day, month, year } : null,
  };
}
