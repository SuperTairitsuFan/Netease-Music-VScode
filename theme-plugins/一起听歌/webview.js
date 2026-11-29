(() => {
  const PLUGIN_ID = "一起听歌";
  const api = window.__neteasePluginApi;
  if (!api) return;

  let page = null;
  let refs = null;
  let recommendModal = null;
  let peopleSig = "";
  let queueSig = "";
  let chatSig = "";

  function cleanup() {
    page?.remove();
    recommendModal?.remove();
    page = null;
    refs = null;
    recommendModal = null;
    window.removeEventListener("netease-listen", onListen);
    window.removeEventListener("netease-plugin-unload", onUnload);
    window.removeEventListener("message", onHostMessage);
    window.removeEventListener("click", onSongClick, true);
    document.removeEventListener("keydown", onKey, true);
  }

  function listenState() {
    return api.getListen?.() || { status: "idle" };
  }

  function formatTime(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
  }

  function clock(ms) {
    const value = Number(ms) || 0;
    if (!value) return "";
    const date = new Date(value);
    return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  }

  function stateLabel(listen) {
    if (!listen || listen.status === "idle") return "未加入";
    if (listen.status === "joining") return "正在加入…";
    if (listen.status === "error") return "加入失败";
    if (listen.status === "connected") return "已连接";
    return listen.status;
  }

  function avatar(profile, fallback) {
    const box = document.createElement("span");
    box.className = "listen-avatar";
    if (profile?.avatar) {
      const img = document.createElement("img");
      img.src = profile.avatar;
      img.alt = "";
      img.loading = "lazy";
      box.appendChild(img);
    } else {
      box.textContent = String(profile?.nickname || fallback || "?").slice(0, 1);
    }
    return box;
  }

  function personRow(profile, role) {
    const row = document.createElement("div");
    row.className = "listen-person";
    row.appendChild(avatar(profile, role));
    const info = document.createElement("div");
    info.className = "listen-person-info";
    const name = document.createElement("div");
    name.className = "listen-person-name";
    name.textContent = profile?.nickname || "等待加入";
    const tag = document.createElement("div");
    tag.className = "listen-person-role";
    tag.textContent = role;
    info.append(name, tag);
    row.appendChild(info);
    return row;
  }

  function renderPeople(listen) {
    const self = listen.self || { userId: 0, nickname: "我", avatar: "" };
    const inviter = listen.inviter || null;
    const members =
      Array.isArray(listen.members) && listen.members.length
        ? listen.members
        : [self, inviter].filter(Boolean);
    const sig = JSON.stringify([
      listen.status,
      listen.roomKind,
      members.map((member) => [member.userId, member.nickname, member.avatar]),
    ]);
    if (sig === peopleSig) return;
    peopleSig = sig;
    refs.people.replaceChildren();
    for (const member of members) {
      const isSelf = Number(member.userId) === Number(self.userId);
      const isInviter = inviter && Number(member.userId) === Number(inviter.userId);
      refs.people.appendChild(personRow(member, isSelf ? "我" : isInviter ? "邀请者" : "成员"));
    }
    const multi = listen.roomKind === "multi";
    refs.peopleCount.textContent =
      listen.status === "connected" ? `${members.length} 人${multi ? " · 多人房" : " · 双人房"}` : "未加入";
  }

  function renderNow(listen) {
    const connected = listen.status === "connected";
    const title = listen.trackName || (connected ? "等待手机端开始播放" : "还没有一起听房间");
    const artist = listen.artists || (connected ? "手机端播放后会自动同步" : "在手机端创建一起听后粘贴邀请");
    refs.nowTitle.textContent = title;
    refs.nowArtist.textContent = artist;
    refs.nowAlbum.textContent = listen.album || "";
    refs.nowState.textContent = connected
      ? listen.trackName
        ? listen.playing
          ? "播放中"
          : "已暂停"
        : "等待播放"
      : "未连接";
    refs.nowState.dataset.playing = listen.playing ? "1" : "0";
    const duration = Number(listen.duration) || 0;
    const position = Number(listen.position) || 0;
    const pct = duration > 0 ? Math.max(0, Math.min(1, position / duration)) : 0;
    refs.nowProgress.style.width = `${pct * 100}%`;
    refs.nowPosition.textContent = formatTime(position);
    refs.nowDuration.textContent = duration ? formatTime(duration) : "--:--";
    if (listen.cover) {
      refs.nowCover.style.backgroundImage = `url("${listen.cover}")`;
      refs.nowCover.classList.add("has-cover");
    } else {
      refs.nowCover.style.backgroundImage = "";
      refs.nowCover.classList.remove("has-cover");
    }
  }

  function renderQueue(listen) {
    const queue = Array.isArray(listen.queue) ? listen.queue : [];
    const multi = listen.roomKind === "multi";
    refs.queueHint.hidden = !multi;
    refs.queueHint.textContent = multi ? "多人房点歌=推荐到列表末尾，up 也在手机端；本端只跟随播放。" : "";
    const sig = `${listen.trackId}|` + queue.map((item) => `${item.id}:${item.name}`).join("|");
    if (sig === queueSig) return;
    queueSig = sig;
    refs.queue.replaceChildren();
    refs.queueCount.textContent = queue.length ? `${queue.length} 首` : "空";
    if (!queue.length) {
      const empty = document.createElement("div");
      empty.className = "listen-empty";
      empty.textContent =
        listen.roomKind === "multi"
          ? "多人房歌单暂未提供"
          : listen.status === "connected"
            ? "房间歌单为空"
            : "加入后显示房间歌单";
      refs.queue.appendChild(empty);
      return;
    }
    for (const [index, item] of queue.entries()) {
      const row = document.createElement("div");
      row.className = "listen-queue-row";
      if (item.id === listen.trackId) row.classList.add("current");
      const no = document.createElement("span");
      no.className = "listen-queue-no";
      no.textContent = String(index + 1).padStart(2, "0");
      const art = document.createElement("span");
      art.className = "listen-queue-art";
      if (item.cover) art.style.backgroundImage = `url("${item.cover}")`;
      const info = document.createElement("span");
      info.className = "listen-queue-info";
      const name = document.createElement("span");
      name.className = "listen-queue-name";
      name.textContent = item.name || "未知歌曲";
      const artist = document.createElement("span");
      artist.className = "listen-queue-artist";
      artist.textContent = item.artists || "";
      info.append(name, artist);
      const time = document.createElement("span");
      time.className = "listen-queue-time";
      time.textContent = item.duration ? formatTime(item.duration) : "";
      const tail = document.createElement("span");
      tail.className = "listen-queue-tail";
      const up = document.createElement("button");
      up.className = "listen-queue-act";
      up.dataset.act = "queue-up";
      up.title = "up 这首歌";
      up.textContent = "↑";
      tail.append(time, up);
      if (item.id !== listen.trackId) {
        const remove = document.createElement("button");
        remove.className = "listen-queue-act";
        remove.dataset.act = "queue-delete";
        remove.title = "从歌单移除";
        remove.textContent = "×";
        tail.appendChild(remove);
      }
      row.dataset.songId = String(item.id);
      row.dataset.bizId = String(item.bizId || 0);
      row.append(no, art, info, tail);
      refs.queue.appendChild(row);
    }
  }

  function renderChat(listen) {
    const chat = Array.isArray(listen.chat) ? listen.chat : [];
    const connected = listen.status === "connected";
    const canChat = connected && (listen.chatKind === "room" ? Boolean(listen.chatroomId) : Boolean(listen.inviterId));
    refs.chatInput.disabled = !canChat;
    refs.chatSend.disabled = !canChat;
    refs.chatInput.placeholder = canChat ? "说点什么…" : connected ? "当前房间聊天不可用" : "加入后可以聊天";
    refs.chatKind.textContent = listen.chatKind === "room" ? "多人房 · 聊天室" : listen.chatKind === "private" ? "双人房 · 私信" : "房间聊天";
    const sig = `${listen.inviter?.nickname || ""}|` + chat.map((item) => `${item.id}:${item.text}`).join("|");
    if (sig === chatSig) return;
    chatSig = sig;
    refs.chat.replaceChildren();
    if (!chat.length) {
      const empty = document.createElement("div");
      empty.className = "listen-empty";
      empty.textContent = canChat ? "还没有消息，打个招呼吧" : "加入一起听后这里会显示聊天";
      refs.chat.appendChild(empty);
      return;
    }
    for (const item of chat) {
      const row = document.createElement("div");
      row.className = `listen-chat-row${item.self ? " self" : ""}`;
      const meta = document.createElement("div");
      meta.className = "listen-chat-meta";
      meta.textContent = `${item.self ? "我" : item.from || listen.inviter?.nickname || "对方"}${item.time ? ` · ${clock(item.time)}` : ""}`;
      const bubble = document.createElement("div");
      bubble.className = "listen-chat-bubble";
      bubble.textContent = item.text;
      row.append(meta, bubble);
      refs.chat.appendChild(row);
    }
    refs.chat.scrollTop = refs.chat.scrollHeight;
  }

  function render(listen = listenState()) {
    if (!page) return;
    const status = listen?.status || "idle";
    page.dataset.state = status;
    refs.stateText.textContent = stateLabel(listen);
    refs.syncButton.disabled = status !== "connected";
    refs.leaveButton.disabled = status === "idle";
    refs.joinButton.disabled = status === "joining";
    refs.joinButton.textContent = status === "joining" ? "加入中…" : "加入";
    refs.copyButton.disabled = !listen?.invite;
    refs.hint.textContent =
      listen?.message ||
      (status === "connected"
        ? "本端只跟随房间，不会反向控制手机。"
        : "手机端创建官方一起听并邀请你，然后粘贴邀请信息。");
    renderPeople(listen);
    renderNow(listen);
    renderQueue(listen);
    renderChat(listen);
  }

  function buildPage() {
    page = document.createElement("div");
    page.className = "listen-page";
    page.dataset.state = "idle";
    page.hidden = true;
    page.innerHTML = `
      <header class="listen-page-head">
        <button class="listen-back" data-act="back" title="返回">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
        <div class="listen-page-title">一起听</div>
        <div class="listen-page-state"><i></i><span data-role="state-text">未加入</span></div>
        <div class="listen-page-spacer"></div>
        <button class="listen-head-btn" data-act="sync" disabled>同步进度</button>
        <button class="listen-head-btn" data-act="leave" disabled>退出</button>
      </header>
      <main class="listen-grid">
        <div class="listen-col listen-col-left">
          <section class="listen-card listen-people">
            <div class="listen-card-head"><span>加入的人</span><span class="listen-card-sub" data-role="people-count">未加入</span></div>
            <div class="listen-people-list" data-role="people"></div>
            <div class="listen-card-foot">随机匹配需在手机端发起</div>
          </section>
          <section class="listen-card listen-invite">
            <div class="listen-card-head"><span>加入 / 邀请</span></div>
            <input class="listen-input" data-role="invite-input" type="text" placeholder="官方邀请链接 / roomId inviterId" autocomplete="off">
            <div class="listen-invite-actions">
              <button class="listen-primary" data-act="join">加入</button>
              <button data-act="copy">复制邀请</button>
            </div>
            <div class="listen-card-foot" data-role="hint">手机端创建官方一起听并邀请你，然后粘贴邀请信息。</div>
          </section>
        </div>
        <div class="listen-col listen-col-center">
          <section class="listen-card listen-now">
            <div class="listen-card-head"><span>正在播放</span><span class="listen-card-sub" data-role="now-state">未连接</span></div>
            <div class="listen-now-body">
              <div class="listen-cover" data-role="cover"></div>
              <div class="listen-now-info">
                <div class="listen-now-title" data-role="now-title">还没有一起听房间</div>
                <div class="listen-now-artist" data-role="now-artist">在手机端创建一起听后粘贴邀请</div>
                <div class="listen-now-album" data-role="now-album"></div>
                <div class="listen-progress"><i data-role="progress"></i></div>
                <div class="listen-time"><span data-role="position">0:00</span><span data-role="duration">--:--</span></div>
              </div>
            </div>
          </section>
          <section class="listen-card listen-chat">
            <div class="listen-card-head"><span>聊天</span><span class="listen-card-sub" data-role="chat-kind">房间聊天</span></div>
            <div class="listen-chat-list" data-role="chat"></div>
            <form class="listen-chat-form" data-role="chat-form">
              <input data-role="chat-input" type="text" placeholder="加入后可以聊天" autocomplete="off">
              <button type="submit" data-role="chat-send" disabled>发送</button>
            </form>
          </section>
        </div>
        <section class="listen-card listen-queue">
          <div class="listen-card-head"><span>当前播放的歌单</span><span class="listen-card-sub" data-role="queue-count">空</span></div>
          <div class="listen-queue-list" data-role="queue"></div>
          <div class="listen-card-foot" data-role="queue-hint" hidden></div>
        </section>
      </main>`;
    document.body.appendChild(page);
    refs = {
      stateText: page.querySelector('[data-role="state-text"]'),
      people: page.querySelector('[data-role="people"]'),
      peopleCount: page.querySelector('[data-role="people-count"]'),
      inviteInput: page.querySelector('[data-role="invite-input"]'),
      joinButton: page.querySelector('[data-act="join"]'),
      copyButton: page.querySelector('[data-act="copy"]'),
      hint: page.querySelector('[data-role="hint"]'),
      nowCover: page.querySelector('[data-role="cover"]'),
      nowTitle: page.querySelector('[data-role="now-title"]'),
      nowArtist: page.querySelector('[data-role="now-artist"]'),
      nowAlbum: page.querySelector('[data-role="now-album"]'),
      nowState: page.querySelector('[data-role="now-state"]'),
      nowProgress: page.querySelector('[data-role="progress"]'),
      nowPosition: page.querySelector('[data-role="position"]'),
      nowDuration: page.querySelector('[data-role="duration"]'),
      queue: page.querySelector('[data-role="queue"]'),
      queueCount: page.querySelector('[data-role="queue-count"]'),
      queueHint: page.querySelector('[data-role="queue-hint"]'),
      chat: page.querySelector('[data-role="chat"]'),
      chatKind: page.querySelector('[data-role="chat-kind"]'),
      chatInput: page.querySelector('[data-role="chat-input"]'),
      chatSend: page.querySelector('[data-role="chat-send"]'),
      syncButton: page.querySelector('[data-act="sync"]'),
      leaveButton: page.querySelector('[data-act="leave"]'),
    };
    page.querySelector('[data-act="back"]').addEventListener("click", hidePage);
    refs.joinButton.addEventListener("click", () => {
      const input = refs.inviteInput.value.trim();
      if (!input) {
        refs.hint.textContent = "请先粘贴官方邀请链接或 roomId inviterId";
        refs.inviteInput.focus();
        return;
      }
      api.send("joinListen", { input });
    });
    refs.inviteInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") refs.joinButton.click();
    });
    refs.copyButton.addEventListener("click", () => {
      const listen = listenState();
      if (listen?.invite) api.send("copyText", { text: listen.invite });
    });
    refs.syncButton.addEventListener("click", () => api.send("syncListen"));
    refs.leaveButton.addEventListener("click", () => api.send("leaveListen"));
    page.querySelector('[data-role="chat-form"]').addEventListener("submit", (event) => {
      event.preventDefault();
      const text = refs.chatInput.value.trim();
      if (!text) return;
      api.send("sendListenChat", { text });
      refs.chatInput.value = "";
    });
    refs.queue.addEventListener("click", (event) => {
      const button = event.target?.closest?.("[data-act]");
      if (!button) return;
      const row = button.closest(".listen-queue-row");
      if (!row) return;
      const id = Number(row.dataset.songId || 0);
      const bizId = Number(row.dataset.bizId || 0);
      if (!id) return;
      if (button.dataset.act === "queue-delete") {
        api.send("deleteListenSong", { id, bizId });
      } else if (button.dataset.act === "queue-up") {
        api.send("upListenSong", { id, bizId });
      }
    });
  }

  function ensurePage() {
    if (page && page.isConnected) return;
    buildPage();
  }

  function showPage() {
    ensurePage();
    page.hidden = false;
    render(listenState());
  }

  function hidePage() {
    if (page) page.hidden = true;
  }

  function ensureRecommendModal() {
    if (recommendModal) return recommendModal;
    recommendModal = document.createElement("div");
    recommendModal.className = "listen-recommend-modal";
    recommendModal.hidden = true;
    recommendModal.innerHTML = `
      <div class="listen-recommend-dialog" role="dialog" aria-modal="true">
        <div class="listen-recommend-title">正在多人一起听</div>
        <div class="listen-recommend-text">是否将这首歌推荐到播放列表？</div>
        <div class="listen-recommend-song" data-role="recommend-song"></div>
        <div class="listen-recommend-actions">
          <button data-act="recommend-cancel">取消</button>
          <button class="primary" data-act="recommend-ok">推荐</button>
        </div>
      </div>`;
    recommendModal.querySelector('[data-act="recommend-cancel"]').addEventListener("click", closeRecommendModal);
    recommendModal.querySelector('[data-act="recommend-ok"]').addEventListener("click", () => {
      const songId = Number(recommendModal.dataset.songId || 0);
      closeRecommendModal();
      if (songId) api.send("recommendListenSong", { id: songId });
    });
    document.body.appendChild(recommendModal);
    return recommendModal;
  }

  function openRecommendModal(songId, songName) {
    const modal = ensureRecommendModal();
    modal.dataset.songId = String(songId);
    modal.querySelector('[data-role="recommend-song"]').textContent = songName || `歌曲 ${songId}`;
    modal.hidden = false;
  }

  function closeRecommendModal() {
    if (recommendModal) recommendModal.hidden = true;
  }

  function onSongClick(event) {
    const listen = listenState();
    if (listen?.status !== "connected" || listen.roomKind !== "multi") return;
    const target = event.target;
    const el = target?.closest?.('[data-act="playTrack"]');
    if (!el) return;
    const row = el.closest(".track-row");
    const songId = Number(el.dataset.id || row?.dataset.trackId || 0);
    if (!songId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const songName =
      row?.querySelector(".track-title .name")?.textContent?.trim() ||
      el.querySelector(".name")?.textContent?.trim() ||
      el.getAttribute("title")?.trim() ||
      "";
    openRecommendModal(songId, songName);
  }

  function onListen(event) {
    render(event?.detail?.listen);
  }

  function onUnload(event) {
    if (event?.detail?.id !== PLUGIN_ID) return;
    cleanup();
  }

  function onHostMessage(event) {
    const msg = event?.data;
    if (msg?.type === "listen-page" || msg?.type === "listen-open") showPage();
    if (msg?.type === "pluginAssets" && Array.isArray(msg.assets) && !msg.assets.some((item) => item?.id === PLUGIN_ID)) cleanup();
    if (msg?.type === "plugins" && Array.isArray(msg.items)) {
      const item = msg.items.find((plugin) => plugin?.id === PLUGIN_ID);
      if (!item?.installed || !item.enabled) cleanup();
    }
  }

  function onKey(event) {
    if (event.key !== "Escape") return;
    if (recommendModal && !recommendModal.hidden) {
      closeRecommendModal();
      event.stopPropagation();
      return;
    }
    if (!page || page.hidden) return;
    hidePage();
    event.stopPropagation();
  }

  window.addEventListener("netease-listen", onListen);
  window.addEventListener("netease-plugin-unload", onUnload);
  window.addEventListener("message", onHostMessage);
  window.addEventListener("click", onSongClick, true);
  document.addEventListener("keydown", onKey, true);
  ensurePage();
  render();
})();
