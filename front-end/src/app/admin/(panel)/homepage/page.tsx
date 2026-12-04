'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Plus, Edit2, Trash2, ArrowUp, ArrowDown, X, Check, GripVertical } from 'lucide-react';
import { api } from '@/lib/admin/api';
import { useApi } from '@/lib/admin/useApi';
import { formatDA } from '@/lib/admin/format';
import type { HomeSection } from '@/types/admin';
import { Badge, Button, Card, ConfirmDialog, ErrorState, Field, IconButton, Input, LoadingState, Modal, PageHeader, SearchInput, Thumb, Toggle } from '@/components/admin/ui';
import { useToast } from '@/components/admin/ui/Toast';

type Draft = Omit<HomeSection, 'id' | 'position'> & { id?: string };

export default function HomepagePage() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi(async () => {
    const [sections, products, banners, layout] = await Promise.all([api.homeSections.list(), api.products.list(), api.banners.list(), api.homeSections.layout()]);
    return { sections, products, banners, layout };
  });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pickerQuery, setPickerQuery] = useState('');
  const [toDelete, setToDelete] = useState<HomeSection | null>(null);
  const [busy, setBusy] = useState(false);
  const [layoutDraft, setLayoutDraft] = useState<string[] | null>(null);
  const [dragged, setDragged] = useState<string | null>(null);
  const [layoutBusy, setLayoutBusy] = useState(false);

  const pickable = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    return (data?.products ?? []).filter((p) => p.status === 'ACTIVE' && (!q || p.name.toLowerCase().includes(q)));
  }, [data, pickerQuery]);

  if (loading) return <LoadingState />;
  if (error || !data) return <ErrorState message={error ?? 'Erreur'} onRetry={reload} />;

  const product = (id: string) => data.products.find((p) => p.id === id);

  const act = async (fn: () => Promise<unknown>, msg?: string) => {
    await toast.run(fn, msg);
    setLayoutDraft(null);
    reload();
  };

  const save = async () => {
    if (!draft?.title.trim()) return toast.error('Le titre est obligatoire');
    if (draft.productIds.length < 2) return toast.error('Sélectionnez au moins 2 produits');
    setBusy(true);
    const ok = await toast.run(() => api.homeSections.save({ ...draft, title: draft.title.trim() }), 'Section enregistrée');
    setBusy(false);
    if (ok) {
      setDraft(null);
      setLayoutDraft(null);
      reload();
    }
  };

  const toggleProduct = (id: string) =>
    draft &&
    setDraft({
      ...draft,
      productIds: draft.productIds.includes(id) ? draft.productIds.filter((x) => x !== id) : [...draft.productIds, id],
    });

  const moveProduct = (i: number, dir: -1 | 1) => {
    if (!draft) return;
    const ids = [...draft.productIds];
    [ids[i], ids[i + dir]] = [ids[i + dir]!, ids[i]!];
    setDraft({ ...draft, productIds: ids });
  };

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Page d’accueil"
        description="Composez la page d’accueil : l’ordre des carrousels produits et les produits affichés dans chacun."
        actions={<Button icon={Plus} onClick={() => setDraft({ title: '', productIds: [], isVisible: true })}>Nouveau carrousel</Button>}
      />

      <div className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-3">
          {data.sections.map((s, i) => {
            const missing = s.productIds.filter((id) => product(id)?.status !== 'ACTIVE').length;
            return (
              <Card key={s.id} className={s.isVisible ? '' : 'opacity-70'}>
                <div className="flex items-start gap-3">
                  <div className="flex flex-col">
                    <IconButton label="Monter" icon={ArrowUp} disabled={i === 0} onClick={() => act(() => api.homeSections.move(s.id, -1))} />
                    <IconButton label="Descendre" icon={ArrowDown} disabled={i === data.sections.length - 1} onClick={() => act(() => api.homeSections.move(s.id, 1))} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-black">{s.title}</span>
                      <Badge>{s.productIds.length} produits</Badge>
                      {!s.isVisible && <Badge>Masqué</Badge>}
                      {missing > 0 && <Badge tone="amber">{missing} non visible(s) en boutique</Badge>}
                    </div>
                    <div className="flex gap-2 mt-3 overflow-x-auto no-scrollbar">
                      {s.productIds.map((id) => {
                        const p = product(id);
                        return p ? (
                          <Link key={id} href={`/admin/products/${id}`} title={p.name} className={p.status === 'ACTIVE' ? '' : 'opacity-40'}>
                            <Thumb src={p.images[0]} alt={p.name} size={48} />
                          </Link>
                        ) : null;
                      })}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <Toggle checked={s.isVisible} onChange={(v) => act(() => api.homeSections.save({ ...s, isVisible: v }))} />
                    <IconButton label="Modifier" icon={Edit2} onClick={() => setDraft({ ...s })} />
                    <IconButton label="Supprimer" icon={Trash2} tone="danger" onClick={() => setToDelete(s)} />
                  </div>
                </div>
              </Card>
            );
          })}
        </div>

        <Card title="Structure de la page" description="Glissez les éléments pour changer l’ordre. Chaque déplacement est enregistré automatiquement.">
          <ol className="space-y-2 text-xs" aria-label="Ordre des sections de la page">
            {(layoutDraft ?? data.layout).map((key, i, order) => {
              const section = data.sections.find(s => `section:${s.id}` === key);
              const label = section?.title ?? ({ hero: 'Bannière hero', dual: 'Promos doubles', brands: 'Nos marques', distributors: 'Distributeur officiel des marques', middle: 'Promos milieu' }[key] ?? key);
              const move = async (target: number, source = i) => {
                if (layoutBusy || source < 0 || target < 0 || source === target) return;
                const next = [...order]; const [item] = next.splice(source, 1); next.splice(target, 0, item!);
                setLayoutDraft(next); setLayoutBusy(true);
                const ok = await toast.run(() => api.homeSections.saveLayout(next), 'Ordre enregistré');
                setLayoutBusy(false);
                if (!ok) setLayoutDraft(order);
              };
              return <li key={key} draggable={!layoutBusy} onDragStart={event => { setDragged(key); event.dataTransfer.setData('text/plain', key); event.dataTransfer.effectAllowed = 'move'; }} onDragEnd={() => setDragged(null)} onDragOver={event => { if (!layoutBusy) event.preventDefault(); }} onDrop={event => { event.preventDefault(); const source = order.indexOf(event.dataTransfer.getData('text/plain')); setDragged(null); void move(i, source); }} className={`flex items-center gap-2 rounded-lg border p-2.5 ${dragged === key ? 'border-orange-400 bg-orange-50 opacity-60' : 'border-slate-200'} ${layoutBusy ? 'opacity-60' : 'cursor-grab'}`}>
                <GripVertical aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />
                <span className="flex-1 truncate font-bold">{label}{section && !section.isVisible ? ' (Masqué)' : ''}</span>
                <IconButton label={`Monter ${label}`} icon={ArrowUp} disabled={layoutBusy || i === 0} onClick={() => void move(i - 1)} />
                <IconButton label={`Descendre ${label}`} icon={ArrowDown} disabled={layoutBusy || i === order.length - 1} onClick={() => void move(i + 1)} />
              </li>;
            })}
          </ol>
          <p role="status" className="mt-3 text-xs text-slate-500">{layoutBusy ? 'Enregistrement…' : 'Ordre d’affichage en boutique'}</p>
          <Link href="/admin/banners" className="mt-4 inline-block text-xs font-bold hover:underline">Gérer les bannières →</Link>
          <Link href="/admin/brands" className="mt-3 block text-xs font-bold hover:underline">Gérer les marques →</Link>
        </Card>
      </div>

      <Modal
        open={!!draft}
        onClose={() => setDraft(null)}
        title={draft?.id ? 'Modifier le carrousel' : 'Nouveau carrousel'}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDraft(null)}>Annuler</Button>
            <Button loading={busy} onClick={save}>Enregistrer</Button>
          </>
        }
      >
        {draft && (
          <>
            <Field label="Titre du carrousel *">
              <Input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="Nouveautés maquillage" />
            </Field>

            <div>
              <div className="text-xs font-bold text-slate-700 mb-2">Produits sélectionnés ({draft.productIds.length}) — dans l’ordre d’affichage</div>
              {draft.productIds.length === 0 ? (
                <p className="text-xs text-slate-500">Choisissez des produits ci-dessous.</p>
              ) : (
                <ul className="space-y-1.5">
                  {draft.productIds.map((id, i) => {
                    const p = product(id);
                    if (!p) return null;
                    return (
                      <li key={id} className="flex items-center gap-2 p-1.5 rounded-lg border border-slate-200 text-xs">
                        <span className="w-5 text-center font-black text-slate-400">{i + 1}</span>
                        <Thumb src={p.images[0]} alt="" size={28} />
                        <span className="flex-1 font-bold truncate">{p.name}</span>
                        <IconButton label="Monter" icon={ArrowUp} disabled={i === 0} onClick={() => moveProduct(i, -1)} />
                        <IconButton label="Descendre" icon={ArrowDown} disabled={i === draft.productIds.length - 1} onClick={() => moveProduct(i, 1)} />
                        <IconButton label="Retirer" icon={X} tone="danger" onClick={() => toggleProduct(id)} />
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div>
              <div className="text-xs font-bold text-slate-700 mb-2">Ajouter des produits</div>
              <SearchInput value={pickerQuery} onChange={setPickerQuery} placeholder="Rechercher un produit en ligne..." />
              <ul className="grid sm:grid-cols-2 gap-1.5 mt-2 max-h-64 overflow-y-auto">
                {pickable.map((p) => {
                  const on = draft.productIds.includes(p.id);
                  return (
                    <li key={p.id}>
                      <button
                        type="button"
                        onClick={() => toggleProduct(p.id)}
                        className={`w-full flex items-center gap-2 p-1.5 rounded-lg border text-left text-xs ${on ? 'border-black bg-slate-50' : 'border-slate-200 hover:border-slate-400'}`}
                      >
                        <Thumb src={p.images[0]} alt="" size={28} />
                        <span className="flex-1 min-w-0">
                          <span className="block font-bold truncate">{p.name}</span>
                          <span className="block text-[10px] text-slate-500">{formatDA(p.price)}</span>
                        </span>
                        {on && <Check className="w-4 h-4" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>

            <Toggle checked={draft.isVisible} onChange={(v) => setDraft({ ...draft, isVisible: v })} label="Visible en boutique" />
          </>
        )}
      </Modal>

      <ConfirmDialog
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        onConfirm={async () => {
          if (toDelete) await act(() => api.homeSections.remove(toDelete.id), 'Carrousel supprimé');
          setToDelete(null);
        }}
        title="Supprimer ce carrousel ?"
        message={`« ${toDelete?.title} » sera retiré de la page d’accueil. Les produits ne sont pas supprimés.`}
      />
    </div>
  );
}
