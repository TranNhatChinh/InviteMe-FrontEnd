import test from "node:test";
import assert from "node:assert/strict";
import { exportGiftsExcel } from "../src/features/gifts/api/gifts.api";
import { exportCheckInsExcel } from "../src/features/guests/api/check-in-summary.api";

test("gift and check-in Excel export helpers call expected endpoints", async () => {
  const seen: string[] = [];
  const fakeApi = {
    download: async (path: string) => {
      seen.push(path);
      return new Blob(["ok"]);
    },
  } as unknown as Parameters<typeof exportGiftsExcel>[0];

  await exportGiftsExcel(fakeApi, "wedding-1", { search: "Bác Tư", status: "PAID" });
  await exportCheckInsExcel(fakeApi, "wedding-1", "groom-1");
  await exportCheckInsExcel(fakeApi, "wedding-1");

  assert.deepEqual(seen, [
    "/weddings/wedding-1/gifts/export.xlsx?status=PAID&search=B%C3%A1c+T%C6%B0",
    "/weddings/wedding-1/receptions/groom-1/guest-planning/check-ins/export.xlsx",
    "/weddings/wedding-1/guest-planning/check-ins/export.xlsx",
  ]);
});
