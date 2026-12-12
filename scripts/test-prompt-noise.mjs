// prompt 噪音过滤回归：DSH 包装文本不能当经历/重要样本。
import assert from 'node:assert/strict';
import { looksLikePromptNoise } from '../index.js';

const yes = [
  '好，你已经了解了   现在再看我给你的问题截图，这段很长很长很长很长很长很长，确实是宿主灌进来的整段提示词',
  '你把修复这块 压缩包给我  我让已经出现这个问题的用户，直接打补丁即可，这段足够长所以算噪音',
  '【当前时间】2026/12/7 06:17',
  '【脑内状态｜以下不是用户发言】',
  '【当前角色】辞辞，这条是宿主注入的完整角色设定，长度超过四十个字，按系统块处理',
];
const no = [
  '今天被领导骂了',
  '这条鱼还没有角色卡，先给我建一张',
  '我想看会儿视频',
  '正常用户说话，今天有点累',
  // 用户引用一句话，不是宿主注入：宁可放过噪音，也不能吞掉真话
  '【当前时间】这个词是什么意思？',
  '【当前角色】怎么改啊，我想换个卡',
];
for (const t of yes) assert.equal(looksLikePromptNoise(t), true, '漏判噪音：' + t);
for (const t of no) assert.equal(looksLikePromptNoise(t), false, '误判正常话：' + t);
console.log('PASS prompt noise filter');
