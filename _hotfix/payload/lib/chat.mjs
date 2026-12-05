// 把脑接到模型上：唤醒 + 思维注入 → 调模型 → 可选学习回写。
// 不依赖 DSH，任何宿主/CLI/边车都能用。

import * as brain from '../index.js';
import { callProvider, listProviders } from './llm/index.mjs';

/**
 * 一轮对话：拿她的状态当 system，调模型，把文字拿回来。
 *
 * @param {string} id 脑 id
 * @param {object} o
 *   who/text      对方和这句话
 *   provider      openai | claude | gemini | qwen | anshun | generic
 *   model         模型名
 *   apiKey/baseUrl/headers  覆盖默认
 *   messages      多轮历史（不传就只用 text）
 *   final         宿主对输出做过修改时传"最终发出去的"，会触发学习
 *   normalize     函数：把模型原文转成实际发送文本（有差异就会学）
 */
export async function chat(id = 'default', o = {}) {
  const who = String(o.who ?? '');
  const text = String(o.text ?? '');
  const model = String(o.model ?? '');
  // chat 自己就是宿主入口：默认先把这句话记成经历，否则 CLI / POST /chat
  // 只注入不记忆，用久了也不会长。
  if (o.observe !== false && text) {
    try { brain.observe(id, { sender: who, text }); } catch { /* 观察失败不能挡对话 */ }
  }
  const parts = brain.wakeParts(id, { who, text }, { ...(model ? { model } : {}), ...(o.budget ? { budget: o.budget } : {}) });
  // 思维不是外挂检查：它直接作为模型思考的一部分，和身份块一起进入生成
  const system = [parts.identity, parts.thinking, o.system ? String(o.system) : ''].filter(Boolean).join('\n\n');
  const messages = Array.isArray(o.messages) && o.messages.length
    ? o.messages
    : [{ role: 'user', content: text }];

  const draft = await callProvider(o.provider ?? 'openai', {
    model: model || undefined,
    system,
    messages,
    apiKey: o.apiKey,
    baseUrl: o.baseUrl,
    headers: o.headers,
    url: o.url,
    template: o.template,
    responsePath: o.responsePath,
    timeoutMs: o.timeoutMs,
  });

  // 可选自检：宿主明确要才审，不参与默认生成（思维已经在上面一起想了）
  let review = null;
  if (o.review === true) {
    try { review = brain.reviewFor(id, { draft, scene: o.scene ?? text }); } catch { /* 审不了不挡生成 */ }
  }
  const normalized = typeof o.normalize === 'function' ? String(o.normalize(draft) ?? draft) : draft;
  const final = o.final !== undefined ? String(o.final) : (typeof o.normalize === 'function' ? normalized : '');
  let learned = 'skipped_no_final';
  if (final) {
    const r = brain.learnTurn(id, { draft, final, scene: o.scene ?? text, who, model });
    learned = r.status;
  }
  return {
    ok: true,
    text: final || normalized,
    draft,
    provider: o.provider ?? 'openai',
    model,
    learned,
    review,
  };
}

export function providers() {
  return { ok: true, providers: listProviders() };
}
