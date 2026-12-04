'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, type ProductPage, type ProductPageQuery } from './api';

/** Keep filters mounted while loading and cancel superseded searches. */
export function useProductPage({ page = 1, limit = 25, q = '', categoryId = '', brandId = '', status = '', stock = '' }: ProductPageQuery) {
  const [data, setData] = useState<ProductPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision((value) => value + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(null);
    api.products.page({ page, limit, q, categoryId, brandId, status, stock }, controller.signal).then((result) => {
      if (!controller.signal.aborted) setData(result);
    }).catch((error) => {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Chargement impossible');
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [page, limit, q, categoryId, brandId, status, stock, revision]);
  return { data, error, loading, reload };
}
