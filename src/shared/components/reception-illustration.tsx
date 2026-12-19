import { CalendarHeart, Flower2, HeartHandshake, Wine } from "lucide-react";

const icons = {
  GROOM: HeartHandshake,
  BRIDE: Flower2,
  JOINT: Wine,
  UNCLASSIFIED: CalendarHeart,
} as const;

export function ReceptionIllustration({ type }: { type?: string | null }) {
  const Icon = type && type in icons ? icons[type as keyof typeof icons] : CalendarHeart;

  return (
    <div
      aria-hidden="true"
      className="mx-auto grid h-36 w-44 max-w-full place-items-center rounded-t-full bg-gradient-to-br from-primary/10 via-amber-50 to-primary/5"
    >
      <Icon className="size-20 text-primary/65" strokeWidth={0.8} />
    </div>
  );
}
