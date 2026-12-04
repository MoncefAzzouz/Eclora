/** Keep image display and navigation preloads on exactly the same URL. */
export function storeImageSource(src: string) {
  return src.replace(/^https?:\/\/(?:www\.)?ecloraalgerie\.com(?=\/uploads\/)/i, '');
}

export function canOptimizeImage(src: string) {
  if (/\.svg(?:[?#]|$)/i.test(src)) return false;
  return (src.startsWith('/') && !src.startsWith('//')) || src.startsWith('https://images.unsplash.com/');
}

export const PRODUCT_MAIN_SIZES = '(min-width: 1440px) 640px, (min-width: 1024px) 45vw, (min-width: 640px) calc(100vw - 176px), calc(100vw - 80px)';
