# 「广寒 · 月下宫殿」 (`Moon Palace`) — V5.2 WebGL2 & V6 4K Cycles 最终验收与引擎审计报告

> **项目路径**：`/Users/johnnyshelby/Desktop/一样的月光`  
> **技术栈**：Three.js r188 (WebGL2) + Blender 5.2.1 LTS Cycles (Metal GPU + OIDN + AgX) + Poly Haven CC0 实拍 PBR  
> **目标硬件**：Apple Silicon M4（16 GB 统一内存，严格单进程安全渲染约束）  
> **视觉评审与架构审计模型**：`gpt-6.3-astra`（多模态 Vision + 高推理深度源码审计）+ 独立验收 Agent (`@critic`)

---

## 1. 执行摘要（Executive Summary）

本次升级以 `norio/tokyo-platform`（高圆寺站 WebGPU 级标杆拆解，详见 [THREEJS_AAA_TECH_NOTES.md](./THREEJS_AAA_TECH_NOTES.md)）为核心架构蓝本，对全地图 6 大区域进行了从 V3 → V4 → V4.5 → V5.2 的全栈渲染管线重构，并产出 **5 张 `3840×2160`（4K，192 spp，Metal GPU + OIDN + AgX）收藏版电影级海报**：

| 交付模块 | 最终状态 | 核心指标 |
|---|---|---|
| **实时 WebGL2 交互场景（V5.2）** | **`LOCKED`（全绿封板）** | `gpt-6.3-astra` 8 主视角均分 **`8.49 / 10`**（`plaza 8.9`, `street 8.9`）；`@critic` **0 P0 / 0 P1**，`consoleErrors = 0`，`85` GLB，VRAM `~914 MB`（≤ 1 GB），`hero/street/moon/goddessFace` **60 fps** |
| **核心玩法与交互不变量** | **`100% PASS`** | 登月阶 **100% 沐月**；晦城 **`15/15 isMoonlit`** 阴影/月光柱探针全过；**5/5 热键**（`P` 朝圣 60 秒石化 / `E` 血月蚀暂停石化 / `T` 巡游 / `M` 音效 / `H` 藏境）全通过 |
| **5× 4K Cycles 收藏版海报（V6）** | **`APPROVED`（全套 ≥ 9.1）** | `gpt-6.3-astra` 终评均分 **`9.28 / 10`**（`plazaTele 9.5`, `hero 9.3`, `street 9.3`, `hero_eclipse 9.2`, `stairsMid 9.1`）；全程严格单 Blender Metal GPU 串行渲染，**0 内核崩溃** |

---

## 2. 实时 WebGL2 场景终评（V5.2）

### 2.1 核心引擎管线升级（对标 `norio/tokyo-platform`）
1. **启动期 3D 体素定向光照探针（`src/fx/giProbes.js`）**：启动期 ~41–49 ms CPU 烘焙 `City (48×20×288)` 与 `Palace (48×24×288)` 双 `RGBA8 RGBM Data3DTexture`（总计仅 `2.32 MiB`），采用 3-面符号轴向查找（单像素仅 3 次 `sampler3D` 采样），为主殿斗拱下檐提供真实月台大理石冷光反弹与晦城暖灯笼漫反射。
2. **世界空间风化、白霜与实拍 PBR 细节注入（`src/fx/patina.js`）**：接入 7 套 Poly Haven CC0 实拍 PBR（`granite`, `marble`, `cliff`, `roof`, `wood`, `cobble`, `moss_rock`）与 1K `dikhololo_night` HDRI，结合非均匀缩放法线逆平方列长变换与 `<90m/<160m` 距离 LOD。
3. **硬件深度阴影体积月光柱 + 8 帧 Halton TRAA + 半分辨率湿面 SSR + Luma CAS（`src/fx/post.js`, `src/fx/shaders.js`）**：GLSL3 `sampler2DShadow` 18 步阴影步进 + 9-tap 双边模糊，智能视角剔除（干燥宫殿/近景肖像自动旁路 SSR，零画质损失提速）。
4. **分区分项大改**：
   - **晦城 (`src/zones/city/*`)**：世界米级 `dFdx/dFdy` 积水轮廓 + 积水核心法线压平与黑曜石漫反射分离（`city_wet_cobble_v52`）、悬链线下垂油布棚与麻绳拉索、4 处精确月光柱破洞、大运河有机波纹破除重复感、铺面柱脚潮斑与杂物叙事。
   - **地形与天象 (`src/zones/terrain/*`, `src/zones/sky/*`)**：非周期断层玄武岩 + 像素足迹 `dFdx/dFdy` LOD 彻底消除远山水平条纹、分段精确阶梯地形剖面彻底消除 L2/L3 地形穿模黑条、三层云海、血月蚀天象联动。
   - **月台与广寒宫 (`src/zones/plaza/*`, `src/zones/palace/*`)**：物理 `reflect(-V, N)` 风碎月池倒影、古唐矿石青绿斗拱、檐下冰凌、纱幔微动与香炉青烟。
   - **登月阶与神明 (`src/zones/stairs/*`, `src/characters/*`)**：CPU 精雕唐狮（`guardian_lion_{east,west}.glb`）、5 尊庞贝风格石化英雄雕像（`petrified_hero_0..4.glb`）、CPU 精雕月之女神（`moon_goddess_v4.glb`）配贴合式步摇流苏珠帘与伦勃朗人像着色、月神面雕与银青衣缘刺绣强化。

