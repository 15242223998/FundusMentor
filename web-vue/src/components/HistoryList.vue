<template>
  <div class="panel grow" :class="{ disabled }">
    <div class="panel-head">
      <h2 class="panel-title">检查记录</h2>
      <span class="panel-meta tnum">{{ items.length }} 条 · 关闭软件即清空</span>
    </div>

    <div v-if="items.length" class="tbl">
      <div class="tbl-head">
        <span>时间</span>
        <span>文件</span>
        <span class="cell-res">结果</span>
      </div>
      <div class="tbl-body">
        <div
          v-for="item in items"
          :key="item.id"
          class="tbl-row"
          :class="{ active: item.id === activeId }"
          :title="item.tip"
          @click="pick(item)"
        >
          <span class="mono">{{ clockOf(item.created_at) }}</span>
          <span class="cell-name">{{ item.name }}</span>
          <span class="cell-res tnum" :class="toneClass(item)">{{ item.text }}</span>
        </div>
      </div>
    </div>

    <p v-else class="empty">本次运行尚无检查记录。</p>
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
.grow {
  flex: 1;
  min-height: 0;
}

.disabled .tbl-row {
  cursor: default;
}

.disabled .tbl-body {
  opacity: 0.65;
}

.tbl-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

/* 结果列放宽到 60px，容纳「可疑3项 / 未见异常」 */
.tbl-head,
.tbl-row {
  grid-template-columns: 52px minmax(0, 1fr) 60px;
}

.cell-name {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  color: var(--c-text);
}

.cell-res {
  text-align: right;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  white-space: nowrap;
}

.empty {
  margin: 0;
  padding: 10px 9px;
  font-size: 11.5px;
  color: var(--c-faint);
}
</style>
