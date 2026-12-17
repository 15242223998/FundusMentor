<template>
  <div class="card result-card">
    <div class="card-head">
      <h2 class="card-title">分析结果</h2>
      <span class="card-meta tnum">{{ headMeta }}</span>
    </div>

    <div class="result-body">
      <!-- 空闲 -->
      <div v-if="isIdle" class="empty-state">
        <span class="empty-icon">
          <svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true">
            <path d="M16 4.5 27 10l-11 5.5L5 10l11-5.5Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" />
            <path d="M5 15.4 16 21l11-5.6M5 20.8 16 26.4l11-5.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" />
          </svg>
        </span>
        <h3 class="empty-title">尚未载入影像</h3>
        <p class="empty-text">
          <template v-if="isModuleScope">
            在左侧选择一张彩色眼底照相原图并点击「开始分析」。系统将依次分析「{{ scopeTitle }}」下的全部 {{ scope.count }} 个细分项，最后汇总输出本模块检出的可疑项。
          </template>
          <template v-else>
            在左侧选择一张彩色眼底照相原图并点击「开始分析」。系统将依次分析所有检查模块，最后汇总输出本次检出的全部可疑病症。
          </template>
        </p>
      </div>

      <!-- 分析中：逐步分析清单 -->
      <template v-else-if="isLoading">
        <div v-if="!task" class="empty-state">
          <span class="empty-icon loading"><span class="spinner big" /></span>
          <h3 class="empty-title">正在准备分析…</h3>
          <p class="empty-text">正在提交影像并初始化检查流程</p>
          <div class="bar-indeterminate"><span /></div>
        </div>

        <div v-else class="run">
          <div class="run-hero">
            <div class="run-thumb">
              <img v-if="task.originalUrl" :src="task.originalUrl" alt="待分析眼底影像" />
            </div>
            <div class="run-info">
              <div class="run-top">
                <div>
                  <span class="run-kicker">{{ isModuleScope ? scopeTitle + ' · 本模块检查' : '全部检查进行中' }}</span>
                  <h3 class="run-title">{{ isModuleScope ? '正在依次分析本模块各细分项' : '正在依次分析各检查模块' }}</h3>
                </div>
                <span class="run-pct tnum">{{ progressPct }}%</span>
              </div>
              <div class="progress"><i :style="{ width: progressPct + '%' }" /></div>
              <p class="run-sub tnum">
                已完成 {{ doneCount }} / {{ readyTotal }} {{ isModuleScope ? '个细分项' : '个检查模块' }}
                <template v-if="currentStep"> · 当前：{{ currentStep.name }}</template>
              </p>
              <p class="run-sub tnum">
                已用时 {{ elapsed }} 秒<template v-if="skippedCount"> · 暂不纳入 {{ skippedCount }} 项</template>
              </p>
            </div>
          </div>

          <div class="step-list">
            <div
              v-for="(s, i) in task.steps"
              :key="s.moduleId"
              class="step-row"
              :class="[stateClass(s), { current: s.status === 'running', skip: s.status === 'skipped' }]"
            >
              <span class="step-idx tnum">{{ pad(i + 1) }}</span>
              <span class="step-name">
                {{ s.name }}
                <span class="step-abbr">{{ s.abbr }}</span>
              </span>
              <span class="step-state" :class="stateClass(s)">
                <i v-if="s.status === 'running'" class="state-spin" />
                {{ stateText(s) }}
              </span>
              <span class="step-cf tnum">{{ confText(s) }}</span>
            </div>
          </div>
        </div>
      </template>

      <!-- 失败 -->
      <div v-else-if="error" class="alert alert-danger">
        <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
          <circle cx="10" cy="10" r="7.2" fill="none" stroke="currentColor" stroke-width="1.6" />
          <path d="M10 6.4v4.3M10 13.5v.2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
        </svg>
        <div>
          <b>分析失败</b>
          <p>{{ error }}</p>
        </div>
      </div>

      <!-- 完成：汇总报告 -->
      <div v-else-if="isSuccess" class="report">
        <div class="summary" :class="'tone-' + result.summaryTone">
          <div class="sum-count">
            <b class="tnum">{{ result.suspiciousCount }}</b>
            <span>{{ result.suspiciousCount ? '项可疑' : '未见异常' }}</span>
          </div>
          <div class="sum-main">
            <span class="sum-kicker">{{ scopeTitle }} · 汇总报告</span>
            <h3 class="sum-title">{{ summaryTitle }}</h3>
            <p class="sum-advice">{{ summaryAdvice }}</p>
          </div>
          <div class="sum-stats">
            <div>
              <b class="tnum">{{ result.analyzedCount }} / {{ result.totalCount }}</b>
              <span>{{ isModuleScope ? '已分析细分项' : '已分析模块' }}</span>
            </div>
            <div>
              <b class="tnum">{{ (task.costMs / 1000).toFixed(1) }} s</b>
              <span>分析耗时</span>
            </div>
          </div>
        </div>

        <div class="meta-grid cols-4">
          <div class="meta-item">
            <span>影像文件</span>
            <b :title="task.fileName">{{ task.fileName }}</b>
          </div>
          <div class="meta-item">
            <span>检查范围</span>
            <b>已分析 {{ result.analyzedCount }} 项</b>
          </div>
          <div class="meta-item">
            <span>分析时间</span>
            <b class="tnum">{{ clockOf(task.createdAt) }}</b>
          </div>
          <div class="meta-item">
            <span>{{ isModuleScope ? '未纳入项' : '待定模块' }}</span>
            <b>{{ result.skippedCount ? `${result.skippedCount} 项暂未纳入` : '无' }}</b>
          </div>
        </div>

        <!-- 可疑病症列表 -->
        <section v-if="findings.length" class="rsec">
          <div class="rsec-head">
            <h3 class="rsec-title">{{ isModuleScope ? '可疑项' : '可疑病症' }}（{{ findings.length }} 项）</h3>
            <span class="rsec-note">点击条目查看对应热力图与建议</span>
          </div>
          <div class="findings">
            <button
              v-for="(f, i) in findings"
              :key="f.moduleId"
              class="finding"
              :class="['tone-' + f.tone, { sel: selected && f.moduleId === selected.moduleId }]"
              @click="selectedId = f.moduleId"
            >
              <span class="f-rank tnum">{{ pad(i + 1) }}</span>
              <span class="f-main">
                <span class="f-line">
                  <span class="f-name">{{ f.name }}</span>
                  <span class="f-abbr">{{ f.abbr }}</span>
                </span>
                <span class="f-sum">{{ f.summary }}</span>
              </span>
              <span class="f-pill">{{ f.levelText }}</span>
              <span class="f-conf">
                <b class="tnum">{{ (f.confidence * 100).toFixed(1) }}%</b>
                <span>置信度</span>
              </span>
            </button>
          </div>
        </section>

        <!-- 选中病症的影像对照与建议 -->
        <section v-if="selected" class="rsec">
          <div class="rsec-head">
            <h3 class="rsec-title">重点病症影像</h3>
            <span class="rsec-note">{{ selected.name }} · {{ selected.abbr }}</span>
          </div>
          <div class="shot-grid">
            <figure class="shot-card">
              <div class="shot-box">
                <span class="shot-tag">原始影像</span>
                <img :src="task.originalUrl" alt="原始眼底影像" />
              </div>
              <figcaption class="shot-cap">图 1 · 彩色眼底照相</figcaption>
            </figure>
            <figure v-if="selected.heatmapUrl" class="shot-card">
              <div class="shot-box">
                <span class="shot-tag">Grad-CAM · {{ selected.abbr }}</span>
                <img :src="selected.heatmapUrl" alt="模型关注区域热力图" />
              </div>
              <figcaption class="shot-cap">图 2 · 模型关注区域热力图</figcaption>
            </figure>
          </div>
          <div class="advice">
            <span class="advice-k">建议</span>
            <span class="advice-v">{{ selected.advice }}</span>
          </div>
        </section>

        <!-- 未见异常病症 -->
        <section v-if="negatives.length" class="rsec">
          <div class="rsec-head">
            <h3 class="rsec-title">{{ isModuleScope ? '未见异常项' : '未见异常病症' }}（{{ negatives.length }} 项）</h3>
            <span class="rsec-note">{{ isModuleScope ? '本模块中未检出可疑征象' : '各检查模块中未检出可疑征象' }}</span>
          </div>
          <div class="neg-grid">
            <div v-for="n in negatives" :key="n.moduleId" class="neg-item">
              <span class="neg-check">
                <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
                  <path d="m2.4 6.2 2.4 2.4 4.8-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </span>
              <span class="neg-name">{{ n.name }}<span class="neg-abbr">{{ n.abbr }}</span></span>
              <span class="neg-cf tnum">{{ (n.confidence * 100).toFixed(1) }}%</span>
            </div>
          </div>
        </section>

        <!-- 待定模块 -->
        <section v-if="result.skipped.length" class="rsec">
          <div class="rsec-head">
            <h3 class="rsec-title">待定模块（{{ result.skipped.length }} 项）</h3>
            <span class="rsec-note">尚未接入模型，未纳入本次检查</span>
          </div>
          <div class="skip-box">{{ result.skipped.map((s) => s.name).join('、') }}</div>
        </section>

        <div class="disclaimer">
          <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true">
            <circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" stroke-width="1.5" />
            <path d="M10 9v4.6M10 6.5v.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
          </svg>
          <p>
            本报告仅汇总本次纳入检查的模块分析结果，供科研与教学参考，不能替代眼科医师的临床诊断；如有眼部不适请及时就医。
          </p>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps({
  task: { type: Object, default: null },
  busy: { type: Boolean, default: false },
  error: { type: String, default: '' },
  scope: { type: Object, default: () => ({ kind: 'all', title: '全部检查' }) }
})

