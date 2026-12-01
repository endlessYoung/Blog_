<p align="center"><sub>VOL.2026 · 技术参考手册</sub></p>

<h1 align="center">ENDLESSYOUNG / MANUAL</h1>

<p align="center">
  Android、Kotlin、Java 与 AI 的原理笔记。<br>
  写给想弄懂「为什么」的工程师。
</p>

<p align="center">
  <a href="https://endlessyoung.top/"><b>进入博客</b></a> ·
  <a href="https://endlessyoung.top/archives.html">全部文章</a> ·
  <a href="https://endlessyoung.top/tags/">标签</a> ·
  <a href="https://endlessyoung.top/feed.xml">RSS</a>
</p>

<p align="center">
  <a href="https://endlessyoung.top/"><img alt="站点状态" src="https://img.shields.io/website?url=https%3A%2F%2Fendlessyoung.top&label=endlessyoung.top&up_message=online&style=flat-square&labelColor=111214&color=ff4f00"></a>
  <a href="https://github.com/endlessYoung/Blog_/actions/workflows/deploy.yml"><img alt="部署状态" src="https://img.shields.io/github/actions/workflow/status/endlessYoung/Blog_/deploy.yml?branch=master&label=deploy&style=flat-square&labelColor=111214"></a>
  <a href="https://github.com/endlessYoung/Blog_/commits/master"><img alt="最近更新" src="https://img.shields.io/github/last-commit/endlessYoung/Blog_/master?label=updated&style=flat-square&labelColor=111214&color=ff4f00"></a>
  <img alt="VitePress 2" src="https://img.shields.io/badge/VitePress-2.0_alpha-ff4f00?style=flat-square&labelColor=111214&logo=vitepress&logoColor=white">
  <img alt="Vue 3.5" src="https://img.shields.io/badge/Vue-3.5-ff4f00?style=flat-square&labelColor=111214&logo=vuedotjs&logoColor=white">
  <img alt="pnpm 9" src="https://img.shields.io/badge/pnpm-9-ff4f00?style=flat-square&labelColor=111214&logo=pnpm&logoColor=white">
</p>

<p align="center">
  <a href="https://endlessyoung.top/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset=".github/readme/home-dark.png">
      <source media="(prefers-color-scheme: light)" srcset=".github/readme/home-light.png">
      <img src=".github/readme/home-dark.png" alt="Endlessyoung 技术笔记首页" width="100%">
    </picture>
  </a>
</p>

<p align="center"><em>这世界太大，勇敢的少年奔赴天涯。</em></p>

<p align="center">
  <sub>246 篇文章 · 4 个部分 · 28 个章节 · 8 张交互图解 · 2023 年 10 月起持续更新<br>数字取自 2026-12-02 的线上目录</sub>
</p>

## 目录

