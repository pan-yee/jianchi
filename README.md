# 剑池灵阵 · Jianchi Spirit Forge TD

<p align="center">
  <img src="./docs/media/og-social-1200x630.jpg" alt="剑池灵阵 Jianchi Spirit Forge TD Banner" width="100%" />
</p>

<p align="center">
  <a href="https://jianchi-3ar.pages.dev/"><strong>▶ 立即在线试玩 · Play Now (Cloudflare Pages)</strong></a>
  &nbsp;·&nbsp;
  <a href="https://jianchi-spirit-forge.pan-yee.workers.dev/"><strong>▶ Cloudflare Edge 品牌域名</strong></a>
  &nbsp;·&nbsp;
  <a href="https://pan-yee.github.io/jianchi/"><strong>▶ GitHub Pages 镜像</strong></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/pan-yee/jianchi/releases/latest"><strong>📦 下载全平台发布包</strong></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Play-Instant%20Browser%20HTML5-0f766e?style=flat-square" alt="Instant Browser Play" />
  <img src="https://img.shields.io/badge/Codex%20Audit-9.1%20%2F%2010.0-d97706?style=flat-square" alt="Codex 9.1/10" />
  <img src="https://img.shields.io/badge/Tests-19%20Passed-16a34a?style=flat-square" alt="19 Tests Passed" />
  <img src="https://img.shields.io/badge/WeChat%20MiniGame-Zero--DOM%20Canvas-07c160?style=flat-square" alt="WeChat Zero-DOM" />
  <img src="https://img.shields.io/badge/PWA-Mobile%20Ready-2563eb?style=flat-square" alt="PWA Ready" />
</p>

> **江南青玉国风 · 休闲合成动作塔防**（PC / 手机横竖屏双拓扑 / 微信小游戏零 DOM 同仓适配）  
> **Jiangnan Jade-Ink Action Merge Tower Defense** — Instant-play in any desktop or mobile browser, zero download, built-in real-time FeelLab physics tuner (`F2`), and 60Hz deterministic replay verification.

---

## 🎮 实机画面 · Live Screenshots

| 桌面主战场（1280×720） | 战中 FeelLab 实时手感实验室（按 `F2`） |
| :---: | :---: |
| <img src="./docs/media/screenshot-battle-desktop.png" alt="Desktop Battle" width="460" /> | <img src="./docs/media/screenshot-feellab-desktop.png" alt="FeelLab Live Tuner" width="460" /> |

| 手机竖屏原生纵深地图（390×844） | 手机横屏双拓扑切换（844×390） |
| :---: | :---: |
| <img src="./docs/media/screenshot-mobile-portrait.png" alt="Mobile Portrait" height="320" /> | <img src="./docs/media/screenshot-mobile-landscape.png" alt="Mobile Landscape" width="460" /> |

---

## ✨ 核心特性 · Key Features

- **极致操控感与实时手感实验室（FeelLab）**：独立加减速曲线、反向急停倍率、130ms 输入缓冲、110ms 极限闪避土狼窗、瞬步取消破招后摇、分级顿帧、衰减震屏、镜头前瞻与弹簧形变；战中按 `F2` 或点击右上角调参图标即可实时微调 10+ 项核心手感参数，并一键开启 `0.35x` 慢放对比。
- **三大机制质变剑道流派（3 Build Doctrines）**：
  - **青霜（Frost）**：霜冻减速 → 碎冰爆裂清屏
  - **赤霄（Flame）**：灼烧传薪连爆 → 火凤齐鸣爆发
  - **紫电（Thunder）**：链雷传导 → 冲刺蓄电落雷 & 四塔高压雷网
  - 配合手操闪避/破招获取「**定系令**」，零加价定向铸剑、告别纯随机卡手。
- **三章差异化空间拓扑 × 原生横竖屏双地图**：第 1 章「青莲曲桥」、第 2 章「双桥锁蛟」、第 3 章「四门剑冢」均内置独立的横屏（`1000×620`）与竖屏（`620×920`）双套地图拓扑，配备三章专属 Boss（墨煞剑将 / 赤羽妖尊 / 镇池玄蛟）与护盾蓄力破招机制。
- **60Hz 确定性重演核验 & 社交战报海报**：固定步长记录完整操作指令流（含横竖屏切换与 FeelLab 调参），结算自动重演校验并生成带 `REPLAY VERIFIED` 核验码的高清战报海报。
- **同仓多端 + 微信小游戏零 DOM 打包**：`src/core/` 100% 平台无关；`npm run build:wechat` 一键编译独立纯 Canvas 微信小游戏包 `dist-wechat/`（约 96 kB 核心脚本），直接导入微信开发者工具。

---

## 🌐 English Overview

**Jianchi Spirit Forge TD** is a Jiangnan jade-ink **Action + Merge Tower Defense** built with TypeScript & HTML5 Canvas (41 kB gzipped core):

- **Play Instantly (Zero Download)**: [Cloudflare Pages](https://jianchi-3ar.pages.dev/) · [GitHub Pages](https://pan-yee.github.io/jianchi/)
- **Action Meets Merge TD**: Move your swordmaster (`WASD`), execute coyote-time dashes (`Space`) with invulnerability frames, interrupt Boss shields (`J` / Right-Click), drag identical towers to merge & evolve, and earn Focus Tokens for deterministic forging.
- **Built-in FeelLab (`F2`)**: Tune acceleration, braking, input buffer, coyote window, hitstop, screen shake, and toggle `0.35x` slow-motion live during combat.
- **True Dual-Orientation Maps**: Rotating between desktop/landscape (`1000×620`) and mobile portrait (`620×920`) switches to a native hand-crafted map topology on the fly without losing game state.
- **60Hz Deterministic Replay Verification**: Every finished run re-simulates its recorded input tape to stamp a `REPLAY VERIFIED` hash on the shareable battle poster.

---

## 🚀 全平台发布与推广文档 · Publishing & Promotion Docs

- **微信小游戏零 DOM 适配与提审指南**：[docs/WECHAT_MINI_GAME_GUIDE.md](./docs/WECHAT_MINI_GAME_GUIDE.md)
- **全平台商店上架 & 国内外社媒推广素材包**：[docs/LAUNCH_PROMOTION_KIT.md](./docs/LAUNCH_PROMOTION_KIT.md)
- **官方宣传图与实机截图素材目录**：[docs/media/](./docs/media/)（含 `630×500` itch.io 封面、`1200×630` 社交分享横幅与多端高清截图）

---

## 🛠 本地开发与构建 · Development

```bash
npm install
npm run dev          # 本地开发服务器 (http://127.0.0.1:5173)
npm test             # 运行全部 19 项回归测试（含 12/12 旋转重演 + 微信零 DOM VM 启动测试）
npm run build        # 生产 Web / PWA / itch.io 构建 (dist/)
npm run build:wechat # 微信小游戏零 DOM 构建 (dist-wechat/)
```
