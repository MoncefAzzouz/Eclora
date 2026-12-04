'use client';

import React, { useEffect, useState } from 'react';
import { shopApi } from '@/lib/shop/api';
import { useAsyncData } from '@/lib/useAsyncData';
import styles from './announcement.module.css';

interface AnnouncementBarProps {
  /** Set in the admin under Paramètres → Bandeau d'annonce. Hidden when empty. */
  text?: string;
  texts?: string[];
  intervalSeconds?: number;
}

/** Shows the admin's announcement. Pages that already have it pass `text`; others let it load. */
export default function AnnouncementBar({ text, texts, intervalSeconds }: AnnouncementBarProps) {
  const { data } = useAsyncData(async () => (text === undefined && texts === undefined ? shopApi.navigationSettings() : null), [text, texts]);
  const messages = (texts ?? (text !== undefined ? [text] : data?.announcementTexts ?? [data?.announcementText ?? ''])).map((value) => value.trim()).filter(Boolean).slice(0, 3);
  const seconds = Math.min(60, Math.max(1, intervalSeconds ?? data?.announcementInterval ?? 6));
  if (!messages.length) return null;
  return <AnnouncementCarousel key={JSON.stringify([messages, seconds])} messages={messages} seconds={seconds} />;
}

function AnnouncementCarousel({ messages, seconds }: { messages: string[]; seconds: number }) {
  const [active, setActive] = useState(0);
  const [sliding, setSliding] = useState(false);
  useEffect(() => {
    if (messages.length < 2) return;
    const timer = window.setTimeout(() => setSliding(true), seconds * 1000);
    return () => window.clearTimeout(timer);
  }, [active, messages.length, seconds]);
  useEffect(() => {
    if (!sliding) return;
    const timer = window.setTimeout(() => { setActive((index) => (index + 1) % messages.length); setSliding(false); }, 400);
    return () => window.clearTimeout(timer);
  }, [sliding, messages.length]);
  return (
    <div role="region" aria-label="Annonces de la boutique" style={{ fontWeight: 600 }} className="bg-gradient-to-r from-[#f05b2a] to-[#faae3c] text-white text-center py-2.5 px-4 text-[13px] sm:text-[14px] tracking-wide border-b border-white/25 font-avantgarde">
      <span className="sr-only" aria-live="off">{messages[active]}</span>
      <div className={styles.viewport}>
        <div className={styles.measure} aria-hidden="true">{messages.map((message, index) => <p key={index}>{message}</p>)}</div>
        <div aria-hidden="true" className={`${styles.track} ${sliding ? styles.sliding : ''}`}>
          <p className={styles.message}>{messages[active]}</p>
          <p className={styles.message}>{messages[(active + 1) % messages.length]}</p>
        </div>
      </div>
    </div>
  );
}
