<template>
  <div class="panel result">
    <div class="panel-head">
      <h2 class="panel-title">分析结果</h2>
      <span class="panel-meta tnum">{{ headMeta }}</span>
    </div>

    <div class="body">
      <!-- 空闲 -->
      <div v-if="isIdle" class="viewport">
        <p class="vp-empty">尚未载入影像</p>
        <p class="vp-hint">
          在左侧选择一张彩色眼底照相原图，点击「开始分析」。系统将依次分析所有已接入的病症模块，
          最后汇总输出本次检出的全部可疑病症。
        </p>
      </div>

      <!-- 分析中：逐步分析清单 -->
      <template v-else-if="isLoading">
        <div v-if="!task" class="viewport">
          <p class="vp-empty">正在准备分析…</p>
          <p class="vp-hint">正在提交影像并初始化检查流程</p>
          <div class="track indeterminate"><span /></div>
        </div>

        <div v-else class="run">
          <div class="run-head">
            <div class="run-shot">
              <img v-if="task.originalUrl" :src="task.originalUrl" alt="待分析眼底影像" />
            </div>
            <div class="run-info">
              <p class="run-title">正在依次分析各病症模块</p>
              <p class="run-sub tnum">
                已完成 {{ doneCount }} / {{ readyTotal }} 项已接入模块
                <template v-if="currentStep">　当前：{{ currentStep.name }}</template>
              </p>
              <div class="track run-track"><i :style="{ width: progressPct + '%' }" /></div>
              <p class="run-sub tnum">
                已用时 {{ elapsed }} 秒<template v-if="skippedCount">　·　待定模块 {{ skippedCount }} 项暂不纳入</template>
              </p>
            </div>
          </div>

          <div class="steps">
            <div class="steps-head">
              <span>序号</span>
              <span>病症模块</span>
              <span class="col-st">状态</span>
              <span class="col-cf">置信度</span>
            </div>
            <div
              v-for="(s, i) in task.steps"
              :key="s.moduleId"
              class="step-row"
              :class="{ current: s.status === 'running', skip: s.status === 'skipped' }"
            >
              <span class="tnum">{{ pad(i + 1) }}</span>
              <span class="step-name">
                {{ s.name }}
                <span class="step-abbr mono">{{ s.abbr }}</span>
              </span>
              <span class="col-st step-state" :class="stateClass(s)">{{ stateText(s) }}</span>
              <span class="col-cf tnum step-cf">{{ confText(s) }}</span>
            </div>
          </div>
        </div>
      </template>

      <!-- 失败 -->
      <div v-else-if="error" class="fail">
        <p class="fail-line">分析失败</p>
        <p class="fail-body">{{ error }}</p>
      </div>

      <!-- 完成：汇总报告 -->
      <template v-else-if="isSuccess">
        <section class="sec">
          <div class="verdict" :class="'tone-' + result.summaryTone">
            <span class="vbar" />
            <span class="vnum tnum">{{ result.suspiciousCount }}</span>
            <span class="vtext">
              <span class="vtitle">{{ summaryTitle }}</span>
              <span class="vadvice">{{ summaryAdvice }}</span>
            </span>
            <span class="vconf">
              <span class="vconf-num tnum">{{ result.analyzedCount }} / {{ result.totalCount }}</span>
              <span class="vconf-k">已分析模块</span>
            </span>
          </div>

          <div class="props">
            <div class="prop">
              <span class="prop-k">影像文件</span>
              <span class="prop-v">{{ task.fileName }}</span>
            </div>
            <div class="prop">
              <span class="prop-k">检查范围</span>
              <span class="prop-v">
                已接入 {{ result.analyzedCount }} 项
                <template v-if="result.skippedCount"> · 待定 {{ result.skippedCount }} 项未纳入</template>
              </span>
            </div>
            <div class="prop">
              <span class="prop-k">分析耗时</span>
              <span class="prop-v tnum">{{ (task.costMs / 1000).toFixed(1) }} s</span>
            </div>
            <div class="prop">
              <span class="prop-k">分析时间</span>
              <span class="prop-v tnum">{{ clockOf(task.createdAt) }}</span>
            </div>
          </div>
        </section>

        <!-- 可疑病症列表 -->
        <section v-if="findings.length" class="sec">
          <p class="sec-title">可疑病症（{{ findings.length }} 项）· 点击条目查看对应热力图</p>
          <div class="findings">
            <div
              v-for="(f, i) in findings"
              :key="f.moduleId"
              class="finding"
              :class="{ sel: selected && f.moduleId === selected.moduleId }"
              @click="selectedId = f.moduleId"
            >
              <span class="f-idx tnum">{{ pad(i + 1) }}</span>
              <span class="f-main">
                <span class="f-line">
                  <span class="f-name">{{ f.name }}</span>
                  <span class="f-abbr mono">{{ f.abbr }}</span>
                </span>
                <span class="f-sum">{{ f.summary }}</span>
              </span>
              <span class="f-level" :class="'c-' + f.tone">{{ f.levelText }}</span>
              <span class="f-conf tnum">{{ (f.confidence * 100).toFixed(1) }}%</span>
            </div>
          </div>
        </section>

        <!-- 选中病症的影像对照与建议 -->
        <section v-if="selected" class="sec">
          <p class="sec-title">重点病症影像 — {{ selected.name }}</p>
          <div class="images">
            <figure>
              <div class="shot">
                <img :src="task.originalUrl" alt="原始眼底影像" />
              </div>
              <figcaption>图 1　原始影像</figcaption>
            </figure>
            <figure v-if="selected.heatmapUrl">
              <div class="shot">
                <img :src="selected.heatmapUrl" alt="模型关注区域热力图" />
              </div>
              <figcaption>图 2　Grad-CAM 热力图（{{ selected.abbr }}）</figcaption>
            </figure>
          </div>
          <p class="f-advice">
            <span class="fa-k">建议</span>
            <span class="fa-v">{{ selected.advice }}</span>
          </p>
        </section>

        <!-- 未见异常病症 -->
        <section v-if="negatives.length" class="sec">
          <p class="sec-title">未见异常病症（{{ negatives.length }} 项）</p>
          <div class="neg-grid">
            <div v-for="n in negatives" :key="n.moduleId" class="neg-item">
              <span class="neg-name">{{ n.name }}<span class="neg-abbr mono">{{ n.abbr }}</span></span>
              <span class="neg-cf tnum">{{ (n.confidence * 100).toFixed(1) }}%</span>
            </div>
          </div>
        </section>

        <!-- 待定模块 -->
        <section v-if="result.skipped.length" class="sec">
          <p class="sec-title">待定模块（{{ result.skipped.length }} 项，未纳入本次检查）</p>
          <p class="skip-list">{{ result.skipped.map((s) => s.name).join('、') }}</p>
        </section>

        <p class="disclaimer">
          本报告仅汇总当前已接入模型的分析结果，供科研与教学参考，不能替代眼科医师的临床诊断；
          如有眼部不适请及时就医。
        </p>
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps({
  task: { type: Object, default: null },
  busy: { type: Boolean, default: false },
  error: { type: String, default: '' }
})

