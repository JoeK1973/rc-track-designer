"use client";

import { useEffect, useMemo, useState } from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { onAuthStateChanged, type User } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { db } from "@/lib/firestore";
import { formatLength } from "@/lib/formatLength";

type Piece = {
  id: string;
  type: "straight" | "oval";
  length: number;
};

type TrackSet = {
  id: string;
  name: string;
  ownerId: string;
  pieces: Piece[];
};

type RostrumPosition = "top" | "bottom" | "left" | "right";

export default function TrackDesigner() {
  const [user, setUser] = useState<User | null>(null);
  const [trackSets, setTrackSets] = useState<TrackSet[]>([]);
  const [selectedSetId, setSelectedSetId] = useState("");
  const [trackLength, setTrackLength] = useState(12);
  const [trackWidth, setTrackWidth] = useState(8);
  const [rostrum, setRostrum] = useState<RostrumPosition>("bottom");
  const [settingsOpen, setSettingsOpen] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let unsubscribeSets: (() => void) | undefined;

    const unsubscribeAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);

      if (unsubscribeSets) unsubscribeSets();

      if (!currentUser) {
        setTrackSets([]);
        setLoading(false);
        return;
      }

      const q = query(
        collection(db, "trackSets"),
        where("ownerId", "==", currentUser.uid)
      );

      unsubscribeSets = onSnapshot(
        q,
        (snapshot) => {
          const sets = snapshot.docs.map((item) => ({
            id: item.id,
            ...(item.data() as Omit<TrackSet, "id">),
          }));

          setTrackSets(sets);
          setSelectedSetId((current) =>
            current && sets.some((set) => set.id === current)
              ? current
              : sets[0]?.id ?? ""
          );
          setLoading(false);
        },
        (snapshotError) => {
          console.error(snapshotError);
          setError("Unable to load your track sets.");
          setLoading(false);
        }
      );
    });

    return () => {
      unsubscribeAuth();
      if (unsubscribeSets) unsubscribeSets();
    };
  }, []);

  const selectedSet = useMemo(
    () => trackSets.find((set) => set.id === selectedSetId),
    [trackSets, selectedSetId]
  );

  const safeLength = Math.max(1, Math.min(50, Number(trackLength) || 1));
  const safeWidth = Math.max(1, Math.min(50, Number(trackWidth) || 1));

  return (
    <div className="designer-shell">
      <div className="designer-toolbar">
        <div>
          <p className="eyebrow">NEW TRACK DESIGN</p>
          <h1>Track Designer</h1>
        </div>

        <button
          className="designer-settings-toggle"
          onClick={() => setSettingsOpen((open) => !open)}
          aria-expanded={settingsOpen}
        >
          ⚙ Settings
        </button>
      </div>

      {settingsOpen && (
        <section className="designer-settings-panel">
          <div className="settings-heading">
            <div>
              <h2>Track settings</h2>
              <p>Set the physical size of the racing area and where the rostrum is located.</p>
            </div>
            <button onClick={() => setSettingsOpen(false)} aria-label="Close settings">×</button>
          </div>

          <div className="settings-fields">
            <label>
              Track length
              <div className="input-with-unit">
                <input
                  type="number"
                  min="1"
                  max="50"
                  step="0.1"
                  value={trackLength}
                  onChange={(event) => setTrackLength(Number(event.target.value))}
                />
                <span>m</span>
              </div>
            </label>

            <label>
              Track width
              <div className="input-with-unit">
                <input
                  type="number"
                  min="1"
                  max="50"
                  step="0.1"
                  value={trackWidth}
                  onChange={(event) => setTrackWidth(Number(event.target.value))}
                />
                <span>m</span>
              </div>
            </label>

            <fieldset className="rostrum-picker">
              <legend>Rostrum position</legend>
              <div className="rostrum-options">
                {(["top", "bottom", "left", "right"] as RostrumPosition[]).map((position) => (
                  <button
                    type="button"
                    key={position}
                    className={rostrum === position ? "active" : ""}
                    onClick={() => setRostrum(position)}
                  >
                    {position}
                  </button>
                ))}
              </div>
            </fieldset>
          </div>
        </section>
      )}

      <div className="designer-workspace">
        <aside className="track-pieces-panel">
          <div>
            <p className="eyebrow">TRACK PIECES</p>
            <h2>Available pieces</h2>
          </div>

          {!user && !loading && (
            <p className="designer-note">Log in to load your saved club track sets.</p>
          )}

          {loading && <p className="designer-note">Loading track sets...</p>}

          {user && !loading && trackSets.length === 0 && (
            <p className="designer-note">
              You have no saved track sets yet. Create one first, then return here.
            </p>
          )}

          {user && trackSets.length > 0 && (
            <>
              <label className="track-set-select">
                Track set
                <select
                  value={selectedSetId}
                  onChange={(event) => setSelectedSetId(event.target.value)}
                >
                  {trackSets.map((set) => (
                    <option key={set.id} value={set.id}>{set.name}</option>
                  ))}
                </select>
              </label>

              <div className="designer-piece-list">
                {selectedSet?.pieces.map((piece) => (
                  <div className="designer-piece-card" key={piece.id}>
                    <div className={`designer-piece-graphic ${piece.type}`}>
                      <span className="piece-line"></span>
                      {piece.type === "oval" && <span className="piece-oval"></span>}
                    </div>
                    <div>
                      <strong>{formatLength(piece.length)}</strong>
                      <span>{piece.type === "straight" ? "Straight" : "Oval end"}</span>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {error && <p className="designer-error">{error}</p>}

          <div className="designer-phase-note">
            <strong>Next step</strong>
            <span>These pieces will become draggable in Phase 4.2.</span>
          </div>
        </aside>

        <section className="track-canvas-section">
          <div className="canvas-heading">
            <div>
              <h2>Editable track area</h2>
              <p>{safeLength}m × {safeWidth}m · 1m grid</p>
            </div>
          </div>

          <div className="canvas-scroll">
            <div
              className={`track-canvas rostrum-${rostrum}`}
              style={{
                "--track-columns": safeLength,
                "--track-rows": safeWidth,
                aspectRatio: `${safeLength} / ${safeWidth}`,
              } as React.CSSProperties}
            >
              <div className="rostrum-label">ROSTRUM</div>

              <div className="canvas-dimensions canvas-dimensions-top">
                {safeLength}m
              </div>

              <div className="canvas-dimensions canvas-dimensions-side">
                {safeWidth}m
              </div>

              <div className="canvas-empty-message">
                <span>+</span>
                <strong>Your track design starts here</strong>
                <small>Drag pieces onto this grid in the next phase.</small>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
