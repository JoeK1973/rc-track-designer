import Header from "@/components/Header";
import TrackDesigner from "@/components/TrackDesigner";

export default function DesignerPage() {
  return (
    <main>
      <Header />
      <section className="designer-page">
        <TrackDesigner />
      </section>
    </main>
  );
}
