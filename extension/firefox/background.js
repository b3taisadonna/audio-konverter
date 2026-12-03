const APP_URL = browser.runtime.getURL('app/index.html');
const TAB_KEY = 'appTab';

async function focusOrOpenApp() {
  const stored = await browser.storage.session.get(TAB_KEY);
  const tabId = stored[TAB_KEY];

  if (typeof tabId === 'number') {
    try {
      const tab = await browser.tabs.get(tabId);
      await browser.tabs.update(tab.id, { active: true });
      if (typeof tab.windowId === 'number') {
        await browser.windows.update(tab.windowId, { focused: true });
      }
      return;
    } catch {
      // Tab wurde inzwischen geschlossen – unten neu öffnen.
    }
  }

  const created = await browser.tabs.create({ url: APP_URL });
  await browser.storage.session.set({ [TAB_KEY]: created.id });
}

browser.action.onClicked.addListener(() => {
  void focusOrOpenApp();
});

browser.tabs.onRemoved.addListener((tabId) => {
  void browser.storage.session.get(TAB_KEY).then((stored) => {
    if (stored[TAB_KEY] === tabId) return browser.storage.session.remove(TAB_KEY);
  });
});
