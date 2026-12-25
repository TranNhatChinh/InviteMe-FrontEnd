"use client";

import { ArrowDown, ArrowUp, Copy, FlipHorizontal2, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  captionHeight,
  isQr,
  isText,
  printFonts,
  type PrintGift,
  type PrintItem,
} from "@/shared/print-card/document";

const control = "min-h-10 w-full rounded-md border bg-background px-2 text-sm";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="grid gap-1 text-xs font-medium text-muted-foreground">
      {label}
      {children}
    </label>
  );
}

function NumberField({
  label,
  value,
  min,
  max,
  step = 0.5,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
}) {
  return (
    <Field label={label}>
      <input
        className={control}
        type="number"
        min={min}
        max={max}
        step={step}
        value={Math.round(value * 100) / 100}
        onChange={(event) => {
          const next = event.target.valueAsNumber;
          if (Number.isFinite(next)) onChange(Math.min(max, Math.max(min, next)));
        }}
      />
    </Field>
  );
}

export function ItemInspector({
  item,
  gifts,
  onChange,
  onDuplicate,
  onDelete,
  onLayer,
  onReplaceImage,
}: {
  item: PrintItem;
  gifts: PrintGift[];
  onChange: (patch: Partial<PrintItem>) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onLayer: (direction: 1 | -1) => void;
  onReplaceImage: () => void;
}) {
  const { t } = useTranslation("printCard");
  const iconButton =
    "inline-flex size-9 items-center justify-center rounded-md border bg-background hover:bg-muted";
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {!isQr(item) && (
          <button
            type="button"
            className={iconButton}
            onClick={onDuplicate}
            title={t("item.duplicate")}
            aria-label={t("item.duplicate")}
          >
            <Copy className="size-4" aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          className={iconButton}
          onClick={() => onLayer(1)}
          title={t("item.forward")}
          aria-label={t("item.forward")}
        >
          <ArrowUp className="size-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          className={iconButton}
          onClick={() => onLayer(-1)}
          title={t("item.backward")}
          aria-label={t("item.backward")}
        >
          <ArrowDown className="size-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          className={`${iconButton} text-destructive`}
          onClick={onDelete}
          title={t("item.delete")}
          aria-label={t("item.delete")}
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </button>
      </div>

      {item.type === "text" && (
        <Field label={t("item.text")}>
          <textarea
            className="min-h-24 w-full rounded-md border bg-background p-2 text-sm"
            maxLength={2000}
            value={item.text ?? ""}
            onChange={(event) => onChange({ text: event.target.value })}
          />
        </Field>
      )}
      {(item.type === "field" || item.type === "guestName" || item.type === "wording") && (
        <p className="rounded-md bg-muted p-2 text-xs">{t(`item.auto.${item.type}`)}</p>
      )}

      {isText(item) && (
        <>
          <Field label={t("item.font")}>
            <select
              className={control}
              value={item.font ?? printFonts[0]}
              onChange={(event) =>
                onChange({ font: event.target.value as (typeof printFonts)[number] })
              }
            >
              {printFonts.map((font) => (
                <option key={font}>{font}</option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <NumberField
              label={t("item.fontSize")}
              value={item.fontSize ?? 12}
              min={4}
              max={200}
              onChange={(fontSize) => onChange({ fontSize })}
            />
            <NumberField
              label={t("item.lineHeight")}
              value={item.lineHeight ?? 1.3}
              min={0.8}
              max={3}
              step={0.1}
              onChange={(lineHeight) => onChange({ lineHeight })}
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(["bold", "italic", "uppercase"] as const).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={Boolean(item[key])}
                className="h-9 rounded-md border px-3 text-xs aria-pressed:border-primary aria-pressed:bg-brand-soft"
                onClick={() => onChange({ [key]: !item[key] })}
              >
                {t(`item.${key}`)}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Field label={t("item.align")}>
              <select
                className={control}
                value={item.align ?? "center"}
                onChange={(event) =>
                  onChange({ align: event.target.value as "left" | "center" | "right" })
                }
              >
                {(["left", "center", "right"] as const).map((value) => (
                  <option key={value} value={value}>
                    {t(`item.aligns.${value}`)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("item.color")}>
              <input
                className={control}
                type="color"
                value={item.color ?? "#111111"}
                onChange={(event) => onChange({ color: event.target.value })}
              />
            </Field>
          </div>
        </>
      )}

      {item.type === "image" && (
        <>
          <button
            type="button"
            className="h-9 w-full rounded-md border text-sm hover:bg-muted"
            onClick={onReplaceImage}
          >
            {t("item.replaceImage")}
          </button>
          <div className="grid grid-cols-2 gap-2">
            <Field label={t("item.fit")}>
              <select
                className={control}
                value={item.fit ?? "cover"}
                onChange={(event) => onChange({ fit: event.target.value as "cover" | "contain" })}
              >
                <option value="cover">{t("item.fits.cover")}</option>
                <option value="contain">{t("item.fits.contain")}</option>
              </select>
            </Field>
            <Field label={t("item.shape")}>
              <select
                className={control}
                value={item.shape ?? "rect"}
                onChange={(event) =>
                  onChange({ shape: event.target.value as "rect" | "arch" | "ellipse" })
                }
              >
                {(["rect", "arch", "ellipse"] as const).map((value) => (
                  <option key={value} value={value}>
                    {t(`item.shapes.${value}`)}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <button
            type="button"
            aria-pressed={Boolean(item.flipX)}
            className="inline-flex h-9 items-center gap-2 rounded-md border px-3 text-xs aria-pressed:border-primary"
            onClick={() => onChange({ flipX: !item.flipX })}
          >
            <FlipHorizontal2 className="size-4" aria-hidden="true" />
            {t("item.flip")}
          </button>
        </>
      )}

      {item.type === "shape" && (
        <div className="grid grid-cols-2 gap-2">
          {item.shape !== "line" && (
            <Field label={t("item.fill")}>
              <input
                className={control}
                type="color"
                value={item.fill && item.fill !== "transparent" ? item.fill : "#ffffff"}
                onChange={(event) => onChange({ fill: event.target.value })}
              />
            </Field>
          )}
          <Field label={t("item.stroke")}>
            <input
              className={control}
              type="color"
              value={item.stroke ?? "#111111"}
              onChange={(event) => onChange({ stroke: event.target.value })}
            />
          </Field>
          <NumberField
            label={t("item.strokeWidth")}
            value={item.strokeWidth ?? 0}
            min={0}
            max={20}
            step={0.1}
            onChange={(strokeWidth) => onChange({ strokeWidth })}
          />
        </div>
      )}

      {isQr(item) ? (
        <>
          {item.type === "giftQr" && gifts.length > 1 && (
            <Field label={t("item.giftAccount")}>
              <select
                className={control}
                value={item.role}
                onChange={(event) => onChange({ role: event.target.value as "BRIDE" | "GROOM" })}
              >
                {gifts.map((gift) => (
                  <option key={gift.role} value={gift.role}>
                    {[t(`role.${gift.role}`), gift.bankName, gift.accountNumber]
                      .filter(Boolean)
                      .join(" · ")}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <NumberField
            label={t("item.qrSize")}
            value={item.width}
            min={25}
            max={80}
            onChange={(width) => onChange({ width, height: width + captionHeight(item.type) })}
          />
          <p className="text-xs text-muted-foreground">{t("item.qrHint")}</p>
        </>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <NumberField
            label={t("item.width")}
            value={item.width}
            min={0.5}
            max={700}
            onChange={(width) => onChange({ width })}
          />
          <NumberField
            label={t("item.height")}
            value={item.height}
            min={0.5}
            max={700}
            onChange={(height) => onChange({ height })}
          />
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <NumberField
          label={t("item.x")}
          value={item.x}
          min={-400}
          max={700}
          onChange={(x) => onChange({ x })}
        />
        <NumberField
          label={t("item.y")}
          value={item.y}
          min={-400}
          max={700}
          onChange={(y) => onChange({ y })}
        />
      </div>
      {!isQr(item) && (
        <NumberField
          label={t("item.rotation")}
          value={item.rotation}
          min={-360}
          max={360}
          step={1}
          onChange={(rotation) => onChange({ rotation })}
        />
      )}
      {(item.type === "image" || item.type === "shape") && (
        <Field label={t("item.opacity")}>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={item.opacity ?? 1}
            onChange={(event) => onChange({ opacity: event.target.valueAsNumber })}
          />
        </Field>
      )}
    </div>
  );
}
