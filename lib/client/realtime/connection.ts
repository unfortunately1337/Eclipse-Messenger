"use client";

import { apiRequest } from "@/lib/client/http";
import { ApiRequestError } from "@/lib/client/api-error";

type Handler = (data: unknown) => unknown;
type Frame = { type: string; cursor?: string; name?: string; data?: unknown; id?: string; status?: number; body?: { ok: boolean; data?: unknown; error?: string }; userId?: string; sessionId?: string; probe?: boolean };
type Pending = { resolve: (value: unknown) => void; reject: (error: unknown) => void; timer: ReturnType<typeof setTimeout> };
const hubs = new Map<string, Hub>();
const ACK_DELAY_MS = 40;
const HANDSHAKE_TIMEOUT_MS = 15_000;
const STALE_SOCKET_MS = 35_000;
const STABLE_SOCKET_MS = 30_000;
const PROBE_INTERVAL_MS = 6_000;
const PROBE_TIMEOUT_MS = 12_000;

export class RealtimeTransportError extends ApiRequestError {}

class Hub {
  handlers = new Map<string, Set<Handler>>();
  pending = new Map<string, Pending>();
  socket: WebSocket | null = null;
  references = 0;
  state = "connecting";
  cursor: string | null = null;
  sessionId: string | null = null;
  private stopped = false;
  private retry = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private ackTimer: ReturnType<typeof setTimeout> | undefined;
  private handshakeTimer: ReturnType<typeof setTimeout> | undefined;
  private authentication: AbortController | null = null;
  private seen = new Set<string>();
  private generation = 0;
  private lastFrame = Date.now();
  private connectedAt: number | null = null;
  private supportsProbe = false;
  private probeSentAt: number | null = null;
  private heartbeat: ReturnType<typeof setInterval>;
  private deviceId = crypto.randomUUID();
  constructor(readonly userId: string) {
    this.heartbeat = setInterval(() => {
      if (!this.isCurrent()) this.close();
      else if (this.socket && Date.now() - this.lastFrame > STALE_SOCKET_MS) this.disconnectSocket(this.socket);
      else if (this.socket && this.supportsProbe && document.visibilityState === "visible") {
        const now = Date.now();
        if (this.probeSentAt !== null) {
          if (now - this.probeSentAt >= PROBE_TIMEOUT_MS) this.disconnectSocket(this.socket);
        } else {
          this.probeSentAt = now;
          this.sendFrame(this.socket, '{"type":"probe"}');
        }
      }
    }, PROBE_INTERVAL_MS);
    window.addEventListener("online", this.wake);
    window.addEventListener("offline", this.suspend);
    window.addEventListener("pageshow", this.wake);
    document.addEventListener("visibilitychange", this.wake);
    void this.connect();
  }
  private isCurrent() {
    try { const current = localStorage.getItem("eclipse:active-user-id"); return !current || current === this.userId; }
    catch { return true; }
  }
  private wake = (event: Event) => {
    if (this.stopped || navigator.onLine === false || (event.type !== "online" && document.visibilityState === "hidden")) return;
    if (this.socket && Date.now() - this.lastFrame > STALE_SOCKET_MS) this.disconnectSocket(this.socket);
    if (!this.socket) {
      clearTimeout(this.timer);
      void this.connect();
    }
  };
  private suspend = () => {
    clearTimeout(this.timer);
    this.authentication?.abort();
    if (this.socket) this.disconnectSocket(this.socket);
  };
  private disconnectSocket(socket: WebSocket) {
    if (this.socket !== socket) return;
    if (this.connectedAt !== null && Date.now() - this.connectedAt >= STABLE_SOCKET_MS) this.retry = 0;
    this.connectedAt = null;
    this.generation++;
    this.socket = null;
    this.supportsProbe = false;
    this.probeSentAt = null;
    this.state = "disconnected";
    clearTimeout(this.handshakeTimer);
    clearTimeout(this.ackTimer);
    this.ackTimer = undefined;
    socket.close();
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(new RealtimeTransportError("Realtime connection interrupted", 503));
    }
    this.pending.clear();
    this.schedule();
  }
  private sendFrame(socket: WebSocket, value: string) {
    if (socket.readyState !== WebSocket.OPEN) {
      this.disconnectSocket(socket);
      return;
    }
    try { socket.send(value); }
    catch { this.disconnectSocket(socket); }
  }
  private acknowledge(cursor: string, socket: WebSocket) {
    this.cursor = cursor;
    if (this.ackTimer !== undefined) return;
    this.ackTimer = setTimeout(() => {
      this.ackTimer = undefined;
      if (this.socket === socket && socket.readyState === WebSocket.OPEN && this.isCurrent()) {
        this.sendFrame(socket, JSON.stringify({ type: "ack", cursor: this.cursor }));
      }
    }, ACK_DELAY_MS);
  }
  async emit(name: string, data?: unknown) {
    const settled = await Promise.allSettled([...(this.handlers.get(name) ?? [])].map(fn => Promise.resolve().then(() => fn(data))));
    if (settled.some(result => result.status === "rejected")) throw new Error("Realtime handler failed");
  }
  private async connect() {
    if (this.stopped || this.socket || this.authentication || navigator.onLine === false) return;
    if (!this.isCurrent()) { this.schedule(); return; }
    const generation = ++this.generation;
    const authentication = new AbortController();
    this.authentication = authentication;
    try {
      const auth = await apiRequest<{ ticket: string; url: string; sessionId: string }>("/api/realtime/auth", {
        method: "POST", body: JSON.stringify({ userId: this.userId }), timeoutMs: 10000, signal: authentication.signal,
      });
      if (authentication.signal.aborted || this.stopped || generation !== this.generation || !this.isCurrent()) return;
      if (this.sessionId && this.sessionId !== auth.sessionId) this.cursor = null;
      this.sessionId = auth.sessionId;
      const url = new URL(auth.url, location.origin); url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
      const socket = new WebSocket(url);
      let sequence = Promise.resolve();
      let queued = 0;
      let receivedReady = false;
      this.socket = socket; this.state = "connecting"; this.lastFrame = Date.now();
      this.handshakeTimer = setTimeout(() => this.disconnectSocket(socket), HANDSHAKE_TIMEOUT_MS);
      socket.onopen = () => this.sendFrame(socket, JSON.stringify({ ticket: auth.ticket, cursor: this.cursor, deviceId: this.deviceId }));
      socket.onmessage = event => {
        if (this.stopped || generation !== this.generation || !this.isCurrent()) { this.disconnectSocket(socket); return; }
        this.lastFrame = Date.now();
        let frame: Frame;
        try { frame = JSON.parse(event.data); } catch { this.disconnectSocket(socket); return; }
        if (frame.type === "ready") {
          if (frame.userId !== this.userId || frame.sessionId !== this.sessionId || receivedReady) {
            this.disconnectSocket(socket);
            return;
          }
          receivedReady = true;
          this.supportsProbe = frame.probe === true;
          clearTimeout(this.handshakeTimer);
        }
        if (frame.type === "probe-ack") { this.probeSentAt = null; return; }
        if (frame.type === "ping") { this.sendFrame(socket, '{"type":"pong"}'); return; }
        // Commands must not wait for a handler which itself awaits a command.
        if (frame.type === "result") {
          const pending = this.pending.get(frame.id ?? "");
          if (pending) {
            clearTimeout(pending.timer); this.pending.delete(frame.id!);
            if (frame.body?.ok && (frame.status ?? 500) < 400) pending.resolve(frame.body.data);
            else pending.reject(new ApiRequestError(frame.body?.error ?? "Realtime command failed", frame.status ?? 503));
          }
          return;
        }
        if (++queued > 512) { this.disconnectSocket(socket); return; }
        // Transient indicators should stay responsive while durable messages
        // are being fetched or decrypted. Their cursor still follows the queue.
        const transient = frame.type === "event" && frame.name && /^(typing|recording|sending):update$/.test(frame.name);
        if (transient) {
          void this.emit(frame.name!, frame.data).catch(error => console.warn("Realtime indicator update failed", error));
          window.dispatchEvent(new CustomEvent("eclipse:realtime-event", { detail: { userId: this.userId, name: frame.name, data: frame.data } }));
        }
        sequence = sequence.then(async () => {
          if (this.stopped || generation !== this.generation || !this.isCurrent()) return;
          if (frame.type === "ready") {
            this.state = "connected";
            this.connectedAt = Date.now();
            await this.emit("connected");
            // A proposed cursor is not processed history. Wait for resync or replay.
            return;
          } else if (frame.type === "resync") {
            await this.emit("resync");
            window.dispatchEvent(new CustomEvent("eclipse:realtime-resync", { detail: { userId: this.userId } }));
          } else if (frame.type === "event" && frame.name && !transient) {
            if (!frame.id || !this.seen.has(frame.id)) {
              await this.emit(frame.name, frame.data);
              if (this.stopped || generation !== this.generation || !this.isCurrent()) return;
              window.dispatchEvent(new CustomEvent("eclipse:realtime-event", { detail: { userId: this.userId, name: frame.name, data: frame.data } }));
              if (frame.id) { this.seen.add(frame.id); if (this.seen.size>2048)this.seen.delete(this.seen.values().next().value!); }
            }
          } else if (frame.type === "revoked") {
            await this.emit("revoked");
            if (generation === this.generation) this.close();
            return;
          } else if (frame.type === "account-changed") {
            window.dispatchEvent(new Event("eclipse:accounts-changed"));
          }
          if (frame.cursor) {
            if (this.stopped || generation !== this.generation || !this.isCurrent()) return;
            this.acknowledge(frame.cursor, socket);
            this.retry = 0;
          }
        }).catch(error => {
          if (generation !== this.generation) return;
          console.warn("Realtime update requires resynchronization", error);
          this.cursor = null; this.disconnectSocket(socket);
        }).finally(() => { queued--; });
      };
      socket.onerror = () => this.disconnectSocket(socket);
      socket.onclose = () => this.disconnectSocket(socket);
    } catch { if (!authentication.signal.aborted) this.schedule(); }
    finally {
      this.authentication = null;
      // The online event may have arrived before the cancelled request settled.
      if (authentication.signal.aborted) void this.connect();
    }
  }
  private schedule() {
    if (this.stopped || navigator.onLine === false) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.connect(), Math.min(15000, 300 * 2 ** Math.min(this.retry++, 6)) * (0.8 + Math.random() * 0.4));
  }
  request<T>(operation: string, input: unknown, signal?: AbortSignal, timeoutMs = 12_000): Promise<T> {
    if (signal?.aborted) return Promise.reject(signal.reason);
    const socket = this.socket;
    if (this.state !== "connected" || socket?.readyState !== WebSocket.OPEN || !this.isCurrent()) return Promise.reject(new RealtimeTransportError("Realtime unavailable", 503));
    const id = crypto.randomUUID();
    return new Promise<T>((resolve, reject) => {
      const abort = () => { const item = this.pending.get(id); if (item) { clearTimeout(item.timer); this.pending.delete(id); reject(signal?.reason ?? new DOMException("", "AbortError")); } };
      const cleanup = () => signal?.removeEventListener("abort", abort);
      const timer = setTimeout(() => { this.pending.delete(id); cleanup(); reject(new RealtimeTransportError("Realtime command timed out", 504)); }, timeoutMs);
      this.pending.set(id, { resolve: value => { cleanup(); resolve(value as T); }, reject: error => { cleanup(); reject(error); }, timer });
      signal?.addEventListener("abort", abort, { once: true });
      this.sendFrame(socket, JSON.stringify({ type: "command", id, operation, input }));
    });
  }
  close() {
    this.stopped = true; this.generation++; clearTimeout(this.timer); clearInterval(this.heartbeat);
    this.authentication?.abort();
    clearTimeout(this.handshakeTimer); clearTimeout(this.ackTimer);
    window.removeEventListener("online", this.wake); window.removeEventListener("offline", this.suspend); window.removeEventListener("pageshow", this.wake); document.removeEventListener("visibilitychange", this.wake);
    this.socket?.close(); this.socket = null; this.state = "disconnected";
    for (const item of this.pending.values()) { clearTimeout(item.timer); item.reject(new DOMException("", "AbortError")); }
    this.pending.clear(); this.handlers.clear();
    if (hubs.get(this.userId) === this) hubs.delete(this.userId);
  }
}

export function acquireRealtime(userId: string) {
  let hub = hubs.get(userId);
  if (!hub) { hub = new Hub(userId); hubs.set(userId, hub); }
  const shared = hub; shared.references++;
  const owned: Array<[string, Handler]> = [];
  let disposed = false;
  const bind = (name: string, handler: Handler) => {
    if (disposed) return;
    if (!shared.handlers.has(name)) shared.handlers.set(name, new Set());
    shared.handlers.get(name)!.add(handler); owned.push([name, handler]);
    if (name === "connected" && shared.state === "connected") queueMicrotask(() => { if (!disposed) void handler(undefined); });
  };
  return {
    bind,
    connection: { get state() { return shared.state; }, bind },
    subscribe(channel: string) {
      if (channel !== `private-user-${userId}`) throw new Error("Account channel mismatch");
      return { bind };
    },
    disconnect() {
      if (disposed) return; disposed = true;
      for (const [name, handler] of owned) shared.handlers.get(name)?.delete(handler);
      if (--shared.references === 0) shared.close();
    },
  };
}

export function currentRealtime() {
  try { return hubs.get(localStorage.getItem("eclipse:active-user-id") ?? ""); } catch { return undefined; }
}
