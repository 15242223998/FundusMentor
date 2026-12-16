/**
 * 后端接口封装。
 * 所有请求都走相对路径，开发期由 vite 代理转发到 Go 后端（见 vite.config.js）。
 */

/** 提交图片，返回 task_id */
export async function submitInfer(file) {
  const form = new FormData()
  form.append('image', file)

  const resp = await fetch('/api/infer/submit', { method: 'POST', body: form })
  const data = await resp.json()
  if (!resp.ok) {
    const err = new Error(data.error || '提交失败')
    // rejected=true 表示后端判定「不是眼底图像」：属于输入问题，
    // 应提示在上传区而不是结果区，避免用户以为是模型/服务出错。
    err.rejected = Boolean(data.rejected)
    throw err
  }
  return data.task_id
}

/** 健康检查：返回 {status, infer_mode, task_in_memory} */
export async function getHealth() {
  const resp = await fetch('/api/health')
  const data = await resp.json()
  if (!resp.ok) throw new Error('服务不可用')
  return data
}

/** 查询单个任务 */
export async function getTask(taskId) {
  const resp = await fetch(`/api/infer/task/${taskId}`)
  const data = await resp.json()
  if (!resp.ok) throw new Error(data.error || '查询任务失败')
  return data
}

/** 查询本次运行内存中的任务列表 */
export async function getHistory() {
  const resp = await fetch('/api/infer/history')
  const data = await resp.json()
  if (!resp.ok) throw new Error(data.error || '查询历史失败')
  return data.items || []
}

/** 轮询任务直到 success / failed，返回最终任务对象 */
export function pollTask(taskId, { interval = 800, timeout = 120000, onTick } = {}) {
  const startedAt = Date.now()

  return new Promise((resolve, reject) => {
    const timer = setInterval(async () => {
      try {
        const task = await getTask(taskId)
        onTick && onTick(task)

        if (task.status === 'success') {
          clearInterval(timer)
          resolve(task)
        } else if (task.status === 'failed') {
          clearInterval(timer)
          reject(new Error(task.error || '推理失败'))
        } else if (Date.now() - startedAt > timeout) {
          clearInterval(timer)
          reject(new Error('推理超时'))
        }
      } catch (err) {
        clearInterval(timer)
        reject(err)
      }
    }, interval)
  })
}

/** 原图访问地址 */
export const uploadUrl = (name) => `/storage/upload/${name}`

/** 热力图访问地址 */
export const heatmapUrl = (name) => `/storage/heatmap/${name}`
