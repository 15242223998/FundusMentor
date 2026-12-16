// Package task 维护内存态推理任务表（无数据库、无持久化，进程退出即清空）。
// 所有对任务表的读写都通过 Manager 的互斥锁保护，可安全地在多个 goroutine 中并发调用。
package task

import (
	"sync"
	"time"

	"github.com/google/uuid"

	"fundusmentor/internal/infer"
)

// 任务状态常量
const (
	StatusPending = "pending"
	StatusRunning = "running"
	StatusSuccess = "success"
	StatusFailed  = "failed"
)

// Task 任务记录（同时作为前端接口的返回结构）
type Task struct {
	ID          string    `json:"id"`           // 任务ID（uuid）
	DisplayName string    `json:"display_name"` // 用户上传时的原始文件名，仅用于界面展示
	OriginalImg string    `json:"original_img"` // 落盘后的原图文件名（uuid，避免同名覆盖）
	HeatmapImg  string    `json:"heatmap_img"`  // 热力图文件名，可为空
	Grade       int       `json:"grade"`        // 预测分级，-1 表示未完成
	Prob        []float64 `json:"prob"`         // 概率数组，未完成时为空
	Status      string    `json:"status"`       // pending / running / success / failed
	Error       string    `json:"error"`        // 失败原因，可为空
	CostMS      int64     `json:"cost_ms"`      // 推理耗时（毫秒）
	CreatedAt   time.Time `json:"created_at"`
	UpdatedAt   time.Time `json:"updated_at"`
}

// clone 返回任务副本，避免调用方在锁外读取时产生数据竞争。
func (t *Task) clone() *Task {
	cp := *t
	if t.Prob != nil {
		cp.Prob = append([]float64(nil), t.Prob...)
	}
	return &cp
}

// Manager 内存任务表
type Manager struct {
	mu     sync.RWMutex
	tasks  map[string]*Task
	order  []string      // 按提交顺序记录 ID，history 反序输出即最新在前
	expire time.Duration // 过期时间，<=0 表示不清理

	stopOnce sync.Once
	stopCh   chan struct{}
}

// NewManager 创建任务表，并启动后台过期清理协程。
func NewManager(expire time.Duration) *Manager {
	m := &Manager{
		tasks:  make(map[string]*Task),
		expire: expire,
		stopCh: make(chan struct{}),
	}
	if expire > 0 {
		go m.cleanupLoop()
	}
	return m
}

// Create 新建一个 pending 任务。
// originalImg 是落盘文件名（uuid），displayName 是用户看到的原始文件名。
func (m *Manager) Create(originalImg, displayName string) *Task {
	now := time.Now()
	t := &Task{
		ID:          uuid.NewString(),
		OriginalImg: originalImg,
		DisplayName: displayName,
		Grade:       -1,
		Status:      StatusPending,
		CreatedAt:   now,
		UpdatedAt:   now,
	}

	m.mu.Lock()
	m.tasks[t.ID] = t
	m.order = append(m.order, t.ID)
	m.mu.Unlock()

	return t.clone()
}

// Get 按 ID 查询任务副本。
func (m *Manager) Get(id string) (*Task, bool) {
	m.mu.RLock()
	defer m.mu.RUnlock()

	t, ok := m.tasks[id]
	if !ok {
		return nil, false
	}
	return t.clone(), true
}

// List 返回全部任务，按提交时间倒序（最新在前）。
func (m *Manager) List() []*Task {
	m.mu.RLock()
	defer m.mu.RUnlock()

	out := make([]*Task, 0, len(m.order))
	for i := len(m.order) - 1; i >= 0; i-- {
		if t, ok := m.tasks[m.order[i]]; ok {
			out = append(out, t.clone())
		}
	}
	return out
}

// Count 当前内存中的任务数量（用于健康检查/日志）。
func (m *Manager) Count() int {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return len(m.tasks)
}

// MarkRunning 把任务置为 running。
func (m *Manager) MarkRunning(id string) {
	m.update(id, func(t *Task) {
		t.Status = StatusRunning
	})
}

// MarkSuccess 写入推理结果并置为 success。
func (m *Manager) MarkSuccess(id string, res *infer.Result) {
	m.update(id, func(t *Task) {
		t.Status = StatusSuccess
		t.Grade = res.Grade
		t.Prob = append([]float64(nil), res.Prob...)
		t.HeatmapImg = res.HeatmapFilename
		t.CostMS = res.CostMS
		t.Error = ""
	})
}

// MarkFailed 写入失败原因并置为 failed。
func (m *Manager) MarkFailed(id, reason string) {
	m.update(id, func(t *Task) {
		t.Status = StatusFailed
		t.Error = reason
	})
}

// update 在写锁内对任务做一次修改。
func (m *Manager) update(id string, fn func(*Task)) {
	m.mu.Lock()
	defer m.mu.Unlock()

	t, ok := m.tasks[id]
	if !ok {
		return
	}
	fn(t)
	t.UpdatedAt = time.Now()
}

// cleanupLoop 周期性清理超过 expire 的任务记录，防止内存无限增长。
func (m *Manager) cleanupLoop() {
	interval := m.expire / 4
	if interval < time.Second {
		interval = time.Second
	}
	ticker := time.NewTicker(interval)
	defer ticker.Stop()

	for {
		select {
		case <-ticker.C:
			m.cleanupOnce()
		case <-m.stopCh:
			return
		}
	}
}

func (m *Manager) cleanupOnce() {
	deadline := time.Now().Add(-m.expire)

	m.mu.Lock()
	defer m.mu.Unlock()

	kept := m.order[:0]
	for _, id := range m.order {
		t, ok := m.tasks[id]
		if !ok {
			continue
		}
		// 只清理已结束的任务，运行中的任务即使超时也保留，避免前端查不到结果
		finished := t.Status == StatusSuccess || t.Status == StatusFailed
		if finished && t.UpdatedAt.Before(deadline) {
			delete(m.tasks, id)
			continue
		}
		kept = append(kept, id)
	}
	m.order = kept
}

// Close 停止清理协程（进程退出时调用）。
func (m *Manager) Close() {
	m.stopOnce.Do(func() { close(m.stopCh) })
}
