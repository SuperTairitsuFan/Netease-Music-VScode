# 一起听歌主题插件开发说明

本文件给接手修改的 AI 或开发者使用。

## 1. 工程边界

只允许修改：

```text
theme-plugins\一起听歌
```

禁止：

- 修改主扩展 `src`、`dist`、`package.json`
- 内置进主扩展 `plugins/` 目录
- 把目录改名为 `listen-together` 等英文名
- 修改歌曲详情页、歌词页
- 使用与主扩展冲突的全局样式

## 2. 目录结构

```text
一起听歌\
├─ plugin.json       清单、host 声明、设置 schema
├─ webview.js        主 Webview UI
├─ host.js           宿主侧一起听业务
├─ style.css         UI 样式
├─ README.md         安装说明
├─ DEVELOPMENT.md    本文件
├─ api.d.ts          Webview API 类型
├─ validate.mjs      清单校验
├─ build.ps1         打包脚本
├─ build.cmd         一键打包
└─ CHANGELOG.md      版本记录
```

## 3. 当前架构

```text
主插件 PluginHost
├─ session
├─ player
├─ post
├─ toast
├─ registerCommand
├─ getPluginSettings
├─ onPluginSettings
└─ createStatusBarItem
        │
        ▼
一起听歌 host.js
├─ joinListen / leaveListen
├─ syncListen
├─ 房间轮询（1.5s）
├─ 歌曲 / 播放状态 / 进度跟随
├─ 状态推送
└─ 状态栏按钮
        │ post({ type: "listen" })
        ▼
一起听歌 webview.js
└─ 独立全屏页面（5 个毛玻璃卡片）
```

主插件不内置一起听按钮，也不直接处理 `joinListen` / `leaveListen`。

## 4. plugin.json

```json
{
  "id": "一起听歌",
  "name": "一起听歌",
  "version": "1.4.7",
  "host": "host.js",
  "webview": "webview.js",
  "style": "style.css",
  "settings": [
    {
      "key": "showStatusBar",
      "label": "显示状态栏按钮",
      "type": "boolean",
      "default": true
    }
  ]
}
```

规则：

- `id`、`name`、目录名三者必须一致
- `host` 是可选宿主脚本
- 安装目录必须为 `plugins\一起听歌`

## 5. host.js

主插件会加载 `host.js` 并调用：

```js
exports.activate(api);
exports.deactivate();
```

### 可用宿主 API

```js
api.session          // SessionManager
api.session.client  // 已登录的 EAPI 客户端
api.player           // 播放器
api.post(msg)        // 向主 Webview 发送消息
api.toast(msg, kind)
api.log(msg, data)
api.registerCommand(name, handler)
api.getPluginSettings(id)
api.onPluginSettings(handler)
api.createStatusBarItem({ text, tooltip, priority, onClick })
```

一起听用到的播放器方法：

```js
api.player.current           // 当前 Track
api.player.isPlaying         // 是否播放中
api.player.state()           // { track, playing, position, loading, duration, ... }
await api.player.playTrack(track)
await api.player.seek(seconds)
await api.player.pause()
await api.player.resume()
```

一起听用到的客户端方法：

```js
await api.session.client.acceptListenTogether(roomId, inviterId)
await api.session.client.listenTogetherRoom(roomId)
await api.session.client.songDetail([songId])
await api.session.client.userDetail(userId)
await api.session.client.privateHistory(userId, limit)
await api.session.client.sendPrivateMessage(userId, text)
// 多人房 EAPI（通过 client.http.request）
await api.session.client.http.request("listen/together/multi/match/ack", { roomId, inviterUid, checkToken })
await api.session.client.http.request("listen/together/multi/match/status/get", {})
```

状态栏按钮：

```js
statusBar = api.createStatusBarItem({
  text: "$(users) 一起听",
  tooltip: "一起听歌",
  priority: 120.5,
  onClick: () => api.post({ type: "listen-page" }),
});
```

`priority: 120.5` 位于歌曲跑马灯（120）左侧。

### 注册命令

```js
api.registerCommand("joinListen", async (payload) => { ... });
api.registerCommand("leaveListen", () => { ... });
api.registerCommand("syncListen", async () => { ... });
api.registerCommand("sendListenChat", async (payload) => { ... });
```

主插件只负责路由，不认识一起听业务。

## 6. webview.js

只负责 UI：

- 创建一个全屏 `.listen-page`，隐藏/显示由宿主消息控制
- 5 个毛玻璃卡片：加入的人、加入/邀请、正在播放、聊天、当前播放的歌单
- 左上角返回按钮只隐藏页面，不退出房间
- 输入邀请、复制邀请信息、同步进度、发送聊天
- 发送 `joinListen` / `leaveListen` / `syncListen` / `sendListenChat`

事件：

