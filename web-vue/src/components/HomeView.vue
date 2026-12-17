<template>
  <div class="home">
    <div class="home-inner">
      <!-- 第 1 个模块：全部检查（首屏主入口） -->
      <section class="hero">
        <div class="hero-main">
          <span class="hero-eyebrow">
            <i />
            00 · ALL · 综合筛查
          </span>
          <h1 class="hero-title">{{ ALL.name }}</h1>
          <p class="hero-desc">{{ ALL.brief }}</p>
          <div class="hero-actions">
            <button class="hero-btn" @click="$emit('open', ALL_ID)">
              开始全部检查
              <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
                <path d="M4 10h11M11 5.5 15.5 10 11 14.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </button>
            <span class="hero-meta">
              共 <b>{{ TOTAL_COUNT }}</b> 个检查模块
              <i />
              含 <b>{{ SUBTYPE_COUNT }}</b> 个细分检查项
            </span>
          </div>
        </div>

        <div class="hero-visual" aria-hidden="true">
          <svg viewBox="0 0 230 170" width="230" height="170">
            <defs>
              <linearGradient id="hero-ring" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stop-color="#b9cad9" />
                <stop offset="1" stop-color="#7f9bb5" />
              </linearGradient>
              <radialGradient id="hero-glow" cx="50%" cy="50%" r="50%">
                <stop offset="0" stop-color="#9db9d3" stop-opacity=".16" />
                <stop offset="1" stop-color="#9db9d3" stop-opacity="0" />
              </radialGradient>
            </defs>
            <circle cx="132" cy="86" r="82" fill="url(#hero-glow)" />
            <circle cx="132" cy="86" r="68" fill="none" stroke="url(#hero-ring)" stroke-opacity=".45" stroke-width="1.4" />
            <circle cx="132" cy="86" r="52" fill="none" stroke="#7f9bb5" stroke-opacity=".4" stroke-width="1.2" stroke-dasharray="3 7" />
            <circle cx="132" cy="86" r="36" fill="none" stroke="url(#hero-ring)" stroke-opacity=".8" stroke-width="1.8" />
            <circle cx="132" cy="86" r="19" fill="none" stroke="#b9cad9" stroke-opacity=".8" stroke-width="1.5" />
            <circle cx="132" cy="86" r="5.5" fill="#b9cad9" />
            <path d="M42 86h178" stroke="#b9cad9" stroke-opacity=".26" stroke-width="1" stroke-dasharray="4 6" />
            <path d="M132 8v156" stroke="#7f9bb5" stroke-opacity=".2" stroke-width="1" />
            <circle cx="78" cy="42" r="3" fill="#b9cad9" opacity=".75" />
            <circle cx="191" cy="126" r="2.5" fill="#7f9bb5" opacity=".7" />
            <circle cx="188" cy="40" r="2" fill="#ffffff" opacity=".35" />
          </svg>
        </div>
      </section>

      <!-- 单病种模块 -->
      <div class="sec-bar">
        <div class="sec-head">
          <h2>单病种检查</h2>
          <p>选择病症模块，进入后可对细分项单独检查，或对整模块进行全部检查</p>
        </div>
        <div class="filters" role="tablist" aria-label="模块筛选">
          <button
            v-for="f in filters"
            :key="f.key"
            class="filter-btn"
            :class="{ active: filter === f.key }"
            role="tab"
            :aria-selected="filter === f.key"
            @click="filter = f.key"
          >
            {{ f.label }}
            <em class="tnum">{{ f.count }}</em>
          </button>
        </div>
      </div>

      <div class="mod-grid">
        <button
          v-for="m in shownModules"
          :key="m.id"
          class="mod-card"
          :class="m.status"
          :title="`${m.name}（${m.kindText}）`"
          @click="$emit('open', m.id)"
        >
          <span class="mc-top">
            <span class="mc-icon" :class="'tone-' + m.id">{{ m.abbr }}</span>
            <span class="mc-status ready">
              <i />{{ m.group ? '可细分' : '单一检查' }}
            </span>
          </span>

          <span class="mc-body">
            <span class="mc-no">NO.{{ pad(m.no) }}</span>
            <span class="mc-name">{{ m.name }}</span>
            <span class="mc-en">{{ m.en }}</span>
          </span>

          <span class="mc-foot">
            <span class="mc-tag">{{ m.spec || (m.group ? '含细分亚型' : m.children.length ? '含细分项' : '独立分类') }}</span>
            <span class="mc-kind">{{ m.group ? m.checks.length + ' 个细分项' : '单项检查' }}</span>
            <span class="mc-arrow">→</span>
          </span>
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import {
  ALL_ID,
  DISEASE_MODULES,
  GROUP_COUNT,
  STANDALONE_COUNT,
  SUBTYPE_COUNT,
  TOTAL_COUNT,
  getModule
} from '../modules'

defineEmits(['open'])

const ALL = getModule(ALL_ID)
const filter = ref('all')

const filters = [
  { key: 'all', label: '全部', count: TOTAL_COUNT },
  { key: 'group', label: '可细分', count: GROUP_COUNT },
  { key: 'single', label: '独立分类', count: STANDALONE_COUNT }
]

const shownModules = computed(() => {
  if (filter.value === 'group') return DISEASE_MODULES.filter((m) => m.group)
  if (filter.value === 'single') return DISEASE_MODULES.filter((m) => !m.group)
  return DISEASE_MODULES
})

function pad(n) {
  return String(n).padStart(2, '0')
}
</script>

