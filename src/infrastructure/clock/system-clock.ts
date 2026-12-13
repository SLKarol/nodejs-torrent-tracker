import type { Clock, MoscowDateContext } from "../../domain/index.js";

const MSK_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const mskDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Moscow",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function getMoscowDateParts(now: Date): {
  year: number;
  month: number;
  day: number;
} {
  const parts = mskDateFormatter.formatToParts(now);
  const pick = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((p) => p.type === type)?.value ?? "0");

  return {
    year: pick("year"),
    month: pick("month"),
    day: pick("day"),
  };
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }

  todayMoscow(): string {
    const { year, month, day } = getMoscowDateParts(this.now());
    return `${year}-${pad2(month)}-${pad2(day)}`;
  }

  dateContextMoscow(days: number): MoscowDateContext {
    const current = this.now();
    const { year, month, day } = getMoscowDateParts(current);
    const startOfTodayUtcMs =
      Date.UTC(year, month - 1, day, 0, 0, 0, 0) - MSK_OFFSET_MS;
    const safeDays = Math.max(0, Math.floor(days));

    return {
      since: new Date(startOfTodayUtcMs - safeDays * DAY_MS).toISOString(),
      until: current.toISOString(),
    };
  }
}
