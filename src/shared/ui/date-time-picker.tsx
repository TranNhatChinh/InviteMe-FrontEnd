"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, ChevronLeft, ChevronRight, Clock3 } from "lucide-react";
import { Button } from "./button";
import { cn } from "@/shared/lib/utils";

const pad = (value: number) => String(value).padStart(2, "0");
const datePart = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export function DateTimePicker({
  name,
  label,
  defaultValue = "",
  timezone = "Asia/Ho_Chi_Minh",
  dateOnly = false,
  onValueChange,
}: {
  name: string;
  label: string;
  defaultValue?: string;
  timezone?: string;
  dateOnly?: boolean;
  onValueChange?: (nextValue: string) => void;
}) {
  const [value, setValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(defaultValue);
  const [month, setMonth] = useState(
    () => new Date(`${defaultValue.slice(0, 10) || "2000-01-01"}T12:00:00`),
  );
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const today = () => {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    return `${parts.find((p) => p.type === "year")?.value}-${parts.find((p) => p.type === "month")?.value}-${parts.find((p) => p.type === "day")?.value}`;
  };
  const close = () => {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  };
  const commit = (next: string) => {
    if (dateOnly) next = next.slice(0, 10);
    setValue(next);
    if (next !== value) onValueChange?.(next);
    close();
  };
  const show = () => {
    const next = (dateOnly && value ? value + "T18:00" : value) || `${today()}T18:00`;
    setDraft(next);
    setMonth(new Date(`${next.slice(0, 10)}T12:00:00`));
    setOpen(true);
  };
  useLayoutEffect(() => {
    if (!open || !panel.current || !trigger.current) return;
    const place = () => {
      if (!trigger.current || !panel.current) return;
      const anchor = trigger.current.getBoundingClientRect();
      const box = panel.current;
      box.style.width = `${Math.min(352, window.innerWidth - 24)}px`;
      const height = box.getBoundingClientRect().height;
      box.style.left = `${Math.max(12, Math.min(anchor.left, window.innerWidth - box.offsetWidth - 12))}px`;
      box.style.top = `${anchor.bottom + height + 8 <= window.innerHeight - 12 ? anchor.bottom + 8 : Math.max(12, anchor.top - height - 8)}px`;
    };
    place();
    panel.current
      .querySelector<HTMLButtonElement>('[aria-pressed="true"]')
      ?.focus({ preventScroll: true });
    const outside = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !panel.current?.contains(event.target) &&
        !trigger.current?.contains(event.target)
      )
        setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("resize", place);
    };
  }, [open]);
  const first = new Date(month.getFullYear(), month.getMonth(), 1, 12);
  const start = new Date(first);
  start.setDate(1 - ((first.getDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, index) => {
    const day = new Date(start);
    day.setDate(start.getDate() + index);
    return day;
  });
  return (
    <div className="space-y-2 text-sm">
      <span id={`${id}-label`} className="block">
        {label}
      </span>
      <input type="hidden" name={name} value={value} />
      <button
        ref={trigger}
        type="button"
        aria-labelledby={`${id}-label ${id}-value`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? `${id}-dialog` : undefined}
        onClick={() => (open ? close() : show())}
        className="flex h-11 w-full items-center gap-3 rounded-xl border border-input bg-background px-3 text-left shadow-sm transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span
          id={`${id}-value`}
          className={cn("flex-1 tabular-nums", !value && "text-muted-foreground")}
        >
          {value
            ? `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}` +
              (dateOnly ? "" : " · " + value.slice(11, 16))
            : dateOnly
              ? "Chọn ngày"
              : "Chọn ngày và giờ"}
        </span>
        <CalendarDays className="size-4 text-primary" aria-hidden="true" />
      </button>
      {open &&
        createPortal(
          <div
            ref={panel}
            id={`${id}-dialog`}
            role="dialog"
            onChange={(event) => event.stopPropagation()}
            aria-modal="true"
            aria-label={`Chọn ${label.toLowerCase()}`}
            className="fixed z-[110] max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-2xl border border-primary/20 bg-card p-4 shadow-xl shadow-foreground/10"
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                close();
              }
              if (event.key === "Tab") {
                const items = Array.from(
                  event.currentTarget.querySelectorAll<HTMLElement>(
                    "button:not(:disabled), input:not(:disabled)",
                  ),
                );
                const first = items[0],
                  last = items[items.length - 1];
                if (event.shiftKey && document.activeElement === first) {
                  event.preventDefault();
                  last?.focus();
                } else if (!event.shiftKey && document.activeElement === last) {
                  event.preventDefault();
                  first?.focus();
                }
              }
            }}
          >
            <div className="mb-3 flex items-center justify-between">
              <p aria-live="polite" className="font-semibold capitalize">
                {new Intl.DateTimeFormat("vi-VN", { month: "long", year: "numeric" }).format(month)}
              </p>
              <div className="flex gap-1">
                {[-1, 1].map((step) => (
                  <button
                    key={step}
                    type="button"
                    aria-label={step < 0 ? "Tháng trước" : "Tháng sau"}
                    onClick={() =>
                      setMonth(new Date(month.getFullYear(), month.getMonth() + step, 1, 12))
                    }
                    className="grid size-8 place-items-center rounded-lg text-primary hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {step < 0 ? (
                      <ChevronLeft className="size-4" />
                    ) : (
                      <ChevronRight className="size-4" />
                    )}
                  </button>
                ))}
              </div>
            </div>
            <div
              className="grid grid-cols-7 text-center text-xs text-muted-foreground"
              aria-hidden="true"
            >
              {["T2", "T3", "T4", "T5", "T6", "T7", "CN"].map((day) => (
                <span key={day} className="py-2">
                  {day}
                </span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1" aria-label="Ngày trong tháng">
              {days.map((day) => {
                const date = datePart(day),
                  selected = date === draft.slice(0, 10);
                return (
                  <button
                    key={date}
                    type="button"
                    aria-label={new Intl.DateTimeFormat("vi-VN", { dateStyle: "full" }).format(day)}
                    aria-pressed={selected}
                    onClick={() => setDraft(`${date}T${draft.slice(11)}`)}
                    onKeyDown={(event) => {
                      const move = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[
                        event.key
                      ];
                      if (move !== undefined) {
                        event.preventDefault();
                        const next = new Date(day);
                        next.setDate(day.getDate() + move);
                        setDraft(`${datePart(next)}T${draft.slice(11)}`);
                        setMonth(new Date(next.getFullYear(), next.getMonth(), 1, 12));
                        requestAnimationFrame(() =>
                          panel.current
                            ?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
                            ?.focus({ preventScroll: true }),
                        );
                      }
                    }}
                    className={cn(
                      "grid h-9 place-items-center rounded-lg text-sm tabular-nums transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      day.getMonth() !== month.getMonth() && "text-muted-foreground/50",
                      selected && "bg-primary text-primary-foreground hover:bg-primary-hover",
                      date === today() && !selected && "ring-1 ring-inset ring-primary/40",
                    )}
                  >
                    {day.getDate()}
                  </button>
                );
              })}
            </div>
            {!dateOnly && (
              <div className="mt-3 flex items-center gap-3 border-t pt-3">
                <Clock3 className="size-4 text-primary" aria-hidden="true" />
                <span className="flex-1 text-sm">
                  Giờ <span className="text-xs text-muted-foreground">(24h)</span>
                </span>
                <input
                  aria-label="Giờ"
                  type="number"
                  min={0}
                  max={23}
                  value={Number(draft.slice(11, 13))}
                  onChange={(event) => {
                    const n = Number(event.target.value);
                    if (Number.isInteger(n) && n >= 0 && n <= 23)
                      setDraft(`${draft.slice(0, 11)}${pad(n)}${draft.slice(13)}`);
                  }}
                  className="h-10 w-16 rounded-lg border bg-background px-2 text-center tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                <span>:</span>
                <input
                  aria-label="Phút"
                  type="number"
                  min={0}
                  max={59}
                  value={Number(draft.slice(14, 16))}
                  onChange={(event) => {
                    const n = Number(event.target.value);
                    if (Number.isInteger(n) && n >= 0 && n <= 59)
                      setDraft(`${draft.slice(0, 14)}${pad(n)}`);
                  }}
                  className="h-10 w-16 rounded-lg border bg-background px-2 text-center tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>
            )}
            <div className="mt-4 flex items-center justify-between gap-2">
              <button
                type="button"
                className="rounded-lg px-2 py-2 text-sm text-muted-foreground hover:bg-muted"
                onClick={() => commit("")}
              >
                Xóa
              </button>
              <button
                type="button"
                className="rounded-lg px-2 py-2 text-sm text-primary hover:bg-primary/10"
                onClick={() => {
                  const date = today();
                  setDraft(`${date}T${draft.slice(11)}`);
                  setMonth(new Date(`${date}T12:00:00`));
                }}
              >
                Hôm nay
              </button>
              <Button type="button" size="sm" onClick={() => commit(draft)}>
                Áp dụng
              </Button>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
