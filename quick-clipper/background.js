import { CONFIG } from "./config.js";

/**
 * 확장프로그램 설치/업데이트 시 사이드 패널 동작 및 우클릭 메뉴 등록
 */
chrome.runtime.onInstalled.addListener(async () => {
  try {
    await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  } catch (error) {
    console.error("사이드 패널 동작 설정 실패:", error?.message || "unknown");
  }

  try {
    await chrome.contextMenus.removeAll();
    chrome.contextMenus.create({
      id: CONFIG.CONTEXT_MENU_IDS.SAVE_CLIP,
      title: "Quick Clipper에 저장",
      contexts: ["selection"]
    });
    chrome.contextMenus.create({
      id: CONFIG.CONTEXT_MENU_IDS.SUMMARIZE_SELECTION,
      title: "Quick Clipper로 3줄 요약",
      contexts: ["selection"]
    });
  } catch (error) {
    console.error("우클릭 메뉴 등록 실패:", error?.message || "unknown");
  }
});

/**
 * 스크립트 주입 불가 URL 검사
 */
function isRestrictedUrl(url) {
  if (!url || typeof url !== "string") return false;
  return CONFIG.RESTRICTED_URL_PREFIXES.some((prefix) => url.startsWith(prefix));
}

/**
 * content.js 및 highlight.css 동적 주입
 */
async function ensureContentScript(tabId) {
  await chrome.scripting.insertCSS({
    target: { tabId },
    files: ["highlight.css"]
  });
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ["content.js"]
  });
}

/**
 * 짧은 아이콘 배지 피드백 표시
 */
async function flashBadge(tabId, text, color) {
  if (typeof tabId !== "number") return;
  try {
    await chrome.action.setBadgeBackgroundColor({ tabId, color });
    await chrome.action.setBadgeText({ tabId, text });
    setTimeout(() => {
      chrome.action.setBadgeText({ tabId, text: "" }).catch(() => {});
    }, 2200);
  } catch (_) {
    // 탭이 이미 닫힌 경우 무시
  }
}

/**
 * 사이드 패널에 표시할 최근 알림 저장
 */
async function setLastNotice(type, message) {
  try {
    await chrome.storage.local.set({
      [CONFIG.STORAGE_KEYS.LAST_NOTICE]: {
        type,
        message,
        at: Date.now()
      }
    });
  } catch (_) {
    // 무시
  }
}

/**
 * 웹페이지 내 토스트 알림 전송
 */
async function notifyTabToast(tabId, tabUrl, message, type = "info") {
  if (typeof tabId !== "number" || !tabUrl || isRestrictedUrl(tabUrl)) return;
  try {
    await ensureContentScript(tabId);
    await chrome.tabs.sendMessage(tabId, {
      action: CONFIG.ACTIONS.CS_SHOW_TOAST,
      message,
      type
    });
  } catch (_) {
    // 무시
  }
}

/**
 * 입력된 API 키의 기본 형식을 검사합니다.
 */
function isValidApiKeyFormat(apiKey) {
  if (typeof apiKey !== "string") return false;
  const trimmed = apiKey.trim();
  if (trimmed.length < 20) return false;
  if (/\s/.test(trimmed)) return false;
  return true;
}

/**
 * HTTP 상태 코드 및 Gemini 오류 응답을 사용자 안내 메시지로 매핑합니다.
 */
