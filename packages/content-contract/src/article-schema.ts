import { z } from "zod";

const slugSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const dateTimeSchema = z.preprocess(
  (value) => (value instanceof Date ? value.toISOString() : value),
  z.string().datetime({ offset: true }),
);
const uniqueStrings = (values: readonly string[]): boolean =>
  new Set(values).size === values.length;

export const articleSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    slug: slugSchema.optional(),
    description: z.string().trim().max(200).optional(),
    publishedAt: dateTimeSchema.optional(),
    createdAt: dateTimeSchema,
    updatedAt: dateTimeSchema,
    tags: z
      .array(z.string().trim().min(1))
      .max(20)
      .refine(uniqueStrings, "tags must not contain duplicates"),
    status: z.enum(["idea", "drafting", "review", "published", "archived"]),
    language: z.enum(["zh-CN", "en"]).optional(),
    cover: z.string().startsWith("/images/posts/").optional(),
    notionId: z.uuid().optional(),
    syncMode: z.enum(["notion", "git", "bidirectional"]),
    aliases: z.array(slugSchema).refine(uniqueStrings, "aliases must not contain duplicates"),
  })
  .strict()
  .superRefine((article, context) => {
    if (article.status !== "idea") {
      if (!article.slug) {
        context.addIssue({
          code: "custom",
          message: "slug is required after idea state",
          path: ["slug"],
        });
      }

      if (!article.language) {
        context.addIssue({
          code: "custom",
          message: "language is required after idea state",
          path: ["language"],
        });
      }
    }

    if (article.status === "review" || article.status === "published") {
      if (!article.description) {
        context.addIssue({
          code: "custom",
          message: "description is required for review and published articles",
          path: ["description"],
        });
      }
    }

    if (article.status === "published" && !article.publishedAt) {
      context.addIssue({
        code: "custom",
        message: "publishedAt is required for published articles",
        path: ["publishedAt"],
      });
    }

    if (article.slug && article.aliases.includes(article.slug)) {
      context.addIssue({
        code: "custom",
        message: "aliases must not include the current slug",
        path: ["aliases"],
      });
    }

    if (
      article.cover &&
      article.slug &&
      !article.cover.startsWith(`/images/posts/${article.slug}/`)
    ) {
      context.addIssue({
        code: "custom",
        message: "cover must be stored under the article slug",
        path: ["cover"],
      });
    }
  });

export type Article = z.infer<typeof articleSchema>;
