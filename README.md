# deepseek-search

DeepSeek Search & Fetch API 的命令行工具，同时打包为 agent skill。提供 `search`（网页搜索，结果带质量信号）和 `fetch`（网页正文抓取，输出 Markdown）两个核心命令。零 npm 依赖，只使用 Node.js 内置模块。

## 简介

deepseek-search 封装 DeepSeek 官方 Search & Fetch API（`https://api.deepseek.com/v1/tools/search`、`/v1/tools/fetch`），包含三部分：

- `deepseek-search.mjs`：CLI 本体，单文件，5 个 import 全部为 `node:` 内置模块，无需 `npm install`
- `SKILL.md`：agent 契约，定义触发边界、查询构造、成本纪律与失败处理，可随仓库整目录放入 agent 的 skills 目录
- `setup.ps1` / `setup.bat` / `setup.sh`：配置入口，简化 API key 配置

## 特性

- 搜索结果带质量信号：`date`（发布时间）、`authority`（0-4 来源权威度）、`rerank_score`（0-3 相关度）、`summary`（600-800 字符、为模型阅读优化的摘要），可按信号筛选来源
- `fetch` 将网页正文转换为 Markdown 输出
- 零 npm 依赖，只需 Node.js 18+
- Windows 上 API key 以 DPAPI（CurrentUser）加密存储；其他平台使用 `DEEPSEEK_API_KEY` 环境变量
- 内置 30 秒超时，408 / 429 / 5xx 自动重试一次

## 系统要求

- Node.js 18 或更新版本
- Windows：支持 DPAPI 加密存储（推荐）；macOS / Linux / CI：使用 `DEEPSEEK_API_KEY` 环境变量
- 一个 DeepSeek API key，在 https://platform.deepseek.com/ 申请

## 安装

### 作为 agent skill

```bash
git clone https://github.com/Aurora0134/deepseek-search <你的 agent 的 skills 目录>/deepseek-search
```

常见 runtime 的 skills 目录：

| Runtime | 安装路径 |
|---|---|
| Claude Code | `~/.claude/skills/deepseek-search/` |
| Codex CLI | `~/.codex/skills/deepseek-search/` |
| Cursor | `~/.cursor/skills/deepseek-search/` |
| Kimi Code | `~/.kimi-code/skills/deepseek-search/` 或 `~/.agents/skills/deepseek-search/` |
| 其他 | 该 runtime 约定的 `skills/` 子目录 |

安装并完成配置后，agent 可通过 skill 名或触发词调用。触发词：`深度搜索`、`付费搜索`、`DeepSeek搜索`、`高质量搜索`、`搜索网页`、`网络搜索`。

### 纯 CLI 使用

```bash
git clone https://github.com/Aurora0134/deepseek-search
cd deepseek-search
node deepseek-search.mjs --help
```

仓库附带两个转发 shim，指向同目录的 CLI 本体：`deepseek-search`（Git Bash / POSIX shell）与 `deepseek-search.cmd`（cmd）。将仓库目录加入 PATH 后可直接运行 `deepseek-search search "..."`。

## 配置

key 来源优先级：`DEEPSEEK_API_KEY` 环境变量（覆盖项，适合 CI）→ DPAPI 加密存储（Windows 推荐）。

| 平台 | 入口 | key 存放 |
|---|---|---|
| Windows | `setup.ps1`（PowerShell）/ `setup.bat`（cmd） | DPAPI CurrentUser 加密：`%LOCALAPPDATA%\deepseek-search\key.dpapi` |
| macOS / Linux | `setup.sh`（打印设置指引） | `DEEPSEEK_API_KEY` 环境变量 |
| CI / 容器 | 直接设置环境变量 | `DEEPSEEK_API_KEY` |

Windows 配置命令：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1
```

`setup.ps1` 流程：检查 Node 18+；检测到已有 key 时询问是否覆盖（默认不覆盖）；用 `Read-Host -AsSecureString` 隐藏输入读取 key（空输入直接退出，不写任何文件）；DPAPI 加密写入上述路径；自动运行 `doctor` 验证连通性与余额；打印后续用法。全程不打印 key 明文。

`setup.sh` 不写任何文件，只打印各 shell 设置 `DEEPSEEK_API_KEY` 的指引；在 Windows Git Bash 下运行时会提示改用 `setup.ps1` / `setup.bat`。

## 用法

```bash
# 检查 key 来源、API 连通性与账户余额
node deepseek-search.mjs doctor

