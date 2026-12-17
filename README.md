# FundusMentor

糖尿病视网膜病变（DR）眼底影像智能分级辅助系统 —— 创新创业大赛 / 软件著作权 / Demo 演示项目。

- 后端：Go + Gin（策略模式调度推理）
- 前端：Vue3 + Vite（浏览器运行，与 Java 无关）
- 推理：Python + PyTorch 一次性脚本（`exec.Command` 拉起，不常驻、不启 Web）
- 数据：**无数据库、无持久化**，任务记录仅存内存，重启即清空

## 目录速览

```
FundusMentor-桌面版/   桌面程序产物（win-unpacked/FundusMentor.exe，双击即用）
backend-go/            Go 后端（internal/infer 策略层、task 内存任务表、storage 落盘、api 路由）
infer-local-script/    infer.py 推理脚本 + check_fundus.py 图像校验（不存放权重）
pth/                   病种模型目录：<字母>-<模块拼音>/<字母序号>-<细分项拼音>/<同名>.pth（清单 manifest.yaml，说明 README.md）
web-vue/               Vue3 前端（上传 / 轮询 / 原图+热力图并排 / 概率条 / 会话任务列表）
desktop/               Electron 外壳（main.js + 打包配置 + 图标）
storage/upload|heatmap 运行期图片产物
docs/                  工程结构契约、开发计划、待确认清单
scripts/               build-desktop.bat（一键构建桌面版）、run-*.bat（网页形态）、stop.bat
```

## 两种运行形态

**桌面软件形态（推荐，交付/演示用）**：双击 `FundusMentor-桌面版\win-unpacked\FundusMentor.exe`。
独立窗口、无浏览器地址栏、无黑窗口，前端页面与接口全部内嵌在程序里；
启动时自动探测装有 torch 的 Python，退出时自动结束后端进程。

**网页形态（开发调试用）**：`scripts\run-backend.bat` + `scripts\run-web.bat`，
浏览器访问 http://localhost:5173。

重新构建桌面版：双击 `scripts\build-desktop.bat`（前端构建 → 内嵌 → 编译后端 → 打包）。

## 快速启动

> 运行环境统一为 **Python 3.10**（`C:\Users\Administrator\AppData\Local\Programs\Python\Python310`），
> 后端 `config.yaml → infer.python_exe` 已指向该解释器的绝对路径，与终端里 `python` 指向哪个版本无关。

```bash
# 后端（需 Go 1.21+）
cd backend-go && go mod tidy && go run .

# 前端（Node 已就绪）
cd web-vue && npm install && npm run dev     # http://localhost:5173

# 推理脚本依赖（torch / numpy / opencv），必须用 Python 3.10 装
"C:\Users\Administrator\AppData\Local\Programs\Python\Python310\python.exe" -m pip install -i https://mirrors.aliyun.com/pypi/simple -r infer-local-script/requirements.txt

# 不需要 torch 也能验证“脚本结构与权重是否匹配”
python scripts/verify_structure.py pth/A-TangNiaoBingShiWangMoBingBian/A1-TangNiaoBingShiWangMoBingBian/A1-TangNiaoBingShiWangMoBingBian.pth
```

Windows 也可直接双击 `scripts/run-backend.bat`、`scripts/run-web.bat`。

## 接口

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/infer/submit` | form-data `image`，立即返回 `{task_id}`；图像校验未通过返回 400 + `{error, rejected:true}` |
| GET | `/api/infer/task/{task_id}` | 任务状态与结果（grade/prob/heatmap/cost_ms） |
| GET | `/api/infer/history` | 当前进程内存中的任务列表 |
| GET | `/api/health` | 健康检查，返回当前 `infer_mode` |
| GET | `/storage/upload/{file}` | 原图静态资源 |
| GET | `/storage/heatmap/{file}` | 热力图静态资源 |

## 图像校验（非眼底图像拦截）

模型是 5 分类器，对任意输入都会给出一个"最像"的类别，二维码 / 截图 / 人物照同样会被分到 0~4 级，
这在演示中不可接受。因此上传后先做一次**不加载模型**的快速校验（`infer-local-script/check_fundus.py`，
只依赖 cv2 + numpy，约 1 秒返回）：

| 判据 | 说明 | 拦截对象 |
|---|---|---|
| 圆形视野 | 有效区域占画面 22%~93%，外接框近似正方形，填充率 ≈ 0.78 | 物体特写、横幅照片 |
| 视野形状 | 外接框长宽比 0.72~1.38 | 横版截图、文档扫描 |
| 色泽 | R 明显高于 G、G 高于 B，且饱和度足够 | 二维码、白底截图、黑白影像 |
| 纹理强度 | 拉普拉斯方差在合理区间 | 纯色块、严重失焦 |

- 通过 → 创建任务进入推理；未通过 → 直接 400，**不创建任务、不加载 321MB 权重**，并删除已落盘的图片。
- 判别逻辑同时被 `infer.py` 复用（推理前复核一次），保证脚本单独调用时也不会对垃圾图给出分级。
- 校验失败只影响该次上传，阈值集中在 `check_fundus.py` 顶部，可按真实数据再校准。

## 模式切换

只改 `backend-go/config/config.yaml`：

```yaml
infer:
  mode: local            # local 本地推理 / remote 远程推理
  remote_url: ""         # remote 模式必填
```

业务代码零改动 —— 这是策略模式的核心卖点，答辩时可现场演示配置切换。

## 当前状态

- **桌面软件版**：已打包并实测通过 —— 双击 FundusMentor.exe 弹出独立窗口，上传 → 分级 → 热力图全链路可用；关闭窗口自动回收后端进程。
- **运行环境**：全程统一 **Python 3.10**（torch 2.14.1+cpu），配置为 `auto` 自动探测，不依赖终端 `python` 指向；后端启动会自检并写入日志（`storage/logs/`）。
- **后端**：go1.27.3 编译 + vet 通过；前端构建产物经 go:embed 内嵌进后端二进制（桌面形态单进程提供页面与接口）。
- **前端**：浅色医疗专业风、左右两栏、分级结论优先；四态 UI、任务轮询、等级配色概率条、会话任务列表齐备。
- **输入校验**：非眼底图像（二维码 / 截图 / 人物照 / 文档）在上传阶段即被拒绝，约 1 秒给出中文原因。
- **无黑窗**：拉起 Python 时带 `CREATE_NO_WINDOW`（`internal/infer/proc_windows.go`），点「开始分析」不再弹控制台窗口。
- **推理脚本**：结构由权重反推（ConvNeXt-T + 双头，28.02M 参数，190 键全匹配），真实推理 CPU 单张约 1.2s
  （每次都要重新拉起解释器并加载权重，端到端首张约 6~12 秒，界面已显示计时）。

👉 剩余待办（3 个超参确认 + Python 环境提醒）见 [`docs/03-待确认清单.md`](docs/03-待确认清单.md)。

- 结构与接口契约：`docs/01-工程结构与接口契约.md`
- 开发计划与完成度：`docs/02-开发计划.md`
