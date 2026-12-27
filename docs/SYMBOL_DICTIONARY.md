# SignMIDI Standard Symbol Dictionary (v0.1)

> 这份文档回答三个问题：**符号怎么编码**、**有哪些标准符号**、**每个符号对应虚拟人怎么动**。
> 配套交互页面：打开 `web/symbols.html`（或 GitHub Pages `/sign-midi/symbols.html`）点选任意符号实时看动作。

---

## 1. 符号怎么弄：一条 `.smid` 乐谱的构成

SignMIDI 借鉴 MIDI 的思路：**不传视频波形，只传离散事件 + 表情包络，由本地「Avatar SoundFont」把符号合成为动作**。

一个 `SignScore` 由四部分组成：

| 组成 | 字段 | 作用 |
|---|---|---|
| `ppqn` | 默认 `480` ticks/秒 | 时间基准，所有 tick 用它换算秒 |
| `lexicon` | `lex_id → (asl_lex_code, gloss)` | 内嵌迷你词典，让 `.smid` 自包含，不依赖外部数据库 |
| `notes` | `SignNote`（CH0 / CH1） | 一个手语词/音段的离散音素块，**9–11 字节/个** |
| `controls` | `ControlPoint`（CH2 / CH3） | 稀疏控制曲线，速率/弧度/肌肉张力/非手控标记，**3 字节/个** |

### 二进制编码规则（详见 `docs/SPEC.md`）

- 10 字节头：`SMID` + `version(1)` + `flags(bit0=zlib, bits1..3=语言)` + `ppqn(uint16)` + `N_lex(uint16)`
- 时间用 **MIDI VLQ 变长编码的 delta tick**（只存与上一条事件的差值），所以短乐谱非常紧凑
- 每条 `SignNote` 把 11 个字段压进 9–11 字节：
  - `channel_and_signtype` = `channel<<7 | sign_type`
  - `fingers_and_flexion` = `selected_fingers<<3 | flexion`
  - `location_byte` = `major_location<<5 | minor_location`
  - 其余依次：`movement_type`, `velocity`, `attack_pct`, `hold_pct`
- 每条 CC 事件 = `delta_tick(VLQ) + cc_number(1B) + value(1B)`

示例：`examples/you_go_where.smid` = **189 字节**，表达 `"IX-2 GO WHERE?"`（3 个 note + 37 个 CC 点）。对比 2 秒 1080p MP4 ~2.4 MB、原始 543 点 3D 关键点 ~82 KB。

### 怎么生成符号

1. **手写/组合**：把 `docs/SYMBOL_DICTIONARY.md` 的枚举值填进 `SignNote` / `ControlPoint`，用 `sign_midi.codec.encode()` 写出 `.smid`；或在 `web/symbols.html` 里勾选符号直接导出 `.smid.json`。
2. **从词典取**：`sign_midi.lexicon` 读取 `data/asl_lex/signdata.csv`（2,723 条 ASL-LEX 2.0 词条），按 `ASL-LEX Code` / `gloss` 映射到 `lex_id`，自动填音素字段。
3. **从真实视频提（离线）**：MediaPipe Pose/Hand/Face Landmarker → 肩宽归一化 + DBA 去噪 → `CH0/CH1` 音符与 `CC11`，`CC20/21/23` 来自 52 个 ARKit 面部系数（`scripts/extract_face_blendshapes.py`）。

---

## 2. 四通道与标准符号总表

### CH0 / CH1 — 手控音符（`SignNote`）

