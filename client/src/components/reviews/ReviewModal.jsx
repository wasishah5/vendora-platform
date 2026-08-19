import { useEffect, useState } from 'react';
import { Modal } from '../ui/Modal.jsx';
import { Button } from '../ui/Button.jsx';
import StarRating from '../storefront/StarRating.jsx';
import { reviewService } from '../../services/review.service.js';
import { toast } from '../ui/Toast.jsx';

// Modal shared between "Write a review" and "Edit review" flows on the
// buyer order detail page. The parent passes `existingReview` to switch
// into edit mode (PATCH instead of POST, pre-fills inputs).
export default function ReviewModal({
  open,
  onClose,
  orderId,
  product,
  existingReview = null,
  onSaved,
}) {
  const editing = Boolean(existingReview);

  const [rating, setRating] = useState(existingReview?.rating || 0);
  const [title, setTitle] = useState(existingReview?.title || '');
  const [comment, setComment] = useState(existingReview?.comment || '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  // Reset when the modal opens against a different review.
  useEffect(() => {
    if (!open) return;
    setRating(existingReview?.rating || 0);
    setTitle(existingReview?.title || '');
    setComment(existingReview?.comment || '');
    setError(null);
  }, [open, existingReview]);

  const submit = async () => {
    setError(null);
    if (!rating || rating < 1 || rating > 5) {
      setError('Pick a rating between 1 and 5 stars');
      return;
    }
    if (title.trim().length < 3 || title.trim().length > 100) {
      setError('Title must be 3–100 characters');
      return;
    }
    if (comment.trim().length < 10 || comment.trim().length > 1000) {
      setError('Comment must be 10–1000 characters');
      return;
    }
    setSubmitting(true);
    try {
      const saved = editing
        ? await reviewService.update(existingReview._id, {
            rating,
            title: title.trim(),
            comment: comment.trim(),
          })
        : await reviewService.create({
            productId: product.productId || product._id,
            orderId,
            rating,
            title: title.trim(),
            comment: comment.trim(),
          });
      toast.success(editing ? 'Review updated' : 'Thanks for your review');
      onSaved?.(saved);
      onClose?.();
    } catch (err) {
      setError(err?.response?.data?.error || 'Could not save review');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? `Edit review — ${product.name}` : `Review ${product.name}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={submitting}>
            {submitting ? 'Saving…' : editing ? 'Save changes' : 'Submit review'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <p className="mb-1 text-sm font-medium text-slate-700">Your rating</p>
          <StarRating
            value={rating}
            interactive
            onChange={setRating}
            size="lg"
          />
        </div>
        <div>
          <label htmlFor="title" className="block text-sm font-medium text-slate-700">
            Title
          </label>
          <input
            id="title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={100}
            placeholder="Sum it up in a sentence"
            className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/30"
          />
          <p className="mt-1 text-xs text-slate-400">{title.length}/100</p>
        </div>
        <div>
          <label htmlFor="comment" className="block text-sm font-medium text-slate-700">
            Comment
          </label>
          <textarea
            id="comment"
            rows={4}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            maxLength={1000}
            placeholder="What did you like? What could be better?"
            className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/30"
          />
          <p className="mt-1 text-xs text-slate-400">{comment.length}/1000</p>
        </div>
        {error && <p className="rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}
      </div>
    </Modal>
  );
}
