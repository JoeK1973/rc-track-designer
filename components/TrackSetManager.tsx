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
import {
  ensureUserProfile,
  canPublishOfficialTrackSet,
} from "@/lib/userProfile";
import type { UserRole } from "@/lib/userProfile";

type TrackPiece = {
  id: string;
  type: "straight" | "oval" | "yellow-marker" | "red-marker";
  length: number;
  quantity?: number;
};

type TrackVisibility = "private" | "public";

type TrackSet = {
  id: string;
  name: string;
  description?: string;
  pieces: TrackPiece[];
  ownerId: string;
  visibility?: TrackVisibility;
  officialClubTrackSet?: boolean;
  officialClubTrackSetBy?: string;
  officialClubTrackSetAt?: unknown;
  createdAt?: { seconds?: number } | null;
};

function inventoryPieceKey(piece: Pick<TrackPiece, "type" | "length">) {
  if (piece.type === "yellow-marker" || piece.type === "red-marker") {
    return piece.type;
  }

  return `${piece.type}-${Math.round(Number(piece.length) * 1000) / 1000}`;
}

function groupInventoryPieces(source: TrackPiece[]): TrackPiece[] {
  const grouped = new Map<string, TrackPiece>();

  for (const piece of source) {
    const key = inventoryPieceKey(piece);
    const existing = grouped.get(key);
    const quantity = piece.quantity === undefined ? 1 : Number(piece.quantity);

    if (!existing) {
      grouped.set(key, {
        id: piece.id || crypto.randomUUID(),
        type: piece.type,
        length: Number(piece.length) || 0,
        quantity: Number.isFinite(quantity) && quantity >= 0 ? Math.floor(quantity) : 1,
      });
      continue;
    }

    const existingQuantity = Number(existing.quantity ?? 1);
    const safeQuantity = Number.isFinite(quantity) && quantity >= 0 ? Math.floor(quantity) : 1;

    if (existingQuantity === 0 || safeQuantity === 0) {
      existing.quantity = 0;
    } else {
      existing.quantity = existingQuantity + safeQuantity;
    }
  }

  return Array.from(grouped.values());
}

function inventoryItemCount(source: TrackPiece[]) {
  let total = 0;
  for (const piece of source) {
    const quantity = piece.quantity === undefined ? 1 : Number(piece.quantity);
    if (quantity === 0) return "Unlimited";
    total += Number.isFinite(quantity) && quantity >= 0 ? quantity : 1;
  }
  return String(total);
}

function formatInventoryQuantity(quantity?: number) {
  const value = quantity === undefined ? 1 : Number(quantity);
  return value === 0 ? "Unlimited" : String(value);
}

