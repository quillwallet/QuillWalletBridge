const WS_URL = "ws://127.0.0.1:8546";
let ws = null;
const callbacks = new Map();

function connectDesktop() {
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
    return;
  }

  ws = new WebSocket(WS_URL);

  ws.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);

      // 如果是桌面端主动推送的事件（如切换了账户或网络）
      if (data.eventName) {
          const allowedList = data.authorizedOrigins || [];
          const queryOptions = data.globalSync ? {} : { active: true, lastFocusedWindow: true };
          chrome.tabs.query(queryOptions, (tabs) => {
            tabs.forEach((tab) => {
              if (!tab.id) return;
              try {
                const tabOrigin = new URL(tab.url).origin;
                // 严格校验：只有当前 Tab 域名仍在钱包白名单内，才转发通知
                if (allowedList.includes(tabOrigin)) {
                  chrome.tabs.sendMessage(tab.id, data).catch(() => {});
                }
              } catch (e) {}
            });
          });
          return;
      }

      // 匹配对应的请求回调
      const sendResponse = callbacks.get(data.id);
      if (sendResponse) {
        callbacks.delete(data.id);
        sendResponse({ result: data.result, error: data.error });
      }
    } catch (e) {
      console.error("Invalid JSON from MacBar App", e);
    }
  };

  ws.onclose = () => {
    ws = null;
    // 清理未完成的请求
    callbacks.forEach((sendResponse) => {
      sendResponse({ error: { code: 4900, message: "Disconnected from MacBar App" } });
    });
    callbacks.clear();
  };
}

// 接收来自 content.js 的 RPC 请求并转发给 Mac 桌面应用
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.target !== "MACBAR_CONTENT") return false;

  connectDesktop();

  const payload = JSON.stringify({
    jsonrpc: "2.0",
    id: request.id,
    method: request.method,
    params: request.params || [],
    origin: request.origin
  });

  if (ws.readyState === WebSocket.OPEN) {
    callbacks.set(request.id, sendResponse);
    ws.send(payload);
  } else {
    // 等待刚建立的连接就绪
    ws.addEventListener(
      "open",
      () => {
        callbacks.set(request.id, sendResponse);
        ws.send(payload);
      },
      { once: true }
    );

    ws.addEventListener(
      "error",
      () => {
        sendResponse({ error: { code: 4900, message: "Cannot reach MacBar App on port 8546" } });
      },
      { once: true }
    );
  }

  return true; // 保持异步 sendResponse 通道开启
});
