# 部署说明

## GitHub Pages

仓库包含 `.github/workflows/pages.yml`。推送到 `main` 分支后，自动测试通过即可发布静态站点。

首次发布时，在 GitHub 仓库的 **Settings > Pages** 中确认 Source 为 **GitHub Actions**。

## 本地预览

```powershell
npm run serve
```

访问 <http://127.0.0.1:4173/index.html>。

由于浏览器对本地文件有限制，请不要通过 `file://` 直接打开页面。
