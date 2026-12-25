"use client";

import { Heart, Printer } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useRuntime } from "@/core/config/runtime";
import { getPublicThankYou } from "../api/thank-you.api";
import { useTranslation } from "react-i18next";
import { useLocale } from "@/i18n/language-context";
import { formatDate } from "@/i18n/format";
import { Button } from "@/shared/ui/button";

export function GuestThankYouLetter({ token }: { token: string }) {
  const { t } = useTranslation("public");
  const { language } = useLocale();
  const { api } = useRuntime();
  const query = useQuery({
    queryKey: ["public-thank-you", token],
    queryFn: ({ signal }) => getPublicThankYou(api, token, signal),
    retry: false,
  });

  return (
    <main className="mx-auto flex min-h-[75vh] max-w-2xl flex-col items-center justify-center px-4 py-10 text-[#4a2c2f] sm:px-6 sm:py-16">
      <article className="relative w-full overflow-hidden rounded-3xl border border-[#e8d5c8] bg-gradient-to-b from-[#fffefc] via-[#fffbf7] to-[#fdf6ef] p-6 shadow-md sm:p-12 print:border-none print:shadow-none">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-3 rounded-2xl border border-[#efe0d4]/80 print:inset-0"
        />

        <div className="relative">
          <div className="flex flex-col items-center text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#e8d5c8] bg-[#fff8f2] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9a6b52]">
              <Heart className="size-3 fill-[#d28d8d] text-[#d28d8d]" aria-hidden="true" />
              {t("thankYouBadge")}
            </span>
            <p className="mt-3 text-xs font-semibold uppercase tracking-[0.22em] text-[#8f6054]">
              {query.data?.weddingTitle ?? "InviteMe"}
            </p>
          </div>

          {query.isPending ? (
            <p role="status" className="mt-10 text-center text-sm text-[#79565a]">
              {t("thankYouLoading")}
            </p>
          ) : query.isError || !query.data ? (
            <div className="mt-8 text-center">
              <h1 className="font-display text-2xl sm:text-3xl">{t("thankYouUnavailable")}</h1>
              <p className="mt-3 text-sm text-[#79565a]">{t("thankYouUnavailableHint")}</p>
            </div>
          ) : (
            <>
              <h1 className="mt-6 text-center font-display text-3xl text-[#3f2225] sm:text-4xl">
                {t("dearGuest", { name: query.data.guestName })}
              </h1>

              <div
                aria-hidden="true"
                className="mx-auto my-6 flex items-center justify-center gap-3 text-[#d5b5a0]"
              >
                <span className="h-px w-12 bg-current" />
                <Heart className="size-3.5" />
                <span className="h-px w-12 bg-current" />
              </div>

              <div className="whitespace-pre-wrap text-base leading-8 text-[#4a2c2f]">
                {query.data.content
                  .replaceAll("{{GuestName}}", query.data.guestName)
                  .replaceAll("{{GiftAmount}}", "")}
              </div>

              <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-[#efe0d4] pt-5">
                <p className="text-xs text-[#79565a]">
                  {t("sentAt", {
                    date: formatDate(query.data.sentAt, language, {
                      dateStyle: "long",
                      timeStyle: "short",
                    }),
                  })}
                </p>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 gap-1.5 rounded-full border-[#e3cec0] bg-white/80 px-3 text-xs text-[#6c4448] hover:bg-[#fff3ea] print:hidden"
                  onClick={() => window.print()}
                >
                  <Printer className="size-3.5" aria-hidden="true" />
                  <span>{t("printOrSaveLetter")}</span>
                </Button>
              </div>
            </>
          )}
        </div>
      </article>
    </main>
  );
}
