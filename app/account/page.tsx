"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  onAuthStateChanged,
  sendEmailVerification,
  type User,
} from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  where,
} from "firebase/firestore";

import { auth } from "@/lib/firebase";
import { db } from "@/lib/firestore";

type PreviewPiece = {
  instanceId: string;
  type: "straight" | "oval";
  length: number;
  rotation: number;
  x: number;
  y: number;
};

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

function TrackPreview({ track }: { track: TrackDesign }) {
  const pieces = Array.isArray(track.placedPieces)
    ? (track.placedPieces as PreviewPiece[])
    : [];

  const trackLength = Number(track.trackLength) || 12;
  const trackWidth = Number(track.trackWidth) || 8;

  return (
    <div className="track-preview">
      <div
        className={`track-preview-rostrum track-preview-rostrum-${track.rostrum}`}
      >
        ROSTRUM
      </div>

      <div
        className="track-preview-grid"
        style={
          {
            "--track-aspect-ratio": `${trackLength} / ${trackWidth}`,
          } as React.CSSProperties
        }
      >
        <svg
          viewBox={`0 0 ${trackLength} ${trackWidth}`}
          preserveAspectRatio="xMidYMid meet"
          className="track-preview-svg"
        >
          {pieces.map((piece) => {
            const centreX = (piece.x / 100) * trackLength;
            const centreY = (piece.y / 100) * trackWidth;

            const angle =
              (piece.rotation * Math.PI) / 180;

            const halfLength = piece.length / 2;

            const x1 =
              centreX -
              Math.cos(angle) * halfLength;

            const y1 =
              centreY -
              Math.sin(angle) * halfLength;

            const x2 =
              centreX +
              Math.cos(angle) * halfLength;

            const y2 =
              centreY +
              Math.sin(angle) * halfLength;

            return (
              <g key={piece.instanceId}>
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  className={
                    piece.type === "oval"
                      ? "track-preview-svg-oval"
                      : "track-preview-svg-piece"
                  }
                />

                {piece.type === "oval" && (
                  <>
                    <circle
                      cx={x1}
                      cy={y1}
                      r="0.12"
                      className="track-preview-svg-oval-end"
                    />

                    <circle
                      cx={x2}
                      cy={y2}
                      r="0.12"
                      className="track-preview-svg-oval-end"
                    />
                  </>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

export default function AccountPage() {
  const [user, setUser] = useState<User | null>(null);
  const [tracks, setTracks] = useState<TrackDesign[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  
  const [deletingTrackId, setDeletingTrackId] =
    useState<string | null>(null);

const [verificationMessage, setVerificationMessage] =
  useState("");

const [verificationError, setVerificationError] =
  useState("");

const [sendingVerification, setSendingVerification] =
  useState(false);
  
  useEffect(() => {
    let unsubscribeTracks: (() => void) | undefined;

    const unsubscribeAuth = onAuthStateChanged(
      auth,
      (currentUser) => {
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
            const savedTracks = snapshot.docs.map((trackDoc) => ({
              id: trackDoc.id,
              ...(trackDoc.data() as Omit<TrackDesign, "id">),
            }));

            setTracks(savedTracks);
            setLoading(false);
          },
          (snapshotError) => {
            console.error(snapshotError);

            setError(
              snapshotError.message ||
                "Unable to load your saved tracks."
            );

            setLoading(false);
          }
        );
      }
    );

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

  async function deleteTrack(
    trackId: string,
    trackName: string
  ) {
    if (!user) return;

    const confirmed = window.confirm(
      `Are you sure you want to delete "${trackName}"? This cannot be undone.`
    );

    if (!confirmed) return;

    setDeletingTrackId(trackId);
    setError("");

    try {
      await deleteDoc(
        doc(db, "trackDesigns", trackId)
      );
    } catch (deleteError) {
      console.error(deleteError);

      setError(
        "Unable to delete this track. Please try again."
      );
    } finally {
      setDeletingTrackId(null);
    }
  }

async function resendVerificationEmail() {
  if (!user) return;

  setVerificationMessage("");
  setVerificationError("");
  setSendingVerification(true);

  try {
    await sendEmailVerification(user);

    setVerificationMessage(
      "Verification email sent. Please check your inbox."
    );
  } catch (verificationError) {
    console.error(verificationError);

    setVerificationError(
      "Unable to send the verification email. Please try again."
    );
  } finally {
    setSendingVerification(false);
  }
}
  
  if (!loading && !user) {
    return (
      <main className="tracks-page">
        <section className="tracks-empty">
          <p className="eyebrow">MY TRACKS</p>
          <h1>You&apos;re not signed in.</h1>

          <p>
            Login or create an account to save and view
            your track designs.
          </p>

          <div className="hero-actions">
            <Link
              href="/login"
              className="primary-button"
            >
              Login
            </Link>

            <Link
              href="/register"
              className="secondary-button"
            >
              Create account
            </Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="tracks-page">
      <div className="tracks-page-header">
        <div>
          <p className="eyebrow">MY TRACKS</p>

          <h1>Your track designs</h1>

          {user && (
            <p>
              Signed in as <strong>{user.email}</strong>
            </p>
          )}

        {user && !user.emailVerified && (
  <div className="verification-banner">
    <div>
      <strong>Verify your email address</strong>

      <p>
        Please check your inbox and click the verification
        link to confirm your email address.
      </p>

      {verificationMessage && (
        <p className="verification-success">
          {verificationMessage}
        </p>
      )}

      {verificationError && (
        <p className="verification-error">
          {verificationError}
        </p>
      )}
    </div>

    <button
      type="button"
      className="verification-button"
      onClick={resendVerificationEmail}
      disabled={sendingVerification}
    >
      {sendingVerification
        ? "Sending..."
        : "Resend email"}
    </button>
  </div>
)}
          
        </div>

        <Link
          href="/designer"
          className="tracks-primary-button"
        >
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

      {!loading &&
        !error &&
        tracks.length === 0 && (
          <div className="tracks-empty">
            <h2>No tracks yet</h2>

            <p>
              Your saved RC track layouts will appear here.
            </p>

            <Link
              href="/designer"
              className="tracks-primary-button"
            >
              Create your first track
            </Link>
          </div>
        )}

      {!loading &&
        !error &&
        tracks.length > 0 && (
          <div className="saved-tracks-grid">
            {tracks.map((track) => (
              <article
                className="saved-track-card"
                key={track.id}
              >
                <TrackPreview track={track} />

                <div className="saved-track-card-header">
                  <div>
                    <h2>{track.name}</h2>

                    <p>
                      Saved{" "}
                      {formatDate(
                        track.updatedAt ?? track.createdAt
                      )}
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
                      {track.trackLength}m ×{" "}
                      {track.trackWidth}m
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
                  <Link
                    href={`/designer?track=${track.id}`}
                    className="saved-track-open-button"
                  >
                    Open track
                  </Link>

                  <button
                    type="button"
                    className="saved-track-delete-button"
                    onClick={() =>
                      deleteTrack(track.id, track.name)
                    }
                    disabled={
                      deletingTrackId === track.id
                    }
                  >
                    {deletingTrackId === track.id
                      ? "Deleting..."
                      : "Delete"}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
    </main>
  );
}
