import { supabase } from './supabase'

const decodeVapidKey = (key: string) => {
  const paddedKey = key.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(key.length / 4) * 4, '=')
  const decodedKey = Uint8Array.from(atob(paddedKey), character => character.charCodeAt(0))
  if (decodedKey.length !== 65 || decodedKey[0] !== 4) {
    throw new Error('VITE_VAPID_PUBLIC_KEY is not a valid Web Push public key.')
  }
  return decodedKey
}

export async function enableReminderNotifications() {
  const vapidPublicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY
  if (!vapidPublicKey) throw new Error('Push notifications are not configured. Set VITE_VAPID_PUBLIC_KEY and reload the app.')
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    throw new Error('This browser does not support push notifications.')
  }

  const permission = Notification.permission === 'granted'
    ? 'granted'
    : await Notification.requestPermission()
  if (permission !== 'granted') throw new Error('Allow notifications in your browser to set a habit reminder.')

  const existingRegistration = await navigator.serviceWorker.getRegistration()
  if (!existingRegistration) {
    throw new Error('Push reminders need the app service worker. Open the deployed app over HTTPS and try again.')
  }
  const registration = await navigator.serviceWorker.ready
  const applicationServerKey = decodeVapidKey(vapidPublicKey)
  let subscription = await registration.pushManager.getSubscription()
  if (subscription) {
    const subscribedKey = subscription.options.applicationServerKey
    const subscribedBytes = subscribedKey ? new Uint8Array(subscribedKey) : null
    const keyMatches = subscribedBytes !== null
      && subscribedBytes.length === applicationServerKey.length
      && applicationServerKey.every((byte, index) => byte === subscribedBytes[index])
    if (!keyMatches) {
      await subscription.unsubscribe()
      subscription = await registration.pushManager.getSubscription()
      if (subscription) throw new Error('Could not replace the old push subscription. Please reload the app and try again.')
    }
  }
  subscription ??= await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: applicationServerKey.buffer,
    })
  const subscriptionJson = subscription.toJSON()
  const keys = subscriptionJson.keys
  if (!subscriptionJson.endpoint || !keys?.p256dh || !keys.auth) {
    throw new Error('The browser returned an incomplete push subscription.')
  }

  const { data: { user }, error: userError } = await supabase.auth.getUser()
  if (userError) throw new Error(userError.message)
  if (!user) throw new Error('Sign in before enabling habit reminders.')

  const { error } = await supabase.from('habit_reminder_subscriptions').upsert({
    user_id: user.id,
    endpoint: subscriptionJson.endpoint,
    p256dh: keys.p256dh,
    auth: keys.auth,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  }, { onConflict: 'user_id,endpoint' })
  if (error) throw new Error(`Could not save this device for reminders: ${error.message}`)
}
