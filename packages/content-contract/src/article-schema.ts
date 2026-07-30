import { z } from "zod";

import { ARTICLE_STATUSES, SUPPORTED_LANGUAGES, SYNC_MODES } from "./constants";
import {
  compareUnicodeCodePoints,
  isSafeArticleImagePath,
  normalizeAliases,
  normalizeRfc3339DateTime,
  normalizeTags,
  normalizeText,
  unicodeCodePointLength,
} from "./metadata";

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const normalizedString = (maximumCodePoints: number) =>
  z
    .string()
    .transform(normalizeText)
    .pipe(
      z.string().refine((value) => unicodeCodePointLength(value) <= maximumCodePoints, {
        message: `最多允许 ${maximumCodePoints} 个 Unicode 字符`,
      }),
    );

const requiredNormalizedString = (maximumCodePoints: number) =>
  normalizedString(maximumCodePoints).pipe(z.string().min(1, "不得为空"));

const dateTimeSchema = z.preprocess(
  (value) => (value instanceof Date ? value.toISOString() : value),
  z
    .string()
    .refine((value) => normalizeRfc3339DateTime(value) !== undefined, {
      message: "必须是有效且带时区的 RFC3339 时间",
    })
    .transform((value) => normalizeRfc3339DateTime(value) as string),
);

const slugSchema = z.string().regex(SLUG_PATTERN, "必须是小写 ASCII kebab-case");

const tagsSchema = z
  .array(requiredNormalizedString(80))
  .max(20, "最多允许 20 个标签")
  .superRefine((values, context) => {
    if (normalizeTags(values).length !== values.length) {
      context.addIssue({
        code: "custom",
        message: "标签在 trim 和 NFC 规范化后不得重复",
      });
    }
  })
  .transform((values) => [...values].sort(compareUnicodeCodePoints));

const aliasesSchema = z
  .array(slugSchema)
  .superRefine((values, context) => {
    if (normalizeAliases(values).length !== values.length) {
      context.addIssue({
        code: "custom",
        message: "Aliases 不得重复",
      });
    }
  })
  .transform((values) => [...values].sort(compareUnicodeCodePoints));

export const articleSchema = z
  .object({
    title: requiredNormalizedString(120),
    slug: slugSchema.optional(),
    description: normalizedString(200).optional(),
    publishedAt: dateTimeSchema.optional(),
    createdAt: dateTimeSchema.optional(),
    updatedAt: dateTimeSchema.optional(),
    tags: tagsSchema,
    status: z.enum(ARTICLE_STATUSES),
    language: z.enum(SUPPORTED_LANGUAGES).optional(),
    cover: z.string().optional(),
    notionId: z
      .uuid()
      .transform((value) => value.toLowerCase())
      .optional(),
    syncMode: z.enum(SYNC_MODES),
    aliases: aliasesSchema,
  })
  .strict()
  .superRefine((article, context) => {
    if (article.notionId) {
      for (const field of ["createdAt", "updatedAt"] as const) {
        if (!article[field]) {
          context.addIssue({
            code: "custom",
            message: "已有 Notion ID 的文章必须包含同步回填的系统时间",
            path: [field],
          });
        }
      }
    } else {
      for (const field of ["createdAt", "updatedAt"] as const) {
        if (article[field]) {
          context.addIssue({
            code: "custom",
            message: "Notion 页面创建前不得手工提供系统身份时间",
            path: [field],
          });
        }
      }
    }

    if (article.status !== "idea") {
      if (!article.slug) {
        context.addIssue({
          code: "custom",
          message: "idea 之后的状态必须提供 slug",
          path: ["slug"],
        });
      }

      if (!article.language) {
        context.addIssue({
          code: "custom",
          message: "idea 之后的状态必须提供 language",
          path: ["language"],
        });
      }
    }

    if ((article.status === "review" || article.status === "published") && !article.description) {
      context.addIssue({
        code: "custom",
        message: "review 和 published 状态必须提供非空 description",
        path: ["description"],
      });
    }

    if (article.status === "published" && !article.publishedAt) {
      context.addIssue({
        code: "custom",
        message: "published 状态必须提供 publishedAt",
        path: ["publishedAt"],
      });
    }

    if (article.slug && article.aliases.includes(article.slug)) {
      context.addIssue({
        code: "custom",
        message: "Aliases 不得包含当前 slug",
        path: ["aliases"],
      });
    }

    if (article.cover) {
      if (!article.slug || !isSafeArticleImagePath(article.cover, article.slug)) {
        context.addIssue({
          code: "custom",
          message: "cover 必须是当前 slug 目录中的安全本地图片路径",
          path: ["cover"],
        });
      }
    }
  });

export type Article = z.infer<typeof articleSchema>;
