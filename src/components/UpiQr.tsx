import { useEffect, useState } from 'react'
import QRCode from 'qrcode'

export default function UpiQr({ paise }: { paise: number }) {
  const [src, setSrc] = useState('')
  const [error, setError] = useState('')

  // Read the first UPI number saved in Settings (cached in localStorage)
  const upiPhones: { label: string; phone: string }[] = JSON.parse(
    localStorage.getItem('upiPhones') ?? '[]'
  )
  const upiPhone = upiPhones[0]?.phone?.trim() ?? ''
  const shop = (localStorage.getItem('shopName') || 'Shop').trim()

  useEffect(() => {
    let cancelled = false
    setSrc('')
    setError('')
    if (!upiPhone || paise <= 0) return () => { cancelled = true }

    // UPI deep link using phone number as VPA (Virtual Payment Address)
    const vpa = `${upiPhone}@upi`
    const link = `upi://pay?pa=${encodeURIComponent(vpa)}&pn=${encodeURIComponent(shop)}&am=${(paise / 100).toFixed(2)}&cu=INR`
    QRCode.toDataURL(link, { width: 200 })
      .then(value => { if (!cancelled) setSrc(value) })
      .catch((e: Error) => { if (!cancelled) setError(e.message) })

    return () => { cancelled = true }
  }, [upiPhone, shop, paise])

  if (!upiPhone) return <p><strong>QR: no UPI number saved. Go to Settings → UPI payment numbers.</strong></p>
  if (paise <= 0) return <p>QR: the total is zero.</p>
  if (error) return <p>QR error: {error}</p>
  if (!src) return <p>Creating QR…</p>

  return (
    <p className="upi-qr">
      <img src={src} width={200} height={200} alt="UPI payment QR code" />
      <span>Scan to pay by UPI</span>
    </p>
  )
}
