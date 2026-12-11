interface FlowFigureProps {
  src: string;
  alt: string;
  heading: string;
  lead: string;
  caption: string;
}

export default function FlowFigure({ src, alt, heading, lead, caption }: FlowFigureProps) {
  return (
    <section className="border-b-2 border-neutral-900 bg-neutral-50 py-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid items-center gap-10 lg:grid-cols-2">
          <div className="max-w-xl">
            <p className="text-xs font-semibold uppercase tracking-widest text-neutral-500">Illustrative flow</p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-neutral-900">{heading}</h2>
            <p className="mt-4 text-lg text-neutral-600">{lead}</p>
          </div>
          <figure className="border-2 border-neutral-900 bg-white p-6">
            <img src={src} alt={alt} className="mx-auto max-h-[420px] w-auto" />
            <figcaption className="mt-4 border-t border-neutral-200 pt-3 text-xs text-neutral-500">
              {caption}
            </figcaption>
          </figure>
        </div>
      </div>
    </section>
  );
}
