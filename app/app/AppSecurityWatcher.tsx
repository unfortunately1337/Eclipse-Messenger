"use client";
import { useEffect } from "react";
import { beginAccountHandoff, forceLogoutAndRedirect } from "@/lib/client/http";
import { acquireRealtime } from "@/lib/client/realtime/connection";

export default function AppSecurityWatcher({ userId, deviceId }: { userId: string; deviceId: string }) {
  useEffect(() => {
    let leaving = false;
    // Cookies are shared across tabs. Never continue in an old conversation
    // after a switch elsewhere, including pages restored by the Back button.
    function syncAccount() {
      if (leaving) return;
      const active = document.cookie.match(/(?:^|;\s*)eclipse\.active_user_id=([^;]+)/)?.[1];
      if (!active || active === encodeURIComponent(userId)) return;
      leaving = true;
      beginAccountHandoff();
      window.location.replace("/app");
    }
    function onStorage(event: StorageEvent) {
      if (event.key === "eclipse:active-user-id") syncAccount();
    }
    function onShow(event: PageTransitionEvent) {
      if (event.persisted) syncAccount();
    }
    window.addEventListener("storage", onStorage);
    window.addEventListener("pageshow", onShow);
    const connection = acquireRealtime(userId);
    const logout = () => {
      syncAccount();
      if (!leaving && localStorage.getItem("eclipse:active-user-id") === userId) void forceLogoutAndRedirect();
    };
    const changed = () => { window.dispatchEvent(new Event("eclipse:sessions-changed")); };
    connection.bind("revoked", logout);
    connection.bind("session:destroyed", raw => {
      if ((raw as { sessionId?: string })?.sessionId === deviceId) logout();
      changed();
    });
    connection.bind("session:created", changed);
    connection.bind("security:login-reviewed", changed);
    return () => {
      leaving = true;
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pageshow", onShow);
      connection.disconnect();
    };
  }, [userId, deviceId]);
  return null;
}
