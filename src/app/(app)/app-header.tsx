"use client";

import { Box, HStack, IconButton, Link, Text } from "@chakra-ui/react";
import { Settings } from "lucide-react";
import NextLink from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

// The bar at the top of every signed-in screen (spec 12): the logo and name, which lead
// to "today", and the gear for the settings, which are not a tab.
export function AppHeader() {
  const t = useTranslations();
  const onSettings = usePathname() === "/settings";

  return (
    <Box as="header" borderBottomWidth="1px" px="2" h="14">
      <HStack justify="space-between" h="full" gap="2" maxW="2xl" mx="auto">
        <Link
          asChild
          minH="11"
          px="2"
          gap="2"
          textDecoration="none"
          _hover={{ textDecoration: "none" }}
        >
          <NextLink href="/" aria-label={t("header.home")}>
            {/* eslint-disable-next-line @next/next/no-img-element -- a small SVG, nothing to optimize */}
            <img src="/icon.svg" alt="" width={28} height={28} />
            <Text as="span" fontWeight="bold" fontSize="xl" color="brand">
              {t("app.name")}
            </Text>
          </NextLink>
        </Link>
        <IconButton
          asChild
          variant="ghost"
          size="lg"
          color={onSettings ? "brand" : "fg"}
          bg={onSettings ? "brandTint" : undefined}
          aria-label={t("header.settings")}
        >
          <NextLink href="/settings" aria-current={onSettings ? "page" : undefined}>
            <Settings strokeWidth={onSettings ? 2.5 : 2} />
          </NextLink>
        </IconButton>
      </HStack>
    </Box>
  );
}
