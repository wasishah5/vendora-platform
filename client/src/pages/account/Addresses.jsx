import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { addressService } from '../../services/address.service.js';
import { Modal } from '../../components/ui/Modal.jsx';
import { Button } from '../../components/ui/Button.jsx';
import EmptyState from '../../components/storefront/EmptyState.jsx';
import { toast } from '../../components/ui/Toast.jsx';
import AddressFormModal from '../../components/account/AddressFormModal.jsx';

const QK = ['addresses', 'me'];

export default function AddressesPage() {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(null); // null | 'new' | <addressObj>
  const [confirmDelete, setConfirmDelete] = useState(null);

  const { data: addresses = [], isLoading } = useQuery({
    queryKey: QK,
    queryFn: addressService.list,
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: QK });

  const setDefaultMutation = useMutation({
    mutationFn: addressService.setDefault,
    onSuccess: () => {
      refresh();
      toast.success('Default address updated');
    },
    onError: (err) =>
      toast.error(err?.response?.data?.error || 'Could not set default'),
  });

  const deleteMutation = useMutation({
    mutationFn: addressService.remove,
    onSuccess: () => {
      refresh();
      setConfirmDelete(null);
      toast.success('Address removed');
    },
    onError: (err) =>
      toast.error(err?.response?.data?.error || 'Delete failed'),
  });

  return (
    <section className="space-y-5">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-navy">Addresses</h1>
        <Button onClick={() => setEditing('new')}>Add new address</Button>
      </header>

      {isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="h-32 animate-pulse rounded-md bg-slate-100" />
          ))}
        </div>
      ) : addresses.length === 0 ? (
        <EmptyState
          icon="box"
          title="No addresses yet"
          description="Add your first shipping address so checkout is one tap away."
          action={<Button onClick={() => setEditing('new')}>Add your first address</Button>}
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {addresses.map((a) => (
            <li
              key={a._id}
              className="space-y-3 rounded-lg border border-slate-200 bg-white p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{a.label}</p>
                  <p className="text-sm text-slate-700">{a.fullName}</p>
                </div>
                {a.isDefault && (
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                    Default
                  </span>
                )}
              </div>
              <div className="space-y-0.5 text-sm text-slate-600">
                <p>{a.line1}</p>
                {a.line2 && <p>{a.line2}</p>}
                <p>
                  {a.city}, {a.province} {a.postalCode}
                </p>
                <p>{a.country}</p>
                <p className="text-slate-500">{a.phone}</p>
              </div>
              <div className="flex items-center gap-3 border-t border-slate-100 pt-3 text-xs">
                <button
                  type="button"
                  onClick={() => setEditing(a)}
                  className="font-medium text-navy hover:underline"
                >
                  Edit
                </button>
                {!a.isDefault && (
                  <button
                    type="button"
                    onClick={() => setDefaultMutation.mutate(a._id)}
                    disabled={setDefaultMutation.isPending}
                    className="font-medium text-slate-600 hover:text-navy disabled:opacity-50"
                  >
                    Set default
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setConfirmDelete(a)}
                  className="ml-auto font-medium text-rose-600 hover:underline"
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <AddressFormModal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        initial={editing && editing !== 'new' ? editing : null}
        onSaved={() => setEditing(null)}
      />

      <Modal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        title="Delete address?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmDelete(null)}>
              Cancel
            </Button>
            <Button
              onClick={() => deleteMutation.mutate(confirmDelete._id)}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? 'Deleting…' : 'Delete'}
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          “{confirmDelete?.label}” will be removed from your address book.
          {confirmDelete?.isDefault &&
            ' Another address will become the default automatically.'}
        </p>
      </Modal>
    </section>
  );
}
