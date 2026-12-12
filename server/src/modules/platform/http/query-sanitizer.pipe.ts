import { Injectable, PipeTransform } from '@nestjs/common';
import { MalformedRequestError } from '../../../shared/errors';

/**
 * Rejects unexpected keys beginning with "$" or containing "." to prevent
 * NoSQL operator injection (AGENTS.md §9, OWASP A03).
 */
export function assertNoUnsafeKeys(value: unknown, path = ''): void {
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      assertNoUnsafeKeys(value[i], `${path}[${i}]`);
    }
    return;
  }

  if (value !== null && typeof value === 'object') {
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (key.startsWith('$') || key.includes('.')) {
        throw new MalformedRequestError(
          'UNSAFE_QUERY_KEY',
          `Disallowed key "${key}" detected in request payload.`,
          [
            {
              field: path ? `${path}.${key}` : key,
              code: 'UNSAFE_KEY',
              message: 'Keys starting with "$" or containing "." are not allowed.',
            },
          ],
        );
      }
      assertNoUnsafeKeys(entry, path ? `${path}.${key}` : key);
    }
  }
}

@Injectable()
export class QuerySanitizerPipe implements PipeTransform {
  transform(value: unknown): unknown {
    assertNoUnsafeKeys(value);
    return value;
  }
}
