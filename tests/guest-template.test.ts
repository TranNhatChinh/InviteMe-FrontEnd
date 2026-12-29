import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { readSheet } from "read-excel-file/universal";
import { defaultGroups } from "../src/features/guests/utils/group-catalog";
import { parseCoupleSheet } from "../src/features/guests/utils/couple-import";

const file = readFileSync(new URL("../public/templates/khach-moi.xlsx", import.meta.url));

/** Đọc một phần bên trong file .xlsx (file .xlsx là file nén zip). */
function part(name: string) {
  let at = file.readUInt32LE(file.lastIndexOf("PK\x05\x06", undefined, "latin1") + 16);
  while (file.readUInt32LE(at) === 0x02014b50) {
    const nameLength = file.readUInt16LE(at + 28);
    if (file.toString("utf8", at + 46, at + 46 + nameLength) === name) {
      const local = file.readUInt32LE(at + 42);
      const start = local + 30 + file.readUInt16LE(local + 26) + file.readUInt16LE(local + 28);
      const body = file.subarray(start, start + file.readUInt32LE(at + 20));
      const raw = file.readUInt16LE(at + 10) === 0 ? body : inflateRawSync(body);
      return raw
        .toString("utf8")
        .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
        .replace(/&quot;/g, '"')
        .replace(/&gt;/g, ">")
        .replace(/&lt;/g, "<")
        .replace(/&amp;/g, "&");
    }
    at += 46 + nameLength + file.readUInt16LE(at + 30) + file.readUInt16LE(at + 32);
  }
  throw new Error(`Không có ${name} trong file mẫu`);
}

/** Các quy tắc tô màu của một cột trên trang Khách mời. */
const colorRules = (column: string) =>
  [
    ...part("xl/worksheets/sheet1.xml").matchAll(
      new RegExp(
        `<conditionalFormatting sqref="${column}2:${column}501">(.*?)</conditionalFormatting>`,
        "gs",
      ),
    ),
  ]
    .map((match) => match[1])
    .join("");

test("the template keeps the guest list first, because the import only reads the first sheet", () => {
  const names = [...part("xl/workbook.xml").matchAll(/<sheet [^>]*name="([^"]+)"/g)].map(
    (match) => match[1],
  );
  assert.deepEqual(names, ["Khách mời", "Kiểm tra", "Hướng dẫn"]);
});

test("the check sheet already shows its result before Excel recalculates it", async () => {
  // File tải từ mạng mở ở chế độ chỉ xem: Excel hiện kết quả lưu sẵn, chưa tính lại công thức.
  const [summary, , headings, ...list] = await readSheet(new Blob([file]), "Kiểm tra");
  assert.equal(summary?.[0], "Không thấy lỗi nào, có thể đưa file lên web");
  assert.deepEqual(headings?.slice(0, 4), ["Dòng", "Họ và tên", "Phải sửa", "Nên xem lại"]);
  assert.ok(list.every((row) => row.slice(0, 4).every((cell) => !cell)));
});

test("every guest column is coloured when it has a mistake, down to the 500th guest", () => {
  for (const column of "ABCDEFGH") {
    assert.match(colorRules(column), /<formula>/, `cột ${column} chưa có quy tắc tô màu`);
  }
});

test("the template accepts exactly the wedding sides and relationships the import accepts", async () => {
  const sheet = part("xl/worksheets/sheet1.xml");
  const sides = ["Nhà gái", "Nhà trai", "Chung"];
  assert.ok(sheet.includes(`<formula1>"${sides.join(",")}"</formula1>`));
  assert.ok(sheet.includes(`<formula1>"${defaultGroups.join(",")}"</formula1>`));
  for (const side of sides) assert.ok(colorRules("F").includes(`"${side}"`), side);
  for (const group of defaultGroups) assert.ok(colorRules("G").includes(`"${group}"`), group);

  const headers = (await readSheet(new Blob([file])))[0]?.map(String) ?? [];
  const errorsOf = (side: string, group: string) =>
    parseCoupleSheet([headers, ["An", "", "", "", "", side, group, ""]])[0]?.errors ?? [
      "không đọc được dòng nào",
    ];
  for (const side of sides) assert.deepEqual(errorsOf(side, ""), []);
  for (const group of defaultGroups) assert.deepEqual(errorsOf("", group), []);
  assert.equal(errorsOf("trai", "").length, 1);
  assert.equal(errorsOf("", "bạn").length, 1);
});
