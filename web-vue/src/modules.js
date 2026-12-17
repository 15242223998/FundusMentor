/**
 * V2 检查模块注册表。
 *
 * 首页结构固定：
 *   00  全部检查（总入口，逻辑不变）
 *   01~17  单病种检查模块
 *
 * 每个病种模块可带 children（细分检查项）：
 *   - children.length >= 2：进入模块后可选择某一细分项单独检查，
 *     也可执行「本模块全部检查」——依次分析全部细分项并汇总可疑项；
 *   - children.length <= 1：视为独立分类，直接对模块自身（或其唯一检查项）做单项检查。
 *
 * 模块字段：id / no / abbr / name / en / spec（分类说明）/ profile（演示算法档位）/ children。
 * 细分项字段：id（全局唯一）/ name，可选 suspectLabel、negativeLabel、suspectAdvice、
 * negativeAdvice 用于覆盖演示结论文案；profile 目前用于糖尿病视网膜病变的五分级演示。
 *
 * 注意：模块不定义「二分类 / 五分级」之类的算法类型，一个检查背后可能是
 * 多个模型串联或并联的复合流程，具体子模型输出由结果数据中的 outputs 描述；
 * 模型接入以细分检查项（checks）为最小粒度。
 */

export const ALL_ID = 'all'

const MODULE_DEFS = [
  {
    id: 'diabetes',
    no: 1,
    abbr: 'DR',
    name: '糖尿病视网膜病变',
    en: 'Diabetic Retinopathy',
    spec: '含黄斑受累亚型',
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
    ],
    children: [
      { id: 'dr-retinopathy', name: '糖尿病视网膜病变', profile: 'dr-grading' },
      {
        id: 'dr-maculopathy',
        name: '糖尿病黄斑病变',
        suspectLabel: '可疑糖尿病黄斑病变',
        negativeLabel: '未见糖尿病黄斑病变征象',
        suspectAdvice: '影像提示糖尿病黄斑病变可能，建议结合 OCT 检查并眼科就诊',
        negativeAdvice: '未见明显糖尿病黄斑病变征象，建议定期复查眼底'
      }
    ]
  },
  {
    id: 'glaucoma',
    no: 2,
    abbr: 'GON',
    name: '青光眼相关视神经病变',
    en: 'Glaucomatous Optic Neuropathy',
    spec: '含疑似病例',
    children: [
      {
        id: 'poag',
        name: '原发性开角型青光眼',
        suspectLabel: '疑似原发性开角型青光眼',
        negativeLabel: '未见原发性开角型青光眼征象',
        suspectAdvice: '建议补充眼压、视野及视神经 OCT 检查，尽快眼科就诊',
        negativeAdvice: '未见明显原发性开角型青光眼征象，建议定期复查眼压与眼底'
      },
      {
        id: 'glaucoma-suspect',
        name: '青光眼疑似',
        suspectLabel: '青光眼疑似',
        negativeLabel: '未见青光眼可疑征象',
        suspectAdvice: '影像提示可疑青光眼性改变，建议补充眼压、视野及视神经 OCT 检查',
        negativeAdvice: '未见明显青光眼可疑征象，建议定期复查眼压与眼底'
      }
    ]
  },
  {
    id: 'optic-atrophy',
    no: 3,
    abbr: 'OA',
    name: '视神经萎缩',
    en: 'Optic Atrophy',
    spec: '独立分类'
  },
  {
    id: 'papilledema',
    no: 4,
    abbr: 'PE',
    name: '视神经乳头水肿',
    en: 'Papilledema',
    spec: '独立分类'
  },
  {
    id: 'amd',
    no: 5,
    abbr: 'AMD',
    name: '年龄相关性黄斑变性',
    en: 'AMD',
    spec: '干性 / 湿性分型',
    children: [
      { id: 'amd-dry', name: '干性年龄相关性黄斑变性' },
      { id: 'amd-wet', name: '湿性年龄相关性黄斑变性' }
    ]
  },
  {
    id: 'erm',
    no: 6,
    abbr: 'ERM',
    name: '黄斑前膜',
    en: 'ERM',
    spec: '独立分类'
  },
  {
    id: 'macular-hole',
    no: 7,
    abbr: 'MH',
    name: '全层黄斑裂孔',
    en: 'Macular Hole',
    spec: '独立分类'
  },
  {
    id: 'rvo',
    no: 8,
    abbr: 'RVO',
    name: '视网膜静脉阻塞',
    en: 'RVO',
    spec: '按阻塞部位分型',
    children: [
      { id: 'crvo', name: '视网膜中央静脉阻塞（CRVO）' },
      { id: 'brvo', name: '视网膜分支静脉阻塞（BRVO）' },
      { id: 'hrvo', name: '半侧视网膜静脉阻塞' }
    ]
  },
  {
    id: 'rao',
    no: 9,
    abbr: 'RAO',
    name: '视网膜动脉阻塞',
    en: 'RAO',
    spec: '含血管相关亚型',
    children: [
      { id: 'crao', name: '视网膜中央动脉阻塞（CRAO）' },
      { id: 'brao', name: '视网膜分支动脉阻塞（BRAO）' },
      { id: 'retinal-aneurysm', name: '视网膜动脉瘤' }
    ]
  },
  {
    id: 'hypertensive',
    no: 10,
    abbr: 'HTN',
    name: '高血压性视网膜病变',
    en: 'Hypertensive Retinopathy',
    spec: '含严重程度分型',
    children: [
      { id: 'hypertensive-retinopathy', name: '高血压性视网膜病变' },
      { id: 'malignant-hypertensive', name: '恶性高血压性视网膜病变' }
    ]
  },
  {
    id: 'myopia',
    no: 11,
    abbr: 'PM',
    name: '病理性近视与周边视网膜病变',
    en: 'Pathological Myopia',
    spec: '含黄斑与周边变性表型',
    children: [
      { id: 'pathological-myopia', name: '病理性近视' },
      { id: 'myopic-maculopathy', name: '近视性黄斑病变' },
      { id: 'lattice-degeneration', name: '视网膜格子样变性' },
      { id: 'snail-track', name: '蜗牛迹样变性' },
      { id: 'paving-stone', name: '铺路石样变性' },
      { id: 'peripheral-degeneration', name: '视网膜周边变性' },
      { id: 'retinal-tear', name: '视网膜裂孔' },
      { id: 'retinal-fissure', name: '视网膜裂隙' }
    ]
  },
  {
    id: 'retinal-detachment',
    no: 12,
    abbr: 'RD',
    name: '视网膜脱离',
    en: 'Retinal Detachment',
    spec: '按发病机制分型',
    children: [
      { id: 'rhegmatogenous', name: '孔源性视网膜脱离' },
      { id: 'tractional', name: '牵拉性视网膜脱离' },
      { id: 'exudative', name: '渗出性视网膜脱离' }
    ]
  },
  {
    id: 'retinal-dystrophy',
    no: 13,
    abbr: 'RP',
    name: '视网膜色素变性相关表型',
    en: 'Retinal Dystrophy Phenotype',
    spec: '含结晶样营养不良亚型',
    children: [
      { id: 'rp', name: '视网膜色素变性（RP）' },
      { id: 'bietti', name: 'Bietti 结晶样视网膜营养不良' }
    ]
  },
  {
    id: 'optic-disc-dysplasia',
    no: 14,
    abbr: 'ODD',
    name: '视盘发育异常',
    en: 'Optic Disc Dysplasia',
    spec: '',
    children: [
      { id: 'optic-nerve-hypoplasia', name: '视神经发育不良' },
      { id: 'optic-disc-coloboma', name: '视盘缺损' },
      { id: 'optic-pit', name: '视盘小凹' },
      { id: 'disc-dysplasia', name: '视盘发育异常' }
    ]
  },
  {
    id: 'choroidal-tumors',
    no: 15,
    abbr: 'CHT',
    name: '脉络膜病变与眼内肿瘤',
    en: 'Choroidal Lesions & Intraocular Tumors',
    spec: '',
    children: [
      { id: 'choroidal-nevus', name: '脉络膜痣' },
      { id: 'choroidal-osteoma', name: '脉络膜骨瘤' },
      { id: 'retinoblastoma', name: '视网膜母细胞瘤' }
    ]
  },
  {
    id: 'congenital-fundus',
    no: 16,
    abbr: 'CFD',
    name: '先天性眼底发育异常',
    en: 'Congenital Fundus Abnormalities',
    spec: '',
    children: [
      { id: 'fundus-coloboma', name: '眼底缺损' },
      { id: 'morning-glory', name: '牵牛花综合征' },
      { id: 'congenital-vascular', name: '先天性视网膜血管异常' }
    ]
  },
  {
    id: 'vitreous',
    no: 17,
    abbr: 'VD',
    name: '玻璃体疾病',
    en: 'Vitreous Diseases',
    spec: '',
    children: [{ id: 'vitreous-hemorrhage', name: '玻璃体出血' }]
  }
]

