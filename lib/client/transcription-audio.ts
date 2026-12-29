import { getCachedMediaUrl } from "./media-cache";
import { loadEncryptedMediaBlob } from "./media-crypto";

const MAX_BYTES = 48 * 1024 * 1024;

async function audioSource(src: string, signal: AbortSignal) {
  if (!src) throw new Error("Missing audio");
  if (src.includes("#eclipse-e2e=")) return loadEncryptedMediaBlob(src);
  const url = new URL(getCachedMediaUrl(src), location.href);
  if (url.origin !== location.origin || (url.protocol !== "blob:" && !/^\/(api\/)?media\//.test(url.pathname))) {
    throw new Error("Unsupported attachment");
  }
  const response = await fetch(url, { signal, redirect: "error", credentials: "same-origin" });
  if (!response.ok || Number(response.headers.get("content-length")) > MAX_BYTES) throw new Error("Attachment unavailable");
  return response.blob();
}

// Decode only the audio track, even for video notes. No microphone or playback.
export async function speechPcm(src: string, signal: AbortSignal) {
  const blob = await audioSource(src, signal);
  if (!blob.size || blob.size > MAX_BYTES) throw new Error("Invalid recording size");
  signal.throwIfAborted();
  const context = new OfflineAudioContext(1, 1, 16000);
  const audio = await context.decodeAudioData(await blob.arrayBuffer());
  signal.throwIfAborted();
  if (audio.duration > 300) throw new RangeError();
  const pcm = new Int16Array(audio.length);
  const channels = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i));
  for (let i = 0; i < pcm.length; i++) {
    let v = 0;
    for (const channel of channels) v += channel[i];
    pcm[i] = Math.round(Math.max(-1, Math.min(1, v / channels.length)) * 32767);
  }
  return pcm.buffer;
}
