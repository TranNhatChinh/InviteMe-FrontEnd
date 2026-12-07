"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { env } from "@/core/config/env";
import { ReceptionSelector, receptionPath } from "./reception-selector";

const requiredSections: Record<string, string> = {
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
      </div>
    </section>
  );
}