function mapGeminiHttpError(status, errorBody) {
  const errReason = errorBody?.error?.details?.[0]?.reason || "";
  const errStatus = errorBody?.error?.status || "";
  const errMessage = (errorBody?.error?.message || "").toLowerCase();

  if (
    status === 401 ||
    errReason === "API_KEY_INVALID" ||
    errMessage.includes("api key not valid") ||
    errMessage.includes("invalid api key")
  ) {
    return {
      errorCode: "AUTH_FAILED",
      message: CONFIG.ERROR_MESSAGES.AUTH_FAILED
    };
  }

  if (status === 429 || errStatus === "RESOURCE_EXHAUSTED") {
    return {
      errorCode: "QUOTA_EXCEEDED",
      message: CONFIG.ERROR_MESSAGES.QUOTA_EXCEEDED
    };
  }

  if (status === 403 || errStatus === "PERMISSION_DENIED") {
    return {
      errorCode: "ACCESS_RESTRICTED",
      message: CONFIG.ERROR_MESSAGES.ACCESS_RESTRICTED
    };
  }

  if (status === 404) {
    return {
      errorCode: "MODEL_NOT_FOUND",
      message: CONFIG.ERROR_MESSAGES.MODEL_NOT_FOUND
    };
  }

  if (status === 503) {
    return {
      errorCode: "SERVICE_UNAVAILABLE",
      message: CONFIG.ERROR_MESSAGES.SERVICE_UNAVAILABLE
    };
  }

  if (status === 400) {
    return {
      errorCode: "INVALID_KEY_FORMAT",
      message: CONFIG.ERROR_MESSAGES.INVALID_KEY_FORMAT
    };
  }

  return {
    errorCode: "UNKNOWN_ERROR",
    message: CONFIG.ERROR_MESSAGES.UNKNOWN_ERROR
  };
}

/**
 * Gemini REST API 호출 공통 함수 (경량 모델 우선 + 503/404 시 대체 모델 자동 전환 + 타임아웃)
 */
async function callGeminiApi(apiKey, promptText, maxOutputTokens = 512) {
  const models = CONFIG.GEMINI_FALLBACK_MODELS?.length
    ? CONFIG.GEMINI_FALLBACK_MODELS
    : [CONFIG.GEMINI_MODEL];

  let lastError = {
    ok: false,
    errorCode: "UNKNOWN_ERROR",
    message: CONFIG.ERROR_MESSAGES.UNKNOWN_ERROR
  };

  for (const model of models) {
    const endpoint = `${CONFIG.GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`;
    const controller = new AbortController();
    const timerId = setTimeout(() => controller.abort(), CONFIG.API_TIMEOUT_MS);

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey.trim()
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [{ text: promptText }]
            }
          ],
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens
          }
        })
      });

      clearTimeout(timerId);

      let data = null;
      try {
        data = await response.json();
      } catch (_) {
        data = null;
      }

      if (!response.ok) {
        lastError = { ok: false, ...mapGeminiHttpError(response.status, data) };
        if (response.status === 503 || response.status === 404) {
          continue;
        }
        return lastError;
      }

      const candidateText = data?.candidates?.[0]?.content?.parts
        ?.map((part) => part.text || "")
        .join("")
        .trim();

      if (candidateText) {
        return { ok: true, text: candidateText, model };
      }

      lastError = {
        ok: false,
        errorCode: "EMPTY_RESPONSE",
        message: CONFIG.ERROR_MESSAGES.UNKNOWN_ERROR
      };
    } catch (error) {
      clearTimeout(timerId);
      lastError = {
        ok: false,
        errorCode: error?.name === "AbortError" ? "TIMEOUT_ERROR" : "NETWORK_ERROR",
        message:
          error?.name === "AbortError"
            ? CONFIG.ERROR_MESSAGES.TIMEOUT_ERROR
            : CONFIG.ERROR_MESSAGES.NETWORK_ERROR
      };
    }
  }

  return lastError;
}

/**
 * 한국어가 아닌 단일 단어인지 판별합니다.
 * - 공백/줄바꿈이 없어야 함
 * - 한글(가-힣, ㄱ-ㅎ, ㅏ-ㅣ)을 포함하지 않아야 함
 * - 문자/숫자/단어 구성 문자가 1자 이상 포함되어야 함
 * - 문장 부호(. ! ? , ; : 등)가 포함된 문장은 제외
 */
