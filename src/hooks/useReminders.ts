import { useEffect } from 'react';
import { todayISO } from '../utils/attendance';
import {
  getLastReminderDate,
  getNotificationPermission,
  setLastReminderDate,
  shouldFireDailyReminder,
  showBrowserNotification,
} from '../services/reminderService';

interface UseRemindersOptions {
  enabled: boolean;
  reminderTime: string;
  unmarkedTodayCount: number;
  scopeKey: string; // userId in cloud mode, 'local' in local-only mode
}

/**
 * Checks every 60 seconds (while app/tab is open) whether to send one daily reminder
 * when there are unmarked classes today. Prevents duplicate reminders per calendar day.
 */
export function useReminders({
  enabled,
  reminderTime,
  unmarkedTodayCount,
  scopeKey,
}: UseRemindersOptions): void {
  useEffect(() => {
    if (!enabled) return;

    const check = () => {
      if (getNotificationPermission() !== 'granted') return;
      const now = new Date();
      const todayIso = todayISO();
      const currentHHmm = `${String(now.getHours()).padStart(2, '0')}:${String(
        now.getMinutes()
      ).padStart(2, '0')}`;
      const lastFiredDate = getLastReminderDate(scopeKey);

      if (
        !shouldFireDailyReminder({
          enabled,
          reminderTime,
          todayIso,
          currentHHmm,
          lastFiredDate,
          unmarkedCount: unmarkedTodayCount,
        })
      ) {
        return;
      }

      setLastReminderDate(scopeKey, todayIso);
      const plural = unmarkedTodayCount === 1 ? 'class' : 'classes';
      void showBrowserNotification(
        'BunkIQ · Log Today’s Attendance',
        `You have ${unmarkedTodayCount} unmarked ${plural} today. Tap to update in seconds.`
      );
    };

    check();
    const timer = window.setInterval(check, 60_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') check();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, reminderTime, unmarkedTodayCount, scopeKey]);
}
