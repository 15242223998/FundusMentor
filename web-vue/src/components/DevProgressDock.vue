<template>
  <div class="dev-dock" role="complementary" aria-label="模型运行追踪">
    <div class="dd-head">
      <span class="dd-badge">DEV</span>
      <span class="dd-name">模型运行追踪</span>
      <template v-if="run">
        <span class="dd-sep">/</span>
        <span class="dd-task" :title="run.file">{{ run.title }}<template v-if="run.file"> · {{ run.file }}</template></span>
        <span class="dd-state" :class="run.status"><i />{{ stateText }}</span>
      </template>
      <span class="dd-spacer" />
      <template v-if="run">
        <span class="dd-stat">步骤<b>{{ run.doneCount }}/{{ run.totalCount }}</b></span>
        <span class="dd-stat">耗时<b>{{ elapsedText }}</b></span>
      </template>
      <button v-if="run" class="dd-btn" title="清空追踪记录" @click="clearRuns">清空</button>
      <button class="dd-btn" title="退出开发者模式" @click="disableDevMode">退出</button>
    </div>

    <div class="dd-track" :class="{ live: run && run.status === 'running' }">
      <i :style="{ width: percent + '%' }" />
    </div>

    <div v-if="run" class="dd-body">
      <div class="dd-now">
        <span class="dd-now-k">{{ cur ? `#${pad(cur.id)} · ${cur.module || run.title}` : `${run.title} · 已结束` }}</span>
        <template v-if="cur">
          <b class="dd-now-model">{{ cur.model }}</b>
          <span class="dd-now-step">{{ cur.step }}</span>
          <p class="dd-now-detail">{{ cur.detail }}</p>
        </template>
        <template v-else>
          <b class="dd-now-model">{{ run.summary || stateText }}</b>
          <p class="dd-now-detail">
            {{ run.status === 'done' ? '全部分析步骤已完成，共 ' + run.steps.length + ' 步' : '任务在中途结束' }}
          </p>
        </template>
      </div>

      <div ref="logEl" class="dd-log">
        <div v-for="s in run.steps" :key="s.id" class="dd-row" :class="[s.status, { cur: s.status === 'running' }]">
          <span class="dd-c-no">{{ pad(s.id) }}</span>
          <span class="dd-c-mod">{{ s.module || '—' }}</span>
          <span class="dd-c-model">{{ s.model }}</span>
          <span class="dd-c-step">{{ s.step }}</span>
          <span class="dd-c-note">{{ s.status === 'running' ? s.detail : s.note || s.detail }}</span>
          <span class="dd-c-cost">{{ s.status === 'running' ? '…' : `${s.costMs} ms` }}</span>
        </div>
        <div v-if="run.steps.length === 0" class="dd-wait">等待首个步骤…</div>
      </div>
    </div>

    <div v-else class="dd-empty">等待分析任务：上传眼底影像后，此处实时显示各模型的执行阶段、耗时与判定结果</div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { clearRuns, devState, disableDevMode } from '../devtools'

const now = ref(performance.now())
const logEl = ref(null)
let timer = 0

const run = computed(() => {
  const { runs, activeRunId } = devState
  return runs.find((r) => r.id === activeRunId) || runs[0] || null
})

const cur = computed(() => {
  const r = run.value
  if (!r) return null
  for (let i = r.steps.length - 1; i >= 0; i--) {
    if (r.steps[i].status === 'running') return r.steps[i]
  }
  return null
})

const stateText = computed(() => {
  const s = run.value && run.value.status
  return s === 'running' ? '运行中' : s === 'done' ? '已完成' : s === 'failed' ? '运行失败' : ''
})

const percent = computed(() => {
  const r = run.value
  if (!r) return 0
  if (r.status === 'done') return 100
  return Math.min(100, Math.round((r.doneCount / (r.totalCount || 1)) * 100))
})

