"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { onAuthStateChanged, type User } from "firebase/auth";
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
import { formatLength } from "@/lib/formatLength";
import * as XLSX from "xlsx";

type PieceType = "straight" | "oval" | "yellow-marker" | "red-marker";

type PreviewPiece = {
  instanceId: string;
  type: PieceType;
  length: number;
  rotation: number;
  x: number;
  y: number;
};

type CanvasPoint = { x: number; y: number };

type ConnectionEndpoint = {
  instanceId: string;
  piece: PreviewPiece;
  endpoint: CanvasPoint;
};

type ConnectionNode = {
  endpoints: ConnectionEndpoint[];
  point: CanvasPoint;
};

type PickingListRow = {
  key: string;
  label: string;
  quantity: number;
};

type TrackDesign = {
  id: string;
  name: string;
  ownerId: string;
  visibility?: "private" | "public";
  trackLength: number;
  trackWidth: number;
  rostrum: string;
  trackSetId: string;
  placedPieces: unknown[];
  createdAt?: { toDate?: () => Date };
  updatedAt?: { toDate?: () => Date };
};

function distanceBetween(first: CanvasPoint, second: CanvasPoint) {
  return Math.hypot(first.x - second.x, first.y - second.y);
}

function getPieceEndpoints(piece: PreviewPiece, trackLength: number, trackWidth: number): [CanvasPoint, CanvasPoint] {
  const centreX = (piece.x / 100) * trackLength;
  const centreY = (piece.y / 100) * trackWidth;
  if (piece.type === "yellow-marker" || piece.type === "red-marker") {
    const centre = { x: centreX, y: centreY };
    return [centre, centre];
  }
  const angle = (piece.rotation * Math.PI) / 180;
  const halfLength = Number(piece.length) / 2;
  return [
    { x: centreX - Math.cos(angle) * halfLength, y: centreY - Math.sin(angle) * halfLength },
    { x: centreX + Math.cos(angle) * halfLength, y: centreY + Math.sin(angle) * halfLength },
  ];
}

function getRequiredEndpoints(piece: PreviewPiece, trackLength: number, trackWidth: number): CanvasPoint[] {
  if (piece.type === "yellow-marker" || piece.type === "red-marker") return [];
  const [start, end] = getPieceEndpoints(piece, trackLength, trackWidth);
  return piece.type === "straight" ? [start, end] : [start];
}

function findConnectionNodes(pieces: PreviewPiece[], trackLength: number, trackWidth: number): ConnectionNode[] {
  const CONNECTION_TOLERANCE_METRES = 0.35;
  const requiredEndpoints: ConnectionEndpoint[] = pieces.flatMap((piece) =>
    getRequiredEndpoints(piece, trackLength, trackWidth).map((endpoint) => ({ instanceId: piece.instanceId, piece, endpoint }))
  );
  const nodes: ConnectionNode[] = [];
  for (const connectionEndpoint of requiredEndpoints) {
    const existingNode = nodes.find((node) =>
      node.endpoints.some((existingEndpoint) =>
        existingEndpoint.instanceId !== connectionEndpoint.instanceId &&
        distanceBetween(existingEndpoint.endpoint, connectionEndpoint.endpoint) <= CONNECTION_TOLERANCE_METRES
      )
    );
    if (!existingNode) {
      nodes.push({ endpoints: [connectionEndpoint], point: { ...connectionEndpoint.endpoint } });
      continue;
    }
    existingNode.endpoints.push(connectionEndpoint);
    existingNode.point = {
      x: existingNode.endpoints.reduce((sum, item) => sum + item.endpoint.x, 0) / existingNode.endpoints.length,
      y: existingNode.endpoints.reduce((sum, item) => sum + item.endpoint.y, 0) / existingNode.endpoints.length,
    };
  }
  return nodes.filter((node) => new Set(node.endpoints.map((endpoint) => endpoint.instanceId)).size >= 2);
}

