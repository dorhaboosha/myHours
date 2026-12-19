import { Container, Heading, Skeleton, Stack, Text } from "@chakra-ui/react";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { requireUser } from "@/modules/auth/current-user";
import { SignOutButton } from "./sign-out-button";

// A placeholder until the "today" screen (step 6) takes its place. Sign out moves to the
// settings in step 5. The heading renders at once; the part that reads the session
// streams in behind its own Suspense boundary, as Cache Components needs for instant
// navigation (as in OurFinance).
export default function HomePage() {
  const t = useTranslations("home");
  return (
    <Container as="main" maxW="2xl" py="16">
      <Stack gap="4" align="start">
        <Heading as="h1" size="3xl" color="brand">
          {t("title")}
        </Heading>
        <Suspense fallback={<Skeleton h="24" w="full" />}>
          <SignedInContent />
        </Suspense>
      </Stack>
    </Container>
  );
}

async function SignedInContent() {
  await requireUser();
  const t = await getTranslations("home");
  return (
    <Stack gap="4" align="start">
      <Text fontSize="lg">{t("comingSoon")}</Text>
      <SignOutButton label={t("signOut")} />
    </Stack>
  );
}
