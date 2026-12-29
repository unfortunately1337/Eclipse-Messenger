import { describe, expect, it } from "vitest";
import { buildEmailChangeCodeText, buildLoginCodeEmailText, buildPasswordResetCodeEmailText } from "./email";

describe("localized account emails", () => {
  it("uses English by default and keeps the code intact", () => {
    const text = buildLoginCodeEmailText("123456");
    expect(text).toMatch(/^Your code: 123456\. .+/);
    expect(text).toMatch(/\n\nBest regards,\nThe Eclipse team$/);
    expect(text).not.toMatch(/[А-Яа-яЁё]|<[^>]*>/);
  });
  it("keeps the Russian version when explicitly selected", () => {
    const text = buildLoginCodeEmailText("654321", "ru");
    expect(text).toMatch(/^Ваш код: 654321\. .+/);
    expect(text).toContain("Не сообщайте его никому");
    expect(text).toMatch(/\n\nС уважением,\nКоманда Eclipse$/);
  });
  it("localizes password recovery without changing its purpose", () => {
    const text = buildPasswordResetCodeEmailText("246810", "en");
    expect(text).toMatch(/^Your code: 246810\. .+/);
    expect(text).toContain("reset your Eclipse account password");
    expect(text).not.toMatch(/[А-Яа-яЁё]/);
  });
  it("puts the email change purpose alongside the code in plain text", () => {
    const text = buildEmailChangeCodeText("012345", "ru");
    expect(text.split("\n\n")).toEqual([
      "Ваш код: 012345. Этот код подтверждает смену электронной почты в Eclipse. Не сообщайте его никому.",
      "Если вы не запрашивали этот код, просто проигнорируйте данное письмо.",
      "С уважением,\nКоманда Eclipse",
    ]);
  });
});
