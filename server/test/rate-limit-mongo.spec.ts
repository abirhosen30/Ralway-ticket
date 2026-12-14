import { UnavailableError } from '../src/shared/errors';
import { MongoRateLimiterAdapter } from '../src/modules/platform/security/mongo-rate-limiter.adapter';

describe('MongoRateLimiterAdapter', () => {
  it('throws when database handle is unavailable', async () => {
    const adapter = new MongoRateLimiterAdapter({ connection: {} } as never);
    await expect(adapter.consume('k', 5, 60)).rejects.toBeInstanceOf(UnavailableError);
  });

  it('allows request under limit and computes remaining', async () => {
    const findOneAndUpdate = jest.fn().mockResolvedValue({ count: 2 });
    const collection = jest.fn().mockReturnValue({ findOneAndUpdate });
    const adapter = new MongoRateLimiterAdapter({ connection: { db: { collection } } } as never);

    const result = await adapter.consume('login:ip', 5, 60);

    expect(collection).toHaveBeenCalledWith('rate_limits');
    expect(findOneAndUpdate).toHaveBeenCalled();
    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(3);
    expect(result.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('blocks request over limit', async () => {
    const findOneAndUpdate = jest.fn().mockResolvedValue({ count: 6 });
    const adapter = new MongoRateLimiterAdapter({
      connection: { db: { collection: () => ({ findOneAndUpdate }) } },
    } as never);

    const result = await adapter.consume('login:ip', 5, 60);

    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(0);
  });
});