| 字段 | 取值范围 | 标准枚举 / 编码 | 人怎么动 |
|---|---|---|---|
| `channel` | `0` / `1` | `0` 利手（主旋律）、`1` 非利手（对位声部） | 决定这条音素驱动哪只手；多数单手词只用 CH0 |
| `sign_type` | `0–4` | `0 ONE_HANDED`<br>`1 SYMMETRICAL_ALTERNATING`<br>`2 SYMMETRICAL_SIMULTANEOUS`<br>`3 ASYMMETRICAL_SAME_HANDSHAPE`<br>`4 ASYMMETRICAL_DIFF_HANDSHAPE` | 0：一只手动，另一只自然下垂<br>1：双手同形交替（如来回打字式）<br>2：双手同形同时镜像（如 `GO` 双手前推）<br>3：双手不同位置但手形相同<br>4：左手做衬托/基座、右手在其上动作 |
| `selected_fingers` | 5-bit 掩码 `0–31` | `T=1, I=2, M=4, R=8, P=16` 按位或 | 决定哪些手指**参与伸展**，其余手指收拢；例如 `imrp=30` 是四指全开（不含拇指），`i=2` 是食指指人，`t=1` 是拇指指向 |
| `flexion` | `0–7` | `0 FULLY_OPEN`, `1 BENT`, `2 FLAT`, `3 CURVED`, `4 CLOSED`, `5 CROSSED`, `6 STACKED`, `7 OTHER` | 决定参与手指的关节弯曲程度：0 完全伸直、2 平伸并拢、3 自然弧曲、4 握拳/捏合、5 交叉、6 叠指 |
| `major_location` | `0–5` | `0 HEAD`, `1 TRUNK`, `2 ARM`, `3 HAND`, `4 NEUTRAL_SPACE`, `5 OTHER` | 决定手腕落点区域：头/脸前、躯干胸前、另一只手臂上、另一只手上、身前中性空间 |
| `minor_location` | `0–31` | 子区域编号（按 ASL-LEX 分区表） | 在同一区域内细分，如额头/下巴/脸颊、左胸/右胸、中性空间远近 |
| `movement_type` | `0–7` | `0 NONE`, `1 STRAIGHT`, `2 CURVED`, `3 CIRCLE`, `4 BACK_AND_FORTH`, `5 ZIGZAG`, `6 INTERNAL`, `7 OTHER` | 决定手腕轨迹：直线推、弧线扫、画圈、往复、Z 字折返、仅手腕/手指内部转动、静止 |
| `velocity` | `0–127` | 对数映射，`64` = 真人 ASL 中位速度 | 起势峰值速度与加速度；值越大起手越「脆」 |
| `attack_pct` | `0–100` | 占 `duration` 的百分比 | 加速段占比，决定「发力快慢」 |
| `hold_pct` | `0–100` | 占 `duration` 的百分比 | 到位后保持姿态的时长，对应语言学停顿/拖长 |

**ASL-LEX 2.0 真实取值分布**（2,723 条，供写符号时参考）：

- `SelectedFingers.2.0` 实际只有 12 种组合：`imrp`(1221 条，四指全开)、`i`(712，食指)、`im`(381)、`t`(156，拇指)、`m`(123)、`p`(90)、`ip`(19)、`mrp`(6)…
- `Flexion.2.0`：`FullyOpen`(1050)、`Curved`(579)、`Flat`(414)、`Bent`(253)、`FullyClosed`(173)、`Stacked`(66)、`Crossed`(32)、`NA`(156)
- `MajorLocation.2.0`：`Neutral`(988)、`Head`(726)、`Hand`(682)、`Body`(255)、`Arm`(71)、`Other`(1)
- `Movement.2.0`：`Straight`(1245)、`Curved`(632)、`None`(417)、`Circular`(208)、`Z-shaped`(93)、`BackAndForth`(72)、`Other`(45)、`X-shaped`(11)
- `SignType.2.0`：`OneHanded`(1067)、`SymmetricalOrAlternating`(939)、`AsymmetricalDifferentHandshape`(476)、`AsymmetricalSameHandshape`(162)，另有 79 条标注异常（Dominance/SymmetryViolation，规范编码不收录）

---

### CH2 — 运动学连续控制器（Kinematics CC）

| CC | 名称 | 取值 | 人怎么动 |
|---|---|---|---|
| `CC11` | `SPEED_ENV` | `0–127` | 瞬时相对速度包络。渲染器对每条 note 做 CC11 时间积分扭曲：起手快、词尾稳；左右 A/B 对比中，Baseline 匀速、SignMIDI 按 CC11 变速 |
| `CC71` | `TENSION` | `0–127` | 肌肉紧绷度 / 急动度，控制动作边缘是柔和还是干脆（规格已定义，前端尚未消费） |
| `CC74` | `ARC` | `0–127`，`64`=直线 | 手腕轨迹曲率：`<64` 内凹、`>64` 外凸（规格已定义，前端尚未消费） |

### CH3 — 非手控语法标记（Non-Manual Features, NMF）

