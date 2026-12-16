// Package infer 实现“策略模式”的推理调度：上层业务只依赖 Strategy 接口，
// 具体走本地 Python 离线推理还是远端 HTTP 推理，由 config.yaml 的 infer.mode 决定。
package infer

import (
	"context"
)

// Result 是两种推理策略（local / remote）严格统一的输出结构。
// 该结构体同时是：Python 脚本 stdout 的 JSON 结构、远端接口的响应结构、
// 以及前端最终拿到的结果字段。
type Result struct {
	Grade           int       `json:"grade"`            // DR 分级 0~4
	Prob            []float64 `json:"prob"`             // 长度 5，0~4 各级别置信度
	HeatmapFilename string    `json:"heatmap_filename"` // 热力图文件名（存于 storage/heatmap）
	CostMS          int64     `json:"cost_ms"`          // 推理耗时（毫秒）
}

// Request 是策略执行所需的入参。
// 热力图文件名由业务层统一生成后传入，保证 local / remote 两个策略的落盘结果一致。
type Request struct {
	ImagePath       string // 原图绝对路径
	HeatDir         string // 热力图输出目录（绝对路径）
	HeatmapFilename string // 期望生成的热力图文件名
}

// Strategy 推理策略接口。业务层只依赖该接口，不感知具体实现。
type Strategy interface {
	// Name 返回策略名，用于日志与健康检查展示
	Name() string
	// Preflight 启动期自检：校验该策略运行所依赖的外部资源是否就绪
	// （local 检查解释器/脚本/权重文件，remote 检查远端地址合法性）。
	// 目的是让配置错误在启动时即暴露，而不是等到用户上传图片才失败。
	Preflight() error
	// Validate 输入校验：判断该图片是否是可用于分级的眼底彩照。
	// local 拉起 check_fundus.py 做快速判别（只依赖 cv2/numpy、不加载模型，约 0.7 秒），
	// remote 交由远端服务自行校验。
	// 返回非 nil 时业务层直接拒绝（HTTP 400），既不创建任务，也不进入推理。
	Validate(ctx context.Context, imagePath string) error
	// Infer 执行一次推理。实现方必须遵守 ctx 取消，失败时返回 error，
	// 由业务层把任务标记为 failed。
	Infer(ctx context.Context, req Request) (*Result, error)
}

// normalize 兜底校正：概率数组补齐到 5 位、越界分级夹到 0~4、负耗时归零。
func normalize(r *Result) {
	if r == nil {
		return
	}
	if len(r.Prob) < 5 {
		fixed := make([]float64, 5)
		copy(fixed, r.Prob)
		r.Prob = fixed
	} else if len(r.Prob) > 5 {
		r.Prob = r.Prob[:5]
	}
	if r.Grade < 0 {
		r.Grade = 0
	}
	if r.Grade > 4 {
		r.Grade = 4
	}
	if r.CostMS < 0 {
		r.CostMS = 0
	}
}
