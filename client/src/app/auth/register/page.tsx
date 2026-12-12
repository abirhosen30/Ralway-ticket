'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { authClient } from '@/lib/auth-client';

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const { error: authError } = await authClient.signUp.email({
        name: name.trim(),
        email: email.trim(),
        password,
      });

      if (authError) {
        setError('Unable to complete registration. Please verify your details.');
        return;
      }

      router.push('/bookings');
    } catch {
      setError('Unable to complete registration right now. Please try again.');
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
        <h1>Create Passenger Account</h1>
        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: '0.85rem', marginTop: '1rem' }}>
          <div className="field">
            <label htmlFor="name">Full Name</label>
            <input
              id="name"
              name="name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="name"
              required
            />
          </div>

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
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              required
            />
          </div>

          <button type="submit" className="btn-primary" disabled={submitting} aria-busy={submitting}>
            {submitting ? 'Creating account...' : 'Create Account'}
          </button>

          {error ? (
            <div role="alert" className="error-alert">
              {error}
            </div>
          ) : null}
        </form>

        <p style={{ marginTop: '1rem' }}>
          Already registered? <Link href="/auth/login">Sign in</Link>.
        </p>
      </article>
    </section>
  );
}
