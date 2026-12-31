import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

function requiredEnv(name: string, alias?: string): string {
  const value = Deno.env.get(name)?.trim() || (alias ? Deno.env.get(alias)?.trim() : undefined)
  if (!value) throw new Error(`Missing ${name} configuration`)
  return value
}

function toE164(phone: string): string {
  const digits = phone.replace(/\D/g, '')
  if (digits.length === 10) return `+91${digits}`
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`
  throw new Error('Customer phone number must be a valid 10-digit Indian number')
}

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const authorization = request.headers.get('Authorization')
  if (!authorization) return json({ error: 'Sign in as a shop owner to send a reminder.' }, 401)

  let customerId: string
  let shopId: string
  let requestId: string
  try {
    const body = await request.json() as {
      customer_id?: string
      shop_id?: string
      request_id?: string
    }
    customerId = body.customer_id ?? ''
    shopId = body.shop_id ?? ''
    requestId = body.request_id ?? ''
  } catch {
    return json({ error: 'Invalid request body.' }, 400)
  }

  const isUuid = (value: string) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  if (!isUuid(customerId) || !isUuid(shopId) || !isUuid(requestId)) {
    return json({ error: 'A valid customer, shop, and request are required.' }, 400)
  }

  let supabaseUrl: string
  let anonKey: string
  let serviceRoleKey: string
  let accountSid: string
  let authToken: string
  let messagingServiceSid: string
  let contentSid: string
  try {
    supabaseUrl = requiredEnv('SUPABASE_URL')
    anonKey = requiredEnv('SUPABASE_ANON_KEY')
    serviceRoleKey = requiredEnv('SUPABASE_SERVICE_ROLE_KEY')
    accountSid = requiredEnv('TWILIO_ACCOUNT_SID', 'TWILIO_SID')
    authToken = requiredEnv('TWILIO_AUTH_TOKEN', 'TWILIO_TOKEN')
    messagingServiceSid = requiredEnv('TWILIO_MESSAGING_SERVICE_SID')
    contentSid = requiredEnv('TWILIO_CONTENT_SID')
  } catch (error) {
    console.error('[send-credit-reminder-now] Configuration error:', error)
    return json({ error: 'SMS reminder service is not configured.' }, 500)
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
  })
  const { data: { user }, error: userError } = await userClient.auth.getUser()
  if (userError || !user) return json({ error: 'Your session is invalid. Please sign in again.' }, 401)

  const admin = createClient(supabaseUrl, serviceRoleKey)
  const { data: membership, error: membershipError } = await admin
    .from('shop_members')
    .select('role')
    .eq('shop_id', shopId)
    .eq('user_id', user.id)
    .maybeSingle()

  if (membershipError) {
    console.error('[send-credit-reminder-now] Could not verify shop membership:', membershipError.message)
    return json({ error: 'Could not verify shop ownership.' }, 500)
  }
  if (membership?.role !== 'owner') {
    return json({ error: 'Only the shop owner can send an immediate SMS reminder.' }, 403)
  }

  const [{ data: customer, error: customerError }, { data: shop, error: shopError },
    { data: members, error: membersError }] = await Promise.all([
    admin.from('customers')
      .select('id, name, phone, sms_reminder_consent')
      .eq('id', customerId)
      .maybeSingle(),
    admin.from('shops').select('name').eq('id', shopId).maybeSingle(),
    admin.from('shop_members').select('user_id').eq('shop_id', shopId),
  ])

  if (customerError || shopError || membersError) {
    console.error('[send-credit-reminder-now] Could not load reminder details:', {
      customer: customerError?.message,
      shop: shopError?.message,
      members: membersError?.message,
    })
    return json({ error: 'Could not load customer or shop details.' }, 500)
  }
  if (!customer) return json({ error: 'Customer not found.' }, 404)
  if (customer.sms_reminder_consent !== true) {
    return json({ error: 'Enable SMS reminders for this customer first.' }, 409)
  }
  if (!customer.phone) return json({ error: 'This customer has no phone number.' }, 409)

  const shopMemberIds = new Set((members ?? []).map(member => member.user_id))
  const [{ data: bills, error: billsError }, { data: repayments, error: repaymentsError }] = await Promise.all([
    admin.from('bills')
      .select('total, created_at, created_by')
      .eq('customer_id', customerId)
      .eq('payment_mode', 'credit'),
    admin.from('repayments')
      .select('amount, created_at, created_by')
      .eq('customer_id', customerId),
  ])

  if (billsError || repaymentsError) {
    console.error('[send-credit-reminder-now] Could not load credit history:', {
      bills: billsError?.message,
      repayments: repaymentsError?.message,
    })
    return json({ error: 'Could not load the customer credit balance.' }, 500)
  }

  const customerBills = (bills ?? []).filter(bill => shopMemberIds.has(bill.created_by))
  if (customerBills.length === 0) {
    return json({ error: 'This customer has no credit bills for your shop.' }, 404)
  }
  const customerRepayments = (repayments ?? [])
    .filter(repayment => shopMemberIds.has(repayment.created_by))

  const totalCredit = customerBills.reduce((sum, bill) => sum + Number(bill.total), 0)
  const totalRepaid = customerRepayments.reduce((sum, repayment) => sum + Number(repayment.amount), 0)
  const balance = Number((totalCredit - totalRepaid).toFixed(2))
  if (!Number.isFinite(balance) || balance <= 0) {
    return json({ error: 'This customer has no outstanding balance.' }, 409)
  }

  const latestRepayment = customerRepayments.reduce<(typeof customerRepayments)[number] | null>(
    (latest, repayment) => !latest || Date.parse(repayment.created_at) > Date.parse(latest.created_at)
      ? repayment
      : latest,
    null,
  )
  const timerAnchor = latestRepayment
    ? latestRepayment.created_at
    : customerBills.reduce((oldest, bill) =>
      Date.parse(bill.created_at) < Date.parse(oldest.created_at) ? bill : oldest
    ).created_at

  const { data: claimed, error: claimError } = await admin.rpc('claim_credit_sms_manual_reminder', {
    p_request_id: requestId,
    p_customer_id: customerId,
    p_anchor_at: timerAnchor,
  })
  if (claimError) {
    console.error('[send-credit-reminder-now] Could not claim reminder:', claimError.message)
    return json({ error: 'Could not prepare the reminder.' }, 500)
  }
  if (!claimed) {
    return json({ error: 'This send request was already processed.' }, 409)
  }

  try {
    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${btoa(`${accountSid}:${authToken}`)}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          To: toE164(customer.phone),
          MessagingServiceSid: messagingServiceSid,
          ContentSid: contentSid,
          ContentVariables: JSON.stringify({
            1: customer.name,
            2: shop?.name ?? 'our shop',
            3: `Rs. ${balance.toFixed(2)}`,
          }),
        }),
      },
    )

    if (!response.ok) throw new Error(`Twilio request failed (${response.status})`)
    const result = await response.json() as { sid?: string }
    if (!result.sid) throw new Error('Twilio response did not include a message ID')

    const { error: updateError } = await admin
      .from('credit_sms_manual_reminders')
      .update({
        status: 'sent',
        sent_at: new Date().toISOString(),
        provider_message_id: result.sid,
        error_message: null,
      })
      .eq('customer_id', customerId)
      .eq('request_id', requestId)

    if (updateError) throw new Error('SMS was accepted but its status could not be saved.')
    return json({ message: 'SMS accepted by Twilio.' })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown SMS delivery error'
    const { error: updateError } = await admin
      .from('credit_sms_manual_reminders')
      .update({ status: 'failed', error_message: message })
      .eq('request_id', requestId)
    if (updateError) console.error('[send-credit-reminder-now] Could not record failed send:', updateError.message)
    console.error('[send-credit-reminder-now] SMS send failed:', message)
    return json({ error: 'Twilio did not accept the SMS. Check the function logs.' }, 502)
  }
})
