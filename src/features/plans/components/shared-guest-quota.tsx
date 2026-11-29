"use client";
import Link from "next/link";
import { useLocale } from "@/i18n/language-context";
import { formatNumber } from "@/i18n/format";
import { ErrorState } from "@/shared/feedback/error-state";
import { useWeddingPlan } from "../hooks/use-wedding-plan";

export function SharedGuestQuota({ weddingId }: { weddingId: string }) {
  const { language } = useLocale();
  const plan = useWeddingPlan(weddingId);
  if (plan.isPending)
    return (
      <p role="status">
        {language === "vi" ? "Đang tải hạn mức suất mời…" : "Loading invited-place quota…"}
      </p>
    );
  if (plan.isError) return <ErrorState error={plan.error} retry={() => void plan.refetch()} />;
  const used = formatNumber(plan.data.usage.guestPlaces, language);
  const limit = plan.data.limits.guestPlaces;
  return (
    <div
      role="status"
      aria-live="polite"
      className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4 text-sm"
    >
      <p>
        {language === "vi" ? "Suất mời toàn đám cưới" : "Whole-wedding invited places"}:{" "}
        <strong>
          {used} /{" "}
          {limit === null
            ? language === "vi"
              ? "Không giới hạn"
              : "Unlimited"
            : formatNumber(limit, language)}
        </strong>
        <span className="mt-1 block text-xs text-muted-foreground">
          {language === "vi"
            ? "Dùng chung cho dữ liệu hiện tại và tất cả các tiệc. Số người xác nhận RSVP được theo dõi riêng."
            : "Shared across existing data and all receptions. RSVP attendance is tracked separately."}
        </span>
      </p>
      <Link
        className="text-primary hover:underline"
        href={`/weddings/${encodeURIComponent(weddingId)}/plan`}
      >
        {language === "vi" ? "Xem gói dịch vụ" : "View plan"}
      </Link>
    </div>
  );
}
