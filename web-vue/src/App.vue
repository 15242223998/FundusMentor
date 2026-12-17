<template>
  <div class="app-shell">
    <!-- 左侧导航栏 -->
    <aside class="sidebar">
      <div class="brand">
        <span class="brand-mark">
          <svg viewBox="0 0 32 32" width="22" height="22" aria-hidden="true">
            <circle cx="16" cy="16" r="11.5" fill="none" stroke="currentColor" stroke-width="1.8" opacity=".55" />
            <circle cx="16" cy="16" r="6.5" fill="none" stroke="currentColor" stroke-width="1.8" />
            <circle cx="16" cy="16" r="2.4" fill="currentColor" />
            <path d="M4 16h3.5M24.5 16H28" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
          </svg>
        </span>
        <span class="brand-text">
          <b>FundusMentor</b>
          <small>多病种眼底筛查工作台</small>
        </span>
      </div>

      <nav class="nav">
        <p class="nav-label">工作台</p>
        <button class="nav-item" :class="{ active: view === 'home' }" @click="goHome">
          <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
            <rect x="2.8" y="2.8" width="5.8" height="5.8" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.5" />
            <rect x="11.4" y="2.8" width="5.8" height="5.8" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.5" />
            <rect x="2.8" y="11.4" width="5.8" height="5.8" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.5" />
            <rect x="11.4" y="11.4" width="5.8" height="5.8" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.5" />
          </svg>
          <span>检查首页</span>
        </button>
        <button class="nav-item" :class="{ active: view === ALL_ID }" @click="openModule(ALL_ID)">
          <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
            <path d="M3 6.2 10 2.8l7 3.4-7 3.4-7-3.4Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
            <path d="m3 10 7 3.4 7-3.4M3 13.8 10 17.2l7-3.4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
          </svg>
          <span>全部检查</span>
        </button>
      </nav>

      <div class="nav-progress">
        <div class="np-head">
          <span>检查模块</span>
          <b class="tnum">{{ TOTAL_COUNT }} 个</b>
        </div>
        <div class="np-track"><i style="width: 100%" /></div>
        <p>共 {{ SUBTYPE_COUNT }} 个细分检查项，其中 {{ GROUP_COUNT }} 个模块可细分检查</p>
      </div>

      <div class="side-foot">
        <div class="sf-row">
          <span class="sf-dot" :class="{ off: offline }" />
          {{ offline ? '后端未连接' : '服务运行正常' }}
        </div>
        <div class="sf-meta">V2.0 · 本地影像处理</div>
      </div>
    </aside>

    <!-- 主区域 -->
    <div class="main" :class="{ 'with-dock': devState.enabled }">
      <header class="topbar" :class="{ 'with-caption': isElectron }">
        <div class="tb-title">
          <div class="tb-line">
            <h1>眼底影像多病种智能筛查系统</h1>
            <span class="tb-ver">V2.0</span>
          </div>
          <p class="tb-status">
            <i class="pulse" :class="{ off: offline }" />
            <span>{{ statusMain }}</span>
          </p>
        </div>

        <div class="tb-chips">
          <span class="chip">
            <svg viewBox="0 0 20 20" width="13" height="13" aria-hidden="true">
              <rect x="5.5" y="5.5" width="9" height="9" rx="2" fill="none" stroke="currentColor" stroke-width="1.5" />
              <path d="M8 5.5V3M12 5.5V3M8 17v-2.5M12 17v-2.5M5.5 8H3M5.5 12H3M17 8h-2.5M17 12h-2.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
            </svg>
            {{ modeText === 'local' ? '本地引擎 · CPU' : '远端推理' }}
          </span>
          <span class="chip">
            <svg viewBox="0 0 20 20" width="13" height="13" aria-hidden="true">
              <path d="M4 5.5h12v9H4z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
              <path d="M4 9.5h12M8.5 5.5v9" stroke="currentColor" stroke-width="1.4" />
            </svg>
            本次会话 {{ recordCount }} 条
          </span>
          <span
            class="chip warn"
            :class="{ dev: devState.enabled }"
            :title="devState.enabled ? '开发者模式已开启，重新启动软件后自动关闭' : '当前结果为界面演示数据'"
            @click="onDemoChipClick"
          >
            <svg viewBox="0 0 20 20" width="13" height="13" aria-hidden="true">
              <circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" stroke-width="1.5" />
              <path d="M10 6.2v4.4M10 13.6v.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
            </svg>
            {{ devState.enabled ? '开发者模式' : '演示模式' }}
          </span>
        </div>
      </header>

      <main class="content">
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
    </div>

    <!-- 开发者模式（隐藏）：屏幕底部的模型运行追踪面板 -->
    <DevProgressDock v-if="devState.enabled" />

    <!-- 从演示模式进入开发者模式的密码弹窗（每次进入都需输入） -->
    <DevPasswordDialog v-if="pwdOpen" @ok="onPwdOk" @cancel="pwdOpen = false" />
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import HomeView from './components/HomeView.vue'
import ModuleView from './components/ModuleView.vue'
import DevProgressDock from './components/DevProgressDock.vue'
import DevPasswordDialog from './components/DevPasswordDialog.vue'
import { countRecords, getHealth } from './api'
import { devState, disableDevMode, enableDevMode } from './devtools'
import { ALL_ID, GROUP_COUNT, SUBTYPE_COUNT, TOTAL_COUNT, getModule } from './modules'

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