### 2.2 视觉分数演进（`gpt-6.3-astra` 多模态评审）

| 主视角（`1600×900` 无 HUD） | V4.5 | V5 | V5.1 | **V5.2 终版** | 关键改进验证 |
|---|---:|---:|---:|---:|---|
| `plaza.png` | 8.6 | 8.9 | 8.9 | **8.9** | 月池去除人工竖条，倒影清晰，池沿克制 |
| `street.png` | 8.5 | 8.7 | 8.7 | **8.9** | `P1.3 PASS`：前景积水呈现清晰黑曜石镜面与粗砺石板强对比 |
| `moon.png` | 8.4 | 8.5 | 8.5 | **8.5** | 有机破缺 22° 月晕 + 逆向飘云 + 清晰月海 |
| `palace.png` | 8.3 | 8.4 | 8.4 | **8.4** | 青绿斗拱、三层须弥座暗槽、飞檐冰凌与巨月叠影 |
| `hero_eclipse.png` | 8.0 | 8.4 | 8.4 | **8.4** | 铜红血月保留月海暗斑，赤红大气散射贯通全图 |
| `hero.png` | 7.8 | 8.2 | 8.4 | **8.4** | L2/L3 穿模黑条清零 + `P1.1 PASS` 远山水平条纹清零 |
| `overview.png` | — | 8.1 | 8.2 | **8.2** | 登月阶与月台轴线贯通，山体肌理自然 |
| `city.png` | 7.7 | 8.0 | 8.2 | **8.2** | `P1.2 PASS` 大运河重复斜向橙带清零 + 山体条纹清零 |
| **8 主视角均值** | **8.19** | **8.40** | **8.46** | **8.49 / 10** | **所有 P0 / P1 全部清零，WebGL 封板 `LOCKED`** |

*(辅助特写 V5 得分：`stairsBase 8.0`、`cu_lion 8.0`、`goddess 8.0`、`stairsMid 7.8`、`sanctum 7.6`、`goddessFace 7.5 [+0.6]`、`cu_foot 7.2 [+0.7]`。)*

### 2.3 `@critic` 实机性能与不变量验收表（`1600×900`, Apple M4）

- **Console 错误**：`0` | **加载 GLB**：`85` | **GPU 总显存**：`~914 MB`（GLB+2K 地形 `856.0 MB` + 3D GI `2.32 MiB` + Poly Haven 详情图 `~56 MB`，低于 `1,000 MB` 红线）
- **帧率与面数（`--perf`）**：
  - `hero`: **60 fps** (`202 calls, 2.95M tris`) | `street`: **60 fps** (`173 calls, 1.64M tris`) | `moon`: **60 fps** (`170 calls, 3.10M tris`) | `goddessFace`: **60 fps** (`96 calls, 2.19M tris`)
  - `overview`: **56 fps** (`203 calls, 2.95M tris`) | `plaza`: **52 fps** (`239 calls, 4.80M tris`) | `city`: **45 fps** (`216 calls, 3.18M tris`) | `stairsMid`: **45 fps** (`163 calls, 5.78M tris`)
- **玩法与热键**：登月阶 100% 沐月；晦城 `15/15 isMoonlit`（6/6 廊棚暗区 `false`、牌坊广场 `true`、8/8 月光柱 `true`）；`P`/`E`（血月全食暂停石化计时）/`T`/`M`/`H` 5/5 实测通过。

---

## 3. 五张 4K Cycles 收藏版海报终评（V6，`3840×2160`, 192 spp Metal GPU）

### 3.1 迭代评分与物理参数（`gpt-6.3-astra` Wave G1 → G2 → G3）

