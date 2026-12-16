<template>
  <div class="card upload-card">
    <div class="card-head">
      <h2 class="card-title">影像上传</h2>
      <span class="card-meta">JPG · PNG · BMP · TIF</span>
    </div>

    <div class="card-body up-body">
      <label
        class="drop"
        :class="{ disabled: busy, dragging, filled: !!previewUrl }"
        @dragover.prevent="dragging = true"
        @dragleave.prevent="dragging = false"
        @drop.prevent="onDrop"
      >
        <input type="file" accept="image/*" hidden :disabled="busy" @change="onPick" />

        <template v-if="!previewUrl">
          <span class="dz-icon">
            <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
              <path d="M12 16V5m0 0L7.5 9.5M12 5l4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
              <path d="M4.5 15.5v2.2a1.8 1.8 0 0 0 1.8 1.8h11.4a1.8 1.8 0 0 0 1.8-1.8v-2.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
            </svg>
          </span>
          <span class="dz-main">拖入眼底影像，或点击选择文件</span>
          <span class="dz-sub">彩色眼底照相原图 · 单张不超过 20 MB</span>
        </template>

        <template v-else>
          <img :src="previewUrl" class="preview" alt="待分析影像预览" />
          <span class="swap">更换影像</span>
        </template>
      </label>

      <div class="info-list up-info">
        <div class="info-row">
          <span class="info-k">文件名</span>
          <span class="info-v" :title="file ? file.name : ''">{{ file ? file.name : '—' }}</span>
        </div>
        <div class="info-row">
          <span class="info-k">文件大小</span>
          <span class="info-v tnum">{{ fileSize || '—' }}</span>
        </div>
        <div class="info-row">
          <span class="info-k">影像校验</span>
          <span class="info-v" :class="{ bad: !!error, ok: !!file && !error }">{{ verifyText }}</span>
        </div>
      </div>

      <div v-if="error" class="alert alert-danger up-err">
        <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true">
          <circle cx="10" cy="10" r="7.2" fill="none" stroke="currentColor" stroke-width="1.6" />
          <path d="M10 6.4v4.3M10 13.5v.2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
        </svg>
        <span>{{ error }}</span>
      </div>

      <p v-if="note" class="up-note">
        <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true">
          <circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" stroke-width="1.5" />
          <path d="M10 9v4.6M10 6.5v.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
        </svg>
        <span>{{ note }}</span>
      </p>

      <button class="btn btn-primary up-btn" :disabled="!file || busy || !!error" @click="submit">
        <span v-if="busy" class="spinner light" />
        <svg v-else viewBox="0 0 20 20" width="15" height="15" aria-hidden="true">
          <path d="M7 4.8 15 10l-8 5.2V4.8Z" fill="currentColor" />
        </svg>
        {{ busy ? '分析中…' : error ? '请先更换影像' : '开始分析' }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'

const props = defineProps({
  busy: { type: Boolean, default: false },
  error: { type: String, default: '' },
  note: { type: String, default: '' }
})
const emit = defineEmits(['submit', 'pick'])

const file = ref(null)
const previewUrl = ref('')
const dragging = ref(false)
const verified = ref(false)

const fileSize = computed(() => {
  if (!file.value) return ''
  const mb = file.value.size / 1024 / 1024
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(file.value.size / 1024))} KB`
})

const verifyText = computed(() => {
  if (!file.value) return '—'
  if (props.error) return '未通过，请更换影像'
  if (props.busy) return '已通过，分析中'
  return verified.value ? '已通过' : '待分析'
})

function setFile(picked) {
  if (!picked) return
  verified.value = false
  file.value = picked
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
  previewUrl.value = URL.createObjectURL(picked)
  emit('pick', picked)
}

function onPick(e) {
  setFile(e.target.files && e.target.files[0])
}

function onDrop(e) {
  dragging.value = false
  if (props.busy) return
  const dropped = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]
  if (dropped) setFile(dropped)
}

function submit() {
  if (!file.value || props.busy) return
  verified.value = true // 后端在上传阶段即完成校验，被拒绝时会回写 error
  emit('submit', file.value)
}

onBeforeUnmount(() => {
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
})
</script>

<style scoped>
.upload-card {
  flex: none;
}

.up-body {
  padding-top: 14px;
}

/* ---------- 拖拽选择区 ---------- */
.drop {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  height: 136px;
  padding: 10px;
  border: 1px dashed #c8c5bd;
  border-radius: 4px;
  background: #f8f7f4;
  text-align: center;
  cursor: pointer;
  overflow: hidden;
  transition: border-color 0.16s ease, background 0.16s ease, box-shadow 0.16s ease;
}

.drop:hover {
  border-color: var(--brand);
  background: var(--brand-soft);
}

.drop.dragging {
  border-color: var(--brand);
  border-style: solid;
  background: var(--brand-soft);
}

.drop.disabled {
  cursor: default;
}

.drop.disabled:not(.filled) {
  opacity: 0.6;
}

.dz-icon {
  width: 32px;
  height: 32px;
  margin-bottom: 4px;
  border-radius: 3px;
  display: grid;
  place-items: center;
  color: var(--brand);
  background: #fff;
  border: 1px solid var(--brand-line);
}

.dz-main {
  font-size: 12px;
  font-weight: 600;
  color: var(--ink);
}

.dz-sub {
  font-size: 10.5px;
  color: var(--sub);
}

/* ---------- 已选影像预览 ---------- */
.drop.filled {
  height: 160px;
  padding: 0;
  border-style: solid;
  border-color: var(--line);
  background: #14171a;
}

.preview {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.swap {
  position: absolute;
  right: 8px;
  bottom: 8px;
  padding: 2px 7px;
  border-radius: 2px;
  background: rgba(20, 24, 27, 0.78);
  color: #e6e4de;
  font-size: 11px;
  font-weight: 500;
  backdrop-filter: blur(4px);
  opacity: 0.9;
  transition: opacity 0.16s ease, background 0.16s ease;
}

.drop:hover .swap {
  opacity: 1;
  background: rgba(47, 93, 138, 0.92);
}

/* ---------- 属性与提示 ---------- */
.up-info {
  margin-top: 10px;
}

.up-err {
  margin-top: 10px;
}

.up-note {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 10px 0 0;
  padding: 7px 9px;
  border-radius: 3px;
  background: var(--surface-2);
  border: 1px dashed var(--line);
  font-size: 11px;
  line-height: 1.55;
  color: var(--sub);
}

.up-note svg {
  flex: none;
  margin-top: 1px;
  color: var(--faint);
}

/* ---------- 主操作 ---------- */
.up-btn {
  width: 100%;
  height: 32px;
  margin-top: 10px;
  border-radius: 3px;
  font-size: 12.5px;
}
</style>
