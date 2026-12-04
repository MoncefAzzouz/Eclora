'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api, ApiError } from '@/lib/admin/api';

export default function PreviewPage() {
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    api.auth.startPreview().then(() => {
      if (active) window.location.replace('/');
    }).catch((error) => {
      if (!active) return;
      if (error instanceof ApiError && error.status === 401) window.location.replace('/admin/login?next=%2Ftest');
      else setError(error instanceof ApiError && error.status === 403 ? 'La prévisualisation est réservée au propriétaire de la boutique.' : 'La prévisualisation est indisponible. Réessayez dans un instant.');
    });
    return () => { active = false; };
  }, []);
  return <main className="flex min-h-screen items-center justify-center bg-white px-6 text-center">
    <div className="max-w-md space-y-5">
      <p className="text-xs font-semibold uppercase tracking-[.2em] text-[#f05b2a]">Eclora · Prévisualisation privée</p>
      <h1 className="text-2xl font-bold">{error ? 'Accès à la boutique' : 'Ouverture de votre boutique…'}</h1>
      {error ? <><p role="alert" className="text-sm leading-6 text-neutral-600">{error}</p><Link href="/admin" className="inline-block rounded-full bg-black px-6 py-3 text-sm font-semibold text-white">Retour à l’administration</Link></> : <p role="status" className="text-sm text-neutral-500">Vérification de votre accès propriétaire.</p>}
    </div>
  </main>;
}
