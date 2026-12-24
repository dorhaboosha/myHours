"use client";

import { Box, Flex, Link, Text } from "@chakra-ui/react";
import { CalendarDays, ChartColumn, Clock, type LucideIcon } from "lucide-react";
import NextLink from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

const ITEMS: { href: string; key: "today" | "days" | "summary"; icon: LucideIcon }[] = [
  { href: "/", key: "today", icon: Clock },
  { href: "/days", key: "days", icon: CalendarDays },
  { href: "/summary", key: "summary", icon: ChartColumn },
];

function isCurrent(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * The three tabs (spec 12), in a bar at the bottom of the screen on every size: the app
 * is used on a phone. The current one has a tint behind its icon and bold text, since the
 * brand slate is close to the grey of the others.
 */
export function AppNav() {
  const t = useTranslations("nav");
  const pathname = usePathname();

  return (
    <Flex
      as="nav"
      aria-label={t("label")}
      position="fixed"
      insetX="0"
      bottom="0"
      zIndex="sticky"
      bg="bg"
      borderTopWidth="1px"
      justify="center"
      // Above the iPhone's home indicator, and clear of a notch held sideways.
      css={{
        paddingBottom: "env(safe-area-inset-bottom)",
        paddingLeft: "env(safe-area-inset-left)",
        paddingRight: "env(safe-area-inset-right)",
      }}
    >
      <Flex w="full" maxW="2xl">
        {ITEMS.map(({ href, key, icon: Icon }) => {
          const current = isCurrent(pathname, href);
          return (
            <Link
              key={href}
              asChild
              flex="1"
              minW="0"
              minH="16"
              display="flex"
              flexDirection="column"
              alignItems="center"
              justifyContent="center"
              gap="0.5"
              px="1"
              color={current ? "brand" : "fg.muted"}
              fontWeight={current ? "bold" : "normal"}
              textDecoration="none"
              _hover={{ textDecoration: "none" }}
            >
              <NextLink href={href} aria-current={current ? "page" : undefined}>
                <Box
                  as="span"
                  display="flex"
                  alignItems="center"
                  justifyContent="center"
                  w="14"
                  h="8"
                  borderRadius="full"
                  bg={current ? "brandTint" : "transparent"}
                >
                  <Icon size={22} aria-hidden strokeWidth={current ? 2.5 : 2} />
                </Box>
                <Text as="span" fontSize="sm">
                  {t(key)}
                </Text>
              </NextLink>
            </Link>
          );
        })}
      </Flex>
    </Flex>
  );
}
