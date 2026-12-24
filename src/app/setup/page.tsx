import { Container, Heading, Skeleton, Stack, Text } from "@chakra-ui/react";
import { redirect } from "next/navigation";
import { useTranslations } from "next-intl";
import { Suspense } from "react";
import { DataRefresher } from "@/app/(app)/data-refresher";
import { ConnectionNotice } from "@/components/connection/connection-notice";
import { requireUser } from "@/modules/auth/current-user";
import { getSettings } from "@/modules/settings/settings";
import { SetupForm } from "./setup-form";

// The first-time setup (spec 5.2, the bot's /setup). Outside the (app) group, whose
// layout sends users here until settings exist; with settings, it goes to "today".
export default function SetupPage() {
  const t = useTranslations("setup");
  return (
    <>
      {/* Saving needs a connection here too. */}
      <DataRefresher />
      <ConnectionNotice />
      <Container as="main" maxW="xl" py={{ base: "6", md: "12" }}>
        <Stack gap="4">
          <Heading as="h1" size="2xl">
            {t("title")}
          </Heading>
          <Text>{t("intro")}</Text>
          <Suspense fallback={<Skeleton h="96" />}>
            <SetupContent />
          </Suspense>
        </Stack>
      </Container>
    </>
  );
}

async function SetupContent() {
  const user = await requireUser();
  if (await getSettings(user.key)) redirect("/");
  return <SetupForm />;
}
