"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { Check, ChevronDown, Layers3, CalendarHeart, Info } from "lucide-react";
import { cn } from "@/shared/lib/utils";

type ReceptionOption = { id: string; label: string; description: string; legacy?: boolean };
type ReceptionSwitcherLabels = {
  selectReception: string;
  menuTitle: string;
  emptyTitle: string;
  emptyDescription: string;
  manage: string;
};

export function ReceptionSwitcherMenu({
  options,
  value,
  onSelect,
  managementHref,
  labels,
}: {
  options: ReceptionOption[];
  value: string;
  onSelect: (id: string) => void;
  managementHref?: string;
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
    panel.style.width = `${Math.min(Math.max(anchor.width, 224), window.innerWidth - 16)}px`;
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

  const Icon = CalendarHeart;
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
        aria-label={`${copy.menuTitle}: ${selected?.label ?? copy.emptyTitle}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? `${id}-menu` : undefined}
        className="flex min-h-11 w-full items-center rounded-xl border border-primary/15 bg-background/70 px-2.5 py-1.5 text-left transition-colors hover:border-primary/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
        onClick={() => setOpen(!open)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        <span
          className="mr-2.5 flex w-8 shrink-0 items-center justify-center border-r border-primary/15 pr-2 text-primary"
          aria-hidden="true"
        >
          <Icon className="size-5" strokeWidth={1.4} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold leading-4">
            {selected?.label ?? copy.selectReception}
          </span>
          {selected && (
            <span className="mt-0.5 block truncate text-[0.7rem] leading-4 text-muted-foreground">
              {selected?.description}
            </span>
          )}
        </span>
        <ChevronDown
          className={cn(
            "ml-2 size-4 shrink-0 text-foreground/70 transition-transform",
            open && "rotate-180",
          )}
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
            className="fixed z-[100] max-h-[min(22rem,calc(100dvh-1rem))] overflow-y-auto rounded-2xl border border-primary/15 bg-card p-1.5 shadow-xl shadow-foreground/10"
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
            <p className="px-2.5 pt-1 pb-2 text-[0.65rem] font-semibold uppercase tracking-wider text-muted-foreground">
              {copy.menuTitle}
            </p>
            {options.length === 0 && (
              <div className="flex gap-3 px-3 py-4">
                <Info className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
                <div>
                  <p className="text-sm font-medium">{copy.emptyTitle}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{copy.emptyDescription}</p>
                </div>
              </div>
            )}
            {options.map((option) => {
              const OptionIcon = CalendarHeart;
              const checked = option.id === value;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={checked}
                  tabIndex={-1}
                  className={cn(
                    "flex min-h-12 w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left outline-none transition-colors hover:bg-primary/10 focus-visible:bg-primary/10",
                    checked && "bg-primary/[0.07]",
                  )}
                  onClick={() => {
                    close(true);
                    if (option.id !== value) onSelect(option.id);
                  }}
                >
                  <span
                    className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-primary/10 bg-primary/5 text-primary"
                    aria-hidden="true"
                  >
                    <OptionIcon className="size-4" strokeWidth={1.5} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{option.label}</span>
                    {option.description && (
                      <span className="block truncate text-xs text-muted-foreground">
                        {option.description}
                      </span>
                    )}
                  </span>
                  {checked && <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />}
                </button>
              );
            })}
            {managementHref && (
              <div className="mt-1 border-t border-border/70 pt-1">
                <Link
                  href={managementHref}
                  role="menuitem"
                  tabIndex={-1}
                  onClick={() => close()}
                  className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium hover:bg-primary/10 focus-visible:bg-primary/10 focus-visible:outline-none"
                >
                  <Layers3 className="size-5 text-primary" aria-hidden="true" />
                  {copy.manage}
                </Link>
              </div>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}
