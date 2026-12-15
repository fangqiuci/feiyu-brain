// 秘密脱敏：聊天里出现的 token 不该进记忆、年档、人物事件。
//
// 这里只做“看起来像凭据”的字符串替换；宁可多遮一点，也不要把
// npm_/ghp_ 之类的东西写进 brain、年档、memoryV2 的 events。

const SECRET_RE = /(?:npm_[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{20,})/g;

export function redactSecrets(value) {
  const s = String(value ?? '');
  if (!s) return s;
  return s.replace(SECRET_RE, '[已脱敏]');
}

export function hasSecrets(value) {
  SECRET_RE.lastIndex = 0;
  return SECRET_RE.test(String(value ?? ''));
}

// 每次调用重置 lastIndex（如果以后改成带 g 的 test，这里也安全）
export function redactDeep(value) {
  if (typeof value === 'string') return redactSecrets(value);
  if (Array.isArray(value)) return value.map(redactDeep);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = redactDeep(v);
    return out;
  }
  return value;
}

export { SECRET_RE };
