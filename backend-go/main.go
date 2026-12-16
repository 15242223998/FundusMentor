// FundusMentor 后端入口。
//
// 启动流程：读配置 -> 初始化存储目录 -> 按 infer.mode 构造推理策略
// -> 初始化内存任务表 -> 注册路由 -> 启动 HTTP 服务。
// 全程不连接任何数据库，任务记录仅存在于内存中。
//
// 本项目有两种运行形态，共用同一份后端代码：
//  1. Web 形态：只提供 /api 接口，前端由 Vite 开发服务器或独立部署提供；
//  2. 桌面形态：前端构建产物通过 go:embed 内嵌进二进制，由本服务直接提供页面，
//     外层再由 Electron 窗口加载，形成一个可双击运行的桌面程序。
package main

import (
	"context"
	"embed"
	"errors"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"github.com/gin-gonic/gin"

	"fundusmentor/internal/api"
	"fundusmentor/internal/config"
	"fundusmentor/internal/infer"
	"fundusmentor/internal/storage"
	"fundusmentor/internal/task"
)

// webAssets 内嵌前端构建产物（由 scripts/build-desktop.bat 从 web-vue/dist 复制而来）。
// 使用 all: 前缀以包含以点开头的文件，避免空目录导致编译失败。
//
//go:embed all:webdist
var webAssets embed.FS

func main() {
	configPath := flag.String("config", defaultConfigPath(), "配置文件路径")
	port := flag.Int("port", 0, "HTTP 端口，覆盖 config.yaml 中的配置（桌面版用于端口占用时切换）")
	root := flag.String("root", "", "项目根目录，覆盖默认推断（桌面版显式传入，避免打包后目录层级不同导致路径错误）")
	flag.Parse()

	// 日志最先初始化：桌面形态（-H windowsgui）没有控制台，任何启动错误
	// （包括配置加载失败）都必须能在日志文件里看到。
	// 日志根取可执行文件所在目录：桌面版即 resources/backend-go/storage/logs。
	exeDir := "."
	if p, err := os.Executable(); err == nil {
		exeDir = filepath.Dir(p)
	}
	closeLog := setupLogging(exeDir)
	defer closeLog()

	cfg, err := config.Load(*configPath, *root)
	if err != nil {
		log.Fatalf("加载配置失败: %v", err)
	}
	if *port > 0 {
		cfg.Server.Port = *port
	}

	store, err := storage.New(cfg.Storage.UploadDir, cfg.Storage.HeatDir)
	if err != nil {
		log.Fatalf("初始化存储失败: %v", err)
	}

	strategy, err := infer.New(cfg)
	if err != nil {
		log.Fatalf("初始化推理策略失败: %v", err)
	}
	// 启动期自检：配置写错（如 python_exe 指向未装 torch 的解释器、权重路径不存在）
	// 在这里就报错退出，而不是等到用户上传图片后才在任务里看到 failed。
	if err := strategy.Preflight(); err != nil {
		log.Fatalf("推理环境自检失败: %v", err)
	}

	tasks := task.NewManager(time.Duration(cfg.Task.ExpireSeconds) * time.Second)
	defer tasks.Close()

	// 取出内嵌的前端目录；若为空则退化为纯后端模式
	webFS, err := fs.Sub(webAssets, "webdist")
	if err != nil {
		log.Printf("前端资源加载失败，将以纯后端模式运行: %v", err)
		webFS = nil
	}

	svc := api.NewService(cfg, store, tasks, strategy)
	router := api.NewRouter(svc, store, webFS)

	addr := fmt.Sprintf("%s:%d", cfg.Server.Host, cfg.Server.Port)
	srv := &http.Server{
		Addr:              addr,
		Handler:           router,
		ReadHeaderTimeout: 10 * time.Second,
	}

	log.Printf("FundusMentor 服务启动: http://%s  (推理模式: %s)", addr, strategy.Name())
	log.Printf("项目根目录: %s", cfg.RootDir)
	log.Printf("原图目录: %s", cfg.Storage.UploadDir)
	log.Printf("热力图目录: %s", cfg.Storage.HeatDir)

	go func() {
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("HTTP 服务异常退出: %v", err)
		}
	}()

	// 优雅退出：收到 Ctrl+C / kill 后给在途请求 10 秒收尾时间
	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
	<-quit

	log.Println("正在关闭服务...")
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(ctx); err != nil {
		log.Printf("关闭服务出错: %v", err)
	}
	log.Println("服务已退出")
}

// setupLogging 把日志同时写到控制台与文件。
//
// 桌面形态下程序以 -H windowsgui 编译，没有控制台，stdout 句柄无效，
// 此时只写文件，避免每条日志都产生一次写失败。
func setupLogging(baseDir string) func() {
	logDir := filepath.Join(baseDir, "storage", "logs")
	if err := os.MkdirAll(logDir, 0o755); err != nil {
		return func() {}
	}

	path := filepath.Join(logDir, "backend-"+time.Now().Format("20060102")+".log")
	file, err := os.OpenFile(path, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o644)
	if err != nil {
		return func() {}
	}

	var out io.Writer = file
	// 有控制台时同时输出到屏幕，方便开发期观察
	if fi, statErr := os.Stdout.Stat(); statErr == nil && fi.Mode()&os.ModeCharDevice != 0 {
		out = io.MultiWriter(os.Stdout, file)
	}

	log.SetOutput(out)
	gin.DefaultWriter = out
	gin.DefaultErrorWriter = out
	return func() { _ = file.Close() }
}

// defaultConfigPath 默认读取 backend-go/config/config.yaml（与启动位置无关）。
func defaultConfigPath() string {
	candidates := []string{
		"config/config.yaml",
		filepath.Join("backend-go", "config", "config.yaml"),
	}
	for _, p := range candidates {
		if _, err := os.Stat(p); err == nil {
			return p
		}
	}
	return candidates[0]
}
