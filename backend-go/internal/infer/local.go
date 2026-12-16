package infer

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"fundusmentor/internal/config"
)

// localStrategy 本地离线推理策略：用 exec.Command 拉起一次性 Python 脚本，
// 脚本完成推理后立即退出，不常驻后台、不使用 cgo / libtorch。
type localStrategy struct {
	cfg *config.Config
}

func newLocal(cfg *config.Config) Strategy {
	return &localStrategy{cfg: cfg}
}

// Preflight 启动期自检：确认 Python 解释器、推理脚本、权重文件三者都存在，
// 并实际拉起一次解释器验证 torch 可用。
// 放在启动阶段而不是第一次推理时，是为了让配置错误立刻暴露（终端/日志直接报错），
// 而不是等到用户上传图片后才在任务里看到 failed。
func (s *localStrategy) Preflight() error {
	// 推理脚本与权重按配置路径直接校验
	for _, c := range []struct{ name, path string }{
		{"py_script_path（推理脚本）", s.cfg.Infer.PyScriptPath},
		{"pth_path（模型权重）", s.cfg.Infer.PthPath},
	} {
		if _, err := os.Stat(c.path); err != nil {
			return fmt.Errorf("local 模式下 %s 不可用: %s（请检查 config.yaml）", c.name, c.path)
		}
	}

	// 解释器：配置为 auto 时自动探测，否则只校验指定路径
	exe, ver, err := s.resolvePython()
	if err != nil {
		return err
	}
	s.cfg.Infer.PythonExe = exe // 回写，后续每次推理都用探测到的解释器
	log.Printf("Python 环境就绪: %s（Python %s，torch %s）", exe, ver[0], ver[1])
	return nil
}

// resolvePython 解析出可用的 Python 解释器。
//
// 配置为 "auto"（或留空）时按顺序探测：环境变量 -> PATH 中的 python -> 常见安装目录，
// 逐个实际导入 torch 验证，第一个通过的即被采用。
// 这样桌面版换机器运行时无需手工改配置；本机装多个 Python 时也能自动挑到装了 torch 的那个。
func (s *localStrategy) resolvePython() (string, [2]string, error) {
	configured := strings.TrimSpace(s.cfg.Infer.PythonExe)

	if configured != "" && !strings.EqualFold(configured, "auto") {
		out, err := probePython(configured)
		if err != nil {
			return "", [2]string{}, fmt.Errorf(
				"配置的解释器 %s 无法导入 torch（%v）；可把 infer.python_exe 改为 auto 让程序自动探测，本项目统一使用 Python 3.10",
				configured, err)
		}
		return configured, out, nil
	}

	var candidates []string
	if env := strings.TrimSpace(os.Getenv("FUNDUSMENTOR_PYTHON")); env != "" {
		candidates = append(candidates, env)
	}
	// 优先本项目的标准环境 Python 3.10，再退到其它版本与 PATH 中的 python。
	// 顺序很关键：PATH 里的 python 可能指向未装 torch（或被其它工具占用）的版本。
	if localAppData := os.Getenv("LOCALAPPDATA"); localAppData != "" {
		for _, v := range []string{"310", "311", "312", "313", "39"} {
			candidates = append(candidates,
				filepath.Join(localAppData, "Programs", "Python", "Python"+v, "python.exe"))
		}
	}
	candidates = append(candidates,
		`C:\Python310\python.exe`,
		`C:\ProgramData\Anaconda3\python.exe`,
		"python",
	)

	var tried []string
	for _, c := range candidates {
		out, err := probePython(c)
		if err == nil {
			return c, out, nil
		}
		tried = append(tried, c)
	}
	return "", [2]string{}, fmt.Errorf(
		"未找到装有 torch 的 Python 解释器；已尝试: %s。请安装依赖或在 config.yaml 的 infer.python_exe 指定解释器绝对路径",
		strings.Join(tried, ", "))
}

// probePython 拉起一次解释器导入 torch，成功则返回 (Python 版本, torch 版本)。
//
// 注意：不能只看退出码——把非 Python 程序（如 cmd.exe）配进来时退出码可能仍是 0，
// 因此要求输出带固定前缀 TORCH_OK。
func probePython(exe string) ([2]string, error) {
	var none [2]string

	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()

	cmd := pythonCmd(ctx, exe, "-c",
		`import sys, torch; print("TORCH_OK", sys.version.split()[0], torch.__version__)`)
	var out, errBuf bytes.Buffer
	cmd.Stdout = &out
	cmd.Stderr = &errBuf
	if err := cmd.Run(); err != nil {
		return none, err
	}
	probeOut := strings.TrimSpace(decodeOutput(out.Bytes()))
	if !strings.HasPrefix(probeOut, "TORCH_OK") {
		return none, fmt.Errorf("不是可用的 Python 解释器（输出: %q）", truncate(probeOut, 200))
	}
	f := strings.Fields(probeOut)
	if len(f) < 3 {
		return none, fmt.Errorf("解释器输出异常: %q", truncate(probeOut, 200))
	}
	return [2]string{f[1], f[2]}, nil
}

func (s *localStrategy) Name() string { return "local" }

