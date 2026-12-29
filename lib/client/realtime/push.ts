"use client";
import { apiRequest } from "@/lib/client/http";
import { loadMutedChatIds } from "./notifications";

let registration: Promise<void> | null = null;
export async function registerPushDeviceForUser(userId: string): Promise<void> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window) || Notification.permission !== "granted") return;
  // Serialize key rotation/unsubscribe across callers in this tab.
  const previous = registration ?? Promise.resolve();
  const operation = previous.catch(() => {}).then(async () => {
    if (localStorage.getItem("eclipse:active-user-id") !== userId) return;
    const { publicKey } = await apiRequest<{ publicKey: string | null }>("/api/realtime/push");
    if (!publicKey) return;
    const bytes = Uint8Array.from(atob(publicKey.replace(/-/g,"+").replace(/_/g,"/")), c => c.charCodeAt(0));
    const worker = await navigator.serviceWorker.register("/service-worker.js", { scope: "/" });
    await navigator.serviceWorker.ready;
    let subscription = await worker.pushManager.getSubscription();
    const oldKey = subscription?.options.applicationServerKey;
    if (subscription && (!oldKey || Array.from(new Uint8Array(oldKey)).join() !== Array.from(bytes).join())) {
      await subscription.unsubscribe(); subscription = null;
    }
    subscription ??= await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
    if (localStorage.getItem("eclipse:active-user-id") !== userId) return;
    await apiRequest("/api/realtime/push", { method: "POST", body: JSON.stringify({ userId, subscription: subscription.toJSON(), mutedChatIds: [...loadMutedChatIds(userId)] }) });
  });
  registration = operation;
  try { await operation; } finally { if (registration === operation) registration = null; }
}