```js
window.addEventListener("netease-listen", (event) => {
  const listen = event.detail.listen;
});

window.addEventListener("netease-plugin-unload", (event) => {
  if (event.detail?.id === "一起听歌") cleanup();
});
```

宿主消息：

```js
{ type: "listen-page" }   // 点击状态栏或加入成功，打开页面
{ type: "listen-open" }   // 兼容旧消息，同样打开页面
```

## 7. 设置

设置项：

```text
showStatusBar
```

host.js 监听 `onPluginSettings`，实时创建或释放状态栏按钮。

设置由主插件悬浮设置窗修改，立即生效。

## 8. 状态数据

`host.js` 推送：

```js
api.post({
  type: "listen",
  listen: {
    status: "idle" | "joining" | "connected" | "error",
    roomId,
    inviterId,
    trackId,
    trackName,
    artists,
    album,
    cover,
    duration,
    position,
    playing,
    message,
    syncing,
    syncedAt,
    self: { userId, nickname, avatar },
    inviter: { userId, nickname, avatar } | null,
    queue: [{ id, name, artists, duration, cover }],
    chat: [{ id, text, time, self }],
    chatKind: "private" | "",
    invite: "roomId=...&inviterId=...",
  },
});
```

`position` 优先取本端播放器实际进度，`playing` 同理；`syncing` 表示正在拉取/切换歌曲。`queue` 来自房间 `playlist.displayList`，`chat` 来自双人房私信记录。

## 9. 卸载清理

必须清理：

- 状态栏 item
- 状态栏命令
- `joinListen` / `leaveListen` / `syncListen` / `sendListenChat` 命令
- `onPluginSettings` 监听
- 轮询定时器、聊天轮询定时器
- `trackCache` / `profileCache` / `queueSignature` / `syncBase` / `state`
- 页面 DOM
- window/document 事件
- 插件脚本和样式

主插件会在卸载时调用 `deactivate()` 并删除插件目录、状态和设置。

## 10. 同步实现与限制

host.js 每 1.5 秒读取一次房间：

```js
const room = await api.session.client.listenTogetherRoom(roomId);
const command = room.playCommand;
```

处理字段：

```text
targetSongId / songId   目标歌曲
progress                房间进度，毫秒
playStatus / commandType PLAY / PAUSE / GOTO
clientSeq               命令序号
```

同步规则：

- 目标歌曲和本端当前歌曲不同：`songDetail` 取 Track，`playTrack`，再 `seek(progress)`，房间暂停则 `pause()`。
- 同一首歌：命令变化（序号/状态/进度）时按需 seek；漂移超过 2.5 秒才校正，避免每轮都 seek。
- 播放状态：`playStatus` 优先，`commandType` 兜底；`PLAY` 调 `resume()`，`PAUSE` 调 `pause()`。
- 当前歌曲信息、封面、专辑、时长随命令更新。
- 房间歌单：读取 `playlist.displayList.result`，用 `songDetail` 补全名称/作者/封面，最多 100 首。
- 双人房聊天：每 5 秒读 `privateHistory(inviterId)`，发送走 `sendPrivateMessage(inviterId, text)`；标注“双人房 · 私信”。
- 多人房：邀请按 `inviterUid` 解析，先从易盾 `ac.dun.163yun.com` 取 checkToken，再走 `multi/match/ack`；状态读 `multi/match/status/get`，成员/聊天室/当前歌曲从 `multiLtRoomSnapshot` 解析；聊天走 `multi/match/msg/history` 和 `middle/im/chatroom/send`。
- 心跳每 15 秒一次：双人房 `listen/together/heartbeat`，多人房 `multi/match/heartbeat`。
- “同步进度”发 `syncListen`，强制按房间 progress 校准。

限制：

- 只能作为被邀请方；HTTP API 不能稳定创建并维持可邀请的房间。
- 手机端必须保持一起听页面活跃，否则不再下发新命令。
- 只做跟随，不向房间上报本端操作。
- 双人房没有官方房间聊天接口，聊天通过私信实现；多人房聊天走房间聊天室。
- 多人房点歌/ up 由手机端完成；本端只跟随当前歌曲，不直接切歌或改队列。
- 多人房歌单在状态快照里没有提供时显示提示，不伪造列表。
- 房间 progress 的实时性取决于官方接口；轻微漂移用手动同步按钮校准。

## 11. 打包

```text
build.cmd
```

输出：

```text
dist-vsix\一起听歌-<version>.zip
```

zip 会包含：

```text
plugin.json
webview.js
host.js
style.css
README.md
```

不会包含开发文档和构建脚本。

## 12. 给其他 AI 的修改提示

```text
只修改 theme-plugins/一起听歌。
不要修改主扩展源码。
不要改插件目录名。
host.js 负责业务，webview.js 负责 UI。
所有新增资源必须在 deactivate/cleanup 中释放。
不要修改歌曲详情页和歌词页结构。
```
