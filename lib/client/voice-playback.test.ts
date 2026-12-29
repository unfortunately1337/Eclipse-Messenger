import { describe, expect, it } from "vitest";
import { buildVoiceQueue, clearVoicePlaylist, getVoiceQueue, setVoicePlaylist, type VoiceTrack } from "./voice-playback";

const voice = (id: string, day: number, hour = 12): VoiceTrack => ({
  id, src: `/media/${id}.ogg`, author: "Speaker", durationMs: 2000,
  createdAt: new Date(2026, 2, day, hour).toISOString(),
});

describe("voice playback queue", () => {
  it("plays the eight voices from the selected day, excluding the next day's four", () => {
    const tracks = [...Array.from({ length: 8 }, (_, i) => voice(`a${i}`, 23, i)), ...Array.from({ length: 4 }, (_, i) => voice(`b${i}`, 24, i))];
    expect(buildVoiceQueue(tracks, "a0").map(track => track.id)).toEqual(tracks.slice(0, 8).map(track => track.id));
    expect(buildVoiceQueue(tracks, "b0")).toEqual(tracks.slice(8));
  });

  it("starts at the clicked voice and orders subsequent voices chronologically", () => {
    const tracks = [voice("last", 23, 22), voice("first", 23, 10), voice("middle", 23, 16)];
    expect(buildVoiceQueue(tracks, "middle").map(track => track.id)).toEqual(["middle", "last"]);
    expect(tracks[0].id).toBe("last");
  });

  it("uses the local calendar day at midnight, including the year", () => {
    const tracks = [voice("late", 23, 23), voice("midnight", 24, 0), { ...voice("old", 23), createdAt: new Date(2025, 2, 23).toISOString() }];
    expect(buildVoiceQueue(tracks, "late").map(track => track.id)).toEqual(["late"]);
  });

  it("rejects missing or invalid selection dates and skips unavailable attachments", () => {
    const tracks = [voice("valid", 23), { ...voice("empty", 23, 13), src: "" }, { ...voice("invalid", 23), createdAt: "invalid" }];
    expect(buildVoiceQueue(tracks, "missing")).toEqual([]);
    expect(buildVoiceQueue(tracks, "invalid")).toEqual([]);
    expect(buildVoiceQueue(tracks, "valid").map(track => track.id)).toEqual(["valid"]);
  });

  it("keeps a captured queue when the chat changes and clears account-scoped registration", () => {
    const tracks = [voice("a", 23), voice("b", 23, 13)];
    setVoicePlaylist(tracks);
    const captured = getVoiceQueue("a");
    setVoicePlaylist([voice("other-chat", 23)]);
    expect(getVoiceQueue("a")).toEqual([]);
    expect(captured).toEqual(tracks);
    clearVoicePlaylist();
    expect(getVoiceQueue("other-chat")).toEqual([]);
  });
});
