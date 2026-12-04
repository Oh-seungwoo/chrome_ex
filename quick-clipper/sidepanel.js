import { CONFIG } from "./config.js";

const summarizeBtn = document.getElementById("summarize-btn");
const openOptionsBtn = document.getElementById("open-options-btn");
const quotaTextEl = document.getElementById("quota-text");
const quotaFillEl = document.getElementById("quota-fill");
const quotaProgressEl = document.getElementById("quota-progressbar");
const quotaWarningEl = document.getElementById("quota-warning");
const globalNoticeEl = document.getElementById("global-notice");

const summarySectionEl = document.getElementById("summary-section");
const summaryTargetBadgeEl = document.getElementById("summary-target-badge");
const closeSummaryBtn = document.getElementById("close-summary-btn");
const summaryLoadingEl = document.getElementById("summary-loading");
const summaryErrorEl = document.getElementById("summary-error");
const summaryErrorTextEl = document.getElementById("summary-error-text");
const summaryGoOptionsBtn = document.getElementById("summary-go-options-btn");
const summaryResultWrapEl = document.getElementById("summary-result-wrap");
const summaryTruncatedNoteEl = document.getElementById("summary-truncated-note");
const summaryTextEl = document.getElementById("summary-text");
const summarySourceEl = document.getElementById("summary-source");
const saveSummaryBtn = document.getElementById("save-summary-btn");
const copySummaryBtn = document.getElementById("copy-summary-btn");
const retrySummaryBtn = document.getElementById("retry-summary-btn");

const clipCountEl = document.getElementById("clip-count");
const exportTxtBtn = document.getElementById("export-txt-btn");
const exportJsonBtn = document.getElementById("export-json-btn");
const searchInputEl = document.getElementById("search-input");
const clipListEl = document.getElementById("clip-list");
const emptyStateEl = document.getElementById("empty-state");
const openShortcutsBtn = document.getElementById("open-shortcuts-btn");

const consentModalEl = document.getElementById("consent-modal");
const consentCancelBtn = document.getElementById("consent-cancel-btn");
const consentAgreeBtn = document.getElementById("consent-agree-btn");

let allClips = [];
let visibleClips = [];
let currentSummaryData = null;
let lastSummaryRequestPayload = null;
let pendingConsentPayload = null;
let noticeTimerId = null;

function showNotice(message, type = "info") {
  if (!message) return;
  clearTimeout(noticeTimerId);
  globalNoticeEl.textContent = message;
  globalNoticeEl.className = `notice ${type}`;
  noticeTimerId = setTimeout(() => {
    globalNoticeEl.className = "notice hidden";
  }, 3500);
}

function getDomainFromUrl(url) {
  try {
    return new URL(url).hostname;
  } catch (_) {
    return url || "출처 없음";
  }
}

function formatSavedTime(isoString) {
  try {
    const d = new Date(isoString);
    return d.toLocaleString("ko-KR", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit"
    });
  } catch (_) {
    return "";
  }
}

function buildExportFilename(ext) {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  const hh = String(now.getHours()).padStart(2, "0");
  const min = String(now.getMinutes()).padStart(2, "0");
  return `quick-clipper-${yyyy}${mm}${dd}-${hh}${min}.${ext}`;
}

function triggerFileDownload(content, mimeType, filename) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatClipsAsText(clips) {
  const lines = [
    "Quick Clipper 내보내기",
    `생성 시각: ${new Date().toLocaleString("ko-KR")}`,
    `클립 수: ${clips.length}개`,
    "========================================",
    ""
  ];

  clips.forEach((clip, idx) => {
    const typeLabel = clip.type === "summary" ? "AI 요약" : "클립";
    lines.push(`[${idx + 1}] (${typeLabel}) ${clip.pageTitle || "제목 없음"}`);
    if (clip.sourceUrl) {
      lines.push(`출처: ${clip.sourceUrl}`);
    }
    if (clip.savedAt) {
      lines.push(`저장일시: ${formatSavedTime(clip.savedAt)}`);
    }
    lines.push("");
    lines.push(clip.text || "");
    lines.push("");
    lines.push("----------------------------------------");
    lines.push("");
  });

  return lines.join("\n");
}

