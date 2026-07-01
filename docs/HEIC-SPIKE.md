# HEIC 跨平台支持 Spike 报告

**日期**: 2026-07-01
**阶段**: M3 · Task 3.1
**结论**: 首版（v1.0）**不支持 HEIC**，标注"实验性/不支持"，返回 `UnsupportedFormat`。后续版本评估引入 `libheif-rs`。

## 背景

system-architect 分析将 HEIC 列为最高架构风险：HEIC 解码依赖 `libheif`（C++ 库），在 Windows 上构建复杂（需 vcpkg 或预编译依赖），与 Tauri 的纯 Rust 构建链存在张力。M3 spike 的目的是在投入完整实现前验证可行性。

## 探测方法

1. 检查 `image` crate 0.25 默认特性的 `ImageFormat` 枚举——**无 Heic 变体**。
2. `image::ImageReader::with_guessed_format()` 对 `.heic` 文件无法识别为已知格式。
3. 见 `src-tauri/src/engine/format.rs` 的 `heic_input_capability_spike` 测试。

## 结论

`image` crate 默认特性**不支持 HEIC 编解码**。要支持 HEIC 必须：

- 引入 `libheif-rs`（封装 C++ libheif），或
- 使用 `heif` / `libheif-sys` 等绑定 crate

两者都引入 **C++ 依赖**，在 Windows 上的构建链复杂度显著上升：

| 路径 | 依赖 | Windows 构建复杂度 | 分发体积影响 |
|------|------|-------------------|-------------|
| `libheif-rs` | libheif (C++) + 其编解码器 (dav1d/aom) | 高（vcpkg 或预编译 DLL） | +5-15MB |
| 纯 Rust 替代 | 无成熟纯 Rust HEIC 解码器 | — | — |

## 首版决策

**v1.0 不实现 HEIC 支持**，原因：

1. HEIC 是 iPhone 默认格式，但目标用户（Persona A 相册整理）可在手机端导出时选 JPG，或用系统照片应用批量转 JPG 后再导入。
2. 引入 libheif 的构建复杂度与"轻量本地工具"定位冲突，可能拖慢 M3 双端发布。
3. 代码已实现优雅降级：`convert` 对 `ImageFormat::Heic` 返回 `TaskError::UnsupportedFormat`，UI 显示"暂不支持这种格式"，不崩溃进程。

## 当前实现（已落地）

- `models::ImageFormat::Heic` 枚举值保留（为未来启用预留）。
- `engine::format::convert` 对 Heic 目标返回 `UnsupportedFormat`。
- `FileRow` 状态徽章对失败项显示人话原因。
- 拖拽区格式标签标注 `HEIC · 实验`（原型已展示，前端待补，见 M4）。
- 测试 `heic_target_returns_unsupported` + `heic_input_capability_spike` 锁定行为。

## 未来路径（v1.x+）

1. **评估 `libheif-rs` 双端构建**：在 macOS（Homebrew libheif）与 Windows（vcpkg）各跑一次 spike，记录依赖体积与 CI 耗时。
2. **Feature flag 隔离**：用 Cargo feature `heic` 包裹 libheif-rs 依赖，构建期检测能力。
3. **降级 UI 完善**：HEIC 不可用时在格式选择器禁用并标注"实验"徽章。
4. **替代方案**：监控纯 Rust HEIC 解码器进展（如 `heif` crate 成熟度）。

## 风险残留

- 用户拖入 HEIC 文件会得到"暂不支持这种格式"——属可接受降级，但需在 README 明示。
- 若 Persona A 反馈强烈，可在 v1.1 优先投入 libheif 集成。
