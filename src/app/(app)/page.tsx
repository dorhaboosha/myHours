import { Container, Skeleton, Stack } from "@chakra-ui/react";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { requireUser } from "@/modules/auth/current-user";
import { isAppError } from "@/modules/errors";
import { getTodayView } from "@/modules/workday/workday";
import { TodayScreen } from "./today-screen";

// The "today" screen (spec 6), the main one: start and stop, and the bot's /status. The
// part that reads the data streams in behind its own Suspense boundary, as Cache
// Components needs.
export default function TodayPage() {
  return (
    <Container as="main" maxW="md" py="5">
      <Suspense
        fallback={
          <Stack gap="5">
            <Skeleton h="16" />
            <Skeleton h="56" w="56" alignSelf="center" borderRadius="full" />
            <Skeleton h="20" />
          </Stack>
        }
      >
        <TodayContent />
      </Suspense>
    </Container>
  );
}

async function TodayContent() {
  const user = await requireUser();
  // The moment the page was read: the browser starts its clock from it, so its first
  // render matches the server's.
  const now = new Date();
  const view = await getTodayView(user.key, now).catch((error: unknown) => {
    // The layout sends a member without settings to the first-time setup, but it renders
    // at the same time as this page, which can get here first.
    if (isAppError(error, "USER_SETTINGS_NOT_FOUND")) redirect("/setup");
    throw error;
  });
  return <TodayScreen view={view} serverNow={now} />;
}
