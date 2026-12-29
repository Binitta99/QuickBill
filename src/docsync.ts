import { db } from './db'
import { supabase, shopId } from './data'

let isUploadingDocs = false

export async function uploadDocs() {
  const currentShopId = shopId()
  if (!navigator.onLine || !currentShopId || isUploadingDocs) return
  if (!db.customerDocs) return  // table not in schema yet
  isUploadingDocs = true
  try {
    const docs = await db.customerDocs.filter(d => !d.uploaded).toArray()
    for (const d of docs) {
      const customerRow = await db.customers.get(d.customer_id)
      if (!customerRow || customerRow.not_synced !== 0) continue

      const path = `${currentShopId}/${d.customer_id}`
      const { error } = await supabase.storage.from('customer-ids')
        .upload(path, d.file, { upsert: true, contentType: d.file.type })
      if (error) {
        console.error('[docs] ID upload failed:', error.message)
        continue
      }

      const { data: customer, error: pathError } = await supabase
        .from('customers')
        .update({ id_proof_path: path })
        .eq('id', d.customer_id)
        .select('id')
        .maybeSingle()

      if (pathError) {
        console.error('[docs] Could not save ID proof path:', pathError.message)
        continue
      }
      if (!customer) {
        console.error('[docs] ID proof uploaded, but its customer row is missing:', d.customer_id)
        continue
      }

      try {
        await db.transaction('rw', db.customers, db.customerDocs, async () => {
          await db.customers.update(d.customer_id, { id_proof_path: path })
          await db.customerDocs.update(d.customer_id, { uploaded: 1 })
        })
      } catch (localError) {
        console.error('[docs] Could not save local ID proof status:', localError)
      }
    }
  } finally {
    isUploadingDocs = false
  }
}
