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
