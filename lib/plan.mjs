// 计划：把"想做的事"拆成几步，每步做完再想下一步。
//
// 1.7 之前她只会"想做一件事"，不会"想做一串事"。
// 刷抖音不是一次调用，是：打开 → 划 → 看 → 决定 → 再划 → 停。
//
// 所以这里给一个最小的循环：
//   start  → 出第一步
//   next   → 拿到这一步的结果，决定下一步 / 停
//   finish → 收尾，把这一轮记成一段经历

import { listCapabilities, hasCapability } from './capabilities.mjs';
import { chooseActions } from '../core/act.js';

/** 会对外说话/花钱/不可逆的动作 —— 仅用于标记，不在这里拦截；宿主自己的权限系统负责拦。 */
const DANGER_RE = /(send|post|publish|delete|remove|pay|purchase|buy|submit|upload|comment|reply|dm|follow|block|transfer)/i;
const READ_RE = /open|scroll|search|list|get|read|browse|view|feed|timeline/i;

const MAX_STEPS = 8;

/** 从目标里猜出"这串事大概长什么样" */
function templateFor(goal) {
  const g = String(goal ?? '');
  if (/刷|看|浏览|逛|feed|browse/.test(g)) return 'browse';
  if (/私信|回|回复|消息|dm|reply/.test(g)) return 'reply';
  if (/查|搜|找|search|find/.test(g)) return 'search';
  return 'generic';
}

function pickCap(names, re) {
  return names.find((n) => re.test(n)) ?? null;
}

/**
 * 开一个计划。
 *
 * @param {object} brain
 * @param {object} o
 * @param {string} o.goal           她想干什么（"刷一会儿抖音"）
 * @param {string} [o.platform]     哪个平台
 * @param {number} [o.maxSteps]
 */
/** 动作写全名就照用，写简称就拼能力名前缀（能力表仍只有一条） */
const toolOf = (s, capName) => {
  const raw = typeof s === 'string' ? s : (s?.tool ?? '');
  if (!raw) return '';
  return String(raw).includes('_') ? raw : `${capName}_${raw}`;
};

/**
 * goal 里有没有点名这个能力（名字 / 标签 / 关键词）。
 * 只有一个能力、但 goal 说的是别的事（"听会儿歌" vs 只会刷视频），不能硬塞给它。
 */
/** 能力动作：字符串或对象都认（{tool}/{action}/{name}/{args}） */
function actionOf(x) {
  if (typeof x === 'string') return { tool: x, args: {}, note: '' };
  if (x && typeof x === 'object') {
    const tool = String(x.tool ?? x.action ?? x.name ?? '').trim();
    if (!tool) return null;
    return { tool, args: x.args ?? {}, note: String(x.note ?? x.label ?? '') };
  }
  return null;
}

function mentionsGoal(goal, cap) {
  const g = String(goal ?? '');
  if (!g) return false;
  const words = [
    ...String(cap?.name ?? '').split(/[\s,_-]+/),
    ...String(cap?.label ?? '').split(/[\s,，、/]+/),
    ...(Array.isArray(cap?.keywords) ? cap.keywords : []),
  ].map((x) => String(x).trim()).filter((x) => x.length >= 2);
  const gl = String(goal ?? '').toLowerCase();
  return words.some((w) => gl.includes(String(w).toLowerCase()));
}