function isForeignSingleWord(text) {
  if (typeof text !== "string") return false;
  const cleaned = text.trim();
  if (!cleaned || cleaned.length > CONFIG.MAX_SINGLE_WORD_CHARS) return false;
  if (/\s/.test(cleaned)) return false;
  if (/[가-힣ㄱ-ㅎㅏ-ㅣ]/.test(cleaned)) return false;
  if (/[.!?。！？,，;；:：]/.test(cleaned)) return false;
  return /[\p{L}\p{N}]/u.test(cleaned);
}

/**
 * 외국어 단일 단어의 한국어 사전 뜻을 조회합니다.
 * API 키가 없거나 미동의 상태여도 일반 클립 저장 자체는 막지 않습니다.
 */
async function lookupForeignWordMeaning(word) {
  try {
    const localData = await chrome.storage.local.get([
      CONFIG.STORAGE_KEYS.API_KEY,
      CONFIG.STORAGE_KEYS.HAS_CONSENTED_AI
    ]);

    if (!localData[CONFIG.STORAGE_KEYS.HAS_CONSENTED_AI]) {
      return { ok: false, reason: "CONSENT_NOT_GIVEN" };
    }

    const apiKey = localData[CONFIG.STORAGE_KEYS.API_KEY];
    if (!isValidApiKeyFormat(apiKey)) {
      return { ok: false, reason: "API_KEY_MISSING" };
    }

    const prompt = `${CONFIG.DICTIONARY_PROMPT_PREFIX}\n${word}`;
    const res = await callGeminiApi(apiKey, prompt, 256);
    if (!res.ok || !res.text) {
      return { ok: false, reason: res.errorCode || "LOOKUP_FAILED" };
    }

    const meaning = res.text
      .replace(/\s*\n+\s*/g, " / ")
      .replace(/^["']|["']$/g, "")
      .trim()
      .slice(0, 180);

    if (!meaning) {
      return { ok: false, reason: "EMPTY_MEANING" };
    }

    return { ok: true, meaning };
  } catch (_) {
    return { ok: false, reason: "EXCEPTION" };
  }
}

/**
 * UTF-8 바이트 크기 계산
 */
function getByteLength(str) {
  return new TextEncoder().encode(str).length;
}

/**
 * chrome.storage.sync에 클립 1건 저장 (개별 키 방식: clip_<uuid>)
 * 외국어 단일 단어 저장 시 "단어 — 한국어 뜻" 형태로 병기합니다.
 */
async function saveClipToSync({ type = "selection", text, sourceUrl, pageTitle }) {
  const cleanedText = typeof text === "string" ? text.trim() : "";
  if (!cleanedText) {
    return {
      ok: false,
      errorCode: "NO_SELECTION",
      message: CONFIG.ERROR_MESSAGES.NO_SELECTION
    };
  }

  let finalText = cleanedText;
  let wasTruncated = false;
  let dictionaryAttached = false;

  if (type !== "summary" && isForeignSingleWord(cleanedText)) {
    const dictRes = await lookupForeignWordMeaning(cleanedText);
    if (dictRes.ok && dictRes.meaning) {
      finalText = `${cleanedText} — ${dictRes.meaning}`;
      dictionaryAttached = true;
    }
  }

  if (finalText.length > CONFIG.MAX_CLIP_CHARS) {
    finalText = finalText.slice(0, CONFIG.MAX_CLIP_CHARS);
    wasTruncated = true;
  }

  try {
    const allItems = await chrome.storage.sync.get(null);
    const existingClips = Object.entries(allItems)
      .filter(([key]) => key.startsWith(CONFIG.CLIP_KEY_PREFIX))
      .map(([, val]) => val);

    const isDuplicate = existingClips.some(
      (item) => item?.sourceUrl === (sourceUrl || "") && item?.text === finalText
    );
    if (isDuplicate) {
      return {
        ok: false,
        errorCode: "DUPLICATE_CLIP",
        message: CONFIG.ERROR_MESSAGES.DUPLICATE_CLIP
      };
    }

    const totalKeyCount = Object.keys(allItems).length;
    if (totalKeyCount >= CONFIG.SYNC_MAX_ITEMS) {
      return {
        ok: false,
        errorCode: "SYNC_QUOTA_FULL",
        message: CONFIG.ERROR_MESSAGES.SYNC_QUOTA_FULL
      };
    }

    const id = crypto.randomUUID();
    const key = `${CONFIG.CLIP_KEY_PREFIX}${id}`;
    const clip = {
      id,
      type: type === "summary" ? "summary" : "selection",
      text: finalText,
      sourceUrl: sourceUrl || "",
      pageTitle: (pageTitle || "제목 없음").slice(0, 200),
      savedAt: new Date().toISOString()
    };

    let itemBytes = getByteLength(key) + getByteLength(JSON.stringify(clip));
    while (itemBytes > CONFIG.SYNC_ITEM_QUOTA_BYTES - 128 && clip.text.length > 200) {
      clip.text = clip.text.slice(0, Math.floor(clip.text.length * 0.85));
      wasTruncated = true;
      itemBytes = getByteLength(key) + getByteLength(JSON.stringify(clip));
    }

    const bytesInUse = await chrome.storage.sync.getBytesInUse(null);
    const maxBytes = chrome.storage.sync.QUOTA_BYTES || CONFIG.SYNC_QUOTA_BYTES;
    if (bytesInUse + itemBytes > maxBytes) {
      return {
        ok: false,
        errorCode: "SYNC_QUOTA_FULL",
        message: CONFIG.ERROR_MESSAGES.SYNC_QUOTA_FULL
      };
    }

    await chrome.storage.sync.set({ [key]: clip });

    let message = "클립이 저장되었습니다.";
    if (dictionaryAttached) {
      message = wasTruncated
        ? `단어와 뜻이 저장되었습니다. (길이 제한으로 일부 축약됨)`
        : `단어와 뜻이 저장되었습니다: ${finalText}`;
    } else if (wasTruncated) {
      message = `클립이 저장되었습니다. (길이 제한으로 앞부분 ${clip.text.length}자만 저장됨)`;
    }

    return {
      ok: true,
      clip,
      wasTruncated,
      dictionaryAttached,
      message
    };
  } catch (error) {
    const errMsg = (error?.message || "").toLowerCase();
    if (errMsg.includes("quota")) {
      return {
        ok: false,
        errorCode: "SYNC_QUOTA_FULL",
        message: CONFIG.ERROR_MESSAGES.SYNC_QUOTA_FULL
      };
    }
    return {
      ok: false,
      errorCode: "UNKNOWN_ERROR",
      message: CONFIG.ERROR_MESSAGES.UNKNOWN_ERROR
    };
  }
}

/**
 * content.js를 통해 선택 텍스트 또는 페이지 본문 추출
 */
async function extractTextViaContentScript(tabId, selectionOnly = false) {
  await ensureContentScript(tabId);
  return chrome.tabs.sendMessage(tabId, {
    action: CONFIG.ACTIONS.CS_EXTRACT_TEXT,
    selectionOnly
  });
}

/**
 * 저장 성공 후 웹페이지 형광펜 하이라이트 + 토스트 표시
 */
async function highlightAndNotifyTab(tabId, tabUrl, toastMessage, toastType = "success") {
  if (typeof tabId !== "number" || !tabUrl || isRestrictedUrl(tabUrl)) return;
  try {
    await ensureContentScript(tabId);
    await chrome.tabs.sendMessage(tabId, {
      action: CONFIG.ACTIONS.CS_HIGHLIGHT_SELECTION,
      toastMessage,
      toastType
    });
  } catch (_) {
    // 무시
  }
}

/**
 * 설정 화면 연결 테스트 처리
 */
async function handleTestApiKey(apiKey) {
  if (!isValidApiKeyFormat(apiKey)) {
    await chrome.storage.local.set({
      [CONFIG.STORAGE_KEYS.LAST_TEST_STATUS]: "failed"
    });
    return {
      ok: false,
      errorCode: "INVALID_KEY_FORMAT",
      message: CONFIG.ERROR_MESSAGES.INVALID_KEY_FORMAT
    };
  }

  const result = await callGeminiApi(apiKey, CONFIG.TEST_PROMPT, 256);

  if (result.ok) {
    await chrome.storage.local.set({
      [CONFIG.STORAGE_KEYS.API_KEY]: apiKey.trim(),
      [CONFIG.STORAGE_KEYS.LAST_TEST_STATUS]: "connected"
    });
    return {
      ok: true,
      message: "연결되었습니다. 이제 요약을 사용할 수 있어요."
    };
  }

  await chrome.storage.local.set({
    [CONFIG.STORAGE_KEYS.LAST_TEST_STATUS]: "failed"
  });
  return result;
}

/**
 * 한국어 3줄 요약 처리
 */
async function handleSummarizeText(rawText) {
  const localData = await chrome.storage.local.get([
    CONFIG.STORAGE_KEYS.API_KEY,
    CONFIG.STORAGE_KEYS.HAS_CONSENTED_AI
  ]);

  if (!localData[CONFIG.STORAGE_KEYS.HAS_CONSENTED_AI]) {
    return {
      ok: false,
      errorCode: "CONSENT_REQUIRED",
      message: CONFIG.ERROR_MESSAGES.CONSENT_REQUIRED
    };
  }

  const apiKey = localData[CONFIG.STORAGE_KEYS.API_KEY];
  if (!isValidApiKeyFormat(apiKey)) {
    return {
      ok: false,
      errorCode: "API_KEY_MISSING",
      message: CONFIG.ERROR_MESSAGES.API_KEY_MISSING
    };
  }

  const cleaned = typeof rawText === "string" ? rawText.trim() : "";
  if (!cleaned) {
    return {
      ok: false,
      errorCode: "EMPTY_TEXT",
      message: CONFIG.ERROR_MESSAGES.EMPTY_TEXT
    };
  }

  let targetText = cleaned;
  let isTruncated = false;
  if (targetText.length > CONFIG.MAX_SUMMARY_INPUT_CHARS) {
    targetText = targetText.slice(0, CONFIG.MAX_SUMMARY_INPUT_CHARS);
    isTruncated = true;
  }

  const prompt = `${CONFIG.SUMMARY_PROMPT_PREFIX}\n${targetText}`;
  const result = await callGeminiApi(apiKey, prompt, 512);

  if (!result.ok) {
    return result;
  }

  return {
    ok: true,
    summary: result.text,
    isTruncated
  };
}

/**
 * 현재 활성 탭 기준 요약 실행
 */
async function handleSummarizeActiveTab(payload = {}) {
  const localData = await chrome.storage.local.get([
    CONFIG.STORAGE_KEYS.API_KEY,
    CONFIG.STORAGE_KEYS.HAS_CONSENTED_AI
  ]);

  if (!localData[CONFIG.STORAGE_KEYS.HAS_CONSENTED_AI]) {
    return {
      ok: false,
      errorCode: "CONSENT_REQUIRED",
      message: CONFIG.ERROR_MESSAGES.CONSENT_REQUIRED
    };
  }

  const apiKey = localData[CONFIG.STORAGE_KEYS.API_KEY];
  if (!isValidApiKeyFormat(apiKey)) {
    return {
      ok: false,
      errorCode: "API_KEY_MISSING",
      message: CONFIG.ERROR_MESSAGES.API_KEY_MISSING
    };
  }

  let targetText = (payload.selectionText || "").trim();
  let targetType = targetText ? "selection" : "page";
  let sourceUrl = payload.sourceUrl || "";
  let pageTitle = payload.pageTitle || "";

  if (!targetText) {
    let tab = null;
    if (typeof payload.tabId === "number") {
      try {
        tab = await chrome.tabs.get(payload.tabId);
      } catch (_) {
        tab = null;
      }
    }
    if (!tab) {
      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
      tab = activeTab || null;
    }

    if (!tab) {
      return {
        ok: false,
        errorCode: "TAB_PERMISSION_NEEDED",
        message: CONFIG.ERROR_MESSAGES.TAB_PERMISSION_NEEDED
      };
    }

    if (!tab.url) {
      return {
        ok: false,
        errorCode: "TAB_PERMISSION_NEEDED",
        message: CONFIG.ERROR_MESSAGES.TAB_PERMISSION_NEEDED
      };
    }

    if (isRestrictedUrl(tab.url)) {
      return {
        ok: false,
        errorCode: "RESTRICTED_PAGE",
        message: CONFIG.ERROR_MESSAGES.RESTRICTED_PAGE
      };
    }

    try {
      const extracted = await extractTextViaContentScript(tab.id, false);
      targetText = extracted?.text || "";
      targetType = extracted?.targetType || "page";
      sourceUrl = extracted?.sourceUrl || tab.url || "";
      pageTitle = extracted?.pageTitle || tab.title || "";
    } catch (_) {
      return {
        ok: false,
        errorCode: "EXTRACT_FAILED",
        message: CONFIG.ERROR_MESSAGES.EXTRACT_FAILED
      };
    }
  }

  const compactLength = targetText.replace(/\s/g, "").length;
  if (targetType === "page" && compactLength < CONFIG.MIN_EXTRACTED_CHARS) {
    return {
      ok: false,
      errorCode: "EXTRACT_FAILED",
      message: CONFIG.ERROR_MESSAGES.EXTRACT_FAILED
    };
  }

  if (!targetText) {
    return {
      ok: false,
      errorCode: "EMPTY_TEXT",
      message: CONFIG.ERROR_MESSAGES.EMPTY_TEXT
    };
  }

  const summaryResult = await handleSummarizeText(targetText);
  if (!summaryResult.ok) {
    return summaryResult;
  }

  return {
    ok: true,
    summary: summaryResult.summary,
    isTruncated: summaryResult.isTruncated,
    targetType,
    sourceUrl,
    pageTitle
  };
}

/**
 * 우클릭 메뉴 클릭 처리
 */
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab) return;

  if (info.menuItemId === CONFIG.CONTEXT_MENU_IDS.SAVE_CLIP) {
    (async () => {
      const res = await saveClipToSync({
        type: "selection",
        text: info.selectionText || "",
        sourceUrl: info.pageUrl || tab.url || "",
        pageTitle: tab.title || ""
      });

      if (res.ok) {
        await flashBadge(tab.id, "OK", "#16a34a");
        await setLastNotice("success", res.message);
        await highlightAndNotifyTab(tab.id, tab.url, res.message, "success");
      } else {
        await flashBadge(tab.id, "!", "#dc2626");
        await setLastNotice("error", res.message);
        await notifyTabToast(tab.id, tab.url, res.message, "error");
      }
    })();
    return;
  }

  if (info.menuItemId === CONFIG.CONTEXT_MENU_IDS.SUMMARIZE_SELECTION) {
    chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});

    chrome.storage.local.set({
      [CONFIG.STORAGE_KEYS.PENDING_SUMMARY]: {
        tabId: tab.id,
        selectionText: (info.selectionText || "").trim(),
        sourceUrl: info.pageUrl || tab.url || "",
        pageTitle: tab.title || "",
        requestedAt: Date.now()
      }
    });
  }
});

