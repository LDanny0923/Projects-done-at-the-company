// 提取当前页面内容，发送给 background
function extractPageContent() {
  const url = window.location.href;
  const title = document.title;

  // 提取正文文本，过滤掉 script/style 等无用内容
  const clone = document.body.cloneNode(true);
  ['script', 'style', 'noscript', 'iframe', 'svg'].forEach(tag => {
    clone.querySelectorAll(tag).forEach(el => el.remove());
  });
  const pageText = (clone.innerText || clone.textContent || '').replace(/\s+/g, ' ').trim();

  chrome.runtime.sendMessage({
    type: 'PAGE_CONTENT',
    url,
    title,
    pageText: pageText.slice(0, 15000),
  });
}

// 页面加载完成后提取
extractPageContent();

// 监听侧边栏请求（用户切换 Tab 时按需重新提取）
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'REQUEST_PAGE_CONTENT') {
    extractPageContent();
    sendResponse({ ok: true });
  }
});
