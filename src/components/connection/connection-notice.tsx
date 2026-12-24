"use client";

import { Box, HStack, Text } from "@chakra-ui/react";
import { CloudOff, WifiOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { useConnectionState } from "./connection-state";

/** Under the header while the app can't reach the server (spec 12). */
export function ConnectionNotice() {
  const t = useTranslations("connection");
  const state = useConnectionState();
  if (state === "connected") return null;
  const Icon = state === "offline" ? WifiOff : CloudOff;
  return (
    <Box
      bg="bg.warning"
      borderBottomWidth="1px"
      borderColor="border.warning"
      px="4"
      py="2"
      data-testid="connection-notice"
    >
      {/* The text in the regular color, for contrast; the icon carries the warning color. */}
      <HStack role="status" gap="2" justify="center" maxW="6xl" mx="auto">
        <Box as="span" color="fg.warning" flexShrink={0}>
          <Icon aria-hidden size={18} />
        </Box>
        <Text>{t(state)}</Text>
      </HStack>
    </Box>
  );
}
