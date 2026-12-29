import { afterEach, expect, it, vi } from "vitest";

const transports = vi.hoisted(() => ({
  smtp: vi.fn(),
  ses: vi.fn(),
}));

vi.mock("nodemailer", () => ({
  default: { createTransport: () => ({ sendMail: transports.smtp }) },
}));
vi.mock("@aws-sdk/client-sesv2", () => ({
  SESv2Client: class { send = transports.ses; },
  SendEmailCommand: class {},
}));

async function loadMail(useSes: boolean) {
  vi.resetModules();
  vi.stubEnv("SMTP_PORT", useSes ? "443" : "587");
  vi.stubEnv("SMTP_USE_SES", String(useSes));
  vi.stubEnv("SMTP_USER", "fixture");
  vi.stubEnv("SMTP_PASSWORD", "fixture");
  return import("./email");
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

it("bounds the SMTP wait and does not send the same code again after a timeout", async () => {
  vi.useFakeTimers();
  transports.smtp.mockReturnValue(new Promise(() => {}));
  const { sendEmailChangeCode } = await loadMail(false);

  const delivery = sendEmailChangeCode("new@example.test", "123456", "en");
  const rejected = expect(delivery).rejects.toMatchObject({ status: 502 });
  await vi.advanceTimersByTimeAsync(8_000);
  await rejected;
  expect(transports.smtp).toHaveBeenCalledOnce();
});

it("passes a deadline to the SES provider without blocking a successful send", async () => {
  const { sendEmailChangeCode } = await loadMail(true);
  const { signal } = new AbortController();
  const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(signal);
  transports.ses.mockResolvedValue({});

  await sendEmailChangeCode("new@example.test", "123456", "en");
  expect(timeout).toHaveBeenCalledWith(8_000);
  expect(transports.ses).toHaveBeenCalledWith(expect.anything(), { abortSignal: signal });
});
