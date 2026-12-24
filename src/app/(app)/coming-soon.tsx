import { Container, Heading, Text } from "@chakra-ui/react";
import { useTranslations } from "next-intl";

/** A tab whose screen comes in a later step: its title and what it will hold. */
export function ComingSoon({ section }: { section: "home" | "days" | "summary" }) {
  const t = useTranslations(section);
  return (
    <Container as="main" maxW="2xl" py="6">
      <Heading as="h1" size="2xl" mb="3">
        {t("title")}
      </Heading>
      <Text fontSize="lg">{t("comingSoon")}</Text>
    </Container>
  );
}
