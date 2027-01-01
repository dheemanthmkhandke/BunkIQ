/**
 * Client-side attendance reminder helpers using the standard Notification API
 * and Service Worker showNotification fallback (required on Android Chrome).
 *
 * No unnecessary backend push infrastructure is introduced.
 */

export type ReminderPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

const LAST_SENT_PREFIX = 'bunkiq_last_reminder_date__';

export function isNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getNotificationPermission(): ReminderPermissionState {
  if (!isNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

export function isIosNonStandalone(): boolean {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  return isIos && !isStandalone;
}

export function isReminderTimeFormatValid(hhmm: string): boolean {
  return /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(hhmm);
}

/**
 * Pure check so reminders fire at most once per calendar day after `reminderTime`.
 */
export function shouldFireDailyReminder(params: {
  enabled: boolean;
  reminderTime: string;
  todayIso: string;
  currentHHmm: string;
  lastFiredDate: string | null;
  unmarkedCount: number;
}): boolean {
  if (!params.enabled) return false;
  if (!isReminderTimeFormatValid(params.reminderTime)) return false;
  if (params.unmarkedCount <= 0) return false;
  if (params.lastFiredDate === params.todayIso) return false;
  return params.currentHHmm >= params.reminderTime;
}

export function getLastReminderDate(scopeKey: string): string | null {
  try {
    return localStorage.getItem(`${LAST_SENT_PREFIX}${scopeKey}`);
  } catch {
    return null;
  }
}

export function setLastReminderDate(scopeKey: string, dateIso: string): void {
  try {
    localStorage.setItem(`${LAST_SENT_PREFIX}${scopeKey}`, dateIso);
  } catch {
    // ignore storage issues
  }
}

export async function requestReminderPermission(): Promise<ReminderPermissionState> {
  if (!isNotificationSupported()) return 'unsupported';
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return getNotificationPermission();
  }
}

export async function showBrowserNotification(
  title: string,
  body: string,
  tag = 'bunkiq-daily-reminder'
): Promise<{ ok: boolean; error: string | null }> {
  if (!isNotificationSupported()) {
    return { ok: false, error: 'Notifications are not supported in this browser.' };
  }
  if (Notification.permission !== 'granted') {
    return { ok: false, error: 'Notification permission has not been granted yet.' };
  }

  const options: NotificationOptions = {
    body,
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag,
  };

  try {
    // Prefer ServiceWorkerRegistration.showNotification (works reliably on Android Chrome PWAs)
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        return { ok: true, error: null };
      }
    }
    new Notification(title, options);
    return { ok: true, error: null };
  } catch {
    return { ok: false, error: 'Could not display notification in this browser context.' };
  }
}
