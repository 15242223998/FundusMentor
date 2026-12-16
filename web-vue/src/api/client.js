/**
 * 后端接口封装（V2 界面阶段）。
 *
 * 说明：V2 的真实推理后端尚未接入，本文件目前用前端演示引擎模拟
 * 「提交 → 轮询 → 完成」的任务流程，接口形态与 v1 保持一致，便于后续替换：
 *   submitSingle(moduleId, file) -> task_id
 *   submitAll(file)              -> task_id
 *   pollTask(taskId,{onTick})    -> 最终任务对象
 *   listRecords(moduleId)        -> 该模块的本次会话记录
 * 全部请求落为内存结构（刷新/关闭即清空），与 v1「无数据库、任务仅存内存」一致。
 */
import { DISEASE_MODULES, getModule } from '../modules'

// ---------- 工具 ----------

const clone = (o) => JSON.parse(JSON.stringify(o))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const uid = (p) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

function hashStr(s) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** 0~1 的确定性伪随机，同一文件名 + 模块得到同一结果 */
function rnd(key) {
  return (hashStr(key) % 100000) / 100000
}

// ---------- 演示引擎内存 ----------

const state = {
  tasks: new Map(),
  records: [] // 最新在前
}

// ---------- 文件校验（对应后端上传前的扩展名/体积检查） ----------

function validateFile(file) {
  const fail = (msg) => {
    const err = new Error(msg)
    err.rejected = true
    throw err
  }
  if (!file) fail('未选择影像文件')
  if (!/\.(jpe?g|png|bmp|tiff?)$/i.test(file.name) && !String(file.type).startsWith('image/')) {
    fail('仅支持 JPG / PNG / BMP / TIF 格式的眼底影像')
  }
  if (file.size > 20 * 1024 * 1024) fail('影像文件超过 20 MB，请压缩后重试')
}

// ---------- 演示热力图：在原图上叠加一块高响应区 ----------

function makeHeatmap(srcUrl, seed) {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      try {
        const size = 512
        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size
        const ctx = canvas.getContext('2d')
        ctx.fillStyle = '#101418'
        ctx.fillRect(0, 0, size, size)

        const scale = Math.min(size / img.width, size / img.height)
        const w = img.width * scale
        const h = img.height * scale
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h)

        const hsh = hashStr(seed)
        const centers = [
          [0.36 + ((hsh % 29) / 100), 0.38 + (((hsh >>> 7) % 26) / 100), 0.24, 0.62],
          [0.40 + (((hsh >>> 13) % 22) / 100), 0.42 + (((hsh >>> 17) % 20) / 100), 0.13, 0.5]
        ]
        ctx.globalCompositeOperation = 'lighter'
        for (const [cx, cy, rad, alpha] of centers) {
          const g = ctx.createRadialGradient(cx * size, cy * size, 0, cx * size, cy * size, rad * size)
          g.addColorStop(0, `rgba(255, 64, 24, ${alpha})`)
          g.addColorStop(0.5, `rgba(255, 150, 40, ${alpha * 0.45})`)
          g.addColorStop(1, 'rgba(255, 190, 60, 0)')
          ctx.fillStyle = g
          ctx.fillRect(0, 0, size, size)
        }
        ctx.globalCompositeOperation = 'source-over'
        resolve(canvas.toDataURL('image/jpeg', 0.86))
      } catch (e) {
        resolve(srcUrl)
      }
    }
    img.onerror = () => resolve(srcUrl)
    img.src = srcUrl
  })
}

// ---------- 演示结果生成 ----------
//
// 结果结构与具体模型类型无关，统一为：
//   verdict —— 面向患者的最终结论（徽章、标题、建议、置信度、是否可疑）
//   outputs —— 参与结论的子模型输出列表（数量与名称随模块而定）
// 模块内部无论是单模型、二分类+分级复合，还是多个模型投票，都只需往
// outputs 里追加条目，界面按通用结构渲染，不再把模块写死成某种分类类型。

function makeVerdict(o) {
  return {
    tone: o.tone || 'g0',
    badge: String(o.badge ?? ''),
    badgeUnit: o.badgeUnit || '',
    kicker: o.kicker || '检查结论',
    title: o.title || '',
    advice: o.advice || '',
    confidence: o.confidence,
    positive: Boolean(o.positive),
    levelText: o.levelText || '',
    chip: o.chip || '',
    summary: o.summary || o.title || ''
  }
}

