<template>
  <div class="app">
    <!-- 标题栏：软件名 + 版本 + 引擎状态；桌面版即窗口标题栏 -->
    <header class="titlebar" :class="{ 'with-caption': isElectron }">
      <div class="tb-left">
        <svg class="tb-ico" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <circle cx="8" cy="8" r="6.4" fill="none" stroke="#1c568f" stroke-width="1.4" />
          <circle cx="8" cy="8" r="2.6" fill="none" stroke="#1c568f" stroke-width="1.4" />
          <circle cx="8" cy="8" r=".9" fill="#1c568f" />
        </svg>
        <span class="tb-name">眼底影像DR智能分级系统</span>
        <span class="tb-ver">V1.0</span>
      </div>

      <div class="tb-right">
        <span class="tb-item">
          推理引擎：{{ modeText === 'local' ? '本地 · Python 3.10 · CPU' : '远端服务' }}
        </span>
        <span class="tb-sep" />
        <span class="tb-item" :class="{ bad: offline }">
          {{ offline ? '后端未连接' : '服务正常' }}
        </span>
      </div>
    </header>

    <!-- 工作区：左侧操作栏 + 右侧结论区，中间一条实线分隔 -->
    <main class="workspace">
      <aside class="pane pane-left">
        <UploadPanel
          :busy="busy"
          :error="rejectMsg"
          @submit="handleSubmit"
          @pick="rejectMsg = ''"
        />
        <HistoryList
          :items="history"
          :active-id="currentTask && currentTask.id"
          @select="handleSelect"
        />
      </aside>

      <section class="pane pane-right">
        <ResultPanel :task="currentTask" :busy="busy" :error="errorMsg" />
      </section>
    </main>

    <!-- 状态栏 -->
    <footer class="statusbar">
      <span class="sb-main">{{ statusText }}</span>
      <span class="sb-gap" />
      <span class="sb-item">本次任务 {{ history.length }} 条</span>
      <span class="sb-sep" />
      <span class="sb-item">影像仅在本机处理，不上传网络</span>
      <span class="sb-sep" />
      <span class="sb-item">结果仅供科研与教学参考，不作临床诊断依据</span>
    </footer>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import UploadPanel from './components/UploadPanel.vue'
import ResultPanel from './components/ResultPanel.vue'
import HistoryList from './components/HistoryList.vue'
import { submitInfer, pollTask, getHistory, getHealth } from './api/client'

const modeText = ref('local')
const offline = ref(false)
// 桌面版为无边框窗口，右上角由系统绘制窗口按钮，右侧信息需让出这段宽度
const isElectron = navigator.userAgent.includes('Electron')
const busy = ref(false)
const errorMsg = ref('') // 推理/服务级错误，显示在结果区
const rejectMsg = ref('') // 图像校验未通过，显示在上传区
const currentTask = ref(null)
const history = ref([])

const statusText = computed(() => {
  if (offline.value) return '后端服务未连接，请检查 8080 端口'
  if (rejectMsg.value) return '影像校验未通过，请更换图片'
  if (busy.value) return '正在分析影像…'
  if (currentTask.value && currentTask.value.status === 'success') {
    return `分析完成：DR ${currentTask.value.grade} 级，耗时 ${currentTask.value.cost_ms} ms`
  }
  if (errorMsg.value) return '分析失败，详见右侧提示'
  return '就绪'
})

// 读取后端当前推理模式（local / remote），同时作为后端连通性探测
async function loadHealth() {
  try {
    const health = await getHealth()
    modeText.value = health.infer_mode
    offline.value = false
  } catch (e) {
    offline.value = true
  }
}

// 本次会话（当前进程）内存中的任务列表，刷新页面后由后端内存表重新拉取
async function refreshHistory() {
  try {
    history.value = await getHistory()
  } catch (e) {
    console.warn('查询历史失败', e)
  }
}

async function handleSubmit(file) {
  errorMsg.value = ''
  rejectMsg.value = ''
  currentTask.value = null
  busy.value = true
  try {
    const taskId = await submitInfer(file)
    const task = await pollTask(taskId, {
      onTick: (t) => {
        currentTask.value = t // 轮询过程中的 pending / running 状态先行展示
      }
    })
    currentTask.value = task
  } catch (e) {
    // 图像不合格属于「选图问题」，提示在上传区；其余归为推理/服务错误
    if (e.rejected) {
      rejectMsg.value = e.message || String(e)
    } else {
      errorMsg.value = e.message || String(e)
    }
  } finally {
    busy.value = false
    refreshHistory()
  }
}

function handleSelect(item) {
  currentTask.value = item
  errorMsg.value = ''
}

onMounted(() => {
  loadHealth()
  refreshHistory()
})
</script>

<style scoped>
.app {
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

/* ---------- 标题栏 ---------- */
.titlebar {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  height: 30px;
  padding: 0 10px;
  background: var(--c-head);
  border-bottom: 1px solid var(--c-line);
  /* 桌面版：整条标题栏可拖动窗口；双击由系统处理最大化 */
  -webkit-app-region: drag;
  user-select: none;
}

/* 桌面版右上角是系统窗口按钮，留出 138px */
.titlebar.with-caption {
  padding-right: 148px;
}

.tb-left {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}

.tb-ico {
  flex: none;
}

.tb-name {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--c-ink);
  white-space: nowrap;
}

.tb-ver {
  font-size: 11px;
  color: var(--c-faint);
}

.tb-right {
  display: flex;
  align-items: center;
  gap: 9px;
  flex: none;
  font-size: 11.5px;
  color: var(--c-sub);
}

.tb-item.bad {
  color: var(--c-danger);
  font-weight: 600;
}

.tb-sep {
  width: 1px;
  height: 12px;
  background: var(--c-line);
}

/* ---------- 工作区 ---------- */
.workspace {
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

/* ---------- 状态栏 ---------- */
.statusbar {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  height: 24px;
  padding: 0 10px;
  background: var(--c-head);
  border-top: 1px solid var(--c-line);
  font-size: 11px;
  color: var(--c-sub);
}

.sb-main {
  color: var(--c-text);
}

.sb-gap {
  flex: 1;
}

.sb-sep {
  width: 1px;
  height: 10px;
  background: var(--c-line);
}

@media (max-width: 900px) {
  .app {
    overflow: auto;
  }

  .workspace {
    flex-direction: column;
  }

  .pane-left {
    width: auto;
    border-right: 0;
    border-bottom: 1px solid var(--c-line);
  }
}
</style>
