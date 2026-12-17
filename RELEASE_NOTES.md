# palserver GUI — v2.12.2

发版流程不再依赖 macOS 打包；简体中文界面的归档文案完成中文化。

Releases no longer wait for the macOS build, and the zh-CN storage-deposit labels are now fully Chinese.

> macOS 安装包可能晚于 Release 发布才出现，构建失败时本版本可能没有。Windows 与 Linux 不受影响。
> The macOS packages may appear after the release is published, or be missing if their build fails. Windows and Linux are unaffected.

<details open>
<summary><b>🇨🇳 简体中文</b></summary>

- **归档文案中文化**：「Quick Stack」相关按钮与提示改为「从背包存库」「一键归档」「已归档 N 件物品至仓库」。
- **发版流程**：Windows 与 Linux 构建成功即发布；macOS 包构建完成后追加到同一版本，并更新 `SHA256SUMS.txt`。

</details>

<details>
<summary><b>🇺🇸 English</b></summary>

- **Localized deposit labels**: The zh-CN interface no longer shows "Quick Stack" on the backpack-to-storage buttons and messages.
- **Release pipeline**: The release is published once Windows and Linux builds succeed; macOS packages are appended afterwards and `SHA256SUMS.txt` is updated.

</details>
