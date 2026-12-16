//go:build !windows

package infer

import "os/exec"

// noWindow 在非 Windows 平台无需处理（服务端通常没有桌面会话）。
func noWindow(cmd *exec.Cmd) {}
