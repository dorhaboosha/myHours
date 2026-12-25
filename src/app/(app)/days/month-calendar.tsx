"use client";

import { Box, Flex, Grid, Heading, HStack, IconButton, Link, Stack, Text } from "@chakra-ui/react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import NextLink from "next/link";
import { useTranslations } from "next-intl";
import type { Weekday } from "@/config/app.config";
import { formatDayMonth, formatMonthYear } from "@/lib/format";
import { monthGrid, shiftMonth } from "@/modules/workday/days";
import type { MonthMark } from "@/modules/workday/edit-day";

const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const;

/** A dot for a work day, a ring for an absence (spec 7). */
function Mark({ kind, onBrand }: { kind: MonthMark["kind"] | undefined; onBrand: boolean }) {
  const color = onBrand ? "white" : "brand";
  return (
    <Box
      as="span"
      w="1.5"
      h="1.5"
      borderRadius="full"
      boxSizing="border-box"
      {...(kind === "work" && { bg: color })}
      {...(kind === "absence" && { borderWidth: "1.5px", borderColor: color })}
      aria-hidden
    />
  );
}

/**
 * The month: every date is a link that opens its card below, keeping the page where it
 * is. Weeks start on Sunday, as in Israel; days off are grey.
 */
export function MonthCalendar({
  month,
  today,
  selected,
  marks,
  workdays,
}: {
  month: string;
  today: string;
  selected: string;
  marks: MonthMark[];
  workdays: Weekday[];
}) {
  const t = useTranslations();
  const { leadingBlanks, days } = monthGrid(month);
  const kinds = new Map(marks.map((mark) => [mark.date, mark.kind]));

  return (
    <Stack gap="1.5">
      <Flex align="center" justify="space-between">
        {/* In right-to-left order the previous month is on the right, its arrow pointing there. */}
        <IconButton asChild variant="ghost" size="lg" color="fg.muted">
          <NextLink
            href={`/days?month=${shiftMonth(month, -1)}`}
            scroll={false}
            aria-label={t("days.previousMonth")}
          >
            <ChevronRight aria-hidden />
          </NextLink>
        </IconButton>
        <Heading as="h1" size="xl" fontWeight="extrabold">
          {formatMonthYear(month)}
        </Heading>
        <IconButton asChild variant="ghost" size="lg" color="fg.muted">
          <NextLink
            href={`/days?month=${shiftMonth(month, 1)}`}
            scroll={false}
            aria-label={t("days.nextMonth")}
          >
            <ChevronLeft aria-hidden />
          </NextLink>
        </IconButton>
      </Flex>

      <Grid templateColumns="repeat(7, minmax(0, 1fr))" aria-hidden>
        {WEEKDAYS.map((day) => (
          <Text key={day} textAlign="center" fontSize="sm" color="fg.muted">
            {t(`weekdays.short.${day}`)}
          </Text>
        ))}
      </Grid>

      <Grid as="ul" templateColumns="repeat(7, minmax(0, 1fr))" gap="0.5" listStyleType="none">
        {Array.from({ length: leadingBlanks }, (_, index) => (
          <Box as="li" key={`blank-${index}`} aria-hidden />
        ))}
        {days.map(({ date, day, weekday }) => {
          const kind = kinds.get(date);
          const isSelected = date === selected;
          const isToday = date === today;
          const dayOff = !workdays.includes(weekday as Weekday);
          const label = t(`days.dayLink.${kind ?? "none"}`, { date: formatDayMonth(date) });
          return (
            <Box as="li" key={date}>
              <Link
                asChild
                h="11"
                w="full"
                borderRadius="xl"
                display="flex"
                flexDirection="column"
                alignItems="center"
                justifyContent="center"
                gap="0.5"
                fontSize="md"
                textDecoration="none"
                fontWeight={isSelected || isToday ? "bold" : "normal"}
                // gray.500 on white is 4.8:1, readable; the design's lighter grey is not.
                color={isSelected ? "white" : dayOff ? "gray.500" : "fg"}
                bg={isSelected ? "brand" : "transparent"}
                borderWidth={isToday && !isSelected ? "2px" : "0"}
                borderColor="brand"
                _hover={{ bg: isSelected ? "brandHover" : "brandTint", textDecoration: "none" }}
              >
                <NextLink
                  href={`/days?month=${month}&date=${date}`}
                  scroll={false}
                  aria-label={isToday ? t("days.dayLink.today", { label }) : label}
                  aria-current={isSelected ? "page" : undefined}
                >
                  {day}
                  <Mark kind={kind} onBrand={isSelected} />
                </NextLink>
              </Link>
            </Box>
          );
        })}
      </Grid>

      <HStack
        gap="4"
        justify="center"
        fontSize="sm"
        color="fg.muted"
        role="group"
        aria-label={t("days.legend.label")}
      >
        <HStack gap="1.5">
          <Mark kind="work" onBrand={false} />
          <Text as="span">{t("days.legend.work")}</Text>
        </HStack>
        <HStack gap="1.5">
          <Mark kind="absence" onBrand={false} />
          <Text as="span">{t("days.legend.absence")}</Text>
        </HStack>
      </HStack>
    </Stack>
  );
}
