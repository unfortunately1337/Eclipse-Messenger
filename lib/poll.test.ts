import { expect, it } from "vitest";
import { packVote, unpackVote, preparePoll, pollAttachments } from "./poll";
import { serializePollContent, MEDIA_PREFIX } from "@/app/app/(chats)/chat-message-transport";

it("round-trips every subset of ten options and preserves legacy indices", () => {
  for (let mask = 0; mask < 1024; mask++) {
    const choices = Array.from({length:10}, (_, i) => i).filter(i => mask & (1 << i));
    expect(unpackVote(packVote(choices))).toEqual(choices);
    if (choices.length === 1) expect(packVote(choices)).toBe(choices[0]);
  }
});

it("keeps answers and attachments aligned when removing empty rows", () => {
  const attachment = { file: new File(["ok"], "test.txt"), kind: "file" as const };
  const draft = preparePoll(["One", " ", "Two"], {
    correctIndices: [0,2], multiple: true, allowChange: false, files: [undefined, undefined, attachment],
  });
  expect(draft.settings.correctIndices).toEqual([0,1]);
  expect(draft.files[1]).toBe(attachment);
  const item = { index: 1, kind: attachment.kind, name: "test.txt", src: "/media/test" };
  const text = serializePollContent("?", draft.options, true, 0, null, draft.settings, [item]);
  const result = JSON.parse(text.slice(MEDIA_PREFIX.length));
  expect(result).toMatchObject({ ...draft.settings, options: ["One","Two"] });
  expect(pollAttachments([...result.items, item, { ...item, index: 2 }, { ...item, index: 0, src: "https://example.org" }], 2)).toEqual([item]);
});
