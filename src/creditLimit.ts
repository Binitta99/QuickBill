export function getCachedShopCreditLimit(): number | null {
  const shop = localStorage.getItem('shop')
  if (!shop) return null

  const storedLimit = localStorage.getItem(`creditLimit:${shop}`)
  if (storedLimit === null || storedLimit.trim() === '') return null

  const limit = Number(storedLimit)
  return Number.isFinite(limit) && limit >= 0 ? limit : null
}
