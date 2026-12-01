"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Armchair,
  ArrowRight,
  CalendarHeart,
  HeartHandshake,
  Layers3,
  Mail,
  UsersRound,
} from "lucide-react";
import { env } from "@/core/config/env";
import { Button } from "@/shared/ui/button";
import { receptionSections, receptionPath } from "../lib/reception-navigation";

const titles: Record<string, string> = {
  guests: "Khách mời",
  invitations: "Thiệp mời",
  rsvp: "Xác nhận tham dự",
  "rsvp/reminders": "Nhắc khách xác nhận",
  waitlist: "Yêu cầu tham dự",
  seating: "Sơ đồ bàn tiệc",
  "check-in": "Check-in",
  "gift-desk": "Quầy ghi quà",
  studio: "Thiết kế thiệp mời",
  "invitation-templates": "Mẫu thiệp mời",
};

export function ReceptionSelectionGate({
  weddingId,
  children,
}: {
  weddingId: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const path = pathname.slice(`/weddings/${weddingId}/`.length);
  const section =
    receptionSections.find((item) => path === item) ??
    receptionSections.find((item) => path.startsWith(`${item}/`));
  // The wedding-wide invitations route contains its own reception picker.
  // Let it render so "Choose another reception" can switch out of the current scope.
  if (!env.multiReception || !section || section === "invitations") return children;
  return (
    <section data-reception-screen className="space-y-6">
      <header className="flex items-start gap-3">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
          <UsersRound className="size-6" />
        </span>
        <div>
          <h1 className="font-display text-3xl font-semibold">{titles[section]}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Quản lý thông tin và hoạt động theo từng tiệc cưới.
          </p>
        </div>
      </header>
      <div className="relative isolate overflow-hidden rounded-3xl border border-primary/15 bg-gradient-to-b from-card via-background to-primary/5 px-5 py-12 text-center sm:px-12 sm:py-16">
        <div
          aria-hidden="true"
          className="mx-auto mb-8 flex h-36 max-w-80 items-center justify-center gap-4 rounded-full bg-gradient-to-br from-primary/10 via-background to-amber-100/50"
        >
          <HeartHandshake className="size-12 -rotate-12 text-primary/40" strokeWidth={1} />
          <CalendarHeart className="size-28 text-primary/65" strokeWidth={0.9} />
          <Mail className="size-14 rotate-12 text-amber-600/50" strokeWidth={1} />
        </div>
        <h2 className="font-display text-3xl font-semibold text-primary-hover sm:text-4xl">
          Bạn chưa chọn tiệc cưới
        </h2>
        <p className="mx-auto mt-5 max-w-2xl text-base leading-7 text-muted-foreground">
          Vui lòng chọn một tiệc cưới để quản lý khách mời, gửi thiệp mời, theo dõi xác nhận tham dự
          và sắp xếp bàn tiệc.
        </p>
        <Button asChild className="mt-7 rounded-xl px-6">
          <Link href={receptionPath(weddingId)}>
            <Layers3 />
            Quản lý tiệc cưới
            <ArrowRight />
          </Link>
        </Button>
        <div className="mx-auto mt-12 grid max-w-4xl gap-6 border-t border-primary/10 pt-7 text-left sm:grid-cols-3">
          {[
            {
              Icon: UsersRound,
              title: "Quản lý khách mời",
              description: "Tạo danh sách và nhóm khách",
            },
            { Icon: Mail, title: "Gửi thiệp mời", description: "Chia sẻ thiệp theo từng tiệc" },
            { Icon: Armchair, title: "Sắp xếp bàn tiệc", description: "Bố trí chỗ ngồi phù hợp" },
          ].map(({ Icon, title, description }) => (
            <div key={title} className="flex items-center gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-amber-100/50 text-amber-700">
                <Icon className="size-6" strokeWidth={1.5} />
              </span>
              <div>
                <p className="text-sm font-semibold">{title}</p>
                <p className="mt-1 text-xs text-muted-foreground">{description}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
