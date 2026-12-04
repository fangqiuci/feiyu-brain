// 主动发起：她不能只等人说话。
// 用户可以不回；但"想找谁说话"这个念头必须自己冒出来。
//
// 这层不负责发消息——只产出一个念头和一个建议对象。
// 宿主有 send_message 之类的手，才发得出去；没有，就停在"想"。

const HOUR = 3600000;

function norm(s) {
  return String(s ?? '').trim().slice(0, 40);
}

/** 谁值得她主动找：主人、有恩的人、最近聊过的人、印象里次数多的人 */
function candidates(brain) {
  const out = new Map();
  const add = (who, weight, why) => {
    const w = norm(who);
    if (!w || w === '她自己' || w === '有人') return;
    const prev = out.get(w);
    if (prev) { prev.weight += weight; if (why) prev.why.push(why); return; }
    out.set(w, { who: w, weight, why: why ? [why] : [] });
  };

  const owner = norm(brain.relation?.address);
  if (owner) add(owner, 3.2, '主人');

  for (const [who, b] of Object.entries(brain.memory?.bonds ?? {})) {
    const score = Number(b?.score ?? 0);
    if (score > 0.2) add(who, 1.2 + score, '对我不错');
  }
  for (const [who, im] of Object.entries(brain.memory?.impressions ?? {})) {
    const count = Number(im?.count ?? 0);
    if (count >= 2) add(who, 0.6 + Math.min(1.2, count * 0.12), '聊过几次');
  }
  for (const ep of (brain.memory?.episodes ?? []).slice(-30)) {
    add(ep?.who, 0.3, '最近说过话');
  }
  for (const want of (brain.memory?.wants ?? [])) {
    if (want?.who) add(want.who, 0.2, '');
  }
  return [...out.values()].sort((a, b) => b.weight - a.weight);
}

function lastTalkAt(brain, who) {
  let at = 0;
  for (const ep of (brain.memory?.episodes ?? []).slice(-80)) {
    if (norm(ep?.who) === who) at = Math.max(at, Number(ep?.at ?? 0));
  }
  for (const it of (brain.memory?.interactions ?? [])) {
    if (norm(it?.target) === who) at = Math.max(at, Number(it?.at ?? 0));
  }
  return at;
}

/**
 * 她现在想找谁说话。
 * @returns {{who:string, why:string, thought:string, tool:string|null, score:number, hasHand:boolean, detail:string}|null}
 */
export function initiative(brain, { capabilities = [], now = Date.now(), social = 0 } = {}) {
  const list = candidates(brain);
  const owner = norm(brain.relation?.address) || '主人';
  // 谁都不认识时也得能想找主人——"没人可找"不是她不主动的理由
  if (!list.length) list.push({ who: owner, weight: 1, why: ['主人'] });

  // 越久没说话越想；最近刚主动找过就缓一点（但不归零）
  const lastInit = Number(brain.mind?.lastInitiativeAt ?? 0);
  const sinceInit = lastInit ? (now - lastInit) / HOUR : 999;
  const pick = list
    .map((c) => {
      const idleDays = lastTalkAt(brain, c.who) ? (now - lastTalkAt(brain, c.who)) / 86400000 : 7;
      const freshness = Math.min(2.5, idleDays * 0.35);
      const repeat = sinceInit < 6 ? 0.55 : 1;
      return { ...c, score: (c.weight + freshness) * repeat };
    })
    .sort((a, b) => b.score - a.score)[0];

  // 为什么现在想：挂着的事优先，其次是想念/无聊
  const pending = (brain.memory?.expectations ?? []).find((e) => norm(e?.who) === pick.who && !e.done);
  const thread = (brain.memory?.threads ?? []).find((t) => norm(t?.who) === pick.who && !t.done);
  const why = pending ? '他还欠我一个说法'
    : thread ? '心里还挂着这件事'
      : social >= 0.6 ? '有点想热闹'
        : '好久没跟他说话了';

  const isOwner = owner && pick.who === owner;
  const hand = capabilities.find((c) => /send|say|message|chat|reply|私聊|发消息/i.test(String(c?.name ?? '') + ' ' + String(c?.description ?? '')));
  const thought = isOwner ? `想找${pick.who}说句话` : `想找${pick.who}聊两句`;
  const detail = pending ? String(pending.what ?? '').slice(0, 40) : '';

  return {
    who: pick.who,
    why,
    thought,
    detail,
    score: Math.min(0.95, 0.45 + Number(pick.score ?? 0) * 0.08 + social * 0.2),
    tool: hand ? hand.name : 'send_message',
    hasHand: Boolean(hand),
    at: now,
  };
}
