"use client";

import { FormEvent, useEffect, useState } from "react";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  where,
} from "firebase/firestore";
import { onAuthStateChanged, type User } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { db } from "@/lib/firestore";
import { formatLength, normaliseLength } from "@/lib/formatLength";

type TrackPiece = {
  id: string;
  type: "straight" | "oval" | "yellow-marker" | "red-marker";
  length: number;
};

type TrackSet = {
  id: string;
  name: string;
  pieces: TrackPiece[];
  ownerId: string;
  createdAt?: { seconds?: number } | null;
};

export default function TrackSetManager() {
  const [user, setUser] = useState<User | null>(null);
  const [trackSets, setTrackSets] = useState<TrackSet[]>([]);
  const [name, setName] = useState("");
  const [pieceType, setPieceType] = useState<
  "straight" | "oval" | "yellow-marker" | "red-marker"
>("straight");
  const [length, setLength] = useState("");
  const [pieces, setPieces] = useState<TrackPiece[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let unsubscribeSets: (() => void) | undefined;

    const unsubscribeAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);

      if (unsubscribeSets) {
        unsubscribeSets();
        unsubscribeSets = undefined;
      }

      if (!currentUser) {
        setTrackSets([]);
        setLoading(false);
        return;
      }

      setLoading(true);

      const trackSetsQuery = query(
        collection(db, "trackSets"),
        where("ownerId", "==", currentUser.uid)
      );

      unsubscribeSets = onSnapshot(
        trackSetsQuery,
        (snapshot) => {
          const sets = snapshot.docs.map((item) => ({
            id: item.id,
            ...(item.data() as Omit<TrackSet, "id">),
          }));

          sets.sort((a, b) => {
            const aTime = a.createdAt?.seconds ?? 0;
            const bTime = b.createdAt?.seconds ?? 0;
            return bTime - aTime;
          });

          setTrackSets(sets);
          setLoading(false);
        },
        (error) => {
          console.error("Track set loading error:", error);
          setMessage(`Unable to load your track sets: ${error.message}`);
          setLoading(false);
        }
      );
    });

    return () => {
      unsubscribeAuth();
      if (unsubscribeSets) unsubscribeSets();
    };
  }, []);

