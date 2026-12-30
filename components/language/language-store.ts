// Each audience has its own persistent preference and in-memory fallback.
export function createLanguageStore(key: string) {
  const event = key + "-change";
  let fallback: boolean | undefined;

  function read() {
    if (fallback !== undefined) return fallback;
    try {
      return window.localStorage.getItem(key) === "ar";
    } catch {
      return false;
    }
  }

  function setArabic(arabic: boolean) {
    try {
      window.localStorage.setItem(key, arabic ? "ar" : "en");
      fallback = undefined;
    } catch {
      fallback = arabic;
    }
    window.dispatchEvent(new Event(event));
  }

  function subscribe(onChange: () => void) {
    function onStorage(change: StorageEvent) {
      if (change.key !== null && change.key !== key) return;
      fallback = undefined;
      onChange();
    }
    window.addEventListener(event, onChange);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(event, onChange);
      window.removeEventListener("storage", onStorage);
    };
  }

  return { read, setArabic, subscribe };
}

export const customerLanguage = createLanguageStore("beloyal-language");
export const dashboardLanguage = createLanguageStore("beloyal-dashboard-language");