function getConnectionDirection(connectionEndpoint: ConnectionEndpoint, trackLength: number, trackWidth: number): CanvasPoint {
  const centre = {
    x: (connectionEndpoint.piece.x / 100) * trackLength,
    y: (connectionEndpoint.piece.y / 100) * trackWidth,
  };
  const dx = centre.x - connectionEndpoint.endpoint.x;
  const dy = centre.y - connectionEndpoint.endpoint.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return { x: 0, y: 0 };
  return { x: dx / length, y: dy / length };
}

function angleBetweenDirections(first: CanvasPoint, second: CanvasPoint) {
  const dot = first.x * second.x + first.y * second.y;
  const firstLength = Math.hypot(first.x, first.y);
  const secondLength = Math.hypot(second.x, second.y);
  if (firstLength === 0 || secondLength === 0) return 0;
  const cosine = Math.max(-1, Math.min(1, dot / (firstLength * secondLength)));
  return Math.acos(cosine) * (180 / Math.PI);
}

function calculateConnectorRequirements(pieces: PreviewPiece[], trackLength: number, trackWidth: number) {
  const CONNECTOR_ANGLE_TOLERANCE_DEGREES = 10;
  const requirements = { tPiece: 0, fortyFive: 0, straightJoin: 0 };
  for (const node of findConnectionNodes(pieces, trackLength, trackWidth)) {
    const uniquePieces = Array.from(new Map(node.endpoints.map((endpoint) => [endpoint.instanceId, endpoint])).values());
    if (uniquePieces.length === 3) { requirements.tPiece += 1; continue; }
    if (uniquePieces.length !== 2) continue;
    const angle = angleBetweenDirections(
      getConnectionDirection(uniquePieces[0], trackLength, trackWidth),
      getConnectionDirection(uniquePieces[1], trackLength, trackWidth)
    );
    if (Math.abs(angle - 180) <= CONNECTOR_ANGLE_TOLERANCE_DEGREES) { requirements.straightJoin += 1; continue; }
    if (Math.abs(angle - 135) <= CONNECTOR_ANGLE_TOLERANCE_DEGREES) requirements.fortyFive += 1;
  }
  return requirements;
}

function calculatePickingList(pieces: PreviewPiece[], trackLength: number, trackWidth: number): PickingListRow[] {
  const straightLengths = new Map<number, number>();
  const ovalLengths = new Map<number, number>();
  let yellowMarker = 0;
  let redMarker = 0;
  for (const piece of pieces) {
    if (piece.type === "straight") {
      const length = Number(piece.length);
      if (Number.isFinite(length) && length > 0) straightLengths.set(length, (straightLengths.get(length) ?? 0) + 1);
    } else if (piece.type === "oval") {
      const length = Number(piece.length);
      if (Number.isFinite(length) && length > 0) ovalLengths.set(length, (ovalLengths.get(length) ?? 0) + 1);
    } else if (piece.type === "yellow-marker") {
      yellowMarker += 1;
    } else if (piece.type === "red-marker") {
      redMarker += 1;
    }
  }
  const connectors = calculateConnectorRequirements(pieces, trackLength, trackWidth);
  const rows: PickingListRow[] = [];
  Array.from(straightLengths.entries()).sort(([a], [b]) => a - b).forEach(([length, quantity]) => rows.push({ key: `straight-${length}`, label: `${formatLength(length)} Straight`, quantity }));
  Array.from(ovalLengths.entries()).sort(([a], [b]) => a - b).forEach(([length, quantity]) => rows.push({ key: `oval-${length}`, label: `${formatLength(length)} (W)`, quantity }));
  if (yellowMarker > 0) rows.push({ key: "yellow-marker", label: "Yellow Marker", quantity: yellowMarker });
  if (redMarker > 0) rows.push({ key: "red-marker", label: "Red Marker", quantity: redMarker });
  if (connectors.tPiece > 0) rows.push({ key: "t-piece", label: "T-Piece", quantity: connectors.tPiece });
  if (connectors.fortyFive > 0) rows.push({ key: "forty-five", label: "45°", quantity: connectors.fortyFive });
  if (connectors.straightJoin > 0) rows.push({ key: "straight-join", label: "Straight Join", quantity: connectors.straightJoin });
  return rows;
}

