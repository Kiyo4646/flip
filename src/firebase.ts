import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
} as const;

export type OperationTypeValue = (typeof OperationType)[keyof typeof OperationType];

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationTypeValue;
  path: string | null;
  authInfo: {
    userId?: string;
    email?: string | null;
    emailVerified?: boolean;
    isAnonymous?: boolean;
    tenantId?: string | null;
    providerInfo: Array<{
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }>;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationTypeValue,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData.map((p) => ({
          providerId: p.providerId,
          displayName: p.displayName,
          email: p.email,
          photoUrl: p.photoURL,
        })) ?? [],
    },
  };
  const serialized = JSON.stringify(errInfo);
  console.error('Firestore Error:', serialized);
  throw new Error(serialized);
}

export function isEmbeddedContext(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function getStandaloneUrl(): string {
  const url = new URL(window.location.href);
  if (url.hostname === '127.0.0.1') {
    url.hostname = 'localhost';
  }
  return url.toString();
}

export type SignInResult =
  | { ok: true; uid: string }
  | { ok: false; needsExternalBrowser: boolean; code: string; message: string };

const POPUP_FALLBACK_CODES = new Set([
  'auth/popup-blocked',
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  'auth/unauthorized-domain',
  'auth/operation-not-supported-in-this-environment',
]);

export async function signInWithGooglePopup(): Promise<SignInResult> {
  if (window.location.hostname === '127.0.0.1') {
    const nextUrl = getStandaloneUrl();
    window.location.replace(nextUrl);
    return {
      ok: false,
      needsExternalBrowser: false,
      code: 'redirecting-localhost',
      message: 'Switching to localhost to complete Google Sign-In...',
    };
  }

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  try {
    const cred = await signInWithPopup(auth, provider);
    return { ok: true, uid: cred.user.uid };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : 'auth/unknown';
    const embedded = isEmbeddedContext();
    if (POPUP_FALLBACK_CODES.has(code) || embedded) {
      const message =
        code === 'auth/unauthorized-domain'
          ? 'This preview domain cannot open Google Sign-In directly. Open flip in a full browser tab to sign in.'
          : embedded || code === 'auth/popup-blocked'
            ? 'Your browser blocked the sign-in window inside this preview. Open flip in a browser tab to sign in.'
            : 'Sign-in window closed before finishing. Try again or open flip in a browser tab.';
      return {
        ok: false,
        needsExternalBrowser: true,
        code,
        message,
      };
    }
    return {
      ok: false,
      needsExternalBrowser: false,
      code,
      message: err instanceof Error ? err.message : 'Unable to sign in right now.',
    };
  }
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}
