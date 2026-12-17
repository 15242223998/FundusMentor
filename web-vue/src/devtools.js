/**
 * 开发者模式（隐藏功能）：模型运行追踪。
 *
 * 平时完全不可见，也不写入任何持久化存储：每次启动软件（页面加载）后，
 * 在右上角「演示模式」标签上连续点击 5 次才会开启；开启后每次分析时，
 * 屏幕底部会实时显示各模型的执行阶段、耗时与判定结果，用于调试与演示。
 *
 * client.js 在演示引擎的每个阶段调用 beginRun / planSteps / startStep /
 * finishStep / endRun；未开启时这些函数直接返回，不产生额外开销。
 */
import { reactive } from 'vue'

const MAX_RUNS = 6

/** 开发者模式访问密码：每次从演示模式进入都要输入 */
const DEV_PASSWORD = '666666'

export const devState = reactive({
  enabled: false,
  runs: [], // 运行记录，最新在前
  activeRunId: '' // 面板当前展示的运行
})

export function verifyDevPassword(input) {
  return String(input) === DEV_PASSWORD
}

export function enableDevMode() {
  devState.enabled = true
}

export function disableDevMode() {
  devState.enabled = false
  clearRuns()
}

export function clearRuns() {
  devState.runs.splice(0, devState.runs.length)
  devState.activeRunId = ''
}

let runSeq = 0

/** 开始一次运行追踪；未开启开发者模式时返回 null */
export function beginRun(meta = {}) {
  if (!devState.enabled) return null
  const id = `run-${++runSeq}`
  devState.runs.unshift({
    id,
    kind: meta.kind || 'single',
    moduleId: meta.moduleId || '',
    title: meta.title || '',
    file: meta.file || '',
    status: 'running',
    startedAt: performance.now(),
    endedAt: 0,
    steps: [],
    totalCount: 0,
    doneCount: 0,
    summary: ''
  })
  if (devState.runs.length > MAX_RUNS) devState.runs.length = MAX_RUNS
  devState.activeRunId = id
  return id
}

function findRun(runId) {
  if (!runId) return null
  for (let i = 0; i < devState.runs.length; i++) {
    if (devState.runs[i].id === runId) return devState.runs[i]
  }
  return null
}

export function planSteps(runId, count) {
  const run = findRun(runId)
  if (run) run.totalCount = count
}

/** 进入下一步（上一步若仍在运行则自动收尾） */
export function startStep(runId, info = {}) {
  const run = findRun(runId)
  if (!run) return
  const prev = run.steps[run.steps.length - 1]
  if (prev && prev.status === 'running') {
    prev.status = 'done'
    prev.costMs = Math.max(0, Math.round(performance.now() - prev.startedAt))
  }
  run.steps.push({
    id: run.steps.length + 1,
    module: info.module || '',
    model: info.model || '',
    step: info.step || '',
    detail: info.detail || '',
    note: '',
    status: 'running',
    startedAt: performance.now(),
    costMs: 0
  })
  run.doneCount = run.steps.filter((s) => s.status !== 'running').length
  devState.activeRunId = run.id
}

/** 结束当前步骤，写入判定结果/结论 */
export function finishStep(runId, { note = '', status = 'done' } = {}) {
  const run = findRun(runId)
  if (!run) return
  const cur = run.steps[run.steps.length - 1]
  if (!cur || cur.status !== 'running') return
  cur.status = status
  if (note) cur.note = note
  cur.costMs = Math.max(0, Math.round(performance.now() - cur.startedAt))
  run.doneCount = run.steps.filter((s) => s.status !== 'running').length
}

/** 结束整次运行 */
export function endRun(runId, { status = 'done', summary = '' } = {}) {
  const run = findRun(runId)
  if (!run) return
  const cur = run.steps[run.steps.length - 1]
  if (cur && cur.status === 'running') finishStep(runId, { status: status === 'failed' ? 'failed' : 'done' })
  run.status = status
  run.summary = summary
  run.endedAt = performance.now()
}
