import { expect, it } from "vitest";
import { normalizeRecordedSessionIp } from "./session-metadata";

it.each([
  [" 192.0.2.10 ", "192.0.2.10"],
  ["2001:db8::16", "2001:db8::16"],
  ["::ffff:192.0.2.10", "192.0.2.10"],
  ["::1", "::1"],
])("describes an already-recorded address %s without location inference", (input, expected) => {
  expect(normalizeRecordedSessionIp(input)).toBe(expected);
});
it.each([null, "unknown", "not an address", "300.0.0.1", "fe80::1%12"])("returns no value for unusable recorded text %s", value => {
  expect(normalizeRecordedSessionIp(value)).toBeNull();
});