/** 糖尿病检查：演示级联流程（筛查模型 + 分级模型） */
function buildDiabetesResult(mod, fileName) {
  const key = `${mod.id}|${fileName}`

  // 级联一：0 与 1~4 的二分类筛查（这里用演示概率模拟）
  const gateP = 0.04 + rnd(`${key}|gate`) * 0.92
  const gateNeg = gateP < 0.5
  const gateOutput = {
    key: 'gate',
    title: '筛查模型',
    note: '0 与 1~4 区分',
    items: [
      { label: '无病变（0 级）', value: 1 - gateP, tone: 'g0' },
      { label: '疑有病变（1~4 级）', value: gateP, tone: 'g3' }
    ]
  }

  // 级联二：0~4 级严重程度分级
  let grade
  if (gateNeg) {
    grade = 0
  } else {
    const pool = [1, 2, 3]
    grade = pool[hashStr(`${key}|grade`) % pool.length]
  }
  const top = grade === 0 ? 0.82 + rnd(`${key}|top0`) * 0.14 : 0.68 + rnd(`${key}|top`) * 0.24
  const weights = []
  let sum = 0
  for (let i = 0; i < 5; i++) {
    if (i === grade) {
      weights.push(0)
      continue
    }
    const w = 0.2 + rnd(`${key}|p${i}`)
    weights.push(w)
    sum += w
  }
  const probs = weights.map((w, i) => (i === grade ? top : (w / sum) * (1 - top)))
  const gradingOutput = {
    key: 'grading',
    title: '分级模型',
    note: '0 ~ 4 级严重程度',
    items: mod.gradeShort.map((label, i) => ({ label, value: probs[i], tone: `g${i}` }))
  }

  // 综合结论：筛查判定无病变时直接落 0 级，否则以分级模型结果为准
  const finalGrade = grade
  const confidence = gateNeg ? 1 - gateP : top
  const positive = finalGrade > 0
  let levelText = ''
  if (finalGrade >= 3) levelText = '高度可疑'
  else if (finalGrade === 2) levelText = '可疑'
  else if (finalGrade === 1) levelText = '需关注'

  return {
    verdict: makeVerdict({
      tone: `g${finalGrade}`,
      badge: finalGrade,
      badgeUnit: '级',
      kicker: '综合结论',
      title: mod.gradeLabels[finalGrade],
      advice: mod.gradeAdvice[finalGrade],
      confidence,
      positive,
      levelText,
      chip: `${finalGrade} 级`,
      summary: `${finalGrade} 级 · ${mod.gradeLabels[finalGrade]}`
    }),
    outputs: [gateOutput, gradingOutput]
  }
}

/** 青光眼检查：演示单模型筛查 */
function buildGlaucomaResult(mod, fileName) {
  const key = `${mod.id}|${fileName}`
  const pPos = 0.08 + rnd(`${key}|pos`) * 0.72
  const positive = pPos >= 0.5
  const confidence = positive ? pPos : 1 - pPos

  let tone = 'g0'
  let levelText = ''
  let badge = '阴性'
  if (positive) {
    badge = '可疑'
    if (pPos >= 0.8) {
      tone = 'g4'
      levelText = '高度可疑'
    } else if (pPos >= 0.65) {
      tone = 'g3'
      levelText = '可疑'
    } else {
      tone = 'g2'
      levelText = '需关注'
    }
  }

  return {
    verdict: makeVerdict({
      tone,
      badge,
      kicker: '筛查结论',
      title: positive ? mod.suspectLabel : mod.negativeLabel,
      advice: positive ? mod.suspectAdvice : mod.negativeAdvice,
      confidence,
      positive,
      levelText: levelText || '未见异常',
      chip: positive ? '可疑' : '阴性',
      summary: positive ? mod.suspectLabel : mod.negativeLabel
    }),
    outputs: [
      {
        key: 'screen',
        title: '筛查模型',
        note: '阴性 / 可疑阳性',
        items: [
          { label: '未见异常', value: 1 - pPos, tone: 'g0' },
          { label: '可疑阳性', value: pPos, tone: positive ? tone : 'g0' }
        ]
      }
    ]
  }
}

const DEMO_BUILDERS = {
  diabetes: buildDiabetesResult,
  glaucoma: buildGlaucomaResult
}

function buildResult(mod, fileName) {
  const builder = DEMO_BUILDERS[mod.id]
  return builder ? builder(mod, fileName) : null
}

// ---------- 单模块任务 ----------

export async function submitSingle(moduleId, file) {
  validateFile(file)
  const mod = getModule(moduleId)
  if (!mod || mod.kind === 'placeholder' || mod.kind === 'all') {
    const err = new Error('该模块尚未接入')
    err.rejected = false
    throw err
  }

  const task = {
    id: uid('t'),
    kind: 'single',
    moduleId,
    fileName: file.name,
    originalUrl: URL.createObjectURL(file),
    heatmapUrl: '',
    status: 'pending',
    createdAt: new Date().toISOString(),
    costMs: 0,
    result: null
  }
  state.tasks.set(task.id, task)

  ;(async () => {
    try {
      await sleep(120)
      task.status = 'running'
      const wait = 760 + Math.round(rnd(`${moduleId}|${file.name}|cost`) * 520)
      await sleep(wait)
      const result = buildResult(mod, file.name)
      const heatmapUrl = await makeHeatmap(task.originalUrl, `${moduleId}|${file.name}`)
      task.result = result
      task.heatmapUrl = heatmapUrl
      task.costMs = wait + 120
      task.status = 'success'
      state.records.unshift(task)
    } catch (e) {
      task.status = 'failed'
      task.error = e.message || '演示推理异常'
    }
  })()

  return task.id
}

