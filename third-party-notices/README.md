# 第三方资料声明

本仓库核心代码与教学文档不包含第三方 SDK、固件、模型或项目源码副本。

文档会引用宇树、ROS 2、Nav2、MoveIt、MuJoCo 等项目的官方资料，用于说明接口和学习方向。链接内容由各自权利人按其许可证或使用条款提供；引用链接不表示本项目获得商标授权、官方背书或特定设备兼容保证。

学习者自行下载外部依赖时，应核对来源、版本、许可证和再分发条件。若发现仓库中存在来源或许可不清楚的内容，请提交问题并在确认前停止再分发。

## G1 动作实验室的离线文件

[Lezer Python](https://github.com/lezer-parser/python) 和所用的 Lezer 运行库使用 MIT 许可，用于定位 Python 语句。

[构建工具](../simulation/README.md)在打包时下载以下资源，生成独立的 `G1-Lab.html` 或 `G1-Lab-Uncompressed.html`。页面「使用指南」内保留来源、修改说明和许可文本，分发时请保留这些内容。

- [MuJoCo Menagerie 的 Unitree G1](https://github.com/google-deepmind/mujoco_menagerie/tree/98a70c569c4c1b6da467a20012f766ee1f8dc521/unitree_g1) 使用 [BSD-3-Clause](https://github.com/google-deepmind/mujoco_menagerie/blob/98a70c569c4c1b6da467a20012f766ee1f8dc521/unitree_g1/LICENSE)。教学版固定骨盆，移除碰撞几何并添加示意面罩、虚拟测距传感器和圆柱目标。轻量版精简渲染网格，未压缩版保留原始 STL。
- [MuJoCo WebAssembly](https://github.com/google-deepmind/mujoco/tree/4.2.0/wasm) 使用 Apache-2.0。[MicroPython](https://github.com/micropython/micropython/blob/v1.29.0/LICENSE) 和 [Three.js](https://github.com/mrdoob/three.js/blob/r180/LICENSE) 使用 MIT 许可。具体依赖版本见 [package-lock.json](../simulation/package-lock.json)。
