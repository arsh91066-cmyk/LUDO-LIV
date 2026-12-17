import {initializeApp} from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type {GameMode} from './shared/ludo';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export interface StoredActiveMatch {
  userId: string;
  roomId: string;
  roomCode: string;
  mode: GameMode;
  displayName: string;
  status: 'active' | 'ended';
}

export async function saveActiveMatchSession(
  user: User,
  match: {roomId: string; roomCode: string; mode: GameMode; displayName: string}
): Promise<void> {
  const docPath = `activeMatches/${user.uid}`;
  const ref = doc(db, 'activeMatches', user.uid);
  const cleanName = match.displayName.trim().slice(0, 32) || 'Player';
  const cleanCode = match.roomCode.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  const cleanRoomId = match.roomId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);

  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        userId: user.uid,
        roomId: cleanRoomId,
        roomCode: cleanCode,
        mode: match.mode,
        displayName: cleanName,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        roomId: cleanRoomId,
        roomCode: cleanCode,
        mode: match.mode,
        displayName: cleanName,
        status: 'active',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function loadActiveMatchSession(user: User): Promise<StoredActiveMatch | null> {
  const docPath = `activeMatches/${user.uid}`;
  const ref = doc(db, 'activeMatches', user.uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const data = snap.data() as Partial<StoredActiveMatch>;
    if (!data.roomId || !data.roomCode || data.status !== 'active') return null;
    return {
      userId: user.uid,
      roomId: data.roomId,
      roomCode: data.roomCode,
      mode: data.mode === '3p' || data.mode === '4p' ? data.mode : '2p',
      displayName: data.displayName || user.displayName || 'Player',
      status: 'active',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }
}

export async function clearActiveMatchSession(user: User): Promise<void> {
  const docPath = `activeMatches/${user.uid}`;
  const ref = doc(db, 'activeMatches', user.uid);
  try {
    await deleteDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function signInWithEmail(email: string, password: string): Promise<User> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function signUpWithEmail(
  displayName: string,
  email: string,
  password: string
): Promise<User> {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  const cleanName = displayName.trim().slice(0, 18);
  if (cleanName) {
    await updateProfile(cred.user, {displayName: cleanName});
  }
  return cred.user;
}

export async function signInWithGoogle(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  return cred.user;
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

export function formatFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as {code?: unknown}).code)
      : '';

  switch (code) {
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Incorrect email or password.';
    case 'auth/email-already-in-use':
      return 'An account already exists for that email. Try signing in instead.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in popup was closed before completing.';
    case 'auth/popup-blocked':
      return 'Popup was blocked by your browser. Please allow popups and try again.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using another sign-in method.';
    case 'auth/operation-not-allowed':
      return 'This sign-in provider needs to be enabled in the Firebase Console (Authentication → Sign-in method).';
    case 'auth/unauthorized-domain':
      return 'Add this domain to Firebase Console → Authentication → Settings → Authorized domains.';
    default:
      return err instanceof Error ? err.message : 'Unable to sign in right now.';
  }
}
