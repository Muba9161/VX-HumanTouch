import type { DiffLine } from '@/server/versions/diff';
import type { FileAtVersion } from '@/server/versions/history';
import { humanSize } from '@/server/lib/format';
import type { ReactNode } from 'react';

const IMAGE = /\.(png|jpe?g|gif|webp|svg)$/i;
const VIDEO = /\.(mp4|webm|mov)$/i;

/** One side of the comparison (canvas): a header bar, then the text with changes marked, or a preview and size. */
export function FileSide({
  heading,
  file,
  lines,
  path,
  downloadUrl,
}: {
  heading: ReactNode;
  file: FileAtVersion;
  lines: DiffLine[] | null;
  path: string;
  downloadUrl: string;
}) {
  return (
    <section className="vx-table min-w-0">
      <h2 className="m-0 border-b border-line bg-strong px-4 py-2.5 font-sans text-sm font-normal">
        {heading}
      </h2>
      {!file.exists ? (
        <p className="m-0 px-4 py-6 text-muted">The file does not exist in this version.</p>
      ) : lines ? (
        <pre className="m-0 overflow-x-auto px-4 py-3.5 font-mono text-sm leading-[1.8] text-muted">
          {lines.map((l, i) => (
            <div
              key={i}
              className={
                l.kind === 'removed'
                  ? 'rounded bg-bad-soft px-1.5 text-bad'
                  : l.kind === 'added'
                    ? 'rounded bg-ok-soft px-1.5 text-ok'
                    : ''
              }
            >
              <span className="sr-only">
                {l.kind === 'removed' ? 'Removed: ' : l.kind === 'added' ? 'Added: ' : ''}
              </span>
              {l.text || ' '}
            </div>
          ))}
        </pre>
      ) : (
        <div className="grid gap-3 p-4">
          {IMAGE.test(path) ? (
            // eslint-disable-next-line @next/next/no-img-element -- previews come from Forgejo, any size
            <img
              src={downloadUrl}
              alt="Preview of this version"
              className="max-h-80 w-auto rounded-lg border border-line object-contain"
              loading="lazy"
            />
          ) : VIDEO.test(path) ? (
            <video
              src={downloadUrl}
              controls
              preload="metadata"
              className="max-h-80 w-full rounded-lg border border-line"
            />
          ) : null}
          <p className="m-0 text-[15px]">
            {humanSize(file.size)}
            {file.lfs ? ' · stored with Git LFS' : ''}
          </p>
        </div>
      )}
    </section>
  );
}
