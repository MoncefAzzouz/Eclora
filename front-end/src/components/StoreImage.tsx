import Image, { type ImageProps } from 'next/image';
import { canOptimizeImage, storeImageSource } from '@/lib/shop/image-source';

/** Resize local/R2 artwork without allowing arbitrary external optimizer hosts. */
export default function StoreImage({ src, alt, unoptimized, ...props }: Omit<ImageProps, 'src'> & { src: string }) {
  const source = storeImageSource(src);
  if (!source) return null;
  const canOptimize = canOptimizeImage(source);
  return <Image {...props} alt={alt} src={source} unoptimized={unoptimized ?? !canOptimize} />;
}
