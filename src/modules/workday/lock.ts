import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";

/** The client, or a transaction's. */
export type Db = Prisma.TransactionClient;

/**
 * Runs a change to a member's days (start, stop, editing a day) in a transaction that
 * holds the member's workday lock, and reads the days only after taking it. The changes
 * of one member then run one after the other: a double tap, a second device, a start just
 * around midnight or an edit on another screen always sees what the one before it wrote
 * (the count of periods, the worked total, the open day, a debit). The lock is released
 * when the transaction ends.
 */
export function withWorkdayLock<T>(memberKey: string, work: (tx: Db) => Promise<T>): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`workday:${memberKey}`}))`;
    return work(tx);
  });
}
