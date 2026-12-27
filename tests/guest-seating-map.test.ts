import assert from "node:assert/strict";
import test from "node:test";
import type { ApiClient } from "@/core/api/api-client";
import { getGuestSeatingMap, guestSeatingMapSchema } from "@/features/rsvp";
import {
  buildTableWayfindingHint,
  computeGuestFloorScene,
  seatPositionsForShape,
  type GuestMapReception,
} from "@/shared/lib/guest-seating-map";

test("getGuestSeatingMap requests anonymous seating-map endpoint and parses response", async () => {
  let captured: { path: string; options: Record<string, unknown> } | undefined;
  const api = {
    request: async (path: string, options: Record<string, unknown>) => {
      captured = { path, options };
      return guestSeatingMapSchema.parse({
        recipientName: "Nguyễn Văn An",
        honorific: "Bác",
        published: true,
        receptions: [
          {
            receptionId: "rec-1",
            receptionName: "Tiệc nhà trai",
            venueName: "White Palace",
            startsAt: "2026-12-20T11:00:00Z",
            timezone: "Asia/Ho_Chi_Minh",
            seats: [
              {
                position: 1,
                personName: "Nguyễn Văn An",
                status: "USED",
                tableId: "t-1",
                tableName: "Bàn 01",
                seatNumber: 2,
              },
            ],
            tables: [
              {
                id: "t-1",
                name: "Bàn 01",
                capacity: 10,
                side: "GROOM",
                row: 1,
                column: 1,
                shape: "round",
                x: 300,
                y: 260,
                isMyTable: true,
                mySeatNumbers: [2],
              },
            ],
            layout: {
              splitZones: true,
              brideTablesPerRow: 2,
              groomTablesPerRow: 2,
              stage: { x: 400, y: 40, width: 320, height: 80 },
              zones: {},
              objects: [{ id: "e-1", type: "entrance", x: 420, y: 780 }],
            },
          },
        ],
      });
    },
  } as unknown as ApiClient;

  const result = await getGuestSeatingMap(api, "abc/123");
  assert.equal(captured?.path, "/guest-invitations/abc%2F123/seating-map");
  assert.equal(captured?.options.auth, "none");
  assert.equal(result.published, true);
  assert.equal(result.receptions[0]?.tables[0]?.isMyTable, true);
});

test("computeGuestFloorScene positions saved CanvasLayout tables and falls back cleanly to grid slots", () => {
  const reception: GuestMapReception = {
    receptionId: "rec-1",
    receptionName: "Tiệc chung",
    venueName: "Gem Center",
    startsAt: null,
    timezone: "Asia/Ho_Chi_Minh",
    seats: [],
    tables: [
      {
        id: "t-canvas",
        name: "Bàn 01",
        capacity: 10,
        side: "BRIDE",
        row: 1,
        column: 1,
        shape: "round",
        x: 200,
        y: 300,
        isMyTable: false,
        mySeatNumbers: [],
      },
      {
        id: "t-grid",
        name: "Bàn 02",
        capacity: 10,
        side: "GROOM",
        row: 2,
        column: 1,
        shape: "twoSided",
        x: null,
        y: null,
        isMyTable: true,
        mySeatNumbers: [4],
      },
    ],
    layout: {
      splitZones: true,
      brideTablesPerRow: 2,
      groomTablesPerRow: 2,
      stage: null,
      zones: {},
      objects: [],
    },
  };

  const scene = computeGuestFloorScene(reception);
  assert.equal(scene.tables.length, 2);
  const canvasTable = scene.tables.find((t) => t.id === "t-canvas");
  const gridTable = scene.tables.find((t) => t.id === "t-grid");
  assert.ok(canvasTable && gridTable);
  assert.equal(canvasTable.cx, 200 + canvasTable.width / 2);
  assert.ok(gridTable.cx > canvasTable.cx);
  assert.ok(scene.bounds.width >= 480);

  const hintVi = buildTableWayfindingHint(gridTable, scene, "vi");
  const hintEn = buildTableWayfindingHint(gridTable, scene, "en");
  assert.match(hintVi, /Bàn 02/);
  assert.match(hintVi, /Khu Nhà trai/);
  assert.match(hintVi, /Hàng 2/);
  assert.match(hintEn, /Groom's side/);
  assert.match(hintEn, /Row 2/);
});

test("seatPositionsForShape generates deterministic seat numbers for round, twoSided, and fourSided tables", () => {
  for (const shape of ["round", "twoSided", "fourSided"]) {
    const seats = seatPositionsForShape(shape, 10);
    assert.equal(seats.length, 10);
    assert.deepEqual(
      seats.map((s) => s.seatNumber),
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    );
  }
  // Verify fourSided seat layout matches SeatingCanvas tableSeatPoint 1:1 (top row, bottom row, left/right ends).
  const fourSided = seatPositionsForShape("fourSided", 10);
  assert.ok(fourSided.slice(0, 4).every((s) => s.y < 0));
  assert.ok(fourSided.slice(4, 8).every((s) => s.y > 0));
  assert.equal(fourSided[8]?.y, 0);
  assert.ok((fourSided[8]?.x ?? 0) < 0);
  assert.equal(fourSided[9]?.y, 0);
  assert.ok((fourSided[9]?.x ?? 0) > 0);
});

test("computeGuestFloorScene keeps Bride/Groom separated in JOINT mode even when splitZones is false and derives aisle/zones", () => {
  const reception: GuestMapReception = {
    receptionId: "rec-joint",
    receptionName: "Lễ Thành Hôn",
    venueName: null,
    startsAt: null,
    timezone: "Asia/Ho_Chi_Minh",
    seats: [],
    tables: [
      {
        id: "g1",
        name: "G01",
        capacity: 10,
        side: "BRIDE",
        row: 1,
        column: 1,
        shape: "round",
        x: null,
        y: null,
        isMyTable: false,
        mySeatNumbers: [],
      },
      {
        id: "t1",
        name: "T01",
        capacity: 10,
        side: "GROOM",
        row: 1,
        column: 1,
        shape: "round",
        x: null,
        y: null,
        isMyTable: true,
        mySeatNumbers: [1],
      },
    ],
    layout: {
      splitZones: false,
      brideTablesPerRow: 2,
      groomTablesPerRow: 2,
      stage: null,
      zones: {},
      objects: [{ id: "st-1", type: "stage", x: 350, y: 48, width: 250, height: 120 }],
      receptionMode: "JOINT",
    },
  };

  const scene = computeGuestFloorScene(reception);
  const bride = scene.tables.find((t) => t.id === "g1");
  const groom = scene.tables.find((t) => t.id === "t1");
  assert.ok(bride && groom);
  // Bride and Groom tables at row 1, col 1 MUST NOT overlap
  assert.ok(groom.cx - bride.cx >= 600);
  assert.equal(bride.cy, groom.cy);
  // Central aisle and both side zones are auto-derived
  assert.ok(scene.aisle !== null);
  assert.equal(scene.zones.length, 2);
  // Embedded stage object is promoted to scene.stage without duplicating in scene.objects
  assert.equal(scene.stage.x, 350);
  assert.equal(scene.stage.height, 120);
  assert.equal(scene.objects.length, 0);
});
