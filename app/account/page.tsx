"use client";

import Header from "@/components/Header";
import { onAuthStateChanged, type User } from "firebase/auth";
import { useEffect, useState } from "react";
import { auth } from "@/lib/firebase";
import Link from "next/link";

export default function AccountPage() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  return (
    <main>
      <Header />
      <section className="account-page">
        {loading ? (
          <p>Loading your account...</p>
        ) : user ? (
          <>
            <p className="eyebrow">MY TRACKS</p>
            <h1>Your track designs</h1>
            <p className="account-intro">
              Signed in as <strong>{user.email}</strong>
            </p>

            <div className="empty-tracks">
              <div className="empty-icon">＋</div>
              <h2>No tracks yet</h2>
              <p>
                Your saved RC track layouts will appear here.
              </p>
              <Link href="/" className="primary-button">
                Create your first track
              </Link>
            </div>
          </>
        ) : (
          <>
            <p className="eyebrow">MY TRACKS</p>
            <h1>You&apos;re not signed in.</h1>
            <p className="account-intro">
              Login or create an account to save your track designs.
            </p>
            <div className="hero-actions">
              <Link href="/login" className="primary-button">
                Login
              </Link>
              <Link href="/register" className="secondary-button">
                Create account
              </Link>
            </div>
          </>
        )}
      </section>
    </main>
  );
}
