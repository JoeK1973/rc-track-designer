"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { onAuthStateChanged, type User } from "firebase/auth";
import {
  collection,
  onSnapshot,
  orderBy,
  query,
  where,
} from "firebase/firestore";

import { auth } from "@/lib/firebase";
import { db } from "@/lib/firestore";

type TrackDesign = {
  id: string;
  name: string;
  ownerId: string;
  trackLength: number;
  trackWidth: number;
  rostrum: string;
  trackSetId: string;
  placedPieces: unknown[];
  createdAt?: {
    toDate?: () => Date;
  };
  updatedAt?: {
    toDate?: () => Date;
  };
};

export default function TracksPage() {
  const [user, setUser] = useState<User | null>(null);
  const [tracks, setTracks] = useState<TrackDesign[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let unsubscribeTracks: (() => void) | undefined;

    const unsubscribeAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);

      if (unsubscribeTracks) {
        unsubscribeTracks();
        unsubscribeTracks = undefined;
      }

      if (!currentUser) {
        setTracks([]);
        setLoading(false);
        return;
      }

      setLoading(true);
      setError("");

      const tracksQuery = query(
        collection(db, "trackDesigns"),
        where("ownerId", "==", currentUser.uid),
        orderBy("updatedAt", "desc")
      );

      unsubscribeTracks = onSnapshot(
        tracksQuery,
        (snapshot) => {
          const savedTracks = snapshot.docs.map((doc) => ({
            id: doc.id,
            ...(doc.data() as Omit<TrackDesign, "id">),
          }));

          setTracks(savedTracks);
          setLoading(false);
        },
        (snapshotError) => {
          console.error(snapshotError);
          setError(
            "Unable to load your saved tracks. Firestore may need an index for this query."
          );
          setLoading(false);
        }
      );
    });

    return () => {
      unsubscribeAuth();

      if (unsubscribeTracks) {
        unsubscribeTracks();
      }
    };
  }, []);

  function formatDate(timestamp?: { toDate?: () => Date }) {
    if (!timestamp?.toDate) {
      return "Just saved";
    }

    return timestamp.toDate().toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }

  if (!loading && !user) {
    return (
      <main className="tracks-page">
        <section className="tracks-empty">
          <h1>My Saved Tracks</h1>
          <p>Please log in to view your saved track designs.</p>

          <Link href="/account" className="tracks-primary-button">
            Log in
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main className="tracks-page">
      <div className="tracks-page-header">
        <div>
          <p className="eyebrow">YOUR TRACK DESIGNS</p>
          <h1>My Saved Tracks</h1>
          <p>
            View the RC track layouts you have created and saved.
          </p>
        </div>

        <Link href="/designer" className="tracks-primary-button">
          + New Track
        </Link>
      </div>

      {loading && (
        <div className="tracks-empty">
          <p>Loading your saved tracks...</p>
        </div>
      )}

      {!loading && error && (
        <div className="tracks-empty">
          <h2>Unable to load tracks</h2>
          <p>{error}</p>
        </div>
      )}

      {!loading && !error && tracks.length === 0 && (
        <div className="tracks-empty">
          <h2>No saved tracks yet</h2>
          <p>
            Create your first RC track layout in the Track Designer.
          </p>

          <Link href="/designer" className="tracks-primary-button">
            Create a Track
          </Link>
        </div>
      )}

      {!loading && !error && tracks.length > 0 && (
        <div className="saved-tracks-grid">
          {tracks.map((track) => (
            <article className="saved-track-card" key={track.id}>
              <div className="saved-track-card-header">
                <div>
                  <h2>{track.name}</h2>
                  <p>
                    Saved {formatDate(track.updatedAt ?? track.createdAt)}
                  </p>
                </div>

                <span className="saved-track-piece-count">
                  {track.placedPieces?.length ?? 0} pieces
                </span>
              </div>

              <div className="saved-track-details">
                <div>
                  <span>Track size</span>
                  <strong>
                    {track.trackLength}m × {track.trackWidth}m
                  </strong>
                </div>

                <div>
                  <span>Rostrum</span>
                  <strong>
                    {track.rostrum
                      ? track.rostrum.charAt(0).toUpperCase() +
                        track.rostrum.slice(1)
                      : "Not set"}
                  </strong>
                </div>
              </div>

              <div className="saved-track-card-footer">
                <span>Ready to edit in the next phase</span>
              </div>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
