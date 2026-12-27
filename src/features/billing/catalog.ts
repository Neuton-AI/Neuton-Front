export const subscriptionCatalog = {
  free: {
    name: 'Free',
    price: '$0',
    description: '5 recipes · 10 receipts per month',
    period: 'per shop',
    popular: false,
  },
  solo: {
    name: 'Solo',
    price: '$26.99',
    description: '10 recipes · 25 receipts per month',
    period: '/month',
    popular: true,
  },
  team: {
    name: 'Team',
    price: '$84.99',
    description: '200 recipes · 100 receipts per month',
    period: '/month',
    popular: false,
  },
} as const

export type CatalogPlan = keyof typeof subscriptionCatalog

export const paddleRefundPolicyUrl =
  'https://www.paddle.com/legal/refund-policy'

export const billingTerms = {
  exclusive:
    'In tax-exclusive locations, such as the United States, tax is added to the listed USD price.',
  inclusive:
    'In tax-inclusive locations, such as much of Europe, the listed USD price includes tax.',
  total: 'Checkout shows the final total before payment.',
} as const

export function planPriceLabel(plan: CatalogPlan) {
  const offer = subscriptionCatalog[plan]
  if (plan === 'free') return `${offer.price} ${offer.period}`
  return `${offer.price} USD per month`
}