// ---------- 全部检查任务 ----------

export async function submitAll(file) {
  validateFile(file)

  const task = {
    id: uid('f'),
    kind: 'all',
    moduleId: 'all',
    fileName: file.name,
    originalUrl: URL.createObjectURL(file),
    status: 'pending',
    createdAt: new Date().toISOString(),
    costMs: 0,
    analyzedDone: 0,
    steps: DISEASE_MODULES.map((m) => ({
      moduleId: m.id,
      name: m.name,
      abbr: m.abbr,
      status: m.status === 'ready' ? 'pending' : 'skipped',
      costMs: 0,
      result: null
    })),
    result: null
  }
  state.tasks.set(task.id, task)

  ;(async () => {
    try {
      await sleep(150)
      task.status = 'running'

      for (const step of task.steps) {
        if (step.status === 'skipped') continue
        const mod = getModule(step.moduleId)
        step.status = 'running'
        const wait = 780 + Math.round(rnd(`${step.moduleId}|${file.name}|t`) * 460)
        await sleep(wait)
        const result = buildResult(mod, file.name)
        step.result = result
        step.costMs = wait
        task.costMs += wait
        step.status = 'done'
        task.analyzedDone += 1
      }

      // 只为检出的可疑病症生成热力图，避免一次检查占用过多内存
      const positiveSteps = task.steps.filter(
        (s) => s.status === 'done' && s.result && s.result.verdict && s.result.verdict.positive
      )
      await Promise.all(
        positiveSteps.map(async (s) => {
          s.heatmapUrl = await makeHeatmap(task.originalUrl, `${s.moduleId}|${file.name}`)
        })
      )

      task.result = buildAllSummary(task.steps)
      task.status = 'success'
      state.records.unshift(task)
    } catch (e) {
      task.status = 'failed'
      task.error = e.message || '演示推理异常'
    }
  })()

  return task.id
}

function buildAllSummary(steps) {
  const findings = []
  const negatives = []
  const skipped = []

  for (const s of steps) {
    if (s.status === 'skipped') {
      skipped.push({ moduleId: s.moduleId, name: s.name, abbr: s.abbr })
      continue
    }
    if (!s.result) continue
    const v = s.result.verdict

    if (!v.positive) {
      negatives.push({
        moduleId: s.moduleId,
        name: s.name,
        abbr: s.abbr,
        confidence: v.confidence
      })
      continue
    }

    findings.push({
      moduleId: s.moduleId,
      name: s.name,
      abbr: s.abbr,
      confidence: v.confidence,
      tone: v.tone,
      levelText: v.levelText,
      title: v.title,
      summary: v.summary,
      advice: v.advice,
      heatmapUrl: s.heatmapUrl || ''
    })
  }

  findings.sort((a, b) => b.confidence - a.confidence)

  const analyzedCount = steps.filter((s) => s.status === 'done').length
  let summaryTone = 'g0'
  if (findings.length) {
    summaryTone = findings.some((f) => f.tone === 'g4') ? 'g4' : 'g3'
  }

  return {
    totalCount: steps.length,
    analyzedCount,
    skippedCount: skipped.length,
    suspiciousCount: findings.length,
    summaryTone,
    findings,
    negatives,
    skipped
  }
}

// ---------- 查询 / 轮询 ----------

export async function getHealth() {
  return { status: 'ok', infer_mode: 'local' }
}

export function getTask(taskId) {
  const task = state.tasks.get(taskId)
  if (!task) {
    const err = new Error('任务不存在或已过期')
    err.rejected = false
    throw err
  }
  return clone(task)
}

/** 轮询任务直到 success / failed，返回最终任务对象 */
export function pollTask(taskId, { interval = 250, timeout = 120000, onTick, signal } = {}) {
  const startedAt = Date.now()

  return new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      if (signal && signal.aborted) {
        clearInterval(timer)
        reject(new Error('已取消'))
        return
      }
      try {
        const task = getTask(taskId)
        onTick && onTick(task)

        if (task.status === 'success') {
          clearInterval(timer)
          resolve(task)
        } else if (task.status === 'failed') {
          clearInterval(timer)
          reject(new Error(task.error || '分析失败'))
        } else if (Date.now() - startedAt > timeout) {
          clearInterval(timer)
          reject(new Error('分析超时'))
        }
      } catch (err) {
        clearInterval(timer)
        reject(err)
      }
    }, interval)
  })
}

/** 本次会话中某模块（全部检查传 'all'）的记录，最新在前 */
export function listRecords(moduleId) {
  return state.records.filter((r) => r.moduleId === moduleId).map(clone)
}

export function countRecords() {
  return state.records.length
}
