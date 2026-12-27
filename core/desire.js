// 意愿：这条消息，她想不想回。
//
// 这是第一层决策——比"说什么"更靠前。
// 人可以看见消息但不想理，这不是 bug，是选择。
//
//   意愿 = 当前心情 + 人设 + 话题 + 兴趣 + 这个人是谁 + 场合
//        → 回 / 可能回 / 不理

import { topicFit } from './audience.js';

/** 她对不同关系的"基本愿意见" */
const RELATION_BASE = {
  owner: 1.0,      // 主人：低位兜底，不因为心情差就不理
  family: 0.78,    // 恩情到家里人
  close: 0.66,     // 对我挺好的
  familiar: 0.52,  // 算个熟人
  acquaintance: 0.4,
  stranger: 0.28,
};

const THRESHOLD = { yes: 0.55, maybe: 0.36 };

// 3.8.1-test.7：嘴上说谢谢、被骂、来求帮忙、只打个招呼——文本本身也得进第一层判断。
// 之前五类全新句子都落在 0.39–0.43，判出来永远「再看看」。
const WARM_WORD = /(谢谢|感谢|多谢|辛苦|喜欢你|爱你|想你|真好|厉害|可爱|抱抱|不错|真棒|聪明)/;
const COLD_WORD = /(废物|垃圾|滚|傻|蠢|恶心|闭嘴|没用|去死|讨厌|烦死|别烦|少来|嫌弃)/;
const REQUEST_WORD = /(帮我|帮忙|请问|能不能|可以帮|怎么办|怎么做|怎么才能|怎么样|教我|写个|写一篇|写一段|查一下|翻译|推荐一下)/;
const GREETING_WORD = /^(?:在吗|在不在|你好|嗨|哈喽|hello|hi|早上好|晚上好|早安|午安|晚安)[\s\S]{0,24}$/i;

/**
 * 这条消息她愿不愿意回。
 *
 * @param {object} o
 * @param {object} o.traits
 * @param {object} [o.affect]    PAD + 激素
 * @param {object} [o.memory]
 * @param {string} [o.text]      对方说了什么
 * @param {string} [o.sender]    谁发的
 * @param {string} [o.audience]  private / group / stranger
 * @param {boolean} [o.isAtMe]   有没有被点名
 * @param {object} [o.relation]  关系契约
 * @param {object} [o.bond]      恩情档位（bondOf 的结果）
 */
