import { Container, Skeleton, Stack } from "@chakra-ui/react";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { requireUser } from "@/modules/auth/current-user";
import { isAppError } from "@/modules/errors";
import { getDaysScreen } from "@/modules/workday/edit-day";
import { DayCard } from "./day-card";
import { MonthCalendar } from "./month-calendar";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

// The days screen (spec 7 and 8, the bot's /record and /edit): a month on a calendar and
// the chosen date's card, with every change the date allows. The month and the date are
// in the address (?month=YYYY-MM&date=YYYY-MM-DD), so a link can open a date. The part
// that reads the data streams in behind its own Suspense boundary, as Cache Components
// needs.
export default function DaysPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Container as="main" maxW="md" py="4">
      <Suspense
        fallback={
          <Stack gap="4">
            <Skeleton h="11" />
            <Skeleton h="72" />
            <Skeleton h="48" />
          </Stack>
        }
      >
        <DaysContent searchParams={searchParams} />
      </Suspense>
    </Container>
  );
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

async function DaysContent({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const user = await requireUser();
  // The moment the page was read: an open period counts up from it in the browser.
  const now = new Date();
  const screen = await getDaysScreen(
    user.key,
    { month: first(params.month), date: first(params.date) },
    now,
  ).catch((error: unknown) => {
    // The layout sends a member without settings to the first-time setup, but it renders
    // at the same time as this page, which can get here first.
    if (isAppError(error, "USER_SETTINGS_NOT_FOUND")) redirect("/setup");
    throw error;
  });

  return (
    <Stack gap="4">
      <MonthCalendar
        month={screen.month}
        today={screen.today}
        selected={screen.day.date}
        marks={screen.marks}
        workdays={screen.workdays}
      />
      {/* A new card for each date, so a dialog left open does not carry over. */}
      <DayCard key={screen.day.date} day={screen.day} serverNow={now} />
    </Stack>
  );
}
