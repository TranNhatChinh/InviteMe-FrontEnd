import type { ManualGuestCapacity } from "../api/planning.api";
import { PARTY_RECEPTION_PLACES_LIMIT, PARTY_RECEPTION_PLACES_MESSAGE } from "./party-limits";

export function manualGuestAvailability(
  capacity: ManualGuestCapacity | undefined,
  placesByReception: Readonly<Record<string, number>>,
) {
  const total = Object.values(placesByReception).reduce((sum, count) => sum + count, 0);
  const weddingAfter =
    capacity?.weddingRemaining == null ? null : capacity.weddingRemaining - total;
  const planAfter = capacity?.planRemaining == null ? null : capacity.planRemaining - total;
  const error =
    weddingAfter !== null && weddingAfter < 0
      ? `Vượt sức chứa toàn đám cưới ${-weddingAfter} khách.`
      : planAfter !== null && planAfter < 0
        ? `Vượt hạn mức gói dùng chung ${-planAfter} khách.`
        : "";
  return {
    total,
    weddingAfter,
    planAfter,
    error,
    forReception(id: string) {
      const current = placesByReception[id] ?? 0;
      const before = capacity?.receptionRemaining[id];
      if (before === undefined)
        return { localAfter: null, canAdd: 0, reason: "Chưa có thông tin sức chứa của tiệc." };
      const localAfter = before === null ? null : before - current;
      const canAdd = Math.max(
        0,
        Math.min(
          PARTY_RECEPTION_PLACES_LIMIT - current,
          localAfter ?? Infinity,
          weddingAfter ?? Infinity,
          planAfter ?? Infinity,
        ),
      );
      const reason =
        localAfter !== null && localAfter < 0 && current > 0
          ? `Vượt sức chứa riêng của tiệc ${-localAfter} khách.`
          : canAdd > 0
            ? ""
            : localAfter !== null && localAfter <= 0
              ? "Tiệc đã hết sức chứa riêng."
              : weddingAfter !== null && weddingAfter <= 0
                ? "Đã dùng hết sức chứa toàn đám cưới."
                : planAfter !== null && planAfter <= 0
                  ? "Đã dùng hết hạn mức khách của gói."
                  : PARTY_RECEPTION_PLACES_MESSAGE;
      return { localAfter, canAdd, reason };
    },
  };
}
