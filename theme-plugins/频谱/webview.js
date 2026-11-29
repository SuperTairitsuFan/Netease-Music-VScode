(() => {
  function boot() {
    const api = window.__neteasePluginApi;
    if (!api) {
      setTimeout(boot, 100);
      return;
    }
  const PLUGIN_ID = "\u9891\u8c31";
  // 主插件 1.4.45 会把 UTF-8 的 plugin.json 按 GBK 解码，导致 ID 变成
  // “棰戣氨”。这里同时接受正确 ID 和该乱码 ID，避免 pluginAssets 到达后
  // 误判“插件已被移除”而把自己 unload。
  const MOJIBAKE_PLUGIN_ID = "\u68f0\u6223\u6c28";
  let activePluginId = PLUGIN_ID;
  const matchesPluginId = (id) => id === PLUGIN_ID || id === MOJIBAKE_PLUGIN_ID;
  const reportError = (message) => {
    try {
      api.send("pluginAssetStatus", {
        id: activePluginId,
        status: "error",
        url: "plugin-runtime",
        message: String(message || "unknown"),
      });
    } catch {
      /* ignore */
    }
  };
  try {
    api.send("pluginAssetStatus", { id: activePluginId, status: "loaded", url: "plugin-runtime" });
  } catch {
    /* ignore */
  }
  window.addEventListener("error", (event) => reportError(event?.message || "window error"));
  window.addEventListener("unhandledrejection", (event) => reportError(String(event?.reason || "unhandled rejection")));
  let root = null;
  let stage = null;
  let showcase = null;
  let canvas = null;
  let controls = null;
  let toggleButton = null;
  let delayInput = null;
  let frame = 0;
  let timer = 0;
  let observer = null;
  let builtTrack = -1;
  let builtStyle = "";
  let builtCover = "";
  let builtScale = "";
  let history = [];
  let fillLevels = [];
  let peakLevels = [];
  let style2At = 0;
  let activeStyle = "";
  let lastDrawAt = 0;

  // 频谱显示范围；主插件频谱数据实际覆盖 20Hz–20kHz。
  const FREQ_MIN = 20;
  const FREQ_MAX = 22050;
  const HOST_MIN = 20;
  const HOST_MAX = 20000;

  const FREQ_TICKS = {
    log: [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 22050],
    linear: [20, 5000, 10000, 15000, 20000, 22050],
    mel: [20, 100, 500, 1000, 5000, 10000, 22050],
  };

  const clamp = (n, min, max) => Math.max(min, Math.min(max, Number(n) || 0));

  function formatFreq(freq) {
    return freq >= 1000 ? `${freq / 1000}k` : String(freq);
  }

  function freqPosition(freq, scale) {
    const value = clamp(freq, FREQ_MIN, FREQ_MAX);
    if (scale === "linear") return (value - FREQ_MIN) / (FREQ_MAX - FREQ_MIN);
    if (scale === "mel") {
      const mel = (f) => 2595 * Math.log10(1 + f / 700);
      return (mel(value) - mel(FREQ_MIN)) / (mel(FREQ_MAX) - mel(FREQ_MIN));
    }
    return Math.log(value / FREQ_MIN) / Math.log(FREQ_MAX / FREQ_MIN);
  }

  function renderScale(host, scale) {
    const ticks = FREQ_TICKS[scale] || FREQ_TICKS.log;
    host.innerHTML = ticks
      .map((freq) => {
        const left = (freqPosition(freq, scale) * 100).toFixed(3);
        return `<span data-freq="${freq}" style="left:${left}%">${formatFreq(freq)}</span>`;
      })
      .join("");
  }

  function resetStyleState() {
    fillLevels = [];
    peakLevels = [];
    style2At = 0;
    activeStyle = "";
  }

  function spectrumConfig() {
    const custom =
      api.getPluginSettings?.(activePluginId) ||
      api.getPluginSettings?.(PLUGIN_ID) ||
      api.getPluginSettings?.(MOJIBAKE_PLUGIN_ID) ||
      {};
    return {
      enabled: custom.enabled !== false,
      delayMs: clamp(custom.delayMs ?? 0, -5000, 5000),
      scale: custom.scale || "log",
      style: String(custom.style ?? "1"),
      height: clamp(custom.height ?? 300, 120, 520),
      sensitivity: clamp(custom.sensitivity ?? 1, 0.1, 8),
      lineWidth: 1.6,
    };
  }

  function cleanup() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    if (timer) clearInterval(timer);
    timer = 0;
    stage?.remove();
    showcase?.remove();
    controls?.remove();
    stage = null;
    showcase = null;
    controls = null;
    toggleButton = null;
    delayInput = null;
    canvas = null;
    builtTrack = -1;
    builtStyle = "";
    builtCover = "";
    builtScale = "";
    history = [];
    resetStyleState();
    if (root) {
      root.classList.remove("spectrum-on", "spectrum-layout2");
      root.style.removeProperty("--spectrum-height");
      root.style.removeProperty("--spectrum-line");
    }
    root = null;
  }

  function removeStage() {
    stage?.remove();
    showcase?.remove();
    stage = null;
    showcase = null;
    canvas = null;
    builtTrack = -1;
    builtStyle = "";
    builtCover = "";
    builtScale = "";
    resetStyleState();
    root?.classList.remove("spectrum-on", "spectrum-layout2");
  }

  function ensureControls(host, config) {
    if (controls && controls.isConnected) {
      toggleButton?.classList.toggle("active", config.enabled);
      if (delayInput && document.activeElement !== delayInput) delayInput.value = String(clamp(config.delayMs, -5000, 5000));
      return;
    }
    controls = document.createElement("div");
    controls.className = "spectrum-controls";
    const toggle = document.createElement("button");
    toggleButton = toggle;
    toggle.className = "spectrum-toggle";
    toggle.type = "button";
    toggle.textContent = "\u9891\u8c31";
    toggle.classList.toggle("active", config.enabled);
    toggle.addEventListener("click", () => {
      api.send("setPluginSetting", { id: activePluginId, key: "enabled", value: !spectrumConfig().enabled });
    });
    const label = document.createElement("label");
    label.className = "spectrum-delay";
    label.textContent = "延迟 ";
    const input = document.createElement("input");
    delayInput = input;
    input.type = "number";
    input.min = "-5000";
    input.max = "5000";
    input.step = "10";
    input.value = String(clamp(config.delayMs, -5000, 5000));
    input.addEventListener("change", () => {
      input.value = String(clamp(input.value, -5000, 5000));
      api.send("setPluginSetting", { id: activePluginId, key: "delayMs", value: clamp(input.value, -5000, 5000) });
    });
    const suffix = document.createElement("span");
    suffix.textContent = "ms";
    label.append(input, suffix);
    controls.append(toggle, label);
    host.appendChild(controls);
  }

  function coverUrl(track) {
    const raw = track?.album?.picUrl;
    if (!raw) return "";
    let url = String(raw).replace(/^http:/i, "https:");
    if (url.startsWith("//")) url = `https:${url}`;
    if (!/^https?:\/\//i.test(url)) return url;
    // 样式 2 只需要低分辨率封面；不要拉原图。
    try {
      const parsed = new URL(url);
      parsed.searchParams.set("param", "240y240");
      return parsed.toString();
    } catch {
      return `${url}${url.includes("?") ? "&" : "?"}param=240y240`;
    }
  }

  function buildCaption(track) {
    const caption = document.createElement("div");
    caption.className = "spectrum-caption";
    const title = document.createElement("div");
    title.className = "spectrum-song";
    title.textContent = track?.name || "";
    const artist = document.createElement("div");
    artist.className = "spectrum-artist";
    artist.textContent = (track?.artists || []).map((item) => item.name).filter(Boolean).join(" / ");
    caption.append(title, artist);
    return caption;
  }

  function buildStage(host, track, config) {
    removeStage();
    const cover = coverUrl(track);
    stage = document.createElement("div");
    stage.className = "spectrum-stage";
    stage.dataset.style = config.style;
    stage.style.setProperty("--spectrum-height", `${clamp(config.height || 300, 120, 520)}px`);
    stage.style.setProperty("--spectrum-line", `${clamp(config.lineWidth || 1.6, 0.5, 4)}px`);
    canvas = document.createElement("canvas");
    canvas.className = "spectrum-canvas";
    stage.appendChild(canvas);
    const freqs = document.createElement("div");
    freqs.className = "spectrum-freqs";
    renderScale(freqs, config.scale);
    stage.appendChild(freqs);

    if (config.style === "2") {
      showcase = document.createElement("div");
      showcase.className = "spectrum-showcase";
      const art = document.createElement("div");
      art.className = "spectrum-cover";
      if (cover) art.style.backgroundImage = `url("${cover}")`;
      else art.classList.add("is-empty");
      const panel = document.createElement("div");
      panel.className = "spectrum-panel";
      panel.append(stage, buildCaption(track));
      showcase.append(art, panel);
      host.insertBefore(showcase, host.querySelector(".immersive-progress"));
      host.classList.add("spectrum-layout2");
    } else {
      host.insertBefore(stage, host.querySelector(".immersive-progress"));
    }
    host.classList.add("spectrum-on");
    builtTrack = track?.id ?? -1;
    builtStyle = config.style;
    builtCover = cover;
    builtScale = config.scale;
    resizeCanvas(config);
  }

  function resizeCanvas(config) {
    if (!canvas || !stage) return;
    const box = stage.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
    const width = Math.max(1, Math.floor(box.width * dpr));
    const height = Math.max(1, Math.floor(box.height * dpr));
    // 尺寸没变时不要重设 width/height，否则每帧都会清空画布造成闪烁。
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    canvas.dataset.dpr = String(dpr);
    canvas.dataset.scale = config.scale || "log";
  }

  function resample(values, scale, count = 72) {
    const out = new Array(count).fill(0);
    if (!values.length) return out;
    const hostSpan = Math.log(HOST_MAX / HOST_MIN);
    const melMin = 2595 * Math.log10(1 + FREQ_MIN / 700);
    const melMax = 2595 * Math.log10(1 + FREQ_MAX / 700);
    const logSpan = Math.log(FREQ_MAX / FREQ_MIN);
    for (let i = 0; i < out.length; i += 1) {
      const t = count > 1 ? i / (count - 1) : 0;
      let freq;
      if (scale === "linear") freq = FREQ_MIN + (FREQ_MAX - FREQ_MIN) * t;
      else if (scale === "mel") freq = 700 * (Math.pow(10, (melMin + (melMax - melMin) * t) / 2595) - 1);
      else freq = FREQ_MIN * Math.exp(logSpan * t);
      const hostFreq = Math.max(HOST_MIN, Math.min(HOST_MAX, freq));
      const pos = Math.log(hostFreq / HOST_MIN) / hostSpan;
      const exact = pos * (values.length - 1);
      const left = Math.max(0, Math.min(values.length - 1, Math.floor(exact)));
      const right = Math.min(values.length - 1, left + 1);
      const mix = exact - left;
      out[i] = clamp(values[left] * (1 - mix) + values[right] * mix, 0, 1);
    }
    return out;
  }

  function delayedBands(config) {
    const now = performance.now();
    const target = now - clamp(config.delayMs, -5000, 5000);
    let pick = history[history.length - 1];
    for (let i = history.length - 1; i >= 0; i -= 1) {
      if (history[i].t <= target) {
        pick = history[i];
        break;
      }
    }
    return pick?.bands || api.getSpectrum?.() || [];
  }

  // 样式 1：柱状。
  function drawStyle1(ctx, points, w, h, sensitivity) {
    const barW = w / points.length;
    ctx.fillStyle = "rgba(255,255,255,.9)";
    points.forEach((value, i) => {
      const val = Math.pow(clamp(value * sensitivity, 0, 1), 0.7);
      const barH = Math.max(1, val * (h - 16));
      const x = i * barW + barW * 0.18;
      ctx.globalAlpha = 0.25 + val * 0.75;
      ctx.fillRect(x, h - 14 - barH, Math.max(1, barW * 0.64), barH);
    });
    ctx.globalAlpha = 1;
  }

  // 样式 2：白色填充 + 峰值保持峰线；填充和峰线都使用平滑二次曲线。
  function traceCurve(ctx, values, w, baseY, amp, lift = 0) {
    const n = values.length;
    const dx = w / (n - 1);
    const top = (index) => baseY - lift - clamp(values[index], 0, 1) * amp;
    ctx.beginPath();
    ctx.moveTo(0, top(0));
    for (let i = 1; i < n - 1; i += 1) {
      const x = i * dx;
      const y = top(i);
      ctx.quadraticCurveTo(x, y, x + dx / 2, (y + top(i + 1)) / 2);
    }
    ctx.lineTo(w, top(n - 1));
  }

  function smoothSeries(values, radius) {
    if (radius <= 0 || values.length < 3) return values;
    const out = new Array(values.length);
    for (let i = 0; i < values.length; i += 1) {
      let sum = 0;
      let count = 0;
      for (let k = -radius; k <= radius; k += 1) {
        const j = i + k;
        if (j >= 0 && j < values.length) {
          sum += values[j];
          count += 1;
        }
      }
      out[i] = sum / count;
    }
    return out;
  }

  function drawStyle2(ctx, points, w, h, sensitivity) {
    const now = performance.now();
    if (!style2At) style2At = now;
    const dt = Math.min(64, Math.max(8, now - style2At));
    style2At = now;
    const n = points.length;
    if (fillLevels.length !== n) fillLevels = points.slice();
    if (peakLevels.length !== n) peakLevels = points.slice();
    // 填充只占舞台下半部分；峰线使用更大的幅度，两者拉开距离。
    const attack = 1 - Math.exp(-dt / 8);
    const release = 1 - Math.exp(-dt / 240);
    const amp = Math.max(24, h - 30);
    const fillAmp = amp * 0.52;
    const peakAmp = amp * 0.94;
    const baseY = h - 14;
    const targets = points.map((value) => Math.pow(clamp(value * sensitivity, 0, 1), 1.1));
    for (let i = 0; i < n; i += 1) {
      const left = targets[Math.max(0, i - 1)];
      const right = targets[Math.min(n - 1, i + 1)];
      const target = (left + targets[i] * 2 + right) / 4;
      const previous = fillLevels[i];
      fillLevels[i] = previous + (target - previous) * (target > previous ? attack : release);
      // 峰线 0.0018/ms 回落，301 BPM 的踢鼓之间也能明显落下。
      peakLevels[i] = Math.max(targets[i], peakLevels[i] - dt * 0.0018);
    }

    traceCurve(ctx, smoothSeries(fillLevels, 4), w, baseY, fillAmp);
    ctx.lineTo(w, baseY);
    ctx.lineTo(0, baseY);
    ctx.closePath();
    ctx.fillStyle = "rgba(255,255,255,.94)";
    ctx.fill();

    traceCurve(ctx, smoothSeries(peakLevels, 5), w, baseY, peakAmp, 10);
    ctx.strokeStyle = "rgba(255,255,255,.96)";
    ctx.lineWidth = 1.5;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.shadowBlur = 0;
    ctx.stroke();
  }

  // 新增样式时实现 drawStyleN 并在此登记；未登记的值回退到样式 1。
  const STYLE_RENDERERS = {
    "1": drawStyle1,
    "2": drawStyle2,
  };

  function draw(config) {
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = Number(canvas.dataset.dpr) || 1;
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (activeStyle !== config.style) {
      activeStyle = config.style;
      fillLevels = [];
      peakLevels = [];
      style2At = 0;
    }
    const bands = delayedBands(config);
    const points = resample(bands, config.scale, config.style === "2" ? 160 : 72);
    const sensitivity = clamp(config.sensitivity || 1, 0.1, 8);
    const renderer = STYLE_RENDERERS[config.style] || STYLE_RENDERERS["1"];
    renderer(ctx, points, w, h, sensitivity);
    const player = api.getPlayer();
    const progress = player?.duration ? Math.min(1, (player.position || 0) / player.duration) : 0;
    ctx.fillStyle = "rgba(255,255,255,.28)";
    ctx.fillRect(w * 0.04, h - 4, w * 0.92, 1);
    ctx.fillStyle = config.style === "2" ? "rgba(255,255,255,.92)" : "rgba(255,45,149,.95)";
    ctx.fillRect(w * 0.04, h - 4, w * 0.92 * progress, 2);
  }

  function loop(now = performance.now()) {
    frame = 0;
    if (!stage || !canvas) return;
    // 30fps 足够频谱，能显著降低沉浸页 CPU，避免拖慢点击/拖动进度。
    if (now - lastDrawAt < 33) {
      frame = requestAnimationFrame(loop);
      return;
    }
    lastDrawAt = now;
    const config = spectrumConfig();
    const data = api.getSpectrum?.() || [];
    history.push({ t: performance.now(), bands: Array.isArray(data) ? data.slice(0, 72) : [] });
    if (history.length > 240) history.splice(0, history.length - 240);
    draw(config);
    frame = requestAnimationFrame(loop);
  }

  function ensure() {
    const immersive = document.querySelector(".immersive-lyrics");
    if (!immersive) {
      cleanup();
      return;
    }
    if (root !== immersive) {
      cleanup();
      root = immersive;
    }
    const config = spectrumConfig();
    const heightValue = `${clamp(config.height || 300, 120, 520)}px`;
    const lineValue = `${clamp(config.lineWidth || 1.6, 0.5, 4)}px`;
    if (root.style.getPropertyValue("--spectrum-height") !== heightValue) root.style.setProperty("--spectrum-height", heightValue);
    if (root.style.getPropertyValue("--spectrum-line") !== lineValue) root.style.setProperty("--spectrum-line", lineValue);
    if (stage) stage.dataset.style = config.style;
    const top = immersive.querySelector(".immersive-top");
    if (top) ensureControls(top, config);
    if (!config.enabled) {
      removeStage();
      return;
    }
    const track = api.getPlayer()?.track;
    const cover = config.style === "2" ? coverUrl(track) : "";
    const coverChanged = config.style === "2" && builtCover !== cover;
    if (!stage || !stage.isConnected || builtTrack !== (track?.id ?? -1) || builtStyle !== config.style || coverChanged) {
      buildStage(immersive, track, config);
    } else {
      if (stage.style.getPropertyValue("--spectrum-height") !== heightValue) stage.style.setProperty("--spectrum-height", heightValue);
      if (builtScale !== config.scale) {
        const freqs = stage.querySelector(".spectrum-freqs");
        if (freqs) renderScale(freqs, config.scale);
        builtScale = config.scale;
      }
      resizeCanvas(config);
    }
    if (!frame) frame = requestAnimationFrame(loop);
  }

  function start() {
    // 不再观察整个 body 的每次 DOM 更新：播放进度/歌词每帧变化会反复触发 ensure，
    // 导致沉浸页输入卡顿。400ms 定时检查页面切换已经足够。
    observer?.disconnect();
    observer = null;
    timer = window.setInterval(ensure, 400);
    ensure();
  }

  function removeAssets() {
    document.querySelectorAll('link[href*="\u9891\u8c31"], script[src*="\u9891\u8c31"]').forEach((el) => el.remove());
  }

  function unload() {
    observer?.disconnect();
    observer = null;
    cleanup();
    window.removeEventListener("netease-plugin-unload", onUnload);
    window.removeEventListener("resize", onResize);
    window.removeEventListener("netease-spectrum-config", ensure);
    window.removeEventListener("netease-plugin-settings", ensure);
    window.removeEventListener("message", onHostMessage);
    removeAssets();
  }

  function onUnload(event) {
    if (!matchesPluginId(event?.detail?.id)) return;
    unload();
  }

  function onHostMessage(event) {
    const msg = event?.data;
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "pluginAssets" && Array.isArray(msg.assets)) {
      const asset = msg.assets.find((item) => matchesPluginId(item?.id));
      if (asset) activePluginId = asset.id;
      else unload();
    }
    if (msg.type === "plugins" && Array.isArray(msg.items)) {
      const item = msg.items.find((plugin) => matchesPluginId(plugin?.id));
      if (item) activePluginId = item.id;
      if (!item || !item.installed || !item.enabled) unload();
    }
  }

  function onResize() {
    resizeCanvas(spectrumConfig());
  }

  window.addEventListener("netease-plugin-unload", onUnload);
  window.addEventListener("message", onHostMessage);
  window.addEventListener("resize", onResize);
  window.addEventListener("netease-spectrum-config", ensure);
  window.addEventListener("netease-plugin-settings", ensure);
  try {
    start();
  } catch (err) {
    reportError(err?.message || err);
  }
  }
  boot();
})();
