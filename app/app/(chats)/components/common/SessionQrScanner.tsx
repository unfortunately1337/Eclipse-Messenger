"use client";

import { useTranslation } from "@/components/LocaleProvider";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, RefreshCw } from "lucide-react";
import { useIsPresent } from "framer-motion";
import { apiRequest } from "@/lib/client/http";
import { extractLoginQrToken, extractLoginQrSecret } from "@/lib/client/login-qr-token";
import { encryptQrKeyTransfer } from "@/lib/client/e2e-qr-transfer";
import { createQrFrameReader } from "@/lib/client/inverted-qr-reader";
import { parseProfileQrUrl } from "@/lib/client/profile-qr";

type ScannerState = "starting" | "scanning" | "approving" | "success" | "error";
export default function SessionQrScanner({ onSuccess, onCancel, allowProfileCodes = false }: {
  onSuccess: () => void;
  onCancel?: () => void;
  allowProfileCodes?: boolean;
}) {
  const t = useTranslation();
  const present = useIsPresent();
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [state, setState] = useState<ScannerState>("starting");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const onSuccessRef = useRef(onSuccess);
  useEffect(() => { onSuccessRef.current = onSuccess; }, [onSuccess]);
  const stop = useCallback(() => {
    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;
  }, []);

  useEffect(() => {
    if (!present) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastRejected = "";
    const wait = (callback: () => void, delay: number) => { if (active) timer = setTimeout(callback, delay); };
    const run = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera unavailable");
        const media = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { exact: "environment" }, width: { ideal: 1280 } } });
        if (!active) { media.getTracks().forEach(track => track.stop()); return; }
        stream.current = media;
        const track = media.getVideoTracks()[0];
        const capabilities = track?.getCapabilities?.() as (MediaTrackCapabilities & { zoom?: { min: number; max: number } }) | undefined;
        if (capabilities?.zoom) {
          const zoom = Math.max(capabilities.zoom.min, Math.min(1, capabilities.zoom.max));
          await track.applyConstraints({ advanced: [{ zoom } as MediaTrackConstraintSet] }).catch(() => {});
        }
        if (!active || !video.current) return;
        video.current.srcObject = media;
        await video.current.play();
        const reader = await createQrFrameReader();
        if (!active) return;
        setState("scanning");
        const scan = async () => {
          if (!active || !video.current) return;
          let raw: string;
          try { raw = await reader.scanVideo(video.current); }
          catch { wait(() => void scan(), 180); return; }
          if (!active) return;
          if (raw === lastRejected) { wait(() => void scan(), 250); return; }
          const token = extractLoginQrToken(raw, window.location.origin);
          if (!token) {
            const url = allowProfileCodes ? parseProfileQrUrl(raw, window.location.origin) : null;
            if (url) { stop(); window.location.assign(url); return; }
            lastRejected = raw;
            setError(t(allowProfileCodes ? "Поддерживаются только QR-коды Eclipse." : "Это не код входа. Отсканируйте QR-код на экране входа Eclipse."));
            wait(() => void scan(), 250);
            return;
          }
          setState("approving"); setError("");
          try {
            const secret = extractLoginQrSecret(raw, window.location.origin);
            const keyTransfer = secret ? await encryptQrKeyTransfer(token, secret) : undefined;
            if (!active) return;
            const result = await apiRequest<{ success: boolean }>("/api/auth/qr/approve", { method: "POST", body: JSON.stringify({ qrToken: token, keyTransfer }) });
            if (!active) return;
            if (!result.success) throw new Error(t("Не удалось подключить устройство"));
            stop(); setState("success");
            wait(() => onSuccessRef.current(), 350);
          } catch (reason) {
            if (!active) return;
            lastRejected = raw;
            setError(reason instanceof Error ? reason.message : t("Не удалось подключить устройство"));
            setState("scanning");
            wait(() => void scan(), 250);
          }
        };
        void scan();
      } catch (reason) {
        if (!active) return;
        console.error("QR camera initialization failed", reason);
        stop(); setState("error");
        setError(t(/NotAllowed|Permission|denied/i.test(String(reason)) ? "Разрешите доступ к камере в настройках браузера." : "Не удалось открыть заднюю камеру. Проверьте доступ к камере и попробуйте снова."));
      }
    };
    void run();
    return () => { active = false; if (timer) clearTimeout(timer); stop(); };
  }, [allowProfileCodes, attempt, present, stop, t]);

  return <div data-session-qr-scanner data-qr-scanner-state={state} className="relative h-full min-h-0 w-full flex-1 overflow-hidden bg-black">
    <video ref={video} data-session-qr-video autoPlay playsInline muted className="absolute inset-0 h-full w-full object-contain" />
    <div className="pointer-events-none absolute inset-x-0 top-0 h-[38%] bg-gradient-to-b from-black/50 to-transparent" />
    <button type="button" onClick={onCancel} aria-label={t("Назад")} className="profile-qr-control absolute left-4 top-4 z-20 grid size-11 cursor-pointer place-items-center rounded-full"><ArrowLeft size={22} /></button>
    <div data-qr-camera-copy className="pointer-events-none absolute inset-x-5 top-20 z-10 text-center text-white drop-shadow-[0_2px_5px_rgba(0,0,0,.6)]">
      <h3 className="text-[27px] font-semibold leading-tight">{t(allowProfileCodes ? "Сканировать QR-код" : "Подключить устройство")}</h3>
      <p className="mx-auto mt-3 max-w-[360px] text-[15px] leading-6">{t(allowProfileCodes ? "Наведите камеру на QR-код Eclipse, чтобы открыть профиль, группу или канал." : "Откройте eclip.su на компьютере или другом устройстве и наведите камеру на QR-код на странице входа.")}</p>
    </div>
    <div data-qr-camera-frame className="pointer-events-none absolute left-1/2 top-[52%] aspect-square w-[72%] max-w-[320px] -translate-x-1/2 -translate-y-1/2">
      {["left-0 top-0 border-l-[3px] border-t-[3px] rounded-tl-xl", "right-0 top-0 border-r-[3px] border-t-[3px] rounded-tr-xl", "left-0 bottom-0 border-l-[3px] border-b-[3px] rounded-bl-xl", "right-0 bottom-0 border-r-[3px] border-b-[3px] rounded-br-xl"].map(corner => <span key={corner} className={`absolute h-7 w-7 border-white/90 ${corner}`} />)}
    </div>
    {(state !== "scanning" || error) && <div data-qr-camera-copy className="absolute inset-x-5 bottom-8 z-10 text-center text-white">
      <div role="status" className="mx-auto max-w-[360px] rounded-2xl bg-black/60 px-4 py-3 text-[14px] leading-5 backdrop-blur-md">
        {state === "success" && <Check size={28} className="mx-auto mb-2" />}
        {state === "success" ? t("Устройство подключено") : state === "approving" ? t("Подключаем устройство…") : state === "starting" ? t("Включаем камеру…") : error}
      </div>
      {state === "error" && <button type="button" onClick={() => { setError(""); setState("starting"); setAttempt(value => value + 1); }} className="profile-qr-control mx-auto mt-3 flex h-11 cursor-pointer items-center justify-center gap-2 rounded-full px-5 text-[14px]"><RefreshCw size={17} />{t("Попробовать снова")}</button>}
    </div>}
  </div>;
}
