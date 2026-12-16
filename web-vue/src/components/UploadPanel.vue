<template>
  <div class="panel">
    <div class="panel-head">
      <h2 class="panel-title">影像</h2>
      <span class="panel-meta">JPG / PNG / BMP / TIF</span>
    </div>

    <div class="panel-body">
      <label
        class="drop"
        :class="{ disabled: busy, dragging, filled: !!previewUrl }"
        @dragover.prevent="dragging = true"
        @dragleave.prevent="dragging = false"
        @drop.prevent="onDrop"
      >
        <input type="file" accept="image/*" hidden :disabled="busy" @change="onPick" />

        <template v-if="!previewUrl">
          <span class="dz-main">拖入眼底影像，或点击此处选择文件</span>
          <span class="dz-sub">请使用彩色眼底照相原图，单张不超过 20 MB</span>
        </template>

        <template v-else>
          <img :src="previewUrl" class="preview" alt="待分析影像预览" />
          <span class="swap">更换影像</span>
        </template>
      </label>

      <!-- 影像属性：标签 + 值，与阅片软件的影像信息栏一致 -->
      <div class="props">
        <div class="prop">
          <span class="prop-k">文件名</span>
          <span class="prop-v" :title="file ? file.name : ''">{{ file ? file.name : '—' }}</span>
        </div>
        <div class="prop">
          <span class="prop-k">大小</span>
          <span class="prop-v tnum">{{ fileSize || '—' }}</span>
        </div>
        <div class="prop">
          <span class="prop-k">校验</span>
          <span class="prop-v" :class="{ bad: !!error, ok: !!file && !error }">{{ verifyText }}</span>
        </div>
      </div>

      <p v-if="error" class="err">{{ error }}</p>

      <p v-if="note" class="note">{{ note }}</p>

      <button class="btn btn-primary act" :disabled="!file || busy || !!error" @click="submit">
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
/* ---------- 选择区：1px 虚线方框，不放装饰图标 ---------- */
.drop {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  height: 92px;
  padding: 8px;
  border: 1px dashed #a9b3bd;
  border-radius: 2px;
  background: #fafbfc;
  text-align: center;
  cursor: pointer;
  overflow: hidden;
}

.drop:hover {
  border-color: var(--c-accent);
  background: #f4f7fb;
}

.drop.dragging {
  border-color: var(--c-accent);
  border-style: solid;
  background: var(--c-accent-w);
}

.drop.disabled {
  cursor: default;
}

/* 分析中只让空选区变淡，已选影像保持原样，避免画面发灰 */
.drop.disabled:not(.filled) {
  opacity: 0.6;
}

.drop.filled {
  height: 176px;
  padding: 0;
  border-style: solid;
  border-color: var(--c-line);
  background: #101418;
}

.dz-main {
  font-size: 12.5px;
  color: var(--c-text);
}

.dz-sub {
  font-size: 11px;
  color: var(--c-faint);
}

.preview {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
}

.swap {
  position: absolute;
  right: 5px;
  bottom: 5px;
  padding: 1px 7px;
  border: 1px solid #5c6672;
  border-radius: 2px;
  background: rgba(16, 20, 24, 0.82);
  color: #e6e9ed;
  font-size: 11px;
  opacity: 0;
}

.drop:hover .swap {
  opacity: 1;
}

/* ---------- 属性值配色 ---------- */
.prop-v.ok {
  color: var(--c-text);
}

.prop-v.bad {
  color: var(--c-danger);
}

/* ---------- 校验失败提示：左侧竖线 + 红字，不做整块底色 ---------- */
.err {
  margin: 7px 0 0;
  padding: 2px 0 2px 8px;
  border-left: 2px solid var(--c-danger);
  font-size: 11.5px;
  line-height: 1.55;
  color: var(--c-danger);
}

/* ---------- 演示说明 ---------- */
.note {
  margin: 7px 0 0;
  padding: 2px 0 2px 8px;
  border-left: 2px solid var(--c-line);
  font-size: 11px;
  line-height: 1.55;
  color: var(--c-sub);
}

/* ---------- 主操作 ---------- */
.act {
  width: 100%;
  height: 30px;
  margin-top: 10px;
}
</style>