function exportClips(format) {
  const targetClips = visibleClips.length > 0 ? visibleClips : allClips;
  if (!targetClips || targetClips.length === 0) {
    showNotice("내보낼 클립이 없습니다.", "info");
    return;
  }

  try {
    if (format === "json") {
      const payload = {
        app: "Quick Clipper",
        exportedAt: new Date().toISOString(),
        count: targetClips.length,
        clips: targetClips
      };
      triggerFileDownload(
        JSON.stringify(payload, null, 2),
        "application/json;charset=utf-8",
        buildExportFilename("json")
      );
      showNotice(`클립 ${targetClips.length}개를 JSON 파일로 저장했습니다.`, "success");
      return;
    }

    triggerFileDownload(
      formatClipsAsText(targetClips),
      "text/plain;charset=utf-8",
      buildExportFilename("txt")
    );
    showNotice(`클립 ${targetClips.length}개를 TXT 파일로 저장했습니다.`, "success");
  } catch (_) {
    showNotice("파일 내보내기 중 오류가 발생했습니다.", "error");
  }
}

function syncExportButtonsState() {
  const hasItems = visibleClips.length > 0;
  if (exportTxtBtn) exportTxtBtn.disabled = !hasItems;
  if (exportJsonBtn) exportJsonBtn.disabled = !hasItems;
}

async function updateQuotaDisplay() {
  try {
    const bytesInUse = await chrome.storage.sync.getBytesInUse(null);
    const maxBytes = chrome.storage.sync.QUOTA_BYTES || CONFIG.SYNC_QUOTA_BYTES;
    const percent = Math.min(100, Math.round((bytesInUse / maxBytes) * 100));
    const usedKb = (bytesInUse / 1024).toFixed(1);
    const maxKb = Math.round(maxBytes / 1024);

    quotaTextEl.textContent = `${usedKb} KB / ${maxKb} KB (${percent}%)`;
    quotaFillEl.style.width = `${percent}%`;
    quotaProgressEl.setAttribute("aria-valuenow", String(percent));

    quotaFillEl.classList.remove("warn", "danger");
    if (percent >= 95) {
      quotaFillEl.classList.add("danger");
      quotaWarningEl.classList.remove("hidden");
    } else if (percent >= CONFIG.SYNC_WARN_PERCENT) {
      quotaFillEl.classList.add("warn");
      quotaWarningEl.classList.remove("hidden");
    } else {
      quotaWarningEl.classList.add("hidden");
    }
  } catch (_) {
    // 무시
  }
}

function renderClipList() {
  const query = searchInputEl.value.trim().toLowerCase();
  const filtered = query
    ? allClips.filter((clip) => {
        const domain = getDomainFromUrl(clip.sourceUrl).toLowerCase();
        return (
          (clip.text || "").toLowerCase().includes(query) ||
          (clip.pageTitle || "").toLowerCase().includes(query) ||
          domain.includes(query)
        );
      })
    : allClips;

  visibleClips = filtered;
  syncExportButtonsState();
  clipCountEl.textContent = String(filtered.length);
  clipListEl.innerHTML = "";

  if (filtered.length === 0) {
    emptyStateEl.classList.remove("hidden");
    return;
  }

  emptyStateEl.classList.add("hidden");

  for (const clip of filtered) {
    const li = document.createElement("li");
    li.className = "clip-card";

    const metaTop = document.createElement("div");
    metaTop.className = "clip-meta-top";

    const typeBadge = document.createElement("span");
    typeBadge.className =
      clip.type === "summary" ? "badge badge-summary" : "badge badge-clip";
    typeBadge.textContent = clip.type === "summary" ? "AI 요약" : "클립";

    const timeEl = document.createElement("span");
    timeEl.className = "clip-time";
    timeEl.textContent = formatSavedTime(clip.savedAt);

    metaTop.append(typeBadge, timeEl);

    const textP = document.createElement("p");
    textP.className = "clip-text";
    textP.textContent = clip.text;

    const sourceRow = document.createElement("div");
    sourceRow.className = "clip-source-row";

    const titleBtn = document.createElement("button");
    titleBtn.type = "button";
    titleBtn.className = "clip-title-link";
    titleBtn.textContent = clip.pageTitle || "원문 페이지 열기";
    titleBtn.title = clip.sourceUrl || "";
    titleBtn.addEventListener("click", () => {
      if (clip.sourceUrl) {
        chrome.tabs.create({ url: clip.sourceUrl });
      }
    });

    const domainEl = document.createElement("span");
    domainEl.className = "clip-domain";
    domainEl.textContent = getDomainFromUrl(clip.sourceUrl);

    sourceRow.append(titleBtn, domainEl);

    const actions = document.createElement("div");
    actions.className = "clip-actions";

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "btn-ghost";
    copyBtn.textContent = "복사";
    copyBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(clip.text);
        showNotice("클립 텍스트가 복사되었습니다.", "success");
      } catch (_) {
        showNotice("클립보드 복사에 실패했습니다.", "error");
      }
    });

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn-danger-ghost";
    deleteBtn.textContent = "삭제";
    deleteBtn.addEventListener("click", async () => {
      const res = await chrome.runtime.sendMessage({
        action: CONFIG.ACTIONS.DELETE_CLIP,
        clipId: clip.id
      });
      if (res?.ok) {
        showNotice("클립이 삭제되었습니다.", "info");
      } else {
        showNotice(res?.message || "클립 삭제에 실패했습니다.", "error");
      }
    });

    actions.append(copyBtn, deleteBtn);
    li.append(metaTop, textP, sourceRow, actions);
    clipListEl.appendChild(li);
  }
}

