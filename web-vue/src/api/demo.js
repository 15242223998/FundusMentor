/**
 * 演示引擎（demo 传输层实现）。
 *
 * 仅由 ./index.js 选择调用，页面/组件一律从 './api'（index.js）导入，禁止直接引用本文件。
 * 用前端内存模拟「提交 → 轮询 → 完成」的任务流程，返回结构与 ./index.js 顶部的契约一致；
 * 全部请求落为内存结构（刷新/关闭即清空）。
 * 接入真实后端时本文件保持不动，只需切换 index.js 的传输模式。
 *
 * 三种任务：
 *   single     单个检查项（细分项或独立分类模块）—— 结果 { verdict, outputs }
 *   moduleAll  某一可细分模块的「本模块全部检查」—— steps 为各细分项，result 为模块内汇总
 *   all        总体「全部检查」（逻辑不变）—— steps 为全部检查模块，result 为全局汇总
 *
 * 开发者模式：每次分析会按阶段调用 ../devtools 的追踪函数（未开启时为空操作），
 * 用于屏幕底部实时显示模型执行进度；追踪与结果数据相互独立。
 */
import { ALL_ID, DISEASE_MODULES, getModule } from '../modules'
import { beginRun, endRun, finishStep, planSteps, startStep } from '../devtools'

// ---------- 工具 ----------

const clone = (o) => JSON.parse(JSON.stringify(o))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const uid = (p) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
const fmtPct = (v) => `${(v * 100).toFixed(1)}%`

function hashStr(s) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** 0~1 的确定性伪随机，同一键得到同一结果 */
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
//   outputs —— 参与结论的子模型输出列表（数量与名称随检查项而定）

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

/** 糖尿病视网膜病变：演示级联流程（筛查模型 + 分级模型） */
function buildDrGradingResult(module, leaf, fileName) {
  const key = `${leaf.id}|${fileName}`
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
    items: module.gradeShort.map((label, i) => ({ label, value: probs[i], tone: `g${i}` }))
  }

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
      title: module.gradeLabels[finalGrade],
      advice: module.gradeAdvice[finalGrade],
      confidence,
      positive,
      levelText,
      chip: `${finalGrade} 级`,
      summary: `${finalGrade} 级 · ${module.gradeLabels[finalGrade]}`
    }),
    outputs: [gateOutput, gradingOutput],
    trace: { gateP, grade: finalGrade, top }
  }
}