/**
 * 단축키 처리
 */
chrome.commands.onCommand.addListener((command, tab) => {
  if (!tab) return;

  if (command === CONFIG.COMMANDS.SAVE_CLIP) {
    (async () => {
      let targetTab = tab;
      if (!targetTab) {
        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        targetTab = activeTab || null;
      }
      if (!targetTab) return;

      if (!targetTab.url || isRestrictedUrl(targetTab.url)) {
        await flashBadge(targetTab.id, "!", "#dc2626");
        await setLastNotice("error", CONFIG.ERROR_MESSAGES.RESTRICTED_PAGE);
        return;
      }

      try {
        const extracted = await extractTextViaContentScript(targetTab.id, true);
        const res = await saveClipToSync({
          type: "selection",
          text: extracted?.text || "",
          sourceUrl: extracted?.sourceUrl || targetTab.url || "",
          pageTitle: extracted?.pageTitle || targetTab.title || ""
        });

        if (res.ok) {
          await flashBadge(targetTab.id, "OK", "#16a34a");
          await setLastNotice("success", res.message);
          await highlightAndNotifyTab(targetTab.id, targetTab.url, res.message, "success");
        } else {
          await flashBadge(targetTab.id, "!", "#dc2626");
          await setLastNotice("error", res.message);
          await notifyTabToast(targetTab.id, targetTab.url, res.message, "error");
        }
      } catch (_) {
        await flashBadge(targetTab.id, "!", "#dc2626");
        await setLastNotice("error", CONFIG.ERROR_MESSAGES.RESTRICTED_PAGE);
      }
    })();
    return;
  }

  if (command === CONFIG.COMMANDS.SUMMARIZE_CONTENT) {
    chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});

    chrome.storage.local.set({
      [CONFIG.STORAGE_KEYS.PENDING_SUMMARY]: {
        tabId: tab.id,
        selectionText: "",
        sourceUrl: tab.url || "",
        pageTitle: tab.title || "",
        requestedAt: Date.now()
      }
    });
  }
});

