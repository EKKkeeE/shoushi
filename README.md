# 手势分类训练

基于 TensorFlow.js 与 MediaPipe Hands 的离线手势分类训练应用，支持从图库导入样本、训练模型与实时预览。

## 在线访问

https://ekkkeee.github.io/shoushi/

首次部署后，请在仓库 [Settings → Pages](https://github.com/EKKkeeE/shoushi/settings/pages) 中将 Source 设为 **Deploy from a branch**，Branch 选 **gh-pages**，Folder 选 **/ (root)**。

## 本地开发

```bash
node scripts/build-offline-html.js
```

在浏览器中打开 `hand-pose-classification-offline.html` 或 `index.html`。

## 项目结构

- `_app.js` — 应用逻辑源码
- `_extracted_head.html` — 页面样式与 HTML 头部
- `hand-pose-classification-offline.html` — 构建后的离线单页应用
- `samples/` — 预设手势样本图片
- `scripts/build-offline-html.js` — 离线 HTML 构建脚本
