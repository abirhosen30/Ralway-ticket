import { describe, expect, it, vi } from 'vitest';
import { ApiClientError, apiFetch, createIdempotencyKey } from './api-client';

describe('api-client', () => {
  it('sends credentials: include for httpOnly Better Auth cookies', async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ status: 'ok' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const data = await apiFetch<{ status: string }>('/api/v1/health/live', {}, mockFetch);
    expect(data).toEqual({ status: 'ok' });
    expect(mockFetch).toHaveBeenCalledWith(
      '/api/v1/health/live',
      expect.objectContaining({ credentials: 'include' }),
    );
  });

  it('parses RFC 7807 ProblemDetails into ApiClientError', async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          type: 'https://api.railway.example/problems/seat-conflict',
          title: 'Conflict',
          status: 409,
          detail: 'Seat is already allocated.',
          code: 'INVENTORY_SEAT_ALREADY_ALLOCATED',
        }),
        { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
      ),
    );

    await expect(apiFetch('/api/v1/bookings', { method: 'POST' }, mockFetch)).rejects.toThrow(
      ApiClientError,
    );
  });

  it('generates UUID idempotency keys', () => {
    const key = createIdempotencyKey();
    expect(key.length).toBeGreaterThanOrEqual(16);
  });
});