function addPiece() {
  const markerPiece =
    pieceType === "yellow-marker" || pieceType === "red-marker";

  const value = markerPiece ? 0.3 : normaliseLength(length);

  if (!value) {
    setMessage("Enter a valid track length greater than zero.");
    return;
  }

  setPieces((current) => [
    ...current,
    {
      id: crypto.randomUUID(),
      type: pieceType,
      length: value,
    },
  ]);

  setLength("");
  setMessage("");
}

  function removePiece(id: string) {
    setPieces((current) => current.filter((piece) => piece.id !== id));
  }

  async function saveTrackSet(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!user) {
      setMessage("Please log in before creating a track set.");
      return;
    }

    if (!name.trim()) {
      setMessage("Give your track set a name.");
      return;
    }

    if (pieces.length === 0) {
      setMessage("Add at least one track piece.");
      return;
    }

    setSaving(true);
    setMessage("");

    try {
      await addDoc(collection(db, "trackSets"), {
        name: name.trim(),
        ownerId: user.uid,
        pieces: pieces.map(({ id, type, length }) => ({ id, type, length })),
        createdAt: serverTimestamp(),
      });

      setName("");
      setPieces([]);
      setPieceType("straight");
      setLength("");
      setMessage("Track set saved.");
    } catch (error) {
      console.error(error);
      setMessage(
        error instanceof Error
          ? `Unable to save the track set: ${error.message}`
          : "Unable to save the track set. Please try again."
      );
    } finally {
      setSaving(false);
    }
  }

  async function deleteTrackSet(id: string) {
    if (!confirm("Delete this track set?")) return;

    try {
      await deleteDoc(doc(db, "trackSets", id));
    } catch (error) {
      console.error(error);
      setMessage(
        error instanceof Error
          ? `Unable to delete the track set: ${error.message}`
          : "Unable to delete the track set."
      );
    }
  }

  if (!loading && !user) {
    return (
      <div className="track-sets-login">
        <h2>Login required</h2>
        <p>Please log in to create and manage your club track sets.</p>
      </div>
    );
  }

  return (
    <div className="track-sets-layout">
      <section className="track-set-editor">
        <div>
          <p className="eyebrow">TRACK PIECE INVENTORY</p>
          <h2>Create a track set</h2>
          <p className="section-intro">
            Save the physical pieces available at a club, such as “Frome RCCC Track Set”.
          </p>
        </div>

        <form onSubmit={saveTrackSet} className="track-set-form">
          <label>
            Track set name
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Frome RCCC Track Set"
              maxLength={80}
            />
          </label>

          <div className="piece-entry">
            <label>
              Track piece type
              <select
  value={pieceType}
  onChange={(event) =>
    setPieceType(
      event.target.value as
        | "straight"
        | "oval"
        | "yellow-marker"
        | "red-marker"
    )
  }
>
  <option value="straight">Straight line</option>
  <option value="oval">Straight line with oval end</option>
  <option value="yellow-marker">Yellow marker</option>
  <option value="red-marker">Red marker</option>
</select>
            </label>

{pieceType === "yellow-marker" || pieceType === "red-marker" ? (
  <label>
    Marker size
    <input value="30 cm" disabled />
  </label>
) : (
  <label>
    Length in metres
    <input
      value={length}
      onChange={(event) => setLength(event.target.value)}
      placeholder="e.g. 0.825 or 1.5"
      inputMode="decimal"
    />
  </label>
)}

            <button type="button" className="secondary-button add-piece-button" onClick={addPiece}>
              Add piece
            </button>
          </div>

          {pieces.length > 0 && (
            <div className="piece-list">
              {pieces.map((piece) => (
                <div className="piece-row" key={piece.id}>
<span className={`piece-symbol ${piece.type}`}>
  {piece.type === "straight"
    ? "━"
    : piece.type === "oval"
    ? "━◯"
    : piece.type === "yellow-marker"
    ? "●"
    : "●"}
</span>

<span>
  {piece.type === "straight"
    ? "Straight"
    : piece.type === "oval"
    ? "Oval end"
    : piece.type === "yellow-marker"
    ? "Yellow marker"
    : "Red marker"}
</span>

<strong>{formatLength(piece.length)}</strong>
                  <button type="button" onClick={() => removePiece(piece.id)} aria-label="Remove piece">×</button>
                </div>
              ))}
            </div>
          )}

          {message && <p className="track-set-message">{message}</p>}

          <button className="primary-button" disabled={saving}>
            {saving ? "Saving..." : "Save track set"}
          </button>
        </form>
      </section>

      <section className="saved-track-sets">
        <p className="eyebrow">MY TRACK SETS</p>
        <h2>Saved track sets</h2>

        {loading ? (
          <p className="section-intro">Loading your track sets...</p>
        ) : trackSets.length === 0 ? (
          <div className="empty-track-sets">
            <p>No track sets saved yet.</p>
            <span>Create your first club track inventory using the form.</span>
          </div>
        ) : (
          <div className="track-set-cards">
            {trackSets.map((trackSet) => (
              <article className="track-set-card" key={trackSet.id}>
                <div className="track-set-card-heading">
                  <div>
                    <h3>{trackSet.name}</h3>
                    <p>{trackSet.pieces.length} piece{trackSet.pieces.length === 1 ? "" : "s"}</p>
                  </div>
                  <button onClick={() => deleteTrackSet(trackSet.id)}>Delete</button>
                </div>

                <div className="saved-piece-list">
                  {trackSet.pieces.map((piece) => (
                    <div key={piece.id}>
<span className={`piece-symbol ${piece.type}`}>
  {piece.type === "straight"
    ? "━"
    : piece.type === "oval"
    ? "━◯"
    : "●"}
</span>

<span>
  {piece.type === "straight"
    ? "Straight"
    : piece.type === "oval"
    ? "Oval end"
    : piece.type === "yellow-marker"
    ? "Yellow marker"
    : "Red marker"}
</span>

<strong>{formatLength(piece.length)}</strong>
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
