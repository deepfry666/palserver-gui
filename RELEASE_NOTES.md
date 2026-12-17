# palserver GUI — v2.12.1

引入「可读性优先」的统一设计系统：首页与服务器详情页共用同一套顶栏与页面框架，建立清晰的字号阶梯（最小 12px）；重做监控台帕鲁列表行、工作强度卡片、仓库卡片与侧栏，并修复仓库等处物品名显示为英文 ID 的问题。

Introduced a readability-first unified design system: the home page and server detail page now share one top bar and page shell with a clear type scale (12px floor). Redesigned the monitor's Pal rows, work-intensity card, warehouse cards and sidebar, and fixed item names showing as raw English IDs in the warehouse and elsewhere.

<details open>
<summary><b>🇨🇳 简体中文</b></summary>

### 统一设计系统
- **可读性优先的设计规范**：新增统一的设计 token（字号、行高、边框、圆角、页面宽度），全站页面容器统一为 1600px。
- **首页与详情页统一**：首页与服务器详情页共用同一顶栏（Logo、面包屑、语言/主题/帮助/设置）与页面标题区，统计卡片、分区卡片、分段标签等组件统一样式。
- **可读性 / 字号阶梯**：建立 22 / 16 / 14 / 13 / 12px 字号阶梯，全站不再出现小于 12px 的文字，行高不低于 1.5；监控台数字取消等宽字体，更易阅读。

### 监控台
- **帕鲁监控行重做**：固定 64px 双行布局，36px 头像，最多显示 2 个词条并以「+N」折叠其余，新增速度列。
- **工作强度卡片**：普通 / 努力 / 超残酷 三档以醒目卡片呈现，并附带各档效果说明。
- **仓库卡片**：物品卡片改为 40px 图标、大号数量与次要信息胶囊，更易扫读。
- **侧栏**：卡片式侧栏，14px 菜单项、18px 图标与绿色选中指示条。

### 翻译修复
- **物品名统一解析**：修复仓库检索中「Nail」等物品显示为英文 ID 的问题（现显示为「钉子」）。仓库、饲料、药品、产线、公会仓库与玩家背包现统一使用同一套物品名查找，可兼容存档与插件回报的不同物品 ID 写法。
- 仓库顶部按钮「从背包存库 / Quick Stack」精简为「从背包存库」。
- 补齐新增界面文案的简体中文 / 英文 / 日文翻译。

</details>

<details>
<summary><b>🇺🇸 English</b></summary>

### Unified Design System
- **Readability-first tokens**: New shared design tokens (type, line-height, borders, radius, page width) with a unified 1600px page container.
- **Unified home & detail shell**: The home page and server detail page share the same top bar (logo, breadcrumb, language/theme/help/settings) and page header; stat cards, section cards and segmented tabs are now consistent.
- **Type scale**: 22 / 16 / 14 / 13 / 12px scale with a 12px floor and line-height ≥ 1.5; monitor numerals no longer use a monospace font.

### Monitoring Stand
- **Pal rows redesigned**: Fixed 64px two-line rows, 36px avatars, up to 2 passives with a "+N" overflow, and a new speed column.
- **Work-intensity card**: Normal / Hard / Brutal shown as prominent cards with descriptions.
- **Warehouse cards**: 40px item icons, large counts and secondary info pills.
- **Sidebar**: Card-surface sidebar with 14px items, 18px icons and a green active indicator.

### Translation Fixes
- **Unified item name lookup**: Fixed items such as "Nail" showing as raw IDs in the warehouse search. Warehouse, feed, medicine, production, guild storage and player inventory now share one item resolver that tolerates alternative item IDs reported by saves and plugins.
- Warehouse "Quick Stack" button label simplified.
- Added zh-CN / en / ja translations for new UI strings.

</details>
