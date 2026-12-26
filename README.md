# 班级回忆册 · 材料与能源学院 2025级2班（星空放映厅）

把大学班级的照片做成一个能逛、能筛、能自动放映、能下载原图的**纯静态**回忆网站——沿用高中版（`../class-memory`）的「星空放映厅」暗夜电影风模板，**内容、仓库、部署完全独立**，两个站互不影响。

- **本期**：只有展示，没有后端、没有上传。
- **第二期（规划）**：接后端（CloudBase 云存储 + 云函数）开放上传，前端与数据模型按此预留。

## 线上地址

| 托管 | 地址 | 说明 |
|---|---|---|
| GitHub Pages | <https://hhb-gif.github.io/class-memory-uni/> | 仓库 <https://github.com/hhb-gif/class-memory-uni>（`main` 源码，`gh-pages` 是 `dist/` 构建产物）；国内较慢 |
| CloudBase 静态托管 | <https://class-memory-uni-class-aa-d7gkre89sf9834184.webapps.tcloudbase.com/> | 环境 `class-aa-d7gkre89sf9834184` 下独立应用 `class-memory-uni`（与班级管家的 `app`、高中版的 `class-memory` 并列，互不覆盖）；国内秒开，但默认域名在真实浏览器/微信可能弹访问提示或强制下载，绑备案域名后才适合直接发群 |

## 本地预览

```bash
npm run all      # 生成派生图 + 字体子集 + 构建 dist/
npm run serve    # http://127.0.0.1:4173
```

## 内容来源与取舍

- 来源：`E:\文件\二班相关\新建文件夹\照片`（59 张）——只取了这个「照片」子目录，没动旁边的 `assets/`（答辩 PPT 背景）、`output/`（PPT 渲染稿）、`创建手册照片/`（手册扫描页）、`新建文件夹/`（手册填写页扫描）。
- 59 张 = **29 张活动照 + 29 张荣誉证书 + 1 张隐藏**：
  - 课堂 12、班会与活动 8、运动 4、志愿 1、合影 4（含主图 `p01` 校门口「梦想在成电启航」合影）、荣誉 29；
  - 隐藏 1 张（`p59`，心得/名单汇总表，带同学姓名，不展示也不生成派生图）。
- 照片不配文字描述（沿用高中版决定）：卡片只显示 `NO.xx + 章节名`，`alt` 是构建生成的中性文本。
- **隐私提醒**：荣誉证书是同学个人的获奖证书扫描件，画面上有姓名。页面有 `noindex`，仓库/托管是链接可见；如果不想公开证书，把 `content/photos.json` 里 `honors` 章节条目的 `hidden` 改成 `true`（或删掉该章节）后重新构建即可。

## 目录结构

```
class-memory-uni/
├─ content/            # site.json（标题/班名/尾声文案）、chapters.json（6 个章节）、photos.json（59 条）
├─ raw/                # 从大学照片目录拷进来的 59 张原始文件（gitignored）
├─ assets/fonts/       # 裁剪后的 woff2（生成物，gitignored）
├─ vendor/             # 本地自托管：gsap / ScrollTrigger / Flip / lenis
├─ src/                # index.html 模板、css/main.css、js/app.js
├─ scripts/            # prepare_assets.py、subset_fonts.py、copy_vendor.mjs、build.mjs、serve.mjs
├─ tests/              # 内容/资产/构建 + Playwright 端到端（65 项）
├─ dist/               # 构建产物（gitignored）
└─ reports/screenshots/
```

## 常用命令

| 命令 | 作用 |
|---|---|
| `npm run assets` | 生成去 EXIF 原图（`dist/originals/`）与 480/960/1600 WebP、LQIP、`assets/photo-meta.json` |
| `npm run fonts` | 按当前文案/模板重新裁剪字体子集（改文案后必须重跑，`npm run all` 已含） |
| `npm run vendor` | 从全局 npm 重新拷贝 GSAP/Lenis |
| `npm run build` | 组装 `dist/index.html`、`dist/data/photos.js`，拷贝静态资源 |
| `npm run all` | `assets` → `fonts` → `build` |
| `npm run serve` | 预览 `dist/`（默认 4173 端口） |
| `npm test` | 跑全部 65 项测试 |

## 当前内容配置

- `site.json`：`class_name` 2025级2班、`year` 材料与能源学院、`issue` 回忆册 NO.02、主标题「聚材成器 / 蓄能远航」（班训）、副标题「—— 材能·青禾的一年」、`hero_photo` `p01`。
- `chapters.json`：`classroom 课堂` / `events 班会与活动` / `sports 运动` / `volunteer 志愿` / `group 合影` / `honors 荣誉`。
- 改标题、章节名、尾声文案、增删/隐藏照片的步骤与高中版一致：改 `content/*.json` → `npm run all` → `npm test`。新增照片直接把文件放进 `raw/` 并在 `photos.json` 追加一条（无需 `raw-meta.json`）。

## 设计与技术要点

- 与高中版同一套：暗夜星空 + 双层星点 + 胶片颗粒 + 放映机暖光束 + 倾斜封面照片；`prefers-reduced-motion` 全部降级；无 JS / vendor 被拦截时仍可用；无障碍与触摸目标同高中版。
- 与高中版的一处实现差异：筛选时把已展示的卡片标记为 `data-revealed`，滚动显现的 `ScrollTrigger.batch` 不再对它们二次淡入，避免筛选后和入场动画叠加闪烁（大学版 58 张、荣誉证书多，筛到「班会与活动」时暴露过这个问题）。

## 重新发布

**GitHub Pages**（本机 `github.com:443` 的 HTTPS 会被重置，`origin` 用 SSH，`~/.ssh/config` 已把 `github.com` 指向 `ssh.github.com:443`）：

```powershell
git push origin main
$tmp = Join-Path $env:TEMP "class-memory-uni-pages"
Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
Copy-Item -Recurse dist $tmp
git -C $tmp init -b gh-pages
git -C $tmp add -A
git -C $tmp -c user.name="hhb-gif" -c user.email="15293421255@163.com" commit -m "deploy: update site"
git -C $tmp push "git@github.com:hhb-gif/class-memory-uni.git" gh-pages:gh-pages --force
Remove-Item -Recurse -Force $tmp
```

**CloudBase**（只传 `dist/`，新版本自动成为 `class-memory-uni-002`…；不会碰同环境的 `app` 与高中版 `class-memory`）：

```powershell
$stage = Join-Path $env:TEMP "cm-uni-deploy"
Remove-Item -Recurse -Force $stage -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force $stage | Out-Null
Copy-Item -Recurse dist (Join-Path $stage "dist")
cmd /c "cd /d `"$stage`" && tcb app deploy class-memory-uni --env-id class-aa-d7gkre89sf9834184 --framework static --install-command `"`" --build-command `"`" --output-dir ./dist --deploy-path /"
Remove-Item -Recurse -Force $stage
```
