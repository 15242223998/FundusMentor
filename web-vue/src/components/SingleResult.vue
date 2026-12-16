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
            <rect x="4.5" y="6.5" width="23" height="19" rx="5" fill="none" stroke="currentColor" stroke-width="1.7" />
            <circle cx="16" cy="16" r="5.2" fill="none" stroke="currentColor" stroke-width="1.7" />
            <circle cx="16" cy="16" r="1.4" fill="currentColor" />
            <path d="M9 23.5h14" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" opacity=".45" />
          </svg>
        </span>
        <h3 class="empty-title">尚未载入影像</h3>
        <p class="empty-text">
          在左侧选择一张彩色眼底照相原图并点击「开始分析」，系统将运行「{{ module.name }}」对应的分析流程并输出结论。
        </p>
      </div>

      <!-- 分析中 -->
      <div v-else-if="isLoading" class="empty-state">
        <span class="empty-icon loading"><span class="spinner big" /></span>
        <h3 class="empty-title">正在分析影像…</h3>
        <p class="empty-text tnum">已等待 {{ elapsed }} 秒，模型加载与推理通常需要数秒</p>
        <div class="bar-indeterminate"><span /></div>
      </div>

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

      <template v-else-if="isSuccess">
        <!-- 结论 -->
        <div class="verdict" :class="'tone-' + verdict.tone">
          <div class="v-badge" :class="{ word: !verdict.badgeUnit }">
            {{ verdict.badge }}
            <small v-if="verdict.badgeUnit">{{ verdict.badgeUnit }}</small>
          </div>
          <div class="v-main">
            <span class="v-kicker">{{ verdict.kicker }}</span>
            <h3 class="v-title">{{ verdict.title }}</h3>
            <p class="v-advice">{{ verdict.advice }}</p>
          </div>
          <div class="v-ring" :style="ringStyle" :title="`置信度 ${pctText}%`">
            <div class="v-ring-in">
              <b class="tnum">{{ pctText }}%</b>
              <span>置信度</span>
            </div>
          </div>
        </div>

        <!-- 检查信息 -->
        <div class="meta-grid">
          <div class="meta-item">
            <span>影像文件</span>
            <b :title="task.fileName">{{ task.fileName }}</b>
          </div>
          <div class="meta-item">
            <span>检查模块</span>
            <b>{{ module.name }} · {{ module.abbr }}</b>
          </div>
          <div class="meta-item">
            <span>模型状态</span>
            <b class="demo">{{ modelStateText }}</b>
          </div>
          <div class="meta-item">
            <span>分析耗时</span>
            <b class="tnum">{{ task.costMs }} ms</b>
          </div>
          <div class="meta-item">
            <span>分析时间</span>
            <b class="tnum">{{ clockOf(task.createdAt) }}</b>
          </div>
        </div>

        <!-- 模型输出：各子模型结果按 outputs 通用渲染，不假定模型类型与数量 -->
        <section class="rsec">
          <div class="rsec-head">
            <h3 class="rsec-title">模型输出</h3>
            <span class="rsec-note">{{ result.outputs.length }} 个子模型参与本次结论</span>
          </div>
          <div class="out-list">
            <div v-for="o in result.outputs" :key="o.key" class="out-block">
              <div class="out-head">
                <b>{{ o.title }}</b>
                <span>{{ o.note }}</span>
              </div>
              <div class="probs">
                <div
                  v-for="(it, i) in o.items"
                  :key="i"
                  class="prob-row"
                  :class="['tone-' + (it.tone || 'g0'), { top: i === topIndex(o) }]"
                >
                  <div class="prob-label">
                    <span>{{ it.label }}</span>
                    <em v-if="i === topIndex(o)">最可能</em>
                  </div>
                  <div class="prob-track"><i :style="{ width: (it.value * 100).toFixed(1) + '%' }" /></div>
                  <span class="prob-num tnum">{{ (it.value * 100).toFixed(1) }}%</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- 影像对照 -->
        <section class="rsec">
          <div class="rsec-head">
            <h3 class="rsec-title">影像对照</h3>
            <span class="rsec-note">原始影像与模型关注区域</span>
          </div>
          <div class="shot-grid">
            <figure class="shot-card">
              <div class="shot-box">
                <span class="shot-tag">原始影像</span>
                <img :src="task.originalUrl" alt="原始眼底影像" />
              </div>
              <figcaption class="shot-cap">图 1 · 彩色眼底照相</figcaption>
            </figure>
            <figure v-if="task.heatmapUrl" class="shot-card">
              <div class="shot-box">
                <span class="shot-tag">Grad-CAM</span>
                <img :src="task.heatmapUrl" alt="模型关注区域热力图" />
              </div>
              <figcaption class="shot-cap">图 2 · 模型关注区域热力图</figcaption>
            </figure>
          </div>
        </section>

        <div class="disclaimer">
          <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true">
            <circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" stroke-width="1.5" />
            <path d="M10 9v4.6M10 6.5v.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
          </svg>
          <p>本结果由模型自动分析生成，仅反映当前影像中与「{{ module.name }}」相关的可疑征象，不能替代眼科医师的临床诊断。</p>
        </div>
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

