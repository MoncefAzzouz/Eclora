'use client';

import React, { Suspense } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import ShopShell from '@/components/ShopShell';
import ShopPage from '@/components/ShopPage';
import { useCategories } from '@/lib/shop/catalog';

function CategoryListing() {
  const { category: slug } = useParams<{ category: string }>();
  const sub = useSearchParams().get('sub') ?? undefined;
  const categories = useCategories();
  const category = categories.find((c) => c.slug === slug);
  const allProducts = slug === 'tous-les-produits';
  const subcategory = category?.subcategories.find((s) => s.slug === sub);

  const chips = allProducts
    ? categories.map((c) => ({ label: c.name, href: `/shop/${c.slug}`, active: false }))
    : category
    ? [
        { label: 'Tout voir', href: `/shop/${slug}`, active: !sub },
        ...category.subcategories.map((s) => ({ label: s.name, href: `/shop/${slug}?sub=${s.slug}`, active: s.slug === sub })),
      ]
    : [];

  return (
    <ShopPage
      title={allProducts ? 'Tous les produits' : subcategory?.name ?? category?.name ?? ''}
      eyebrow={subcategory ? category?.name : undefined}
      description={subcategory ? undefined : category?.description}
      breadcrumbs={[
        { label: 'Accueil', href: '/' },
        ...(allProducts ? [{ label: 'Tous les produits' }] : []),
        ...(category ? [{ label: category.name, href: subcategory ? `/shop/${slug}` : undefined }] : []),
        ...(subcategory ? [{ label: subcategory.name }] : []),
      ]}
      query={allProducts ? {} : { category: slug, subcategory: sub }}
      chips={chips}
      emptyMessage={allProducts ? 'Les produits arrivent bientôt.' : 'Les produits de cette catégorie arrivent bientôt.'}
    />
  );
}

export default function ShopCategoryPage() {
  return (
    <ShopShell>
      <Suspense fallback={<p className="px-4 py-16 text-center text-sm text-gray-500">Chargement...</p>}>
        <CategoryListing />
      </Suspense>
    </ShopShell>
  );
}
