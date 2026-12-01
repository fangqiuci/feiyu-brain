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
export function judgeApology(text = '') {
  const t = String(text ?? '').trim();
  if (!t) return { isApology: false, sincerity: 0, perceived: '说不准', reason: '没说话' };
  if (!SINCERE.test(t)) {
    // 「行行行都是我错行了吧」——也算在道歉，只是很假
    if (PHRASE.test(t) && /(错|抱歉|对不)/.test(t)) {
      return { isApology: true, sincerity: 0.1, perceived: '敷衍', reason: '带着"行行行/随便"这类口气' };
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

  s = Math.max(0, Math.min(1, s));
  const perceived = s >= 0.6 ? '真诚' : s < 0.3 ? '敷衍' : '说不准';
  return { isApology: true, sincerity: Number(s.toFixed(3)), perceived, reason: why.join('、') };
}

/** 拿到诚意后，这笔账怎么变 */
export function apologyEffect(level, judge) {
  const lv = Number(level) || 0;
  if (judge.perceived === '真诚') return { level: lv * 0.45, effect: '降 55%' };
  if (judge.perceived === '敷衍') return { level: Math.min(1, lv * 1.1), effect: '反升 10%（这算道歉？）' };
  return { level: lv * 0.9, effect: '几乎没动，她拿不准' };
}
