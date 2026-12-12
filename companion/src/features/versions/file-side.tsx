import type { DiffLine } from '@/server/versions/diff';
import type { FileAtVersion } from '@/server/versions/history';
import { humanSize } from '@/server/lib/format';

const IMAGE = /\.(png|jpe?g|gif|webp|svg)$/i;
const VIDEO = /\.(mp4|webm|mov)$/i;

/** One side of the comparison: text lines with changes marked, or a preview and size for media. */
export function FileSide({
  heading,
  file,
  lines,
  path,
  downloadUrl,
}: {
  heading: string;
  file: FileAtVersion;
  lines: DiffLine[] | null;
  path: string;
  downloadUrl: string;
}) {
  return (
    <section className="vx-card min-w-0 overflow-hidden" aria-label={heading}>
      <h2 className="border-b border-line bg-strong px-4 py-2 text-sm font-semibold">{heading}</h2>
      {!file.exists ? (
        <p className="px-4 py-6 text-muted">The file does not exist in this version.</p>
      ) : lines ? (
        <pre className="overflow-x-auto py-2 font-mono text-[13px] leading-6">
          {lines.map((l, i) => (
            <div
              key={i}
              className={`px-4 ${l.kind === 'removed' ? 'bg-bad-soft' : l.kind === 'added' ? 'bg-ok-soft' : ''}`}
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
              alt={`Preview: ${heading}`}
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
          <p className="text-[15px]">
            {humanSize(file.size)}
            {file.lfs ? ' · stored with Git LFS' : ''}
          </p>
        </div>
      )}
    </section>
  );
}
