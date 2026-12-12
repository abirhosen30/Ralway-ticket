import { JourneySearchForm } from '@/components/JourneySearchForm';
import { getMessages } from '@/lib/i18n';

export default function HomePage() {
  const t = getMessages();

  return (
    <>
      <section className="hero">
        <div className="hero-inner">
          <span className="eyebrow">{t.heroEyebrow}</span>
          <h1>{t.heroTitle}</h1>
          <p className="hero-subtitle">{t.heroSubtitle}</p>
          <JourneySearchForm />
        </div>
      </section>

      <section className="steps-section" aria-label="How booking works">
        <article className="step-card">
          <h2>{t.step1Title}</h2>
          <p>{t.step1Body}</p>
        </article>
        <article className="step-card">
          <h2>{t.step2Title}</h2>
          <p>{t.step2Body}</p>
        </article>
        <article className="step-card">
          <h2>{t.step3Title}</h2>
          <p>{t.step3Body}</p>
        </article>
      </section>
    </>
  );
}
