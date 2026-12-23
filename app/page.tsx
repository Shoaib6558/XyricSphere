import { Boxes, Camera, ClipboardList, PackageCheck } from "lucide-react";

const modules = [
  { icon: Boxes, title: "Inventory", description: "Track equipment, consumables, and stock levels." },
  { icon: ClipboardList, title: "Assignments and returns", description: "Track who has each asset and its condition when returned." },
  { icon: Camera, title: "Entry photos", description: "Attach photos while posting or from a saved entry." },
];

export default function Home() {
  return (
    <>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-6 py-4 sm:px-10">
          <PackageCheck aria-hidden="true" className="size-6 text-brand" />
          <span className="text-lg font-semibold tracking-tight">XyricSphere</span>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-12 sm:px-10 sm:py-20">
        <section className="rounded-2xl border border-line bg-surface px-6 py-10 sm:px-12 sm:py-14">
          <h1 className="max-w-3xl text-4xl font-semibold tracking-tight sm:text-6xl">
            Office inventory and asset management
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-muted sm:text-lg">
            The XyricSphere foundation is in development for HR and Administration.
          </p>
        </section>
        <section className="mt-10" aria-labelledby="planned-modules">
          <h2 id="planned-modules" className="text-xl font-semibold">Planned modules</h2>
          <ul className="mt-4 grid gap-4 sm:grid-cols-3">
            {modules.map(({ icon: Icon, title, description }) => (
              <li key={title} className="rounded-xl border border-line bg-surface p-5">
                <div className="mb-4 grid size-10 place-items-center rounded-lg bg-tint text-brand">
                  <Icon aria-hidden="true" className="size-5" />
                </div>
                <h3 className="font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{description}</p>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </>
  );
}
