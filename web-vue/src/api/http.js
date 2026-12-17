/**
 * HTTP 传输层（真实后端实现，默认未启用）。
 *
 * 只请求本地 Go 服务：BASE 留空 = 同源 / 相对路径，禁止在这里写死服务器地址。
 * 真正连哪台推理服务器只由 backend-go/config/config.yaml 的
 *   infer.mode: local | remote
 *   infer.remote_url: http://...
 * 决定；将来换服务器地址、加鉴权、加 HTTPS 都只改 Go 侧配置，本文件与页面不动。
 *
 * 契约（与 demo.js 完全一致，返回结构见 ./index.js 顶部说明）：
 *   POST /api/infer/submit      multipart：module + image（+ item / scope）  ->  { task_id }
 *       single：    module=<模块 id>, item=<细分项 id>
 *       moduleAll： module=<模块 id>, scope=module
 *       all：       module=all
 *   GET  /api/infer/task/:id    ->  task（结构与 demo 任务对象相同）
 *   GET  /api/health            ->  { status, infer_mode }
 *
 * 当前状态：backend-go 仍是 v1 协议（只收 image、返回 grade/prob、无 module 字段），
 * 需按契约升级后端后才能把 index.js 的默认实现切到 http；在此之前本文件只作骨架保留。
 */

const BASE = ''
const cache = new Map() // task_id -> 最近一次拉取到的 task
const records = [] // 本次会话已完成的任务，最新在前

async function request(path, options = {}) {
  let res
  try {
    res = await fetch(BASE + path, options)
  } catch (e) {
    const err = new Error('无法连接本地服务，请确认服务已启动')
    err.rejected = false
    throw err
  }
  let data = null
  try {
    data = await res.json()
  } catch (e) {
    data = null
  }
  if (!res.ok) {
    const err = new Error((data && (data.error || data.message)) || `请求失败（${res.status}）`)
    // 与后端口径一致：400/413/415 视为输入被拒绝（不提示"系统故障"）
    err.rejected = [400, 413, 415].includes(res.status)
    throw err
  }
  return data
}

function validateFile(file) {
  const fail = (msg) => {
    const err = new Error(msg)
    err.rejected = true
    throw err
  }
  if (!file) fail('未选择影像文件')
  if (!/\.(jpe?g|png|bmp|tiff?)$/i.test(file.name) && !String(file.type).startsWith('image/')) {
    fail('仅支持 JPG / PNG / BMP / TIF 格式的眼底影像')
  }
  if (file.size > 20 * 1024 * 1024) fail('影像文件超过 20 MB，请压缩后重试')
}

async function postTask(fields, file) {
  validateFile(file)
  const fd = new FormData()
  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined && v !== null && v !== '') fd.append(k, v)
  }
  fd.append('image', file, file.name)
  const data = await request('/api/infer/submit', { method: 'POST', body: fd })
  if (!data || !data.task_id) {
    const err = new Error('服务端未返回任务号')
    err.rejected = false
    throw err
  }
  return data.task_id
}

export function submitSingle(moduleId, file, itemId) {
  return postTask({ module: moduleId, item: itemId || '' }, file)
}

export function submitModuleAll(moduleId, file) {
  return postTask({ module: moduleId, scope: 'module' }, file)
}

export function submitAll(file) {
  return postTask({ module: 'all' }, file)
}

export function getHealth() {
  return request('/api/health')
}

export function getTask(taskId) {
  const task = cache.get(taskId)
  if (!task) {
    const err = new Error('任务不存在或已过期')
    err.rejected = false
    throw err
  }
  return JSON.parse(JSON.stringify(task))
}

export function pollTask(taskId, { interval = 250, timeout = 120000, onTick, signal } = {}) {
  const startedAt = Date.now()

  return new Promise((resolve, reject) => {
    let stopped = false
    let timer = null
    const finish = (fn, value) => {
      if (stopped) return
      stopped = true
      clearTimeout(timer)
      fn(value)
    }
    const tick = async () => {
      if (stopped) return
      if (signal && signal.aborted) return finish(reject, new Error('已取消'))
      try {
        const task = await request(`/api/infer/task/${encodeURIComponent(taskId)}`)
        if (stopped) return
        cache.set(taskId, task)
        onTick && onTick(task)
        if (task.status === 'success') {
          if (!records.some((r) => r.id === task.id)) records.unshift(task)
          return finish(resolve, task)
        }
        if (task.status === 'failed') return finish(reject, new Error(task.error || '分析失败'))
        if (Date.now() - startedAt > timeout) return finish(reject, new Error('分析超时'))
        timer = setTimeout(tick, interval)
      } catch (err) {
        finish(reject, err)
      }
    }
    tick()
  })
}

export function listRecords(moduleId) {
  return records.filter((r) => r.moduleId === moduleId).map((r) => JSON.parse(JSON.stringify(r)))
}

export function countRecords() {
  return records.length
}
