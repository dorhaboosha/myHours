import { Container, Heading, Text } from "@chakra-ui/react";
import { getTranslations } from "next-intl/server";

// A placeholder until the "today" screen (step 6) takes its place.
export default async function HomePage() {
  const t = await getTranslations("home");
  return (
    <Container as="main" maxW="2xl" py="16">
      <Heading as="h1" size="3xl" color="brand" mb="4">
        {t("title")}
      </Heading>
      <Text fontSize="lg">{t("comingSoon")}</Text>
    </Container>
  );
}
