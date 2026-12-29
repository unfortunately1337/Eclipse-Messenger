import { pipeline, env } from "@huggingface/transformers";
import { fileURLToPath } from "node:url";

const prepare = process.argv.includes("--prepare");
env.cacheDir = fileURLToPath(new URL("./models/", import.meta.url));
env.allowRemoteModels = prepare;
env.localModelPath = env.cacheDir;
const recognize = await pipeline("automatic-speech-recognition", "onnx-community/whisper-small", {
  dtype: "q8", local_files_only: !prepare,
  session_options: { intraOpNumThreads: 3, interOpNumThreads: 1 },
});
try {
  if (!prepare) {
    const chunks = [];
    for await (const chunk of process.stdin) chunks.push(chunk);
    const bytes = Buffer.concat(chunks);
    const audio = new Float32Array(bytes.length / 2);
    let peak = 0;
    for (let i = 0; i < audio.length; i++) {
      audio[i] = bytes.readInt16LE(i * 2) / 32768;
      peak = Math.max(peak, Math.abs(audio[i]));
    }
    const gain = Math.min(6, 0.9 / peak);
    if (gain > 1) for (let i = 0; i < audio.length; i++) audio[i] *= gain;
    const { text } = await recognize(audio, {
      chunk_length_s: 30, stride_length_s: 5, task: "transcribe",
      language: process.argv[2] === "en" ? "en" : "ru",
      do_sample: false, no_repeat_ngram_size: 5,
    });
    process.stdout.write(JSON.stringify({ text }));
  }
} finally {
  await recognize.dispose();
}
