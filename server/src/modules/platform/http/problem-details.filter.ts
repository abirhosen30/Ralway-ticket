import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Response } from 'express';
import { DomainError } from '../../../shared/errors';
import { JsonLoggerService } from '../logging/json-logger.service';
import type { RequestWithCorrelation } from './correlation-id.middleware';

export interface ProblemDetailsBody {
  readonly type: string;
  readonly title: string;
  readonly status: number;
  readonly detail: string;
  readonly code: string;
  readonly correlationId?: string;
  readonly errors?: readonly {
    readonly field: string;
    readonly code: string;
    readonly message: string;
  }[];
}

@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  constructor(private readonly logger: JsonLoggerService) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<RequestWithCorrelation>();
    const res = ctx.getResponse<Response>();
    const correlationId = req.correlationId;

    let body: ProblemDetailsBody;

    if (exception instanceof DomainError) {
      body = {
        type: `https://api.railway.example/problems/${exception.code.toLowerCase().replace(/_/g, '-')}`,
        title: exception.title,
        status: exception.status,
        detail: exception.message,
        code: exception.code,
        ...(correlationId ? { correlationId } : {}),
        ...(exception.errors ? { errors: exception.errors } : {}),
      };
    } else if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const response = exception.getResponse();
      const detail =
        typeof response === 'string'
          ? response
          : status >= 500
            ? 'An unexpected error occurred.'
            : exception.message;
      body = {
        type: `https://api.railway.example/problems/http-${status}`,
        title: HttpStatus[status] ?? 'Error',
        status,
        detail,
        code: status === 404 ? 'RESOURCE_NOT_FOUND' : `HTTP_${status}`,
        ...(correlationId ? { correlationId } : {}),
      };
    } else {
      this.logger.error('Unhandled server exception', {
        correlationId,
        path: req.url,
        method: req.method,
        errorName: exception instanceof Error ? exception.name : 'UnknownError',
      });
      body = {
        type: 'https://api.railway.example/problems/internal-server-error',
        title: 'Internal server error',
        status: 500,
        detail: 'An unexpected error occurred.',
        code: 'INTERNAL_SERVER_ERROR',
        ...(correlationId ? { correlationId } : {}),
      };
    }

    res.status(body.status).contentType('application/problem+json').json(body);
  }
}
