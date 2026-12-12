import CsvUpload from "./csv-upload";

const workflow = [
  {
    title: "Inspect your data",
    description: "Find duplicates, missing values, and inconsistent entries in a CSV.",
  },
  {
    title: "Review suggestions",
    description: "See proposed changes and decide which ones belong in your data.",
  },
  {
    title: "Export with confidence",
    description: "Download the reviewed CSV alongside a record of your changes.",
  },
];

export default function Home() {
  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-6 py-5">
          <span
            aria-hidden="true"
            className="grid size-10 place-items-center rounded-xl bg-indigo-600 font-bold text-white"
          >
            C
          </span>
          <span className="text-base font-semibold tracking-tight">
            AI Data Cleanup Assistant
          </span>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-6xl px-6 py-16 sm:py-24">
        <span className="rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-sm font-medium text-indigo-800">
          Step 1 · CSV upload
        </span>
        <h1 className="mt-7 max-w-3xl text-4xl leading-tight font-semibold tracking-tight sm:text-6xl">
          Cleaner data.
          <br />
          Every change is your call.
        </h1>
        <p className="mt-6 max-w-2xl text-lg leading-relaxed text-slate-600">
          A focused workspace for finding CSV issues and reviewing AI-assisted
          suggestions before anything changes.
        </p>

        <CsvUpload />

        <section aria-labelledby="workflow-title" className="mt-14">
          <h2 id="workflow-title" className="text-lg font-semibold">
            The workflow we&apos;re building
          </h2>
          <ul className="mt-5 grid gap-4 md:grid-cols-3">
            {workflow.map((step) => (
              <li key={step.title} className="rounded-2xl border border-slate-200 bg-white p-6">
                <h3 className="text-base font-semibold">{step.title}</h3>
                <p className="mt-3 text-base leading-relaxed text-slate-600">
                  {step.description}
                </p>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
