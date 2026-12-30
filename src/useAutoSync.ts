import { useEffect, useRef } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'
import { triggerPush } from './sync'

// Watches all dirty rows across every table.
// Whenever the count goes above 0 and network is available,
// triggers a push after a short debounce (500ms).
// This ensures bills, payments and customers sync immediately
// after creation without waiting for a page refresh or reconnect.
export function useAutoSync() {
  const dirtyCount = useLiveQuery(async () => {
    const [items, customers, bills, payments, outbox] = await Promise.all([
      db.items.where('not_synced').equals(1).count(),
      db.customers.where('not_synced').equals(1).count(),
      db.bills.where('not_synced').equals(1).count(),
      db.repayments.where('not_synced').equals(1).count(),
      db.stockOutbox.count(),
    ])
    return items + customers + bills + payments + outbox
  }, []) ?? 0

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (dirtyCount === 0) return   // nothing to push

    // Debounce: wait 500ms in case multiple writes happen in quick succession
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => {
      triggerPush()
    }, 500)

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [dirtyCount])
}
