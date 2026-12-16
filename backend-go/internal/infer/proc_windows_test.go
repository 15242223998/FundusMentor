//go:build windows

package infer

import (
	"os/exec"
	"testing"
)

// TestNoWindowSetsCreationFlags 保证拉起 Python 时确实带上了隐藏窗口的进程创建标志。
// 这是桌面版"点开始推理不弹黑窗"的实现依据，回归时先跑它。
func TestNoWindowSetsCreationFlags(t *testing.T) {
	cmd := exec.Command("cmd", "/c", "echo", "hi")
	noWindow(cmd)

	if cmd.SysProcAttr == nil {
		t.Fatal("SysProcAttr 未被设置，子进程会弹出控制台窗口")
	}
	if !cmd.SysProcAttr.HideWindow {
		t.Error("HideWindow 应为 true")
	}
	if cmd.SysProcAttr.CreationFlags&createNoWindow == 0 {
		t.Errorf("CreationFlags 缺少 CREATE_NO_WINDOW，实际 %#x", cmd.SysProcAttr.CreationFlags)
	}
}
