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

export async function openCustomerDoc(
  customerId: string,
  savedPath?: string | null,
): Promise<'opened' | 'missing' | 'error' | 'blocked'> {
  const tab = window.open('', '_blank')
  if (!tab) return 'blocked'

  try {
    const localDoc = await db.customerDocs.get(customerId)
    if (localDoc) {
      const url = URL.createObjectURL(localDoc.file)
      tab.location.href = url
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
      return 'opened'
    }

    let path = savedPath
    if (!path) {
      const { data: customer, error: customerError } = await supabase
        .from('customers')
        .select('id_proof_path')
        .eq('id', customerId)
        .maybeSingle()

      if (customerError) {
        console.error('[docs] Could not load ID proof path:', customerError.message)
        tab.close()
        return 'error'
      }
      path = customer?.id_proof_path
    }

    if (!path) {
      tab.close()
      return 'missing'
    }

    const { data, error } = await supabase.storage
      .from('customer-ids')
      .createSignedUrl(path, 60)

    if (error) {
      console.error('[docs] Could not create ID proof URL:', error.message)
      tab.close()
      return 'error'
    }

    tab.location.href = data.signedUrl
    return 'opened'
  } catch (error) {
    console.error('[docs] Could not open ID proof:', error)
    tab.close()
    return 'error'
  }
}
