# xhs-fat-publisher

附带 Node.js 脚本的小红书图文准备 Skill：整理发布包，复用登录态，上传图片并填写标题、正文，**停在发布前，由人检查并点击发布**。MIT 开源。

完整教程：[小红书自动发布教程：从素材到待发布图文](https://lianmin.pages.dev/blog/xiaohongshu-draft-automation/)。

## 安装

准备 Node.js、npm、Git，以下命令在仓库目录执行：

```sh
git clone https://github.com/Lianminx/xhs-fat-publisher.git
cd xhs-fat-publisher
npm ci
npx playwright install chromium
node scripts/xhs_fat_publisher.js doctor
node scripts/xhs_fat_publisher.js init
node scripts/xhs_fat_publisher.js open-login --keep-open
```

在弹出的浏览器中登录，然后关闭该浏览器，再运行 `prepare`。不要让两个进程同时使用同一 profile。`doctor` 的 `ok: true` 不等于已登录；检查 `playwrightInstalled`，浏览器安装与登录需另外确认。

## 本地演示

```sh
node scripts/xhs_fat_publisher.js build --source-file assets/sample-input.md --output-dir ./out/demo
node scripts/xhs_fat_publisher.js validate --package-dir ./out/demo
```

此例生成 **1080×1440 纯色占位图**，仅验证文件流程。不要直接用于正式发布。脚本不调用大模型改写文章，也不生成带文字的知识卡片。

## 正式素材

先由你或 Agent 写好 UTF-8 正文 `input/post.md`，把审核过的 PNG/JPG/JPEG/WebP 图片放入 `input/images/`，建议按 `01-cover.png`、`02-steps.png` 命名。只使用你有权使用的素材。

```sh
node scripts/xhs_fat_publisher.js build --source-file input/post.md --image-dir input/images --output-dir ./out/post
node scripts/xhs_fat_publisher.js validate --package-dir ./out/post
```

检查 `out/post/content.md` 的推荐标题、正文、标签、图片。发布使用第一个标题候选，直接编辑它即可。正文会保留源文件 Markdown 文本，脚本不会精修或移除所有标记。对照缩略图确认图片顺序。

完成视觉检查后运行：

```sh
node scripts/xhs_fat_publisher.js prepare --package-dir ./out/post --keep-open
```

它会上传文件、填充页面并保持浏览器打开。人工检查账号、图片、标题、正文、话题、可见范围后发布。填充成功不代表平台已持久保存草稿或已经发布。

## Agent 使用

将整个仓库放入 Agent 支持的 Skill 目录，或明确让 Agent 读取 `SKILL.md`。示例：

> 读取 xhs-fat-publisher/SKILL.md。把 input/post.md 和 input/images 的正式图片整理到 out/post，检查标题、正文、图片，再打开小红书发布页填写。停在发布前等我操作；如果仍是占位图，不要上传。

## 当前限制与排错

- `validate` 只检查标题、正文、图片列表和文件存在，不检查内容质量、平台字数限制或图片损坏。
- `prepare` 使用页面选择器，平台改版可能导致失败。查看 `diagnostics/` 内截图和 HTML，确认失败位置再重试。
- 标签以正文文本追加，不保证已选中平台话题，请在页面核对。
- `--package-dir` 重建时，已有标题优先于 `--title-override`；未传 `--image-dir` 会再生成占位图。编辑成稿优先直接改 `content.md`。
- 配置在 `~/.xhs-fat-publisher/profile.json`，登录态在同级 `playwright-profile/`。不要上传 profile、Cookie、生成包或诊断截图。字段行为见 [profile.md](references/profile.md)。
- 本轮验证为样例构建、结构校验与失败输入，未登录真实账号执行上传或发布。
