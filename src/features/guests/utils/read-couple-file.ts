import { parseCoupleSheet, parseCoupleCsv } from "./couple-import";

export function normalizeExcelPhoneCell(value: unknown): { text: string; restoredLeadingZero: boolean } {
  if (typeof value === "number" && Number.isInteger(value)) {
    const digits = String(value);
    if (/^[35789]\d{8}$/.test(digits)) {
      return { text: "0" + digits, restoredLeadingZero: true };
    }
    return { text: digits, restoredLeadingZero: false };
  }
  return {
    text: value instanceof Date ? value.toISOString() : String(value ?? ""),
    restoredLeadingZero: false,
  };
}

export async function readCoupleFile(file: File, options?: { singleReceptionOnly?: boolean }) {
  if (/\.csv$/i.test(file.name)) return parseCoupleCsv(await file.text(), options);
  const { readSheet } = await import("read-excel-file/universal");
  const data = await readSheet(await file.arrayBuffer());
  const headerRow = (data[0] ?? []).map((cell) =>
    String(cell ?? "")
      .replace(/^\uFEFF/, "")
      .normalize("NFC")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase(),
  );
  const phoneColIndex = headerRow.findIndex((h) => h === "sđt" || h === "số điện thoại");
  const width = data[0]?.length ?? 8;
  const numericPhoneLines = new Set<number>();
  const matrix = data.map((row, rowIndex) =>
    Array.from({ length: Math.max(width, row.length) }, (_, i) => {
      const value = row[i];
      if (rowIndex > 0 && i === phoneColIndex) {
        const normalized = normalizeExcelPhoneCell(value);
        if (normalized.restoredLeadingZero) numericPhoneLines.add(rowIndex + 1);
        return normalized.text;
      }
      return value instanceof Date ? value.toISOString() : String(value ?? "");
    }),
  );
  return parseCoupleSheet(matrix, { ...options, numericPhoneLines });
}