export function desireToReply({
  traits = {},
  affect = null,
  memory = null,
  text = '',
  sender = '',
  audience = 'group',
  isAtMe = false,
  relation = null,
  bond = null,
  virtue = null,
} = {}) {
  const g = (k, d = 0.5) => Number(traits[k] ?? d);

  // ① 人设底子：爱社交的自然想理，懒和嘴硬的会装看不见
  const base = Math.max(0, Math.min(1,
    0.35
    + 0.30 * g('社交')
    + 0.20 * g('活泼')
    + 0.10 * g('心软')
    - 0.25 * g('懒')
    - 0.15 * g('嘴硬'),
  ));

  // ② 当前心情：心情好更愿意理，心情差会缩
  const p = Number(affect?.p ?? 0);
  const d = Number(affect?.d ?? 0.5);
  const mood = Math.max(0, Math.min(1, 0.5 + 0.35 * Math.max(-1, Math.min(1, p)) + 0.15 * (d - 0.5)));

  // ③ 话题：跟她有关系就想接
  const topic = topicFit(memory, text);

  // ④ 这个人是谁：关系契约 > 恩情 > 陌生
  const isOwner = relation?.address && sender === relation.address;
  let who = RELATION_BASE.stranger;
  let whoLabel = '不熟的人';
  if (isOwner) {
    who = RELATION_BASE.owner;
    whoLabel = '主人';
  } else if (bond?.tier === 'family') {
    who = RELATION_BASE.family;
    whoLabel = '跟家里人一样';
  } else if (bond?.tier === 'close') {
    who = RELATION_BASE.close;
    whoLabel = '对我挺好的';
  } else if (bond?.tier === 'familiar') {
    who = RELATION_BASE.familiar;
    whoLabel = '熟人';
  } else if (bond?.tier === 'acquaintance') {
    who = RELATION_BASE.acquaintance;
    whoLabel = '见过几次';
  }

  // ⑤ 场合：被点名了总要给个反应；一群人在的时候可以装没看见
  let context = 0.5;
  if (isAtMe) context = 0.85;
  else if (audience === 'private') context = 0.65;
  else if (audience === 'group') context = 0.45;
  else if (audience === 'broadcast') context = 0.35;

  // 五个权重加起来要等于 1——之前是 1.10，等于悄悄放大了一成
  const W = { base: 0.32, mood: 0.18, topic: 0.18, who: 0.23, context: 0.09 };
  const vb = virtue && typeof virtue === 'object' ? virtue : {};
  const vLoyalty = Math.max(-1, Math.min(1, Number(vb.loyalty ?? 0)));
  const vPride = Math.max(-1, Math.min(1, Number(vb.pride ?? 0)));
  const vRestraint = Math.max(-1, Math.min(1, Number(vb.restraint ?? 0)));
  const virtueShift = (isOwner ? 0.04 * vLoyalty : 0.02 * vLoyalty) - 0.03 * vPride + 0.015 * vRestraint;
  // ⑥ 话本身：被夸/被谢更愿意接，被骂会退，求助和打招呼也各有偏置。
  let tone = 0;
  let toneNote = '';
  if (COLD_WORD.test(text)) { tone -= 0.18; toneNote = '这句话不好听'; }
  if (WARM_WORD.test(text)) { tone += 0.18; toneNote = '他这句话挺暖'; }
  if (REQUEST_WORD.test(text)) { tone += 0.08; toneNote ||= '他在找我帮忙'; }
  if (GREETING_WORD.test(text.trim())) { tone += 0.02; toneNote ||= '只是打个招呼'; }
  tone = Math.max(-0.2, Math.min(0.2, tone));

  const score = Math.max(0, Math.min(1,
    W.base * base + W.mood * mood + W.topic * topic + W.who * who + W.context * context + virtueShift + tone,
  ));

  // 主人不因为心情差就不理——给个地板
  // 先舍入再判档：否则面板显示 0.36 却判成 no，看起来自相矛盾
  // 主人有地板（不因为心情差就不理），但地板跟着心情浮动一点点：
  // 死值 0.72 会让面板上看不出心情对主人的影响。
  const ownerFloor = isOwner ? 0.68 + 0.04 * (mood - 0.5) * 2 : 0;
  const familyFloor = !isOwner && bond?.tier === 'family'
    ? 0.60 + 0.04 * (mood - 0.5) * 2
    : (!isOwner && bond?.tier === 'close' ? 0.50 + 0.04 * (mood - 0.5) * 2 : 0);
  const finalScore = Number((Math.max(score, ownerFloor, familyFloor)).toFixed(2));

  const reply = isOwner
    ? 'yes'
    : (finalScore >= THRESHOLD.yes ? 'yes' : (finalScore >= THRESHOLD.maybe ? 'maybe' : 'no'));

  // 给一句人话（为什么）
  const parts = [];
  if (isOwner) parts.push('是他');
  else if (who >= 0.6) parts.push(whoLabel);
  if (p > 0.3) parts.push('心情不错');
  else if (p < -0.3) parts.push('懒得搭理');
  if (topic > 0.65) parts.push('说到她在乎的事');
  else if (topic < 0.35) parts.push('跟她没什么关系');
  if (isAtMe) parts.push('点了她的名');
  if (g('懒') > 0.7 && !isOwner) parts.push('她本来就懒');
  if (virtueShift > 0.025) parts.push('护着自己人');
  else if (virtueShift < -0.025) parts.push('拉不下脸');
  if (toneNote) parts.push(toneNote);

  return {
    score: Number(finalScore.toFixed(2)),
    reply,
    reason: parts.join('，') || '说不上为什么',
    factors: {
      base: Number(base.toFixed(2)),
      mood: Number(mood.toFixed(2)),
      topic: Number(topic.toFixed(2)),
      who: Number(who.toFixed(2)),
      context: Number(context.toFixed(2)),
      virtue: Number(virtueShift.toFixed(3)),
      tone: Number(tone.toFixed(3)),
    },
  };
}

/** 唤醒段里的一句话——只在"犹豫"或"不想理"的时候说，免得每轮都占字 */
export function desireLine(d) {
  if (!d) return '';
  if (d.reply === 'yes' && d.score >= 0.75) return '';
  const label = d.reply === 'no' ? '不太想理' : (d.reply === 'maybe' ? '犹豫' : '想回');
  return `${label}（${d.score}：${d.reason}）`;
}
