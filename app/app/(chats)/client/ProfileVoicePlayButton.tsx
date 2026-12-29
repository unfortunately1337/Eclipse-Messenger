"use client";
import { FaPlay, FaPause } from "react-icons/fa";

import { requestVoicePlayback, useVoicePlayback } from "@/lib/client/voice-playback";
import { useTranslation } from "@/components/LocaleProvider";

export function ProfileVoicePlayButton({ voice, className }: {
  voice: { messageId: string; src: string; authorName: string; durationMs?: number }; className: string;
}) {
  const t = useTranslation();
  const playing = useVoicePlayback(voice.messageId).playing;
  return <button type="button" className={className} disabled={!voice.src}
    aria-label={t(playing ? "Пауза" : "Воспроизвести")}
    onClick={() => requestVoicePlayback({ id: voice.messageId, src: voice.src, author: voice.authorName, durationMs: voice.durationMs })}>
    {playing ? <FaPause size={18} /> : <FaPlay size={18} className="translate-x-0.5" />}
  </button>;
}
