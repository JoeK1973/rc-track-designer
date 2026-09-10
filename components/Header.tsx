"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { ensureUserProfile } from "@/lib/userProfile";
import type { UserRole } from "@/lib/userProfile";

export default function Header() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState<UserRole | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);

      if (!currentUser) {
        setRole(null);
        setLoading(false);
        return;
      }

      setLoading(true);

      try {
        const profile = await ensureUserProfile(currentUser);
        setRole(profile.role);
      } catch (error) {
        console.error("Unable to initialise user profile:", error);
        setRole(null);
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, []);

  async function handleLogout() {
    await signOut(auth);
  }

  const roleLabel =
    role === "admin" ? "Admin" : role === "clubRep" ? "Club Rep" : null;

  return (
    <header className="site-header">
      <Link href="/" className="brand">
        <div className="brand-mark">RC</div>
        <span>TRACK DESIGNER</span>
      </Link>

      <nav className="header-actions">
        <Link href="/designer" className="nav-button">Designer</Link>
        <Link href="/track-sets" className="nav-button">Track Sets</Link>
        <Link href="/public-tracks" className="nav-button">Public Tracks</Link>
        <Link href="/public-track-sets" className="nav-button">Public Track Sets</Link>
        <Link href="/account" className="nav-button">My Tracks</Link>

        {loading ? (
          <span className="auth-loading">Loading...</span>
        ) : user ? (
          <>
            {roleLabel && (
              <span
                className={`header-role-badge header-role-badge-${role}`}
                title={`Your account role: ${roleLabel}`}
              >
                {roleLabel}
              </span>
            )}

            {role === "admin" && (
              <Link href="/admin" className="nav-button admin-nav-button">
                Admin
              </Link>
            )}

            <span className="user-email">{user.email}</span>
            <button className="login-button" onClick={handleLogout}>Logout</button>
          </>
        ) : (
          <Link href="/login" className="login-button">Login</Link>
        )}
      </nav>
    </header>
  );
}
