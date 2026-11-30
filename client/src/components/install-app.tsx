import { useEffect, useState } from "react";
import { Download, X } from "lucide-react";
import { useLocation } from "wouter";

interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const dismissalKey = "chappaqua-daily-install-dismissed-until";
const standalone = () => window.matchMedia("(display-mode: standalone)").matches
  || window.matchMedia("(display-mode: fullscreen)").matches
  || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);

export function InstallApp() {
  const [location] = useLocation();
  const [nativePrompt, setNativePrompt] = useState<InstallEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [hidden, setHidden] = useState(true);
  const [instructions, setInstructions] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let dismissed = false;
    try { dismissed = Number(localStorage.getItem(dismissalKey)) > Date.now(); } catch { /* Private browsing may block storage. */ }
    setHidden(standalone() || dismissed);
    setIos(/iPad|iPhone|iPod/.test(navigator.userAgent)
      || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setNativePrompt(event as InstallEvent);
    };
    const onInstalled = () => { setHidden(true); setNativePrompt(null); };
    const displayMode = window.matchMedia("(display-mode: standalone)");
    const onDisplayChange = () => { if (standalone()) onInstalled(); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    displayMode.addEventListener("change", onDisplayChange);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      displayMode.removeEventListener("change", onDisplayChange);
    };
  }, []);

  const dismiss = () => {
    setHidden(true);
    try { localStorage.setItem(dismissalKey, String(Date.now() + 30 * 86400000)); } catch { /* Still dismissed for this visit. */ }
  };

  const install = async () => {
    if (ios) { setInstructions(true); return; }
    if (!nativePrompt) return;
    setBusy(true);
    try {
      await nativePrompt.prompt();
      const choice = await nativePrompt.userChoice;
      if (choice.outcome === "accepted") setHidden(true);
      else dismiss();
    } catch {
      // Browser eligibility can change while the page is open.
      setInstructions(true);
    } finally {
      setNativePrompt(null);
      setBusy(false);
    }
  };

  if (hidden || location !== "/" || (!ios && !nativePrompt && !instructions)) return null;
  return (
    <aside aria-label="Install Chappaqua Daily" data-testid="install-app"
      className="fixed bottom-4 left-4 right-4 z-50 rounded-xl border border-border bg-background p-4 pr-10 shadow-lg sm:left-auto sm:w-80"
      style={{ marginBottom: "env(safe-area-inset-bottom, 0px)" }}>
      <button aria-label="Dismiss install prompt" onClick={dismiss}
        className="absolute right-1 top-1 rounded-md p-2 text-muted-foreground hover:text-foreground focus-visible:outline focus-visible:outline-2">
        <X className="h-4 w-4" />
      </button>
      <p className="font-semibold">Chappaqua Daily</p>
      {instructions ? <p className="mt-2 text-sm" role="status">
        {ios ? <>In Safari, tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>, then <strong>Add</strong>. If needed, scroll down the Share menu. Keep “Open as Web App” enabled if shown.</>
          : <>Use your browser’s menu to install Chappaqua Daily or add it to your home screen.</>}
      </p> : <>
        <p className="mt-1 text-sm text-muted-foreground">Keep local updates on your home screen.</p>
        <button onClick={install} disabled={busy} data-testid="button-install-app"
          className="mt-3 inline-flex items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60">
          <Download className="h-4 w-4" />{busy ? "Opening…" : "Add to Home Screen"}
        </button>
      </>}
    </aside>
  );
}
