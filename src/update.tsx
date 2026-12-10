import { useEffect, useState } from "react";
import { run, sync } from "./services/syncEngine";

type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export function UpdateNotice() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const check = async () => {
      const r = await navigator.serviceWorker.getRegistration();
      if (r?.waiting && navigator.serviceWorker.controller) setWaiting(r.waiting);
    };
    void check();
    const timer = setInterval(check, 30000);
    const wake = (e: MessageEvent) => {
      if (e.data === "gas-sync") void run(true);
    };
    const onController = () => location.reload();
    navigator.serviceWorker.addEventListener("message", wake);
    navigator.serviceWorker.addEventListener("controllerchange", onController);
    return () => {
      clearInterval(timer);
      navigator.serviceWorker.removeEventListener("message", wake);
      navigator.serviceWorker.removeEventListener(
        "controllerchange",
        onController,
      );
    };
  }, []);
  if (!waiting) return null;
  return (
    <div role="status" className="line">
      <span>يتوفر تحديث جديد للتطبيق.</span>
      <button
        type="button"
        onClick={() => {
          if (sync.busy) return;
          waiting.postMessage({ type: "SKIP_WAITING" });
        }}
      >
        تحديث التطبيق
      </button>
    </div>
  );
}

export function PWAInstallPrompt() {
  const [promptEvent, setPromptEvent] = useState<InstallEvent | null>(null);
  const [dismissed, setDismissed] = useState(
    () => sessionStorage.getItem("gas-install-dismissed") === "1",
  );
  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPromptEvent(e as InstallEvent);
    };
    const onInstalled = () => setPromptEvent(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  if (!promptEvent || dismissed) return null;
  return (
    <div role="region" aria-label="تثبيت التطبيق" className="line">
      <span>
        يمكنك فتح التطبيق بسرعة والعمل دون اتصال بالإنترنت بعد تنزيل بيانات
        الكشوفات.
      </span>
      <button
        type="button"
        onClick={async () => {
          await promptEvent.prompt();
          const choice = await promptEvent.userChoice;
          if (choice.outcome === "accepted") setPromptEvent(null);
        }}
      >
        تثبيت التطبيق على الجهاز
      </button>
      <button
        type="button"
        onClick={() => {
          sessionStorage.setItem("gas-install-dismissed", "1");
          setDismissed(true);
        }}
      >
        لاحقًا
      </button>
    </div>
  );
}
