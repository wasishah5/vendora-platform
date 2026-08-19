import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminService } from '../../services/admin.service.js';
import { Modal } from '../../components/ui/Modal.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { toast } from '../../components/ui/Toast.jsx';
import { useAuthStore } from '../../stores/authStore.js';

const ROLE_OPTIONS = [
  { value: '', label: 'All roles' },
  { value: 'buyer', label: 'Buyers' },
  { value: 'vendor', label: 'Vendors' },
  { value: 'admin', label: 'Admins' },
];

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'active', label: 'Active' },
  { value: 'suspended', label: 'Suspended' },
];

function fmtDate(d) {
  return new Date(d).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export default function AdminUsersList() {
  const me = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();

  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [viewing, setViewing] = useState(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ['admin', 'users', { role, status, q, page }],
    queryFn: () => adminService.listUsers({ role, status, q, page, limit: 20 }),
    placeholderData: (prev) => prev,
  });

  const suspendMut = useMutation({
    mutationFn: (id) => adminService.suspendUser(id),
    onSuccess: () => {
      toast.success('User suspended');
      queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
    onError: (err) => toast.error(err?.response?.data?.error || 'Could not suspend'),
  });

  const unsuspendMut = useMutation({
    mutationFn: (id) => adminService.unsuspendUser(id),
    onSuccess: () => {
      toast.success('User unsuspended');
      queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
    onError: (err) => toast.error(err?.response?.data?.error || 'Could not unsuspend'),
  });

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold text-navy">Users</h1>
        <p className="text-sm text-slate-500">Browse, search, and suspend platform users.</p>
      </header>

      <div className="flex flex-wrap gap-3">
        <select
          value={role}
          onChange={(e) => { setPage(1); setRole(e.target.value); }}
          className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
        >
          {ROLE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        <select
          value={status}
          onChange={(e) => { setPage(1); setStatus(e.target.value); }}
          className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
        >
          {STATUS_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        <input
          type="search"
          placeholder="Search name or email"
          value={q}
          onChange={(e) => { setPage(1); setQ(e.target.value); }}
          className="h-9 flex-1 min-w-[220px] rounded-md border border-slate-300 bg-white px-3 text-sm"
        />
      </div>

      {error ? (
        <p className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">
          Couldn&apos;t load users.
        </p>
      ) : isLoading ? (
        <div className="h-64 animate-pulse rounded-lg bg-slate-100" />
      ) : data.items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-200 bg-white p-12 text-center">
          <p className="text-sm text-slate-500">No users match these filters.</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Joined</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.items.map((u) => {
                const isSelf = me?._id === u._id;
                const isAdmin = u.role === 'admin';
                const canSuspend = !isSelf && !isAdmin;
                return (
                  <tr key={u._id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">{u.name}</td>
                    <td className="px-4 py-3 text-slate-700">{u.email}</td>
                    <td className="px-4 py-3 capitalize text-slate-700">{u.role}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                          u.status === 'suspended'
                            ? 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
                            : 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                        }`}
                      >
                        {u.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{fmtDate(u.createdAt)}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setViewing(u)}
                          className="text-xs font-medium text-navy hover:underline"
                        >
                          View
                        </button>
                        {canSuspend && u.status === 'active' && (
                          <button
                            type="button"
                            onClick={() => {
                              if (!confirm(`Suspend ${u.name}?`)) return;
                              suspendMut.mutate(u._id);
                            }}
                            className="text-xs font-medium text-rose-600 hover:underline"
                          >
                            Suspend
                          </button>
                        )}
                        {canSuspend && u.status === 'suspended' && (
                          <button
                            type="button"
                            onClick={() => unsuspendMut.mutate(u._id)}
                            className="text-xs font-medium text-emerald-700 hover:underline"
                          >
                            Unsuspend
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {data?.totalPages > 1 && (
        <div className="flex items-center justify-between">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:border-navy disabled:cursor-not-allowed disabled:opacity-50"
          >
            Previous
          </button>
          <p className="text-xs text-slate-500">Page {data.page} of {data.totalPages}</p>
          <button
            type="button"
            disabled={page >= data.totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:border-navy disabled:cursor-not-allowed disabled:opacity-50"
          >
            Next
          </button>
        </div>
      )}

      <Modal
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title="User profile"
        footer={<Button variant="ghost" onClick={() => setViewing(null)}>Close</Button>}
      >
        {viewing && (
          <dl className="grid grid-cols-2 gap-y-2 text-sm">
            <dt className="text-slate-500">Name</dt><dd className="text-slate-900">{viewing.name}</dd>
            <dt className="text-slate-500">Email</dt><dd className="text-slate-900">{viewing.email}</dd>
            <dt className="text-slate-500">Role</dt><dd className="capitalize text-slate-900">{viewing.role}</dd>
            <dt className="text-slate-500">Status</dt><dd className="capitalize text-slate-900">{viewing.status}</dd>
            {viewing.phone && (<><dt className="text-slate-500">Phone</dt><dd className="text-slate-900">{viewing.phone}</dd></>)}
            <dt className="text-slate-500">Joined</dt><dd className="text-slate-900">{fmtDate(viewing.createdAt)}</dd>
            <dt className="text-slate-500">User ID</dt><dd className="font-mono text-xs text-slate-700">{viewing._id}</dd>
          </dl>
        )}
      </Modal>
    </div>
  );
}
