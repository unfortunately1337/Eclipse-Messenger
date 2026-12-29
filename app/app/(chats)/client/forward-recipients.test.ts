import { expect, it } from "vitest";
import type { ChatSummary } from "../types";
import { buildForwardRecipients } from "./forward-recipients";
const chats = [{peerId:"bot",link:"gigachat",displayName:"GigaChat",chatType:"direct",isBot:true},{peerId:"peer",link:"peer",displayName:"Peer",chatType:"direct"},{peerId:"secret",link:"secret-id",chatType:"direct"},{peerId:"channel",link:"readonly",chatType:"channel",canSendMessages:false}] as ChatSummary[];
const base = { chats, contactsForAdd: [], selfId: "me", selfLink: "me", t: (s: string) => s };
it("offers bot chats for sharing with their bot identity preserved", () => {
  const recipients = buildForwardRecipients({...base,forwardPickerMode:"share"});
  expect(recipients.find(r=>r.link==="gigachat")).toMatchObject({id:"bot",isBot:true,chatType:"direct"});
  expect(recipients.some(r=>r.link==="secret-id"||r.link==="readonly")).toBe(false);
});
it("keeps the existing forwarding exclusions", () => {
  expect(buildForwardRecipients({...base,forwardPickerMode:"forward"}).map(r=>r.link)).toEqual(["me","peer"]);
});
