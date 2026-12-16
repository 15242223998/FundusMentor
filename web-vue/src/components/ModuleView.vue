<template>
  <div class="module-view">
    <div class="mv-inner">
      <!-- 模块标题区 -->
      <div class="mv-head">
        <button class="back-btn" @click="$emit('back')">
          <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true">
            <path d="M11.5 4.5 6 10l5.5 5.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          返回工作台
        </button>

        <span class="mv-icon" :class="module.kind === 'placeholder' ? 'kind-placeholder' : 'kind-' + module.kind + ' mod-' + module.id">
          {{ module.abbr }}
        </span>

        <div class="mv-title">
          <div class="mv-line">
            <h1>{{ module.name }}</h1>
            <span class="mv-no">NO.{{ pad(module.no) }}</span>
          </div>
          <p class="mv-meta">
            {{ module.category }} · {{ module.kindText }}<template v-if="module.en"> · {{ module.en }}</template>
          </p>
        </div>

        <span class="pill" :class="module.status">
          <i />{{ statusLabel }}
        </span>
      </div>

      <!-- 已接入 / 全部检查：标准工作区 -->
      <div v-if="module.kind !== 'placeholder'" class="panes">
        <aside class="col-left">
          <UploadPanel
            :busy="busy"
            :error="rejectMsg"
            :note="uploadNote"
            @submit="handleSubmit"
            @pick="onPick"
          />
          <HistoryList
            :items="historyRows"
            :active-id="currentTask && currentTask.id"
            :disabled="busy"
            @select="handleSelect"
          />
        </aside>

        <section class="col-right">
          <FullCheckPanel
            v-if="module.kind === 'all'"
            :task="currentTask"
            :busy="busy"
            :error="errorMsg"
          />
          <SingleResult
            v-else
            :module="module"
            :task="currentTask"
            :busy="busy"
            :error="errorMsg"
          />
        </section>
      </div>

      <!-- 待定占位模块：只展示模块信息，不开放上传 -->
      <div v-else class="panes">
        <aside class="col-left">
          <div class="card">
            <div class="card-head">
              <h2 class="card-title">模块信息</h2>
              <span class="card-meta">待定</span>
            </div>
            <div class="card-body">
              <div class="info-list">
                <div class="info-row">
                  <span class="info-k">模块编号</span>
                  <span class="info-v tnum">NO.{{ pad(module.no) }}</span>
                </div>
                <div class="info-row">
                  <span class="info-k">占位代号</span>
                  <span class="info-v">{{ module.abbr }}</span>
                </div>
                <div class="info-row">
                  <span class="info-k">病症名称</span>
                  <span class="info-v">待定</span>
                </div>
                <div class="info-row">
                  <span class="info-k">检测模型</span>
                  <span class="info-v">待接入</span>
                </div>
              </div>
              <p class="ph-note">该位置为预留模块，病症与模型确定后在 src/modules.js 中替换。</p>
            </div>
          </div>
        </aside>

        <section class="col-right">
          <div class="card ph-card">
            <div class="card-head">
              <h2 class="card-title">{{ module.name }}</h2>
              <span class="card-meta">状态：待定</span>
            </div>
            <div class="ph-body">
              <span class="ph-icon">{{ module.abbr }}</span>
              <h3 class="empty-title">该模块尚未定义</h3>
              <p class="empty-text">
                病症名称与检测模型待接入。确定后替换模块配置，即可沿用现成的影像上传、分析与结果界面。
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import UploadPanel from './UploadPanel.vue'
import HistoryList from './HistoryList.vue'
import SingleResult from './SingleResult.vue'
import FullCheckPanel from './FullCheckPanel.vue'
import { getModule } from '../modules'
import { listRecords, pollTask, submitAll, submitSingle } from '../api/client'

const props = defineProps({
  moduleId: { type: String, required: true }
})
const emit = defineEmits(['back', 'open', 'status', 'changed'])

const module = computed(() => getModule(props.moduleId) || getModule('all'))

const busy = ref(false)
const errorMsg = ref('') // 推理/服务级错误，显示在结果区
const rejectMsg = ref('') // 影像校验未通过，显示在上传区
const currentTask = ref(null)
const history = ref([])
let abortCtrl = null

const statusLabel = computed(() => (module.value.status === 'ready' ? '已接入' : '待定'))

const uploadNote = computed(() => {
  if (module.value.kind === 'all') {
    return '演示模式：依次分析已接入病症模块，待定模块暂不纳入；结果由前端模拟生成'
  }
  return '演示模式：当前结果由前端模拟生成，尚未调用真实模型'
})

const historyRows = computed(() =>
  history.value.map((t) => {
    let text = '…'
    let tone = 'faint'
    let tip = t.fileName

    if (t.status === 'success') {
      if (t.kind === 'all') {
        const n = t.result.suspiciousCount
        text = n ? `可疑${n}项` : '未见异常'
        tone = n ? (t.result.summaryTone || 'g3') : 'g0'
        tip = `${t.fileName}\n可疑 ${n} 项 · 已分析 ${t.result.analyzedCount} 项`
      } else {
        const v = t.result.verdict
        text = v.chip
        tone = v.tone
        tip = `${t.fileName}\n${module.value.name}：${v.title}`
      }
    } else if (t.status === 'failed') {
      text = '×'
      tone = 'bad'
      tip = `${t.fileName}\n失败：${t.error || '未知原因'}`
    } else {
      tip = `${t.fileName}\n状态：分析中`
    }

    return {
      id: t.id,
      created_at: t.createdAt,
      name: t.fileName,
      text,
      tone,
      tip,
      raw: t
    }
  })
)

