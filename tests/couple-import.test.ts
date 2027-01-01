import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  coupleHeaders,
  groupImportRow,
  importPeopleCount,
  previousGuestHeaders as guestImportHeaders,
  guestImportHeaders as namedHeaders,
  coupleCsv,
  normalizePhoneKey,
  parseCoupleCsv,
  validateCoupleRows,
} from "../src/features/guests/utils/couple-import";
const header = coupleHeaders.join(",");
test("the grouped template preserves file order and rejects invalid group codes", () => {
  const [group, separate, invalid] = parseCoupleCsv(
    coupleCsv([
      guestImportHeaders,
      ["Nhi", "", "", "", "", "", "", "", 1, "FALSE"],
      ["An", "", 3, "", "", "", "an@example.com", "", 1, "TRUE"],
      ["Mai", "", "", "", "", "", "", "", "", ""],
      ["Linh", "", "", "", "", "", "", "", "G02", ""],
    ]),
  );
  assert.equal(group?.values[0], "Nhi");
  assert.equal(group?.expected, 3);
  assert.equal(group?.people?.length, 2);
  assert.equal(group?.errors.length, 0);
  assert.equal(separate?.errors.length, 0);
  assert.match(invalid?.errors.join() ?? "", /Mã nhóm nhận chung thiệp phải là số nguyên dương/);
});
test("optional contacts allow blanks, preserve phone zero and validate provided values", () => {
  for (const [phone, email] of [
    ["", ""],
    ["0900123456", "nam@example.com"],
    ["+84 900-123-456", "nam+invite@example.com"],
  ]) {
    const [row] = validateCoupleRows([
      { line: 12, values: ["Nam", "Anh", "1", "Chung", "", phone!, "", email!] },
    ]);
    assert.deepEqual(row?.errors, []);
    assert.equal(row?.values[5], phone);
    assert.equal(row?.values[7], email);
  }
  for (const phone of ["abc", "123", "1234567890123456", "++84900123456", "=1234567"]) {
    const [row] = validateCoupleRows([
      { line: 12, values: ["Nam", "", "1", "Chung", "", phone, "", ""] },
    ]);
    assert.ok(row?.errors.some((error) => error.includes("SĐT")));
    assert.equal(row?.expected, null);
  }
  for (const email of [
    "nam",
    "nam@",
    "nam@@example.com",
    "@example.com",
    "a".repeat(250) + "@example.com",
  ]) {
    const [row] = validateCoupleRows([
      { line: 12, values: ["Nam", "", "1", "Chung", "", "", "", email] },
    ]);
    assert.ok(row?.errors.some((error) => error.includes("Email")));
  }
});
test("old eight-column CSV still imports with no email", () => {
  const [row] = parseCoupleCsv(
    "Tên người nhận,Danh xưng,Kiểu lời mời,Tổng người dự kiến,Phía khách mời,Nhóm khách,SĐT,Ghi chú\nNam,Anh,Cá nhân,1,Chung,,0900123456,",
  );
  assert.equal(row?.values[7], "");
  assert.deepEqual(row?.errors, []);
});
test("download template uses the current 8-column named guest format with valid sample rows", () => {
  const rows = parseCoupleCsv(
    readFileSync(new URL("../public/templates/khach-moi.csv", import.meta.url), "utf8"),
  );
  assert.equal(rows.length, 4);
  assert.equal(rows[0]?.groupCode, 1);
  assert.equal(rows[0]?.people?.length, 2);
  assert.equal(
    rows.reduce((sum, row) => sum + (row.expected ?? 0), 0),
    5,
  );
  assert.ok(rows.every((row) => row.errors.length === 0));
});
test("empty headcount defaults visibly to one and keeps phone leading zeros", () => {
  const [row] = parseCoupleCsv(`${header}\r\nAn,Bác,,Nhà gái,Họ hàng,0900123456,`);
  assert.equal(row?.expected, 1);
  assert.equal(row?.defaulted, true);
  assert.equal(row?.values[5], "0900123456");
});
test("quoted commas, linebreaks and escaped quotes do not create extra recipients", () => {
  const rows = parseCoupleCsv(
    `${header}\nAn,Bác,4,Nhà gái,Họ ngoại,,"Cần ghế, gần lối ra\nGọi \"\"An\"\""\nHoa,Cô,2,Nhà gái,Họ ngoại,,`,
  );
  assert.equal(rows.length, 2);
  assert.equal(rows[0]?.values[6], 'Cần ghế, gần lối ra Gọi "An"');
  assert.equal(rows[1]?.line, 4);
});
test("invalid headcounts and row shapes are not included in expected totals", () => {
  for (const value of ["0", "-2", "1.5", "2 người", "9007199254740992"]) {
    const [row] = parseCoupleCsv(`${header}\nAn,Bác,${value},Nhà gái,,,`);
    assert.equal(row?.expected, null);
    assert.ok(row?.errors.length);
  }
  assert.ok(parseCoupleCsv(`${header}\nAn,Bác,2`)[0]?.errors.length);
});
test("duplicate recipients are warned but never silently merged", () => {
  const rows = parseCoupleCsv(
    `${header}\nAn,Bác,2,Nhà gái,,0900123456,\nAn,Bác,3,Nhà gái,,0900123456,`,
  );
  assert.equal(rows.length, 2);
  assert.ok(rows[1]?.warnings.length);
  assert.equal(rows[1]?.expected, 3);
});
test("wrong templates, broken quoting and empty data are rejected", () => {
  assert.throws(() => parseCoupleCsv("Họ và tên,Vai trò\nAn,PRIMARY"));
  assert.throws(() => parseCoupleCsv(`${header}\nAn,Bác,2,Nhà gái,,,"broken`));
  assert.throws(() => parseCoupleCsv(header));
});

