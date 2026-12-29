# API 边界（3.6.2）

> 由 `node scripts/check-api.mjs --write` 生成，不要手改。

共 277 个导出。

## life（20）

出生、配置、数据目录、存/取整条鱼

```
api.life.PACK_FORMAT
api.life.VERSION
api.life.birth
api.life.configure
api.life.createBrain
api.life.dataDir
api.life.dataDirSource
api.life.ensureBrain
api.life.exportBrain
api.life.forgetCache
api.life.hasBrain
api.life.importBrain
api.life.isDataDirInsidePackage
api.life.listBrains
api.life.resolveRoleCard
api.life.ensureDefaultRoleCard
api.life.roleDir
api.life.runtimeOptions
api.life.stuckOf
api.life.otherBrainRoots
```

## wake（16）

唤醒：她此刻该带什么上下文

```
api.wake.WAKE_SECTIONS
api.wake.WAKE_STABLE_SECTIONS
api.wake.brief
api.wake.coverageOf
api.wake.getBrief
api.wake.hysteresisWindow
api.wake.keywords
api.wake.normalizeEvent
api.wake.observe
api.wake.shouldObserve
api.wake.toCue
api.wake.toObservation
api.wake.wakeLayers
api.wake.wakeLine
api.wake.wakeParts
api.wake.looksLikePromptNoise
```

## persona（26）

人格卡、叙事、风格、词汇、特质

```
api.persona.BASIC_VOCAB
api.persona.PATIENCE_DELTA
api.persona.applyPatience
api.persona.defineGist
api.persona.defineTrait
api.persona.flowLevel
api.persona.flowName
api.persona.howWouldSheSpeak
api.persona.identityCheck
api.persona.importRoleCard
api.persona.guessCardName
api.persona.importVocab
api.persona.isOutburst
api.persona.lintCard
api.persona.matchUnits
api.persona.narrativeOf
api.persona.refreshNarrative
api.persona.reframe
api.persona.sampleStyle
api.persona.seedVocab
api.persona.setNarrative
api.persona.styleVector
api.persona.traitReport
api.persona.vocabOf
api.persona.wakeReply
api.persona.whimProbability
```

## memory（31）

经历、卡片、纲、归档、检索、每日结算

```
api.memory.CARD_MAX_CHARS
api.memory.CARD_THRESHOLD_CHARS
api.memory.COMPRESS_DAYS
api.memory.FORGET_DAYS
api.memory.MAX_EPISODES
api.memory.addCard
api.memory.addEpisode
api.memory.addImagination
api.memory.cardsOf
api.memory.compactNow
api.memory.currentRetriever
api.memory.episodeWindow
api.memory.importEpisodes
api.memory.listYears
api.memory.makeCard
api.memory.migrateMemory
api.memory.needsCard
api.memory.readArchive
api.memory.readAudit
api.memory.readYear
api.memory.recall
api.memory.recallDiary
api.memory.retrieve
api.memory.setEpisodeWindow
api.memory.setRetriever
api.memory.settle
api.memory.settleBrain
api.memory.shouldCompact
api.memory.touch
api.memory.touchByIds
api.memory.verifyMemory
```

## decay（10）

遗忘曲线与档位：R(t)、半衰、保鲜期、四档阈值（只算不写）

```
api.decay.TIER
api.decay.TIER_NAMES
api.decay.TIER_EDGES
api.decay.tierOf
api.decay.tierAtAge
api.decay.curveRetention
api.decay.retentionWithGrace
api.decay.retentionAt
api.decay.fitCurve
api.decay.decayPlan
```

## emotion（35）

OCC 评价、激素、心情、身体感觉、实例/变体/归纳、E1~E4

```
api.emotion.LABELS
api.emotion.PROTOTYPES
api.emotion.RADIUS
api.emotion.RAW_FEELINGS
api.emotion.STAGE
api.emotion.appraise
api.emotion.comfort
api.emotion.describeSensation
api.emotion.emotionDistance
api.emotion.explainMood
api.emotion.feel
api.emotion.internalFeel
api.emotion.induceEmotion
api.emotion.labelEmotion
api.emotion.learnEmotion
api.emotion.moodBaseline
api.emotion.moodToward
api.emotion.reappraise
api.emotion.speak
api.emotion.speakEmotion
api.emotion.stageOf
api.emotion.syncMood
api.emotion.whyFeel
api.emotion.proposeEmotion
api.emotion.confirmEmotionProposal
api.emotion.rejectEmotionProposal
api.emotion.emotionProposalOf
api.emotion.addEmotionInstance
api.emotion.recordEmotionVariant
api.emotion.emotionSplitCandidates
api.emotion.emotionValidity
api.emotion.emotionValidityOf
api.emotion.emotionComparePads
api.emotion.emotionCompareLine
api.emotion.temperamentState
```

## expression（6）

情绪表达层：PAD → 脸/声音怎么摆（只读投影，不写脑）

