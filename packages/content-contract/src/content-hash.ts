import { articleSchema } from "./article-schema";
import type { ArticleDocument } from "./article-document";
import { normalizeProjectMarkdown } from "./markdown/normalize";

const bytesToHex = (bytes: Uint8Array): string =>
  [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");

export const hashArticleDocument = async (document: ArticleDocument): Promise<string> => {
  const article = articleSchema.parse(document.article);
  const body = normalizeProjectMarkdown(
    document.body,
    article.slug === undefined ? {} : { slug: article.slug },
  );
  const payload = JSON.stringify({
    aliases: article.aliases,
    body,
    cover: article.cover,
    description: article.description,
    language: article.language,
    publishedAt: article.publishedAt,
    slug: article.slug,
    status: article.status,
    tags: article.tags,
    title: article.title,
  });
  const digest = await globalThis.crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(payload),
  );
  return `sha256:${bytesToHex(new Uint8Array(digest))}`;
};
