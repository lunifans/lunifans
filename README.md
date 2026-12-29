# Lunifans

[lunifans.com](https://lunifans.com/) 的个人主页由 Astro 生成，托管在 GitHub Pages。资料和作品由 [@lunifans](https://rinspace.com/@lunifans) 维护。站内搜索与栏目切换在浏览器本地完成，原文、章节和互动留在芥子环。

## 本地运行

使用 Node.js 24 和 npm。在项目根目录运行以下命令。

```sh
npm ci
npm test
npm run sync
npm run check
npm run build
npm run preview
```

日常开发可以在同步后运行 `npm run dev`。重新运行 `npm run sync` 获取最新公开数据。构建输出在 `dist/`，发布时仅上传此目录。

## 更新

仓库使用 GitHub Pages 的 GitHub Actions 来源。保留根目录的 `CNAME`。仅启用 `.github/workflows/pages.yml` 这一条发布流程。主分支推送、手动运行以及每六小时的定时任务都会重新生成站点。GitHub 可能延迟定时任务，公开仓库长期无活动时也可能暂停任务。同步失败不会覆盖上次成功发布的站点。

## 公开数据

- 从芥子环读取昵称、头像、个人简介和资料中的位置。校验用户名与固定 UID，只写出展示所需字段。
- 按作者分页获取公开文章和书籍，过滤非本人及未发布作品，按发布日期倒序展示。RSS 包含文章和书籍。
- 推文取最近一页公开记录，过滤以提及开头的回复以及带内容警告的推文。正文提取为纯文本。
- 图片在构建时压缩为 WebP，中文字体只保留页面用到的字形，字体与图标许可随站点发布。图片不可用时仍保留作品入口。
- 不使用登录令牌。旧博客和 `_posts` 不参与生成。资料、作品或可见性变更要等下次成功构建才会在主页反映。
