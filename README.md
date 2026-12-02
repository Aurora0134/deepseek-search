<sub>🌐 <b>中文</b> · <a href="#english">English</a></sub>

<div align="center">

# deepseek-search · 付费搜索 CLI + agent skill

> *「免费搜索省下的是每次不到一厘钱，搭进去的是十条待核验的 snippet。」*
> *"Cheap search saves fractions of a cent and hands you ten snippets to verify."*

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![零依赖](https://img.shields.io/badge/%E9%9B%B6%E4%BE%9D%E8%B5%96-node%3A%20%E5%86%85%E7%BD%AE%E6%A8%A1%E5%9D%97-blueviolet)](#%E8%A3%85%E4%B8%8A%E5%B0%B1%E8%83%BD%E7%94%A8)
[![加密存储](https://img.shields.io/badge/%E5%8A%A0%E5%AF%86%E5%AD%98%E5%82%A8-DPAPI-yellow)](#%E5%AE%89%E5%85%A8%E4%B8%8E%E9%9A%90%E7%A7%81)
[![计费](https://img.shields.io/badge/%E8%AE%A1%E8%B4%B9-%240.75%2F%E5%8D%83%E6%AC%A1-orange)](#%E8%AE%A1%E8%B4%B9)

<br>

**给 agent 一个自带质量信号的搜索入口：每条结果带发布时间、权威度与相关度评分，正文直接抓成 Markdown。**

<br>

DeepSeek 官方 Search & Fetch API 的单文件 CLI 封装，外加一份 `SKILL.md` agent 契约——教 agent 什么时候该搜索、怎么构造查询、怎么把成本压在刀刃上。搜索与抓取各 $0.75/千次，仅成功且非空才计费。

跟免费搜索的差别在结果的形状：`date`（发布时间）、`authority`（0–4 权威度）、`rerank_score`（0–3 相关度）、`summary`（600–800 字符、为模型阅读优化的摘要）——agent 不必打开十条链接就能筛出来源，需要正文时用 `fetch` 取干净 Markdown。

一个 357 行的零依赖 CLI + 一份 84 行的 agent 契约。5 个 import 全是 `node:` 内置模块，**连 `npm install` 都不用跑**。

<br>

```
帮我安装这个 skill：<本仓库的地址>
```

[装上就能用](#装上就能用) · [配置](#配置) · [用法](#用法) · [结果信号](#结果信号) · [计费](#计费) · [失败模式](#失败模式) · [安全与隐私](#安全与隐私) · [仓库结构](#仓库结构)

</div>

---

## 装上就能用

> **系统要求**：Node 18+（CLI 只用内置模块）；加密存储仅 Windows（DPAPI），其他平台走 `DEEPSEEK_API_KEY` 环境变量；需要一个 DeepSeek API key（[platform.deepseek.com](https://platform.deepseek.com/) 申请）。

### 方式一：作为 agent skill 安装

打开你正在用的 agent，把仓库地址丢给它：

```
帮我安装这个 skill：<本仓库的地址>
```

或者直接克隆到 skills 目录：

```bash
git clone <本仓库的地址> <你的 agent 的 skills 目录>/deepseek-search
```

<details>
<summary>常见 runtime 的 skills 目录</summary>

| Runtime | 安装路径 |
|---|---|
| Claude Code | `~/.claude/skills/deepseek-search/` |
| Codex CLI | `~/.codex/skills/deepseek-search/` |
| Cursor | `~/.cursor/skills/deepseek-search/` |
| Qoder | `~/.qoder/skills/deepseek-search/` |
| 其他 | 该 runtime 约定的 `skills/` 子目录 |

</details>

装完先配置（见下一节），然后用一句自然语言唤起——skill 名本身和六个触发词都能点名：

```
> 用 deepseek-search 搜一下 2026 年诺贝尔物理学奖
> 搜网页：RISC-V 向量扩展的最新进展
```

六个触发词：`深度搜索` · `付费搜索` · `DeepSeek搜索` · `高质量搜索` · `搜索网页` · `网络搜索`。

### 方式二：纯 CLI 使用

```bash
git clone <本仓库的地址> && cd deepseek-search
node deepseek-search.mjs --help
```

仓库自带两个转发 shim：`deepseek-search`（Git Bash / POSIX shell）与 `deepseek-search.cmd`（cmd），都转发到同目录的 CLI 本体。把目录加进 PATH，就能 `deepseek-search search "..."`。

---

## 配置

配置只做一件事：让 CLI 拿到你的 DeepSeek API key。三个入口按平台选：

| 平台 | 入口 | key 存放 |
|---|---|---|
| Windows（推荐） | `setup.ps1`（PowerShell）/ `setup.bat`（cmd） | DPAPI CurrentUser 加密：`%LOCALAPPDATA%\deepseek-search\key.dpapi` |
| macOS / Linux | `setup.sh`（打印设置指引） | `DEEPSEEK_API_KEY` 环境变量 |
| CI / 容器 | 直接设环境变量 | `DEEPSEEK_API_KEY` |

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1
```

`setup.ps1` 一趟走完：查 Node 18+ → 隐藏输入读 key（`Read-Host -AsSecureString`，空输入直接退出、不写任何文件）→ 已有 key 时确认是否覆盖（默认不覆盖）→ DPAPI 加密落盘 → 自动跑 `doctor` 验证连通性与余额 → 打印后续用法。全程不回显、不打印 key 明文。

`DEEPSEEK_API_KEY` 一旦设置即覆盖加密存储——CI 或临时换号时用。key 只发给 `api.deepseek.com`。

---

## 用法

```bash
# 连通性 / key 来源 / 账户余额
node deepseek-search.mjs doctor

# 搜索：默认 10 条，紧凑输出；--count 控制条数（1-50）
node deepseek-search.mjs search "量子纠错 2026 进展" --count 5

# 程序化处理时拿完整 JSON
node deepseek-search.mjs search "..." --count 5 --json

# 抓单个网页正文为 Markdown
node deepseek-search.mjs fetch https://example.com

# key 管理：set / status / clear（加密存储）
node deepseek-search.mjs key status
```

查询操作符与常见搜索引擎同构，查询上限 128 字符：

| 操作符 | 例 | 作用 |
|---|---|---|
| `site:` | `site:github.com` | 限定来源 |
| `-site:` | `-site:example.com` | 排除来源 |
| 多来源 | `site:a.com OR site:b.com` | 来源并集 |
| 精确短语 | `"quantum error correction"` | 整串匹配 |
| `lang:` | `lang:zh,en` | 限定语言 |
| `after:` / `before:` | `after:2025`、`before:2026-06-01` | 时效窗口 |

---

## 结果信号

每条结果自带四个字段，这是它与免费搜索的主要差别：

| 字段 | 含义 | 用法 |
|---|---|---|
| `date` | 发布时间 | 筛时效 |
| `authority` | 0–4 来源权威度 | ≥3 视为高权威 |
| `rerank_score` | 0–3 相关度 | ≥1.5 视为高质量 |
| `summary` | 600–800 字符摘要 | 为模型阅读优化，先筛后取 |

紧凑输出每条四行：标题、URL、信号行（date / authority / score / site）、摘要。需要正文时给 search 加 `--content` 一并带回（同价），或对单个 URL 用 `fetch`。

---

## 计费

- search 与 fetch 各 **$0.75/千次**（$0.00075/次），仅**成功且非空**才计费：HTTP 失败、超时、空结果集一律免费。
- `--count`（1–50）只影响条数，不影响价格。
- `--content` 与 `fetch` 同价——需要正文时，多 URL 给 search 加 `--content`、单 URL 用 `fetch`，二选一不重复。
- `SKILL.md` 把这些写成了 agent 的成本纪律：不为测试重复搜索，失败按失败模式处理而不自动改措辞重搜。

---

## 失败模式

CLI 内置 30 秒超时与一次自动重试（408 / 429 / 5xx，间隔 2 秒）。常见情况：

| 情况 | CLI 行为 |
|---|---|
| key 未配置 | 退出码 2，打印配置指引 |
| 401（key 缺失或无效） | 退出码 1，报错并提示检查 `DEEPSEEK_API_KEY` |
| 402 余额不足 | 报错并附充值地址 |
| 429 / 408 / 5xx | 自动重试一次，仍失败报错 |
| 搜索空结果 | 输出 `no results (not billed)`，不计费 |
| fetch 404 | 报告目标不可读，不绕过限制 |

---

## 安全与隐私

- **key 不落明文**：不打印、不写日志；Windows 上以 DPAPI（CurrentUser）密文存储，仅本机本账户可解，只发给 `api.deepseek.com`。
- **CLI 只读**：只读网络，不写本地文件（除用户显式重定向输出）。
- **不越界**：不绕过验证码、robots、登录墙、付费墙；不向查询发送私有 URL、内网地址或访问令牌。
- **防幻觉**：`SKILL.md` 明确要求——搜索摘要不是原文证据，关键结论必须用 `fetch` 回源核验。

---

## 仓库结构

```
deepseek-search/
├── SKILL.md              # 84 行 / 5.2 KB — agent 契约：触发边界、查询构造、成本纪律、失败模式
├── README.md             # 本文件
├── deepseek-search.mjs   # 357 行 / 12.3 KB — CLI 本体（search / fetch / doctor / key）
├── deepseek-search       # shim（Git Bash / POSIX shell）
├── deepseek-search.cmd   # shim（cmd）
├── setup.ps1             # 85 行 — Windows 配置入口（DPAPI 加密存储 + doctor 验证）
├── setup.bat             # cmd 入口，转发 setup.ps1
├── setup.sh              # 40 行 — 非 Windows 平台指引（DEEPSEEK_API_KEY）
├── LICENSE               # MIT
└── .gitignore
```

本 README 的数字都可以自己复算：

```bash
wc -l SKILL.md deepseek-search.mjs setup.ps1 setup.sh
grep -c "^import" deepseek-search.mjs   # 5 —— 全部为 node: 内置模块
```

---

## License

MIT — 随便用，随便改，随便造。个人和商用都免费，无需事先授权，无需打招呼。

<div align="center">

**免费搜索把筛选成本转嫁给 agent。**
**这一份把筛选信号标在每个字段里。**

<br>

[MIT License](LICENSE)

</div>

---

## English

> *"Cheap search saves fractions of a cent and hands you ten snippets to verify."*

**deepseek-search** is a zero-dependency CLI for DeepSeek's paid Search & Fetch API, plus an agent skill contract (`SKILL.md`) that teaches any coding agent when to search, how to build queries, and how to keep costs down.

Every result ships with four signals — `date`, `authority` (0–4), `rerank_score` (0–3), and a 600–800-character model-friendly `summary` — so an agent can filter sources without opening a single link. `fetch` turns any page into clean Markdown.

- One 357-line CLI, 5 imports, all `node:` builtins — no `npm install`
- API key stored encrypted with Windows DPAPI (CurrentUser) or via `DEEPSEEK_API_KEY` elsewhere; never printed, only ever sent to `api.deepseek.com`
- Billing: $0.75 per 1,000 successful non-empty calls; `--count` and `--content` never change the price
- Built-in failure handling: 30s timeout, one automatic retry on 408/429/5xx
- Won't bypass captcha, robots, login or paywalls; queries never carry private URLs or tokens

Install as an agent skill (clone into your agent's skills directory, then just ask it to "search the web"), or use it as a plain CLI. Run `node deepseek-search.mjs doctor` to check key source, connectivity and balance.

MIT.
