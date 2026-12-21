// 表达倾向：这会儿她愿意说多少。
//
// 之前我把它做成了规则——「群里克制、私聊放开」。
// 那是死的：不管她今天多高兴、多难受，进了群都一个样。
//
// 正确的算法是**几个东西一起算**：
//
//   她的底子（话多话少，由人格决定）
//   × 这会儿的情绪（高兴 / 烦 / 累）
//   × 场合（几个人在场、公不公开）
//   × 这事跟她有没有关系（是不是她惦记的、懂的、在乎的）
//
// 场合只是其中一项，而且是最弱的一项。

import { speechProfile } from './persona.js';

/** 场合：人数越多、越公开，她越收着——但只是系数，不是开关 */
const AUDIENCE = {
  private: { factor: 1.15, label: '只有我们俩' },
  group: { factor: 0.88, label: '一群人在' },
  stranger: { factor: 0.75, label: '都是生人' },
  broadcast: { factor: 0.6, label: '很多人看着' },
};

/**
 * 这事跟她有没有关系。
 *
 * 命中她懂的概念、惦记的事、或者口味里的东西 → 她更愿意说。
 */
export function topicFit(memory, text = '') {
  const t = String(text ?? '');
  if (!t) return 0.5;

  let hit = 0;
  let probes = 0;

  const check = (word, weight) => {
    const w = String(word ?? '').trim();
    if (w.length < 2) return;
    probes += 1;
    if (t.includes(w)) hit += weight;
  };

  for (const term of Object.keys(memory?.concepts ?? {})) check(term, 1.0);
  for (const th of memory?.threads ?? []) if (!th.closed) check(th.topic, 0.8);
  for (const [key, score] of Object.entries(memory?.taste ?? {})) {
    if (Number(score) > 0.5) check(key, 0.5);
  }
  for (const e of (memory?.expectations ?? [])) if (!e.fulfilled) check(e.what, 0.7);

  if (!probes) return 0.5;
  return Math.max(0, Math.min(1, 0.5 + hit / Math.max(3, probes)));
}

/**
 * 这会儿的表达倾向。
 *
 * @param {object} o
 * @param {object} o.traits   人格
 * @param {object} o.affect   当前情绪（PAD + 激素）
 * @param {string} o.audience private / group / stranger / broadcast
 * @param {object} [o.memory] 用来算话题契合度
 * @param {string} [o.text]   对方说了什么
 */
export function expressiveness({ traits = {}, affect = null, audience = 'group', memory = null, text = '', virtue = null } = {}) {
  const base = speechProfile(traits).verbosity; // 0~1，人格决定的底子
  const aud = AUDIENCE[audience] ?? AUDIENCE.group;

  // 情绪影响：高兴想多说，烦和累会收着，兴奋会收不住
  const p = Math.max(-1, Math.min(1, Number(affect?.p ?? 0)));
  const d = Number(affect?.d ?? 0.5);
  const moodFactor = 0.85 + 0.35 * p + 0.15 * (d - 0.5);

  // 话题契合：这事跟她有关，她就愿意接
  const fit = topicFit(memory, text);
  const topicFactor = 0.7 + 0.6 * fit; // 0.7 ~ 1.3

  // **加法，不是乘法。**
  // 乘法的话，懒 + 嘴硬的角色底子只有 0.18，乘什么系数都还在原地——
  // 这一层对它们等于不存在。改成：在底子上加/减一个量。
  const shift =
    0.28 * (fit - 0.5) * 2      // 话题很合 → +0.28；完全不合 → -0.28
    + 0.16 * p                  // 心情好 → 最多 +0.16
    + 0.12 * (moodFactor - 1)   // 掌控感/兴奋的补充
    + 0.10 * (aud.factor - 1)   // 场合：只是很小的一项
    + (virtue && typeof virtue === 'object'
      ? Math.max(-0.12, Math.min(0.12,
        0.10 * Number(virtue.loyalty ?? 0) - 0.08 * Number(virtue.pride ?? 0) - 0.06 * Number(virtue.restraint ?? 0)))
      : 0);

  const verbosity = Math.max(0.08, Math.min(0.95, base + shift));

  // 跟"平时"差多少——用来决定要不要在唤醒段里提一句
  const delta = Number((verbosity - base).toFixed(2));

  const parts = [];
  if (p > 0.25) parts.push('心情不错');
  else if (p < -0.25) parts.push('心情不太好');
  if (fit > 0.7) parts.push('说到她在乎的事');
  else if (fit < 0.35) parts.push('这事跟她没什么关系');
  if (aud.factor < 0.8) parts.push(aud.label); // 只在收着的时候提一句
  if (virtue && typeof virtue === 'object') {
    const vs = 0.10 * Number(virtue.loyalty ?? 0) - 0.08 * Number(virtue.pride ?? 0) - 0.06 * Number(virtue.restraint ?? 0);
    if (vs > 0.03) parts.push('护着自己人');
    else if (vs < -0.03) parts.push('拉不下脸');
  }

  return {
    verbosity: Number(verbosity.toFixed(2)),
    base: Number(base.toFixed(2)),
    delta,
    audience,
    topicFit: Number(fit.toFixed(2)),
    moodFactor: Number(moodFactor.toFixed(2)),
    reason: parts.join('，'),
    note: delta > 0.08 ? '比平时愿意说' : (delta < -0.08 ? '比平时收着' : '跟平时差不多'),
  };
}

/** 给唤醒段的一句话（只在明显偏离时给，免得每轮都占字） */
export function expressLine(expr) {
  if (!expr) return '';
  if (Math.abs(expr.delta) < 0.08) return '';
  return `这会儿${expr.note}${expr.reason ? `（${expr.reason}）` : ''}`;
}
