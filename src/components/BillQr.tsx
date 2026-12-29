import { useEffect, useState } from 'react'
import QRCode from 'qrcode'

export default function BillQr({ billId }: { billId: string }) {
  const [src, setSrc] = useState('')

  useEffect(() => {
    QRCode.toDataURL(billId, {
      width: 80,
      margin: 1,
      errorCorrectionLevel: 'M',
    }).then(setSrc)
  }, [billId])

  if (!src) return null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 2 }}>
      <img src={src} width={80} height={80} alt={`QR code for bill ${billId}`} />
      <small style={{
        fontSize: '0.5rem',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        maxWidth: 80,
        display: 'block',
      }}>
        {billId}
      </small>
    </div>
  )
}
