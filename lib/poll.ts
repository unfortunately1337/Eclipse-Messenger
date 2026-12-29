export type PollAttachment = { index: number; kind: "image" | "video" | "file"; src: string; name: string };
export type PollFile = { file: File; kind: PollAttachment["kind"] };
export type PollSettings = { correctIndices: number[]; multiple: boolean; allowChange: boolean };
export type PollDraft = PollSettings & { files: (PollFile | undefined)[] };

// Single choices retain their original index. A negative bitmask stores a set
// atomically in the existing unique row per participant (at most ten options).
export function packVote(indices: number[]): number | null {
  if (!indices.length) return null;
  if (indices.length === 1) return indices[0];
  return -indices.reduce((bits, i) => bits | (1 << i), 0);
}

export function unpackVote(value: number | null): number[] {
  if (value == null) return [];
  if (value >= 0) return [value];
  return Array.from({length: 10}, (_, i) => i).filter(i => (-value & (1 << i)) !== 0);
}

export function preparePoll(options: string[], draft: PollDraft) {
  const rows = options.map((text, index) => ({text: text.trim(), index})).filter(row => row.text);
  const correctIndices = rows.flatMap((row, i) => draft.correctIndices.includes(row.index) ? [i] : []);
  return {
    options: rows.map(row => row.text),
    files: rows.map(row => draft.files[row.index]),
    settings: { correctIndices, multiple: draft.multiple, allowChange: draft.allowChange },
  };
}

export function pollAttachments(items: unknown, count: number): PollAttachment[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<number>();
  return items.slice(0, 10).flatMap(item => {
    if (!item || !Number.isInteger(item.index) || item.index < 0 || item.index >= count || seen.has(item.index)
      || !["file", "image", "video"].includes(item.kind) || typeof item.src !== "string"
      || !/^\/(media|uploads)\//.test(item.src)) return [];
    seen.add(item.index);
    return [{ index: item.index, kind: item.kind, src: item.src, name: typeof item.name === "string" ? item.name.slice(0, 255) : "" }];
  });
}
