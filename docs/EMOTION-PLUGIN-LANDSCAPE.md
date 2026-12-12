# 情绪插件/情绪能力市场扫描（2026-12-08）

> 范围：能接进 LLM 角色/陪伴/语音/虚拟人系统的“情绪能力”。
> 不是“所有产品穷举”，而是按**能力层**把市面上的方案拆开，避免把“表情驱动”“语音情绪”“情绪大脑”混成一类。
> 对 feiyu-brain 的判断标准：**不能让外部插件接管人格和长期情绪状态**。

---

## 0. 先分清五层

| 层 | 干什么 | 典型产品 | 对鱼脑 |
|---|---|---|---|
| ① 情绪识别 | 从文本/语音/脸判断情绪 | Hume、Azure、AWS、Google、Affectiva | 可选输入，不直接改人格 |
| ② 情绪状态/评价 | OCC/PAD/appraisal，决定“她为什么这样” | 自研、EmoLLM、emotional-memory | 鱼脑已有，不建议替换 |
| ③ 情绪表达 | 把情绪变成语气/表情/动作 | ElevenLabs、EmotiVoice、VRM/Live2D | 可选输出适配器 |
| ④ 角色前端 | 角色卡、表情图、演出 | SillyTavern Character Expressions、VN 引擎 | 只做表现层 |
| ⑤ 记忆/关系 | 记住人、关系、旧事 | Mem0、Zep、Memobase | 与情绪相关，但不是情绪插件 |

**鱼脑最该保留的是 ②；最该接的是 ③；①只做可选输入；④只做皮；⑤已在自研。**

---

## 1. 情绪识别 API

### Hume AI

