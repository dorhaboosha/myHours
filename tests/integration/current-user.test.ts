import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, requireUser } from "@/modules/auth/current-user";
import { createMember, createUser, resetDatabase } from "./helpers";

// next/headers and next/navigation only work inside a Next.js request.
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

vi.stubEnv("USER_EMAIL_DOR", "dor@example.com");

/** Makes Better Auth report the given user as signed in. */
function signIn(user: Awaited<ReturnType<typeof createUser>>) {
  vi.spyOn(auth.api, "getSession").mockResolvedValue({
    user,
    session: { id: crypto.randomUUID(), userId: user.id, token: "t", expiresAt: new Date() },
  } as never);
}

beforeEach(async () => {
  await resetDatabase();
  await createMember();
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await resetDatabase();
  await prisma.$disconnect();
});

describe("getCurrentUser", () => {
  it("returns null without a session", async () => {
    expect(await getCurrentUser()).toBeNull();
  });

  it("returns the member's key, and nothing else: no email, user id or Google data", async () => {
    signIn(await createUser("dor", "dor@example.com"));
    expect(await getCurrentUser()).toEqual({ key: "dor" });
  });

  it("signs out a user whose email is no longer the allowed one", async () => {
    signIn(await createUser("dor", "dor@example.com"));
    vi.stubEnv("USER_EMAIL_DOR", "new-address@example.com");
    try {
      expect(await getCurrentUser()).toBeNull();
    } finally {
      vi.stubEnv("USER_EMAIL_DOR", "dor@example.com");
    }
  });

  it("treats a user bound to another key as signed out", async () => {
    signIn(await createUser("someone", "dor@example.com"));
    expect(await getCurrentUser()).toBeNull();
  });

  it("fails loudly when the member row is missing (the seed didn't run)", async () => {
    await resetDatabase();
    signIn(await createUser("dor", "dor@example.com"));
    await expect(getCurrentUser()).rejects.toThrow(/db:seed/);
  });

  it("only reads the session: refreshing it is left to Better Auth's route", async () => {
    // A Server Component can't write the refreshed cookie (spec 3).
    const getSession = vi.spyOn(auth.api, "getSession");
    await getCurrentUser();
    expect(getSession).toHaveBeenCalledWith(
      expect.objectContaining({ query: { disableRefresh: true } }),
    );
  });

  it("does not extend a session that is due for a refresh", async () => {
    const user = await createUser("dor", "dor@example.com");
    const expiresAt = new Date(Date.now() + 60 * 60_000);
    await prisma.session.create({
      data: { id: crypto.randomUUID(), token: "due-token", userId: user.id, expiresAt },
    });
    const { createHmac } = await import("node:crypto");
    const signature = createHmac("sha256", process.env.BETTER_AUTH_SECRET!)
      .update("due-token")
      .digest("base64");
    const cookie = `better-auth.session_token=${encodeURIComponent(`due-token.${signature}`)}`;
    const headers = await import("next/headers");
    vi.spyOn(headers, "headers").mockResolvedValue(new Headers({ cookie }) as never);

    expect(await getCurrentUser()).toEqual({ key: "dor" });
    const session = await prisma.session.findUniqueOrThrow({ where: { token: "due-token" } });
    expect(session.expiresAt).toEqual(expiresAt);
  });
});

describe("requireUser", () => {
  it("redirects to /login without a session", async () => {
    await expect(requireUser()).rejects.toThrow("REDIRECT:/login");
  });

  it("returns the member when signed in", async () => {
    signIn(await createUser("dor", "dor@example.com"));
    expect(await requireUser()).toEqual({ key: "dor" });
  });
});
