'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import ViewportImage from '@/components/ViewportImage';
import ProductLink from '@/components/ProductLink';
import { ChevronLeft, ChevronRight, Heart, Star } from 'lucide-react';
import { Product } from '@/data/products';
import { useVisibleAutoplay } from '@/lib/useVisibleAutoplay';

interface ProductCarouselProps {
  title: string;
  products: Product[];
  wishlist: string[];
  onToggleWishlist: (productId: string) => void;
  onOpenQuickView: (product: Product) => void;
  /** Where "Voir tout" leads; the button is hidden without it. */
  seeAllHref?: string;
}

export default function ProductCarousel({
  title,
  products,
  wishlist,
  onToggleWishlist,
  seeAllHref,
}: ProductCarouselProps) {
  const carouselRef = useRef<HTMLDivElement>(null);
  const [showLeftArrow, setShowLeftArrow] = useState(false);
  const [showRightArrow, setShowRightArrow] = useState(true);
  const [isAutoPlayPaused, setIsAutoPlayPaused] = useState(false);
  const canAnimate = useVisibleAutoplay(carouselRef);

  useEffect(() => {
    if (isAutoPlayPaused || !canAnimate) return;

    const interval = window.setInterval(() => {
      const carousel = carouselRef.current;
      if (!carousel || carousel.scrollWidth <= carousel.clientWidth) return;

      const isAtEnd = carousel.scrollLeft >= carousel.scrollWidth - carousel.clientWidth - 12;
      const firstCard = carousel.firstElementChild as HTMLElement | null;
      const gap = Number.parseFloat(window.getComputedStyle(carousel).columnGap) || 0;
      const step = (firstCard?.offsetWidth ?? 240) + gap;
      carousel.scrollTo({
        left: isAtEnd ? 0 : carousel.scrollLeft + step,
        behavior: 'smooth',
      });
    }, 3000);

    return () => window.clearInterval(interval);
  }, [isAutoPlayPaused, canAnimate, products.length]);

  const handleScroll = useCallback(() => {
    if (carouselRef.current) {
      const { scrollLeft, scrollWidth, clientWidth } = carouselRef.current;
      setShowLeftArrow(scrollLeft > 10);
      setShowRightArrow(scrollLeft < scrollWidth - clientWidth - 10);
    }
  }, []);

  useEffect(() => {
    const element = carouselRef.current;
    if (!element) return;
    const observer = new ResizeObserver(handleScroll);
    observer.observe(element);
    handleScroll();
    return () => observer.disconnect();
  }, [handleScroll, products.length]);

  const scroll = (direction: 'left' | 'right') => {
    if (carouselRef.current) {
      const firstCard = carouselRef.current.firstElementChild as HTMLElement | null;
      const gap = Number.parseFloat(window.getComputedStyle(carouselRef.current).columnGap) || 0;
      const step = (firstCard?.offsetWidth ?? 240) + gap;
      const scrollAmount = direction === 'left' ? -step : step;
      carouselRef.current.scrollBy({ left: scrollAmount, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    }
  };

  return (
    <section className="mx-auto mt-10 max-w-[1440px] px-4 sm:mt-14 sm:px-6 lg:px-8">
      {/* Section Header */}
      <div className="mb-4 flex items-center justify-between gap-3 sm:mb-5">
        <h2 className="font-sans text-xl font-black tracking-tight text-black sm:text-[28px] sm:leading-tight">
          {title}
        </h2>
        {seeAllHref && (
          <Link href={seeAllHref} className="flex-shrink-0 rounded-lg border border-gray-300 px-4 py-1.5 text-xs font-bold text-black transition-colors hover:border-black sm:text-sm">
            Voir tout
          </Link>
        )}
      </div>

      {/* Carousel Container with Arrows */}
      <div
        className="grid grid-cols-[2rem_minmax(0,1fr)_2rem] items-center gap-2 sm:grid-cols-[2.5rem_minmax(0,1fr)_2.5rem] sm:gap-3"
        onMouseEnter={() => setIsAutoPlayPaused(true)}
        onMouseLeave={() => setIsAutoPlayPaused(false)}
        onFocusCapture={() => setIsAutoPlayPaused(true)}
        onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsAutoPlayPaused(false); }}
      >
        <button
          type="button"
          onClick={() => scroll('left')}
          disabled={!showLeftArrow}
          className="col-start-1 row-start-1 flex h-8 w-8 items-center justify-center rounded-full border border-gray-200 bg-white text-black shadow-sm transition-opacity disabled:cursor-default disabled:opacity-25 sm:h-10 sm:w-10"
          aria-label="Produits précédents"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={() => scroll('right')}
          disabled={!showRightArrow}
          className="col-start-3 row-start-1 flex h-8 w-8 items-center justify-center rounded-full bg-black text-white shadow-sm transition-opacity disabled:cursor-default disabled:opacity-25 sm:h-10 sm:w-10"
          aria-label="Produits suivants"
        >
          <ChevronRight className="h-5 w-5" />
        </button>

        {/* Scrollable Track */}
        <div
          ref={carouselRef}
          data-product-track
          onScroll={handleScroll}
          className="no-scrollbar col-start-2 row-start-1 flex min-w-0 snap-x snap-mandatory gap-2 overflow-x-auto pb-5 pt-1 sm:gap-4"
        >
          {products.map((product) => {
            const isWishlisted = wishlist.includes(product.id);

            return (
              <div
                key={product.id}
                className="group/card relative flex min-w-0 w-[calc((100%-0.5rem)/2)] flex-none snap-start flex-col justify-between rounded-lg border border-gray-300 bg-white p-2 transition-colors hover:border-gray-400 sm:w-[calc((100%-1rem)/2)] sm:p-3 md:w-[calc((100%-2rem)/3)] lg:w-[calc((100%-4rem)/5)]"
              >
                <div>
                  {/* Top Badges & Wishlist Button */}
                  <div className="mb-1 flex items-center justify-between">
                    {product.badge ? (
                      <span className="rounded bg-black px-2 py-1 text-[10px] font-bold tracking-tight text-white sm:text-[11px]">
                        {product.badge}
                      </span>
                    ) : (
                      <div />
                    )}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleWishlist(product.id);
                      }}
                      className="z-10 rounded-full p-1 transition-colors hover:bg-gray-100 text-black"
                      aria-label="Wishlist toggle"
                    >
                      <Heart
                        className={`h-5 w-5 ${
                          isWishlisted ? 'fill-[#d80075] text-[#d80075]' : 'text-black stroke-[1.5]'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Product Image Link */}
                  <ProductLink
                    product={product}
                    className="relative my-1.5 flex h-[150px] w-full cursor-pointer items-center justify-center overflow-hidden bg-white sm:h-[210px]"
                  >
                    <ViewportImage
                      src={product.image}
                      alt={product.title}
                      fill
                      sizes="(min-width: 768px) 280px, (min-width: 640px) 255px, calc((100vw - 128px) / 2)"
                      quality={65}
                      className="h-full w-full scale-[1.3] object-contain transition-transform duration-300 group-hover/card:scale-[1.36]"
                    />
                  </ProductLink>

                  {/* Product Info */}
                  <div className="mt-2">
                    <div className="break-words text-[11px] font-black uppercase tracking-wide text-black sm:text-xs">
                      {product.brand}
                    </div>
                    <ProductLink
                      product={product}
                      className="mt-1 block min-h-[34px] cursor-pointer line-clamp-2 text-[12px] font-medium leading-[1.4] text-gray-900 hover:underline sm:text-[13px]"
                    >
                      {product.title}
                    </ProductLink>
                    {product.volume && (
                      <div className="mt-0.5 text-[11px] text-gray-500 sm:text-xs">{product.volume}</div>
                    )}

                    {/* Price Display */}
                    <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="text-base font-extrabold text-black sm:text-lg">
                        {product.price}
                      </span>
                      {product.originalPrice && (
                        <span className="text-[10px] text-gray-400 line-through sm:text-[11px]">
                          {product.originalPrice}
                        </span>
                      )}
                    </div>

                    {/* Rating & Reviews */}
                    <div className="mt-1 flex flex-wrap items-center gap-1 text-xs">
                      <div className="flex text-black">
                        {[...Array(5)].map((_, i) => (
                          <Star key={i} className="h-3 w-3 fill-black text-black sm:h-3.5 sm:w-3.5" />
                        ))}
                      </div>
                      <span className="text-[10px] font-normal text-gray-500 sm:text-[11px]">
                        {product.reviewsCount} avis
                      </span>
                    </div>

                    {/* Format / Shade info tag */}
                    {product.shadeInfo && (
                      <div className="mt-1 text-[10px] font-medium text-gray-500 sm:text-[11px]">
                        {product.shadeInfo}
                      </div>
                    )}
                    {product.tags && product.tags.length > 0 && (
                      <div className="mt-0.5 text-[10px] text-gray-500 sm:text-[11px]">
                        {product.tags.join(', ')}
                      </div>
                    )}
                  </div>
                </div>

                {/* CTA Action Button */}
                <div className="mt-3 pt-1.5">
                  <ProductLink
                    product={product}
                    className="block w-full rounded-lg border-2 border-black py-2 text-center text-xs font-bold text-black transition-colors hover:bg-black hover:text-white sm:text-sm"
                  >
                    Découvrir
                  </ProductLink>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
