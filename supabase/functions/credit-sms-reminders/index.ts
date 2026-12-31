import { createClient } from 'npm:@supabase/supabase-js@2'

type ReminderCandidate = {
  customer_id: string
  customer_name: string
  customer_phone: string
  shop_name: string
  balance: number | string
  anchor_at: string
}

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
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

async function sendReminder(
  customer: ReminderCandidate,
  accountSid: string,
  authToken: string,
  messagingServiceSid: string,
  contentSid: string,
): Promise<string> {
  const response = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`,
    {
      method: 'POST',
      headers: {
        Authorization: `Basic ${btoa(`${accountSid}:${authToken}`)}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        To: toE164(customer.customer_phone),
        MessagingServiceSid: messagingServiceSid,
        ContentSid: contentSid,
        ContentVariables: JSON.stringify({
          1: customer.customer_name,
          2: customer.shop_name,
          3: `Rs. ${Number(customer.balance).toFixed(2)}`,
        }),
      }),
    },
  )

  if (!response.ok) throw new Error(`Twilio request failed (${response.status})`)

  const result = await response.json() as { sid?: string }
  if (!result.sid) throw new Error('Twilio response did not include a message ID')
  return result.sid
}

Deno.serve(async request => {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const cronSecret = Deno.env.get('CREDIT_SMS_CRON_SECRET')?.trim()
    || Deno.env.get('CRON_SECRET')?.trim()
  if (!cronSecret || request.headers.get('x-quickbill-cron-secret') !== cronSecret) {
    return json({ error: 'Unauthorized' }, 401)
  }

  let accountSid: string
  let authToken: string
  let messagingServiceSid: string
  let contentSid: string
  let supabaseUrl: string
  let serviceRoleKey: string
  try {
    accountSid = requiredEnv('TWILIO_ACCOUNT_SID', 'TWILIO_SID')
    authToken = requiredEnv('TWILIO_AUTH_TOKEN', 'TWILIO_TOKEN')
    messagingServiceSid = requiredEnv('TWILIO_MESSAGING_SERVICE_SID')
    contentSid = requiredEnv('TWILIO_CONTENT_SID')
    supabaseUrl = requiredEnv('SUPABASE_URL')
    serviceRoleKey = requiredEnv('SUPABASE_SERVICE_ROLE_KEY')
  } catch (error) {
    console.error('[credit-sms] Configuration error:', error)
    return json({ error: 'SMS reminder service is not configured' }, 500)
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey)
  const { data: candidates, error: candidatesError } =
    await supabase.rpc('credit_sms_reminder_candidates')
  if (candidatesError) {
    console.error('[credit-sms] Could not load reminder candidates:', candidatesError.message)
    return json({ error: 'Could not load reminder candidates' }, 500)
  }

  let sent = 0
  let failed = 0
  let skipped = 0

  for (const customer of candidates as ReminderCandidate[]) {
    const { data: claimed, error: claimError } = await supabase.rpc('claim_credit_sms_reminder', {
      p_customer_id: customer.customer_id,
      p_anchor_at: customer.anchor_at,
    })

    if (claimError) {
      console.error('[credit-sms] Could not claim a reminder:', claimError.message)
      failed++
      continue
    }
    if (!claimed) {
      skipped++
      continue
    }

    try {
      const messageId = await sendReminder(
        customer, accountSid, authToken, messagingServiceSid, contentSid,
      )
      const { error: updateError } = await supabase
        .from('credit_sms_reminders')
        .update({
          status: 'sent',
          sent_at: new Date().toISOString(),
          provider_message_id: messageId,
          error_message: null,
        })
        .eq('customer_id', customer.customer_id)
        .eq('anchor_at', customer.anchor_at)

      if (updateError) throw new Error('SMS was sent but its status could not be saved')
      sent++
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown SMS delivery error'
      const { error: updateError } = await supabase
        .from('credit_sms_reminders')
        .update({ status: 'failed', error_message: message })
        .eq('customer_id', customer.customer_id)
        .eq('anchor_at', customer.anchor_at)

      if (updateError) console.error('[credit-sms] Could not record a failed reminder:', updateError.message)
      console.error('[credit-sms] Reminder delivery failed:', message)
      failed++
    }
  }

  return json({ sent, failed, skipped }, failed ? 500 : 200)
})
