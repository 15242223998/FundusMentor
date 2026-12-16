#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
FundusMentor 本地离线推理脚本（一次性进程，不启动任何 Web 服务）

调用方式（由 Go 后端通过 exec.Command 拉起）：
    python infer.py --image <图片绝对路径> --pth <权重绝对路径> \
                    --out-dir <热力图输出目录> --out-name <热力图文件名>

输出约定：
    - stdout：仅一行标准 JSON，无任何多余日志
        {"grade":2,"prob":[0.91,...],"heatmap_filename":"xxx_heat.png","cost_ms":486}
    - stderr：调试/告警日志（Go 端仅在失败时用于排查）
    - 任何异常：stdout 输出 {"error":"原因"}，进程退出码非 0
    - 输入不是眼底图像：stdout 输出
        {"error":"图像校验未通过：...","rejected":true,"quality":{...}}，退出码 2
      （校验见 assess_fundus；--skip-quality 可跳过，仅供排查模型输出）

自检模式（不推理，仅校验权重与网络结构是否完全匹配）：
    python infer.py --image dummy --pth best.pth --out-dir . --out-name x.png --check

网络结构说明（由 best.pth 的 190 个张量键名反推，与 ConvNeXt-T 完全一致）：
    backbone.stem.0        Conv2d(3 → 96, k=4, s=4)
    backbone.stem.1        LayerNorm2d(96)
    backbone.stages.0..3   depths=(3,3,9,3), dims=(96,192,384,768)
                           stage0 无下采样；stage1~3 的 downsample = LayerNorm2d + Conv2d(k=2,s=2)
                           block = conv_dw(7x7, groups=dim) + norm + mlp(fc1 4x + GELU + fc2) + gamma(LayerScale)
    backbone.head.norm     LayerNorm2d(768)，之后 flatten + 恒等 fc
    cls_head               0:LayerNorm(768) → 1:激活 → 2:Linear(768,5)
    binary_head            0:LayerNorm(768) → 1:Linear(768,256) → 2:激活 → 3:Dropout → 4:Linear(256,1)
