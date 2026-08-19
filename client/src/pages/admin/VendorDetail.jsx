import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Modal } from '../../components/ui/Modal.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { adminVendors } from '../../services/admin.service.js';

const statusBadge = {
  pending: 'bg-amber-100 text-amber-800',
  approved: 'bg-green-100 text-green-800',
  rejected: 'bg-red-100 text-red-800',
  suspended: 'bg-slate-200 text-slate-800',
};

export default function VendorDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [rejectOpen, setRejectOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [actionError, setActionError] = useState(null);

  const { data: vendor, isLoading, error } = useQuery({
    queryKey: ['admin', 'vendors', id],
    queryFn: () => adminVendors.getOne(id),
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['admin', 'vendors'] });
  };

  const approveMut = useMutation({
    mutationFn: () => adminVendors.approve(id),
    onSuccess: invalidate,
    onError: (e) => setActionError(e.response?.data?.error || 'Approve failed'),
  });
  const suspendMut = useMutation({
    mutationFn: () => adminVendors.suspend(id),
    onSuccess: invalidate,
    onError: (e) => setActionError(e.response?.data?.error || 'Suspend failed'),
  });
  const rejectMut = useMutation({
    mutationFn: (r) => adminVendors.reject(id, r),
    onSuccess: () => {
      invalidate();
      setRejectOpen(false);
      setReason('');
    },
    onError: (e) => setActionError(e.response?.data?.error || 'Reject failed'),
  });

  if (isLoading) {
    return <p className="text-sm text-slate-500">Loading…</p>;
  }
  if (error || !vendor) {
    return (
      <div className="space-y-4">
        <BackLink />
        <p className="text-sm text-red-600">Vendor not found.</p>
      </div>
    );
  }

  const status = vendor.status;
  const canApprove = status === 'pending' || status === 'suspended';
  const canReject = status === 'pending';
  const canSuspend = status === 'approved';

  return (
    <div className="space-y-6">
      <BackLink />

      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-4">
          {vendor.logo?.url && (
            <img
              src={vendor.logo.url}
              alt=""
              className="h-16 w-16 rounded border border-slate-200 object-cover"
            />
          )}
          <div>
            <h1 className="text-2xl font-semibold text-navy">{vendor.shopName}</h1>
            <p className="text-sm text-slate-500">/{vendor.slug}</p>
          </div>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-medium capitalize ${statusBadge[status] || ''}`}
        >
          {status}
        </span>
      </header>

      {vendor.rejectionReason && (
        <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <strong>Rejection reason:</strong> {vendor.rejectionReason}
        </div>
      )}

      <div className="grid gap-6 sm:grid-cols-2">
        <Field label="Applicant">
          <div className="text-sm text-slate-700">{vendor.userId?.name}</div>
          <div className="text-xs text-slate-500">{vendor.userId?.email}</div>
        </Field>
        <Field label="NIC Number">
          <p className="text-sm text-slate-700">{vendor.nicNumber}</p>
        </Field>
        <Field label="Applied">
          <p className="text-sm text-slate-700">
            {new Date(vendor.appliedAt || vendor.createdAt).toLocaleString()}
          </p>
        </Field>
        {vendor.decidedAt && (
          <Field label="Decided">
            <p className="text-sm text-slate-700">
              {new Date(vendor.decidedAt).toLocaleString()}
            </p>
          </Field>
        )}
        <Field label="Description" full>
          <p className="whitespace-pre-line text-sm text-slate-700">{vendor.description}</p>
        </Field>
        <Field label="NIC Image" full>
          {vendor.nicImage?.url && (
            <a href={vendor.nicImage.url} target="_blank" rel="noreferrer">
              <img
                src={vendor.nicImage.url}
                alt="NIC"
                className="max-h-64 rounded border border-slate-200"
              />
            </a>
          )}
        </Field>
      </div>

      {actionError && (
        <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{actionError}</p>
      )}

      <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-4">
        {canApprove && (
          <Button
            onClick={() => approveMut.mutate()}
            disabled={approveMut.isPending}
          >
            {approveMut.isPending ? 'Approving…' : status === 'suspended' ? 'Reinstate' : 'Approve'}
          </Button>
        )}
        {canReject && (
          <Button variant="outline" onClick={() => setRejectOpen(true)}>
            Reject
          </Button>
        )}
        {canSuspend && (
          <Button
            variant="outline"
            onClick={() => suspendMut.mutate()}
            disabled={suspendMut.isPending}
          >
            {suspendMut.isPending ? 'Suspending…' : 'Suspend'}
          </Button>
        )}
        <Button variant="ghost" onClick={() => navigate('/admin/vendors')}>
          Back to list
        </Button>
      </div>

      <Modal
        open={rejectOpen}
        onClose={() => setRejectOpen(false)}
        title="Reject vendor application"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRejectOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => rejectMut.mutate(reason.trim())}
              disabled={reason.trim().length < 3 || rejectMut.isPending}
            >
              {rejectMut.isPending ? 'Rejecting…' : 'Reject application'}
            </Button>
          </>
        }
      >
        <label htmlFor="reason" className="block text-sm font-medium text-slate-700">
          Reason
        </label>
        <textarea
          id="reason"
          rows={4}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/30"
          placeholder="Explain what needs to be fixed (visible to the applicant)…"
        />
        <p className="mt-1 text-xs text-slate-500">
          The applicant will see this message and can re-submit.
        </p>
      </Modal>
    </div>
  );
}

function Field({ label, full, children }) {
  return (
    <div className={`space-y-1 ${full ? 'sm:col-span-2' : ''}`}>
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      {children}
    </div>
  );
}

function BackLink() {
  return (
    <Link
      to="/admin/vendors"
      className="inline-flex items-center text-sm font-medium text-slate-600 hover:text-navy"
    >
      ← Vendor Approvals
    </Link>
  );
}
