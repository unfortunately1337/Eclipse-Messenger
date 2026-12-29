"use client";

import MiniPlayerWave from "./MiniPlayerWave";
import { LiquidSlider } from "@/components/ui/liquid-slider";
import { translate as t } from "@/lib/i18n/translate";
import { useTranslation } from "@/components/LocaleProvider";


import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Music2, X, Share, ArrowUpDown, Repeat, Volume2, VolumeX } from "lucide-react";
import { FaPlay, FaPause, FaBackward, FaForward } from "react-icons/fa";
import { useTheme } from "next-themes";
import { getUiAccentTokensByPreset } from "@/lib/client/theme-accent";
import { isSameProfileMusic, prepareProfileMusicMedia } from "@/lib/client/music-profile";
import { requestMusicShare } from "@/lib/client/music-share";
import { publishMusicState } from "@/lib/client/music-playback";
import { MESSAGES_DELETED_EVENT, readActiveDeletedMessages } from "@/lib/client/deleted-messages";
import { apiRequest } from "@/lib/client/http";
import { useMediaPortalTarget } from "@/lib/client/media-portal-targets";
import { showAppToast } from "@/lib/client/app-toast";
import { loadEncryptedMediaBlob } from "@/lib/client/media-crypto";
import { useResolvedMediaUrl } from "@/lib/client/use-resolved-media-url";
import { CALL_PLAYBACK_CHANGED, isCallPlaybackActive } from "@/lib/client/call-playback";
import { getChatHeaderVisualStyle, getProfileMenuVisualStyle } from "@/lib/client/panel-visual";
import playerStyles from "./GlobalMusicPlayer.module.css";
import { DEFAULT_LIVE_BACKGROUND_SETTINGS, LIVE_BACKGROUND_STORAGE_KEY, LIVE_BACKGROUND_UPDATED_EVENT, loadLiveBackgroundSettings } from "@/lib/client/live-background";

type MusicPlayRequest = {
  messageId?: string;
  url?: string;
  label?: string;
  title?: string;
  author?: string;
  coverUrl?: string;
  userInitiated?: boolean;
};

function deriveLabelFromUrl(url: string) {
  try {
    const parsed = new URL(url, typeof window !== "undefined" ? window.location.origin : undefined);
    const path = parsed.pathname.split("/").filter(Boolean);
    const last = path.at(-1) ?? "";
    const file = decodeURIComponent(last).replace(/\.[^.]+$/u, "").replace(/[_]+/g, " ").trim();
    if (!file) return t("Музыка");
    return file;
  } catch {
    return url.split("/").pop() ?? t("Музыка");
  }
}

const DESKTOP_EXPAND_EASE = [0.22, 1, 0.36, 1] as const;

