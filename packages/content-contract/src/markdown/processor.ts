import remarkDirective from "remark-directive";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkMdx from "remark-mdx";
import remarkParse from "remark-parse";
import remarkStringify from "remark-stringify";
import { unified } from "unified";

export const createMarkdownProcessor = () =>
  unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkMath)
    .use(remarkDirective)
    .use(remarkMdx)
    .use(remarkStringify, {
      bullet: "-",
      emphasis: "*",
      fences: true,
      listItemIndent: "one",
      resourceLink: true,
      rule: "-",
      ruleRepetition: 3,
      strong: "*",
    });
