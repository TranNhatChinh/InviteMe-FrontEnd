"use client";

import { useMemo, useState } from "react";
import { getImageProps } from "next/image";
import { useTranslation } from "react-i18next";
import { Download, FileSpreadsheet, Printer } from "lucide-react";
import { useRuntime } from "@/core/config/runtime";
import { Button } from "@/shared/ui/button";
import { Modal } from "@/shared/ui/modal";
import { useLanguage } from "@/i18n/language-context";
import {
  exportSeatingExcel,
  type CanvasLayout,
  type SeatingPlan,
} from "../api/planning-seating.api";
import {
  buildAlphabeticalSeatingDirectory,
  buildPrintableSeatingHtml,
  buildSeatingTableGroups,
  type FloorPictures,
  type SeatingPrintMode,
} from "../utils/seating-export";
import { seatingObjectImages } from "./seating-object-palette";

// The same pictures as on the canvas, resized: the originals are about 2 MB each.
const floorPictures: FloorPictures = Object.fromEntries(
  Object.entries(seatingObjectImages).map(([kind, src]) => [
    kind,
    getImageProps({ src, alt: "", width: 384, height: 384 }).props.src,
  ]),
);

export function SeatingExportDialog({
  plan,
  weddingId,
  receptionId,
  receptionName,
  getLayout,
  disabled = false,
  menuItem = false,
  onOpenModal,
}: {
  plan: SeatingPlan;
  weddingId: string;
  receptionId?: string;
  receptionName?: string | null;
  /** What the canvas shows now, moves that are not saved yet included. */
  getLayout: () => CanvasLayout | null;
  disabled?: boolean;
  menuItem?: boolean;
  onOpenModal?: () => void;
}) {
  const { t } = useTranslation("guestPlanning", { keyPrefix: "seating.export" });
  const { language } = useLanguage();
  const { api } = useRuntime();
  const [open, setOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<SeatingPrintMode>("by-table");
  const [includeDeclined, setIncludeDeclined] = useState(false);
  const [includeReserve, setIncludeReserve] = useState(true);
  const [showCheckInBox, setShowCheckInBox] = useState(false);
  const [layout, setLayout] = useState<CanvasLayout | null>(null);

  const tableGroups = useMemo(
    () => (open ? buildSeatingTableGroups(plan, { includeDeclined, includeReserve }) : []),
    [open, plan, includeDeclined, includeReserve],
  );
  const alphaBuckets = useMemo(
    () =>
      open && mode === "alphabetical"
        ? buildAlphabeticalSeatingDirectory(plan, { includeDeclined, includeReserve })
        : [],
    [open, mode, plan, includeDeclined, includeReserve],
  );

  const floorPage = useMemo(
    () =>
      open && mode === "floor" && tableGroups.length > 0
        ? buildPrintableSeatingHtml(plan, {
            title: receptionName || t("defaultTitle"),
            mode,
            includeDeclined,
            includeReserve,
            language: language === "en" ? "en" : "vi",
            layout,
            pictures: floorPictures,
          })
        : "",
    [
      open,
      mode,
      tableGroups,
      plan,
      receptionName,
      t,
      layout,
      includeDeclined,
      includeReserve,
      language,
    ],
  );

  async function handleDownloadExcel() {
    setDownloading(true);
    setError("");
    try {
      const blob = await exportSeatingExcel(api, weddingId, receptionId);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `so-do-cho-ngoi-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError(t("excelFailed"));
    } finally {
      setDownloading(false);
    }
  }

  function handlePrint() {
    setError("");
    const html = buildPrintableSeatingHtml(plan, {
      title: receptionName || t("defaultTitle"),
      mode,
      includeDeclined,
      includeReserve,
      showCheckInBox,
      language: language === "en" ? "en" : "vi",
      layout,
      pictures: floorPictures,
    });
    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    iframe.setAttribute("aria-hidden", "true");
    document.body.appendChild(iframe);
    const doc = iframe.contentDocument;
    const win = iframe.contentWindow;
    if (!doc || !win) {
      iframe.remove();
      setError(t("printFailed"));
      return;
    }
    doc.open();
    doc.write(html);
    doc.close();
    const print = () =>
      setTimeout(() => {
        try {
          win.focus();
          win.print();
        } finally {
          setTimeout(() => iframe.remove(), 1500);
        }
      }, 150);
    // The pictures of the hall map have to arrive first.
    if (doc.readyState === "complete") print();
    else win.addEventListener("load", print, { once: true });
  }

  return (
    <>
      {menuItem ? (
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            onOpenModal?.();
            setError("");
            setLayout(getLayout());
            setOpen(true);
          }}
          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-foreground transition hover:bg-muted disabled:opacity-50"
        >
          <Printer className="size-3.5 text-muted-foreground" aria-hidden="true" />
          <span>{t("trigger")}</span>
        </button>
      ) : (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={() => {
            setError("");
            setLayout(getLayout());
            setOpen(true);
          }}
        >
          <Printer className="size-4" aria-hidden="true" />
          {t("trigger")}
        </Button>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title={t("title")} size="wide">
        <div className="space-y-5 text-sm">
          {error && (
            <p
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
            >
              {error}
            </p>
          )}

          {/* Excel export card */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 font-semibold text-emerald-950">
                <FileSpreadsheet className="size-4 shrink-0 text-emerald-700" aria-hidden="true" />
                {t("excelTitle")}
              </p>
              <p className="mt-1 text-xs text-emerald-900/80">{t("excelDescription")}</p>
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={downloading}
              className="border-emerald-300 bg-white text-emerald-900 hover:bg-emerald-100"
              onClick={() => void handleDownloadExcel()}
            >
              <Download className="size-4" aria-hidden="true" />
              {downloading ? t("downloading") : t("downloadExcel")}
            </Button>
          </div>

          {/* Printable lobby board / reception handout */}
          <div className="space-y-3 rounded-2xl border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold text-foreground">{t("printTitle")}</h3>
                <p className="text-xs text-muted-foreground">{t("printDescription")}</p>
              </div>
              <Button type="button" onClick={handlePrint} disabled={tableGroups.length === 0}>
                <Printer className="size-4" aria-hidden="true" />
                {t("printAction")}
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-3 border-y py-2.5 text-xs">
              <div className="inline-flex rounded-full bg-muted p-0.5">
                {(["by-table", "alphabetical", "floor"] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={mode === value}
                    onClick={() => setMode(value)}
                    className={`rounded-full px-3 py-1 font-medium transition-colors ${
                      mode === value
                        ? "bg-white text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {t(
                      value === "floor"
                        ? "modeFloor"
                        : value === "by-table"
                          ? "modeByTable"
                          : "modeAlphabetical",
                    )}
                  </button>
                ))}
              </div>

              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={!includeDeclined}
                  onChange={(e) => setIncludeDeclined(!e.target.checked)}
                />
                <span>{t("hideDeclined")}</span>
              </label>

              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={includeReserve}
                  onChange={(e) => setIncludeReserve(e.target.checked)}
                />
                <span>{t("includeReserve")}</span>
              </label>

              {mode !== "floor" && (
                <label className="inline-flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={showCheckInBox}
                    onChange={(e) => setShowCheckInBox(e.target.checked)}
                  />
                  <span>{t("showCheckInBox")}</span>
                </label>
              )}
            </div>

            {/* Preview */}
            <div className="max-h-[42dvh] overflow-y-auto rounded-xl border bg-muted/20 p-3">
              {mode === "floor" ? (
                floorPage ? (
                  <iframe
                    title={t("modeFloor")}
                    srcDoc={floorPage}
                    sandbox=""
                    className="block h-[38dvh] w-full rounded-lg bg-white"
                  />
                ) : (
                  <p className="py-6 text-center text-xs text-muted-foreground">{t("empty")}</p>
                )
              ) : mode === "by-table" ? (
                tableGroups.length === 0 ? (
                  <p className="py-6 text-center text-xs text-muted-foreground">{t("empty")}</p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {tableGroups.map(({ table, seats }) => (
                      <section
                        key={table.id}
                        className={`rounded-xl border bg-white p-3 ${
                          table.isReserve ? "border-dashed border-violet-300" : "border-border"
                        }`}
                      >
                        <div className="mb-2 flex items-center justify-between gap-2 border-b pb-1.5">
                          <span className="font-semibold text-foreground">{table.name}</span>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {seats.length}/{table.capacity}
                          </span>
                        </div>
                        {seats.length === 0 ? (
                          <p className="text-xs italic text-muted-foreground">{t("emptyTable")}</p>
                        ) : (
                          <ol className="space-y-1 text-xs">
                            {seats.map((seat) => (
                              <li
                                key={`${table.id}:${seat.seatNumber}`}
                                className="flex items-center justify-between gap-2"
                              >
                                <span className="min-w-0 truncate">
                                  <span className="mr-1.5 text-muted-foreground tabular-nums">
                                    {seat.seatNumber}.
                                  </span>
                                  <span>{seat.guestName}</span>
                                </span>
                                {showCheckInBox && (
                                  <span className="shrink-0 text-muted-foreground">
                                    {seat.isCheckedIn ? "☑" : "☐"}
                                  </span>
                                )}
                              </li>
                            ))}
                          </ol>
                        )}
                      </section>
                    ))}
                  </div>
                )
              ) : alphaBuckets.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">{t("empty")}</p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {alphaBuckets.map(({ letter, entries }) => (
                    <section key={letter} className="rounded-xl border bg-white p-3">
                      <div className="mb-2 flex items-center justify-between border-b pb-1">
                        <span className="font-semibold text-foreground">{letter}</span>
                        <span className="text-xs text-muted-foreground">{entries.length}</span>
                      </div>
                      <ul className="space-y-1 text-xs">
                        {entries.map((entry, idx) => (
                          <li
                            key={`${letter}:${idx}:${entry.tableName}:${entry.seatNumber}`}
                            className="flex items-center justify-between gap-2"
                          >
                            <span className="min-w-0 truncate">{entry.guestName}</span>
                            <span className="shrink-0 font-medium text-muted-foreground tabular-nums">
                              {entry.tableName} · #{entry.seatNumber}
                              {showCheckInBox ? (entry.isCheckedIn ? " ☑" : " ☐") : ""}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </section>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </Modal>
    </>
  );
}
