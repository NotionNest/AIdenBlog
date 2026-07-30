import { parseArticleDocument, serializeArticleDocument } from "./article-document";
import { ContentContractError } from "./errors";
import { normalizeRfc3339DateTime } from "./metadata";

const normalizeOperationTime = (operationTime: string): string => {
  const timestamp = normalizeRfc3339DateTime(operationTime);
  if (!timestamp) {
    throw new ContentContractError(
      "INVALID_OPERATION_TIME",
      "发布操作时间必须是有效 RFC3339 时间",
      [
        {
          code: "INVALID_OPERATION_TIME",
          message: "发布操作时间无效",
          path: ["operationTime"],
        },
      ],
    );
  }
  return timestamp;
};

export const publishArticleDocument = (source: string, operationTime: string): string => {
  const document = parseArticleDocument(source);
  if (document.article.status === "published") {
    return serializeArticleDocument(document);
  }
  if (document.article.status !== "review") {
    throw new ContentContractError(
      "INVALID_PUBLISH_TRANSITION",
      `只允许 review → published，当前状态为 ${document.article.status}`,
      [
        {
          code: "INVALID_PUBLISH_TRANSITION",
          message: "文章必须先进入 review 状态",
          path: ["status"],
        },
      ],
    );
  }

  const timestamp = normalizeOperationTime(operationTime);
  return serializeArticleDocument({
    ...document,
    article: {
      ...document.article,
      publishedAt: document.article.publishedAt ?? timestamp,
      status: "published",
      ...(document.article.notionId ? { updatedAt: timestamp } : {}),
    },
  });
};
