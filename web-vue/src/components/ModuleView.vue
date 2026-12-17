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

        <span class="mv-icon" :class="module.kind === 'all' ? 'kind-all' : 'mod-' + module.id">
          {{ module.abbr }}
        </span>

        <div class="mv-title">
          <div class="mv-line">
            <h1>{{ module.name }}</h1>
            <span class="mv-no">NO.{{ pad(module.no) }}</span>
          </div>
          <p class="mv-meta">{{ metaLine }}</p>
        </div>

        <span class="pill ready">
          <i />{{ pillText }}
        </span>
      </div>

      <!-- 模块内细分检查项目（仅可细分模块显示） -->
      <div v-if="module.group" class="scope-bar">
        <span class="scope-label">检查项目</span>
        <div class="scope-tabs" role="tablist" aria-label="检查项目">
          <button
            type="button"
            class="scope-tab"
            :class="{ active: scope === 'all' }"
            role="tab"
            :aria-selected="scope === 'all'"
            :disabled="busy"
            @click="setScope('all')"
          >
            <b>本模块全部检查</b>
            <em class="tnum">{{ module.checks.length }}</em>
          </button>
          <button
            v-for="(c, i) in module.checks"
            :key="c.id"
            type="button"
            class="scope-tab"
            :class="{ active: scope === c.id }"
            role="tab"
            :aria-selected="scope === c.id"
            :disabled="busy"
            @click="setScope(c.id)"
          >
            <i class="tnum">{{ pad(i + 1) }}</i>
            {{ c.name }}
          </button>
        </div>
      </div>

      <!-- 标准工作区 -->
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
            v-if="viewKind === 'all' || viewKind === 'moduleAll'"
            :scope="fullScope"
            :task="currentTask"
            :busy="busy"
            :error="errorMsg"
          />
          <SingleResult
            v-else
            :module="singleModule"
            :task="currentTask"
            :busy="busy"
            :error="errorMsg"
          />
        </section>
      </div>

      <!-- 待定占位模块：兜底保留，当前 17 个模块均已定义 -->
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
import { listRecords, pollTask, submitAll, submitModuleAll, submitSingle } from '../api'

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
// 检查项目：'all' = 本模块全部检查（仅可细分模块）；其余为细分项 id
const scope = ref(module.value.group ? 'all' : '')
let abortCtrl = null

const metaLine = computed(() => {
  const m = module.value
  if (m.kind === 'all') return `${m.category} · ${m.kindText} · ${m.en}`
  const parts = [m.spec || (m.group ? '含细分亚型' : m.children.length ? '含细分项' : '独立分类')]
  if (m.group) parts.push(`${m.checks.length} 项细分`)
  else if (m.checks[0] && m.checks[0].name !== m.name) parts.push(`检查项：${m.checks[0].name}`)
  if (m.en) parts.push(m.en)
  return parts.join(' · ')
})

const pillText = computed(() => {
  const m = module.value
  if (m.kind === 'all') return '综合筛查'
  return m.group ? `${m.checks.length} 个细分项` : '单项检查'
})

/** 当前处于单项检查时的检查项 */
const activeCheck = computed(() => {
  const m = module.value
  if (!m || !m.checks || !m.checks.length) return null
  if (m.group && scope.value !== 'all') return m.checks.find((c) => c.id === scope.value) || m.checks[0]
  return m.checks[0]
})

/** 下一次提交将产生的任务类型 */
const nextKind = computed(() => {
  const m = module.value
  if (m.kind === 'all') return 'all'
  if (m.group && scope.value === 'all') return 'moduleAll'
  return 'single'
})

/** 结果区展示类型：以当前任务为准，无任务时以下一次提交的类型为准 */
const viewKind = computed(() => (currentTask.value ? currentTask.value.kind : nextKind.value))

/** 单项结果展示对象：细分项时用细分项名称与编号 */
const singleModule = computed(() => {
  const m = module.value
  const t = currentTask.value
  if (t && t.kind === 'single') {
    return { id: m.id, name: t.itemName || m.name, abbr: t.itemAbbr || m.abbr, status: 'ready' }
  }
  const leaf = activeCheck.value
  return { id: m.id, name: leaf ? leaf.name : m.name, abbr: leaf ? leaf.abbr : m.abbr, status: 'ready' }
})

const fullScope = computed(() => {
  if (module.value.kind === 'all') return { kind: 'all', title: '全部检查' }
  return { kind: 'module', title: module.value.name, count: module.value.checks.length }
})

