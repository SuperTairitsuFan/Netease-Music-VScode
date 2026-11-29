# 变更记录

## 1.4.7

- 歌单行增加 ↑（up）和 ×（删除）按钮；当前歌曲保留 up，不显示删除。
- 推荐/删除/up 走多人房动作接口，并在 404 时尝试备用路径；失败写入日志。
- 弹窗歌曲名取 `.track-title .name`，不再把音质标签（ZOU+ 超清母带）当成歌名。
- 队列项保留 `songBizId`，供删除/up 使用。

## 1.4.6

- 按真实多人房快照解析歌单：`roomPlaySongInfo.nextSongs` / `firstNextSong`，当前歌曲排第一，后面显示待播推荐。
- 多人房推荐改走 `listen/together/multi/match/song/add`，不再误用双人房 `sync/playlist/get`。
- 保留快照日志，便于继续对齐字段。

## 1.4.5

- 歌单固定为右侧整列，不再因侧边栏/窗口变窄掉到页面底部；窄窗口横向滚动。
- 多人房点击歌曲时拦截普通播放，弹窗确认“是否推荐到播放列表”；确认后走房间列表 ADD。
- 同步进度为 0/未知时不再强制 seek 到 0，避免同一首歌被拉回开头。
- 多人房无当前歌曲时显示“等待播放”，不误报“播放中”。

## 1.4.4

- 多人房当前歌曲字段兼容更多快照写法：`roomPlaySongInfo.song/playSong/...`、字符串 ID、JSON 字符串、`songId/playSongId/resourceId`。
- 多人房歌单从快照的 `roomPlayList/playList/songList/roomSongs/...` 提取，并补歌曲详情。
- 多人房状态快照变化时写入“网易云音乐”输出日志（截断 8000 字符），用于对齐未知字段。

## 1.4.3

- 去掉多人房 EAPI 的 `e_r: true`：桌面 EapiTransport 只能解析文本 JSON / `#14`，服务端返回二进制加密响应时会报 `Unexpected response`。
- `joinListen` 失败时把 `code/status/body` 写入“网易云音乐”输出日志，便于定位服务端实际返回。
- 邀请解析失败时仍保留明确错误文本。

## 1.4.2

- 多人房 EAPI 请求补上 `e_r: true`，与手机端多人接口保持一致。
- 多人房歌单栏增加说明：点歌=推荐到列表末尾，up 在手机端，本端只跟随系统选中的当前歌曲。
- 明确多人房不提供直接切歌/控制队列的入口。

## 1.4.1

- 修复多人房 EAPI 签名路径：`client.http.request` 必须传 `/api/listen/...`，只传 `listen/...` 会被服务端当成 404“接口未找到”。
- 多人房 ack / status / heartbeat / chat / exit 全部改用 `/api/...` 形式签名。
- 完整邀请格式验证：`https://st.music.163.com/listen-together/multishare/index.html?roomId=...&inviterUid=...&isFLT=false` 可识别。

## 1.4.0

- 修复多人房/随机匹配邀请无法识别：支持 `inviterUid`、`room_id`/`inviter_uid`、短链、转义链接和整段分享文案。
- 多人房加入走易盾 checkToken + `listen/together/multi/match/ack`，并处理 `failedType` 错误。
- 多人房状态读取 `multi/match/status/get`，成员、当前歌曲、进度、聊天室 ID 从快照解析。
- 多人房聊天接入房间聊天室（history / middle/im/chatroom/send）。
- 新增 15 秒心跳：双人房走 `listen/together/heartbeat`，多人房走 `multi/match/heartbeat`。
- 离开多人房时调用 `multi/match/exit`。
- 页面多人房显示成员列表和“多人房 · 聊天室”；多人房歌单接口未提供时显示提示。

## 1.3.0

- 一起听改为独立全屏页面：状态栏按钮进入，左上角返回按钮退出页面（不退出房间）。
- 页面按草图做成 5 个毛玻璃卡片：加入的人、加入/邀请、正在播放、聊天、当前播放的歌单。
- 当前歌曲显示封面、曲名、作者、专辑、播放状态和进度。
- 房间歌单从 `playlist.displayList` 拉取歌曲详情并高亮当前歌曲。
- 双人房聊天接入网易云私信：读取 `privateHistory`、发送 `sendPrivateMessage`，标注“双人房 · 私信”。
- 邀请卡支持粘贴邀请加入、复制当前房间邀请信息。
- host 状态补充 self / inviter / cover / album / duration / queue / chat / invite。
- 新增 `sendListenChat` 命令；离开/卸载时清理聊天轮询和队列缓存。

## 1.2.0

- 加入房间后自动跟随播放：切歌、播放/暂停、按房间进度 seek。
- 状态栏显示当前房间歌曲；面板新增“同步进度”按钮，可手动校准。
- 轮询间隔 1.5 秒，命令变化时重新校准，避免一直重复 seek。
- 加入后自动打开面板；加入失败/同步失败在面板和 toast 中提示。
- 状态数据补充 syncing、syncedAt；退出与卸载时清理轮询、缓存和状态栏。

## 1.1.0

- 入口移到 VS Code 状态栏，位于歌曲跑马灯左侧。
- 设置新增“显示状态栏按钮”。
- host.js 负责状态栏、加入/退出和房间轮询。
- 卸载时清理状态栏、命令、面板和监听。

## 1.0.0

- 初始一起听歌主题插件。
- 主界面悬浮入口。
- 支持邀请链接、加入、退出、状态显示。