test("a legacy invitation type column is ignored without shifting the other fields", () => {
  const columns = [...coupleHeaders.slice(0, 2), "Kiểu lời mời", ...coupleHeaders.slice(2)];
  const [row] = parseCoupleCsv(
    coupleCsv([
      columns,
      [
        "An",
        "Bác",
        "Giá trị cũ",
        4,
        "Nhà gái",
        "Họ hàng",
        "0900123456",
        "Ghi chú",
        "an@example.com",
      ],
    ]),
  );
  assert.deepEqual(row?.errors, []);
  assert.deepEqual(row?.values, [
    "An",
    "Bác",
    "4",
    "Nhà gái",
    "Họ hàng",
    "0900123456",
    "Ghi chú",
    "an@example.com",
  ]);
});

test("a non-catalog group remains invalid instead of silently becoming OTHER", () => {
  const [row] = parseCoupleCsv(
    "Tên người nhận,Danh xưng,Tổng người dự kiến,Nhóm khách,SĐT,Ghi chú\nAn,Bác,4,Họ ngoại,,",
  );
  assert.equal(row?.expected, null);
  assert.equal(row?.values[2], "4");
  assert.equal(row?.values[3], "");
  assert.equal(row?.values[4], "Họ ngoại");
  assert.deepEqual(row?.warnings, []);
  assert.ok(row?.errors.length);
});

test("old markers have no authority, contacts stay with their owners even on reorder", () => {
  for (const flag of ["Có", ""]) {
    const [group] = parseCoupleCsv(
      coupleCsv([
        guestImportHeaders,
        ["An", "Anh", 3, "Nhà trai", "", "", "an@example.com", "", 1, flag],
        ["Mai", "Chị", "", "", "", "", "mai@example.com", "", 1, flag],
      ]),
    );
    assert.ok(group?.people);
    assert.deepEqual(group.errors, []);
    const reversed = groupImportRow(group.line, 1, [...group.people].reverse());
    assert.equal(reversed.values[0], "Mai");
    assert.equal(reversed.values[1], "Chị");
    assert.equal(reversed.values[7], "mai@example.com");
    assert.equal(reversed.expected, 3);
    assert.equal(reversed.values[3], "");
    assert.equal(reversed.people?.[1]?.values[7], "an@example.com");
  }
});
test("shared conflicts in previous templates cannot silently discard data", () => {
  const [group] = parseCoupleCsv(
    coupleCsv([
      guestImportHeaders,
      ["An", "Anh", 3, "Nhà trai", "", "", "", "", 1, "Có"],
      ["Mai", "Chị", 2, "Nhà gái", "", "", "", "", 1, ""],
    ]),
  );
  assert.doesNotMatch(group?.errors.join(" ") ?? "", /Phía khách mời/);
  assert.match(group?.errors.join(" ") ?? "", /Tổng số/);
});
test("blank optional fields are quiet and the count covers everyone named", () => {
  const [solo, family] = parseCoupleCsv(
    coupleCsv([
      guestImportHeaders,
      ["An"],
      ["Minh", "", "", "", "", "", "", "", 1, "Có"],
      ["Lan", "", "", "", "", "", "", "", 1, ""],
      ["Nam", "", "", "", "", "", "", "", 1, ""],
    ]),
  );
  assert.ok(solo && family);
  for (const row of [solo, family]) {
    assert.deepEqual(row.errors, []);
    assert.deepEqual(row.warnings, []);
    assert.equal(row.defaulted, true);
  }
  assert.equal(importPeopleCount(solo, 2), 2);
  assert.equal(importPeopleCount(family, 2), 3);
  assert.equal(importPeopleCount(family, 4), 4);
  for (const count of [1, 11, 12, 13]) {
    const [row] = parseCoupleCsv(coupleCsv([guestImportHeaders, ["An", "", count]]));
    assert.ok(row);
    assert.equal(row.errors.length === 0, count <= 12);
    if (count <= 12) assert.equal(importPeopleCount(row, 2), count);
  }
});