# 搜索（默认 10 条，紧凑文本输出）
node deepseek-search.mjs search "量子纠错 2026 进展"

# 控制条数（1-50）；程序化处理时输出完整 JSON
node deepseek-search.mjs search "..." --count 5 --json

# 搜索时附带正文（输出更大，价格不变）
node deepseek-search.mjs search "..." --content

# 抓取单个网页为 Markdown
node deepseek-search.mjs fetch https://example.com

# key 管理：set（写入加密存储，Windows）/ status（当前来源）/ clear（删除存储）
node deepseek-search.mjs key status
```

查询长度上限 128 字符。紧凑输出中每条结果包含标题、URL、信号行（date / authority / score / site）与摘要。

## 查询操作符

| 操作符 | 例 | 作用 |
|---|---|---|
| `site:` | `site:github.com` | 限定来源 |
| `-site:` | `-site:example.com` | 排除来源 |
| 多来源 | `site:a.com OR site:b.com` | 来源并集 |
| 精确短语 | `"quantum error correction"` | 整串匹配 |
| `lang:` | `lang:zh,en` | 限定语言 |
| `after:` / `before:` | `after:2025`、`before:2026-06-01` | 时效窗口 |

## 结果信号

| 字段 | 含义 | 参考用法 |
|---|---|---|
| `date` | 发布时间 | 筛选时效 |
| `authority` | 0-4 来源权威度 | ≥3 视为高权威 |
| `rerank_score` | 0-3 相关度 | ≥1.5 视为高质量 |
| `summary` | 600-800 字符摘要 | 为模型阅读优化 |

## 计费

- search 与 fetch 各 $0.75/千次（$0.00075/次），仅成功且非空的结果计费；HTTP 失败、超时、空结果集不计费
- `--count`（1-50）只影响返回条数，不影响价格
- `--content` 与 `fetch` 同价；需要正文时，多 URL 给 search 加 `--content`，单 URL 用 `fetch`，二选一

## 失败模式

CLI 内置 30 秒超时；408 / 429 / 5xx 自动重试一次，仍失败则报错。

| 情况 | CLI 行为 |
|---|---|
| key 未配置 | 退出码 2，打印配置指引 |
| 401（key 缺失或无效） | 退出码 1，报错并提示检查 `DEEPSEEK_API_KEY` |
| 402 余额不足 | 报错并附充值地址 |
| 429 / 408 / 5xx | 自动重试一次，仍失败报错 |
| 搜索无结果 | 输出 `no results (not billed)`，不计费 |
| fetch 404 | 报告目标不可读，不绕过限制 |

## 安全与隐私

- key 不打印、不写日志，只发送给 `api.deepseek.com`；Windows 上以 DPAPI（CurrentUser）密文存储，仅本机当前用户可解密
- CLI 只读网络，不写本地文件（用户显式重定向输出除外）
- 不绕过验证码、robots、登录墙、付费墙
- 不向查询发送私有 URL、内网地址或访问令牌
- 搜索摘要不是原文证据；`SKILL.md` 约定关键结论须用 `fetch` 回源核验

## License

MIT，见 [LICENSE](LICENSE)。

## English

deepseek-search is a zero-dependency CLI for DeepSeek's Search & Fetch API, packaged as an agent skill. `search` returns results with quality signals (`date`, `authority` 0-4, `rerank_score` 0-3, and a model-friendly `summary`); `fetch` converts a page to Markdown. Requires Node 18+ and a DeepSeek API key.

Install: `git clone https://github.com/Aurora0134/deepseek-search` (into your agent's skills directory to use as a skill). Configure with `setup.ps1` / `setup.bat` on Windows (DPAPI-encrypted key store) or the `DEEPSEEK_API_KEY` environment variable elsewhere. Run `node deepseek-search.mjs --help` for the full command list; `doctor` checks key source, connectivity and balance.

Billing: $0.75 per 1,000 successful non-empty calls; `--count` and `--content` don't change the price. The CLI won't bypass captcha, robots, login or paywalls, and never sends the key anywhere except api.deepseek.com. MIT license.
