// Shared WhatsApp reminder URL builder
// Used by Ledger.tsx and Customers.tsx

export function whatsappReminderUrl(phone: string, name: string, balancePaise: number): string {
  const digits = phone.replace(/\D/g, '')
  const e164 = digits.startsWith('91') && digits.length === 12 ? digits : `91${digits}`
  const amount = (balancePaise / 100).toFixed(2)
  const shopName = localStorage.getItem('shopName') ?? 'our shop'

  // Read UPI numbers saved in Settings (cached locally)
  const upiPhones: { label: string; phone: string }[] = JSON.parse(
    localStorage.getItem('upiPhones') ?? '[]'
  )

  const paymentLines = upiPhones.length > 0
    ? upiPhones.map(u => `  • ${u.label}: ${u.phone}`).join('\n')
    : null

  const message = paymentLines
    ? `Hi ${name},\n\nThis is a payment reminder from ${shopName}.\n\nYou have an outstanding balance of ₹${amount}.\n\nYou can pay by:\n1. Visiting the store\n2. UPI transfer to:\n${paymentLines}\n\nAfter payment, please send us a screenshot as proof.\n\nThank you! 🙏`
    : `Hi ${name},\n\nThis is a payment reminder from ${shopName}.\n\nYou have an outstanding balance of ₹${amount}.\n\nYou can pay by visiting the store or via UPI. After payment, please send us a screenshot as proof.\n\nThank you! 🙏`

  return `https://wa.me/${e164}?text=${encodeURIComponent(message)}`
}