| 4K 海报文件 | 分辨率 / 体积 / 耗时 | Pass 1 (4K) | V6 (720p 门禁) | **V6 最终 4K** | 推荐 Steam / 作品集用途与构图安全区 |
|---|---|---:|---:|---:|---|
| [renders/plazaTele_4k.png](../renders/plazaTele_4k.png) | `3840×2160` · `10.4 MB` · `5m06s` | 9.0 | 9.4 | **`9.5 / 10`** | **Steam 主胶囊图（Main Capsule）**：保留巨月与大殿剪影，标题置于右上暗夜空 |
| [renders/hero_4k.png](../renders/hero_4k.png) | `3840×2160` · `10.1 MB` · `4m37s` | 8.5 | 9.1 | **`9.3 / 10`** | **Steam 商店页巨幅横幅（Hero Banner）**：保留天阶轴线与云海，文案置于右上星空 |
| [renders/street_4k.png](../renders/street_4k.png) | `3840×2160` · `9.3 MB` · `14m23s` | 7.2 | 9.0 | **`9.3 / 10`** | **核心叙事概念图（Narrative Key Art）**：+2.1 分跨越；保留斜射月光柱与朱漆灯笼廊道 |
| [renders/hero_eclipse_4k.png](../renders/hero_eclipse_4k.png) | `3840×2160` · `8.9 MB` · `4m08s` | — | 8.9 | **`9.2 / 10`** | **血月蚀限定活动头图（Eclipse Banner）**：保留铜红月海与血色云海，作为限定变体展示 |
| [renders/stairsMid_4k.png](../renders/stairsMid_4k.png) | `3840×2160` · `11.1 MB` · `3m19s` | 8.6 | 8.8 | **`9.1 / 10`** | **Steam 游戏库头图（Library Header）**：保护右下扣沿石手与 1,334 盏晦城灯火，标题置顶 |
| **5 张收藏版均值** | **总计 `49.8 MB` · `31m33s`** | **8.33** | **9.04** | **`9.28 / 10`** | **全套 5 张均突破 9.1 / 10，冷银 / 暖琥珀 / 铜红三原色叙事闭环** |

### 3.2 V6 关键 Look-Dev 突破（`tools/blender/render_poster.py`）
- **`plazaTele_4k`（9.0 → 9.5）**：`plazaTele` 专用克制琉璃瓦高光（`Roughness 0.235..0.405`, `Coat 0.29`）、压暗西侧游廊下檐白条、下压左侧两处平直着色远山尖峰（168 顶点），完整保留黑曜石镜面月池与飘落桂花。
- **`street_4k`（7.2 → 9.3，+2.1）**：基于实测 GLB 坐标架设 3 层前景伦勃朗布光（4 盏实用暖灯笼点光 + 3 盏定向掠射面光还原朱漆立柱/彩绘酒旗/木桶推车 + 2 盏低能上照光提亮油布棚纹理）；修复石板 Voronoi 尺度（`0.45 → 真实 ~24 cm 石板`）并与平法线镜面积水形成剧烈对比，最终按 `waveG2` 压暗人行道线性基色 `×0.78` 并柔化石缝。
- **`hero_4k`（8.5 → 9.3）**：斜率遮罩多尺度断层火山玄武岩微肌理 + `HeroGorgeBounce`（`95 kW`）打开月台下方悬崖峡谷纵深。
- **`stairsMid_4k`（8.6 → 9.1）**：全新实测 `cand_a6` 视角（`[-0.6, 242.4, -302.4] → [-42, 148, -55], fov 52`）让“最后一人”扣住月台边缘的石手、6 尊唐狮、牌坊与 1,334 盏晦城灯火同框，辅以 `LastOneGraniteBounce`（`16 W`）与花岗岩微粒凹凸（`Scale 38`）及南向大气深度梯度。
- **`hero_eclipse_4k`（NEW → 9.2）**：新增 `--eclipse` 血月蚀模式，月海对比度按 `waveG2` 压缩 `×0.72` 消除熔岩噪点，呈现真实天文学铜红全食、紫黑星空与血色云海。

---

## 4. 核心源码审计与 Three.js r188 WebGPU + TSL 迁移蓝图（Wave F + Wave H1）

### 4.1 WebGL2 生命周期与 Shader 边界审计
- **已在 V5.2 当场修复（`@plaza` `#213`）**：
  1. `src/fx/giProbes.js`：`dispose()` 增加 `onDispose` 解绑通知，确保在销毁 `Data3DTexture` 前先还原 `patina.js` 至 1×1×1 占位纹理，杜绝重载后采样悬空 GPU 纹理。
  2. `src/fx/patina.js`：原地修改 `mat.userData` 保持对象引用稳定，且仅在 `onBeforeCompile` 安装成功后写入 `__moonPatinaApplied = true`，并发扫描经由 `WeakMap` 去重。
  3. `src/fx/post.js`：保存并在 `dispose()` 移除 `petrify` 事件监听器；`render()` 的 `finally` 块恢复 `fsQuad.material`。
