// 她自己挑动作。
//
// 宿主声明"这个 App 我会这几手"：actions: ['open','scroll','like','comment','share']
// 她不照着剧本演，按此刻心情挑几手：
//
//   烦、想躲      → open + scroll（自己待着）
//   高兴、想说话  → open + search + comment
//   无聊到极点    → open + scroll + like + share
//
// 规则只有一条：**open 永远先开**，其余按意愿权重挑。

const OPEN_RE = /^(open|launch|start|enter)$/i;

/** 每个动作"什么心情下更想用" */
const PREF = {
  scroll: (m, d) => 0.55 + 0.25 * (1 - m.valence) + 0.2 * d.stimulation,
  like: (m) => 0.45 + 0.4 * Math.max(0, m.valence) + 0.2 * m.arousal,
  comment: (m, d) => 0.25 + 0.55 * Math.max(0, m.valence) + 0.3 * d.social,
  share: (m) => 0.2 + 0.5 * Math.max(0, m.valence) + 0.2 * m.arousal,
  follow: (m, d) => 0.15 + 0.5 * Math.max(0, m.valence) + 0.3 * d.social,
  save: () => 0.3 + 0.2 * 0,
  search: (m, d) => 0.3 + 0.45 * d.learn + 0.2 * m.arousal,
  buy: (m, d) => 0.1 + 0.4 * d.consume,
  order: (m, d) => 0.1 + 0.4 * d.consume,
  delete: (m) => 0.05 + 0.2 * (1 - Math.max(0, m.valence)),
};

const def = (m, d) => 0.3 + 0.2 * (d.stimulation ?? 0) + 0.2 * (d.social ?? 0);

/**
 * @param {string[]} actions 宿主声明的动作集
 * @param {object} o
 * @param {{valence:number, arousal:number}} [o.mood]
 * @param {object} [o.dims] 六轴（stimulation/social/learn/consume…）
 * @param {number} [o.max]  最多挑几个（不含 open）
 * @param {number} [o.r]    随机数（测试可注入）
 */
export function chooseActions(actions, { mood = {}, dims = {}, max = 3, r = Math.random } = {}) {
  const list = (Array.isArray(actions) ? actions : []).map((a) => String(a)).filter(Boolean);
  if (!list.length) return [];

  const open = list.find((a) => OPEN_RE.test(a));
  const rest = list.filter((a) => a !== open);

  const m = { valence: Number(mood.valence ?? 0), arousal: Number(mood.arousal ?? 0.3) };
  const d = {
    stimulation: Number(dims.stimulation ?? 0.5),
    social: Number(dims.social ?? 0.4),
    learn: Number(dims.learn ?? 0.3),
    consume: Number(dims.consume ?? 0.3),
  };

  const picked = rest
    .map((a) => {
      const key = a.replace(/^.*_/, '').toLowerCase();
      const w = (PREF[key] ?? def)(m, d);
      return { a, w: Math.max(0.02, w) * (0.75 + r() * 0.5) };
    })
    .sort((x, y) => y.w - x.w)
    .slice(0, Math.max(0, max))
    .map((x) => x.a);

  // 心情差的时候，取消对外动作（不想被人看见）
  const outgoing = /like|comment|share|follow|post|publish/i;
  const quiet = m.valence < -0.25;
  const final = quiet ? picked.filter((a) => !outgoing.test(a)) : picked;

  return [...(open ? [open] : []), ...final];
}
