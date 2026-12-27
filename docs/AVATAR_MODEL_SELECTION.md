# SignMIDI 虚拟人（肢体+手部 & 面部表情）开源模型选型与连接架构

> 本文档面向 `sign-midi` 的下一步升级。针对 `web/` 早期使用无五官假人 `xbot.glb` 及简单双骨骼 IK 导致的「缺真实面部表情、部分手腕/躯干过渡生硬」问题，系统梳理**肢体技术**、**面部技术**、**开源许可红线**以及**两者无缝连接的标准工程方案**。
>
> 实测核验与落地状态见文末「七、本仓库实测与落地」。

---

## 一、现状诊断：为什么 `xbot.glb` 需要升级？

早期 `web/`（Three.js + `@three-ws/sign-language` + `StudioGalt` CC0 动捕片段）跑通了零构建的 `.smid` 播放闭环，但受限于角色资产本身有两个天花板：

1. **无面部网格与变形通道**：Mixamo 的 `xbot.glb` 是无五官机器人模型，没有任何面部 Morph Targets（Blendshapes），无法在真实五官上呈现 ASL 语法必需的挑眉（`CC20`）、皱眉（`CC21`）与口型修饰（`CC23`）。
2. **肢体细节与扭转约束不足**：未命中动捕词条而回退至基础双骨骼 IK 时，缺乏**锁骨/胸椎联动**、**前臂旋前/旋后扭转分摊（Forearm Twist）**以及**生物力学姿态先验**，手腕大角度翻转时易出现「拧麻花」折瘪或躯干僵直。
3. **许可隐患**：`xbot.glb` 属 Adobe Mixamo 角色资产，其分发受 Adobe 条款约束，并不因出现在 Apache-2.0 代码仓库中而自动获得可再分发许可（参见 [posecode THIRD_PARTY_NOTICES](https://github.com/posecode-dev/posecode/blob/HEAD/docs/legal/THIRD_PARTY_NOTICES.md) 对同类资产的说明）。升级到 CC0 / Apache-2.0 一体化角色同时消除了这个隐患。

---

## 二、肢体 + 精细手部虚拟人技术选型清单（含开源协议核查）

让肢体与手指动作自然完善的技术分为「**真宽松开源**（MIT / Apache-2.0 / CC0，可直接打包进公开 GitHub 与网页）」和「**学术非商用授权**（代码公开，但模型权重不可公开二次分发）」两类。

### A. 100% 宽松开源（可直接用于公开仓库与前端实时渲染）

| 名称 | GitHub / 包名 | 开源协议 | 核心能力与解决的痛点 | 适用端 |
| :--- | :--- | :--- | :--- | :--- |
| **Momentum Human Rig (MHR)** + **SAM 3D Body** | `facebookresearch/MHR` (`pip install mhr`) | **Apache-2.0**（真全开源，含模型资产） | Meta 开源的解剖学参数化全身数字人：包含 204 个全身+手指姿态参数、**神经网络非线性姿态修正变形**（屈肘抬肩时肌肉皮肤自然贴合不塌陷）及 7 级 LOD（最低 595 顶点至 7.3 万顶点） | Python 离线重建 / 导出网格 |
| **`@pixiv/three-vrm` (VRM 1.0)** | `pixiv/three-vrm` | **MIT**（模型可用 CC0 或 VRM Public License 1.0） | 浏览器端最成熟的全身+30 根手指骨标准运行时：**原生内置 `VRMC_node_constraint`（前臂手腕扭转自动分摊，专治翻手腕拧麻花）**、视线控制（LookAt）与躯干/发丝惯性物理（SpringBone） | **Web 浏览器实时渲染** |
| **MakeHuman + MPFB2** | `makehumancommunity/mpfb2` (Blender 插件) / `naver/anny` | **CC0-1.0**（导出的角色资产完全无版权限制；Anny 代码 Apache-2.0） | 一键生成带**完整 Mixamo 手指骨骼 + ARKit 52 面部表情通道**的写实/半写实人类 `.glb` 模型，可直接平替 `xbot.glb` | **角色资产生成（平替 xbot）** |
| **StudioGalt ASL Mocap + `@three-ws/sign-language`** | `StudioGalt/Sign-Language-Mocap-Archive` / `nirholas/sign-language` | **CC0-1.0** / **Apache-2.0** | 真人光学动捕 ASL 词条库 + Mixamo 骨骼指拼与解剖学锚点编译器（仓库已集成，可直接复用到带脸新角色上） | **Web 浏览器实时动作源** |

### B. 学术顶会常用模型（非商用研究许可 —— 仅限本地科研评测，勿进公开 Web 包）

> 计算机视觉手语论文（如 `SignAvatars`、`DexAvatar`、`SOKE`）里最常出现的名字。代码公开，但底层网格受限，**切勿把它们的 `.pkl` 模型文件提交到公开 GitHub**：

| 名称 | GitHub / 来源 | 许可协议 | 核心原理 |
| :--- | :--- | :--- | :--- |
| **SMPL-X + MANO + VPoser** | `vchoutas/smplx` (MPI) | **Non-Commercial Research Only**（需官网注册下载 `.pkl`，禁止分发） | 全身（SMPL）+ 双手（MANO）+ 人脸（FLAME）三合一参数化网格（10,475 顶点，54 关节）；搭配 `VPoser` 身体姿态先验与防穿模损失函数补全残缺动作 |
| **HaMeR / WiLoR** | `geopavlakos/hamer` / `rolpotamias/WiLoR` (CVPR 2025) | 代码开源；权重 **CC BY-NC-ND** + 依赖 **MANO** 协议 | 单目视频 3D 双手重建 SOTA，在快速挥手模糊和双手互遮挡下精准恢复 21 个手部 3D 关节 |
| **SMPLer-X / OSX** | `MotrixLab/SMPLer-X` / `IDEA-Research/OSX` | **Non-Commercial** | 单阶段全身+手+脸参数回归大模型，常用于给无标注 2D 手语视频离线打 3D 伪标签 |
| **Ham2Pose** | `sign-language-processing` 生态 (CVPR 2023) | 学术研究开源 | 用 Transformer 将离散手语音标（HamNoSys）平滑补全为连续姿态关键点序列 |
| *(避坑)* **CWASA / JASigning** | 东安格利亚大学 (UEA) | **CC BY-ND**（禁止修改分发） | 传统 SiGML 网页手语播放器，因协议禁止发布修改版且架构老旧，**不建议采用** |

---

## 三、面部表情（非手控特征 NMF）虚拟人技术选型清单

手语中的面部动作不是随机情绪，而是精确的语法标记（挑眉、皱眉、瞪眼、鼓腮、口型）。开源界有两套高度成熟的标准：

| 名称 | GitHub / 包名 | 开源协议 | 核心能力与适配场景 |
| :--- | :--- | :--- | :--- |
| **ARKit 52 Blendshapes 标准 + MediaPipe Face Landmarker** | `@mediapipe/tasks-vision` (Web) / `mediapipe` (Python) | **Apache-2.0**（完全开源可商用） | **提取与驱动同源神器**：不仅检测 478 个 3D 面部点，开启 `outputFaceBlendshapes: true` 后**直接输出 52 个标准面部肌肉系数（`0.0~1.0`）**（含左右挑眉、压眉、眯眼、张嘴、嘟嘴、鼓腮），与主流 `.glb` / `.vrm` 角色的面部通道名称 1:1 对齐 |
| **TalkingHead (3D)** + **MotionEngine** | `met4citizen/TalkingHead` (`@met4citizen/talkinghead`) / `lhupyn/motion-engine` | **MIT** *(自带示例模型为 CC BY-NC，换用自制 CC0 模型即可全 MIT)* | 基于 Three.js 的轻量全身+面部驱动引擎：支持 **Mixamo 骨骼 + ARKit 52 面部变形 + 15 Oculus Visemes 口型**，自带自然随机眨眼、眼球微动注视（Gaze）与 FACS 面部动作单元混合器 |
| **FLAME 2023 Open Model** + **SMIRK** | `TimoBolkart/FLAME-Universe` + `georgeretsi/smirk` (CVPR 2024) | **FLAME 2023 为 CC BY 4.0**；**SMIRK 代码为 MIT** *(老版 FLAME 与 EMOCA 为非商用)* | 3D 参数化人头网格与单目微表情重建 SOTA，擅长还原手语中不对称挑眉、撇嘴等微妙语法表情（适合离线高精度分析） |

---

## 四、肢体与面部「两个怎么连起来」？（最佳工程架构）

### 核心铁律：不要在运行时「拼人头」，而是在资产层「合体」、在驱动层「双通道并行」

新手最容易踩的坑：用一个库渲染无头身体，再用另一个库渲染一颗 3D 人头往脖子上硬凑——导致颈部接缝撕裂、转头延迟错位、材质光影割裂。

正确做法：**使用同一个自带「全身手指骨骼（Skeleton） + 面部变形目标（MorphTargets）」的单文件角色（`.glb` 或 `.vrm`），在每帧渲染循环中分两条互不干扰的通道同时写入**：

- **通道 A（骨骼旋转四元数 `Bone.quaternion`）**：控制肩膀、手肘、前臂扭转、手腕、双手 30 根指骨，以及脖子/头部的整体转向（`CC22_HEAD_YAW`）。
- **通道 B（网格变形权重 `SkinnedMesh.morphTargetInfluences`）**：在同一颗 `Head` 网格上，直接按百分比拉动眉毛、眼皮、脸颊与嘴唇肌肉（`CC20, CC21, CC23`）——无论头怎么转，五官永远长在头上无缝跟随。

### 推荐给 `sign-midi` 的最优落地路线（对现有 `web/` 零推翻、平滑升级）

#### 1. 角色资产层：一体化 CC0 `.glb`（替换 `xbot.glb`）

用 **MPFB2 (MakeHuman)** 导出带 Mixamo 五指骨 + ARKit 52 Blendshapes 的 `.glb`，或直接采用已预构建的同类 CC0 一体化模板（本仓库实测落地见第七节）：
- **骨架**：Mixamo 兼容骨架（含完整五指骨骼）→ 现有 `APPLE.glb / WHERE.glb` 动捕与 `sign-language.js` **无需改骨骼映射即可驱动身体和手指**。
- **面部**：头部网格烘焙 **ARKit 52 Blendshapes**（`browInnerUp`, `browDownLeft`, `jawOpen`, `eyeBlinkLeft`, `viseme_*` …）。
- *(备选)* 清爽二次元/半卡通风可用 `MIT` 的 `@pixiv/three-vrm` + 合规 VRM 模型，自带手腕扭转约束与全套表情。

#### 2. 肢体动作完善层（在 `web/app.js` 渲染循环加 3 个轻量生物力学修正器）

不需要上笨重后端神经网络，前端每帧更新骨骼后叠加这 3 条解剖学规则：
1. **前臂旋前/旋后分摊（Forearm Twist Solver）**：提取手腕局部 X/Y 轴扭转角，将 50% 的旋转四元数回传分摊给前臂骨（`RightForeArm` / `LeftForeArm`），消除翻掌时手腕折瘪。
2. **肩胛-胸椎自然随动（Shoulder & Spine Coupling）**：当手腕目标高度高于胸口时，按高度差比例自动叠加 `5°–12°` 的锁骨上抬（`RightShoulder`）与 `3°–6°` 的胸椎微倾（`Spine2`），告别「木头桩子式」站姿。
3. **跨词平滑协同发音（SLERP Cross-Fade + `CC11` 时间积分）**：相邻两个手语词切换时不做硬切回立正姿势，而是用 `100–150ms` 四元数球面线性插值（`Quaternion.slerp`）衔接，并用 `.smid` 的 `CC11_SPEED_ENV` 控制插值速率（起手快、词尾稳）。

#### 3. 面部连接映射表（`.smid` 控制器 ↔ ARKit Blendshapes 实时绑定）

加载 `.glb` 时找到带 `morphTargetDictionary` 的头部 Mesh，每帧将 `.smid` 的 `CH3` 轨（`0..127`，`64` 为中性基准）加权写入：

| SignMIDI 控制器 | 语法作用（ASL） | 驱动的 ARKit Blendshape / 骨骼目标 | 映射公式（设 $v \in [0, 127]$） |
| :--- | :--- | :--- | :--- |
| **`CC20_BROW_RAISE`** | 一般疑问句（Yes/No Question）、条件从句 | `browInnerUp`, `browOuterUpLeft`, `browOuterUpRight` + 微睁眼 `eyeWideLeft/Right` ($\times 0.3$) | $\max(0, (v - 64) / 63)$ |
| **`CC21_BROW_FURROW`** | 特殊疑问句（Wh-Question: *WHO, WHAT, WHERE*） | `browDownLeft`, `browDownRight` + 微眯眼 `eyeSquintLeft/Right` ($\times 0.4$) | $\max(0, (v - 64) / 63)$ |
| **`CC22_HEAD_YAW`** | 否定句摇头（Negation）或空间指代朝向 | `mixamorigHead.rotation.y` + 轻微颈部跟随 `mixamorigNeck.rotation.y` | $((v - 64) / 63) \times 0.40\text{ rad}$ |
| **`CC23_MOUTH_OPEN`** | 词汇伴随口型（Mouth Morphemes） | `jawOpen` ($\times 0.7$) + `mouthFunnel` ($\times 0.3$) | $v / 127$ |
| **自动微生命感（Idle）** | 消除「恐怖谷死盯感」 | 每 3–5 秒随机触发一次 150ms 的 `eyeBlinkLeft/Right` 眨眼曲线 + 微小呼吸胸廓起伏 | 独立正弦/脉冲发生器 |

---

## 五、端到端数据流全景图（从视频提取到网页合成）

```text
【本地离线提取端 (Python, Apache-2.0)】
真实手语视频 (.mp4)
  ├─► MediaPipe Pose + Hand Landmarker ──► 肩宽归一化 + DBA 多人去噪 ──► CH0/CH1 音符 + CH2 (Velocity, CC11)
  └─► MediaPipe Face Landmarker (52 ARKit 系数) ──► 眉眼曲线平滑抽稀 ──► CH3 (CC20 挑眉, CC21 皱眉, CC23 口型)
                                                                              │
                                                           打包为 .smid 二进制 (< 200 Bytes)
                                                                              │
【浏览器实时播放端 (Three.js, MIT + CC0)】                                      ▼
一体化角色 signer.glb (MakeHuman CC0: Mixamo 全身五指骨 + ARKit 52 表情) ◄── 解析 .smid 事件流
  ├─► [通道 A: Skeleton Bones]  ◄── 词库/动捕姿态 + CC11 时间扭曲 + 前臂扭转分摊 + 肩胸随动 + CC22 转头
  └─► [通道 B: MorphTargets]    ◄── CC20/CC21/CC23 写入 browInnerUp / browDown / jawOpen + 自动眨眼
```

---

## 六、总结选型结论

1. **Web 前端实时虚拟人**：选 **MPFB2 导出的 CC0 一体化 `.glb`（Mixamo 五指骨骼 + ARKit 52 面部变形）**（或 **`@pixiv/three-vrm`**），平替无脸的 `xbot.glb`，配合**前臂扭转分摊 + 肩胸随动 + ARKit 表情通道绑定**，100% 开源无版权隐患且无需改动现有手势词库架构。
2. **Python 离线提取端**：选 **Google MediaPipe Tasks（Pose + Hand + Face Landmarker 52 ARKit Blendshapes，Apache-2.0）** 直接对齐前端的 ARKit 表情通道；若未来需要重度 3D 网格科研评测，优先选全开源 **Apache-2.0 的 Meta `MHR` + `SAM 3D Body`**（或仅在本地非商用环境下使用 `SMPL-X` + `WiLoR` + `SMIRK`）。

---

## 七、本仓库实测与落地

选型阶段对 `nirholas/three.ws` 中已预构建的两套合规模板做了实际下载和 glTF 结构核验（无外部扩展、JPEG 纹理，可直接被原生 `GLTFLoader` 加载）：

| 模板 | 大小 | 骨骼 | 面部通道 | 许可 |
| :--- | :--- | :--- | :--- | :--- |
| `workers/avatar-reconstruction/templates/parametric.glb` → **`web/assets/signer.glb`** | 8,951,052 B | 52 根 `mixamorig:`（含完整五指） | Head 306 个 morph targets，含完整 **52 ARKit + 15 visemes** | MakeHuman / MPFB2 资产 **CC0-1.0**，Anny 工具 Apache-2.0，ICT-FaceKit 表情 MIT |
| `workers/avatar-reconstruction/templates/mhr.glb`（备选） | 10,556,756 B | 52 根 `mixamorig:`（含完整五指） | Head 93 个 morph targets，含 **52 ARKit + 15 visemes** | Meta MHR **Apache-2.0**，ICT-FaceKit 表情 MIT |

**落地决策**：选用 `parametric.glb` 作为 `web/assets/signer.glb`（MakeHuman 系 CC0 角色，五官与表情通道最完整），随附许可与署名文件；`mhr.glb` 作为后续需要 Meta 解剖学修正时的备选来源。原 `xbot.glb` 移除，同时消除 Mixamo 资产再分发的许可隐患。

**实测约束**：两个模板均为中性肤色、无头发/衣物的模板化人体（供后续贴图、换装与身份拟合使用），并非最终美术形象；**这是符号回放乐器，不是认证手语翻译器**。
