<template>
  <div class="pwd-mask" @mousedown.self="$emit('cancel')">
    <form class="pwd-dialog" role="dialog" aria-modal="true" aria-labelledby="pd-title" @submit.prevent="submit">
      <div class="pd-head">
        <span class="pd-badge">DEV</span>
        <h3 id="pd-title">进入开发者模式</h3>
      </div>
      <p class="pd-desc">开发者模式用于查看模型运行追踪进度。每次进入均需输入访问密码。</p>

      <label class="pd-label" for="dev-pwd">访问密码</label>
      <input
        id="dev-pwd"
        ref="inputEl"
        v-model="pwd"
        class="pd-input"
        :class="{ err: !!error }"
        type="password"
        autocomplete="off"
        spellcheck="false"
        placeholder="请输入访问密码"
        @input="error = ''"
      />
      <p class="pd-error">{{ error || ' ' }}</p>

      <div class="pd-actions">
        <button type="button" class="pd-btn" @click="$emit('cancel')">取消</button>
        <button type="submit" class="pd-btn primary">确定</button>
      </div>
    </form>
  </div>
</template>

<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { verifyDevPassword } from '../devtools'

const emit = defineEmits(['ok', 'cancel'])

const pwd = ref('')
const error = ref('')
const inputEl = ref(null)

function submit() {
  if (!pwd.value) {
    error.value = '请输入访问密码'
    return
  }
  if (!verifyDevPassword(pwd.value)) {
    error.value = '密码错误，请重试'
    pwd.value = ''
    nextTick(() => inputEl.value && inputEl.value.focus())
    return
  }
  emit('ok')
}

function onKey(e) {
  if (e.key === 'Escape') emit('cancel')
}

onMounted(() => {
  nextTick(() => inputEl.value && inputEl.value.focus())
  window.addEventListener('keydown', onKey)
})

onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<style scoped>
.pwd-mask {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: grid;
  place-items: center;
  background: rgba(31, 36, 33, 0.42);
}

.pwd-dialog {
  width: 340px;
  padding: 16px 18px 14px;
  background: #fff;
  border: 1px solid #c9c6be;
  border-radius: 4px;
  box-shadow: 0 8px 26px rgba(31, 36, 33, 0.18);
}

.pd-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.pd-badge {
  flex: none;
  padding: 1px 5px;
  border-radius: 2px;
  background: #b5782f;
  color: #1c1408;
  font-family: var(--mono);
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.5px;
}

.pd-head h3 {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  color: var(--ink);
}

.pd-desc {
  margin: 8px 0 12px;
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--sub);
}

.pd-label {
  display: block;
  margin-bottom: 4px;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--text);
}

.pd-input {
  width: 100%;
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--line-strong);
  border-radius: 3px;
  background: #fff;
  color: var(--ink);
  font-family: var(--mono);
  font-size: 13px;
  outline: none;
  transition: border-color 0.15s ease;
}

.pd-input::placeholder {
  font-family: var(--font);
  font-size: 12px;
  color: var(--faint);
}

.pd-input:focus {
  border-color: var(--brand);
}

.pd-input.err {
  border-color: var(--danger);
}

.pd-error {
  min-height: 18px;
  margin: 4px 0 0;
  font-size: 11.5px;
  color: var(--danger);
}

.pd-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 6px;
}

.pd-btn {
  height: 30px;
  padding: 0 16px;
  border: 1px solid var(--line-strong);
  border-radius: 3px;
  background: #fff;
  color: var(--text);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}

.pd-btn:hover {
  border-color: var(--brand-line);
  background: var(--brand-soft);
  color: var(--brand-dark);
}

.pd-btn.primary {
  border-color: var(--brand);
  background: var(--brand);
  color: #fff;
}

.pd-btn.primary:hover {
  border-color: var(--brand-dark);
  background: var(--brand-dark);
  color: #fff;
}
</style>
