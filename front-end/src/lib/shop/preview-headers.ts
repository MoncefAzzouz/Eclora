import 'server-only';
import { cookies } from 'next/headers';

/** Forward only the signed preview cookie to the internal storefront API. */
export async function previewHeaders(): Promise<{ Cookie: string }> {
  const token = (await cookies()).get('eclora-storefront-preview')?.value;
  return { Cookie: token ? `eclora-storefront-preview=${encodeURIComponent(token)}` : '' };
}