/**
 * 옵션/사이드 패널 메시지 핸들러
 */
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || !message.action) return false;

  if (message.action === CONFIG.ACTIONS.TEST_API_KEY) {
    handleTestApiKey(message.apiKey)
      .then(sendResponse)
      .catch(() => {
        sendResponse({
          ok: false,
          errorCode: "UNKNOWN_ERROR",
          message: CONFIG.ERROR_MESSAGES.UNKNOWN_ERROR
        });
      });
    return true;
  }

  if (message.action === CONFIG.ACTIONS.SUMMARIZE_TEXT) {
    handleSummarizeText(message.text)
      .then(sendResponse)
      .catch(() => {
        sendResponse({
          ok: false,
          errorCode: "UNKNOWN_ERROR",
          message: CONFIG.ERROR_MESSAGES.UNKNOWN_ERROR
        });
      });
    return true;
  }

  if (message.action === CONFIG.ACTIONS.SUMMARIZE_ACTIVE_TAB) {
    handleSummarizeActiveTab(message.payload)
      .then(sendResponse)
      .catch(() => {
        sendResponse({
          ok: false,
          errorCode: "UNKNOWN_ERROR",
          message: CONFIG.ERROR_MESSAGES.UNKNOWN_ERROR
        });
      });
    return true;
  }

  if (message.action === CONFIG.ACTIONS.SAVE_CLIP) {
    saveClipToSync(message.payload || {})
      .then(sendResponse)
      .catch(() => {
        sendResponse({
          ok: false,
          errorCode: "UNKNOWN_ERROR",
          message: CONFIG.ERROR_MESSAGES.UNKNOWN_ERROR
        });
      });
    return true;
  }

  if (message.action === CONFIG.ACTIONS.DELETE_CLIP) {
    const clipId = message.clipId;
    if (!clipId) {
      sendResponse({ ok: false, message: "삭제할 클립 ID가 없습니다." });
      return false;
    }
    chrome.storage.sync
      .remove(`${CONFIG.CLIP_KEY_PREFIX}${clipId}`)
      .then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: false, message: "클립 삭제 중 오류가 발생했습니다." }));
    return true;
  }

  return false;
});
