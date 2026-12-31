import { GoogleAuthProvider, signInWithCredential, signInWithPopup, signOut, type User } from 'firebase/auth';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import { auth, googleProvider } from './firebase';
import { isNativeAndroid } from './nativeBridge';

export type SignInErrorKind =
  | 'cancelled'
  | 'offline'
  | 'popup-blocked'
  | 'sha1-setup'
  | 'plugin-missing'
  | 'rate-limited'
  | 'unknown';

export interface SignInOutcome {
  ok: boolean;
  user?: User;
  errorMessage?: string;
  errorKind?: SignInErrorKind;
  needsSha1Setup?: boolean;
}

/**
 * Signs in with Google across both Web/PWA and the installed Capacitor Android APK.
 * Returns structured error categories so the Auth modal can render precise recovery actions.
 */
export async function signInWithGoogleSmart(): Promise<SignInOutcome> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      errorKind: 'offline',
      errorMessage: 'You appear to be offline. Reconnect to Wi-Fi or mobile data and retry.',
    };
  }

  if (!isNativeAndroid()) {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      return { ok: true, user: cred.user };
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return {
          ok: false,
          errorKind: 'cancelled',
          errorMessage: 'Google sign-in was cancelled. Tap Retry when ready.',
        };
      }
      if (code === 'auth/network-request-failed') {
        return {
          ok: false,
          errorKind: 'offline',
          errorMessage: 'Network error contacting Google. Check your connection and retry.',
        };
      }
      if (code === 'auth/too-many-requests') {
        return {
          ok: false,
          errorKind: 'rate-limited',
          errorMessage: 'Too many sign-in attempts. Wait a moment and try again.',
        };
      }
      return {
        ok: false,
        errorKind: 'popup-blocked',
        errorMessage: 'Google sign-in popup was blocked. Allow popups for this site and tap Retry.',
      };
    }
  }

  // Native Android APK path — Credential Manager bottom-sheet picker
  try {
    const result = await FirebaseAuthentication.signInWithGoogle({
      skipNativeAuth: true,
    });
    const idToken = result.credential?.idToken;
    if (!idToken) {
      return {
        ok: false,
        errorKind: 'unknown',
        errorMessage: 'No Google ID token returned from device sign-in. Please retry.',
      };
    }
    const credential = GoogleAuthProvider.credential(idToken);
    const signed = await signInWithCredential(auth, credential);
    return { ok: true, user: signed.user };
  } catch (err) {
    const raw = String((err as { message?: string })?.message ?? err ?? '');
    const lower = raw.toLowerCase();
    if (lower.includes('cancel') || lower.includes('12501') || lower.includes('dismiss')) {
      return {
        ok: false,
        errorKind: 'cancelled',
        errorMessage: 'Google sign-in was cancelled. Tap Retry when ready.',
      };
    }
    if (lower.includes('network') || lower.includes('7') && lower.includes('network')) {
      return {
        ok: false,
        errorKind: 'offline',
        errorMessage: 'Network error contacting Google. Check your connection and retry.',
      };
    }
    const looksLikeSha1 =
      /\b10\b|\b12500\b|developer_error|no credential|sha-1|credential_not_available|unregistered/i.test(
        raw,
      );

    if (looksLikeSha1) {
      return {
        ok: false,
        errorKind: 'sha1-setup',
        needsSha1Setup: true,
        errorMessage:
          'One-time setup: add your Android release SHA-1 fingerprint to Firebase Console under app.ironcrew.tracker, then tap Retry.',
      };
    }

    if (lower.includes('not implemented')) {
      return {
        ok: false,
        errorKind: 'plugin-missing',
        errorMessage:
          'Install the latest IronCrew APK update (v1.4.2) to enable native Google Sign-In.',
      };
    }

    return {
      ok: false,
      errorKind: 'unknown',
      errorMessage: raw ? `Sign-in failed: ${raw.slice(0, 120)}` : 'Could not complete Google sign-in.',
    };
  }
}

export async function signOutSmart(): Promise<void> {
  if (isNativeAndroid()) {
    try {
      await FirebaseAuthentication.signOut();
    } catch {
      // ignore if native session was skipped or already cleared
    }
  }
  await signOut(auth);
}
