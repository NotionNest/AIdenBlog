const toCodePoints = (value: string): readonly number[] =>
  Array.from(value, (character) => character.codePointAt(0) as number);

export const compareUnicodeCodePoints = (left: string, right: string): number => {
  const leftPoints = toCodePoints(left);
  const rightPoints = toCodePoints(right);
  const sharedLength = Math.min(leftPoints.length, rightPoints.length);

  for (let index = 0; index < sharedLength; index += 1) {
    const difference = (leftPoints[index] as number) - (rightPoints[index] as number);
    if (difference !== 0) {
      return difference;
    }
  }

  return leftPoints.length - rightPoints.length;
};

export const normalizeText = (value: string): string => value.trim().normalize("NFC");

const normalizeStringSet = (values: readonly string[]): readonly string[] =>
  [...new Set(values.map(normalizeText))].sort(compareUnicodeCodePoints);

export const normalizeTags = (values: readonly string[]): readonly string[] =>
  normalizeStringSet(values);

export const normalizeAliases = (values: readonly string[]): readonly string[] =>
  normalizeStringSet(values);

export const unicodeCodePointLength = (value: string): number => Array.from(value).length;

const RFC3339_WITH_OFFSET =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|([+-])(\d{2}):(\d{2}))$/u;

export const normalizeRfc3339DateTime = (value: string): string | undefined => {
  const match = RFC3339_WITH_OFFSET.exec(value);
  if (!match) {
    return undefined;
  }

  const [
    ,
    yearText,
    monthText,
    dayText,
    hourText,
    minuteText,
    secondText,
    ,
    offsetHourText,
    offsetMinuteText,
  ] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);
  const offsetHour = Number(offsetHourText ?? 0);
  const offsetMinute = Number(offsetMinuteText ?? 0);
  const calendarYear = year < 100 ? year + 400 : year;
  const daysInMonth =
    month >= 1 && month <= 12 ? new Date(Date.UTC(calendarYear, month, 0)).getUTCDate() : 0;
  const timestamp = Date.parse(value);

  if (
    day < 1 ||
    day > daysInMonth ||
    hour > 23 ||
    minute > 59 ||
    second > 59 ||
    offsetHour > 23 ||
    offsetMinute > 59 ||
    Number.isNaN(timestamp)
  ) {
    return undefined;
  }

  return new Date(timestamp).toISOString();
};

const SAFE_IMAGE_EXTENSIONS = new Set(["avif", "gif", "jpeg", "jpg", "png", "webp"]);
const SAFE_PATH_SEGMENT = /^[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?$/;

export const isSafeArticleImagePath = (value: string, slug: string): boolean => {
  const prefix = `/images/posts/${slug}/`;
  if (
    !value.startsWith(prefix) ||
    value.includes("\\") ||
    value.includes("?") ||
    value.includes("#")
  ) {
    return false;
  }

  const relativePath = value.slice(prefix.length);
  const segments = relativePath.split("/");
  if (
    segments.length === 0 ||
    segments.some(
      (segment) =>
        segment.length === 0 ||
        segment === "." ||
        segment === ".." ||
        !SAFE_PATH_SEGMENT.test(segment),
    )
  ) {
    return false;
  }

  const filename = segments.at(-1) as string;
  const extension = filename.includes(".") ? filename.split(".").at(-1)?.toLowerCase() : undefined;
  return extension !== undefined && SAFE_IMAGE_EXTENSIONS.has(extension);
};
