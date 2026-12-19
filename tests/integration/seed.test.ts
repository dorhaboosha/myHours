import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { seedDatabase } from "@/modules/seed/seed";
import { createSettings, resetDatabase } from "./helpers";

beforeEach(resetDatabase);

afterAll(async () => {
  await resetDatabase();
  await prisma.$disconnect();
});

describe("seedDatabase", () => {
  it("creates the member, and no settings (spec 5.2)", async () => {
    expect(await seedDatabase(prisma)).toEqual({ createdMembers: 1 });
    expect(await prisma.member.findMany()).toMatchObject([{ key: "dor" }]);
    expect(await prisma.workSettings.count()).toBe(0);
  });

  it("is safe to run again, and leaves existing data as it is", async () => {
    await seedDatabase(prisma);
    await createSettings({ vacationBalance: 3.5 });
    expect(await seedDatabase(prisma)).toEqual({ createdMembers: 0 });
    expect(await prisma.member.count()).toBe(1);
    expect(
      await prisma.workSettings.findUniqueOrThrow({ where: { memberKey: "dor" } }),
    ).toMatchObject({ vacationBalance: 3.5 });
  });
});
