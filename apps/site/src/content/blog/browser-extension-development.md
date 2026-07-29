---
title: 浏览器插件开发
slug: browser-extension-development
description: ""
createdAt: 2025-12-02T02:13:05.610Z
updatedAt: 2025-12-02T02:15:02.205Z
tags: []
status: drafting
language: zh-CN
notionId: 2bd65749-83de-804b-b96e-dc44716d696d
syncMode: notion
aliases: []
---

# chrome.runtime.onMessage.addListener 方法

## 🌉 它是做什么的？

简单说：监听来自其他 extension context 发送的消息。

举个场景感受一下：

- content script 想告诉 background：“嘿，这个页面里我抓到了一个词条。”
- popup 想询问 background：“现在用户登录状态是什么？”
- sidepanel 想让 content script 执行高亮某段 DOM。

没有消息机制，上下文之间根本无法互相通信。

## 🧩 基本用法

```javascript
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  console.log("收到消息:", message);
  sendResponse({ ok: true });
});
```

它有三个参数。

### message

发送方发来的内容，类型为任意 JSON-serializable 对象。

### sender

发送消息的上下文信息，例如来自哪一个标签页、哪个 frame。

```javascript
sender.tab.id; // tab id
sender.url; // 来源 URL
sender.id; // extension id
```

### sendResponse

一个回调函数，用于给发送方回复消息。

## 🔄 如何发送消息？

### popup / background / sidepanel → content script

```javascript
chrome.tabs.sendMessage(tabId, { action: "HIGHLIGHT", payload: {} });
```

### content script → background（最常见）

```javascript
chrome.runtime.sendMessage({ action: "WORD_CAPTURED", text });
```

---

## 🧠 异步返回要注意一个小坑

如果监听器需要异步处理，必须 `return true`，否则通道会在同步执行结束后自动关闭，发送方收不到响应。

错误示例：

```javascript
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  setTimeout(() => sendResponse({ ok: true }), 1000);
});
```

发送方永远收不到。

正确写法：

```javascript
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  setTimeout(() => sendResponse({ ok: true }), 1000);
  return true; // 告诉 Chrome：我会异步回复
});
```
