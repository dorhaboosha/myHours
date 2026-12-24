import { Box, Center, Spinner } from "@chakra-ui/react";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { ConnectionNotice } from "@/components/connection/connection-notice";
import { requireUser } from "@/modules/auth/current-user";
import { getSettings } from "@/modules/settings/settings";
import { AppHeader } from "./app-header";
import { AppNav } from "./app-nav";
import { DataRefresher } from "./data-refresher";
import { SessionRefresher } from "./session-refresher";

// Every page in the (app) group requires a signed-in user who has finished the
// first-time setup (spec 5.2): the header, the tabs at the bottom and the page between.
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <Center minH="100vh">
          <Spinner size="lg" />
        </Center>
      }
    >
      <SignedIn>{children}</SignedIn>
    </Suspense>
  );
}

// Reads the session (request-time data), so it renders behind the Suspense boundary.
// Children render only after the checks pass; without a session requireUser redirects.
async function SignedIn({ children }: { children: ReactNode }) {
  const user = await requireUser();
  if (!(await getSettings(user.key))) redirect("/setup");

  return (
    // The sides are kept clear of a notch by the root layout's body. In the app added to an
    // iPhone's home screen, iOS blurs the area just below the status bar: room above the
    // header keeps it out of the blur. Padding, not the header's margin, which would pass
    // through to the body and make even a short page scroll.
    <Box css={{ "@media (display-mode: standalone)": { paddingTop: "1rem" } }}>
      <SessionRefresher />
      <DataRefresher />
      <AppHeader />
      <ConnectionNotice />
      {/* Room at the bottom for the fixed tab bar and, on an iPhone, the home indicator. */}
      <Box pb="calc(5rem + env(safe-area-inset-bottom))">{children}</Box>
      <AppNav />
    </Box>
  );
}
