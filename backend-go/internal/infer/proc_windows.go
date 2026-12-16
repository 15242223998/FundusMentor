//go:build windows

package infer

import (
	"os/exec"
	"syscall"
)

// createNoWindow 即 Windows 的 CREATE_NO_WINDOW 进程创建标志。
const createNoWindow = 0x08000000

// noWindow 让被拉起的子进程不分配控制台窗口。
//
// 桌面形态下后端以 -H windowsgui 编译，自身没有控制台；
// 但 python.exe 是控制台程序，若不带该标志，每次拉起解释器
// （启动自检、每张图推理）都会闪出一个黑色命令行窗口。
func noWindow(cmd *exec.Cmd) {
	if cmd.SysProcAttr == nil {
		cmd.SysProcAttr = &syscall.SysProcAttr{}
	}
	cmd.SysProcAttr.HideWindow = true
	cmd.SysProcAttr.CreationFlags |= createNoWindow
}
