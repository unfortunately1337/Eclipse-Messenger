"use client";
import { DeferredAccountPackPicker } from "./DeferredAccountPackPicker";
export default function TextEmojiPicker({ onSelect, mobile = false }: { onSelect: (value: string) => void; mobile?: boolean }) {
  return <DeferredAccountPackPicker kind="emoji" includeDefault showRecent mobile={mobile} onEmoji={onSelect} />;
}
