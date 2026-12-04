export const CONFIG = {
  GEMINI_MODEL: "gemini-flash-lite-latest",
  GEMINI_FALLBACK_MODELS: [
    "gemini-flash-lite-latest",
    "gemini-flash-latest"
  ],
  GEMINI_API_BASE: "https://generativelanguage.googleapis.com/v1beta/models",
  AI_STUDIO_KEY_URL: "https://aistudio.google.com/apikey",
  AI_STUDIO_DOCS_URL: "https://ai.google.dev/gemini-api/docs",
  AI_STUDIO_TERMS_URL: "https://ai.google.dev/gemini-api/terms",
  SHORTCUTS_URL: "chrome://extensions/shortcuts",

  MAX_SUMMARY_INPUT_CHARS: 15000,
  MAX_CLIP_CHARS: 2000,
  MAX_SINGLE_WORD_CHARS: 24,
  MIN_EXTRACTED_CHARS: 50,
  API_TIMEOUT_MS: 45000,

  SYNC_QUOTA_BYTES: 102400,
  SYNC_ITEM_QUOTA_BYTES: 8192,
  SYNC_MAX_ITEMS: 512,
  SYNC_WARN_PERCENT: 85,

  CLIP_KEY_PREFIX: "clip_",

  CONTEXT_MENU_IDS: {
    SAVE_CLIP: "quick-clipper-save",
    SUMMARIZE_SELECTION: "quick-clipper-summarize"
  },

  COMMANDS: {
    SAVE_CLIP: "save-clip",
    SUMMARIZE_CONTENT: "summarize-content"
  },

  STORAGE_KEYS: {
    API_KEY: "geminiApiKey",
    HAS_CONSENTED_AI: "hasConsentedAi",
    LAST_TEST_STATUS: "lastApiTestStatus",
    PENDING_SUMMARY: "pendingSummaryTrigger",
    LAST_NOTICE: "lastActionNotice"
  },

  ACTIONS: {
    TEST_API_KEY: "TEST_API_KEY",
    SUMMARIZE_TEXT: "SUMMARIZE_TEXT",
    SUMMARIZE_ACTIVE_TAB: "SUMMARIZE_ACTIVE_TAB",
    SAVE_CLIP: "SAVE_CLIP",
    DELETE_CLIP: "DELETE_CLIP",
    CS_EXTRACT_TEXT: "CS_EXTRACT_TEXT",
    CS_HIGHLIGHT_SELECTION: "CS_HIGHLIGHT_SELECTION",
    CS_SHOW_TOAST: "CS_SHOW_TOAST"
  },

  RESTRICTED_URL_PREFIXES: [
    "chrome://",
    "chrome-extension://",
    "edge://",
    "about:",
    "view-source:",
    "https://chrome.google.com/webstore",
    "https://chromewebstore.google.com"
  ],

  ERROR_MESSAGES: {
    INVALID_KEY_FORMAT: "API 키를 확인해 주세요.",
    AUTH_FAILED: "키가 올바르지 않거나 사용할 수 없습니다. 발급 페이지에서 키를 다시 확인해 주세요.",
    QUOTA_EXCEEDED: "무료 사용량을 초과했습니다. 잠시 후 다시 시도하거나 AI Studio에서 한도를 확인해 주세요.",
    ACCESS_RESTRICTED: "이 키의 프로젝트에 접근 제한이 있습니다. AI Studio의 안내를 확인해 주세요.",
    MODEL_NOT_FOUND: "설정된 Gemini 모델을 찾을 수 없습니다. config.js의 모델명을 확인해 주세요.",
    SERVICE_UNAVAILABLE: "Gemini 서버가 일시적으로 혼잡합니다. 잠시 후 다시 시도해 주세요.",
    NETWORK_ERROR: "네트워크 연결을 확인하고 다시 시도해 주세요.",
    TIMEOUT_ERROR: "응답 시간이 초과되었습니다. 잠시 후 다시 시도해 주세요.",
    CONSENT_REQUIRED: "AI 요약을 사용하려면 먼저 외부 전송 동의가 필요합니다.",
    API_KEY_MISSING: "Gemini API 키가 설정되지 않았습니다. 설정 화면에서 키를 입력해 주세요.",
    EMPTY_TEXT: "요약할 텍스트가 없습니다.",
    NO_SELECTION: "저장할 텍스트를 먼저 드래그하여 선택해 주세요.",
    RESTRICTED_PAGE: "브라우저 내부 페이지나 웹 스토어에서는 이 기능을 사용할 수 없습니다.",
    TAB_PERMISSION_NEEDED: "현재 탭에 접근 권한이 없습니다. 페이지에서 단축키(Alt+Shift+Y) 또는 우클릭 메뉴로 요약을 실행해 주세요.",
    EXTRACT_FAILED: "본문을 추출할 수 없습니다. 요약할 영역을 직접 드래그해 주세요.",
    SYNC_QUOTA_FULL: "동기화 저장 용량이 부족합니다. 오래된 클립을 삭제한 뒤 다시 시도해 주세요.",
    DUPLICATE_CLIP: "이미 같은 페이지에서 동일한 텍스트가 저장되어 있습니다.",
    UNKNOWN_ERROR: "요청 처리 중 알 수 없는 오류가 발생했습니다. 잠시 후 다시 시도해 주세요."
  },

  TEST_PROMPT: "OK라고만 답해줘",

  DICTIONARY_PROMPT_PREFIX: [
    "다음 외국어 단어의 한국어 사전 뜻을 간결하게 알려주세요.",
    "규칙:",
    "1. 주요 품사와 핵심 한국어 뜻을 1~2줄로 간결하게 작성하세요.",
    "2. 서두, 번호 매기기, 글머리 기호, 원문 단어 반복 없이 뜻만 출력하세요.",
    "3. 한자나 외국어 설명을 길게 늘이지 말고 한국어 뜻 중심으로 답하세요.",
    "",
    "단어:"
  ].join("\n"),

  SUMMARY_PROMPT_PREFIX: [
    "다음 텍스트를 입력 언어와 관계없이 반드시 한국어로 정확히 3줄로 요약해 주세요.",
    "규칙:",
    "1. 각 줄은 핵심 내용을 담은 완결된 한 문장으로 작성하고 줄바꿈(\n)으로 구분하세요.",
    "2. 원문에 없는 내용은 절대 추측하거나 추가하지 마세요.",
    "3. 서두(\"요약입니다:\"), 번호 매기기(1., 2.), 글머리 기호(-, *) 없이 순수 요약 3줄만 출력하세요.",
    "",
    "원문:"
  ].join("\n")
};
