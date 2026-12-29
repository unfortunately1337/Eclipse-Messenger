import { afterEach, expect, it, vi } from "vitest";
import { handleSwitchAccountAction } from "./secret-chat-actions";
import { apiRequest, beginAccountHandoff } from "@/lib/client/http";
import { getActiveCookieUserId } from "./chat-cache";

vi.mock("@/lib/client/http", () => ({ apiRequest: vi.fn(), beginAccountHandoff: vi.fn() }));
vi.mock("./chat-cache", () => ({ getActiveCookieUserId: vi.fn(), clearChatMemoryCaches: vi.fn() }));
vi.mock("@/lib/client/app-toast", () => ({ showAppToast: vi.fn(), appToast: vi.fn() }));
vi.mock("../chat-realtime-chatlist", () => ({ deduplicateChatSummaries: vi.fn() }));
vi.mock("@/lib/client/secret-device-keys", () => ({}));

function setup() {
  const replace = vi.fn();
  vi.stubGlobal("window", { location: { replace }, sessionStorage: { clear: vi.fn() }, localStorage: { setItem: vi.fn() } });
  const context = {
    accountSwitchPending: { current: false }, switchingAccountId: null,
    setSwitchingAccountId: vi.fn(), connectedAccounts: [], t: (s: string) => s,
  };
  return { replace, context };
}
afterEach(() => { vi.unstubAllGlobals(); vi.resetAllMocks(); });

it("accepts only one switch before React has committed the pending state", async () => {
  const { replace, context } = setup();
  vi.mocked(apiRequest).mockResolvedValue({ activeUserId: "b" });
  await Promise.all(["b", "c"].map(id => handleSwitchAccountAction(context, id)));
  expect(apiRequest).toHaveBeenCalledOnce();
  expect(beginAccountHandoff).toHaveBeenCalledOnce();
  expect(replace).toHaveBeenCalledWith("/app");
  expect(window.localStorage.setItem).toHaveBeenCalledWith("eclipse:active-user-id", "b");
});

it("allows retry after failure and reconciles a committed session after a lost response", async () => {
  const { replace, context } = setup();
  vi.mocked(apiRequest).mockRejectedValue(new Error("offline"));
  vi.mocked(getActiveCookieUserId).mockReturnValueOnce("a").mockReturnValue("b");
  await handleSwitchAccountAction(context, "b");
  expect(replace).not.toHaveBeenCalled();
  expect(context.setSwitchingAccountId).toHaveBeenLastCalledWith(null);
  await handleSwitchAccountAction(context, "b");
  expect(replace).toHaveBeenCalledOnce();
  expect(beginAccountHandoff).toHaveBeenCalledOnce();
});
