# SignMIDI Standard Symbol Dictionary (v0.2)

> 这份文档回答四个问题：**符号怎么编码**、**有哪些标准符号**、**每个符号对应虚拟人怎么动**、以及**如何用人类可读的速记序列（Shorthand Sequence）直接驱动动作**。
> 配套交互页面：打开 `web/examples.html`、`web/index.html` 或 `web/symbols.html`（或 GitHub Pages `/sign-midi/`）实时输入序列或点选任意符号观察 3D 动作。

---

## 1. 符号怎么弄：一条 `.smid` 乐谱的构成

SignMIDI 借鉴 MIDI 的思路：**不传视频波形，只传离散事件 + 运动学/表情包络，由本地「Avatar SoundFont」把符号合成为动作**。

一个 `SignScore` 由四部分组成：

| 组成 | 字段 | 作用 |
|---|---|---|
| `ppqn` | 默认 `480` ticks/秒 | 时间基准，所有 tick 用它换算秒 |
| `lexicon` | `lex_id → (asl_lex_code, gloss)` | 内嵌迷你词典，让 `.smid` 自包含，不依赖外部数据库 |
| `notes` | `SignNote`（CH0 / CH1） | 一个手语词/音段的离散音素块，**9–11 字节/个** |
| `controls` | `ControlPoint`（CH2 / CH3） | 稀疏控制曲线，速率（`CC11`）、肌肉张力（`CC71`）、轨迹弧度（`CC74`）与非手控标记（`CC20–23`），**3 字节/个** |

### 二进制编码规则（详见 `docs/SPEC.md`）

- 10 字节头：`SMID` + `version(1)` + `flags(bit0=zlib, bits1..3=语言)` + `ppqn(uint16)` + `N_lex(uint16)`
- 时间用 **MIDI VLQ 变长编码的 delta tick**（只存与上一条事件的差值），所以短乐谱非常紧凑
- 每条 `SignNote` 把 11 个字段压进 9–11 字节：
  - `channel_and_signtype` = `channel<<7 | sign_type`
  - `fingers_and_flexion` = `selected_fingers<<3 | flexion`
  - `location_byte` = `major_location<<5 | minor_location`
  - 其余依次：`movement_type`, `velocity`, `attack_pct`, `hold_pct`
- 每条 CC 事件 = `delta_tick(VLQ) + cc_number(1B) + value(1B)`

示例：`examples/you_go_where.smid` = **273 字节**（含 zlib 压缩），完整表达 `"IX-2 GO WHERE?"`（3 个 note + 包含 `CC11`、`CC71`、`CC74`、`CC21`、`CC23` 的 71 个稀疏控制点）。对比 2 秒 1080p MP4 ~2.4 MB（**>8,700× 压缩**）、原始 543 点 3D 关键点 ~130 KB（**>470× 压缩**）。

### 怎么生成符号（四种方式）

1. **实时速记序列（Live Sequence Shorthand）**：在 `web/examples.html` 或 `web/index.html` 顶部输入框直接输入人类可读的符号串（由 `web/sequence_parser.js` 实时编译为 `.smid` 并执行严格 `SyntaxError` 校验）：
   - 词级串连 + 语气标记：`HELLO [warm] -> NICE -> MEET -> YOU`
   - 特殊疑问 / 否定语法：`YOU -> GO [arc] -> WHERE? [wh?]` 或 `ME -> KNOW -> NOT [shake]`
   - 张力与弧度对比：`WELCOME [fluid scoop] -> GO [arc] -> STOP! [tense]`
   - 手指拼写（Fingerspelling）：`ME -> NAME -> #FRANKY`
   - 底层音素块直写：`{1H imrp:flat @TRUNK >circle} -> {1H imrp:closed @TRUNK >circle}`（对比 `PLEASE` 与 `SORRY` 仅靠 `flexion` 1 个字段区分）
2. **手写/组合**：把本表的枚举值填进 `SignNote` / `ControlPoint`，用 `sign_midi.codec.encode()` 写出 `.smid`；或在 `web/symbols.html` 里勾选符号直接导出 `.smid.json`。
3. **从词典取**：`sign_midi.lexicon` 读取 `data/asl_lex/signdata.csv`（2,723 条 ASL-LEX 2.0 词条），按 `ASL-LEX Code` / `gloss` 映射到 `lex_id`，自动填音素字段。
4. **从真实视频提（离线）**：MediaPipe Pose/Hand/Face Landmarker → 肩宽归一化 + 多人 DBA 对齐去噪 → `sign_midi.kinematics.extract_full_kinematics_profile()` 提取 `CH0/CH1` 音符与 `CC11`（速度）、`CC71`（加加速度/肌肉张力）、`CC74`（弦长偏离弧度），`CC20/21/23` 来自 52 个 ARKit 面部系数（`scripts/extract_face_blendshapes.py`）。

