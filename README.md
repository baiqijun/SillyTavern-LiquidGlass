# 液态玻璃 · 液态金属 · 液态水

给 SillyTavern 的角色状态栏做**真折射**玻璃效果。

不是半透明、不是磨砂、不是贴图——玻璃里的画面是**实时从壁纸取的**，滚动时跟着背景走，
边缘有色散（彩虹边）、有菲涅尔反射、有镜面高光。

支持三种材质，切换状态栏皮肤时自动跟着换：

| 皮肤 | 光学特征 |
|---|---|
| **液态玻璃** | 色散高、镜面弱 —— 清透，边缘有彩虹 |
| **液态金属** | 色散几乎没有、镜面强、菲涅尔强 —— 银灰拉丝、硬朗反光 |
| **液态水** | 色散中等、菲涅尔最强 —— 通透的水面感，带缓慢流动的波纹 |

## 安装

### 方式一：手机 / 电脑，在酒馆里装

1. 打开 SillyTavern
2. 点顶部的**扩展**图标（拼图形状）
3. 点 **Install Extension**
4. 粘贴这个地址：

```
https://github.com/baiqijun/SillyTavern-LiquidGlass
```

5. 装好后刷新页面

### 方式二：手动放文件夹

把整个文件夹放到：

```
SillyTavern/public/scripts/extensions/third-party/SillyTavern-LiquidGlass/
```

刷新页面。

## 需要配套的状态栏插件

这个扩展只负责「把玻璃画出来」，玻璃长什么样由状态栏插件决定。

它认卡片上的 `data-role-style` 标记：

- `glass` → 用玻璃参数
- `metal` → 用金属参数
- `water` → 用水面参数
- `poetic` → 用水面参数（与 water 同一套光学）

所以需要搭配带这两个皮肤的状态栏插件使用（楼层搜索 v7.31 及以上）。

**没装插件也不会报错**，扩展只是什么都不做。

## 头部装饰（楼层里的装饰卡片）也支持

状态栏插件的「头部美化」里有一类材质变体（缄默 / 片场 / 编辑器 / 稿纸 / 黑胶唱片 × 玻璃 / 金属 / 水，共 15 个），
这些卡片不带 `data-role-style`，而是给消息节点打 `data-deco-set` 标记，材质由后缀决定：

- 后缀 `g` → 玻璃，`m` → 金属，`w` → 水
- 玻璃画在这些卡片**外面一圈**（默认留 8px 外框），卡片自己的边框与装饰线落在玻璃框里侧
- 四族（G/P/Q/R）的玻璃与卡片本体共用同一套斜面参数，观感一致；黑胶（S）保持自己的收窄值
- 水材质会逐帧推进时间参数，水面持续流动；玻璃与金属是静态的，不额外耗电
## 性能

- 壁纸只上传一次，之后每帧只改取景位置，不重复上传
- 滚动时实时更新；静止时完全不计算
- 手机 / 低配机自动降档
- 如果仍然吃力，可以在浏览器控制台调整：

```js
TG.quality('off')    // 关掉组件玻璃，只保留卡片
TG.quality('low')    // 低画质
TG.quality('high')   // 高画质
TG.fps()             // 看当前帧率
```

## 环境要求

- Chromium 内核浏览器（Chrome / Edge）
- 需要 WebGL 支持
- 壁纸需为图片（纯色背景没有可折射的内容）

## 作者

- GitHub：https://github.com/baiqijun
- Discord：mukamuka

## 来源与致谢

本扩展的玻璃折射 / WebGL 着色器部分改编自 **@ybouane** 的开源项目 **liquidglass**。
没有他这份工作，就没有这个扩展。

| | |
|---|---|
| 原作者 | **@ybouane** |
| 项目地址 | https://github.com/ybouane/liquidglass |
| 作者 GitHub | https://github.com/ybouane |
| 作者 X（推特） | https://x.com/ybouane |
| 作者网站 | https://ybouane.com/ |
| 许可证 | MIT（对方 package.json 与 README 声明） |

如果你喜欢这个效果，请去关注原作者：**https://x.com/ybouane**

原项目没有自带 LICENSE 文件，其 MIT 许可是在 `package.json` 的 license 字段与 README 的
License 段里声明的；原始部分的版权归 @ybouane 所有。

本扩展在原作基础上做的改造：适配 SillyTavern 角色状态栏、新增液态金属 / 液态水材质、
卡片斜面参数统一、性能自动降档与移动端适配等。

## 许可

MIT，完整文本见仓库根目录的 [LICENSE](./LICENSE)。

Copyright (c) 2026 baiqijun；其中改编自 @ybouane（https://x.com/ybouane）的部分，
版权归原作者所有。
