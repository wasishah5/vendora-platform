import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Input } from '../../components/ui/Input.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Select } from '../../components/ui/Select.jsx';
import { FormField } from '../../components/ui/FormField.jsx';
import { ImageDropzone } from '../../components/ui/ImageDropzone.jsx';
import { productService } from '../../services/product.service.js';
import { categoryService } from '../../services/category.service.js';
import { toast } from '../../components/ui/Toast.jsx';

const productSchema = z
  .object({
    name: z.string().trim().min(3, 'At least 3 characters').max(120),
    description: z
      .string()
      .trim()
      .min(20, 'Tell buyers about this product (at least 20 characters)')
      .max(5000),
    price: z.coerce.number().min(0, 'Price must be ≥ 0'),
    compareAtPrice: z.union([z.coerce.number().min(0), z.literal('')]).optional(),
    stock: z.coerce.number().int('Whole number only').min(0),
    categoryId: z.string().min(1, 'Pick a category'),
    status: z.enum(['active', 'draft']),
  })
  .refine(
    (v) => v.compareAtPrice === '' || v.compareAtPrice == null || Number(v.compareAtPrice) > Number(v.price),
    { path: ['compareAtPrice'], message: 'Must be greater than price' },
  );

export default function ProductForm({ mode }) {
  const isEdit = mode === 'edit';
  const { id } = useParams();
  const navigate = useNavigate();

  const { data: existing, isLoading: loadingExisting, error: loadError } = useQuery({
    queryKey: ['vendor', 'products', id],
    queryFn: () => productService.getOne(id),
    enabled: isEdit,
  });

  const { data: categories, isLoading: loadingCats } = useQuery({
    queryKey: ['categories', 'public'],
    queryFn: () => categoryService.listPublic({ isActive: true }),
  });

  // Image tile state lives outside react-hook-form because it mixes
  // existing-on-server entries with newly-picked Files.
  const [tiles, setTiles] = useState([]);
  const [tilesError, setTilesError] = useState(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(productSchema),
    defaultValues: {
      name: '',
      description: '',
      price: '',
      compareAtPrice: '',
      stock: 0,
      categoryId: '',
      status: 'draft',
    },
  });

  // Hydrate form + tiles once existing product loads in edit mode.
  useEffect(() => {
    if (!isEdit || !existing) return;
    reset({
      name: existing.name,
      description: existing.description,
      price: existing.price,
      compareAtPrice: existing.compareAtPrice ?? '',
      stock: existing.stock,
      categoryId: typeof existing.categoryId === 'object'
        ? existing.categoryId._id
        : String(existing.categoryId),
      status: existing.status === 'out_of_stock' ? 'active' : existing.status,
    });
    setTiles(
      (existing.images || []).map((img) => ({
        kind: 'existing',
        publicId: img.publicId,
        url: img.url,
      })),
    );
  }, [existing, isEdit, reset]);

  const flatCats = useMemo(
    () => (categories || []).flatMap((c) => [c, ...(c.children || [])]),
    [categories],
  );

  const onSubmit = async (values) => {
    setTilesError(null);
    if (tiles.length < 1) {
      setTilesError('Add at least one image');
      return;
    }
    if (tiles.length > 5) {
      setTilesError('Maximum 5 images');
      return;
    }

    const newFiles = tiles.filter((t) => t.kind === 'new').map((t) => t.file);
    let imagesToRemove = [];
    if (isEdit) {
      const keptIds = new Set(
        tiles.filter((t) => t.kind === 'existing').map((t) => t.publicId),
      );
      imagesToRemove = (existing.images || [])
        .filter((img) => !keptIds.has(img.publicId))
        .map((img) => img.publicId);
    }

    const payload = {
      ...values,
      newFiles,
      imagesToRemove,
    };

    try {
      if (isEdit) {
        await productService.update(id, payload);
        toast.success('Product updated');
      } else {
        await productService.create(payload);
        toast.success('Product created');
      }
      navigate('/vendor/products');
    } catch (err) {
      const msg = err.response?.data?.error || 'Save failed';
      const detail = err.response?.data?.details?.[0]?.message;
      toast.error(detail ? `${msg}: ${detail}` : msg);
    }
  };

  if (isEdit && loadingExisting) {
    return <p className="text-sm text-slate-500">Loading…</p>;
  }
  if (isEdit && loadError) {
    return (
      <p className="text-sm text-red-600">
        {loadError.response?.data?.error || 'Failed to load product.'}
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-navy">
          {isEdit ? 'Edit product' : 'New product'}
        </h1>
        <Button variant="ghost" onClick={() => navigate('/vendor/products')}>
          Cancel
        </Button>
      </header>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-8">
        <Section title="Images" subtitle="At least one. Drag tiles to reorder; the first image is the cover.">
          <ImageDropzone items={tiles} onChange={setTiles} maxItems={5} error={tilesError} />
        </Section>

        <Section title="Details">
          <Input
            label="Name"
            {...register('name')}
            error={errors.name?.message}
          />

          <FormField label="Description" error={errors.description?.message}>
            {({ id: fid, ...aria }) => (
              <textarea
                id={fid}
                rows={6}
                {...aria}
                {...register('description')}
                className={`block w-full rounded-md border bg-white px-3 py-2 text-sm focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/30 ${
                  errors.description ? 'border-red-400 focus:border-red-500 focus:ring-red-200' : 'border-slate-300'
                }`}
              />
            )}
          </FormField>

          <FormField label="Category" error={errors.categoryId?.message}>
            <Select
              {...register('categoryId')}
              error={errors.categoryId?.message}
              disabled={loadingCats}
            >
              <option value="">— Select a category —</option>
              {flatCats.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.parent ? '— ' : ''}{c.name}
                </option>
              ))}
            </Select>
          </FormField>
        </Section>

        <Section title="Pricing & inventory">
          <div className="grid gap-4 sm:grid-cols-3">
            <Input
              label="Price"
              type="number"
              step="0.01"
              min="0"
              {...register('price')}
              error={errors.price?.message}
            />
            <Input
              label="Compare-at price (optional)"
              type="number"
              step="0.01"
              min="0"
              {...register('compareAtPrice')}
              error={errors.compareAtPrice?.message}
              hint="Shown struck-through next to the price"
            />
            <Input
              label="Stock"
              type="number"
              step="1"
              min="0"
              {...register('stock')}
              error={errors.stock?.message}
            />
          </div>
        </Section>

        <Section title="Status">
          <FormField
            error={errors.status?.message}
            hint="Drafts aren't visible in the public catalog. When stock hits 0, status auto-flips to Out of stock."
          >
            <div className="flex gap-2">
              <label className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm">
                <input type="radio" value="draft" {...register('status')} />
                Draft
              </label>
              <label className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm">
                <input type="radio" value="active" {...register('status')} />
                Active
              </label>
            </div>
          </FormField>
        </Section>

        <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
          <Button variant="ghost" onClick={() => navigate('/vendor/products')}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving…' : isEdit ? 'Save changes' : 'Create product'}
          </Button>
        </div>
      </form>
    </div>
  );
}

function Section({ title, subtitle, children }) {
  return (
    <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
      <div>
        <h2 className="text-base font-semibold text-slate-900">{title}</h2>
        {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}
