// Horizontal stepper (md+) / vertical (mobile) showing the fulfillment
// pipeline: paid → processing → shipped → delivered. The active step is
// highlighted; past steps get a check. If the order is cancelled we render a
// separate red card alongside the stepper rather than trying to fit
// "cancelled" into the linear flow.

// COD orders share the same fulfillment pipeline; only the entry-point label
// changes (Confirmed instead of Paid). buildSteps() picks the right label
// set based on paymentMethod.
function buildSteps(paymentMethod) {
  return [
    { key: paymentMethod === 'cod' ? 'confirmed' : 'paid', label: paymentMethod === 'cod' ? 'Confirmed' : 'Paid' },
    { key: 'processing', label: 'Processing' },
    { key: 'shipped', label: 'Shipped' },
    { key: 'delivered', label: 'Delivered' },
  ];
}

function findStepIndex(steps, currentStatus) {
  // Both 'paid' and 'confirmed' should match the first step regardless of
  // which label set we built — we treat them as equivalents in the pipeline.
  const normalized = currentStatus === 'confirmed' || currentStatus === 'paid'
    ? steps[0].key
    : currentStatus;
  const i = steps.findIndex((s) => s.key === normalized);
  return i >= 0 ? i : -1;
}

function findEntryAt(history, status) {
  return history?.find((h) => h.status === status) || null;
}

function fmtDate(d) {
  if (!d) return '';
  const date = new Date(d);
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export default function StatusTimeline({ currentStatus, statusHistory = [], paymentMethod }) {
  const cancelled = currentStatus === 'cancelled';
  const pendingPayment = currentStatus === 'pending_payment';
  const cancelEntry = cancelled ? findEntryAt(statusHistory, 'cancelled') : null;

  const steps = buildSteps(paymentMethod);

  // For the stepper itself we use the highest non-cancelled status the order
  // has ever reached. Falls back to the entry point so a cancelled-from-
  // paid/confirmed order still shows the first step as completed in muted.
  const referenceStatus = cancelled
    ? statusHistory
        .filter((h) => h.status !== 'cancelled' && h.status !== 'pending_payment')
        .map((h) => h.status)
        .pop() || steps[0].key
    : currentStatus;

  // pending_payment isn't part of the fulfillment pipeline yet — render the
  // four steps as muted so the buyer/vendor still sees what's coming, but
  // none of them is "active". Caption above the stepper explains why.
  const activeIndex = pendingPayment ? -1 : findStepIndex(steps, referenceStatus);
  const allMuted = pendingPayment || cancelled;

  return (
    <div className="space-y-4">
      {pendingPayment && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Waiting for payment. Fulfillment starts once Stripe confirms the charge.
        </div>
      )}
      <ol className="flex flex-col gap-4 md:flex-row md:items-start md:gap-0">
        {steps.map((step, idx) => {
          const past = idx < activeIndex;
          const active = idx === activeIndex && !cancelled && !pendingPayment;
          const muted = allMuted || idx > activeIndex;
          // Step 0 history can live under either 'paid' or 'confirmed';
          // prefer whichever exists.
          const entry =
            idx === 0
              ? findEntryAt(statusHistory, step.key) ||
                findEntryAt(statusHistory, step.key === 'paid' ? 'confirmed' : 'paid')
              : findEntryAt(statusHistory, step.key);

          return (
            <li key={step.key} className="relative flex flex-1 items-start gap-3 md:flex-col md:items-center md:gap-2">
              <Connector position="left" hidden={idx === 0} done={past || active} muted={muted} />
              <Dot state={cancelled ? 'muted' : past ? 'past' : active ? 'active' : 'future'} />
              <div className="flex-1 md:text-center">
                <p
                  className={`text-sm font-medium ${
                    active
                      ? 'text-navy'
                      : past
                        ? 'text-slate-700'
                        : 'text-slate-400'
                  }`}
                >
                  {step.label}
                </p>
                {entry?.at && !pendingPayment && (
                  <p className="text-xs text-slate-500">{fmtDate(entry.at)}</p>
                )}
              </div>
              <Connector position="right" hidden={idx === steps.length - 1} done={past} muted={muted} />
            </li>
          );
        })}
      </ol>

      {cancelled && (
        <div className="rounded-md border border-red-200 bg-red-50 p-4">
          <p className="text-sm font-semibold text-red-800">
            Order cancelled
            {cancelEntry?.at ? ` on ${fmtDate(cancelEntry.at)}` : ''}
          </p>
          {cancelEntry?.note && (
            <p className="mt-1 text-sm text-red-700">Reason: {cancelEntry.note}</p>
          )}
        </div>
      )}
    </div>
  );
}

function Dot({ state }) {
  const cls = {
    past: 'bg-navy text-white',
    active: 'bg-navy text-white ring-4 ring-navy/20',
    future: 'bg-white text-slate-400 ring-1 ring-slate-300',
    muted: 'bg-slate-100 text-slate-400 ring-1 ring-slate-200',
  }[state];
  return (
    <span className={`flex h-7 w-7 flex-none items-center justify-center rounded-full text-xs font-semibold ${cls}`}>
      {state === 'past' ? '✓' : ''}
    </span>
  );
}

function Connector({ position, hidden, done, muted }) {
  if (hidden) return null;
  // Horizontal connectors only render at md+; on mobile the list is vertical
  // and the dot column carries the visual progression.
  return (
    <span
      aria-hidden="true"
      className={`hidden h-px flex-1 self-center md:block ${
        muted ? 'bg-slate-200' : done ? 'bg-navy' : 'bg-slate-200'
      } ${position === 'left' ? 'md:-order-1' : ''}`}
    />
  );
}
