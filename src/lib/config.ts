import { getAppBaseUrl } from './app-url';

/**
 * Centralized application configuration and runtime environment resolution.
 */

export function getAppUrl(req?: Request): string {
  return getAppBaseUrl(req);
}

export function getGoogleRedirectUri(): string {
  if (process.env.GOOGLE_REDIRECT_URI) {
    return process.env.GOOGLE_REDIRECT_URI;
  }
  return `${getAppUrl()}/api/auth/callback/google`;
}

export function getUnsubscribeSecret(): string {
  return (
    process.env.UNSUBSCRIBE_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    'scalepods-outreach-unsub-secret-key'
  );
}

export function getEncryptionKey(): string {
  return (
    process.env.ENCRYPTION_KEY ||
    process.env.NEXTAUTH_SECRET ||
    process.env.UNSUBSCRIBE_SECRET ||
    'scalepods-outreach-secret-encryption-key-32chars!'
  );
}
