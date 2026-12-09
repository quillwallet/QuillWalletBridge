(() => {
  // 防止重复注入
  if (window.__macBarWalletInjected) return;
  window.__macBarWalletInjected = true;

  // 简单的事件发射器（用于触发 accountsChanged / chainChanged）
  const listeners = new Map();
  const emit = (event, data) => {
    (listeners.get(event) || []).forEach((fn) => fn(data));
  };

  // 存储挂起的 RPC 请求回调
  const pendingRequests = new Map();
  let nextId = 1;

  // 监听来自 content.js 的响应
  window.addEventListener("message", (event) => {
    if (event.source !== window || event.data?.target !== "MACBAR_INJECT") return;

    const { id, result, error, eventName, eventData } = event.data;

    // 处理桌面端主动推送的状态变更事件
    if (eventName) {
      emit(eventName, eventData);
      return;
    }

    // 处理 RPC 请求的返回值
    const pending = pendingRequests.get(id);
    if (!pending) return;
    pendingRequests.delete(id);

    if (error) {
      pending.reject(Object.assign(new Error(error.message || "RPC Error"), error));
    } else {
      pending.resolve(result);
    }
  });

  // 符合 EIP-1193 标准的 Provider 对象
  const provider = {
    isMacBarWallet: true,
    request: ({ method, params }) => {
      return new Promise((resolve, reject) => {
        const id = nextId++;
        pendingRequests.set(id, { resolve, reject });

        window.postMessage(
          {
            target: "MACBAR_CONTENT",
            id,
            method,
            params,
            origin: window.location.origin
          },
          "*"
        );
      });
    },
    on: (event, handler) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(handler);
    },
    removeListener: (event, handler) => {
      listeners.get(event)?.delete(handler);
    }
  };

  // 钱包元数据（图标使用极简内联 SVG Data URI，零外部图片依赖）
  const info = {
    uuid: "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d", // 固定生成的 UUIDv4
    name: "Quill Wallet",
    icon: "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAzMiAzMiI+PHJlY3Qgd2lkdGg9IjMyIiBoZWlnaHQ9IjMyIiByeD0iOCIgZmlsbD0iIzExMSIvPjxjaXJjbGUgY3g9IjE2IiBjeT0iMTYiIHI9IjgiIGZpbGw9IiNmZmYiLz48L3N2Zz4=",
    rdns: "com.local.macbarwallet"
  };

  // 广播 EIP-6963 钱包发现事件
  const announceProvider = () => {
    window.dispatchEvent(
      new CustomEvent("eip6963:announceProvider", {
        detail: Object.freeze({ info, provider })
      })
    );
  };

  window.addEventListener("eip6963:requestProvider", announceProvider);
  announceProvider();
})();
