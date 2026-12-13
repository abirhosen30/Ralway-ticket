'use client';

import { useState } from 'react';

export interface SeatMapSeat {
  readonly seatId: string;
  readonly seatNumber: string;
  readonly berthType: string;
  readonly isAvailable: boolean;
}

export interface SeatMapCoach {
  readonly coachId: string;
  readonly code: string;
  readonly sequence: number;
  readonly seatClass: string;
  readonly seats: readonly SeatMapSeat[];
}

export function InteractiveSeatMap({
  coaches,
  onSelectionChange,
}: {
  readonly coaches: readonly SeatMapCoach[];
  readonly onSelectionChange?: (seatIds: readonly string[]) => void;
}) {
  const [activeCoachId, setActiveCoachId] = useState(coaches[0]?.coachId ?? '');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [announcement, setAnnouncement] = useState('');

  const activeCoach = coaches.find((c) => c.coachId === activeCoachId) ?? coaches[0];

  function toggleSeat(seat: SeatMapSeat, coachCode: string): void {
    if (!seat.isAvailable) {
      return;
    }
    const alreadySelected = selectedIds.includes(seat.seatId);
    const next = alreadySelected
      ? selectedIds.filter((id) => id !== seat.seatId)
      : [...selectedIds, seat.seatId];
    setSelectedIds(next);
    onSelectionChange?.(next);
    setAnnouncement(
      alreadySelected
        ? `Removed coach ${coachCode} seat ${seat.seatNumber}. ${next.length} selected.`
        : `Selected coach ${coachCode} seat ${seat.seatNumber}. ${next.length} selected.`,
    );
  }

  if (!activeCoach) {
    return (
      <div className="step-card" role="status">
        No seats configured for this trip.
      </div>
    );
  }

  return (
    <div className="step-card">
      <div role="tablist" aria-label="Coaches" style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
        {coaches.map((coach) => (
          <button
            key={coach.coachId}
            type="button"
            role="tab"
            aria-selected={coach.coachId === activeCoach.coachId}
            className="btn-swap"
            style={{
              padding: '0 0.85rem',
              background: coach.coachId === activeCoach.coachId ? '#0b4f3f' : '#f6f7f5',
              color: coach.coachId === activeCoach.coachId ? '#ffffff' : '#13201c',
            }}
            onClick={() => setActiveCoachId(coach.coachId)}
          >
            Coach {coach.code} ({coach.seatClass})
          </button>
        ))}
      </div>

      <p style={{ fontSize: '0.875rem', color: '#4b5c56', marginBottom: '0.75rem' }}>
        Legend: ○ Available · ✓ Selected · × Unavailable (advisory until booking submission)
      </p>

      <div
        role="grid"
        aria-label={`Coach ${activeCoach.code} seats`}
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
          gap: '0.5rem',
        }}
      >
        {activeCoach.seats.map((seat) => {
          const isSelected = selectedIds.includes(seat.seatId);
          const symbol = !seat.isAvailable ? '×' : isSelected ? '✓' : '○';
          const stateLabel = !seat.isAvailable
            ? 'Unavailable'
            : isSelected
              ? 'Selected'
              : 'Available';
          return (
            <button
              key={seat.seatId}
              type="button"
              disabled={!seat.isAvailable}
              aria-pressed={isSelected}
              aria-label={`Coach ${activeCoach.code} Seat ${seat.seatNumber}, ${seat.berthType}, ${stateLabel}`}
              className="btn-swap"
              style={{
                background: !seat.isAvailable
                  ? '#e5e7eb'
                  : isSelected
                    ? '#0b4f3f'
                    : '#ffffff',
                color: !seat.isAvailable
                  ? '#6b7280'
                  : isSelected
                    ? '#ffffff'
                    : '#13201c',
                fontWeight: 600,
              }}
              onClick={() => toggleSeat(seat, activeCoach.code)}
            >
              {symbol} {seat.seatNumber}
            </button>
          );
        })}
      </div>

      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>
    </div>
  );
}
