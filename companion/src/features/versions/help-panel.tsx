/** Canvas: "Nothing is ever lost" (File version history). */
export function NothingIsLost() {
  return (
    <aside className="vx-card p-4" aria-labelledby="nothing-lost">
      <h2 id="nothing-lost" className="font-semibold">
        Nothing is ever lost
      </h2>
      <p className="mt-1 text-[15px] text-muted">
        Every merged change is a saved version. You can open, download or bring back any of them,
        including decks, PDFs and videos.
      </p>
      <h3 className="mt-3 text-sm font-semibold">Three ways to go back</h3>
      <ol className="mt-1 list-decimal space-y-1 pl-5 text-[15px]">
        <li>One file: Compare, then Restore this version.</li>
        <li>A whole pull request: open the merged PR and click Undo this change.</li>
        <li>Everything: an admin restores a nightly backup.</li>
      </ol>
      <p className="mt-3 text-sm text-muted">
        Restoring is itself a pull request, so it is reviewed and can be undone too.
      </p>
    </aside>
  );
}
