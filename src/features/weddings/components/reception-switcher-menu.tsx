"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  CalendarDays,
  CalendarHeart,
  Check,
  ChevronsUpDown,
  Info,
  Layers3,
  MapPin,
  Plus,
} from "lucide-react";
import { cn } from "@/shared/lib/utils";

export type ReceptionOption = {
  id: string;
  label: string;
  description: string;
  dateLabel?: string;
  venueName?: string;
  status?: "ACTIVE" | "FINALIZED" | "DELETING";
  legacy?: boolean;
};

export type ReceptionSwitcherLabels = {
  selectReception: string;
  menuTitle: string;
  emptyTitle: string;
  emptyDescription: string;
  manage: string;
  createNew?: string;
  countLabel?: string;
  statusActive?: string;
  statusFinalized?: string;
};

export function ReceptionSwitcherMenu({
  options,
  value,
  onSelect,
  managementHref,
  createHref,
  labels,
}: {
  options: ReceptionOption[];
  value: string;
  onSelect: (id: string) => void;
  managementHref?: string;
  createHref?: string;
  labels: ReceptionSwitcherLabels;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  const selected = options.find((option) => option.id === value);
  const copy = labels;
  const close = (restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) trigger.current?.focus();
  };

  useLayoutEffect(() => {
    if (!open || !trigger.current || !menu.current) return;
    const anchor = trigger.current.getBoundingClientRect();
    const panel = menu.current;
    panel.style.width = `${Math.min(Math.max(anchor.width, 288), window.innerWidth - 16)}px`;
    const bounds = panel.getBoundingClientRect();
    panel.style.left = `${Math.max(8, Math.min(anchor.left, window.innerWidth - bounds.width - 8))}px`;
    panel.style.top = `${anchor.bottom + bounds.height + 6 <= window.innerHeight - 8 ? anchor.bottom + 6 : Math.max(8, anchor.top - bounds.height - 6)}px`;
    (
      panel.querySelector<HTMLElement>('[aria-checked="true"]') ??
      panel.querySelector<HTMLElement>('[role^="menuitem"]')
    )?.focus();
    const outside = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !trigger.current?.contains(event.target) &&
        !menu.current?.contains(event.target)
      )
        setOpen(false);
    };
    const scroll = (event: Event) => {
      if (event.target instanceof Node && menu.current?.contains(event.target)) return;
      setOpen(false);
    };
    const resize = () => setOpen(false);
    document.addEventListener("pointerdown", outside);
    window.addEventListener("scroll", scroll, true);
    window.addEventListener("resize", resize);
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("scroll", scroll, true);
      window.removeEventListener("resize", resize);
    };
  }, [open]);

  const selectedFullTitle = selected
    ? [selected.label, selected.dateLabel || selected.description, selected.venueName]
        .filter(Boolean)
        .join(" · ")
    : copy.selectReception;

  const compactSubline = selected
    ? [selected.dateLabel || selected.description, options.length > 1 ? copy.countLabel : ""]
        .filter(Boolean)
        .join(" · ")
    : "";

  return (
    <div
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (
          next instanceof Node &&
          (trigger.current?.contains(next) || menu.current?.contains(next))
        )
          return;
        close();
      }}
    >
      <button
        ref={trigger}
        type="button"
        id={id}
        title={selectedFullTitle}
        aria-label={`${copy.menuTitle}: ${selected?.label ?? copy.emptyTitle}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? `${id}-menu` : undefined}
        className={cn(
          "group flex min-h-12 w-full items-center gap-2.5 rounded-lg border border-border bg-card px-2.5 py-2 text-left shadow-2xs transition-all hover:border-primary/55 hover:shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35",
          open && "border-primary/65 shadow-xs ring-2 ring-primary/15",
        )}
        onClick={() => setOpen(!open)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        <span
          className="flex size-8 shrink-0 items-center justify-center rounded-md bg-petal text-primary-hover transition-colors group-hover:bg-primary/20"
          aria-hidden="true"
        >
          <CalendarHeart className="size-4" strokeWidth={1.75} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-[13px] font-semibold leading-tight text-foreground">
              {selected?.label ?? copy.selectReception}
            </span>
            {selected?.status && (
              <span
                aria-hidden="true"
                className={cn(
                  "size-1.5 shrink-0 rounded-full",
                  selected.status === "FINALIZED" ? "bg-slate-400" : "bg-emerald-500",
                )}
              />
            )}
          </span>
          {compactSubline && (
            <span className="mt-0.5 block truncate text-[11px] leading-tight text-muted-foreground tabular-nums">
              {compactSubline}
            </span>
          )}
        </span>
        <ChevronsUpDown
          className="size-4 shrink-0 text-muted-foreground/80 transition-colors group-hover:text-foreground"
          aria-hidden="true"
        />
      </button>

      {open &&
        createPortal(
          <div
            ref={menu}
            id={`${id}-menu`}
            role="menu"
            aria-labelledby={id}
            className="fixed z-[100] max-h-[min(25rem,calc(100dvh-1rem))] overflow-y-auto rounded-xl border border-border bg-card p-1.5 shadow-xl shadow-foreground/10"
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                close(true);
              }
              if (event.key === "Tab") {
                close(true);
              }
              if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
                event.preventDefault();
                const items = Array.from(
                  event.currentTarget.querySelectorAll<HTMLElement>('[role^="menuitem"]'),
                );
                const current = items.indexOf(document.activeElement as HTMLElement);
                const index =
                  event.key === "Home"
                    ? 0
                    : event.key === "End"
                      ? items.length - 1
                      : (current + (event.key === "ArrowDown" ? 1 : -1) + items.length) %
                        items.length;
                items[index]?.focus();
              }
            }}
          >
            <div className="flex items-center justify-between gap-2 px-2.5 pt-1 pb-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {copy.menuTitle}
              </p>
              {copy.countLabel && options.length > 0 && (
                <span className="rounded-full bg-petal px-2 py-0.5 text-[10.5px] font-semibold text-primary-hover tabular-nums">
                  {copy.countLabel}
                </span>
              )}
            </div>

            {options.length === 0 && (
              <div className="flex gap-3 px-3 py-4">
                <Info className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
                <div>
                  <p className="text-sm font-medium">{copy.emptyTitle}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{copy.emptyDescription}</p>
                </div>
              </div>
            )}

            <div className="space-y-0.5">
              {options.map((option) => {
                const checked = option.id === value;
                const isFinalized = option.status === "FINALIZED";
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={checked}
                    tabIndex={-1}
                    className={cn(
                      "flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left outline-none transition-colors hover:bg-petal/75 focus-visible:bg-petal/75",
                      checked && "bg-petal/90",
                    )}
                    onClick={() => {
                      close(true);
                      if (option.id !== value) onSelect(option.id);
                    }}
                  >
                    <span
                      className={cn(
                        "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md border",
                        checked
                          ? "border-primary/30 bg-card text-primary-hover"
                          : "border-border/80 bg-background text-muted-foreground",
                      )}
                      aria-hidden="true"
                    >
                      <CalendarHeart className="size-3.5" strokeWidth={1.75} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span
                          className={cn(
                            "truncate text-[13px] leading-snug",
                            checked
                              ? "font-semibold text-primary-hover"
                              : "font-medium text-foreground",
                          )}
                        >
                          {option.label}
                        </span>
                        {option.status && (copy.statusActive || copy.statusFinalized) && (
                          <span
                            className={cn(
                              "shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium leading-none",
                              isFinalized
                                ? "bg-slate-100 text-slate-600"
                                : "bg-emerald-50 text-emerald-700",
                            )}
                          >
                            {isFinalized ? copy.statusFinalized : copy.statusActive}
                          </span>
                        )}
                      </span>
                      {option.dateLabel || option.venueName ? (
                        <span className="mt-1 flex flex-col gap-0.5 text-[11px] leading-snug text-muted-foreground">
                          {option.dateLabel && (
                            <span className="inline-flex items-center gap-1 truncate tabular-nums">
                              <CalendarDays
                                className="size-3 shrink-0 opacity-75"
                                aria-hidden="true"
                              />
                              <span className="truncate">{option.dateLabel}</span>
                            </span>
                          )}
                          {option.venueName && (
                            <span className="inline-flex items-center gap-1 truncate">
                              <MapPin className="size-3 shrink-0 opacity-75" aria-hidden="true" />
                              <span className="truncate">{option.venueName}</span>
                            </span>
                          )}
                        </span>
                      ) : option.description ? (
                        <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                          {option.description}
                        </span>
                      ) : null}
                    </span>
                    {checked && (
                      <span
                        className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/20 text-primary-hover"
                        aria-hidden="true"
                      >
                        <Check className="size-3" strokeWidth={2.5} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {(createHref || managementHref) && (
              <div className="mt-1.5 space-y-0.5 border-t border-border/80 pt-1.5">
                {createHref && copy.createNew && (
                  <Link
                    href={createHref}
                    role="menuitem"
                    tabIndex={-1}
                    onClick={() => close()}
                    className="flex min-h-9 items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-primary-hover transition-colors hover:bg-petal focus-visible:bg-petal focus-visible:outline-none"
                  >
                    <Plus className="size-4 shrink-0" aria-hidden="true" />
                    {copy.createNew}
                  </Link>
                )}
                {managementHref && (
                  <Link
                    href={managementHref}
                    role="menuitem"
                    tabIndex={-1}
                    onClick={() => close()}
                    className="flex min-h-9 items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-petal/70 focus-visible:bg-petal/70 focus-visible:outline-none"
                  >
                    <Layers3 className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    {copy.manage}
                  </Link>
                )}
              </div>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}
