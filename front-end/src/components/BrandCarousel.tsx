'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useAllBrands } from '@/lib/shop/catalog';
import type { ApiBrand } from '@/lib/shop/api';
import { useVisibleAutoplay } from '@/lib/useVisibleAutoplay';
import ViewportImage from '@/components/ViewportImage';

const cardClass = 'relative flex h-32 w-[calc((100%-1rem)/2)] flex-none snap-start items-center justify-center rounded-2xl border border-gray-200 bg-white p-5 sm:h-36 sm:w-[calc((100%-2rem)/3)] lg:w-[calc((100%-5rem)/6)]';

export default function BrandCarousel() {
  const brands = useAllBrands();
  return brands.length ? <BrandTrack brands={brands} /> : null;
}

function BrandTrack({ brands }: { brands: ApiBrand[] }) {
  const track = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(6);
  const [page, setPage] = useState(0);
  const [paused, setPaused] = useState(false);
  const visible = useVisibleAutoplay(track);
  const pages = Math.ceil(brands.length / columns);
  const padding = (columns - brands.length % columns) % columns;

  useEffect(() => {
    const element = track.current;
    if (!element) return;
    const resize = () => {
      const first = element.firstElementChild as HTMLElement | null;
      const gap = parseFloat(getComputedStyle(element).columnGap) || 16;
      if (!first) return;
      setColumns(Math.max(1, Math.round((element.clientWidth + gap) / (first.offsetWidth + gap))));
      element.scrollTo({ left: 0, behavior: 'instant' });
      setPage(0);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    resize();
    return () => observer.disconnect();
  }, [brands.length]);

  const go = (target: number) => {
    const element = track.current;
    if (!element) return;
    const gap = parseFloat(getComputedStyle(element).columnGap) || 16;
    element.scrollTo({ left: target * (element.clientWidth + gap), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  };

  useEffect(() => {
    if (!visible || paused || pages < 2) return;
    const timer = window.setInterval(() => {
      const element = track.current;
      if (!element) return;
      const gap = parseFloat(getComputedStyle(element).columnGap) || 16;
      const current = Math.round(element.scrollLeft / (element.clientWidth + gap));
      element.scrollTo({ left: (current + 1) * (element.clientWidth + gap), behavior: 'smooth' });
    }, 6000);
    return () => window.clearInterval(timer);
  }, [visible, paused, pages]);

  return <section aria-label="Nos marques" aria-roledescription="carrousel" className="mx-auto mt-10 max-w-[1440px] px-4 sm:mt-14 sm:px-6 lg:px-8" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocusCapture={() => setPaused(true)} onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPaused(false); }}>
    <div className="mb-5 flex items-center justify-between gap-3">
      <h2 className="text-xl font-black tracking-tight sm:text-[28px]">Nos marques</h2>
      <Link href="/marques" className="shrink-0 rounded-lg border border-gray-300 px-4 py-1.5 text-xs font-bold hover:border-black sm:text-sm">Voir toutes les marques</Link>
    </div>
    <div className="relative">
    <div ref={track} data-brand-track onScroll={() => {
      const element = track.current;
      if (!element) return;
      const step = element.clientWidth + (parseFloat(getComputedStyle(element).columnGap) || 16);
      if (pages > 1 && element.scrollLeft >= pages * step - 1) {
        element.scrollTo({ left: 0, behavior: 'instant' }); setPage(0);
      } else setPage(Math.round(element.scrollLeft / step) % pages);
    }} className="no-scrollbar flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2">
      {brands.map(brand => <Link key={brand.id} data-brand-id={brand.id} href={`/marques/${brand.slug}`} aria-label={brand.name} className={`${cardClass} transition-colors hover:border-[#f05b2a] focus-visible:outline-2 focus-visible:outline-[#f05b2a]`}>
        {brand.logoUrl ? <span className="relative block h-full w-full"><ViewportImage src={brand.logoUrl} alt={brand.name} fill sizes="(min-width: 1024px) 180px, (min-width: 640px) 240px, 180px" className="object-contain" /></span> : <span className="text-center text-lg font-bold uppercase tracking-wide">{brand.name}</span>}
      </Link>)}
      {Array.from({ length: padding }, (_, i) => <span key={`space-${i}`} aria-hidden="true" className={`${cardClass} invisible`} />)}
      {pages > 1 && brands.slice(0, columns).map(brand => <div key={`repeat-${brand.id}`} aria-hidden="true" className={cardClass}>
        {brand.logoUrl ? <span className="relative block h-full w-full"><ViewportImage src={brand.logoUrl} alt="" fill sizes="180px" className="object-contain" /></span> : <span className="text-center text-lg font-bold uppercase tracking-wide">{brand.name}</span>}
      </div>)}
    </div>
    {pages > 1 && <>
      <button type="button" onClick={() => go((page - 1 + pages) % pages)} aria-label="Marques précédentes" className="absolute -left-3 top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-gray-200 bg-white/95 shadow-md hover:border-black sm:-left-5"><ChevronLeft className="h-5 w-5" /></button>
      <button type="button" onClick={() => go(page + 1)} aria-label="Marques suivantes" className="absolute -right-3 top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black text-white shadow-md sm:-right-5"><ChevronRight className="h-5 w-5" /></button>
    </>}
    </div>
    {pages > 1 && <p className="mt-3 text-center text-xs font-semibold text-gray-500">{page + 1} / {pages}</p>}
  </section>;
}
