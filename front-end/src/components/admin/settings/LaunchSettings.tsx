'use client';

import { useState } from 'react';
import { api } from '@/lib/admin/api';
import { useAuth } from '@/lib/admin/auth';
import { useApi } from '@/lib/admin/useApi';
import { Card, ErrorState, LoadingState, Toggle } from '@/components/admin/ui';
import { useToast } from '@/components/admin/ui/Toast';

export default function LaunchSettings() {
  const { user } = useAuth();
  if (user?.role !== 'OWNER' && user?.role !== 'ADMIN') return null;
  return <LaunchControl />;
}

function LaunchControl() {
  const { data, loading, error, reload } = useApi(() => api.settings.launch());
  if (loading) return <LoadingState />;
  if (error || !data) return <ErrorState message={error ?? 'Chargement du compte à rebours impossible'} onRetry={reload} />;
  return <LaunchForm key={`${data.enabled}:${data.opensAt}`} initial={data} />;
}

function LaunchForm({ initial }: { initial: { enabled: boolean; opensAt: string } }) {
  const [enabled, setEnabled] = useState(initial.enabled);
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const opening = new Intl.DateTimeFormat('fr-DZ', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Africa/Algiers' }).format(new Date(initial.opensAt));
  const change = async (value: boolean) => {
    if (saving) return;
    setSaving(true);
    try {
      const result = await api.settings.saveLaunch(value);
      setEnabled(result.enabled);
      toast.success(result.enabled ? 'Compte à rebours activé' : 'Compte à rebours désactivé : la boutique est accessible');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Enregistrement impossible'); }
    finally { setSaving(false); }
  };
  return <Card title="Compte à rebours d’ouverture" description="Contrôlez l’accès des visiteurs à la boutique.">
    <fieldset disabled={saving} className="min-w-0 space-y-4" aria-busy={saving}>
      <Toggle checked={enabled} onChange={(value) => void change(value)} label="Afficher le compte à rebours" description="Activé : les visiteurs voient la page surprise jusqu’à l’ouverture. Désactivé : la boutique est accessible immédiatement." />
      <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm leading-6 text-slate-600">Ouverture automatique : <strong>{opening}</strong> (heure d’Algérie). Après cette date, la boutique reste ouverte. L’administration reste toujours accessible.</p>
      <p role="status" className="text-xs font-medium text-slate-500">{saving ? 'Enregistrement…' : 'Les changements sont enregistrés automatiquement.'}</p>
    </fieldset>
  </Card>;
}
