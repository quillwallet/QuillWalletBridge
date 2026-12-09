// 1. 尽早将 inject.js 注入网页主环境
const script = document.createElement("script");
script.src = chrome.runtime.getURL("inject.js");
script.onload = () => script.remove();
(document.head || document.documentElement).appendChild(script);

// 2. 转发：网页 -> 后台 Service Worker
window.addEventListener("message", (event) => {
  if (event.source !== window || event.data?.target !== "MACBAR_CONTENT") return;

  chrome.runtime.sendMessage(event.data, (response) => {
    if (chrome.runtime.lastError) {
      window.postMessage(
        {
          target: "MACBAR_INJECT",
          id: event.data.id,
          error: { code: 4900, message: "MacBar Desktop App not running" }
        },
        "*"
      );
      return;
    }

    window.postMessage(
      {
        target: "MACBAR_INJECT",
        id: event.data.id,
        result: response?.result,
        error: response?.error
      },
      "*"
    );
  });
});

// 3. 转发：后台主动推送事件 -> 网页
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.eventName) {
    window.postMessage({ target: "MACBAR_INJECT", ...msg }, "*");
  }
});
