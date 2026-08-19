import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '../../components/ui/Button.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { Select } from '../../components/ui/Select.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { productService } from '../../services/product.service.js';
import { categoryService } from '../../services/category.service.js';
import { toast } from '../../components/ui/Toast.jsx';

const statusBadge = {
  active: 'bg-green-100 text-green-800',
  draft: 'bg-slate-200 text-slate-800',
  out_of_stock: 'bg-amber-100 text-amber-800',
};

export default function ProductsList() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [category, setCategory] = useState('');
  const [page, setPage] = useState(1);
  const [confirmDelete, setConfirmDelete] = useState(null);

  const limit = 20;

  const { data: categories } = useQuery({
    queryKey: ['categories', 'public'],
    queryFn: () => categoryService.listPublic({ isActive: true }),
  });

  const { data, isLoading, error } = useQuery({
    queryKey: ['vendor', 'products', { q, status, category, page, limit }],
    queryFn: () => productService.list({ q, status, category, page, limit }),
    keepPreviousData: true,
  });

  const removeMut = useMutation({
    mutationFn: (id) => productService.remove(id),
    onSuccess: () => {
      toast.success('Product deleted');
      queryClient.invalidateQueries({ queryKey: ['vendor', 'products'] });
      setConfirmDelete(null);
    },
    onError: (e) => toast.error(e.response?.data?.error || 'Delete failed'),
  });

  const toggleMut = useMutation({
    mutationFn: ({ id, status: next }) => productService.update(id, { status: next }),
    onSuccess: (updated) => {
      toast.success(`Status changed to ${updated.status.replace('_', ' ')}`);
      queryClient.invalidateQueries({ queryKey: ['vendor', 'products'] });
    },
    onError: (e) => toast.error(e.response?.data?.error || 'Update failed'),
  });

  const flatCats = (categories || []).flatMap((c) => [c, ...(c.children || [])]);

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-navy">Products</h1>
          <p className="text-sm text-slate-500">
            Manage your shop's product catalog.
          </p>
        </div>
        <Button onClick={() => navigate('/vendor/products/new')}>Add product</Button>
      </header>

      <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
        <Input
          placeholder="Search products…"
          value={q}
          onChange={(e) => { setQ(e.target.value); setPage(1); }}
        />
        <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="draft">Draft</option>
          <option value="out_of_stock">Out of stock</option>
        </Select>
        <Select value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }}>
          <option value="">All categories</option>
          {flatCats.map((c) => (
            <option key={c._id} value={c._id}>
              {c.parent ? '— ' : ''}{c.name}
            </option>
          ))}
        </Select>
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">Product</th>
              <th className="px-4 py-3">Price</th>
              <th className="px-4 py-3">Stock</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {isLoading && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-500">Loading…</td>
              </tr>
            )}
            {error && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-red-600">
                  {error.response?.data?.error || 'Failed to load products.'}
                </td>
              </tr>
            )}
            {!isLoading && !error && data?.items?.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                  No products yet — add your first.
                </td>
              </tr>
            )}
            {data?.items?.map((p) => (
              <tr key={p._id} className="hover:bg-slate-50">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    {p.images?.[0]?.url && (
                      <img
                        src={p.images[0].url}
                        alt=""
                        className="h-10 w-10 rounded border border-slate-200 object-cover"
                      />
                    )}
                    <div>
                      <div className="font-medium text-slate-900">{p.name}</div>
                      <div className="text-xs text-slate-500">/{p.slug}</div>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3">
                  <span className="text-slate-700">${p.price.toFixed(2)}</span>
                  {p.compareAtPrice && (
                    <span className="ml-2 text-xs text-slate-400 line-through">
                      ${p.compareAtPrice.toFixed(2)}
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-slate-700">{p.stock}</td>
                <td className="px-4 py-3">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium capitalize ${statusBadge[p.status] || ''}`}>
                    {p.status.replace('_', ' ')}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  <RowActions
                    product={p}
                    onEdit={() => navigate(`/vendor/products/${p._id}/edit`)}
                    onToggle={() => {
                      const next = p.status === 'active' ? 'draft' : 'active';
                      toggleMut.mutate({ id: p._id, status: next });
                    }}
                    onDelete={() => setConfirmDelete(p)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {data && data.totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-slate-600">
          <span>Page {data.page} of {data.totalPages} — {data.total} total</span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:border-navy disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= data.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:border-navy disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      )}

      <Modal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        title="Delete product?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmDelete(null)}>Cancel</Button>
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
          This will permanently delete <strong>{confirmDelete?.name}</strong> and
          its images. This action cannot be undone.
        </p>
      </Modal>
    </div>
  );
}

function RowActions({ product, onEdit, onToggle, onDelete }) {
  const isActive = product.status === 'active';
  const isDraft = product.status === 'draft';
  return (
    <div className="flex justify-end gap-2">
      <Button variant="outline" size="sm" onClick={onEdit}>Edit</Button>
      {(isActive || isDraft) && (
        <Button variant="outline" size="sm" onClick={onToggle}>
          {isActive ? 'Move to draft' : 'Activate'}
        </Button>
      )}
      <Button variant="ghost" size="sm" onClick={onDelete}>Delete</Button>
    </div>
  );
}
