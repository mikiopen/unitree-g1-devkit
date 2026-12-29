# 宇树 G1 机器人二次开发学习框架

这是一个面向机器人学习者和开发者的开源框架：在厂商提供的硬件、固件与接口基础上，按 **设备接入 → 感知 → 决策 → 执行 → 反馈 → 部署维护** 完成一套可验证的二次开发流程。

项目提供方法、接口约定、最小示例和验收思路，不替学习者决定具体实现。你可以替换传感器、算法、通信协议和执行器，并用相同的结构记录设计与验证结果。宇树 G1 是主要适配对象，但方法本身可迁移到其他机器人。

## 没有机器人也能开始

先试试 [G1 动作实验室](docs/g1-lab.md)。打开 [G1 Lab 构建记录](https://github.com/mikiopen/unitree-g1-devkit/actions/workflows/g1-lab.yml)，选择最近一次成功运行，在 Artifacts 下载 `G1-Lab`。解压后用 Chrome 或 Edge 打开 `G1-Lab.html`，十节课均可离线运行。低配置电脑可切换到骨架视图。

第一次打开时，试试 **跟练**。先运行示例，点跟练条里的行号选中要改的数值，改好后再运行。每次只看一步，也可以随时关闭跟练，自由写代码。

播放时，蓝色高亮会跟着动作走。改代码后点 **单步**，逐条看关节和变量怎么变。再点 **对比**，把两次运行放在同一条时间轴上看。

自己写代码时，输入 `mo` 就能补全 `move`。写到 `move(1, ` 时，可以直接选关节、看角度范围。报错后点行号，按中文提示修改。

每课还有一道 **独立挑战**。点「验收」检查实际动作、读数和巡检结果。跟练与挑战分开保存草稿和进度。换电脑时，在「帮助」里导出进度，再到新电脑导入同一份 JSON 文件。

![第一课跟练，示例抬臂后高亮第 2 行的角度值，提示改成 -90](docs/assets/g1-lab.png)

1. 把右肩目标角度从 `-60` 改为 `-90`，比较两次实测角度。点模型的右肩暂停，移动鼠标查看曲线上各时刻的误差。
2. 用循环编排挥手，再根据角度误差决定是否转腰。
3. 试试测距迎宾和转腰搜索。调整连续命中次数或扫描步长，验证什么时候会误触发、什么时候会漏检。
4. 进入第 07 至 10 课，用虚拟相机拍照，识别红绿指示灯，设计检查和重试状态，最后自动巡检 A、B、C 三个点位。
5. 在事件记录中回看告警时的画面，导出巡检 CSV。另可导出关节 CSV，接着做[第 05 章的数据校验](docs/tutorials/05-action-data.md)。

需要观察原始模型细节时，下载同一页的 `G1-Lab-Uncompressed`。也可按[构建说明](simulation/README.md)生成两个单文件。巡检沿已知的直线走廊模拟位置变化，MuJoCo 负责固定骨盆的关节动力学。没有双足行走、动态平衡或真机控制功能。

## 学习框架

| 环节 | 学习入口 | 交付物 |
| --- | --- | --- |
| 设备接入 | [01 设备接入](docs/framework/01-access.md) | 设备清单、环境报告、通信契约 |
| 感知 | [02 感知](docs/framework/02-perception.md) | 带时间、来源与置信信息的观测 |
| 决策 | [03 决策](docs/framework/03-decision.md) | 可拒绝、可取消、可追踪的任务计划 |
| 执行 | [04 执行](docs/framework/04-execution.md) | 受约束的执行接口与结果语义 |
| 反馈 | [05 反馈](docs/framework/05-feedback.md) | 可解释的状态、故障与操作反馈 |
| 部署维护 | [06 部署维护](docs/framework/06-operations.md) | 可复现、可诊断、可回退的交付 |

先读[完整框架](docs/learning-framework.md)，再按[学习路线](docs/learning-path.md)完成 14 篇[实践教程](docs/tutorials/README.md)。所有教程统一使用“目标、前置条件、输入输出、最小实践、扩展方向、验证方法”的模板。

## 在终端开始

需要 Python 3.10 或更高版本。以下命令只运行本机检查与回环模拟，不会连接或控制机器人：

```bash
python tools/check_environment.py --profile pc
python g1.py demo
python g1.py contract-demo
python g1.py run-task examples/task-plan.json
python tools/verify_learning.py
```

真实设备接入前，请先完成[安全说明](docs/safety.md)、[配置说明](docs/configuration.md)和[上线前检查](docs/preflight.md)。仓库中的参考适配器只用于说明接口契约，不会自动初始化厂商 SDK 或发送运动命令。

## 仓库内容

- `docs/`：学习框架、教程、专题与项目模板。
- `g1devkit/`：设备适配契约、配置、校验、模拟状态、协议和命令行工具。
- `examples/`：可以在电脑上独立运行的最小实验。
- `simulation/` 提供离线仿真课的源码、打包工具和浏览器测试。
- `adapters/reference/`：设备适配器的静态契约示例。
- `configs/`：不含设备身份和凭证的示例配置。
- `tests/`、`tools/`：自动测试、文档检查和公开发布检查。

进一步阅读：[系统架构](docs/architecture.md) · [仓库地图](docs/repository-map.md) · [扩展专题](docs/topics/README.md) · [贡献指南](CONTRIBUTING.md)。

项目采用 [Apache License 2.0](LICENSE) 开源。宇树及其他项目名称和商标归各自权利人所有。

> 本项目由社区独立开发。源码仓库不附带厂商 SDK、固件、模型、动作资产或设备凭证。离线实验室在构建时嵌入开源 G1 模型，详见[第三方说明](third-party-notices/README.md)。真实机器人操作具有风险，必须由具备现场安全条件的人员完成。
