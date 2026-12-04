import { CONFIG } from "./config.js";

const apiKeyInput = document.getElementById("api-key-input");
const toggleVisibilityBtn = document.getElementById("toggle-visibility-btn");
const testConnectionBtn = document.getElementById("test-connection-btn");
const saveKeyBtn = document.getElementById("save-key-btn");
const deleteKeyBtn = document.getElementById("delete-key-btn");
const openAiStudioBtn = document.getElementById("open-aistudio-btn");
const statusMessageEl = document.getElementById("status-message");
const connectionBadgeEl = document.getElementById("connection-badge");
const consentBadgeEl = document.getElementById("consent-badge");
const revokeConsentBtn = document.getElementById("revoke-consent-btn");
const openShortcutsBtn = document.getElementById("open-shortcuts-btn");
const docsLink = document.getElementById("docs-link");
const termsLink = document.getElementById("terms-link");

function setStatusMessage(text, type = "info") {
  if (!text) {
    statusMessageEl.textContent = "";
    statusMessageEl.className = "status-message";
    return;
  }
  statusMessageEl.textContent = text;
  statusMessageEl.className = `status-message visible ${type}`;
}

function updateConnectionBadge(status) {
  if (status === "connected") {
    connectionBadgeEl.textContent = "연결됨";
    connectionBadgeEl.className = "badge badge-success";
  } else if (status === "failed") {
    connectionBadgeEl.textContent = "연결 실패";
    connectionBadgeEl.className = "badge badge-error";
  } else {
    connectionBadgeEl.textContent = "미연결";
    connectionBadgeEl.className = "badge badge-neutral";
  }
}

function updateConsentBadge(hasConsented) {
  if (hasConsented) {
    consentBadgeEl.textContent = "동의함";
    consentBadgeEl.className = "badge badge-success";
    revokeConsentBtn.disabled = false;
  } else {
    consentBadgeEl.textContent = "미동의";
    consentBadgeEl.className = "badge badge-neutral";
    revokeConsentBtn.disabled = true;
  }
}

async function loadInitialState() {
  docsLink.href = CONFIG.AI_STUDIO_DOCS_URL;
  termsLink.href = CONFIG.AI_STUDIO_TERMS_URL;

  try {
    const data = await chrome.storage.local.get([
      CONFIG.STORAGE_KEYS.API_KEY,
      CONFIG.STORAGE_KEYS.LAST_TEST_STATUS,
      CONFIG.STORAGE_KEYS.HAS_CONSENTED_AI
    ]);

    if (data[CONFIG.STORAGE_KEYS.API_KEY]) {
      apiKeyInput.value = data[CONFIG.STORAGE_KEYS.API_KEY];
    }
    updateConnectionBadge(data[CONFIG.STORAGE_KEYS.LAST_TEST_STATUS]);
    updateConsentBadge(Boolean(data[CONFIG.STORAGE_KEYS.HAS_CONSENTED_AI]));
  } catch (_) {
    setStatusMessage("설정을 불러오지 못했습니다.", "error");
  }
}

toggleVisibilityBtn.addEventListener("click", () => {
  const isPassword = apiKeyInput.type === "password";
  apiKeyInput.type = isPassword ? "text" : "password";
  toggleVisibilityBtn.textContent = isPassword ? "숨기기" : "보기";
});

openAiStudioBtn.addEventListener("click", () => {
  chrome.tabs.create({ url: CONFIG.AI_STUDIO_KEY_URL });
});

openShortcutsBtn.addEventListener("click", () => {
  chrome.tabs.create({ url: CONFIG.SHORTCUTS_URL });
});

saveKeyBtn.addEventListener("click", async () => {
  const key = apiKeyInput.value.trim();
  if (!key) {
    setStatusMessage(CONFIG.ERROR_MESSAGES.INVALID_KEY_FORMAT, "error");
    return;
  }

  try {
    await chrome.storage.local.set({
      [CONFIG.STORAGE_KEYS.API_KEY]: key,
      [CONFIG.STORAGE_KEYS.LAST_TEST_STATUS]: "untested"
    });
    updateConnectionBadge("untested");
    setStatusMessage("API 키가 이 기기에 저장되었습니다. 연결 테스트를 진행해 주세요.", "info");
  } catch (_) {
    setStatusMessage("API 키 저장 중 오류가 발생했습니다.", "error");
  }
});

deleteKeyBtn.addEventListener("click", async () => {
  try {
    await chrome.storage.local.remove([
      CONFIG.STORAGE_KEYS.API_KEY,
      CONFIG.STORAGE_KEYS.LAST_TEST_STATUS
    ]);
    apiKeyInput.value = "";
    updateConnectionBadge("untested");
    setStatusMessage("저장된 API 키가 삭제되었습니다.", "info");
  } catch (_) {
    setStatusMessage("API 키 삭제 중 오류가 발생했습니다.", "error");
  }
});

testConnectionBtn.addEventListener("click", async () => {
  const key = apiKeyInput.value.trim();
  if (!key) {
    updateConnectionBadge("failed");
    setStatusMessage(CONFIG.ERROR_MESSAGES.INVALID_KEY_FORMAT, "error");
    return;
  }

  const originalLabel = testConnectionBtn.textContent;
  testConnectionBtn.disabled = true;
  saveKeyBtn.disabled = true;
  deleteKeyBtn.disabled = true;
  testConnectionBtn.textContent = "테스트 중...";
  setStatusMessage("Gemini API 연결을 확인하고 있습니다...", "info");

  try {
    const response = await chrome.runtime.sendMessage({
      action: CONFIG.ACTIONS.TEST_API_KEY,
      apiKey: key
    });

    if (response?.ok) {
      updateConnectionBadge("connected");
      setStatusMessage(response.message, "success");
    } else {
      updateConnectionBadge("failed");
      setStatusMessage(response?.message || CONFIG.ERROR_MESSAGES.UNKNOWN_ERROR, "error");
    }
  } catch (_) {
    updateConnectionBadge("failed");
    setStatusMessage(CONFIG.ERROR_MESSAGES.NETWORK_ERROR, "error");
  } finally {
    testConnectionBtn.disabled = false;
    saveKeyBtn.disabled = false;
    deleteKeyBtn.disabled = false;
    testConnectionBtn.textContent = originalLabel;
  }
});

revokeConsentBtn.addEventListener("click", async () => {
  try {
    await chrome.storage.local.set({
      [CONFIG.STORAGE_KEYS.HAS_CONSENTED_AI]: false
    });
    updateConsentBadge(false);
    setStatusMessage("외부 AI 전송 동의가 철회되었습니다. 다음 요약 시 다시 동의를 요청합니다.", "info");
  } catch (_) {
    setStatusMessage("동의 상태 변경 중 오류가 발생했습니다.", "error");
  }
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && changes[CONFIG.STORAGE_KEYS.HAS_CONSENTED_AI]) {
    updateConsentBadge(Boolean(changes[CONFIG.STORAGE_KEYS.HAS_CONSENTED_AI].newValue));
  }
});

document.addEventListener("DOMContentLoaded", loadInitialState);
