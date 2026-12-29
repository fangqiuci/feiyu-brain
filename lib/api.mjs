// 公开 API 的边界：217 个导出按域分组。
// index.js 仍是组合根；这里只负责"哪些东西属于哪一层"。
import * as B from '../index.js';

export const GROUPS = {
  life: [
    'PACK_FORMAT', 'VERSION', 'birth', 'configure', 'createBrain', 'dataDir', 'dataDirSource',
    'ensureBrain', 'exportBrain', 'forgetCache', 'hasBrain', 'importBrain', 'isDataDirInsidePackage',
    'listBrains', 'resolveRoleCard', 'ensureDefaultRoleCard', 'roleDir', 'runtimeOptions', 'stuckOf',
    'otherBrainRoots',
  ],
  wake: [
    'WAKE_SECTIONS', 'WAKE_STABLE_SECTIONS', 'brief', 'coverageOf', 'getBrief', 'hysteresisWindow', 'keywords',
    'normalizeEvent', 'observe',
    'shouldObserve', 'toCue', 'toObservation', 'wakeLayers', 'wakeLine', 'wakeParts',
    'looksLikePromptNoise',
  ],
  persona: [
    'BASIC_VOCAB', 'PATIENCE_DELTA', 'applyPatience', 'defineGist', 'defineTrait',
    'flowLevel', 'flowName', 'howWouldSheSpeak', 'identityCheck', 'importRoleCard', 'guessCardName',
    'importVocab', 'isOutburst', 'lintCard', 'matchUnits', 'narrativeOf', 'refreshNarrative',
    'reframe', 'sampleStyle', 'seedVocab', 'setNarrative', 'styleVector', 'traitReport',
    'vocabOf', 'wakeReply', 'whimProbability',
  ],
  memory: [
    'CARD_MAX_CHARS', 'CARD_THRESHOLD_CHARS', 'COMPRESS_DAYS', 'FORGET_DAYS', 'MAX_EPISODES',
    'addCard', 'addEpisode', 'addImagination', 'cardsOf', 'compactNow', 'currentRetriever',
    'episodeWindow', 'importEpisodes', 'listYears', 'makeCard', 'migrateMemory', 'needsCard',
    'readArchive', 'readAudit', 'readYear', 'recall', 'recallDiary', 'retrieve',
    'setEpisodeWindow', 'setRetriever', 'settle', 'settleBrain', 'shouldCompact', 'touch',
    'touchByIds', 'verifyMemory',
  ],
  decay: [
    'TIER', 'TIER_NAMES', 'TIER_EDGES', 'tierOf', 'tierAtAge', 'curveRetention',
    'retentionWithGrace', 'retentionAt', 'fitCurve', 'decayPlan',
  ],
  emotion: [
    'LABELS', 'PROTOTYPES', 'RADIUS', 'RAW_FEELINGS', 'STAGE', 'appraise', 'comfort',
    'describeSensation', 'emotionDistance', 'explainMood', 'feel', 'internalFeel', 'induceEmotion',
    'labelEmotion', 'learnEmotion', 'moodBaseline', 'moodToward', 'reappraise', 'speak',
    'speakEmotion', 'stageOf', 'syncMood', 'whyFeel',
    'proposeEmotion', 'confirmEmotionProposal', 'rejectEmotionProposal', 'emotionProposalOf',
    // 阶段三：实例 → 归纳；变体；E1~E4
    'addEmotionInstance', 'recordEmotionVariant', 'emotionSplitCandidates',
    'emotionValidity', 'emotionValidityOf', 'emotionComparePads', 'emotionCompareLine',
    'temperamentState',
  ],
  expression: [
    'EXPRESSION_VERSION', 'EXPRESSION_PROVIDERS', 'FACES',
    'expressionOf', 'expressionProject', 'expressionProviders',
  ],
  relation: [
    'answer', 'answerItem', 'clearAbsent', 'clearAbsentFor', 'expectFrom', 'forgivePersonById',
    'fulfillFrom', 'grudges', 'inbox', 'markAbsent', 'markAbsentFor', 'pendingOf', 'questions',
    'settlePending', 'settleThread',
  ],
  body: [
    'AdbDriver', 'BODY_KINDS', 'BODY_PROFILES', 'CAPABILITY', 'DesktopDriver', 'DryDriver',
    'bodyLine', 'bodyScores', 'canDo', 'chooseBody', 'createBody', 'driverFor', 'execAction',
    'hasCapability', 'recordAction', 'requestUninstall', 'setBody', 'tryBody',
  ],
  mind: [
    'actOnThought', 'actionableThought', 'approveWant', 'attribute', 'canActNow', 'decide', 'decisionOf', 'finishPlanFor', 'intentOf',
    'listPlans', 'listWants', 'mindOf', 'nextPlan', 'pulse', 'retortFor', 'retortOutcome',
    'startPlan', 'thoughtDone', 'thoughtDropped', 'thoughts', 'wantCapability',
    'whatDoYouWant', 'willSheReply',
  ],
  thinking: [
    'absorbColdStartFor', 'askSomeone', 'askWhat', 'coldStartFor', 'conceptList',
    'induceWord', 'initiativeFor', 'learnNewConcept', 'learnTurn', 'learnWord', 'migrateFor',
    'noteThinkingOutcome', 'reviewFor', 'thinkAbout', 'thinkFor', 'thinkingOf',
  ],
  calendar: [
    'calendarToday', 'forgetCalendar', 'teachCalendar',
  ],
  apps: [
    'AFFINITY', 'APP_AFFINITY', 'SEEN_MAX', 'appMemory', 'appSummary', 'appTaste',
    'browseAndRecord', 'chooseApp', 'chooseContent', 'compareInKind', 'effectiveTaste',
    'interactionsOf', 'nudgeTraits', 'pickApp', 'pickContent', 'priorTaste', 'recordAppAction',
    'recordAppSeen', 'recordSeen', 'recallApp', 'seenBefore', 'similarSeen', 'tasteOf',
    'trialResult',
  ],
  snapshot: [
    'diaryDigest', 'diaryDir', 'diaryPath', 'exportPack', 'importDiary', 'importPack',
    'listDiary', 'listSnapshots', 'migrateAll', 'pruneSnapshots', 'readDiary', 'restoreBrain', 'snapshot',
    'snapshotBrain', 'writeDiary', 'SNAPSHOT_KEEP_PER_FAMILY', 'SNAPSHOT_KEEP_TOTAL',
  ],
  virtue: ['virtueState', 'virtueDeed', 'virtueDrift'],
  fantasy: ['fantasyRun', 'fantasyCommit', 'fantasySettle', 'fantasyDream', 'fantasyReport'],
  imagination: ['selfImagine', 'selfImagineLine', 'selfImagineState'],
  starmap: ['starMapUse', 'starmapHeard', 'starmapOpen', 'starmapStatus'],
  adapters: ['createBridgeAdapter', 'dedupeKey'],
};

