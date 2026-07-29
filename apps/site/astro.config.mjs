import mdx from "@astrojs/mdx";
import { unified } from "@astrojs/markdown-remark";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";

import { resolveSiteConfig } from "./src/config/site.ts";

const primarySiteUrl = process.env.PRIMARY_SITE_URL;

if (!primarySiteUrl) {
  throw new Error("PRIMARY_SITE_URL is required");
}

const siteConfig = resolveSiteConfig({ primarySiteUrl });
const markdownProcessor = unified({
  remarkPlugins: [remarkGfm, remarkMath],
  rehypePlugins: [rehypeKatex],
});

export default defineConfig({
  output: "static",
  site: siteConfig.canonicalUrl,
  trailingSlash: "always",
  build: {
    format: "directory",
  },
  outDir: "../../dist",
  integrations: [mdx(), sitemap()],
  markdown: {
    processor: markdownProcessor,
    shikiConfig: {
      theme: "github-dark",
    },
  },
  vite: {
    plugins: [tailwindcss()],
  },
});