const elapsedText = computed(() => {
  const r = run.value
  if (!r) return ''
  const ms = Math.max(0, Math.round((r.endedAt || now.value) - r.startedAt))
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(2)} s`
})

function pad(n) {
  return String(n).padStart(2, '0')
}

watch(
  () => [run.value && run.value.id, run.value && run.value.steps.length],
  async () => {
    await nextTick()
    const el = logEl.value
    if (el) el.scrollTop = el.scrollHeight
  },
  { immediate: true }
)

onMounted(() => {
  timer = setInterval(() => {
    now.value = performance.now()
  }, 80)
})

onBeforeUnmount(() => clearInterval(timer))
</script>

<style scoped>
.dev-dock {
  position: fixed;
  left: 224px;
  right: 0;
  bottom: 0;
  z-index: 60;
  height: 176px;
  display: flex;
  flex-direction: column;
  background: #1c2228;
  color: #c6d0d8;
  border-top: 1px solid #3a4650;
  font-family: var(--mono);
  font-size: 11px;
}

/* ---------- 头部 ---------- */
.dd-head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 7px;
  height: 28px;
  padding: 0 10px;
  background: #232b32;
  border-bottom: 1px solid #313c45;
  white-space: nowrap;
  min-width: 0;
  user-select: none;
}

.dd-badge {
  flex: none;
  padding: 1px 5px;
  border-radius: 2px;
  background: #b5782f;
  color: #1c1408;
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.5px;
}

.dd-name {
  flex: none;
  color: #e6ecf1;
  font-family: var(--font);
  font-weight: 700;
  font-size: 11.5px;
}

.dd-sep {
  color: #55636e;
}

.dd-task {
  min-width: 0;
  max-width: 340px;
  overflow: hidden;
  text-overflow: ellipsis;
  color: #9fb0bd;
  font-family: var(--font);
  font-size: 11px;
}

.dd-state {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 6px 1px 5px;
  border-radius: 2px;
  font-family: var(--font);
  font-size: 10px;
}

.dd-state i {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: currentColor;
}

.dd-state.running {
  color: #8fb8d8;
  background: rgba(143, 176, 205, 0.14);
}

.dd-state.done {
  color: #7fbf98;
  background: rgba(111, 174, 139, 0.14);
}

.dd-state.failed {
  color: #d98a84;
  background: rgba(207, 106, 100, 0.16);
}

.dd-spacer {
  flex: 1;
}

.dd-stat {
  flex: none;
  color: #7c8c98;
  font-family: var(--font);
  font-size: 10.5px;
}

.dd-stat b {
  margin-left: 4px;
  color: #e2e9ee;
  font-family: var(--mono);
  font-weight: 600;
}

.dd-btn {
  flex: none;
  height: 19px;
  padding: 0 7px;
  border: 1px solid #3c4852;
  border-radius: 2px;
  background: transparent;
  color: #9fb0bd;
  font-family: var(--font);
  font-size: 10.5px;
  cursor: pointer;
}

.dd-btn:hover {
  border-color: #5a6b78;
  color: #e6ecf1;
}

/* ---------- 进度条 ---------- */
.dd-track {
  flex: none;
  height: 3px;
  background: #2a333b;
  overflow: hidden;
}

.dd-track i {
  display: block;
  height: 100%;
  min-width: 0;
  background-color: #4a7ea8;
  transition: width 0.16s linear;
}

.dd-track.live i {
  background-image: linear-gradient(90deg, rgba(255, 255, 255, 0.22) 0 5px, transparent 5px 10px);
  background-size: 10px 100%;
  animation: dd-stripe 0.6s linear infinite;
}

@keyframes dd-stripe {
  from {
    background-position: 0 0;
  }
  to {
    background-position: 10px 0;
  }
}

/* ---------- 主体 ---------- */
.dd-body {
  flex: 1;
  min-height: 0;
  display: flex;
}

.dd-now {
  flex: none;
  width: 238px;
  min-width: 0;
  padding: 9px 12px 8px;
  border-right: 1px solid #2c363f;
  display: flex;
  flex-direction: column;
  gap: 1px;
  overflow: hidden;
}

.dd-now-k {
  font-size: 9.5px;
  letter-spacing: 0.3px;
  color: #71828f;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dd-now-model {
  margin-top: 2px;
  color: #f0f4f7;
  font-family: var(--font);
  font-size: 14px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dd-now-step {
  color: #9dc3e0;
  font-family: var(--font);
  font-size: 11.5px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dd-now-detail {
  margin: 4px 0 0;
  font-size: 10.5px;
  line-height: 1.55;
  color: #8a9aa6;
}

.dd-log {
  flex: 1;
  min-width: 0;
  overflow-y: auto;
  padding: 3px 0;
}

.dd-log::-webkit-scrollbar {
  width: 8px;
}

.dd-log::-webkit-scrollbar-thumb {
  background: #3a4650;
}

.dd-log::-webkit-scrollbar-track {
  background: transparent;
}

.dd-row {
  display: grid;
  grid-template-columns: 30px 78px 74px 122px minmax(0, 1fr) 58px;
  align-items: center;
  gap: 8px;
  height: 21px;
  padding: 0 12px;
  font-size: 10.5px;
  color: #93a2ad;
  white-space: nowrap;
}

.dd-row.cur {
  background: rgba(74, 126, 168, 0.2);
}

.dd-row.cur .dd-c-note {
  color: #dfe8ef;
}

.dd-row.done .dd-c-note {
  color: #b9c6cf;
}

.dd-row.failed .dd-c-note {
  color: #d98a84;
}

.dd-c-no {
  color: #5f707c;
}

.dd-c-mod {
  color: #8a9aa6;
  font-family: var(--font);
  overflow: hidden;
  text-overflow: ellipsis;
}

.dd-c-model {
  color: #d7b88a;
  font-family: var(--font);
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dd-c-step {
  color: #c9d5de;
  font-family: var(--font);
  overflow: hidden;
  text-overflow: ellipsis;
}

.dd-c-note {
  overflow: hidden;
  text-overflow: ellipsis;
}

.dd-c-cost {
  text-align: right;
  color: #6d7f8b;
}

.dd-wait {
  padding: 8px 14px;
  color: #71828f;
}

.dd-empty {
  flex: 1;
  display: grid;
  place-items: center;
  color: #7c8c98;
  font-family: var(--font);
  font-size: 11.5px;
}

@media (max-width: 1120px) {
  .dd-now {
    display: none;
  }

  .dd-row {
    grid-template-columns: 30px 0 74px 122px minmax(0, 1fr) 58px;
  }

  .dd-c-mod {
    visibility: hidden;
  }
}
</style>
