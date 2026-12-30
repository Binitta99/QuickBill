import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect } from 'react'
import { db } from './db'

// Returns the total number of local rows not yet synced to Supabase.
// Re-renders automatically whenever any table changes.
export function usePendingCount(): number {
  const count = useLiveQuery(async () => {
    const [items, customers, bills, payments, stockOutbox] = await Promise.all([
      db.items.where('not_synced').equals(1).count(),
      db.customers.where('not_synced').equals(1).count(),
      db.bills.where('not_synced').equals(1).count(),
      db.repayments.where('not_synced').equals(1).count(),
      db.stockOutbox.count(),   // every entry in outbox is pending by definition
    ])
    return items + customers + bills + payments + stockOutbox
  }, []) ?? 0

  // Update the app icon badge whenever the count changes.
  // Feature detection: Badging API is not available on iOS Safari or Firefox.
  useEffect(() => {
    if (!('setAppBadge' in navigator)) return  // not supported — do nothing

    if (count > 0) {
      navigator.setAppBadge(count).catch(() => {
        // Permission denied or other error — ignore silently
      })
    } else {
      navigator.clearAppBadge().catch(() => {})
    }
  }, [count])
  return count
}
