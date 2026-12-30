import { GoogleAuthProvider, signInWithCredential, signInWithPopup, signOut, type User } from 'firebase/auth';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import { auth, googleProvider } from './firebase';
import { isNativeAndroid } from './nativeBridge';

export interface SignInOutcome {
  ok: boolean;
  user?: User;
  errorMessage?: string;
  needsSha1Setup?: boolean;
}

/**
 * Signs in with Google across both Web/PWA and the installed Capacitor Android APK.
 *
 * On Web/PWA: uses standard Firebase `signInWithPopup`.
 * On Android APK: uses native Android Google Sign-In / Credential Manager via
 * `@capacitor-firebase/authentication` (`skipNativeAuth: true`) and exchanges the
 * native ID token with the shared Firebase JS Auth instance. This completely avoids
 * the external-browser `sessionStorage` "missing initial state" redirect error.
 */
export async function signInWithGoogleSmart(): Promise<SignInOutcome> {
  if (!isNativeAndroid()) {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      return { ok: true, user: cred.user };
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return { ok: false, errorMessage: 'Google sign-in was cancelled.' };
      }
      return {
        ok: false,
        errorMessage: 'Google sign-in was blocked by the browser. Allow popups and retry.',
      };
    }
  }

  // Native Android APK path — Credential Manager bottom-sheet picker (v9 default)
  try {
    const result = await FirebaseAuthentication.signInWithGoogle({
      skipNativeAuth: true,
    });
    const idToken = result.credential?.idToken;
    if (!idToken) {
      return {
        ok: false,
        errorMessage: 'No Google ID token returned from device sign-in.',
      };
    }
    const credential = GoogleAuthProvider.credential(idToken);
    const signed = await signInWithCredential(auth, credential);
    return { ok: true, user: signed.user };
  } catch (err) {
    const raw = String((err as { message?: string })?.message ?? err ?? '');
    const lower = raw.toLowerCase();
    if (lower.includes('cancel') || lower.includes('12501') || lower.includes('dismiss')) {
      return { ok: false, errorMessage: 'Google sign-in was cancelled.' };
    }
    const looksLikeSha1 =
      /10|12500|developer_error|no credential|sha-1|credential_not_available|unregistered/i.test(raw);

    if (looksLikeSha1) {
      return {
        ok: false,
        needsSha1Setup: true,
        errorMessage:
          'Add your Android SHA-1 fingerprint to Firebase Console (app.ironcrew.tracker) once to finish enabling native Google Sign-In.',
      };
    }

    if (lower.includes('not implemented')) {
      return {
        ok: false,
        errorMessage:
          'Install the latest IronCrew APK update (v1.2.1+) to enable native Google Sign-In.',
      };
    }

    return {
      ok: false,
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
