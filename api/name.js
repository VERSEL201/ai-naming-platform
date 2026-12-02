/**
 * AI 起名接口
 * 一套调用逻辑 + modelConfigMap，支持豆包 / DeepSeek / 通义千问 / Kimi 四家模型切换
 * 流式（SSE）把模型输出实时透传给前端，生成结束后把本次记录写入 Supabase
 */
// ---------- 模型配置表：只在这里加一行配置，就能接入新模型 ----------
const modelConfigMap = {
  doubao: {
    label: '豆包（火山方舟）',
    baseURL: 'https://ark.cn-beijing.volces.com/api/v1',
    apiKey: process.env.DOUBAO_API_KEY,
    model: process.env.DOUBAO_MODEL || 'doubao-seed-1-6-250615'
  },
  deepseek: {
    label: 'DeepSeek',
    baseURL: 'https://api.deepseek.com/v1',
    apiKey: process.env.DEEPSEEK_API_KEY,
    model: 'deepseek-chat'
  },
  // 注意：通义千问必须使用 compatible-mode 兼容地址，普通地址不兼容 OpenAI 协议
  qwen: {
    label: '通义千问',
    baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    apiKey: process.env.QWEN_API_KEY,
    model: 'qwen-plus'
  },
  kimi: {
    label: 'Kimi（月之暗面）',
    baseURL: 'https://api.moonshot.cn/v1',
    apiKey: process.env.KIMI_API_KEY,
    model: 'moonshot-v1-8k'
  }
};

// Supabase 客户端（用环境变量，不写死密钥；延迟初始化，依赖缺失时也不影响起名主流程）
let supabaseClient;
function getSupabase() {
  if (supabaseClient !== undefined) return supabaseClient;
  try {
    if (!process.env.SUPABASE_URL || !process.env.SUPABASE_ANON_KEY) {
      supabaseClient = null;
    } else {
      const { createClient } = require('@supabase/supabase-js');
      supabaseClient = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY);
    }
  } catch (e) {
    console.error('Supabase 初始化失败：', e.message);
    supabaseClient = null;
  }
  return supabaseClient;
}

function buildMessages(requirement, style) {
  const system =
    '你是一位精通中文姓名文化的起名顾问，兼顾音律、字义与五行寓意。' +
    '请严格按照下面的格式输出，不要输出多余的前言或总结。\n' +
    '格式要求：给出 3 组名字方案，每组包含四行：\n' +
    '【名字】xxx\n【拼音】xxx\n【寓意】100 字以内的解释\n【适合】男/女/中性\n' +
    '三组方案之间用一条空行分隔。';

  let user = `起名需求：${requirement}`;
  if (style) {
    user += `\n名字风格：${style}`;
  }
  user += '\n请按格式给出 3 组名字方案。';

  return [
    { role: 'system', content: system },
    { role: 'user', content: user }
  ];
}

// 未配置密钥时的演示输出，保证项目在没拿到 key 的情况下也能跑通流程
function demoAnswer(requirement, style, label) {
  return (
    `【演示模式】未检测到 ${label} 的 API Key，以下为示例输出。\n\n` +
    `【名字】清和\n【拼音】qīng hé\n【寓意】取“清”之澄澈、“和”之温润，寓意心性明净、待人和煦，${style || '通用'}风格。\n【适合】中性\n\n` +
    `【名字】知遥\n【拼音】zhī yáo\n【寓意】“知”为通达事理，“遥”取志向辽远，寓意眼界开阔、行稳致远。\n【适合】中性\n\n` +
    `【名字】亦舟\n【拼音】yì zhōu\n【寓意】“亦”含从容，“舟”寓同行与承载，取顺势而进、轻舟已过之意。\n【适合】男\n\n` +
    `（需求记录：${requirement}）`
  );
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: '只支持 POST 请求' });
    return;
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch (e) {
      res.status(400).json({ error: '请求体不是合法的 JSON' });
      return;
    }
  }
  body = body || {};

  const requirement = (body.requirement || '').trim();
  const style = (body.style || '').trim();
  const modelKey = modelConfigMap[body.model] ? body.model : 'doubao';

  if (!requirement) {
    res.status(400).json({ error: '请先填写起名需求' });
    return;
  }

  const config = modelConfigMap[modelKey];

  // 流式响应头：SSE
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  let fullText = '';
  const writeEvent = (obj) => res.write(`data: ${JSON.stringify(obj)}\n\n`);

  try {
    if (!config.apiKey) {
      // 演示模式：逐字推送，模拟真实的流式体验
      const text = demoAnswer(requirement, style, config.label);
      for (const ch of text) {
        fullText += ch;
        writeEvent({ delta: ch });
        await new Promise((r) => setTimeout(r, 8));
      }
    } else {
      const upstream = await fetch(`${config.baseURL}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.apiKey}`
        },
        body: JSON.stringify({
          model: config.model,
          messages: buildMessages(requirement, style),
          stream: true
        })
      });

      if (!upstream.ok || !upstream.body) {
        const errText = await upstream.text();
        throw new Error(`${config.label} 调用失败（HTTP ${upstream.status}）：${errText.slice(0, 300)}`);
      }

      const reader = upstream.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        // 按行拆 SSE 分片，最后一行可能不完整，留在 buffer 里等下一个分片
        const lines = buffer.split('\n');
        buffer = lines.pop();

        for (const raw of lines) {
          const line = raw.trim();
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (payload === '[DONE]') continue;
          try {
            const json = JSON.parse(payload);
            const delta = json.choices?.[0]?.delta?.content || '';
            if (delta) {
              fullText += delta;
              writeEvent({ delta });
            }
          } catch (e) {
            // 单个分片解析失败不影响整体输出
          }
        }
      }
    }

    // 生成结束后写入 Supabase（失败不影响结果返回）
    const supabase = getSupabase();
    if (supabase && fullText) {
      try {
        const { error } = await supabase.from('name_history').insert({
          user_requirement: style ? `${requirement}（风格：${style}）` : requirement,
          name_result: fullText,
          model_name: config.label
        });
        if (error) console.error('写入 Supabase 失败：', error.message);
      } catch (e) {
        console.error('写入 Supabase 异常：', e.message);
      }
    }

    writeEvent({ done: true, model: config.label, saved: Boolean(getSupabase()) });
  } catch (e) {
    writeEvent({ error: e.message || '生成失败' });
  }

  res.end();
};

// 让 Vercel 不要缓存这次函数响应
module.exports.config = { maxDuration: 60 };
