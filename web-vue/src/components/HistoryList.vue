<template>
  <div class="card hist-card" :class="{ disabled }">
    <div class="card-head">
      <h2 class="card-title">检查记录</h2>
      <span class="card-meta"><b class="tnum">{{ items.length }}</b> 条 · 关闭即清空</span>
    </div>

    <div v-if="items.length" class="hist-list">
      <button
        v-for="item in items"
        :key="item.id"
        class="hist-row"
        :class="{ active: item.id === activeId }"
        :title="item.tip"
        @click="pick(item)"
      >
        <span class="hr-dot" :class="toneClass(item)" />
        <span class="hr-main">
          <span class="hr-name">{{ item.name }}</span>
          <span class="hr-time tnum">{{ clockOf(item.created_at) }}</span>
        </span>
        <span class="hr-res" :class="toneClass(item)">{{ item.text }}</span>
      </button>
    </div>

    <div v-else class="hist-empty">
      <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
        <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="3 3" />
        <path d="M12 7.8V12l2.8 1.7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      <p>本次运行尚无检查记录</p>
    </div>
  </div>
</template>

<script setup>
const props = defineProps({
  items: { type: Array, default: () => [] },
  activeId: { type: String, default: '' },
  disabled: { type: Boolean, default: false }
})
const emit = defineEmits(['select'])

function pick(item) {
  if (props.disabled) return
  emit('select', item)
}

function clockOf(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleTimeString('zh-CN', { hour12: false })
}

function toneClass(item) {
  if (item.tone === 'bad') return 'c-bad'
  if (item.tone === 'faint') return 'c-faint'
  return 'c-' + item.tone
}
</script>

<style scoped>
.hist-card {
  flex: 1;
  min-height: 0;
}

.hist-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 8px 9px;
}

.hist-row {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  padding: 5px 7px;
  border: 1px solid transparent;
  border-radius: 2px;
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease;
}

.hist-row:hover {
  background: var(--surface-2);
}

.hist-row.active {
  background: var(--brand-soft);
  border-color: var(--brand-line);
}

.disabled .hist-row {
  cursor: default;
}

.disabled .hist-list {
  opacity: 0.65;
}

.hr-dot {
  flex: none;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
  color: var(--faint);
}

.hr-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.hr-name {
  font-size: 12px;
  font-weight: 500;
  color: var(--ink);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.hr-time {
  font-size: 10px;
  color: var(--faint);
}

.hr-res {
  flex: none;
  padding: 1px 6px;
  border-radius: 2px;
  font-size: 10.5px;
  font-weight: 700;
  white-space: nowrap;
  color: var(--sub);
  background: #ecebe6;
}

/* ---------- 结果色调 ---------- */
.c-faint {
  color: var(--faint);
}

.c-bad {
  color: var(--danger);
}

.hr-dot.c-g0 { color: var(--g0); }
.hr-dot.c-g1 { color: var(--g1); }
.hr-dot.c-g2 { color: var(--g2); }
.hr-dot.c-g3 { color: var(--g3); }
.hr-dot.c-g4 { color: var(--g4); }
.hr-dot.c-bad { color: var(--danger); }
.hr-dot.c-faint { color: var(--faint); }

.hr-res.c-g0 { color: #2f5f47; background: #eef4f0; }
.hr-res.c-g1 { color: #506c31; background: #f2f5ea; }
.hr-res.c-g2 { color: #8a5f22; background: #faf4e8; }
.hr-res.c-g3 { color: #924725; background: #fbf1ea; }
.hr-res.c-g4 { color: #85302c; background: #f9eeed; }
.hr-res.c-bad { color: #85302c; background: #f9eeed; }
.hr-res.c-faint { color: var(--sub); background: #ecebe6; }

/* ---------- 空状态 ---------- */
.hist-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 28px 16px;
  color: #cfccc4;
}

.hist-empty p {
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--faint);
}
</style>
