function safeSendMessage(tabId, message) {
  if (!tabId) return;
  chrome.tabs.sendMessage(tabId, message, () => {
    void chrome.runtime.lastError;
  });
}

async function storePageContent(tabId, message, isActive) {
  if (!tabId) return;
  const payload = {
    [`pageContent:${tabId}`]: {
      ...message,
      tabId,
      updatedAt: Date.now(),
    },
  };

  if (isActive) {
    payload.latestPageContent = payload[`pageContent:${tabId}`];
    payload.currentActiveTabId = tabId;
  }

  await chrome.storage.session.set(payload);
}

async function syncActiveTab(tabId) {
  if (!tabId) return;

  const cacheKey = `pageContent:${tabId}`;
  const cached = await chrome.storage.session.get(cacheKey);
  const nextState = { currentActiveTabId: tabId };

  if (cached[cacheKey]) {
    nextState.latestPageContent = cached[cacheKey];
  }

  await chrome.storage.session.set(nextState);
  safeSendMessage(tabId, { type: 'REQUEST_PAGE_CONTENT' });
}

// 点击工具栏图标时打开侧边栏
chrome.action.onClicked.addListener(tab => {
  chrome.sidePanel.open({ tabId: tab.id });
  syncActiveTab(tab.id);
});

chrome.tabs.onActivated.addListener(({ tabId }) => {
  syncActiveTab(tabId);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && tab.active) {
    syncActiveTab(tabId);
  }
});

chrome.tabs.onRemoved.addListener(async tabId => {
  await chrome.storage.session.remove(`pageContent:${tabId}`);
});

// 监听来自 content script 的消息，转发给侧边栏
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'PAGE_CONTENT') {
    const tabId = sender.tab?.id;
    const isActive = Boolean(sender.tab?.active);

    (async () => {
      await storePageContent(tabId, message, isActive);
      sendResponse({ ok: true });
    })().catch(err => {
      sendResponse({ ok: false, error: err.message });
    });

    return true;
  }
});