/** 通用单模型筛查演示（阴性 / 可疑阳性） */
function buildScreenResult(module, leaf, fileName) {
  const key = `${leaf.id}|${fileName}`
  const pPos = 0.08 + rnd(`${key}|pos`) * 0.72
  const positive = pPos >= 0.5
  const confidence = positive ? pPos : 1 - pPos

  let tone = 'g0'
  let levelText = '未见异常'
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

  const negLabel = leaf.negativeLabel || `未见${leaf.name}征象`
  const posLabel = leaf.suspectLabel || `可疑${leaf.name}`
  const title = positive ? posLabel : negLabel

  return {
    verdict: makeVerdict({
      tone,
      badge,
      kicker: '筛查结论',
      title,
      advice: positive
        ? leaf.suspectAdvice || `影像提示${leaf.name}相关可疑征象，建议结合临床检查并尽快眼科就诊`
        : leaf.negativeAdvice || `未见明显${leaf.name}相关异常，建议按常规周期复查`,
      confidence,
      positive,
      levelText,
      chip: positive ? '可疑' : '阴性',
      summary: title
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
    ],
    trace: { pPos, positive }
  }
}

/** 单个检查项的结果：按 profile 选择演示流程 */
function buildLeafResult(module, leaf, fileName) {
  if (leaf.profile === 'dr-grading') return buildDrGradingResult(module, leaf, fileName)
  return buildScreenResult(module, leaf, fileName)
}

/** 把可细分模块各子项的输出合并成 outputs（供模块综合结论使用） */
function flattenOutputs(module, results) {
  return results.flatMap((r, i) =>
    (r.outputs || []).map((o) => ({
      key: `${module.checks[i].id}:${o.key}`,
      title: `${module.checks[i].name} · ${o.title}`,
      note: o.note,
      items: o.items
    }))
  )
}

/** 可细分模块的模块级综合结论：取最重的阳性子项，全阴则输出阴性结论 */
function aggregateModuleResult(module, results) {
  const RANK = { g0: 0, g1: 1, g2: 2, g3: 3, g4: 4 }
  const pairs = results.map((r, i) => ({ r, leaf: module.checks[i] }))
  const pos = pairs.filter((p) => p.r.verdict.positive)
  const outputs = flattenOutputs(module, results)

  if (!pos.length) {
    const best = pairs.reduce((a, b) => (b.r.verdict.confidence > a.r.verdict.confidence ? b : a))
    const title = `未见${module.name}相关征象`
    return {
      verdict: makeVerdict({
        tone: 'g0',
        badge: '阴性',
        kicker: '模块综合结论',
        title,
        advice: `本模块 ${results.length} 个细分项均未见可疑征象，建议按常规周期复查`,
        confidence: best.r.verdict.confidence,
        positive: false,
        levelText: '未见异常',
        chip: '阴性',
        summary: title
      }),
      outputs
    }
  }

  pos.sort(
    (a, b) =>
      (RANK[b.r.verdict.tone] || 0) - (RANK[a.r.verdict.tone] || 0) ||
      b.r.verdict.confidence - a.r.verdict.confidence
  )
  const best = pos[0].r.verdict
  return {
    verdict: makeVerdict({
      tone: best.tone,
      badge: best.badge,
      badgeUnit: best.badgeUnit,
      kicker: '模块综合结论',
      title: best.title,
      advice: best.advice,
      confidence: best.confidence,
      positive: true,
      levelText: best.levelText,
      chip: best.chip,
      summary: best.summary
    }),
    outputs
  }
}

// ---------- 开发者模式：模型执行阶段 ----------
//
// 每个阶段描述「某个模型在做什么」，w 为该阶段在总耗时中的权重。
// 仅用于底部运行追踪面板：note 写入完成后的判定结果，run 为需要等待的实际异步操作
// （目前只有热力图生成）。追踪数据与结果数据相互独立。

function heatStageFor(task, seed) {
  return {
    model: '后处理',
    step: '生成热力图',
    detail: 'Grad-CAM 高响应区叠加到原图',
    note: '热力图已生成',
    w: 1.2,
    run: () => makeHeatmap(task.originalUrl, seed)
  }
}

/** 单个检查项的完整阶段（单项检查 / 本模块全部检查使用） */
function buildLeafStages(module, leaf, result, task, opts = {}) {
  if (!result || !result.trace) return []
  const needHeat = opts.heatAlways !== false || result.verdict.positive
  const heatStage = heatStageFor(task, `${leaf.id}|${task.fileName}`)

  if (leaf.profile === 'dr-grading') {
    const { gateP, grade, top } = result.trace
    const gateNeg = gateP < 0.5
    const list = [
      { model: '预处理', step: '影像解码与归一化', detail: '缩放 512×512 · RGB · 归一化', note: '输入张量就绪 1×3×512×512', w: 1.0 },
      { model: '筛查模型', step: '加载权重', detail: '0 与 1~4 级二分类门控', note: '权重已载入', w: 0.8 },
      { model: '筛查模型', step: '前向推理', detail: '输入 1×3×512×512 · CPU', note: '前向完成', w: 2.2 },
      {
        model: '筛查模型',
        step: '阈值判定',
        detail: `疑有病变概率 ${fmtPct(gateP)}`,
        note: gateNeg ? '< 50% → 判为无病变，分流 0 级' : '≥ 50% → 疑有病变，转入分级模型',
        w: 0.9
      },
      { model: '分级模型', step: '加载权重', detail: '0 ~ 4 级严重程度权重', note: '权重已载入', w: 0.8 },
      { model: '分级模型', step: '前向推理', detail: '输入 1×3×512×512 · CPU', note: '前向完成', w: 2.4 },
      {
        model: '分级模型',
        step: '输出分级概率',
        detail: 'Softmax · 0 ~ 4 级',
        note: `最可能 ${grade} 级（${fmtPct(top)}）`,
        w: 0.9
      }
    ]
    if (needHeat) list.push(heatStage)
    list.push({
      model: '结果整合',
      step: '生成综合结论',
      detail: '筛查门控 + 分级概率落级',
      note: `${grade} 级 · ${module.gradeLabels[grade]}`,
      w: 0.8
    })
    return list
  }

  const { pPos, positive } = result.trace
  const list = [
    { model: '预处理', step: '影像解码与归一化', detail: '缩放 512×512 · RGB · 归一化', note: '输入张量就绪 1×3×512×512', w: 1.0 },
    { model: '筛查模型', step: '加载权重', detail: `${leaf.name}筛查权重`, note: '权重已载入', w: 0.8 },
    { model: '筛查模型', step: '前向推理', detail: '输入 1×3×512×512 · CPU', note: '前向完成', w: 2.6 },
    {
      model: '筛查模型',
      step: '阈值判定',
      detail: `可疑阳性概率 ${fmtPct(pPos)}`,
      note: positive ? `≥ 50% → ${result.verdict.title}` : `< 50% → ${result.verdict.title}`,
      w: 1.0
    }
  ]
  if (needHeat) list.push(heatStage)
  list.push({
    model: '结果整合',
    step: '生成筛查结论',
    detail: '按阈值输出筛查结论',
    note: result.verdict.summary,
    w: 0.8
  })
  return list
}

/** 总体全部检查中，可细分模块使用的紧凑阶段（每个子项一步，避免步骤过多） */
function buildGroupStages(module, leafResults, task, aggregate) {
  const list = [
    { module: module.name, model: '预处理', step: '影像解码与归一化', detail: '缩放 512×512 · RGB · 归一化', note: '输入张量就绪 1×3×512×512', w: 0.8 }
  ]
  leafResults.forEach((r, i) => {
    const leaf = module.checks[i]
    let detail = '子项模型前向输出'
    if (r.trace && r.trace.gateP !== undefined) {
      detail = `筛查门控 ${fmtPct(r.trace.gateP)} · 分级 ${r.trace.grade} 级`
    } else if (r.trace && r.trace.pPos !== undefined) {
      detail = `可疑阳性概率 ${fmtPct(r.trace.pPos)}`
    }
    list.push({
      module: leaf.name,
      model: '子项模型',
      step: '前向与判定',
      detail,
      note: r.verdict.positive ? `阳性 · ${r.verdict.title}` : `阴性 · 置信度 ${fmtPct(r.verdict.confidence)}`,
      w: 1.6
    })
  })
  if (aggregate.verdict.positive) {
    list.push({ ...heatStageFor(task, `${module.id}|${task.fileName}`), module: module.name })
  }
  list.push({
    module: module.name,
    model: '模块汇总',
    step: '汇总子项结论',
    detail: `${module.checks.length} 个细分项`,
    note: aggregate.verdict.summary,
    w: 0.8
  })
  return list
}

function stageValue(stages, stepName) {
  const s = stages.find((x) => x.step === stepName)
  return s && s.value ? s.value : ''
}

/** 依次推进各阶段并按权重分配等待时间；阶段的 run 若为异步操作，用其结果代替等待 */
async function runStages(runId, stages, totalMs, moduleName) {
  const sumW = stages.reduce((a, s) => a + (s.w || 1), 0) || 1
  for (const s of stages) {
    const wait = Math.max(45, Math.round((totalMs * (s.w || 1)) / sumW))
    startStep(runId, {
      module: s.module || moduleName || '',
      model: s.model,
      step: s.step,
      detail: s.detail
    })
    if (s.run) {
      const t0 = performance.now()
      s.value = await s.run()
      const rest = wait - (performance.now() - t0)
      if (rest > 0) await sleep(rest)
    } else {
      await sleep(wait)
    }
    finishStep(runId, { note: s.note || '' })
  }
}

// ---------- 单项检查任务（单个细分项 / 独立分类模块） ----------

export async function submitSingle(moduleId, file, itemId) {
  validateFile(file)
  const mod = getModule(moduleId)
  if (!mod || mod.kind !== 'check') {
    const err = new Error('该模块尚未接入')
    err.rejected = false
    throw err
  }
  const leaf = mod.checks.find((c) => c.id === itemId) || (mod.checks.length === 1 ? mod.checks[0] : null)
  if (!leaf) {
    const err = new Error('请先选择要检查的细分项')
    err.rejected = true
    throw err
  }

  const task = {
    id: uid('t'),
    kind: 'single',
    moduleId,
    itemId: leaf.id,
    itemName: leaf.name,
    itemAbbr: leaf.abbr,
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
    let runId = null
    try {
      const t0 = Date.now()
      await sleep(120)
      task.status = 'running'
      const wait = 760 + Math.round(rnd(`${leaf.id}|${file.name}|cost`) * 520)
      const result = buildLeafResult(mod, leaf, file.name)
      const stages = buildLeafStages(mod, leaf, result, task)
      const title = leaf.name === mod.name ? mod.name : `${mod.name} · ${leaf.name}`
      runId = beginRun({ kind: 'single', moduleId, title, file: file.name })
      planSteps(runId, stages.length)
      await runStages(runId, stages, wait, leaf.name)
      task.result = result
      task.heatmapUrl = stageValue(stages, '生成热力图')
      task.costMs = Date.now() - t0
      task.status = 'success'
      state.records.unshift(task)
      endRun(runId, { status: 'done', summary: result.verdict.summary })
    } catch (e) {
      task.status = 'failed'
      task.error = e.message || '演示推理异常'
      endRun(runId, { status: 'failed', summary: task.error })
    }
  })()

  return task.id
}

