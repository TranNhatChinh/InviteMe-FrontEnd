"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { env } from "@/core/config/env";
import { ReceptionSelector, receptionPath } from "./reception-selector";

const requiredSections: Record<string, string> = {
  seating: "Sơ đồ bàn",
  "check-in": "Đón khách",
  "gift-desk": "Quầy ghi quà",
  rsvp: "Xác nhận tham dự",
  waitlist: "Yêu cầu RSVP",
  "rsvp/reminders": "Nhắc RSVP",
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
  const section = pathname.slice(`/weddings/${encodeURIComponent(weddingId)}/`.length);
  if (!env.multiReception) return children;

  const title = requiredSections[section];
  if (!title) return children;
  return (
    <section className="space-y-4">
      <header>
        <h1 className="font-display text-3xl font-semibold">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">Chọn tiệc để tiếp tục.</p>
      </header>
      <ReceptionSelector weddingId={weddingId} autoSelect />
      <div className="flex flex-wrap gap-4 text-sm text-primary">
        <Link className="hover:underline" href={receptionPath(weddingId)}>
          Quản lý tiệc cưới
        </Link>
        {section === "rsvp" && (
          <Link
            className="hover:underline"
            href={`/weddings/${encodeURIComponent(weddingId)}/guests`}
          >
            Xem RSVP toàn đám cưới
          </Link>
        )}
      </div>
    </section>
  );
}
