import { describe, expect, it } from "vitest";
import { emailEnvVar, findAllowedUserKey, getAllowedEmails } from "./allowlist";

const env = { USER_EMAIL_DOR: " Dor@Example.com " };

describe("emailEnvVar", () => {
  it("builds the env var name from the user key", () => {
    expect(emailEnvVar("dor")).toBe("USER_EMAIL_DOR");
  });
});

describe("getAllowedEmails", () => {
  it("maps the normalized email to the user key", () => {
    expect([...getAllowedEmails(env)]).toEqual([["dor@example.com", "dor"]]);
  });

  it("throws when the email is missing", () => {
    expect(() => getAllowedEmails({})).toThrow("USER_EMAIL_DOR");
    expect(() => getAllowedEmails({ USER_EMAIL_DOR: "  " })).toThrow("USER_EMAIL_DOR");
  });

  it("throws when the value is not an email", () => {
    expect(() => getAllowedEmails({ USER_EMAIL_DOR: "replace-me" })).toThrow("USER_EMAIL_DOR");
    expect(() => getAllowedEmails({ USER_EMAIL_DOR: "two words@example.com" })).toThrow(
      "USER_EMAIL_DOR",
    );
  });
});

describe("findAllowedUserKey", () => {
  it("matches regardless of case and surrounding spaces", () => {
    expect(findAllowedUserKey("  DOR@example.COM", env)).toBe("dor");
  });

  it("returns undefined for any other email or no email", () => {
    expect(findAllowedUserKey("stranger@example.com", env)).toBeUndefined();
    expect(findAllowedUserKey("dor@example.com.evil.com", env)).toBeUndefined();
    expect(findAllowedUserKey("", env)).toBeUndefined();
    expect(findAllowedUserKey(null, env)).toBeUndefined();
  });
});
