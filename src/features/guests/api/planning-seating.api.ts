import { z } from "zod";
import type { ApiClient } from "@/core/api/api-client";
import { planningGuestSchema } from "./planning.api";
import { groupKind } from "@/shared/lib/planning-groups";

export const defaultPositionPriority = [
  "FAMILY",
  "VIP",
  "RELATIVES",
  "PARTNERS",
  "COLLEAGUES",
  "FRIENDS",
  "NEIGHBORS",
  "OTHER",
] as const satisfies readonly z.infer<typeof groupKind>[];
const positionPrioritySchema = z
  .array(groupKind)
  .length(groupKind.options.length)
  .refine((groups) => new Set(groups).size === groupKind.options.length);
export type PositionPriority = z.infer<typeof positionPrioritySchema>;

const canvasPoint = z.object({ x: z.number(), y: z.number() });
const canvasSizedPoint = canvasPoint
  .extend({
    width: z.number().positive().max(1000000).nullish(),
    height: z.number().positive().max(1000000).nullish(),
  })
  .refine((point) => (point.width == null) === (point.height == null));
export const tableShapeSchema = z.enum(["round", "twoSided", "fourSided"]);
export type TableShape = z.infer<typeof tableShapeSchema>;
const canvasZone = canvasPoint.extend({
  width: z.number().positive(),
  height: z.number().positive(),
});
const canvasLayoutSchema = z.object({
  receptionMode: z.enum(["JOINT", "GROOM", "BRIDE"]).nullish(),
  splitZones: z.boolean(),
  tables: z.record(
    z.string(),
    canvasPoint.extend({
      outsideZone: z.boolean().optional(),
      side: z.enum(["BRIDE", "GROOM"]).nullish(),
      shape: tableShapeSchema.nullish(),
    }),
  ),
  zones: z.object({ BRIDE: canvasZone.optional(), GROOM: canvasZone.optional() }),
  stage: canvasSizedPoint.nullable(),
  objects: z.array(
    canvasSizedPoint.safeExtend({
      id: z.string(),
      type: z.enum(["danceFloor", "giftTable", "entrance", "aisle", "stage"]),
    }),
  ),
});
export type CanvasLayout = z.infer<typeof canvasLayoutSchema>;

export const seatingPlanSchema = z.object({
  weddingId: z.string(),
  canvasLayout: canvasLayoutSchema.nullish(),
  version: z.number().int(),
  brideTablesPerRow: z.number().int().min(1).max(4).optional(),
  groomTablesPerRow: z.number().int().min(1).max(4).optional(),
  positionPriority: positionPrioritySchema.optional(),
  tables: z.array(
    z
      .object({
        id: z.string(),
        name: z.string(),
        capacity: z.number().int(),
        isReserve: z.boolean().optional(),
        reserveOpenedAt: z.string().nullish(),
        isExtraEmergency: z.boolean().optional(),
        emergencyReserveReason: z.string().nullish(),
        group: groupKind.nullable().optional(),
        side: z.enum(["BRIDE", "GROOM"]).nullable().optional(),
        row: z.number().int().positive().nullable().optional(),
        column: z.number().int().positive().nullable().optional(),
      })
      .transform(({ group, ...table }) => ({ ...table, ...(group ? { groupId: group } : {}) })),
  ),
  guests: z.array(planningGuestSchema),
  places: z.array(
    z.object({
      id: z.string(),
      guestId: z.string(),
      position: z.number(),
      isDeclined: z.boolean().optional(),
      isCheckedIn: z.boolean().optional(),
      person: z
        .object({
          id: z.string(),
          fullName: z.string(),
          role: z.string(),
          attendanceStatus: z.string(),
        })
        .nullable(),
    }),
  ),
  arrivalSeats: z.array(z.object({ arrivalId: z.string(), tableId: z.string(), seatNumber: z.number().int(), guestName: z.string() })).nullish(),
  maxCapacity: z.number().int().positive().nullish(),
  assignments: z.array(
    z.object({ placeId: z.string(), tableId: z.string(), seatNumber: z.number().int() }),
  ),
});
export type SeatingPlan = z.infer<typeof seatingPlanSchema>;
export type SeatingChange =
  | { action: "SET_RESERVE_TABLES"; tableCount: number; capacity: number }
  | { action: "ADD_RESERVE_TABLE"; tableCount: number; capacity: number; openImmediately?: boolean; reason?: string }
  | { action: "OPEN_RESERVE_TABLE"; tableId: string }
  | { action: "UPDATE_CANVAS_LAYOUT"; canvasLayout: CanvasLayout }
  | {
      action: "CREATE_TABLE";
      name: string;
      capacity: number;
      groupId?: string | null;
      side?: SeatingSide;
      row?: number;
      column?: number;
    }
  | {
      action: "CREATE_TABLES";
      capacity: number;
      tableCount: number;
      groupId?: string | null;
      side?: SeatingSide;
      row?: number;
      column?: number;
    }
  | {
      action: "UPDATE_TABLE";
      tableId: string;
      name: string;
      capacity: number;
      side?: SeatingSide | "UNSPECIFIED";
      row?: number;
      column?: number;
    }
  | { action: "MOVE_TABLE_SLOT"; tableId: string; targetRow: number; targetColumn: number }
  | { action: "UPDATE_LAYOUT"; brideTablesPerRow: number; groomTablesPerRow: number }
  | { action: "DELETE_TABLE"; tableId: string }
  | {
      action: "MOVE_PLACES";
      placeIds: string[];
      tableId: string | null;
      seatNumber?: number;
      releasePlaceIds?: string[];
    }
  | { action: "SWAP_PLACES"; placeIds: [string, string] }
  | { action: "MERGE_TABLES"; tableId: string; targetTableId: string; arrivedOnly?: boolean };

