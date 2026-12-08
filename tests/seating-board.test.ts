import test from "node:test";
import assert from "node:assert/strict";
import { sideSlots, nextSeatingTableNumber } from "../src/features/guests/utils/seating-layout";

test("both zones can share the same row count without moving existing slots", () => {
  const tables = [
    { id: "t", name: "T01", capacity: 10, side: "GROOM" as const, row: 3, column: 2 },
  ];
  const bride = sideSlots(tables, "BRIDE", 2, 4),
    groom = sideSlots(tables, "GROOM", 2, 4);
  assert.equal(bride.length, 8);
  assert.equal(groom.length, 8);
  assert.equal(groom[5]?.table?.id, "t");
  assert.equal(bride[5]?.table, undefined);
});

test("default table numbers avoid existing names and reuse available numbers", () => {
  const table = (name: string) => ({ id: name, name, capacity: 10 });
  assert.equal(nextSeatingTableNumber([]), 1);
  assert.equal(nextSeatingTableNumber([table("Bàn 1"), table("Bàn 3")]), 2);
  assert.equal(
    nextSeatingTableNumber([table("Bàn 01"), table("Table 2"), table("T03"), table("G01")]),
    4,
  );
  assert.equal(nextSeatingTableNumber([table("Gia đình"), table("Bàn 1")]), 2);
});