---

## 2. 四通道与标准符号总表

### CH0 / CH1 — 手控音符（`SignNote`）

| 字段 | 取值范围 | 标准枚举 / 编码 | 人怎么动 |
|---|---|---|---|
| `channel` | `0` / `1` | `0` 利手（主旋律）、`1` 非利手（对位声部） | 决定这条音素驱动哪只手；多数单手词只用 CH0 |
| `sign_type` | `0–4` | `0 ONE_HANDED` (`1H`)<br>`1 SYMMETRICAL_ALTERNATING` (`2H_ALT`)<br>`2 SYMMETRICAL_SIMULTANEOUS` (`2H_SYM`)<br>`3 ASYMMETRICAL_SAME_HANDSHAPE` (`2H_SAME`)<br>`4 ASYMMETRICAL_DIFF_HANDSHAPE` (`2H_BASE`) | 0：一只手动，另一只自然下垂<br>1：双手同形交替（如来回打字式）<br>2：双手同形同时镜像（如 `GO` 双手前推）<br>3：双手不同位置但手形相同<br>4：左手做衬托/基座、右手在其上动作 |
| `selected_fingers` | 5-bit 掩码 `0–31` | `T=1, I=2, M=4, R=8, P=16` 按位或 | 决定哪些手指**参与伸展**，其余手指收拢；例如 `imrp=30` 是四指全开（不含拇指），`i=2` 是食指指人，`t=1` 是拇指指向 |
| `flexion` | `0–7` | `0 FULLY_OPEN` (`open`), `1 BENT` (`bent`), `2 FLAT` (`flat`), `3 CURVED` (`curved`), `4 CLOSED` (`closed`), `5 CROSSED` (`crossed`), `6 STACKED` (`stacked`), `7 OTHER` | 决定参与手指的关节弯曲程度：0 完全伸直、2 平伸并拢、3 自然弧曲、4 握拳/捏合、5 交叉、6 叠指 |
| `major_location` | `0–5` | `0 HEAD`, `1 TRUNK`, `2 ARM`, `3 HAND`, `4 NEUTRAL_SPACE` (`NEUTRAL`), `5 OTHER` | 决定手腕落点区域：头/脸前、躯干胸前、另一只手臂上、另一只手上、身前中性空间 |
| `minor_location` | `0–31` | 子区域编号（按 ASL-LEX 分区表） | 在同一区域内细分，如额头/下巴/脸颊、左胸/右胸、中性空间远近 |
| `movement_type` | `0–7` | `0 NONE`, `1 STRAIGHT`, `2 CURVED`, `3 CIRCLE`, `4 BACK_AND_FORTH`, `5 ZIGZAG`, `6 INTERNAL`, `7 OTHER` | 决定手腕轨迹：直线推、弧线扫、画圈、往复、Z 字折返、仅手腕/手指内部转动、静止 |
| `velocity` | `0–127` | 对数映射，`64` = 真人 ASL 中位速度 | 起势峰值速度与加速度；值越大起手越「脆」 |
| `attack_pct` | `0–100` | 占 `duration` 的百分比 | 加速段占比，决定「发力快慢」 |
| `hold_pct` | `0–100` | 占 `duration` 的百分比 | 到位后保持姿态的时长，对应语言学停顿/拖长 |

---

### CH2 — 运动学连续控制器（Kinematics CC）

| CC | 名称 | 取值 | 后端提取（`kinematics.py`）与前端驱动（`core.js`） |
|---|---|---|---|
| `CC11` | `SPEED_ENV` | `0–127` | **瞬时相对速度包络**。后端经多人 DBA 对齐去噪 + RDP 稀疏化提取；前端对每条 note 做 CC11 时间积分扭曲（起手快、词尾稳）。 |
| `CC71` | `TENSION` | `0–127`，`64`=自然对话 | **肌肉紧绷度 / 归一化急动度（Jerk Crispness）**。后端对 DBA 共识速度做 Savitzky-Golay 二阶导提取动作收尾急停度；前端动态缩放骨骼弹簧刚度（`0.48×` 柔和卸力 ～ `2.07×` 干脆急停）、词间过渡锐度、胸廓微绷紧与核心轨迹丝带粗细。速记语法：`[tense]`、`[fluid]`、`[cc71=115]`。 |
| `CC74` | `ARC` | `0–127`，`64`=直线 | **手腕轨迹弦长偏离弧度（Signed Path Curvature）**。后端计算主运动段相对于首尾连线的有符号法向偏离比（`<64` 下凹兜弧、`>64` 上拱抛物弧）；前端在世界坐标系沿 X 轴对称调制左右肩臂仰角并在音素 IK 中叠加正弦弧高。速记语法：`[arc]`、`[scoop]`、`[straight]`、`[cc74=108]`。 |