const isSuccess = computed(
  () => Boolean(props.task && props.task.status === 'success' && props.task.result)
)
const isLoading = computed(
  () => !props.error && (props.busy || Boolean(props.task && ['pending', 'running'].includes(props.task.status)))
)
const isIdle = computed(() => !isSuccess.value && !isLoading.value && !props.error)

const result = computed(() => (isSuccess.value ? props.task.result : null))
const findings = computed(() => (result.value ? result.value.findings : []))
const negatives = computed(() => (result.value ? result.value.negatives : []))
const steps = computed(() => (props.task && props.task.steps ? props.task.steps : []))

const readyTotal = computed(() => steps.value.filter((s) => s.status !== 'skipped').length)
const doneCount = computed(() => steps.value.filter((s) => s.status === 'done').length)
const skippedCount = computed(() => steps.value.filter((s) => s.status === 'skipped').length)
const currentStep = computed(() => steps.value.find((s) => s.status === 'running') || null)
const progressPct = computed(() => {
  if (!readyTotal.value) return 0
  return Math.round((doneCount.value / readyTotal.value) * 100)
})

const selectedId = ref('')
const selected = computed(() => {
  if (!findings.value.length) return null
  return findings.value.find((f) => f.moduleId === selectedId.value) || findings.value[0]
})

