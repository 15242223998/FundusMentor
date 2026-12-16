package api

import (
	"io/fs"
	"mime"
	"net/http"
	"path"
	"path/filepath"
	"strings"

	"github.com/gin-gonic/gin"

	"fundusmentor/internal/storage"
)

// NewRouter 组装路由：
//   - 业务接口统一在 /api 下
//   - 原图与热力图以静态资源方式暴露，路径与需求文档 6.3 一致
//   - webFS 非空时，同时把打包好的前端页面作为静态资源提供（桌面版单进程形态）
//
// webFS 为 nil 表示"纯后端模式"：只提供接口，前端由 Vite 开发服务器或独立部署提供。
func NewRouter(svc *Service, store *storage.Manager, webFS fs.FS) *gin.Engine {
	gin.SetMode(gin.ReleaseMode)

	r := gin.New()
	r.Use(gin.Logger(), gin.Recovery(), cors())

	// 单次上传限制 32MB，避免大图打满内存
	r.MaxMultipartMemory = 32 << 20

	// 静态资源：用户上传原图与生成的热力图
	r.Static("/storage/upload", store.UploadDir())
	r.Static("/storage/heatmap", store.HeatDir())

	api := r.Group("/api")
	{
		api.GET("/health", svc.Health)

		inferGroup := api.Group("/infer")
		{
			inferGroup.POST("/submit", svc.Submit)
			inferGroup.GET("/task/:task_id", svc.GetTask)
			inferGroup.GET("/history", svc.History)
		}
	}

	// 未匹配路由的兜底：接口返回 JSON 404，页面请求交给前端（含 SPA 回退）
	r.NoRoute(func(c *gin.Context) {
		p := c.Request.URL.Path
		if strings.HasPrefix(p, "/api") || strings.HasPrefix(p, "/storage") {
			c.JSON(http.StatusNotFound, gin.H{"error": "接口不存在"})
			return
		}
		if webFS == nil {
			c.JSON(http.StatusNotFound, gin.H{"error": "前端页面未内嵌（纯后端模式）"})
			return
		}
		serveWebFile(c, webFS, p)
	})

	return r
}

// serveWebFile 从内嵌文件系统返回前端资源；文件不存在时回退到 index.html，
// 使前端路由（如有）在刷新后仍能正常打开。
func serveWebFile(c *gin.Context, webFS fs.FS, urlPath string) {
	name := strings.TrimPrefix(path.Clean(urlPath), "/")
	if name == "" || name == "." {
		name = "index.html"
	}

	data, err := fs.ReadFile(webFS, name)
	if err != nil {
		// SPA 回退：交给 index.html 处理前端路由
		data, err = fs.ReadFile(webFS, "index.html")
		if err != nil {
			c.JSON(http.StatusNotFound, gin.H{"error": "页面不存在"})
			return
		}
		name = "index.html"
	}

	contentType := mime.TypeByExtension(filepath.Ext(name))
	if contentType == "" {
		contentType = http.DetectContentType(data)
	}

	// 带哈希的构建产物可长缓存，index.html 不缓存以保证更新即时生效
	if name == "index.html" {
		c.Header("Cache-Control", "no-cache")
	} else {
		c.Header("Cache-Control", "public, max-age=86400")
	}
	c.Data(http.StatusOK, contentType, data)
}

// cors 轻量跨域中间件。
// 开发期前端由 Vite 代理转发（同源），生产期若前后端分离部署则依赖此处放行。
func cors() gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Header("Access-Control-Allow-Origin", "*")
		c.Header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		c.Header("Access-Control-Allow-Headers", "Content-Type, Authorization")

		if c.Request.Method == http.MethodOptions {
			c.AbortWithStatus(http.StatusNoContent)
			return
		}
		c.Next()
	}
}