- [关于这份手册](#关于这份手册)
- [界面](#界面)
- [内容地图](#内容地图)
- [阅读体验](#阅读体验)
- [技术栈](#技术栈)
- [本地运行](#本地运行)
- [构建与检查](#构建与检查)
- [写一篇新文章](#写一篇新文章)
- [部署](#部署)
- [评论服务](#评论服务)
- [联系与订阅](#联系与订阅)

## 关于这份手册

这里是我的学习笔记，主要写 Android、Kotlin、Java 和 AI。读源码时没想通的地方、写代码时碰到的问题，会慢慢整理到这里：一条消息怎样被处理，一个对象何时被回收，一次重复请求为什么会发生。

文章里有原理梳理、代码示例，也有能动手操作的图解。可以顺着一个主题往下读，也可以带着问题进来，找到需要的那一篇。

站点按一本参考手册来设计：文章编入「部分 → 章节 → 篇」三级目录，每篇都有 `01.01.26` 这样的固定编号；页面只用黑、白和一种强调色，版心对齐同一套 12 栏网格。

## 界面

<table>
  <tr>
    <td width="50%"><img src=".github/readme/catalog.png" alt="首页目录：展开一个部分，右侧预览文章摘要"></td>
    <td width="50%"><img src=".github/readme/search.png" alt="搜索面板：按分类筛选结果，右侧预览命中的小节"></td>
  </tr>
  <tr>
    <td align="center"><sub><b>目录</b> · 展开一个部分，悬停文章即可在右侧预览摘要</sub></td>
    <td align="center"><sub><b>搜索</b> · 命中标题和小节，按分类筛选，全程键盘可用</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src=".github/readme/article.png" alt="文章页：左侧大纲，中间正文与代码块，右侧同章文章"></td>
    <td width="50%"><img src=".github/readme/figure.png" alt="交互图解：单步观察一条消息从队列到 Looper 的过程"></td>
  </tr>
  <tr>
    <td align="center"><sub><b>文章</b> · 左侧大纲与剩余阅读时间，右侧同章文章</sub></td>
    <td align="center"><sub><b>交互图解</b> · 单步、回退或自动播放，状态变化与正文并排</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src=".github/readme/article-light.png" alt="浅色模式下的文章页"></td>
    <td width="50%" align="center">
      <img src=".github/readme/mobile-home.png" alt="手机上的首页" width="46%">
      &nbsp;
      <img src=".github/readme/mobile.png" alt="手机上的文章页" width="46%">
    </td>
  </tr>
  <tr>
    <td align="center"><sub><b>浅色模式</b> · 同一套版式，随时切换</sub></td>
    <td align="center"><sub><b>手机</b> · 章节与大纲收进正文上方的工具栏</sub></td>
  </tr>
</table>

## 内容地图

| 部分               | 分类                       | 篇数 | 入口                                                                                                                                     |
| :----------------- | :------------------------- | ---: | :--------------------------------------------------------------------------------------------------------------------------------------- |
| **01 移动开发**    | Android · Kotlin · Flutter |  186 | [Android](https://endlessyoung.top/Android/) · [Kotlin](https://endlessyoung.top/Kotlin/) · [Flutter](https://endlessyoung.top/Flutter/) |
| **02 编程语言**    | Java · Python · C++        |   26 | [Java](https://endlessyoung.top/Java/) · [Python](https://endlessyoung.top/Python/) · [C++](https://endlessyoung.top/C++/)               |
| **03 AI 与智能体** | 机器学习 · Agent           |   28 | [AI](https://endlessyoung.top/Ai/) · [Agent](https://endlessyoung.top/Agent/)                                                            |
| **04 数据与系统**  | 数据结构与算法 · SQL       |    6 | [数据结构与算法](https://endlessyoung.top/数据结构和算法/) · [SQL](https://endlessyoung.top/SQL/)                                        |

### Android：从组件用法到系统内部

围绕 Activity、Service、进程通信、消息机制和界面绘制，追踪应用与系统之间的调用过程。也记录 Jetpack Compose、列表与图片缓存，以及实际开发中的请求合并、后台任务等问题。

- [Handler](https://endlessyoung.top/Android/Handler.html)：消息如何入队，Looper 又如何取出并分发它。
- [RecyclerView 四级缓存](https://endlessyoung.top/Android/RecyclerView四级缓存.html)：一个 ViewHolder 离开屏幕后，会去哪里，又怎样被复用。
- [Glide 四级缓存](https://endlessyoung.top/Android/Glide四级缓存.html)：一次图片加载如何依次查找活动资源、内存与磁盘缓存。
- [从重复请求到 SingleFlight](https://endlessyoung.top/Android/从重复请求到SingleFlight.html)：相同请求如何合并，数据库订阅与网络请求分别负责什么。
- [WindowInsets 与 Edge-to-Edge 适配实战](https://endlessyoung.top/Android/WindowInsets与Edge-to-Edge适配实战.html)：系统栏和软键盘占用的尺寸如何沿视图树分发，又由谁消费。

### Kotlin 与 Java：并发、运行时与语言细节

Kotlin 部分记录协程、Flow、Channel、泛型与常用语法；Java 部分关注线程池、并发同步、类加载与 JVM 内存管理。读这些内容时，我更关心执行过程：任务在哪里运行，状态由谁维护，对象为什么还没有被回收。

- [协程上下文](https://endlessyoung.top/Kotlin/协程上下文.html)：CoroutineContext 里有哪些元素，它们各自影响什么。
- [Flow](https://endlessyoung.top/Kotlin/Flow.html)：用协程组织异步数据流。
- [CAS](https://endlessyoung.top/Java/CAS.html)：两个线程竞争同一个变量时，比较与交换如何决定结果。
- [GC 算法](https://endlessyoung.top/Java/GC算法.html)：在同一段内存上观察标记清除、复制和整理的区别。

### AI 与智能体：从学习算法到语义表示

从监督学习、回归、聚类和神经网络等基础概念开始，记录算法要解决的问题与背后的思路。向量表示和文档切分则把视角带到具体的数据处理过程：文字怎样变成向量，一篇长文又该如何拆分。

- [监督学习入门](https://endlessyoung.top/Ai/监督学习入门.html)：从回归与分类认识监督学习。
- [Embedding](https://endlessyoung.top/Agent/Embedding.html)：为什么词语和句子可以用向量表示，语义关系如何体现为距离。
- [Chunking](https://endlessyoung.top/Agent/Chunking.html)：长文档如何切成适合检索的片段。

### 算法与基础：把每一步想清楚

整理数组、排序、二分查找等常见问题，关注边界、指针移动和每一步操作的代价。也收录 SQL、Python 与 C++ 的学习笔记，方便遇到问题时回来查阅。

- [二分查找](https://endlessyoung.top/数据结构和算法/二分查找.html)：观察搜索区间如何收缩，理解边界的变化。
- [常见的排序方法](https://endlessyoung.top/数据结构和算法/常见的排序方法.html)：用同一段数组比较冒泡、选择、插入、快排和堆排序。

## 阅读体验

**有些过程，可以边读边操作。** 消息在队列中流转、线程争用变量、对象在内存中移动，只看一段文字不容易记住。下面这些文章把过程做成了交互图解，可以单步、回退或自动播放，执行中的状态变化直接出现在正文旁边：

[Handler](https://endlessyoung.top/Android/Handler.html) · [RecyclerView 四级缓存](https://endlessyoung.top/Android/RecyclerView四级缓存.html) · [Glide 四级缓存](https://endlessyoung.top/Android/Glide四级缓存.html) · [CAS](https://endlessyoung.top/Java/CAS.html) · [GC 算法](https://endlessyoung.top/Java/GC算法.html) · [伊甸园区算法](https://endlessyoung.top/Java/伊甸园区算法.html) · [二分查找](https://endlessyoung.top/数据结构和算法/二分查找.html) · [常见的排序方法](https://endlessyoung.top/数据结构和算法/常见的排序方法.html)

| 场景           | 站点提供了什么                                                                                                                                 |
| :------------- | :--------------------------------------------------------------------------------------------------------------------------------------------- |
| **按主题读**   | 首页目录按「部分 → 分类 → 章节」展开，悬停或用方向键选中文章，右侧显示摘要；也可以打开[全部文章目录](https://endlessyoung.top/archives.html)。 |
| **带着问题查** | 按 `/`、`Ctrl + K` 或 `⌘ + K` 打开搜索，结果命中到小节，可按分类筛选；[标签页](https://endlessyoung.top/tags/)汇总不同分类下的相关笔记。       |
| **接着读下去** | 文章左侧是自动编号的大纲和剩余阅读时间，右侧是同一章的文章列表，文末有相关阅读。鼠标移到站内链接上时提前加载目标页面。                         |
| **代码与公式** | 代码块带语言标签、行号和复制按钮；流程图用 Mermaid，公式用 KaTeX；图片和图表点击后放大查看。                                                   |
| **外观**       | 深色、浅色两种配色，橙、蓝两种强调色，选择保存在浏览器里。窄屏下章节和大纲收进正文上方的工具栏。                                               |
| **保持更新**   | 首页更新日志列出最近改动的文章；也可以[订阅 RSS](https://endlessyoung.top/feed.xml)。文末评论由 Waline 提供。                                  |

## 技术栈

| 用途         | 选型                                                                                                                               |
| :----------- | :--------------------------------------------------------------------------------------------------------------------------------- |
| 站点生成     | [VitePress](https://vitepress.dev/) 2.0 alpha，[Vue](https://vuejs.org/) 3.5                                                       |
| 主题         | 自定义主题，位于 `docs/.vitepress/theme/`：继承默认主题，整套布局换成自己的 Vue 组件，包括首页、目录、文章框架、搜索面板和交互图解 |
| 字体         | 西文 Space Grotesk（可变字体，随站点分发），中文使用系统字体                                                                       |
| 代码高亮     | Shiki，深色 `dracula`，浅色 `one-light`                                                                                            |
| 图表与公式   | [Mermaid](https://mermaid.js.org/) 11，KaTeX（`markdown-it-katex`）                                                                |
| 搜索         | [MiniSearch](https://github.com/lucaong/minisearch)，索引在构建时生成，查询在浏览器内完成                                          |
| 评论与阅读量 | [Waline](https://waline.js.org/)，服务端代码在 `waline-service/`                                                                   |
| 订阅与收录   | `feed` 生成 RSS，VitePress 生成 sitemap，部署后通知 IndexNow、Bing、百度                                                           |
| 工程         | pnpm 9，Prettier，husky + lint-staged，GitHub Actions                                                                              |

## 本地运行

需要 Node.js 22 或更高版本，以及 pnpm 9。

```bash
git clone https://github.com/endlessYoung/Blog_.git
cd Blog_
pnpm install
pnpm docs:dev        # http://localhost:5173
```

| 命令                                | 作用                                                         |
| :---------------------------------- | :----------------------------------------------------------- |
| `pnpm docs:dev`                     | 先生成归档页和标签页，再启动开发服务器，端口 5173            |
| `pnpm docs:build`                   | 生产构建，产物在 `docs/.vitepress/dist/`，构建后执行全部检查 |
| `pnpm docs:preview`                 | 本地预览生产构建                                             |
| `pnpm docs:seo`                     | 只对已有构建产物执行 SEO 检查                                |
| `pnpm docs:created`                 | 从 git 历史更新文章创建日期缓存                              |
| `pnpm format` / `pnpm format:check` | 用 Prettier 格式化或检查 `docs/` 下的 Markdown               |

主题里的纯逻辑带有单元测试，直接用 Node 执行（需要 Node 22.18+ 或 23.6+，以便直接运行 `.ts`）：

```bash
node docs/.vitepress/theme/manual/headingNo.test.ts
node docs/.vitepress/theme/manual/feed/model.test.ts
```

## 构建与检查

`pnpm docs:build` 依次执行下面九步，任何一步失败都会让构建失败，站点不会被部署。

|   # | 步骤                          | 做什么                                                            |
| --: | :---------------------------- | :---------------------------------------------------------------- |
|   1 | `update-created-dates.js`     | 从 git 历史读取每篇文章的首次提交日期，写入缓存                   |
|   2 | `gen-archives.mjs`            | 生成全部文章目录和各分类的静态列表，不依赖首页的交互目录          |
|   3 | `gen-tags.mjs`                | 按文章 frontmatter 生成标签总览和每个标签的页面                   |
|   4 | `vitepress build`             | 构建站点，同时输出 `sitemap.xml` 和 `feed.xml`                    |
|   5 | `strip-inter-preload.mjs`     | 去掉 VitePress 默认的 Inter 字体预加载，主题不使用这款字体        |
|   6 | `strip-blocking-vp-icons.mjs` | 去掉一个内容为空却阻塞渲染的样式表                                |
|   7 | `stamp-manual-html.mjs`       | 在首次绘制前给 `<html>` 加上主题类名，避免样式闪动                |
|   8 | `assert-home-budget.mjs`      | 检查首页首屏：目录折叠输出、不加载 KaTeX 样式、没有内联的布局样式 |
|   9 | `audit-seo.mjs`               | 检查 sitemap、canonical、robots、结构化数据和站内链接             |

第 9 步检查的是即将部署的静态文件：sitemap 里不能有重复、跳转或 `noindex` 的地址，每个页面的 canonical 必须指向自己，站内链接不能断开，也不能指向跳转页或 `noindex` 页，sitemap 中的每个页面都必须能从首页经静态链接到达。背景和约定见 [SEO-INDEXING.md](SEO-INDEXING.md)。

## 写一篇新文章

1. 在对应分类目录下新建 Markdown 文件，写好 frontmatter：

   ```md
   ---
   title: Handler
   description: 一两句话说明这篇文章讲什么，会显示在目录预览、搜索结果和分享卡片里。
   categories: [Android]
   tags: [android, Handler]
   created: 2023-12-17
   ---
   ```

2. 在 `docs/.vitepress/config.mts` 的 `themeConfig.sidebar` 里登记这篇文章。只新建文件不会让它出现在目录里。
3. 运行 `pnpm docs:dev` 预览。标签页和归档页会自动重新生成。
4. 提交。提交钩子会用 Prettier 格式化暂存的 Markdown 文件。

正文写法上的约定：

- 代码块标明语言；流程图用 ` ```mermaid `，公式用 `$...$` 和 `$$...$$`。
- 标题从 `##` 开始。页面会自动给标题编号，手写的 `1.`、`1.1`、`一、` 这类编号在显示时会被去掉。
- 站内链接写成以 `/` 开头的绝对路径，文章带 `.html` 后缀，分类首页以 `/` 结尾。

## 部署

推送到 `master` 后，[GitHub Actions](.github/workflows/deploy.yml) 依次执行三个任务：

1. **构建**：Node.js 22，`pnpm install --frozen-lockfile`，`pnpm docs:build`。检出完整的 git 历史，文章的创建和更新日期依赖它。
2. **部署**：把 `docs/.vitepress/dist/` 发布到 GitHub Pages，自定义域名 `endlessyoung.top` 由 `docs/public/CNAME` 指定。
3. **通知搜索引擎**：向 IndexNow 提交 sitemap 中的全部地址，并通知 Bing；仓库配置了 `BAIDU_PUSH_TOKEN` 时再向百度推送。

## 评论服务

文末评论和阅读量由 Waline 提供。服务端在 `waline-service/`，按 Vercel 的方式部署，站点通过 `config.mts` 里的 `themeConfig.comment.serverURL` 连接它。本地调试评论时，在 `waline-service/` 下安装依赖后运行 `node start.js`，服务监听 8360 端口，数据写入本地 SQLite 文件。

## 联系与订阅

- 博客：[endlessyoung.top](https://endlessyoung.top/)
- GitHub：[@endlessYoung](https://github.com/endlessYoung)
- X：[@EndlessYoungPro](https://x.com/EndlessYoungPro)
- RSS：[endlessyoung.top/feed.xml](https://endlessyoung.top/feed.xml)

发现文章里的错误，欢迎在[这个仓库](https://github.com/endlessYoung/Blog_/issues)提 issue，或者直接在文末留言。
