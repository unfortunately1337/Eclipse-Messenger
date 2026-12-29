import { afterEach, beforeEach, expect, it, vi } from "vitest";
const mocks=vi.hoisted(()=>({api:vi.fn()}));
vi.mock("@/lib/client/http",()=>({apiRequest:mocks.api}));
import { acquireRealtime, currentRealtime } from "./connection";
import { realtimeRequest } from "./requests";
class Socket {
  static OPEN=1;static instances:Socket[]=[];
  readyState=0;sent:string[]=[];onopen:(()=>void)|null=null;onmessage:((e:{data:string})=>void)|null=null;onclose:(()=>void)|null=null;onerror:(()=>void)|null=null;
  constructor(){Socket.instances.push(this);}
  send(data:string){this.sent.push(data);}
  close(){this.readyState=3;this.onclose?.();}
  open(){this.readyState=1;this.onopen?.();}
  frame(frame:unknown){this.onmessage?.({data:JSON.stringify(frame)});}
}
let account="alice";const leases:Array<ReturnType<typeof acquireRealtime>>=[];
const network = { onLine: true };
const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
beforeEach(()=>{
  vi.useFakeTimers();
  account="alice";network.onLine=true;Socket.instances=[];mocks.api.mockReset().mockResolvedValue({ticket:"ticket",url:"/realtime/ws",sessionId:"session"});
  const window=new EventTarget(),document=new EventTarget();Object.assign(document,{visibilityState:"visible"});
  vi.stubGlobal("window",window);vi.stubGlobal("document",document);vi.stubGlobal("location",{origin:"https://test.local",protocol:"https:"});
  vi.stubGlobal("localStorage",{getItem:()=>account});vi.stubGlobal("WebSocket",Socket);
  vi.stubGlobal("navigator", network);
});
afterEach(()=>{leases.splice(0).forEach(lease=>lease.disconnect());vi.unstubAllGlobals();vi.useRealTimers();});
async function setup(probe = false){const lease=acquireRealtime("alice");leases.push(lease);await flush();const socket=Socket.instances[0];socket.open();socket.frame({type:"ready",userId:"alice",sessionId:"session",cursor:"0-0",probe});await flush();return{lease,socket};}
it("shares one authenticated connection across chat, notifications and security, and releases only the caller's handlers",async()=>{
  const {lease,socket}=await setup();const second=acquireRealtime("alice");leases.push(second);const first=vi.fn(),other=vi.fn();lease.bind("message:new",first);second.bind("message:new",other);
  expect(mocks.api).toHaveBeenCalledTimes(1);expect(Socket.instances).toHaveLength(1);
  lease.disconnect();socket.frame({type:"event",id:"one",name:"message:new",data:{id:"message"},cursor:"1-0"});await flush();expect(first).not.toHaveBeenCalled();expect(other).toHaveBeenCalledTimes(1);
  second.disconnect();expect(socket.readyState).toBe(3);expect(currentRealtime()).toBeUndefined();
});
it("acknowledges an event only after asynchronous handlers finish and deduplicates replayed ids",async()=>{
  const{lease,socket}=await setup();let finish:()=>void=()=>{};const handler=vi.fn(()=>new Promise<void>(resolve=>{finish=resolve;}));lease.bind("message:new",handler);
  const frame={type:"event",id:"same-id",name:"message:new",data:{},cursor:"1-0"};socket.frame(frame);await flush();
  await vi.advanceTimersByTimeAsync(50);
  expect(socket.sent.some(raw=>JSON.parse(raw).type==="ack")).toBe(false);
  expect(socket.sent.some(raw=>JSON.parse(raw).cursor==="1-0")).toBe(false);
  finish();await flush();await vi.advanceTimersByTimeAsync(50);expect(socket.sent.some(raw=>JSON.parse(raw).cursor==="1-0")).toBe(true);
  socket.frame({...frame,cursor:"2-0"});await flush();expect(handler).toHaveBeenCalledTimes(1);
});
it("processes command responses outside the event queue to avoid handler/request deadlocks",async()=>{
  const{lease,socket}=await setup();const delivered=vi.fn();lease.bind("call:signal",async()=>{await currentRealtime()!.request("call-signal-read",{});delivered();});
  socket.frame({type:"event",id:"signal",name:"call:signal",data:{},cursor:"1-0"});await flush();const command=socket.sent.map(s=>JSON.parse(s)).find(f=>f.type==="command");expect(command).toBeDefined();
  socket.frame({type:"result",id:command.id,status:200,body:{ok:true,data:{messages:[]}}});await flush();expect(delivered).toHaveBeenCalledOnce();
});
it("drops frames after an account switch before running handlers",async()=>{
  const{lease,socket}=await setup();const handler=vi.fn();lease.bind("message:new",handler);account="bob";
  socket.frame({type:"event",id:"old-account",name:"message:new",data:{secret:"must not render"},cursor:"1-0"});await flush();expect(handler).not.toHaveBeenCalled();expect(socket.readyState).toBe(3);
});

