<template>
  <div class="module-view">
    <!-- 模块导航条：返回 + 当前模块标识 + 模型状态 -->
    <div class="modulebar">
      <button class="btn btn-sm" @click="$emit('back')">← 模块列表</button>
      <span class="mb-sep" />
      <span class="mb-no tnum">{{ pad(module.no) }}</span>
      <h1 class="mb-name">{{ module.name }}</h1>
      <span class="mb-abbr mono">{{ module.abbr }}</span>
      <span class="mb-cat">{{ module.category }} · {{ module.kindText }}</span>
      <span class="mb-gap" />
      <span class="mb-status" :class="module.status">
        <i class="st-dot" />{{ statusLabel }}
      </span>
    </div>

    <!-- 已接入 / 全部检查：标准工作区 -->
    <div v-if="module.kind !== 'placeholder'" class="panes">
      <aside class="pane pane-left">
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

      <section class="pane pane-right">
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
      <aside class="pane pane-left">
        <div class="panel">
          <div class="panel-head">
            <h2 class="panel-title">模块信息</h2>
            <span class="panel-meta">待定</span>
          </div>
          <div class="panel-body">
            <div class="props">
              <div class="prop">
                <span class="prop-k">模块编号</span>
                <span class="prop-v tnum">{{ pad(module.no) }}</span>
              </div>
              <div class="prop">
                <span class="prop-k">占位代号</span>
                <span class="prop-v">{{ module.abbr }}</span>
              </div>
              <div class="prop">
                <span class="prop-k">病症名称</span>
                <span class="prop-v">待定</span>
              </div>
              <div class="prop">
                <span class="prop-k">检测模型</span>
                <span class="prop-v">待接入</span>
              </div>
            </div>
            <p class="ph-note">该位置为预留模块，病症与模型确定后在 src/modules.js 中替换。</p>
          </div>
        </div>
      </aside>

      <section class="pane pane-right">
        <div class="panel ph-panel">
          <div class="panel-head">
            <h2 class="panel-title">{{ module.name }}</h2>
            <span class="panel-meta">状态：待定</span>
          </div>
          <div class="viewport">
            <p class="vp-empty">该模块尚未定义</p>
            <p class="vp-hint">
              病症名称与检测模型待接入。确定后替换模块配置，即可沿用现成的影像上传、分析与结果界面。
            </p>
          </div>
        </div>
      </section>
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
        if (t.result.kind === 'grade') {
          text = `${t.result.grade} 级`
          tone = `g${t.result.grade}`
        } else {
          text = t.result.positive ? '可疑' : '阴性'
          tone = v.tone
        }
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
    const brief = r.kind === 'grade' ? `DR ${r.grade} 级` : r.positive ? '可疑' : '阴性'
    return `分析完成：${module.value.name} · ${brief}`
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
  display: flex;
  flex-direction: column;
}

/* ---------- 模块导航条 ---------- */
.modulebar {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  height: 34px;
  padding: 0 9px;
  background: var(--c-surface);
  border-bottom: 1px solid var(--c-line);
  white-space: nowrap;
  min-width: 0;
}

.mb-sep {
  width: 1px;
  height: 14px;
  background: var(--c-line);
}

.mb-no {
  font-size: 11px;
  color: var(--c-faint);
}

.mb-name {
  margin: 0;
  font-size: 13px;
  font-weight: 700;
  color: var(--c-ink);
  overflow: hidden;
  text-overflow: ellipsis;
}

.mb-abbr {
  padding: 0 4px;
  border: 1px solid var(--c-line-soft);
  font-size: 10.5px;
  color: var(--c-accent);
}

.mb-cat {
  font-size: 11px;
  color: var(--c-faint);
  overflow: hidden;
  text-overflow: ellipsis;
}

.mb-gap {
  flex: 1;
  min-width: 6px;
}

.mb-status {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  flex: none;
}

.mb-status.ready {
  color: var(--c-ok);
}

.mb-status.pending {
  color: var(--c-faint);
}

.st-dot {
  width: 5px;
  height: 5px;
  background: currentColor;
}

/* ---------- 工作区（与 v1 左窄右宽一致） ---------- */
.panes {
  flex: 1;
  display: flex;
  min-height: 0;
}

.pane {
  min-height: 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 7px;
}

.pane-left {
  flex: none;
  width: 324px;
  border-right: 1px solid var(--c-line);
}

.pane-right {
  flex: 1;
}

/* ---------- 占位模块 ---------- */
.ph-note {
  margin: 8px 0 0;
  padding-left: 8px;
  border-left: 2px solid var(--c-line);
  font-size: 11px;
  line-height: 1.6;
  color: var(--c-sub);
}

.ph-panel {
  flex: 1;
  min-height: 0;
}

@media (max-width: 900px) {
  .module-view {
    overflow: auto;
  }

  .panes {
    flex-direction: column;
  }

  .pane-left {
    width: auto;
    border-right: 0;
    border-bottom: 1px solid var(--c-line);
  }
}
</style>
