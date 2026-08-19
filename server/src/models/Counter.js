import mongoose from 'mongoose';

// Atomic counters keyed by name (e.g. 'order'). Read/written exclusively via
// findOneAndUpdate({_id}, {$inc: {seq: 1}}, {upsert: true, new: true}) so two
// concurrent callers never collide on the same number.
const counterSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true }, // e.g. 'order'
    seq: { type: Number, default: 0 },
  },
  { versionKey: false },
);

export async function nextSeq(name, session) {
  const Counter = mongoose.model('Counter');
  const opts = { new: true, upsert: true };
  if (session) opts.session = session;
  const doc = await Counter.findOneAndUpdate(
    { _id: name },
    { $inc: { seq: 1 } },
    opts,
  );
  return doc.seq;
}

export const Counter = mongoose.model('Counter', counterSchema);
export default Counter;
