'use client';

import { useState } from 'react';
import { Save, Percent, Truck } from 'lucide-react';
import { api } from '@/lib/admin/api';
import { useApi } from '@/lib/admin/useApi';
import { formatDA } from '@/lib/admin/format';
import type { Reductions } from '@/lib/reductions';
import { Button, Card, ErrorState, Field, Input, LoadingState, PageHeader, Toggle } from '@/components/admin/ui';
import { useToast } from '@/components/admin/ui/Toast';

export default function ReductionsPage() {
  const { data, loading, error, reload } = useApi(() => api.settings.reductions());
  return <div className="animate-fade-in">
    <PageHeader title="Réductions" description="Réduction sur les produits et conditions de livraison gratuite." />
    {loading ? <LoadingState /> : error || !data ? <ErrorState message={error ?? 'Impossible de charger les réductions'} onRetry={reload} /> : <ReductionsForm saved={data} />}
  </div>;
}

function ReductionsForm({ saved }: { saved: Reductions }) {
  const [values, setValues] = useState(saved);
  const [baseline, setBaseline] = useState(saved);
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const set = <K extends keyof Reductions>(key: K, value: Reductions[K]) => setValues(v => ({ ...v, [key]: value }));
  const dirty = JSON.stringify(values) !== JSON.stringify(baseline);
  const save = async () => {
    if (!Number.isInteger(values.percentage) || values.percentage < 1 || values.percentage > 100) return toast.error('Le pourcentage doit être compris entre 1 et 100.');
    if (![values.stopdeskThreshold, values.homeThreshold].every(v => Number.isInteger(v) && v >= 0 && v <= 100000000)) return toast.error('Indiquez des seuils valides en DA (0 pour désactiver).');
    setSaving(true);
    await toast.run(async () => {
      const result = await api.settings.saveReductions(values);
      setValues(result); setBaseline(result);
    }, 'Réductions enregistrées');
    setSaving(false);
  };
  return <div className="max-w-5xl space-y-6">
    <Card title="Réduction sur tous les produits" description="Les prix réduits s’affichent en boutique et sont appliqués automatiquement au panier.">
      <div className="space-y-6">
        <Toggle checked={values.enabled} onChange={v => set('enabled', v)} label="Activer la réduction générale" description="Tous les produits en ligne bénéficient du même pourcentage de réduction." />
        <div className="grid items-center gap-5 sm:grid-cols-2">
          <Field label="Réduction (%)"><Input type="number" min={1} max={100} step={1} value={values.percentage} onChange={e => set('percentage', Number(e.target.value))} /></Field>
          <div className="flex items-center gap-3 rounded-2xl bg-orange-50 p-5"><Percent className="h-7 w-7 text-[#f05b2a]" /><div><p className="font-bold">{values.enabled ? `−${values.percentage} % sur tous les produits` : 'Réduction désactivée'}</p><p className="mt-1 text-sm text-slate-500">Exemple : 1 000 DA → {formatDA(values.enabled ? Math.round(1000 * (100 - values.percentage) / 100) : 1000)}</p></div></div>
        </div>
        <p className="rounded-xl bg-slate-50 p-4 text-sm leading-relaxed text-slate-600">Un code promo valide remplace la réduction générale. Il s’applique sur les prix d’origine : les deux réductions ne se cumulent jamais.</p>
      </div>
    </Card>
    <Card title="Livraison gratuite" description="Définissez un seuil différent pour chaque mode de livraison. Saisissez 0 pour désactiver une offre.">
      <div className="grid gap-6 sm:grid-cols-2">
        <Field label="Retrait au bureau / Stop Desk (DA)" hint={values.stopdeskThreshold > 0 ? `Gratuit dès ${formatDA(values.stopdeskThreshold)} d’achat` : 'Offre désactivée'}><Input type="number" min={0} max={100000000} step={1} value={values.stopdeskThreshold} onChange={e => set('stopdeskThreshold', Number(e.target.value))} /></Field>
        <Field label="Livraison à domicile (DA)" hint={values.homeThreshold > 0 ? `Gratuite dès ${formatDA(values.homeThreshold)} d’achat` : 'Offre désactivée'}><Input type="number" min={0} max={100000000} step={1} value={values.homeThreshold} onChange={e => set('homeThreshold', Number(e.target.value))} /></Field>
      </div>
      <div className="mt-6 flex gap-3 rounded-xl bg-slate-50 p-4 text-sm leading-relaxed text-slate-600"><Truck className="mt-0.5 h-5 w-5 shrink-0" /><p>Les seuils sont calculés sur le montant des produits avant le code promo. Sans code promo, ils tiennent compte de la réduction générale. Le panier affiche le montant restant pour chaque mode de livraison.</p></div>
    </Card>
    <div className="flex justify-end gap-3">
      {dirty && <Button variant="secondary" onClick={() => setValues(baseline)}>Annuler</Button>}
      <Button icon={Save} loading={saving} disabled={!dirty} onClick={save}>Enregistrer</Button>
    </div>
  </div>;
}