// 切换任务（新检查或点选历史记录）时默认选中第一项可疑病症
watch(
  () => (props.task ? `${props.task.id}|${props.task.status}` : ''),
  () => {
    if (findings.value.length) {
      selectedId.value = findings.value[0].moduleId
    } else {
      selectedId.value = ''
    }
  },
  { immediate: true }
)

const summaryTitle = computed(() => {
  if (!result.value) return ''
  return result.value.suspiciousCount
    ? `发现 ${result.value.suspiciousCount} 项可疑病症`
    : '未见可疑病症'
})

const summaryAdvice = computed(() => {
  const r = result.value
  if (!r) return ''
  if (r.suspiciousCount) {
    return '以下为本次筛查检出的可疑病症，请重点查看并遵医嘱进一步检查'
  }
  const extra = r.skippedCount ? `（另有 ${r.skippedCount} 项待定模块未纳入）` : ''
  return `本次 ${r.analyzedCount} 项已接入病症筛查结果均为阴性，建议按常规周期复查${extra}`
})

const headMeta = computed(() => {
  if (!isSuccess.value) return isLoading.value ? '状态：分析中' : '状态：待分析'
  const r = result.value
  return r.suspiciousCount
    ? `可疑 ${r.suspiciousCount} 项 · ${(props.task.costMs / 1000).toFixed(1)} s`
    : `未见异常 · ${(props.task.costMs / 1000).toFixed(1)} s`
})

const elapsed = ref(0)
let timer = null

watch(
  isLoading,
  (loading) => {
    clearInterval(timer)
    if (loading) {
      elapsed.value = 0
      timer = setInterval(() => {
        elapsed.value += 1
      }, 1000)
    }
  },
  { immediate: true }
)

onBeforeUnmount(() => clearInterval(timer))

function pad(n) {
  return String(n).padStart(2, '0')
}

function isPositive(s) {
  if (!s.result) return false
  return s.result.kind === 'grade' ? s.result.grade > 0 : s.result.positive
}

function stateText(s) {
  if (s.status === 'pending') return '等待'
  if (s.status === 'running') return '分析中…'
  if (s.status === 'skipped') return '待接入'
  if (s.status === 'done') return isPositive(s) ? '可疑' : '未见异常'
  return '—'
}

function stateClass(s) {
  if (s.status === 'running') return 'st-run'
  if (s.status === 'skipped') return 'st-skip'
  if (s.status === 'done') return isPositive(s) ? 'st-pos' : 'st-neg'
  return 'st-wait'
}

function confText(s) {
  if (s.status !== 'done' || !s.result) return '—'
  return `${(s.result.verdict.confidence * 100).toFixed(1)}%`
}

function clockOf(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('zh-CN', { hour12: false })
}
</script>

<style scoped>
.result {
  flex: 1;
  min-height: 0;
}

.body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

/* ---------- 分析中 ---------- */
.run {
  display: flex;
  flex-direction: column;
}

.run-head {
  display: flex;
  gap: 10px;
  padding: 9px;
  border-bottom: 1px solid var(--c-line-soft);
  background: #fafbfc;
}

.run-shot {
  flex: none;
  width: 84px;
  height: 84px;
  display: grid;
  place-items: center;
  background: #101418;
  border: 1px solid var(--c-line);
  overflow: hidden;
}

