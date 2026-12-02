---
name: deepseek-search
description: DeepSeek 官方付费搜索与网页抓取 API 的 CLI 入口。适合作为通用网页搜索的默认入口（可由上层搜索路由 skill 指向这里），也用于需要权威度/时效信号的高质量检索，以及把网页抓取为 Markdown。交互式网页操作请改用浏览器自动化工具。
trigger_words: 深度搜索, 付费搜索, DeepSeek搜索, 高质量搜索, 搜索网页, 网络搜索
---

# deepseek-search

DeepSeek Search & Fetch API（`https://api.deepseek.com/v1/tools/search`、`/v1/tools/fetch`）的 CLI 封装，自研搜索引擎，付费入口：搜索和抓取各 $0.75/千次，仅成功且非空才计费。

本文中 `<SKILL_DIR>` 指本 SKILL.md 所在目录。CLI 本体 `deepseek-search.mjs`、入口 shim（`deepseek-search`、`deepseek-search.cmd`）与配置脚本（`setup.ps1`、`setup.bat`、`setup.sh`）都在该目录随 skill 自带；Windows 下路径里的正斜杠同样可用。

## 触发边界

- 通用网页搜索的默认入口：所有"搜索网页/查资料"类请求先走本 skill 的 `search`（若宿主 agent 配有搜索路由 skill，可把通用搜索的唯一路由指向这里）。
- 已知 URL 读正文：agent 内建网页抓取失败或正文不完整时，用本 skill 的 `fetch`；只有明确依赖 JavaScript 渲染的页面才升级到 agent 的只读浏览器工具。
- 点击、填表、登录态、截图不属于本 skill，使用浏览器自动化工具。
- 本 CLI 只读网络；不会写本地文件（除用户显式重定向）。

## 前置条件

需要 DeepSeek API key。key 来源按优先级：`DEEPSEEK_API_KEY` 环境变量（覆盖项，适合 CI/临时调试）→ DPAPI 加密存储（推荐）。首次配置引导用户走 skill 自带的配置入口（CLI 也有 `key set` 子命令写入同一存储，但配置入口的输入与验证引导更完整）：

- **Windows（推荐）**：PowerShell 里运行 `setup.ps1`，cmd 里运行同目录的 `setup.bat`。`Read-Host -AsSecureString` 隐藏输入，key 用 Windows DPAPI（CurrentUser）加密存到 `%LOCALAPPDATA%\deepseek-search\key.dpapi`，只有本机本账户能解密；存完自动调 `doctor` 验证连通性与余额。
- **其他平台**：DPAPI 不可用，改设 `DEEPSEEK_API_KEY` 环境变量；运行同目录 `setup.sh` 查看各 shell 的设置指引（不落盘、不改 rc 文件），随后手动跑一次 `doctor` 验证。

Windows 下配置入口的完整命令（`<SKILL_DIR>` 替换为实际路径）：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File <SKILL_DIR>/setup.ps1
```

CLI 不打印 key，`doctor` 只报告来源不报告值。不要在聊天中索要、记录或打印 key 明文。

调用前先运行：

```bash
node <SKILL_DIR>/deepseek-search.mjs doctor
```

`doctor` 报告 key 来源（environment / dpapi-store / none）、API 连通性和账户余额。key 未配置或余额不足（402）时，本次任务降级到 agent 内建免费搜索并在结果中说明降级原因。

## 调用

```bash
# 搜索（默认 10 条，紧凑文本输出）
node <SKILL_DIR>/deepseek-search.mjs search "<查询>"

# 控制条数 / 需要完整结构化输出（程序化处理时用 --json）
node <SKILL_DIR>/deepseek-search.mjs search "<查询>" --count 5 --json

# 抓网页为 Markdown
node <SKILL_DIR>/deepseek-search.mjs fetch <url>
```

每条结果带 `date`（发布时间）、`authority`（0–4，≥3 为高权威来源）、`rerank_score`（0–3，≥1.5 为高质量）和 `summary`（600–800 字符，专为模型阅读）。用 `authority` 和 `date` 筛选来源，不要把 snippet 当成已读原文。

## 查询构造

- 保留用户原始关键词和专有名词；查询限 128 字符。
- 限定来源：`site:github.com`；多来源：`site:a.com OR site:b.com`；排除：`-site:example.com`。
- 精确短语用双引号；语言：`lang:zh,en`；时效：`after:2025`、`before:2026-06-01`。

## 成本纪律

- 每次成功的 search/fetch 计费一次（$0.00075）。`--count` 只影响条数不影响价格。
- 默认不开 `--content`；确需正文时优先对单个最佳 URL 用 `fetch`，或对搜索加 `--content` 一次带齐，二选一，不重复。
- 不为测试重复搜索同一请求；一次搜索失败后按失败模式处理，不自动改措辞重搜。

## 失败模式

| 情况 | 处理 |
|---|---|
| key 未配置 / 401 | 提示配置方法，降级 agent 内建免费搜索 |
| 402 余额不足 | 报告需充值，降级 agent 内建免费搜索，本会话不再调 DeepSeek |
| 429 / 408 / 5xx | CLI 已自动重试一次；仍失败则报告并降级 agent 内建免费搜索 |
| 搜索无结果（HTTP 200 空数组，不计费） | 报告无结果；可由用户决定是否换查询，不自动重搜 |
| fetch 404 | 目标站不可读或禁止抓取，报告限制，不绕过 robots/登录墙 |

## 边界

- 不绕过验证码、robots、登录、权限控制或付费墙。
- 不向查询中发送私有 URL、内网地址、访问令牌或登录链接之外的隐私数据；查询即发送给 DeepSeek 服务。
- 不虚构搜索结果；搜索摘要不是原文证据，关键结论必须用 `fetch` 或 agent 内建网页抓取读原始来源。
