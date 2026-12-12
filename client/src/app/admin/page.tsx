'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { formatDhakaDateTime } from '@/lib/format';

interface AuditEvent {
  readonly id: string;
  readonly action: string;
  readonly actorId: string;
  readonly targetId?: string;
  readonly createdAtUtc?: string;
}

export default function AdminConsolePage() {
  const [events, setEvents] = useState<readonly AuditEvent[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [eventsError, setEventsError] = useState<string | null>(null);

  const [targetUserId, setTargetUserId] = useState('');
  const [targetRole, setTargetRole] = useState<'passenger' | 'operator' | 'admin'>('operator');
  const [roleStatus, setRoleStatus] = useState<string | null>(null);
  const [roleError, setRoleError] = useState<string | null>(null);
  const [savingRole, setSavingRole] = useState(false);

  useEffect(() => {
    let active = true;
    apiFetch<{ readonly items?: readonly AuditEvent[] }>(
      '/api/v1/admin/audit-events?limit=20',
    )
      .then((res) => {
        if (active) setEvents(res.items ?? []);
      })
      .catch((err) => {
        if (!active) return;
        setEventsError(
          err instanceof ApiClientError
            ? err.problem.detail
            : 'Unable to load audit events.',
        );
      })
      .finally(() => {
        if (active) setLoadingEvents(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleRoleUpdate(event: FormEvent) {
    event.preventDefault();
    setSavingRole(true);
    setRoleStatus(null);
    setRoleError(null);
    try {
      await apiFetch(`/api/v1/admin/users/${targetUserId.trim()}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role: targetRole }),
      });
      setRoleStatus(
        `Updated role for ${targetUserId.trim()} to ${targetRole} and revoked active sessions.`,
      );
    } catch (err) {
      setRoleError(
        err instanceof ApiClientError
          ? `${err.problem.code}: ${err.problem.detail}`
          : 'Role update failed.',
      );
    } finally {
      setSavingRole(false);
    }
  }

  return (
    <section className="steps-section" style={{ gridTemplateColumns: '1fr' }}>
      <article className="step-card">
        <h1>Platform Admin Console</h1>
        <p style={{ color: '#4b5c56', marginBottom: '1rem' }}>
          Manage railway operators, user roles (with last-admin protection), and
          immutable <code>audit_events</code> (FR-010, FR-011).
        </p>

        <h2 style={{ fontSize: '1.05rem', marginBottom: '0.5rem' }}>
          Update User Role
        </h2>
        <form
          onSubmit={(e) => void handleRoleUpdate(e)}
          style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'end', marginBottom: '1.25rem' }}
        >
          <div>
            <label htmlFor="target-user-id" style={{ display: 'block', fontSize: '0.88rem' }}>
              User ID (UUID)
            </label>
            <input
              id="target-user-id"
              type="text"
              value={targetUserId}
              onChange={(e) => setTargetUserId(e.target.value)}
              placeholder="019..."
              required
            />
          </div>
          <div>
            <label htmlFor="target-role" style={{ display: 'block', fontSize: '0.88rem' }}>
              Role
            </label>
            <select
              id="target-role"
              value={targetRole}
              onChange={(e) =>
                setTargetRole(e.target.value as 'passenger' | 'operator' | 'admin')
              }
            >
              <option value="passenger">passenger</option>
              <option value="operator">operator</option>
              <option value="admin">admin</option>
            </select>
          </div>
          <button type="submit" className="btn-primary" disabled={savingRole}>
            {savingRole ? 'Updating...' : 'Update Role'}
          </button>
        </form>

        {roleStatus && (
          <div role="status" style={{ marginBottom: '1rem', color: '#14532d' }}>
            {roleStatus}
          </div>
        )}
        {roleError && (
          <div className="alert-error" role="alert" style={{ marginBottom: '1rem' }}>
            {roleError}
          </div>
        )}

        <h2 style={{ fontSize: '1.05rem', marginBottom: '0.5rem' }}>
          Immutable Audit Events
        </h2>
        {loadingEvents && <p role="status">Loading audit events...</p>}
        {eventsError && (
          <div className="alert-error" role="alert" style={{ marginBottom: '1rem' }}>
            {eventsError}
          </div>
        )}
        {!loadingEvents && !eventsError && events.length === 0 && (
          <p style={{ color: '#4b5c56' }}>No audit events recorded yet.</p>
        )}
        {!loadingEvents && !eventsError && events.length > 0 && (
          <ul style={{ paddingLeft: '1.25rem', marginBottom: '1rem' }}>
            {events.map((ev) => (
              <li key={ev.id}>
                <code>{ev.action}</code> by <code>{ev.actorId}</code>
                {ev.createdAtUtc ? ` · ${formatDhakaDateTime(ev.createdAtUtc)}` : ''}
              </li>
            ))}
          </ul>
        )}

        <p style={{ marginTop: '1rem' }}>
          <Link href="/operator">Open Operator Console →</Link>
        </p>
      </article>
    </section>
  );
}
