/**
 * 前端 API 出口（唯一入口，契约冻结）。
 *
 * 页面/组件只允许从本文件导入（'./api' 或 '../api'），禁止直接引用 demo.js / http.js。
 * 本文件的导出名、参数、返回结构一经确定不再改动；换后端只切本文件的传输模式。
 *
 * ── 导出清单（保持稳定） ──────────────────────────────────────────────
 *   submitSingle(moduleId, file, itemId) -> Promise<task_id>
 *       单个检查项提交：itemId 为细分检查项 id；独立分类模块（只有 1 个检查项）可省略
 *   submitModuleAll(moduleId, file)      -> Promise<task_id>
 *       可细分模块的「本模块全部检查」：依次分析该模块全部细分项并汇总
 *   submitAll(file)                      -> Promise<task_id>   总体全部检查提交
 *   pollTask(taskId, opts)       -> Promise<task>      轮询至 success / failed
 *       opts: { interval = 250, timeout = 120000, onTick, signal }
 *   getTask(taskId)              -> task               取任务快照（同步）
 *   listRecords(moduleId)        -> task[]             本次会话记录，最新在前
 *   countRecords()               -> number             本次会话记录总数
 *   getHealth()                  -> Promise<{ status, infer_mode }>
 *   uploadUrl(name) / heatmapUrl(name) -> string       本地 Go 静态资源地址
 *
 * ── task 数据结构（前端与后端共同遵守） ──────────────────────────────
 *   公共字段：
 *     id          任务号（单模块 't-…'，全部检查 'f-…'）
 *     kind        'single' | 'moduleAll' | 'all'
 *     moduleId    'all' 或具体模块 id（与 modules.js 一致）
 *     itemId / itemName / itemAbbr  仅 single：本次检查的细分项 id 与名称（独立分类模块即模块自身）
 *     status      'pending' | 'running' | 'success' | 'failed'
 *     fileName    原始文件名
 *     originalUrl 原图地址（demo 为 blob URL；http 为 /storage/upload/…）
 *     heatmapUrl  热力图地址（可空）
 *     createdAt   ISO 时间串
 *     costMs      总耗时（毫秒）
 *     result      见下；未完成时为 null
 *     error       失败原因（仅 failed 时）
 *
 *   单模块 result（kind = 'single'）：
 *     { verdict, outputs }
 *       verdict = { tone, badge, badgeUnit, kicker, title, advice,
 *                   confidence, positive, levelText, chip, summary }
 *       outputs = [{ key, title, note, items: [{ label, value, tone }] }]
 *     一个模块背后无论是单模型、二分类+分级级联还是多模型投票，都统一压成
 *     「一个最终结论 + 若干子模型输出」，界面按 outputs 通用渲染，不再写死模型类型。
 *
 *   汇总类 result（kind = 'moduleAll' 与 'all' 共用）：
 *     任务上另带 steps[]：{ moduleId, name, abbr, status: 'pending'|'running'|'done'|'skipped',
 *                           costMs, result, heatmapUrl }
 *       - moduleAll：steps 为该模块的细分项，moduleId 为细分项 id
 *       - all：steps 为全部检查模块，moduleId 为模块 id
 *     result = { totalCount, analyzedCount, skippedCount, suspiciousCount, summaryTone,
 *                findings[], negatives[], skipped[] }
 *       findings 项：{ moduleId, name, abbr, confidence, tone, levelText, title, summary, advice, heatmapUrl }
 *
 * ── 传输模式 ──────────────────────────────────────────────────────────
 *   'demo'  前端演示引擎（当前默认）
 *   'http'  调本地 Go 服务（待后端升级到上述契约后切换；可设环境变量 VITE_API_MODE=http）
 */
import * as demo from './demo'
import * as http from './http'

const MODE = (import.meta.env && import.meta.env.VITE_API_MODE) || 'demo'
const impl = MODE === 'http' ? http : demo

/** 当前生效的传输模式：'demo' | 'http' */
export const apiMode = MODE

export const submitSingle = (...args) => impl.submitSingle(...args)
export const submitModuleAll = (...args) => impl.submitModuleAll(...args)
export const submitAll = (...args) => impl.submitAll(...args)
export const pollTask = (...args) => impl.pollTask(...args)
export const getTask = (...args) => impl.getTask(...args)
export const listRecords = (...args) => impl.listRecords(...args)
export const countRecords = (...args) => impl.countRecords(...args)
export const getHealth = (...args) => impl.getHealth(...args)

/** 本地 Go 静态资源地址：原图 / 热力图（demo 不使用，http 与报告导出可用） */
export const uploadUrl = (name) => (name ? `/storage/upload/${name}` : '')
export const heatmapUrl = (name) => (name ? `/storage/heatmap/${name}` : '')
