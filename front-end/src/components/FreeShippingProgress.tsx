'use client';

import { formatDA } from '@/lib/shop/api';
import { useCart } from '@/lib/shop/cart';

export default function FreeShippingProgress({ subtotal }: { subtotal: number }) {
  const { reductions } = useCart();
  if (!reductions) return null;
  const offers = [
    { key: 'STOPDESK', label: 'au bureau', threshold: reductions.stopdeskThreshold },
    { key: 'HOME', label: 'à domicile', threshold: reductions.homeThreshold },
  ].filter(offer => offer.threshold > 0);
  if (!offers.length) return null;
  return <div className="space-y-4 bg-[#fff5ef] p-4 text-xs" aria-live="polite">
    {offers.map(({ key, label, threshold }) => {
      const remaining = Math.max(0, threshold - subtotal);
      return <div key={key}>
        <p className="mb-2 font-semibold leading-relaxed text-black">{remaining > 0 ? <>Plus que <strong>{formatDA(remaining)}</strong> pour bénéficier de la <strong>LIVRAISON GRATUITE {label}</strong> !</> : <strong className="text-[#f05b2a]">Vous bénéficiez de la LIVRAISON GRATUITE {label} !</strong>}</p>
        <div role="progressbar" aria-label={`Livraison gratuite ${label}`} aria-valuemin={0} aria-valuemax={threshold} aria-valuenow={Math.min(subtotal, threshold)} className="h-2 overflow-hidden rounded-full border border-orange-200 bg-white"><div className="h-full bg-[#f05b2a] transition-all duration-300" style={{ width: `${Math.min(100, subtotal / threshold * 100)}%` }} /></div>
      </div>;
    })}
  </div>;
}