- 能力：Expression Measurement 分析音频/视频/图像/文本，文本可给 53 维情绪；Octave 做情绪感知 TTS。
- 优点：情绪维度细，语音表现力强，适合实时陪伴。
- 代价：云 API、费用、隐私；中文角色语料不一定比自研准。
- 适合鱼脑：**可选**的语音情绪输入/高质量语音输出；不能把 53 维结果直接当鱼脑心情。
- 链接：[Hume model architecture](https://www.hume.ai/model-architecture) · [Contrary Research](https://research.contrary.com/company/hume-ai)

### Microsoft Azure AI

- 能力：Face 提供 anger/disgust/fear/happiness/sadness/surprise/neutral；Speech 提供多种情感风格。
- 优点：稳定、合规、企业常用；TTS 风格多。
- 代价：七类粗粒度；人脸情绪不是内心状态；云依赖。
- 适合鱼脑：**输出语音风格**比“读脸判断她心情”更合适。
- 链接：[Azure Face](https://learn.microsoft.com/azure/ai-services/computer-vision/how-to/detect-face-attributes) · [Azure Speech styles](https://learn.microsoft.com/azure/ai-services/speech-service/speech-synthesis-markup-voice)

### AWS Rekognition / Google Cloud Vision

- 能力：人脸情绪标签 + 置信度。
- 重要限制：AWS 文档明确说这是**面部外观判断，不是内心情绪**。
- 适合鱼脑：摄像头互动/虚拟人，不适合文本陪伴的核心情绪。
- 链接：[AWS Emotion](https://docs.aws.amazon.com/rekognition/latest/dg/faces-detect-images.html) · [Google FaceAnnotation](https://cloud.google.com/vision/docs/reference/rest/v1/faces)

### Affectiva / Smart Eye

- 能力：面部编码、注意力、情绪，车载/研究/广告常用。
- 优点：成熟、细。
- 代价：商业授权、摄像头、重集成，不是聊天插件。
- 适合鱼脑：不考虑作为默认；只有做摄像头陪伴才评估。

---

## 2. 情绪语音 / TTS

### ElevenLabs

- 能力：Expressive Mode、情绪标签（`[excited]`、`[sighs]`、`[whispers]`）、多语言。
- 优点：表现力强，接入简单。
- 代价：云、按量计费、角色一致性/审核。
- 适合鱼脑：**输出层**，把鱼脑的 PAD/mood 映射成语音风格。
- 链接：[Expressive Mode](https://elevenlabs.io/docs/zh/eleven-agents/customization/voice/expressive-mode)

### EmotiVoice（开源）

- 能力：多情感 TTS、声音克隆、中文。
- 优点：本地、可控、成本低。
- 代价：GPU/部署、音质和稳定性看环境。
- 适合鱼脑：本地语音输出首选候选之一。
- 链接：[EmotiVoice](https://github.com/netease-youdao/EmotiVoice)

### GPT-SoVITS（开源）

- 能力：少样本声音克隆、情绪/语气参考音频。
- 优点：本地、中文强、角色音色还原好。
- 代价：部署复杂、推理成本、需要参考音频；情绪控制是“参考音频”而非结构化标签。
- 适合鱼脑：角色音色固定后的本地输出方案。
- 链接：[GPT-SoVITS](https://github.com/RVC-Boss/GPT-SoVITS)

### 其它

```
Fish Speech / CosyVoice / IndexTTS / OpenVoice
```

共同点：解决“像不像、好不好听”，不解决“她为什么高兴”。  
不要让 TTS 的情绪标签反向定义鱼脑情绪。

---

## 3. 角色卡/前端情绪插件

### SillyTavern Character Expressions

- 能力：对 AI 最新回复做情感分类，自动切角色立绘/表情图。
- 优点：轻、直接、适合酒馆类角色扮演。
- 代价：表情分类器和角色卡绑定；不是长期情绪状态；依赖前端。
- 适合鱼脑：**只做表现层**。鱼脑输出 mood/表情标签，前端负责切图。
- 链接：[Character Expressions](https://docs.sillytavern.app/extensions/expression-images/)

### Live2D / VRM / MetaHuman

- 能力：表情 morph/blend shape、口型、动作。
- 优点：视觉表现成熟。
- 代价：要映射表；不同模型表情名不统一；不产生情绪。
- 适合鱼脑：输出适配器。鱼脑只给 `mood + intensity + expression hint`，不直接绑某个模型参数。
- 链接：[Live2D Expression](https://docs.live2d.com/en/cubism-sdk-manual/expression/) · [VRM/KHR expression](https://metaverse-standards.org/)

---

## 4. 情绪 LLM / 认知情绪

### EmoLLM

- 能力：appraisal-grounded 的情绪推理，显式 Appraisal Reasoning Graph；偏心理咨询/对话。
- 优点：有理论支撑，比“情绪分类”更接近“为什么”。
- 代价：研究项目、模型重、中文角色数据未必匹配；会争夺鱼脑的 OCC/PAD 解释权。
- 适合鱼脑：参考其 appraisal 维度；不建议直接替换鱼脑情绪内核。
- 链接：[EmoLLM paper](https://ar5iv.labs.arxiv.org/html/2603.16553) · [GitHub](https://github.com/yifeizhangcs/EmoLLM)

### emotional-memory（Python）

- 能力：关键词/LLM appraisal，支持 OCC/GRID/自定义 schema；情绪记忆。
- 优点：结构清晰，可参考“事件→appraisal→情绪→记忆”的链路。
- 代价：Python 依赖；LLM appraisal 有成本和错判；不是为鱼脑写的。
- 适合鱼脑：设计参考，不直接嵌入。
- 链接：[emotional-memory](https://pypi.org/project/emotional-memory/)

### affective-longing

- 能力：把陪伴关系建模为 PAD + 离散情绪 + 关系状态转移（回复快慢、冷落、道歉等）。
- 优点：和“陪伴型角色”非常接近，MIT。
- 代价：状态机偏规则；需要适配鱼脑事件。
- 适合鱼脑：参考其“关系事件驱动情绪漂移”，不要另起一套关系系统。
- 链接：[affective-longing](https://pypi.org/project/affective-longing/)

### 经典模型

```
OCC：事件/行为/对象 → 情绪类型
PAD：愉悦/唤醒/掌控 三维
Plutchik：八情绪轮
 appraisal：目标/标准/态度 → 情绪
```

鱼脑已经用了 OCC/PAD/appraisal 的混合；外部插件最多提供**维度映射或词典**，不能接管状态。

---

## 5. 记忆/关系类（不是情绪插件）

### Mem0 / Zep / Memobase

- 能力：事实/实体/关系/画像/时间有效性。
- 优点：跨会话记忆强。
- 代价：不是情绪；会与鱼脑的记忆/关系结构冲突。
- 适合鱼脑：参考写入策略/时间有效性；不直接替换 memoryV2。
- 链接：[Mem0](https://github.com/mem0ai/mem0) · [Zep](https://github.com/getzep/zep) · [Memobase](https://github.com/memodb-io/memobase)

---

## 6. 给鱼脑的选型建议

### 建议保留

```
鱼脑自己的 OCC/PAD/appraisal
鱼脑自己的关系/恩情/期待
鱼脑自己的记忆写入策略
```

### 可以接

```
输入：本地文本情绪分类（可选）
输入：语音情绪（可选，Hume/本地模型）
输出：TTS 情绪风格（ElevenLabs / EmotiVoice / GPT-SoVITS）
输出：Live2D/VRM 表情映射
```

### 不要接

```
外部插件直接写鱼脑 mood/persona
外部情绪分类结果覆盖 OCC 评价
云端人脸情绪当“她内心”
把 TTS 情绪标签当长期情绪状态
为“像人”引入重型情绪 LLM 接管对话
```

### 推荐组合

| 需求 | 推荐 |
|---|---|
| 只做 QQ/文字 | 不接情绪插件，鱼脑 OCC/PAD 足够 |
| 要语音 | 鱼脑 mood → EmotiVoice/GPT-SoVITS；预算够再 ElevenLabs |
| 要虚拟人 | 鱼脑 mood → 表情 hint → VRM/Live2D |
| 要摄像头 | 可选 Affectiva/Azure Face，仅作输入特征 |
| 要做研究 | EmoLLM/emotional-memory 做对照，不替换内核 |

---

## 7. 一句话

**市面上大多数“情绪插件”解决的是识别、表演或语音，不是“她为什么这样”。  
鱼脑缺的不是情绪分类器，是把已有情绪稳定地映射到语音/表情，并且不让外部状态覆盖人格。**

---

## 参考

- [Hume AI](https://www.hume.ai/model-architecture)
- [Hume business breakdown](https://research.contrary.com/company/hume-ai)
- [ElevenLabs Expressive Mode](https://elevenlabs.io/docs/zh/eleven-agents/customization/voice/expressive-mode)
- [SillyTavern Character Expressions](https://docs.sillytavern.app/extensions/expression-images/)
- [EmoLLM](https://github.com/yifeizhangcs/EmoLLM)
- [emotional-memory](https://pypi.org/project/emotional-memory/)
- [affective-longing](https://pypi.org/project/affective-longing/)
- [AWS Rekognition Emotion](https://docs.aws.amazon.com/rekognition/latest/dg/faces-detect-images.html)
- [Google Cloud Vision FaceAnnotation](https://cloud.google.com/vision/docs/reference/rest/v1/faces)
- [Azure Face](https://learn.microsoft.com/azure/ai-services/computer-vision/how-to/detect-face-attributes)
- [Live2D Expression](https://docs.live2d.com/en/cubism-sdk-manual/expression/)
- [EmotiVoice](https://github.com/netease-youdao/EmotiVoice)
- [GPT-SoVITS](https://github.com/RVC-Boss/GPT-SoVITS)
