import { useEffect, useState } from 'react'
import QRCode from 'qrcode'

export default function UpiQr({ paise }: { paise: number }) {
  const [src, setSrc] = useState('')
  const [error, setError] = useState('')
  const upi = localStorage.getItem('upiId')
  const shop = localStorage.getItem('shopName') || 'Shop'

  useEffect(() => {
    if (!upi || paise <= 0) return
    const link = `upi://pay?pa=${upi}&pn=${encodeURIComponent(shop)}&am=${(paise / 100).toFixed(2)}&cu=INR`
    QRCode.toDataURL(link, { width: 200 })
      .then(setSrc)
      .catch((e: Error) => setError(e.message))
  }, [upi, shop, paise])

  if (!upi) return <p><strong>QR: no UPI ID saved. Log out and sign in again.</strong></p>
  if (paise <= 0) return <p>QR: the total is zero.</p>
  if (error) return <p>QR error: {error}</p>
  if (!src) return <p>Creating QR…</p>

  return (
    <p>
      <img src={src} width={200} height={200} alt="UPI payment QR code" />
      <br />Scan to pay by UPI
    </p>
  )
}