function pickingRowSortKey(row: PickingListRow): [number, number] {
  if (row.key.startsWith("straight-")) return [0, Number(row.key.replace("straight-", ""))];
  if (row.key.startsWith("oval-")) return [1, Number(row.key.replace("oval-", ""))];
  const order: Record<string, number> = { "yellow-marker": 2, "red-marker": 3, "t-piece": 4, "forty-five": 5, "straight-join": 6 };
  return [order[row.key] ?? 99, 0];
}

function exportPickingListsToExcel(selectedTracks: TrackDesign[]) {
  const trackLists = selectedTracks.map((track) => {
    const pieces = Array.isArray(track.placedPieces) ? (track.placedPieces as PreviewPiece[]) : [];
    return { track, rows: calculatePickingList(pieces, Number(track.trackLength) || 12, Number(track.trackWidth) || 8) };
  });
  const rowsByKey = new Map<string, PickingListRow>();
  for (const { rows } of trackLists) for (const row of rows) if (!rowsByKey.has(row.key)) rowsByKey.set(row.key, row);
  const orderedRows = Array.from(rowsByKey.values()).sort((a, b) => {
    const aKey = pickingRowSortKey(a);
    const bKey = pickingRowSortKey(b);
    return aKey[0] - bKey[0] || aKey[1] - bKey[1];
  });
  const worksheetData: Array<Array<string | number>> = [
    ["Track Piece", ...trackLists.map(({ track }) => track.name || "Untitled Track")],
    ...orderedRows.map((row) => [row.label, ...trackLists.map(({ rows }) => rows.find((item) => item.key === row.key)?.quantity ?? 0)]),
  ];
  const worksheet = XLSX.utils.aoa_to_sheet(worksheetData);
  worksheet["!cols"] = [{ wch: 24 }, ...trackLists.map(() => ({ wch: 18 }))];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Picking Lists");
  XLSX.writeFile(workbook, `track-picking-lists-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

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
        style={{
          aspectRatio: `${trackLength} / ${trackWidth}`,
        }}
      >
        {pieces.map((piece) => {
const pieceLengthPercent =
  (piece.length / trackLength) * 100;

          return (
            <div
              key={piece.instanceId}
              className={`track-preview-piece ${
                piece.type === "oval"
                  ? "track-preview-piece-oval"
                  : ""
              }`}
              style={{
left: `${piece.x}%`,
top: `${piece.y}%`,
                width: `${pieceLengthPercent}%`,
                transform: `translate(-50%, -50%) rotate(${piece.rotation}deg)`,
              }}
            >
              <div className="track-preview-piece-line" />

              {piece.type === "oval" && (
                <div className="track-preview-piece-oval-end" />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function TracksPage() {
  const [user, setUser] = useState<User | null>(null);
  const [tracks, setTracks] = useState<TrackDesign[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deletingTrackId, setDeletingTrackId] = useState<string | null>(null);
  const [exportMode, setExportMode] = useState(false);
  const [selectedTrackIds, setSelectedTrackIds] = useState<Set<string>>(new Set());
  const [exporting, setExporting] = useState(false);
  useEffect(() => {
    const requestedTrackId = new URLSearchParams(window.location.search).get("track");

    if (requestedTrackId) {
      window.location.replace(
        `/designer?track=${encodeURIComponent(requestedTrackId)}`
      );
    }
  }, []);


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
          setSelectedTrackIds((current) => {
            const availableIds = new Set(savedTracks.map((track) => track.id));
            return new Set(Array.from(current).filter((trackId) => availableIds.has(trackId)));
          });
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

  const selectedTracks = useMemo(
    () => tracks.filter((track) => selectedTrackIds.has(track.id)),
    [tracks, selectedTrackIds]
  );

  const allTracksSelected = tracks.length > 0 && selectedTrackIds.size === tracks.length;

  function toggleTrackSelection(trackId: string) {
    setSelectedTrackIds((current) => {
      const next = new Set(current);
      if (next.has(trackId)) next.delete(trackId);
      else next.add(trackId);
      return next;
    });
  }

  function toggleSelectAllTracks() {
    setSelectedTrackIds(allTracksSelected ? new Set() : new Set(tracks.map((track) => track.id)));
  }

  function handleExcelExport() {
    if (selectedTracks.length === 0 || exporting) return;

    setExporting(true);
    setError("");

    try {
      exportPickingListsToExcel(selectedTracks);
      setSelectedTrackIds(new Set());
      setExportMode(false);
    } catch (exportError) {
      console.error(exportError);
      setError("Unable to export the selected picking lists. Please try again.");
    } finally {
      setExporting(false);
    }
  }

  function enterExportMode() {
    setError("");
    setSelectedTrackIds(new Set());
    setExportMode(true);
  }

  function exitExportMode() {
    if (exporting) return;
    setSelectedTrackIds(new Set());
    setExportMode(false);
    setError("");
  }

  async function deleteTrack(trackId: string, trackName: string) {
  if (!user) return;

  const confirmed = window.confirm(
    `Are you sure you want to delete "${trackName}"? This cannot be undone.`
  );

  if (!confirmed) return;

  setDeletingTrackId(trackId);
  setError("");

  try {
    await deleteDoc(doc(db, "trackDesigns", trackId));
    setSelectedTrackIds((current) => {
      const next = new Set(current);
      next.delete(trackId);
      return next;
    });
  } catch (deleteError) {
    console.error(deleteError);
    setError("Unable to delete this track. Please try again.");
  } finally {
    setDeletingTrackId(null);
  }
}

  if (!loading && !user) {
    return (
      <main className="tracks-page">
        <section className="tracks-empty">
          <h1>My Tracks</h1>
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
          <h1>My Tracks</h1>
          <p>
            View and manage the RC track layouts you have created.
          </p>
        </div>

        <div className="tracks-header-actions">
          {!exportMode && (
            <button
              type="button"
              className="tracks-export-button"
              onClick={enterExportMode}
              disabled={tracks.length === 0 || exporting}
            >
              Export picking lists
            </button>
          )}

          <Link href="/designer" className="tracks-primary-button">
            + New Track
          </Link>
        </div>
      </div>

      {exportMode && tracks.length > 0 && (
        <div className="tracks-selection-toolbar">
          <div className="tracks-selection-toolbar-copy">
            <strong>Export picking lists</strong>
            <span>Select the tracks you want to include in the Excel spreadsheet.</span>
          </div>

          <div className="tracks-selection-actions">
            <span className="tracks-selection-count">
              {selectedTracks.length} of {tracks.length} selected
            </span>

            <button
              type="button"
              className="tracks-secondary-button"
              onClick={toggleSelectAllTracks}
              disabled={exporting}
            >
              {allTracksSelected ? "Clear selection" : "Select all"}
            </button>

            <button
              type="button"
              className="tracks-export-button"
              onClick={handleExcelExport}
              disabled={selectedTracks.length === 0 || exporting}
            >
              {exporting
                ? "Exporting..."
                : `Export selected${selectedTracks.length > 0 ? ` (${selectedTracks.length})` : ""}`}
            </button>

            <button
              type="button"
              className="tracks-cancel-button"
              onClick={exitExportMode}
              disabled={exporting}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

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
          <h2>No tracks yet</h2>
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
            <article className={`saved-track-card ${selectedTrackIds.has(track.id) ? "saved-track-card-selected" : ""}`} key={track.id}>
              {exportMode && (
                <label className="saved-track-select-control">
                  <input
                    type="checkbox"
                    checked={selectedTrackIds.has(track.id)}
                    onChange={() => toggleTrackSelection(track.id)}
                    aria-label={`Select ${track.name} for Excel export`}
                  />
                  <span>Include in export</span>
                </label>
              )}
              <TrackPreview track={track} />  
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
  <a
    href={`/designer?track=${encodeURIComponent(track.id)}`}
    className="saved-track-open-button"
    onClick={(event) => {
      event.stopPropagation();
    }}
  >
    Open track
  </a>

  <button
    type="button"
    className="saved-track-delete-button"
    onClick={() => deleteTrack(track.id, track.name)}
    disabled={deletingTrackId === track.id}
  >
    {deletingTrackId === track.id ? "Deleting…" : "Delete"}
  </button>
</div>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