test("the previous template requires ten headers in their original order", () => {
  assert.deepEqual(guestImportHeaders, [
    "Họ và tên",
    "Danh xưng",
    "Tổng số người được mời",
    "Phía khách mời",
    "Mối quan hệ",
    "SĐT",
    "Email",
    "Ghi chú",
    "Mã nhóm nhận chung thiệp",
    "Người nhận thiệp",
  ]);
  for (const headers of [guestImportHeaders.slice(0, 9), [...guestImportHeaders].reverse()]) {
    assert.throws(() => parseCoupleCsv(coupleCsv([headers, ["An"]])));
  }
});

test("named import uses named guests only and preserves individual fields after sorting", () => {
  const a = ["Mai", "Chị", "", "mai@example.test", "101", "", "Bạn bè", ""];
  const b = ["An", "Anh", "0900001234", "an@example.test", "101", "Nhà trai", "Bạn bè", "Gần cửa"];
  for (const pair of [
    [a, b],
    [b, a],
  ]) {
    const [row, solo] = parseCoupleCsv(coupleCsv([namedHeaders, ...pair, ["Khoa"]]));
    assert.ok(row && solo);
    assert.deepEqual(row.errors, []);
    assert.deepEqual(row.warnings, []);
    assert.equal(importPeopleCount(row, 5), 2);
    assert.equal(importPeopleCount(solo, 5), 1);
    assert.deepEqual(
      row.people?.find((p) => p.values[0] === "An")?.values.filter((_, i) => [3, 4, 6].includes(i)),
      ["Nhà trai", "Bạn bè", "Gần cửa"],
    );
    assert.equal(row.people?.find((p) => p.values[0] === "An")?.values[5], "0900001234");
    assert.ok(row.people?.every((p) => !("representative" in p)));
    assert.equal(row.people?.find((p) => p.values[0] === "Mai")?.values[1], "Chị");
  }
});
test("different sides and relationships within one invitation are valid", () => {
  const rows = parseCoupleCsv(
    coupleCsv([
      namedHeaders,
      ["Mai", "", "", "", "5", "Nhà gái", "Đồng nghiệp", "Vegan"],
      ["An", "", "", "", "5", "Nhà trai"],
    ]),
  );
  assert.deepEqual(rows[0]?.errors, []);
  assert.equal(rows[0]?.people?.[0]?.values[6], "Vegan");
  assert.equal(rows[0]?.people?.[1]?.values[6], "");
});

test("duplicate members with same name and phone/email inside one group are rejected", () => {
  const dupPhone = parseCoupleCsv(
    coupleCsv([
      namedHeaders,
      ["Nguyễn Văn An", "Anh", "0901234567", "an@example.com", "10", "Nhà trai", "Bạn bè", ""],
      ["Nguyễn Văn An", "Anh", "+84901234567", "", "10", "Nhà trai", "Bạn bè", ""],
    ]),
  );
  assert.equal(dupPhone.length, 1);
  assert.ok(dupPhone[0]?.errors.some((e) => e.includes("Dòng 3") && e.includes("dòng 2")));
  assert.equal(dupPhone[0]?.expected, null);

  const dupEmail = parseCoupleCsv(
    coupleCsv([
      namedHeaders,
      ["Nguyễn Văn An", "Anh", "", "AN@example.com", "11", "Nhà trai", "Bạn bè", ""],
      ["Nguyễn Văn An", "Anh", "", "an@example.com", "11", "Nhà trai", "Bạn bè", ""],
    ]),
  );
  assert.ok(dupEmail[0]?.errors.some((e) => e.includes("Dòng 3") && e.includes("dòng 2")));
});

test("different members sharing a phone or email inside one group are still allowed", () => {
  const rows = parseCoupleCsv(
    coupleCsv([
      namedHeaders,
      ["Nguyễn Văn An", "Anh", "0901234567", "house@example.com", "12", "Nhà trai", "Bạn bè", ""],
      ["Trần Thị Mai", "Chị", "0901234567", "house@example.com", "12", "Nhà trai", "Bạn bè", ""],
    ]),
  );
  assert.deepEqual(rows[0]?.errors, []);
});

test("same name inside one group without phone/email triggers a warning", () => {
  const rows = parseCoupleCsv(
    coupleCsv([
      namedHeaders,
      ["Vũ Lan Anh", "Chị", "", "", "20", "Nhà gái", "Gia đình", ""],
      ["Vũ Lan Anh", "Chị", "", "", "20", "Nhà gái", "Gia đình", ""],
    ]),
  );
  assert.deepEqual(rows[0]?.errors, []);
  assert.ok(rows[0]?.warnings.some((w) => w.includes("Dòng 2") && w.includes("dòng 3")));
});

test("normalizePhoneKey matches backend rules for VN mobile, 0084, 840, and landlines", () => {
  for (const phone of [
    "0912 345 678",
    "912345678",
    "+84912345678",
    "84912345678",
    "0084912345678",
    "+84 0912 345 678",
  ]) {
    assert.equal(normalizePhoneKey(phone), "+84912345678");
  }
  for (const phone of ["028 3823 4567", "+842838234567", "00842838234567"]) {
    assert.equal(normalizePhoneKey(phone), "+842838234567");
  }
  assert.equal(normalizePhoneKey("old invalid contact"), "");
});
