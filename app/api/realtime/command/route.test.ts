import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
const mocks=vi.hoisted(()=>({take:vi.fn(),get:vi.fn(),typing:vi.fn()}));
vi.mock("@/lib/server/redis",()=>({redis:{take:mocks.take,get:mocks.get}}));
vi.mock("../typing/route",()=>({POST:mocks.typing}));
vi.mock("../recording/route",()=>({POST:vi.fn()}));
vi.mock("../sending/route",()=>({POST:vi.fn()}));
vi.mock("../presence/route",()=>({POST:vi.fn()}));
vi.mock("../notification-state/route",()=>({POST:vi.fn()}));
vi.mock("@/app/api/calls/[id]/signal/route",()=>({GET:vi.fn(),POST:vi.fn()}));
vi.mock("@/app/api/calls/route",()=>({GET:vi.fn()}));
import { POST } from "./route";
const token="5c32be38-a3ee-4cdf-b8e8-35632411d68a";
const req=(body:unknown)=>new NextRequest("http://localhost/api/realtime/command",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
beforeEach(()=>{mocks.take.mockReset();mocks.get.mockReset();mocks.typing.mockReset().mockResolvedValue(NextResponse.json({ok:true,data:{ok:true}}));});
it("rejects a forged or already-consumed capability before invoking any business handler",async()=>{
  mocks.take.mockResolvedValue(null);expect((await POST(req({token}))).status).toBe(403);expect(mocks.get).not.toHaveBeenCalled();expect(mocks.typing).not.toHaveBeenCalled();
});
it("ignores browser-selected identity and operation in favor of the server-issued capability",async()=>{
  mocks.take.mockResolvedValue(JSON.stringify({identity:{userId:"alice",sessionId:"alice-session"},operation:"typing",input:{link:"bob",isTyping:true}}));
  mocks.get.mockResolvedValue(JSON.stringify({userId:"alice"}));
  expect((await POST(req({token,userId:"victim",sessionId:"victim-session",operation:"anything"}))).status).toBe(200);
  const forwarded=mocks.typing.mock.calls[0][0] as NextRequest;expect(forwarded.cookies.get("eclipse.sid")?.value).toBe("alice-session");expect(await forwarded.json()).toEqual({link:"bob",isTyping:true});
});
it("checks current session ownership again after consuming a valid capability",async()=>{
  mocks.take.mockResolvedValue(JSON.stringify({identity:{userId:"alice",sessionId:"session"},operation:"typing",input:{}}));mocks.get.mockResolvedValue(JSON.stringify({userId:"bob"}));
  expect((await POST(req({token}))).status).toBe(401);expect(mocks.typing).not.toHaveBeenCalled();
});
