function datePartsAt(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  return Object.fromEntries(parts.map(({ type, value }) => [type, value]));
}

export function localDateTimeToIso(value: string, timeZone = "Asia/Ho_Chi_Minh") {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) throw new Error("weddings:validation.invalidDateTime");
  const [, year, month, day, hour, minute] = match;
  const target = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
  );
  const offsetAt = (instant: number) => {
    const parts = datePartsAt(new Date(instant), timeZone);
    return (
      Date.UTC(
        Number(parts.year),
        Number(parts.month) - 1,
        Number(parts.day),
        Number(parts.hour),
        Number(parts.minute),
      ) - instant
    );
  };
  const candidate = target - offsetAt(target);
  const check = datePartsAt(new Date(candidate), timeZone);
  if (
    Number(check.year) !== Number(year) ||
    Number(check.month) !== Number(month) ||
    Number(check.day) !== Number(day) ||
    Number(check.hour) !== Number(hour) ||
    Number(check.minute) !== Number(minute)
  )
    throw new Error("weddingEditor:validation.dateTimeNotInTimeZone");
  const offsetMinutes = Math.round(offsetAt(candidate) / 60_000);
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const absoluteOffset = Math.abs(offsetMinutes);
  return `${year}-${month}-${day}T${hour}:${minute}:00${sign}${String(Math.floor(absoluteOffset / 60)).padStart(2, "0")}:${String(absoluteOffset % 60).padStart(2, "0")}`;
}

export function isoToLocalDateTime(value: string | null, timeZone = "Asia/Ho_Chi_Minh") {
  if (!value) return "";
  const parts = datePartsAt(new Date(value), timeZone);
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}
