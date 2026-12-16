/**
 * V2 检查模块注册表。
 *
 * 首页共 21 个模块，顺序固定：
 *   00  全部检查
 *   01  糖尿病检查
 *   02  青光眼检查
 *   03~20  待定模块 A ~ R（病症与模型尚未确定，先用字母占位）
 *
 * 模块进度用 status 表示：
 *   ready   —— 模型已接入，可真实推理
 *   pending —— 待定占位，名称/病症/模型确定后在此替换
 * 注意：模块不定义「二分类 / 五分级」之类的算法类型，一个检查背后可能是
 * 多个模型串联或并联的复合流程，具体子模型输出由结果数据中的 outputs 描述。
 *
 * 后续替换占位模块只需改本文件（id、abbr、name、category、结果文案），
 * 首页、模块页、全部检查步骤均自动跟随，不要随意为占位模块编造病症名。
 */

export const ALL_ID = 'all'

const READY_MODULES = [
  {
    id: 'diabetes',
    no: 1,
    abbr: 'DR',
    name: '糖尿病检查',
    en: 'Diabetic Retinopathy',
    category: '视网膜血管',
    kind: 'check',
    kindText: '专项分析',
    status: 'ready',
    gradeLabels: [
      '无明显糖尿病视网膜病变',
      '轻度非增殖期',
      '中度非增殖期',
      '重度非增殖期',
      '增殖期'
    ],
    gradeShort: ['0 级　无 DR', '1 级　轻度', '2 级　中度', '3 级　重度', '4 级　增殖期'],
    gradeAdvice: [
      '未见明显糖网改变，按常规周期复查即可',
      '建议 12 个月后复查眼底',
      '建议 6 个月后复查，同时控制血糖与血压',
      '建议 3 个月内复查，评估是否需要干预',
      '建议尽快转诊眼科，评估光凝或抗 VEGF 治疗'
    ]
  },
  {
    id: 'glaucoma',
    no: 2,
    abbr: 'GLAU',
    name: '青光眼检查',
    en: 'Glaucoma',
    category: '视神经',
    kind: 'check',
    kindText: '专项分析',
    status: 'ready',
    negativeLabel: '未见青光眼性改变',
    suspectLabel: '疑似青光眼',
    negativeAdvice: '未见明显青光眼性改变，建议定期复查眼压与眼底',
    suspectAdvice: '建议补充眼压、视野及视神经 OCT 检查，尽快眼科就诊'
  }
]

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')
const PLACEHOLDER_COUNT = 21 - 1 - READY_MODULES.length // 21 个模块去掉全部检查与已接入模块

const PLACEHOLDER_MODULES = LETTERS.slice(0, PLACEHOLDER_COUNT).map((letter, i) => ({
  id: `slot-${letter.toLowerCase()}`,
  no: READY_MODULES.length + 1 + i,
  abbr: letter,
  name: `模块 ${letter}`,
  en: '',
  category: '待定',
  kind: 'placeholder',
  kindText: '待定模块',
  status: 'pending'
}))

export const DISEASE_MODULES = [...READY_MODULES, ...PLACEHOLDER_MODULES]

export const MODULES = [
  {
    id: ALL_ID,
    no: 0,
    abbr: 'ALL',
    name: '全部检查',
    en: 'Full Screening',
    category: '综合筛查',
    kind: 'all',
    kindText: '逐项分析并汇总',
    status: 'ready',
    brief: `一次上传，依次完成已接入病症模块的分析，汇总输出所有可疑病症`
  },
  ...DISEASE_MODULES
]

const MODULE_MAP = new Map(MODULES.map((m) => [m.id, m]))

export function getModule(id) {
  return MODULE_MAP.get(id) || null
}

export const READY_COUNT = DISEASE_MODULES.filter((m) => m.status === 'ready').length
export const PENDING_COUNT = DISEASE_MODULES.length - READY_COUNT
