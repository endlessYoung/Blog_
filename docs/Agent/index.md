---
title: Agent 开发
description: AI Agent 开发相关内容，涵盖向量表示、文档切分与智能体工程实践。
hideArticleMeta: true
---

# Agent 开发

AI Agent 开发相关内容，涵盖向量表示、文档切分与智能体工程实践。

本分类共 5 篇文章。以下目录可直接打开正文；其他主题见[全部文章目录](/archives.html)。

- [Agent Context Engineering：KV Cache 前缀稳定、工具结果裁剪与上下文压缩实战](/Agent/AgentContextEngineering%E4%B8%8E%E4%B8%8A%E4%B8%8B%E6%96%87%E5%8E%8B%E7%BC%A9%E5%AE%9E%E6%88%98.html) — 剖析长程 AI Agent 的上下文腐烂与 KV Cache 缓存失效问题，详解前缀缓存三段式分层、append-only 历史设计、工具输出头尾保留与磁盘落盘卸载、Observation Masking 与结构化 Compaction 策略取舍，并给出 Python 预算控制实现。
- [Chunking](/Agent/Chunking.html)
- [Coding Agent 快速定位与修改实战：从仓库可导航性、检索原语到分层验证闭环](/Agent/CodingAgent%E5%BF%AB%E9%80%9F%E5%AE%9A%E4%BD%8D%E4%B8%8E%E4%BF%AE%E6%94%B9%E5%AE%9E%E6%88%98.html) — 剖析 Coding Agent 改 2 行代码却消耗上万 Token 的多轮复利税根因，兼顾项目维护者与 Agent Harness 工程双视角，系统拆解仓库入口地图与声明式收口、Repo Map/ripgrep/LSP/向量 RAG 的检索边界、局部锚点补丁与分层验证闭环，以及防止隧道视野的三档读取深度决策矩阵。
- [Embedding：AI 如何把世界变成一张数字地图](/Agent/Embedding.html) — 从猫、狗和汽车的向量表示出发，解释 Embedding 如何学习语义距离，以及向量维度、相似度与训练目标之间的关系。
- [RAG 混合检索、RRF 融合与 Cross-Encoder Rerank 重排实战](/Agent/RAG%E6%B7%B7%E5%90%88%E6%A3%80%E7%B4%A2%E4%B8%8ERerank%E9%87%8D%E6%8E%92%E5%AE%9E%E6%88%98.html) — 剖析单路向量检索在专有名词、版本号与精确标识符召回上的盲区，拆解 BM25 词法打分与 Dense Embedding 语义召回的互补机制、RRF 倒数排名融合公式与 k 参数边界、Cross-Encoder 交叉注意力重排延迟取舍，以及 Query 改写与 RAGAS 检索/忠实度评测方案。