### CH3 — 非手控语法标记（Non-Manual Features, NMF）

| CC | 名称 | 取值 | 语法含义 | 虚拟人怎么动（3D 面部骨骼与雕塑网格） |
|---|---|---|---|---|
| `CC20` | `BROW_RAISE` | `64` 中性，`>85` 挑眉 | 一般疑问句（Yes/No Question `[yn?]`）、条件从句 | 双眉整体抬升拱起 + 上眼睑睁大 + 头部微仰微侧 |
| `CC21` | `BROW_FURROW` | `64` 中性，`>85` 皱眉 | 特殊疑问句（Wh-question `[wh?]`：WHO/WHAT/WHERE） | 眉心下压聚拢呈 V 字 + 上眼睑微眯聚焦 + 头微前倾 |
| `CC22` | `HEAD_YAW` | `64` 居中，`<64` 左，`>64` 右 | 否定摇头（`[shake]`）、空间指代朝向 | `mixamorig:Head.rotation.y` 左右摆动，颈部跟随 35% |
| `CC23` | `MOUTH_OPEN` | `0–127` | 伴随口型（Mouth Morpheme / `[warm]`） | 5 节点 3D 嘴部开合弧度与微笑/嘟嘴形态调制 |

另有自动微生命感（Idle）：每 3–5 秒随机 150 ms 自然眨眼 + `Spine2` 呼吸起伏 + 视线跟随利手运动。

---

## 3. 词级符号（`lex_id` → gloss）与速记语法速查

音素符号之上还有「整词符号」，由 `lexicon` 表把 `lex_id` 映射到 `ASL-LEX Code` 与 `gloss`。当前 `web/` 支持：
- **4 段 CC0 真人光学动捕**（StudioGalt）：`APPLE`、`HELLO`、`WHERE`、`YOU`（`IX-2` 复用 `YOU`）
- **73 个解剖学 ASL 模板词**（`@three-ws/sign-language` + 对称双手 `GO`）：`THANK / PLEASE / SORRY / YES / NO / WHAT / WANT / LOVE / HELP / STOP / ...`
- **`#WORD` 显式手指拼写**：例如 `#FRANKY` 逐字母拼出 `F-R-A-N-K-Y`
- **`{...}` 显式音素块**：例如 `{1H imrp:flat @TRUNK >circle}` 直接调用浏览器内置 2-bone 解析 IK 合成器生成剪辑

> **严格语法校验（`SequenceSyntaxError`）**：任何拼写错误的词（给出 Levenshtein 最近词建议，或提示加 `#` 进行手指拼写）、未知修饰符、越界 CC 数值或格式不合法的 `{...}` 音素块都会立即中断并定位到第 N 步给出清晰的英文错误提示，绝不静默吞掉无效输入。

---

## 4. 当前渲染实现状态总览

| 符号层 | 是否已直接驱动虚拟人 | 说明 |
|---|---|---|
| `lex_id` / `gloss` / `#SPELL` | ✅ 已驱动 | 命中 CC0 动捕回放真实手语；否则由解剖学模板生成整词动画或 `#WORD` 逐字母拼写 |
| `{signType fingers:flex @LOC >move}` | ✅ 已驱动 | `core.js` 的 `buildPhonemeClip` 在 Studio、Examples 与 Symbol Lab 全链路直接驱动 3D 骨骼 |
| `CC11` 速度包络 | ✅ 已驱动 | 对 note 内播放相位做时间积分扭曲（Groove Time-Warping） |
| `CC71` 肌肉张力 / 急动度 | ✅ 已驱动 | 后端 DBA 共识加加速度提取 + 前端骨骼弹簧刚度、过渡锐度、胸廓微绷与核心轨迹粗细调制 |
| `CC74` 轨迹弧度 | ✅ 已驱动 | 后端弦长法向偏离比提取 + 前端世界空间双肩仰角对称弧高与音素 IK 弧线调制 |
| `CC20/21/22/23` 非手控表情 | ✅ 已驱动 | 驱动 6 节点 3D 眉毛、雕塑眼睑、5 节点 3D 嘴部与头颈姿态 |

---

## 5. 参考

- `docs/SPEC.md` — `.smid` 二进制规范与字段位布局
- `src/sign_midi/schema.py` — 枚举定义与 ASL-LEX 字段解析器
- `src/sign_midi/kinematics.py` — 肩宽归一化、多人 DBA 去噪、`CC11/CC71/CC74` 提取与 RDP 稀疏化
- `web/sequence_parser.js` — 实时速记序列编译器与严格 `SyntaxError` 校验器
- `web/symbols.html` — 标准符号交互实验台（点选即渲染）
