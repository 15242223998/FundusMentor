package infer

import (
	"testing"

	"golang.org/x/text/encoding/simplifiedchinese"
)

// TestDecodeOutputUTF8 已是 UTF-8 的输出应原样返回，不能被二次解码破坏。
func TestDecodeOutputUTF8(t *testing.T) {
	const want = `{"ok":false,"reason":"画面缺少眼底特有的橙红色调"}`
	if got := decodeOutput([]byte(want)); got != want {
		t.Fatalf("UTF-8 输出被破坏: got=%q", got)
	}
}

// TestDecodeOutputGBK 覆盖真实故障场景：Windows 下 python.exe 通过管道输出时
// 使用 GBK 编码，Go 若按 UTF-8 解读，用户看到的就是一串 "�"。
func TestDecodeOutputGBK(t *testing.T) {
	const want = `{"ok":false,"reason":"画面缺少眼底特有的橙红色调"}`
	gbk, err := simplifiedchinese.GBK.NewEncoder().Bytes([]byte(want))
	if err != nil {
		t.Fatalf("构造 GBK 样本失败: %v", err)
	}
	if got := decodeOutput(gbk); got != want {
		t.Fatalf("GBK 输出未正确还原: got=%q want=%q", got, want)
	}
}

// TestTruncateKeepsValidUTF8 截断长中文报错时不能切出半个汉字。
func TestTruncateKeepsValidUTF8(t *testing.T) {
	s := "图像校验未通过：画面缺少眼底特有的橙红色调，请上传彩色眼底照片"
	got := truncate(s, 10) // 10 字节正好落在第 4 个汉字中间
	if len(got) > 13 {
		t.Fatalf("截断长度异常: %q", got)
	}
	for _, r := range got {
		if r == '\uFFFD' {
			t.Fatalf("截断产生了非法字符: %q", got)
		}
	}
}
