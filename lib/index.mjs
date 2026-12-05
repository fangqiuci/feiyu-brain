// `feiyu-brain/lib` 的公开门面。
// 以前直接指向 dsh-plugin，导致 changelog 里的 `import { chat } from 'feiyu-brain/lib'` 不通。
export * from './chat.mjs';
export * from './dsh-plugin.mjs';
