"use client";

import MiniPlayerWave from "./MiniPlayerWave";
import { LiquidSlider } from "@/components/ui/liquid-slider";

import { reportPlayback } from "@/lib/client/media-playback";
import { useTranslation } from "@/components/LocaleProvider";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMediaPortalTarget } from "@/lib/client/media-portal-targets";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { FaPlay, FaPause } from "react-icons/fa";
import { clearVoicePlaylist, getVoiceQueue, publishVoiceState, removeDeletedVoices, VOICE_PLAY_EVENT, type VoicePlayRequest, type VoiceTrack } from "@/lib/client/voice-playback";
import { MESSAGES_DELETED_EVENT, readActiveDeletedMessages } from "@/lib/client/deleted-messages";
import { getCachedMediaUrl } from "@/lib/client/media-cache";
import { loadEncryptedMediaBlob, resolveEncryptedMediaUrl } from "@/lib/client/media-crypto";
import { CALL_PLAYBACK_CHANGED, isCallPlaybackActive } from "@/lib/client/call-playback";
import { getChatHeaderVisualStyle } from "@/lib/client/panel-visual";
import { LIVE_BACKGROUND_STORAGE_KEY, LIVE_BACKGROUND_UPDATED_EVENT, loadLiveBackgroundSettings } from "@/lib/client/live-background";
import { showAppToast } from "@/lib/client/app-toast";

function formatTime(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return Math.floor(seconds / 60) + ":" + (seconds % 60).toString().padStart(2, "0");
}

