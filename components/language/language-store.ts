// Each audience has its own persistent preference and in-memory fallback.
export function createLanguageStore(key: string, defaultArabic = false) {
  const event = key + "-change";
  let fallback: boolean | undefined;

  function read() {
    if (fallback !== undefined) return fallback;
    try {
      const saved = window.localStorage.getItem(key);
      return saved === null ? defaultArabic : saved === "ar";
    } catch {
      return defaultArabic;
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

  return { read, setArabic, subscribe, serverLanguage: () => defaultArabic };
}

export const customerLanguage = createLanguageStore("beloyal-language");
export const salonLanguage = createLanguageStore("beloyal-rony-dashboard-language", true);
export const dashboardLanguage = createLanguageStore("beloyal-dashboard-language");
