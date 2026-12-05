'use client';

import Link from 'next/link';
import { useAllBrands } from '@/lib/shop/catalog';
import ViewportImage from '@/components/ViewportImage';

const BRAND_SLUGS = ['morfose', 'morfose-pro', 'gracias', 'marigold'];

export default function OfficialDistributors() {
  const all = useAllBrands();
  const brands = BRAND_SLUGS.flatMap(slug => {
    const brand = all.find(brand => brand.slug === slug);
    return brand ? [brand] : [];
  });
  if (!brands.length) return null;

  return <section aria-labelledby="official-distributors-title" className="mx-auto mt-10 max-w-[1440px] px-4 sm:mt-14 sm:px-6 lg:px-8">
    <div className="border-y border-gray-200 py-8 sm:py-12">
      <h2 id="official-distributors-title" className="text-center text-xl font-black tracking-tight text-black sm:text-[28px]">Distributeur officiel des marques</h2>
      <div className="mx-auto mt-7 flex max-w-6xl flex-wrap items-center justify-center gap-4 sm:mt-9 sm:gap-8">
        {brands.map(brand => <Link key={brand.id} href={`/marques/${brand.slug}`} aria-label={brand.name} className="relative flex h-44 w-[calc((100%_-_1rem)/2)] min-w-0 items-center justify-center rounded-xl p-1 transition-opacity hover:opacity-70 focus-visible:outline-2 focus-visible:outline-[#f05b2a] sm:h-56 sm:w-[calc((100%_-_6rem)/4)] sm:p-2">
          {brand.logoUrl ? <span className="relative block h-full w-full"><ViewportImage src={brand.logoUrl} alt={brand.name} fill sizes="(min-width: 1024px) 280px, (min-width: 640px) 190px, 170px" className="object-contain" /></span> : <span className="text-center text-lg font-bold uppercase">{brand.name}</span>}
        </Link>)}
      </div>
    </div>
  </section>;
}
