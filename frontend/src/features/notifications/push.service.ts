import { api } from "../../services/api/client";

export type PushStatus =
  | "unsupported"
  | "disabled_on_server"
  | "denied"
  | "subscribed"
  | "unsubscribed";

export type PushActionResult = {
  status: PushStatus;
  errorCode?: "push_service_error" | "unknown";
};

const DISMISS_STORAGE_KEY = "convo_push_prompt_dismissed_until";
const USER_OPTED_OUT_KEY = "convo_push_user_opted_out";
const statusListeners = new Set<(status: PushStatus) => void>();

export function onPushStatusChange(
  listener: (status: PushStatus) => void
): () => void {
  statusListeners.add(listener);
  return () => {
    statusListeners.delete(listener);
  };
}

function emitPushStatus(status: PushStatus): void {
  statusListeners.forEach((listener) => listener(status));
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function arrayBufferToBase64Url(buffer: ArrayBuffer | null): string {
  if (!buffer) return "";
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window
    .btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export function isIosDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

export function isStandalonePwa(): boolean {
  if (typeof window === "undefined") return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    Boolean(nav.standalone) ||
    window.matchMedia?.("(display-mode: standalone)").matches === true
  );
}

export function isIosSafariNeedingPwa(): boolean {
  return isIosDevice() && !isStandalonePwa();
}

export function isPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    window.isSecureContext &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export function isUserOptedOutOfPush(): boolean {
  try {
    return localStorage.getItem(USER_OPTED_OUT_KEY) === "1";
  } catch {
    return false;
  }
}

function setUserOptedOutOfPush(optedOut: boolean): void {
  try {
    if (optedOut) {
      localStorage.setItem(USER_OPTED_OUT_KEY, "1");
    } else {
      localStorage.removeItem(USER_OPTED_OUT_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function isPushPromptDismissed(): boolean {
  try {
    const raw = localStorage.getItem(DISMISS_STORAGE_KEY);
    if (!raw) return false;
    const until = Number(raw);
    return Number.isFinite(until) && Date.now() < until;
  } catch {
    return false;
  }
}

export function dismissPushPrompt(days = 14): void {
  try {
    const until = Date.now() + days * 24 * 60 * 60 * 1000;
    localStorage.setItem(DISMISS_STORAGE_KEY, String(until));
  } catch {
    // Ignore storage errors
  }
}

async function getServiceWorkerRegistration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration("/sw.js");
  if (existing) {
    return existing;
  }
  await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  return navigator.serviceWorker.ready;
}

async function sendSubscriptionToServer(sub: PushSubscription): Promise<void> {
  const p256dh = arrayBufferToBase64Url(sub.getKey("p256dh"));
  const auth = arrayBufferToBase64Url(sub.getKey("auth"));
  await api.post("/push/subscribe", {
    endpoint: sub.endpoint,
    p256dh,
    auth,
    userAgent: navigator.userAgent,
  });
}

async function fetchVapidConfig(): Promise<{
  enabled: boolean;
  publicKey: string;
}> {
  try {
    const resp = await api.get<{ enabled: boolean; publicKey: string }>(
      "/push/vapid-public-key"
    );
    return {
      enabled: Boolean(resp.data?.enabled && resp.data?.publicKey),
      publicKey: resp.data?.publicKey ?? "",
    };
  } catch {
    return { enabled: false, publicKey: "" };
  }
}

export async function isServerPushEnabled(): Promise<boolean> {
  const { enabled } = await fetchVapidConfig();
  return enabled;
}

export async function getPushStatus(): Promise<PushStatus> {
  if (!isPushSupported()) return "unsupported";

  const { enabled } = await fetchVapidConfig();
  if (!enabled) {
    return "disabled_on_server";
  }

  if (Notification.permission === "denied") {
    return "denied";
  }

  try {
    const reg = await navigator.serviceWorker.getRegistration("/sw.js");
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    return sub ? "subscribed" : "unsubscribed";
  } catch {
    return "unsubscribed";
  }
}

/**
 * Silently ensures push subscription is active on login when the user already
 * granted browser permission and did NOT manually turn off notifications in Settings.
 */
export async function syncOrResubscribeOnLogin(): Promise<void> {
  if (!isPushSupported()) return;
  if (Notification.permission !== "granted") return;
  if (isUserOptedOutOfPush()) return;

  try {
    const { enabled, publicKey } = await fetchVapidConfig();
    if (!enabled || !publicKey) return;

    const registration = await getServiceWorkerRegistration();
    let sub = await registration.pushManager.getSubscription();
    if (!sub) {
      sub = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }
    await sendSubscriptionToServer(sub);
    emitPushStatus("subscribed");
  } catch {
    // Ignore background sync failures
  }
}

export async function subscribeToPush(): Promise<PushActionResult> {
  if (!isPushSupported()) {
    emitPushStatus("unsupported");
    return { status: "unsupported" };
  }

  try {
    const { enabled, publicKey } = await fetchVapidConfig();
    if (!enabled || !publicKey) {
      emitPushStatus("disabled_on_server");
      return { status: "disabled_on_server" };
    }

    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      const next: PushStatus =
        permission === "denied" ? "denied" : "unsubscribed";
      emitPushStatus(next);
      return { status: next };
    }

    const registration = await getServiceWorkerRegistration();
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }

    await sendSubscriptionToServer(subscription);
    setUserOptedOutOfPush(false);
    emitPushStatus("subscribed");
    return { status: "subscribed" };
  } catch (err: unknown) {
    const name = err instanceof Error ? err.name : "";
    const msg = err instanceof Error ? err.message : "";
    const isPushServiceError =
      name === "AbortError" ||
      name === "NotAllowedError" ||
      msg.toLowerCase().includes("push service");
    const fallbackStatus: PushStatus =
      Notification.permission === "denied" ? "denied" : "unsubscribed";
    emitPushStatus(fallbackStatus);
    return {
      status: fallbackStatus,
      errorCode: isPushServiceError ? "push_service_error" : "unknown",
    };
  }
}

export async function unsubscribeFromPush(options?: {
  manual?: boolean;
}): Promise<PushStatus> {
  if (options?.manual) {
    setUserOptedOutOfPush(true);
  }

  if (!isPushSupported()) {
    emitPushStatus("unsupported");
    return "unsupported";
  }

  try {
    const reg = await navigator.serviceWorker.getRegistration("/sw.js");
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub) {
      try {
        await api.delete("/push/unsubscribe", {
          data: { endpoint: sub.endpoint },
        });
      } catch {
        // Still unsubscribe locally even if backend call fails
      }
      await sub.unsubscribe();
    }
  } catch {
    // Ignore
  }

  const next: PushStatus =
    Notification.permission === "denied" ? "denied" : "unsubscribed";
  emitPushStatus(next);
  return next;
}
