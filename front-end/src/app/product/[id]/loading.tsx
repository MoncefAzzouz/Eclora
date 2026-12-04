import ShopShell from '@/components/ShopShell';

export default function ProductLoading() {
  return <ShopShell><div role="status" aria-label="Chargement du produit" className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8">
    <span className="sr-only">Chargement du produit…</span>
    <div aria-hidden="true" className="motion-safe:animate-pulse">
      <div className="mb-6 h-4 w-64 rounded bg-neutral-100" />
      <div className="grid gap-8 lg:grid-cols-12 lg:gap-12">
        <div className="h-[420px] rounded-2xl bg-neutral-100 sm:h-[528px] lg:col-span-7" />
        <div className="space-y-5 py-2 lg:col-span-5">
          <div className="h-3 w-24 rounded bg-neutral-100" />
          <div className="h-7 w-full rounded bg-neutral-100" /><div className="h-7 w-3/4 rounded bg-neutral-100" />
          <div className="h-5 w-32 rounded bg-neutral-100" /><div className="h-10 w-36 rounded bg-neutral-100" />
          <div className="h-14 w-full rounded-xl bg-neutral-100" />
        </div>
      </div>
    </div>
  </div></ShopShell>;
}
