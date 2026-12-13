const UNIX_SECONDS_RE = /^\d{10,13}$/;
const MSK_DATE_RE = /^(\d{2})-(\d{2})-(\d{4})\s*(\d{2}):(\d{2})$/;
const MSK_OFFSET_HOURS = 3;

function toIsoFromUnixSeconds(rawDigits: string): string {
  const seconds = Number(rawDigits);
  const date = new Date(seconds * 1000);
  if (!Number.isFinite(date.getTime())) {
    throw new Error(`Invalid Unix timestamp: "${rawDigits}"`);
  }
  return date.toISOString();
}

export function parseMoscowDate(input: string | number): string {
  let inputNumber = input as number;
  if (typeof input === "string") {
    const splitInput = input.split(" ");
    if (splitInput.length === 2) {
      const parseNumber = Number.parseInt(splitInput[0], 10);
      if (typeof parseNumber === "number" && Number.isInteger(parseNumber))
        inputNumber = parseNumber;
    }
  }

  if (typeof inputNumber === "number") {
    if (!Number.isInteger(inputNumber) || inputNumber < 0) {
      throw new Error(`Cannot parse MSK date number: ${input}`);
    }
    const digits = String(inputNumber);
    if (UNIX_SECONDS_RE.test(digits)) {
      return toIsoFromUnixSeconds(digits);
    }
    throw new Error(`Cannot parse MSK date number: ${input}`);
  }

  const normalized = (input as string).replace(/\s+/g, " ").trim();

  if (UNIX_SECONDS_RE.test(normalized)) {
    return toIsoFromUnixSeconds(normalized);
  }

  const match = MSK_DATE_RE.exec(normalized);
  if (!match) {
    throw new Error(`Cannot parse MSK date string: "${input}"`);
  }

  const [, ddStr, mmStr, yyyyStr, hhStr, minStr] = match;
  const day = Number(ddStr);
  const month = Number(mmStr);
  const year = Number(yyyyStr);
  const hour = Number(hhStr);
  const minute = Number(minStr);

  // МСК фиксированно UTC+3 (без перехода на летнее время с 2014 года).
  // Проверяем календарную валидность (чтобы 31-02-2026 не прокрутилось в март).
  const check = new Date(Date.UTC(year, month - 1, day, hour, minute, 0, 0));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    check.getUTCHours() !== hour ||
    check.getUTCMinutes() !== minute
  ) {
    throw new Error(`Invalid calendar date in MSK: "${input}"`);
  }

  const utcMs = Date.UTC(
    year,
    month - 1,
    day,
    hour - MSK_OFFSET_HOURS,
    minute,
    0,
    0,
  );
  return new Date(utcMs).toISOString();
}
