import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { z } from 'zod';
import { HttpError } from './http.ts';

let keys: JWTVerifyGetKey = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));

/** Tests sign their own tokens, so they swap Google's public keys for their own. */
export function useKeys(replacement: JWTVerifyGetKey): void {
  keys = replacement;
}

/** The client ID is public. Without one the site only offers email and password. */
export const googleClientId = (): string | null => process.env.GOOGLE_CLIENT_ID?.trim() || null;

const claims = z.object({ sub: z.string().min(1).max(255), email: z.email().max(200), email_verified: z.literal(true), name: z.string().optional() });

export interface GooglePerson { sub: string; email: string; name: string }

/** Check that Google signed this token, for this site, a moment ago, and that the email address is confirmed. */
export async function readGoogleToken(token: string): Promise<GooglePerson> {
  const audience = googleClientId();
  if (!audience) throw new HttpError(404, "Google sign-in isn't set up on this site.");
  try {
    const { payload } = await jwtVerify(token, keys, { audience, issuer: ['https://accounts.google.com', 'accounts.google.com'], algorithms: ['RS256'], requiredClaims: ['exp', 'iat'] });
    const person = claims.parse(payload);
    return { sub: person.sub, email: person.email.toLowerCase(), name: person.name?.trim().slice(0, 80) || 'Reader' };
  } catch (error) {
    if (error instanceof errors.JOSEError && error.code !== 'ERR_JWKS_TIMEOUT' && error.code !== 'ERR_JOSE_GENERIC') throw new HttpError(401, "Google couldn't confirm that sign-in. Try again.");
    if (error instanceof z.ZodError) throw new HttpError(401, 'Google has not confirmed the email address on that account.');
    console.error(error);
    throw new HttpError(503, "We can't reach Google right now. Try again in a moment.");
  }
}
