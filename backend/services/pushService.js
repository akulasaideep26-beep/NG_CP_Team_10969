const webpush = require('web-push');
const { query } = require('../config/database');

const VAPID_PUBLIC_KEY = (process.env.VAPID_PUBLIC_KEY || '').trim();
const VAPID_PRIVATE_KEY = (process.env.VAPID_PRIVATE_KEY || '').trim();
const VAPID_SUBJECT = (process.env.VAPID_SUBJECT || 'mailto:support@meditrack.local').trim();

let configured = false;
if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
  try {
    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
    configured = true;
  } catch (err) {
    console.warn('[WebPush] Invalid VAPID keys; falling back to Browser Notification & in-app banner:', err.message);
    configured = false;
  }
}

function isWebPushConfigured() {
  return configured;
}

function getPublicVapidKey() {
  return configured ? VAPID_PUBLIC_KEY : null;
}

async function sendWebPushToUser(userId, payload) {
  if (!configured) {
    return {
      sentCount: 0,
      configured: false,
      reason: 'VAPID keys are not configured on the server. Using in-app notification banner and local browser notifications.'
    };
  }

  const subs = await query('SELECT * FROM push_subscriptions WHERE user_id = ?', [userId]);
  if (!subs.length) {
    return {
      sentCount: 0,
      configured: true,
      reason: 'No active push subscription registered for this browser.'
    };
  }

  let sentCount = 0;
  for (const sub of subs) {
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth }
        },
        JSON.stringify(payload)
      );
      sentCount += 1;
    } catch (err) {
      if (err.statusCode === 404 || err.statusCode === 410) {
        await query('DELETE FROM push_subscriptions WHERE id = ?', [sub.id]);
      }
    }
  }

  return { sentCount, configured: true, reason: null };
}

module.exports = {
  isWebPushConfigured,
  getPublicVapidKey,
  sendWebPushToUser
};
