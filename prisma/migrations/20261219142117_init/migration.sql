-- CreateEnum
CREATE TYPE "DailyRecordType" AS ENUM ('WORK', 'SICK', 'VACATION', 'HOLIDAY', 'HOLIDAY_EVE', 'UNPAID_ABSENCE', 'ELECTION');

-- CreateEnum
CREATE TYPE "AbsencePortion" AS ENUM ('FULL', 'HALF');

-- CreateEnum
CREATE TYPE "LeaveBalanceField" AS ENUM ('VACATION', 'SICK');

-- CreateTable
CREATE TABLE "member" (
    "key" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "member_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "work_settings" (
    "memberKey" TEXT NOT NULL,
    "dailyRequiredMinutes" INTEGER NOT NULL,
    "cholHamoedRequiredMinutes" INTEGER,
    "timeZone" TEXT NOT NULL,
    "workdays" INTEGER[],
    "vacationAccrualRate" DOUBLE PRECISION NOT NULL,
    "sickAccrualRate" DOUBLE PRECISION NOT NULL,
    "vacationBalance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "sickBalance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "accrualAnchorAt" TIMESTAMPTZ(3),
    "accrualAppliedThrough" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "work_settings_pkey" PRIMARY KEY ("memberKey")
);

-- CreateTable
CREATE TABLE "daily_record" (
    "id" TEXT NOT NULL,
    "memberKey" TEXT NOT NULL,
    "workDate" DATE NOT NULL,
    "recordType" "DailyRecordType" NOT NULL,
    "absencePortion" "AbsencePortion",
    "startTime" TIMESTAMPTZ(3),
    "expectedEndTime" TIMESTAMPTZ(3),
    "endTime" TIMESTAMPTZ(3),
    "workedMinutes" INTEGER,
    "creditedMinutes" INTEGER NOT NULL DEFAULT 0,
    "debitedLeaveField" "LeaveBalanceField",
    "debitedLeaveDays" DOUBLE PRECISION,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "daily_record_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_period" (
    "id" TEXT NOT NULL,
    "dailyRecordId" TEXT NOT NULL,
    "startTime" TIMESTAMPTZ(3) NOT NULL,
    "endTime" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "work_period_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "daily_record_memberKey_endTime_idx" ON "daily_record"("memberKey", "endTime");

-- CreateIndex
CREATE UNIQUE INDEX "daily_record_memberKey_workDate_key" ON "daily_record"("memberKey", "workDate");

-- CreateIndex
CREATE INDEX "work_period_dailyRecordId_startTime_idx" ON "work_period"("dailyRecordId", "startTime");

-- AddForeignKey
ALTER TABLE "work_settings" ADD CONSTRAINT "work_settings_memberKey_fkey" FOREIGN KEY ("memberKey") REFERENCES "member"("key") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "daily_record" ADD CONSTRAINT "daily_record_memberKey_fkey" FOREIGN KEY ("memberKey") REFERENCES "member"("key") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "work_period" ADD CONSTRAINT "work_period_dailyRecordId_fkey" FOREIGN KEY ("dailyRecordId") REFERENCES "daily_record"("id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- ---------------------------------------------------------------------------
-- Rules Prisma can't express in the schema (spec 14). Prisma doesn't diff CHECK
-- constraints, partial indexes or triggers, so later migrations leave them alone. The
-- server enforces all of these first, as the bot does; here they keep the data right
-- even if a bug or a direct query tries otherwise.
-- "IS NOT NULL" matters below: a comparison with NULL is NULL, which a CHECK lets pass.
-- ---------------------------------------------------------------------------

-- Member: a key that works in env var names (USER_EMAIL_<KEY>). Never deleted (spec 3).
ALTER TABLE "member" ADD CONSTRAINT "member_key_check" CHECK ("key" ~ '^[a-z]+$');

-- Settings (spec 5.1).
ALTER TABLE "work_settings" ADD CONSTRAINT "work_settings_daily_required_check"
  CHECK ("dailyRequiredMinutes" > 0);
-- Null means "same as a normal day"; the bot stores 0 from the user as null.
ALTER TABLE "work_settings" ADD CONSTRAINT "work_settings_chol_hamoed_required_check"
  CHECK ("cholHamoedRequiredMinutes" IS NULL OR "cholHamoedRequiredMinutes" > 0);
ALTER TABLE "work_settings" ADD CONSTRAINT "work_settings_time_zone_check"
  CHECK (btrim("timeZone") <> '');
-- At least one day, each 0 (Sunday) to 6 (Saturday), no nulls.
ALTER TABLE "work_settings" ADD CONSTRAINT "work_settings_workdays_check"
  CHECK (
    "workdays" IS NOT NULL
    AND cardinality("workdays") >= 1
    AND "workdays" <@ ARRAY[0, 1, 2, 3, 4, 5, 6]
    AND array_position("workdays", NULL) IS NULL
  );
ALTER TABLE "work_settings" ADD CONSTRAINT "work_settings_accrual_rates_check"
  CHECK ("vacationAccrualRate" >= 0 AND "sickAccrualRate" >= 0);
-- The accrual bookkeeping is written as a pair.
ALTER TABLE "work_settings" ADD CONSTRAINT "work_settings_accrual_pair_check"
  CHECK (("accrualAnchorAt" IS NULL) = ("accrualAppliedThrough" IS NULL));

-- Daily records (spec 4, 8.2).
-- A WORK day has no absence portion and no credit; an absence always has a portion.
ALTER TABLE "daily_record" ADD CONSTRAINT "daily_record_portion_check"
  CHECK (("recordType" = 'WORK') = ("absencePortion" IS NULL));
ALTER TABLE "daily_record" ADD CONSTRAINT "daily_record_work_credit_check"
  CHECK ("recordType" <> 'WORK' OR "creditedMinutes" = 0);
ALTER TABLE "daily_record" ADD CONSTRAINT "daily_record_minutes_check"
  CHECK ("creditedMinutes" >= 0 AND ("workedMinutes" IS NULL OR "workedMinutes" >= 0));
-- A debit is a field and an amount together, only on an absence, and never 0.
ALTER TABLE "daily_record" ADD CONSTRAINT "daily_record_debit_check"
  CHECK (
    ("debitedLeaveField" IS NULL AND "debitedLeaveDays" IS NULL)
    OR (
      "debitedLeaveField" IS NOT NULL
      AND "debitedLeaveDays" IS NOT NULL
      AND "debitedLeaveDays" > 0
      AND "recordType" <> 'WORK'
    )
  );
-- The day's last end needs a first start, and comes after it.
ALTER TABLE "daily_record" ADD CONSTRAINT "daily_record_times_check"
  CHECK ("endTime" IS NULL OR ("startTime" IS NOT NULL AND "endTime" >= "startTime"));

-- Work periods (spec 4): an end comes after its start, and a day has at most one open
-- period (also what stops a double tap on "start" from opening two).
ALTER TABLE "work_period" ADD CONSTRAINT "work_period_times_check"
  CHECK ("endTime" IS NULL OR "endTime" >= "startTime");
CREATE UNIQUE INDEX "work_period_one_open_per_day_idx" ON "work_period"("dailyRecordId")
  WHERE "endTime" IS NULL;

-- The member is never deleted: everything is theirs. Records and periods may be, as in
-- the bot (deleting a day's last period removes the day). Row triggers don't fire on
-- TRUNCATE, which the tests use to start clean.
CREATE FUNCTION "forbid_delete"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% rows can''t be deleted', TG_TABLE_NAME
    USING ERRCODE = 'check_violation';
END;
$$;

CREATE TRIGGER "member_no_delete" BEFORE DELETE ON "member"
  FOR EACH ROW EXECUTE FUNCTION "forbid_delete"();
