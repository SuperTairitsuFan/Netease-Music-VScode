"use strict";

let api;
let state = { status: "idle" };
let roomId = "";
let pollTimer = null;
let statusBar = null;
let unsubscribeSettings = null;
let refreshing = false;
let applying = false;
let syncBase = null;
let chatTimer = null;
let chatLoading = false;
let queueSignature = "";
let multiLogSig = "";
let roomKind = "double";
let inviterUid = "";
let chatroomId = "";
let heartbeatTimer = null;
const trackCache = new Map();
const profileCache = new Map();

const POLL_MS = 1500;
const CHAT_POLL_MS = 5000;
const HEARTBEAT_MS = 15000;
const DRIFT_SECONDS = 2.5;

function selfProfile() {
  const account = api.session.accountInfo;
  return {
    userId: account?.userId ?? 0,
    nickname: account?.nickname || "我",
    avatar: account?.avatarUrl || "",
  };
}

function coverOf(track) {
  const raw = track?.album?.picUrl;
  if (!raw) return "";
  const url = String(raw).replace(/^http:/i, "https:");
  return `${url}${url.includes("?") ? "&" : "?"}param=400y400`;
}

async function getProfile(userId) {
  const id = Number(userId);
  if (!id) return null;
  if (profileCache.has(id)) return profileCache.get(id);
  const detail = await api.session.client.userDetail(id);
  const user = detail?.user;
  if (!user) return null;
  const profile = { userId: id, nickname: user.nickname || String(id), avatar: user.avatarUrl || "" };
  profileCache.set(id, profile);
  return profile;
}

function clearChatTimer() {
  if (chatTimer) clearInterval(chatTimer);
  chatTimer = null;
}

function startChatTimer() {
  clearChatTimer();
  if (!roomId || (roomKind !== "multi" && !state.inviterId)) return;
  chatTimer = setInterval(() => {
    void loadChat();
  }, CHAT_POLL_MS);
}

function clearHeartbeat() {
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  heartbeatTimer = null;
}

async function heartbeat() {
  if (!roomId) return;
  const live = api.player.state();
  if (!live.track?.id) return;
  try {
    if (roomKind === "multi") {
      await eapi("listen/together/multi/match/heartbeat", { roomId: String(roomId) });
      return;
    }
    const form = api.session.client.listenForm;
    if (typeof form !== "function") return;
    await form.call(api.session.client, "/api/listen/together/heartbeat", {
      roomId: String(roomId),
      songId: String(live.track.id),
      playStatus: live.playing ? "1" : "0",
      progress: String(Math.max(0, Math.round(live.position * 1000))),
    });
  } catch (err) {
    api.log?.("heartbeat failed", String(err));
  }
}

function startHeartbeat() {
  clearHeartbeat();
  if (!roomId) return;
  void heartbeat();
  heartbeatTimer = setInterval(() => {
    void heartbeat();
  }, HEARTBEAT_MS);
}

function post() {
  api.post({ type: "listen", listen: state });
  syncStatusBar();
}

function truncate(value, length) {
  const text = String(value || "");
  return text.length > length ? `${text.slice(0, length - 1)}…` : text;
}

function statusText() {
  if (state.status === "connected") {
    const name = state.trackName ? ` · ${truncate(state.trackName, 16)}` : "";
    return `$(users) 一起听${name}`;
  }
  if (state.status === "joining") return "$(users) 一起听 · 加入中";
  if (state.status === "error") return "$(users) 一起听 · 失败";
  return "$(users) 一起听";
}

function tooltipText() {
  if (state.status === "connected") {
    const parts = ["一起听歌"];
    if (state.trackName) parts.push(`${state.trackName} - ${state.artists || ""}`.trim());
    if (state.roomId) parts.push(`房间 ${state.roomId}`);
    return parts.join("\n");
  }
  return state.message || "一起听歌";
}

function disposeStatusBar() {
  statusBar?.dispose?.();
  statusBar = null;
}

function syncStatusBar() {
  const visible = api.getPluginSettings(api.id)?.showStatusBar !== false;
  if (!visible) {
    disposeStatusBar();
    return;
  }
  if (!statusBar) {
    statusBar = api.createStatusBarItem({
      text: statusText(),
      tooltip: tooltipText(),
      priority: 120.5,
      onClick: () => {
        api.post({ type: "listen-page" });
        post();
      },
    });
  }
  statusBar.setText(statusText());
  statusBar.setTooltip?.(tooltipText());
  statusBar.show();
}

function toNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function cleanInviteText(value) {
  return String(value || "")
    .replace(/\\_/g, "_")
    .replace(/\\&/g, "&")
    .replace(/\\\//g, "/")
    .replace(/&amp;/g, "&")
    .trim();
}

async function resolveShortUrl(url) {
  try {
    const response = await fetch(url, {
      redirect: "follow",
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout?.(15000),
    });
    return String(response.url || "");
  } catch {
    return "";
  }
}

function parseInviteQuery(text) {
  const room = /[?&#]room_?id=([A-Za-z0-9_-]{1,80})/i.exec(text);
  if (!room) return null;
  const uid = /[?&#]inviter_?uid=(\d{1,20})/i.exec(text);
  const id = /[?&#]inviter_?id=(\d{1,20})/i.exec(text);
  if (uid) return { kind: "multi", roomId: room[1], inviterUid: uid[1], inviterId: id ? id[1] : "" };
  if (id) return { kind: "double", roomId: room[1], inviterId: id[1], inviterUid: "" };
  const roomLoose = /room_?id["'=:\s]+([A-Za-z0-9_-]{1,80})/i.exec(text);
  const uidLoose = /inviter_?uid["'=:\s]+(\d{1,20})/i.exec(text);
  const idLoose = /inviter_?id["'=:\s]+(\d{1,20})/i.exec(text);
  if (roomLoose && uidLoose) return { kind: "multi", roomId: roomLoose[1], inviterUid: uidLoose[1], inviterId: idLoose ? idLoose[1] : "" };
  if (roomLoose && idLoose) return { kind: "double", roomId: roomLoose[1], inviterId: idLoose[1], inviterUid: "" };
  return null;
}

async function parseInvite(input) {
  let text = cleanInviteText(input);
  if (!text) throw new Error("请输入邀请链接或 roomId inviterId");
  try {
    text = decodeURIComponent(text);
  } catch {
    /* keep raw text */
  }
  const urls = text.match(/https?:\/\/[^\s<>"'，。；、）)\]]+/g) || [];
  const candidates = urls.length ? urls : [text];
  for (const rawUrl of candidates) {
    const url = rawUrl.replace(/[)\]}>"'，。；、]+$/, "");
    if (/163cn\.(tv|link)|url\.cn/i.test(url)) {
      const resolved = await resolveShortUrl(url);
      if (resolved && resolved !== url) return parseInvite(resolved);
      throw new Error("短链接展开失败，请复制手机端分享的完整邀请链接");
    }
    const parsed = parseInviteQuery(url);
    if (parsed) return parsed;
  }
  const pair = text.match(/^\s*([A-Za-z0-9_-]+)[\s,]+(\d+)\s*$/);
  if (pair) return { kind: "double", roomId: pair[1], inviterId: pair[2], inviterUid: "" };
  throw new Error("无法识别邀请信息；多人房链接需要包含 roomId 和 inviterUid，双人房需要 inviterId");
}

async function eapi(path, payload = {}) {
  const http = api.session.client?.http;
  if (!http || typeof http.request !== "function") {
    throw new Error("当前主插件版本不支持多人一起听接口");
  }
  const apiPath = path.startsWith("/api/") ? path : `/api/${path.replace(/^\/+/, "")}`;
  const jar = api.session.jar;
  const saved = jar ? { os: jar.get("os"), appver: jar.get("appver"), osver: jar.get("osver") } : null;
  try {
    if (jar) {
      jar.set("os", "android");
      jar.set("appver", "8.10.90");
      jar.set("osver", "Android 13");
    }
    return await http.request(apiPath, payload, {
      headers: { "User-Agent": "NeteaseMusic 9.0.90/5038 (iPhone; iOS 16.2; zh_CN)" },
    });
  } finally {
    if (jar && saved) {
      jar.set("os", saved.os || "pc");
      jar.set("appver", saved.appver || "3.1.17.204416");
      jar.set("osver", saved.osver || "Microsoft-Windows-10-Professional-build-19045-64bit");
    }
  }
}

async function fetchCheckToken() {
  try {
    const response = await fetch("https://ac.dun.163yun.com/v3/b?pn=YD00000558929251", {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout?.(10000),
    });
    const text = await response.text();
    const match = /null\(\[(\d+),\d+,"([^"]+)"\]\)/.exec(text);
    return match && match[1] === "200" ? match[2] : "";
  } catch {
    return "";
  }
}

async function acceptMultiInvite(room, uid) {
  const checkToken = await fetchCheckToken();
  if (!checkToken) throw new Error("多人房校验 token 获取失败，请检查网络后重试");
  const raw = await eapi("listen/together/multi/match/ack", {
    roomId: String(room),
    inviterUid: String(uid),
    agree: true,
    checkToken,
  });
  const data = raw?.data ?? raw;
  if (data?.success === false) {
    const type = String(data?.failedType ?? data?.failedCode ?? "MULTI_ACK_FAILED");
    const message = String(data?.failedMessage ?? "");
    throw new Error(message ? `${type}：${message}` : type);
  }
  return data;
}

function resolvePlaying(command) {
  const status = String(command?.playStatus ?? "").toUpperCase();
  const type = String(command?.commandType ?? "").toUpperCase();
  if (status === "1" || status === "TRUE") return true;
  if (status === "0" || status === "FALSE") return false;
  if (status.includes("PAUSE")) return false;
  if (status.includes("PLAY")) return true;
  if (type.includes("PAUSE")) return false;
  if (type.includes("PLAY") || type.includes("GOTO")) return true;
  return undefined;
}

async function getTrack(id) {
  if (!id) return null;
  if (trackCache.has(id)) return trackCache.get(id);
  const list = await api.session.client.songDetail([id]);
  const track = (list || []).find((item) => item.id === id) || (list || [])[0] || null;
  if (track) trackCache.set(id, track);
  return track;
}

function clearPoll() {
  if (pollTimer) clearTimeout(pollTimer);
  pollTimer = null;
}

function schedule() {
  clearPoll();
  if (state.status !== "connected" || !roomId) return;
  pollTimer = setTimeout(async () => {
    try {
      await refresh();
    } catch (err) {
      state = { ...state, message: `同步中断：${err.message}`, playing: api.player.isPlaying };
      post();
    }
    schedule();
  }, POLL_MS);
}

async function loadChat() {
  if (!roomId || chatLoading) return;
  if (roomKind === "multi" ? !chatroomId : !state.inviterId) return;
  chatLoading = true;
  try {
    const selfId = Number(api.session.accountInfo?.userId ?? 0);
    if (roomKind === "multi") {
      const raw = await eapi("listen/together/multi/match/msg/history", {
        roomId: String(roomId),
        direction: 0,
        page: JSON.stringify({ size: 30 }),
      });
      const data = raw?.data ?? raw;
      const rows = Array.isArray(data?.records) ? data.records : [];
      const messages = rows
        .map((row, index) => ({
          id: String(row?.id ?? row?.msgId ?? `${row?.sendTime ?? 0}-${index}`),
          text: String(row?.imChatRoomMsgBody?.text ?? "").trim(),
          time: Number(row?.sendTime ?? 0),
          self: Number(row?.sendUid ?? 0) === selfId,
          from: String(row?.nickname ?? ""),
        }))
        .filter((item) => item.text)
        .reverse()
        .slice(-40);
      state = { ...state, chat: messages };
    } else {
      const messages = await api.session.client.privateHistory(Number(state.inviterId), 30);
      state = {
        ...state,
        chat: (messages || []).slice(-40).map((message) => ({
          id: message.id,
          text: String(message.content ?? ""),
          time: Number(message.time) < 1e12 ? Number(message.time) * 1000 : Number(message.time),
          self: Number(message.fromUserId) === selfId,
          from: String(state.inviter?.nickname ?? ""),
        })),
      };
    }
    post();
  } catch (err) {
    api.log?.("load chat failed", String(err));
  } finally {
    chatLoading = false;
  }
}

async function sendChat(text) {
  const body = String(text || "").trim();
  if (!body) return;
  if (roomKind === "multi") {
    if (!chatroomId) throw new Error("多人房聊天室还没有准备好");
    await eapi("middle/im/chatroom/send", {
      chatroomId: String(chatroomId),
      msgType: 0,
      clientExt: JSON.stringify({ bizType: "listenTogether", ltType: "MULTI_MATCH_SONG", roomId: String(roomId) }),
      msgBody: JSON.stringify({ msg: body.slice(0, 200), msgType: 0 }),
    });
  } else {
    if (!state.inviterId) throw new Error("当前房间没有可用的聊天对象");
    await api.session.client.sendPrivateMessage(Number(state.inviterId), body.slice(0, 200));
  }
  await loadChat();
}

async function trySongAction(paths, payload) {
  let lastError;
  for (const path of paths) {
    try {
      const raw = await eapi(path, payload);
      const data = raw?.data ?? raw;
      if (data?.success === false) {
        throw new Error(data?.failedMessage || data?.failedType || "操作没有生效");
      }
      api.log?.("multi song action", { path, roomId });
      return raw;
    } catch (err) {
      lastError = err;
      if (!/接口未找到|404|Unexpected response|NOT_FOUND/i.test(String(err.message))) throw err;
      api.log?.("multi song action retry", { path, error: String(err.message) });
    }
  }
  throw lastError || new Error("多人房操作失败");
}

async function recommendListenSong(songId) {
  const targetId = Number(songId);
  if (!targetId) throw new Error("没有拿到歌曲 ID");
  if (roomKind !== "multi" || !roomId) throw new Error("当前不在多人一起听房间");
  await trySongAction(
    [
      "listen/together/multi/match/song/add",
      "listen/together/multi/match/song/recommend",
      "listen/together/multi/match/song/command",
    ],
    { roomId: String(roomId), songId: String(targetId), commandType: "ADD" },
  );
  await refresh({ force: true });
  await new Promise((resolve) => setTimeout(resolve, 500));
  if (!state.queue?.some((item) => Number(item.id) === targetId)) {
    throw new Error("推荐请求已发送，但房间歌单没有变化");
  }
  api.toast("已推荐到播放列表", "success");
}

async function deleteListenSong(songId, bizId) {
  if (roomKind !== "multi" || !roomId) throw new Error("当前不在多人一起听房间");
  await trySongAction(
    [
      "listen/together/multi/match/song/del",
      "listen/together/multi/match/song/delete",
      "listen/together/multi/match/song/remove",
    ],
    { roomId: String(roomId), songId: String(songId || ""), songBizId: String(bizId || "") },
  );
  api.toast("已从歌单移除", "success");
  await refresh({ force: true });
}

async function upListenSong(songId, bizId) {
  if (roomKind !== "multi" || !roomId) throw new Error("当前不在多人一起听房间");
  await trySongAction(
    [
      "listen/together/multi/match/song/zan",
      "listen/together/multi/match/song/up",
      "listen/together/multi/match/song/top",
    ],
    { roomId: String(roomId), songId: String(songId || ""), songBizId: String(bizId || "") },
  );
  api.toast("已 up", "success");
  await refresh({ force: true });
}

async function loadQueue(room) {
  const items = room?.playlist?.displayList?.result || [];
  const ids = items
    .map((item) => Number(typeof item === "object" && item ? item.songId : item))
    .filter((id) => Number.isFinite(id) && id > 0)
    .slice(0, 100);
  const signature = ids.join(",");
  if (signature === queueSignature) return;
  queueSignature = signature;
  if (!ids.length) {
    state = { ...state, queue: [] };
    post();
    return;
  }
  try {
    const tracks = await api.session.client.songDetail(ids);
    const byId = new Map((tracks || []).map((track) => [track.id, track]));
    state = {
      ...state,
      queue: ids
        .map((id) => byId.get(id))
        .filter(Boolean)
        .map((track) => ({
          id: track.id,
          name: track.name,
          artists: (track.artists || []).map((artist) => artist.name).filter(Boolean).join(" / "),
          duration: Math.round((track.duration || 0) / 1000),
          cover: coverOf(track),
        })),
    };
    post();
  } catch (err) {
    queueSignature = "";
    api.log?.("load queue failed", String(err));
  }
}

function songIdOf(value) {
  if (value == null) return 0;
  if (typeof value === "object") {
    return Number(value.id ?? value.songId ?? value.songID ?? value.playSongId ?? value.resourceId ?? 0);
  }
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function pickMultiSong(play, snap, data) {
  const candidates = [
    play?.playSong,
    play?.song,
    play?.songInfo,
    play?.curSong,
    play?.currentSong,
    snap?.playSong,
    snap?.song,
    snap?.curSong,
    snap?.currentSong,
    data?.playSong,
    data?.song,
    data?.curSong,
    data?.currentSong,
  ];
  for (const candidate of candidates) {
    let value = candidate;
    if (typeof value === "string" && value.trim().startsWith("{")) {
      try {
        value = JSON.parse(value);
      } catch {
        /* keep string */
      }
    }
    const id = songIdOf(value);
    if (id) return typeof value === "object" ? value : { id };
  }
  const direct = songIdOf(play);
  return direct ? play : null;
}

function multiQueueSources(play, snap, data) {
  const keys = [
    "roomPlayList",
    "playList",
    "songList",
    "multiLtRoomSongList",
    "roomSongs",
    "roomSongList",
    "playSongList",
    "multiLtRoomPlayList",
    "roomPlaylist",
    "songs",
    "queue",
    "nextSongs",
    "waitSongs",
  ];
  const out = [];
  const consider = (source) => {
    if (!source || typeof source !== "object") return;
    for (const key of keys) {
      const value = source[key];
      if (!value) continue;
      if (Array.isArray(value)) {
        out.push(value);
      } else if (typeof value === "object") {
        if (songIdOf(value)) out.push([value]);
        for (const sub of ["playList", "songs", "list", "songList", "records", "nextSongs"]) {
          if (Array.isArray(value[sub])) out.push(value[sub]);
        }
      }
    }
  };
  consider(play);
  consider(snap);
  consider(data);
  return out;
}

function multiQueueItem(entry) {
  const song = entry?.song ?? entry?.playSong ?? entry?.songInfo ?? entry;
  const id = songIdOf(song) || songIdOf(entry);
  if (!id) return null;
  const artists = Array.isArray(song?.ar)
    ? song.ar.map((item) => item?.name).filter(Boolean).join(" / ")
    : Array.isArray(song?.artists)
      ? song.artists.map((item) => item?.name ?? item).filter(Boolean).join(" / ")
      : String(entry?.artist ?? entry?.artists ?? "");
  return {
    id,
    bizId: Number(song?.songBizId ?? entry?.songBizId ?? entry?.bizId ?? 0),
    name: String(song?.name ?? entry?.songName ?? entry?.name ?? ""),
    artists,
    duration: Math.round(Number(song?.dt ?? song?.duration ?? entry?.duration ?? 0) / 1000),
    cover: String(song?.al?.picUrl ?? entry?.cover ?? ""),
  };
}

function normalizeMulti(raw) {
  const data = raw?.data ?? raw ?? {};
  const snap = data.multiLtRoomSnapshot ?? data.roomSnapshot ?? data.roomInfo ?? data;
  const play = snap.roomPlaySongInfo ?? data.roomPlaySongInfo ?? {};
  const song = pickMultiSong(play, snap, data);
  const agg = snap.multiLtRoomUserAgg ?? data.multiLtRoomUserAgg ?? {};
  const members = [];
  const push = (value) => {
    const id = Number(value?.userId ?? value?.uid ?? 0);
    if (!id || members.some((item) => item.userId === id)) return;
    members.push({
      userId: id,
      nickname: String(value.nickname ?? value.nickName ?? value.userName ?? ""),
      avatar: String(value.avatarUrl ?? ""),
    });
  };
  for (const item of agg.onlineUserInfos ?? []) push(item);
  for (const item of snap.roomUsers ?? []) push(item);
  const queue = [];
  const current = multiQueueItem(play.playSong ?? song);
  if (current) queue.push(current);
  for (const list of multiQueueSources(play, snap, data)) {
    for (const entry of list) {
      const item = multiQueueItem(entry);
      if (item && !queue.some((existing) => existing.id === item.id)) queue.push(item);
    }
  }
  const statusRaw = String(play.playStatus ?? play.status ?? data.playStatus ?? "").toUpperCase();
  const playing = statusRaw.includes("PAUSE") || statusRaw === "0" ? false : true;
  return {
    inRoom: data.inRoom !== false,
    roomId: String(snap.roomId ?? data.roomId ?? roomId ?? ""),
    chatroomId: String(snap.chatRoomId ?? snap.multiRoomInfoDTO?.chatRoomId ?? data.chatroomId ?? ""),
    members,
    targetId: songIdOf(song) || songIdOf(play) || songIdOf(data),
    progress: Math.max(
      0,
      Number(play.playedTime ?? play.progress ?? play.playProgress ?? data.progress ?? 0),
    ),
    playing,
    song,
    queue,
    snapshot: snap,
  };
}

async function loadQueueMulti() {
  if (roomKind !== "multi" || !roomId) return;
  try {
    const room = await api.session.client.listenTogetherRoom(roomId);
    await loadQueue(room);
  } catch {
    /* multi rooms do not always expose playlist/get */
  }
}

async function loadMultiQueue(view) {
  const items = view.queue || [];
  if (!items.length) return;
  const signature = items.map((item) => item.id).join(",");
  if (signature === queueSignature) return;
  queueSignature = signature;
  state = { ...state, queue: items };
  post();
  const ids = items.map((item) => item.id);
  try {
    const tracks = await api.session.client.songDetail(ids);
    const byId = new Map((tracks || []).map((track) => [track.id, track]));
    state = {
      ...state,
      queue: items
        .map((item) => {
          const track = byId.get(item.id);
          if (!track) return item.name ? item : null;
          return {
            id: track.id,
            bizId: item.bizId || 0,
            name: track.name,
            artists: (track.artists || []).map((artist) => artist.name).filter(Boolean).join(" / "),
            duration: Math.round((track.duration || 0) / 1000),
            cover: coverOf(track),
          };
        })
        .filter(Boolean),
    };
    post();
  } catch (err) {
    api.log?.("load multi queue failed", String(err));
  }
}

async function refreshMulti(options) {
  const raw = await eapi("listen/together/multi/match/status/get", {});
  const rawJson = JSON.stringify(raw);
  if (rawJson && rawJson !== multiLogSig) {
    multiLogSig = rawJson;
    api.log?.("multi status", rawJson.slice(0, 8000));
  }
  const view = normalizeMulti(raw);
  if (!view.inRoom) {
    clearHeartbeat();
    clearChatTimer();
    state = { ...state, status: "error", message: "房间已结束", playing: false };
    post();
    return;
  }
  if (view.roomId) roomId = view.roomId;
  if (view.chatroomId) chatroomId = view.chatroomId;
  const self = selfProfile();
  const members = (view.members.length ? view.members : state.members || []).map((member) =>
    Number(member.userId) === Number(self.userId)
      ? { ...member, nickname: member.nickname || self.nickname, avatar: member.avatar || self.avatar }
      : member,
  );
  if (!members.some((member) => Number(member.userId) === Number(self.userId))) members.unshift(self);
  chatroomId = view.chatroomId || chatroomId;
  const track = view.targetId ? await getTrack(view.targetId) : null;
  const progress = view.progress / 1000;
  const command = {
    targetSongId: view.targetId,
    progress: view.progress,
    playStatus: view.playing ? "PLAY" : "PAUSE",
    clientSeq: `${view.targetId}|${Math.floor(progress)}`,
  };
  applyState(command, track, members);
  if (view.queue.length) void loadMultiQueue(view);
  else void loadQueueMulti();
  if (!view.targetId) {
    state = {
      ...state,
      message: "已加入，等待手机端播放…",
      playing: false,
      position: 0,
      duration: 0,
    };
    post();
    return;
  }
  try {
    await applyPlayback(command, track, progress, view.playing, Boolean(options.force));
  } catch (err) {
    state = { ...state, syncing: false, message: `同步失败：${err.message}` };
    post();
    return;
  }
  const live = api.player.state();
  state = {
    ...state,
    position: live.position,
    playing: live.playing,
    syncing: false,
    message: view.playing ? "跟随房间播放" : "房间已暂停",
    members,
    roomKind: "multi",
    chatKind: "room",
    chatroomId,
  };
  post();
}

function applyState(command, track, members) {
  const targetId = toNumber(command?.targetSongId ?? command?.songId);
  const progress = Math.max(0, toNumber(command?.progress) / 1000);
  const playing = resolvePlaying(command);
  const shown = track || (targetId ? null : api.player.current);
  state = {
    status: "connected",
    roomId,
    inviterId: state.inviterId,
    trackId: targetId || shown?.id,
    trackName: shown?.name,
    artists: (shown?.artists || []).map((artist) => artist.name).filter(Boolean).join(" / "),
    album: shown?.album?.name || "",
    cover: coverOf(shown),
    duration: shown?.duration ? Math.round(shown.duration / 1000) : 0,
    position: progress,
    playing: playing === undefined ? api.player.isPlaying : playing,
    message: playing === false ? "房间已暂停" : "跟随房间播放",
    self: selfProfile(),
    inviter: state.inviter || null,
    inviterUid: state.inviterUid || inviterUid,
    roomKind,
    members: members || state.members || (state.inviter ? [selfProfile(), state.inviter] : [selfProfile()]),
    chatroomId: state.chatroomId || chatroomId,
    queue: state.queue || [],
    chat: state.chat || [],
    chatKind: roomKind === "multi" ? "room" : state.inviterId ? "private" : "",
    invite:
      roomKind === "multi"
        ? state.inviterUid
          ? `roomId=${roomId}&inviterUid=${state.inviterUid}`
          : ""
        : state.inviterId
          ? `roomId=${roomId}&inviterId=${state.inviterId}`
          : "",
    syncedAt: Date.now(),
  };
  post();
}

async function applyPlayback(command, track, progress, playing, force) {
  if (applying) return;
  const targetId = toNumber(command?.targetSongId ?? command?.songId);
  if (!targetId) return;
  const player = api.player;
  const current = player.state();
  const sameTrack = current.track?.id === targetId;
  const seq = toNumber(command?.clientSeq);
  const key = `${seq}|${targetId}|${playing}|${progress.toFixed(2)}`;
  const keyChanged = !syncBase || syncBase.key !== key;

  if (!sameTrack) {
    applying = true;
    try {
      const nextTrack = track || (await getTrack(targetId));
      if (!nextTrack) throw new Error("无法获取房间歌曲详情");
      state = { ...state, message: `正在同步《${nextTrack.name}》…`, syncing: true };
      post();
      await player.playTrack(nextTrack);
      if (progress > 0) await player.seek(progress);
      if (playing === false) await player.pause();
      syncBase = { key, at: Date.now(), position: progress, seq, trackId: targetId };
      state = {
        ...state,
        syncing: false,
        message: playing === false ? "房间已暂停" : "跟随房间播放",
      };
      post();
    } catch (err) {
      state = { ...state, syncing: false, message: `同步失败：${err.message}` };
      post();
      throw err;
    } finally {
      applying = false;
    }
    return;
  }

  if (keyChanged || force) {
    syncBase = { key, at: Date.now(), position: progress, seq, trackId: targetId };
    const position = player.state().position;
    if (progress > 0 && (force || Math.abs(position - progress) > DRIFT_SECONDS)) {
      await player.seek(progress);
    }
  }

  const live = player.state();
  if (playing === true && !live.playing && !live.loading) {
    await player.resume();
  } else if (playing === false && live.playing) {
    await player.pause();
  }
}

async function refresh(options = {}) {
  if (!roomId || refreshing) return;
  refreshing = true;
  try {
    if (roomKind === "multi") {
      await refreshMulti(options);
      return;
    }
    const room = await api.session.client.listenTogetherRoom(roomId);
    const command = room?.playCommand;
    void loadQueue(room);
    if (!command) {
      state = {
        status: "connected",
        roomId,
        inviterId: state.inviterId,
        message: "已加入，等待手机端开始播放…",
        playing: api.player.isPlaying,
        self: selfProfile(),
        inviter: state.inviter || null,
        queue: state.queue || [],
        chat: state.chat || [],
        chatKind: state.inviterId ? "private" : "",
        invite: roomId && state.inviterId ? `roomId=${roomId}&inviterId=${state.inviterId}` : "",
      };
      post();
      return;
    }

    const targetId = toNumber(command.targetSongId ?? command.songId);
    const track = targetId ? await getTrack(targetId) : api.player.current;
    const progress = Math.max(0, toNumber(command.progress) / 1000);
    const playing = resolvePlaying(command);
    applyState(command, track);
    if (!targetId) {
      state = { ...state, message: "已加入，等待手机端播放…" };
      post();
      return;
    }
    try {
      await applyPlayback(command, track, progress, playing, Boolean(options.force));
    } catch (err) {
      state = { ...state, syncing: false, message: `同步失败：${err.message}` };
      post();
      return;
    }
    const live = api.player.state();
    state = {
      ...state,
      position: live.position,
      playing: live.playing,
      syncing: false,
      message: playing === false ? "房间已暂停" : "跟随房间播放",
    };
    post();
  } finally {
    refreshing = false;
  }
}

async function join(input) {
  if (!api.session.loggedIn) throw new Error("请先登录网易云音乐");
  const invite = await parseInvite(input);
  clearPoll();
  clearChatTimer();
  clearHeartbeat();
  roomId = "";
  syncBase = null;
  queueSignature = "";
  trackCache.clear();
  roomKind = invite.kind;
  inviterUid = invite.inviterUid || "";
  chatroomId = "";
  const inviterKey = invite.kind === "multi" ? invite.inviterUid : invite.inviterId;
  state = {
    status: "joining",
    roomId: invite.roomId,
    inviterId: invite.inviterId || "",
    inviterUid,
    roomKind,
    message: invite.kind === "multi" ? "正在校验多人房邀请…" : "正在接受邀请…",
    playing: api.player.isPlaying,
    self: selfProfile(),
    inviter: null,
    members: [selfProfile()],
    queue: [],
    chat: [],
    chatKind: invite.kind === "multi" ? "room" : "private",
    invite:
      invite.kind === "multi"
        ? `roomId=${invite.roomId}&inviterUid=${invite.inviterUid}`
        : `roomId=${invite.roomId}&inviterId=${invite.inviterId}`,
  };
  post();
  if (invite.kind === "multi") {
    await acceptMultiInvite(invite.roomId, invite.inviterUid);
  } else {
    await api.session.client.acceptListenTogether(invite.roomId, invite.inviterId);
  }
  roomId = invite.roomId;
  api.post({ type: "listen-page" });
  if (inviterKey) {
    void getProfile(inviterKey)
      .then((inviter) => {
        if (!inviter) return;
        state = { ...state, inviter, members: roomKind === "multi" ? state.members : [selfProfile(), inviter] };
        post();
      })
      .catch(() => undefined);
  }
  try {
    await refresh({ force: true });
  } catch (err) {
    state = {
      ...state,
      status: "connected",
      message: `已加入，等待房间数据：${err.message}`,
      playing: api.player.isPlaying,
    };
    post();
  }
  startChatTimer();
  void loadChat();
  startHeartbeat();
  schedule();
  api.toast(invite.kind === "multi" ? "已加入多人一起听房间" : "已加入一起听房间", "success");
}

function leave() {
  clearPoll();
  clearChatTimer();
  clearHeartbeat();
  if (roomKind === "multi" && roomId) {
    void eapi("listen/together/multi/match/exit", { roomId: String(roomId), exitType: "NORMAL_END" }).catch(() => undefined);
  }
  roomId = "";
  roomKind = "double";
  inviterUid = "";
  chatroomId = "";
  syncBase = null;
  queueSignature = "";
  trackCache.clear();
  state = { status: "idle", self: selfProfile() };
  post();
}

async function syncNow() {
  if (!roomId) {
    api.toast("还没有加入一起听房间", "info");
    return;
  }
  try {
    await refresh({ force: true });
    api.toast("已按房间进度重新同步", "success");
  } catch (err) {
    api.toast(`同步失败：${err.message}`, "error");
  }
}

exports.activate = (pluginApi) => {
  api = pluginApi;
  unsubscribeSettings = api.onPluginSettings(() => syncStatusBar());
  api.registerCommand("joinListen", async (payload) => {
    try {
      await join(payload?.input);
    } catch (err) {
      api.log?.("join listen failed", {
        message: err.message,
        code: err.code,
        status: err.status,
        body: typeof err.body === "string" ? err.body.slice(0, 300) : err.body,
      });
      state = { ...state, status: "error", message: err.message, playing: api.player.isPlaying };
      post();
      api.toast(`加入一起听失败：${err.message}`, "error");
    }
  });
  api.registerCommand("leaveListen", () => leave());
  api.registerCommand("syncListen", () => syncNow());
  api.registerCommand("sendListenChat", async (payload) => {
    try {
      await sendChat(payload?.text);
    } catch (err) {
      state = { ...state, message: `发送失败：${err.message}` };
      post();
      api.toast(`发送失败：${err.message}`, "error");
    }
  });
  api.registerCommand("recommendListenSong", async (payload) => {
    try {
      await recommendListenSong(payload?.id);
    } catch (err) {
      api.log?.("recommend song failed", { message: err.message, body: err.body });
      api.toast(`推荐失败：${err.message}`, "error");
    }
  });
  api.registerCommand("deleteListenSong", async (payload) => {
    try {
      await deleteListenSong(payload?.id, payload?.bizId);
    } catch (err) {
      api.log?.("delete song failed", { message: err.message, body: err.body });
      api.toast(`删除失败：${err.message}`, "error");
    }
  });
  api.registerCommand("upListenSong", async (payload) => {
    try {
      await upListenSong(payload?.id, payload?.bizId);
    } catch (err) {
      api.log?.("up song failed", { message: err.message, body: err.body });
      api.toast(`up 失败：${err.message}`, "error");
    }
  });
  state = { ...state, self: selfProfile() };
  syncStatusBar();
  post();
};

exports.deactivate = () => {
  clearPoll();
  clearChatTimer();
  roomId = "";
  syncBase = null;
  queueSignature = "";
  trackCache.clear();
  state = { status: "idle", self: selfProfile() };
  unsubscribeSettings?.();
  unsubscribeSettings = null;
  disposeStatusBar();
};