it("delivers typing immediately without acknowledging past an unfinished message", async () => {
  const { lease, socket } = await setup();
  let finish!: () => void;
  lease.bind("message:new", () => new Promise<void>(resolve => { finish = resolve; }));
  const typing = vi.fn();
  lease.bind("typing:update", typing);
  socket.frame({ type: "event", name: "message:new", cursor: "1-0" });
  socket.frame({ type: "event", name: "typing:update", cursor: "2-0" });
  await flush();
  expect(typing).toHaveBeenCalledOnce();
  expect(socket.sent.some(raw => JSON.parse(raw).cursor === "2-0")).toBe(false);
  finish();
  await flush();
  await vi.advanceTimersByTimeAsync(50);
  expect(socket.sent.some(raw => JSON.parse(raw).cursor === "2-0")).toBe(true);
});

it("reconnects without accepting the starting cursor when resync was interrupted", async () => {
  const lease = acquireRealtime("alice");
  leases.push(lease);
  lease.bind("resync", () => new Promise(() => {}));
  await flush();
  const first = Socket.instances[0];
  first.open();
  first.frame({ type: "ready", userId: "alice", sessionId: "session", cursor: "9-0" });
  first.frame({ type: "resync", cursor: "9-0" });
  await flush();
  first.close();
  await vi.advanceTimersByTimeAsync(500);
  const second = Socket.instances[1];
  second.open();
  expect(JSON.parse(second.sent[0]).cursor).toBeNull();
});

it("reconnects from the processed cursor when only the browser-to-server direction stalls", async () => {
  const { socket } = await setup(true);
  socket.frame({ type: "checkpoint", cursor: "7-0" });
  await vi.advanceTimersByTimeAsync(6_000);
  expect(socket.sent).toContain('{"type":"probe"}');
  socket.frame({ type: "probe-ack" });
  await vi.advanceTimersByTimeAsync(6_000);
  socket.frame({ type: "ping" });
  await vi.advanceTimersByTimeAsync(6_000);
  socket.frame({ type: "ping" });
  expect(socket.readyState).toBe(Socket.OPEN);
  await vi.advanceTimersByTimeAsync(6_500);
  const replacement = Socket.instances[1];
  expect(socket.readyState).toBe(3);
  replacement.open();
  expect(JSON.parse(replacement.sent[0]).cursor).toBe("7-0");
});

it("falls back to HTTP for a stalled call signal and preserves the message ID", async () => {
  const { socket } = await setup();
  const message = { id: "original-signal" };
  const fallback = vi.fn(async () => ({ delivered: message.id }));
  const response = realtimeRequest("call-signal-send", { message }, fallback);
  expect(JSON.parse(socket.sent.at(-1)!).input.message.id).toBe(message.id);
  await vi.advanceTimersByTimeAsync(3_500);
  await expect(response).resolves.toEqual({ delivered: message.id });
  expect(fallback).toHaveBeenCalledOnce();
});

