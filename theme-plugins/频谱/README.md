# 主题插件工程：频谱

这是一个独立的网易云音乐主题插件工程，目录名必须保持：

```text
频谱
```

不要改成 `spectrum-theme`、`pinpu`、`spectrum` 或其他名字。

## 目录

```text
频谱\
├─ plugin.json       插件清单与设置 schema
├─ webview.js        插件运行脚本
├─ style.css         插件样式
├─ README.md         插件安装说明
├─ DEVELOPMENT.md    本开发说明
├─ api.d.ts          插件 API 类型声明（仅供编辑参考）
├─ validate.mjs      清单校验脚本
├─ build.ps1         打包为 zip
└─ CHANGELOG.md      插件版本记录
```

## 功能

在网易云音乐**沉浸歌词页**绘制频谱舞台。

当前提供两种样式，可在插件设置中切换：

- 样式 1（柱状）：底部 72 根白色柱。
- 样式 2（峰线）：视频式分栏版式——上方歌词，底部左侧当前歌曲封面、右侧白域频谱，频谱下方刻度与曲名/作者。

样式 2 的封面取自当前歌曲 `album.picUrl`，背景沿用主界面的模糊封面；不使用任何固定图片或视频素材。

不重写歌词页基础 DOM，不改歌曲详情页三栏结构。

## 运行方式

主插件启用本插件后，会动态加载：

```text
webview.js
style.css
```

脚本通过：

```js
window.__neteasePluginApi
```

获取播放器状态、频谱数据和本插件设置。

## 当前设置项

```text
enabled      显示频谱
style        样式：1 = 柱状，2 = 峰线
delayMs      延迟，-5000 到 5000
scale        X 轴：log / linear / mel
height       舞台高度，120 到 520
sensitivity  灵敏度，0.1 到 8
```

## 样式 2

- 沉浸歌词页改为视频式版式：上方歌词，底部左侧当前歌曲封面、右侧频谱。
- 白色填充只占舞台下半部分（52% 幅度）；细白峰线使用 94% 幅度并以 1.8/秒回落，两者之间保持明显距离。
- 峰线是平滑二次曲线，没有折线尖角；填充与峰线都按 512 点渲染并做频域平滑。
- 瞬态响应很快（填充 attack 8ms），301 BPM 的踢鼓之间峰线也会落下。
- 频谱下方显示 20Hz–22.05kHz 刻度；再下方显示当前曲名与作者。
- 刻度按当前 X 轴刻度（对数 / 线性 / 梅尔）计算真实位置，不再等距。
- 对数刻度下 20kHz 位于约 98.6% 处；主插件频谱数据本身覆盖 20Hz–20kHz，20k–22.05k 只有很窄的静音尾巴。
- 注意：主插件只暴露 72 段频谱，4096 点 FFT 属于主扩展 / native 采集层；插件端能提高的是绘制分辨率与包络速度。
- 左侧封面直接使用当前歌曲 `track.album.picUrl`，随歌曲切换；页面背景仍是主界面按当前歌曲生成的模糊封面。
- 进度条在样式 2 下改为白色；“舞台高度”决定频谱与封面的高度。
- 切回样式 1、关闭频谱或卸载插件时，全部布局和样式恢复原状。

设置来自：

```js
api.getPluginSettings("频谱")
```

设置变化时主插件广播：

```text
netease-plugin-settings
```

脚本监听后重新应用。

## 卸载要求

卸载必须清理：

- `.spectrum-stage`
- `.spectrum-controls`
- `.immersive-lyrics` 上的 `spectrum-on`
- `--spectrum-height` / `--spectrum-line`
- `<link>` / `<script>`
- requestAnimationFrame
- setInterval
- MutationObserver
- window/document 事件

卸载后必须回到没有安装主题插件的状态。

## 打包

运行：

```text
build.cmd
```

输出：

```text
dist-vsix\频谱-<version>.zip
```

安装：

```text
设置 → 插件 → 选择插件 zip
```

## 禁止事项

- 不要放进主扩展的 `plugins/` 目录。
- 不要修改主扩展的 `src`、`dist`、`package.json`。
- 不要改歌曲详情页结构。
- 不要改插件目录名为英文。
- 不要引入 Node API。
- 不要让插件依赖主 bundle 内部变量。

详细开发说明见 `DEVELOPMENT.md`。
