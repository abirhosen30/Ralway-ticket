export interface FieldErrorDetail {
  readonly field: string;
  readonly code: string;
  readonly message: string;
}

export class DomainError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly title: string,
    message: string,
    readonly errors?: readonly FieldErrorDetail[],
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class MalformedRequestError extends DomainError {
  constructor(code: string, message: string, errors?: readonly FieldErrorDetail[]) {
    super(400, code, 'Bad request', message, errors);
  }
}

export class UnauthorizedError extends DomainError {
  constructor(code = 'AUTH_UNAUTHENTICATED', message = 'Authentication required.') {
    super(401, code, 'Unauthorized', message);
  }
}

export class ForbiddenError extends DomainError {
  constructor(code = 'AUTH_FORBIDDEN', message = 'Access denied.') {
    super(403, code, 'Forbidden', message);
  }
}

export class NotFoundError extends DomainError {
  constructor(code = 'RESOURCE_NOT_FOUND', message = 'Resource not found.') {
    super(404, code, 'Not found', message);
  }
}

export class ConflictError extends DomainError {
  constructor(code: string, message: string, errors?: readonly FieldErrorDetail[]) {
    super(409, code, 'Conflict', message, errors);
  }
}

export class ValidationError extends DomainError {
  constructor(
    code = 'VALIDATION_FAILED',
    message = 'Request failed semantic validation.',
    errors?: readonly FieldErrorDetail[],
  ) {
    super(422, code, 'Unprocessable entity', message, errors);
  }
}

export class UnavailableError extends DomainError {
  constructor(code = 'SERVICE_UNAVAILABLE', message = 'Service temporarily unavailable.') {
    super(503, code, 'Service unavailable', message);
  }
}
