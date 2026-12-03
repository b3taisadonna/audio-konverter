const APP_URL = chrome.runtime.getURL('app/index.html');
const TAB_KEY = 'appTab';

async function focusOrOpenApp() {
  const stored = await chrome.storage.session.get(TAB_KEY);
  const tabId = stored[TAB_KEY];

  if (typeof tabId === 'number') {
    try {
      const tab = await chrome.tabs.get(tabId);
      await chrome.tabs.update(tab.id, { active: true });
      if (typeof tab.windowId === 'number') {
        await chrome.windows.update(tab.windowId, { focused: true });
      }
      return;
    } catch {
      // Tab wurde inzwischen geschlossen – unten neu öffnen.
    }
  }

  const created = await chrome.tabs.create({ url: APP_URL });
  await chrome.storage.session.set({ [TAB_KEY]: created.id });
}

chrome.action.onClicked.addListener(() => {
  void focusOrOpenApp();
});

chrome.tabs.onRemoved.addListener((tabId) => {
  void chrome.storage.session.get(TAB_KEY).then((stored) => {
    if (stored[TAB_KEY] === tabId) return chrome.storage.session.remove(TAB_KEY);
  });
});
