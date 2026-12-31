export {
  getVapidPublicKey,
  isVapidConfiguredFromEnv,
  getUnreadCount,
  broadcastBadge,
  dispatchNotification as dispatchWebPush,
  sendTestNotification as sendTestPush,
  startReminderScheduler,
} from './notifications/service.ts';