export default function GlobalVoicePlayer() {
  const t = useTranslation();
  const pathname = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const activeRef = useRef<VoicePlayRequest | null>(null);
  const queueRef = useRef<VoiceTrack[]>([]);
  const requestSeq = useRef(0);
  const playingRef = useRef(false);
  const rateRef = useRef(1);
  const [track, setTrack] = useState<VoicePlayRequest | null>(null);
  const [visible, setVisible] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [durationMs, setDurationMs] = useState(0);
  const [positionMs, setPositionMs] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isMobile, setIsMobile] = useState(false);
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [transparentVisual, setTransparentVisual] = useState(true);
  const isAppRoute = pathname?.startsWith("/app") ?? false;
  const listTarget = useMediaPortalTarget("global-voice-list-slot", isAppRoute);
  const chatTarget = useMediaPortalTarget("global-voice-chat-slot", isAppRoute);
  const miniPlayerStyle = useMemo(() => ({ ...getChatHeaderVisualStyle(transparentVisual), border: 0, borderRadius: 999 }), [transparentVisual]);
  const src = track?.src ?? "";
  const author = track?.author || t("Голосовое сообщение");
  const progressPercent = durationMs ? Math.min(100, Math.max(0, positionMs / durationMs * 100)) : 0;

  const pause = useCallback(() => {
    requestSeq.current += 1;
    audioRef.current?.pause();
    playingRef.current = false;
    setPlaying(false);
  }, []);

  const close = useCallback(() => {
    pause();
    queueRef.current = [];
    activeRef.current = null;
    const audio = audioRef.current;
    if (audio) { audio.removeAttribute("src"); audio.load(); }
    setTrack(null);
    setVisible(false);
    setPositionMs(0);
    setDurationMs(0);
  }, [pause]);

  const start = useCallback(async (next: VoicePlayRequest) => {
    if (isCallPlaybackActive()) {
      showAppToast({ type: "error", title: t("Вы сейчас в звонке.") });
      return;
    }
    const audio = audioRef.current;
    if (!audio || !next.src) return;
    const seq = ++requestSeq.current;
    audio.pause();
    activeRef.current = next;
    setTrack(next);
    setVisible(true);
    setDurationMs(next.durationMs || 0);
    setPositionMs(next.seekMs || 0);
    playingRef.current = true;
    setPlaying(true);
    window.dispatchEvent(new CustomEvent("eclipse:music-hide"));
    try {
      let url = next.src.includes("#eclipse-e2e=") ? resolveEncryptedMediaUrl(next.src) : getCachedMediaUrl(next.src) || next.src;
      if (!url) { await loadEncryptedMediaBlob(next.src); url = resolveEncryptedMediaUrl(next.src); }
      if (seq !== requestSeq.current) return;
      if (!url) throw new Error("Voice attachment is unavailable");
      audio.src = url;
      audio.playbackRate = rateRef.current;
      const seekSec = Math.max(0, next.seekMs || 0) / 1000;
      if (seekSec > 0) {
        if (audio.readyState >= 1) {
          audio.currentTime = seekSec;
        } else {
          const applySeek = () => {
            if (seq === requestSeq.current) {
              try { audio.currentTime = seekSec; } catch {}
            }
          };
          audio.addEventListener("loadedmetadata", applySeek, { once: true });
        }
      }
      await audio.play();
      if (seq !== requestSeq.current) return;
      reportPlayback(next.id);
      // Warm only the next attachment, never every voice in the conversation.
      const following = queueRef.current[0];
      if (following?.src.includes("#eclipse-e2e=")) resolveEncryptedMediaUrl(following.src);
    } catch {
      if (seq !== requestSeq.current) return;
      playingRef.current = false;
      setPlaying(false);
      showAppToast({ type: "error", title: t("Не удалось воспроизвести аудио") });
    }
  }, [t]);

  const toggle = useCallback(() => {
    if (playingRef.current) pause();
    else if (activeRef.current) void start({ ...activeRef.current, seekMs: (audioRef.current?.currentTime || 0) * 1000 });
  }, [pause, start]);

  useEffect(() => {
    publishVoiceState({ id: track?.id || "", src, playing, visible, durationMs, positionMs });
  }, [track, src, playing, visible, durationMs, positionMs]);

  useEffect(() => {
    const sync = () => setTransparentVisual(loadLiveBackgroundSettings().transparentVisual ?? true);
    const storage = (event: StorageEvent) => { if (!event.key || event.key === LIVE_BACKGROUND_STORAGE_KEY) sync(); };
    sync();
    window.addEventListener(LIVE_BACKGROUND_UPDATED_EVENT, sync);
    window.addEventListener("storage", storage);
    return () => { window.removeEventListener(LIVE_BACKGROUND_UPDATED_EVENT, sync); window.removeEventListener("storage", storage); };
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 767px)");
    const sync = () => setIsMobile(media.matches);
    const onVisibility = (event: Event) => setMobileChatOpen(Boolean((event as CustomEvent<{ mobileChatOpen?: boolean }>).detail?.mobileChatOpen));
    sync();
    media.addEventListener("change", sync);
    window.addEventListener("eclipse:mobile-chat-visibility", onVisibility);
    return () => { media.removeEventListener("change", sync); window.removeEventListener("eclipse:mobile-chat-visibility", onVisibility); };
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const duration = () => { if (Number.isFinite(audio.duration) && audio.duration > 0) setDurationMs(Math.round(audio.duration * 1000)); };
    const time = () => setPositionMs(Math.max(0, Math.round(audio.currentTime * 1000)));
    const onPlay = () => { playingRef.current = true; setPlaying(true); };
    const onPause = () => { playingRef.current = false; setPlaying(false); };
    const ended = () => {
      playingRef.current = false;
      setPlaying(false);
      const next = !isCallPlaybackActive() && queueRef.current.shift();
      if (next) void start(next);
      else { audio.currentTime = 0; setPositionMs(0); }
    };
    const error = () => { playingRef.current = false; setPlaying(false); queueRef.current = []; };
    audio.addEventListener("loadedmetadata", duration);
    audio.addEventListener("durationchange", duration);
    audio.addEventListener("timeupdate", time);
    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("ended", ended);
    audio.addEventListener("error", error);
    return () => {
      audio.removeEventListener("loadedmetadata", duration); audio.removeEventListener("durationchange", duration);
      audio.removeEventListener("timeupdate", time); audio.removeEventListener("play", onPlay); audio.removeEventListener("pause", onPause);
      audio.removeEventListener("ended", ended); audio.removeEventListener("error", error);
    };
  }, [start]);

  useEffect(() => {
    const onPlay = (event: Event) => {
      const next = (event as CustomEvent<VoicePlayRequest>).detail;
      if (!next?.id) return;
      const deleted = readActiveDeletedMessages();
      if (deleted.has(next.id)) return;
      if (activeRef.current?.id === next.id) {
        if (next.seekMs === undefined) toggle();
        else {
          const audio = audioRef.current;
          if (audio?.getAttribute("src") && playingRef.current) {
            audio.currentTime = next.seekMs / 1000; setPositionMs(next.seekMs);
          } else void start({ ...activeRef.current, seekMs: next.seekMs });
        }
        return;
      }
      const queue = getVoiceQueue(next.id).filter(item => !deleted.has(item.id));
      const selected = queue[0] || next;
      queueRef.current = queue.slice(1);
      void start({ ...selected, author: next.author || selected.author, seekMs: next.seekMs });
    };
    const onCall = () => { if (isCallPlaybackActive()) pause(); };
    const onAccount = () => { clearVoicePlaylist(); close(); };
    const onDeleted = (event: Event) => {
      const ids = (event as CustomEvent<ReadonlySet<string>>).detail;
      removeDeletedVoices(ids);
      if (activeRef.current && ids.has(activeRef.current.id)) close();
      else queueRef.current = queueRef.current.filter(queued => !ids.has(queued.id));
    };
    window.addEventListener(VOICE_PLAY_EVENT, onPlay);
    window.addEventListener("eclipse:voice-pause", pause);
    window.addEventListener("eclipse:voice-hide", close);
    window.addEventListener("eclipse:music-play", close);
    window.addEventListener(CALL_PLAYBACK_CHANGED, onCall);
    window.addEventListener(MESSAGES_DELETED_EVENT, onDeleted);
    window.addEventListener("eclipse:e2e-scope-changed", onAccount);
    return () => {
      window.removeEventListener(VOICE_PLAY_EVENT, onPlay); window.removeEventListener("eclipse:voice-pause", pause);
      window.removeEventListener("eclipse:voice-hide", close); window.removeEventListener("eclipse:music-play", close);
      window.removeEventListener(CALL_PLAYBACK_CHANGED, onCall); window.removeEventListener("eclipse:e2e-scope-changed", onAccount);
      window.removeEventListener(MESSAGES_DELETED_EVENT, onDeleted);
    };
  }, [close, pause, start, toggle]);

  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      requestSeq.current += 1;
      audio?.pause();
    };
  }, []);

  const seekToMs = (value: number) => {
    if (!audioRef.current || !durationMs) return;
    const next = Math.max(0, Math.min(durationMs, Math.round(value)));
    audioRef.current.currentTime = next / 1000;
    setPositionMs(next);
  };
  const cyclePlaybackRate = () => {
    const next = rateRef.current === 1 ? 1.5 : rateRef.current === 1.5 ? 2 : 1;
    rateRef.current = next; setPlaybackRate(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  };

  const renderPlayer = (variant: "list" | "chat") => (
    <motion.div
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -7 }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      data-voice-mini-player={variant}
      style={miniPlayerStyle}
      className="relative isolate h-9 w-full overflow-hidden rounded-full border-0 px-3 outline-none ring-0"
    >
      <MiniPlayerWave glass={transparentVisual} progress={progressPercent} playing={playing} onOpen={() => dialog.current?.showModal()} />
      <div className="relative pointer-events-none [&>button]:pointer-events-auto flex h-9 min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={toggle}
          className="grid h-6 w-6 shrink-0 place-items-center text-zinc-300 transition-colors hover:text-white"
          aria-label={playing ? t("Пауза голосового сообщения") : t("Продолжить голосовое сообщение")}
        >
          {playing ? <FaPause size={13} /> : <FaPlay size={13} className="translate-x-[1px]" />}
        </button>
        <div className="min-w-0 flex-1 overflow-hidden">
          <p className="truncate text-[12px] font-medium leading-none text-zinc-200">{author}</p>
        </div>
        <span className="shrink-0 text-[10px] font-medium tabular-nums text-zinc-400">
          {formatTime(positionMs)} / {formatTime(durationMs)}
        </span>
        <button
          type="button"
          onClick={cyclePlaybackRate}
          className="grid h-6 min-w-7 shrink-0 place-items-center rounded-full px-1 text-[10px] font-semibold text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-zinc-100"
          aria-label={t("Скорость воспроизведения")}
        >
          {playbackRate}x
        </button>
        <button
          type="button"
          onClick={close}
          className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-zinc-100"
          aria-label={t("Закрыть голосовое сообщение")}
        >
          <X size={14} />
        </button>
      </div>

    </motion.div>
  );

  const showListPlayer = isAppRoute && visible && Boolean(src) && (!isMobile || !mobileChatOpen);
  const showChatPlayer = isAppRoute && visible && Boolean(src) && isMobile && mobileChatOpen;

  return (
    <>
      <audio
        data-global-voice-audio
        ref={audioRef}
        preload="metadata"
      />
      {isAppRoute && visible && src && (
        <dialog ref={dialog} aria-label={t("Голосовое сообщение")}
          className="m-auto w-[min(90vw,400px)] rounded-3xl bg-zinc-900 p-5 text-white backdrop:bg-black/50 [html.light_&]:bg-white [html.light_&]:text-black"
          onClick={event => {
            if (event.target !== event.currentTarget) return;
            const rect = event.currentTarget.getBoundingClientRect();
            if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.current?.close();
          }}>
          <div className="flex items-center justify-between gap-3">
            <strong className="truncate">{author}</strong>
            <button type="button" className="p-2" onClick={() => dialog.current?.close()} aria-label={t("Закрыть")}><X size={20} /></button>
          </div>
          <div className="mt-4">
            <LiquidSlider
              min={0}
              max={Math.max(1, durationMs)}
              step={1000}
              value={Math.min(positionMs, durationMs)}
              disabled={!durationMs}
              ariaLabel={t("Прогресс голосового сообщения")}
              onChange={seekToMs}
            />
          </div>
          <div className="flex justify-between text-xs tabular-nums opacity-70">
            <span>{formatTime(positionMs)}</span><span>{formatTime(durationMs)}</span>
          </div>
          <div className="mt-2 grid grid-cols-3 items-center justify-items-center">
            <button type="button" onClick={cyclePlaybackRate} className="p-3" aria-label={t("Скорость воспроизведения")}>{playbackRate}x</button>
            <button type="button" onClick={toggle} className="p-3" aria-label={playing ? t("Пауза") : t("Воспроизвести")}>
              {playing ? <FaPause size={30} /> : <FaPlay size={30} />}
            </button>
          </div>
        </dialog>
      )}
      {listTarget
        ? createPortal(<AnimatePresence>{showListPlayer ? renderPlayer("list") : null}</AnimatePresence>, listTarget)
        : null}
      {chatTarget
        ? createPortal(<AnimatePresence>{showChatPlayer ? renderPlayer("chat") : null}</AnimatePresence>, chatTarget)
        : null}
    </>
  );
}
