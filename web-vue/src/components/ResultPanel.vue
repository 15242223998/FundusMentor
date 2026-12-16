<template>
  <div class="panel result">
    <div class="panel-head">
      <h2 class="panel-title">分析结果</h2>
      <span class="panel-meta tnum">{{ headMeta }}</span>
    </div>

    <div class="body">
      <!-- 空闲：空的影像视窗，不摆插画和引导卡片 -->
      <div v-if="isIdle" class="viewport">
        <p class="vp-empty">尚未载入影像</p>
        <p class="vp-hint">在左侧选择一张彩色眼底照相原图，点击「开始分析」</p>
      </div>

      <!-- 分析中 -->
      <div v-else-if="isLoading" class="viewport">
        <p class="vp-empty">正在分析影像…</p>
        <p class="vp-hint tnum">已等待 {{ elapsed }} 秒（首次分析需加载模型，约 6~12 秒）</p>
        <div class="track"><span /></div>
      </div>

      <!-- 失败 -->
      <div v-else-if="error" class="fail">
        <p class="fail-line">分析失败</p>
        <p class="fail-body">{{ error }}</p>
      </div>

      <template v-else-if="isSuccess">
        <!-- 结论：报告条目式，非彩色大卡 -->
        <section class="sec">
          <div class="verdict" :class="gradeClass">
            <span class="vbar" />
            <span class="vnum tnum">{{ task.grade }}</span>
            <span class="vtext">
              <span class="vtitle">{{ gradeLabel(task.grade) }}</span>
              <span class="vadvice">{{ gradeAdvice(task.grade) }}</span>
            </span>
            <span class="vconf">
              <span class="vconf-num tnum">{{ (topProb * 100).toFixed(1) }}%</span>
              <span class="vconf-k">置信度</span>
            </span>
          </div>

          <div class="props">
            <div class="prop">
              <span class="prop-k">影像文件</span>
              <span class="prop-v">{{ task.display_name || task.original_img }}</span>
            </div>
            <div class="prop">
              <span class="prop-k">分析耗时</span>
              <span class="prop-v tnum">{{ task.cost_ms }} ms</span>
            </div>
            <div class="prop">
              <span class="prop-k">分析时间</span>
              <span class="prop-v tnum">{{ clockOf(task.created_at) }}</span>
            </div>
          </div>
        </section>

        <!-- 概率分布 -->
        <section class="sec">
          <p class="sec-title">各级别概率</p>
          <div class="probs">
            <div
              v-for="(p, i) in probList"
              :key="i"
              class="prob-row"
              :class="['g' + i, { top: i === task.grade }]"
            >
              <span class="prob-name">{{ shortLabel(i) }}</span>
              <span class="prob-bar"><i :style="{ width: (p * 100).toFixed(1) + '%' }" /></span>
              <span class="prob-num tnum">{{ (p * 100).toFixed(1) }}</span>
            </div>
          </div>
        </section>

        <!-- 影像对照 -->
        <section class="sec">
          <p class="sec-title">影像对照</p>
          <div class="images">
            <figure>
              <div class="shot">
                <img :src="uploadUrl(task.original_img)" alt="原始眼底影像" />
              </div>
              <figcaption>图 1　原始影像</figcaption>
            </figure>
            <figure v-if="task.heatmap_img">
              <div class="shot">
                <img :src="heatmapUrl(task.heatmap_img)" alt="模型关注区域热力图" />
              </div>
              <figcaption>图 2　Grad-CAM 热力图（模型关注区域）</figcaption>
            </figure>
          </div>
        </section>
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { heatmapUrl, uploadUrl } from '../api/client'

const props = defineProps({
  task: { type: Object, default: null },
  busy: { type: Boolean, default: false },
  error: { type: String, default: '' }
})

const GRADE_LABELS = [
  '无明显糖尿病视网膜病变',
  '轻度非增殖期',
  '中度非增殖期',
  '重度非增殖期',
  '增殖期'
]
const GRADE_SHORT = ['0 级　无 DR', '1 级　轻度', '2 级　中度', '3 级　重度', '4 级　增殖期']
const GRADE_ADVICE = [
  '未见明显糖网改变，按常规周期复查即可',
  '建议 12 个月后复查眼底',
  '建议 6 个月后复查，同时控制血糖与血压',
  '建议 3 个月内复查，评估是否需要干预',
  '建议尽快转诊眼科，评估光凝或抗 VEGF 治疗'
]

const isSuccess = computed(() => Boolean(props.task && props.task.status === 'success'))
const isLoading = computed(
  () => props.busy || Boolean(props.task && ['pending', 'running'].includes(props.task.status))
)
const isIdle = computed(() => !isSuccess.value && !isLoading.value && !props.error)

const probList = computed(() => {
  const p = props.task && props.task.prob
  return Array.isArray(p) && p.length === 5 ? p : [0, 0, 0, 0, 0]
})

const topProb = computed(() => Math.max(...probList.value))

const gradeClass = computed(() => 'g' + (props.task ? props.task.grade : 0))

const headMeta = computed(() => {
  if (!isSuccess.value) return isLoading.value ? '状态：分析中' : '状态：待分析'
  return `DR ${props.task.grade} 级 · ${props.task.cost_ms} ms`
})

// 推理期间显示已用时：每次推理都要重新拉起 Python 并加载 321MB 权重，
// 首张 6~12 秒属正常，不显示计时容易被误认为卡死。
const elapsed = ref(0)
let timer = null