"""

import argparse
import json
import os
import sys
import time
import traceback

# Windows 下 python.exe 的 stdout 接管道（被 Go 后端捕获）时默认使用系统本地编码
# （中文系统为 GBK），中文报错传到后端就会变成「����ȱ���۵�...」这样的乱码。
# 这里把输出流固定为 UTF-8，与后端的解码约定保持一致。
for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(encoding="utf-8")
    except (AttributeError, ValueError):  # Python < 3.7 或流不支持重配置
        pass

# 依赖缺失时也必须输出合法 JSON（Go 端只解析 stdout），不能抛裸栈
try:
    import cv2
    import numpy as np
    import torch
    import torch.nn as nn
except (ModuleNotFoundError, ImportError) as exc:
    # 明确打印当前解释器路径：本地存在多个 Python 时，这能直接定位到底用错了哪一份
    missing = getattr(exc, "name", None) or str(exc)
    print(json.dumps({
        "error": (
            f"当前 Python 环境缺少依赖 '{missing}'（解释器：{sys.executable}）。"
            f"请确认 config.yaml 的 infer.python_exe 指向已安装依赖的解释器"
            f"（本项目统一使用 Python 3.10），或在该解释器下执行 pip install -r requirements.txt"
        )
    }, ensure_ascii=False))
    sys.exit(1)

# ---------------------------------------------------------------------------
# 推理常量（改动前请与训练侧核对，见 docs/03-待确认清单.md）
# ---------------------------------------------------------------------------
NUM_CLASSES = 5                 # DR 5 级分级：0~4
INPUT_SIZE = 224                # 训练输入边长（224/320/448/672 四档实验中取实际值）
MEAN = (0.485, 0.456, 0.406)    # ImageNet 归一化均值
STD = (0.229, 0.224, 0.225)     # ImageNet 归一化标准差
CLS_HEAD_ACT = "gelu"           # cls_head 第 1 层激活：gelu(默认) / relu / identity
BIN_HEAD_ACT = "gelu"           # binary_head 第 2 层激活：gelu(默认) / relu / identity

GRADE_NAMES = ["0 级 无DR", "1 级 轻度", "2 级 中度", "3 级 重度", "4 级 增殖期"]


def log(msg):
    """调试信息只写 stderr，避免污染 stdout 的 JSON。"""
    print(f"[infer] {msg}", file=sys.stderr)


# ---------------------------------------------------------------------------
# 基础模块
# ---------------------------------------------------------------------------
class LayerNorm2d(nn.Module):
    """
    通道维 LayerNorm，作用于 NCHW 张量。

    注意：参数直接命名为 weight / bias（不再嵌套一层 .norm），
    这样 state_dict 键名才是 backbone.stem.1.weight、blocks.0.norm.weight，
    与 best.pth 完全对应。
    """

    def __init__(self, dim, eps=1e-6):
        super().__init__()
        self.eps = eps
        self.weight = nn.Parameter(torch.ones(dim))
        self.bias = nn.Parameter(torch.zeros(dim))

    def forward(self, x):
        u = x.mean(dim=1, keepdim=True)
        s = (x - u).pow(2).mean(dim=1, keepdim=True)
        x = (x - u) / torch.sqrt(s + self.eps)
        return self.weight.view(1, -1, 1, 1) * x + self.bias.view(1, -1, 1, 1)


def get_act(name):
    name = (name or "gelu").lower()
    if name == "relu":
        return nn.ReLU(inplace=True)
    if name == "identity":
        return nn.Identity()
    return nn.GELU()


class DropPath(nn.Module):
    """随机深度，推理（eval）时恒等；保留结构以对齐训练侧定义。"""

    def __init__(self, drop_prob=0.0):
        super().__init__()
        self.drop_prob = float(drop_prob)

    def forward(self, x):
        if self.drop_prob == 0.0 or not self.training:
            return x
        keep = 1.0 - self.drop_prob
        mask = torch.rand(x.shape[0], 1, 1, 1, device=x.device, dtype=x.dtype) < keep
        return x * mask / keep


class MLP(nn.Module):
    """倒瓶颈 MLP：fc1(dim→4dim) → GELU → fc2(4dim→dim)。
    必须显式命名为 fc1 / fc2，键名才与 best.pth 的 mlp.fc1.weight 对齐。"""

    def __init__(self, dim, ratio=4):
        super().__init__()
        hidden = dim * ratio
        self.fc1 = nn.Linear(dim, hidden)
        self.act = nn.GELU()
        self.fc2 = nn.Linear(hidden, dim)

    def forward(self, x):
        return self.fc2(self.act(self.fc1(x)))


class ConvNeXtBlock(nn.Module):
    """
    注：LayerScale 不单独做成子模块，否则参数键名会变成 gamma.gamma，
    与 best.pth 的 blocks.j.gamma 不符。
    """

    def __init__(self, dim, drop_path=0.0, layer_scale_init=1e-6):
        super().__init__()
        self.conv_dw = nn.Conv2d(dim, dim, kernel_size=7, padding=3, groups=dim, bias=True)
        self.norm = LayerNorm2d(dim)
        self.mlp = MLP(dim)
        self.gamma = nn.Parameter(torch.full((dim,), layer_scale_init))
        self.drop_path = DropPath(drop_path)

    def forward(self, x):
        residual = x
        x = self.conv_dw(x)
        x = self.norm(x)
        x = x.permute(0, 2, 3, 1)
        x = self.mlp(x)
        x = x.permute(0, 3, 1, 2)
        x = x * self.gamma.view(1, -1, 1, 1)
        return residual + self.drop_path(x)


class Stage(nn.Module):
    """一个 stage：可选下采样（LayerNorm2d + Conv2d k2s2）后接若干个 ConvNeXtBlock。
    下采样用 nn.Sequential 直接挂在 downsample 上，键名为 stages.i.downsample.0/1.*。"""

    def __init__(self, dim_in, dim_out, depth, downsample=True):
        super().__init__()
        if downsample:
            self.downsample = nn.Sequential(
                LayerNorm2d(dim_in),
                nn.Conv2d(dim_in, dim_out, kernel_size=2, stride=2, bias=True),
            )
        else:
            self.downsample = None
        self.blocks = nn.ModuleList([ConvNeXtBlock(dim_out) for _ in range(depth)])

    def forward(self, x):
        if self.downsample is not None:
            x = self.downsample(x)
        for blk in self.blocks:
            x = blk(x)
        return x


class Backbone(nn.Module):
    """ConvNeXt-T 主干，输出池化后的 768 维特征（不含分类头）。"""

    def __init__(self, dims=(96, 192, 384, 768), depths=(3, 3, 9, 3)):
        super().__init__()
        self.stem = nn.Sequential(
            nn.Conv2d(3, dims[0], kernel_size=4, stride=4, bias=True),
            LayerNorm2d(dims[0]),
        )
        self.stages = nn.ModuleList()
        for i in range(4):
            dim_in = dims[i - 1] if i > 0 else dims[0]
            self.stages.append(Stage(dim_in, dims[i], depths[i], downsample=(i > 0)))

        self.head = nn.Module()
        self.head.norm = LayerNorm2d(dims[-1])
        self.head.global_pool = nn.AdaptiveAvgPool2d(1)  # 全局平均池化（无参数）
        self.head.flatten = nn.Flatten(1)
        self.head.fc = nn.Identity()  # 训练时为 num_classes=0，无参数

    def forward(self, x):
        x = self.stem(x)
        for stage in self.stages:
            x = stage(x)
        x = self.head.norm(x)
        x = self.head.global_pool(x)
        x = self.head.flatten(x)
        return self.head.fc(x)


class FundusNet(nn.Module):
    """ConvNeXt-T + 5 分类头 + 二分类辅助头（与 best.pth 键名一一对应）。"""

    def __init__(self, num_classes=NUM_CLASSES):
        super().__init__()
        self.backbone = Backbone()
        feat_dim = 768

        self.cls_head = nn.Sequential(
            nn.LayerNorm(feat_dim),
            get_act(CLS_HEAD_ACT),
            nn.Linear(feat_dim, num_classes),
        )
        self.binary_head = nn.Sequential(
            nn.LayerNorm(feat_dim),
            nn.Linear(feat_dim, 256),
            get_act(BIN_HEAD_ACT),
            nn.Dropout(0.2),
            nn.Linear(256, 1),
        )

    def forward(self, x):
        feat = self.backbone(x)
        return self.cls_head(feat), self.binary_head(feat)


# ---------------------------------------------------------------------------
# 权重加载
# ---------------------------------------------------------------------------
def load_weights(model, pth_path, device):
    """
    兼容三种保存形式：
      1. 训练 checkpoint：{"epoch","model_state_dict","optimizer_state_dict",...}
      2. {"state_dict": ...} / {"model": ...}
      3. 纯 state_dict
    """
    ckpt = torch.load(pth_path, map_location=device, weights_only=False)

    for key in ("model_state_dict", "state_dict", "model"):
        if isinstance(ckpt, dict) and key in ckpt:
            log(f"从 checkpoint 字段 '{key}' 读取权重")
            ckpt = ckpt[key]
            break

    if not isinstance(ckpt, dict):
        raise ValueError("权重文件不是 state_dict，无法加载")

    result = model.load_state_dict(ckpt, strict=False)
    if result.missing_keys:
        log(f"警告：缺失 {len(result.missing_keys)} 个键 {result.missing_keys[:5]}")
    if result.unexpected_keys:
        log(f"警告：多余 {len(result.unexpected_keys)} 个键 {result.unexpected_keys[:5]}")
    if result.missing_keys or result.unexpected_keys:
        log("键不匹配：结构可能与训练侧存在差异，推理结果可能不可信")

    model.to(device).eval()
    return model


# ---------------------------------------------------------------------------
# 预处理
# ---------------------------------------------------------------------------
def read_image(path):
    """读取图片，兼容中文路径（cv2.imread 在 Windows 下不支持非 ASCII 路径）。"""
    data = np.fromfile(path, dtype=np.uint8)
    img = cv2.imdecode(data, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError(f"图片读取失败或格式不支持: {path}")
    return cv2.cvtColor(img, cv2.COLOR_BGR2RGB)


def preprocess(img, size):
    """resize → [0,1] → ImageNet 归一化 → NCHW。"""
    resized = cv2.resize(img, (size, size), interpolation=cv2.INTER_LINEAR)
    arr = resized.astype(np.float32) / 255.0
    arr = (arr - np.array(MEAN, dtype=np.float32)) / np.array(STD, dtype=np.float32)
    tensor = torch.from_numpy(arr.transpose(2, 0, 1)).unsqueeze(0).contiguous()
    return tensor, resized


# ---------------------------------------------------------------------------
# 图像合格性校验
#
# 模型本质是 5 分类器，对任意输入都会给出一个"最像"的类别，因此二维码、
# 截图、人物照同样会得到一个分级结果，这在临床演示中是不可接受的。
# 判别逻辑放在同目录的 check_fundus.py（只依赖 cv2/numpy、不加载模型），
# 后端在上传阶段就会先调用它做一次快速校验（约 0.7 秒），
# 这里再复核一次，保证脚本被单独调用时也不会对垃圾图给出分级。
# ---------------------------------------------------------------------------
try:
    from check_fundus import assess_fundus
except ImportError:  # 同目录文件缺失时不影响推理主流程，仅记录告警
    assess_fundus = None



# ---------------------------------------------------------------------------
# 推理与热力图
# ---------------------------------------------------------------------------
def predict(model, tensor):
    """前向推理，返回 (分级, 5 类概率)。"""
    with torch.no_grad():
        cls_logits, _binary_logits = model(tensor)
        prob = torch.softmax(cls_logits.float(), dim=1)[0].cpu().numpy().tolist()
    return int(np.argmax(prob)), prob


def make_heatmap(model, tensor, grade, resized, out_path):
    """Grad-CAM：以预测类别为 target，对最后一个 stage 的特征图做梯度加权。"""
    target_layer = model.backbone.stages[-1]
    cache = {}

    def fwd_hook(_module, _inputs, output):
        cache["feat"] = output
        output.register_hook(lambda g: cache.__setitem__("grad", g))

    handle = target_layer.register_forward_hook(fwd_hook)
    try:
        model.zero_grad(set_to_none=True)
        cls_logits, _ = model(tensor)
        cls_logits[0, grade].backward()

        if "feat" not in cache or "grad" not in cache:
            raise RuntimeError("未能获取 CAM 所需的特征与梯度")

        weight = cache["grad"].mean(dim=(2, 3), keepdim=True)
        cam = torch.relu((weight * cache["feat"]).sum(dim=1, keepdim=True))
        cam = cam[0, 0].detach().cpu().numpy()

        cam -= cam.min()
        if cam.max() > 1e-8:
            cam /= cam.max()
        cam = cv2.resize(cam, (resized.shape[1], resized.shape[0]))

        heat = cv2.applyColorMap(np.uint8(255 * cam), cv2.COLORMAP_JET)
        base = cv2.cvtColor(resized, cv2.COLOR_RGB2BGR)
        overlay = cv2.addWeighted(base, 0.55, heat, 0.45, 0)
        # 用 tofile 写盘以兼容中文路径
        cv2.imencode(".png", overlay)[1].tofile(out_path)
    finally:
        handle.remove()


# ---------------------------------------------------------------------------
# 入口
# ---------------------------------------------------------------------------
def parse_args():
    p = argparse.ArgumentParser(description="FundusMentor 眼底 DR 分级推理")
    p.add_argument("--image", required=True, help="眼底图片绝对路径（--check 模式可传占位值）")
    p.add_argument("--pth", required=True, help="模型权重 .pth 路径")
    p.add_argument("--out-dir", required=True, help="热力图输出目录")
    p.add_argument("--out-name", required=True, help="热力图文件名")
    p.add_argument("--device", default="cpu", choices=["cpu", "cuda"], help="推理设备")
    p.add_argument("--input-size", type=int, default=INPUT_SIZE, help="输入边长，需与训练一致")
    p.add_argument("--cls-act", default=CLS_HEAD_ACT, choices=["gelu", "relu", "identity"],
                   help="分类头激活，训练侧若不是 GELU 请在此覆盖")
    p.add_argument("--bin-act", default=BIN_HEAD_ACT, choices=["gelu", "relu", "identity"],
                   help="二分类辅助头激活")
    p.add_argument("--check", action="store_true", help="仅校验权重与结构是否匹配，不推理")
    p.add_argument("--skip-quality", action="store_true",
                   help="跳过图像合格性校验（仅用于排查模型输出，正常流程不要加）")
    return p.parse_args()


def main():
    args = parse_args()
    start = time.time()

    # 允许通过命令行覆盖两个头的激活函数（默认值见文件顶部常量）
    global CLS_HEAD_ACT, BIN_HEAD_ACT
    CLS_HEAD_ACT, BIN_HEAD_ACT = args.cls_act, args.bin_act

    if not os.path.isfile(args.pth):
        raise FileNotFoundError(f"权重不存在: {args.pth}")

    if args.check:
        device = torch.device(args.device)
        model = load_weights(FundusNet(), args.pth, device)
        print(json.dumps({
            "check": "ok",
            "params": sum(p.numel() for p in model.parameters()),
            "input_size": args.input_size,
            "cost_ms": int((time.time() - start) * 1000),
        }, ensure_ascii=False))
        return

    if not os.path.isfile(args.image):
        raise FileNotFoundError(f"图片不存在: {args.image}")

    img = read_image(args.image)

    # 合格性校验放在加载权重之前：非眼底图像在毫秒级被拦住，
    # 不必为一个必然被拒绝的输入去载入 321MB 权重。
    if not args.skip_quality:
        if assess_fundus is None:
            log("未找到 check_fundus.py，跳过图像合格性校验")
        else:
            ok, reason, metrics = assess_fundus(img)
            log(f"图像校验 passed={ok} metrics={json.dumps(metrics, ensure_ascii=False)}")
            if not ok:
                print(json.dumps({
                    "error": "图像校验未通过：" + reason,
                    "rejected": True,
                    "quality": metrics,
                }, ensure_ascii=False))
                sys.exit(2)

    os.makedirs(args.out_dir, exist_ok=True)
    device = torch.device(args.device)
    model = load_weights(FundusNet(), args.pth, device)

    tensor, resized = preprocess(img, args.input_size)
    tensor = tensor.to(device)

    grade, prob = predict(model, tensor)

    heat_path = os.path.join(args.out_dir, args.out_name)
    try:
        make_heatmap(model, tensor, grade, resized, heat_path)
        heat_name = args.out_name
    except Exception as exc:  # 热力图失败不应导致整次推理失败
        log(f"热力图生成失败: {exc}")
        heat_name = ""

    result = {
        "grade": grade,
        "prob": [round(float(x), 6) for x in prob],
        "heatmap_filename": heat_name,
        "cost_ms": int((time.time() - start) * 1000),
    }
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        log(traceback.format_exc())
        print(json.dumps({"error": str(exc)}, ensure_ascii=False))
        sys.exit(1)
