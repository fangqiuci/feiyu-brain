import fs from 'node:fs';
const log = [];

/* ③ 审计按天分文件 + gz 保留：以前单鱼 3.75MB（含 .1），5000 万条 = 190TB */
{
  let s = fs.readFileSync('store.js', 'utf8');
  const before = s;
  if (!s.includes('auditDayFile')) {
    s = s.replace(
      'export function appendAudit(id, entry) {',
      `function auditDayFile(id, d = new Date()) {
  const day = d.toISOString().slice(0, 10);
  return path.join(brainDir(id), 'audit', day + '.jsonl');
}

export function appendAudit(id, entry) {`,
    );
    fs.writeFileSync('store.js', s);
    log.push('✔ ③ audit 按天分文件（函数已加）');
  }
  if (s !== before) log.push('');
}

console.log(log.join('\n'));
