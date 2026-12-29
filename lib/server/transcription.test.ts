import { afterEach, expect, it, vi } from "vitest";
import { speechProviders, transcribe } from "./transcription";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("keeps local speech disabled without opt-in", async () => {
  vi.stubEnv("ECLIPSE_LOCAL_ASR", "0");
  expect(speechProviders()).toEqual([]);
  await expect(transcribe("Eclipse", new Uint8Array(4), new AbortController().signal)).rejects.toMatchObject({ status: 503 });
});

it("offers only local recognition and refuses external providers", async () => {
  vi.stubEnv("ECLIPSE_LOCAL_ASR", "1");
  const send = vi.fn();
  vi.stubGlobal("fetch", send);
  expect(speechProviders()).toEqual(["Eclipse"]);
  await expect(transcribe("external", new Uint8Array(32000), new AbortController().signal)).rejects.toMatchObject({ status: 503 });
  expect(send).not.toHaveBeenCalled();
});

it.each([[0, 400], [3, 400], [9600002, 400], [32000, 422]])("checks PCM length and silence (%i bytes)", async (length, status) => {
  vi.stubEnv("ECLIPSE_LOCAL_ASR", "1");
  await expect(transcribe("Eclipse", new Uint8Array(length), new AbortController().signal)).rejects.toMatchObject({ status });
});

it("sends a WAV to the internal Whisper worker and returns its transcript", async () => {
  vi.stubEnv("ECLIPSE_WHISPER_URL", "http://whisper:8080/inference");
  const pcm = Buffer.alloc(640);
  for (let i = 0; i < pcm.length; i += 2) pcm.writeInt16LE(1200, i);
  const send = vi.fn(async (_url: string, init: RequestInit) => {
    const form = init.body as FormData;
    const file = form.get("file") as Blob;
    const wav = Buffer.from(await file.arrayBuffer());
    expect(wav.toString("ascii", 0, 4)).toBe("RIFF");
    expect(wav.readUInt32LE(24)).toBe(16000);
    expect(wav.subarray(44)).toEqual(pcm);
    expect(form.get("language")).toBe("ru");
    return Response.json({ text: " Проверка " });
  });
  vi.stubGlobal("fetch", send);
  await expect(transcribe("Eclipse", pcm, new AbortController().signal, "ru")).resolves.toEqual({ text: "Проверка" });
  expect(send).toHaveBeenCalledOnce();
});

it("queues simultaneous recordings rather than rejecting the second one", async () => {
  vi.stubEnv("ECLIPSE_WHISPER_URL", "http://whisper:8080/inference");
  const pcm = Buffer.alloc(640);
  for (let i=0; i<pcm.length; i+=2) pcm.writeInt16LE(1200,i);
  let finish!: (value: Response) => void;
  const send = vi.fn().mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; })).mockResolvedValueOnce(Response.json({text:"second"}));
  vi.stubGlobal("fetch", send);
  const a=transcribe("Eclipse",pcm,new AbortController().signal), b=transcribe("Eclipse",pcm,new AbortController().signal);
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  finish(Response.json({text:"first"}));
  await expect(a).resolves.toEqual({text:"first"});
  await expect(b).resolves.toEqual({text:"second"});
});