// 隐藏入口：连续点击右上角「演示模式」5 次
//   演示模式 → 开发者模式：每次都要弹出密码窗口验证
//   开发者模式 → 演示模式：无需密码，直接退出
let demoClicks = 0
let demoLastAt = 0
const pwdOpen = ref(false)

function onDemoChipClick() {
  const t = performance.now()
  if (t - demoLastAt > 1200) demoClicks = 0
  demoLastAt = t
  demoClicks += 1
  if (demoClicks < 5) return
  demoClicks = 0
  if (devState.enabled) {
    disableDevMode()
  } else {
    pwdOpen.value = true
  }
}

function onPwdOk() {
  pwdOpen.value = false
  enableDevMode()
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
.app-shell {
  height: 100%;
  display: flex;
  overflow: hidden;
  background: var(--bg);
}

/* ---------- 左侧深色导航 ---------- */
.sidebar {
  position: relative;
  flex: none;
  width: 224px;
  display: flex;
  flex-direction: column;
  color: #c2c9cf;
  background: var(--navy);
  border-right: 1px solid rgba(255, 255, 255, 0.06);
  overflow: hidden;
}

.brand {
  flex: none;
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 14px 14px 12px;
  -webkit-app-region: drag;
}

.brand-mark {
  flex: none;
  width: 30px;
  height: 30px;
  border-radius: 3px;
  display: grid;
  place-items: center;
  color: #fff;
  background: var(--brand);
}

.brand-text {
  min-width: 0;
  display: flex;
  flex-direction: column;
  line-height: 1.25;
}

.brand-text b {
  font-size: 14.5px;
  font-weight: 700;
  letter-spacing: 0.1px;
  color: #eef1f3;
}

.brand-text small {
  margin-top: 2px;
  font-size: 10px;
  letter-spacing: 0.2px;
  color: #8e9aa3;
  white-space: nowrap;
}

.nav {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 6px 8px 0;
  overflow-y: auto;
}

.nav-label {
  margin: 8px 8px 4px;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.6px;
  color: #6f7b85;
}

.nav-item {
  position: relative;
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  height: 32px;
  padding: 0 9px;
  border: 0;
  border-radius: 3px;
  background: transparent;
  color: #bcc4ca;
  font-size: 12.5px;
  font-weight: 500;
  text-align: left;
  cursor: pointer;
  transition: background 0.16s ease, color 0.16s ease;
  -webkit-app-region: no-drag;
}

.nav-item + .nav-item {
  margin-top: 2px;
}

.nav-item svg {
  flex: none;
  opacity: 0.85;
}

.nav-item:hover {
  background: rgba(255, 255, 255, 0.06);
  color: #fff;
}

.nav-item.active {
  background: rgba(143, 176, 205, 0.2);
  color: #fff;
}

.nav-item.active::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 2px;
  border-radius: 0;
  background: #8fb0cd;
}

