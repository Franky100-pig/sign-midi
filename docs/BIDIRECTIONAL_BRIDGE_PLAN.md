# SignMIDI 双向无障碍交流与学习桥接方案（English ↔ ASL 开源融合调研与路线图）

> 本文档面向 `sign-midi` 下一阶段的核心产品演进：**不从零重复造轮子，而是将学术界与开源社区已验证的成熟模块（NLP 语法转换、2,100+ 词真人动捕库、浏览器端实时骨骼关键点与手语识别模型）融合进统一的 `SignMIDI (.smid)` 协议与 `Education | Expert` 双模式界面**，让听障人士能轻松上手表达，让不会手语的听人也能零门槛交流与学习。

---

## 一、 核心设计原则：拼乐高式融合，拒绝从零重造

市面上现有手语翻译产品普遍存在两极分化：
- **商业闭源工具**（如 **Hand Talk** App/插件、**Signapse SignStream** 云端数字人）：黑盒运行、不展示语法重排逻辑，或依赖高带宽云端视频合成，无法离线/低延迟教学拆解。
- **重型云端拼片方案**（如 **AWS GenASL**）：依赖付费云端大模型与 S3 视频硬拼接，存在跨词跳帧（frame drop）和数秒级网络延迟。
- **学术全栈原型**（如 **sign.mt**）：主应用采用 `CC BY-NC-SA 4.0` 协议且多模型串联较重，但其核心团队（ZurichNLP）已将底层模块以 **MIT 协议**独立拆出开源。

**SignMIDI 的融合定位**：
以仓库现有的 **9 字节音系音符 + 五轨表情/张力控制器（`CC11/20/21/22/23/71/74`）+ 零构建 Three.js 3D 虚拟人** 为中心枢纽，两端全部对接**现成宽松开源积木（MIT / Apache-2.0 / CC0 / CC BY 4.0）**（非商用教育与公益场景下亦可选用学术公开模型权重），以极小的胶水代码量打通**「听人说/写英语 → 3D 手语」**与**「聋人打手语视频 → 英语文字/语音」**双向闭环。

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│                   方向 A：听人 → 聋人（English / Speech → 3D ASL）            │
│  [打字 / 浏览器 Web Speech 麦克风]                                             │
│     ──► compromise.js (MIT, 0.1ms 分词/缩写展开/词根还原)                      │
│     ──► ZurichNLP spoken-to-signed-translation 规则集 (MIT, 省虚词+ASL语序)    │
│     ──► SignMIDI (.smid: 手势音符 + CC20挑眉 / CC21压眉 / CC22摇头 / CC71张力) │
│     ──► StudioGalt 2,100+ 真人动捕按需加载 (CC0) + @three-ws 73词与指拼兜底    │
│     ──► 3D 虚拟人流畅打出手语 + Education 模式「英语→手语语序对比学习卡」        │
└──────────────────────────────────────────────────────────────────────────────┘
                                       ▲
                                       │ 共享 SignMIDI 音系与非手控语法表征
                                       ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                   方向 B：聋人 → 听人（Webcam / Video → English & Speech）    │
