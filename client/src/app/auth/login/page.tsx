'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { authClient } from '@/lib/auth-client';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const { data, error: authError } = await authClient.signIn.email({
        email: email.trim(),
        password,
      });

      if (authError) {
        setError('Invalid email or password.');
        return;
      }

      if ((data as { twoFactorRedirect?: boolean } | null)?.twoFactorRedirect) {
        router.push('/auth/two-factor');
        return;
      }

      router.push('/bookings');
    } catch {
      setError('Unable to sign in right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section
      className="steps-section"
      style={{ gridTemplateColumns: 'minmax(0, 460px)', justifyContent: 'center' }}
    >
      <article className="step-card">
        <h1>Sign In</h1>
        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: '0.85rem', marginTop: '1rem' }}>
          <div className="field">
            <label htmlFor="email">Email</label>
            <input
              id="email"
              name="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
            />
          </div>

          <div className="field">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              name="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </div>

          <button type="submit" className="btn-primary" disabled={submitting} aria-busy={submitting}>
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>

          {error ? (
            <div role="alert" className="error-alert">
              {error}
            </div>
          ) : null}
        </form>

        <p style={{ marginTop: '1rem' }}>
          Need an account? <Link href="/auth/register">Register as a passenger</Link>.
        </p>
      </article>
    </section>
  );
}
