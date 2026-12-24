"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Camera, CameraOff, QrCode, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { playCheckInBeep } from "../utils/check-in-counter";

type DetectedCode = { rawValue: string };
type BarcodeDetectorInstance = {
  detect: (source: HTMLVideoElement) => Promise<DetectedCode[]>;
};
type BarcodeDetectorConstructor = new (options: { formats: string[] }) => BarcodeDetectorInstance;

export function QrCameraScanner({
  disabled = false,
  autoStart = false,
  onDetected,
  className,
}: {
  disabled?: boolean;
  autoStart?: boolean;
  onDetected: (value: string) => void;
  className?: string;
}) {
  const { t } = useTranslation("guests", { keyPrefix: "reception.camera" });
  const [active, setActive] = useState(autoStart);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [error, setError] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const onDetectedRef = useRef(onDetected);
  const soundRef = useRef(soundEnabled);

  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  useEffect(() => {
    soundRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    if (!active) return;
    let disposed = false;
    let stream: MediaStream | undefined;
    let timer: number | undefined;

    const stop = () => {
      disposed = true;
      if (timer !== undefined) window.clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
      if (videoRef.current) videoRef.current.srcObject = null;
    };

    async function start() {
      const Detector = (window as unknown as { BarcodeDetector?: BarcodeDetectorConstructor })
        .BarcodeDetector;
      if (!Detector) {
        setError(t("unsupported"));
        setActive(false);
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setError(t("unavailable"));
        setActive(false);
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" } },
        });
        if (disposed) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        const detector = new Detector({ formats: ["qr_code"] });

        const scan = async () => {
          if (disposed) return;
          try {
            const result = (await detector.detect(video)).find((item) => item.rawValue.trim());
            if (result) {
              if (soundRef.current) playCheckInBeep();
              setActive(false);
              onDetectedRef.current(result.rawValue);
              return;
            }
          } catch {
            // Camera frames can briefly fail while autofocus is adjusting.
          }
          if (!disposed) timer = window.setTimeout(() => void scan(), 180);
        };
        void scan();
      } catch (cause) {
        if (disposed) return;
        const name = cause instanceof Error ? cause.name : "";
        setError(name === "NotAllowedError" ? t("permission") : t("openFailed"));
        setActive(false);
      }
    }

    void start();
    return stop;
  }, [active, t]);

  return (
    <div className={`space-y-3 ${className ?? ""}`}>
      <div
        className={`relative aspect-[4/3] w-full overflow-hidden rounded-2xl border transition ${
          active
            ? "border-emerald-400/70 bg-stone-950 shadow-inner"
            : "border-border bg-gradient-to-br from-stone-50 via-card to-rose-50/40"
        }`}
        data-active={active}
      >
        {active ? (
          <video
            ref={videoRef}
            className="h-full w-full object-cover"
            muted
            playsInline
            aria-label={t("videoAria")}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2.5 p-6 text-center">
            <span className="grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary">
              <QrCode className="size-7" aria-hidden="true" />
            </span>
            <p className="max-w-xs text-sm font-medium text-foreground">{t("idle")}</p>
            <p className="max-w-xs text-xs text-muted-foreground">{t("hint")}</p>
          </div>
        )}

        {active && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 grid place-items-center"
          >
            <div className="relative size-48 rounded-2xl border-2 border-white/30 shadow-[0_0_0_999px_rgba(0,0,0,0.32)]">
              <span className="absolute -left-0.5 -top-0.5 size-6 rounded-tl-xl border-l-4 border-t-4 border-emerald-400" />
              <span className="absolute -right-0.5 -top-0.5 size-6 rounded-tr-xl border-r-4 border-t-4 border-emerald-400" />
              <span className="absolute -bottom-0.5 -left-0.5 size-6 rounded-bl-xl border-b-4 border-l-4 border-emerald-400" />
              <span className="absolute -bottom-0.5 -right-0.5 size-6 rounded-br-xl border-b-4 border-r-4 border-emerald-400" />
              <span className="absolute inset-x-3 top-1/2 h-0.5 -translate-y-1/2 animate-pulse rounded-full bg-emerald-400/90 shadow-[0_0_12px_rgba(52,211,153,0.9)]" />
            </div>
          </div>
        )}

        <div className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-xs">
          <span
            aria-hidden="true"
            className={`size-2 rounded-full ${active ? "animate-pulse bg-emerald-400" : "bg-stone-400"}`}
          />
          <span>{active ? t("active") : t("ready")}</span>
        </div>

        <button
          type="button"
          onClick={() => setSoundEnabled((prev) => !prev)}
          aria-pressed={soundEnabled}
          title={soundEnabled ? "Tắt âm thanh bíp" : "Bật âm thanh bíp"}
          className="absolute right-3 top-3 grid size-8 place-items-center rounded-full bg-black/65 text-white backdrop-blur-xs transition hover:bg-black/80"
        >
          {soundEnabled ? (
            <Volume2 className="size-3.5" aria-hidden="true" />
          ) : (
            <VolumeX className="size-3.5 text-stone-300" aria-hidden="true" />
          )}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant={active ? "outline" : "default"}
          className="h-11 flex-1 gap-2 rounded-xl"
          disabled={disabled}
          onClick={() => {
            setError("");
            setActive((value) => !value);
          }}
          aria-pressed={active}
        >
          {active ? (
            <CameraOff className="size-4" aria-hidden="true" />
          ) : (
            <Camera className="size-4" aria-hidden="true" />
          )}
          <span>{active ? t("off") : t("on")}</span>
        </Button>
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-950">
          {error}
        </p>
      )}
    </div>
  );
}
