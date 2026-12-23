// ── Notification helpers ──────────────────────────────────────────────────────
//
// All local notifications go through here.
// - Requests permission once (after login) and remembers the result.
// - Shows notifications via the Service Worker when available (required on
//   mobile), falling back to the Notifications API directly on desktop.
// - Every call is safe to make even when the API is unsupported (iOS < 16.4).

/** Ask for notification permission silently after login. Call once. */
export async function requestNotificationPermission(): Promise<void> {
  if (!('Notification' in window)) return          // unsupported (iOS Safari < 16.4)
  if (Notification.permission === 'granted') return // already have it
  if (Notification.permission === 'denied') return  // user blocked it — don't ask again

  await Notification.requestPermission()
}

/**
 * Show a local notification.
 * Uses the active Service Worker registration when available so it works on
 * Android Chrome (which requires SW-based notifications).
 * Falls back to `new Notification()` on desktop if no SW is registered.
 */
export async function showNotification(
  title: string,
  options?: NotificationOptions,
): Promise<void> {
  if (!('Notification' in window)) return
  if (Notification.permission !== 'granted') return

  const opts: NotificationOptions = {
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    ...options,
  }

  // Prefer SW-based notification (works on Android; harmless on desktop)
  if ('serviceWorker' in navigator) {
    const reg = await navigator.serviceWorker.getRegistration()
    if (reg) {
      await reg.showNotification(title, opts)
      return
    }
  }

  // Fallback: direct Notification (desktop Chrome / Firefox)
  new Notification(title, opts)
}

// ── Convenience wrappers ──────────────────────────────────────────────────────

/** Fired from triggerPush() after all dirty rows are synced. */
export function notifySyncComplete(): void {
  showNotification('QuickBill synced ✓', {
    body: 'All pending bills and changes are now saved to the server.',
    tag: `sync-complete-${Date.now()}`,
  })
}

/** Fired from Items.tsx after a stock adjustment is saved to the outbox. */
export function notifyStockUpdated(itemName: string, qty: number, unit: string): void {
  const direction = qty > 0 ? 'restocked' : 'corrected'
  const amount = Math.abs(qty)
  showNotification(`Stock ${direction}`, {
    body: `${itemName}: ${qty > 0 ? '+' : ''}${amount} ${unit} queued for sync.`,
    tag: `stock-${itemName}-${Date.now()}`,
  })
}
