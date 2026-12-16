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
        <p class="vp-hint">
          在左侧选择一张彩色眼底照相原图，点击「开始分析」，将仅进行「{{ module.name }}」对应的模型分析。
        </p>
      </div>

      <!-- 分析中 -->
      <div v-else-if="isLoading" class="viewport">
        <p class="vp-empty">正在分析影像…</p>
        <p class="vp-hint tnum">已等待 {{ elapsed }} 秒（模型加载与推理需要数秒）</p>
        <div class="track indeterminate"><span /></div>
      </div>

      <!-- 失败 -->
      <div v-else-if="error" class="fail">
        <p class="fail-line">分析失败</p>
        <p class="fail-body">{{ error }}</p>
      </div>

      <template v-else-if="isSuccess">
        <!-- 结论：报告条目式 -->
        <section class="sec">
          <div class="verdict" :class="'tone-' + verdict.tone">
            <span class="vbar" />
            <span class="vnum tnum" :class="{ word: result.kind === 'binary' }">
              {{ result.kind === 'grade' ? result.grade : verdict.short }}
            </span>
            <span class="vtext">
              <span class="vtitle">{{ verdict.title }}</span>
              <span class="vadvice">{{ verdict.advice }}</span>
            </span>
            <span class="vconf">
              <span class="vconf-num tnum">{{ (verdict.confidence * 100).toFixed(1) }}%</span>
              <span class="vconf-k">置信度</span>
            </span>
          </div>

          <div class="props">
            <div class="prop">
              <span class="prop-k">影像文件</span>
              <span class="prop-v">{{ task.fileName }}</span>
            </div>
            <div class="prop">
              <span class="prop-k">检查模块</span>
              <span class="prop-v">{{ module.name }} · {{ module.abbr }}</span>
            </div>
            <div class="prop">
              <span class="prop-k">模型状态</span>
              <span class="prop-v" :class="{ 'v-demo': module.status !== 'ready' }">{{ modelStateText }}</span>
            </div>
            <div class="prop">
              <span class="prop-k">分析耗时</span>
              <span class="prop-v tnum">{{ task.costMs }} ms</span>
            </div>
            <div class="prop">
              <span class="prop-k">分析时间</span>
              <span class="prop-v tnum">{{ clockOf(task.createdAt) }}</span>
            </div>
          </div>
        </section>

        <!-- 概率分布 -->
        <section class="sec">
          <p class="sec-title">{{ result.kind === 'grade' ? '各级别概率' : '分类概率' }}</p>
          <div class="probs">
            <div
              v-for="(p, i) in probList"
              :key="i"
              class="prob-row"
              :class="['tone-' + probTone(i), { top: i === topIndex }]"
            >
              <span class="prob-name">{{ probName(i) }}</span>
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
                <img :src="task.originalUrl" alt="原始眼底影像" />
              </div>
              <figcaption>图 1　原始影像</figcaption>
            </figure>
            <figure v-if="task.heatmapUrl">
              <div class="shot">
                <img :src="task.heatmapUrl" alt="模型关注区域热力图" />
              </div>
              <figcaption>图 2　Grad-CAM 热力图（模型关注区域）</figcaption>
            </figure>
          </div>
        </section>

        <p class="disclaimer">
          本结果由模型自动分析生成，仅反映当前影像中与「{{ module.name }}」相关的可疑征象，不能替代眼科医师的临床诊断。
        </p>
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps({
  module: { type: Object, required: true },
  task: { type: Object, default: null },
  busy: { type: Boolean, default: false },
  error: { type: String, default: '' }
})

const isSuccess = computed(() => Boolean(props.task && props.task.status === 'success' && props.task.result))
const isLoading = computed(
  () => !props.error && (props.busy || Boolean(props.task && ['pending', 'running'].includes(props.task.status)))
)
const isIdle = computed(() => !isSuccess.value && !isLoading.value && !props.error)

const result = computed(() => (isSuccess.value ? props.task.result : null))
const verdict = computed(() => (result.value ? result.value.verdict : null))

const probList = computed(() => {
  const r = result.value
  if (!r) return props.module.kind === 'grade' ? [0, 0, 0, 0, 0] : [0, 0]
  // 分级： [p0..p4]；二分类： [{label, value}] → 只取数值供条宽与排序使用
  return r.kind === 'binary' ? r.probs.map((x) => x.value) : r.probs
})

const topIndex = computed(() => {
  const list = probList.value
  let idx = 0
  for (let i = 1; i < list.length; i++) {
    if (list[i] > list[idx]) idx = i
  }
  return idx
})

const modelStateText = computed(() =>
  props.module.status === 'ready' ? '已接入' : '模型训练中 · 当前为界面演示数据'
)

const headMeta = computed(() => {
  if (!isSuccess.value) return isLoading.value ? '状态：分析中' : '状态：待分析'
  const r = result.value
  const brief = r.kind === 'grade' ? `DR ${r.grade} 级` : r.positive ? '可疑' : '阴性'
  return `${brief} · ${props.task.costMs} ms`
})

// 推理期间显示已用时，避免用户误认为卡死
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

function probName(i) {
  const r = result.value
  if (r && r.kind === 'binary') {
    return r.probs[i] ? r.probs[i].label : ''
  }
  const labels = props.module.gradeShort || []
  return labels[i] || `类别 ${i}`
}

// 概率条高亮色：分级按 0~4 级配色；二分类阴性取 g0、阳性取结论色
function probTone(i) {
  const r = result.value
  if (!r) return 'g0'
  if (r.kind === 'grade') return `g${i}`
  return i === 1 ? r.verdict.tone : 'g0'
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

.v-demo {
  color: var(--c-sub);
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
  grid-template-columns: 112px minmax(0, 1fr) 44px;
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

.prob-row.top.tone-g0 .prob-bar i { background: var(--g0); }
.prob-row.top.tone-g1 .prob-bar i { background: var(--g1); }
.prob-row.top.tone-g2 .prob-bar i { background: var(--g2); }
.prob-row.top.tone-g3 .prob-bar i { background: var(--g3); }
.prob-row.top.tone-g4 .prob-bar i { background: var(--g4); }
</style>