const uploadNote = computed(() => {
  const m = module.value
  if (m.kind === 'all') return '演示模式：依次分析全部检查模块，结果由前端模拟生成'
  if (nextKind.value === 'moduleAll') {
    return `演示模式：依次分析本模块 ${m.checks.length} 个细分项并汇总，结果由前端模拟生成`
  }
  const leaf = activeCheck.value
  return `演示模式：仅分析「${leaf ? leaf.name : m.name}」单项，结果由前端模拟生成`
})

const historyRows = computed(() =>
  history.value.map((t) => {
    let text = '…'
    let tone = 'faint'
    let tip = t.fileName

    if (t.status === 'success') {
      if (t.kind === 'all' || t.kind === 'moduleAll') {
        const n = t.result.suspiciousCount
        text = n ? `可疑${n}项` : '未见异常'
        tone = n ? (t.result.summaryTone || 'g3') : 'g0'
        tip =
          t.kind === 'all'
            ? `${t.fileName}\n可疑 ${n} 项 · 已分析 ${t.result.analyzedCount} 项`
            : `${t.fileName}\n本模块 ${t.result.analyzedCount} 个细分项 · 可疑 ${n} 项`
      } else {
        const v = t.result.verdict
        text = v.chip
        tone = v.tone
        tip = `${t.fileName}\n${t.itemName || module.value.name}：${v.title}`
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
    const k = nextKind.value
    if (k === 'all') return '正在依次分析全部检查模块…'
    if (k === 'moduleAll') return `正在依次分析「${module.value.name}」各细分项…`
    return `正在分析影像（${singleModule.value.name}）…`
  }
  const t = currentTask.value
  if (t && t.status === 'success') {
    if (t.kind === 'all') {
      const n = t.result.suspiciousCount
      return n ? `分析完成：发现 ${n} 项可疑病症` : '分析完成：未见可疑病症'
    }
    if (t.kind === 'moduleAll') {
      const n = t.result.suspiciousCount
      return n ? `分析完成：本模块发现 ${n} 项可疑` : '分析完成：本模块未见可疑'
    }
    const r = t.result
    return `分析完成：${singleModule.value.name} · ${r.verdict.chip}`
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

function setScope(id) {
  if (busy.value || scope.value === id) return
  scope.value = id
  currentTask.value = null
  errorMsg.value = ''
  rejectMsg.value = ''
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
    const m = module.value
    let taskId
    if (m.kind === 'all') {
      taskId = await submitAll(file)
    } else if (m.group && scope.value === 'all') {
      taskId = await submitModuleAll(m.id, file)
    } else {
      taskId = await submitSingle(m.id, file, activeCheck.value ? activeCheck.value.id : '')
    }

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
  const t = row.raw
  currentTask.value = t
  errorMsg.value = ''
  rejectMsg.value = ''
  // 让「检查项目」与选中的记录保持一致
  if (module.value.group) {
    if (t.kind === 'moduleAll') scope.value = 'all'
    else if (t.kind === 'single' && t.itemId) scope.value = t.itemId
  }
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
  padding: 2px 2px 4px;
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
  font-size: 10px;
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

/* ---------- 模块内细分检查项目 ---------- */
.scope-bar {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 2px;
  min-width: 0;
}

.scope-label {
  flex: none;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.5px;
  color: var(--faint);
}

.scope-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  min-width: 0;
}

.scope-tab {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 9px;
  border: 1px solid var(--line);
  border-radius: 3px;
  background: #fff;
  color: var(--sub);
  font-size: 11.5px;
  font-weight: 500;
  font-family: inherit;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
}

.scope-tab:hover:not(:disabled):not(.active) {
  border-color: var(--brand-line);
  background: var(--brand-soft);
  color: var(--brand-dark);
}

.scope-tab.active {
  border-color: var(--brand);
  background: var(--brand-soft);
  color: var(--brand-dark);
  font-weight: 700;
}

.scope-tab:disabled {
  opacity: 0.6;
  cursor: default;
}

.scope-tab:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
}

.scope-tab i {
  font-style: normal;
  font-family: var(--mono);
  font-size: 10px;
  color: var(--faint);
}

.scope-tab.active i {
  color: var(--brand-dark);
}

.scope-tab em {
  font-style: normal;
  font-size: 10px;
  padding: 0 4px;
  border-radius: 2px;
  background: rgba(47, 93, 138, 0.12);
  color: inherit;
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

/* ---------- 占位模块（兜底） ---------- */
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
