/** A dark run of modules on one row. Coordinates are in modules, quiet zone included. */
export type QrRuns = { size: number; runs: { x: number; y: number; width: number }[] };

/** Reads the SVG drawn by the backend so the code can be printed as sharp vector squares. */
export function parseQrSvg(svg: string): QrRuns {
  const size = Number(/viewBox="0 0 (\d+) \d+"/.exec(svg)?.[1]);
  const runs: QrRuns["runs"] = [];
  for (const match of svg.matchAll(/M(\d+) (\d+)h1v1h-1z/g)) {
    const [x, y] = [Number(match[1]), Number(match[2])];
    const last = runs.at(-1);
    if (last && last.y === y && last.x + last.width === x) last.width += 1;
    else runs.push({ x, y, width: 1 });
  }
  if (!size || runs.length === 0) throw new Error("QR code is unreadable.");
  return { size, runs };
}
