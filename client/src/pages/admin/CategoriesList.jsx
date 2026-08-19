import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Modal } from '../../components/ui/Modal.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { Select } from '../../components/ui/Select.jsx';
import { FormField } from '../../components/ui/FormField.jsx';
import { categoryService } from '../../services/category.service.js';
import { toast } from '../../components/ui/Toast.jsx';

export default function CategoriesList() {
  const queryClient = useQueryClient();
  const { data: categories, isLoading, error } = useQuery({
    queryKey: ['admin', 'categories'],
    queryFn: () => categoryService.listAdmin(),
  });

  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [techOpen, setTechOpen] = useState(false);

  const topLevel = useMemo(
    () => (categories || []).filter((c) => !c.parent),
    [categories],
  );

  const removeMut = useMutation({
    mutationFn: (id) => categoryService.remove(id),
    onSuccess: () => {
      toast.success('Category deleted');
      queryClient.invalidateQueries({ queryKey: ['admin', 'categories'] });
      setConfirmDelete(null);
    },
    onError: (e) => {
      toast.error(e.response?.data?.error || 'Delete failed');
    },
  });

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-navy">Categories</h1>
          <p className="text-sm text-slate-500">
            Two-level hierarchy. Children inherit nothing — categories exist only
            for organization.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setTechOpen(true)}>
            Tech
          </Button>
          <Button onClick={() => { setEditing(null); setEditorOpen(true); }}>
            Add category
          </Button>
        </div>
      </header>

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        {isLoading && (
          <p className="px-4 py-8 text-center text-sm text-slate-500">Loading…</p>
        )}
        {error && (
          <p className="px-4 py-8 text-center text-sm text-red-600">
            Failed to load categories.
          </p>
        )}
        {!isLoading && !error && topLevel.length === 0 && (
          <p className="px-4 py-8 text-center text-sm text-slate-500">
            No categories yet — add your first.
          </p>
        )}
        <ul className="divide-y divide-slate-100">
          {topLevel.map((cat) => (
            <li key={cat._id}>
              <CategoryRow
                cat={cat}
                onEdit={() => { setEditing(cat); setEditorOpen(true); }}
                onDelete={() => setConfirmDelete(cat)}
              />
              {cat.children?.length > 0 && (
                <ul className="border-l-2 border-slate-100">
                  {cat.children.map((child) => (
                    <li key={child._id} className="border-t border-slate-100">
                      <CategoryRow
                        cat={child}
                        nested
                        onEdit={() => { setEditing(child); setEditorOpen(true); }}
                        onDelete={() => setConfirmDelete(child)}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      </div>

      <CategoryEditorModal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        topLevel={topLevel}
        editing={editing}
        onSaved={() => {
          setEditorOpen(false);
          queryClient.invalidateQueries({ queryKey: ['admin', 'categories'] });
        }}
      />

      <TechQuickAddModal
        open={techOpen}
        onClose={() => setTechOpen(false)}
        topLevel={topLevel}
        onSaved={() => {
          setTechOpen(false);
          queryClient.invalidateQueries({ queryKey: ['admin', 'categories'] });
        }}
      />

      <Modal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        title="Delete category?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmDelete(null)}>
              Cancel
            </Button>
            <Button
              onClick={() => removeMut.mutate(confirmDelete._id)}
              disabled={removeMut.isPending}
            >
              {removeMut.isPending ? 'Deleting…' : 'Delete'}
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-700">
          This will soft-delete <strong>{confirmDelete?.name}</strong>. Active
          products referencing this category must be moved or deactivated first.
        </p>
      </Modal>
    </div>
  );
}

function CategoryRow({ cat, nested = false, onEdit, onDelete }) {
  return (
    <div className={`flex items-center justify-between gap-3 px-4 py-3 ${nested ? 'pl-12' : ''}`}>
      <div className="flex items-center gap-3 min-w-0">
        {cat.image?.url ? (
          <img
            src={cat.image.url}
            alt=""
            className="h-9 w-9 rounded border border-slate-200 object-cover"
          />
        ) : (
          <div className="grid h-9 w-9 place-items-center rounded border border-dashed border-slate-300 text-xs text-slate-400">
            —
          </div>
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-medium text-slate-900 truncate">{cat.name}</span>
            {!cat.isActive && (
              <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs text-slate-700">
                inactive
              </span>
            )}
          </div>
          <div className="text-xs text-slate-500">/{cat.slug}</div>
        </div>
      </div>
      <div className="flex shrink-0 gap-2">
        <Button variant="outline" size="sm" onClick={onEdit}>Edit</Button>
        <Button variant="ghost" size="sm" onClick={onDelete}>Delete</Button>
      </div>
    </div>
  );
}

function CategoryEditorModal({ open, onClose, topLevel, editing, onSaved }) {
  const [name, setName] = useState('');
  const [parent, setParent] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [image, setImage] = useState(null);
  const [error, setError] = useState(null);

  // Reset local state whenever the modal opens (or the row being edited
  // changes) so values from a previous open don't leak through.
  useEffect(() => {
    if (!open) return;
    setName(editing?.name ?? '');
    setParent(editing?.parent ? String(editing.parent) : '');
    setIsActive(editing?.isActive ?? true);
    setImage(null);
    setError(null);
  }, [editing, open]);

  // For edit-of-a-top-level-with-children, parent must remain empty —
  // server enforces this too. We disable the parent select in that case.
  const isTopLevelWithChildren =
    editing && !editing.parent && (editing.children?.length || 0) > 0;

  // Available parents = top-level (you can't nest a child under a child).
  // Exclude self when editing.
  const parentOptions = topLevel
    .filter((c) => c._id !== editing?._id)
    .map((c) => ({ value: c._id, label: c.name }));

  const isEdit = Boolean(editing);

  const submit = async (e) => {
    e.preventDefault();
    setError(null);

    if (name.trim().length < 2) {
      setError('Name must be at least 2 characters');
      return;
    }

    try {
      if (isEdit) {
        await categoryService.update(editing._id, {
          name: name.trim(),
          parent: parent || null,
          isActive,
          image,
        });
        toast.success('Category updated');
      } else {
        await categoryService.create({
          name: name.trim(),
          parent: parent || undefined,
          image,
        });
        toast.success('Category created');
      }
      onSaved?.();
    } catch (err) {
      const msg = err.response?.data?.error || 'Save failed';
      setError(msg);
    }
  };

  if (!open) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit category' : 'Add category'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={submit}>{isEdit ? 'Save changes' : 'Create'}</Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <Input
          label="Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={50}
          autoFocus
        />

        <FormField label="Parent" hint={isTopLevelWithChildren ? 'Cannot nest — this category has children.' : 'Leave empty for a top-level category.'}>
          <Select
            value={parent || ''}
            onChange={(e) => setParent(e.target.value)}
            disabled={isTopLevelWithChildren}
          >
            <option value="">— Top level —</option>
            {parentOptions.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </Select>
        </FormField>

        <FormField label="Image (optional)" hint="Replaces the existing image if uploaded.">
          {({ id }) => (
            <input
              id={id}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => setImage(e.target.files?.[0] || null)}
              className="block w-full text-sm text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-navy file:px-3 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-navy-800"
            />
          )}
        </FormField>

        {isEdit && (
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-navy focus:ring-navy/30"
            />
            Active
          </label>
        )}

        {error && (
          <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}

function TechQuickAddModal({ open, onClose, topLevel, onSaved }) {
  const [parentName, setParentName] = useState('Tech');
  const [subs, setSubs] = useState(['']);
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setParentName('Tech');
    setSubs(['']);
    setError(null);
    setSubmitting(false);
  }, [open]);

  const updateSub = (idx, value) => {
    setSubs((prev) => prev.map((s, i) => (i === idx ? value : s)));
  };
  const addSubRow = () => setSubs((prev) => [...prev, '']);
  const removeSubRow = (idx) =>
    setSubs((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));

  const submit = async (e) => {
    e?.preventDefault?.();
    setError(null);

    const parentTrim = parentName.trim();
    if (parentTrim.length < 2) {
      setError('Parent name must be at least 2 characters');
      return;
    }
    const cleanedSubs = subs.map((s) => s.trim()).filter(Boolean);
    if (cleanedSubs.length === 0) {
      setError('Add at least one sub-category');
      return;
    }
    const dupes = cleanedSubs.filter(
      (s, i) => cleanedSubs.findIndex((x) => x.toLowerCase() === s.toLowerCase()) !== i,
    );
    if (dupes.length > 0) {
      setError(`Duplicate sub-category: ${dupes[0]}`);
      return;
    }

    setSubmitting(true);
    try {
      let parent = topLevel.find(
        (c) => c.name.toLowerCase() === parentTrim.toLowerCase(),
      );
      if (!parent) {
        parent = await categoryService.create({ name: parentTrim });
      }

      const results = await Promise.allSettled(
        cleanedSubs.map((name) =>
          categoryService.create({ name, parent: parent._id }),
        ),
      );

      const failed = results
        .map((r, i) => ({ r, name: cleanedSubs[i] }))
        .filter((x) => x.r.status === 'rejected');

      const okCount = results.length - failed.length;
      if (okCount > 0) {
        toast.success(`Added ${okCount} sub-categor${okCount === 1 ? 'y' : 'ies'} under ${parent.name}`);
      }
      if (failed.length > 0) {
        const first = failed[0];
        const msg = first.r.reason?.response?.data?.error || 'Some sub-categories failed';
        setError(`${msg} (${failed.map((f) => f.name).join(', ')})`);
        if (okCount > 0) onSaved?.();
        return;
      }
      onSaved?.();
    } catch (err) {
      setError(err.response?.data?.error || 'Save failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (!open) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Tech sub-categories"
      widthClass="max-w-lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={submitting}>
            {submitting ? 'Creating…' : 'Create all'}
          </Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <Input
          label="Parent category"
          value={parentName}
          onChange={(e) => setParentName(e.target.value)}
          maxLength={50}
          hint="Reused if a top-level category with this name already exists."
        />

        <FormField
          label="Sub-categories"
          hint="Add one name per row. Leave a row empty and it will be skipped."
        >
          <div className="space-y-2">
            {subs.map((value, idx) => (
              <div key={idx} className="flex gap-2">
                <input
                  type="text"
                  value={value}
                  onChange={(e) => updateSub(idx, e.target.value)}
                  placeholder={idx === 0 ? 'e.g. Laptops' : 'e.g. Smartphones'}
                  maxLength={50}
                  className="block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/30"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => removeSubRow(idx)}
                  disabled={subs.length === 1}
                  aria-label="Remove sub-category row"
                >
                  ✕
                </Button>
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" onClick={addSubRow}>
              + Add another
            </Button>
          </div>
        </FormField>

        {error && (
          <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