async function loadClips() {
  try {
    const allItems = await chrome.storage.sync.get(null);
    allClips = Object.entries(allItems)
      .filter(([key]) => key.startsWith(CONFIG.CLIP_KEY_PREFIX))
      .map(([, val]) => val)
      .sort((a, b) => new Date(b.savedAt) - new Date(a.savedAt));

    renderClipList();
    await updateQuotaDisplay();
  } catch (_) {
    showNotice("클립 목록을 불러오지 못했습니다.", "error");
  }
}

function showSummaryLoading() {
  summarySectionEl.classList.remove("hidden");
  summaryLoadingEl.classList.remove("hidden");
  summaryErrorEl.classList.add("hidden");
  summaryResultWrapEl.classList.add("hidden");
  summarizeBtn.disabled = true;
}

function showSummaryError(message, showOptionsButton = false) {
  summarySectionEl.classList.remove("hidden");
  summaryLoadingEl.classList.add("hidden");
  summaryResultWrapEl.classList.add("hidden");
  summaryErrorEl.classList.remove("hidden");
  summaryErrorTextEl.textContent = message;
  summaryGoOptionsBtn.classList.toggle("hidden", !showOptionsButton);
  summarizeBtn.disabled = false;
}

function showSummaryResult(data) {
  currentSummaryData = data;
  summarySectionEl.classList.remove("hidden");
  summaryLoadingEl.classList.add("hidden");
  summaryErrorEl.classList.add("hidden");
  summaryResultWrapEl.classList.remove("hidden");

  summaryTargetBadgeEl.textContent =
    data.targetType === "selection" ? "선택 영역" : "페이지 본문";
  summaryTruncatedNoteEl.classList.toggle("hidden", !data.isTruncated);
  summaryTextEl.textContent = data.summary;
  summarySourceEl.textContent = `${data.pageTitle || "현재 페이지"} (${getDomainFromUrl(data.sourceUrl)})`;

  saveSummaryBtn.disabled = false;
  saveSummaryBtn.textContent = "클립으로 저장";
  summarizeBtn.disabled = false;
}

async function startSummaryFlow(payload = {}) {
  lastSummaryRequestPayload = payload;
  const localData = await chrome.storage.local.get([CONFIG.STORAGE_KEYS.HAS_CONSENTED_AI]);

  if (!localData[CONFIG.STORAGE_KEYS.HAS_CONSENTED_AI]) {
    pendingConsentPayload = payload;
    consentModalEl.classList.remove("hidden");
    consentAgreeBtn.focus();
    return;
  }

  await executeSummary(payload);
}

