#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
FundusMentor 图像合格性校验（不加载模型、不依赖 torch）

为什么需要它：
    DR 分级模型本质是 5 分类器，对任意输入都会给出一个"最像"的类别。
    二维码、屏幕截图、人物照、文档扫描件同样会得到一个分级结果，
    这在临床演示中是不可接受的，必须在上游拦住。

判别依据（全部来自眼底彩照的成像特征，与模型无关）：
    1. 圆形视野：有效区域约占画面 22%~93%，外接框近似正方形，
       填充率 ≈ 0.78（圆内接正方形面积比 π/4）；
    2. 暗角：画面最外一圈几乎全黑（相机视野外的遮罩）；
    3. 色泽：视网膜呈橙红色，R 明显高于 G、G 高于 B，饱和度较高；
    4. 纹理：血管/黄斑带来中等强度高频细节，可排除纯色块与严重模糊。

被谁调用：
    - Go 后端（infer.Strategy.Validate）：上传后立刻校验，不合格直接 400，
      不创建任务、不加载 321MB 权重，约 0.7 秒返回；
    - infer.py：推理前复核一次，防止脚本被单独调用时绕过校验。

命令行用法：
    python check_fundus.py --image <图片绝对路径>
    stdout 单行 JSON：
        通过 {"ok":true,"metrics":{...}}
        拒绝 {"ok":false,"reason":"...","metrics":{...}}   退出码 1
        异常 {"error":"..."}                              退出码 2