```
api.expression.EXPRESSION_VERSION
api.expression.EXPRESSION_PROVIDERS
api.expression.FACES
api.expression.expressionOf
api.expression.expressionProject
api.expression.expressionProviders
```

## relation（15）

关系、恩情、恩怨、期待、惦记

```
api.relation.answer
api.relation.answerItem
api.relation.clearAbsent
api.relation.clearAbsentFor
api.relation.expectFrom
api.relation.forgivePersonById
api.relation.fulfillFrom
api.relation.grudges
api.relation.inbox
api.relation.markAbsent
api.relation.markAbsentFor
api.relation.pendingOf
api.relation.questions
api.relation.settlePending
api.relation.settleThread
```

## body（18）

身体能力、权限、动作执行

```
api.body.AdbDriver
api.body.BODY_KINDS
api.body.BODY_PROFILES
api.body.CAPABILITY
api.body.DesktopDriver
api.body.DryDriver
api.body.bodyLine
api.body.bodyScores
api.body.canDo
api.body.chooseBody
api.body.createBody
api.body.driverFor
api.body.execAction
api.body.hasCapability
api.body.recordAction
api.body.requestUninstall
api.body.setBody
api.body.tryBody
```

## mind（23）

念头、动机、计划、意图、回怼

```
api.mind.actOnThought
api.mind.actionableThought
api.mind.approveWant
api.mind.attribute
api.mind.canActNow
api.mind.decide
api.mind.decisionOf
api.mind.finishPlanFor
api.mind.intentOf
api.mind.listPlans
api.mind.listWants
api.mind.mindOf
api.mind.nextPlan
api.mind.pulse
api.mind.retortFor
api.mind.retortOutcome
api.mind.startPlan
api.mind.thoughtDone
api.mind.thoughtDropped
api.mind.thoughts
api.mind.wantCapability
api.mind.whatDoYouWant
api.mind.willSheReply
```

## thinking（16）

经验、原则、冷启动、迁移、主动发起、概念

```
api.thinking.absorbColdStartFor
api.thinking.askSomeone
api.thinking.askWhat
api.thinking.coldStartFor
api.thinking.conceptList
api.thinking.induceWord
api.thinking.initiativeFor
api.thinking.learnNewConcept
api.thinking.learnTurn
api.thinking.learnWord
api.thinking.migrateFor
api.thinking.noteThinkingOutcome
api.thinking.reviewFor
api.thinking.thinkAbout
api.thinking.thinkFor
api.thinking.thinkingOf
```

## calendar（3）

鱼脑里的时间、节日、用户教的意义

```
api.calendar.calendarToday
api.calendar.forgetCalendar
api.calendar.teachCalendar
```

## apps（24）

平台记忆、口味、看过什么、回过谁

```
api.apps.AFFINITY
api.apps.APP_AFFINITY
api.apps.SEEN_MAX
api.apps.appMemory
api.apps.appSummary
api.apps.appTaste
api.apps.browseAndRecord
api.apps.chooseApp
api.apps.chooseContent
api.apps.compareInKind
api.apps.effectiveTaste
api.apps.interactionsOf
api.apps.nudgeTraits
api.apps.pickApp
api.apps.pickContent
api.apps.priorTaste
api.apps.recordAppAction
api.apps.recordAppSeen
api.apps.recordSeen
api.apps.recallApp
api.apps.seenBefore
api.apps.similarSeen
api.apps.tasteOf
api.apps.trialResult
```

## snapshot（17）

快照、日记、迁移、脑包

```
api.snapshot.diaryDigest
api.snapshot.diaryDir
api.snapshot.diaryPath
api.snapshot.exportPack
api.snapshot.importDiary
api.snapshot.importPack
api.snapshot.listDiary
api.snapshot.listSnapshots
api.snapshot.migrateAll
api.snapshot.pruneSnapshots
api.snapshot.readDiary
api.snapshot.restoreBrain
api.snapshot.snapshot
api.snapshot.snapshotBrain
api.snapshot.writeDiary
api.snapshot.SNAPSHOT_KEEP_PER_FAMILY
api.snapshot.SNAPSHOT_KEEP_TOTAL
```

## virtue（3）

德行：六轴、德行账、漂移（她做不做得出来）

```
api.virtue.virtueState
api.virtue.virtueDeed
api.virtue.virtueDrift
```

## fantasy（5）

幻想推演：先演一遍、挂起、对账、白日梦（她大概会怎么做）

```
api.fantasy.fantasyRun
api.fantasy.fantasyCommit
api.fantasy.fantasySettle
api.fantasy.fantasyDream
api.fantasy.fantasyReport
```

## imagination（3）

自我想象：自己虚构/走神/胡思乱想（不进真实记忆）

```
api.imagination.selfImagine
api.imagination.selfImagineLine
api.imagination.selfImagineState
```

## starmap（4）

星图彩蛋

```
api.starmap.starMapUse
api.starmap.starmapHeard
api.starmap.starmapOpen
api.starmap.starmapStatus
```

## adapters（2）

平台适配器工具

```
api.adapters.createBridgeAdapter
api.adapters.dedupeKey
```
