package api

import (
	"context"
	"fmt"
	"log"
	"net/http"
	"path/filepath"

	"github.com/gin-gonic/gin"

	"fundusmentor/internal/config"
	"fundusmentor/internal/infer"
	"fundusmentor/internal/storage"
	"fundusmentor/internal/task"
)

// Service 聚合业务依赖：配置、存储、任务表、推理策略。
// 四个依赖全部通过构造函数注入，便于后续替换实现或编写测试。
type Service struct {
	cfg      *config.Config
	store    *storage.Manager
	tasks    *task.Manager
	strategy infer.Strategy
}

// NewService 构造业务服务
func NewService(cfg *config.Config, store *storage.Manager, tasks *task.Manager, strategy infer.Strategy) *Service {
	return &Service{cfg: cfg, store: store, tasks: tasks, strategy: strategy}
}

// Submit 上传图片并创建异步推理任务，立即返回 task_id。
// POST /api/infer/submit  form-data: image=<file>
func (s *Service) Submit(c *gin.Context) {
	fh, err := c.FormFile("image")
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "缺少 image 文件字段"})
		return
	}

	origName, err := s.store.SaveUpload(fh)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	// 上传后立刻做输入校验：非眼底图像在这里就被拒绝，
	// 既不创建任务、也不去加载 321MB 权重（校验脚本约 0.7 秒）。
	// 否则二维码/截图/人物照同样会被模型"分"出 0~4 级，结果毫无意义。
	if err := s.strategy.Validate(c.Request.Context(), s.store.UploadPath(origName)); err != nil {
		if rmErr := s.store.RemoveUpload(origName); rmErr != nil {
			log.Printf("清理未通过校验的上传文件失败: %v", rmErr)
		}
		log.Printf("输入校验未通过 image=%s: %v", origName, err)
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error(), "rejected": true})
		return
	}

	t := s.tasks.Create(origName, filepath.Base(fh.Filename))
	heatName := storage.HeatmapName(origName)

	// 关键约束：推理必须异步执行，接口立即返回，前端通过轮询获取结果。
	// 注意：goroutine 内不得访问 gin.Context。
	go s.run(t.ID, origName, heatName)

	c.JSON(http.StatusOK, gin.H{"task_id": t.ID})
}

// run 后台执行一次推理并回写任务状态。
func (s *Service) run(taskID, origName, heatName string) {
	defer func() {
		if r := recover(); r != nil {
			log.Printf("[task %s] 推理协程panic: %v", taskID, r)
			s.tasks.MarkFailed(taskID, fmt.Sprintf("推理过程异常: %v", r))
		}
	}()

	s.tasks.MarkRunning(taskID)
	log.Printf("[task %s] 开始推理 mode=%s image=%s", taskID, s.strategy.Name(), origName)

	res, err := s.strategy.Infer(context.Background(), infer.Request{
		ImagePath:       s.store.UploadPath(origName),
		HeatDir:         s.store.HeatDir(),
		HeatmapFilename: heatName,
	})
	if err != nil {
		log.Printf("[task %s] 推理失败: %v", taskID, err)
		s.tasks.MarkFailed(taskID, err.Error())
		return
	}

	s.tasks.MarkSuccess(taskID, res)
	log.Printf("[task %s] 推理完成 grade=%d cost=%dms", taskID, res.Grade, res.CostMS)
}

// GetTask 查询任务状态与结果。
// GET /api/infer/task/:task_id
func (s *Service) GetTask(c *gin.Context) {
	id := c.Param("task_id")
	t, ok := s.tasks.Get(id)
	if !ok {
		c.JSON(http.StatusNotFound, gin.H{"error": "任务不存在或已过期"})
		return
	}
	c.JSON(http.StatusOK, t)
}

// History 返回当前进程内存中的全部任务（按提交时间倒序）。
// GET /api/infer/history
func (s *Service) History(c *gin.Context) {
	list := s.tasks.List()
	c.JSON(http.StatusOK, gin.H{"total": len(list), "items": list})
}

// Health 健康检查，同时暴露当前推理模式，便于答辩演示时确认配置生效。
// GET /api/health
func (s *Service) Health(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{
		"status":         "ok",
		"infer_mode":     s.strategy.Name(),
		"task_in_memory": s.tasks.Count(),
	})
}