│  [摄像头实时画面 / 本地视频（100% 浏览器本地处理，零视频上传）]                   │
│     ──► @mediapipe/tasks-vision Holistic/Hand+Pose+Face (Apache-2.0, 543点)  │
│     ──► 动作起止切分（手腕速度包络 CC11 谷值检测 / sign-language-processing MIT）│
│     ──► ONNX Runtime Web 跑预训练轻量识别模型：                                │
│           • 日常词汇：Kaggle GISLR / PopSign 250 日常高频词模型 (MIT/Apache-2) │
│           • 姓名拼写：Google ASLFR 手指拼写识别模型 (Apache-2.0)               │
│           • 面部语法：MediaPipe 52 ARKit 系数直接还原挑眉(CC20)/压眉(CC21)/摇头 │
│     ──► 词汇流 + 面部疑问/否定标记 ──► 自然英语短句重组 + 浏览器 TTS 语音朗读   │
└──────────────────────────────────────────────────────────────────────────────┘
```

---

## 二、 方向 A 调研：日常英语文字/语音 → 手语（English-to-ASL）

### 2.1 语言学公开论文依据（标准英语 vs. ASL 语序差异）

1. **基础语序并非机械倒装，而是 SVO + 条件化话题前置**：
   - **Fischer (1975)** *Influences on Word Order Change in ASL*、**Liddell (1980, 2003)** *American Sign Language Syntax*、**Neidle et al. (2000)**、**Napoli & Sutton-Spence (2014)** 以及 **Cheng & Mayberry (2018, 2025)** 均证实：现代 ASL 在无特殊语用标记时的默认基础语序同样是 **SVO（主-谓-宾）**；只有当宾语被刻意提升为句首话题（Topicalization，形成 `O, SV`）时，才伴随**挑眉 + 韵律停顿**出现。
2. **日常对话中最核心的 6 条确定性转换规律**：
   - **时间词前置（Time–Topic–Comment）**：时间状语（`TOMORROW`, `TODAY`, `NOW`, `YESTERDAY`）置于句首建立时间框架；完成体用独立标记 `FINISH` 代替英语 `-ed / have done`。
   - **特殊疑问词右移（Wh-Rightward Movement）+ 压眉（`CC21`）**：**Neidle, Kegl, MacLaughlin, Bahan & Aarons (1997 / 2000)** 论证英语句首的 `Where / What / Who / When / Why / How` 在简单日常问句中移至句末（如 *Where are you going?* → `YOU GO WHERE?`），并伴随压眉（`CC21`）。
   - **一般疑问句删助动词 + 挑眉（`CC20`）**：删去句首语法助动词 `Do / Does / Are / Is`，保持陈述词序并叠加挑眉与微前倾（如 *Are you happy?* → `YOU HAPPY?`）。
   - **省略冠词、系动词与不定式虚词，实词还原词根**：省略 `a / an / the`、现在时系动词 `am / is / are` 及不定式标记 `to`；动词还原词根（`going` → `GO`），第一人称主格 `I` 归一为指向胸口的 `ME`。
   - **否定后置 + 摇头（`CC22`）**：日常否定常将 `NOT / NO` 置于谓语后（如 *I don't understand* → `ME UNDERSTAND NOT`）并叠加头部摇动（`CC22`）。
   - **保守回退守卫（Abstention Guard）**：参考 **Zhao et al. (2000, UPenn TEAM)** 与 **Müller, Jiang, Moryossef et al. (ACL 2023)**（指出合成文学语料 ASLG-PC12 缺乏非手控标记且偏离口语），遇到多从句嵌套或歧义时间名词（如 *I remember yesterday*）时保持原序，宁可保守也不错改语义。

### 2.2 方向 A 可直接复用的现成开源积木清单

| 模块层级 | 现成开源项目 / 资源 | 开源协议 | 复用方式（零造轮子） |
| :--- | :--- | :--- | :--- |
| **浏览器语音输入** | **Web Speech API (`SpeechRecognition`)** | 浏览器原生 | 15 行 JS 即可让听人直接对着麦克风说英语实时转文字 |
| **英语词法与词性解析** | **`compromise`** (`spencermountain/compromise`) | **MIT** | ~250 KB 纯前端库，0.1ms 完成缩写展开、动词还原词根、POS 标注与问句/否定检测 |
| **英→ASL 语序规则与测试集** | **`sign-language-processing/spoken-to-signed-translation`** (ZurichNLP) | **MIT** | 直接复用其 `text_to_gloss/rules.py`、`asl.py`、`rewrites.json` 规则逻辑及 `evaluation/asl/*.json` 近百条验证用例 |
| **2,100+ 真人动捕词库** | **`StudioGalt/Sign-Language-Mocap-Archive`** (`gltf` / `json` packs) | **CC0-1.0** | 官方已提供 Mixamo 骨架兼容的 `.glb` 与 `~50 KB/词` 压缩四元数 `.json` 包，按词名动态懒加载即可无缝驱动现有虚拟人 |
| **内置解剖学词库与指拼兜底** | **`@three-ws/sign-language`** (`web/vendor/sign-language.js`) + **`ASL-LEX 2.0`** (`data/asl_lex/`) | **Apache-2.0** / **CC BY 4.0** | 已有 73 个词形入口、`2,723` 条音系字典与 A–Z / 0–9 手指拼写平滑插值兜底 |

---

## 三、 方向 B 调研：视频/摄像头捕捉手语识别（Sign-to-Text）

为了让聋人打出的手语能被不会手语的普通人直接看懂/听懂，学术界将任务拆解为 **实时关键点提取 → 动作起止切分 → 孤立词/指拼分类 + 面部语法提取 → 自然英语重组** 四步。全部环节均已有浏览器端可运行的宽松开源方案：

### 3.1 核心技术路线与现成开源模型清单

| 识别环节 | 现成开源项目 / 预训练模型 | 开源协议 | 浏览器端运行特性与精度表现 |
| :--- | :--- | :--- | :--- |
| **1. 实时手+身体+面部追踪** | **`@mediapipe/tasks-vision`** (`Holistic` / `Hand` + `Pose` + `FaceLandmarker`) | **Apache-2.0** | WebGL/WASM 本地 15–30+ fps 提取 **543 个 3D 关键点 + 52 个 ARKit 面部肌肉系数**；**视频画面 100% 留在本地内存，绝不上传服务器** |
| **2. 打手语状态检测与切词** | **`sign-language-processing/detection-app`** & **`segmentation`** (Moryossef et al.) + 手腕速度谷值切分 | **MIT** | 识别用户何时举手开始打手语、何时停顿切分单词边界（恰好对应 SignMIDI `CC11` 速度包络谷值） |
| **3. 日常 250 个核心手语词识别** | **Google / Georgia Tech `PopSign` (`Kaggle GISLR asl-signs`) 预训练模型**：<br>• 1st Place: `huggingface.co/sign/kaggle-asl-signs-1st-place`<br>• 2nd Place TFLite: `github.com/ffs333/2nd_place_GISLR` | 数据集 **CC BY 4.0**<br>模型 **MIT** / **Apache-2.0** | 基于约 9.4 万条手机前置摄像头录制的 **250 个日常高频生存手语词**训练；导出为 ONNX（约 `5.6 MB`，~1.4M 参数）通过 **`onnxruntime-web` (MIT)** 在 Web Worker 中几毫秒内完成推理，自带左右撇子镜像归一化与低置信度拒识（`"Not sure"`） |
| **4. 姓名/专有名词手指拼写识别** | **Google `ASL Fingerspelling Recognition` (`Kaggle ASLFR` / `FSboard`) 开源方案**（如 `affjljoo3581` / `ChristofHenkel` Squeezeformer/Transformer） | 数据集 **CC BY 4.0**<br>代码 **Apache-2.0** | 输入双手 42 点 + 手臂 12 点 + 嘴部关键点，CTC / 小型解码器直接还原拼写的英文字母序列（解决 250 词以外的人名、地名输入） |
| **5. 面部语法融合与英语成句朗读** | **SignMIDI `CH3` 反向提取** + 轻量规则 / **`Glossa-BART` (`rrrr66254/Glossa-BART`)** + **Web Speech `speechSynthesis`** | **MIT** / 学术开源 / 浏览器原生 | 同时读取 MediaPipe 眉毛与头部姿态：同样识别出 `YOU` + `GOOD`，若检测到挑眉（`CC20`）则自动重组为问句 *"Are you doing well?"* 并可调用浏览器语音朗读给听人听 |

### 3.2 为什么不直接做“原始 RGB 视频帧端到端大模型”？
1. **隐私与延迟硬伤**：上传摄像头视频流到云端不仅有隐私顾虑，还会带来数秒延迟；而原始图像 CNN 极易受肤色、背景杂物、光线明暗干扰（arXiv:2408.09311）。
2. **骨骼点方案天然抗干扰且与 SignMIDI 同构**：先通过 MediaPipe 转为肩宽归一化的 3D 骨架 + ARKit 表情系数，不仅模型体积缩小到 **5 MB 级**（普通笔记本和手机浏览器流畅跑），而且提取出的特征与 `src/sign_midi/kinematics.py` 完全同源，甚至可以把识别结果直接录制成极小的 `.smid` 文件回放校对！

---

## 四、 分阶段落地路线图（Step-by-Step Plan）

- **Phase 1（已完成：调研定型 + 精简文档 + 双向页面骨架 `web/translate.html`）**
  - 完成双向开源积木与许可证核查，精简主 `README.md`，上线 **Live Bridge (`web/translate.html`)** 双模式交互骨架页（支持示例句语法重排预览并一键跳转 Studio 播放）。
- **Phase 2（明日/下一步：打通方向 A — 纯前端日常英语/语音 → 3D 手语）**
  - 引入 `compromise` + 移植 ZurichNLP MIT 英语→ASL 规则集（`web/english_to_asl.js`），接入浏览器麦克风语音输入，并按需对接 **StudioGalt CC0** 日常高频动捕词包，点亮 Education 模式的「英语↔ASL 语序对比卡片」。
- **Phase 3（打通方向 B 第一步 — 浏览器本地摄像头 MediaPipe 实时骨骼与面部语法捕捉）**
  - 在 `web/translate.html` 右侧面板接入 `@mediapipe/tasks-vision`，实现纯前端零上传的双手 + 上肢 + 眉毛/转头（`CC20/21/22`）实时可视化追踪与静态指拼/基础手势捕捉。
- **Phase 4（打通方向 B 第二步 — 接入 `onnxruntime-web` 250 词日常识别 + 英语语音播报）**
  - 在 Web Worker 中加载轻量 `GISLR` 250 词 ONNX 权重与置信度过滤，将识别出的手语词流结合面部疑问/否定通道重组为自然英文短句，支持一键 TTS 朗读，完成完整双向对话闭环。

---

## 五、 核心参考文献索引

1. **Fischer, S. D. (1975)**. *Influences on Word Order Change in ASL*. Word Order and Word Order Change, 1–25.
2. **Liddell, S. K. (1980)**. *American Sign Language Syntax*. Mouton Publishers.
3. **Neidle, C., Kegl, J., MacLaughlin, D., Bahan, B., & Lee, R. G. (2000)**. *The Syntax of American Sign Language: Functional Categories and Hierarchical Structure*. MIT Press.
4. **Zhao, L., Kipper, K., Schuler, W., Vogler, C., Badler, N., & Palmer, M. (2000)**. *A Machine Translation System from English to American Sign Language*. AMTA 2000 (UPenn TEAM).
5. **Sehyr, Z. S., Caselli, N., Cohen-Goldberg, A. M., & Emmorey, K. (2021)**. *The ASL-LEX 2.0 Project: A Database of Lexical and Phonological Properties for 2,723 Signs in ASL*. Journal of Deaf Studies and Deaf Education.
6. **Starner, T., Forbes, S., et al. (2023)**. *PopSign ASL v1.0: An Isolated American Sign Language Dataset Collected via Smartphones*. NeurIPS 2023 Datasets and Benchmarks (`Kaggle GISLR`).
7. **Müller, M., Jiang, Z., Moryossef, A., Rios, A., & Ebling, S. (2023)**. *Considerations for Meaningful Sign Language Machine Translation Based on Glosses*. ACL 2023.
8. **Moryossef, A., et al. (2023 / 2024)**. *An Open-Source Gloss-Based Baseline for Spoken to Signed Language Translation* (`spoken-to-signed-translation`, MIT) & *sign.mt* (EMNLP 2024).
