import { spawn } from "node:child_process";
import { HttpError } from "./http";

export function speechProviders() {
  return (process.env.ECLIPSE_LOCAL_ASR === "1" || process.env.ECLIPSE_WHISPER_URL) ? ["Eclipse"] : [];
}

let waiting = 0;
let queue: Promise<void> = Promise.resolve();

export async function transcribe(provider: string, pcm: Uint8Array, requestSignal: AbortSignal, language?: string | null) {
  if (!speechProviders().includes(provider)) throw new HttpError(503, "Расшифровка недоступна");
  if (!pcm.length || pcm.length % 2 || pcm.length > 32000 * 300) throw new HttpError(400, "Некорректная запись");
  const bytes = Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  // Reject silence and isolated clicks before loading the model.
  let audible = 0;
  for (let i = 0; i < bytes.length && audible < 160; i += 2) {
    if (Math.abs(bytes.readInt16LE(i)) > 48) audible++;
  }
  if (audible < 160) throw new HttpError(422, "Не удалось распознать речь");
  if (waiting >= 8) throw new HttpError(429, "Очередь распознавания заполнена. Попробуйте чуть позже.");
  waiting++;
  const previous = queue;
  let release!: () => void;
  queue = new Promise<void>(resolve => { release = resolve; });
  try {
    const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(570000)]);
    await previous;
    signal.throwIfAborted();
    const remote = process.env.ECLIPSE_WHISPER_URL;
    if (remote) {
      // The internal Whisper worker accepts 16kHz mono PCM as a WAV upload.
      const wav = Buffer.alloc(44 + bytes.length);
      wav.write("RIFF", 0); wav.writeUInt32LE(wav.length - 8, 4);
      wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16);
      wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
      wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28);
      wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
      wav.write("data", 36); wav.writeUInt32LE(bytes.length, 40);
      bytes.copy(wav, 44);
      const form = new FormData();
      form.append("file", new Blob([wav], { type: "audio/wav" }), "voice.wav");
      form.append("language", language === "en" ? "en" : "ru");
      form.append("response_format", "json");
      // 50 encoder tokens per second. Keep extra context for short utterances.
      const seconds = bytes.length / 32000;
      if (seconds < 26) form.append("audio_ctx", String(Math.min(1500, Math.max(256, Math.ceil(seconds * 50) + 128))));
      form.append("best_of", "1");
      form.append("beam_size", "1");
      form.append("no_timestamps", "true");
      const response = await fetch(remote, { method: "POST", body: form, signal });
      if (!response.ok) throw new HttpError(502, "Не удалось расшифровать запись");
      const result = await response.json();
      const text = typeof result.text === "string" ? result.text.trim() : "";
      if (!text) throw new HttpError(422, "Не удалось распознать речь");
      return { text };
    }
    const result = await new Promise<string>((resolve, reject) => {
      const worker = spawn(process.execPath, ["scripts/local-asr/recognize.mjs", language === "en" ? "en" : "ru"], {
        windowsHide: true, signal, stdio: ["pipe", "pipe", "ignore"],
        env: { NODE_ENV: process.env.NODE_ENV, PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP },
      });
      let output = "";
      worker.stdout.setEncoding("utf8").on("data", chunk => { output += chunk; });
      worker.on("error", reject);
      worker.stdin.on("error", reject);
      worker.on("close", code => code === 0 ? resolve(output) : reject(new Error("ASR worker stopped")));
      worker.stdin.end(bytes);
    });
    const text = JSON.parse(result)?.text;
    if (typeof text !== "string" || !text.trim()) throw new HttpError(422, "Не удалось распознать речь");
    return { text: text.trim() };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(502, "Не удалось расшифровать запись");
  } finally {
    waiting--;
    release();
  }
}
