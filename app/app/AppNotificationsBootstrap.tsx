"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { subscribeToUserMessageEvents } from "@/lib/client/realtime/messages";
import { initMessageNotificationsRuntime } from "@/lib/client/realtime/notifications";
import { registerPushDeviceForUser } from "@/lib/client/realtime/push";
import { chatIdFromLocation } from "@/lib/client/chat-location";

type AppNotificationsBootstrapProps = {
  userId: string;
};

export default function AppNotificationsBootstrap({ userId }: AppNotificationsBootstrapProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const runtimeRef = useRef<Awaited<ReturnType<typeof initMessageNotificationsRuntime>> | null>(null);

  useEffect(() => {
    let disposed = false;
    let unsubscribeRealtime: (() => void) | null = null;

    async function setup() {
      const runtime = await initMessageNotificationsRuntime({
        currentUserId: userId,
        getActiveChatId: () => chatIdFromLocation(window.location.pathname, window.location.search),
        buildChatUrl: (chatId) => `/chat/${encodeURIComponent(chatId)}`,
        onOpenChat: ({ url }) => {
          router.push(url);
        },
      });

      if (disposed) {
        runtime.destroy();
        return;
      }

      runtimeRef.current = runtime;
      runtime.updateActiveChat(chatIdFromLocation(window.location.pathname, window.location.search));

      if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
        void registerPushDeviceForUser(userId).catch(error => console.warn("Push registration unavailable", error));
      }

      const unsubscribe = await subscribeToUserMessageEvents({
        userId,
        onMessage: async (message) => {
          await runtime.handleIncomingMessage(message);
        },
      });
      if (disposed) unsubscribe();
      else unsubscribeRealtime = unsubscribe;
    }

    void setup().catch(error => console.warn("Message notifications unavailable", error));

    return () => {
      disposed = true;
      unsubscribeRealtime?.();
      runtimeRef.current?.destroy();
      runtimeRef.current = null;
    };
  }, [router, userId]);

  useEffect(() => {
    runtimeRef.current?.updateActiveChat(chatIdFromLocation(pathname, searchParams.toString()));
  }, [pathname, searchParams]);


  return null;
}