watch(
  isLoading,
  (busy) => {
    clearInterval(timer)
    if (busy) {
      elapsed.value = 0
      timer = setInterval(() => { elapsed.value += 1 }, 1000)
    }
  },
  { immediate: true }
)

onBeforeUnmount(() => clearInterval(timer))

function gradeLabel(g) {
  return GRADE_LABELS[g] || `未知分级（${g}）`
}

function shortLabel(g) {
  return GRADE_SHORT[g] || `未知(${g})`
}

function gradeAdvice(g) {
  return GRADE_ADVICE[g] || '分级异常，请人工复核'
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

/* ---------- 空视窗 ---------- */
.viewport {
  height: 100%;
  min-height: 260px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 24px;
  background: #fafbfc;
}

.vp-empty {
  margin: 0;
  font-size: 12.5px;
  color: var(--c-sub);
}

.vp-hint {
  margin: 0;
  font-size: 11.5px;
  color: var(--c-faint);
}

.track {
  width: 180px;
  height: 3px;
  margin-top: 10px;
  background: #e3e7eb;
  overflow: hidden;
}

.track span {
  display: block;
  width: 40%;
  height: 100%;
  background: var(--c-accent);
  animation: slide 1.1s linear infinite;
}

@keyframes slide {
  from {
    transform: translateX(-100%);
  }
  to {
    transform: translateX(250%);
  }
}

/* ---------- 失败 ---------- */
.fail {
  margin: 9px;
  padding: 3px 0 3px 9px;
  border-left: 2px solid var(--c-danger);
}

.fail-line {
  margin: 0;
  font-size: 12px;
  font-weight: 700;
  color: var(--c-danger);
}

.fail-body {
  margin: 2px 0 0;
  font-size: 11.5px;
  line-height: 1.6;
  color: #8a4a43;
}

/* ---------- 分区块 ---------- */
.sec {
  padding: 9px;
  border-bottom: 1px solid var(--c-line-soft);
}

.sec-title {
  margin: 0 0 7px;
  font-size: 11.5px;
  font-weight: 700;
  color: var(--c-ink);
}

/* ---------- 结论条 ---------- */
.verdict {
  display: flex;
  align-items: stretch;
  border: 1px solid var(--c-line);
  background: #fff;
}

.vbar {
  flex: none;
  width: 4px;
  background: var(--c-accent);
}

.vnum {
  flex: none;
  display: flex;
  align-items: center;
  padding: 0 10px 0 12px;
  font-size: 34px;
  font-weight: 700;
  line-height: 1;
  color: var(--c-accent);
}

.vtext {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 2px;
  padding: 8px 10px 8px 0;
}

.vtitle {
  font-size: 14px;
  font-weight: 700;
  color: var(--c-ink);
}

.vadvice {
  font-size: 11.5px;
  color: var(--c-sub);
}

.vconf {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  justify-content: center;
  gap: 1px;
  padding: 0 12px;
  border-left: 1px solid var(--c-line-soft);
}

.vconf-num {
  font-size: 16px;
  font-weight: 700;
  color: var(--c-ink);
}

.vconf-k {
  font-size: 11px;
  color: var(--c-faint);
}

/* 分级配色只作用于竖条与数字 */
.verdict.g0 .vbar { background: var(--g0); }
.verdict.g0 .vnum { color: var(--g0); }
.verdict.g1 .vbar { background: var(--g1); }
.verdict.g1 .vnum { color: var(--g1); }
.verdict.g2 .vbar { background: var(--g2); }
.verdict.g2 .vnum { color: var(--g2); }
.verdict.g3 .vbar { background: var(--g3); }
.verdict.g3 .vnum { color: var(--g3); }
.verdict.g4 .vbar { background: var(--g4); }
.verdict.g4 .vnum { color: var(--g4); }

.verdict .props {
  margin-top: 0;
}

/* ---------- 概率 ---------- */
.probs {
  display: flex;
  flex-direction: column;
  gap: 5px;
  max-width: 660px;
}

.prob-row {
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr) 44px;
  align-items: center;
  gap: 9px;
  font-size: 11.5px;
}

.prob-name {
  color: var(--c-sub);
  white-space: nowrap;
}

.prob-bar {
  height: 7px;
  background: #e6eaee;
  border-radius: 1px;
  overflow: hidden;
}

.prob-bar i {
  display: block;
  height: 100%;
  background: #b3bfcb;
  transition: width 0.3s linear;
}

.prob-num {
  text-align: right;
  color: var(--c-faint);
}

.prob-row.top .prob-name {
  color: var(--c-ink);
  font-weight: 700;
}

.prob-row.top .prob-num {
  color: var(--c-ink);
  font-weight: 700;
}

.prob-row.g0.top .prob-bar i { background: var(--g0); }
.prob-row.g1.top .prob-bar i { background: var(--g1); }
.prob-row.g2.top .prob-bar i { background: var(--g2); }
.prob-row.g3.top .prob-bar i { background: var(--g3); }
.prob-row.g4.top .prob-bar i { background: var(--g4); }

/* ---------- 影像对照 ---------- */
.images {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  max-width: 720px;
}

figure {
  margin: 0;
  min-width: 0;
}

.shot {
  aspect-ratio: 1 / 1;
  max-height: 300px;
  display: grid;
  place-items: center;
  background: #101418;
  border: 1px solid var(--c-line);
  border-radius: 0;
  overflow: hidden;
}

.shot img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
}

figcaption {
  margin-top: 4px;
  font-size: 11px;
  color: var(--c-sub);
}

@media (max-width: 1100px) {
  .images {
    grid-template-columns: 1fr;
  }

  .shot {
    max-height: 240px;
  }
}
</style>
