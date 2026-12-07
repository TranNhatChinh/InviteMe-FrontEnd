"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Heart } from "lucide-react";
import { ApiError } from "@/core/api/api-error";
import { useRuntime } from "@/core/config/runtime";
import { ErrorState } from "@/shared/feedback/error-state";
import { LoadingState } from "@/shared/feedback/loading-state";
import { getMyRsvp, getMyRsvpHub } from "../api/rsvp.api";
import { RsvpForm } from "./guest-rsvp-form";

/** Public RSVP hub for a guest token across all invited receptions. */
export function GuestRsvp({ token, embedded = false }: { token: string; embedded?: boolean }) {
  const { t } = useTranslation("guests");
  const { api } = useRuntime();
  const [refreshCount, setRefreshCount] = useState(0);

  const hubQuery = useQuery({
    queryKey: ["guest-rsvp-hub", token],
    queryFn: ({ signal }) => getMyRsvpHub(api, token, signal),
    enabled: token.length > 0,
    retry: false,
    staleTime: 0,
  });

  const fallbackEnabled =
    token.length > 0 &&
    hubQuery.isError &&
    hubQuery.error instanceof ApiError &&
    hubQuery.error.status === 404;

  const singleQuery = useQuery({
    queryKey: ["guest-rsvp", token],
    queryFn: ({ signal }) => getMyRsvp(api, token, signal),
    enabled: fallbackEnabled,
    retry: false,
    staleTime: 0,
  });

  const hub = hubQuery.data ?? null;
  const fallbackRsvp = singleQuery.data ?? null;
  const loading = hubQuery.isPending || (fallbackEnabled && singleQuery.isPending);

  const recipientDisplay = hub
    ? `${hub.honorific ? `${hub.honorific} ` : ""}${hub.recipientName}`.trim()
    : fallbackRsvp?.recipientName ?? "";

  if (loading) {
    return (
      <main className={embedded ? "" : "min-h-screen bg-[#fdf6f7] px-4 py-12"}>
        <div className="mx-auto max-w-xl">
          <LoadingState label={t("rsvp.loading")} />
        </div>
      </main>
    );
  }

  if (
    (hubQuery.isError && !fallbackEnabled) ||
    (fallbackEnabled && singleQuery.isError) ||
    (!hub && !fallbackRsvp)
  ) {
    return (
      <main className={embedded ? "" : "min-h-screen bg-[#fdf6f7] px-4 py-12"}>
        <div className="mx-auto max-w-xl">
          <ErrorState
            error={fallbackEnabled ? singleQuery.error : hubQuery.error}
            retry={() => {
              void hubQuery.refetch();
              if (fallbackEnabled) {
                void singleQuery.refetch();
              }
            }}
          />
        </div>
      </main>
    );
  }

  const versionKey =
    hub?.receptions.map((r) => r.rsvp.version).join(",") ?? String(fallbackRsvp?.version ?? 0);

  return (
    <main
      className={
        embedded ? "text-[#5e2333]" : "min-h-screen bg-[#fdf6f7] px-4 py-8 text-[#5e2333] sm:py-12"
      }
    >
      <div className="mx-auto w-full max-w-xl space-y-5">
        {!embedded && (
          <div className="flex items-center justify-between">
            <Link
              href={`/invite/${token}`}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8d616d] transition hover:text-[#a62b4c]"
            >
              <ArrowLeft className="size-3.5" />
              <span>Quay lại thiệp</span>
            </Link>
          </div>
        )}

        <header className="space-y-2 text-center">
          <h1 className="font-serif text-3xl font-semibold tracking-tight text-[#4c1d2b] sm:text-4xl">
            Xác nhận tham dự
          </h1>
          {recipientDisplay && (
            <p className="text-sm text-[#7d5862]">Thiệp mời {recipientDisplay}</p>
          )}
          <div className="flex items-center justify-center gap-3 pt-1">
            <span className="h-px w-14 bg-rose-200" />
            <Heart className="size-3.5 fill-rose-200 text-[#d86c86]" />
            <span className="h-px w-14 bg-rose-200" />
          </div>
        </header>

        <RsvpForm
          key={`${token}-${refreshCount}-${versionKey}`}
          token={token}
          hub={hub}
          fallbackRsvp={fallbackRsvp}
          refresh={() => {
            void hubQuery.refetch();
            if (fallbackEnabled) {
              void singleQuery.refetch();
            }
            setRefreshCount((c) => c + 1);
          }}
        />
      </div>
    </main>
  );
}