export const GROUP_DESCRIPTIONS = {
  life: '出生、配置、数据目录、存/取整条鱼',
  wake: '唤醒：她此刻该带什么上下文',
  persona: '人格卡、叙事、风格、词汇、特质',
  memory: '经历、卡片、纲、归档、检索、每日结算',
  decay: '遗忘曲线与档位：R(t)、半衰、保鲜期、四档阈值（只算不写）',
  emotion: 'OCC 评价、激素、心情、身体感觉、实例/变体/归纳、E1~E4',
  expression: '情绪表达层：PAD → 脸/声音怎么摆（只读投影，不写脑）',
  relation: '关系、恩情、恩怨、期待、惦记',
  body: '身体能力、权限、动作执行',
  mind: '念头、动机、计划、意图、回怼',
  thinking: '经验、原则、冷启动、迁移、主动发起、概念',
  calendar: '鱼脑里的时间、节日、用户教的意义',
  apps: '平台记忆、口味、看过什么、回过谁',
  snapshot: '快照、日记、迁移、脑包',
  virtue: '德行：六轴、德行账、漂移（她做不做得出来）',
  fantasy: '幻想推演：先演一遍、挂起、对账、白日梦（她大概会怎么做）',
  imagination: '自我想象：自己虚构/走神/胡思乱想（不进真实记忆）',
  starmap: '星图彩蛋',
  adapters: '平台适配器工具',
};

/** 按域取函数：api.thinking.learnTurn(...) */
export const api = Object.fromEntries(
  Object.entries(GROUPS).map(([group, names]) => [
    group,
    Object.fromEntries(names.map((n) => [n, B[n]])),
  ]),
);

export const FLAT = Object.keys(B).sort();

export function groupOf(name) {
  for (const [group, names] of Object.entries(GROUPS)) if (names.includes(name)) return group;
  return null;
}