.nav-progress {
  flex: none;
  margin: 0 12px 12px;
  padding: 9px 9px 9px;
  border-radius: 3px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.07);
}

.np-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  font-size: 11px;
  color: #98a6b0;
}

.np-head b {
  color: #e8ecef;
  font-size: 11.5px;
  font-weight: 700;
}

.np-track {
  height: 4px;
  margin: 6px 0 6px;
  border-radius: 1px;
  background: rgba(255, 255, 255, 0.1);
  overflow: hidden;
}

.np-track i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: #8fb0cd;
}

.nav-progress p {
  margin: 0;
  font-size: 10.5px;
  line-height: 1.55;
  color: #7c8a94;
}

.side-foot {
  flex: none;
  margin-top: auto;
  padding: 10px 14px 12px;
  border-top: 1px solid rgba(255, 255, 255, 0.07);
  background: rgba(0, 0, 0, 0.12);
}

.sf-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11.5px;
  color: #bcc4ca;
}

.sf-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #6fae8b;
}

.sf-dot.off {
  background: #cf6a64;
}

.sf-meta {
  margin-top: 5px;
  font-size: 10.5px;
  color: #6f7b85;
}

/* ---------- 主区域 ---------- */
.main {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

/* 开发者模式底部追踪面板高度，避免内容被遮挡 */
.main.with-dock {
  padding-bottom: 176px;
}

.topbar {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  height: 46px;
  padding: 0 18px;
  background: #fff;
  border-bottom: 1px solid var(--line);
  -webkit-app-region: drag;
  user-select: none;
  z-index: 5;
}

/* 桌面版右上角是系统窗口按钮，留出 138px + 间距 */
.topbar.with-caption {
  padding-right: 150px;
}

.tb-title {
  min-width: 0;
}

.tb-line {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.tb-line h1 {
  margin: 0;
  font-size: 14.5px;
  font-weight: 700;
  letter-spacing: 0.1px;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tb-ver {
  flex: none;
  padding: 1px 6px;
  border-radius: 2px;
  border: 1px solid var(--brand-line);
  background: var(--brand-soft);
  color: var(--brand-dark);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.3px;
}

.tb-status {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 1px 0 0;
  font-size: 11px;
  color: var(--sub);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pulse {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ok);
}

.pulse.off {
  background: var(--danger);
}

@keyframes pulse {
  0% {
    box-shadow: 0 0 0 0 rgba(63, 122, 92, 0.4);
  }
  70% {
    box-shadow: 0 0 0 5px rgba(63, 122, 92, 0);
  }
  100% {
    box-shadow: 0 0 0 0 rgba(63, 122, 92, 0);
  }
}

.tb-chips {
  flex: none;
  display: flex;
  align-items: center;
  gap: 6px;
}

.chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 22px;
  padding: 0 8px;
  border-radius: 2px;
  border: 1px solid var(--line);
  background: #f4f3f0;
  color: var(--sub);
  font-size: 11px;
  white-space: nowrap;
}

.chip.warn {
  background: var(--amber-soft);
  border-color: #e0cba6;
  color: #8a5f22;
  user-select: none;
}

.chip.warn.dev {
  background: #232a30;
  border-color: #232a30;
  color: #ead9b8;
}

.content {
  flex: 1;
  min-height: 0;
  min-width: 0;
  display: flex;
  background: var(--bg);
}

@media (max-width: 1240px) {
  .tb-chips .chip:first-child {
    display: none;
  }
}
</style>
