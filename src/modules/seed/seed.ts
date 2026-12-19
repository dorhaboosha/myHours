import type { PrismaClient } from "@/generated/prisma/client";
import { appConfig } from "@/config/app.config";

export type SeedResult = { createdMembers: number };

/**
 * Prepares the database (spec 14). Safe to run again, on every production deploy: one
 * member per user in app.config.ts, created if missing; an existing one is left as is.
 * No settings: the first-time setup or the import from the bot creates them (spec 5.2).
 */
export async function seedDatabase(db: PrismaClient): Promise<SeedResult> {
  const members = await db.member.createMany({
    data: appConfig.users.map((user) => ({ key: user.key })),
    skipDuplicates: true,
  });
  return { createdMembers: members.count };
}
