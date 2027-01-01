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
  linkedReceptionInvitationId: z.string().nullable(),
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
        isExtraEmergency: z.boolean().optional(),
        emergencyReserveReason: z.string().nullish(),
      }),
    )
    .nullish(),
  isReceiving: z.boolean().optional(),
  // Places left beyond the ones kept: negative when over, null when the reception has no capacity.
  walkInRoom: z.number().nullish(),
  confirmedPeople: z.number().optional(),
  otherPeopleInside: z.number().optional(),
  unansweredPeople: z.number().optional(),
  pendingRsvpRequests: z.number().optional(),
  declinedSeated: z.number().optional(),
  mainTables: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        capacity: z.number(),
        occupied: z.number(),
        side: z.string().nullish(),
        declinedSeated: z.number().optional(),
      }),
    )
    .nullish(),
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
    linkedReceptionInvitationId?: string | null;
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
/** What the desk adds when the server asks: why a kept place is given away, or that a same-named guest is someone else. */
export type AdmitOptions = { capacityOverrideReason?: string; confirmDifferentPerson?: boolean };
export const admitArrival = (
  api: ApiClient,
  wedding: string,
  row: Arrival,
  existingGuestId?: string | null,
  useExistingPlaces = false,
  memberNames?: string[],
  options?: AdmitOptions,
) =>
  api.request(`${path(wedding)}/${row.id}/admit`, {
    method: "POST",
    body: {
      expectedVersion: row.version,
      existingGuestId,
      useExistingPlaces,
      memberNames,
      ...options,
    },
    schema: arrivalSchema,
  });
export const assignArrivalTable = (
  api: ApiClient,
  wedding: string,
  row: Arrival,
  tableId: string,
  releaseDeclinedSeats?: boolean,
) =>
  api.request(`${path(wedding)}/${row.id}/table`, {
    method: "PUT",
    body: {
      expectedVersion: row.version,
      tableId,
      ...(releaseDeclinedSeats ? { releaseDeclinedSeats: true } : {}),
    },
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
