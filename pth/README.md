# pth/ 模型目录

所有病种模型的权重都放在这里。模块目录用「字母-模块拼音」，细分项目录用「模块字母+序号-细分项拼音」，权重文件名与所在细分项目录同名；拼音均为去声调、逐字首字母大写、不加分隔符。

## 目录规则

```
pth/
└── <字母>-<模块拼音>/
    └── <字母+序号>-<细分项拼音>/
        └── <字母+序号>-<细分项拼音>.pth
```

- 模块前缀字母按模块序号排：01→A、02→B、03→C …… 17→Q；
- 细分项前缀字母取所属模块的字母，序号按细分项顺序从 1 开始：A1-、A2-、K3-、Q1- 等；
- 模块没有细分项（独立分类）时，目录里仍是同名的一层检查目录（如 `C-ShiShenJingWeiSuo/C1-ShiShenJingWeiSuo/`）。

示例：

```
pth/
├── manifest.yaml                                                    # 全量清单（模块/细分项 ↔ 目录/权重，含状态）
├── A-TangNiaoBingShiWangMoBingBian/                                 # 01 糖尿病视网膜病变
│   ├── A1-TangNiaoBingShiWangMoBingBian/                            # 01-1 糖尿病视网膜病变（当前已放入五分级模型）
│   │   └── A1-TangNiaoBingShiWangMoBingBian.pth
│   └── A2-TangNiaoBingHuangBanBingBian/                             # 01-2 糖尿病黄斑病变
│       └── A2-TangNiaoBingHuangBanBingBian.pth
├── B-QingGuangYanXiangGuanShiShenJingBingBian/                      # 02 青光眼相关视神经病变
│   ├── B1-YuanFaXingKaiJiaoXingQingGuangYan/                        # 02-1 原发性开角型青光眼
│   │   └── B1-YuanFaXingKaiJiaoXingQingGuangYan.pth
│   └── B2-QingGuangYanYiSi/                                         # 02-2 青光眼疑似
│       └── B2-QingGuangYanYiSi.pth
└── ...
```

说明：

- 模块拼音与细分项拼音相同时（如 01 模块与其 A1，或 14 模块与其 N4），会出现去掉前缀后同名的两层目录，属正常；
- 一个细分项需要多个权重（如分级头 + 病灶分割/热力图头）时，都放进该细分项目录，主模型文件名与细分项目录同名，其余文件在 `manifest.yaml` 中登记即可；
- `manifest.yaml` 的 `status`：`ready` 表示权重已就位，`pending` 表示目录已建好、权重待放入。

## 与推理的关系

- 本地推理：`backend-go/config/config.yaml` 的 `infer.pth_path` 指向 `pth/` 下当前使用的权重，相对路径以项目根（`FundusMentor-v2/`）为基准；
- 桌面版构建：`scripts/build-desktop.bat` 会把整个 `pth/` 同步到 `backend-go/dist/pth/`，打包后位于 `resources/backend-go/pth/`；
- 远端推理服务：沿用同一套目录树与 `manifest.yaml`，接入时只改服务地址（`infer.mode=remote`、`infer.remote_url`），前端与目录结构都不变。

## 放新模型

1. 按上面的规则把权重改名（带前缀，与细分项目录同名）放进对应目录（目录不存在就照 `manifest.yaml` 的 `dir` 建）；
2. 把 `manifest.yaml` 里对应项的 `status` 改成 `ready`；
3. 若该模型要供本地推理直接使用，同步修改 `infer.pth_path`（接入多模型调度后这一步由 `manifest.yaml` 自动决定）。
