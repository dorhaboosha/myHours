import { Box, Stack } from "@chakra-ui/react";
import type { ReactNode } from "react";

const RADIUS = 100;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * A ring that fills clockwise from the top with `value` (0 to 1, more is full), with its
 * text in the middle. The ring is decoration: the text says the same in words.
 */
export function ProgressRing({ value, children }: { value: number; children: ReactNode }) {
  const filled = Math.min(1, Math.max(0, value)) * CIRCUMFERENCE;
  return (
    <Box
      position="relative"
      boxSize="52"
      alignSelf="center"
      flexShrink="0"
      // Smaller on a short phone, so more of the day fits above the button.
      css={{ "@media (max-height: 700px)": { width: "11rem", height: "11rem" } }}
    >
      <svg width="100%" height="100%" viewBox="0 0 240 240" aria-hidden>
        <circle
          cx="120"
          cy="120"
          r={RADIUS}
          fill="none"
          stroke="var(--chakra-colors-gray-100)"
          strokeWidth="18"
        />
        {filled > 0 && (
          <circle
            cx="120"
            cy="120"
            r={RADIUS}
            fill="none"
            stroke="var(--chakra-colors-brand)"
            strokeWidth="18"
            strokeLinecap="round"
            strokeDasharray={`${filled} ${CIRCUMFERENCE}`}
            transform="rotate(-90 120 120)"
          />
        )}
      </svg>
      <Stack position="absolute" inset="0" align="center" justify="center" gap="0.5">
        {children}
      </Stack>
    </Box>
  );
}