function pad2(n) {
  return String(n).padStart(2, '0')
}

const DISEASE_MODULES = MODULE_DEFS.map((def) => {
  const children = def.children || []
  const group = children.length >= 2
  const checks = children.length
    ? children.map((c, i) => ({
        ...c,
        moduleId: def.id,
        abbr: `${pad2(def.no)}-${i + 1}`
      }))
    : [
        {
          id: def.id,
          moduleId: def.id,
          name: def.name,
          abbr: def.abbr,
          profile: def.profile || ''
        }
      ]
  return {
    ...def,
    children,
    checks,
    group,
    kind: 'check',
    kindText: def.spec || (group ? `${children.length} 个细分项` : '独立分类'),
    status: 'ready'
  }
})

export { DISEASE_MODULES }

export const TOTAL_COUNT = DISEASE_MODULES.length
export const SUBTYPE_COUNT = DISEASE_MODULES.reduce((a, m) => a + m.checks.length, 0)
export const GROUP_COUNT = DISEASE_MODULES.filter((m) => m.group).length
export const STANDALONE_COUNT = TOTAL_COUNT - GROUP_COUNT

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
    checks: [],
    group: false,
    brief: `一次上传，依次完成全部 ${TOTAL_COUNT} 个检查模块的分析，汇总输出所有可疑病症`
  },
  ...DISEASE_MODULES
]

const MODULE_MAP = new Map(MODULES.map((m) => [m.id, m]))

export function getModule(id) {
  return MODULE_MAP.get(id) || null
}
