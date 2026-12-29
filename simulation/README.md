# G1 动作实验室 · 构建与教学扩展

学生端任选一个 HTML 文件，直接在 Chrome 或 Edge 中打开，按[十个实验](../docs/g1-lab.md)学习。浏览器运行内置的 MicroPython 和单线程 MuJoCo。运行阶段没有外部资源请求，不启动本地服务器，不接入真实设备。

| 版本 | 单文件 | 模型渲染 | 适用场景 |
| --- | --- | --- | --- |
| 轻量版 | `G1-Lab.html`，约 3.75 MiB | 简化为 55,023 个三角面 | 首次上课、低配置电脑 |
| 未压缩版 | `G1-Lab-Uncompressed.html`，约 35 MiB | 35 个原始 STL，共 393,270 个三角面 | 放大观察手部、关节和外壳细节 |

两版的课程、关节动力学、相机分辨率和巡检逻辑相同。未压缩版原样嵌入 STL 和 WASM 的二进制内容，使用 Base64 文本编码，不使用 gzip、脚本压缩、网格减面或坐标量化。可在 HTML 中搜索 `lab-worker` 查看仿真线程代码。

## 给授课人

打开 [G1 Lab 工作流](https://github.com/mikiopen/unitree-g1-devkit/actions/workflows/g1-lab.yml)，选择最近一次成功的构建。在 Artifacts 下载 `G1-Lab` 或 `G1-Lab-Uncompressed`，解压后分发其中的 HTML。工作流分别构建和测试两版，不自动发布版本或部署网站。

在本机打包需联网获取公开模型和构建依赖。准备 Node.js 22 或 24、npm、Python 3.10+，在仓库根目录执行以下命令。Windows 也可用 `py -3` 代替 `python`。

```sh
cd simulation
npm ci
python prepare.py
npm run build
npm test
```

- `prepare.py` 仅用 Python 标准库。固定模型提交、保留惯量和关节参数、移除浮动基座和碰撞几何。添加胸前单束测距传感器和无碰撞的圆柱目标。下载内容缓存于 `.cache/`。
- `npm run build` 构建轻量版。再执行 `npm run build:uncompressed` 可在 `dist/` 下单独生成未压缩版，两者互不覆盖。源文件 `index.html` 是打包模板，直接打开无法运行。
- `npm test` 使用本机 Chrome 打开实际构建文件，通过 Playwright 的离线模式检查十课跟练与挑战、单步执行、运行对比、中文诊断、补全、进度迁移和无 WebGL 场景。使用 Edge 时在 PowerShell 中先设 `$env:BROWSER_CHANNEL = "msedge"`。
- 只改页面或课程后重新运行 `npm run build` 和 `npm test` 即可。构建目录和第三方缓存不提交。分发时保留页面「使用指南」内的来源和许可，详见[第三方说明](../third-party-notices/README.md)。

要单独测试未压缩版，可在 PowerShell 中运行以下命令。测试会禁用浏览器的 gzip 解压接口，检查页面是否能独立运行。

```powershell
npm run build:uncompressed
$env:LAB_UNCOMPRESSED = "1"
try { npm test } finally { Remove-Item Env:LAB_UNCOMPRESSED }
```

## 在浏览器中访问

拿到 HTML 后可以直接双击，只有需要用网址预览时才启动本地服务。在 `simulation/` 下构建两个版本后执行 `npm run serve`，打开 [本机实验室](http://127.0.0.1:8765/g1/)，按 Ctrl+C 退出。服务仅监听本机，只提供下表中的两个文件。

| 版本 | 在线运行 | 下载单文件 |
| --- | --- | --- |
| 未压缩版 | `/g1/` | `/g1/download/` |
| 轻量版 | `/g1/lite/` | `/g1/lite/download/` |

### 本地进度

直接打开 HTML 时，请用同一个浏览器配置和原文件路径继续学习。用 `npm run serve` 时，本机同一端口的两个版本共用进度。存储受限时页面会提示「本机未保存」，仍可下载脚本。学习数据只写入浏览器，不写入仓库或提交到服务器。

构建产物不会打包学生的记录。自动预览只运行内置示例。恢复草稿时，仿真线程只初始化模型，等待学生手动运行。重新开始可在「帮助」里清除记录。

跟练与挑战以不同的键保存。同一课的对比只在内存保留两次运行的姿态、角度和输出，按需绘制骨架或相机画面。切换课程或模式后释放记录。

两版均可在「帮助」中导入或导出同一份 JSON 进度文件。导出读取当前十课的草稿、场景、进度和学习位置，即使浏览器禁用了持久存储，也可以导出当前会话的编辑。文件不会包含仿真帧、日志或浏览器中其他应用的存储项。

导入先检查 4 MiB 大小限制、格式标识 `g1-lab-study`、版本、十个课程 ID、场景和字段类型。通过校验并确认替换后才写入本机。写入失败时尝试回滚，保留内存中的原稿。导入的脚本需要手动运行。

### 单步执行与自动验收

普通运行用 Lezer 在工作线程内定位 Python 语句，保留原始行号。每一步记录起止帧和当时可见的输出、事件数量，最多 4096 步。脚本使用保留前缀 `_lab_` 或语法树无法解析时，交由原解释器直接运行，不做单步标记。

新草稿的单步调试使用 MicroPython 的顶层 `await`。等待下一步时暂停计算计时，工作线程保留当前解释器和物理模型，只回传更新的采样点。同步函数在一次调用内执行，内部语句可以回看。切课、复位和改代码会终止暂停中的线程。

每道挑战的 `verify` 接收仿真记录和场景名，失败时返回一条修改建议。多场景验收依次启动独立的仿真，失败时保留对应场景。新增题目时同时测试起始代码未通过和不同解法通过的情况。

### 静态部署

网站部署可使用 [Nginx 配置示例](deploy/g1-lab.conf)。将两个 HTML 放入独立静态目录，按实际路径修改 `root`，在对应 HTTPS 站点的 `server` 块中引入该配置。先检查路径是否冲突，备份配置，确认 `nginx -t` 通过后再平滑重载。无需公开源码目录或在服务器上运行 Python、Node.js 或 MuJoCo。

示例使用 `gzip_static` 发送同名 `.html.gz` 副本，可在构建后用 `gzip -kn -9 G1-Lab*.html` 生成。服务器未启用该模块时可移除 `gzip_static on` 这一行。传输解码后应与原 HTML 字节一致。更新页面时一并更新或移除旧的 `.gz` 副本。

仓库的 Nginx 示例保留隔离沙箱，允许执行课程代码和下载实验结果，但不提供浏览器持久存储。需要自动续学时可下载 HTML 或使用本机预览。发布后检查两版第 10 课能依次得到 A 正常、B 告警、C 正常，返回起点后可导出 CSV。

## 给开发者

| 入口 | 适合尝试的修改 |
| --- | --- |
| [lessons.js](lessons.js) | 编写一课，指定默认观测关节、代码、实验问题和提示 |
| [exercises.js](exercises.js) | 给课程指定观察目标、练习场景和修改点，用关节轨迹、测距采样或事件记录验证结果 |
| [practice.js](practice.js) | 分步显示引导，选中代码，恢复完成标记和用于前后对照的读数 |
| [challenges.js](challenges.js) | 设计独立题目、起始脚本、提示和验收场景，按实际动作和传感器数据判断 |
| [trace.js](trace.js)、[steps.js](steps.js) | 定位语句并记录分支、循环与动作帧，逐步执行或回看 |
| [compare.js](compare.js) | 用同一条时间轴并排显示两次运行，重用骨架、相机和曲线绘制逻辑 |
| [study.js](study.js) | 按稳定的课程 ID 分开读写浏览器本地记录。新课使用独立 ID，调整顺序时保留原 ID |
| [backup.js](backup.js) | 校验进度文件，按 ID 恢复十课的跟练与挑战，导入前显示覆盖范围 |
| [python-help.js](python-help.js) | 定义命令、方法和示例，区分字符串、注释和括号内的参数 |
| [completion.js](completion.js) | 根据光标位置生成候选项，用当前模型的关节名称与角度范围提示参数 |
| [diagnostics.js](diagnostics.js) | 结合报错和学生代码给出中文修改建议，保留原始调用记录 |
| [controls.js](controls.js) | 处理选课、脚本覆盖确认和参数切换。每课的 `tune` 指定参数名、匹配表达式、候选值和单位 |
| [api.py](api.py) | 在 MicroPython 中用现有接口组合新的动作和反馈条件 |
| [physics.js](physics.js) | 对比线性和三次插值，观察目标与仿真角度的误差 |
| [scenes.js](scenes.js)、[range-view.js](range-view.js) | 设定目标轨迹，由 MuJoCo 求射线交点，在俯视图上对照读数和方位 |
| [vision.js](vision.js) | 用躯干位姿和走廊位置生成针孔相机图像。可分别修改场景渲染、通道差分和四邻域连通区域算法 |
| [inspection.js](inspection.js) | 修改状态转换表、点位移动、受阻条件和事件记录。实测颜色来自像素识别，路障则由已知地图给出 |
| [vision-view.js](vision-view.js) | 按时间轴重建当前画面，查看像素和识别框，导出原图与任务 CSV |
| [worker.js](worker.js)、[runner.js](runner.js) | 每次运行创建独立线程和解释器，计算完成后返回带时间的样本。超时或复位会终止线程 |
| [view.js](view.js)、[chart.js](chart.js) | 将关节锚点投影到屏幕，点选实体或骨架。回放时复用曲线，移动指针查看每一帧的角度误差 |
| [editor.js](editor.js) | 把 Python 报错映射到学生脚本的行号，保留完整调用记录 |
| [app.js](app.js) | 选择课程、控制回放、导出关节数据 |

例如，试着用下面的小函数让两臂同时抬起，比较两侧反馈的符号。留意左右肩向外抬时的角度方向。

```python
def open_arms(degrees):
    move(1, left_shoulder_roll=degrees, right_shoulder_roll=-degrees)
    hold(0.4)
    print(angle("left_shoulder_roll"), angle("right_shoulder_roll"))

open_arms(45)
home()
```

## 视觉课的资源开销与边界

虚拟相机在 CPU 上生成 160 × 96 像素的 RGB 图像。每个时间点只保存相机位姿，分析照片时按需生成像素，工作线程缓存最近一张图。回放时通常每四个仿真采样点更新一次画面，遇到事件立即刷新，暂停或拖动可查看选定帧。无需神经网络模型、摄像头权限或 WebGL。

图像用躯干朝向、房间几何和点位状态投影生成。识别函数只接收像素与阈值。为了让学生独立验证识别算法，灯的状态、拍照时刻、识别结果和任务状态分别处理。改变其中一个变量，比较事件 CSV 中 `captured_s` 与 `time_s`。

关节模型固定骨盆。第 10 课用单独的一维位置描述底座在预设走廊中的移动。它不会产生腿部步态、接触或由底座加速引起的 IMU 读数。授课时请区分模拟巡检流程与实际导航能力。脚本使用实验室独有的教学接口，无法直接驱动真机。
