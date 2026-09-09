"use client";

import { FormEvent, useEffect, useState } from "react";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  updateDoc,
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

type TrackVisibility = "private" | "public";

type TrackSet = {
  id: string;
  name: string;
  description?: string;
  pieces: TrackPiece[];
  ownerId: string;
  visibility?: TrackVisibility;
  createdAt?: { seconds?: number } | null;
};

export default function TrackSetManager() {
  const [user, setUser] = useState<User | null>(null);
  const [trackSets, setTrackSets] = useState<TrackSet[]>([]);
  const [publicTrackSets, setPublicTrackSets] = useState<TrackSet[]>([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [editingTrackSetId, setEditingTrackSetId] = useState<string | null>(null);
  const [pieceType, setPieceType] = useState<"straight" | "oval" | "yellow-marker" | "red-marker">("straight");
  const [length, setLength] = useState("");
  const [pieces, setPieces] = useState<TrackPiece[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [visibility, setVisibility] = useState<TrackVisibility>("private");

  useEffect(() => {
    let unsubscribeSets: (() => void) | undefined;
    let unsubscribePublicSets: (() => void) | undefined;

    const unsubscribeAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);

      if (unsubscribeSets) {
        unsubscribeSets();
        unsubscribeSets = undefined;
      }

      if (unsubscribePublicSets) {
        unsubscribePublicSets();
        unsubscribePublicSets = undefined;
      }

      if (!currentUser) {
        setTrackSets([]);
        setPublicTrackSets([]);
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

      const publicTrackSetsQuery = query(
        collection(db, "trackSets"),
        where("visibility", "==", "public")
      );

      unsubscribePublicSets = onSnapshot(
        publicTrackSetsQuery,
        (snapshot) => {
          const sets = snapshot.docs
            .map((item) => ({
              id: item.id,
              ...(item.data() as Omit<TrackSet, "id">),
            }))
            .filter((set) => set.ownerId !== currentUser.uid);

          sets.sort((a, b) => {
            const aTime = a.createdAt?.seconds ?? 0;
            const bTime = b.createdAt?.seconds ?? 0;
            return bTime - aTime;
          });

          setPublicTrackSets(sets);
        },
        (error) => {
          console.error("Public track set loading error:", error);
        }
      );
    });

    return () => {
      unsubscribeAuth();
      if (unsubscribeSets) unsubscribeSets();
      if (unsubscribePublicSets) unsubscribePublicSets();
    };
  }, []);

  function addPiece() {
    const isMarker = pieceType === "yellow-marker" || pieceType === "red-marker";
    const value = normaliseLength(length);

    if (!isMarker && (!value || value <= 0)) {
      setMessage("Enter a valid track length greater than zero.");
      return;
    }

    const pieceLength = value ?? 0;

    setPieces((current) => [
      ...current,
      {
        id: crypto.randomUUID(),
        type: pieceType,
        length: pieceLength,
      },
    ]);

    setLength("");
    setMessage("");
  }

  function removePiece(id: string) {
    setPieces((current) => current.filter((piece) => piece.id !== id));
  }

  function resetEditor() {
    setEditingTrackSetId(null);
    setName("");
    setDescription("");
    setPieces([]);
    setPieceType("straight");
    setLength("");
    setVisibility("private");
    setMessage("");
  }

  function beginEditTrackSet(trackSet: TrackSet) {
    setEditingTrackSetId(trackSet.id);
    setName(trackSet.name);
    setDescription(trackSet.description ?? "");
    setPieces(trackSet.pieces.map((piece) => ({ ...piece })));
    setPieceType("straight");
    setLength("");
    setVisibility(trackSet.visibility ?? "private");
    setMessage("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function saveTrackSet(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!user) {
      setMessage("Please log in before managing a track set.");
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
      const trackSetData = {
        name: name.trim(),
        description: description.trim(),
        ownerId: user.uid,
        pieces: pieces.map(({ id, type, length }) => ({ id, type, length })),
        visibility,
      };

      if (editingTrackSetId) {
        await updateDoc(doc(db, "trackSets", editingTrackSetId), trackSetData);
        setMessage(`"${name.trim()}" updated.`);
      } else {
        await addDoc(collection(db, "trackSets"), {
          ...trackSetData,
          createdAt: serverTimestamp(),
        });
        setMessage("Track set saved.");
      }

      setEditingTrackSetId(null);
      setName("");
      setDescription("");
      setPieces([]);
      setPieceType("straight");
      setLength("");
      setVisibility("private");
    } catch (error) {
      console.error(error);
      setMessage(
        error instanceof Error
          ? `Unable to ${editingTrackSetId ? "update" : "save"} the track set: ${error.message}`
          : `Unable to ${editingTrackSetId ? "update" : "save"} the track set. Please try again.`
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


  async function changeTrackSetVisibility(
    trackSet: TrackSet,
    nextVisibility: TrackVisibility
  ) {
    if ((trackSet.visibility ?? "private") === nextVisibility) return;

    try {
      await updateDoc(doc(db, "trackSets", trackSet.id), {
        visibility: nextVisibility,
      });
      setMessage(
        nextVisibility === "public"
          ? `"${trackSet.name}" is now public.`
          : `"${trackSet.name}" is now private.`
      );
    } catch (error) {
      console.error(error);
      setMessage(
        error instanceof Error
          ? `Unable to change visibility: ${error.message}`
          : "Unable to change track set visibility."
      );
    }
  }

  async function copyPublicTrackSet(trackSet: TrackSet) {
    if (!user) return;

    try {
      await addDoc(collection(db, "trackSets"), {
        name: `${trackSet.name} (Copy)`,
        ownerId: user.uid,
        pieces: trackSet.pieces.map((piece) => ({
          id: crypto.randomUUID(),
          type: piece.type,
          length: piece.length,
        })),
        visibility: "private",
        createdAt: serverTimestamp(),
      });

      setMessage(`Copied "${trackSet.name}" to your track sets.`);
    } catch (error) {
      console.error(error);
      setMessage(
        error instanceof Error
          ? `Unable to copy the track set: ${error.message}`
          : "Unable to copy the track set."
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
          <h2>{editingTrackSetId ? "Edit track set" : "Create a track set"}</h2>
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

          <label>
            Description
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="e.g. Main carpet track set used for club meetings"
              maxLength={240}
              rows={3}
            />
          </label>

          <fieldset className="track-set-visibility-picker">
            <legend>Who can view this track set?</legend>
            <div className="track-set-visibility-options">
              <button
                type="button"
                className={visibility === "private" ? "active" : ""}
                onClick={() => setVisibility("private")}
              >
                Private
              </button>
              <button
                type="button"
                className={visibility === "public" ? "active" : ""}
                onClick={() => setVisibility("public")}
              >
                Public
              </button>
            </div>
            <span className="track-set-visibility-help">
              Public track sets can be viewed and copied by other signed-in users.
              Private track sets are only available to you.
            </span>
          </fieldset>

          <div className="piece-entry">
            <label>
              Track piece type
              <select
                value={pieceType}
                onChange={(event) =>
                  setPieceType(
                    event.target.value as "straight" | "oval" | "yellow-marker" | "red-marker"
                  )
                }
              >
                <option value="straight">Straight line</option>
                <option value="oval">Straight line with oval end</option>
                <option value="yellow-marker">Yellow marker</option>
                <option value="red-marker">Red marker</option>
              </select>
            </label>

            <label>
              Length in metres
              <input
                value={length}
                onChange={(event) => setLength(event.target.value)}
                placeholder={
                  pieceType === "yellow-marker" || pieceType === "red-marker"
                    ? "Not required"
                    : "e.g. 0.825 or 1.5"
                }
                inputMode="decimal"
                disabled={pieceType === "yellow-marker" || pieceType === "red-marker"}
              />
            </label>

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
                          ? "Y"
                          : "R"}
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
                  <strong>
                    {piece.type === "yellow-marker" || piece.type === "red-marker"
                      ? "—"
                      : formatLength(piece.length)}
                  </strong>
                  <button type="button" onClick={() => removePiece(piece.id)} aria-label="Remove piece">×</button>
                </div>
              ))}
            </div>
          )}

          {message && <p className="track-set-message">{message}</p>}

          <div className="track-set-form-actions">
            <button className="primary-button" disabled={saving}>
              {saving
                ? editingTrackSetId
                  ? "Updating..."
                  : "Saving..."
                : editingTrackSetId
                  ? "Update track set"
                  : "Save track set"}
            </button>
            {editingTrackSetId && (
              <button type="button" className="secondary-button" onClick={resetEditor} disabled={saving}>
                Cancel edit
              </button>
            )}
          </div>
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
                    {trackSet.description && <p>{trackSet.description}</p>}
                  </div>
                  <div className="track-set-card-actions">
                    <button type="button" onClick={() => beginEditTrackSet(trackSet)}>
                      Edit
                    </button>
                    <span className="track-set-visibility-badge">
                      {trackSet.visibility === "public" ? "Public" : "Private"}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        changeTrackSetVisibility(
                          trackSet,
                          trackSet.visibility === "public" ? "private" : "public"
                        )
                      }
                    >
                      Make {trackSet.visibility === "public" ? "private" : "public"}
                    </button>
                    <button type="button" onClick={() => deleteTrackSet(trackSet.id)}>
                      Delete
                    </button>
                  </div>
                </div>

                <div className="saved-piece-list">
                  {trackSet.pieces.map((piece) => (
                    <div key={piece.id}>
                      <span>
                        {piece.type === "straight"
                          ? "━"
                          : piece.type === "oval"
                            ? "━◯"
                            : piece.type === "yellow-marker"
                              ? "Y"
                              : "R"}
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
                      <strong>
                        {piece.type === "yellow-marker" || piece.type === "red-marker"
                          ? "—"
                          : formatLength(piece.length)}
                      </strong>
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="saved-track-sets public-track-sets">
        <p className="eyebrow">PUBLIC TRACK SETS</p>
        <h2>Track sets shared by other users</h2>
        <p className="section-intro">
          Public track sets can be viewed and copied into your own inventory.
        </p>

        {publicTrackSets.length === 0 ? (
          <div className="empty-track-sets">
            <p>No public track sets are available yet.</p>
            <span>When another user shares a track set, it will appear here.</span>
          </div>
        ) : (
          <div className="track-set-cards">
            {publicTrackSets.map((trackSet) => (
              <article className="track-set-card" key={trackSet.id}>
                <div className="track-set-card-heading">
                  <div>
                    <h3>{trackSet.name}</h3>
                    <p>{trackSet.pieces.length} piece{trackSet.pieces.length === 1 ? "" : "s"}</p>
                  </div>
                  <div className="track-set-card-actions">
                    <span className="track-set-visibility-badge public">Public</span>
                    <button
                      type="button"
                      onClick={() => copyPublicTrackSet(trackSet)}
                    >
                      Copy to my track sets
                    </button>
                  </div>
                </div>

                <div className="saved-piece-list">
                  {trackSet.pieces.map((piece) => (
                    <div key={piece.id}>
                      <span>
                        {piece.type === "straight"
                          ? "━"
                          : piece.type === "oval"
                            ? "━◯"
                            : piece.type === "yellow-marker"
                              ? "Y"
                              : "R"}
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
                      <strong>
                        {piece.type === "yellow-marker" || piece.type === "red-marker"
                          ? "—"
                          : formatLength(piece.length)}
                      </strong>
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
