import { z } from "zod";
import type { ApiClient } from "@/core/api/api-client";
export const arrivalSchema = z.object({
  id: z.string(),
  guestName: z.string(),
  peopleCount: z.number(),
  arrivedAt: z.string(),
  status: z.enum(["WAITING", "OFFICIAL", "NOT_ADMITTED", "EXCEPTION_ENTRY", "WALK_IN_ADMITTED"]),
  recordedBy: z.string(),
  note: z.string().nullable(),
  linkedGuestId: z.string().nullable(),
  officialCheckedIn: z.number(),
  version: z.number(),
  decidedBy: z.string().nullable(),
  decidedAt: z.string().nullable(),
  tableId: z.string().nullish(),
  seatNumbers: z.array(z.number().int()).nullish(),
  memberNames: z.array(z.string()).nullish(),
});
export type Arrival = z.infer<typeof arrivalSchema>;
export const arrivalPageSchema = z.object({
  items: z.array(arrivalSchema),
  totalItems: z.number(),
  page: z.number(),
  reserveTables: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        capacity: z.number(),
        occupied: z.number(),
        isOpen: z.boolean(),
      }),
    )
    .nullish(),
  isReceiving: z.boolean().optional(),
  summary: z.object({
    recordedPeople: z.number(),
    waitingPeople: z.number(),
    notAdmittedPeople: z.number(),
    exceptionPeople: z.number(),
    officialCheckedIn: z.number(),
    actualEntered: z.number(),
    walkInAdmittedPeople: z.number().optional(),
  }),
});
const path = (id: string) => `/weddings/${encodeURIComponent(id)}/guest-planning/arrivals`;
export const listArrivals = (api: ApiClient, wedding: string, page: number, signal?: AbortSignal) =>
  api.request(`${path(wedding)}?page=${page}`, { schema: arrivalPageSchema, signal });
export const recordArrival = (
  api: ApiClient,
  wedding: string,
  input: {
    id: string;
    guestName: string;
    peopleCount: number;
    memberNames?: string[];
    note?: string;
    linkedGuestId?: string | null;
  },
) => api.request(path(wedding), { method: "POST", body: input, schema: arrivalSchema });
export const changeArrival = (
  api: ApiClient,
  wedding: string,
  row: Arrival,
  status: Arrival["status"],
  reason: string,
  guestName?: string,
  peopleCount?: number,
) =>
  api.request(`${path(wedding)}/${row.id}`, {
    method: "PUT",
    body: { expectedVersion: row.version, status, reason, guestName, peopleCount },
    schema: arrivalSchema,
  });
export const admitArrival = (
  api: ApiClient,
  wedding: string,
  row: Arrival,
  existingGuestId?: string | null,
  useExistingPlaces = false,
  memberNames?: string[],
) =>
  api.request(`${path(wedding)}/${row.id}/admit`, {
    method: "POST",
    body: { expectedVersion: row.version, existingGuestId, useExistingPlaces, memberNames },
    schema: arrivalSchema,
  });
export const admitArrivalOnly = (api: ApiClient, wedding: string, row: Arrival) =>
  api.request(`${path(wedding)}/${row.id}/admit-walk-in`, {
    method: "POST",
    body: { expectedVersion: row.version },
    schema: arrivalSchema,
  });
export const assignArrivalTable = (
  api: ApiClient,
  wedding: string,
  row: Arrival,
  tableId: string,
) =>
  api.request(`${path(wedding)}/${row.id}/table`, {
    method: "PUT",
    body: { expectedVersion: row.version, tableId },
    schema: arrivalSchema,
  });
export const openReserveTable = (api: ApiClient, wedding: string, tableId: string) =>
  api.request(
    `/weddings/${encodeURIComponent(wedding)}/guest-planning/reserve-tables/${tableId}/open`,
    {
      method: "POST",
      schema: z.unknown(),
    },
  );
export const deleteArrival = (api: ApiClient, wedding: string, row: Arrival, reason: string) =>
  api.request(
    `${path(wedding)}/${row.id}?expectedVersion=${row.version}&reason=${encodeURIComponent(reason)}`,
    { method: "DELETE", schema: z.unknown() },
  );