export const seatingKey = (id: string, receptionId?: string) =>
  receptionId
    ? (["planning-seating", id, receptionId] as const)
    : (["planning-seating", id] as const);
export const seatingPublicationKey = (id: string, receptionId?: string) =>
  receptionId
    ? (["seating-publication", id, receptionId] as const)
    : (["seating-publication", id] as const);
export const seatingPublicationSchema = z.object({
  published: z.boolean(),
  publishedAt: z.string().nullable(),
  publishedBy: z.string().nullable(),
});
const path = (id: string, receptionId?: string) =>
  receptionId
    ? `/weddings/${encodeURIComponent(id)}/receptions/${encodeURIComponent(receptionId)}/guest-planning/seating-plan`
    : `/weddings/${encodeURIComponent(id)}/guest-planning/seating-plan`;
const publicationPath = (id: string, receptionId?: string) =>
  `${path(id, receptionId)}/publication`;
export function getSeatingPublication(
  api: ApiClient,
  id: string,
  signal?: AbortSignal,
  receptionId?: string,
) {
  return api.request(publicationPath(id, receptionId), {
    signal,
    schema: seatingPublicationSchema,
  });
}
export function setSeatingPublication(
  api: ApiClient,
  id: string,
  published: boolean,
  receptionId?: string,
) {
  return api.request(`${path(id, receptionId)}/publish`, {
    method: published ? "POST" : "DELETE",
    schema: seatingPublicationSchema,
  });
}
export function getSeatingPlan(
  api: ApiClient,
  id: string,
  signal?: AbortSignal,
  receptionId?: string,
) {
  return api.request(path(id, receptionId), { signal, schema: seatingPlanSchema });
}
export function exportSeatingExcel(api: ApiClient, id: string, receptionId?: string) {
  return api.download(`${path(id, receptionId)}/export.xlsx`);
}
export function changeSeatingPlan(
  api: ApiClient,
  id: string,
  expectedVersion: number,
  change: SeatingChange,
  dragToken?: string,
  receptionId?: string,
) {
  return api.request(path(id, receptionId), {
    method: "PATCH",
    body: {
      ...change,
      ...("groupId" in change ? { group: change.groupId ?? "OTHER", groupId: undefined } : {}),
      expectedVersion,
      ...(dragToken ? { dragToken } : {}),
    },
    schema: seatingPlanSchema,
  });
}

