import { spawn } from "node:child_process";
import { HttpError } from "./http";

export function speechProviders() {
  return process.env.ECLIPSE_LOCAL_ASR === "1" ? ["Eclipse"] : [];
}

let busy = false;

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
  if (busy) throw new HttpError(429, "Распознавание занято. Попробуйте чуть позже.");
  busy = true;
  try {
    const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(230000)]);
    signal.throwIfAborted();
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
    busy = false;
  }
}