- **认证 CLEAN 的核心机制**：6 面 packed-Z `Data3DTexture` 寻址零串色、RGBA8 RGBM 配置规范、非均匀缩放法线逆平方列长变换正确、Three.js r188 GLSL3 `sampler2DShadow` 硬件深度比较合法、像素足迹 `dFdx/dFdy` 位于非发散控制流外、TAA 投影矩阵还原安全。
- **未来迭代建议（低优先级 P2，迁移 WebGPU 前优先顺手收尾）**：
  1. `src/fx/shaders.js` — **TRAA 天空像素重投影**：移动相机时对 `rawD >= 0.9995` 的天空像素使用纯旋转矩阵重投影（或平移时拒收历史），消除远空微弱视差拖影。
  2. `src/fx/shaders.js` — **Half-Res SSR 跨越天空样本保护**：用显式 `hasPrevFiniteSample` 布尔位替代 `previousDelta = -1.0`，避免射线擦过天空后误判深度穿越；在二分细化内显式校验 `midRayZ > 0`。
  3. `src/zones/city/textures.js` — **`cityEvalWetness` 雅可比行列式符号**：当前 `field / length(grad)` 对符号不敏感，若未来复用 `grad` 方向向量，建议保留 `safeDet` 符号并添加近奇异兜底。

### 4.2 Three.js r188 WebGPU + TSL 分阶段迁移路线（保留 WebGL2 回退）

1. **阶段 1 — `giProbes.js` → TSL `texture3D`**：保留现有 CPU 烘焙与 6 面 packed-Z `RGBA8 RGBM` 字节布局，通过 TSL 3D 采样节点复现三轴 `n*n` 加权解码（保持 `NoColorSpace` / 禁 mipmap / `ClampToEdge`）。
2. **阶段 2 — `patina.js` + `rockMaterial.js` + `city/textures.js` → `MeshStandardNodeMaterial`**：
   - 将 `city_wet_cobble_v52` 移植为 `Fn()` 节点图：基于 `dFdx(positionWorld.xz)` / `dFdy(positionWorld.xz)` 重建有符号积水距离，在 `core = smoothstep(0.45, 0.92, wet.y)` 区域压平法线至 `normalize(Ngeometric + rippleView)` 并混合黑曜石核心色。
   - 将 `rockMaterial` 像素足迹 LOD 直接写为 `const footprint = max(length(dFdx(positionWorld)), length(dFdy(positionWorld)))` 节点，在所有条件分支前求值。
3. **阶段 3 — `post.js` + `shaders.js` → `PostProcessing` + `pass()` MRT**：
   - 优先接入 r188 原生 `bloom()`、`traa()`（确认运动矢量/深度约定）与 `ssr()`（与当前半分辨率湿面 SSR 做 A/B 帧时与反射稳定性对比）。
   - 体积月光柱拆分为两段 TSL 后处理节点：比较深度纹理步进（`textureCompare` 18 步，显式验证 WebGPU 纹理原点与 NDC→UV 变换）+ 9-tap 深度双边模糊。
4. **验收门禁**：仅当 WebGPU 路径同时满足 60 fps 预算、窗口缩放/设备丢失恢复、视觉等价、`15/15` 晦城 `isMoonlit` 与 100% 登月阶沐月时，才将默认渲染器切换至 WebGPU。

---

## 5. `gpt-6.3-astra` 资源消耗总账

- **计费区间**：全程严格控制在 `<= 272,000` 标准输入档（单次最大 ~42.5k 输入 tokens），通过复用固定 `SYSTEM_PREFIX` 触发 `¥0.28 / 1M` 缓存读取，杜绝超档翻倍与无意义空耗。
- **全流程累计实耗（18 次多模态视觉评审 + 架构/Shader/Cycles 代码生成）**：**`¥10.26`**（由 ¥25 预算中精准投入，零密钥入库）。
- **核心产出归档（Artifact Scratch）**：`waveA`–`waveD4b`（V3→V5 架构与视觉迭代）、`waveE1a/b`–`waveE3`（V5→V5.2 终评封板）、`waveF` + `waveH1`（WebGL2 引擎审计与 WebGPU/TSL 蓝图）、`waveG1a/b`–`waveG3`（5 张 4K Cycles 海报重打光与终审）。
