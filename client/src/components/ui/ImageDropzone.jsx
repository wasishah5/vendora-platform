import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED = /^image\/(jpeg|png|webp)$/;

// Multi-image dropzone with previews, remove, and drag-to-reorder.
//
// Tile shape:
//   { kind: 'existing', publicId, url }
//   { kind: 'new', file, previewUrl }
//
// Parent owns the array; this component just emits onChange(nextItems).
export function ImageDropzone({
  items,
  onChange,
  maxItems = 5,
  error,
}) {
  const inputRef = useRef(null);
  const [dragErr, setDragErr] = useState(null);
  const [draggingIdx, setDraggingIdx] = useState(null);

  // Revoke any object URLs we created when this component unmounts so we
  // don't leak. Only items we created have `previewUrl` we own.
  useEffect(() => {
    return () => {
      items.forEach((it) => {
        if (it.kind === 'new' && it.previewUrl) URL.revokeObjectURL(it.previewUrl);
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const remaining = maxItems - items.length;

  const addFiles = useCallback(
    (files) => {
      setDragErr(null);
      const list = Array.from(files);
      if (!list.length) return;

      const accepted = [];
      for (const f of list) {
        if (!ALLOWED.test(f.type)) {
          setDragErr(`Rejected ${f.name}: must be JPEG, PNG, or WebP`);
          continue;
        }
        if (f.size > MAX_BYTES) {
          setDragErr(`Rejected ${f.name}: max 5 MB`);
          continue;
        }
        accepted.push({
          kind: 'new',
          file: f,
          previewUrl: URL.createObjectURL(f),
        });
      }

      const next = [...items, ...accepted].slice(0, maxItems);
      if (items.length + accepted.length > maxItems) {
        setDragErr(`Only ${maxItems} images allowed — extras dropped`);
      }
      onChange(next);
    },
    [items, maxItems, onChange],
  );

  const onDrop = (e) => {
    e.preventDefault();
    if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files);
  };

  const onPick = (e) => {
    if (e.target.files?.length) addFiles(e.target.files);
    e.target.value = ''; // allow re-picking same file
  };

  const onRemove = (idx) => {
    const removed = items[idx];
    if (removed?.kind === 'new' && removed.previewUrl) {
      URL.revokeObjectURL(removed.previewUrl);
    }
    onChange(items.filter((_, i) => i !== idx));
  };

  const onDragStart = (idx) => () => setDraggingIdx(idx);
  const onTileDragOver = (idx) => (e) => {
    e.preventDefault();
    if (draggingIdx === null || draggingIdx === idx) return;
    const next = [...items];
    const [moved] = next.splice(draggingIdx, 1);
    next.splice(idx, 0, moved);
    setDraggingIdx(idx);
    onChange(next);
  };
  const onDragEnd = () => setDraggingIdx(null);

  const message = useMemo(() => {
    if (error) return error;
    if (dragErr) return dragErr;
    return null;
  }, [error, dragErr]);

  return (
    <div className="space-y-2">
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={onDrop}
        className={`grid grid-cols-2 gap-3 rounded-lg border-2 border-dashed p-3 sm:grid-cols-3 md:grid-cols-5 ${
          message ? 'border-red-300 bg-red-50/40' : 'border-slate-300 bg-slate-50'
        }`}
      >
        {items.map((it, idx) => {
          const url = it.kind === 'existing' ? it.url : it.previewUrl;
          return (
            <div
              key={(it.publicId || it.previewUrl) + ':' + idx}
              draggable
              onDragStart={onDragStart(idx)}
              onDragOver={onTileDragOver(idx)}
              onDragEnd={onDragEnd}
              className={`group relative aspect-square cursor-move overflow-hidden rounded-md border border-slate-200 bg-white ${
                draggingIdx === idx ? 'ring-2 ring-navy/40' : ''
              }`}
              title="Drag to reorder"
            >
              <img src={url} alt="" className="h-full w-full object-cover" />
              <button
                type="button"
                onClick={() => onRemove(idx)}
                className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-white/90 text-xs font-medium text-slate-700 shadow hover:bg-white"
                aria-label="Remove image"
              >
                ×
              </button>
              {idx === 0 && (
                <span className="absolute bottom-1 left-1 rounded bg-navy px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-white">
                  Cover
                </span>
              )}
            </div>
          );
        })}

        {remaining > 0 && (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="grid aspect-square place-items-center rounded-md border border-dashed border-slate-300 bg-white text-xs text-slate-500 hover:border-navy hover:text-navy"
          >
            <span className="text-center leading-tight">
              <span className="block text-2xl">+</span>
              Drop or click<br />
              ({remaining} left)
            </span>
          </button>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        className="hidden"
        onChange={onPick}
      />

      {message ? (
        <p className="text-xs text-red-600">{message}</p>
      ) : (
        <p className="text-xs text-slate-500">
          Up to {maxItems} images. JPEG / PNG / WebP, max 5 MB each. The first image is the cover.
        </p>
      )}
    </div>
  );
}

export default ImageDropzone;
