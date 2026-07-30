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
