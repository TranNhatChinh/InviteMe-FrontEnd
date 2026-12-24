const MAX_SEGMENT_LENGTH = 80;
const ZIP_VERSION_20 = 20;
const ZIP_UTF8_FLAG = 0x0800;
const ZIP_STORE_METHOD = 0;
const LOCAL_FILE_HEADER_SIGNATURE = 0x04034b50;
const CENTRAL_DIR_HEADER_SIGNATURE = 0x02014b50;
const END_OF_CENTRAL_DIR_SIGNATURE = 0x06054b50;

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let bit = 0; bit < 8; bit++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function stripVietnameseDiacritics(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replaceAll("Đ", "D")
    .replaceAll("đ", "d");
}

export function sanitizeArchiveSegment(value: string, fallback = "Thiep-moi-QR"): string {
  const cleaned = stripVietnameseDiacritics(value)
    .replace(/[/\\:*?"<>|\u0000-\u001f\u007f]+/g, "-")
    .replace(/\.\.+/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, MAX_SEGMENT_LENGTH)
    .replace(/^[-.]+|[-.]+$/g, "");

  return cleaned.length > 0 ? cleaned : fallback;
}

export function formatCardFileName(
  index: number,
  total: number,
  honorific: string | null | undefined,
  recipientName: string,
): string {
  const digits = Math.max(3, String(Math.max(1, Math.trunc(total))).length);
  const padded = String(Math.max(1, Math.trunc(index) + 1)).padStart(digits, "0");

  const cleanHonorific = honorific?.trim() ?? "";
  const cleanRecipient = recipientName.trim();
  const fullLabel =
    cleanHonorific && cleanRecipient
      ? `${cleanHonorific} ${cleanRecipient}`
      : cleanHonorific || cleanRecipient;

  const slug = sanitizeArchiveSegment(fullLabel, "Khach-moi");
  return `${padded}-${slug}.png`;
}

export function formatCardPageFileName(
  index: number,
  total: number,
  honorific: string | null | undefined,
  recipientName: string,
  suffix: string,
): string {
  const digits = Math.max(3, String(Math.max(1, Math.trunc(total))).length);
  const padded = String(Math.max(1, Math.trunc(index) + 1)).padStart(digits, "0");

  const cleanHonorific = honorific?.trim() ?? "";
  const cleanRecipient = recipientName.trim();
  const fullLabel =
    cleanHonorific && cleanRecipient
      ? `${cleanHonorific} ${cleanRecipient}`
      : cleanHonorific || cleanRecipient;

  const slug = sanitizeArchiveSegment(fullLabel, "Khach-moi");
  const safeSuffix = sanitizeArchiveSegment(suffix, "trang");
  return `${padded}-${slug}-${safeSuffix}.png`;
}

export const SHARED_FRONT_CARD_FILE_NAME = "00-mat-truoc-thiep.png";

export function formatSharedFrontCardFileName(): string {
  return SHARED_FRONT_CARD_FILE_NAME;
}

export function formatSharedArtworkFileName(pageNumber: number, totalPages: number): string {
  const digits = Math.max(2, String(Math.max(1, Math.trunc(totalPages))).length);
  const padded = String(Math.max(1, Math.trunc(pageNumber))).padStart(digits, "0");
  return `00-thiep-goc-trang-${padded}.png`;
}

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    const tableValue = CRC32_TABLE[(crc ^ byte) & 0xff] ?? 0;
    crc = (crc >>> 8) ^ tableValue;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function sanitizeZipFileName(rawName: string): string {
  const cleaned = rawName
    .replace(/[/\\:*?"<>|\u0000-\u001f\u007f]+/g, "-")
    .replace(/\.\.+/g, "-")
    .trim()
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "");
  return cleaned.length > 0 ? cleaned : "card.png";
}

function deduplicateFileName(fileName: string, seenLowerNames: Set<string>): string {
  const initialLower = fileName.toLowerCase();
  if (!seenLowerNames.has(initialLower)) {
    seenLowerNames.add(initialLower);
    return fileName;
  }

  const dotIndex = fileName.lastIndexOf(".");
  const stem = dotIndex > 0 ? fileName.slice(0, dotIndex) : fileName;
  const extension = dotIndex > 0 ? fileName.slice(dotIndex) : "";

  let counter = 2;
  while (true) {
    const candidate = `${stem}-${counter}${extension}`;
    const candidateLower = candidate.toLowerCase();
    if (!seenLowerNames.has(candidateLower)) {
      seenLowerNames.add(candidateLower);
      return candidate;
    }
    counter += 1;
  }
}

function toDosTimestamp(input?: Date): { dosTime: number; dosDate: number } {
  const validDate = input && !Number.isNaN(input.getTime()) ? input : new Date();
  const year = Math.min(2107, Math.max(1980, validDate.getFullYear()));
  const month = validDate.getMonth() + 1;
  const day = validDate.getDate();
  const hours = validDate.getHours();
  const minutes = validDate.getMinutes();
  const seconds = Math.floor(validDate.getSeconds() / 2);

  const dosTime = ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | (seconds & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);
  return { dosTime, dosDate };
}

export function buildFolderZip(
  folderName: string,
  files: ReadonlyArray<{ name: string; data: Uint8Array }>,
  now?: Date,
): Uint8Array {
  if (files.length > 0xffff) {
    throw new RangeError("Standard PKZIP archive supports at most 65535 entries.");
  }

  const safeFolder = sanitizeArchiveSegment(folderName, "Thiep-moi-QR");
  const encoder = new TextEncoder();
  const { dosTime, dosDate } = toDosTimestamp(now);
  const seenLowerNames = new Set<string>();

  type PreparedEntry = {
    pathBytes: Uint8Array;
    data: Uint8Array;
    crc: number;
    localHeaderOffset: number;
  };

  const prepared: PreparedEntry[] = [];
  let localSectionBytes = 0;
  let centralDirectoryBytes = 0;

  for (const file of files) {
    const safeFileName = deduplicateFileName(sanitizeZipFileName(file.name), seenLowerNames);
    const pathBytes = encoder.encode(`${safeFolder}/${safeFileName}`);
    const entryCrc = crc32(file.data);
    prepared.push({
      pathBytes,
      data: file.data,
      crc: entryCrc,
      localHeaderOffset: localSectionBytes,
    });
    localSectionBytes += 30 + pathBytes.byteLength + file.data.byteLength;
    centralDirectoryBytes += 46 + pathBytes.byteLength;
  }

  const totalBytes = localSectionBytes + centralDirectoryBytes + 22;
  const output = new Uint8Array(totalBytes);
  const view = new DataView(output.buffer, output.byteOffset, output.byteLength);

  let offset = 0;
  for (const entry of prepared) {
    view.setUint32(offset, LOCAL_FILE_HEADER_SIGNATURE, true);
    view.setUint16(offset + 4, ZIP_VERSION_20, true);
    view.setUint16(offset + 6, ZIP_UTF8_FLAG, true);
    view.setUint16(offset + 8, ZIP_STORE_METHOD, true);
    view.setUint16(offset + 10, dosTime, true);
    view.setUint16(offset + 12, dosDate, true);
    view.setUint32(offset + 14, entry.crc, true);
    view.setUint32(offset + 18, entry.data.byteLength, true);
    view.setUint32(offset + 22, entry.data.byteLength, true);
    view.setUint16(offset + 26, entry.pathBytes.byteLength, true);
    view.setUint16(offset + 28, 0, true);
    offset += 30;

    output.set(entry.pathBytes, offset);
    offset += entry.pathBytes.byteLength;

    output.set(entry.data, offset);
    offset += entry.data.byteLength;
  }

  const centralDirectoryStart = offset;
  for (const entry of prepared) {
    view.setUint32(offset, CENTRAL_DIR_HEADER_SIGNATURE, true);
    view.setUint16(offset + 4, ZIP_VERSION_20, true);
    view.setUint16(offset + 6, ZIP_VERSION_20, true);
    view.setUint16(offset + 8, ZIP_UTF8_FLAG, true);
    view.setUint16(offset + 10, ZIP_STORE_METHOD, true);
    view.setUint16(offset + 12, dosTime, true);
    view.setUint16(offset + 14, dosDate, true);
    view.setUint32(offset + 16, entry.crc, true);
    view.setUint32(offset + 20, entry.data.byteLength, true);
    view.setUint32(offset + 24, entry.data.byteLength, true);
    view.setUint16(offset + 28, entry.pathBytes.byteLength, true);
    view.setUint16(offset + 30, 0, true);
    view.setUint16(offset + 32, 0, true);
    view.setUint16(offset + 34, 0, true);
    view.setUint16(offset + 36, 0, true);
    view.setUint32(offset + 38, 0, true);
    view.setUint32(offset + 42, entry.localHeaderOffset, true);
    offset += 46;

    output.set(entry.pathBytes, offset);
    offset += entry.pathBytes.byteLength;
  }

  view.setUint32(offset, END_OF_CENTRAL_DIR_SIGNATURE, true);
  view.setUint16(offset + 4, 0, true);
  view.setUint16(offset + 6, 0, true);
  view.setUint16(offset + 8, prepared.length, true);
  view.setUint16(offset + 10, prepared.length, true);
  view.setUint32(offset + 12, centralDirectoryBytes, true);
  view.setUint32(offset + 16, centralDirectoryStart, true);
  view.setUint16(offset + 20, 0, true);

  return output;
}

export const PRINTED_CARDS_MANIFEST_FILE_NAME = "danh-sach-in.csv";

export type PrintedCardManifestEntry = {
  index: number;
  honorific: string | null | undefined;
  recipientName: string;
  groupLabel: string;
  expectedPeople: number;
  onlineSent: boolean;
  handDelivered: boolean;
  fileName: string;
  invitationUrl: string;
};

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

export function buildPrintedCardsCsvManifest(
  entries: ReadonlyArray<PrintedCardManifestEntry>,
): Uint8Array {
  const header = [
    "STT",
    "Danh xưng",
    "Tên khách mời",
    "Nhóm",
    "Số suất",
    "Đã gửi Online",
    "Đã trao tay",
    "Tên file ảnh",
    "Link thiệp mời",
  ];
  const lines = [
    header.map(escapeCsvCell).join(","),
    ...entries.map((entry) =>
      [
        String(entry.index),
        entry.honorific?.trim() ?? "",
        entry.recipientName.trim(),
        entry.groupLabel,
        String(entry.expectedPeople),
        entry.onlineSent ? "Có" : "Chưa",
        entry.handDelivered ? "Có" : "Chưa",
        entry.fileName,
        entry.invitationUrl,
      ]
        .map(escapeCsvCell)
        .join(","),
    ),
  ];
  const utf8Bom = new Uint8Array([0xef, 0xbb, 0xbf]);
  const bodyBytes = new TextEncoder().encode(lines.join("\r\n") + "\r\n");
  const combined = new Uint8Array(utf8Bom.byteLength + bodyBytes.byteLength);
  combined.set(utf8Bom, 0);
  combined.set(bodyBytes, utf8Bom.byteLength);
  return combined;
}
