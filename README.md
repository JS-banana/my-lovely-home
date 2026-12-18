<div align="center">

<img src="src/app/icon.svg" alt="" width="48" height="48" />

# 我的家 · My Lovely Home

把日子，慢慢住成家。在浏览器里走进三维小家，看看空间布局、家庭智能化与家庭网络的真实规划。

[在线参观](https://home.laifuyou.com) · [3D 参观](https://home.laifuyou.com/home-3d/) · [设计与规划](https://home.laifuyou.com/#planning) · [English README](README.en.md)

[![Verify](https://github.com/JS-banana/my-lovely-home/actions/workflows/verify.yml/badge.svg?branch=main)](https://github.com/JS-banana/my-lovely-home/actions/workflows/verify.yml) [![源码 MIT](https://img.shields.io/badge/%E6%BA%90%E7%A0%81-MIT-blue.svg)](LICENSE)

</div>

![My Lovely Home 首页全屋微缩插画（AI 氛围示意）：展示客厅、餐厨、主卧、次卧、书房与阳台的整体空间布局](public/artwork/home-miniature-2026-10-19.webp)

## 一分钟短片

https://github.com/user-attachments/assets/ed71df69-59d8-4668-8d42-7dbef15df35f

《回家这条线》：从一张深蓝色的管线图开始，地面、墙和家具一样样加上去，最后回到亮着灯的客厅。AI 生成短片，仅作氛围示意，画面细节与实际布置不完全一致。

## 站点亮点

- **走进三维小家**，从两侧或正上方看全屋，点房间聚焦，选「进入房间漫游」走进室内。拖动环视，点击地面或用 `WASD`、方向键和屏幕按钮移动。隐藏工具后按 `Esc` 恢复，镜头保持原位。
- **按类查看预埋管线**：在 3D 参观页切换到「看管线」，按弱电网络、开关灯控、插座供电与给排水筛选查看脱敏后的管线与功能点位。
- **图解三个生活专题**：[家庭办公与娱乐区](https://home.laifuyou.com/design/)、[家庭智能化](https://home.laifuyou.com/design/smart-home/)与[家庭网络](https://home.laifuyou.com/design/network/)均配有 SVG 核心思路图、要点笔记及分阶段设备清单。
- **轻巧静态、浅深主题**：基于 Next.js 静态导出与 Three.js 构建，支持浅色 / 深色主题切换，无需后端即可直接访问。

## 本地运行

需要 Node.js 22.23.1 与 pnpm 11.17.0。在仓库根目录运行以下命令启动本地预览：

```sh
pnpm install --frozen-lockfile
pnpm dev
```

打开 [http://localhost:5181](http://localhost:5181) 即可参观；运行 `pnpm verify` 可完成全量校验并输出静态站点到 `out/`。

## 项目结构

| 目录 | 职责 |
| :--- | :--- |
| [src/app](src/app/) | 首页、3D 参观页、三个专题页与 SVG 核心思路图 |
| [src/components](src/components/) | Three.js 场景绘制、3D 参观控制与基础界面组件 |
| [content](content/) | 脱敏后的三维户型数据与三篇公开专题正文 |
| [scripts](scripts/) | 公开边界校验与发布后 HTTP 检查脚本 |

## 反馈与许可

欢迎在 [Issues](https://github.com/JS-banana/my-lovely-home/issues) 交流空间布局、智能家居、家庭网络或 3D 实现；本仓库由私有主仓单向导出，想套用到自己家可直接 fork 后替换 `content/` 与 `public/artwork/`。

源码采用 [MIT](LICENSE) 许可证；`content/` 和 `public/artwork/` 的家庭展示内容另见 [CONTENT-LICENSE.md](CONTENT-LICENSE.md)。模型与管线为近似示意，插画为 AI 氛围示意，均不作施工、测量或现场依据。
