"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { ensureUserProfile } from "@/lib/userProfile";

export default function Header() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);

      if (!currentUser) {
        setLoading(false);
        return;
      }

      try {
        await ensureUserProfile(currentUser);
      } catch (error) {
        console.error("Unable to initialise user profile:", error);
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, []);

  async function handleLogout() {
    await signOut(auth);
  }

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
