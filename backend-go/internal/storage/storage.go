// Package storage 负责上传原图与热力图的落盘。
// 本项目不接数据库，所有文件直接落在 storage 目录，通过静态资源路由对外访问。
package storage

import (
	"fmt"
	"io"
	"mime/multipart"
	"os"
	"path/filepath"
	"strings"

	"github.com/google/uuid"
)

// 允许上传的图片扩展名（眼底彩照常见格式）
var allowedExt = map[string]bool{
	".jpg":  true,
	".jpeg": true,
	".png":  true,
	".bmp":  true,
	".tif":  true,
	".tiff": true,
}

// 单个上传文件体积上限（眼底彩照原图通常 1~8MB，20MB 足够覆盖高分辨率相机原片）
const maxUploadBytes = 20 << 20

// Manager 文件存储管理器
type Manager struct {
	uploadDir string // 原图目录（绝对路径）
	heatDir   string // 热力图目录（绝对路径）
}

// New 创建存储管理器，并确保两个目录存在。
func New(uploadDir, heatDir string) (*Manager, error) {
	for _, dir := range []string{uploadDir, heatDir} {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			return nil, fmt.Errorf("创建存储目录 %s 失败: %w", dir, err)
		}
	}
	return &Manager{uploadDir: uploadDir, heatDir: heatDir}, nil
}

// UploadDir 原图目录
func (m *Manager) UploadDir() string { return m.uploadDir }

// HeatDir 热力图目录
func (m *Manager) HeatDir() string { return m.heatDir }

// SaveUpload 保存上传的图片，返回落盘后的文件名（非完整路径）。
// 文件名规则：<uuid><原扩展名>，避免同名覆盖与路径穿越。
func (m *Manager) SaveUpload(fh *multipart.FileHeader) (string, error) {
	ext := strings.ToLower(filepath.Ext(fh.Filename))
	if !allowedExt[ext] {
		return "", fmt.Errorf("不支持的图片格式 %q，仅支持 jpg/jpeg/png/bmp/tif/tiff", ext)
	}
	if fh.Size <= 0 {
		return "", fmt.Errorf("上传文件为空")
	}
	if fh.Size > maxUploadBytes {
		return "", fmt.Errorf("图片体积过大（%.1f MB），单张上限 %d MB",
			float64(fh.Size)/(1<<20), maxUploadBytes>>20)
	}

	src, err := fh.Open()
	if err != nil {
		return "", fmt.Errorf("读取上传文件失败: %w", err)
	}
	defer src.Close()

	name := uuid.NewString() + ext
	dstPath := filepath.Join(m.uploadDir, name)
	dst, err := os.Create(dstPath)
	if err != nil {
		return "", fmt.Errorf("创建目标文件失败: %w", err)
	}
	defer dst.Close()

	if _, err := io.Copy(dst, src); err != nil {
		return "", fmt.Errorf("写入目标文件失败: %w", err)
	}
	return name, nil
}

// NewImageName 生成一次任务对应的图片文件名（原图 / 热力图同源命名，便于排查）。
func NewImageName(ext string) string {
	if !strings.HasPrefix(ext, ".") {
		ext = "." + ext
	}
	return uuid.NewString() + ext
}

// HeatmapName 由原图文件名推导热力图文件名：<base>_heat.png
func HeatmapName(originalImg string) string {
	base := strings.TrimSuffix(originalImg, filepath.Ext(originalImg))
	return base + "_heat.png"
}

// Path 拼接目录与文件名
func (m *Manager) UploadPath(name string) string { return filepath.Join(m.uploadDir, name) }

// RemoveUpload 删除已落盘的原图。
// 用途：上传后图像校验未通过时立即清理，避免垃圾图片在 upload 目录越积越多。
func (m *Manager) RemoveUpload(name string) error {
	if name == "" {
		return nil
	}
	if err := os.Remove(m.UploadPath(name)); err != nil && !os.IsNotExist(err) {
		return err
	}
	return nil
}

// HeatPath 热力图完整路径
func (m *Manager) HeatPath(name string) string { return filepath.Join(m.heatDir, name) }

// WriteHeatmap 写入热力图字节（remote 策略回传 base64 时使用）。
func (m *Manager) WriteHeatmap(name string, data []byte) error {
	return os.WriteFile(m.HeatPath(name), data, 0o644)
}

// Exists 判断文件是否存在（前端请求前可选校验）。
func Exists(path string) bool {
	st, err := os.Stat(path)
	return err == nil && !st.IsDir()
}
