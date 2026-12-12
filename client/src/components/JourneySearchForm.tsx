'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { getMessages } from '@/lib/i18n';
import { journeySearchSchema } from '@/lib/validation';

export function JourneySearchForm() {
  const router = useRouter();
  const t = getMessages();

  const [originStationId, setOriginStationId] = useState('');
  const [destinationStationId, setDestinationStationId] = useState('');
  const [serviceDateDhaka, setServiceDateDhaka] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  function handleSwap(): void {
    setOriginStationId(destinationStationId);
    setDestinationStationId(originStationId);
    setErrorMessage(null);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const parsed = journeySearchSchema.safeParse({
      originStationId,
      destinationStationId,
      serviceDateDhaka,
    });

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      setErrorMessage(firstIssue?.message ?? t.searchErrorInvalidDate);
      return;
    }

    setErrorMessage(null);
    const params = new URLSearchParams({
      originStationId: parsed.data.originStationId,
      destinationStationId: parsed.data.destinationStationId,
      serviceDateDhaka: parsed.data.serviceDateDhaka,
    });
    router.push(`/trips?${params.toString()}`);
  }

  return (
    <div className="search-card">
      <form onSubmit={handleSubmit} noValidate>
        <div className="search-grid">
          <div className="field">
            <label htmlFor="originStationId">{t.searchOriginLabel}</label>
            <input
              id="originStationId"
              name="originStationId"
              type="text"
              value={originStationId}
              onChange={(e) => setOriginStationId(e.target.value)}
              placeholder="e.g. DAC"
              autoComplete="off"
              required
            />
          </div>

          <button
            type="button"
            className="btn-swap"
            aria-label={t.searchSwapLabel}
            onClick={handleSwap}
          >
            ⇄
          </button>

          <div className="field">
            <label htmlFor="destinationStationId">{t.searchDestinationLabel}</label>
            <input
              id="destinationStationId"
              name="destinationStationId"
              type="text"
              value={destinationStationId}
              onChange={(e) => setDestinationStationId(e.target.value)}
              placeholder="e.g. CGP"
              autoComplete="off"
              required
            />
          </div>

          <div className="field">
            <label htmlFor="serviceDateDhaka">{t.searchDateLabel}</label>
            <input
              id="serviceDateDhaka"
              name="serviceDateDhaka"
              type="date"
              value={serviceDateDhaka}
              onChange={(e) => setServiceDateDhaka(e.target.value)}
              required
            />
          </div>

          <button type="submit" className="btn-primary">
            {t.searchSubmit}
          </button>
        </div>

        {errorMessage ? (
          <div role="alert" className="error-alert">
            {errorMessage}
          </div>
        ) : null}
      </form>
    </div>
  );
}