async function executeSummary(payload = {}) {
  showSummaryLoading();
  try {
    const response = await chrome.runtime.sendMessage({
      action: CONFIG.ACTIONS.SUMMARIZE_ACTIVE_TAB,
      payload
    });

    if (response?.ok) {
      showSummaryResult(response);
      return;
    }

    if (response?.errorCode === "CONSENT_REQUIRED") {
      summarySectionEl.classList.add("hidden");
      summarizeBtn.disabled = false;
      pendingConsentPayload = payload;
      consentModalEl.classList.remove("hidden");
      return;
    }

    const needOptions = ["API_KEY_MISSING", "AUTH_FAILED", "INVALID_KEY_FORMAT"].includes(
      response?.errorCode
    );
    showSummaryError(response?.message || CONFIG.ERROR_MESSAGES.UNKNOWN_ERROR, needOptions);
  } catch (_) {
    showSummaryError(CONFIG.ERROR_MESSAGES.NETWORK_ERROR, false);
  }
}

async function consumePendingSummaryTrigger() {
  const data = await chrome.storage.local.get([CONFIG.STORAGE_KEYS.PENDING_SUMMARY]);
  const trigger = data[CONFIG.STORAGE_KEYS.PENDING_SUMMARY];
  if (!trigger) return;

  await chrome.storage.local.remove([CONFIG.STORAGE_KEYS.PENDING_SUMMARY]);

  if (Date.now() - (trigger.requestedAt || 0) <= 10000) {
    await startSummaryFlow(trigger);
  }
}

openOptionsBtn.addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});

if (openShortcutsBtn) {
  openShortcutsBtn.addEventListener("click", () => {
    chrome.tabs.create({ url: CONFIG.SHORTCUTS_URL });
  });
}

if (exportTxtBtn) {
  exportTxtBtn.addEventListener("click", () => exportClips("txt"));
}

if (exportJsonBtn) {
  exportJsonBtn.addEventListener("click", () => exportClips("json"));
}

summaryGoOptionsBtn.addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});

summarizeBtn.addEventListener("click", () => {
  startSummaryFlow({});
});

closeSummaryBtn.addEventListener("click", () => {
  summarySectionEl.classList.add("hidden");
  currentSummaryData = null;
});

retrySummaryBtn.addEventListener("click", () => {
  startSummaryFlow(lastSummaryRequestPayload || {});
});

copySummaryBtn.addEventListener("click", async () => {
  if (!currentSummaryData?.summary) return;
  try {
    await navigator.clipboard.writeText(currentSummaryData.summary);
    showNotice("요약 결과가 복사되었습니다.", "success");
  } catch (_) {
    showNotice("복사에 실패했습니다.", "error");
  }
});

saveSummaryBtn.addEventListener("click", async () => {
  if (!currentSummaryData?.summary) return;

  saveSummaryBtn.disabled = true;
  const res = await chrome.runtime.sendMessage({
    action: CONFIG.ACTIONS.SAVE_CLIP,
    payload: {
      type: "summary",
      text: currentSummaryData.summary,
      sourceUrl: currentSummaryData.sourceUrl,
      pageTitle: currentSummaryData.pageTitle
    }
  });

  if (res?.ok) {
    saveSummaryBtn.textContent = "저장됨";
    showNotice(res.message, "success");
  } else {
    saveSummaryBtn.disabled = false;
    showNotice(res?.message || "저장에 실패했습니다.", "error");
  }
});

consentCancelBtn.addEventListener("click", () => {
  consentModalEl.classList.add("hidden");
  pendingConsentPayload = null;
  showNotice("외부 전송에 동의하지 않아 요약을 취소했습니다.", "info");
});

consentAgreeBtn.addEventListener("click", async () => {
  await chrome.storage.local.set({
    [CONFIG.STORAGE_KEYS.HAS_CONSENTED_AI]: true
  });
  consentModalEl.classList.add("hidden");
  const payload = pendingConsentPayload || {};
  pendingConsentPayload = null;
  await executeSummary(payload);
});

searchInputEl.addEventListener("input", renderClipList);

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "sync") {
    loadClips();
    return;
  }

  if (areaName === "local") {
    if (changes[CONFIG.STORAGE_KEYS.PENDING_SUMMARY]?.newValue) {
      consumePendingSummaryTrigger();
    }
    if (changes[CONFIG.STORAGE_KEYS.LAST_NOTICE]?.newValue) {
      const notice = changes[CONFIG.STORAGE_KEYS.LAST_NOTICE].newValue;
      if (Date.now() - (notice.at || 0) <= 5000) {
        showNotice(notice.message, notice.type || "info");
      }
    }
  }
});

document.addEventListener("DOMContentLoaded", async () => {
  await loadClips();
  await consumePendingSummaryTrigger();
});
