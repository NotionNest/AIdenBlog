---
title: 时间和空间复杂度
slug: time-and-space-complexity
description: 一份用于快速判断常见算法时间复杂度与空间复杂度的 JavaScript 速查表。
createdAt: 2026-06-15T06:29:22.086Z
updatedAt: 2026-06-15T06:32:05.407Z
tags:
  - 数据结构与算法
status: review
language: zh-CN
notionId: 38065749-83de-8043-a9c7-c5592404b0f1
syncMode: notion
aliases: []
---

# 📋 时间复杂度终极速查表

## ⏱️ 时间——从快到慢

| 复杂度     | 名称     | 记忆口诀 |
| ---------- | -------- | -------- |
| O(1)       | 常数     | 秒杀     |
| O(log n)   | 对数     | 砍半     |
| O(√n)      | 平方根   | 平方根   |
| O(n)       | 线性     | 线性     |
| O(n log n) | 线性对数 | 高效排序 |
| O(n²)      | 平方     | 嵌套     |
| O(2ⁿ)      | 指数     | 指数     |
| O(n!)      | 阶乘     | 全排列   |

---

## O(1) — 常数

**信号：** 不依赖输入大小。

```javascript
arr[0];
map.get(key);
set.has(x);
x + y;
Math.max(a, b);
arr.length;
```

---

## O(log n) — 对数

**信号：** 每次「砍掉一部分」，规模变为一半、1/3 或 1/10。

```javascript
// 循环每次 ÷2 或 ×2
while (n > 1) {
  n = n / 2;
}

for (let i = 1; i < n; i *= 2) {}

// 递归：if-else 二选一
if (target < mid) return bs(left);
else return bs(right);

// 自带：平衡 BST 查找、堆 push/pop
```

---

## O(√n) — 平方根（少见）

**信号：** `i² < n` 或因数对。

```javascript
for (let i = 0; i * i < n; i++) {}
// i² < n → i < √n
// 检测质数、求因数
```

---

## O(n) — 线性

**信号：** 每个元素处理一次。

```javascript
for (let i = 0; i < arr.length; i++) {}
arr.map();
arr.filter();
arr.reduce();
arr.indexOf();
arr.includes();
```

---

## O(n log n) — 线性对数

**信号：** 每层 log n，每层处理全部 n 个元素。

```javascript
arr.sort();

// 递归：两边都走 + 不重叠 + 每层有 O(n) 操作
mergeSort(left);
mergeSort(right);
merge();
```

---

## O(n²) — 平方

**信号：** 嵌套循环，内层 `j++` 或 `j < n`。

```javascript
for (i) {
  for (j) {}
}

for (i) {
  for (j = 0; j < i; j++) {}
}

// 递归中 slice/复制数组
return arr[0] + sum(arr.slice(1));
```

---

## O(n·m) — 双变量乘积

**信号：** 两个不同来源的嵌套循环。

```javascript
for (const a of arr1) {
  // n
  for (const b of arr2) {
    // m → O(n·m)
  }
}
```

这不是 n²，因为 n 和 m 各自独立。

---

## O(2ⁿ) — 指数

**信号：** 每个元素选或不选，递归分叉并且重叠。

```javascript
// 原生斐波那契
fib(n - 1) + fib(n - 2); // O(2ⁿ)

// 子集、组合：每个元素分两路——选它或不选
// 返回 2ⁿ 个结果，时间至少是 O(2ⁿ)
```

---

## O(n!) — 阶乘

**信号：** 全排列、所有可能的顺序。

```javascript
permutations(arr, start);

for (let i = start; i < arr.length; i++) {
  // ...
}

// n=3 → 6，n=4 → 24，n=10 → 3628800
```

---

## 🧠 递归——复杂度速判

| 代码形状                             | 时间       | 空间     | 关键判断     |
| ------------------------------------ | ---------- | -------- | ------------ |
| `fn(n-1)` 单路                       | O(n)       | O(n)     | 深度 = n     |
| `if-else` 选一路                     | O(log n)   | O(log n) | 每层砍半     |
| `fn(left)+fn(right)` 不重叠          | O(n)       | O(h)     | 树遍历       |
| `fn(left)+fn(right)`，每层 O(n) 合并 | O(n log n) | O(n)     | 归并排序     |
| `fn(n-1)+fn(n-2)` 重叠               | O(2ⁿ)      | O(n)     | 原生斐波那契 |
| 重叠 + memo                          | O(n)       | O(n)     | DP 优化      |
| 排列（每层 for i→n）                 | O(n·n!)    | O(n)     | 回溯         |

---

## 💾 空间——三步法

| 空间     | 信号               | 例子                             |
| -------- | ------------------ | -------------------------------- |
| O(1)     | 原地，只有几个变量 | `let left, right; let total = 0` |
| O(log n) | 递归砍半的栈       | 二分查找递归版                   |
| O(n)     | 每个元素存一次     | `new Map()`、递归深度 n          |
| O(n+m)   | 两个独立集合       | 合并、交集                       |
| O(k)     | 部分存储           | `arr.slice(0, k)`                |
| O(n²)    | 存储所有对         | 嵌套 push `[a,b]`                |
| O(n·2ⁿ)  | 存储所有子集       | `allSubsets()`                   |

---

## ⚠️ JavaScript 内置方法代价

| 方法              | 时间       | 空间           | 备注                 |
| ----------------- | ---------- | -------------- | -------------------- |
| `arr.sort()`      | O(n log n) | O(1)～O(log n) | 原地，但时间不是免费 |
| `arr.slice(a,b)`  | O(k)       | O(k)           | k=b-a，返回新数组    |
| `arr.splice()`    | O(n)       | O(1)           | 原地删除             |
| `arr.indexOf()`   | O(n)       | O(1)           | 线性扫描             |
| `arr.includes()`  | O(n)       | O(1)           | 同 indexOf           |
| `arr.findIndex()` | O(n)       | O(1)           | 线性扫描             |
| `map.get/has/set` | O(1)       | —              | 核心武器             |
| `set.has/add`     | O(1)       | —              | 核心武器             |
| `new Set(arr)`    | O(n)       | O(n)           | 构造即遍历           |
| `[...spread]`     | O(n)       | O(n)           | 浅拷贝               |

---

## 🔍 10 秒分析流程

> 🔍 拿到代码，回答三个问题。

1. **有几层循环或递归？**
   - 并列是加法，嵌套是乘法，递归看树节点数。
2. **数据有几个独立维度？**
   - 一个 `arr` 是 n，两个独立数据源是 n+m 或 n×m。
3. **新建了什么数据结构？**
   - 没有是 O(1)，Map/Array 全存是 O(n)，所有对或所有子集可能达到平方或指数级。

---

## 📊 复杂度与最大可处理 n

| 复杂度     | 大致可处理的最大 n |
| ---------- | ------------------ |
| O(log n)   | 天文数字           |
| O(n)       | 1,000,000          |
| O(n log n) | 1,000,000          |
| O(n²)      | 5,000              |
| O(2ⁿ)      | 25                 |
| O(n!)      | 12                 |
