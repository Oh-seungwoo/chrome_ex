(() => {
  if (window.__quickClipperLoaded) {
    return;
  }
  window.__quickClipperLoaded = true;

  const TOAST_CONTAINER_ID = "quick-clipper-toast-container";

  /**
   * 편집 가능한 영역(input, textarea, contenteditable) 여부 검사
   */
  function isEditableNode(node) {
    if (!node) return false;
    const el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    if (!el) return false;
    const tag = el.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return true;
    if (el.isContentEditable) return true;
    return Boolean(el.closest("input, textarea, [contenteditable='true'], [contenteditable='']"));
  }

  /**
   * 웹페이지 내 토스트 알림 표시 (F-5)
   */
  function showToast(message, type = "info") {
    if (!message || !document.body) return;

    let container = document.getElementById(TOAST_CONTAINER_ID);
    if (!container) {
      container = document.createElement("div");
      container.id = TOAST_CONTAINER_ID;
      container.setAttribute("role", "status");
      container.setAttribute("aria-live", "polite");
      document.body.appendChild(container);
    }

    const toast = document.createElement("div");
    const variant =
      type === "success"
        ? "quick-clipper-toast-success"
        : type === "error"
          ? "quick-clipper-toast-error"
          : "quick-clipper-toast-info";
    toast.className = `quick-clipper-toast ${variant}`;
    toast.textContent = message;
    container.appendChild(toast);

    requestAnimationFrame(() => {
      toast.classList.add("quick-clipper-toast-visible");
    });

    setTimeout(() => {
      toast.classList.remove("quick-clipper-toast-visible");
      setTimeout(() => {
        toast.remove();
        if (container && container.childElementCount === 0) {
          container.remove();
        }
      }, 220);
    }, 2800);
  }

  /**
   * 다중 DOM 노드 분할 하이라이트 (F-4, Skill 2)
   * TreeWalker로 선택 범위와 교차하는 텍스트 노드만 안전하게 분할 래핑합니다.
   */
  function highlightCurrentSelection() {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
      return { highlighted: false, reason: "no_selection" };
    }

    const range = selection.getRangeAt(0);
    if (isEditableNode(range.commonAncestorContainer)) {
      return { highlighted: false, reason: "editable_area" };
    }

    const ancestor =
      range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
        ? range.commonAncestorContainer
        : range.commonAncestorContainer.parentElement;

    if (!ancestor) {
      return { highlighted: false, reason: "no_ancestor" };
    }

    const textNodes = [];
    const walker = document.createTreeWalker(
      ancestor,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode(node) {
          if (!node.nodeValue || !node.nodeValue.trim()) {
            return NodeFilter.FILTER_REJECT;
          }
          const parent = node.parentElement;
          if (!parent) return NodeFilter.FILTER_REJECT;
          const tag = parent.tagName;
          if (tag === "SCRIPT" || tag === "STYLE" || tag === "NOSCRIPT") {
            return NodeFilter.FILTER_REJECT;
          }
          if (parent.closest("mark.quick-clipper-highlight")) {
            return NodeFilter.FILTER_REJECT;
          }
          if (isEditableNode(node)) {
            return NodeFilter.FILTER_REJECT;
          }
          return range.intersectsNode(node)
            ? NodeFilter.FILTER_ACCEPT
            : NodeFilter.FILTER_REJECT;
        }
      }
    );

    let currentNode = walker.nextNode();
    while (currentNode) {
      textNodes.push(currentNode);
      currentNode = walker.nextNode();
    }

    if (textNodes.length === 0) {
      return { highlighted: false, reason: "no_text_nodes" };
    }

    let wrappedCount = 0;
    for (const node of textNodes) {
      const startOffset = node === range.startContainer ? range.startOffset : 0;
      const endOffset =
        node === range.endContainer ? range.endOffset : node.nodeValue.length;

      if (endOffset <= startOffset) continue;

      let targetNode = node;
      if (endOffset < targetNode.nodeValue.length) {
        targetNode.splitText(endOffset);
      }
      if (startOffset > 0) {
        targetNode = targetNode.splitText(startOffset);
      }

      if (!targetNode.nodeValue || !targetNode.nodeValue.trim()) continue;

      const mark = document.createElement("mark");
      mark.className = "quick-clipper-highlight";
      targetNode.parentNode.insertBefore(mark, targetNode);
      mark.appendChild(targetNode);
      wrappedCount += 1;
    }

    if (wrappedCount > 0) {
      selection.removeAllRanges();
      return { highlighted: true, count: wrappedCount };
    }

    return { highlighted: false, reason: "wrap_skipped" };
  }

  /**
   * 선택 텍스트 또는 웹페이지 본문 추출 (Skill 3)
   */
  function extractPageOrSelection(selectionOnly = false) {
    const selected = (window.getSelection()?.toString() || "").trim();
    if (selectionOnly || selected.length > 0) {
      return {
        text: selected,
        targetType: "selection",
        sourceUrl: location.href,
        pageTitle: document.title
      };
    }

    const root =
      document.querySelector("article") ||
      document.querySelector("main") ||
      document.body;

    if (!root) {
      return {
        text: "",
        targetType: "page",
        sourceUrl: location.href,
        pageTitle: document.title
      };
    }

    const cloned = root.cloneNode(true);
    cloned
      .querySelectorAll(
        "script, style, noscript, nav, footer, header, aside, iframe, svg, #quick-clipper-toast-container"
      )
      .forEach((el) => el.remove());

    const bodyText = (cloned.innerText || cloned.textContent || "")
      .replace(/\s+/g, " ")
      .trim();

    return {
      text: bodyText,
      targetType: "page",
      sourceUrl: location.href,
      pageTitle: document.title
    };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || !message.action) return false;

    if (message.action === "CS_EXTRACT_TEXT") {
      sendResponse(extractPageOrSelection(Boolean(message.selectionOnly)));
      return false;
    }

    if (message.action === "CS_HIGHLIGHT_SELECTION") {
      const result = highlightCurrentSelection();
      if (message.toastMessage) {
        showToast(message.toastMessage, message.toastType || "success");
      }
      sendResponse(result);
      return false;
    }

    if (message.action === "CS_SHOW_TOAST") {
      showToast(message.message, message.type || "info");
      sendResponse({ ok: true });
      return false;
    }

    return false;
  });
})();
