export interface Reductions {
  enabled: boolean;
  percentage: number;
  allowPromoCodes: boolean;
  stopdeskThreshold: number;
  homeThreshold: number;
}

export const defaultReductions: Reductions = {
  enabled: false, percentage: 10, allowPromoCodes: false,
  stopdeskThreshold: 9000, homeThreshold: 13500,
};

export function shippingThreshold(settings: Reductions | undefined, type: 'HOME' | 'STOPDESK') {
  const offer = settings ?? defaultReductions;
  return type === 'HOME' ? offer.homeThreshold : offer.stopdeskThreshold;
}
