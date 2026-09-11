import TrackSetManager from "@/components/TrackSetManager";

export default function TrackSetsPage() {
  return (
    <main>
      <section className="track-sets-page">
        <div className="page-heading">
          <p className="eyebrow">CLUB INVENTORY</p>
          <h1>My Track Sets</h1>
          <p>
            Define the physical straight and oval-end track pieces available for each named club set.
          </p>
        </div>

        <TrackSetManager />
      </section>
    </main>
  );
}
