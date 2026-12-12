/** Canvas: the side panel of File version history. */
export function NothingIsLost() {
  return (
    <aside className="flex flex-col gap-3.5" aria-label="Going back">
      <div className="vx-dark-card flex flex-col gap-2.5 p-[18px]">
        <h2 className="m-0 font-sans text-base font-bold">Nothing is ever lost</h2>
        <p className="m-0 text-sm leading-relaxed text-on-dark-muted">
          Every merged change is a saved version. You can open, download or bring back any of them,
          including decks, PDFs and videos.
        </p>
      </div>
      <div className="vx-card flex flex-col gap-2.5 p-4">
        <h2 className="m-0 font-sans text-[15px] font-bold">Three ways to go back</h2>
        <p className="m-0 text-sm leading-normal text-muted">
          <b className="text-text">One file:</b> Compare, then Restore this version.
        </p>
        <p className="m-0 text-sm leading-normal text-muted">
          <b className="text-text">A whole pull request:</b> open the merged PR and click Undo this
          change.
        </p>
        <p className="m-0 text-sm leading-normal text-muted">
          <b className="text-text">Everything:</b> an admin restores a nightly backup.
        </p>
      </div>
      <p className="vx-box-warn m-0">
        Restoring is itself a pull request, so it is reviewed and can be undone too.
      </p>
    </aside>
  );
}
