import { useEffect, useState } from 'react'
import QRCode from 'qrcode'

export default function UpiQr({ paise }: { paise: number }) {
  const [src, setSrc] = useState('')
  const [error, setError] = useState('')
  const upi = localStorage.getItem('upiId')?.trim() ?? ''
  const shop = localStorage.getItem('shopName')?.trim() || 'Shop'

  useEffect(() => {
    let cancelled = false
    setSrc('')
    setError('')
    if (!upi || paise <= 0) return

    const link = `upi://pay?pa=${upi}&pn=${encodeURIComponent(shop)}&am=${(paise / 100).toFixed(2)}&cu=INR`
    QRCode.toDataURL(link, { width: 200 })
      .then(value => { if (!cancelled) setSrc(value) })
      .catch((e: Error) => { if (!cancelled) setError(e.message) })

    return () => { cancelled = true }
  }, [upi, shop, paise])

  if (!upi) return <p><strong>QR: no UPI ID found. Log out and sign in again.</strong></p>
  if (paise <= 0) return <p>QR: the total is zero.</p>
  if (error) return <p>QR error: {error}</p>
  if (!src) return <p>Creating QR…</p>

  return (
    <p className="upi-qr">
      <img src={src} width={200} height={200} alt="UPI payment QR code" />
      <br />
      <span>Scan to pay {upi}</span>
    </p>
  )
}