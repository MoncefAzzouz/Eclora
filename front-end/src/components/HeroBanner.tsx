'use client';

import React, { useEffect, useRef, useState } from 'react';
import StoreImage from '@/components/StoreImage';
import Link from 'next/link';
import type { ApiBanner } from '@/lib/shop/api';
import { getImageProps } from 'next/image';
import { canOptimizeImage, storeImageSource } from '@/lib/shop/image-source';
import { useVisibleAutoplay } from '@/lib/useVisibleAutoplay';

interface HeroBannerProps {
  /** Active hero banners managed in the admin. */
  banners?: ApiBanner[];
}

const FALLBACK_BANNERS: ApiBanner[] = [
  {
    id: 'fallback-hero-1',
    title: 'Beauty, in every form.',
    buttonText: '',
    imageUrl: '/images/2.png',
    link: '/shop/maquillage',
  },
  {
    id: 'fallback-hero-2',
    title: 'Une nouvelle saison beauté',
    buttonText: '',
    imageUrl: '/images/3.png',
    link: '/shop/nouveautes',
  },
];

export default function HeroBanner({ banners }: HeroBannerProps) {
  const root = useRef<HTMLElement>(null);
  const canAnimate = useVisibleAutoplay(root);
  const slides = banners?.length ? banners : FALLBACK_BANNERS;
  const [activeIndex, setActiveIndex] = useState(0);
  const currentIndex = activeIndex % slides.length;
  const banner = slides[currentIndex]!;
  const buttonText = banner.buttonText.trim() || 'Découvrir';
  const mobileSrc = banner.mobileImageUrl ? storeImageSource(banner.mobileImageUrl) : undefined;
  const mobileImage = mobileSrc ? getImageProps({
    src: mobileSrc, alt: banner.title, fill: true,
    sizes: 'calc(100vw - 24px)', quality: 75,
    unoptimized: !canOptimizeImage(mobileSrc),
  }).props : undefined;

  useEffect(() => {
    if (slides.length < 2 || !canAnimate) return;
    const timer = window.setInterval(() => setActiveIndex((current) => (current + 1) % slides.length), 5500);
    return () => window.clearInterval(timer);
  }, [slides.length, canAnimate]);

  const artwork = (
    <picture>
      {mobileImage && <source media="(max-width: 639px)" srcSet={mobileImage.srcSet ?? mobileImage.src} sizes={mobileImage.sizes} />}
      <StoreImage
        key={banner.id}
        src={banner.imageUrl}
        alt={banner.title}
        fill
        loading="eager"
        fetchPriority={currentIndex === 0 ? 'high' : 'auto'}
        sizes="(max-width: 639px) calc(100vw - 24px), (max-width: 1440px) 100vw, 1376px"
        quality={75}
        className="object-contain object-center sm:object-cover"
      />
    </picture>
  );

  return (
    <section ref={root} aria-label="Bannières d’accueil" className="relative w-full max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 mt-3 sm:mt-6">
      <div className={`relative isolate ${mobileSrc ? 'aspect-[9/10]' : 'aspect-[2172/724]'} overflow-hidden rounded-2xl bg-neutral-100 shadow-[0_24px_70px_rgba(0,0,0,0.22)] sm:aspect-[2172/724] sm:rounded-3xl`}>
        {banner.link ? (
          <Link href={banner.link} aria-label={buttonText} className="group absolute inset-0 block focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white">
            {artwork}
            <span className="absolute inset-x-4 bottom-8 inline-flex items-center justify-center gap-2 rounded-full bg-[#f05b2a] px-5 py-3 text-sm font-extrabold text-white shadow-sm transition-colors group-hover:bg-[#d94b1f] sm:inset-x-auto sm:top-3/4 sm:bottom-auto sm:left-8 sm:min-w-44 sm:-translate-y-1/2 sm:px-7 sm:py-3.5 lg:left-12">
              {buttonText}
              <span aria-hidden="true">→</span>
            </span>
          </Link>
        ) : artwork}

        {slides.length > 1 && (
          <div className="absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 gap-2 sm:bottom-4" aria-label="Choisir une bannière">
            {slides.map((slide, index) => (
              <button
                key={slide.id}
                type="button"
                onClick={() => setActiveIndex(index)}
                aria-label={`Afficher la bannière ${index + 1}`}
                aria-current={index === currentIndex}
                className={`h-2 rounded-full shadow-sm transition-all ${index === currentIndex ? 'w-7 bg-white' : 'w-2 bg-white/55 hover:bg-white/80'}`}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
