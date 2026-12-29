import { beforeEach, expect, it, vi } from "vitest";
import type { ProfilePreview } from "../types";
import { openProfileModalAction, type OpenProfileModalActionContext } from "./profile-actions";

const fake = vi.hoisted(() => ({ api: vi.fn(), store: vi.fn() }));
vi.mock("@/lib/client/http", () => ({ apiRequest: fake.api }));
vi.mock("./chat-cache", () => ({
  readProfileDetailsMemoryCache: () => null,
  loadProfilePersistentCache: () => null,
  writeProfileDetailsMemoryCache: fake.store,
  saveProfilePersistentCache: vi.fn(),
}));
vi.mock("@/lib/client/app-toast", () => ({ showAppToast: vi.fn() }));
vi.mock("@/lib/client/local-updates", () => ({ broadcastProfileUpdated: vi.fn() }));

const person: ProfilePreview = {
  id: "synthetic-peer", link: "peer", displayName: "Authorized name", description: null, createdAt: "",
};
const noContact = { exists: false, contact: null };
const contact = { exists: true, contact: { alias: "Previous Account Alias" } };
function deferred() {
  let resolve!: (value: unknown) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
}
function context() {
  let owner = "viewer";
  const setProfileData = vi.fn(), setProfileLoading = vi.fn(), setContactDetailsReady = vi.fn(), setContactFirstName = vi.fn();
  const noop = () => undefined;
  const args = {
    activeConversation: null, activeChat: null, detailsTargetRef: { current: null },
    setProfileOpenedExternally: noop, showDetailsPanel: noop, setContactEditorOpen: noop, setContactEditorTarget: noop, setProfileSubView: noop,
    setProfileActiveTab: noop, setContactExists: noop, setContactFirstName, setContactLastName: noop, setContactEditorInitial: noop,
    setProfileData, t: (s: string) => s, setProfileLoading, setProfileError: noop, setProfileMoreOpen: noop,
    selfId: "viewer", chats: [], setContactMessage: noop, setInspectedDetailsEntity: noop, setChats: noop,
    setDesktopDetailsPanelOpen: noop, setProfileModalOpen: noop, setContactDetailsReady, isCurrentAccount: () => owner === "viewer",
  } satisfies OpenProfileModalActionContext;
  return { args, setOwner: (id: string) => { owner = id; }, setProfileData, setProfileLoading, setContactDetailsReady, setContactFirstName };
}
beforeEach(() => vi.resetAllMocks());

it("publishes the authorized profile before Contacts, with contact editing held until a valid reply", async () => {
  const reading = deferred();
  fake.api.mockImplementation((path: string) => path.startsWith("/api/profile") ? Promise.resolve(person) : reading.promise);
  const state = context();
  const loading = openProfileModalAction(state.args, "peer");
  await vi.waitFor(() => expect(state.setProfileData).toHaveBeenLastCalledWith(person));
  expect(state.setProfileLoading).toHaveBeenLastCalledWith(false);
  expect(state.setContactDetailsReady.mock.calls).toEqual([[false]]);
  expect(fake.store).not.toHaveBeenCalled();
  reading.resolve(noContact);
  await loading;
  expect(state.setContactDetailsReady).toHaveBeenLastCalledWith(true);
  expect(fake.store).toHaveBeenCalled();
});

it("does not grant contact editing after an unavailable or pending contact lookup", async () => {
  const reading = deferred();
  fake.api.mockImplementation((path: string) => path.startsWith("/api/profile") ? Promise.resolve(person) : reading.promise);
  const state = context();
  const loading = openProfileModalAction(state.args, "peer");
  await vi.waitFor(() => expect(state.setProfileData).toHaveBeenLastCalledWith(person));
  reading.reject(new Error("contacts unavailable"));
  await loading;
  expect(state.setContactDetailsReady.mock.calls).toEqual([[false]]);
  expect(fake.store).not.toHaveBeenCalled();
});

it("never applies late contacts after an account switch", async () => {
  const reading = deferred();
  fake.api.mockImplementation((path: string) => path.startsWith("/api/profile") ? Promise.resolve(person) : reading.promise);
  const state = context();
  const loading = openProfileModalAction(state.args, "peer");
  await vi.waitFor(() => expect(state.setProfileData).toHaveBeenLastCalledWith(person));
  state.setOwner("other");
  reading.resolve(contact);
  await loading;
  expect(state.setContactFirstName).not.toHaveBeenCalledWith("Previous");
  expect(state.setContactDetailsReady.mock.calls).toEqual([[false]]);
  expect(fake.store).not.toHaveBeenCalled();
});

it("does not apply contact data from an earlier opening of the same handle", async () => {
  const oldContact = deferred(), newContact = deferred();
  let calls = 0;
  fake.api.mockImplementation((path: string) => {
    if (path.startsWith("/api/profile")) return Promise.resolve(person);
    return ++calls === 1 ? oldContact.promise : newContact.promise;
  });
  const state = context();
  const first = openProfileModalAction(state.args, "peer");
  const second = openProfileModalAction(state.args, "peer");
  newContact.resolve(noContact);
  await second;
  const writes = fake.store.mock.calls.length;
  oldContact.resolve(contact);
  await first;
  expect(state.setContactFirstName).not.toHaveBeenCalledWith("Previous");
  expect(fake.store).toHaveBeenCalledTimes(writes);
});
