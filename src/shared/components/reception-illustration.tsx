import { CalendarHeart, Flower2, HeartHandshake, Wine } from "lucide-react";
import type { Reception } from "@/shared/api/receptions";

const icons = {
  GROOM: HeartHandshake,
  BRIDE: Flower2,
  JOINT: Wine,
  UNCLASSIFIED: CalendarHeart,
} satisfies Record<Reception["type"], typeof CalendarHeart>;

export function ReceptionIllustration({ type }: { type: Reception["type"] }) {
  const Icon = icons[type];

  return (
    <div
      aria-hidden="true"
      className="mx-auto grid h-36 w-44 max-w-full place-items-center rounded-t-full bg-gradient-to-br from-primary/10 via-amber-50 to-primary/5"
    >
      <Icon className="size-20 text-primary/65" strokeWidth={0.8} />
    </div>
  );
}