// ---------- 本模块全部检查（针对某一可细分模块） ----------

export async function submitModuleAll(moduleId, file) {
  validateFile(file)
  const mod = getModule(moduleId)
  if (!mod || mod.kind !== 'check' || !mod.group) {
    const err = new Error('该模块不支持模块级全部检查')
    err.rejected = false
    throw err
  }

  const task = {
    id: uid('m'),
    kind: 'moduleAll',
    moduleId,
    moduleName: mod.name,
    fileName: file.name,
    originalUrl: URL.createObjectURL(file),
    status: 'pending',
    createdAt: new Date().toISOString(),
    costMs: 0,
    analyzedDone: 0,
    steps: mod.checks.map((leaf) => ({
      moduleId: leaf.id,
      name: leaf.name,
      abbr: leaf.abbr,
      status: 'pending',
      costMs: 0,
      result: null
    })),
    result: null
  }
  state.tasks.set(task.id, task)

  ;(async () => {
    let runId = null
    try {
      await sleep(150)
      task.status = 'running'

      const plans = mod.checks.map((leaf, i) => {
        const result = buildLeafResult(mod, leaf, file.name)
        const stages = buildLeafStages(mod, leaf, result, task, { heatAlways: false }).map((s) => ({
          ...s,
          module: leaf.name
        }))
        return { leaf, step: task.steps[i], result, stages }
      })
      const summaryStage = {
        module: mod.name,
        model: '模块汇总',
        step: '汇总本模块结论',
        detail: `${mod.checks.length} 个细分项`,
        note: '',
        w: 0.7
      }
      const allStages = [...plans.flatMap((p) => p.stages), summaryStage]
      runId = beginRun({ kind: 'moduleAll', moduleId, title: `${mod.name} · 本模块全部检查`, file: file.name })
      planSteps(runId, allStages.length)

      const totalWait = 700 + Math.round(rnd(`${moduleId}|${file.name}|mt`) * 300) + mod.checks.length * 250
      const sumW = allStages.reduce((a, s) => a + (s.w || 1), 0) || 1

      for (const p of plans) {
        p.step.status = 'running'
        const m0 = Date.now()
        const leafW = p.stages.reduce((a, s) => a + (s.w || 1), 0)
        const wait = Math.round((totalWait * leafW) / sumW)
        await runStages(runId, p.stages, wait, p.leaf.name)
        p.step.result = p.result
        p.step.heatmapUrl = stageValue(p.stages, '生成热力图')
        p.step.costMs = Date.now() - m0
        task.costMs += p.step.costMs
        p.step.status = 'done'
        task.analyzedDone += 1
      }

      task.result = buildAllSummary(task.steps)
      summaryStage.note = task.result.suspiciousCount
        ? `发现 ${task.result.suspiciousCount} 项可疑`
        : '未见可疑'
      await runStages(runId, [summaryStage], 140, mod.name)

      task.status = 'success'
      state.records.unshift(task)
      endRun(runId, {
        status: 'done',
        summary: task.result.suspiciousCount ? `本模块发现 ${task.result.suspiciousCount} 项可疑` : '本模块未见可疑'
      })
    } catch (e) {
      task.status = 'failed'
      task.error = e.message || '演示推理异常'
      endRun(runId, { status: 'failed', summary: task.error })
    }
  })()

  return task.id
}

