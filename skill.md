# SKILLS.md - 크롬 확장프로그램 핵심 구현 스킬

이 문서는 AI 코딩 에이전트가 Quick Clipper의 핵심 기능을 구현할 때 따라야 할 기술적 패턴과 구현 전략(Playbook)을 제공합니다.

## Skill 1: Gemini REST API 연동 및 한국어 3줄 요약
- **엔드포인트**: `https://generativelanguage.googleapis.com/v1beta/models/${MODEL_NAME}:generateContent`
  - API 키는 URL 쿼리 파라미터(`?key=...`)보다 HTTP 헤더(`x-goog-api-key: ${apiKey}`)로 전달하는 것을 우선 고려합니다.
- **본문 길이 제어**:
  - 입력 텍스트가 `15,000자`를 초과하면 `text.slice(0, 15000)`으로 절단하고, 응답 객체에 `isTruncated: true` 플래그를 함께 반환하여 사이드 패널에 *"본문이 길어 앞부분 15,000자만 요약했습니다."*를 표시합니다.
- **프롬프트 템플릿**:
  ```text
  다음 텍스트를 입력 언어와 관계없이 반드시 한국어로 정확히 3줄로 요약해 주세요.
  규칙:
  1. 각 줄은 핵심 내용을 담은 완결된 한 문장으로 작성하고 줄바꿈(\n)으로 구분하세요.
  2. 원문에 없는 내용은 절대 추측하거나 추가하지 마세요.
  3. 서두("요약입니다:"), 번호 매기기(1., 2.), 글머리 기호(-, *) 없이 순수 요약 3줄만 출력하세요.
  ```
- **연결 테스트 프롬프트**: `"OK라고만 답해줘"` (최소 토큰 사용, 사용자 페이지 데이터 미포함).

## Skill 2: 다중 DOM 노드 분할 하이라이트 & 토스트 UI (`content.js`)
- **다중 노드 처리**:
  - `window.getSelection().getRangeAt(0)`가 여러 태그(`<p>`, `<span>`, `<b>` 등)에 걸쳐 있을 때 `range.surroundContents()`를 쓰면 에러가 발생합니다.
  - **해결 패턴**: `TreeWalker`(`NodeFilter.SHOW_TEXT`)를 사용해 선택 범위(`Range`)와 교차하는 모든 텍스트 노드를 수집한 뒤, 각 텍스트 노드의 시작/끝 오프셋에 맞춰 부분 래핑(`<mark class="quick-clipper-highlight">`)을 수행합니다.
- **편집 가능 영역 예외 처리**:
  - 선택 영역의 `commonAncestorContainer`가 `INPUT`, `TEXTAREA`이거나 `isContentEditable`인 경우 DOM 하이라이트를 건너뛰고 텍스트 저장과 토스트 알림만 실행합니다.
- **스타일 격리**:
  - 호스트 페이지 CSS와 충돌하지 않도록 고유 접두사(`quick-clipper-`)를 사용하고, 형광펜과 토스트에 높은 `z-index` 및 `!important` 방어 스타일을 적용합니다.

## Skill 3: 웹페이지 본문 자동 추출 (`content.js`)
- 사용자가 텍스트를 드래그하지 않고 요약을 실행했을 때 사용합니다.
- **추출 우선순위**:
  1. `document.querySelector('article')` 또는 `document.querySelector('main')` 탐색.
  2. 없으면 `document.body`를 복제(`cloneNode(true)`)하여 작업.
- **노이즈 제거**: 복제된 노드에서 `script`, `style`, `noscript`, `nav`, `footer`, `header`, `aside`, `iframe`, `svg` 태그를 모두 제거한 뒤 `innerText` 또는 `textContent`를 정제(연속 공백/줄바꿈 축소)합니다.
- **유효성 검사**: 추출된 텍스트가 공백 제외 50자 미만이면 본문 추출 실패로 간주하고 *"본문을 추출할 수 없습니다. 요약할 영역을 직접 드래그해 주세요."* 안내를 반환합니다.

## Skill 4: `chrome.storage.sync` 개별 키 저장 및 용량 관리
- **키 네이밍**: `clip_${crypto.randomUUID()}`
- **목록 조회**: `chrome.storage.sync.get(null)`로 전체 객체를 가져온 뒤, `key.startsWith('clip_')`인 항목만 필터링하여 `savedAt` 기준 내림차순(최신순) 정렬합니다.
- **용량 계산**:
  ```javascript
  const bytesInUse = await chrome.storage.sync.getBytesInUse(null);
  const MAX_BYTES = chrome.storage.sync.QUOTA_BYTES || 102400; // 약 100KB
  const usagePercent = Math.round((bytesInUse / MAX_BYTES) * 100);
  ```
- **중복 방지 (P2)**: 저장 전 기존 클립 중 `sourceUrl`과 `text`가 완전히 일치하는 항목이 있는지 확인합니다.

## Skill 5: MV3 동적 스크립트 주입 및 메시지 패싱
- **동적 주입**: `background.js`에서 우클릭 또는 단축키 이벤트가 발생하면 `chrome.scripting.executeScript`로 현재 활성 탭에 `content.js`를 주입하거나 메시지를 보냅니다.
- **사이드 패널 연동**:
  - 아이콘 클릭 시 사이드 패널이 바로 열리도록 `chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })`를 `background.js` 설치 시점에 등록합니다.
  - 클립이 추가/삭제될 때 `chrome.storage.onChanged` 리스너를 `sidepanel.js`에 두어 별도 새로고침 없이 목록과 용량 게이지가 실시간 갱신되도록 구현합니다.