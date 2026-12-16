// Package config 负责读取 config/config.yaml，并把其中的相对路径统一转换为绝对路径。
//
// 设计说明：
//  1. 相对路径一律以【项目根目录】为基准（backend-go 的上一级），
//     这样无论从哪个工作目录启动后端，路径解析结果都一致；
//  2. 配置结构只保留 YAML 中定义的字段，不引入任何数据库/中间件配置，
//     符合“轻量、无持久化”的项目约束。
package config

import (
	"fmt"
	"os"
	"path/filepath"

	"gopkg.in/yaml.v3"
)

// Server HTTP 服务监听配置
type Server struct {
	Host string `yaml:"host"`
	Port int    `yaml:"port"`
}

// Infer 推理相关配置（策略模式的切换开关就在 mode 字段）
type Infer struct {
	Mode           string `yaml:"mode"`            // local / remote
	RemoteURL      string `yaml:"remote_url"`      // remote 策略使用的远端接口地址
	PyScriptPath   string `yaml:"py_script_path"`  // local 策略调用的推理脚本
	PthPath        string `yaml:"pth_path"`        // local 策略加载的 PyTorch 权重
	PythonExe      string `yaml:"python_exe"`      // Python 解释器（虚拟环境请填绝对路径）
	TimeoutSeconds int    `yaml:"timeout_seconds"` // 单次推理超时
	InputSize      int    `yaml:"input_size"`      // 推理输入边长，需与训练时一致（224/320/448/672）
}

// Storage 文件存储配置
type Storage struct {
	UploadDir string `yaml:"upload_dir"` // 用户上传原图
	HeatDir   string `yaml:"heat_dir"`   // 生成的热力图
}

// Task 内存任务配置
type Task struct {
	ExpireSeconds int `yaml:"task_expire_seconds"` // 任务记录过期清理时间（秒）
}

// Config 全局配置
type Config struct {
	Server  Server  `yaml:"server"`
	Infer   Infer   `yaml:"infer"`
	Storage Storage `yaml:"storage"`
	Task    Task    `yaml:"task"`

	// RootDir 项目根目录（由配置文件所在位置推导，不写在 YAML 中）
	RootDir string `yaml:"-"`
	// ConfigPath 配置文件绝对路径
	ConfigPath string `yaml:"-"`
}

// Load 读取并解析配置文件，同时把相对路径转为绝对路径。
//
// rootOverride：显式指定项目根目录（桌面版由 Electron 传入，因为它无法靠目录层级推断）；
// 传空串时按开发布局推断：config.yaml 位于 <项目根>/backend-go/config/ 下，上三级即项目根。
func Load(path, rootOverride string) (*Config, error) {
	absPath, err := filepath.Abs(path)
	if err != nil {
		return nil, fmt.Errorf("解析配置文件路径失败: %w", err)
	}

	raw, err := os.ReadFile(absPath)
	if err != nil {
		return nil, fmt.Errorf("读取配置文件 %s 失败: %w", absPath, err)
	}

	var cfg Config
	if err := yaml.Unmarshal(raw, &cfg); err != nil {
		return nil, fmt.Errorf("解析 YAML 失败: %w", err)
	}

	cfg.ConfigPath = absPath
	if rootOverride != "" {
		absRoot, err := filepath.Abs(rootOverride)
		if err != nil {
			return nil, fmt.Errorf("解析项目根目录失败: %w", err)
		}
		cfg.RootDir = filepath.Clean(absRoot)
	} else {
		// backend-go/config/config.yaml -> 上三级即项目根目录
		cfg.RootDir = filepath.Dir(filepath.Dir(filepath.Dir(absPath)))
	}

	cfg.normalize()
	if err := cfg.validate(); err != nil {
		return nil, err
	}
	return &cfg, nil
}

// normalize 给缺省字段填默认值，并把相对路径转为绝对路径。
func (c *Config) normalize() {
	if c.Server.Host == "" {
		c.Server.Host = "0.0.0.0"
	}
	if c.Server.Port == 0 {
		c.Server.Port = 8080
	}
	if c.Infer.Mode == "" {
		c.Infer.Mode = "local"
	}
	if c.Infer.PythonExe == "" {
		// auto 表示启动时自动探测装有 torch 的解释器，换机器无需改配置
		c.Infer.PythonExe = "auto"
	}
	if c.Infer.TimeoutSeconds <= 0 {
		c.Infer.TimeoutSeconds = 120
	}
	if c.Infer.InputSize <= 0 {
		c.Infer.InputSize = 224
	}
	if c.Task.ExpireSeconds <= 0 {
		c.Task.ExpireSeconds = 3600
	}

	c.Infer.PyScriptPath = c.Abs(c.Infer.PyScriptPath)
	c.Infer.PthPath = c.Abs(c.Infer.PthPath)
	c.Storage.UploadDir = c.Abs(c.Storage.UploadDir)
	c.Storage.HeatDir = c.Abs(c.Storage.HeatDir)
}

// validate 对关键字段做前置校验，尽早暴露配置错误。
func (c *Config) validate() error {
	switch c.Infer.Mode {
	case "local", "remote":
	default:
		return fmt.Errorf("infer.mode 取值非法: %q（只允许 local 或 remote）", c.Infer.Mode)
	}
	if c.Infer.Mode == "remote" && c.Infer.RemoteURL == "" {
		return fmt.Errorf("infer.mode=remote 时必须配置 infer.remote_url")
	}
	return nil
}

// Abs 把相对路径转成以项目根目录为基准的绝对路径；绝对路径原样返回。
func (c *Config) Abs(p string) string {
	if p == "" {
		return ""
	}
	if filepath.IsAbs(p) {
		return filepath.Clean(p)
	}
	return filepath.Clean(filepath.Join(c.RootDir, p))
}
