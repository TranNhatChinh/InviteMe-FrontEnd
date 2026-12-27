import { z } from "zod";
import type { ApiClient } from "@/core/api/api-client";

export const guestSeatsSchema = z.object({
  recipientName: z.string(),
  honorific: z.string().nullable(),
  published: z.boolean(),
  seats: z.array(
    z.object({
      position: z.number().int().positive(),
      personName: z.string().nullable(),
      status: z.enum(["PENDING", "USED", "UNUSED"]),
      table: z.string().nullable(),
      seatNumber: z.number().int().nullable(),
    }),
  ),
});

export function getGuestSeats(api: ApiClient, token: string, signal?: AbortSignal) {
  return api.request(`/guest-invitations/${encodeURIComponent(token)}/seats`, {
    auth: "none",
    signal,
    schema: guestSeatsSchema,
  });
}

const canvasPointSchema = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number().nullable().optional(),
  height: z.number().nullable().optional(),
});

const canvasZoneSchema = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
});

const canvasObjectSchema = z.object({
  id: z.string(),
  type: z.string(),
  x: z.number(),
  y: z.number(),
  width: z.number().nullable().optional(),
  height: z.number().nullable().optional(),
});

export const guestSeatMapAssignmentSchema = z.object({
  position: z.number().int().positive(),
  personName: z.string().nullable(),
  status: z.enum(["PENDING", "USED", "UNUSED"]),
  tableId: z.string().nullable(),
  tableName: z.string().nullable(),
  seatNumber: z.number().int().nullable(),
});

export const guestSeatingMapTableSchema = z.object({
  id: z.string(),
  name: z.string(),
  capacity: z.number().int().positive(),
  side: z.string().nullable(),
  row: z.number().int().nullable(),
  column: z.number().int().nullable(),
  shape: z.string().default("round"),
  x: z.number().nullable(),
  y: z.number().nullable(),
  isMyTable: z.boolean(),
  mySeatNumbers: z.array(z.number().int()),
  isReserve: z.boolean().optional(),
});

export const guestSeatingMapLayoutSchema = z.object({
  splitZones: z.boolean().default(true),
  brideTablesPerRow: z.number().int().positive().default(2),
  groomTablesPerRow: z.number().int().positive().default(2),
  stage: canvasPointSchema.nullable().optional().default(null),
  zones: z.record(z.string(), canvasZoneSchema).default({}),
  objects: z.array(canvasObjectSchema).default([]),
  receptionMode: z.string().nullable().optional().default(null),
});

export const guestReceptionSeatingMapSchema = z.object({
  receptionId: z.string().nullable(),
  receptionName: z.string(),
  venueName: z.string().nullable(),
  startsAt: z.string().nullable(),
  timezone: z.string().default("Asia/Ho_Chi_Minh"),
  seats: z.array(guestSeatMapAssignmentSchema),
  tables: z.array(guestSeatingMapTableSchema),
  layout: guestSeatingMapLayoutSchema,
});

export const guestSeatingMapSchema = z.object({
  recipientName: z.string(),
  honorific: z.string().nullable(),
  published: z.boolean(),
  receptions: z.array(guestReceptionSeatingMapSchema),
});

export type GuestSeatingMap = z.infer<typeof guestSeatingMapSchema>;
export type GuestReceptionSeatingMap = z.infer<typeof guestReceptionSeatingMapSchema>;
export type GuestSeatingMapTable = z.infer<typeof guestSeatingMapTableSchema>;
export type GuestSeatMapAssignment = z.infer<typeof guestSeatMapAssignmentSchema>;

export function getGuestSeatingMap(api: ApiClient, token: string, signal?: AbortSignal) {
  return api.request(`/guest-invitations/${encodeURIComponent(token)}/seating-map`, {
    auth: "none",
    signal,
    schema: guestSeatingMapSchema,
  });
}
