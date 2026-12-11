"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
  prompt: () => Promise<void>;
}

const BANNER_DISMISSED_KEY = "collector_pwa_banner_dismissed_v1";
const BANNER_DISMISS_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function readBannerDismissed(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = window.localStorage.getItem(BANNER_DISMISSED_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    if (!Number.isFinite(ts)) return false;
    if (Date.now() - ts > BANNER_DISMISS_TTL_MS) {
      window.localStorage.removeItem(BANNER_DISMISSED_KEY);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export interface PwaInstallState {
  isStandalone: boolean;
  isIOS: boolean;
  isMobile: boolean;
  isOnline: boolean;
  canPromptInstall: boolean;
  canShowInstallUi: boolean;
  shouldShowBanner: boolean;
  bannerDismissed: boolean;
  hasUpdate: boolean;
  iosGuideOpen: boolean;
  setIosGuideOpen: (open: boolean) => void;
  promptInstall: () => Promise<void>;
  dismissBanner: () => void;
  applyUpdate: () => void;
}

export function usePwaInstall(): PwaInstallState {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [bannerDismissed, setBannerDismissed] = useState(true);
  const [hasUpdate, setHasUpdate] = useState(false);
  const [iosGuideOpen, setIosGuideOpen] = useState(false);

  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const reloadingForUpdateRef = useRef(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const ua = navigator.userAgent || "";
    const iosDetected =
      /iPad|iPhone|iPod/i.test(ua) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

    setIsIOS(iosDetected);
    setIsOnline(navigator.onLine);
    setBannerDismissed(readBannerDismissed());

    const checkStandalone = () => {
      const nav = navigator as Navigator & { standalone?: boolean };
      const standalone =
        window.matchMedia("(display-mode: standalone)").matches ||
        nav.standalone === true;
      setIsStandalone(standalone);
    };

    const checkMobile = () => {
      const coarse = window.matchMedia("(pointer: coarse)").matches;
      const narrow = window.matchMedia("(max-width: 768px)").matches;
      setIsMobile(coarse || narrow);
    };

    checkStandalone();
    checkMobile();

    const standaloneMq = window.matchMedia("(display-mode: standalone)");
    const mobileMq = window.matchMedia("(max-width: 768px)");
    const onStandaloneChange = () => checkStandalone();
    const onMobileChange = () => checkMobile();
    standaloneMq.addEventListener("change", onStandaloneChange);
    mobileMq.addEventListener("change", onMobileChange);

    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
      setIosGuideOpen(false);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);

    let disposed = false;
    let stopWatchingUpdates: (() => void) | undefined;
    let swControllerHandler: (() => void) | null = null;
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      swControllerHandler = () => {
        setHasUpdate(false);
        if (reloadingForUpdateRef.current) {
          window.location.reload();
        }
      };
      navigator.serviceWorker.addEventListener(
        "controllerchange",
        swControllerHandler,
      );

      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .then((reg) => {
          if (disposed) return;
          registrationRef.current = reg;
          let installing: ServiceWorker | null = null;
          const checkUpdate = () => {
            setHasUpdate(Boolean(reg.waiting && navigator.serviceWorker.controller));
          };
          const watchInstalling = () => {
            installing?.removeEventListener("statechange", checkUpdate);
            installing = reg.installing;
            installing?.addEventListener("statechange", checkUpdate);
            checkUpdate();
          };
          reg.addEventListener("updatefound", watchInstalling);
          watchInstalling();
          stopWatchingUpdates = () => {
            reg.removeEventListener("updatefound", watchInstalling);
            installing?.removeEventListener("statechange", checkUpdate);
          };
        })
        .catch(() => {
          // Ignore service worker registration errors in unsupported contexts
        });
    }

    return () => {
      disposed = true;
      stopWatchingUpdates?.();
      standaloneMq.removeEventListener("change", onStandaloneChange);
      mobileMq.removeEventListener("change", onMobileChange);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
      if (swControllerHandler && "serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener(
          "controllerchange",
          swControllerHandler,
        );
      }
    };
  }, []);

  const dismissBanner = useCallback(() => {
    setBannerDismissed(true);
    try {
      window.localStorage.setItem(BANNER_DISMISSED_KEY, String(Date.now()));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const promptInstall = useCallback(async () => {
    if (deferredPrompt) {
      setDeferredPrompt(null);
      try {
        await deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        if (outcome === "accepted") {
          setIosGuideOpen(false);
        }
      } catch {
        // Ignore user prompt cancellation errors
      }
      return;
    }
    if (isIOS) {
      setIosGuideOpen(true);
    }
  }, [deferredPrompt, isIOS]);

  const applyUpdate = useCallback(() => {
    const waiting = registrationRef.current?.waiting;
    reloadingForUpdateRef.current = true;
    setHasUpdate(false);
    if (waiting) {
      waiting.postMessage({ type: "SKIP_WAITING" });
    } else if (typeof window !== "undefined") {
      window.location.reload();
    }
  }, []);

  const canPromptInstall = Boolean(deferredPrompt);
  const canShowInstallUi = !isStandalone && (canPromptInstall || isIOS);
  const shouldShowBanner =
    canShowInstallUi && !bannerDismissed && (canPromptInstall || isMobile);

  return {
    isStandalone,
    isIOS,
    isMobile,
    isOnline,
    canPromptInstall,
    canShowInstallUi,
    shouldShowBanner,
    bannerDismissed,
    hasUpdate,
    iosGuideOpen,
    setIosGuideOpen,
    promptInstall,
    dismissBanner,
    applyUpdate,
  };
}
