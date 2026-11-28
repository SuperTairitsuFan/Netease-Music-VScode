# 频谱主题插件开发说明

本文件给接手修改的 AI 或开发者使用。

## 1. 工程边界

这是一个**独立主题插件**，不是主插件的一部分。

禁止：

- 修改主扩展 `Netease-Music-VScode/src`、`dist`、`package.json`
- 把插件放进主扩展 `plugins/` 目录
- 把插件内置进 VSIX
- 把插件目录改名为 `spectrum-theme` 或其他英文名
- 修改歌曲详情页三栏结构
- 修改歌词页基础 DOM
- 使用 Node.js API

允许：

- 修改本目录的 `webview.js`
- 修改本目录的 `style.css`
- 修改 `plugin.json` 的版本、说明、settings
- 增加插件自己的 DOM、样式、事件
- 在卸载时清理自己创建的所有内容

## 2. 目录与命名

插件名：

```text
频谱
```

安装目录必须完全一致：

```text
<cache.dir>\plugins\频谱\
```

`plugin.json`：

```json
{
  "id": "频谱",
  "name": "频谱"
}
```

`id`、`name`、目录名三者必须一致。

## 3. 生命周期

1. 用户在设置页安装 zip。
2. 主插件把 zip 解压到 `plugins\频谱\`。
3. 用户启用插件。
4. 主 Webview 动态加载 `style.css` 和 `webview.js`。
5. 脚本等待 `.immersive-lyrics` 出现。
6. 在 `.immersive-lyrics` 内插入频谱舞台。
7. 用户离开沉浸歌词页时移除舞台，但保留插件。
8. 用户禁用/卸载时清理所有 DOM、CSS、事件、定时器。

## 4. DOM 约定

插件只允许插入自己的节点：

```text
.immersive-lyrics
├─ .immersive-top
│  └─ .spectrum-controls   ← 插件插入
├─ .immersive-center
├─ .spectrum-showcase      ← 样式 2 插入
│  ├─ .spectrum-cover      ← 当前歌曲封面
│  └─ .spectrum-panel
│     ├─ .spectrum-stage   ← Canvas + 刻度
│     └─ .spectrum-caption ← 曲名 / 作者
├─ .spectrum-stage         ← 样式 1 插入
└─ .immersive-progress
```

样式 2 会在根节点加 `spectrum-layout2` 类，只用 CSS 调整 `.immersive-center` 高度、隐藏 `.immersive-meta`、把进度条改为白色；不移动、不删除这些基础节点。移除该类后布局立即还原。

不要移动、删除或重写：

```text
.immersive-top
.immersive-center
.immersive-progress
```

不要改歌曲详情页。

## 5. API

```ts
window.__neteasePluginApi
```

### getPlayer()

返回当前播放器状态，常用字段：

```js
{
  track: { id, name, artists, album, duration },
  position: number,
  duration: number,
  playing: boolean
}
```

### getSpectrum()

返回当前频谱数组，元素范围约 0–1。

### getPluginSettings(id)

返回该插件设置对象：

```js
{
  enabled: true,
  style: "1",
  delayMs: 0,
  scale: "log",
  height: 300,
  sensitivity: 1
}
```

### send(cmd, payload)

发送命令到主插件。当前用：

```js
api.send("setPluginSetting", {
  id: "频谱",
  key: "delayMs",
  value: 120
});
```

### 事件

设置更新：

```js
window.addEventListener("netease-plugin-settings", () => {
  // 重新读取 api.getPluginSettings("频谱")
});
```

插件被卸载：

```js
window.addEventListener("netease-plugin-unload", (event) => {
  if (event.detail?.id === "频谱") cleanup();
});
```

## 6. 当前 webview.js 结构

```text
IIFE
├─ FREQ_MIN / FREQ_MAX    频率范围 20Hz–22.05kHz
├─ FREQ_TICKS             log / linear / mel 的刻度值
├─ freqPosition()         频率 → 横向百分比
├─ renderScale()          按真实频率位置生成刻度
├─ spectrumConfig()       读取设置
├─ cleanup()              清理 DOM/事件/rAF
├─ ensureControls()       顶部按钮与延迟输入
├─ buildStage()           创建 Canvas 舞台
├─ resizeCanvas()         DPR/尺寸（尺寸不变时不重设，避免闪烁）
├─ resample()             20Hz–22.05kHz 重采样
├─ delayedBands()         延迟历史
├─ drawStyle1()           样式 1：柱状绘制
├─ coverUrl()             样式 2：当前歌曲封面地址
├─ buildCaption()         样式 2：曲名 / 作者
├─ traceCurve()           样式 2：平滑二次曲线（填充/峰线共用）
├─ smoothSeries()         样式 2：频域平滑（填充半径 8，峰线半径 10）
├─ drawStyle2()           样式 2：白域 + 峰值保持峰线
├─ STYLE_RENDERERS        样式登记表（config.style 分发）
├─ draw()                 清屏、采样、按样式绘制、进度线
├─ loop()                 rAF
├─ ensure()               页面/设置变化时应用
├─ onUnload()             卸载回调
├─ onHostMessage()        监听 pluginAssets/plugins
└─ start()                Observer + interval
```

频率轴：`FREQ_MIN = 20`、`FREQ_MAX = 22050`。主插件频谱数据实际覆盖 20Hz–20kHz，20k–22.05k 只有很窄的静音尾巴。`freqPosition()` 与 `renderScale()` 使用与绘制相同的映射，对数刻度下 20kHz 位于约 98.6% 处。

样式 2 的绘制参数：`fillAmp = amp × 0.52`、`peakAmp = amp × 0.94`，峰线再整体上移 `10px`；填充 attack `8ms`、release `240ms`；峰线线性回落 `0.0018`/ms（约 1.8/秒），301 BPM 的踢鼓之间也会明显下落。两个幅度与 10px 抬升保证峰线始终在填充上方且距离足够。

样式 2 使用 512 点重采样（主插件只提供 72 段），再用 `smoothSeries()` 和 `traceCurve()` 画成平滑曲线。**注意：这提高的是绘制分辨率，不是真实 FFT 分辨率。** 要真正 4096 点 FFT 必须改主扩展的频谱采集（`native/src/file_play.c` 目前是 512 点 FFT / 48 段；WebAudio 路径是 8192 fftSize / 72 段），那不属于本主题插件工程。

`resizeCanvas()` 必须比较新旧像素尺寸，只有变化时才设置 `canvas.width/height`；每次调用都重设会清空画布，在歌词/时间更新时表现为闪烁。

修改界面时优先改 `style.css` 和 `draw()` / `drawStyleN()`，不要重写 `.immersive-*` 基础结构。

新增样式：实现 `drawStyleN(ctx, points, w, h, sensitivity)`，登记到 `STYLE_RENDERERS`，再在 `plugin.json` 的 `style.options` 追加对应选项；未登记的值会自动回退到样式 1。

样式 2 的额外状态：

```text
fillLevels  填充包络（快攻慢放，绘制时再做 8 半径平滑）
peakLevels  每频段峰值（1.8/秒线性回落，绘制时再做 10 半径平滑）
style2At    上一帧时间，用于计算 dt
```

切换样式或重建舞台时 `resetStyleState()` 会清空这些状态。画布只画频谱；样式 2 的封面块只读取当前 `track.album.picUrl`，禁止内置固定封面、背景或视频素材。

## 7. 设置 schema

`plugin.json` 的 `settings` 支持：

```json
{
  "key": "delayMs",
  "label": "延迟 (ms)",
  "type": "number",
  "default": 0,
  "min": -5000,
  "max": 5000,
  "step": 10
}
```

类型：

```text
boolean
number
select
text
```

样式项示例：

```json
{
  "key": "style",
  "label": "样式",
  "type": "select",
  "default": "1",
  "options": [
    {
      "value": "1",
      "label": "样式 1（柱状）"
    },
    {
      "value": "2",
      "label": "样式 2（峰线）"
    }
  ]
}
```

主插件会按 `min/max` 截断，并把修改实时广播给插件。

## 8. 卸载检查清单

- 删除 `.spectrum-stage`
- 删除 `.spectrum-showcase`（含封面、曲名/作者）
- 删除 `.spectrum-controls`
- 删除 `.immersive-lyrics.spectrum-on`
- 删除 `.immersive-lyrics.spectrum-layout2`
- 删除 `--spectrum-height` / `--spectrum-line`
- 删除插件 `<link>` / `<script>`
- `cancelAnimationFrame`
- `clearInterval`
- `observer.disconnect()`
- 移除 `resize`、`netease-plugin-settings`、`netease-plugin-unload`、`message` 监听
- 清空本地数组/引用

卸载后页面必须和没安装插件一样。

## 9. 打包

```text
build.cmd
```

产物：

```text
..\..\dist-vsix\频谱-<version>.zip
```

zip 只包含：

```text
plugin.json
webview.js
style.css
README.md
```

不要把 `DEVELOPMENT.md`、`api.d.ts`、`build.ps1` 打进 zip。

## 10. 修改流程

1. 改本目录文件。
2. 运行 `node validate.mjs`。
3. 运行 `.\build.ps1`。
4. 设置 → 插件 → 选择插件 zip。
5. 重新加载窗口。
6. 进入沉浸歌词页测试。
7. 卸载测试清理。

## 11. 给其他 AI 的修改提示

```text
只修改 theme-plugins/频谱 目录。
不要修改主扩展源码。
不要改插件目录名。
所有新增 DOM、CSS、事件、定时器必须有 cleanup。
不要动歌曲详情页。
```
