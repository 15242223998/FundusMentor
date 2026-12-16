#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
纯标准库校验器：不需要 torch，直接读 .pth 的 pickle 元数据，
把权重里每个张量的 **键名 + 形状** 与 infer.py 中的网络定义逐一比对。

用途：在没有 PyTorch 的机器上（或装 torch 之前）先确认
     “infer.py 的模型结构是否与 best.pth 完全对应”，避免上线后 load_state_dict 悄悄 mismatch。

用法：
    python scripts/verify_structure.py infer-local-script/best.pth
"""

import collections
import io
import pickle
import sys
import zipfile


# ---------------------------------------------------------------------------
# 1. 期望结构（与 infer-local-script/infer.py 中 FundusNet 的定义一一对应）
# ---------------------------------------------------------------------------
def expected_state_dict(dims=(96, 192, 384, 768), depths=(3, 3, 9, 3), num_classes=5):
    exp = collections.OrderedDict()

    def put(name, shape):
        exp[name] = tuple(shape)

    # stem: Conv2d(3→96, k4, s4) + LayerNorm2d(96)
    put("backbone.stem.0.weight", (dims[0], 3, 4, 4))
    put("backbone.stem.0.bias", (dims[0],))
    put("backbone.stem.1.weight", (dims[0],))
    put("backbone.stem.1.bias", (dims[0],))

    # stages
    for i, depth in enumerate(depths):
        d_out = dims[i]
        if i > 0:  # stage0 的下采样在 stem 里做，没有 downsample 子模块
            d_in = dims[i - 1]
            put(f"backbone.stages.{i}.downsample.0.weight", (d_in,))
            put(f"backbone.stages.{i}.downsample.0.bias", (d_in,))
            put(f"backbone.stages.{i}.downsample.1.weight", (d_out, d_in, 2, 2))
            put(f"backbone.stages.{i}.downsample.1.bias", (d_out,))

        for j in range(depth):
            p = f"backbone.stages.{i}.blocks.{j}"
            put(f"{p}.gamma", (d_out,))                       # LayerScale
            put(f"{p}.conv_dw.weight", (d_out, 1, 7, 7))      # depthwise 7x7
            put(f"{p}.conv_dw.bias", (d_out,))
            put(f"{p}.norm.weight", (d_out,))                 # LayerNorm2d
            put(f"{p}.norm.bias", (d_out,))
            put(f"{p}.mlp.fc1.weight", (4 * d_out, d_out))
            put(f"{p}.mlp.fc1.bias", (4 * d_out,))
            put(f"{p}.mlp.fc2.weight", (d_out, 4 * d_out))
            put(f"{p}.mlp.fc2.bias", (d_out,))

    # head：只有 norm 有参数（训练时 num_classes=0，fc 为恒等）
    put("backbone.head.norm.weight", (dims[-1],))
    put("backbone.head.norm.bias", (dims[-1],))

    # 5 分类头：LayerNorm(768) → 激活 → Linear(768→5)
    put("cls_head.0.weight", (dims[-1],))
    put("cls_head.0.bias", (dims[-1],))
    put("cls_head.2.weight", (num_classes, dims[-1]))
    put("cls_head.2.bias", (num_classes,))

    # 二分类辅助头：LayerNorm(768) → Linear(768→256) → 激活 → Dropout → Linear(256→1)
    put("binary_head.0.weight", (dims[-1],))
    put("binary_head.0.bias", (dims[-1],))
    put("binary_head.1.weight", (256, dims[-1]))
    put("binary_head.1.bias", (256,))
    put("binary_head.4.weight", (1, 256))
    put("binary_head.4.bias", (1,))

    return exp


# ---------------------------------------------------------------------------
# 2. 读取 .pth（zip + pickle），不需要 torch
# ---------------------------------------------------------------------------
class _Stub:
    """占位对象，用于承载 pickle 中的 storage / 非张量对象。"""


def _rebuild_tensor_v2(storage, storage_offset, size, stride, requires_grad, hooks, *args, **kwargs):
    return ("TENSOR", tuple(int(s) for s in size))


class _Unpickler(pickle.Unpickler):
    def find_class(self, module, name):
        if name in ("_rebuild_tensor_v2", "_rebuild_tensor"):
            return _rebuild_tensor_v2
        if name == "OrderedDict":
            return collections.OrderedDict
        if name == "dict":
            return dict
        if name in ("_rebuild_parameter", "_rebuild_parameter_with_state"):
            return lambda *a, **k: _Stub()
        return type(name, (_Stub,), {})

    def persistent_load(self, pid):
        return _Stub()


def load_checkpoint(path):
    with zipfile.ZipFile(path) as z:
        pkl = next(n for n in z.namelist() if n.endswith("data.pkl"))
        obj = _Unpickler(io.BytesIO(z.read(pkl))).load()
    return obj


def extract_state_dict(ckpt):
    for key in ("model_state_dict", "state_dict", "model"):
        if isinstance(ckpt, dict) and key in ckpt:
            return ckpt[key], key
    return ckpt, None


# ---------------------------------------------------------------------------
# 3. 比对
# ---------------------------------------------------------------------------
def main():
    if len(sys.argv) < 2:
        print("用法: python scripts/verify_structure.py <best.pth>")
        return 2

    path = sys.argv[1]
    ckpt = load_checkpoint(path)
    if isinstance(ckpt, dict):
        print(f"checkpoint 顶层字段: {list(ckpt.keys())}")
        if "best_val_acc" in ckpt:
            print(f"  best_val_acc = {ckpt['best_val_acc']}")
        if "epoch" in ckpt:
            print(f"  epoch        = {ckpt['epoch']}")

    state, field = extract_state_dict(ckpt)
    print(f"权重字段: {field or '(裸 state_dict)'}，张量数: {len(state)}")

    actual = {}
    for k, v in state.items():
        actual[k] = v[1] if isinstance(v, tuple) and v[0] == "TENSOR" else None

    exp = expected_state_dict()
    print(f"infer.py 期望张量数: {len(exp)}")

    missing = [k for k in exp if k not in actual]
    unexpected = [k for k in actual if k not in exp]
    shape_bad = [(k, exp[k], actual[k]) for k in exp if k in actual and tuple(actual[k]) != exp[k]]

    ok = not missing and not unexpected and not shape_bad

    print("-" * 60)
    print(f"缺失键: {len(missing)}")
    for k in missing[:10]:
        print("   -", k, exp[k])
    print(f"多余键: {len(unexpected)}")
    for k in unexpected[:10]:
        print("   +", k, actual[k])
    print(f"形状不符: {len(shape_bad)}")
    for k, e, a in shape_bad[:10]:
        print(f"   ! {k}: 期望 {e} 实际 {a}")

    if ok:
        params = sum(_numel(s) for s in exp.values())
        print("-" * 60)
        print(f"结论: 结构与权重完全匹配 ✅  参数量 {params/1e6:.2f} M")
        return 0

    print("-" * 60)
    print("结论: 结构不一致 ❌ 请按上面的键名修正 infer.py")
    return 1


def _numel(shape):
    n = 1
    for s in shape:
        n *= s
    return n


if __name__ == "__main__":
    sys.exit(main())