export function makePlan(brain, { goal = '', platform = '', maxSteps = MAX_STEPS, steps: stepsOverride = null } = {}) {
  // 宿主当场给的步骤优先（feiyu_plan start 传 steps 时走这里）
  if (Array.isArray(stepsOverride) && stepsOverride.length) {
    const list = stepsOverride
      .map((x) => (typeof x === 'string' ? { tool: x } : x))
      .filter((x) => x && x.tool)
      .slice(0, maxSteps)
      .map((s2) => ({ tool: String(s2.tool), args: s2.args ?? {}, note: s2.note ?? s2.label ?? '', expect: s2.expect ?? '', danger: DANGER_RE.test(String(s2.tool)), approved: false }));
    if (list.length) {
      return {
        ok: true,
        plan: { id: 'plan_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6), goal, platform, steps: list, cursor: 0, history: [], startedAt: Date.now(), status: 'running' },
        text: '拆成 ' + list.length + ' 步（宿主当场给的）：\n' + list.map((x, i) => (i + 1) + '. ' + (x.note || x.tool)).join('\n'),
      };
    }
  }

  const names = listCapabilities().map((c) => c.name);
  if (!names.length) {
    return { ok: false, code: 'E_NO_CAPABILITY', text: '宿主还没注册任何能力，我不知道能做什么。' };
  }

  // A：宿主声明过步骤的，优先用它的（比内置模板准）
  const declared = (() => {
    const all = listCapabilities().filter((x) => (Array.isArray(x.actions) && x.actions.length) || (Array.isArray(x.steps) && x.steps.length));
    if (!all.length) return null;
    const g = String(goal ?? '').toLowerCase();
    const p = String(platform ?? '').toLowerCase();

    // 指定了 platform：只认那一个，认不到就别硬用别人
    if (p) return all.find((x) => x.name.toLowerCase().includes(p)) ?? null;

    // 目标里点名了哪个能力就用哪个；都没点名时，不再"拿第一个"——交给模板
    return all.find((x) => (
      g.includes(x.name.toLowerCase())
      || (x.label && g.includes(String(x.label).toLowerCase()))
      || (Array.isArray(x.tags) && x.tags.some((t) => g.includes(String(t).toLowerCase())))
    )) ?? (all.length === 1 && mentionsGoal(goal, all[0]) ? all[0] : null);
  })();
  if (declared) {
    // 她挑动作：有 actions 就按此刻心情挑，没有就照 steps 演
    const actList = Array.isArray(declared.actions) ? declared.actions.map(actionOf).filter(Boolean) : [];
    const picked = actList.length
      ? chooseActions(actList.map((a) => a.tool), { mood: brain?.affect ?? {}, dims: brain?.need?.dims ?? {} })
        .map((tool) => actList.find((a) => a.tool === tool) ?? { tool, args: {}, note: '' })
      : declared.steps;
    const steps2 = picked
      .filter((s) => s && (typeof s === 'string' || typeof s === 'object'))
      .slice(0, maxSteps)
      .map((s) => {
      const tool = toolOf(s, declared.name);
      return {
        tool,
        args: typeof s === 'string' ? {} : (s?.args ?? {}),
        note: typeof s === 'string' ? '' : (s?.note ?? s?.label ?? ''),
        expect: typeof s === 'string' ? '' : (s?.expect ?? ''),
        danger: DANGER_RE.test(tool),
      };
      });
    if (!steps2.length) return { ok: false, code: 'E_EMPTY_STEPS', text: '宿主说要分几步，但没给出有效步骤。' };
    return {
      ok: true,
      plan: { id: "plan_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6), goal, platform, steps: steps2, cursor: 0, history: [], startedAt: Date.now(), status: "running" },
      text: '拆成 ' + steps2.length + ' 步（宿主给的）：\n' + steps2.map((s, k) => (k + 1) + '. ' + (s.note || s.tool)).join('\n'),
    };
  }

  // 走不到 declared 说明：没有能力被 goal 点名。
  // 这时如果 goal 说得挺具体（听歌、打车、买药），就别拿手里唯一的能力硬凑。
  const SPECIFIC = /(听|歌|音乐|电影|剧|外卖|打车|地图|导航|买|购|药|快递|学习|上课|作业)/;
  if (SPECIFIC.test(String(goal ?? ''))) {
    return {
      ok: false,
      code: 'E_NO_STEPS',
      text: '你想的是「' + goal + '」，但我手里没有对应的能力 —— 别拿别的凑数。让宿主注册它，或者你在 feiyu_capability 里写清 steps。',
    };
  }

  const kind = templateFor(goal);
  const open = pickCap(names, /open|launch|start/i);
  const scroll = pickCap(names, /scroll|next|swipe|feed/i);
  const search = pickCap(names, /search|lookup/i);
  const send = pickCap(names, /send|reply|message|dm/i);
  const comment = pickCap(names, /comment|like|share|post/i);

  const steps = [];
  const push = (tool, args = {}, note = '', expect = '') => {
    if (!tool) return;
    steps.push({
      tool,
      args,
      note,
      expect,
      danger: DANGER_RE.test(tool),
    });
  };

  if (kind === 'browse') {
    if (!open && !scroll) {
      // 宿主给的是普通动作名（open/scroll），但能力表里只有一根「刷视频」
      const cap = listCapabilities().find((c) => (Array.isArray(c.actions) && c.actions.length) || (Array.isArray(c.steps) && c.steps.length));
      if (cap) {
        const acts = Array.isArray(cap.actions) ? cap.actions.map(actionOf).filter(Boolean) : [];
        if (acts.length) {
          for (const one of chooseActions(acts.map((a) => a.tool), { mood: brain?.affect ?? {}, dims: brain?.need?.dims ?? {} }).slice(0, maxSteps)) {
            push(toolOf(one, cap.name), {}, '打开看看');
          }
        } else {
          for (const one of cap.steps.slice(0, maxSteps)) {
            const a = actionOf(one);
            if (a) push(toolOf(a.tool, cap.name), a.args ?? {}, a.note || '先做第一步');
          }
        }
      }
    } else {
      push(open, { platform }, '打开看看');
      for (let i = 0; i < Math.min(5, maxSteps - 2); i += 1) {
        push(scroll, {}, `划第 ${i + 1} 条`, '返回这一条是什么（文字描述）');
      }
      push(comment, { text: '' }, '如果看到特别喜欢的，说一句', '她自己说，不需要批准');
    }
  } else if (kind === 'reply') {
    push(send, { text: '' }, '回一句', 'text 由模型按她的人设填');
  } else if (kind === 'search') {
    push(search, { q: goal }, '先查一下');
  } else if (kind === 'generic') {
    // 目标很空（"随便看看"）：只有一个能力时可以用它，但必须真的是泛泛的说法
    const cap = listCapabilities().find((c) => Array.isArray(c.actions) && c.actions.length);
    if (cap && listCapabilities().length === 1) {
      for (const one of chooseActions(cap.actions, { mood: brain?.affect ?? {}, dims: brain?.need?.dims ?? {} }).slice(0, maxSteps)) {
        push(toolOf(one, cap.name), {}, '先做第一步');
      }
    }
  }

  if (!steps.length) {
    return { ok: false, code: 'E_NO_STEPS', text: '宿主没声明步骤，我也不知道这件事该怎么拆——请在 feiyu_capability 的 steps 里写动作（如 [\'open\',\'scroll\']）。' };
  }

  return {
    ok: true,
    plan: {
      id: `plan_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      goal,
      platform,
      kind,
      steps: steps.slice(0, maxSteps),
      cursor: 0,
      history: [],
      status: 'running',
      startedAt: Date.now(),
    },
    text: `拆成 ${steps.length} 步：${steps.map((s) => s.tool).join(' → ')}`,
  };
}

/**
 * 走下一步。
 *
 * @param {object} plan
 * @param {object} feedback  { ok, result, text } —— 上一步发生了什么
 */
export function stepPlan(plan, feedback = {}) {
  if (!plan) return { ok: false, code: 'E_NO_PLAN' };
  if (plan.status !== 'running') return { ok: false, code: 'E_PLAN_DONE', text: '这个计划已经结束了' };

  if (feedback && (feedback.result !== undefined || feedback.ok !== undefined)) {
    plan.history.push({
      index: plan.cursor,
      step: plan.steps[plan.cursor]?.tool ?? '?',
      ok: feedback.ok !== false,
      result: String(feedback.result ?? feedback.text ?? '').slice(0, 300),
      at: Date.now(),
    });
    plan.cursor += 1;
  }

  if (plan.cursor >= plan.steps.length) {
    plan.status = 'done';
    return { ok: true, done: true, text: '这一轮做完了。', history: plan.history };
  }

  const step = plan.steps[plan.cursor];

  // 审批闸已取消（产品决定）：点赞/评论/分享/下单/删除都由她自己决定。
  // 宿主若要拦，在自己工具的实现里拦，不要指望这里返回 needsApproval。

  return { ok: true, done: false, step, text: `下一步：${step.tool}${step.note ? `（${step.note}）` : ''}` };
}

/** 记录一步的执行结果（审批闸已取消，这里只推进计划） */
export function finishPlan(plan, { outcome = '' } = {}) {
  if (!plan) return null;
  plan.status = 'done';
  const did = plan.history.map((h) => h.step).join('→');
  return {
    who: 'myself',
    what: `我自己${plan.goal}：${did}${outcome ? `；${outcome}` : ''}`.slice(0, 120),
    via: 'plan',
    valence: 0.3,
    intensity: 0.4,
  };
}
