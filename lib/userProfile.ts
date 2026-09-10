import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import type { User } from "firebase/auth";
import { db } from "@/lib/firestore";

export type UserRole = "user" | "clubRep" | "admin";

export type UserProfile = {
  email: string;
  displayName: string;
  role: UserRole;
  createdAt?: unknown;
};

/**
 * Ensures every authenticated user has a Firestore profile.
 * New profiles are always created with the least-privileged role: user.
 * Existing profiles are left untouched so an admin/clubRep role is never overwritten.
 */
export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const profileRef = doc(db, "profiles", user.uid);
  const snapshot = await getDoc(profileRef);

  if (snapshot.exists()) {
    return snapshot.data() as UserProfile;
  }

  const profile: UserProfile = {
    email: user.email ?? "",
    displayName: user.displayName ?? "",
    role: "user",
    createdAt: serverTimestamp(),
  };

  await setDoc(profileRef, profile);
  return profile;
}
