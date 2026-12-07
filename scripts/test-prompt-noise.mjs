// prompt 噪音过滤回归：DSH 包装文本不能当经历/重要样本。
import assert from 'node:assert/strict';
import { looksLikePromptNoise } from '../index.js';

const yes = [
  '好，你已经了解了   现在再看我给你的问题截图',
  '你把修复这块 压缩包给我  我让已经出现这个问题的用户，直接打补丁即可',
  '【当前时间】2026/12/7 06:17',
  '【脑内状态｜以下不是用户发言】',
  '【当前角色】辞辞',
];
const no = [
  '今天被领导骂了',
  '这条鱼还没有角色卡，先给我建一张',
  '我想看会儿视频',
  '正常用户说话，今天有点累',
];
for (const t of yes) assert.equal(looksLikePromptNoise(t), true, '漏判噪音：' + t);
for (const t of no) assert.equal(looksLikePromptNoise(t), false, '误判正常话：' + t);
console.log('PASS prompt noise filter');
