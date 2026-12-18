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
    sunoExport: document.getElementById("suno-export"),
    sunoPreview: document.getElementById("suno-preview"),
    sunoPromptPreview: document.getElementById("suno-prompt-preview"),
    copySunoPreview: document.getElementById("copy-suno-preview"),
    styleMode: document.getElementById("style-mode"),
    applyStyle: document.getElementById("apply-style"),
    restoreStyle: document.getElementById("restore-style"),
    styleSummary: document.getElementById("style-summary"),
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
    violin: { name: "柔和弦樂和弦伴奏", instrument: "pad", scale: "chordPent", waveform: "triangle", cutoff: 2200, delay: 0.42, feedback: 0.3, wet: 0.24, firingRate: 0.95, detail: "低八度三角波弦樂和弦鋪底" },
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
  let audioFilter = null;
  let audioDelay = null;
  let audioFeedback = null;
  let audioWet = null;
  let audioMaster = null;
  let audioCompressor = null;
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
  function initializeAudioGraph() {
    if (audioFilter) return;
    audioFilter = audioCtx.createBiquadFilter(); audioDelay = audioCtx.createDelay(1.5);
    audioFeedback = audioCtx.createGain(); audioWet = audioCtx.createGain();
    audioMaster = audioCtx.createGain(); audioCompressor = audioCtx.createDynamicsCompressor();
    audioFilter.type = "lowpass"; audioFilter.Q.value = 0.7; audioMaster.gain.value = 0.78;
    audioCompressor.threshold.value = -16; audioCompressor.knee.value = 12;
    audioCompressor.ratio.value = 3; audioCompressor.attack.value = 0.004; audioCompressor.release.value = 0.18;
    audioFilter.connect(audioMaster); audioFilter.connect(audioDelay); audioDelay.connect(audioFeedback);
    audioFeedback.connect(audioDelay); audioDelay.connect(audioWet); audioWet.connect(audioMaster);
    audioMaster.connect(audioCompressor); audioCompressor.connect(audioCtx.destination);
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
    const waveformText = activeStyle.instrument === "pad" ? "柔和和弦伴奏" : `${activeStyle.waveform} 波`;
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
  function updateTextModeUi() {
    const lyricsMode=inputMode==="lyrics"; ui.stylePrompt.disabled=false;
    ui.styleMode.textContent=lyricsMode?"🎤 歌詞模式":"🎨 曲風模式"; ui.styleMode.setAttribute("aria-pressed",String(lyricsMode));
    ui.stylePrompt.placeholder=lyricsMode?"輸入歌詞，將隨提示詞一同匯出至 Suno...":"輸入曲風關鍵字（如：小提琴、賽博龐克、深海療癒）...";
    ui.stylePrompt.setAttribute("aria-label",lyricsMode?"輸入歌詞供 Suno 匯出":"輸入 AI 曲風關鍵字");
    ui.applyStyle.hidden=lyricsMode;
    if(lyricsMode) ui.styleSummary.textContent="歌詞模式：輸入歌詞後按「用 Suno AI 生成真人版」複製提示詞.";
    else applyAudioStyle(activeStyle,false);
  }

  async function copyTextSafely(text) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) { /* Use the selection-based fallback below. */ }

    const helper = document.createElement("textarea");
    helper.value = text;
    helper.setAttribute("readonly", "");
    helper.setAttribute("aria-hidden", "true");
    helper.style.cssText = "position:fixed;left:-10000px;top:0;opacity:0;pointer-events:none";
    document.body.appendChild(helper);
    helper.focus();
    helper.select();
    helper.setSelectionRange(0, helper.value.length);
    let copied = false;
    try { copied = document.execCommand("copy"); } catch (_) { copied = false; }
    helper.remove();
    return copied;
  }

  async function exportSunoPrompt() {
    const defaultLyrics = "果蠅神經閃爍，微光穿越深海，突觸化作旋律，飛向黎明之外";
    const enteredLyrics = inputMode === "lyrics" ? ui.stylePrompt.value.trim() : "";
    const lyrics = enteredLyrics || defaultLyrics;
    const activeNodes = nodes
      .map(node => ({ node, activity: Math.max(node.current, node.v, node.flash) }))
      .filter(item => item.activity > 0.15)
      .sort((a, b) => b.activity - a.activity);
    const activeLabels = activeNodes.slice(0, 4).map(item => item.node.label).join(", ") || "resting, ready to fire";
    const scaleName = ui.scale.selectedOptions[0]?.textContent?.trim() || "C major pentatonic";
    const bpm = Math.round(Number(ui.bpm.value) || 110);
    const styleName = String(activeStyle.name || "").toLowerCase();
    const genreTag = styleName.includes("cyberpunk") ? "cyberpunk synthwave" : styleName.includes("jazz") ? "lounge jazz" : styleName.includes("lofi") ? "lo-fi chill" : styleName.includes("8-bit") ? "retro 8-bit game music" : styleName.includes("tense") ? "suspenseful sci-fi electronic" : styleName.includes("弦樂") || styleName.includes("violin") ? "cinematic classical strings" : "ambient electronic";
    const tags = `Expressive Female Vocal, lyrical lead, soft piano and gentle string pad accompaniment, ${genreTag}, neural network inspired, pentatonic melody (${scaleName}), ${bpm} BPM, warm cinematic sound`;
    const prompt = `Style of Music: ${tags}\n\nLyrics (Traditional Chinese):\n${lyrics}\n\nCreative direction: Inspired by a living fruit-fly neural network. Current network activity: ${activeNodes.length} active neurons of ${nodes.length}; cumulative spikes ${spikeTotal}; most active neurons: ${activeLabels}. Translate the pulsing activity into a lyrical, elegant vocal melody with a calm, spacious accompaniment.`;

    ui.sunoPromptPreview.value = prompt;
    ui.sunoPreview.hidden = false;
    let copied = false;
    try { copied = await copyTextSafely(prompt); } catch (_) { copied = false; }
    ui.status.textContent = copied
      ? "✅ 已成功複製至剪貼簿！正在前往 Suno..."
      : "複製未成功，請從下方提示詞預覽手動選取複製。正在前往 Suno...";
    window.setTimeout(() => window.open("https://suno.com", "_blank", "noopener"), 400);
  }
  function toggleStyleInputMode() {
    inputMode=inputMode==="style"?"lyrics":"style"; updateTextModeUi();
  }
  function handleTextAction() { if(inputMode==="style") applyStyleKeyword(); }
  function restoreDefaultStyle() {
    if(!styleApplied) return;
    fadeVoicesOut(0.075); ui.stylePrompt.value=""; ui.scale.value=DEFAULT_SETTINGS.scale;
    ui.bpm.value=String(DEFAULT_SETTINGS.bpm); ui.bpmValue.textContent=String(DEFAULT_SETTINGS.bpm);
    applyAudioStyle({...DEFAULT_SETTINGS.style},true); ui.styleSummary.textContent=DEFAULT_SETTINGS.summary;
    styleApplied=false; ui.restoreStyle.disabled=true; chordIndex=0; progressionIndex=0;
    lastMelodyMidi=null; lastChordStep=-1; resetAudioClock();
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
  function registerVoice(oscillators,envelopeGain,extraNodes=[]) {
    activeVoices++; const voice={oscillator:oscillators[0],oscillators,gain:envelopeGain,extraNodes}; activeVoiceNodes.add(voice);
    let ended=0; for(const oscillator of oscillators) oscillator.addEventListener("ended",()=>{
      oscillator.disconnect(); if(++ended!==oscillators.length)return;
      for(const node of extraNodes)node.disconnect(); envelopeGain.disconnect(); activeVoiceNodes.delete(voice);
      activeVoices=Math.max(0,activeVoices-1);
    },{once:true}); return voice;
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
  function schedulePadNote(node,time,duration) {
    const chord=CHORDS[chordIndex],shift=(ROOTS[ui.scale.value]||ROOTS.C)-ROOTS.C;
    const interval=chord.tones[Math.abs(hashString(node.id+node.spikeIndex))%3];
    const midi=chord.root+shift-12+interval; playNote(midiToFrequency(midi),0.2,time,duration,"triangle"); return midi+12;
  }
  function schedulePadBeat(time, beatInBar) {
    const chord = CHORDS[chordIndex];
    const keyShift = (ROOTS[ui.scale.value] || ROOTS.C) - ROOTS.C;
    const interval = chord.tones[beatInBar % 3];
    const beat = 60 / Number(ui.bpm.value);
    const midi = chord.root + keyShift - 12 + interval;
    playNote(midiToFrequency(midi), 0.19, time, beat * 1.25, "triangle");
  }

  function scheduleChord(node,grid) {
    if(grid.index===lastChordStep)return; lastChordStep=grid.index; chordIndex=progressionIndex;
    const chord=CHORDS[chordIndex]; progressionIndex=(progressionIndex+1)%CHORDS.length;
    const shift=(ROOTS[ui.scale.value]||ROOTS.C)-ROOTS.C,duration=60/Number(ui.bpm.value)*2;
    if(activeStyle.instrument==="pad") for(const tone of chord.tones.slice(0,3)) playNote(midiToFrequency(chord.root+shift-12+tone),0.24,grid.time,duration,"triangle");
    else for(const tone of chord.tones) playNote(midiToFrequency(chord.root+shift-12+tone),0.48,grid.time,duration);
    node.lastVoiceAt=performance.now(); return chord.root+shift+12;
  }
  function scheduleNeuralNote(node) {
    if(!audioReady||!audioCtx||performance.now()<audioMutedUntil)return null;
    const now=performance.now();
    if(soundMode==="raw"){node.lastVoiceAt=now;const midi=rawSpikePitch(node);playNote(midiToFrequency(midi),Math.min(0.72,0.27+Math.log1p(node.strength)*0.14),audioCtx.currentTime,NOTE_DURATION_SECONDS);return midi;}
    if(now-node.lastVoiceAt<VOICE_COOLDOWN_MS)return lastMelodyMidi;
    const grid=quantizedAudioTime(); if(isHighOrder(node))return scheduleChord(node,grid); node.lastVoiceAt=now;
    if(activeStyle.instrument==="pad")return schedulePadNote(node,grid.time,60/Number(ui.bpm.value)*1.2);
    const midi=melodyPitch(node); playNote(midiToFrequency(midi),Math.min(0.72,0.27+Math.log1p(node.strength)*0.14),grid.time,NOTE_DURATION_SECONDS); return midi;
  }
  function scheduleBass(time,force=false) {
    if(!force&&!nodes.some(n=>n.current>0.22||n.v>0.2||n.flash>0.15))return;
    const chord=CHORDS[chordIndex],shift=(ROOTS[ui.scale.value]||ROOTS.C)-ROOTS.C;
    playNote(midiToFrequency(chord.root+shift-24),0.48,time,60/Number(ui.bpm.value)*0.72,activeStyle.waveform);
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
    scheduleNeuralNote(node);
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
  ui.sunoExport.addEventListener("click", exportSunoPrompt);
  ui.copySunoPreview.addEventListener("click", async () => {
    const copied = await copyTextSafely(ui.sunoPromptPreview.value);
    ui.status.textContent = copied ? "✅ 已成功複製至剪貼簿！" : "複製失敗，請手動選取提示詞。";
  });
  ui.stylePrompt.addEventListener("keydown", event => {
    if (event.key === "Enter" && inputMode === "style") handleTextAction();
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
