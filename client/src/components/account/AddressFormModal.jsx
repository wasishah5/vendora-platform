import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQueryClient } from '@tanstack/react-query';
import { Modal } from '../ui/Modal.jsx';
import { Input } from '../ui/Input.jsx';
import { Button } from '../ui/Button.jsx';
import { addressService } from '../../services/address.service.js';
import { toast } from '../ui/Toast.jsx';

export const addressFormSchema = z.object({
  label: z.string().trim().min(2, 'Min 2 chars').max(30, 'Max 30 chars'),
  fullName: z.string().trim().min(2, 'Required'),
  phone: z.string().trim().min(5, 'Required'),
  line1: z.string().trim().min(5, 'Min 5 chars').max(200),
  line2: z.string().trim().max(200).optional().or(z.literal('')),
  city: z.string().trim().min(1, 'Required'),
  province: z.string().trim().min(1, 'Required'),
  postalCode: z.string().trim().min(1, 'Required'),
  country: z.string().trim().min(2).default('Pakistan'),
  isDefault: z.boolean().optional(),
});

const ADDRESSES_QK = ['addresses', 'me'];

// Reusable modal-form for both /account/addresses (CRUD) and /checkout
// (quick-add inline). Caller passes `initial` to switch into edit mode.
// `onSaved` is called with the saved address record.
export default function AddressFormModal({ open, onClose, initial, onSaved }) {
  const queryClient = useQueryClient();
  const editing = Boolean(initial);

  const initialValues = {
    label: initial?.label || '',
    fullName: initial?.fullName || '',
    phone: initial?.phone || '',
    line1: initial?.line1 || '',
    line2: initial?.line2 || '',
    city: initial?.city || '',
    province: initial?.province || '',
    postalCode: initial?.postalCode || '',
    country: initial?.country || 'Pakistan',
    isDefault: initial?.isDefault || false,
  };

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(addressFormSchema),
    defaultValues: initialValues,
    // re-init when the modal re-opens against a different row
    values: open ? initialValues : undefined,
  });

  const onSubmit = async (values) => {
    try {
      const saved = editing
        ? await addressService.update(initial._id, values)
        : await addressService.create(values);
      toast.success(editing ? 'Address updated' : 'Address added');
      reset();
      queryClient.invalidateQueries({ queryKey: ADDRESSES_QK });
      onSaved?.(saved);
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Save failed');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      widthClass="max-w-lg"
      title={editing ? 'Edit address' : 'Add new address'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="address-form" disabled={isSubmitting}>
            {isSubmitting ? 'Saving…' : editing ? 'Save changes' : 'Add address'}
          </Button>
        </>
      }
    >
      <form id="address-form" onSubmit={handleSubmit(onSubmit)} className="space-y-3">
        <Input
          label="Label"
          placeholder="Home, Office…"
          {...register('label')}
          error={errors.label?.message}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Full name" {...register('fullName')} error={errors.fullName?.message} />
          <Input label="Phone" {...register('phone')} error={errors.phone?.message} />
        </div>
        <Input
          label="Address line 1"
          {...register('line1')}
          error={errors.line1?.message}
        />
        <Input
          label="Address line 2 (optional)"
          {...register('line2')}
          error={errors.line2?.message}
        />
        <div className="grid gap-3 sm:grid-cols-3">
          <Input label="City" {...register('city')} error={errors.city?.message} />
          <Input label="Province" {...register('province')} error={errors.province?.message} />
          <Input label="Postal code" {...register('postalCode')} error={errors.postalCode?.message} />
        </div>
        <Input label="Country" {...register('country')} error={errors.country?.message} />
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" {...register('isDefault')} className="h-4 w-4 rounded" />
          Make this my default address
        </label>
      </form>
    </Modal>
  );
}