.run-shot img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
}

.run-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 4px;
}

.run-title {
  margin: 0;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--c-ink);
}

.run-sub {
  margin: 0;
  font-size: 11px;
  color: var(--c-sub);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.run-track {
  width: 100%;
  max-width: 420px;
  margin-top: 3px;
  margin-bottom: 1px;
}

/* 步骤清单 */
.steps-head,
.step-row {
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr) 68px 56px;
  gap: 8px;
  align-items: center;
  padding: 0 9px;
}

.steps-head {
  height: 23px;
  background: var(--c-head-2);
  border-bottom: 1px solid var(--c-line);
  font-size: 11px;
  color: var(--c-faint);
}

.step-row {
  height: 26px;
  border-bottom: 1px solid var(--c-line-soft);
  font-size: 11.5px;
  color: var(--c-text);
}

.step-row.current {
  background: var(--c-accent-w);
  box-shadow: inset 2px 0 0 var(--c-accent);
}

.step-row.skip {
  color: var(--c-faint);
}

.step-name {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.step-abbr {
  margin-left: 4px;
  font-size: 10px;
  color: var(--c-faint);
}

.col-st {
  text-align: right;
  white-space: nowrap;
}

.col-cf {
  text-align: right;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.step-state {
  font-weight: 600;
}

.st-wait { color: var(--c-faint); font-weight: 400; }
.st-run { color: var(--c-accent); }
.st-neg { color: var(--g0); }
.st-pos { color: var(--g4); }
.st-skip { color: var(--c-faint); font-weight: 400; }

.step-cf {
  color: var(--c-sub);
}

/* ---------- 汇总报告 ---------- */
.findings {
  border-top: 1px solid var(--c-line-soft);
  max-width: 760px;
}

.finding {
  display: grid;
  grid-template-columns: 26px minmax(0, 1fr) 62px 50px;
  align-items: center;
  gap: 8px;
  padding: 6px 7px;
  border-bottom: 1px solid var(--c-line-soft);
  cursor: pointer;
}

.finding:hover {
  background: #f3f6fa;
}

.finding.sel {
  background: var(--c-accent-w);
  box-shadow: inset 2px 0 0 var(--c-accent);
}

.f-idx {
  font-size: 11px;
  color: var(--c-faint);
}

.f-main {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.f-line {
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
}

.f-name {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--c-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.f-abbr {
  flex: none;
  font-size: 10px;
  color: var(--c-faint);
}

.f-sum {
  font-size: 11px;
  color: var(--c-sub);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.f-level {
  font-size: 11px;
  font-weight: 700;
  text-align: right;
  white-space: nowrap;
}

.f-conf {
  font-size: 11.5px;
  font-weight: 700;
  color: var(--c-ink);
  text-align: right;
}

.f-advice {
  display: flex;
  gap: 8px;
  margin: 8px 0 0;
  padding: 5px 8px;
  border-left: 2px solid var(--c-accent);
  background: #f7f9fb;
  font-size: 11.5px;
  line-height: 1.55;
}

.fa-k {
  flex: none;
  color: var(--c-faint);
}

.fa-v {
  flex: 1;
  min-width: 0;
  color: var(--c-text);
}

/* 未见异常病症：双列紧凑表格 */
.neg-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 18px;
  max-width: 760px;
  border-top: 1px solid var(--c-line-soft);
}

.neg-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  height: 25px;
  border-bottom: 1px solid var(--c-line-soft);
  font-size: 11.5px;
}

.neg-name {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  color: var(--c-text);
}

.neg-abbr {
  margin-left: 5px;
  font-size: 10px;
  color: var(--c-faint);
}

.neg-cf {
  flex: none;
  color: var(--c-faint);
}

.skip-list {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.7;
  color: var(--c-sub);
}

@media (max-width: 1100px) {
  .neg-grid {
    grid-template-columns: 1fr;
  }
}
</style>
