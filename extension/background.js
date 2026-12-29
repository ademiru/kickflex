import { parseKickLink } from "../src/lib/kickLink.ts";

const HOST = "com.kickflex.link";
/** KickFlex marks the Kick pages it opens in the browser itself, so they don't come straight back. */
const STAY = "#browser";
/** The same address again within this time is meant for the browser. */
const AGAIN_MS = 20_000;

/** The address to hand over: a channel, category, broadcast or clip. Kick's other pages stay. */
function handover(address) {
  const url = new URL(address);
  if (url.hash === STAY || url.pathname.startsWith("/popout/")) return null;
  const target = parseKickLink(address);
  if (!target || (target.kind === "page" && !["channel", "category"].includes(target.route.name))) return null;
  return target.url;
}

const isOn = async () => (await chrome.storage.local.get({ on: true })).on;

async function show(state) {
  const icon = state === "off" ? "off" : "on";
  await Promise.all([
    chrome.action.setIcon({ path: { 16: `icons/${icon}-16.png`, 32: `icons/${icon}-32.png` } }),
    chrome.action.setTitle({ title: chrome.i18n.getMessage(state) }),
    chrome.action.setBadgeText({ text: state === "failed" ? "!" : "" }),
  ]);
}

const showSaved = async () => show((await isOn()) ? "on" : "off");
chrome.runtime.onInstalled.addListener(showSaved);
chrome.runtime.onStartup.addListener(showSaved);

chrome.action.onClicked.addListener(async () => {
  const on = !(await isOn());
  await chrome.storage.local.set({ on });
  await show(on ? "on" : "off");
});

async function repeated(url) {
  const { last } = await chrome.storage.session.get("last");
  const again = last?.url === url && Date.now() - last.at < AGAIN_MS;
  await chrome.storage.session.set({ last: again ? null : { url, at: Date.now() } });
  return again;
}

chrome.webNavigation.onCommitted.addListener(async (page) => {
  if (page.frameId !== 0 || page.documentLifecycle !== "active") return;
  // Reloads include the tabs of a restored session.
  if (page.transitionType === "reload" || page.transitionQualifiers.includes("forward_back")) return;
  const url = handover(page.url);
  if (!url || !(await isOn())) return;

  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId: page.tabId },
    injectImmediately: true,
    func: () => ({ from: document.referrer, entries: history.length }),
  });
  // Someone already browsing kick.com stays there.
  if (result.from && /(^|\.)kick\.com$/.test(new URL(result.from).hostname)) return;
  if (await repeated(url)) return;

  const reply = await chrome.runtime.sendNativeMessage(HOST, { url }).catch(() => null);
  if (!reply?.ok) return show("failed");
  await show("on");
  // A tab made for this link goes away; any other returns to the page it was on.
  await (result.entries > 1 ? chrome.tabs.goBack(page.tabId) : chrome.tabs.remove(page.tabId)).catch(() => {});
}, { url: [{ hostSuffix: "kick.com", schemes: ["http", "https"] }] });