it("keeps authenticated server rejections rather than retrying them over HTTP", async () => {
  const { socket } = await setup();
  const fallback = vi.fn();
  const response = realtimeRequest("call-signal-read", {}, fallback);
  const rejected = expect(response).rejects.toMatchObject({ status: 403 });
  socket.frame({ type: "result", id: JSON.parse(socket.sent.at(-1)!).id, status: 403, body: { ok: false } });
  await rejected;
  expect(fallback).not.toHaveBeenCalled();
});

it("coalesces processed cursors into one ACK and reconnects when the handshake stalls", async () => {
  const { socket } = await setup();
  for (let index = 1; index <= 12; index++) socket.frame({ type: "checkpoint", cursor: `${index}-0` });
  await vi.advanceTimersByTimeAsync(50);
  expect(socket.sent.map(raw => JSON.parse(raw)).filter(frame => frame.type === "ack"))
    .toEqual([{ type: "ack", cursor: "12-0" }]);
  socket.close();
  await vi.advanceTimersByTimeAsync(500);
  const stalled = Socket.instances[1];
  stalled.open();
  await vi.advanceTimersByTimeAsync(17_000);
  expect(stalled.readyState).toBe(3);
  expect(Socket.instances.length).toBeGreaterThanOrEqual(3);
});

it("replaces a stale socket immediately when a suspended page returns", async () => {
  const { socket } = await setup();
  socket.frame({ type: "checkpoint", cursor: "4-0" });
  await vi.advanceTimersByTimeAsync(50);
  vi.setSystemTime(Date.now() + 40_000);
  window.dispatchEvent(new Event("pageshow"));
  await flush();
  expect(socket.readyState).toBe(3);
  const resumed = Socket.instances[1];
  resumed.open();
  expect(JSON.parse(resumed.sent[0]).cursor).toBe("4-0");
});

it("does not fetch tickets while offline and resumes from the committed cursor", async () => {
  const { socket } = await setup();
  socket.frame({ type: "checkpoint", cursor: "7-0" });
  await vi.advanceTimersByTimeAsync(50);
  network.onLine = false;
  window.dispatchEvent(new Event("offline"));
  await vi.advanceTimersByTimeAsync(60_000);
  expect(mocks.api).toHaveBeenCalledOnce();
  expect(socket.readyState).toBe(3);

  network.onLine = true;
  window.dispatchEvent(new Event("online"));
  await flush();
  Socket.instances[1].open();
  expect(JSON.parse(Socket.instances[1].sent[0]).cursor).toBe("7-0");
});

it("restarts authentication when the network returns before the cancelled request settles", async () => {
  let rejectTicket!: (error: unknown) => void;
  mocks.api.mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectTicket = reject; }));
  leases.push(acquireRealtime("alice"));
  const signal: AbortSignal = mocks.api.mock.calls[0][1].signal;
  network.onLine = false;
  window.dispatchEvent(new Event("offline"));
  expect(signal.aborted).toBe(true);
  network.onLine = true;
  window.dispatchEvent(new Event("online"));
  rejectTicket(signal.reason);
  await flush();
  expect(mocks.api).toHaveBeenCalledTimes(2);
  expect(Socket.instances).toHaveLength(1);
});

it("backs off after repeated failed resyncs without acknowledging their cursor", async () => {
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  const { lease, socket } = await setup();
  lease.bind("resync", async () => { throw new Error("history unavailable"); });
  const resync = { type: "resync", cursor: "9-0" };
  socket.frame(resync);
  await flush();
  await vi.advanceTimersByTimeAsync(300);
  const next = Socket.instances[1];
  next.open();
  expect(JSON.parse(next.sent[0]).cursor).toBeNull();
  next.frame({ type: "ready", userId: "alice", sessionId: "session" });
  next.frame(resync);
  await flush();
  await vi.advanceTimersByTimeAsync(300);
  expect(Socket.instances).toHaveLength(2);
  await vi.advanceTimersByTimeAsync(300);
  expect(Socket.instances).toHaveLength(3);
  vi.restoreAllMocks();
});
