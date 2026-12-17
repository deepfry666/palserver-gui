# palserver GUI — v2.12.3

监控台与仓库界面修复：仓库物品卡按宽度自适应，切换工种开关时页面不再跳动。

Monitor and warehouse UI fixes: warehouse item cards adapt to their width, and toggling work suitability no longer makes the page jump.

> macOS 安装包可能晚于 Release 发布才出现，构建失败时本版本可能没有。Windows 与 Linux 不受影响。
> The macOS packages may appear after the release is published, or be missing if their build fails. Windows and Linux are unaffected.

<details open>
<summary><b>🇨🇳 简体中文</b></summary>

- **仓库物品卡自适应**：按卡片宽度排版，数量较大时按钮换行或分三行显示，不再溢出。
- **监控台头部层级**：调整为「据点信息 → 工作强度 → 视图页签」。
- **工种开关不再跳动**：修复帕鲁监控的表格、矩阵、精简卡片中切换工种开关时的页面跳动（提示改为悬浮显示，开关占位保持稳定，矩阵排序保持稳定）。

</details>

<details>
<summary><b>🇺🇸 English</b></summary>

- **Adaptive warehouse item cards**: The layout follows the card width; with large quantities the buttons wrap or stack into three rows instead of overflowing.
- **Monitor header hierarchy**: Reordered to base info → work suitability → view tabs.
- **No more jumping on work toggles**: Fixed page jumps when toggling work suitability in the Pal monitor's table, matrix and compact card views (feedback now floats, toggles keep their footprint, and matrix ordering stays stable).

</details>
