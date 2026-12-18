(() => {
  "use strict";

  const canvas = document.getElementById("network");
  const ctx = canvas.getContext("2d");
  const staticCanvas = document.createElement("canvas");
  const staticCtx = staticCanvas.getContext("2d");
  const ui = {
    status: document.getElementById("status"),
    statusDot: document.getElementById("status-dot"),
    nodeCount: document.getElementById("node-count"),
    edgeCount: document.getElementById("edge-count"),
    spikeCount: document.getElementById("spike-count"),
    start: document.getElementById("start-button"),
    pause: document.getElementById("pause-button"),
    refresh: document.getElementById("refresh-button"),
    intensity: document.getElementById("intensity"),
    intensityValue: document.getElementById("intensity-value"),
    scale: document.getElementById("scale"),
    bpm: document.getElementById("bpm"),
    bpmValue: document.getElementById("bpm-value"),
    autoGroove: document.getElementById("auto-groove"),
    soundMode: document.getElementById("sound-mode"),
    reset: document.getElementById("reset-brain"),
    stylePrompt: document.getElementById("style-prompt"),
    lyricCounter: document.getElementById("lyric-counter"),
    lyricsDisplay: document.getElementById("lyrics-display"),
    styleMode: document.getElementById("style-mode"),
    applyStyle: document.getElementById("apply-style"),
    restoreStyle: document.getElementById("restore-style"),
    styleSummary: document.getElementById("style-summary"),
    lyricStatus: document.getElementById("lyric-status"),
    panel: document.querySelector(".controls"),
    panelToggle: document.getElementById("panel-toggle"),
  };

  const ROOTS = { C: 60, D: 62, Eb: 63, F: 65, G: 67, A: 69 };
  const RAW_PENTATONIC = [0, 2, 4, 7, 9];
  const CHORDS = [
    { name: "Cmaj7", root: 60, tones: [0, 4, 7, 11], scale: [0, 2, 4, 7, 9] },
    { name: "G6", root: 55, tones: [0, 4, 7, 9], scale: [0, 2, 4, 7, 9] },
    { name: "Am7", root: 57, tones: [0, 3, 7, 10], scale: [0, 3, 5, 7, 10] },
    { name: "Fmaj7", root: 53, tones: [0, 4, 7, 11], scale: [0, 2, 4, 7, 9] },
  ];
  const STYLE_SCALES = {
    chordPent: null,
    majorPent: [0, 2, 4, 7, 9],
    minorPent: [0, 3, 5, 7, 10],
    chiptune: [0, 2, 4, 7, 11],
    phrygian: [0, 1, 5, 7, 8],
    mixolydian: [0, 2, 4, 5, 7, 9, 10],
  };
  const STYLE_PRESETS = {
    violin: { name: "柔和弦樂和弦伴奏", instrument: "pad", scale: "chordPent", waveform: "triangle", cutoff: 2200, delay: 0.42, feedback: 0.3, wet: 0.24, firingRate: 0.95, detail: "低八度三角波弦樂和弦鋪底・女高音共振峰主唱" },
    cyberpunk: { name: "Cyberpunk 電子", scale: "minorPent", waveform: "sawtooth", cutoff: 3800, delay: 0.18, feedback: 0.28, wet: 0.18, firingRate: 1.16, detail: "小調五聲・鋸齒波・較亮低通・短回聲・放電 ×1.16" },
    ambient: { name: "Ambient 深海療癒", scale: "chordPent", waveform: "sine", cutoff: 1500, delay: 0.54, feedback: 0.32, wet: 0.25, firingRate: 0.65, detail: "和弦五聲・正弦波・柔和低通・長回聲・放電 ×0.65" },
    game8bit: { name: "8-bit 復古遊戲", scale: "chiptune", waveform: "square", cutoff: 7500, delay: 0.12, feedback: 0.18, wet: 0.1, firingRate: 1.05, detail: "遊戲五聲・方波・明亮濾波・短回聲・放電 ×1.05" },
    tense: { name: "Tense 緊張科幻", scale: "phrygian", waveform: "sawtooth", cutoff: 2700, delay: 0.24, feedback: 0.32, wet: 0.2, firingRate: 1.38, detail: "弗里吉亞音階・鋸齒波・窄低通・回聲・放電 ×1.38" },
    jazz: { name: "Jazz 爵士", scale: "mixolydian", waveform: "triangle", cutoff: 4800, delay: 0.28, feedback: 0.27, wet: 0.18, firingRate: 1.0, detail: "Mixolydian 音階・三角波・暖亮濾波・短回聲・放電 ×1.00" },
    lofi: { name: "Lofi 放鬆", scale: "minorPent", waveform: "triangle", cutoff: 1900, delay: 0.36, feedback: 0.22, wet: 0.2, firingRate: 0.78, detail: "小調五聲・三角波・暖低通・柔和回聲・放電 ×0.78" },
  };
  const DEFAULT_SETTINGS = Object.freeze({
    style: Object.freeze({ name: "自然五聲", instrument: "default", scale: "chordPent", waveform: "triangle", cutoff: 10000, delay: 0.22, feedback: 0.12, wet: 0.08, firingRate: 1, detail: "和弦五聲・三角波・自然低通・輕回聲・放電 ×1.00" }),
    scale: ui.scale.value,
    bpm: Number(ui.bpm.value),
    summary: "目前曲風：自然五聲｜音階 C 大調五聲、triangle 波、低通 10000 Hz、Delay 0.22 s（回授 0.12／濕音 0.08）、LIF 放電率 ×1.00｜預設音色。",
  });
  const RANDOM_STYLE_KEYS = ["ambient", "jazz", "lofi", "game8bit"];
  const HIGH_ORDER_TYPES = new Set(["t4a", "dnp09", "dnp01", "pC1d".toLowerCase()]);
  const MAX_POLYPHONY = 6;
  const VOICE_COOLDOWN_MS = 120;
  const MAX_PHOTONS = 80;
  const REFRACTORY_SECONDS = 0.06;
  const NOTE_DURATION_SECONDS = 0.26;
  const nodes = [];
  const edges = [];
  const photons = [];
  const sopranoVoiceNodes = new Set();
  const nodeById = new Map();
  const outgoingById = new Map();
  const dust = Array.from({ length: 95 }, (_, i) => ({
    x: ((i * 137.507) % 997) / 997,
    y: ((i * 291.73 + 19) % 991) / 991,
    r: 0.45 + ((i * 7) % 10) / 10,
    a: 0.12 + ((i * 13) % 22) / 100,
  }));

  let audioCtx = null;
  let activeVoices = 0;
  const activeVoiceNodes = new Set();
  let audioReady = false;
  let audioInitializing = false;
  let audioMutedUntil = 0;
  let audioClockOrigin = 0;
  let nextGridIndex = 0;
  let clockTimer = null;
  let chordIndex = 0;
  let progressionIndex = 0;
  let lastMelodyMidi = null;
  let lastChordStep = -1;
  let autoGroove = false;
  let soundMode = "composer";
  let activeStyle = { ...DEFAULT_SETTINGS.style };
  let styleApplied = false;
  let inputMode = "style";
  let singing = false;
  let lyricCharacters = [];
  let lyricIndex = 0;
  let lastSopranoBeatIndex = -1;
  let lyricHighlightTimer = null;
  let voiceDucked = false;
  let audioFilter = null;
  let audioDelay = null;
  let audioFeedback = null;
  let audioWet = null;
  let audioMaster = null;
  let audioCompressor = null;
  let sopranoCompressor = null;
  let sopranoNoiseBuffer = null;
  let effectRestoreTimer = null;
  const pendingInjections = [];
  let running = true;
  let previousTime = 0;
  let accumulator = 0;
  let elapsed = 0;
  let spikeTotal = 0;
  let networkSource = "";
  let maxEdgeWeight = 1;
  let width = 0;
  let height = 0;
  let dpr = 1;
  const dt = 0.01;
  const tau = 0.045;
  const threshold = 1.0;
  const resetVoltage = 0;

  function resize() {
    // 1.5x keeps high-DPI Windows laptops from rasterizing four full pixels per CSS pixel.
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    layoutNodes();
    rebuildStaticLayer();
  }

  function layoutNodes() {
    if (!nodes.length) return;
    const cx = width * 0.5;
    const cy = height * 0.48;
    const radiusX = Math.min(width * 0.37, Math.max(100, nodes.length * 13));
    const radiusY = Math.min(height * 0.31, Math.max(80, nodes.length * 9));
    nodes.forEach((node, i) => {
      const angle = -Math.PI / 2 + (Math.PI * 2 * i) / nodes.length;
      node.x = cx + Math.cos(angle) * radiusX + node.offsetX;
      node.y = cy + Math.sin(angle) * radiusY + node.offsetY;
    });
  }

  function setStatus(network) {
    const connection = network.connection || {};
    const isLive = network.source === "flywire_sample";
    const version = network.materialization_version;
    if (isLive) {
      ui.status.textContent = `已連線 FlyWire 實測網路 (${version ?? "cache"})`;
    } else if (connection.status === "connecting") {
      ui.status.textContent = "FlyWire 連線中…";
    } else {
      ui.status.textContent = "目前使用備援網路";
    }
    ui.statusDot.classList.toggle("online", isLive);
    ui.statusDot.classList.toggle("error", connection.status === "fallback");
  }

  function loadNetwork(payload) {
    // Never leave the HUD in its initial loading state when an endpoint returns
    // an empty or unexpected payload. The caller can then show a short fallback
    // status instead of silently aborting initialization.
    if (!payload || !Array.isArray(payload.nodes) || payload.nodes.length === 0) {
      throw new Error("Network response contains no nodes");
    }
    if (!Array.isArray(payload.edges)) {
      throw new Error("Network response contains no edge list");
    }
    const oldById = new Map(nodes.map(node => [node.id, node]));
    nodes.length = 0;
    for (const raw of payload.nodes.slice(0, 45)) {
      const old = oldById.get(String(raw.id));
      nodes.push({
        id: String(raw.id), label: String(raw.label || raw.id), kind: raw.kind || "downstream",
        strength: Math.max(0.1, Number(raw.weight) || 1), x: 0, y: 0,
        offsetX: old?.offsetX || 0, offsetY: old?.offsetY || 0,
        v: old?.v || 0, current: old?.current || 0, refractory: old?.refractory || 0,
        flash: old?.flash || 0, spikeIndex: old?.spikeIndex || 0,
        lastVoiceAt: old?.lastVoiceAt ?? -Infinity,
      });
    }
    const nodeIds = new Set(nodes.map(node => node.id));
    nodeById.clear();
    for (const node of nodes) nodeById.set(node.id, node);
    edges.length = 0;
    for (const raw of (payload.edges || [])) {
      if (nodeIds.has(String(raw.source)) && nodeIds.has(String(raw.target))) {
        edges.push({ source: String(raw.source), target: String(raw.target), weight: Math.max(0.1, Number(raw.weight) || 1), pulse: 0 });
      }
    }
    outgoingById.clear();
    for (const edge of edges) {
      if (!outgoingById.has(edge.source)) outgoingById.set(edge.source, []);
      outgoingById.get(edge.source).push(edge);
    }
    maxEdgeWeight = Math.max(1, ...edges.map(edge => edge.weight));
    networkSource = payload.source || "";
    ui.nodeCount.textContent = String(nodes.length).padStart(2, "0");
    ui.edgeCount.textContent = String(edges.length).padStart(2, "0");
    setStatus(payload);
    layoutNodes();
    rebuildStaticLayer();
    return true;
  }

  async function fetchNetwork() {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(`/api/network?t=${Date.now()}`, {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      loadNetwork(payload);
    } catch (error) {
      ui.status.textContent = "目前使用備援網路";
      ui.statusDot.classList.add("error");
      console.warn("Network fetch failed:", error.name === "AbortError" ? "request timed out" : error.message);
    } finally {
      window.clearTimeout(timeoutId);
    }
  }

  function midiToFrequency(midi) {
    return 440 * (2 ** ((midi - 69) / 12));
  }

  function setAudioDucking(ducked) {
    voiceDucked = ducked;
    if (!audioCtx || !audioMaster) return;
    const now = audioCtx.currentTime;
    audioMaster.gain.cancelScheduledValues(now);
    audioMaster.gain.setTargetAtTime(ducked ? 0.25 : 0.78, now, 0.055);
  }

  function initializeAudioGraph() {
    if (audioFilter) return;
    audioFilter = audioCtx.createBiquadFilter();
    audioDelay = audioCtx.createDelay(1.5);
    audioFeedback = audioCtx.createGain();
    audioWet = audioCtx.createGain();
    audioMaster = audioCtx.createGain();
    audioCompressor = audioCtx.createDynamicsCompressor();
    sopranoCompressor = audioCtx.createDynamicsCompressor();
    const noiseLength = Math.floor(audioCtx.sampleRate * 0.06);
    sopranoNoiseBuffer = audioCtx.createBuffer(1, noiseLength, audioCtx.sampleRate);
    const noiseData = sopranoNoiseBuffer.getChannelData(0);
    for (let i = 0; i < noiseData.length; i++) noiseData[i] = Math.random() * 2 - 1;
    audioFilter.type = "lowpass";
    audioFilter.Q.value = 0.7;
    audioMaster.gain.value = voiceDucked ? 0.25 : 0.78;
    audioCompressor.threshold.value = -16;
    audioCompressor.knee.value = 12;
    audioCompressor.ratio.value = 3;
    audioCompressor.attack.value = 0.004;
    audioCompressor.release.value = 0.18;
    sopranoCompressor.threshold.value = -12;
    sopranoCompressor.knee.value = 18;
    sopranoCompressor.ratio.value = 6;
    sopranoCompressor.attack.value = 0.003;
    sopranoCompressor.release.value = 0.2;
    audioFilter.connect(audioMaster);
    audioFilter.connect(audioDelay);
    audioDelay.connect(audioFeedback);
    audioFeedback.connect(audioDelay);
    audioDelay.connect(audioWet);
    audioWet.connect(audioMaster);
    audioMaster.connect(audioCompressor);
    sopranoCompressor.connect(audioCompressor);
    audioCompressor.connect(audioCtx.destination);
    applyAudioStyle(activeStyle, false);
  }

  function applyAudioStyle(style, transition = true) {
    activeStyle = { ...style };
    if (effectRestoreTimer !== null) {
      window.clearTimeout(effectRestoreTimer);
      effectRestoreTimer = null;
    }
    if (audioFilter && audioCtx) {
      const now = audioCtx.currentTime;
      const smooth = transition ? 0.14 : 0.01;
      audioFilter.frequency.setTargetAtTime(activeStyle.cutoff, now, smooth);
      audioDelay.delayTime.setTargetAtTime(activeStyle.delay, now, smooth);
      audioFeedback.gain.setTargetAtTime(activeStyle.feedback, now, smooth);
      audioWet.gain.setTargetAtTime(activeStyle.wet, now, smooth);
    }
    const scaleNames = { chordPent: "和弦五聲", majorPent: "大調五聲", minorPent: "小調五聲", chiptune: "晶片遊戲五聲", phrygian: "弗里吉亞", mixolydian: "Mixolydian" };
    const waveformText = activeStyle.instrument === "pad" ? "柔和 triangle／sine 和弦伴奏＋女高音主唱" : `${activeStyle.waveform} 波`;
    ui.styleSummary.textContent = `目前曲風：${activeStyle.name}｜音階 ${scaleNames[activeStyle.scale] || activeStyle.scale}、${waveformText}、低通 ${activeStyle.cutoff} Hz、Delay ${activeStyle.delay.toFixed(2)} s（回授 ${activeStyle.feedback.toFixed(2)}／濕音 ${activeStyle.wet.toFixed(2)}）、LIF 放電率 ×${activeStyle.firingRate.toFixed(2)}｜本地關鍵字映射，不呼叫外部 AI API。`;
  }

  function resolveStyleKeyword(rawText) {
    const text = rawText.normalize("NFKC").trim().toLowerCase();
    if (!text) return null;
    const matches = [
      ["game8bit", /8[\s-]?bit|8\s*位|復古|复古|遊戲|游戏|retro|pixel|chiptune/],
      ["cyberpunk", /cyber\s*punk|賽博龐克|赛博朋克|電子|电子|電音|电音|synthwave|electronic/],
      ["violin", /小提琴|古典|弦樂|弦乐|交響|交响|violin|classical|strings?|orchestral/],
      ["ambient", /ambient|療癒|疗愈|治癒|治愈|深海|海洋|海底|deep[ -]?sea|healing|underwater|ocean|calm|meditat|放空/],
      ["tense", /緊張|紧张|懸疑|悬疑|戰鬥|战斗|科幻|tense|suspense|thriller|combat|sci[ -]?fi/],
      ["jazz", /爵士|jazz|swing|bossa/],
      ["lofi", /lo[ -]?fi|放鬆|放松|舒壓|舒压|chill|relax/],
    ];
    const match = matches.find(([, pattern]) => pattern.test(text));
    if (match) return { ...STYLE_PRESETS[match[0]] };
    const randomKey = RANDOM_STYLE_KEYS[Math.floor(Math.random() * RANDOM_STYLE_KEYS.length)];
    return { ...STYLE_PRESETS[randomKey], name: `隨機和諧生成 · ${STYLE_PRESETS[randomKey].name}` };
  }

  function applyStyleKeyword() {
    const style = resolveStyleKeyword(ui.stylePrompt.value);
    if (!style) {
      ui.styleSummary.textContent = "請先輸入曲風關鍵字，例如：賽博龐克、深海療癒或 8-bit 遊戲。";
      ui.stylePrompt.focus();
      return;
    }
    if (style.instrument === "pad" && soundMode !== "composer") setSoundMode("composer");
    fadeVoicesOut(0.075);
    applyAudioStyle(style, true);
    styleApplied = true;
    ui.restoreStyle.disabled = false;
  }

  function splitGraphemes(text) {
    if (typeof Intl.Segmenter === "function") {
      return [...new Intl.Segmenter("zh-TW", { granularity: "grapheme" }).segment(text)].map(part => part.segment);
    }
    return Array.from(text);
  }

  function updateLyricCounter() {
    const count = splitGraphemes(ui.stylePrompt.value).length;
    ui.lyricCounter.textContent = `${count} / 12 字`;
    ui.lyricCounter.hidden = inputMode !== "lyrics";
  }

  function refreshLyricsDisplay(activeIndex = -1) {
    const characters = splitGraphemes(ui.stylePrompt.value).slice(0, 12);
    ui.lyricsDisplay.replaceChildren();
    characters.forEach((character, index) => {
      const span = document.createElement("span");
      span.className = "lyric-char";
      span.textContent = character;
      if (index === activeIndex) span.classList.add("is-active");
      ui.lyricsDisplay.appendChild(span);
    });
    ui.lyricsDisplay.hidden = inputMode !== "lyrics" || characters.length === 0;
  }

  function highlightLyric(index) {
    [...ui.lyricsDisplay.children].forEach((element, charIndex) => {
      element.classList.toggle("is-active", charIndex === index);
    });
  }

  function updateLyricsInput() {
    const characters = splitGraphemes(ui.stylePrompt.value);
    if (inputMode === "lyrics" && characters.length > 12) {
      ui.stylePrompt.value = characters.slice(0, 12).join("");
    }
    updateLyricCounter();
    refreshLyricsDisplay();
  }

  function updateTextModeUi() {
    const lyricMode = inputMode === "lyrics";
    if (lyricMode && splitGraphemes(ui.stylePrompt.value).length > 12) {
      ui.stylePrompt.value = splitGraphemes(ui.stylePrompt.value).slice(0, 12).join("");
    }
    ui.stylePrompt.maxLength = lyricMode ? 12 : 2000;
    ui.stylePrompt.disabled = singing;
    ui.styleMode.textContent = lyricMode ? "🎤 歌詞模式" : "🎨 曲風模式";
    ui.styleMode.setAttribute("aria-pressed", String(lyricMode));
    ui.stylePrompt.placeholder = lyricMode
      ? "最多 12 字：逐字踩拍演唱..."
      : "輸入曲風關鍵字（如：小提琴、賽博龐克、深海療癒）...";
    ui.stylePrompt.setAttribute("aria-label", lyricMode ? "輸入最多 12 字的歌詞" : "輸入 AI 曲風關鍵字");
    ui.applyStyle.textContent = lyricMode ? (singing ? "⏹ 停止演唱" : "▶ 開始演唱") : "+ 套用曲風";
    ui.styleSummary.hidden = lyricMode;
    ui.lyricStatus.hidden = !lyricMode;
    updateLyricCounter();
    refreshLyricsDisplay();
  }

  function startSinging() {
    const characters = splitGraphemes(ui.stylePrompt.value).slice(0, 12);
    if (!characters.length) {
      ui.lyricStatus.textContent = "請先輸入最多 12 個字的歌詞。";
      ui.stylePrompt.focus();
      return;
    }
    singing = true;
    lyricCharacters = characters;
    lyricIndex = 0;
    lastSopranoBeatIndex = -1;
    fadeVoicesOut(0.035);
    ui.restoreStyle.disabled = false;
    startAudio();
    if (!audioCtx || !audioCompressor) {
      singing = false;
      updateTextModeUi();
      ui.restoreStyle.disabled = !styleApplied;
      ui.lyricStatus.textContent = "音訊裝置無法啟動，請檢查瀏覽器音訊權限。";
      return;
    }
    updateTextModeUi();
    setAudioDucking(true);
    refreshLyricsDisplay(-1);
    ui.lyricStatus.textContent = "女高音已就緒：點擊神經元，逐拍唱出歌詞。";
  }

  function stopSinging(showStatus = true) {
    singing = false;
    lastSopranoBeatIndex = -1;
    if (lyricHighlightTimer !== null) window.clearTimeout(lyricHighlightTimer);
    lyricHighlightTimer = null;
    if (audioCtx) {
      const now = audioCtx.currentTime;
      for (const voice of [...sopranoVoiceNodes]) {
        voice.gain.gain.cancelScheduledValues(now);
        voice.gain.gain.setTargetAtTime(0.0001, now, 0.008);
        for (const source of voice.oscillators) {
          try { source.stop(now + 0.04); } catch (_) { /* Source may already be stopping. */ }
        }
      }
    }
    setAudioDucking(false);
    updateTextModeUi();
    highlightLyric(-1);
    ui.restoreStyle.disabled = !styleApplied;
    if (showStatus) ui.lyricStatus.textContent = "女高音演唱已停止。";
  }

  function toggleStyleInputMode() {
    if (singing) stopSinging(false);
    inputMode = inputMode === "style" ? "lyrics" : "style";
    updateTextModeUi();
    ui.lyricStatus.textContent = inputMode === "lyrics"
      ? "輸入最多 12 字，按「開始演唱」後點擊神經元逐拍唱出。"
      : "";
  }

  function handleTextAction() {
    if (inputMode === "style") applyStyleKeyword();
    else if (singing) stopSinging();
    else startSinging();
  }

  function restoreDefaultStyle() {
    if (!styleApplied && !singing) return;
    stopSinging(false);
    fadeVoicesOut(0.075);
    ui.stylePrompt.value = "";
    updateLyricsInput();
    ui.scale.value = DEFAULT_SETTINGS.scale;
    ui.bpm.value = String(DEFAULT_SETTINGS.bpm);
    ui.bpmValue.textContent = String(DEFAULT_SETTINGS.bpm);
    applyAudioStyle({ ...DEFAULT_SETTINGS.style }, true);
    ui.styleSummary.textContent = DEFAULT_SETTINGS.summary;
    ui.lyricStatus.textContent = "已停止演唱並還原預設音色。";
    styleApplied = false;
    ui.restoreStyle.disabled = true;
    chordIndex = 0;
    progressionIndex = 0;
    lastMelodyMidi = null;
    lastChordStep = -1;
    resetAudioClock();
  }

  function melodyPitch(node) {
    const chord = CHORDS[chordIndex];
    const keyShift = (ROOTS[ui.scale.value] || ROOTS.C) - ROOTS.C;
    const base = chord.root + keyShift;
    const scale = STYLE_SCALES[activeStyle.scale] || chord.scale;
    const pool = [];
    for (let octave = 0; octave <= 2; octave++) {
      for (const degree of scale) pool.push(base + degree + octave * 12);
    }
    let anchor;
    if (lastMelodyMidi == null) {
      anchor = Math.floor(pool.length / 2);
    } else {
      anchor = pool.reduce((best, pitch, index) =>
        Math.abs(pitch - lastMelodyMidi) < Math.abs(pool[best] - lastMelodyMidi) ? index : best, 0);
    }
    const candidates = pool.filter((_, index) => Math.abs(index - anchor) <= 2);
    // A small preference for nearby notes keeps the line connected while preserving motion.
    const weighted = candidates.flatMap(pitch => {
      const distance = Math.abs(pool.indexOf(pitch) - anchor);
      return Array(Math.max(1, 4 - distance)).fill(pitch);
    });
    const seed = Math.abs(hashString(node.id + node.spikeIndex + Math.floor(elapsed * 4)));
    lastMelodyMidi = weighted[seed % weighted.length];
    return lastMelodyMidi;
  }

  function rawSpikePitch(node) {
    const root = ROOTS[ui.scale.value] || ROOTS.C;
    const scale = STYLE_SCALES[activeStyle.scale] || RAW_PENTATONIC;
    const degree = Math.abs(hashString(node.id)) % scale.length;
    const octave = 3 + (Math.abs(hashString(node.id + node.label)) % 3);
    return root + scale[degree] + (octave - 4) * 12;
  }

  function hashString(text) {
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
    return hash | 0;
  }

  function registerVoice(oscillators, envelopeGain, extraNodes = [], role = "backing") {
    activeVoices++;
    const voice = { oscillator: oscillators[0], oscillators, gain: envelopeGain, extraNodes };
    activeVoiceNodes.add(voice);
    if (role === "soprano") sopranoVoiceNodes.add(voice);
    let endedCount = 0;
    for (const oscillator of oscillators) {
      oscillator.addEventListener("ended", () => {
        oscillator.disconnect();
        endedCount++;
        if (endedCount !== oscillators.length) return;
        for (const node of extraNodes) node.disconnect();
        envelopeGain.disconnect();
        activeVoiceNodes.delete(voice);
        sopranoVoiceNodes.delete(voice);
        activeVoices = Math.max(0, activeVoices - 1);
      }, { once: true });
    }
    return voice;
  }

  function playNote(freq, velocity = 0.55, startAt = null, duration = NOTE_DURATION_SECONDS, type = activeStyle.waveform) {
    if (!audioReady || !audioCtx || audioCtx.state !== "running" || performance.now() < audioMutedUntil || activeVoices >= MAX_POLYPHONY) return;
    const oscillator = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    const now = Math.max(audioCtx.currentTime + 0.005, startAt ?? audioCtx.currentTime);
    const peak = Math.max(0.001, Math.min(0.18, velocity * 0.2));
    const attack = Math.min(0.025, duration * 0.12);
    const releaseStart = Math.max(now + attack, now + duration - Math.min(0.28, duration * 0.3));

    oscillator.type = type || activeStyle.waveform;
    oscillator.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + attack);
    gain.gain.setValueAtTime(peak, releaseStart);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(gain);
    gain.connect(audioFilter || audioCtx.destination);
    registerVoice([oscillator], gain);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.01);
    return true;
  }

  function sopranoRegister(midi) {
    let note = midi;
    while (note < 69) note += 12;
    while (note > 88) note -= 12;
    return note;
  }

  function playSopranoNote(character, midi, startAt) {
    if (!audioReady || !audioCtx || audioCtx.state !== "running" || !sopranoNoiseBuffer) return false;
    const now = Math.max(audioCtx.currentTime + 0.005, startAt ?? audioCtx.currentTime);
    const beat = 60 / Math.max(40, Number(ui.bpm.value) || 110);
    const duration = Math.max(0.6, Math.min(0.72, beat * 1.1));
    const frequency = midiToFrequency(midi);
    const vowelProfiles = [
      { label: "A", formants: [750, 1250, 2800] },
      { label: "O", formants: [500, 900, 2450] },
      { label: "U", formants: [320, 800, 2200] },
      { label: "E", formants: [520, 1850, 2700] },
      { label: "I", formants: [310, 2200, 3000] },
    ];
    const vowel = vowelProfiles[(character.codePointAt(0) || 0) % vowelProfiles.length];
    const oscillators = [audioCtx.createOscillator(), audioCtx.createOscillator(), audioCtx.createOscillator()];
    const vibrato = audioCtx.createOscillator();
    const consonant = audioCtx.createBufferSource();
    const filters = [audioCtx.createBiquadFilter(), audioCtx.createBiquadFilter(), audioCtx.createBiquadFilter()];
    const vibratoDepth = audioCtx.createGain();
    const consonantFilter = audioCtx.createBiquadFilter();
    const consonantGain = audioCtx.createGain();
    const envelope = audioCtx.createGain();
    const spaceSend = audioCtx.createGain();

    oscillators.forEach((oscillator, index) => {
      oscillator.type = index === 1 ? "triangle" : "sawtooth";
      oscillator.frequency.setValueAtTime(frequency, now);
      if (index === 2) oscillator.detune.setValueAtTime(3, now);
      filters[index].type = "bandpass";
      if (index < 2) {
        filters[index].frequency.setValueAtTime(index === 0 ? 320 : 800, now);
        filters[index].frequency.exponentialRampToValueAtTime(vowel.formants[index], now + 0.15);
      } else {
        filters[index].frequency.setValueAtTime(vowel.formants[index], now);
      }
      filters[index].Q.setValueAtTime(11, now);
      oscillator.connect(filters[index]);
      filters[index].connect(envelope);
    });
    vibrato.type = "sine";
    vibrato.frequency.setValueAtTime(5.8, now);
    vibratoDepth.gain.setValueAtTime(frequency * 0.0028, now);
    vibrato.connect(vibratoDepth);
    oscillators.forEach(oscillator => vibratoDepth.connect(oscillator.frequency));

    consonant.buffer = sopranoNoiseBuffer;
    consonantFilter.type = "highpass";
    consonantFilter.frequency.setValueAtTime(3000, now);
    consonantFilter.Q.setValueAtTime(0.7, now);
    consonantGain.gain.setValueAtTime(0.0001, now);
    consonantGain.gain.linearRampToValueAtTime(0.012, now + 0.006);
    consonantGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.052);
    consonant.connect(consonantFilter);
    consonantFilter.connect(consonantGain);
    consonantGain.connect(envelope);

    envelope.gain.setValueAtTime(0.0001, now);
    const sopranoPeak = 0.15 * 2.7;
    envelope.gain.linearRampToValueAtTime(sopranoPeak, now + 0.045);
    envelope.gain.setValueAtTime(sopranoPeak, now + duration * 0.72);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    envelope.connect(sopranoCompressor || audioCompressor || audioCtx.destination); // Soprano bypasses backing-music ducking.
    spaceSend.gain.value = 0.12;
    envelope.connect(spaceSend);
    spaceSend.connect(audioDelay || audioCtx.destination);
    registerVoice([...oscillators, vibrato, consonant], envelope,
      [...filters, vibratoDepth, consonantFilter, consonantGain, spaceSend], "soprano");
    [...oscillators, vibrato, consonant].forEach(source => {
      source.start(now);
      source.stop(now + (source === consonant ? 0.055 : duration + 0.01));
    });
    return { frequency, vowel: vowel.label };
  }

  function stepDuration() {
    return 60 / Math.max(40, Number(ui.bpm.value) || 110) / 4;
  }

  function quantizedAudioTime() {
    if (!audioCtx) return 0;
    const step = stepDuration();
    const rawIndex = Math.round((audioCtx.currentTime - audioClockOrigin) / step);
    let index = Math.max(0, rawIndex);
    let time = audioClockOrigin + index * step;
    // A grid point that has already passed cannot be scheduled; use the next exact grid point.
    if (time < audioCtx.currentTime + 0.012) {
      index++;
      time = audioClockOrigin + index * step;
    }
    return { index, time };
  }

  function isHighOrder(node) {
    const label = node.label.trim().toLowerCase();
    return HIGH_ORDER_TYPES.has(label) || [...HIGH_ORDER_TYPES].some(type => label.startsWith(`${type}_`));
  }

  function schedulePadNote(node, time, duration) {
    const chord = CHORDS[chordIndex];
    const keyShift = (ROOTS[ui.scale.value] || ROOTS.C) - ROOTS.C;
    const toneIndex = Math.abs(hashString(node.id + node.spikeIndex)) % 3;
    const interval = chord.tones[toneIndex];
    const singingPad = singing;
    const midi = chord.root + keyShift - (singingPad ? 24 : 12) + interval;
    playNote(midiToFrequency(midi), singingPad ? 0.1 : 0.2, time, duration, singingPad ? "sine" : "triangle");
    return midi + (singingPad ? 24 : 12);
  }

  function schedulePadBeat(time, beatInBar) {
    const chord = CHORDS[chordIndex];
    const keyShift = (ROOTS[ui.scale.value] || ROOTS.C) - ROOTS.C;
    const interval = chord.tones[beatInBar % 3];
    const beat = 60 / Number(ui.bpm.value);
    const singingPad = singing;
    const midi = chord.root + keyShift - (singingPad ? 24 : 12) + interval;
    playNote(midiToFrequency(midi), singingPad ? 0.1 : 0.19, time, beat * 1.25, singingPad ? "sine" : "triangle");
  }

  function scheduleChord(node, grid) {
    if (grid.index === lastChordStep) return;
    lastChordStep = grid.index;
    chordIndex = progressionIndex;
    const chord = CHORDS[chordIndex];
    progressionIndex = (progressionIndex + 1) % CHORDS.length;
    const keyShift = (ROOTS[ui.scale.value] || ROOTS.C) - ROOTS.C;
    const beat = 60 / Number(ui.bpm.value);
    const duration = beat * 2;
    if (singing) {
      for (const interval of chord.tones.slice(0, 3)) {
        playNote(midiToFrequency(chord.root + keyShift - 24 + interval), 0.1, grid.time, duration * 1.1, "sine");
      }
    } else if (activeStyle.instrument === "pad") {
      for (const interval of chord.tones.slice(0, 3)) {
        playNote(midiToFrequency(chord.root + keyShift - 12 + interval), 0.24, grid.time, duration, "triangle");
      }
    } else {
      for (const interval of chord.tones) {
        playNote(midiToFrequency(chord.root + keyShift - 12 + interval), 0.48, grid.time, duration);
      }
    }
    node.lastVoiceAt = performance.now();
    return singing ? chord.root + keyShift + 24 : chord.root + keyShift + 12;
  }

  function scheduleNeuralNote(node) {
    if (!audioReady || !audioCtx || performance.now() < audioMutedUntil) return null;
    const now = performance.now();
    if (soundMode === "raw") {
      node.lastVoiceAt = now;
      if (singing) {
        const grid = quantizedAudioTime();
        return schedulePadNote(node, grid.time, 60 / Number(ui.bpm.value) * 1.05);
      }
      const velocity = Math.min(0.72, 0.27 + Math.log1p(node.strength) * 0.14);
      const midi = rawSpikePitch(node);
      playNote(midiToFrequency(midi), velocity, audioCtx.currentTime, NOTE_DURATION_SECONDS);
      return midi;
    }
    if (now - node.lastVoiceAt < VOICE_COOLDOWN_MS) return lastMelodyMidi;
    const grid = quantizedAudioTime();
    if (isHighOrder(node)) {
      return scheduleChord(node, grid);
    }
    node.lastVoiceAt = now;
    if (activeStyle.instrument === "pad" || singing) {
      return schedulePadNote(node, grid.time, 60 / Number(ui.bpm.value) * 1.2);
    }
    const midi = melodyPitch(node);
    const velocity = Math.min(0.72, 0.27 + Math.log1p(node.strength) * 0.14);
    playNote(midiToFrequency(midi), velocity, grid.time, NOTE_DURATION_SECONDS);
    return midi;
  }

  function queueSopranoForNeuron(node, midi) {
    if (!singing || !lyricCharacters.length || !audioCtx || audioCtx.state !== "running" || performance.now() < audioMutedUntil) return;
    const step = stepDuration();
    const nextGrid = quantizedAudioTime();
    let beatIndex = Math.ceil(nextGrid.index / 4) * 4;
    let time = audioClockOrigin + beatIndex * step;
    if (time < audioCtx.currentTime + 0.015) {
      beatIndex += 4;
      time = audioClockOrigin + beatIndex * step;
    }
    if (beatIndex === lastSopranoBeatIndex) return;
    lastSopranoBeatIndex = beatIndex;

    const charIndex = lyricIndex % lyricCharacters.length;
    const character = lyricCharacters[charIndex];
    const neuralMidi = Number.isFinite(midi)
      ? midi
      : (soundMode === "raw" ? rawSpikePitch(node) : melodyPitch(node));
    const sopranoMidi = sopranoRegister(neuralMidi);
    const voice = playSopranoNote(character, sopranoMidi, time);
    lyricIndex = (lyricIndex + 1) % lyricCharacters.length;

    if (lyricHighlightTimer !== null) window.clearTimeout(lyricHighlightTimer);
    lyricHighlightTimer = window.setTimeout(() => {
      lyricHighlightTimer = null;
      if (!singing) return;
      highlightLyric(charIndex);
      ui.lyricStatus.textContent = `女高音：${character} · ${voice?.vowel || "母音"} · ${(voice?.frequency || midiToFrequency(sopranoMidi)).toFixed(1)} Hz`;
    }, Math.max(0, (time - audioCtx.currentTime) * 1000));
  }

  function scheduleBass(time, force = false) {
    const active = nodes.some(node => node.current > 0.22 || node.v > 0.2 || node.flash > 0.15);
    if (!active && !force) return;
    const chord = CHORDS[chordIndex];
    const keyShift = (ROOTS[ui.scale.value] || ROOTS.C) - ROOTS.C;
    const singingPad = singing;
    playNote(
      midiToFrequency(chord.root + keyShift - (singingPad ? 36 : 24)),
      singingPad ? 0.12 : 0.48,
      time,
      60 / Number(ui.bpm.value) * 0.72,
      singingPad ? "sine" : activeStyle.waveform,
    );
  }

  function runAudioClock() {
    if (!audioCtx || audioCtx.state !== "running") return;
    const step = stepDuration();
    const horizon = audioCtx.currentTime + 0.12;
    while (audioClockOrigin + nextGridIndex * step <= horizon) {
      const time = audioClockOrigin + nextGridIndex * step;
      const inBar = nextGridIndex % 16;
      if (soundMode === "composer" && inBar === 0) {
        if (running && autoGroove && nodes.length) {
          const controllers = nodes.filter(isHighOrder);
          const pool = controllers.length ? controllers : nodes;
          const target = pool[Math.floor(Math.random() * pool.length)];
          pendingInjections.push({ time, node: target });
        }
        if (running) {
          if (activeStyle.instrument === "pad") schedulePadBeat(time, 0);
          else scheduleBass(time, autoGroove);
        }
      } else if (soundMode === "composer" && running && inBar % 4 === 0) {
        const beatInBar = Math.floor(inBar / 4);
        if (activeStyle.instrument === "pad") schedulePadBeat(time, beatInBar);
        else if (inBar === 8) scheduleBass(time);
      }
      nextGridIndex++;
    }
  }

  function resetAudioClock() {
    if (!audioCtx) return;
    audioClockOrigin = audioCtx.currentTime + 0.08;
    nextGridIndex = 0;
    lastChordStep = -1;
    lastSopranoBeatIndex = -1;
    pendingInjections.length = 0;
    if (clockTimer !== null) window.clearInterval(clockTimer);
    clockTimer = window.setInterval(runAudioClock, 20);
  }

  function fadeVoicesOut(seconds = 0.06) {
    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    for (const { oscillators, gain } of activeVoiceNodes) {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
      gain.gain.linearRampToValueAtTime(0.0001, now + seconds);
      for (const oscillator of oscillators) {
        try { oscillator.stop(now + seconds + 0.005); } catch (_) { /* Already stopped. */ }
      }
    }
  }

  function stopScheduledVoices() {
    fadeVoicesOut(0.06);
  }

  function setSoundMode(mode) {
    soundMode = mode === "raw" ? "raw" : "composer";
    const composer = soundMode === "composer";
    ui.soundMode.textContent = composer ? "模式：旋律作曲" : "模式：原始脈衝";
    ui.soundMode.setAttribute("aria-pressed", String(composer));
    ui.bpm.disabled = !composer;
    ui.autoGroove.disabled = !composer;
    if (!composer) {
      autoGroove = false;
      ui.autoGroove.setAttribute("aria-pressed", "false");
      ui.autoGroove.textContent = "Auto-Groove OFF";
      pendingInjections.length = 0;
    }
    stopScheduledVoices();
    resetAudioClock();
  }

  function resetBrain() {
    // Stop both currently sounding voices and notes scheduled for a later audio time.
    if (singing) stopSinging(false);
    stopScheduledVoices();
    if (audioCtx && audioWet && audioFeedback) {
      const now = audioCtx.currentTime;
      audioWet.gain.cancelScheduledValues(now);
      audioFeedback.gain.cancelScheduledValues(now);
      audioWet.gain.setTargetAtTime(0, now, 0.008);
      audioFeedback.gain.setTargetAtTime(0, now, 0.008);
      if (effectRestoreTimer !== null) window.clearTimeout(effectRestoreTimer);
      effectRestoreTimer = window.setTimeout(() => {
        if (!audioCtx || !audioWet || !audioFeedback) return;
        const restoreAt = audioCtx.currentTime;
        audioFeedback.gain.setTargetAtTime(activeStyle.feedback, restoreAt, 0.04);
        audioWet.gain.setTargetAtTime(activeStyle.wet, restoreAt, 0.04);
        effectRestoreTimer = null;
      }, 140);
    }
    pendingInjections.length = 0;
    photons.length = 0;
    for (const edge of edges) edge.pulse = 0;
    for (const node of nodes) {
      node.v = 0;
      node.current = 0;
      node.refractory = 0;
      node.flash = 0;
      node.spikeIndex = 0;
      node.lastVoiceAt = -Infinity;
    }

    autoGroove = false;
    ui.autoGroove.setAttribute("aria-pressed", "false");
    ui.autoGroove.textContent = "Auto-Groove OFF";
    spikeTotal = 0;
    ui.spikeCount.textContent = "0";
    chordIndex = 0;
    progressionIndex = 0;
    lastMelodyMidi = null;
    running = true;
    ui.pause.textContent = "Ⅱ 暫停";
    resetAudioClock();
  }

  function startAudio() {
    if (audioInitializing || audioReady) return;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      ui.status.textContent = "此瀏覽器不支援 Web Audio";
      ui.statusDot.classList.add("error");
      return;
    }

    audioInitializing = true;
    ui.start.textContent = "● 音訊已啟動（原生引擎）";
    ui.status.textContent = "音訊已啟動（原生引擎）";
    ui.statusDot.classList.remove("error");
    try {
      // Construct and resume directly inside the user gesture for browser permission policies.
      audioCtx = new AudioContextClass();
      initializeAudioGraph();
      const resumePromise = audioCtx.resume();
      audioReady = true;
      audioMutedUntil = performance.now() + 300;
      running = true;
      ui.pause.textContent = "Ⅱ 暫停";
      resumePromise.then(() => {
        resetAudioClock();
      }).catch(() => {
        audioReady = false;
        if (singing) stopSinging(false);
        ui.status.textContent = "音訊啟動失敗，請檢查瀏覽器音訊權限";
        ui.statusDot.classList.add("error");
        ui.start.textContent = "▶ 啟動聲音";
      }).finally(() => { audioInitializing = false; });
    } catch (error) {
      audioReady = false;
      audioInitializing = false;
      ui.status.textContent = "無法建立瀏覽器音訊";
      ui.statusDot.classList.add("error");
      ui.start.textContent = "▶ 啟動聲音";
      console.warn("Native audio initialization failed:", error);
    }
  }

  function fire(node) {
    if (node.refractory > 0) return;
    node.v = resetVoltage;
    node.refractory = REFRACTORY_SECONDS;
    node.flash = 1;
    node.spikeIndex++;
    spikeTotal++;
    ui.spikeCount.textContent = String(spikeTotal);
    const outgoing = outgoingById.get(node.id) || [];
    if (outgoing.length) {
      const total = outgoing.reduce((sum, edge) => sum + edge.weight, 0) || 1;
      for (const edge of outgoing) {
        const target = nodeById.get(edge.target);
        if (!target) continue;
        const strength = Math.min(1.7, 0.35 + edge.weight / total);
        target.current += strength;
        edge.pulse = 1;
        if (photons.length < MAX_PHOTONS) {
          photons.push({ edge, p: 0, speed: 0.7 + Math.random() * 0.7, radius: 2 + Math.random() * 1.7 });
        }
      }
    }
    const midi = scheduleNeuralNote(node);
    if (isHighOrder(node) || node.kind === "input" || node.strength >= 5) {
      queueSopranoForNeuron(node, midi);
    }
  }

  function stepSimulation(stepSeconds) {
    elapsed += stepSeconds;
    if (audioCtx?.state === "running") {
      while (pendingInjections.length && pendingInjections[0].time <= audioCtx.currentTime) {
        const { node } = pendingInjections.shift();
        if (nodes.includes(node)) {
          node.current += (Number(ui.intensity.value) || 1) * 1.15;
          node.v = Math.min(threshold * 0.94, node.v + 0.18);
          node.flash = Math.max(node.flash, 0.3);
        }
      }
    }
    for (const edge of edges) edge.pulse = Math.max(0, edge.pulse - stepSeconds * 1.8);
    for (const node of nodes) {
      node.refractory = Math.max(0, node.refractory - stepSeconds);
      node.flash = Math.max(0, node.flash - stepSeconds * 2.2);
      // Exponential current decay plus Euler LIF membrane update.
      node.current *= Math.exp(-stepSeconds * 3.2);
      if (node.refractory > 0) continue;
      node.v += (stepSeconds / tau) * (-node.v + node.current);
      if (node.v >= threshold / Math.max(0.3, activeStyle.firingRate)) fire(node);
    }
    for (const photon of photons) photon.p += stepSeconds * photon.speed;
    for (let i = photons.length - 1; i >= 0; i--) if (photons[i].p >= 1) photons.splice(i, 1);
  }

  function rebuildStaticLayer() {
    if (!width || !height) return;
    staticCanvas.width = Math.floor(width * dpr);
    staticCanvas.height = Math.floor(height * dpr);
    staticCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    staticCtx.clearRect(0, 0, width, height);
    staticCtx.fillStyle = "#05070b";
    staticCtx.fillRect(0, 0, width, height);
    // Static radial wash, grid, and stars are rasterized only after resize/network changes.
    const wash = staticCtx.createRadialGradient(width * 0.5, height * 0.42, 0, width * 0.5, height * 0.42, Math.max(width, height) * 0.62);
    wash.addColorStop(0, "rgba(22,67,91,0.2)");
    wash.addColorStop(1, "rgba(5,7,11,0)");
    staticCtx.fillStyle = wash;
    staticCtx.fillRect(0, 0, width, height);
    staticCtx.strokeStyle = "rgba(94,190,215,0.035)";
    staticCtx.lineWidth = 1;
    staticCtx.beginPath();
    for (let x = 0.5; x < width; x += 44) { staticCtx.moveTo(x, 0); staticCtx.lineTo(x, height); }
    for (let y = 0.5; y < height; y += 44) { staticCtx.moveTo(0, y); staticCtx.lineTo(width, y); }
    staticCtx.stroke();
    for (const star of dust) {
      staticCtx.beginPath();
      staticCtx.fillStyle = `rgba(119,214,238,${star.a})`;
      staticCtx.arc(star.x * width, star.y * height, star.r, 0, Math.PI * 2);
      staticCtx.fill();
    }
    // The network topology and all labels are static between resize/data refreshes.
    for (const edge of edges) {
      const from = nodeById.get(edge.source), to = nodeById.get(edge.target);
      if (!from || !to) continue;
      const weightRatio = Math.sqrt(edge.weight / maxEdgeWeight);
      staticCtx.beginPath();
      staticCtx.moveTo(from.x, from.y);
      staticCtx.lineTo(to.x, to.y);
      staticCtx.lineWidth = 0.45 + weightRatio * 1.2;
      staticCtx.strokeStyle = "rgba(72,177,207,0.16)";
      staticCtx.stroke();
      staticCtx.beginPath();
      staticCtx.fillStyle = "rgba(100,220,240,0.32)";
      staticCtx.arc((from.x + to.x) * 0.5, (from.y + to.y) * 0.5, 1.2, 0, Math.PI * 2);
      staticCtx.fill();
    }
    for (const node of nodes) {
      const base = node.kind === "input" ? "104,229,255" : node.kind === "relay" ? "167,139,250" : "115,255,198";
      node.baseColor = base;
      node.radius = 4.2 + Math.min(4, Math.sqrt(node.strength) * 0.6);
      staticCtx.beginPath(); staticCtx.fillStyle = `rgba(${base},0.38)`; staticCtx.arc(node.x, node.y, node.radius, 0, Math.PI * 2); staticCtx.fill();
      staticCtx.beginPath(); staticCtx.lineWidth = 1; staticCtx.strokeStyle = `rgba(${base},0.35)`; staticCtx.arc(node.x, node.y, node.radius + 4.5, 0, Math.PI * 2); staticCtx.stroke();
      staticCtx.font = node.kind === "input" ? "600 11px ui-monospace, monospace" : "10px ui-monospace, monospace";
      staticCtx.textAlign = "center"; staticCtx.textBaseline = "top";
      staticCtx.fillStyle = "rgba(206,235,243,0.72)";
      staticCtx.fillText(node.label.length > 19 ? `${node.label.slice(0, 17)}…` : node.label, node.x, node.y + node.radius + 10);
    }
  }

  function drawDynamic() {
    ctx.drawImage(staticCanvas, 0, 0, width, height);
    // Only redraw currently pulsing edges; the rest are part of the cached layer.
    for (const edge of edges) {
      if (edge.pulse <= 0.02) continue;
      const from = nodeById.get(edge.source), to = nodeById.get(edge.target);
      if (!from || !to) continue;
      ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y);
      ctx.lineWidth = 0.6 + Math.sqrt(edge.weight / maxEdgeWeight);
      ctx.strokeStyle = `rgba(110,240,255,${edge.pulse * 0.62})`; ctx.stroke();
    }
    for (const photon of photons) {
      const from = nodeById.get(photon.edge.source), to = nodeById.get(photon.edge.target);
      if (!from || !to) continue;
      const x = from.x + (to.x - from.x) * photon.p, y = from.y + (to.y - from.y) * photon.p;
      const radius = photon.radius;
      ctx.beginPath(); ctx.fillStyle = "rgba(84,218,248,0.10)"; ctx.arc(x, y, radius * 3.4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.fillStyle = "rgba(91,246,219,0.24)"; ctx.arc(x, y, radius * 2.2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.fillStyle = "rgba(205,255,250,0.88)"; ctx.arc(x, y, radius * 0.8, 0, Math.PI * 2); ctx.fill();
    }
    for (const node of nodes) {
      if (node.flash <= 0.015) continue;
      const active = node.flash, radius = node.radius, base = node.baseColor;
      ctx.beginPath(); ctx.fillStyle = `rgba(${base},${0.07 * active})`; ctx.arc(node.x, node.y, radius * 3.6, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.fillStyle = `rgba(${base},${0.2 * active})`; ctx.arc(node.x, node.y, radius * 2.0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.fillStyle = `rgba(225,255,255,${0.5 + active * 0.4})`; ctx.arc(node.x, node.y, 2.3 + active, 0, Math.PI * 2); ctx.fill();
    }
  }

  function animate(time) {
    if (!previousTime) previousTime = time;
    const frameDelta = Math.min(0.05, (time - previousTime) / 1000);
    previousTime = time;
    if (running) {
      accumulator += frameDelta;
      while (accumulator >= dt) { stepSimulation(dt); accumulator -= dt; }
    }
    drawDynamic();
    requestAnimationFrame(animate);
  }

  function hitTest(x, y) {
    let best = null, distance = Infinity;
    for (const node of nodes) {
      const d = Math.hypot(node.x - x, node.y - y);
      if (d < Math.max(18, 12) && d < distance) { best = node; distance = d; }
    }
    return best;
  }

  canvas.addEventListener("pointerdown", event => {
    const rect = canvas.getBoundingClientRect();
    const node = hitTest(event.clientX - rect.left, event.clientY - rect.top);
    if (!node) return;
    const intensity = Number(ui.intensity.value);
    node.current += intensity * (0.72 + Math.min(0.5, node.strength * 0.04));
    node.v = Math.min(threshold * 0.92, node.v + intensity * 0.12);
    node.flash = Math.max(node.flash, 0.22);
  });

  ui.start.addEventListener("click", startAudio);
  ui.pause.addEventListener("click", () => {
    running = !running;
    ui.pause.textContent = running ? "Ⅱ 暫停" : "▶ 繼續";
  });
  ui.intensity.addEventListener("input", () => { ui.intensityValue.textContent = Number(ui.intensity.value).toFixed(2); });
  ui.bpm.addEventListener("input", () => {
    ui.bpmValue.textContent = ui.bpm.value;
    resetAudioClock();
  });
  ui.autoGroove.addEventListener("click", () => {
    autoGroove = !autoGroove;
    ui.autoGroove.setAttribute("aria-pressed", String(autoGroove));
    ui.autoGroove.textContent = `Auto-Groove ${autoGroove ? "ON" : "OFF"}`;
  });
  ui.styleMode.addEventListener("click", toggleStyleInputMode);
  ui.applyStyle.addEventListener("click", handleTextAction);
  ui.restoreStyle.addEventListener("click", restoreDefaultStyle);
  ui.stylePrompt.addEventListener("input", updateLyricsInput);
  ui.stylePrompt.addEventListener("keydown", event => {
    if (event.key === "Enter") handleTextAction();
  });
  ui.soundMode.addEventListener("click", () => {
    setSoundMode(soundMode === "composer" ? "raw" : "composer");
  });
  ui.reset.addEventListener("click", resetBrain);
  ui.panelToggle.addEventListener("click", () => {
    const collapsed = ui.panel.classList.toggle("is-collapsed");
    ui.panelToggle.setAttribute("aria-expanded", String(!collapsed));
    ui.panelToggle.textContent = collapsed ? "展開面板 ▲" : "收合面板 ▼";
  });
  ui.refresh.addEventListener("click", async () => {
    ui.refresh.disabled = true;
    ui.status.textContent = "FlyWire 連線中…";
    try {
      const response = await fetch("/api/refresh", { method: "POST" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      loadNetwork(await response.json());
    } catch (error) { ui.status.textContent = "目前使用備援網路"; }
    finally { ui.refresh.disabled = false; }
  });

  updateTextModeUi();
  window.addEventListener("resize", resize);
  resize();
  fetchNetwork();
  requestAnimationFrame(animate);
})();
