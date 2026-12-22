import type { Request } from 'express';
import { z } from 'zod';

/** An error whose message is safe to show to the visitor. */
export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const notFound = (what: string) => new HttpError(404, `We couldn't find that ${what}.`);

export function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new HttpError(400, result.error.issues[0]?.message ?? 'Check the form and try again.');
  return result.data;
}

export const param = (req: Request, name: string): string => String(req.params[name] ?? '');

export function idParam(req: Request): number {
  const id = Number(param(req, 'id'));
  if (!Number.isSafeInteger(id) || id < 1) throw notFound('item');
  return id;
}