// Validate 调用同目录的 check_fundus.py 判断图片是否为眼底彩照。
//
// 该脚本只依赖 cv2/numpy、不加载模型，约 0.7 秒返回，因此可以放在创建任务之前
// 同步执行：二维码、屏幕截图、人物照这类输入直接被拒绝，既不占任务记录，
// 也不会得到一个毫无意义的 DR 分级。
func (s *localStrategy) Validate(ctx context.Context, imagePath string) error {
	script := filepath.Join(filepath.Dir(s.cfg.Infer.PyScriptPath), "check_fundus.py")
	if _, err := os.Stat(script); err != nil {
		// 校验脚本缺失不阻断主流程（兼容未更新脚本目录的旧部署）
		log.Printf("警告：未找到图像校验脚本 %s，本次跳过输入校验", script)
		return nil
	}

	runCtx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()

	cmd := pythonCmd(runCtx, s.cfg.Infer.PythonExe, script, "--image", imagePath)
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	runErr := cmd.Run()

	// 脚本无论通过与否都会输出一行 JSON，必须先解析再看退出码：
	// 拒绝时退出码为 1，若先判退出码就会把"不合格"误报成"校验执行失败"。
	var payload struct {
		OK     bool   `json:"ok"`
		Reason string `json:"reason"`
		Error  string `json:"error"`
	}
	if line := lastJSONLine(decodeOutput(stdout.Bytes())); line != "" {
		if err := json.Unmarshal([]byte(line), &payload); err != nil {
			return fmt.Errorf("图像校验输出解析失败: %w; raw=%s", err, truncate(line, 300))
		}
		if payload.Error != "" {
			return errors.New(payload.Error)
		}
		if payload.OK {
			return nil
		}
		if payload.Reason == "" {
			payload.Reason = "图像不符合眼底彩照要求"
		}
		return errors.New(payload.Reason)
	}

	if errors.Is(runCtx.Err(), context.DeadlineExceeded) {
		return fmt.Errorf("图像校验超时（>30s）")
	}
	return fmt.Errorf("图像校验执行失败: %w; stderr=%s", runErr, truncate(decodeOutput(stderr.Bytes()), 500))
}

// Infer 调用 infer.py 并解析其 stdout 输出的标准 JSON。
func (s *localStrategy) Infer(ctx context.Context, req Request) (*Result, error) {
	timeout := time.Duration(s.cfg.Infer.TimeoutSeconds) * time.Second
	runCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	args := []string{
		s.cfg.Infer.PyScriptPath,
		"--image", req.ImagePath,
		"--pth", s.cfg.Infer.PthPath,
		"--out-dir", req.HeatDir,
		"--out-name", req.HeatmapFilename,
		"--input-size", strconv.Itoa(s.cfg.Infer.InputSize),
	}

	cmd := pythonCmd(runCtx, s.cfg.Infer.PythonExe, args...)
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout // 只接收 JSON，脚本的调试信息必须走 stderr
	cmd.Stderr = &stderr

	if err := cmd.Run(); err != nil {
		if errors.Is(runCtx.Err(), context.DeadlineExceeded) {
			return nil, fmt.Errorf("推理超时（>%ds）", s.cfg.Infer.TimeoutSeconds)
		}
		// 脚本异常时会把 {"error":"..."} 打到 stdout（而不是 stderr），
		// 优先把这个真实原因透给前端，避免只显示 "exit status 1"。
		if msg := scriptErrorMessage(stdout.Bytes()); msg != "" {
			return nil, errors.New(msg)
		}
		return nil, fmt.Errorf("推理脚本执行失败: %w; stderr=%s", err, truncate(decodeOutput(stderr.Bytes()), 800))
	}

	return parseScriptOutput(stdout.Bytes())
}

// scriptErrorMessage 从脚本 stdout 中提取 error 字段（无则返回空串）。
func scriptErrorMessage(raw []byte) string {
	line := lastJSONLine(decodeOutput(raw))
	if line == "" {
		return ""
	}
	var payload struct {
		Error string `json:"error"`
	}
	if err := json.Unmarshal([]byte(line), &payload); err != nil {
		return ""
	}
	return payload.Error
}

// parseScriptOutput 解析推理脚本/远端服务返回的 JSON。
// 约定：脚本只输出一行 JSON；若含非空 error 字段，则视为推理失败。
func parseScriptOutput(raw []byte) (*Result, error) {
	line := lastJSONLine(decodeOutput(raw))
	if line == "" {
		return nil, fmt.Errorf("推理输出为空，未获取到 JSON")
	}

	var payload struct {
		Grade           int       `json:"grade"`
		Prob            []float64 `json:"prob"`
		HeatmapFilename string    `json:"heatmap_filename"`
		CostMS          int64     `json:"cost_ms"`
		Error           string    `json:"error"`
	}
	if err := json.Unmarshal([]byte(line), &payload); err != nil {
		return nil, fmt.Errorf("推理输出 JSON 解析失败: %w; raw=%s", err, truncate(line, 500))
	}
	if payload.Error != "" {
		return nil, fmt.Errorf("推理失败: %s", payload.Error)
	}
	if len(payload.Prob) != 5 {
		return nil, fmt.Errorf("prob 长度应为 5，实际为 %d", len(payload.Prob))
	}

	res := &Result{
		Grade:           payload.Grade,
		Prob:            payload.Prob,
		HeatmapFilename: payload.HeatmapFilename,
		CostMS:          payload.CostMS,
	}
	normalize(res)
	return res, nil
}

// lastJSONLine 取 stdout 中最后一个以 '{' 开头的非空行，容忍脚本误打印的少量日志。
func lastJSONLine(out string) string {
	lines := strings.Split(strings.TrimSpace(out), "\n")
	for i := len(lines) - 1; i >= 0; i-- {
		l := strings.TrimSpace(lines[i])
		if strings.HasPrefix(l, "{") && strings.HasSuffix(l, "}") {
			return l
		}
	}
	return ""
}

func truncate(s string, n int) string {
	s = strings.TrimSpace(s)
	if len(s) <= n {
		return s
	}
	// 按字节硬截断可能切在多字节汉字中间，产生非法 UTF-8（前端会显示 "�"），
	// 这里回退到最近的字符边界再截。
	cut := n
	for cut > 0 && !utf8.RuneStart(s[cut]) {
		cut--
	}
	return s[:cut] + "..."
}
