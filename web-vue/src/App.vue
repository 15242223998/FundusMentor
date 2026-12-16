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
        <span class="tb-name">眼底影像多病种智能筛查系统</span>
        <span class="tb-ver">V2.0</span>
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

    <!-- 主视图：模块首页 / 模块工作区 -->
    <main class="workspace">
      <HomeView v-if="view === 'home'" @open="openModule" />
      <ModuleView
        v-else
        :key="view"
        :module-id="view"
        @back="goHome"
        @open="openModule"
        @status="onStatus"
        @changed="refreshCount"
      />
    </main>

    <!-- 状态栏 -->
    <footer class="statusbar">
      <span class="sb-main">{{ statusMain }}</span>
      <span class="sb-gap" />
      <span class="sb-item">本次会话 {{ recordCount }} 条</span>
      <span class="sb-sep" />
      <span class="sb-item">演示模式：当前结果为界面演示数据</span>
      <span class="sb-sep" />
      <span class="sb-item">影像仅在本机处理，不上传网络</span>
      <span class="sb-sep" />
      <span class="sb-item">结果仅供科研与教学参考，不作临床诊断依据</span>
    </footer>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import HomeView from './components/HomeView.vue'
import ModuleView from './components/ModuleView.vue'
import { countRecords, getHealth } from './api/client'
import { getModule } from './modules'

const view = ref('home')
const modeText = ref('local')
const offline = ref(false)
// 桌面版为无边框窗口，右上角由系统绘制窗口按钮，右侧信息需让出这段宽度
const isElectron = navigator.userAgent.includes('Electron')

const statusMain = ref('就绪 · 请选择检查模块')
const recordCount = ref(0)

// 用 hash 记住当前模块（刷新/前进后退可回到同一模块），格式：#/module/<id>
function applyHash() {
  const m = location.hash.match(/^#\/module\/([\w-]+)$/)
  if (m && getModule(m[1])) {
    view.value = m[1]
    statusMain.value = '就绪 · 请上传眼底影像'
  } else {
    view.value = 'home'
    statusMain.value = '就绪 · 请选择检查模块'
  }
}

function openModule(id) {
  view.value = id
  statusMain.value = '就绪 · 请上传眼底影像'
  if (location.hash !== `#/module/${id}`) location.hash = `#/module/${id}`
}

function goHome() {
  view.value = 'home'
  statusMain.value = '就绪 · 请选择检查模块'
  if (location.hash) location.hash = ''
}

function onStatus(text) {
  statusMain.value = text
}

function refreshCount() {
  recordCount.value = countRecords()
}

onMounted(async () => {
  applyHash()
  refreshCount()
  window.addEventListener('hashchange', applyHash)
  try {
    const health = await getHealth()
    modeText.value = health.infer_mode
    offline.value = false
  } catch (e) {
    offline.value = true
  }
})

onBeforeUnmount(() => window.removeEventListener('hashchange', applyHash))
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
  white-space: nowrap;
}

.sb-main {
  color: var(--c-text);
  overflow: hidden;
  text-overflow: ellipsis;
}

.sb-gap {
  flex: 1;
  min-width: 8px;
}

.sb-sep {
  width: 1px;
  height: 10px;
  background: var(--c-line);
}

@media (max-width: 1180px) {
  .sb-item:nth-last-of-type(1) {
    display: none;
  }
}
</style>
