"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { onAuthStateChanged, type User } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { db } from "@/lib/firestore";
import { formatLength } from "@/lib/formatLength";

type Piece = { id: string; type: "straight" | "oval"; length: number };
type TrackSet = { id: string; name: string; ownerId: string; pieces: Piece[] };
type RostrumPosition = "top" | "bottom" | "left" | "right";

type PlacedPiece = Piece & {
  instanceId: string;
  x: number;
  y: number;
  rotation: number;
};

type DragPreview = Piece & { x: number; y: number };

const normaliseRotation = (rotation: number) => ((rotation % 360) + 360) % 360;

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

  const [placedPieces, setPlacedPieces] = useState<PlacedPiece[]>([]);
  const [draggingPiece, setDraggingPiece] = useState<Piece | null>(null);
  const [movingId, setMovingId] = useState<string | null>(null);
  const [dragPreview, setDragPreview] = useState<DragPreview | null>(null);
  const [selectedPieceId, setSelectedPieceId] = useState<string | null>(null);

  const canvasRef = useRef<HTMLDivElement>(null);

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

  const selectedPiece = useMemo(
    () => placedPieces.find((piece) => piece.instanceId === selectedPieceId) ?? null,
    [placedPieces, selectedPieceId]
  );

  const availableLengths = useMemo(() => {
    if (!selectedPiece || !selectedSet) return [];

    return [...new Set(
      selectedSet.pieces
        .filter((piece) => piece.type === selectedPiece.type)
        .map((piece) => Number(piece.length))
        .filter((length) => Number.isFinite(length) && length > 0)
    )].sort((a, b) => a - b);
  }, [selectedPiece, selectedSet]);

  const safeLength = Math.max(1, Math.min(50, Number(trackLength) || 1));
  const safeWidth = Math.max(1, Math.min(50, Number(trackWidth) || 1));

  function pointToCanvas(clientX: number, clientY: number) {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return null;

    if (
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    ) {
      return null;
    }

    return {
      x: Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100)),
      y: Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100)),
    };
  }

  function updateDragPreview(clientX: number, clientY: number) {
    if (!draggingPiece) return;
    const point = pointToCanvas(clientX, clientY);
    setDragPreview(point ? { ...draggingPiece, ...point } : null);
  }

  function startPaletteDrag(event: React.PointerEvent, piece: Piece) {
    event.preventDefault();
    setSelectedPieceId(null);
    setDraggingPiece(piece);
    setDragPreview(null);
  }

  function startMoving(event: React.PointerEvent, instanceId: string) {
    event.stopPropagation();
    event.preventDefault();
    setSelectedPieceId(instanceId);
    setMovingId(instanceId);
  }

  function rotateSelected(direction: -1 | 1) {
    if (!selectedPieceId) return;

    setPlacedPieces((current) =>
      current.map((piece) =>
        piece.instanceId === selectedPieceId
          ? {
              ...piece,
              rotation: normaliseRotation(piece.rotation + direction * 45),
            }
          : piece
      )
    );
  }

  function changeSelectedLength(direction: -1 | 1) {
    if (!selectedPieceId || !selectedPiece || availableLengths.length === 0) return;

    const currentIndex = availableLengths.findIndex(
      (length) => Math.abs(length - selectedPiece.length) < 0.000001
    );

    const safeIndex = currentIndex >= 0 ? currentIndex : 0;
    const nextIndex = Math.max(
      0,
      Math.min(availableLengths.length - 1, safeIndex + direction)
    );

    const nextLength = availableLengths[nextIndex];

    setPlacedPieces((current) =>
      current.map((piece) =>
        piece.instanceId === selectedPieceId
          ? { ...piece, length: nextLength }
          : piece
      )
    );
  }

  useEffect(() => {
    function handlePointerMove(event: PointerEvent) {
      if (draggingPiece) updateDragPreview(event.clientX, event.clientY);

      if (movingId) {
        const point = pointToCanvas(event.clientX, event.clientY);

        if (point) {
          setPlacedPieces((current) =>
            current.map((piece) =>
              piece.instanceId === movingId ? { ...piece, ...point } : piece
            )
          );
        }
      }
    }

    function handlePointerUp(event: PointerEvent) {
      const point = pointToCanvas(event.clientX, event.clientY);

      if (draggingPiece && point) {
        const instanceId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;

        setPlacedPieces((current) => [
          ...current,
          {
            ...draggingPiece,
            instanceId,
            rotation: 0,
            ...point,
          },
        ]);

        setSelectedPieceId(instanceId);
      }

      setDraggingPiece(null);
      setMovingId(null);
      setDragPreview(null);
    }

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, [draggingPiece, movingId]);

  const previewLengthPercent = dragPreview
    ? Math.min(100, (dragPreview.length / safeLength) * 100)
    : 0;

  const currentLengthIndex = selectedPiece
    ? availableLengths.findIndex(
        (length) => Math.abs(length - selectedPiece.length) < 0.000001
      )
    : -1;

  const atSmallestLength = currentLengthIndex <= 0;
  const atLargestLength =
    currentLengthIndex === -1 ||
    currentLengthIndex >= availableLengths.length - 1;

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

            <button onClick={() => setSettingsOpen(false)} aria-label="Close settings">
              ×
            </button>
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
                  onChange={(e) => setTrackLength(Number(e.target.value))}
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
                  onChange={(e) => setTrackWidth(Number(e.target.value))}
                />
                <span>m</span>
              </div>
            </label>

            <fieldset className="rostrum-picker">
              <legend>Rostrum position</legend>

              <div className="rostrum-options">
                {(["top", "bottom", "left", "right"] as RostrumPosition[]).map(
                  (position) => (
                    <button
                      type="button"
                      key={position}
                      className={rostrum === position ? "active" : ""}
                      onClick={() => setRostrum(position)}
                    >
                      {position}
                    </button>
                  )
                )}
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
                  onChange={(e) => {
                    setSelectedSetId(e.target.value);
                    setSelectedPieceId(null);
                  }}
                >
                  {trackSets.map((set) => (
                    <option key={set.id} value={set.id}>
                      {set.name}
                    </option>
                  ))}
                </select>
              </label>

              <div className="designer-piece-list">
                {selectedSet?.pieces.map((piece) => (
                  <button
                    className="designer-piece-card draggable-piece"
                    key={piece.id}
                    onPointerDown={(e) => startPaletteDrag(e, piece)}
                  >
                    <div className={`designer-piece-graphic ${piece.type}`}>
                      <span className="piece-line"></span>
                      {piece.type === "oval" && <span className="piece-oval"></span>}
                    </div>

                    <div>
                      <strong>{formatLength(piece.length)}</strong>
                      <span>{piece.type === "straight" ? "Straight" : "Oval end"}</span>
                    </div>
                  </button>
                ))}
              </div>
            </>
          )}

          {error && <p className="designer-error">{error}</p>}

          <div className="designer-phase-note">
            <strong>Phase 4.4</strong>
            <span>Resize a selected piece using only lengths from this track set.</span>
          </div>
        </aside>

        <section className="track-canvas-section">
          <div className="canvas-heading">
            <div>
              <h2>Editable track area</h2>
              <p>{safeLength}m × {safeWidth}m · 1m grid</p>
            </div>

            <span className="placed-count">{placedPieces.length} placed</span>
          </div>

          {selectedPiece && (
            <div className="piece-controls">
              <div className="piece-controls-info">
                <strong>
                  {selectedPiece.type === "straight" ? "Straight" : "Oval end"} ·{" "}
                  {formatLength(selectedPiece.length)}
                </strong>
                <span>
                  Rotation: {selectedPiece.rotation}° ·{" "}
                  {availableLengths.length} available lengths
                </span>
              </div>

              <div className="piece-edit-buttons">
                <div className="length-buttons">
                  <button
                    type="button"
                    onClick={() => changeSelectedLength(-1)}
                    disabled={atSmallestLength}
                    title="Use the next shorter available piece"
                  >
                    − <span>Length</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => changeSelectedLength(1)}
                    disabled={atLargestLength}
                    title="Use the next longer available piece"
                  >
                    + <span>Length</span>
                  </button>
                </div>

                <div className="rotation-buttons">
                  <button
                    type="button"
                    onClick={() => rotateSelected(-1)}
                    title="Rotate anti-clockwise 45 degrees"
                  >
                    ↺ <span>45°</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => rotateSelected(1)}
                    title="Rotate clockwise 45 degrees"
                  >
                    ↻ <span>45°</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="canvas-scroll">
            <div
              ref={canvasRef}
              onPointerDown={(event) => {
                if (event.target === event.currentTarget) setSelectedPieceId(null);
              }}
              className={`track-canvas rostrum-${rostrum} ${
                draggingPiece ? "is-droppable" : ""
              }`}
              style={
                {
                  "--track-columns": safeLength,
                  "--track-rows": safeWidth,
                  aspectRatio: `${safeLength} / ${safeWidth}`,
                } as CSSProperties
              }
            >
              <div className="rostrum-label">ROSTRUM</div>
              <div className="canvas-dimensions canvas-dimensions-top">{safeLength}m</div>
              <div className="canvas-dimensions canvas-dimensions-side">{safeWidth}m</div>

              {placedPieces.map((piece) => {
                const lengthPercent = Math.min(100, (piece.length / safeLength) * 100);

                return (
                  <div
                    key={piece.instanceId}
                    className={`placed-piece ${piece.type} ${
                      selectedPieceId === piece.instanceId ? "selected" : ""
                    }`}
                    style={{
                      left: `${piece.x}%`,
                      top: `${piece.y}%`,
                      width: `${lengthPercent}%`,
                      transform: `translate(-50%, -50%) rotate(${piece.rotation}deg)`,
                    }}
                    onPointerDown={(event) => startMoving(event, piece.instanceId)}
                  >
                    <span className="placed-line"></span>
                    {piece.type === "oval" && <span className="placed-oval"></span>}

                    <span
                      className="placed-length"
                      style={{
                        transform: `translateX(-50%) rotate(${-piece.rotation}deg)`,
                      }}
                    >
                      {formatLength(piece.length)}
                    </span>
                  </div>
                );
              })}

              {dragPreview && (
                <div
                  className={`placed-piece drag-preview ${dragPreview.type}`}
                  style={{
                    left: `${dragPreview.x}%`,
                    top: `${dragPreview.y}%`,
                    width: `${previewLengthPercent}%`,
                  }}
                >
                  <span className="placed-line"></span>
                  {dragPreview.type === "oval" && <span className="placed-oval"></span>}
                  <span className="placed-length">{formatLength(dragPreview.length)}</span>
                </div>
              )}

              {placedPieces.length === 0 && !dragPreview && (
                <div className="canvas-empty-message">
                  <span>+</span>
                  <strong>Your track design starts here</strong>
                  <small>Drag a track piece from the left onto the grid.</small>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
