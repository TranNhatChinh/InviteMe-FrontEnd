import type { GuestMapReception } from "@/shared/lib/guest-seating-map";
import type { SeatingPlan } from "../api/planning-seating.api";
import type { CheckInResult, ReceptionGuest, SeatLookup } from "../api/seat-lookup.api";
import type { Arrival } from "../api/reception-arrivals.api";

export type WalkInFilterTab = "ALL" | "WAITING" | "ADMITTED";

export type RecentCheckInEntry = {
  id: string;
  recipientName: string;
  honorific: string | null;
  count: number;
  tables: string[];
  checkedInAt: string;
  walkIn: boolean;
};

export function eligibleUncheckedPlaceIds(guest: SeatLookup | ReceptionGuest | null): string[] {
  if (!guest) return [];
  return guest.seats
    .filter(
      (seat) =>
        !seat.checkedInAt &&
        seat.status !== "UNUSED" &&
        !(seat.status === "PENDING" && guest.rsvpCheckInPolicy === "REQUIRED"),
    )
    .map((seat) => seat.placeId);
}

/** "Bàn 1" already says it is a table; "DP 01" does not. */
export function tableText(label: string, name: string) {
  return name.toLowerCase().startsWith(`${label.toLowerCase()} `) ? name : `${label} ${name}`;
}

/** Who declined and is not here; `all` when nobody else is left on the invitation. */
export function declinedPeople(seats: SeatLookup["seats"]) {
  const declined = seats.filter((seat) => seat.status === "UNUSED" && !seat.checkedInAt);
  return { seats: declined, all: declined.length > 0 && declined.length === seats.length };
}

/** People the desk may mark as late or not coming: only once part of the group is here or being checked in. */
export function undecidedPlaceIds(
  guest: SeatLookup | ReceptionGuest | null,
  selectedIds: readonly string[],
  receiving: boolean,
): string[] {
  if (!guest || !receiving) return [];
  if (selectedIds.length === 0 && !guest.seats.some((seat) => seat.checkedInAt)) return [];
  const released = new Set(
    guest.seats.filter((seat) => seat.seatReleasedAt).map((seat) => seat.placeId),
  );
  return eligibleUncheckedPlaceIds(guest).filter(
    (id) => !selectedIds.includes(id) && !released.has(id),
  );
}

export function requiresExtraConfirmation(input: {
  selectedPending: boolean;
  capacityOverride: boolean;
}): boolean {
  return input.selectedPending || input.capacityOverride;
}

export function filterArrivalsByTab(items: readonly Arrival[], tab: WalkInFilterTab): Arrival[] {
  if (tab === "ALL") return [...items];
  if (tab === "WAITING") return items.filter((row) => row.status === "WAITING");
  return items.filter(
    (row) =>
      row.status === "WALK_IN_ADMITTED" ||
      row.status === "OFFICIAL" ||
      row.status === "EXCEPTION_ENTRY",
  );
}

export function buildCheckInSeatingMapReceptions(params: {
  plan: SeatingPlan;
  places: CheckInResult["places"];
  recipientName: string;
  receptionId?: string;
  receptionName?: string;
  venueName?: string | null;
  startsAt?: string | null;
  timezone?: string;
}): GuestMapReception[] {
  const { plan, places, recipientName, receptionId, receptionName, venueName, startsAt, timezone } =
    params;

  const tableByName = new Map(plan.tables.map((t) => [t.name.trim().toLowerCase(), t]));
  const mySeatNumbersByTable = new Map<string, number[]>();

  const seats = places.map((place) => {
    const matchedTable = place.table
      ? tableByName.get(place.table.trim().toLowerCase())
      : undefined;
    if (matchedTable && place.seatNumber !== null) {
      const list = mySeatNumbersByTable.get(matchedTable.id) ?? [];
      list.push(place.seatNumber);
      mySeatNumbersByTable.set(matchedTable.id, list);
    } else if (matchedTable) {
      if (!mySeatNumbersByTable.has(matchedTable.id)) {
        mySeatNumbersByTable.set(matchedTable.id, []);
      }
    }
    return {
      position: place.position,
      personName: place.personName ?? recipientName,
      status: "USED" as const,
      tableId: matchedTable?.id ?? null,
      tableName: matchedTable?.name ?? place.table ?? null,
      seatNumber: place.seatNumber,
    };
  });

  const canvas = plan.canvasLayout;
  const zones: Record<string, { x: number; y: number; width: number; height: number }> = {};
  if (canvas?.zones.BRIDE) zones.BRIDE = canvas.zones.BRIDE;
  if (canvas?.zones.GROOM) zones.GROOM = canvas.zones.GROOM;

  const visibleTables = plan.tables
    .filter(
      (table) =>
        !table.isReserve || Boolean(table.reserveOpenedAt) || mySeatNumbersByTable.has(table.id),
    )
    .map((table) => {
      const layoutTable = canvas?.tables[table.id];
      const mySeats = [...(mySeatNumbersByTable.get(table.id) ?? [])].sort((a, b) => a - b);
      const isMyTable = mySeatNumbersByTable.has(table.id);
      return {
        id: table.id,
        name: table.name,
        capacity: table.capacity,
        side: table.side ?? layoutTable?.side ?? null,
        row: table.row ?? null,
        column: table.column ?? null,
        shape: layoutTable?.shape ?? "round",
        x: layoutTable?.x ?? null,
        y: layoutTable?.y ?? null,
        isMyTable,
        mySeatNumbers: mySeats,
        isReserve: Boolean(table.isReserve),
      };
    });

  return [
    {
      receptionId: receptionId ?? null,
      receptionName: receptionName ?? "Tiệc cưới",
      venueName: venueName ?? null,
      startsAt: startsAt ?? null,
      timezone: timezone ?? "Asia/Ho_Chi_Minh",
      seats,
      tables: visibleTables,
      layout: {
        splitZones: canvas?.splitZones ?? false,
        brideTablesPerRow: plan.brideTablesPerRow ?? 2,
        groomTablesPerRow: plan.groomTablesPerRow ?? 2,
        stage: canvas?.stage ?? null,
        zones,
        objects: canvas?.objects ?? [],
        receptionMode: canvas?.receptionMode ?? null,
      },
    },
  ];
}

export function playCheckInBeep() {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1174.66, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.16);
    window.setTimeout(() => void ctx.close(), 250);
  } catch {
    /* Audio playback may be blocked prior to gesture. */
  }
}
