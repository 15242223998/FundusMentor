// FundusMentor 桌面版主进程
//
// 职责：把「Go 后端 + Vue 页面 + PyTorch 推理」这套已有系统装进一个原生窗口，
// 让用户双击就能用，不出现浏览器地址栏，也不保留命令行黑窗口。
//
// 启动流程：
//   1. 选一个空闲端口（默认 18080，冲突则递增）
//   2. 拉起后端子进程（后端已内嵌前端页面，无需额外静态服务）
//   3. 轮询 /api/health 等待就绪（后端启动时会自检 Python 与模型权重）
//   4. 创建窗口加载该地址
//   5. 退出时结束整个后端子进程树
const { app, BrowserWindow, Menu, dialog, shell } = require('electron')
const path = require('path')
const fs = require('fs')
const http = require('http')
const net = require('net')
const { spawn, execFile } = require('child_process')

const APP_TITLE = '眼底影像多病种智能筛查系统 V2.0'
const BACKEND_EXE = 'fundusmentor-server.exe'

let mainWindow = null
let backendProc = null
let backendLogTail = []
let quitting = false

// ---------- 路径解析 ----------

// 开发态直接指向 backend-go 目录；打包后被放入 resources/backend-go。
// 目录名保持 backend-go 是刻意的：config.Load 以「config.yaml 上三级」推项目根，
// 与开发布局（backend-go/config/config.yaml）保持一致。
function backendDir() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'backend-go')
  }
  return path.join(__dirname, '..', 'backend-go')
}

// 后端可执行文件：开发态在 backend-go/dist 下（构建脚本产物）
function backendExe() {
  const dir = backendDir()
  return app.isPackaged
    ? path.join(dir, BACKEND_EXE)
    : path.join(dir, 'dist', BACKEND_EXE)
}

// ---------- 端口 ----------

// 从 18080 起找一个空闲端口，避开常被开发服务占用的 8080
function findFreePort(start) {
  return new Promise((resolve, reject) => {
    const tryPort = (port, attempt) => {
      if (attempt > 20) {
        reject(new Error('未找到可用端口'))
        return
      }
      const srv = net.createServer()
      srv.once('error', () => tryPort(port + 1, attempt + 1))
      srv.once('listening', () => {
        srv.close(() => resolve(port))
      })
      srv.listen(port, '127.0.0.1')
    }
    tryPort(start, 0)
  })
}

// ---------- 后端进程 ----------

function appendLog(chunk) {
  const text = chunk.toString('utf8')
  text.split(/\r?\n/).forEach((line) => {
    if (!line.trim()) return
    backendLogTail.push(line)
    if (backendLogTail.length > 40) backendLogTail.shift()
  })
}

function startBackend(port) {
  return new Promise((resolve, reject) => {
    const exe = backendExe()
    if (!fs.existsSync(exe)) {
      reject(new Error(`未找到后端程序：${exe}\n请先执行 scripts\\build-desktop.bat 构建。`))
      return
    }

    const cfg = path.join(backendDir(), 'config', 'config.yaml')
    // 显式指定项目根：打包后目录层级与开发态不同，后端无法靠 config.yaml 位置推断
    const args = ['-config', cfg, '-port', String(port), '-root', backendDir()]

    backendProc = spawn(exe, args, {
      cwd: backendDir(),
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })

    backendProc.stdout.on('data', appendLog)
    backendProc.stderr.on('data', appendLog)

    backendProc.on('error', (err) => reject(err))
    backendProc.on('exit', (code) => {
      backendProc = null
      if (!quitting) {
        reject(new Error(`后端进程已退出（退出码 ${code}）`))
      }
    })

    resolve()
  })
}

// 轮询健康检查，直到后端就绪或超时
function waitForBackend(port, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  return new Promise((resolve, reject) => {
    const tick = () => {
      if (Date.now() > deadline) {
        reject(new Error('后端启动超时'))
        return
      }
      const req = http.get(
        { host: '127.0.0.1', port, path: '/api/health', timeout: 1500 },
        (res) => {
          res.resume()
          if (res.statusCode === 200) {
            resolve()
          } else {
            setTimeout(tick, 400)
          }
        },
      )
      req.on('error', () => setTimeout(tick, 400))
      req.on('timeout', () => {
        req.destroy()
        setTimeout(tick, 400)
      })
    }
    tick()
  })
}

// 结束后端进程树：Go 后端可能再拉起 Python 子进程，需按树结束
function stopBackend() {
  if (!backendProc || !backendProc.pid) return
  const pid = backendProc.pid
  backendProc = null
  return new Promise((resolve) => {
    execFile('taskkill', ['/F', '/T', '/PID', String(pid)], () => resolve())
  })
}

// ---------- 窗口 ----------

function createWindow(port) {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 1080,
    minHeight: 720,
    title: APP_TITLE,
    backgroundColor: '#e6e8eb',
    show: false,
    autoHideMenuBar: true,
    // 无边框窗口 + 系统绘制的最小化/最大化/关闭按钮：
    // 页面顶部 30px 的标题条即窗口标题栏，避免和系统标题栏叠成两条。
    frame: false,
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#eef0f2', symbolColor: '#3a424b', height: 30 },
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  })

  // 隐藏默认菜单栏（保留快捷键）
  Menu.setApplicationMenu(null)

  // 页面渲染完成后再显示，避免白屏闪烁
  mainWindow.once('ready-to-show', () => {
    mainWindow.show()
    mainWindow.focus()
  })

  // 外部链接交给系统浏览器，不在应用内打开
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://127.0.0.1')) return { action: 'allow' }
    shell.openExternal(url)
    return { action: 'deny' }
  })

  mainWindow.loadURL(`http://127.0.0.1:${port}`)

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

// ---------- 生命周期 ----------

// 单实例：重复双击时聚焦已有窗口，而不是再起一套后端
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  app.whenReady().then(async () => {
    app.setAppUserModelId('com.fundusmentor.app')

    try {
      const port = await findFreePort(18080)
      await startBackend(port)
      // 后端启动要自检 Python 环境（导入 torch），首次约 3-8 秒，给足 90 秒上限
      await waitForBackend(port, 90000)
      createWindow(port)
    } catch (err) {
      const detail = backendLogTail.length
        ? `\n\n后端日志：\n${backendLogTail.slice(-12).join('\n')}`
        : ''
      dialog.showErrorBox('FundusMentor 启动失败', `${err.message}${detail}`)
      await stopBackend()
      app.quit()
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0 && mainWindow === null) {
        // macOS 习惯：点击 Dock 图标重建窗口；Windows 下一般不会走到
        app.relaunch()
      }
    })
  })

  // 关闭窗口即退出整个应用（含后端）
  app.on('window-all-closed', () => {
    app.quit()
  })

  app.on('before-quit', async (event) => {
    if (quitting) return
    quitting = true
    if (backendProc) {
      event.preventDefault()
      await stopBackend()
      app.exit(0)
    }
  })
}
