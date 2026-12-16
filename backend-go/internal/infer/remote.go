package infer

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"time"

	"fundusmentor/internal/config"
)

// remoteStrategy 远程推理策略（预埋功能，默认不启用）。
//
// 协议与本地模式完全一致：
//   - 请求：multipart/form-data，字段名 image，值为眼底图片原文件
//   - 响应：与 local 策略相同的 JSON（grade/prob/heatmap_filename/cost_ms）
//
// 额外的可选扩展字段 heatmap_b64：远端若无法把热力图写进本机 storage 目录，
// 可通过该字段以 base64 回传热力图，本地落盘后再返回文件名，保证前端访问路径统一。
// 该字段为向后兼容的可选项，本地脚本不输出、远端不返回时均不影响解析。
type remoteStrategy struct {
	cfg    *config.Config
	client *http.Client
}

func newRemote(cfg *config.Config) Strategy {
	return &remoteStrategy{
		cfg: cfg,
		client: &http.Client{
			Timeout: time.Duration(cfg.Infer.TimeoutSeconds) * time.Second,
		},
	}
}

func (s *remoteStrategy) Name() string { return "remote" }

// Preflight 远端模式不依赖本机 Python 环境，只校验远端地址是否可用。
func (s *remoteStrategy) Preflight() error {
	if s.cfg.Infer.RemoteURL == "" {
		return fmt.Errorf("remote 模式下 infer.remote_url 不能为空")
	}
	if _, err := url.ParseRequestURI(s.cfg.Infer.RemoteURL); err != nil {
		return fmt.Errorf("remote 模式下 infer.remote_url 非法: %s", s.cfg.Infer.RemoteURL)
	}
	return nil
}

// Validate 远端模式下不在本地做输入校验：由远端服务在收到图片后自行判断。
// 这样本地无需 Python 环境（remote 模式的初衷），校验责任随推理责任一并转移。
func (s *remoteStrategy) Validate(ctx context.Context, imagePath string) error {
	return nil
}

// Infer 上传图片到远端推理服务，并把结果转换为统一的 Result。
func (s *remoteStrategy) Infer(ctx context.Context, req Request) (*Result, error) {
	file, err := os.Open(req.ImagePath)
	if err != nil {
		return nil, fmt.Errorf("打开原图失败: %w", err)
	}
	defer file.Close()

	body := &bytes.Buffer{}
	writer := multipart.NewWriter(body)
	part, err := writer.CreateFormFile("image", filepath.Base(req.ImagePath))
	if err != nil {
		return nil, fmt.Errorf("构造 multipart 失败: %w", err)
	}
	if _, err := io.Copy(part, file); err != nil {
		return nil, fmt.Errorf("写入 multipart 失败: %w", err)
	}
	if err := writer.Close(); err != nil {
		return nil, fmt.Errorf("关闭 multipart 失败: %w", err)
	}

	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, s.cfg.Infer.RemoteURL, body)
	if err != nil {
		return nil, fmt.Errorf("构造请求失败: %w", err)
	}
	httpReq.Header.Set("Content-Type", writer.FormDataContentType())

	resp, err := s.client.Do(httpReq)
	if err != nil {
		return nil, fmt.Errorf("请求远端推理服务失败: %w", err)
	}
	defer resp.Body.Close()

	raw, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	if err != nil {
		return nil, fmt.Errorf("读取远端响应失败: %w", err)
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("远端服务返回 %d: %s", resp.StatusCode, truncate(string(raw), 500))
	}

	result, err := parseScriptOutput(raw)
	if err != nil {
		return nil, err
	}

	// 可选扩展：远端以 base64 回传热力图时，此处落盘并统一文件名。
	// TODO(待确认)：与远端服务约定 heatmap_b64 字段，本地先解析，未返回则跳过。
	var ext struct {
		HeatmapB64 string `json:"heatmap_b64"`
	}
	if json.Unmarshal(raw, &ext) == nil && ext.HeatmapB64 != "" {
		data, decErr := base64.StdEncoding.DecodeString(ext.HeatmapB64)
		if decErr != nil {
			return nil, fmt.Errorf("热力图 base64 解码失败: %w", decErr)
		}
		name := req.HeatmapFilename
		if name == "" {
			name = result.HeatmapFilename
		}
		if err := os.WriteFile(filepath.Join(req.HeatDir, name), data, 0o644); err != nil {
			return nil, fmt.Errorf("热力图落盘失败: %w", err)
		}
		result.HeatmapFilename = name
	}

	return result, nil
}
