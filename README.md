# Lunifans

[lunifans.com](https://lunifans.com/) 是 [@lunifans](https://rinspace.com/@lunifans) 的静态个人主页。Astro 生成页面，Basecoat 和 Tailwind CSS 提供界面组件与样式，GitHub Pages 托管。

## 阅读

- [文章](https://lunifans.com/articles)、[书籍](https://lunifans.com/books)、[推文](https://lunifans.com/posts) 分别使用 `/a/<id>`、`/b/<id>`、`/p/<id>`。ID 与芥子环一致，按字符串处理。
- 标题打开站内正文。书籍按出版顺序合并各节，目录可以直接定位。阅读进度按版本保存在当前浏览器。
- 有两个版本的作品可以切换到 PDF。只有 PDF 的作品默认打开阅读器。支持查找、书签、下载和[按页分享](https://lunifans.com/b/289/?view=pdf#page=6)。
- 推文列表展示原文和配图，点击时间进入单条推文。按 `/` 搜索标题、摘要、标签和推文。订阅地址为 [feed.xml](https://lunifans.com/feed.xml)。

## 本地运行

使用 Node.js 24 和 npm。首次同步需要访问芥子环的公开接口。

```sh
npm ci
npm test
npm run sync
npm run check
npm run build
npm run verify
npm run preview
```

同步后运行 `npm run dev` 启动开发服务器。`npm run verify` 检查生成页面的链接、锚点、站点地图和 RSS。

## 数据与发布

构建时通过[芥子环公开 API v1](https://rinspace.com/docs/personal-site/) 匿名读取公开资料、已发布作品和本人公开推文。[OpenAPI 契约](https://rinspace.com/api/public/v1/openapi.json)列出接口和字段。同步程序核对作者、作品类型和版本，清理原文 HTML，保留公式、图表与引用。转发、对其他账号的回复和非公开内容不收录。推文的内容警告在页面上折叠，搜索和 RSS 只列警告文字。

网页正文、配图、字体、搜索索引和 PDF.js 阅读器随站点发布。打开 PDF 时，浏览器从芥子环请求该公开版本的文件并核对长度与 SHA-256。若芥子环暂时不可用，网页正文仍可阅读。少量旧文的原图链接已失效，构建时从校验通过的同版 PDF 提取尺寸唯一匹配的插图。

推送到 `main`、手动运行或每六小时的定时任务均会触发 [GitHub Actions](https://github.com/lunifans/lunifans/actions/workflows/pages.yml)。只有通过检查的 `dist/` 会发布。修改、删除或变更可见性的内容在下一次成功部署后更新。需要立即同步时，可手动运行工作流。保留根目录的 `CNAME`。

界面使用 Basecoat、Lucide、Noto SC 和 KaTeX，正文保留 MathJax 排版。第三方许可随构建产物分发。