/** 单个子模型输出中概率最高的一项（用于高亮与“最可能”标签） */
function topIndex(output) {
  const items = (output && output.items) || []
  let idx = 0
  for (let i = 1; i < items.length; i++) {
    if (items[i].value > items[idx].value) idx = i
  }
  return idx
}

const pctText = computed(() => (verdict.value ? (verdict.value.confidence * 100).toFixed(1) : '0.0'))

const ringStyle = computed(() => {
  const c = verdict.value ? Math.max(0, Math.min(1, verdict.value.confidence)) : 0
  return { '--pct': (c * 100).toFixed(1) + '%' }
})

const modelStateText = computed(() =>
  props.module.status === 'ready' ? '已接入' : '模型训练中 · 当前为界面演示数据'
)

const headMeta = computed(() => {
  if (!isSuccess.value) return isLoading.value ? '状态：分析中' : '状态：待分析'
  return `${verdict.value.chip} · ${props.task.costMs} ms`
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

function clockOf(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('zh-CN', { hour12: false })
}
</script>

<style scoped>
/* ---------- 结论卡 ---------- */
.verdict {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 13px 15px;
  border-radius: 4px;
  border: 1px solid var(--tone-border);
  background: var(--tone-soft);
}

.v-badge {
  flex: none;
  width: 56px;
  height: 56px;
  border-radius: 3px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  background: var(--tone-grad);
  color: #fff;
  font-size: 26px;
  font-weight: 800;
  line-height: 1;
}

.v-badge small {
  margin-top: 10px;
  font-size: 11px;
  font-weight: 600;
  opacity: 0.92;
}

.v-badge.word {
  width: 76px;
  font-size: 16px;
  letter-spacing: 0.3px;
}

.v-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.v-kicker {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.5px;
  color: var(--tone-strong);
}

.v-title {
  margin: 0;
  font-size: 15.5px;
  font-weight: 700;
  line-height: 1.35;
  color: var(--ink);
}

.v-advice {
  margin: 1px 0 0;
  font-size: 11.5px;
  line-height: 1.55;
  color: var(--sub);
}

/* ---------- 置信度读数 ---------- */
.v-ring {
  flex: none;
  width: 86px;
  padding: 7px 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--tone-border);
  border-radius: 3px;
  background: #fff;
}

.v-ring::before {
  content: none;
}

.v-ring-in {
  display: flex;
  flex-direction: column;
  align-items: center;
  line-height: 1.2;
}

.v-ring-in b {
  font-size: 14px;
  font-weight: 700;
  color: var(--ink);
}

.v-ring-in span {
  font-size: 10px;
  color: var(--faint);
}

/* ---------- 模型输出 ---------- */
.out-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.out-block {
  padding: 9px 11px 10px;
  border: 1px solid var(--line);
  border-radius: 3px;
  background: var(--surface-2);
}

.out-head {
  display: flex;
  align-items: baseline;
  gap: 7px;
  margin-bottom: 6px;
}

.out-head b {
  font-size: 12px;
  font-weight: 700;
  color: var(--ink);
}

.out-head span {
  font-size: 10.5px;
  color: var(--faint);
}

.probs {
  display: flex;
  flex-direction: column;
  gap: 5px;
  max-width: 680px;
}

.prob-row {
  display: grid;
  grid-template-columns: 168px minmax(0, 1fr) 54px;
  align-items: center;
  gap: 8px;
  font-size: 11.5px;
}

.prob-label {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  color: var(--sub);
  white-space: nowrap;
}

.prob-label > span {
  overflow: hidden;
  text-overflow: ellipsis;
}

.prob-label em {
  flex: none;
  font-style: normal;
  font-size: 10px;
  font-weight: 600;
  padding: 0 4px;
  border-radius: 2px;
  background: var(--tone-soft);
  color: var(--tone-strong);
}

.prob-track {
  height: 6px;
  border-radius: 1px;
  background: #eceae5;
  overflow: hidden;
}

.prob-track i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--tone);
  opacity: 0.32;
  transition: width 0.35s ease;
}

.prob-num {
  text-align: right;
  color: var(--faint);
}

.prob-row.top .prob-label {
  color: var(--ink);
  font-weight: 700;
}

.prob-row.top .prob-num {
  color: var(--ink);
  font-weight: 800;
}

.prob-row.top .prob-track i {
  opacity: 1;
  background: var(--tone-grad);
}

@media (max-width: 1100px) {
  .verdict {
    flex-wrap: wrap;
  }

  .v-ring {
    margin-left: auto;
  }

  .prob-row {
    grid-template-columns: 140px minmax(0, 1fr) 50px;
  }
}
</style>
