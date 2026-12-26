(() => {
  "use strict";

  const OPTIONS = {
    style: [
      "Storytelling (Kể chuyện)",
      "Battle / Diss (Đối kháng)",
      "Melodic Rap (Hát luyến)",
      "Boom Bap Old School",
      "UK / NY Drill",
      "Trap Hype",
      "Conscious (Chiêm nghiệm)",
      "Cloud Rap (Bay bổng)"
    ],
    flow: [
      "Chopper (Bắn tốc độ)",
      "Triplet (Flow 3 nhịp)",
      "Laid-back (Trễ nhịp thư giãn)",
      "Staccato (Ngắt chữ gắt)",
      "Sing-song (Giai điệu bắt tai)",
      "Off-beat / Syncopated (Đảo phách)",
      "Switch flow (Đổi flow giữa verse)"
    ],
    lyrics: [
      "Punchline & Wordplay (Chơi chữ)",
      "Tâm sự / Cảm xúc thật",
      "Flex / Tự tin bản lĩnh",
      "Hài hước / Châm biếm",
      "Ẩn dụ / Hình ảnh sâu",
      "Kể chuyện một ngày đáng nhớ",
      "Vần đôi / Vần ba dày đặc"
    ],
    beat: [
      "Dark Trap 140 BPM",
      "Boom Bap 90 BPM (Sample cổ)",
      "UK Drill 144 BPM (808 trượt)",
      "Lo-fi Chill 82 BPM",
      "West Coast G-Funk 96 BPM",
      "Phonk / Memphis tối",
      "Afrobeats x Rap 105 BPM"
    ]
  };

  const MAX_AI_FILE_BYTES = 18 * 1024 * 1024;
  const HISTORY_KEY = "rap_spin_judge_history_v1";
  const STATE_KEY = "rap_spin_judge_state_v2";
  const AUDIO_DB_NAME = "rap_spin_judge_audio_db";
  const AUDIO_STORE_NAME = "audio_draft";
  const AUDIO_KEY = "latest_file";

  const state = {
    selected: { style: "", flow: "", lyrics: "", beat: "" },
    locked: { style: false, flow: false, lyrics: false, beat: false },
    lastResult: null,
    file: null,
    audioUrl: null
  };

  const el = {
    spinAllBtn: document.getElementById("spinAllBtn"),
    resetSessionBtn: document.getElementById("resetSessionBtn"),
    dropzone: document.getElementById("dropzone"),
    audioInput: document.getElementById("audioInput"),
    pickFileBtn: document.getElementById("pickFileBtn"),
    fileInfoRow: document.getElementById("fileInfoRow"),
    fileInfo: document.getElementById("fileInfo"),
    clearAudioBtn: document.getElementById("clearAudioBtn"),
    audioPlayer: document.getElementById("audioPlayer"),
    lyricsInput: document.getElementById("lyricsInput"),
    apiKeyInput: document.getElementById("apiKeyInput"),
    scoreOfflineBtn: document.getElementById("scoreOfflineBtn"),
    scoreAiBtn: document.getElementById("scoreAiBtn"),
    statusMsg: document.getElementById("statusMsg"),
    resultSection: document.getElementById("resultSection"),
    judgeBadge: document.getElementById("judgeBadge"),
    totalScore: document.getElementById("totalScore"),
    scoreRank: document.getElementById("scoreRank"),
    scoreSummary: document.getElementById("scoreSummary"),
    metricsGrid: document.getElementById("metricsGrid"),
    feedbackBox: document.getElementById("feedbackBox"),
    historyList: document.getElementById("historyList"),
    clearHistoryBtn: document.getElementById("clearHistoryBtn")
  };

  /* ===== IndexedDB helpers (lưu file audio bền vững qua reload / tắt app) ===== */
  function openAudioDb() {
    return new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) {
        reject(new Error("Trình duyệt không hỗ trợ IndexedDB."));
        return;
      }
      const req = indexedDB.open(AUDIO_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(AUDIO_STORE_NAME)) {
          db.createObjectStore(AUDIO_STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error("Không mở được bộ nhớ audio."));
    });
  }

  async function saveAudioDraft(file) {
    try {
      const db = await openAudioDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(AUDIO_STORE_NAME, "readwrite");
        tx.objectStore(AUDIO_STORE_NAME).put(
          {
            blob: file,
            name: file.name,
            type: file.type || "audio/mpeg",
            lastModified: file.lastModified || Date.now()
          },
          AUDIO_KEY
        );
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    } catch (_) {
      // Không chặn luồng chính nếu thiết bị đầy bộ nhớ hoặc chế độ ẩn danh hạn chế IDB
    }
  }

  async function loadAudioDraft() {
    try {
      const db = await openAudioDb();
      const record = await new Promise((resolve, reject) => {
        const tx = db.transaction(AUDIO_STORE_NAME, "readonly");
        const req = tx.objectStore(AUDIO_STORE_NAME).get(AUDIO_KEY);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
      db.close();
      if (!record || !record.blob) return null;
      return new File([record.blob], record.name || "ban-thu-da-luu.mp3", {
        type: record.type || record.blob.type || "audio/mpeg",
        lastModified: record.lastModified || Date.now()
      });
    } catch (_) {
      return null;
    }
  }

  async function clearAudioDraft() {
    try {
      const db = await openAudioDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(AUDIO_STORE_NAME, "readwrite");
        tx.objectStore(AUDIO_STORE_NAME).delete(AUDIO_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    } catch (_) {
      // Bỏ qua lỗi xóa IDB nếu trình duyệt không hỗ trợ
    }
  }

  /* ===== localStorage helpers (lưu đề bài, khóa, lyrics, kết quả cuối) ===== */
  function saveSessionState() {
    try {
      const payload = {
        selected: state.selected,
        locked: state.locked,
        lyrics: el.lyricsInput.value,
        lastResult: state.lastResult
      };
      localStorage.setItem(STATE_KEY, JSON.stringify(payload));
    } catch (_) {
      // Bỏ qua nếu trình duyệt chặn localStorage
    }
  }

  function loadSessionState() {
    try {
      const raw = localStorage.getItem(STATE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return false;

      const keys = ["style", "flow", "lyrics", "beat"];
      let hasSelection = false;
      keys.forEach((key) => {
        if (parsed.selected && typeof parsed.selected[key] === "string" && parsed.selected[key]) {
          state.selected[key] = parsed.selected[key];
          document.getElementById(`val-${key}`).textContent = parsed.selected[key];
          hasSelection = true;
        }
        const isLocked = Boolean(parsed.locked && parsed.locked[key]);
        state.locked[key] = isLocked;
        syncLockUI(key);
      });

      if (typeof parsed.lyrics === "string") {
        el.lyricsInput.value = parsed.lyrics;
      }

      if (parsed.lastResult && typeof parsed.lastResult === "object") {
        state.lastResult = parsed.lastResult;
        renderResult(parsed.lastResult, false);
      }

      return hasSelection;
    } catch (_) {
      return false;
    }
  }

  function syncLockUI(key) {
    const slotEl = document.querySelector(`.slot[data-key="${key}"]`);
    const btn = document.querySelector(`.lock-btn[data-key="${key}"]`);
    const isLocked = state.locked[key];
    if (slotEl) slotEl.classList.toggle("locked", isLocked);
    if (btn) {
      btn.classList.toggle("active", isLocked);
      btn.textContent = isLocked ? "Đã khóa" : "Khóa";
    }
  }

  /* ===== Core helpers ===== */
  function pickRandom(list, current) {
    if (list.length <= 1) return list[0];
    let item = list[Math.floor(Math.random() * list.length)];
    if (item === current) {
      item = list[(list.indexOf(item) + 1) % list.length];
    }
    return item;
  }

  function showStatus(message, type = "") {
    el.statusMsg.textContent = message;
    el.statusMsg.className = "status-msg" + (type ? ` ${type}` : "");
    el.statusMsg.classList.remove("hidden");
  }

  function hideStatus() {
    el.statusMsg.classList.add("hidden");
  }

  function spinKeys(keys) {
    const activeKeys = keys.filter((k) => !state.locked[k]);
    if (activeKeys.length === 0) {
      showStatus("Tất cả ô đã bị khóa. Hãy mở khóa ít nhất 1 ô để quay.", "error");
      return;
    }
    hideStatus();

    activeKeys.forEach((key) => {
      const slotEl = document.querySelector(`.slot[data-key="${key}"]`);
      const valueEl = document.getElementById(`val-${key}`);
      slotEl.classList.add("rolling");

      let ticks = 0;
      const totalTicks = 8 + Math.floor(Math.random() * 5);
      const timer = setInterval(() => {
        valueEl.textContent = OPTIONS[key][Math.floor(Math.random() * OPTIONS[key].length)];
        ticks += 1;
        if (ticks >= totalTicks) {
          clearInterval(timer);
          const finalVal = pickRandom(OPTIONS[key], state.selected[key]);
          state.selected[key] = finalVal;
          valueEl.textContent = finalVal;
          slotEl.classList.remove("rolling");
          saveSessionState();
        }
      }, 55);
    });
  }

  function toggleLock(key) {
    state.locked[key] = !state.locked[key];
    syncLockUI(key);
    saveSessionState();
  }

  function setAudioUI(file, restored = false) {
    if (state.audioUrl) {
      URL.revokeObjectURL(state.audioUrl);
    }
    state.file = file;
    state.audioUrl = URL.createObjectURL(file);
    el.audioPlayer.src = state.audioUrl;
    el.audioPlayer.classList.remove("hidden");

    const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
    el.fileInfo.textContent = restored
      ? `Đã khôi phục: ${file.name} (${sizeMb} MB)`
      : `Đã chọn: ${file.name} (${sizeMb} MB)`;
    el.fileInfoRow.classList.remove("hidden");
  }

  function clearAudioUI() {
    if (state.audioUrl) {
      URL.revokeObjectURL(state.audioUrl);
      state.audioUrl = null;
    }
    state.file = null;
    el.audioInput.value = "";
    el.audioPlayer.removeAttribute("src");
    el.audioPlayer.load();
    el.audioPlayer.classList.add("hidden");
    el.fileInfoRow.classList.add("hidden");
  }

  async function handleFile(file) {
    if (!file) return;
    if (!file.type.startsWith("audio/")) {
      showStatus("Vui lòng chọn đúng file âm thanh (MP3, WAV, M4A, OGG...).", "error");
      return;
    }
    setAudioUI(file, false);
    hideStatus();
    await saveAudioDraft(file);
  }

  function clampScore(num) {
    return Math.max(0, Math.min(100, Math.round(num)));
  }

  function getRank(score) {
    if (score >= 90) return "S-Tier · Quá cháy!";
    if (score >= 80) return "A-Tier · Chắc tay";
    if (score >= 68) return "B-Tier · Khá ổn";
    if (score >= 55) return "C-Tier · Cần luyện thêm";
    return "D-Tier · Thử lại bản khác";
  }

  function analyzeLyrics(text) {
    const clean = text.trim();
    if (!clean) {
      return { score: 62, note: "Chưa nhập lời bài hát nên điểm vần tính ở mức cơ bản." };
    }
    const lines = clean.split(/\n+/).map((l) => l.trim()).filter(Boolean);
    const words = clean.toLowerCase().match(/[\p{L}\p{N}']+/gu) || [];
    const uniqueWords = new Set(words);
    const lexicalRatio = words.length ? uniqueWords.size / words.length : 0;

    const endings = lines.map((line) => {
      const w = line.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
      const last = w[w.length - 1] || "";
      return last.slice(-2);
    }).filter(Boolean);

    let rhymePairs = 0;
    for (let i = 1; i < endings.length; i += 1) {
      if (endings[i] === endings[i - 1]) rhymePairs += 1;
    }

    const rawScore = 52 + Math.min(22, lines.length * 1.4) + lexicalRatio * 14 + Math.min(12, rhymePairs * 3);
    return {
      score: clampScore(rawScore),
      note: `Phát hiện ${lines.length} câu, ${words.length} từ (${Math.round(lexicalRatio * 100)}% từ không lặp), ${rhymePairs} cặp vần cuối liên tiếp.`
    };
  }

  async function analyzeAudioOffline(file) {
    const arrayBuffer = await file.arrayBuffer();
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      throw new Error("Trình duyệt không hỗ trợ Web Audio API.");
    }
    const ctx = new AudioCtx();
    try {
      const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
      const data = audioBuffer.getChannelData(0);
      const duration = audioBuffer.duration;

      let sumSq = 0;
      let peak = 0;
      let clipped = 0;
      const frameSize = Math.max(512, Math.floor(audioBuffer.sampleRate * 0.05));
      const frameEnergies = [];

      for (let i = 0; i < data.length; i += frameSize) {
        let fSq = 0;
        const end = Math.min(i + frameSize, data.length);
        for (let j = i; j < end; j += 1) {
          const sample = Math.abs(data[j]);
          sumSq += sample * sample;
          fSq += sample * sample;
          if (sample > peak) peak = sample;
          if (sample >= 0.99) clipped += 1;
        }
        frameEnergies.push(Math.sqrt(fSq / (end - i)));
      }

      const rms = Math.sqrt(sumSq / data.length);
      const activeFrames = frameEnergies.filter((e) => e > 0.02).length;
      const activeRatio = frameEnergies.length ? activeFrames / frameEnergies.length : 0;

      const avgFrame = frameEnergies.reduce((a, b) => a + b, 0) / (frameEnergies.length || 1);
      const variance = frameEnergies.reduce((a, b) => a + Math.pow(b - avgFrame, 2), 0) / (frameEnergies.length || 1);
      const stdDev = Math.sqrt(variance);
      const clipRatio = clipped / (data.length || 1);

      const energyScore = clampScore(45 + Math.min(40, rms * 180) + activeRatio * 15);
      const flowScore = clampScore(50 + Math.min(35, stdDev * 260) + (duration >= 15 ? 10 : 0));
      const techScore = clampScore(92 - clipRatio * 2500 - (activeRatio < 0.35 ? 20 : 0) - (peak < 0.25 ? 15 : 0));

      return {
        duration,
        rms,
        peak,
        activeRatio,
        clipRatio,
        energyScore,
        flowScore,
        techScore
      };
    } finally {
      await ctx.close();
    }
  }

  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || "");
        const base64 = result.includes(",") ? result.split(",")[1] : result;
        resolve(base64);
      };
      reader.onerror = () => reject(new Error("Không thể đọc file audio."));
      reader.readAsDataURL(file);
    });
  }

  function renderResult(result, persist = true) {
    el.resultSection.classList.remove("hidden");
    el.judgeBadge.textContent = result.mode;
    el.totalScore.textContent = String(result.total);
    el.scoreRank.textContent = getRank(result.total);
    el.scoreSummary.textContent = result.summary;

    el.metricsGrid.innerHTML = "";
    (result.metrics || []).forEach((m) => {
      const card = document.createElement("div");
      card.className = "metric-card";
      card.innerHTML = `
        <div class="metric-head">
          <span>${escapeHtml(m.label)}</span>
          <strong>${m.score}/100</strong>
        </div>
        <div class="bar-track">
          <div class="bar-fill" style="width:${clampScore(m.score)}%"></div>
        </div>
      `;
      el.metricsGrid.appendChild(card);
    });

    el.feedbackBox.textContent = result.feedback;

    if (persist) {
      state.lastResult = result;
      saveSessionState();
      saveHistory(result);
      el.resultSection.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function saveHistory(result) {
    try {
      const list = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
      list.unshift({
        time: new Date().toLocaleString("vi-VN"),
        challenge: `${state.selected.style} | ${state.selected.flow}`,
        mode: result.mode,
        total: result.total
      });
      localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, 10)));
      renderHistory();
    } catch (_) {
      // Bỏ qua nếu trình duyệt chặn localStorage
    }
  }

  function renderHistory() {
    let list = [];
    try {
      list = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
    } catch (_) {
      list = [];
    }
    if (!list.length) {
      el.historyList.innerHTML = '<p class="empty-text">Chưa có lượt chấm nào.</p>';
      return;
    }
    el.historyList.innerHTML = list.map((item) => `
      <div class="history-item">
        <div>
          <strong>${escapeHtml(item.challenge)}</strong>
          <div class="empty-text">${escapeHtml(item.time)} · ${escapeHtml(item.mode)}</div>
        </div>
        <div class="history-score">${item.total}/100</div>
      </div>
    `).join("");
  }

  async function runOfflineJudge() {
    if (!state.file) {
      showStatus("Bạn hãy tải 1 file audio lên trước khi chấm điểm.", "error");
      return;
    }
    el.scoreOfflineBtn.disabled = true;
    showStatus("Đang phân tích tín hiệu audio và lời bài hát...");
    try {
      const audioStats = await analyzeAudioOffline(state.file);
      const lyricsStats = analyzeLyrics(el.lyricsInput.value);
      const total = clampScore(
        audioStats.energyScore * 0.25 +
        audioStats.flowScore * 0.3 +
        lyricsStats.score * 0.25 +
        audioStats.techScore * 0.2
      );

      const feedbackLines = [
        `• Thời lượng: ${audioStats.duration.toFixed(1)}s | Độ phủ giọng/âm thanh: ${Math.round(audioStats.activeRatio * 100)}%.`,
        `• Độ lớn trung bình (RMS): ${audioStats.rms.toFixed(3)} | Đỉnh âm (Peak): ${audioStats.peak.toFixed(2)}.`,
        audioStats.clipRatio > 0.005
          ? "• Cảnh báo: Audio hơi vỡ tiếng (clipping), hãy hạ gain mic hoặc kéo ra xa mic hơn."
          : "• Âm thanh sạch, không bị vỡ tiếng nặng.",
        `• Phân tích lyrics: ${lyricsStats.note}`,
        `• Đề bài đang áp dụng: ${state.selected.style} / ${state.selected.flow} / ${state.selected.lyrics} / ${state.selected.beat}.`
      ];

      renderResult({
        mode: "Offline Analyzer",
        total,
        summary: "Điểm kỹ thuật dựa trên phân tích sóng âm thực tế và mật độ vần (muốn nghe nhận xét chi tiết như giám khảo thật, hãy dùng Gemini AI).",
        metrics: [
          { label: "Năng lượng & Beat", score: audioStats.energyScore },
          { label: "Flow & Nhịp động", score: audioStats.flowScore },
          { label: "Lyrics & Vần", score: lyricsStats.score },
          { label: "Chất lượng thu âm", score: audioStats.techScore }
        ],
        feedback: feedbackLines.join("\n")
      });
      showStatus("Đã chấm điểm xong bằng bộ phân tích offline!", "ok");
    } catch (err) {
      showStatus(`Lỗi phân tích audio: ${err.message}`, "error");
    } finally {
      el.scoreOfflineBtn.disabled = false;
    }
  }

  async function runAiJudge() {
    if (!state.file) {
      showStatus("Bạn hãy tải 1 file audio lên trước khi chấm bằng AI.", "error");
      return;
    }
    const apiKey = el.apiKeyInput.value.trim();
    if (!apiKey) {
      showStatus("Nhập Gemini API Key của bạn vào ô bên trên, hoặc bấm 'Chấm nhanh (Offline Audio)'.", "error");
      return;
    }
    if (state.file.size > MAX_AI_FILE_BYTES) {
      showStatus("File vượt quá 18MB. Hãy nén nhẹ hơn hoặc cắt đoạn 1 verse để gửi Gemini AI.", "error");
      return;
    }

    el.scoreAiBtn.disabled = true;
    showStatus("Đang gửi bản thu cho Gemini AI nghe và chấm điểm...");
    try {
      const base64Audio = await fileToBase64(state.file);
      const mimeType = state.file.type || "audio/mp3";
      const lyricsText = el.lyricsInput.value.trim() || "(Không cung cấp lời viết sẵn)";

      const prompt = [
        "Bạn là giám khảo Rap Việt khó tính nhưng công tâm. Hãy nghe audio đính kèm và chấm điểm dựa trên đề bài:",
        `- Kiểu Rap: ${state.selected.style}`,
        `- Flow: ${state.selected.flow}`,
        `- Lyrics: ${state.selected.lyrics}`,
        `- Beat: ${state.selected.beat}`,
        `- Lời người dùng nhập: ${lyricsText}`,
        "Chỉ trả về đúng JSON hợp lệ (không kèm markdown) theo mẫu:",
        '{"total": 0, "summary": "...", "metrics": [{"label": "Độ bám đề bài", "score": 0}, {"label": "Flow & Nhịp", "score": 0}, {"label": "Lyrics & Delivery", "score": 0}, {"label": "Năng lượng & Beat", "score": 0}], "feedback": "..."}'
      ].join("\n");

      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                { inline_data: { mime_type: mimeType, data: base64Audio } }
              ]
            }
          ],
          generationConfig: {
            responseMimeType: "application/json"
          }
        })
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData?.error?.message || `HTTP ${response.status}`);
      }

      const data = await response.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
      const cleaned = rawText.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
      const parsed = JSON.parse(cleaned);

      renderResult({
        mode: "Gemini AI Judge",
        total: clampScore(Number(parsed.total) || 0),
        summary: String(parsed.summary || "Đã hoàn tất nhận xét từ AI."),
        metrics: Array.isArray(parsed.metrics) && parsed.metrics.length
          ? parsed.metrics.map((m) => ({
              label: String(m.label || "Tiêu chí"),
              score: clampScore(Number(m.score) || 0)
            }))
          : [{ label: "Tổng thể", score: clampScore(Number(parsed.total) || 0) }],
        feedback: String(parsed.feedback || "Không có nhận xét chi tiết.")
      });
      showStatus("Gemini AI đã chấm điểm xong!", "ok");
    } catch (err) {
      showStatus(`Lỗi Gemini AI: ${err.message}`, "error");
    } finally {
      el.scoreAiBtn.disabled = false;
    }
  }

  async function resetDraft() {
    el.lyricsInput.value = "";
    state.lastResult = null;
    el.resultSection.classList.add("hidden");
    clearAudioUI();
    await clearAudioDraft();
    saveSessionState();
    showStatus("Đã xóa bản nháp và file audio đã lưu.", "ok");
  }

  async function init() {
    el.spinAllBtn.addEventListener("click", () => spinKeys(["style", "flow", "lyrics", "beat"]));

    document.querySelectorAll(".reroll-btn").forEach((btn) => {
      btn.addEventListener("click", () => spinKeys([btn.dataset.key]));
    });

    document.querySelectorAll(".lock-btn").forEach((btn) => {
      btn.addEventListener("click", () => toggleLock(btn.dataset.key));
    });

    el.pickFileBtn.addEventListener("click", () => el.audioInput.click());
    el.audioInput.addEventListener("change", (e) => handleFile(e.target.files[0]));

    el.clearAudioBtn.addEventListener("click", async () => {
      clearAudioUI();
      await clearAudioDraft();
      showStatus("Đã gỡ file audio khỏi bản nháp.");
    });

    el.resetSessionBtn.addEventListener("click", resetDraft);

    el.lyricsInput.addEventListener("input", () => saveSessionState());

    el.dropzone.addEventListener("dragover", (e) => {
      e.preventDefault();
      el.dropzone.classList.add("dragover");
    });
    el.dropzone.addEventListener("dragleave", () => el.dropzone.classList.remove("dragover"));
    el.dropzone.addEventListener("drop", (e) => {
      e.preventDefault();
      el.dropzone.classList.remove("dragover");
      handleFile(e.dataTransfer.files[0]);
    });

    el.scoreOfflineBtn.addEventListener("click", runOfflineJudge);
    el.scoreAiBtn.addEventListener("click", runAiJudge);

    el.clearHistoryBtn.addEventListener("click", () => {
      localStorage.removeItem(HISTORY_KEY);
      renderHistory();
    });

    renderHistory();

    const restoredState = loadSessionState();
    if (!restoredState) {
      spinKeys(["style", "flow", "lyrics", "beat"]);
    }

    const savedAudio = await loadAudioDraft();
    if (savedAudio) {
      setAudioUI(savedAudio, true);
    }
  }

  init();
})();
