'use client';

import { useEffect, useState } from 'react';
import styles from './launch.module.css';

function remaining(deadline: number, now: number) {
  const total = Math.max(0, Math.ceil((deadline - now) / 1000));
  return [Math.floor(total / 86400), Math.floor(total / 3600) % 24, Math.floor(total / 60) % 60, total % 60];
}

const LABELS = ['Jours', 'Heures', 'Minutes', 'Secondes'];

export default function LaunchCountdown({ deadline, serverNow }: { deadline: number; serverNow: number }) {
  const [values, setValues] = useState(() => remaining(deadline, serverNow));
  useEffect(() => {
    let alive = true;
    let syncing = false;
    let navigating = false;
    let clock = { now: serverNow, received: performance.now() };
    const sync = async () => {
      if (syncing || navigating) return;
      syncing = true;
      try {
        const response = await fetch('/api/launch', { cache: 'no-store', signal: AbortSignal.timeout(5000) });
        if (!response.ok) return;
        const data = await response.json() as { open: boolean; serverNow: number };
        if (!alive || !Number.isFinite(data.serverNow)) return;
        if (data.open) {
          navigating = true;
          window.location.replace('/');
          return;
        }
        clock = { now: data.serverNow, received: performance.now() };
      } catch { /* Keep the local countdown; retry server confirmation later. */ }
      finally { syncing = false; }
    };
    const tick = () => {
      const now = clock.now + performance.now() - clock.received;
      setValues(remaining(deadline, now));
      if (now >= deadline) void sync();
    };
    const visible = () => { if (!document.hidden) { tick(); void sync(); } };
    const timer = window.setInterval(tick, 1000);
    const serverTimer = window.setInterval(() => void sync(), 60_000);
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('focus', visible);
    void sync();
    return () => {
      alive = false;
      window.clearInterval(timer);
      window.clearInterval(serverTimer);
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('focus', visible);
    };
  }, [deadline, serverNow]);

  return <div role="timer" aria-label="Temps restant avant l’ouverture d’Eclora" className={styles.countdown}>
    {values.map((value, index) => <div key={LABELS[index]} className={styles.unit}>
      <span className={styles.value}>{String(value).padStart(2, '0')}</span>
      <span className={styles.label}>{LABELS[index]}</span>
    </div>)}
  </div>;
}
