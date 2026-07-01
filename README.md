# 图转 · Image Converter

开源、跨平台、零门槛的本地图片转换器——macOS + Windows，纯本地离线运行，不上传任何文件。

> "VLC 之于视频，我们之于图片。"

## 功能

- **格式转换**：PNG ⇄ JPG ⇄ WebP ⇄ BMP ⇄ TIFF 互转
- **尺寸压缩**：原图 / 适应 / 百分比缩放 + 质量调节
- **批量处理**：文件夹递归导入、多线程并行、容错继续（单项失败不中断）、失败汇总与重试
- **拖拽操作**：拖拽区为核心，零学习成本
- **设置记忆**：记住上次设置（M4 待实现）+ 预设管理（M4 待实现）
- **本地隐私**：所有处理在本机完成，无账号、无上传、无遥测

> ⚠️ **HEIC 不支持**：本版不支持 HEIC 格式（见 [docs/HEIC-SPIKE.md](docs/HEIC-SPIKE.md)）。请先将 HEIC 转为 JPG/PNG 再导入。

## 下载安装

从 [Releases](../../releases) 下载对应平台安装包。

### macOS

1. 下载 `.dmg`，拖拽到"应用程序"。
2. **首次打开**：在 Finder 中右键点击应用 → 选"打开" → 在弹窗中点"打开"。
   - 因首版未经过 Apple 公证，Gatekeeper 会拦截。右键打开是一次性放行，之后可正常双击启动。
3. 需要 macOS 10.15+。

### Windows

1. 下载 `.msi`（推荐）或 `.exe` 安装包。
2. 运行安装。若 SmartScreen 拦截："更多信息" → "仍运行"。
   - 因首版未代码签名，SmartScreen 会警告。这是开源软件常见情况。
3. 需要 Windows 10+，已预装 WebView2（Win11 自带）。

## 从源码构建

### 环境要求

- [Rust](https://rustup.rs/)（stable，MSVC 工具链）
- [Node.js](https://nodejs.org/) 20+
- **Windows**：Visual Studio Build Tools（含"使用 C++ 的桌面开发"）
- **macOS**：Xcode Command Line Tools

### 开发运行

```bash
npm install
npm run tauri dev
```

### 构建发布包

```bash
npm run tauri build
```

产物在 `src-tauri/target/release/bundle/`：
- macOS: `.dmg` / `.app`
- Windows: `.msi` / `.exe`

## 签名与公证（首版策略）

首版（v1.0）**未签名**，原因：

- Apple Developer ID 与 Windows Authenticode 证书需付费，开源项目首版暂不投入。
- 用户通过 README 指引手动放行（mac 右键打开 / Win SmartScreen 仍运行）。

后续版本（v1.x）计划：

- 接受社区捐赠购置证书
- macOS：Developer ID + `notarytool` 公证
- Windows：Authenticode `signtool` 签名
- CI 中配置签名 secrets（见 `.github/workflows/release.yml` 注释段）

## 发布流程

1. 更新 `src-tauri/tauri.conf.json` 的 `version`
2. 提交并打 tag：`git tag v1.0.0 && git push --tags`
3. GitHub Actions 自动在 macOS + Windows 双端构建，上传 `.dmg` / `.msi` 到 Release（草稿状态）
4. 在 Release 页编辑 changelog 后发布

## 技术栈

- **框架**：Tauri 2.x（Rust 后端 + Web 前端）
- **图像引擎**：Rust `image` crate（统一跨平台，无 C 依赖）
- **并发**：`rayon` 线程池 + 信号量限并发
- **前端**：React 19 + Vite + TypeScript + Zustand + react-window（虚拟列表）
- **测试**：Rust `cargo test` + 前端 Vitest

## 开源许可

MIT（见 [LICENSE](LICENSE)）。