export const seatingCapacities = [8, 10, 12] as const;
export type SeatingCapacity = (typeof seatingCapacities)[number];
export type SeatingSide = "BRIDE" | "GROOM";
export type ReceptionMode = "JOINT" | "GROOM" | "BRIDE";
export type SeatingGenerationConfig = {
  receptionMode?: ReceptionMode;
  expectedVersion: number;
  tableCapacity: SeatingCapacity;
  positionPriority?: PositionPriority;
  tablesPerRow: { bride: number; groom: number };
  optimizeForCapacity?: boolean;
  excludeDeclined?: boolean;
};
export const seatingGenerationSchema = z.object({
  receptionMode: z.enum(["JOINT", "GROOM", "BRIDE"]).optional(),
  sourceVersion: z.number().int(),
  sourceFingerprint: z.string(),
  algorithmVersion: z.string(),
  positionPriority: positionPrioritySchema.optional(),
  optimizationStatus: z.enum(["PROVEN_OPTIMAL", "FEASIBLE_NOT_PROVEN"]),
  summary: z.object({
    guests: z.number(),
    places: z.number(),
    tables: z.number(),
    emptySeats: z.number(),
  }),
  tables: z.array(
    z.object({
      code: z.string(),
      side: z.enum(["BRIDE", "GROOM"]),
      row: z.number().int(),
      column: z.number().int(),
      capacity: z.number().int(),
      group: groupKind.nullable(),
      guestIds: z.array(z.string()),
    }),
  ),
  assignments: z.array(
    z.object({ placeId: z.string(), tableCode: z.string(), seatNumber: z.number().int() }),
  ),
  warnings: z.array(z.string()),
});
export type SeatingGenerationPreview = z.infer<typeof seatingGenerationSchema>;
export type SeatingGenerationApply = SeatingGenerationConfig & {
  canvasLayout?: CanvasLayout;
  sourceFingerprint: string;
  algorithmVersion: string;
  draft?: {
    tables: {
      code: string;
      name: string;
      side: SeatingSide;
      row: number;
      column: number;
      capacity: number;
    }[];
    assignments: SeatingGenerationPreview["assignments"];
  };
};
export function generateSeatingPreview(
  api: ApiClient,
  id: string,
  config: SeatingGenerationConfig,
  signal?: AbortSignal,
  receptionId?: string,
) {
  return api.request(`${path(id, receptionId)}/generate-preview`, {
    method: "POST",
    body: config,
    signal,
    schema: seatingGenerationSchema,
  });
}
export function applySeatingGeneration(
  api: ApiClient,
  id: string,
  input: SeatingGenerationApply,
  receptionId?: string,
) {
  return api.request(`${path(id, receptionId)}/generate-apply`, {
    method: "POST",
    body: input,
    schema: seatingPlanSchema,
  });
}

export type ArrangeSeatingInput = {
  expectedVersion: number;
  sourceFingerprint?: string;
  algorithmVersion?: string;
  allowCrossGroupFill?: boolean;
};
export const seatingArrangementSchema = z.object({
  sourceVersion: z.number().int(),
  sourceFingerprint: z.string(),
  algorithmVersion: z.string(),
  assignments: seatingPlanSchema.shape.assignments,
  releasedAssignments: seatingPlanSchema.shape.assignments.default([]),
  newlyAssignedCount: z.number().int(),
  preservedCount: z.number().int(),
  unassigned: z.array(
    z.object({ guestId: z.string(), placeIds: z.array(z.string()), code: z.string() }),
  ),
  warnings: z.array(z.string()),
});
export type SeatingArrangementPreview = z.infer<typeof seatingArrangementSchema>;
export function previewSeatingArrangement(
  api: ApiClient,
  id: string,
  input: ArrangeSeatingInput,
  signal?: AbortSignal,
  receptionId?: string,
) {
  return api.request(`${path(id, receptionId)}/arrange-preview`, {
    method: "POST",
    body: input,
    signal,
    schema: seatingArrangementSchema,
  });
}
export function applySeatingArrangement(
  api: ApiClient,
  id: string,
  input: ArrangeSeatingInput,
  receptionId?: string,
) {
  return api.request(`${path(id, receptionId)}/arrange-apply`, {
    method: "POST",
    body: input,
    schema: seatingPlanSchema,
  });
}
