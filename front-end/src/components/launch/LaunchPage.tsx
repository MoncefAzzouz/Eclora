import Image from 'next/image';
import { CalendarDays } from 'lucide-react';
import LaunchCountdown from './LaunchCountdown';
import styles from './launch.module.css';

export default function LaunchPage({ deadline, serverNow }: { deadline: number; serverNow: number }) {
  return <main className={styles.page}>
    <div className={styles.backdrop} aria-hidden="true">
      <Image src="/images/eclora-launch-curtains-v1.webp" alt="" fill sizes="100vw" loading="eager" className={styles.curtains} />
    </div>
    <header className={styles.header}>
      <Image src="/images/Eclora Horizontal.svg" alt="Eclora" width={3000} height={3000} loading="eager" fetchPriority="high" className={styles.logo} />
    </header>
    <section className={styles.content} aria-labelledby="launch-heading">
      <p className={styles.eyebrow}>Gardez la surprise</p>
      <h1 id="launch-heading" className={styles.heading}>Quelque chose <span>de beau<br className={styles.desktopBreak} /> se prépare.</span></h1>
      <p className={styles.intro}>Le grand rendez-vous Eclora arrive le 5 décembre.</p>
      <p className={styles.date}><CalendarDays aria-hidden="true" /><time dateTime={new Date(deadline).toISOString()}>Rendez-vous le 5 décembre à 10h00</time></p>
      <LaunchCountdown deadline={deadline} serverNow={serverNow} />
      <div className={styles.rule} aria-hidden="true" />
      <p className={styles.note}>Encore un peu de patience…<br className={styles.mobileBreak} /> la surprise en vaut la peine.</p>
    </section>
    <footer className={styles.footer}>© Eclora Algérie</footer>
  </main>;
}