"""

import argparse
import json
import os
import sys
import traceback

# Windows 下 python.exe 的 stdout 接管道（被 Go 后端捕获）时默认使用系统本地编码
# （中文系统为 GBK），拒绝原因传回后端就会变成「����ȱ���۵�...」这样的乱码。
# 这里把输出流固定为 UTF-8，与后端的解码约定保持一致。
for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(encoding="utf-8")
    except (AttributeError, ValueError):  # Python < 3.7 或流不支持重配置
        pass

try:
    import cv2
    import numpy as np
except (ModuleNotFoundError, ImportError) as exc:
    missing = getattr(exc, "name", None) or str(exc)
    print(json.dumps({"error": f"当前 Python 环境缺少依赖 '{missing}'（解释器：{sys.executable}）"},
                     ensure_ascii=False))
    sys.exit(2)

QUALITY_MIN_SIDE = 160      # 最短边下限（像素）
QUALITY_SCORE_PASS = 62     # 综合评分下限（0~100）


def read_image(path):
    """读取图片（cv2.imread 在 Windows 下不支持中文路径，故走 imdecode）。"""
    data = np.fromfile(path, dtype=np.uint8)
    img = cv2.imdecode(data, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError(f"图片读取失败或格式不支持: {os.path.basename(path)}")
    return cv2.cvtColor(img, cv2.COLOR_BGR2RGB)


def assess_fundus(rgb):
    """判断是否为可用于 DR 分级的眼底彩照。

    返回 (ok, reason, metrics)：ok 为 False 时 reason 是给用户看的中文原因；
    metrics 写进日志与返回体，便于定位误判。
    """
    h, w = rgb.shape[:2]
    metrics = {"size": [int(w), int(h)]}

    if min(h, w) < QUALITY_MIN_SIDE:
        return False, (f"图片分辨率过低（{w}×{h}），"
                       f"请上传最短边不小于 {QUALITY_MIN_SIDE} 像素的眼底彩照"), metrics

    # 统计前统一缩放到长边 640，保证不同分辨率下阈值一致
    if max(h, w) > 640:
        scale = 640.0 / max(h, w)
        small = cv2.resize(rgb, (max(1, int(round(w * scale))), max(1, int(round(h * scale)))),
                           interpolation=cv2.INTER_AREA)
    else:
        small = rgb
    H, W = small.shape[:2]
    gray = cv2.cvtColor(small, cv2.COLOR_RGB2GRAY)
    blur = cv2.GaussianBlur(gray, (5, 5), 0)

    # 视野掩膜：Otsu 自适应阈值再压低到 0.55 倍，兼顾暗光/模糊的实拍图
    # （只取 Otsu 值时，偏暗的相机输出会让视网膜外圈掉到阈值以下，掩膜碎成多块，
    #  进而被误判成"视野占比过小"，实测 APTOS 类数据里约两成图会命中这个坑）。
    otsu, _ = cv2.threshold(blur, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    thr = float(np.clip(otsu * 0.55, 10, 55))
    mask = (blur > thr).astype(np.uint8) * 255
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))

    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    if not contours:
        return False, "未检测到有效视野（画面几乎没有可分析的视网膜区域）", metrics

    # 取最大轮廓的凸包：即使掩膜因暗角/反光断成几段，凸包仍能还原圆形视野，
    # 填充率也才会稳定落在 π/4 ≈ 0.785 附近（判定"是不是一个圆"的关键依据）
    fov = cv2.convexHull(max(contours, key=cv2.contourArea))
    area = float(cv2.contourArea(fov))
    _bx, _by, bw, bh = cv2.boundingRect(fov)
    if area <= 0 or bw <= 0 or bh <= 0:
        return False, "未检测到有效视野（画面几乎没有可分析的视网膜区域）", metrics

    filled = np.zeros_like(mask)
    cv2.drawContours(filled, [fov], -1, 255, -1)
    sel = filled > 0

    fg_ratio = area / float(H * W)
    aspect = bw / float(bh)
    fill = area / float(bw * bh)
    metrics.update({"fov_ratio": round(fg_ratio, 3),
                    "fov_aspect": round(aspect, 2),
                    "fov_fill": round(fill, 3)})

    # 1) 视野占比：过小说明画面里没有完整的视网膜（如拍到的勋章、物体特写）。
    #    下限取 0.22：少数数据集会给视野加较宽的黑边，留出余量。
    if fg_ratio < 0.22:
        return False, (f"未检测到圆形眼底视野（有效区域仅占画面 {fg_ratio * 100:.0f}%），"
                       "请上传完整的眼底彩照"), metrics

    # 2) 视野形状：圆形视野的外接框近似正方形；横幅照片、截图会被这里挡住
    if aspect < 0.72 or aspect > 1.38:
        return False, (f"有效区域形状不符合眼底的圆形视野（长宽比 {aspect:.2f}），"
                       "请上传标准眼底彩照，而非普通照片或屏幕截图"), metrics

    # 3) 色泽：视网膜为橙红色，R ≥ G ≥ B；二维码、文档、黑白影像在这里被挡住。
    #    差值判据用相对阈值而非固定 25：暗光或偏蓝的相机输出会把 R-B 压到 10 左右，
    #    但仍是合法的暖色眼底图；而灰度/黑白图 R≈G≈B，差值接近 0，照样被拦下。
    r_ch, g_ch, b_ch = [float(small[:, :, i][sel].mean()) for i in range(3)]
    hsv = cv2.cvtColor(small, cv2.COLOR_RGB2HSV)
    sat = float(hsv[:, :, 1][sel].mean())
    metrics.update({"mean_rgb": [round(r_ch), round(g_ch), round(b_ch)],
                    "saturation": round(sat)})
    warm = (r_ch >= g_ch >= b_ch) and ((r_ch - b_ch) >= max(10.0, 0.08 * r_ch))
    if not warm:
        return False, ("画面缺少眼底特有的橙红色调，判定为非眼底图像"
                       "（二维码/截图/文档/黑白影像均会被拒绝），请上传彩色眼底照片"), metrics

    # 4) 纹理强度：排除纯色块、严重失焦
    lap_var = float(cv2.Laplacian(gray, cv2.CV_64F)[sel].var())
    metrics["texture"] = round(lap_var, 1)

    # 特殊情况：整幅画面都是视网膜（无黑边、四角也被裁进视野）的极度紧裁图。
    # 这类图没有暗角、填充率接近 1，按常规评分会被误判，故凭色泽+纹理单独放行。
    if fg_ratio >= 0.965 and fill >= 0.965:
        if (r_ch - b_ch) >= 45 and sat >= 70 and 100 <= lap_var <= 20000:
            metrics["score"] = 70
            metrics["tight_crop"] = True
            return True, "", metrics

    # 综合评分：前三条已做硬性拦截，这里兜住边界情况（如过度裁剪的视野）
    score = 0.0
    if 0.35 <= fg_ratio <= 0.93:
        score += 25
    elif 0.22 <= fg_ratio <= 0.96:
        score += 12
    if 0.60 <= fill <= 0.93:
        score += 20
    elif 0.55 <= fill <= 0.97:
        score += 8

    band = max(2, int(round(0.06 * min(H, W))))
    frame = np.zeros((H, W), bool)
    frame[:band, :] = frame[-band:, :] = True
    frame[:, :band] = frame[:, -band:] = True
    border_dark = float((gray[frame] < 45).mean())
    metrics["border_dark"] = round(border_dark, 3)
    if border_dark >= 0.55:
        score += 15
    elif border_dark >= 0.25:
        score += 8

    score += 25 if (r_ch - b_ch) >= 35 else 15
    if sat >= 55:
        score += 8
    if 25 <= lap_var <= 20000:
        score += 7
    metrics["score"] = round(score)

    if score < QUALITY_SCORE_PASS:
        return False, (f"画面特征与眼底彩照不符（相似度评分 {score:.0f}/100），"
                       "请上传清晰的彩色眼底照片"), metrics

    return True, "", metrics


def main():
    parser = argparse.ArgumentParser(description="FundusMentor 眼底图像合格性校验")
    parser.add_argument("--image", required=True, help="待校验图片的绝对路径")
    args = parser.parse_args()

    if not os.path.isfile(args.image):
        print(json.dumps({"error": f"图片不存在: {args.image}"}, ensure_ascii=False))
        return 2

    ok, reason, metrics = assess_fundus(read_image(args.image))
    if ok:
        print(json.dumps({"ok": True, "metrics": metrics}, ensure_ascii=False))
        return 0
    print(json.dumps({"ok": False, "reason": reason, "metrics": metrics}, ensure_ascii=False))
    return 1


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:
        print(f"[check_fundus] {traceback.format_exc()}", file=sys.stderr)
        print(json.dumps({"error": str(exc)}, ensure_ascii=False))
        sys.exit(2)