// ---------- 总体全部检查任务（逻辑不变） ----------

export async function submitAll(file) {
  validateFile(file)

  const task = {
    id: uid('f'),
    kind: 'all',
    moduleId: ALL_ID,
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
      status: 'pending',
      costMs: 0,
      result: null
    })),
    result: null
  }
  state.tasks.set(task.id, task)

  ;(async () => {
    let runId = null
    try {
      await sleep(150)
      task.status = 'running'

      // 先为每个模块准备阶段计划，面板一开始就能显示总步数
      const plans = task.steps
        .filter((s) => s.status === 'pending')
        .map((step) => {
          const mod = getModule(step.moduleId)
          if (mod.group) {
            const leafResults = mod.checks.map((leaf) => buildLeafResult(mod, leaf, file.name))
            const result = aggregateModuleResult(mod, leafResults)
            const stages = buildGroupStages(mod, leafResults, task, result)
            return { step, mod, result, stages }
          }
          const leaf = mod.checks[0]
          const result = buildLeafResult(mod, leaf, file.name)
          // 只为检出的可疑病症生成热力图，避免一次检查占用过多内存
          const stages = buildLeafStages(mod, leaf, result, task, { heatAlways: false })
          return { step, mod, result, stages }
        })
      runId = beginRun({ kind: 'all', moduleId: ALL_ID, title: '全部检查', file: file.name })
      planSteps(runId, plans.reduce((a, p) => a + p.stages.length, 0))

      for (const p of plans) {
        p.step.status = 'running'
        const m0 = Date.now()
        const extra = p.mod.group ? p.mod.checks.length * 50 : 0
        const wait = 240 + Math.round(rnd(`${p.step.moduleId}|${file.name}|t`) * 160) + extra
        await runStages(runId, p.stages, wait, p.mod.name)
        p.step.result = p.result
        p.step.heatmapUrl = stageValue(p.stages, '生成热力图')
        p.step.costMs = Date.now() - m0
        task.costMs += p.step.costMs
        p.step.status = 'done'
        task.analyzedDone += 1
      }

      task.result = buildAllSummary(task.steps)
      task.status = 'success'
      state.records.unshift(task)
      endRun(runId, {
        status: 'done',
        summary: task.result.suspiciousCount ? `发现 ${task.result.suspiciousCount} 项可疑病症` : '未见可疑病症'
      })
    } catch (e) {
      task.status = 'failed'
      task.error = e.message || '演示推理异常'
      endRun(runId, { status: 'failed', summary: task.error })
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
