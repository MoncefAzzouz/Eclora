'use client';

import Link from 'next/link';
import { getImageProps } from 'next/image';
import { useEffect, useRef, useState, type ComponentProps } from 'react';
import type { Product } from '@/data/products';
import { canOptimizeImage, PRODUCT_MAIN_SIZES, storeImageSource } from '@/lib/shop/image-source';

const prepared = new Map<string, number>();
const photos = new Map<string, HTMLImageElement>();

/** Prepare the chosen product, rather than prefetching every card in a row. */
export default function ProductLink({ product, children, ...props }: Omit<ComponentProps<typeof Link>, 'href' | 'prefetch'> & { product: Pick<Product, 'id' | 'slug' | 'image'> }) {
  const [intent, setIntent] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const href = `/product/${product.slug ?? product.id}`;
  const prepare = () => {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (connection?.saveData || ['slow-2g', '2g'].includes(connection?.effectiveType ?? '')) return;
    // Link's explicit true prepares the complete dynamic route in this Next
    // version; router.prefetch's default only prepares the loading boundary.
    setIntent(true);
    if (Date.now() - (prepared.get(href) ?? 0) < 30_000) return;
    if (prepared.size > 40) prepared.clear();
    prepared.set(href, Date.now());
    const src = storeImageSource(product.image);
    if (!src || photos.has(src)) return;
    const { props: image } = getImageProps({ src, alt: '', fill: true, sizes: PRODUCT_MAIN_SIZES, quality: 75, unoptimized: !canOptimizeImage(src) });
    const photo = new window.Image();
    photos.set(src, photo);
    photo.onload = photo.onerror = () => { photos.delete(src); };
    photo.fetchPriority = 'high';
    if (image.sizes) photo.sizes = image.sizes;
    if (image.srcSet) photo.srcset = image.srcSet;
    photo.src = image.src;
  };
  const cancel = () => { clearTimeout(timer.current); };
  return <Link {...props} href={href} prefetch={intent}
    onPointerEnter={(event) => { props.onPointerEnter?.(event); if (event.pointerType === 'mouse') { cancel(); timer.current = setTimeout(prepare, 100); } }}
    onPointerLeave={(event) => { cancel(); props.onPointerLeave?.(event); }}
    onFocus={(event) => { prepare(); props.onFocus?.(event); }}
    onTouchStart={(event) => { prepare(); props.onTouchStart?.(event); }}
  >{children}</Link>;
}
