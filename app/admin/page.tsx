"use client";

import { useEffect, useMemo, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import {
  collection,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  doc,
  type Timestamp,
} from "firebase/firestore";
import { auth } from "@/lib/firebase";
import { db } from "@/lib/firestore";
import {
  ensureUserProfile,
  canManageUsers,
  type UserProfile,
  type UserRole,
} from "@/lib/userProfile";

type AdminProfile = UserProfile & {
  id: string;
  createdAt?: Timestamp | null;
};

const roleLabels: Record<UserRole, string> = {
  user: "User",
  clubRep: "Club Rep",
  admin: "Admin",
};

function formatDate(value: Timestamp | null | undefined) {
  if (!value) return "—";
  try {
    return value.toDate().toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "—";
  }
}

export default function AdminPage() {
  const [user, setUser] = useState<User | null>(null);
  const [currentProfile, setCurrentProfile] = useState<UserProfile | null>(null);
  const [profiles, setProfiles] = useState<AdminProfile[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      setErrorMessage("");
      setSuccessMessage("");

      if (!currentUser) {
        setCurrentProfile(null);
        setProfiles([]);
        setLoading(false);
        return;
      }

      try {
        const profile = await ensureUserProfile(currentUser);
        setCurrentProfile(profile);

        if (profile.role === "admin") {
          await loadProfiles();
        }
      } catch (error) {
        console.error(error);
        setErrorMessage("Unable to load the admin area. Please try again.");
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, []);

  async function loadProfiles() {
    setLoadingUsers(true);
    setErrorMessage("");

    try {
      const profilesQuery = query(
        collection(db, "profiles"),
        orderBy("email", "asc")
      );
      const snapshot = await getDocs(profilesQuery);
      setProfiles(
        snapshot.docs.map((profileDoc) => ({
          id: profileDoc.id,
          ...(profileDoc.data() as Omit<AdminProfile, "id">),
        }))
      );
    } catch (error) {
      console.error(error);
      setErrorMessage(
        "Unable to load users. Check that the A0 Firestore rules are deployed."
      );
    } finally {
      setLoadingUsers(false);
    }
  }

  async function changeRole(profile: AdminProfile, role: UserRole) {
    if (!user || currentProfile?.role !== "admin") return;
    if (profile.id === user.uid) return;
    if (profile.role === role) return;

    setUpdatingId(profile.id);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      await updateDoc(doc(db, "profiles", profile.id), {
        role,
        updatedAt: serverTimestamp(),
      });

      setProfiles((current) =>
        current.map((item) =>
          item.id === profile.id ? { ...item, role } : item
        )
      );
      setSuccessMessage(`${profile.email || profile.displayName || "User"} is now ${roleLabels[role]}.`);
    } catch (error) {
      console.error(error);
      setErrorMessage("Unable to change this user's role.");
    } finally {
      setUpdatingId(null);
    }
  }

  const filteredProfiles = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return profiles;

    return profiles.filter((profile) =>
      [profile.displayName, profile.email, roleLabels[profile.role]]
        .filter(Boolean)
        .some((value) => value.toLowerCase().includes(term))
    );
  }, [profiles, search]);

  if (loading) {
    return (
      <main className="admin-page">
        <div className="admin-loading">Loading admin area…</div>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="admin-page">
        <section className="admin-card admin-access-card">
          <p className="admin-eyebrow">ADMIN</p>
          <h1>Sign in required</h1>
          <p>You need to be signed in to access the admin area.</p>
        </section>
      </main>
    );
  }

  if (!canManageUsers(currentProfile?.role)) {
    return (
      <main className="admin-page">
        <section className="admin-card admin-access-card">
          <p className="admin-eyebrow">ADMIN</p>
          <h1>Access denied</h1>
          <p>Your account does not have administrator permissions.</p>
        </section>
      </main>
    );
  }

  return (
    <main className="admin-page">
      <div className="admin-shell">
        <header className="admin-heading">
          <div>
            <p className="admin-eyebrow">ADMIN</p>
            <h1>User management</h1>
            <p>
              Manage user roles for the RC Track Designer. Role changes are
              protected by Firestore security rules.
            </p>
          </div>
          <div className="admin-summary">
            <strong>{profiles.length}</strong>
            <span>registered profiles</span>
          </div>
        </header>

        {errorMessage && (
          <div className="admin-alert admin-alert-error" role="alert">
            {errorMessage}
          </div>
        )}
        {successMessage && (
          <div className="admin-alert admin-alert-success" role="status">
            {successMessage}
          </div>
        )}

        <section className="admin-card">
          <div className="admin-card-toolbar">
            <div>
              <h2>Users</h2>
              <p>Assign User, Club Rep or Admin roles.</p>
            </div>
            <div className="admin-search-wrap">
              <span aria-hidden="true">⌕</span>
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search users…"
                aria-label="Search users"
              />
            </div>
          </div>

          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Created</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {loadingUsers ? (
                  <tr>
                    <td colSpan={5} className="admin-table-message">Loading users…</td>
                  </tr>
                ) : filteredProfiles.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="admin-table-message">
                      {profiles.length === 0 ? "No user profiles found." : "No users match your search."}
                    </td>
                  </tr>
                ) : (
                  filteredProfiles.map((profile) => {
                    const isCurrentUser = profile.id === user.uid;
                    const isUpdating = updatingId === profile.id;

                    return (
                      <tr key={profile.id}>
                        <td>
                          <div className="admin-user-name">
                            {profile.displayName || "Unnamed user"}
                            {isCurrentUser && <span className="admin-you">You</span>}
                          </div>
                        </td>
                        <td className="admin-email-cell">{profile.email || "—"}</td>
                        <td>
                          <span className={`admin-role-badge admin-role-${profile.role}`}>
                            {roleLabels[profile.role]}
                          </span>
                        </td>
                        <td className="admin-date-cell">{formatDate(profile.createdAt)}</td>
                        <td className="admin-role-cell">
                          <select
                            value={profile.role}
                            onChange={(event) => changeRole(profile, event.target.value as UserRole)}
                            disabled={isCurrentUser || isUpdating}
                            aria-label={`Role for ${profile.email || profile.displayName || "user"}`}
                            title={isCurrentUser ? "You cannot change your own role here." : undefined}
                          >
                            <option value="user">User</option>
                            <option value="clubRep">Club Rep</option>
                            <option value="admin">Admin</option>
                          </select>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <p className="admin-note">
            Your own role cannot be changed from this page. This prevents an
            administrator from accidentally locking themselves out.
          </p>
        </section>
      </div>
    </main>
  );
}
