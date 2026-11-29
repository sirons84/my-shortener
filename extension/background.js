// 오른쪽 클릭 메뉴: 「이 페이지 / 이 링크를 외솔.한국 주소로 줄이기」
// 고른 주소를 잠깐 맡겨 두고 팝업을 연다. 팝업이 그 주소를 받아 줄인다.

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: 'oesol-page', title: '이 페이지를 외솔.한국 주소로 줄이기', contexts: ['page'] });
  chrome.contextMenus.create({ id: 'oesol-link', title: '이 링크를 외솔.한국 주소로 줄이기', contexts: ['link'] });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const url = info.menuItemId === 'oesol-link' ? info.linkUrl : info.pageUrl || tab?.url;
  if (!url) return;
  await chrome.storage.session.set({ pendingUrl: url, pendingTitle: info.menuItemId === 'oesol-link' ? '' : tab?.title || '' });
  try {
    await chrome.action.openPopup();
  } catch {
    // 팝업을 열 수 없는 환경이면 작은 창으로 연다
    chrome.windows.create({ url: chrome.runtime.getURL('popup.html?window=1'), type: 'popup', width: 380, height: 520 });
  }
});
