import { Inject, Injectable, Optional } from '@nestjs/common';

export interface ReadinessProbe {
  ping(): Promise<boolean>;
}

export const READINESS_PROBE = Symbol('READINESS_PROBE');

@Injectable()
export class HealthService {
  constructor(
    @Optional() @Inject(READINESS_PROBE) private readonly mongoProbe?: ReadinessProbe,
  ) {}

  getLiveness(): { readonly status: 'ok'; readonly timestampUtc: string } {
    return {
      status: 'ok',
      timestampUtc: new Date().toISOString(),
    };
  }

  async getReadiness(): Promise<{
    readonly status: 'ready' | 'degraded';
    readonly checks: { readonly mongodb: 'up' | 'down' };
    readonly timestampUtc: string;
  }> {
    let mongoUp = false;
    if (this.mongoProbe) {
      try {
        mongoUp = await this.mongoProbe.ping();
      } catch {
        mongoUp = false;
      }
    }

    return {
      status: mongoUp ? 'ready' : 'degraded',
      checks: { mongodb: mongoUp ? 'up' : 'down' },
      timestampUtc: new Date().toISOString(),
    };
  }
}
