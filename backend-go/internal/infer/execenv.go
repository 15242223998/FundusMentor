package infer

import (
	"context"
	"os"
	"os/exec"
	"strings"
	"unicode/utf8"

	"golang.org/x/text/encoding/simplifiedchinese"
)

// pythonCmd 统一构造拉起 Python 解释器的命令。
//
// 两件事必须集中在同一处完成，否则会分别表现为「中文提示变乱码」和「闪黑窗」：
//  1. 强制子进程用 UTF-8 输出。Windows 下 python.exe 的 stdout 接管道时默认使用
//     系统本地编码（中文系统为 GBK/cp936），Go 端按 UTF-8 解码就得到一串 "�"，
//     用户看到的就是「����ȱ���۵����еĳȺ�ɫ����」这类乱码；
//  2. 不分配控制台窗口（noWindow，仅 Windows 生效），避免每次推理闪出 python 黑窗。
func pythonCmd(ctx context.Context, exe string, args ...string) *exec.Cmd {
	cmd := exec.CommandContext(ctx, exe, args...)
	cmd.Env = append(os.Environ(),
		// Python 3.7+ 的 UTF-8 模式（等价于 python -X utf8），
		// 让 stdout/stderr 与默认文件编码都用 UTF-8，不受系统代码页影响。
		"PYTHONUTF8=1",
		// 双保险：某些旧版本或第三方包装会忽略 UTF-8 模式，这里直接指定流编码。
		"PYTHONIOENCODING=utf-8",
	)
	noWindow(cmd)
	return cmd
}

// decodeOutput 把子进程输出统一转成 UTF-8 字符串。
//
// 正常情况（pythonCmd 已注入 PYTHONUTF8）拿到的就是 UTF-8，原样返回；
// 若拿到的是 GBK 字节（例如部署目录里残留的旧脚本、或用户自行改了脚本），
// 再按 GBK 解一次，避免中文提示直接变成乱码。
func decodeOutput(b []byte) string {
	if utf8.Valid(b) {
		return string(b)
	}
	if out, err := simplifiedchinese.GBK.NewDecoder().Bytes(b); err == nil {
		return string(out)
	}
	return strings.ToValidUTF8(string(b), "")
}