<style scoped>
.home {
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
}

.home-inner {
  max-width: 1420px;
  margin: 0 auto;
  padding: 16px 20px 22px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

/* ---------- 全部检查主入口 ---------- */
.hero {
  position: relative;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 118px;
  padding: 16px 20px;
  border-radius: 4px;
  overflow: hidden;
  color: #fff;
  background: #243b50;
}

.hero::before {
  content: '';
  position: absolute;
  inset: 0;
  background: none;
  pointer-events: none;
}

.hero-main {
  position: relative;
  z-index: 1;
  max-width: 650px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.hero-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.8px;
  color: #a7bdd0;
}

.hero-eyebrow i {
  width: 12px;
  height: 2px;
  border-radius: 0;
  background: #8fb0cd;
}

.hero-title {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  letter-spacing: 0.2px;
  line-height: 1.3;
}

.hero-desc {
  margin: 0;
  max-width: 580px;
  font-size: 12px;
  line-height: 1.6;
  color: rgba(226, 233, 240, 0.82);
}

.hero-actions {
  margin-top: 6px;
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.hero-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 14px;
  border: 0;
  border-radius: 3px;
  background: #f7f6f3;
  color: #243b50;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.16s ease;
}

.hero-btn:hover {
  background: #fff;
}

.hero-meta {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 11.5px;
  color: #b3c4d2;
  white-space: nowrap;
}

.hero-meta b {
  color: #fff;
  font-weight: 700;
}

.hero-meta i {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.4);
}

.hero-visual {
  position: relative;
  z-index: 1;
  flex: none;
  margin-right: 0;
  opacity: 0.42;
}

/* ---------- 分区标题与筛选 ---------- */
.sec-bar {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  margin-top: 2px;
  padding: 0 2px;
}

.sec-head h2 {
  margin: 0;
  font-size: 14.5px;
  font-weight: 700;
  letter-spacing: 0.1px;
  color: var(--ink);
}

.sec-head p {
  margin: 2px 0 0;
  font-size: 11.5px;
  color: var(--sub);
}

.filters {
  display: flex;
  gap: 2px;
  padding: 2px;
  border-radius: 3px;
  background: #e4e2dc;
}

.filter-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 24px;
  padding: 0 9px;
  border: 0;
  border-radius: 2px;
  background: transparent;
  color: var(--sub);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.16s ease, color 0.16s ease, box-shadow 0.16s ease;
}

.filter-btn em {
  font-style: normal;
  font-size: 10px;
  padding: 0 4px;
  border-radius: 2px;
  background: rgba(100, 116, 139, 0.13);
  color: inherit;
}

.filter-btn:hover {
  color: var(--ink);
}

.filter-btn.active {
  background: #fff;
  color: var(--brand-dark);
  box-shadow: var(--shadow-sm);
}

.filter-btn.active em {
  background: var(--brand-soft);
  color: var(--brand-dark);
}

/* ---------- 模块卡片 ---------- */
.mod-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}

.mod-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 108px;
  padding: 11px 12px 9px;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: var(--surface);
  color: var(--text);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: background 0.14s ease, border-color 0.14s ease;
}

.mod-card:hover {
  border-color: var(--brand-line);
  background: #fbfaf8;
}

.mod-card:focus-visible,
.hero-btn:focus-visible,
.filter-btn:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
}

.mod-card.pending {
  background: #fbfaf8;
}

.mod-card.pending:hover {
  border-color: var(--line-strong);
  background: #f5f4f0;
}

.mc-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.mc-icon {
  flex: none;
  width: 30px;
  height: 30px;
  border-radius: 3px;
  display: grid;
  place-items: center;
  font-family: var(--mono);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.4px;
  color: #fff;
  background: var(--brand);
}

.mc-icon.tone-diabetes {
  background: var(--brand);
}

.mc-icon.tone-glaucoma {
  background: #5b7d6d;
}

.mc-icon.tone-pending {
  color: #6c746f;
  background: #eceae5;
  border: 1px solid #dcd9d2;
}

.mc-status {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 6px;
  border-radius: 2px;
  font-size: 10.5px;
  font-weight: 600;
  white-space: nowrap;
}

.mc-status i {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: currentColor;
}

.mc-status.ready {
  color: var(--ok);
  background: var(--ok-soft);
}

.mc-status.pending {
  color: var(--sub);
  background: #ecebe6;
}

.mc-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.mc-no {
  font-family: var(--mono);
  font-size: 10px;
  letter-spacing: 0.4px;
  color: var(--faint);
}

.mc-name {
  font-size: 14px;
  font-weight: 700;
  line-height: 1.35;
  color: var(--ink);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.mc-en {
  min-height: 16px;
  font-size: 11px;
  color: var(--faint);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.mc-foot {
  display: flex;
  align-items: center;
  gap: 7px;
  padding-top: 7px;
  border-top: 1px solid var(--line);
  font-size: 11px;
  color: var(--sub);
}

.mc-tag {
  flex: none;
  padding: 1px 6px;
  border-radius: 2px;
  background: #eceae5;
  font-size: 10.5px;
  color: #5a615c;
}

.mc-kind {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.mc-arrow {
  margin-left: auto;
  color: var(--brand);
  font-size: 13px;
  line-height: 1;
}

.mod-card.pending .mc-arrow {
  color: var(--faint);
}

/* ---------- 响应式 ---------- */
@media (max-width: 1280px) {
  .mod-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 1080px) {
  .hero-visual {
    display: none;
  }

  .mod-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
