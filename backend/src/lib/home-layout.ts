export function homeLayout(pages: unknown, sectionIds: string[]): string[] {
  const defaults = ['hero', 'dual', 'brands', 'distributors', ...sectionIds.slice(0, 1).map(id => `section:${id}`), 'middle', ...sectionIds.slice(1).map(id => `section:${id}`)];
  const saved = (pages as { homepageOrder?: unknown } | null)?.homepageOrder;
  const order = Array.isArray(saved) ? saved.filter((key): key is string => typeof key === 'string' && defaults.includes(key)) : [];
  return [...new Set([...order, ...defaults])];
}
