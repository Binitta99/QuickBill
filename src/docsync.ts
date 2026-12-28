import { db } from './db'
import { supabase, shopId } from './data'

export async function uploadDocs() {
  if (!navigator.onLine || !shopId()) return
  const docs = await db.customerDocs.filter(d => !d.uploaded).toArray()
  for (const d of docs) {
    const customer = await db.customers.get(d.customer_id)
    if (customer?.shop_id !== shopId()) continue
    const { error } = await supabase.storage.from('customer-ids')
      .upload(`${shopId()}/${d.customer_id}`, d.file, { upsert: true, contentType: d.file.type })
    if (error) console.error('ID upload failed:', error.message)
    else await db.customerDocs.update(d.customer_id, { uploaded: 1 })
  }
}

export async function openCloudDoc(customerId: string): Promise<'opened' | 'missing' | 'error' | 'blocked'> {
  const tab = window.open('', '_blank') // open first, so it isn't blocked
  if (!tab) return 'blocked'

  const folder = shopId()
  const storage = supabase.storage.from('customer-ids')
  const { data: files, error: listError } = await storage.list(folder, { search: customerId })
  const fileExists = files?.some(file => file.name === customerId)
  if (listError || !files) {
    tab.close()
    return 'error'
  }
  if (!fileExists) {
    tab.close()
    return 'missing'
  }

  const { data, error } = await storage.createSignedUrl(`${folder}/${customerId}`, 60)
  if (error) {
    tab.close()
    return 'error'
  }
  tab.location.href = data.signedUrl
  return 'opened'
}