export default function TrackSetManager() {
  const [user, setUser] = useState<User | null>(null);
  const [trackSets, setTrackSets] = useState<TrackSet[]>([]);
  const [publicTrackSets, setPublicTrackSets] = useState<TrackSet[]>([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [editingTrackSetId, setEditingTrackSetId] = useState<string | null>(null);
  const [pieceType, setPieceType] = useState<"straight" | "oval" | "yellow-marker" | "red-marker">("straight");
  const [length, setLength] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [pieces, setPieces] = useState<TrackPiece[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [trackSetSearch, setTrackSetSearch] = useState("");
  const [visibility, setVisibility] = useState<TrackVisibility>("private");
  const [role, setRole] = useState<UserRole>("user");
  const [officialClubTrackSet, setOfficialClubTrackSet] = useState(false);

  useEffect(() => {
    let unsubscribeSets: (() => void) | undefined;
    let unsubscribePublicSets: (() => void) | undefined;

    const unsubscribeAuth = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);

      if (currentUser) {
        try {
          const profile = await ensureUserProfile(currentUser);
          setRole(profile.role);
        } catch (error) {
          console.error("Unable to load user role:", error);
          setRole("user");
        }
      } else {
        setRole("user");
        setOfficialClubTrackSet(false);
      }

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
    const parsedQuantity = Number(quantity);

    if (!isMarker && (!value || value <= 0)) {
      setMessage("Enter a valid track length greater than zero.");
      return;
    }

    if (!Number.isInteger(parsedQuantity) || parsedQuantity < 0) {
      setMessage("Enter a whole-number quantity of 0 or more. Use 0 for unlimited.");
      return;
    }

    const pieceLength = value ?? 0;

    setPieces((current) => {
      const existingIndex = current.findIndex(
        (piece) =>
          inventoryPieceKey(piece) ===
          inventoryPieceKey({
            type: pieceType,
            length: pieceLength,
          })
      );

      if (existingIndex === -1) {
        return [
          ...current,
          {
            id: crypto.randomUUID(),
            type: pieceType,
            length: pieceLength,
            quantity: parsedQuantity,
          },
        ];
      }

      const next = current.map((piece) => ({ ...piece }));
      const existing = next[existingIndex];
      const existingQuantity = existing.quantity === undefined ? 1 : Number(existing.quantity);

      existing.quantity =
        existingQuantity === 0 || parsedQuantity === 0
          ? 0
          : existingQuantity + parsedQuantity;

      return next;
    });

    setLength("");
    setQuantity("1");
    setMessage("");
  }

  function updatePieceQuantity(id: string, value: string) {
    if (!/^\d*$/.test(value)) return;

    const parsed = value === "" ? 0 : Number(value);
    if (!Number.isInteger(parsed) || parsed < 0) return;

    setPieces((current) =>
      current.map((piece) =>
        piece.id === id ? { ...piece, quantity: parsed } : piece
      )
    );
  }

  function removePiece(id: string) {
    setPieces((current) => current.filter((piece) => piece.id !== id));
  }

const canPublishOfficial = canPublishOfficialTrackSet(role);

  function resetEditor() {
    setEditingTrackSetId(null);
    setName("");
    setDescription("");
    setPieces([]);
    setPieceType("straight");
    setLength("");
    setQuantity("1");
    setVisibility("private");
    setOfficialClubTrackSet(false);
    setMessage("");
  }

  function beginEditTrackSet(trackSet: TrackSet) {
    setEditingTrackSetId(trackSet.id);
    setName(trackSet.name);
    setDescription(trackSet.description ?? "");
    setPieces(groupInventoryPieces(trackSet.pieces));
    setPieceType("straight");
    setLength("");
    setQuantity("1");
    setVisibility(trackSet.visibility ?? "private");
    setOfficialClubTrackSet(trackSet.officialClubTrackSet === true);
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
      const existingTrackSet = editingTrackSetId
        ? trackSets.find((trackSet) => trackSet.id === editingTrackSetId)
        : undefined;
      const officialValue = canPublishOfficial
        ? officialClubTrackSet
        : existingTrackSet?.officialClubTrackSet === true;
      const nextVisibility = officialValue ? "public" : visibility;

      const trackSetData = {
        name: name.trim(),
        description: description.trim(),
        ownerId: user.uid,
        pieces: groupInventoryPieces(pieces).map(({ id, type, length, quantity }) => ({
          id,
          type,
          length,
          quantity: quantity === undefined ? 1 : quantity,
        })),
        visibility: nextVisibility,
        officialClubTrackSet: officialValue,
        ...(officialValue
          ? {
              officialClubTrackSetBy: canPublishOfficial
                ? user.uid
                : existingTrackSet?.officialClubTrackSetBy ?? user.uid,
              officialClubTrackSetAt: serverTimestamp(),
            }
          : {
              officialClubTrackSetBy: null,
              officialClubTrackSetAt: null,
            }),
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
      setOfficialClubTrackSet(false);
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

    if (trackSet.officialClubTrackSet === true && nextVisibility === "private") {
      setMessage("Official club track sets must remain public.");
      return;
    }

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
          quantity: piece.quantity === undefined ? 1 : piece.quantity,
        })),
        visibility: "private",
        officialClubTrackSet: false,
        officialClubTrackSetBy: null,
        officialClubTrackSetAt: null,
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

  const filteredTrackSets = trackSets.filter((trackSet) => {
    const term = trackSetSearch.trim().toLowerCase();
    if (!term) return true;

    return (
      trackSet.name.toLowerCase().includes(term) ||
      (trackSet.description ?? "").toLowerCase().includes(term)
    );
  });

  if (!loading && !user) {
    return (
      <div className="track-set-manager-v2 track-sets-login">
        <h2>Login required</h2>
        <p>Please log in to create and manage your club track sets.</p>
      </div>
    );
  }

  const pieceLabel = (type: TrackPiece["type"]) => {
    if (type === "straight") return "Straight";
    if (type === "oval") return "Oval end";
    if (type === "yellow-marker") return "Yellow marker";
    return "Red marker";
  };

  const pieceSymbol = (piece: TrackPiece) => {
    if (piece.type === "straight") return <span className="inventory-symbol inventory-symbol-straight" aria-hidden="true" />;
    if (piece.type === "oval") return <span className="inventory-symbol inventory-symbol-oval" aria-hidden="true" />;
    return <span className={`inventory-symbol inventory-symbol-marker inventory-symbol-${piece.type}`} aria-hidden="true" />;
  };

  const renderInventoryTable = (source: TrackPiece[]) => {
    const straight = source.filter((piece) => piece.type === "straight");
    const oval = source.filter((piece) => piece.type === "oval");
    const markers = source.filter(
      (piece) => piece.type === "yellow-marker" || piece.type === "red-marker"
    );

    const renderRow = (piece: TrackPiece) => (
      <div className="inventory-table-row" key={piece.id}>
        <div className="inventory-piece-name">
          {pieceSymbol(piece)}
          <span>{pieceLabel(piece.type)}</span>
        </div>
        <div className="inventory-piece-length">
          {piece.type === "yellow-marker" || piece.type === "red-marker"
            ? "—"
            : formatLength(piece.length)}
        </div>
        <div className="inventory-piece-qty">
          {formatInventoryQuantity(piece.quantity)}
        </div>
      </div>
    );

    const renderGroup = (title: string, items: TrackPiece[]) =>
      items.length > 0 ? (
        <div className="inventory-table-group" key={title}>
          <div className="inventory-table-group-title">{title}</div>
          {items.map(renderRow)}
        </div>
      ) : null;

    return (
      <div className="inventory-table">
        <div className="inventory-table-header">
          <span>Piece</span>
          <span>Length</span>
          <span>Qty</span>
        </div>
        {renderGroup("Straight pieces", straight)}
        {renderGroup("Oval ends", oval)}
        {renderGroup("Markers", markers)}
      </div>
    );
  };

  return (
    <div className="track-sets-layout track-set-manager-v2">
      <section className="track-set-editor">
        <div className="track-set-manager-heading">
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
                disabled={officialClubTrackSet}
              >
                <span aria-hidden="true">🔒</span> Private
              </button>
              <button
                type="button"
                className={visibility === "public" ? "active" : ""}
                onClick={() => setVisibility("public")}
              >
                <span aria-hidden="true">🌐</span> Public
              </button>
              <span className="track-set-visibility-help">
                Public track sets can be viewed and copied by other signed-in users. Private
                track sets are only available to you.
              </span>
            </div>
          </fieldset>

          {canPublishOfficial && (
            <fieldset className="track-set-official-picker">
              <legend>Club publishing</legend>
              <label className="track-set-official-option">
                <input
                  type="checkbox"
                  checked={officialClubTrackSet}
                  onChange={(event) => {
                    const checked = event.target.checked;
                    setOfficialClubTrackSet(checked);
                    if (checked) setVisibility("public");
                  }}
                />
                <span>Official club track set</span>
              </label>
              <p>
                Mark this inventory as an official club track set. Official club track sets are always public.
              </p>
            </fieldset>
          )}

          <div className="piece-entry-heading">
            <h3>Add / update a track piece</h3>
          </div>

          <div className="piece-entry">
            <label>
              Piece type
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
              Length (m)
              <input
                value={length}
                onChange={(event) => setLength(event.target.value)}
                placeholder={
                  pieceType === "yellow-marker" || pieceType === "red-marker"
                    ? "Not required"
                    : "e.g. 0.825"
                }
                inputMode="decimal"
                disabled={pieceType === "yellow-marker" || pieceType === "red-marker"}
              />
            </label>

            <label>
              Quantity
              <input
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
                placeholder="e.g. 4"
                inputMode="numeric"
                min="0"
                step="1"
                type="number"
              />
              <span className="track-set-field-help">0 = unlimited</span>
            </label>

            <button type="button" className="secondary-button add-piece-button" onClick={addPiece}>
              Add / update
            </button>
          </div>

          {pieces.length > 0 && (
            <div className="piece-list">
              {pieces.map((piece) => (
                <div className="piece-row" key={piece.id}>
                  <div className="piece-row-name">
                    {pieceSymbol(piece)}
                    <span>{pieceLabel(piece.type)}</span>
                  </div>
                  <strong>
                    {piece.type === "yellow-marker" || piece.type === "red-marker"
                      ? "—"
                      : formatLength(piece.length)}
                  </strong>
                  <label className="piece-quantity-control">
                    <span>Qty</span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={piece.quantity === undefined ? 1 : piece.quantity}
                      onChange={(event) => updatePieceQuantity(piece.id, event.target.value)}
                      aria-label={`Quantity for ${piece.type} ${piece.length}`}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => removePiece(piece.id)}
                    aria-label={`Remove ${pieceLabel(piece.type)} ${
                      piece.type === "yellow-marker" || piece.type === "red-marker"
                        ? ""
                        : formatLength(piece.length)
                    }`}
                  >
                    ×
                  </button>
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
              <button
                type="button"
                className="secondary-button"
                onClick={resetEditor}
                disabled={saving}
              >
                Cancel edit
              </button>
            )}
          </div>
        </form>
      </section>

      <section className="saved-track-sets">
        <div className="saved-track-sets-heading">
          <div className="saved-track-sets-title">
            <p className="eyebrow">MY TRACK SETS</p>
            <h2>Saved track sets</h2>
          </div>
          <label className="track-set-search">
            <span aria-hidden="true">⌕</span>
            <input
              value={trackSetSearch}
              onChange={(event) => setTrackSetSearch(event.target.value)}
              placeholder="Search track sets..."
              aria-label="Search track sets"
            />
          </label>
        </div>

        {loading ? (
          <p className="section-intro">Loading your track sets...</p>
        ) : filteredTrackSets.length === 0 ? (
          <div className="empty-track-sets">
            <p>{trackSets.length === 0 ? "No track sets saved yet." : "No track sets match your search."}</p>
            <span>
              {trackSets.length === 0
                ? "Create your first club track inventory using the form."
                : "Try a different name or description."}
            </span>
          </div>
        ) : (
          <div className="track-set-cards">
            {filteredTrackSets.map((trackSet) => {
              const isPublic = trackSet.visibility === "public";
              return (
                <article
  className={`track-set-card ${
    trackSet.officialClubTrackSet === true ? "official-club-track-set" : ""
  }`}
  key={trackSet.id}
>
                  <div className="track-set-card-heading">
                    <div className="track-set-card-main">
                      <h3>{trackSet.name}</h3>
                      {trackSet.description && <p>{trackSet.description}</p>}
                    </div>
                    <div className="track-set-card-meta-row">
                      <span className={`track-set-visibility-badge ${isPublic ? "public" : "private"}`}>
                        {isPublic ? "🌐 Public" : "🔒 Private"}
                      </span>
                      {trackSet.officialClubTrackSet === true && (
                        <span className="track-set-official-badge">Official club</span>
                      )}
                      <div className="track-set-card-actions">
                        <button type="button" onClick={() => beginEditTrackSet(trackSet)}>
                          ✎ Edit
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            changeTrackSetVisibility(trackSet, isPublic ? "private" : "public")
                          }
                          disabled={trackSet.officialClubTrackSet === true}
                        >
                          {isPublic ? "🔒 Make private" : "🌐 Make public"}
                        </button>
                        <button type="button" className="danger-action" onClick={() => deleteTrackSet(trackSet.id)}>
                          🗑 Delete
                        </button>
                      </div>
                    </div>
                  </div>

                  {renderInventoryTable(trackSet.pieces)}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="saved-track-sets public-track-sets">
        <div className="saved-track-sets-heading">
          <div>
            <p className="eyebrow">PUBLIC TRACK SETS</p>
            <h2>Track sets shared by other users</h2>
          </div>
        </div>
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
              <article
  className={`track-set-card ${
    trackSet.officialClubTrackSet === true ? "official-club-track-set" : ""
  }`}
  key={trackSet.id}
>
                <div className="track-set-card-heading">
                  <div className="track-set-card-main">
                    <h3>{trackSet.name}</h3>
                    {trackSet.description && <p>{trackSet.description}</p>}
                  </div>
                  <div className="track-set-card-meta-row">
                    <span className="track-set-visibility-badge public">🌐 Public</span>
                    {trackSet.officialClubTrackSet === true && (
                      <span className="track-set-official-badge">Official club</span>
                    )}
                    <div className="track-set-card-actions">
                      <button type="button" onClick={() => copyPublicTrackSet(trackSet)}>
                        Copy to my track sets
                      </button>
                    </div>
                  </div>
                </div>
                {renderInventoryTable(trackSet.pieces)}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