| CC | 名称 | 取值 | 语法含义 | 虚拟人怎么动（ARKit 52 blendshapes + 骨骼） |
|---|---|---|---|---|
| `CC20` | `BROW_RAISE` | `64` 中性，`>85` 挑眉 | 一般疑问句（Yes/No Question）、条件从句 | `browInnerUp` + `browOuterUpL/R` + `eyeWideL/R×0.3`，头微仰 |
| `CC21` | `BROW_FURROW` | `64` 中性，`>85` 皱眉 | 特殊疑问句（Wh-question：WHO/WHAT/WHERE） | `browDownL/R` + `eyeSquintL/R×0.4`，头微前倾 |
| `CC22` | `HEAD_YAW` | `64` 居中，`<64` 左，`>64` 右 | 否定摇头、空间指代朝向 | `mixamorig:Head.rotation.y` ±0.40 rad，颈部跟随 35% |
| `CC23` | `MOUTH_OPEN` | `0–127` | 伴随口型（Mouth Morpheme） | `jawOpen×0.7` + `mouthFunnel×0.3` |

另有自动微生命感（Idle）：每 3–5 秒随机 150 ms 眨眼（`eyeBlinkL/R`）+ `Spine2` 呼吸起伏。

---

## 3. 词级符号（`lex_id` → gloss）

音素符号之上还有「整词符号」，由 `lexicon` 表把 `lex_id` 映射到 `ASL-LEX Code` 与 `gloss`，例如：

| `lex_id` | `asl_lex_code` | `gloss` | 虚拟人实际动作来源 |
|---|---|---|---|
| `0` | `IX_2` | `IX-2` | CC0 真实动捕 `YOU.glb`（指向第二人称） |
| `1` | `G_01_012` | `GO` | 解剖学编译器（双手同形前推） |
| `2` | `W_02_088` | `WHERE` | CC0 真实动捕 `WHERE.glb` |

当前 `web/` 内置 4 段 **CC0 真人光学动捕**（StudioGalt）：`APPLE`、`HELLO`、`WHERE`、`YOU`（`IX-2` 复用 `YOU`），以及 `@three-ws/sign-language` 的 **71 个可编译词**（`HELLO / THANK / YES / NO / WHAT / WANT / LOVE / ...`）+ 未命中词的逐字母手指拼写（fingerspelling）兜底。

> **词级动作如何与音素符号配合**：`.smid` 的 `SignNote` 同时携带 `lex_id` 和音素字段。真实动捕/编译器负责「这个词的完整手部轨迹」，音素字段负责「结构化描述与后续从视频学习/细化的接口」，CC11/CC20–23 负责「表演表情与节奏」。

---

## 4. 当前渲染实现的边界（如实说明）

| 符号层 | 是否已直接驱动虚拟人 | 说明 |
|---|---|---|
| `lex_id` / `gloss` | ✅ 已驱动 | 命中 4 段 CC0 动捕回放真实手语；否则由解剖学编译器按词生成动画或手指拼写 |
| `CC11` 速度包络 | ✅ 已驱动 | 对 note 内播放相位做时间积分扭曲 |
| `CC20/21/22/23` 表情 | ✅ 已驱动 | 分别写入 ARKit 52 面部变形 + 头部/颈部骨骼 |
| `selected_fingers` / `flexion` | 🧪 符号实验台直接合成 | 主 Studio 仍以整词动捕为准；`web/symbols.html` 提供「从音素直接生成手形」的演示与组合器 |
| `major_location` / `movement_type` | 🧪 符号实验台直接合成 | 同上，实验台用程序化手臂锚点 + 轨迹演示每个枚举值的动作 |
| `CC71` / `CC74` | ⏳ 规格已定义，待渲染 | 张力与轨迹曲率尚未在前端消费 |

因此：**想看真实手语质感，用 `web/index.html` 的整词回放；想看「每个标准符号到底让身体怎么动」，用 `web/symbols.html` 的符号实验台。**

---

## 5. 参考

- `docs/SPEC.md` — `.smid` 二进制规范与字段位布局
- `src/sign_midi/schema.py` — 枚举定义与 ASL-LEX 字段解析器
- `docs/AVATAR_MODEL_SELECTION.md` — 虚拟人模型选型、ARKit 表情映射与双通道架构
- `web/symbols.html` — 标准符号交互实验台（点选即渲染）
