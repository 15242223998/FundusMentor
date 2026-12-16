<template>
  <div class="home">
    <div class="panel home-panel">
      <div class="panel-head">
        <h2 class="panel-title">检查模块</h2>
        <span class="panel-meta tnum">
          共 {{ MODULES.length }} 个 · 已接入 {{ READY_COUNT }} · 待定 {{ PENDING_COUNT }}
        </span>
      </div>

      <div class="panel-body home-body">
        <!-- 第 1 个模块：全部检查（整行，优先点击） -->
        <button class="all-tile" @click="$emit('open', ALL_ID)">
          <span class="all-bar" />
          <span class="all-label">
            <span class="all-name">{{ ALL.name }}</span>
            <span class="all-en mono">ALL</span>
          </span>
          <span class="all-desc">{{ ALL.brief }}</span>
          <span class="all-meta">
            <span class="all-meta-k tnum">已接入 {{ READY_COUNT }} 项 · 待定 {{ PENDING_COUNT }} 项</span>
            <span class="all-enter">进入</span>
          </span>
        </button>

        <!-- 第 2~21 个模块：单病种 / 待定占位 -->
        <div class="grid">
          <button
            v-for="m in DISEASE_MODULES"
            :key="m.id"
            class="tile"
            :title="`${m.name}（${m.kindText}）`"
            @click="$emit('open', m.id)"
          >
            <span class="tile-top">
              <span class="tile-no tnum">{{ pad(m.no) }}</span>
              <span class="tile-abbr">{{ m.abbr }}</span>
              <span class="tile-st" :class="m.status">
                <i class="st-dot" />{{ m.status === 'ready' ? '已接入' : '待定' }}
              </span>
            </span>
            <span class="tile-name">{{ m.name }}</span>
            <span class="tile-foot">
              <span class="tile-cat">{{ m.category }}</span>
              <span class="tile-kind">{{ m.kindText }}</span>
            </span>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import {
  ALL_ID,
  DISEASE_MODULES,
  MODULES,
  PENDING_COUNT,
  READY_COUNT,
  getModule
} from '../modules'

defineEmits(['open'])

const ALL = getModule(ALL_ID)

function pad(n) {
  return String(n).padStart(2, '0')
}
</script>

<style scoped>
.home {
  flex: 1;
  min-width: 0;
  min-height: 0;
  padding: 7px;
  display: flex;
  flex-direction: column;
}

.home-panel {
  flex: 1;
  min-height: 0;
}

.home-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

/* ---------- 全部检查：独占一行的入口 ---------- */
.all-tile {
  position: relative;
  flex: none;
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  height: 58px;
  padding: 0 12px 0 0;
  border: 1px solid var(--c-line);
  border-radius: 2px;
  background: var(--c-head-2);
  font-family: inherit;
  color: var(--c-text);
  text-align: left;
  cursor: pointer;
  overflow: hidden;
}

.all-tile:hover {
  border-color: #a8b2bd;
  background: #f3f6fa;
}

.all-tile:focus-visible,
.tile:focus-visible {
  outline: 2px solid var(--c-accent);
  outline-offset: -2px;
}

.all-bar {
  flex: none;
  align-self: stretch;
  width: 4px;
  background: var(--c-accent);
}

.all-label {
  flex: none;
  display: flex;
  align-items: baseline;
  gap: 6px;
  padding-left: 2px;
}

.all-name {
  font-size: 15px;
  font-weight: 700;
  color: var(--c-ink);
  white-space: nowrap;
}

.all-en {
  font-size: 10.5px;
  color: var(--c-faint);
}

.all-desc {
  flex: 1;
  min-width: 0;
  font-size: 11.5px;
  color: var(--c-sub);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.all-meta {
  flex: none;
  display: flex;
  align-items: center;
  gap: 12px;
}

.all-meta-k {
  font-size: 11px;
  color: var(--c-faint);
  white-space: nowrap;
}

.all-enter {
  padding: 2px 9px;
  border: 1px solid #16456f;
  border-radius: 2px;
  background: linear-gradient(#22629e, #1a5085);
  color: #fff;
  font-size: 11.5px;
  font-weight: 600;
}

.all-tile:hover .all-enter {
  background: linear-gradient(#276da8, #1c568f);
}

/* ---------- 其余 20 个模块：表格状密排网格 ---------- */
.grid {
  flex: none;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  border-top: 1px solid var(--c-line-soft);
  border-left: 1px solid var(--c-line-soft);
}

.tile {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 3px;
  min-height: 80px;
  padding: 8px 10px 7px;
  border: 0;
  border-right: 1px solid var(--c-line-soft);
  border-bottom: 1px solid var(--c-line-soft);
  border-radius: 0;
  background: var(--c-surface);
  font-family: inherit;
  color: var(--c-text);
  text-align: left;
  cursor: pointer;
}

.tile:hover {
  background: #f3f6fa;
  box-shadow: inset 0 0 0 1px #b9c4d0;
}

.tile-top {
  display: flex;
  align-items: center;
  gap: 6px;
}

.tile-no {
  font-size: 10.5px;
  color: var(--c-faint);
}

.tile-abbr {
  font-family: Consolas, 'Courier New', monospace;
  font-size: 11px;
  font-weight: 700;
  color: var(--c-accent);
  letter-spacing: 0.4px;
}

.tile-st {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 10.5px;
  white-space: nowrap;
}

.st-dot {
  width: 5px;
  height: 5px;
  background: currentColor;
}

.tile-st.ready {
  color: var(--c-ok);
}

.tile-st.pending {
  color: var(--c-faint);
}

.tile-name {
  font-size: 13px;
  font-weight: 700;
  color: var(--c-ink);
  line-height: 1.35;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.tile-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-top: auto;
  font-size: 11px;
  color: var(--c-faint);
  white-space: nowrap;
}

.tile-cat {
  color: var(--c-sub);
}

@media (max-width: 1180px) {
  .all-desc {
    display: none;
  }

  .grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
</style>
