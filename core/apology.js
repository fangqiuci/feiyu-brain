// 道歉诚意判断 + 拿不准时问主人
//
// 人不会因为一句"行行行是我错"就真的消气。
// 但也不能全靠她猜——猜不准的时候，她会问。
//
// 三档：
//   真诚（≥0.6）   → 账降 55%
//   敷衍（<0.3）   → 不降反升 10%（"这算道歉？"）
//   说不准（中间） → 记一条"想问你"，等主人回答

const SINCERE = /(对不起|抱歉|我错了|是我不好|不该那样|我不该|请原谅|真的很抱歉|我道歉|原谅我)/;
const PHRASE = /(行行行|好好好|随便吧|算了|你要这么想|我也没办法|别闹了|行了吧|算我错行了吧|啧|无语)/;
const SPECIFIC = /(那天|那次|当时|我骂你|我说你|我摔|我冲你|这件事|刚才那样)/;
const VAGUE = /(如果|要是|你非要|你要是觉得|也许吧)/;

/**
 * 判断这句话是不是道歉、有多真诚。
 *
 * @returns {{ isApology:boolean, sincerity:number, perceived:'真诚'|'敷衍'|'说不准', reason:string }}
 */
export function judgeApology(text = '', { lessons = [], who = '' } = {}) {
  const t = String(text ?? '').trim();
  if (!t) return { isApology: false, sincerity: 0, perceived: '说不准', reason: '没说话' };
  // 教训库：主人说过"这不算真心"，以后同样的说法就往下压
  let lessonPenalty = 0;
  const lessonWhy = [];
  for (const L of Array.isArray(lessons) ? lessons : []) {
    const kws = Array.isArray(L?.kw) ? L.kw : [];
    const samePerson = !!(L?.who && who && L.who === who);
    const sameWords = kws.length > 0 && kws.some((k) => k && t.includes(k));
    if (!sameWords && !samePerson) continue;
    // 同样的话术：重罚；只是同一个人上次被指正过：轻罚（不是一票否决）
    // 教训会淡：超过半年的指正，罚减半；超过一年的，不再压人
    const ageDays = Math.max(0, (Date.now() - Number(L.at ?? Date.now())) / 86400000);
    if (ageDays > 365) continue;
    const decay = ageDays > 180 ? 0.5 : 1;
    const p = (sameWords ? Number(L.penalty ?? 0.35) : 0.3) * decay;
    lessonPenalty += p;
    lessonWhy.push(sameWords ? (samePerson ? '上次他对你就是这么说的' : '这种说法主人说过是假的') : '他上次的道歉被主人指正过');
  }

  if (!SINCERE.test(t)) {
    // 「行行行都是我错行了吧」——也算在道歉，只是很假
    if (PHRASE.test(t) && /(错|抱歉|对不)/.test(t)) {
      const base = Math.max(0, 0.1 - lessonPenalty);
      return {
        isApology: true,
        sincerity: Number(base.toFixed(3)),
        perceived: base < 0.3 ? '敷衍' : '说不准',
        reason: ['带着"行行行/随便"这类口气', ...lessonWhy].join('、'),
        lesson: lessonPenalty > 0,
      };
    }
    return { isApology: false, sincerity: 0, perceived: '说不准', reason: '没听出道歉的意思' };
  }

  let s = 0.55;
  const why = ['有道歉的话'];

  if (PHRASE.test(t)) { s -= 0.45; why.push('带着"行行行/随便"这种口气'); }
  if (SPECIFIC.test(t)) { s += 0.15; why.push('提到了具体那件事'); }
  if (VAGUE.test(t)) { s -= 0.2; why.push('话说得很虚（如果/要是）'); }
  if (/[！!]{2,}/.test(t) || /哼|切/.test(t)) { s -= 0.15; why.push('语气冲'); }
  if (t.length >= 12) { s += 0.05; why.push('说了不止一句'); }
  if (/(真心|真的知道|我以后不|保证|再也不会)/.test(t)) { s += 0.15; why.push('有保证'); }

  if (lessonPenalty) {
    s -= Math.min(0.6, lessonPenalty);
    why.push(...lessonWhy);
  }
  s = Math.max(0, Math.min(1, s));
  const perceived = s >= 0.6 ? '真诚' : s < 0.3 ? '敷衍' : '说不准';
  return { isApology: true, sincerity: Number(s.toFixed(3)), perceived, reason: why.join('、'), lesson: lessonPenalty > 0 };
}

/** 拿到诚意后，这笔账怎么变 */
export function apologyEffect(level, judge) {
  const lv = Number(level) || 0;
  if (judge.perceived === '真诚') return { level: lv * 0.45, effect: '降 55%' };
  if (judge.perceived === '敷衍') return { level: Math.min(1, lv * 1.1), effect: '反升 10%（这算道歉？）' };
  return { level: lv * 0.9, effect: '几乎没动，她拿不准' };
}

/** 从一句"假的道歉"里抽出关键词（用来认下次同款） */
const LESSON_STOP = /(我|你|他|她|的|了|吧|啊|呀|行|是|就|也|都|这|那|个)/g;

export function keywordOfApology(text = '') {
  const t = String(text).replace(/\s+/g, '');
  const hits = [];
  const pats = ['行行行', '好好好', '随便', '算了', '你要这么想', '我也没办法', '别闹', '行了吧', '算我错', '无语', '要不是你', '如果让你'];
  for (const p of pats) if (t.includes(p)) hits.push(p);
  if (!hits.length) {
    // 没命中固定话术：抽 2~4 字的片段
    for (const seg of t.split(/[，,。.!！?？\s]+/)) {
      const c = String(seg).replace(LESSON_STOP, '');
      if (c.length >= 2 && c.length <= 4) hits.push(c);
      if (hits.length >= 2) break;
    }
  }
  const uniq = [...new Set(hits)].slice(0, 3);
  // 「对不起 / 抱歉」这种谁都会说 —— 不能当成"话术"去惩罚别人，
  // 只能记成"这个人不可信"（只认人，不认话）
  const GENERIC = new Set(['对不起', '抱歉', '我错了', '我道歉', '原谅我']);
  if (uniq.length && uniq.every((k) => GENERIC.has(k))) return [];
  return uniq;
}

/**
 * 主人说"这不算真心" → 记成教训。
 *
 * @returns {object|null} 记下的那条
 */
export function learnApologyLesson(brain, who = '', text = '', now = Date.now()) {
  const kw = keywordOfApology(text);
  // 没有特征话术（例如就一句"对不起"）：记成"这个人不可信"，不罚别人
  if (!kw.length && !String(who ?? '').trim()) return null;
  brain.meta = brain.meta ?? {};
  brain.meta.apologyLessons = Array.isArray(brain.meta.apologyLessons) ? brain.meta.apologyLessons : [];
  const exist = brain.meta.apologyLessons.find((L) => L.who === who && String(L.kw?.join('|')) === kw.join('|'));
  if (exist) {
    exist.count = Number(exist.count ?? 1) + 1;
    exist.at = now;
    return exist;
  }
  const rec = { kw, who, penalty: kw.length ? 0.35 : 0.3, count: 1, at: now, from: '主人指正' };
  brain.meta.apologyLessons.push(rec);
  if (brain.meta.apologyLessons.length > 20) brain.meta.apologyLessons = brain.meta.apologyLessons.slice(-20);
  return rec;
}