const statusText = computed(() => {
  if (module.value.kind === 'placeholder') return '待定模块：病症与模型尚未确定'
  if (rejectMsg.value) return '影像校验未通过，请更换图片'
  if (busy.value) {
    return module.value.kind === 'all'
      ? '正在依次分析各项病症…'
      : `正在分析影像（${module.value.name}）…`
  }
  const t = currentTask.value
  if (t && t.status === 'success') {
    if (t.kind === 'all') {
      const n = t.result.suspiciousCount
      return n ? `分析完成：发现 ${n} 项可疑病症` : '分析完成：未见可疑病症'
    }
    const r = t.result
    return `分析完成：${module.value.name} · ${r.verdict.chip}`
  }
  if (errorMsg.value) return '分析失败，详见右侧提示'
  return '就绪 · 请上传眼底影像或从左侧选择记录'
})

watch(
  statusText,
  (v) => emit('status', v),
  { immediate: true }
)

async function refreshHistory() {
  history.value = listRecords(module.value.id)
}

function onPick() {
  rejectMsg.value = ''
  errorMsg.value = ''
}

async function handleSubmit(file) {
  errorMsg.value = ''
  rejectMsg.value = ''
  currentTask.value = null
  busy.value = true

  if (abortCtrl) abortCtrl.abort()
  const ctrl = new AbortController()
  abortCtrl = ctrl

  try {
    const taskId =
      module.value.kind === 'all'
        ? await submitAll(file)
        : await submitSingle(module.value.id, file)

    if (ctrl.signal.aborted) return

    const task = await pollTask(taskId, {
      signal: ctrl.signal,
      onTick: (t) => {
        if (!ctrl.signal.aborted) currentTask.value = t
      }
    })
    if (!ctrl.signal.aborted) currentTask.value = task
  } catch (e) {
    if (ctrl.signal.aborted) return
    // 图像不合格属于「选图问题」，提示在上传区；其余归为推理/服务错误
    if (e.rejected) {
      rejectMsg.value = e.message || String(e)
    } else {
      errorMsg.value = e.message || String(e)
    }
  } finally {
    if (!ctrl.signal.aborted) {
      busy.value = false
      refreshHistory()
      emit('changed')
    }
  }
}

function handleSelect(row) {
  if (busy.value) return
  currentTask.value = row.raw
  errorMsg.value = ''
  rejectMsg.value = ''
}

function pad(n) {
  return String(n).padStart(2, '0')
}

onMounted(refreshHistory)

onBeforeUnmount(() => {
  if (abortCtrl) abortCtrl.abort()
})
</script>

<style scoped>
.module-view {
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
}

.mv-inner {
  max-width: 1420px;
  margin: 0 auto;
  height: 100%;
  padding: 14px 20px 18px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

/* ---------- 标题区 ---------- */
.mv-head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 2px 2px 6px;
}

.back-btn {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 26px;
  padding: 0 9px 0 6px;
  border: 1px solid var(--line);
  border-radius: 3px;
  background: #fff;
  color: var(--sub);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  box-shadow: var(--shadow-sm);
  transition: background 0.16s ease, border-color 0.16s ease, color 0.16s ease;
}

.back-btn:hover {
  border-color: var(--brand-line);
  background: var(--brand-soft);
  color: var(--brand-dark);
}

.mv-icon {
  flex: none;
  width: 34px;
  height: 34px;
  border-radius: 3px;
  display: grid;
  place-items: center;
  color: #fff;
  font-family: var(--mono);
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.3px;
  background: var(--brand);
}

.mv-icon.kind-all {
  background: #243b50;
}

.mv-icon.mod-glaucoma {
  background: #5b7d6d;
}

.mv-icon.kind-placeholder {
  background: #9aa19b;
}

.mv-title {
  flex: 1;
  min-width: 0;
}

.mv-line {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}

.mv-line h1 {
  margin: 0;
  font-size: 17px;
  font-weight: 700;
  letter-spacing: 0.1px;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.mv-no {
  flex: none;
  padding: 1px 5px;
  border-radius: 2px;
  border: 1px solid var(--line);
  background: #fff;
  font-family: var(--mono);
  font-size: 9.5px;
  color: var(--faint);
}

.mv-meta {
  margin: 1px 0 0;
  font-size: 11.5px;
  color: var(--sub);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* ---------- 左右分栏 ---------- */
.panes {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 350px minmax(0, 1fr);
  gap: 12px;
}

.col-left {
  min-height: 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.col-right {
  min-height: 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

/* ---------- 占位模块 ---------- */
.ph-note {
  margin: 10px 0 0;
  padding: 8px 10px;
  border-radius: 3px;
  background: var(--surface-2);
  border: 1px dashed var(--line-strong);
  font-size: 11.5px;
  line-height: 1.65;
  color: var(--sub);
}

.ph-card {
  flex: 1;
}

.ph-body {
  flex: 1;
  min-height: 300px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding: 32px 24px;
  text-align: center;
}

.ph-icon {
  width: 56px;
  height: 56px;
  margin-bottom: 8px;
  border-radius: 4px;
  border: 1px dashed var(--line-strong);
  background: var(--surface-2);
  display: grid;
  place-items: center;
  font-family: var(--mono);
  font-size: 20px;
  font-weight: 700;
  color: var(--faint);
}

@media (max-width: 1020px) {
  .mv-inner {
    height: auto;
    min-height: 100%;
  }

  .panes {
    grid-template-columns: 1fr;
  }

  .col-left {
    flex: none;
  }
}
</style>
