import { test } from "node:test";
import assert from "node:assert/strict";
import { namesPrintedBare } from "../src/shared/api/print-design";

const guest = (
  id: string,
  recipientName: string,
  honorific: string | null,
  missingHonorific?: boolean,
) => ({ id, recipientName, honorific, recipientLabel: "", wordingContent: "", missingHonorific });

test("only a guest whose card shows a bare name is asked for an honorific", () => {
  const guests = [
    guest("couple", "cô Cao Thị Tuyết & chú Dương Văn Bình", null, false),
    guest("household", "Gia đình bác Liên", null, false),
    guest("half", "anh Phan Quốc Bảo & Lý Mỹ Duyên", null, true),
    guest("bare", "Đặng Minh Khoa", null, true),
    guest("elder", "Bùi Ngọc Sơn", "Bác", false),
  ];
  const all = guests.map((item) => item.id);
  assert.deepEqual(namesPrintedBare(guests, all), [
    "anh Phan Quốc Bảo & Lý Mỹ Duyên",
    "Đặng Minh Khoa",
  ]);
  assert.deepEqual(namesPrintedBare(guests, ["couple", "bare"]), ["Đặng Minh Khoa"]);
  assert.deepEqual(namesPrintedBare(guests, []), []);
});

test("a server that does not tell yet is still judged by the honorific", () => {
  const guests = [guest("a", "Khoa", " "), guest("b", "Sơn", "Anh")];
  assert.deepEqual(namesPrintedBare(guests, ["a", "b"]), ["Khoa"]);
});
