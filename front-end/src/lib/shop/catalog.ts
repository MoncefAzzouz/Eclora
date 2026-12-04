'use client';

// Categories and brands change rarely, and the header, menu and filters all
// need them: fetch once per page load and share the result.
import { createContext, createElement, useContext, useEffect, useState, type ReactNode } from 'react';
import { shopApi, type ApiBrand, type ApiCategory } from './api';
import { publicResource } from '../public-resource';

const categoriesResource = publicResource(() => shopApi.categories());
const brandsResource = publicResource(() => shopApi.brands(true));

interface InitialCatalog {
  categories?: ApiCategory[];
  brands?: ApiBrand[];
}
const CatalogContext = createContext<InitialCatalog>({});

export function CatalogProvider({ categories, brands, children }: InitialCatalog & { children: ReactNode }) {
  useEffect(() => {
    if (categories !== undefined) categoriesResource.seed(categories);
    if (brands !== undefined) brandsResource.seed(brands);
  }, [categories, brands]);
  return createElement(CatalogContext.Provider, { value: { categories, brands } }, children);
}

export const loadCategories = () => categoriesResource.load();
export const loadAllBrands = () => brandsResource.load();

function usePromise<T>(resource: ReturnType<typeof publicResource<T>>, fallback: T, initial?: T): T {
  const [value, setValue] = useState<T>(() => initial ?? resource.peek() ?? fallback);
  useEffect(() => {
    if (initial !== undefined) return;
    let alive = true;
    resource.load().then((v) => alive && setValue(v), () => undefined);
    return () => {
      alive = false;
    };
  }, [resource, initial]);
  return initial ?? value;
}

const NO_CATEGORIES: ApiCategory[] = [];
const NO_BRANDS: ApiBrand[] = [];
export const useCategories = () => usePromise(categoriesResource, NO_CATEGORIES, useContext(CatalogContext).categories);
export const useAllBrands = () => usePromise(brandsResource, NO_BRANDS, useContext(CatalogContext).brands);