export default function GlobalMusicPlayer() {
  const t = useTranslation();
  const pathname = usePathname();
  const router = useRouter();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const trackUrlRef = useRef("");
  const trackMessageIdRef = useRef<string | undefined>(undefined);
  const scrub = useRef<{ pointerId: number; resume: boolean; position: number } | null>(null);
  const ownedUrl = useRef("");
  const playRequestSeqRef = useRef(0);
  const fadeCancelRef = useRef<(() => void) | null>(null);
  const fadePromiseRef = useRef<Promise<void> | null>(null);

  const [trackUrl, setTrackUrl] = useState("");
  const [trackMessageId, setTrackMessageId] = useState<string>();
  const [trackLabel, setTrackLabel] = useState("");
  const [trackTitle, setTrackTitle] = useState("");
  const [trackAuthor, setTrackAuthor] = useState("");
  const [trackCoverUrl, setTrackCoverUrl] = useState("");
  const [visible, setVisible] = useState(false);
  const resolvedTrackCoverUrl = useResolvedMediaUrl(trackCoverUrl, visible);
  const [playing, setPlaying] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const reducedMotion = useReducedMotion();
  const [expanded, setExpanded] = useState(false);
  const [expandOrigin, setExpandOrigin] = useState({ x: 0, y: 0 });
  const [durationMs, setDurationMs] = useState(0);
  const [positionMs, setPositionMs] = useState(0);
  const [trackSaved, setTrackSaved] = useState(false);
  const [checkingProfileMusic, setCheckingProfileMusic] = useState(false);
  const [profileMusicRevision, setProfileMusicRevision] = useState(0);
  const [savingToProfile, setSavingToProfile] = useState(false);
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [queue, setQueue] = useState<MusicPlayRequest[]>([]);
  const [reverse, setReverse] = useState(false);
  const [isLoop, setIsLoop] = useState(false);
  const [appearance, setAppearance] = useState(DEFAULT_LIVE_BACKGROUND_SETTINGS);
  const transparentVisual = appearance.transparentVisual ?? true;
  const { resolvedTheme, forcedTheme } = useTheme();
  const progressAccent = getUiAccentTokensByPreset(appearance.neatPreset, (forcedTheme ?? resolvedTheme) === "light", appearance.customThemeEnabled ? appearance.customTheme : null).solid;
  const [inCall, setInCall] = useState(isCallPlaybackActive);
  const isAppRoute = pathname?.startsWith("/app") ?? false;
  const listTarget = useMediaPortalTarget("global-music-list-slot", isAppRoute);
  const chatTarget = useMediaPortalTarget("global-music-chat-slot", isAppRoute);
  const miniPlayerStyle = useMemo(() => ({ ...getChatHeaderVisualStyle(transparentVisual), border: 0, borderRadius: 999 }), [transparentVisual]);

  const cancelFade = useCallback(() => {
    fadeCancelRef.current?.();
  }, []);

  const fadeOutAndPause = useCallback((durationMs = 220): Promise<void> => {
    if (fadePromiseRef.current) return fadePromiseRef.current;
    const audio = audioRef.current;
    scrub.current = null;
    playRequestSeqRef.current++;
    if (!audio || audio.paused) {
      audio?.pause();
      setPlaying(false);
      return Promise.resolve();
    }
    const start = performance.now();
    const startVolume = audio.volume;
    const promise = new Promise<void>(resolve => {
      let done = false;
      const finish = (pauseAudio: boolean) => {
        if (done) return;
        done = true;
        window.clearInterval(timer);
        if (fadeCancelRef.current === abort) fadeCancelRef.current = null;
        if (fadePromiseRef.current === promise) fadePromiseRef.current = null;
        if (pauseAudio) {
          audio.pause();
          setPlaying(false);
        }
        audio.volume = startVolume;
        resolve();
      };
      const abort = () => finish(false);
      fadeCancelRef.current = abort;
      const timer = window.setInterval(() => {
        const progress = Math.min(1, (performance.now() - start) / durationMs);
        if (progress >= 1 || audio.paused) {
          finish(true);
        } else {
          audio.volume = startVolume * (1 - progress) ** 2;
        }
      }, 16);
    });
    fadePromiseRef.current = promise;
    return promise;
  }, []);

  useEffect(() => {
    const sync = () => {
      const active = isCallPlaybackActive();
      setInCall(active);
      if (active) {
        void fadeOutAndPause(220);
        setExpanded(false);
        window.dispatchEvent(new CustomEvent("eclipse:voice-hide"));
      }
    };
    sync();
    window.addEventListener(CALL_PLAYBACK_CHANGED, sync);
    return () => window.removeEventListener(CALL_PLAYBACK_CHANGED, sync);
  }, [fadeOutAndPause]);

  useEffect(() => {
    const sync = () => setAppearance(loadLiveBackgroundSettings());
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === LIVE_BACKGROUND_STORAGE_KEY) sync();
    };
    sync();
    window.addEventListener(LIVE_BACKGROUND_UPDATED_EVENT, sync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(LIVE_BACKGROUND_UPDATED_EVENT, sync);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const [volume, setVolume] = useState<number>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = window.localStorage.getItem("eclipse_music_volume");
        if (saved !== null) {
          const val = Number.parseFloat(saved);
          if (Number.isFinite(val) && val >= 0 && val <= 1) return val;
        }
      } catch {}
    }
    return 1;
  });
  const [miniVolOpen, setMiniVolOpen] = useState(false);
  const [miniVolPos, setMiniVolPos] = useState<{ top: number; left: number } | null>(null);
  const miniVolBtnRef = useRef<HTMLButtonElement | null>(null);
  const miniVolPanelRef = useRef<HTMLDivElement | null>(null);
  const miniVolCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearMiniVolTimer = useCallback(() => {
    if (miniVolCloseTimerRef.current !== null) {
      clearTimeout(miniVolCloseTimerRef.current);
      miniVolCloseTimerRef.current = null;
    }
  }, []);

  const positionMiniVol = useCallback((anchor: HTMLElement | null) => {
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const panelWidth = 34;
    const left = Math.max(8, Math.min(window.innerWidth - panelWidth - 8, rect.left + rect.width / 2 - panelWidth / 2));
    setMiniVolPos({ top: rect.bottom + 8, left });
  }, []);

  const openMiniVol = useCallback((anchor?: HTMLElement | null) => {
    clearMiniVolTimer();
    positionMiniVol(anchor ?? miniVolBtnRef.current);
    setMiniVolOpen(true);
  }, [clearMiniVolTimer, positionMiniVol]);

  const scheduleCloseMiniVol = useCallback(() => {
    clearMiniVolTimer();
    miniVolCloseTimerRef.current = setTimeout(() => {
      miniVolCloseTimerRef.current = null;
      setMiniVolOpen(false);
    }, 180);
  }, [clearMiniVolTimer]);

  const handleVolumeChange = useCallback((next: number) => {
    cancelFade();
    const clamped = Math.max(0, Math.min(1, next));
    setVolume(clamped);
    if (audioRef.current) {
      audioRef.current.volume = clamped;
      audioRef.current.muted = clamped === 0;
    }
    try { window.localStorage.setItem("eclipse_music_volume", String(clamped)); } catch {}
  }, [cancelFade]);

  const volumeRef = useRef(volume);
  volumeRef.current = volume;

  useEffect(() => () => clearMiniVolTimer(), [clearMiniVolTimer]);

  useEffect(() => {
    if (!miniVolOpen) return;
    const panel = miniVolPanelRef.current;
    if (!panel) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const delta = event.deltaY < 0 ? 0.05 : -0.05;
      handleVolumeChange(Math.round((volumeRef.current + delta) * 100) / 100);
    };
    panel.addEventListener("wheel", onWheel, { passive: false });
    return () => panel.removeEventListener("wheel", onWheel);
  }, [miniVolOpen, handleVolumeChange]);

  useEffect(() => {
    if (!miniVolOpen) return;
    if (!visible || expanded || inCall) {
      setMiniVolOpen(false);
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (miniVolBtnRef.current?.contains(target) || miniVolPanelRef.current?.contains(target)) return;
      setMiniVolOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMiniVolOpen(false);
    };
    const onResize = () => positionMiniVol(miniVolBtnRef.current);
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onResize);
    };
  }, [miniVolOpen, visible, expanded, inCall, positionMiniVol]);
  const progressPercent = useMemo(() => {
    if (!durationMs) return 0;
    return Math.min(100, Math.max(0, (positionMs / durationMs) * 100));
  }, [durationMs, positionMs]);


  useEffect(() => {
    if (typeof window !== "undefined") {
      (window as any).__eclipseMusicActive = Boolean(visible && trackUrl);
    }
    publishMusicState({
      messageId: trackMessageId,
      url: trackUrl,
      label: trackLabel,
      title: trackTitle,
      author: trackAuthor,
      coverUrl: trackCoverUrl,
      playing,
      visible,
      durationMs,
      positionMs,
    });
  }, [durationMs, playing, positionMs, trackAuthor, trackCoverUrl, trackLabel, trackMessageId, trackTitle, trackUrl, visible]);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 767px)");
    const sync = () => setIsMobile(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const onMobileChatVisibility = (event: Event) => {
      const custom = event as CustomEvent<{ mobileChatOpen?: boolean }>;
      setMobileChatOpen(Boolean(custom.detail?.mobileChatOpen));
    };
    window.addEventListener("eclipse:mobile-chat-visibility", onMobileChatVisibility as EventListener);
    return () =>
      window.removeEventListener("eclipse:mobile-chat-visibility", onMobileChatVisibility as EventListener);
  }, []);

  const releaseSource = useCallback(() => {
    if (ownedUrl.current) URL.revokeObjectURL(ownedUrl.current);
    ownedUrl.current = "";
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      cancelFade();
      playRequestSeqRef.current++;
      audio?.pause();
      releaseSource();
    };
  }, [cancelFade, releaseSource]);

  const resumeAudio = useCallback((audio: HTMLAudioElement) => {
    if (isCallPlaybackActive()) return;
    cancelFade();
    audio.volume = volume;
    if (audio.ended) audio.currentTime = 0;
    const seq = playRequestSeqRef.current;
    void audio.play().catch(() => {
      if (seq === playRequestSeqRef.current && audio.paused) setPlaying(false);
    });
  }, [cancelFade, volume]);

  const handlePlayRequest = useCallback(
    async (payload: MusicPlayRequest, fromQueue = false) => {
      if (payload.messageId && readActiveDeletedMessages().has(payload.messageId)) return;
      if (isCallPlaybackActive()) {
        showAppToast({ type: "error", title: t("Вы сейчас в звонке.") });
        return;
      }
      const playSeq = ++playRequestSeqRef.current;
      const url = (payload.url ?? "").trim();
      if (!url) return;
      if (!fromQueue) {
        const request = { messageId: payload.messageId, tracks: [] as MusicPlayRequest[] };
        if (payload.messageId) window.dispatchEvent(new CustomEvent("eclipse:music-queue", { detail: request }));
        setQueue(request.tracks.filter(item => item.url && item.messageId && !readActiveDeletedMessages().has(item.messageId)));
      }
      const title = (payload.title ?? "").trim() || deriveLabelFromUrl(url);
      const author = (payload.author ?? "").trim();
      const coverUrl = (payload.coverUrl ?? "").trim();
      const labelBase = (payload.label ?? "").trim() || title;
      const label = author ? `${labelBase} — ${author}` : labelBase;
      window.dispatchEvent(new CustomEvent("eclipse:voice-hide"));

      const audio = audioRef.current;
      if (!audio) return;
      scrub.current = null;
      if (url === trackUrlRef.current && payload.messageId === trackMessageIdRef.current &&
          audio.hasAttribute("src") && !audio.error) {
        // A caption edit or recovered embedded tags can update the same track.
        // Keep explicit metadata fresh without restarting its playback position.
        if (payload.title !== undefined) setTrackTitle(title);
        if (payload.author !== undefined) setTrackAuthor(author);
        if (payload.coverUrl !== undefined) setTrackCoverUrl(coverUrl);
        setTrackLabel(label);
        if (!audio.paused) audio.pause();
        else resumeAudio(audio);
        setVisible(true);
        setExpanded(false);
        return;
      }

      setTrackUrl(url);
      setTrackMessageId(payload.messageId);
      setTrackLabel(label);
      setTrackTitle(title);
      setTrackAuthor(author);
      setTrackCoverUrl(coverUrl);
      setVisible(true);
      if (!fromQueue) setExpanded(false);
      setPositionMs(0);
      setDurationMs(0);
      setTrackSaved(false);

      trackUrlRef.current = url;
      trackMessageIdRef.current = payload.messageId;
      audio.pause();
      releaseSource();
      let playableUrl = url;
      if (url.includes("#eclipse-e2e=")) {
        audio.removeAttribute("src");
        audio.load();
        try {
          const blob = await loadEncryptedMediaBlob(url);
          if (playSeq !== playRequestSeqRef.current || isCallPlaybackActive()) return;
          // A cache eviction must not invalidate the active track during a seek or replay.
          playableUrl = ownedUrl.current = URL.createObjectURL(blob);
        } catch {
          if (playSeq === playRequestSeqRef.current) {
            setPlaying(false);
            showAppToast({ type: "error", title: t("Файл недоступен") });
          }
          return;
        }
      }
      if (playSeq !== playRequestSeqRef.current || isCallPlaybackActive()) return;
      audio.src = playableUrl;
      audio.load();
      if (payload.userInitiated) resumeAudio(audio);
    },
    [releaseSource, resumeAudio, t],
  );

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const handleLoaded = () => {
      setDurationMs(Number.isFinite(audio.duration) ? Math.round(audio.duration * 1000) : 0);
    };
    const handleTimeUpdate = () => {
      if (scrub.current) return;
      setPositionMs(Math.max(0, Math.round(audio.currentTime * 1000)));
    };
    const syncPlayback = () => setPlaying(!audio.paused && !audio.ended && !audio.error);
    const handleEnded = () => {
      if (!audio.ended) return;
      const current = queue.findIndex(track => track.messageId === trackMessageIdRef.current);
      const next = current >= 0 ? queue[current + (reverse ? -1 : 1)] : null;
      if (next && !audio.loop) {
        void handlePlayRequest({ ...next, userInitiated: true }, true);
        return;
      }
      scrub.current = null;
      audio.currentTime = 0;
      setPositionMs(0);
      setPlaying(false);
    };
    const handleError = () => {
      if (!audio.error || !audio.hasAttribute("src")) return;
      scrub.current = null;
      setPlaying(false);
      showAppToast({
        title: t("Не удалось воспроизвести аудио"),
        description: t("Аудиофайл поврежден или недоступен"),
        type: "error",
      });
    };

    audio.addEventListener("loadedmetadata", handleLoaded);
    audio.addEventListener("timeupdate", handleTimeUpdate);
    audio.addEventListener("play", syncPlayback);
    audio.addEventListener("pause", syncPlayback);
    audio.addEventListener("ended", handleEnded);
    audio.addEventListener("error", handleError);

    return () => {
      audio.removeEventListener("loadedmetadata", handleLoaded);
      audio.removeEventListener("timeupdate", handleTimeUpdate);
      audio.removeEventListener("play", syncPlayback);
      audio.removeEventListener("pause", syncPlayback);
      audio.removeEventListener("ended", handleEnded);
      audio.removeEventListener("error", handleError);
    };
  }, [t, queue, reverse, handlePlayRequest]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume;
      audioRef.current.muted = volume === 0;
    }
  }, [trackUrl, volume]);

  useEffect(() => {
    const onPlay = (event: Event) => {
      const custom = event as CustomEvent<MusicPlayRequest>;
      handlePlayRequest(custom.detail ?? {});
    };
    const onPause = () => {
      void fadeOutAndPause(220);
    };
    const beforeRecording = (event: Event) => {
      const waits = (event as CustomEvent<Promise<void>[]>).detail;
      waits.push(fadeOutAndPause(190));
    };
    window.addEventListener("eclipse:music-before-record", beforeRecording);
    const onHide = () => {
      void fadeOutAndPause(220);
      setVisible(false);
      setExpanded(false);
    };
    const clearTrack = () => {
      cancelFade();
      scrub.current = null;
      setQueue([]);
      audioRef.current?.pause();
      setPlaying(false);
      setVisible(false);
      setExpanded(false);
      audioRef.current?.removeAttribute("src");
      audioRef.current?.load();
      trackUrlRef.current = "";
      trackMessageIdRef.current = undefined;
      releaseSource();
      setTrackMessageId(undefined);
      setTrackUrl(""); setTrackCoverUrl("");
    };
    const onCacheCleared = clearTrack;
    const onDeleted = (event: Event) => {
      const ids = (event as CustomEvent<ReadonlySet<string>>).detail;
      setQueue(items => items.filter(item => !item.messageId || !ids.has(item.messageId)));
      if (trackMessageIdRef.current && ids.has(trackMessageIdRef.current)) clearTrack();
    };

    window.addEventListener("eclipse:music-play", onPlay as EventListener);
    window.addEventListener("eclipse:music-pause", onPause);
    window.addEventListener("eclipse:music-hide", onHide);
    window.addEventListener("eclipse:media-cache-cleared", onCacheCleared);
    window.addEventListener(MESSAGES_DELETED_EVENT, onDeleted);
    return () => {
      window.removeEventListener("eclipse:music-before-record", beforeRecording);
      window.removeEventListener("eclipse:music-play", onPlay as EventListener);
      window.removeEventListener("eclipse:music-pause", onPause);
      window.removeEventListener("eclipse:music-hide", onHide);
      window.removeEventListener("eclipse:media-cache-cleared", onCacheCleared);
      window.removeEventListener(MESSAGES_DELETED_EVENT, onDeleted);
    };
  }, [cancelFade, fadeOutAndPause, handlePlayRequest, releaseSource]);

  useEffect(() => {
    (window as any).eclipseGlobalMusicPlay = handlePlayRequest;
    return () => {
      if ((window as any).eclipseGlobalMusicPlay === handlePlayRequest) {
        delete (window as any).eclipseGlobalMusicPlay;
      }
    };
  }, [handlePlayRequest]);

  useEffect(() => {
    trackUrlRef.current = trackUrl;
  }, [trackUrl]);

  useEffect(() => {
    if (!expanded || !trackUrl) return;
    let active = true;
    setCheckingProfileMusic(true);
    // Always refresh: the local profile snapshot may predate Add/Remove.
    apiRequest<{ musicUrl?: string | null }>("/api/settings/profile", { method: "GET" })
      .then(async data => {
        const saved = await isSameProfileMusic(data.musicUrl, trackUrl);
        if (active) setTrackSaved(saved);
      })
      .catch(() => { if (active) setTrackSaved(false); })
      .finally(() => { if (active) setCheckingProfileMusic(false); });
    return () => { active = false; };
  }, [expanded, trackUrl, profileMusicRevision]);

  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) return;
    scrub.current = null;
    if (!audio.paused && !audio.error) {
      audio.pause();
      setPlaying(false);
      return;
    }
    window.dispatchEvent(new CustomEvent("eclipse:voice-hide"));
    if (isCallPlaybackActive()) {
      showAppToast({ type: "error", title: t("Вы сейчас в звонке.") });
      return;
    }
    if (!audio.hasAttribute("src") || audio.error) {
      void handlePlayRequest({ url: trackUrl, messageId: trackMessageId, title: trackTitle,
        author: trackAuthor, coverUrl: trackCoverUrl, userInitiated: true });
    } else {
      resumeAudio(audio);
    }
  };

  const index = queue.findIndex(track => track.messageId === trackMessageId);
  const hasQueue = index >= 0 && queue.length > 1;
  const step = (direction: -1 | 1) => {
    const audio = audioRef.current;
    if (!audio) return;
    if (direction === -1 && (!hasQueue || audio.currentTime > 5)) {
      audio.currentTime = 0;
      setPositionMs(0);
      return;
    }
    if (!hasQueue) return;
    const next = (index + (reverse ? -direction : direction) + queue.length) % queue.length;
    void handlePlayRequest({ ...queue[next], userInitiated: true }, true);
  };

  const handleScrubStart = () => {
    const audio = audioRef.current;
    if (!audio || !durationMs || audio.error) return;
    scrub.current = { pointerId: 1, resume: !audio.paused, position: audio.currentTime * 1000 };
    audio.pause();
  };

  const handleScrubChange = (next: number) => {
    const audio = audioRef.current;
    if (!audio || !durationMs || audio.error) return;
    const clamped = Math.max(0, Math.min(durationMs, next));
    if (scrub.current) scrub.current.position = clamped;
    else audio.currentTime = clamped / 1000;
    setPositionMs(clamped);
  };

  const handleScrubEnd = (finalValue: number) => {
    const drag = scrub.current;
    const audio = audioRef.current;
    if (!drag || !audio) return;
    scrub.current = null;
    audio.currentTime = Math.max(0, Math.min(durationMs, finalValue)) / 1000;
    setPositionMs(Math.round(audio.currentTime * 1000));
    if (drag.resume) resumeAudio(audio);
  };

  const close = () => {
    scrub.current = null;
    playRequestSeqRef.current++;
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
    }
    setPlaying(false);
    setVisible(false);
    setExpanded(false);
  };

  const openExpanded = () => {
    if (!isMobile) {
      const slot = document.querySelector<HTMLElement>('[data-music-mini-player="list"]') ?? document.getElementById("global-music-list-slot");
      if (slot) {
        const rect = slot.getBoundingClientRect();
        setExpandOrigin({
          x: Math.round(rect.left + rect.width / 2 - window.innerWidth / 2),
          y: Math.round(rect.top + Math.max(18, rect.height / 2) - window.innerHeight / 2),
        });
      } else {
        setExpandOrigin({ x: 0, y: 0 });
      }
    }
    setExpanded(true);
  };

  const closeExpanded = () => {
    if (!isMobile) {
      const slot = document.getElementById("global-music-list-slot");
      if (slot) {
        const rect = slot.getBoundingClientRect();
        setExpandOrigin({
          x: Math.round(rect.left + rect.width / 2 - window.innerWidth / 2),
          y: Math.round(rect.top + 18 - window.innerHeight / 2),
        });
      }
    }
    setExpanded(false);
  };

  const saveCurrentTrackToProfile = async () => {
    const url = trackUrl.trim();
    if (!url || savingToProfile || checkingProfileMusic) return;
    setSavingToProfile(true);
    try {
      const upload = async (blob: Blob, kind: "audio" | "image") => {
        const form = new FormData();
        form.append("file", blob, kind === "audio" ? "profile-audio" : "profile-cover");
        form.append("kind", kind);
        form.append("scopeType", "public");
        const data = await apiRequest<{ url: string }>("/api/media", { method: "POST", body: form });
        return data.url;
      };
      const [musicUrl, musicCoverUrl] = await Promise.all([
        prepareProfileMusicMedia(url, "audio", upload),
        trackCoverUrl ? prepareProfileMusicMedia(trackCoverUrl, "image", upload) : Promise.resolve(null),
      ]);
      await apiRequest("/api/settings/profile", {
        method: "PATCH",
        body: JSON.stringify({
          musicUrl,
          musicTitle: trackTitle || deriveLabelFromUrl(url),
          musicAuthor: trackAuthor || null,
          musicCoverUrl,
        }),
      });

      showAppToast({
        type: "success",
        title: t("Музыка добавлена"),
        description: t("Текущий трек сохранен в профиле."),
      });
      if (trackUrlRef.current === url) setTrackSaved(true);
      setProfileMusicRevision(value => value + 1);
    } catch (error) {
      showAppToast({
        type: "error",
        title: t("Не удалось сохранить музыку"),
        description: error instanceof Error ? error.message : t("Попробуйте еще раз чуть позже."),
      });
    } finally {
      setSavingToProfile(false);
    }
  };

  const removeCurrentTrackFromProfile = async () => {
    const url = trackUrl.trim();
    if (!url || savingToProfile || checkingProfileMusic) return;
    setSavingToProfile(true);
    try {
      await apiRequest("/api/settings/profile", {
        method: "PATCH",
        body: JSON.stringify({
          musicUrl: null,
          musicTitle: null,
          musicAuthor: null,
          musicCoverUrl: null,
        }),
      });

      showAppToast({
        type: "success",
        title: t("Музыка убрана"),
        description: t("Трек больше не отображается в профиле."),
      });
      setTrackSaved(false);
      setProfileMusicRevision(value => value + 1);
    } catch (error) {
      showAppToast({
        type: "error",
        title: t("Не удалось убрать музыку"),
        description: error instanceof Error ? error.message : t("Попробуйте еще раз чуть позже."),
      });
    } finally {
      setSavingToProfile(false);
    }
  };

  const formatTime = (ms: number) => {
    const totalSeconds = Math.max(0, Math.floor(ms / 1000));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}:${seconds.toString().padStart(2, "0")}`;
  };

  const shouldShowListPlayer = !inCall && isAppRoute && visible && !!trackUrl && (!isMobile || !mobileChatOpen);
  const shouldShowChatPlayer = !inCall && isAppRoute && visible && !!trackUrl && isMobile && mobileChatOpen;
  const shouldMarquee = trackLabel.trim().length > 24;

  const renderMiniPlayer = (variant: "list" | "chat") => {
    const collapseListPlayer = variant === "list" && expanded && !isMobile;
    return (
    <motion.div
      initial={{ opacity: 0, height: 0, y: -6 }}
      animate={collapseListPlayer ? { opacity: 0, height: 0, y: -4 } : { opacity: 1, height: 36, y: 0 }}
      exit={{ opacity: 0, height: 0, y: -6 }}
      transition={{ duration: reducedMotion ? 0 : 0.3, ease: DESKTOP_EXPAND_EASE }}
      data-music-slot-collapsed={collapseListPlayer ? "true" : undefined}
      className={playerStyles.coveredByPanel + " w-full overflow-hidden" + (collapseListPlayer ? " pointer-events-none" : "")}
    >
      <div
        data-music-mini-player={variant}
        style={miniPlayerStyle}
        className="relative isolate cursor-pointer overflow-hidden rounded-full h-9 px-3 transition-colors flex items-center border-0 outline-none ring-0"
      >
        <MiniPlayerWave glass={transparentVisual} progress={progressPercent} playing={playing} accent={progressAccent} onOpen={openExpanded} />
        <div className="relative z-10 pointer-events-none [&>button]:pointer-events-auto flex w-full min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              toggle();
            }}
            className="grid h-6 w-6 shrink-0 place-items-center text-zinc-300 transition-colors hover:text-white"
            aria-label={playing ? t("Пауза") : t("Воспроизвести")}
          >
            {playing ? <FaPause size={13} /> : <FaPlay size={13} className="translate-x-[1px]" />}
          </button>

          <div className="flex h-6 min-w-0 flex-1 items-center overflow-hidden">
            <div
              className={`flex h-6 shrink-0 items-center whitespace-nowrap ${
                shouldMarquee ? "animate-track-marquee gap-10 pr-10" : ""
              }`}
            >
              <span className="truncate text-[12px] font-medium leading-none text-zinc-200">
                {trackAuthor ? `${trackAuthor} — ${trackTitle || trackLabel}` : trackTitle || trackLabel}
              </span>
              {shouldMarquee ? (
                <span className="text-[12px] font-medium leading-none text-zinc-200">
                  {trackAuthor ? `${trackAuthor} — ${trackTitle || trackLabel}` : trackTitle || trackLabel}
                </span>
              ) : null}
            </div>
          </div>

          <span className="flex h-6 shrink-0 items-center text-[10px] font-medium leading-none tabular-nums text-zinc-400">
            {formatTime(positionMs)}
          </span>

          <button
            ref={miniVolBtnRef}
            type="button"
            aria-label={t("Громкость")}
            aria-expanded={miniVolOpen}
            onPointerEnter={event => {
              if (!isMobile && event.pointerType === "mouse") openMiniVol(event.currentTarget);
            }}
            onPointerLeave={event => {
              if (!isMobile && event.pointerType === "mouse") scheduleCloseMiniVol();
            }}
            onClick={event => {
              event.stopPropagation();
              if (miniVolOpen && isMobile) {
                setMiniVolOpen(false);
              } else {
                openMiniVol(event.currentTarget);
              }
            }}
            className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
          >
            {volume === 0 ? <VolumeX size={14} /> : <Volume2 size={14} />}
          </button>

          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              close();
            }}
            className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
            aria-label={t("Закрыть плеер")}
          >
            <X size={14} />
          </button>
        </div>
        <style jsx>{`
          @keyframes track-marquee {
            0% {
              transform: translateX(0);
            }
            100% {
              transform: translateX(-50%);
            }
          }
        `}</style>
      </div>
    </motion.div>
    );
  };

  return (
    <>
      <AnimatePresence>
        {expanded ? (
          <motion.button
            key="music-backdrop"
            type="button"
            aria-label={t("Закрыть плеер")}
            className={playerStyles.coveredByPanel + " fixed inset-0 z-[250] bg-black/65"}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.22 }}
            onClick={closeExpanded}
          />
        ) : null}
      </AnimatePresence>
      <AnimatePresence>
        {expanded ? (
          <motion.div
            key={isMobile ? "music-sheet-mobile" : "music-sheet-desktop"}
            initial={
              reducedMotion
                ? false
                : isMobile
                  ? { y: "calc(100% + 36px)", opacity: 1 }
                  : { x: expandOrigin.x, y: expandOrigin.y, scale: 0.34, opacity: 0, borderRadius: 64 }
            }
            animate={
              isMobile
                ? { y: 0, opacity: 1 }
                : { x: 0, y: 0, scale: 1, opacity: 1, borderRadius: 26 }
            }
            exit={
              reducedMotion
                ? undefined
                : isMobile
                  ? { y: "calc(100% + 36px)", opacity: 1, transition: { duration: 0.24, ease: [0.4, 0, 0.8, 0.25] } }
                  : { x: expandOrigin.x, y: expandOrigin.y, scale: 0.34, opacity: 0, borderRadius: 64, transition: { duration: 0.28, ease: [0.4, 0, 0.2, 1] } }
            }
            transition={{ duration: reducedMotion ? 0 : isMobile ? 0.34 : 0.36, ease: DESKTOP_EXPAND_EASE }}
            style={{ borderRadius: 26 }}
            data-expanded-music-player
            className={playerStyles.coveredByPanel + " " + playerStyles.sheet + (isMobile ? " " + playerStyles.mobile : " " + playerStyles.desktop)}
          >
              {/* Track Row */}
              <div className="flex items-center gap-3.5">
                <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-[10px] bg-white/10 shadow-md flex items-center justify-center">
                  {resolvedTrackCoverUrl ? (
                    <img src={resolvedTrackCoverUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <Music2 size={22} className="text-zinc-400" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[17px] font-semibold tracking-tight text-white leading-tight">
                    {trackTitle || trackLabel || t("Музыка")}
                  </p>
                  <p className="mt-0.5 truncate text-[15px] font-normal text-zinc-400 leading-tight">
                    {trackAuthor || t("Неизвестный исполнитель")}
                  </p>
                </div>
                <button type="button" aria-label={t("Поделиться аудиофайлом")} disabled={!trackUrl}
                  onClick={() => {
                    requestMusicShare({ url: trackUrl, title: trackTitle || trackLabel, author: trackAuthor, coverUrl: trackCoverUrl, durationMs });
                    setExpanded(false);
                    if (pathname !== "/app") router.push("/app");
                  }}
                  className="ml-auto grid h-9 w-9 shrink-0 place-items-center text-zinc-300 hover:text-white active:scale-95 transition disabled:opacity-40"><Share size={23} /></button>
              </div>

              {/* Progress Slider */}
              <div className="relative mt-5 space-y-1.5">
                <LiquidSlider
                  min={0}
                  max={Math.max(1, durationMs)}
                  step={1000}
                  value={Math.min(positionMs, durationMs)}
                  disabled={!durationMs}
                  accentColor={progressAccent}
                  ariaLabel={t("Прогресс")}
                  onScrubStart={handleScrubStart}
                  onChange={handleScrubChange}
                  onScrubEnd={handleScrubEnd}
                />
                <div className="flex items-center justify-between text-[12px] font-medium tabular-nums text-zinc-400 px-0.5">
                  <span>{formatTime(positionMs)}</span>
                  <span>{formatTime(durationMs)}</span>
                </div>
              </div>

              <div className={playerStyles.controls}>
                <button type="button" disabled={!hasQueue} aria-label={t("Обратный порядок")} aria-pressed={reverse} onClick={() => setReverse(value => !value)}>
                  <ArrowUpDown size={22}/>
                </button>
                <button type="button" onClick={() => step(-1)} aria-label={hasQueue && positionMs <= 5000 ? t("Предыдущий трек") : t("В начало трека")}>
                  <FaBackward size={37}/>
                </button>
                <button type="button" onClick={toggle} aria-label={playing ? t("Пауза") : t("Воспроизвести")}>
                  {playing ? <FaPause size={36}/> : <FaPlay size={38}/>}
                </button>
                <button type="button" disabled={!hasQueue} onClick={() => step(1)} aria-label={t("Следующий трек")}>
                  <FaForward size={37}/>
                </button>
                <button type="button" aria-label={t("Повторять трек")} aria-pressed={isLoop} onClick={() => setIsLoop(value => !value)}>
                  <Repeat size={22}/>
                </button>
              </div>

              {/* Profile Sync Button */}
              <button
                type="button"
                disabled={savingToProfile || checkingProfileMusic || !trackUrl.trim()}
                onClick={() => void (trackSaved ? removeCurrentTrackFromProfile() : saveCurrentTrackToProfile())}
                className={playerStyles.profileAction}
              >
                {trackSaved ? t("Удалить из профиля") : t("Добавить в профиль")}
              </button>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <audio ref={audioRef} preload="metadata" loop={isLoop} />

      {listTarget
        ? createPortal(
            <AnimatePresence>{shouldShowListPlayer ? renderMiniPlayer("list") : null}</AnimatePresence>,
            listTarget,
          )
        : null}
      {chatTarget
        ? createPortal(
            <AnimatePresence>{shouldShowChatPlayer ? renderMiniPlayer("chat") : null}</AnimatePresence>,
            chatTarget,
          )
        : null}
      {typeof document !== "undefined"
        ? createPortal(
            <AnimatePresence>
              {miniVolOpen && miniVolPos && (shouldShowListPlayer || shouldShowChatPlayer) ? (
                <motion.div
                  ref={miniVolPanelRef}
                  key="mini-player-volume-panel"
                  data-music-volume-panel
                  data-liquid-glass
                  role="dialog"
                  aria-label={t("Громкость")}
                  initial={reducedMotion ? false : { opacity: 0, y: -6, scale: 0.94 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.94 }}
                  transition={{ duration: reducedMotion ? 0 : 0.18, ease: DESKTOP_EXPAND_EASE }}
                  style={{
                    ...getProfileMenuVisualStyle(transparentVisual),
                    top: miniVolPos.top,
                    left: miniVolPos.left,
                    width: 34,
                    transformOrigin: "top center",
                  }}
                  onPointerEnter={clearMiniVolTimer}
                  onPointerLeave={event => {
                    if (!isMobile && event.pointerType === "mouse") scheduleCloseMiniVol();
                  }}
                  onPointerDown={event => event.stopPropagation()}
                  onClick={event => event.stopPropagation()}
                  className={playerStyles.coveredByPanel + " fixed z-[260] flex flex-col items-center rounded-full px-1 py-2.5 shadow-xl select-none"}
                >
                  <div className="flex h-[80px] items-center justify-center">
                    <LiquidSlider
                      orientation="vertical"
                      size="compact"
                      min={0}
                      max={1}
                      step={0.02}
                      value={volume}
                      accentColor={progressAccent}
                      ariaLabel={t("Громкость")}
                      onChange={handleVolumeChange}
                    />
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>,
            document.body,
          )
        : null}
    </>
  );
}
