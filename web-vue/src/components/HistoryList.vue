<template>
  <div class="panel grow">
    <div class="panel-head">
      <h2 class="panel-title">会话记录</h2>
      <span class="panel-meta tnum">{{ items.length }} 条 · 关闭软件即清空</span>
    </div>

    <div v-if="items.length" class="tbl">
      <div class="tbl-head">
        <span>时间</span>
        <span>文件</span>
        <span class="cell-grade">级别</span>
      </div>
      <div class="tbl-body">
        <div
          v-for="item in items"
          :key="item.id"
          class="tbl-row"
          :class="{ active: item.id === activeId }"
          :title="tooltip(item)"
          @click="$emit('select', item)"
        >
          <span class="mono">{{ clockOf(item.created_at) }}</span>
          <span class="cell-name">{{ item.display_name || item.original_img }}</span>
          <span class="cell-grade" :class="gradeClass(item)">{{ gradeCell(item) }}</span>
        </div>
      </div>
    </div>

    <p v-else class="empty">本次运行尚无分析记录。</p>
  </div>
</template>

<script setup>
defineProps({
  items: { type: Array, default: () => [] },
  activeId: { type: String, default: '' }
})
defineEmits(['select'])

function clockOf(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleTimeString('zh-CN', { hour12: false })
}

function gradeCell(item) {
  if (item.status === 'success') return String(item.grade)
  if (item.status === 'failed') return '×'
  return '…'
}

function gradeClass(item) {
  return item.status === 'success' ? 'g' + item.grade : 'none'
}

function tooltip(item) {
  const name = item.display_name || item.original_img
  if (item.status === 'failed') return `${name}\n失败：${item.error || '未知原因'}`
  if (item.status === 'success') return `${name}\nDR ${item.grade} 级 · 耗时 ${item.cost_ms} ms`
  return `${name}\n状态：${item.status}`
}
</script>

<style scoped>
.grow {
  flex: 1;
  min-height: 0;
}

.tbl-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

.cell-name {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  color: var(--c-text);
}

.cell-grade {
  text-align: right;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  color: var(--c-sub);
}

.cell-grade.g0 { color: var(--g0); }
.cell-grade.g1 { color: var(--g1); }
.cell-grade.g2 { color: var(--g2); }
.cell-grade.g3 { color: var(--g3); }
.cell-grade.g4 { color: var(--g4); }

.cell-grade.none {
  font-weight: 400;
  color: var(--c-faint);
}

.empty {
  margin: 0;
  padding: 10px 9px;
  font-size: 11.5px;
  color: var(--c-faint);
}
</style>
