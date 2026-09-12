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
  const [username, setUsername] = useState("");

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);

      if (!currentUser) {
        setRole(null);
        setUsername("");
        setLoading(false);
        return;
      }

      setLoading(true);

      try {
        const profile = await ensureUserProfile(currentUser);
        setRole(profile.role);
        setUsername(profile.username?.trim() || currentUser.displayName?.trim() || "Racer");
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

        <div className="nav-dropdown">
          <Link
            href="/track-sets"
            className="nav-button nav-dropdown-trigger"
            aria-haspopup="true"
          >
            Track Sets <span className="nav-dropdown-chevron" aria-hidden="true">⌄</span>
          </Link>
          <div className="nav-dropdown-menu" role="menu">
            <Link href="/track-sets" className="nav-dropdown-item" role="menuitem">
              My Track Sets
            </Link>
            <Link href="/public-track-sets" className="nav-dropdown-item" role="menuitem">
              Public Track Sets
            </Link>
          </div>
        </div>

        <div className="nav-dropdown">
          <Link
            href="/tracks"
            className="nav-button nav-dropdown-trigger"
            aria-haspopup="true"
          >
            Tracks <span className="nav-dropdown-chevron" aria-hidden="true">⌄</span>
          </Link>
          <div className="nav-dropdown-menu" role="menu">
            <Link href="/account" className="nav-dropdown-item" role="menuitem">
              My Tracks
            </Link>
            <Link href="/public-tracks" className="nav-dropdown-item" role="menuitem">
              Public Tracks
            </Link>
          </div>
        </div>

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

            <span className="user-email">{username || user.displayName || "Racer"}</span>
            <button className="login-button" onClick={handleLogout}>Logout</button>
          </>
        ) : (
          <Link href="/login" className="login-button">Login</Link>
        )}
      </nav>
    </header>
  );
}
