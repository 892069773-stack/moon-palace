# 广寒 · 月下宫殿 (Moon Palace)

> **月照逾息 · 立化寒石** — An interactive Three.js r188 WebGL2 + Blender 5.2.1 Cycles nocturnal East-Asian architectural showcase.

🌐 **Live Demo (GitHub Pages)**: [https://892069773-stack.github.io/moon-palace/](https://892069773-stack.github.io/moon-palace/)

![广寒 · 月下宫殿](renders/plazaTele_4k.png)

---

## 世界观与场景构造

- **广寒宫 (`Palace`)**：高耸悬崖之巅的唐宋重檐琉璃大殿，三层白玉须弥座与浮雕龙纹御路、古唐青绿彩画斗拱、檐下冰凌与纱幔微动；大殿前立着冰清孤傲的**月之女神**（`moon_goddess_v5.glb`），殿内御座安坐**月神**。
- **月台广场 (`Moon Plaza`)**：空旷冷清的巨型石台，两列冷火铜灯对称绵延，黑曜石镜面月池倒映整座大殿与巨月，一株古月桂飘落碎花。
- **登月阶 (`The Great Stair`)**：64 米宽、400 级花岗岩通天巨阶直抵寒月，6 尊精雕唐代石狮镇守三级平台；**凡沐月光逾六十息者立化寒石**，石阶上密布形态狰狞的石化登阶者，而「最后一人」（`petrified_hero_0.glb`）在指尖扣住月台玉沿的刹那化作永恒石雕。
- **晦城 (`Hui-cheng`)**：深伏阶下的幽暗古都与城郊村舍，全城覆以油布廊棚躲避月光，仅有四道致命月光柱从破损廊棚斜射湿润石板路；披风居民挑着暖橘夜灯穿行于积水倒影之间。

---

## 交互控制

| 按键 / 控件 | 功能 |
|---|---|
| 鼠标拖拽 / 滚轮 | 自由环绕观察与缩放 |
| 右下视角栏 | 一键切换 `远望 / 晦城 / 牌坊 / 登月阶 / 月台 / 广寒宫 / 女神 / 月神 / 寒月` |
| `P` | **朝圣模式**：化身登阶者，暴露于月光下触发 60 秒渐进冰霜与石化倒计时 |
| `E` | **月蚀 · 血月降临**：切换铜红血月全食天象，全食期间自动暂停 60 秒石化倒计时 |
| `T` | 电影运镜自动巡游 |
| `M` | 空间月夜风声与古琴环境音效开关 |
| `H` | 隐藏 HUD 进入纯净赏景模式 |
| `流畅 / 均衡 / 极致` | 实时三档画质切换（默认 `均衡` 兼顾高帧率与高画质；支持 `?quality=smooth\|balanced\|ultra`） |

---

## 核心图形技术栈

- **实时渲染（Three.js r188 WebGL2）**：
  - 启动期 CPU 烘焙双区 3D 体素定向光照探针（`RGBA8 RGBM Data3DTexture`，`2.32 MiB`）
  - 世界空间风化、白霜与 7 套 Poly Haven CC0 实拍 PBR 纹理注入（`src/fx/patina.js`）
  - GLSL3 硬件深度阴影体积月光柱（`sampler2DShadow`）+ 8 帧 Halton TRAA + 半分辨率湿面积水 SSR + 3-Mip Bloom + Luma CAS
  - 全量 92 个 GLB 资产采用 Khronos `EXT_texture_webp` 压缩（`175 MB → 65 MB`）并配合 `renderer.compileAsync` 预热与月相加载幕布
- **离线电影级渲染（Blender 5.2.1 LTS Cycles Metal GPU + OIDN + AgX）**：
  - 全部 4K（`3840×2160`, `192 spp`）收藏级海报位于 [`renders/`](renders/) 目录

---

## 4K 收藏版海报一览（7 张全套 · 均分 9.20 / 10）

| 海报 | 评审得分 | 预览 |
|---|---:|---|
| 广寒宫月台镜池 (`plazaTele_4k`) | **9.5** | [renders/plazaTele_4k.png](renders/plazaTele_4k.png) |
| 巨月云海天阶 (`hero_4k`) | **9.3** | [renders/hero_4k.png](renders/hero_4k.png) |
| 晦城长街月光柱 (`street_4k`) | **9.3** | [renders/street_4k.png](renders/street_4k.png) |
| 登月阶·最后一人 V7 (`stairsMid_4k`) | **9.3** | [renders/stairsMid_4k.png](renders/stairsMid_4k.png) |
| 血月全食变体 (`hero_eclipse_4k`) | **9.2** | [renders/hero_eclipse_4k.png](renders/hero_eclipse_4k.png) |
| 广寒宫大殿叠月 (`palace_4k`) | **9.0** | [renders/palace_4k.png](renders/palace_4k.png) |
| 月之女神肖像 (`goddess_4k`) | **8.8** | [renders/goddess_4k.png](renders/goddess_4k.png) |

---

## 本地运行与构建

```bash
npm install
npm run dev      # 启动本地开发服务 http://127.0.0.1:5173/
npm run build    # 构建生产静态包到 dist/（兼容 GitHub Pages 相对路径）
npm run preview  # 本地预览生产构建
```

详见技术文档：[THREEJS_AAA_TECH_NOTES.md](docs/THREEJS_AAA_TECH_NOTES.md) · [V5_FINAL_AUDIT_REPORT.md](docs/V5_FINAL_AUDIT_REPORT.md) · [ASSET_SOURCES.md](docs/ASSET_SOURCES.md)
