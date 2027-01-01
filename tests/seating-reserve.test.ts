import assert from "node:assert/strict";
import { test } from "node:test";
import {
  readWholeNumber,
  seatingActiveCapacity,
  seatingReservePlan,
} from "../src/features/guests/utils/seating-reserve";

function plan(capacities: number[], assigned = 0) {
  return {
    tables: capacities.map((capacity, index) => ({
      id: String(index),
      name: String(index),
      capacity,
    })),
    assignments: Array.from({ length: assigned }, (_, index) => ({
      guestId: String(index),
      tableId: String(Math.floor(index / 10)),
      seatNumber: (index % 10) + 1,
    })),
  };
}

test("uses actual tables, including empty tables, and caps the reserve by available whole tables", () => {
  const estimate = seatingReservePlan(plan(Array(32).fill(10), 275), 350, 10, null);
  assert.deepEqual(estimate, {
    mainTables: 32,
    mainSeats: 320,
    assigned: 275,
    emptySeats: 45,
    suggested: 4,
    maximum: 3,
    recommended: 3,
    reserveTables: 3,
    reserveSeats: 30,
    totalTables: 35,
    totalSeats: 350,
  });
});

test("supports mixed sizes, optional venue capacity and explicit overrides above capacity", () => {
  assert.equal(seatingReservePlan(plan([8, 10, 12]), null, 12, null).totalSeats, 42);
  const override = seatingReservePlan(plan([8, 10, 12]), 40, 8, 2);
  assert.equal(override.maximum, 1);
  assert.equal(override.totalSeats, 46);
  assert.equal(seatingReservePlan(plan([8, 10, 12]), 40, 8, 0).totalSeats, 30);
});

test("a main plan that already exceeds the venue still reports its actual seats", () => {
  const estimate = seatingReservePlan(plan(Array(36).fill(10)), 350, 10, null);
  assert.equal(estimate.maximum, 0);
  assert.equal(estimate.reserveTables, 0);
  assert.equal(estimate.totalSeats, 360);
  assert.equal(seatingReservePlan(plan([]), null, 10, null).reserveTables, 0);
});

test("rejects malformed, fractional, negative and unsafe inputs", () => {
  assert.equal(readWholeNumber(" 350 ", 1), 350);
  assert.equal(readWholeNumber("0", 0), 0);
  for (const text of ["", "0", "-2", "2.5", "1e3", "9007199254740992"]) {
    assert.equal(readWholeNumber(text, 1), null);
  }
});

test("ignores assignments on reserve tables so main empty seats never go negative", () => {
  const mainOnly = plan(Array(10).fill(10), 100);
  const withReserveGuest = {
    tables: mainOnly.tables,
    assignments: [
      ...mainOnly.assignments,
      { guestId: "extra-1", tableId: "reserve-1", seatNumber: 1 },
    ],
  };
  const estimate = seatingReservePlan(withReserveGuest, null, 10, 2);
  assert.equal(estimate.mainSeats, 100);
  assert.equal(estimate.assigned, 100);
  assert.equal(estimate.emptySeats, 0);
});

test("seatingActiveCapacity counts opened reserve tables and walk-ins without negative seats", () => {
  const baseTables = Array.from({ length: 10 }, (_, index) => ({
    id: `m-${index}`,
    name: `T${index + 1}`,
    capacity: 10,
    isReserve: false,
  }));
  const reserveTables = [
    { id: "r-1", name: "DP 01", capacity: 10, isReserve: true, reserveOpenedAt: "2026-01-01T10:00:00Z" },
    { id: "r-2", name: "DP 02", capacity: 10, isReserve: true, reserveOpenedAt: null },
  ];
  const assignments = [
    ...Array.from({ length: 100 }, (_, i) => ({
      guestId: `p-${i}`,
      tableId: `m-${Math.floor(i / 10)}`,
      seatNumber: (i % 10) + 1,
    })),
    { guestId: "p-100", tableId: "r-1", seatNumber: 1 },
  ];
  const active = seatingActiveCapacity({
    tables: [...baseTables, ...reserveTables],
    assignments,
    arrivalSeats: [{ arrivalId: "a-1", guestName: "Khách vãng lai", tableId: "r-1", seatNumber: 2 }],
  });
  assert.deepEqual(active, {
    mainTables: 10,
    mainSeats: 100,
    reserveTables: 2,
    openedReserveTables: 1,
    activeSeats: 110,
    totalOccupied: 102,
    emptySeats: 8,
  });
});