const isModuleScope = computed(() => props.scope && props.scope.kind === 'module')
const scopeTitle = computed(() => (isModuleScope.value ? props.scope.title : '全部检查'))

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
  const n = result.value.suspiciousCount
  if (isModuleScope.value) return n ? `发现 ${n} 项可疑项` : '本模块未见可疑项'
  return n ? `发现 ${n} 项可疑病症` : '未见可疑病症'
})

const summaryAdvice = computed(() => {
  const r = result.value
  if (!r) return ''
  if (r.suspiciousCount) {
    return isModuleScope.value
      ? '以下为本模块检出的可疑细分项，请重点查看并遵医嘱进一步检查'
      : '以下为本次筛查检出的可疑病症，请重点查看并遵医嘱进一步检查'
  }
  if (isModuleScope.value) {
    return `本模块 ${r.analyzedCount} 个细分项均未见可疑征象，建议按常规周期复查`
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
  return Boolean(s.result && s.result.verdict && s.result.verdict.positive)
}

function stateText(s) {
  if (s.status === 'pending') return '等待'
  if (s.status === 'running') return '分析中'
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
/* ---------- 分析中 ---------- */
.run {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.run-hero {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px;
  border-radius: 4px;
  border: 1px solid var(--brand-line);
  background: var(--brand-soft);
}

.run-thumb {
  flex: none;
  width: 72px;
  height: 72px;
  border-radius: 2px;
  display: grid;
  place-items: center;
  background: #14171a;
  overflow: hidden;
}

.run-thumb img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.run-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.run-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.run-kicker {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.5px;
  color: var(--brand-dark);
}

.run-title {
  margin: 1px 0 0;
  font-size: 14px;
  font-weight: 700;
  color: var(--ink);
}

.run-pct {
  flex: none;
  font-family: var(--mono);
  font-size: 20px;
  font-weight: 700;
  line-height: 1;
  color: var(--brand-dark);
}

.progress {
  height: 6px;
  border-radius: 1px;
  background: #dfe3e8;
  overflow: hidden;
}

.progress i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--brand);
  transition: width 0.35s ease;
}

.run-sub {
  margin: 0;
  font-size: 11px;
  color: var(--sub);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 步骤清单 */
.step-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-width: 860px;
}

.step-row {
  display: grid;
  grid-template-columns: 30px minmax(0, 1fr) 92px 58px;
  align-items: center;
  gap: 8px;
  min-height: 26px;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: 2px;
  font-size: 12px;
  color: var(--text);
  transition: background 0.15s ease, border-color 0.15s ease;
}

.step-row.current {
  background: var(--brand-soft);
  border-color: var(--brand-line);
}

.step-row.skip {
  color: var(--faint);
}

.step-idx {
  font-family: var(--mono);
  font-size: 11px;
  color: var(--faint);
}

.step-name {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 500;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.step-abbr {
  flex: none;
  padding: 0 4px;
  border-radius: 2px;
  background: #eceae5;
  font-family: var(--mono);
  font-size: 9.5px;
  color: var(--faint);
}

.step-state {
  justify-self: end;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 18px;
  padding: 0 6px;
  border-radius: 2px;
  font-size: 10.5px;
  font-weight: 600;
  white-space: nowrap;
}

.state-spin {
  width: 8px;
  height: 8px;
  border: 1.5px solid rgba(47, 93, 138, 0.3);
  border-top-color: currentColor;
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
}

.st-wait {
  color: var(--sub);
  background: #ecebe6;
}

.st-run {
  color: var(--brand-dark);
  background: #e4ecf4;
}

.st-neg {
  color: var(--ok);
  background: var(--ok-soft);
}

.st-pos {
  color: #924725;
  background: #fbf1ea;
}

.st-skip {
  color: var(--faint);
  background: var(--surface-2);
}

.step-cf {
  text-align: right;
  font-size: 11px;
  color: var(--sub);
}

/* ---------- 汇总报告 ---------- */
.report {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.summary {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 13px 15px;
  border-radius: 4px;
  border: 1px solid var(--tone-border);
  background: var(--tone-soft);
}

.sum-count {
  flex: none;
  width: 64px;
  height: 64px;
  border-radius: 3px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: #fff;
  background: var(--tone-grad);
}

.sum-count b {
  font-size: 24px;
  font-weight: 800;
  line-height: 1;
}

.sum-count span {
  margin-top: 3px;
  font-size: 10px;
  opacity: 0.92;
}

.sum-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.sum-kicker {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.5px;
  color: var(--tone-strong);
}

.sum-title {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  color: var(--ink);
}

.sum-advice {
  margin: 1px 0 0;
  font-size: 11.5px;
  line-height: 1.55;
  color: var(--sub);
}

.sum-stats {
  flex: none;
  display: flex;
  gap: 14px;
  padding-left: 14px;
  border-left: 1px solid var(--tone-border);
}

.sum-stats > div {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}

.sum-stats b {
  font-size: 13.5px;
  font-weight: 700;
  color: var(--ink);
  white-space: nowrap;
}

.sum-stats span {
  font-size: 10.5px;
  color: var(--faint);
  white-space: nowrap;
}

/* ---------- 可疑病症列表 ---------- */
.findings {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-width: 820px;
}

.finding {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: 3px;
  background: #fff;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.16s ease, background 0.16s ease, box-shadow 0.16s ease;
}

.finding:hover {
  border-color: var(--brand-line);
  background: #fbfaf8;
}

.finding.sel {
  border-color: var(--brand);
  background: var(--brand-soft);
}

.f-rank {
  flex: none;
  width: 24px;
  height: 24px;
  border-radius: 2px;
  display: grid;
  place-items: center;
  font-family: var(--mono);
  font-size: 10px;
  font-weight: 700;
  color: var(--tone-strong);
  background: var(--tone-soft);
  border: 1px solid var(--tone-border);
}

.f-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.f-line {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}

.f-name {
  font-size: 13px;
  font-weight: 700;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.f-abbr {
  flex: none;
  padding: 0 4px;
  border-radius: 2px;
  background: #eceae5;
  font-family: var(--mono);
  font-size: 9.5px;
  color: var(--faint);
}

.f-sum {
  font-size: 11px;
  color: var(--sub);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.f-pill {
  flex: none;
  padding: 1px 6px;
  border-radius: 2px;
  border: 1px solid var(--tone-border);
  background: var(--tone-soft);
  color: var(--tone-strong);
  font-size: 10.5px;
  font-weight: 700;
  white-space: nowrap;
}

.f-conf {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  line-height: 1.25;
  min-width: 52px;
}

.f-conf b {
  font-size: 13px;
  font-weight: 700;
  color: var(--ink);
}

.f-conf span {
  font-size: 9.5px;
  color: var(--faint);
}

/* ---------- 建议 ---------- */
.advice {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin-top: 8px;
  padding: 9px 11px;
  border-radius: 3px;
  border: 1px solid var(--brand-line);
  background: var(--brand-soft);
  font-size: 12px;
  line-height: 1.55;
}

.advice-k {
  flex: none;
  display: inline-flex;
  align-items: center;
  height: 18px;
  padding: 0 6px;
  border-radius: 2px;
  background: var(--brand);
  color: #fff;
  font-size: 10.5px;
  font-weight: 700;
}

.advice-v {
  color: #2b4f70;
}

/* ---------- 未见异常 ---------- */
.neg-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
  max-width: 760px;
}

.neg-item {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 6px 9px;
  border-radius: 2px;
  border: 1px solid var(--line);
  background: #f7f6f3;
  font-size: 11.5px;
}

.neg-check {
  flex: none;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: #dbe7dd;
  color: var(--ok);
}

.neg-name {
  flex: 1;
  min-width: 0;
  color: var(--text);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.neg-abbr {
  margin-left: 5px;
  font-family: var(--mono);
  font-size: 10px;
  color: var(--faint);
}

.neg-cf {
  flex: none;
  font-size: 11px;
  color: var(--faint);
}

/* ---------- 待定模块 ---------- */
.skip-box {
  padding: 9px 11px;
  border-radius: 3px;
  border: 1px dashed var(--line-strong);
  background: var(--surface-2);
  font-size: 11.5px;
  line-height: 1.7;
  color: var(--sub);
  max-width: 820px;
}

@media (max-width: 1100px) {
  .summary {
    flex-wrap: wrap;
  }

  .sum-stats {
    padding-left: 0;
    border-left: 0;
  }

  .neg-grid {
    grid-template-columns: 1fr;
  }
}
</style>
