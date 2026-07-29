import { articleSchema } from "@aidenblog/content-contract";
import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";

const blog = defineCollection({
  loader: glob({
    pattern: "**/*.{md,mdx}",
    base: "./src/content/blog",
  }),
  schema: articleSchema,
});

export const collections = { blog };
