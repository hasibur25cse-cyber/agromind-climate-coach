import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import mongoose from 'mongoose';
import { AppError } from './AppError.js';
import { logger } from '../config/logger.js';

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const requestId = req.id || 'unknown';
  // Streaming responses (SSE) may already have sent headers; writing a
  // JSON error then throws ERR_HTTP_HEADERS_SENT inside the handler.
  if (res.headersSent) {
    logger.error({ err, requestId, url: req.url, method: req.method }, 'Error after headers sent');
    res.end();
    return;
  }

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
        requestId,
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid request data',
        details,
        requestId,
      },
    });
    return;
  }

  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.values(err.errors).map((e) => ({
      field: e.path,
      message: e.message,
    }));
    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Database validation failed',
        details,
        requestId,
      },
    });
    return;
  }

  if (err instanceof mongoose.Error.CastError) {
    res.status(400).json({
      success: false,
      error: { code: 'INVALID_ID', message: 'Invalid ID format', requestId },
    });
    return;
  }

  // express.json() failures (malformed JSON / body too large) carry a
  // `type` and `status`; they are client errors, not 500s.
  const bodyError = err as { type?: string; status?: number; statusCode?: number };
  if (
    bodyError?.type === 'entity.parse.failed' ||
    // body-parser's JSON SyntaxError carries status 400 + the raw body;
    // a bare SyntaxError from application code is a real 500, not a
    // client JSON mistake.
    (err instanceof SyntaxError && bodyError?.status === 400 && 'body' in err)
  ) {
    res.status(400).json({
      success: false,
      error: { code: 'INVALID_JSON', message: 'Request body is not valid JSON', requestId },
    });
    return;
  }
  if (bodyError?.type === 'entity.too.large') {
    res.status(413).json({
      success: false,
      error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large', requestId },
    });
    return;
  }
  // Other body-parser client errors (unsupported charset/encoding,
  // aborted/invalid entity) carry a 4xx status — not 500s.
  const bodyStatus = bodyError?.status ?? bodyError?.statusCode;
  if (
    typeof bodyError?.type === 'string' &&
    /^(entity|charset|encoding)\./.test(bodyError.type) &&
    typeof bodyStatus === 'number' &&
    bodyStatus >= 400 &&
    bodyStatus < 500
  ) {
    res.status(bodyStatus).json({
      success: false,
      error: { code: 'INVALID_REQUEST_BODY', message: 'Request body could not be read', requestId },
    });
    return;
  }
  // Malformed percent-encoding in the URL path (e.g. /api/farms/%E0%A4)
  // makes Express's param decoder throw URIError — a client error.
  if (err instanceof URIError) {
    res.status(400).json({
      success: false,
      error: { code: 'INVALID_URL', message: 'Request URL is malformed', requestId },
    });
    return;
  }

  // Mongo duplicate key error
  if (typeof err === 'object' && err !== null && 'code' in err && (err as { code: number }).code === 11000) {
    res.status(409).json({
      success: false,
      error: {
        code: 'CONFLICT',
        message: 'Resource with this unique identifier already exists',
        requestId,
      },
    });
    return;
  }

  // Fallback for unhandled errors
  logger.error({ err, requestId, url: req.url, method: req.method }, 'Unhandled server error');

  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected internal error occurred. Please contact system support.',
      requestId,
    },
  });
}
