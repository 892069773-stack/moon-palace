# Three.js 浏览器 3A 级实时画质技术笔记（解剖 `norio/tokyo-platform`）

> 记录时间：2026-12-22  
> 参考标的：[Kōenji Station (`norio/tokyo-platform`)](https://github.com/norio/tokyo-platform)（MIT 开源，Three.js r187 WebGPU + TSL）  
> 核心结论：**浏览器 3A 写实感的决定因素不是 Blender 多边形数量，而是「离线路径追踪 3D 间接光照探针 + 真实扫描 PBR/KTX2 + 世界空间防重复做旧 + WebGPU 电影级后处理全链路 + 人眼视距微细节密度」。** `tokyo-platform` 全场景建筑/车站/电车/街道 **0 个 Blender GLB**，全靠 TypeScript 程序几何体 + 下列 7 项图形学工程实现虚幻 5 级观感。

---

## 一、核心渲染架构全景

```mermaid
flowchart LR
    subgraph Offline["离线构建阶段 (Build-Time)"]
        PH["Poly Haven CC0 真实扫描贴图 + 4K HDRI"] --> KTX["scripts/textures.py<br/>ISPC BC7/BC5/BC6H → .ktx2<br/>(Roughness/AO 打包进 Alpha)"]
        GEO["程序化建筑几何体"] --> BVH["three-mesh-bvh (SAH)"]
        BVH --> PT["scripts/bake.ts<br/>GPU 2-bounce 路径追踪<br/>384 rays × 6 faces/probe"]
        PT --> BIN["Data3DTexture 二进制体素场<br/>daylight.bin / afterlight.bin"]
    end

    subgraph Runtime["运行时渲染管线 (WebGPU + TSL)"]
        KTX --> MAT["MeshStandardNodeMaterial<br/>+ 世界空间三平面做旧 Patina"]
        BIN --> GI["自定义 PhysicalLightingModel<br/>6 面体素间接光取代平面 Ambient"]
        MAT --> SCENE["主渲染 RG11B10 HDR<br/>+ 8192×4096 深度专用阴影"]
        GI --> SCENE
        SCENE --> LINZ["共享 R32F LinearZ 线性深度"]
        LINZ --> AO["半分辨率双边深度 AO"]
        LINZ --> SHAFTS["1/4 分辨率 Shadow-Map 体积光"]
        LINZ --> SSR["SSR 屏幕空间反射 + 平面水面倒影"]
        AO --> COMP["8-Sample Halton TRAA<br/>(Catmull-Rom + YCoCg 方差裁剪)"]
        SHAFTS --> COMP
        SSR --> COMP
        COMP --> OUT["Tonemapping + 时空/奇观合成输出"]
    end
```

---

## 二、7 大核心图形学秘诀拆解

### 1. 离线 GPU 路径追踪「3D 间接光照探针场」（GI Probe Grid）——最关键的一招
- **痛点**：普通 Three.js 场景依赖 `AmbientLight` / `HemisphereLight` 或全局单一 PMREM，导致屋檐下、柱子背面、走廊内部全部发灰发平，既没有真实的地面反光，也没有天光遮蔽。
- **做法（`scripts/bake.ts` + `src/materials.ts`）**：
  1. 离线收集静态建筑的漫反射颜色与自发光面，构建 `three-mesh-bvh`（SAH 策略）。
  2. 用全屏 GPU Shader（`FullScreenQuad`）在 3D 规则体素网格（如 `32 × 12 × 224`，间距 `0.5m`）上，对每个体素向 6 个轴向（`+X/-X/+Y/-Y/+Z/-Z`）各发射 **384 条 2 次反弹路径追踪光线**，采样真实 HDRI 天空与自发光灯管。
  3. 导出为 HalfFloat 二进制 `daylight.bin` / `afterlight.bin`，运行时直接载入为 `THREE.Data3DTexture(data, cells.x * 6, cells.y, cells.z)`。
  4. 在自定义 `PhysicalLightingModel` 中跳过 PMREM 漫反射积分（`RadianceOnlyEnvironmentNode` 仅保留镜面反射），改用表面法线平方权重 $n_x^2, n_y^2, n_z^2$ 采样 6 面体素场，并沿法线外偏 `0.185m` 防止穿墙漏光：
     ```ts
     const n2 = n.mul(n)
     const qF = p.add(n.mul(0.185)).sub(gridMin).div(pitch)
     const radF = sampleF(fx).mul(n2.x).add(sampleF(fy).mul(n2.y)).add(sampleF(fz).mul(n2.z))
     ```
- **收益**：运行时**零光线追踪开销**（仅 3 次硬件 3D 纹理采样），却拥有接近 UE5 Lumen 的真实色彩溢色（Color Bleeding）与柔和空间遮蔽。

### 2. Poly Haven 真实摄影扫描 PBR + 硬件块压缩 KTX2（BC7/BC5/BC6H）
- **痛点**：程序噪点纹理缺乏真实物理微结构；未压缩 PNG 在浏览器解压为 RGBA8 后显存暴涨 4~6 倍，在 16GB 统一内存机器上极易吃爆 VRAM。
- **做法（`scripts/textures.py` + `CREDITS.md`）**：
  - 全部主力材质来自 **Poly Haven CC0** 真实摄影扫描（混凝土、磨损地砖、沥青、青苔、锈铁、林地落叶、4K PureSky HDRI）。
  - 离线用 `ispc_texcomp` 压缩为桌面 GPU 原生块格式，并打包成 `.ktx2`（运行时用 `gputex` / `ktx-parse` 直传显存，不经 CPU 解压）：
    - **Albedo + Roughness/AO**：合并进同一张 `BC7_SRGB_BLOCK`（Alpha 通道存线性 Roughness 或 AO，省掉一整张贴图与采样器）；
    - **Normal Map**：仅存 XY 双通道 `BC5_UNORM_BLOCK`（Shader 中用 $\sqrt{1 - x^2 - y^2}$ 重建 Z，精度远高于 JPEG/PNG 压缩）；
    - **HDRI 天空**：`BC6H_UFLOAT_BLOCK` 半浮点压缩，保留太阳高动态范围能量。
  - **严格线性空间 Mipmap**：生成每级 mip 前先 `sRGB → Linear` 平均后再转回 `sRGB`，同时保持 Alpha 通道与切线空间法线为纯线性，避免远景变暗发灰。

### 3. 世界空间三平面做旧混合（Patina & Macro Breakup）
- **痛点**：再好的平铺贴图铺在长阶梯、大广场或长站台上，一眼就能看出重复格纹。
- **做法（`src/patina.ts`）**：
  - 启动时生成一张 1024×1024 纹理 `decayMap`：R 通道存 8 阶低频风化噪点，G 通道存随机分叉裂纹（canvas 递归断裂路径），B 通道存白噪声。
  - 在世界空间按 `abs(normalWorldGeometry)` 做三平面投影，将基础材质与宏观裂纹、污渍、青苔、水渍/湿润边缘动态混合，同时调制 `roughness` 与微法线扰动。
  - **效果**：连续百米的石材/水泥地面没有两块完全相同，近看有细腻裂纹与粗糙度变化。

### 4. WebGPU + TSL 电影级后处理全链路（`src/optics.ts` + `src/ssr.ts`）
`tokyo-platform` 的画质干净度主要靠以下 5 个协同 Pass（全部围绕同一张共享深度构建）：

| 技术模块 | 核心实现细节 | 解决的视觉问题 |
|---|---|---|
| **共享线性深度 `linearZ`** | 每帧先将硬件深度解析为 `R32F` 线性视空间深度 `-p.z` | AO / SSR / 体积光 / TRAA / 运动模糊共享一次读取，避免重复反投影 |
| **8-Sample Halton TRAA** | 8 点 Halton(2,3) 亚像素抖动 + 3×3 最近深度速度膨胀 + 5-tap Catmull-Rom 历史采样 + Reinhard 映射下 YCoCg 方差裁剪 | 彻底消除栏杆、电线、阶梯踏步、远景瓦片的锯齿闪烁与摩尔纹（比 FXAA/SMAA 干净一个世代） |
| **Shadow-Map 体积光** | 1/4 分辨率在视空间沿射线步进采样太阳 `ShadowDepthTexture`，最后按 `linearZ` 做双边深度感知上采样 | 光柱真实被屋檐/栏杆/破洞遮挡切割，无穿帮、无边缘光晕 |
| **半分辨率双边 AO** | `aoRT` 存储 `[ao, linearZ]`，上采样时只混合深度相近的邻像素 | 墙脚/石阶接触面极度扎实，不漏白边、不出现高频条纹 |
| **深度专用阴影贴图** | `8192×4096` 仅分配 `DepthTexture`，`count: 0` 去掉无用 RGBA8 颜色附件（每个场景直省 **128 MiB** 显存） | 超锐利、无锯齿的斜射长投影，同时严控显存占用 |
| **RG11B10 HDR 缓冲** | 不需要 Alpha 的 HDR RT 全部用 `UnsignedInt101111Type`（32 bit/px）代替 `HalfFloat` RGBA（64 bit/px） | 显存带宽直接减半，MacBook / 笔记本高帧率稳跑 |

### 5. 物理级水体与反射（SSR + 平面反射双轨）
- 潮湿路面、金属护栏、车窗与积水轨道采用 **屏幕空间反射（SSR）+ 局部平面镜像（`reflectionView`）** 混合，并按粗糙度与菲涅尔角衰减。
- 积水带动态涟漪与岸边湿润渐变（`waterline.ts` + `ripples.ts`），把冷硬的几何体表面瞬间变“活”。

### 6. 极致的「强光比 + 冷暖冲突 + 动态视觉奇观」
- **光影纪律**：低角度斜射主光拉出横贯地面的修长锐影；高光沿护栏边缘拉出极亮 Rim Light；暗部冷蓝与受光面暖金形成强烈冷暖对撞。
- **奇观 Shader（`src/singularity.ts` + `src/chronology.ts`）**：
  - 用数学解析光线弯曲实现引力透镜黑洞与开普勒差速旋转吸积盘（$\omega \propto r^{-1.29}$）；
  - 按 `T` 键在屏幕空间推进一道时空波前（同时混合两套场景帧缓冲与色散边缘光），1 秒完成 2026 ↔ 2126 百年废墟切换。

### 7. 尺度聚焦与「1.6m 人眼视高」细节密度
- 高圆寺站把算力集中在约 `100m × 15m` 区域，视线所及充满厘米级叙事锚点（盲道、站牌、招牌、座椅、售货机、架空线、灯管、杂草）。
- **启示**：史诗级大场景（如 1.5 km 的《广寒 · 月下宫殿》）必须在**主相机路径与 1.6m 朝圣者视高附近**额外加密“厘米级近景细节”（石缝霜晶、碎石瓦砾、落桂花瓣、破布经幡、阶梯裂纹、水洼冰面），才能做到“远看史诗、近看写真”。

---

## 三、如何直接落地到《广寒 · 月下宫殿》（V3 跃迁路线图）

| 优先级 | 移植技术 | 具体落地点（16GB M4 友好） | 预期视觉提升 |
|---|---|---|---|
| **P0** | **Poly Haven CC0 扫描 PBR + 世界空间 Patina 做旧** | 替换 6 大面积核心材质：登月阶花岗岩、月台青石板、宫殿汉白玉/古木、悬崖玄武岩、晦城青瓦墙、夜空 4K HDRI；叠加世界空间霜裂纹 + 湿滑冰渍 + 苔藓 Shader | 立刻干掉“程序噪点/塑料感”，近景质感跃升两个档次 |
| **P0** | **真·Shadow-Map 体积月光柱（Volumetric Moon-Shafts）** | 替换或增强现有假光锥：用 1/4 分辨率 + 双边深度上采样，让月光真实穿透「晦城天棚破洞」「牌坊门洞」「宫殿廊柱」切割出立体光束 | 《广寒》“照月一分钟石化”核心设定的视觉灵魂直接封神 |
| **P1** | **离线 BVH 3D 间接光照探针烘焙（宫殿 + 晦城焦点区）** | 针对「大殿内外」与「晦城主街」各烘一套轻量 `Data3DTexture`（如 `24×10×64`，体素仅几百 KB），烘出挑灯暖光在暗墙/天棚底面的真实反弹 + 大殿月光冷反弹 | 彻底摆脱扁平 `AmbientLight`，晦城冷暖对比和宫殿斗拱立体感脱胎换骨 |
| **P1** | **8-Sample TRAA / 深度专用高分阴影 + 月台微霜镜面反射** | 给现有管线补上时域抗锯齿（根治 400 级石阶远处摩尔纹与宫殿屋檐锯齿），月台石板加入低粗糙度霜湿高光与更通透的月池反射 | 画面干净度对齐 `tokyo-platform` 与 Steam 3A 实机 |
| **P2** | **厘米级近景叙事加密 + 杀手级动态奇观** | 在阶梯/牌坊/晦城主街加密碎石、寒霜晶体、掉落灯笼残骸、风吹经幡；扩展「满月 ↔ 血月/月蚀」或「石化寒霜波前蔓延」一键奇观切换 | 第一人称朝圣体验与录屏传播度直接拉满 |

---

## 四、可复用检查清单（今后做任何 Three.js 写实项目）

1. **先定光源与 GI，再堆模型**：宁可建筑用干净的模块化几何体 + 烘焙 3D GI 探针，也不要堆千万面却用纯 `AmbientLight` 打平。
2. **主力大面积材质一律优先真实摄影扫描（Poly Haven / AmbientCG CC0）**，并用 KTX2（BC7/BC5/BC6H）控显存，Alpha 通道复用给 Roughness/AO。
3. **所有重复大表面必加世界空间低频 Breakup（Patina）**：裂纹 + 脏迹 + 粗糙度扰动，打破 UV 平铺感。
4. **阴影贴图禁用无用颜色附件**，高分辨率深度阴影 + 共享 `R32F` 线性深度供 AO / 体积光 / SSR / TAA 复用。
5. **抗锯齿优先 TAA/TRAA（带 YCoCg 方差裁剪）**，不要指望提高分辨率硬抗高频建筑线条闪烁。
6. **把 60% 的细节密度花在主镜头和 1.6m 人眼 15 米半径以内**。
