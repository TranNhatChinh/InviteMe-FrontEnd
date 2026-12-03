import { z } from "zod";
import type { ApiClient } from "@/core/api/api-client";
export const arrivalSchema = z.object({
  id: z.string(),
  guestName: z.string(),
  peopleCount: z.number(),
  arrivedAt: z.string(),
  status: z.enum(["WAITING", "OFFICIAL", "NOT_ADMITTED", "EXCEPTION_ENTRY"]),
  recordedBy: z.string(),
  note: z.string().nullable(),
  linkedGuestId: z.string().nullable(),
  officialCheckedIn: z.number(),
  version: z.number(),
  decidedBy: z.string().nullable(),
  decidedAt: z.string().nullable(),
});
export type Arrival = z.infer<typeof arrivalSchema>;
export const arrivalPageSchema = z.object({
  items: z.array(arrivalSchema),
  totalItems: z.number(),
  page: z.number(),
  summary: z.object({
    recordedPeople: z.number(),
    waitingPeople: z.number(),
    notAdmittedPeople: z.number(),
    exceptionPeople: z.number(),
    officialCheckedIn: z.number(),
    actualEntered: z.number(),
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
) =>
  api.request(`${path(wedding)}/${row.id}/admit`, {
    method: "POST",
    body: { expectedVersion: row.version, existingGuestId, useExistingPlaces },
    schema: arrivalSchema,
  });
export const deleteArrival = (api: ApiClient, wedding: string, row: Arrival, reason: string) =>
  api.request(
    `${path(wedding)}/${row.id}?expectedVersion=${row.version}&reason=${encodeURIComponent(reason)}`,
    { method: "DELETE", schema: z.unknown() },
  );
