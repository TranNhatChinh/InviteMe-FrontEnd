import { Check, UserRoundPlus, UsersRound } from "lucide-react";

const colors = {
  ATTENDING: "border-green-600 bg-green-100 text-green-950",
  DECLINED: "border-red-500 bg-red-100 text-red-950",
  WAITLISTED: "border-amber-500 bg-amber-100 text-amber-950",
  MAYBE: "border-yellow-600 bg-yellow-100 text-yellow-950",
  PENDING: "border-stone-400 bg-stone-200 text-stone-900",
  WALK_IN: "border-violet-600 bg-violet-100 text-violet-950",
  EMPTY: "border-dashed border-stone-300 bg-white text-stone-900",
};
export type SeatBadgeStatus = keyof typeof colors;

export function SeatingArrivalMark({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-grid size-3.5 shrink-0 place-items-center rounded-full bg-sky-700 text-white ${className}`}
    >
      <Check className="size-2.5" strokeWidth={3} />
    </span>
  );
}

export function SeatingSeatBadge({
  name,
  status,
  checkedIn = false,
  decorative = false,
}: {
  name?: string;
  status?: string;
  checkedIn?: boolean;
  decorative?: boolean;
}) {
  const state =
    !name && !decorative
      ? "EMPTY"
      : status === "ATTENDING" ||
          status === "DECLINED" ||
          status === "MAYBE" ||
          status === "WAITLISTED" ||
          status === "WALK_IN" ||
          status === "EMPTY"
        ? status
        : "PENDING";
  return (
    <span
      className={`pointer-events-none relative grid size-full place-items-center rounded-full border text-center ${colors[state]}`}
      title={name}
      aria-hidden={decorative || undefined}
    >
      {state === "WALK_IN" ? (
        <UsersRound aria-hidden="true" className="size-4" />
      ) : name ? (
        <span className="line-clamp-2 max-w-full break-words px-0.5 text-[8px] leading-tight">
          {name}
        </span>
      ) : state === "EMPTY" ? (
        <UserRoundPlus aria-hidden="true" className="size-4" />
      ) : null}
      {checkedIn && state !== "EMPTY" && (
        <SeatingArrivalMark className="absolute -right-0.5 -top-0.5 ring-1 ring-white" />
      )}
    </span>
  );
}
