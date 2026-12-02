# AI 起名平台

一个基于 Vercel Serverless Function 的 AI 起名网页应用：输入起名需求，选择模型，实时（SSE 流式）生成三组名字与寓意解释，并把每次记录写入 Supabase，页面下方可查看最近的历史记录。

## 功能

1. 四种模型可切换：豆包（火山方舟）、DeepSeek、通义千问（compatible-mode）、Kimi
2. 统一 `modelConfigMap` 配置 + 一套 `fetch` 调用逻辑，新增模型只加一条配置
3. SSE 流式输出，文字逐字出现
4. 起名历史存入 Supabase（`name_history` 表）
5. 支持国风 / 现代简约 / 英文名三种起名风格

## 目录结构

```
.
├── api/
│   ├── name.js        # 起名接口（流式 + 写库）
│   └── history.js     # 历史记录查询
├── sql/
│   └── name_history.sql   # Supabase 建表与权限 SQL
├── index.html         # 前端页面
├── package.json
├── .env.example
└── .gitignore
```

## 本地运行

```bash
npm install
cp .env.example .env       # 填入密钥
npx vercel dev             # 打开 http://localhost:3000
```

## 环境变量

| 变量 | 说明 |
|---|---|
| `SUPABASE_URL` | Supabase 项目地址 |
| `SUPABASE_ANON_KEY` | Supabase anon 公钥 |
| `DOUBAO_API_KEY` | 火山方舟密钥 |
| `DOUBAO_MODEL` | 火山方舟接入点 ID 或模型名 |
| `DEEPSEEK_API_KEY` | DeepSeek 密钥 |
| `QWEN_API_KEY` | 通义千问 DashScope 密钥 |
| `KIMI_API_KEY` | Kimi 密钥 |

任一模型的 Key 缺失时，该模型会进入「演示模式」，输出示例文案，方便先跑通前后端流程。

## 部署到 Vercel

1. 代码推送到 GitHub（`.env` 已被 `.gitignore` 排除）
2. Vercel → New Project → 导入该仓库
3. 在 Project Settings → Environment Variables 中填入与 `.env` 相同的变量
4. Deploy，拿到公网域名即可访问

## 安全说明

- 所有密钥只从环境变量读取，代码中不出现明文
- 浏览器不直接访问 Supabase，读写都经过服务端接口
- `.env` 与 `node_modules` 均已加入 `.gitignore`
