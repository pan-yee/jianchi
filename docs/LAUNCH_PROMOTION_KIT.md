# 《剑池灵阵 · Jianchi Spirit Forge TD》全平台发布与推广工具包

> 所有链接、截图、压缩包与文案均已与 `v1.0.1` 实机版本 100% 同步对齐，开箱即用。

---

## 一、全平台在线试玩入口与发行包总览

| 渠道 / 形态 | 状态 | 入口 / 产物 | 说明 |
| :--- | :---: | :--- | :--- |
| **Cloudflare Pages（主站 CDN）** | ✅ 已上线 | https://jianchi-3ar.pages.dev/ | 全球边缘加速，已配置 OG/Twitter 分享卡片、PWA `manifest.webmanifest`、`robots.txt`、`sitemap.xml` |
| **Cloudflare Workers（品牌域名）** | ✅ 已上线 | https://jianchi-spirit-forge.pan-yee.workers.dev/ | 品牌可读域名，透明边缘缓存，适合海外社媒、Show HN、Reddit 投放 |
| **GitHub Pages（开源镜像）** | ✅ 已上线 | https://pan-yee.github.io/jianchi/ | 稳定 HTTPS 镜像（`gh-pages` 分支已部署；仓库附带 `docs/github-pages-workflow.yml` CI 模板） |
| **GitHub Release（全平台包体）** | ✅ 已发布 | https://github.com/pan-yee/jianchi/releases/latest | 内含 `jianchi-web-v1.0.1.zip`、`jianchi-wechat-minigame-v1.0.1.zip`、`jianchi-press-kit-v1.0.1.zip` |
| **PWA 手机免下载安装** | ✅ 已就绪 | 手机 Safari / Chrome 打开主站 →「添加到主屏幕」 | 全屏独立窗口、青玉主题栏、原生竖屏/横屏双地图 |
| **itch.io HTML5 商店包** | 📦 待上传 | `release/jianchi-web-v1.0.1.zip` + `docs/media/itch-cover-630x500.png` | 根目录直出 `index.html` + 相对路径 `./assets/`，满足 itch.io 一键嵌入规范 |
| **微信小游戏零 DOM 包** | 📦 待提审 | `release/jianchi-wechat-minigame-v1.0.1.zip`（`dist-wechat/`） | 零 DOM 纯 Canvas（核心脚本 95.8 kB），可直接导入微信开发者工具上传体验版 |
| **Netlify** | ⚠️ 额度受限 | `https://jianchi-spirit-forge.netlify.app`（当前 404） | 账户 credit 超额导致部署被跳过，推广请**统一使用上方 Cloudflare / GitHub Pages 链接**，切勿外发 Netlify 链接 |

---

## 二、官方宣传图与实机截图清单（`docs/media/`）

| 文件名 | 尺寸 | 推荐用途 |
| :--- | :---: | :--- |
| `docs/media/og-social-1200x630.jpg` | `1200×630` | Open Graph / Twitter Card / TapTap 顶部头图 / 公众号与知乎文章封面 |
| `docs/media/itch-cover-630x500.png` | `630×500` | itch.io 官方标准封面图 / 4399 / Poki 缩略图 |
| `docs/media/screenshot-title-desktop.png` | `1280×720` | 商店图 1：江南青玉主界面与章节选择 |
| `docs/media/screenshot-battle-desktop.png` | `1280×720` | 商店图 2：桌面大视野主战场 + 三流派灵塔布阵 |
| `docs/media/screenshot-feellab-desktop.png` | `1280×720` | 商店图 3：战中 `F2` 实时手感实验室（FeelLab）差异化卖点 |
| `docs/media/screenshot-mobile-portrait.png` | `780×1688` (2x) | 商店图 4：手机竖屏原生纵深地图 + 单手拇指操控 |
| `docs/media/screenshot-mobile-landscape.png` | `1688×780` (2x) | 商店图 5：手机横屏拓扑无缝切换展示 |

---

## 三、第三方游戏商店一键上架指引

### 1. itch.io（海外独立游戏首选，5 分钟完成上线）

