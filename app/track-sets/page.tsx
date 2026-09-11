import TrackSetManager from "@/components/TrackSetManager";

export default function TrackSetsPage() {
  return (
    <main>
      <section className="track-sets-page">
        <div className="page-heading track-sets-page-heading">
          <p className="eyebrow">TRACK SETS</p>
          <h1>My Track Sets</h1>
          <p>Manage the physical track-piece inventories you have created.</p>
        </div>
        <TrackSetManager mode="list" />
      </section>
    </main>
  );
}
