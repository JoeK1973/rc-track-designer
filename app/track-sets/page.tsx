import TrackSetManager from "@/components/TrackSetManager";

export default function TrackSetsPage() {
  return (
    <main>
      <section className="track-sets-page">
        <div className="page-heading track-sets-page-heading">
          <p className="eyebrow">TRACK SETS</p>
          <h1>My Track Sets</h1>
          <div className="track-sets-page-heading-row">
            <p>Manage the physical track-piece inventories you have created.</p>
            <button
              type="button"
              className="primary-button create-track-set-header-button"
              onClick={() => { window.location.href = "/track-sets/new"; }}
            >
              <span aria-hidden="true">＋</span> Create Track Set
            </button>
          </div>
        </div>
        <TrackSetManager mode="list" />
      </section>
    </main>
  );
}
