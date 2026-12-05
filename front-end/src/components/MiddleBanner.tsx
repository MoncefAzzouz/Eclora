'use client';

import Link from 'next/link';
import ViewportImage from '@/components/ViewportImage';
import type { ApiBanner } from '@/lib/shop/api';

/** Only saved, active Promo milieu banners supplied by the public API appear. */
export default function MiddleBanner({ banners = [] }: { banners?: ApiBanner[] }) {
  if (banners.length === 0) return null;

  return (
    <section aria-label="Promotions du milieu de page" className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 mt-6 sm:mt-10">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 sm:gap-5">
        {banners.map(banner => (
          <article key={banner.id} className="group flex flex-col overflow-hidden rounded-xl border border-gray-300 bg-white transition-shadow hover:shadow-sm sm:min-h-[210px] sm:flex-row">
            <div className="relative h-[180px] w-full flex-shrink-0 overflow-hidden bg-neutral-100 sm:h-auto sm:min-h-[210px] sm:w-[45%]">
              <ViewportImage
                src={banner.imageUrl}
                alt={banner.title}
                fill
                sizes="(min-width: 1440px) 305px, (min-width: 768px) 22vw, (min-width: 640px) 43vw, calc(100vw - 32px)"
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              />
            </div>
            <div className="flex w-full flex-col justify-between bg-white p-4 sm:w-[55%] sm:p-5">
              <div>
                <h3 className="mb-2 font-sans text-sm font-black tracking-tight text-black sm:text-base">{banner.title}</h3>
                {banner.description && <p className="whitespace-pre-line text-xs font-semibold leading-snug text-neutral-900 sm:text-[13px]">{banner.description}</p>}
              </div>
              {banner.link && banner.buttonText && (
                <div className="pt-2">
                  <Link href={banner.link} className="block w-full rounded-lg border-2 border-black py-2 text-center text-xs font-extrabold text-black transition-colors hover:bg-black hover:text-white sm:text-sm">{banner.buttonText}</Link>
                </div>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