1. 登录 [itch.io/game/new](https://itch.io/game/new) 创建新项目：
   - **Title**: `Jianchi Spirit Forge TD (剑池灵阵)`
   - **Project URL**: `jianchi-spirit-forge-td`
   - **Classification**: `Game`
   - **Kind of project**: `HTML`
   - **Pricing**: `$0 or donate`（免费 + 玩家打赏）
2. **Uploads**：上传 `release/jianchi-web-v1.0.1.zip`，勾选 **`This file will be played in the browser`**。
3. **Embed Options**：
   - Viewport dimensions: **`1280 × 720`**
   - 勾选 **`Mobile friendly`**、**`Automatically start on page load`**、**`Fullscreen button`**
4. **Cover Image**：上传 `docs/media/itch-cover-630x500.png`；**Screenshots** 上传全部 5 张实机截图。
5. **Genre & Tags**:
   - Genre: `Strategy`
   - Tags: `tower-defense`, `merge`, `action`, `html5`, `chinese`, `indie`, `mobile-friendly`, `boss-battle`, `replay`, `casual`
6. **Description（直接复制粘贴）**：

```markdown
**Jianchi Spirit Forge TD (剑池灵阵)** is a Jiangnan jade-ink **Action + Merge Tower Defense** playable instantly in desktop and mobile browsers — zero download required.

### ✨ Why Play?
- **Action Meets Merge TD**: Pilot your swordmaster (`WASD` / virtual joystick), trigger 110ms coyote-time dashes (`Space`) with invulnerability frames, interrupt charging Boss shields (`J` / Right-Click), and drag matching sword towers to merge and evolve.
- **3 Mechanism-Changing Doctrines**:
  - ❄️ **Frost (青霜)** — Chill into shattering AoE ice bursts
  - 🔥 **Flame (赤霄)** — Spreading burn chain explosions & Phoenix volley
  - ⚡ **Thunder (紫电)** — Chain lightning, dash-charged strikes & 4-tower high-voltage grid
  - Earn **Focus Tokens (定系令)** via skillful dodges & shield breaks to forge your exact doctrine with zero RNG frustration!
- **Live FeelLab Tuner (`F2`)**: Open the built-in physics & game-feel laboratory mid-battle to tune acceleration, reverse braking, input buffer, coyote window, hitstop, screen shake, and `0.35x` slow-motion live!
- **True Dual-Orientation Topologies**: 3 hand-crafted chapters (*Lotus Bridge*, *Twin-Bridge Gorge*, *Four-Gate Sword Tomb*) with distinct Bosses — each built with separate native **Landscape (1000×620)** and **Portrait (620×920)** maps.
- **60Hz Deterministic Replay Verification**: Every run re-simulates its recorded input tape to stamp a `REPLAY VERIFIED` hash on your shareable battle report poster.

### 🎮 Controls
- **PC**: `WASD` Move · `Space` Dash · `J` / Right-Click Shield Breaker · Drag towers to Merge · `F2` FeelLab
- **Mobile**: Touch anywhere to move · Double-tap to Dash · Drag towers with auto anti-thumb offset
```

### 2. 微信小游戏 & 抖音小游戏提审清查

- **包体位置**：解压 `release/jianchi-wechat-minigame-v1.0.1.zip`（或直接使用仓库 `dist-wechat/`）。
- **导入步骤**：打开微信开发者工具 → 导入项目 → 目录选 `dist-wechat/` → 将 `project.config.json` 中的 `appid` 替换为你的正式 AppID → 真机预览 → 上传体验版并提交审核。
- **合规要点**（详见 `docs/WECHAT_MINI_GAME_GUIDE.md`）：
  - 类目选择：**休闲 → 轻策略 / 合成塔防**；
  - 纯本地单机存储（零违规外连上报）；
  - 提审素材直接采用 `docs/media/` 的真实竖屏截图（`screenshot-mobile-portrait.png`）与横幅（`og-social-1200x630.jpg`）。

### 3. TapTap / 好游快爆 / CrazyGames / Poki

- **TapTap / 好游快爆**：创建「网页试玩 / 独立游戏」条目，填入主试玩链接 `https://jianchi-3ar.pages.dev/`，头图上传 `og-social-1200x630.jpg`，实机图上传 5 张截图，并附下方「开发者的话」。
- **CrazyGames / Poki**：可直接在开发者后台提交 HTML5 包体 `release/jianchi-web-v1.0.1.zip` 进行初审（已满足纯前端零外部阻塞、秒开、自适应横竖屏与移动端触控热区要求）。

---

## 四、全平台爆款推广文案矩阵（直接复制即可发布）

### 1. 小红书 / 抖音图文（种草吸睛向）

**配图顺序**：① `og-social-1200x630.jpg`（首图封面） ② `screenshot-battle-desktop.png` ③ `screenshot-mobile-portrait.png` ④ `screenshot-feellab-desktop.png`

**标题备选（3 选 1）**：
- `做了一款江南青玉国风合成动作塔防！手机浏览器点开即玩✨`
- `把动作闪避+合成塔防缝在一起，居然意外上头？！零下载免费玩`
- `独立游戏自荐｜国风小剑仙御剑守阵，手机竖屏横屏居然是两套地图！`

**正文**：
```text
最近做完了一款江南青玉国风的小游戏——《剑池灵阵》，不用下载、没有广告弹窗、手机和电脑浏览器点开就能直接玩！

做的时候最执着的三件事：
1️⃣ 不想做“挂机看戏”的纯数值塔防：你可以自己操控小剑仙走位、极限瞬步躲红圈，Boss 举盾蓄力时冲上去一记「破招斩」直接打断易伤，还能白嫖「定系令」定向铸塔，告别抽卡非酋卡手！
2️⃣ 三套肉眼可见的剑道流派：青霜碎冰清屏 / 赤霄传薪连爆 / 紫电四塔雷网，同阶拖拽合成就能升级质变。
3️⃣ 给手机做了真正的竖屏专属地图：不是把横屏硬压扁留黑边，而是三章每一关都手写了横屏+竖屏两套地形！

甚至偷偷塞了一个「F2 手感实验室」，打到一半可以自己调冲刺速度、顿帧时长、开 0.35 倍慢放看打击感哈哈哈哈。

🎮 免费在线试玩（电脑/手机直达）：
https://jianchi-3ar.pages.dev/
（备用镜像：https://jianchi-spirit-forge.pan-yee.workers.dev/）

打完结算页还能一键生成带校验码的战报海报，欢迎大家来评论区晒分挑刺，我会一条条看并继续迭代！

#独立游戏 #国风游戏 #塔防游戏 #摸鱼小游戏 #休闲游戏推荐 #网页游戏 #游戏开发 #合成塔防
```

---

### 2. B站动态 & 30 秒实机演示视频脚本

**B站动态文案**：
```text
历时打磨的江南青玉国风休闲合成动作塔防《剑池灵阵》正式开放全平台免费试玩啦！
电脑/手机浏览器点开即玩，无需下载，还同步打好了微信小游戏零 DOM 包体。

✨ 核心亮点：
- 动作 × 合成塔防：手操瞬步躲红圈 + 破招斩打断 Boss 蓄力护盾，拿「定系令」定向合成
- 青霜碎冰 / 赤霄连爆 / 紫电雷网三大质变流派 + 三章不同地形拓扑与专属 Boss
- 内置实时手感实验室（按 F2）：10+ 项动作手感参数战中实时拖动 + 0.35x 慢放对比
- 60Hz 确定性重演核验：结算战报自动重跑指令流盖章 REPLAY VERIFIED

▶ 立即试玩：https://jianchi-3ar.pages.dev/
▶ 开源仓库 & 发行包：https://github.com/pan-yee/jianchi

欢迎各位剑主来通关第 3 章「四门剑冢」，把你的 REPLAY VERIFIED 战报图甩在评论区！
```

**30 秒高完播短视频分镜脚本（适合 B站 / 抖音 / 视频号 / YouTube Shorts）**：
- **0–3s（强视觉钩子）**：封面无缝切入实机满屏青霜碎冰+紫电雷网连爆，字幕大字弹出：**「点开浏览器就能玩的国风动作塔防，核心代码竟然只有 41KB？！」**
- **3–10s（手操破招高光）**：展示 Boss 举盾红圈预警 → 小剑仙极限瞬步触发慢动作闪避 → 贴脸一记「破招斩」碎盾 + 屏幕震动顿帧。字幕：**「拒绝无脑挂机：极限闪避 + 破招打断拿定系令！」**
- **10–18s（拖拽合成 & 手机横竖屏切换）**：展示拖拽两座同阶塔合成高阶灵塔，再现场把窗口从横屏拉成手机竖屏，地图瞬间丝滑重排为纵深曲桥。字幕：**「三章六套原生拓扑，横屏竖屏都是完整地图！」**
- **18–25s（FeelLab 差异化黑科技）**：按下 `F2` 呼出 FeelLab，开启 `0.35x` 慢放并拉高「破招顿帧」和「冲刺速度」对比打击感。字幕：**「甚至内置了手感实验室，打击感让你自己调！」**
- **25–30s（行动号召）**：弹出 `REPLAY VERIFIED` 战报海报 + 网址 `jianchi-3ar.pages.dev`。字幕：**「免费零下载，简介/评论区点开即玩！」**

---

### 3. TapTap / 好游快爆「开发者的话」

```text
大家好，我是《剑池灵阵》的开发者。

做这款游戏的初衷很简单：市面上的轻度合成塔防大多玩到第 3 分钟就变成了“纯拼随机抽卡+看数值条对撞”，而传统硬核动作塔防在手机上又门槛太高。

所以我们尝试做了一次“窄而深”的融合：
1. **把操作感做实**：为小剑仙写了独立加减速曲线、反向急停倍率、130ms 输入缓冲和 110ms 闪避土狼窗，哪怕在手机竖屏单手操作也能打出干脆的极限闪避与破招打断。不信的话，战中点右上角滑块（PC 按 F2）打开「手感实验室」，每一项参数都对你完全透明，可以随时开 0.35x 慢放检验。
2. **把随机焦虑交给手操解法**：闪避红圈和打断 Boss 护盾会掉落「定系令」，让你免费定向铸造青霜、赤霄或紫电剑塔，用操作换取构筑确定性。
3. **拒绝换皮复读**：三章关卡（青莲曲桥 / 双桥锁蛟 / 四门剑冢）不仅拥有截然不同的空间拓扑和专属 Boss，还分别为横屏和竖屏制作了独立地图。

当前版本已开放全端网页免费试玩（无内购、无广告弹窗），且代码全部开源。欢迎大家试玩并提出任何关于关卡节奏、流派平衡或手感的建议！
```

---

### 4. V2EX / 掘金 / 知乎（开发者社区 & 技术复盘向）

**标题**：`开源了一款江南国风合成动作塔防《剑池灵阵》：41KB 核心、同仓零 DOM 适配微信小游戏、60Hz 确定性重演 + 实时手感实验室`

**正文**：
```markdown
分享一个刚完成全平台发布的 TypeScript + HTML5 Canvas 独立小游戏项目 —— **《剑池灵阵 · Jianchi Spirit Forge TD》**。

- 🌐 **在线即玩（Cloudflare CDN）**：https://jianchi-3ar.pages.dev/
- 🌐 **Cloudflare Edge 镜像**：https://jianchi-spirit-forge.pan-yee.workers.dev/
- 💻 **GitHub 开源仓库**：https://github.com/pan-yee/jianchi

### 工程上最值得聊的 4 个设计

1. **一套代码同仓覆盖 Web / PWA / 微信小游戏零 DOM**
   - `src/core/` 100% 平台无关，零 `window` / `document` 依赖；
   - 通过 `esbuild` 独立编译 `src/wechatMain.ts` 为纯 Canvas CommonJS 包（约 95.8 kB），并在构建脚本与 Vitest VM 沙箱测试中强制断言零 `getElementById` / `querySelector`，直接导入微信开发者工具即可运行。
2. **60Hz 固定步长与确定性重演核验（含局中旋转屏幕！）**
   - 所有移动、合塔、铸剑、横竖屏拓扑切换、甚至 FeelLab 调参都以事件帧记录到输入带中；
   - 结算时引擎在无渲染状态下重新模拟整局输入带，比对得分与状态哈希，验证通过才在战报海报上盖章 `REPLAY VERIFIED`。自动化回归测试覆盖了 12/12 旋转重演一致性校验。
3. **原生横竖屏双拓扑地图**
   - 很多 H5 游戏竖屏只是等比缩小加黑边；我们在三章关卡中分别为横屏（`1000×620`）与竖屏（`620×920`）设计了原生路径、塔位与灵泉碑布局，且旋转屏幕时实时映射塔位与实体状态不断局。
4. **内置实时手感实验室（FeelLab）**
   - 战中按 `F2` 可实时热调加减速、反向急停倍率、130ms 输入缓冲、110ms 土狼窗、分级顿帧、震屏倍率，并支持 `0.35x` 慢放逐帧观察受击反馈。

目前 Web 端、PWA、GitHub Releases（含 itch.io Web 包与微信小游戏包）均已上线，欢迎 Star、试玩和交流技术细节！
```

---

### 5. Reddit (`r/WebGames`, `r/indiegaming`, `r/TowerDefense`) 英文首发帖

**Title**: `[Playable in Browser] Jianchi Spirit Forge TD — A Jiangnan-ink Action Merge Tower Defense with a live F2 Game-Feel Lab & 60Hz Deterministic Replay Verification`

**Body**:
```markdown
Hey everyone! I just released **Jianchi Spirit Forge TD**, a free browser-based **Action + Merge Tower Defense** with a Jiangnan jade-ink aesthetic (zero download, desktop & mobile friendly).

▶ **Play instantly**: https://jianchi-spirit-forge.pan-yee.workers.dev/  
*(Mirror: https://jianchi-3ar.pages.dev/ · Source: https://github.com/pan-yee/jianchi)*

### What makes it different?
- **Active Hero + Merge TD**: You don't just sit and watch — move your swordmaster (`WASD`), coyote-time dash (`Space`) through danger zones, and interrupt charging Boss shields (`J` / Right-Click) to earn **Focus Tokens** that let you deterministically forge the exact elemental tower you need.
- **3 Mechanism-Changing Doctrines**: Frost (shatter bursts), Flame (chain-spread ignition + Phoenix volley), and Thunder (chain arcs + dash-charged strikes & 4-tower high-voltage grid).
- **Live FeelLab (`F2`)**: Curious how hitstop, reverse-braking, input buffering, or coyote time change game feel? Press `F2` mid-battle to tweak 10+ physics/feel sliders and toggle `0.35x` slow-motion live.
- **True Landscape & Portrait Maps**: Play on desktop (`1000×620`) or rotate to phone portrait (`620×920`) — each of the 3 chapters has native dual-orientation map topologies.
- **60Hz Deterministic Replay Verification**: Every run replays its recorded input tape on finish to stamp a `REPLAY VERIFIED` hash on your shareable battle poster.

Would love any feedback on difficulty pacing, doctrine balance, or feel presets!
```

---

### 6. Hacker News (`Show HN`) 英文首发帖

**Title**: `Show HN: Jianchi Spirit Forge TD – 41KB HTML5 Action Merge TD with Live FeelLab and 60Hz Replay Verification`

**URL**: `https://jianchi-spirit-forge.pan-yee.workers.dev/`

**First Comment**:
```text
Hi HN! I built Jianchi Spirit Forge TD as a zero-dependency TypeScript + HTML5 Canvas action merge tower defense (~41KB gzipped JS) that runs identically across desktop web, mobile portrait/landscape PWAs, and a zero-DOM WeChat Mini Game canvas runtime from a single codebase.

A few technical details that might be interesting to folks here:
1. Deterministic 60Hz simulation & replay verification: Every input — movement, tower merges, orientation switches, and even live FeelLab slider edits — is recorded onto a fixed-step tape. On run completion, the headless core re-simulates the entire run to verify the score hash before stamping "REPLAY VERIFIED" on the generated poster.
2. Live FeelLab (press F2 in-game): Exposes acceleration/deceleration curves, reverse-brake multiplier, 130ms input buffer, 110ms dodge coyote window, hitstop frames, and a 0.35x slow-motion toggle while playing.
3. Native dual-orientation topologies: Rotating between landscape and portrait dynamically remaps towers and entities onto a separate hand-authored map topology rather than letterboxing.

Playable instantly at the link above, and the full source + 19 Vitest regression tests (including 12 rotation-replay determinism checks and a zero-DOM VM boot test) are at https://github.com/pan-yee/jianchi. Happy to answer questions or hear feedback!
```

---

### 7. X (Twitter) 英文 / 双语首发 Thread

**Tweet 1（附 `og-social-1200x630.jpg` + `screenshot-battle-desktop.png`）**：
```text
I just shipped Jianchi Spirit Forge TD (剑池灵阵) — a Jiangnan jade-ink Action Merge Tower Defense playable right in your browser (desktop + mobile, zero download, 41KB core)! ⚔️🏯

▶ Play free: https://jianchi-spirit-forge.pan-yee.workers.dev/

• Active dash & boss shield-break
• 3 doctrine synergies (Frost / Flame / Thunder)
• Press F2 for a live Game-Feel Lab + 0.35x slow-mo
• 60Hz deterministic REPLAY VERIFIED posters

#indiedev #gamedev #html5 #towerdefense
```

**Tweet 2（附 `screenshot-feellab-desktop.png` + `screenshot-mobile-portrait.png`）**：
```text
Two nerdy details I'm proud of:
1) Rotate your phone and it switches to a genuinely separate hand-crafted portrait map topology (no ugly letterboxing) while preserving your run.
2) Every run re-simulates its 60Hz input tape to verify your score hash.

Open source + release builds: https://github.com/pan-yee/jianchi
```

---

### 8. 微信群 / 朋友圈裂变短文案

```text
刚把《剑池灵阵》全平台上线了！江南青玉国风的休闲合成动作塔防，手机点开链接直接竖屏开玩（不用下 App、没广告），还能按滑块自己调打击手感。
我刚打通青莲曲桥拿了 REPLAY VERIFIED 战报，来试试你第 1 局能打多少分👇
https://jianchi-3ar.pages.dev/
```
