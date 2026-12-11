import { ArrowRightLeft, Minus, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { SeatingPlan } from "../api/planning-seating.api";
import { seatChangeKey, type SeatChange } from "../utils/seating-arrangement-changes";
import { tableSeatPoint } from "../utils/seating-table-shape";
import { tableSideColors } from "../utils/seating-table-side";
import { SeatingCanvas } from "./seating-canvas";
import type { SeatingCanvasObject } from "./seating-object-palette";
import { SeatingSeatBadge } from "./seating-seat-badge";

export function SeatChangeIcon({ change }: { change: SeatChange }) {
  const Icon = change.releasedPlaceId ? (change.addedPlaceId ? ArrowRightLeft : Minus) : Plus;
  const color = change.releasedPlaceId
    ? change.addedPlaceId
      ? "bg-violet-100 text-violet-900"
      : "bg-amber-100 text-amber-950"
    : "bg-emerald-100 text-emerald-950";
  return <Icon aria-hidden="true" className={`size-6 shrink-0 rounded-full p-1 ${color}`} />;
}

export function SeatingArrangementFloor({
  plan,
  objects,
  changes,
  selected,
  placeName,
  onSelect,
  registerSeat,
}: {
  plan: SeatingPlan;
  objects: SeatingCanvasObject[];
  changes: ReadonlyMap<string, SeatChange>;
  selected: string | null;
  placeName: (placeId: string) => string;
  onSelect: (key: string) => void;
  registerSeat: (key: string, element: HTMLButtonElement | null) => void;
}) {
  const { t } = useTranslation("guestPlanning");
  const highlightedTables = new Set([...changes.values()].map(({ tableId }) => tableId));
  const places = new Map(plan.places.map((place) => [place.id, place]));
  const assignments = new Map(
    plan.assignments.map(({ tableId, seatNumber, placeId }) => [
      seatChangeKey(tableId, seatNumber),
      placeId,
    ]),
  );

  return (
    <SeatingCanvas
      plan={plan}
      objects={objects}
      editable={false}
      highlightedTableIds={highlightedTables}
      renderTable={(table) => {
        const shape = plan.canvasLayout?.tables[table.id]?.shape ?? "round";
        const highlighted = highlightedTables.has(table.id);
        const count = plan.assignments.filter(({ tableId }) => tableId === table.id).length;
        return (
          <div className="relative aspect-square w-full p-2">
            <div className="relative size-full">
              <div
                className={`absolute flex flex-col items-center justify-center text-center text-sm text-stone-950 ${tableSideColors(table.side).surface} ${shape === "round" ? "left-[21%] top-[21%] size-[58%] rounded-full" : "left-[14%] top-[25%] h-[50%] w-[72%] rounded-xl"} ${highlighted ? "ring-2 ring-stone-500 shadow-sm" : ""}`}
              >
                <strong>{table.name}</strong>
                <span>{t("seating.placesCount", { count, capacity: table.capacity })}</span>
              </div>
              {Array.from({ length: table.capacity }, (_, index) => {
                const seatNumber = index + 1;
                const key = seatChangeKey(table.id, seatNumber);
                const change = changes.get(key);
                const placeId = assignments.get(key);
                const point = tableSeatPoint(shape, index, table.capacity);
                const position = { left: `${point.x}%`, top: `${point.y}%` };
                const positionClass = "absolute h-10 w-9 -translate-x-1/2 -translate-y-1/2";
                if (!change) {
                  return (
                    <div key={key} style={position} className={positionClass}>
                      <SeatingSeatBadge
                        name={placeId ? placeName(placeId) : undefined}
                        status={placeId ? places.get(placeId)?.person?.attendanceStatus : undefined}
                        checkedIn={placeId ? places.get(placeId)?.isCheckedIn : undefined}
                      />
                    </div>
                  );
                }
                const label = t("arrangement.seatChangeLabel", {
                  table: table.name,
                  seat: seatNumber,
                });
                return (
                  <button
                    key={key}
                    ref={(element) => registerSeat(key, element)}
                    type="button"
                    aria-label={label}
                    aria-pressed={selected === key}
                    title={label}
                    style={position}
                    className={`${positionClass} z-10 grid place-items-center rounded-full border-2 border-stone-700 bg-white text-stone-950 shadow-sm focus-visible:outline-2 focus-visible:outline-primary ${selected === key ? "ring-2 ring-primary ring-offset-2" : ""}`}
                    onClick={() => onSelect(key)}
                  >
                    <SeatChangeIcon change={change} />
                    <span className="absolute -bottom-2 rounded-full border bg-white px-1 text-[9px] leading-3">
                      {seatNumber}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      }}
    />
  );
}
