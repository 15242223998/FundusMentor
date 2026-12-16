package infer

import (
	"fmt"

	"fundusmentor/internal/config"
)

// New 是策略分发入口：根据 infer.mode 构造对应策略实例。
// 业务层（task / api）只拿到 Strategy 接口，切换模式不需要改动任何业务代码。
func New(cfg *config.Config) (Strategy, error) {
	switch cfg.Infer.Mode {
	case "local":
		return newLocal(cfg), nil
	case "remote":
		return newRemote(cfg), nil
	default:
		return nil, fmt.Errorf("不支持的推理模式: %q", cfg.Infer.Mode)
	}
}
