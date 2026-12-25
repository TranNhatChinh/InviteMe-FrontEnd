import { MM_PER_PT } from "./geometry";

export const MIN_TEXT_PT = 8;
export type FittedText = { lines: string[]; sizePt: number; overflow: boolean };
/** Width in mm of a text set at 1 mm font size. */
export type MeasureText = (text: string) => number;

function wrap(text: string, maxWidth: number, measure: (text: string) => number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && measure(next) > maxWidth) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
  }
  return lines;
}

/**
 * Wraps text into a box. With `shrink`, the size goes down to 8 pt until everything fits. Text is never cut:
 * whatever still does not fit is reported through `overflow`.
 */
export function fitText(
  text: string,
  box: { width: number; height: number },
  options: { sizePt: number; lineHeight: number; shrink: boolean },
  measure: MeasureText,
): FittedText {
  const attempt = (sizePt: number): FittedText => {
    const sizeMm = sizePt * MM_PER_PT;
    const width = (value: string) => measure(value) * sizeMm;
    const lines = wrap(text, box.width, width);
    const tooWide = lines.some((line) => width(line) > box.width + 0.05);
    const tooTall = lines.length * sizeMm * options.lineHeight > box.height + 0.05;
    return { lines, sizePt, overflow: tooWide || tooTall };
  };
  let result = attempt(options.sizePt);
  if (!options.shrink) return result;
  for (let size = options.sizePt - 0.5; result.overflow && size >= MIN_TEXT_PT; size -= 0.5)
    result = attempt(size);
  return result;
}
