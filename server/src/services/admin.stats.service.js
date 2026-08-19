import mongoose from 'mongoose';
import { User } from '../models/User.js';
import { Vendor } from '../models/Vendor.js';
import { Product } from '../models/Product.js';
import { Order } from '../models/Order.js';

// Statuses that contribute to GMV. Stripe orders enter at `paid`, COD at
// `confirmed` — both count as committed revenue. Cancelled/refunded never
// count.
const REVENUE_STATUSES = ['paid', 'confirmed', 'processing', 'shipped', 'delivered'];

function startOfDayUTC(d) {
  const x = new Date(d);
  x.setUTCHours(0, 0, 0, 0);
  return x;
}

function ymd(date) {
  // Stable YYYY-MM-DD using UTC so the tests don't drift across machines.
  return date.toISOString().slice(0, 10);
}

// Pad a sparse {date → {revenue, orderCount}} map with zero-filled days
// covering the full window. Charts depend on this — gaps cause the line to
// jump.
function fillRevenueByDay(rangeStart, rangeEnd, byDay) {
  const out = [];
  const d = startOfDayUTC(rangeStart);
  const end = startOfDayUTC(rangeEnd);
  while (d <= end) {
    const key = ymd(d);
    const entry = byDay.get(key) || { revenue: 0, orderCount: 0 };
    out.push({ date: key, revenue: entry.revenue, orderCount: entry.orderCount });
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

export async function getStats() {
  const now = new Date();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  // $facet bundles independent counts into one round-trip. We slice users
  // off into their own query because the pipeline groups by `role` and
  // already needs an unwind-style projection.
  const [orderFacet, userFacet, vendorFacet, productFacet] = await Promise.all([
    Order.aggregate([
      {
        $facet: {
          countsByStatus: [
            { $group: { _id: '$status', count: { $sum: 1 } } },
          ],
          revenueAll: [
            { $match: { status: { $in: REVENUE_STATUSES } } },
            { $group: { _id: null, sum: { $sum: '$total' } } },
          ],
          revenue30d: [
            {
              $match: {
                status: { $in: REVENUE_STATUSES },
                createdAt: { $gte: thirtyDaysAgo },
              },
            },
            { $group: { _id: null, sum: { $sum: '$total' } } },
          ],
          revenueByDay: [
            {
              $match: {
                status: { $in: REVENUE_STATUSES },
                createdAt: { $gte: thirtyDaysAgo },
              },
            },
            {
              $group: {
                _id: {
                  $dateToString: { format: '%Y-%m-%d', date: '$createdAt' },
                },
                revenue: { $sum: '$total' },
                orderCount: { $sum: 1 },
              },
            },
          ],
        },
      },
    ]),
    User.aggregate([
      { $group: { _id: '$role', count: { $sum: 1 } } },
    ]),
    Vendor.aggregate([
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    Product.aggregate([
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
  ]);

  // ---- shape the response ----
  const orderResult = orderFacet[0] || {};

  const orderCounts = { total: 0 };
  for (const row of orderResult.countsByStatus || []) {
    orderCounts[row._id] = row.count;
    orderCounts.total += row.count;
  }

  const userCounts = { total: 0, buyer: 0, vendor: 0, admin: 0 };
  for (const row of userFacet) {
    userCounts[row._id] = row.count;
    userCounts.total += row.count;
  }

  const vendorCounts = { total: 0, pending: 0, approved: 0, rejected: 0, suspended: 0 };
  for (const row of vendorFacet) {
    vendorCounts[row._id] = row.count;
    vendorCounts.total += row.count;
  }

  const productCounts = { total: 0, active: 0, draft: 0, out_of_stock: 0 };
  for (const row of productFacet) {
    productCounts[row._id] = row.count;
    productCounts.total += row.count;
  }

  const byDayMap = new Map(
    (orderResult.revenueByDay || []).map((d) => [d._id, { revenue: d.revenue, orderCount: d.orderCount }]),
  );
  const revenueByDay = fillRevenueByDay(thirtyDaysAgo, now, byDayMap);

  return {
    counts: {
      users: {
        total: userCounts.total,
        buyers: userCounts.buyer,
        admins: userCounts.admin,
      },
      vendors: {
        total: vendorCounts.total,
        pending: vendorCounts.pending,
        approved: vendorCounts.approved,
        rejected: vendorCounts.rejected,
        suspended: vendorCounts.suspended,
      },
    },
    products: {
      total: productCounts.total,
      active: productCounts.active,
      draft: productCounts.draft,
      outOfStock: productCounts.out_of_stock,
    },
    orders: orderCounts,
    revenue: {
      allTime: orderResult.revenueAll?.[0]?.sum || 0,
      last30Days: orderResult.revenue30d?.[0]?.sum || 0,
      revenueByDay,
    },
  };
}

// ----- Reports -----

const FORMAT_BY_GROUP = {
  day: '%Y-%m-%d',
  week: '%G-W%V', // ISO week — keeps year+week aligned through year boundaries
  month: '%Y-%m',
};

function defaultRange({ startDate, endDate }) {
  const end = endDate ? new Date(endDate) : new Date();
  const start = startDate
    ? new Date(startDate)
    : new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);
  return { start, end };
}

function fillSalesPeriods(start, end, groupBy, byPeriod) {
  const fmt = FORMAT_BY_GROUP[groupBy];
  const out = [];
  const cursor = new Date(start);
  cursor.setUTCHours(0, 0, 0, 0);
  const stop = new Date(end);
  stop.setUTCHours(0, 0, 0, 0);

  // Step the cursor in the requested unit; for week/month we still snap to
  // the same period key so the entries are unique.
  const step = () => {
    if (groupBy === 'day') cursor.setUTCDate(cursor.getUTCDate() + 1);
    else if (groupBy === 'week') cursor.setUTCDate(cursor.getUTCDate() + 7);
    else cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  };

  const formatKey = (d) => {
    if (groupBy === 'day') return d.toISOString().slice(0, 10);
    if (groupBy === 'month') return d.toISOString().slice(0, 7);
    // ISO week — same algorithm Mongo's %G-%V uses.
    const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    const day = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - day);
    const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    const week = Math.ceil(((t - yearStart) / 86400000 + 1) / 7);
    return `${t.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
  };

  // Track keys we've already emitted to avoid duplicates when two cursor
  // increments land in the same period (rare with month/week edge cases).
  const seen = new Set();
  while (cursor <= stop) {
    const key = formatKey(cursor);
    if (!seen.has(key)) {
      seen.add(key);
      const entry = byPeriod.get(key) || { revenue: 0, orderCount: 0 };
      out.push({
        period: key,
        revenue: entry.revenue,
        orderCount: entry.orderCount,
        avgOrderValue:
          entry.orderCount > 0
            ? Math.round((entry.revenue / entry.orderCount) * 100) / 100
            : 0,
      });
    }
    step();
  }
  return out;
}

export async function getSalesReport({ startDate, endDate, groupBy = 'day' }) {
  const { start, end } = defaultRange({ startDate, endDate });
  const fmt = FORMAT_BY_GROUP[groupBy];

  const rows = await Order.aggregate([
    {
      $match: {
        status: { $in: REVENUE_STATUSES },
        createdAt: { $gte: start, $lte: end },
      },
    },
    {
      $group: {
        _id: { $dateToString: { format: fmt, date: '$createdAt' } },
        revenue: { $sum: '$total' },
        orderCount: { $sum: 1 },
      },
    },
  ]);

  const byPeriod = new Map(
    rows.map((r) => [r._id, { revenue: r.revenue, orderCount: r.orderCount }]),
  );
  return fillSalesPeriods(start, end, groupBy, byPeriod);
}

export async function getTopProducts({ startDate, endDate, metric = 'revenue', limit = 10 }) {
  const { start, end } = defaultRange({ startDate, endDate });
  const sortKey = metric === 'units' ? 'totalUnits' : 'totalRevenue';

  const rows = await Order.aggregate([
    {
      $match: {
        status: { $in: REVENUE_STATUSES },
        createdAt: { $gte: start, $lte: end },
      },
    },
    { $unwind: '$items' },
    {
      $group: {
        _id: '$items.productId',
        productName: { $first: '$items.name' },
        totalUnits: { $sum: '$items.qty' },
        totalRevenue: { $sum: { $multiply: ['$items.price', '$items.qty'] } },
      },
    },
    { $sort: { [sortKey]: -1 } },
    { $limit: limit },
    {
      $lookup: {
        from: 'products',
        localField: '_id',
        foreignField: '_id',
        as: 'product',
      },
    },
    { $unwind: { path: '$product', preserveNullAndEmptyArrays: true } },
    {
      $lookup: {
        from: 'vendors',
        localField: 'product.vendorId',
        foreignField: '_id',
        as: 'vendor',
      },
    },
    { $unwind: { path: '$vendor', preserveNullAndEmptyArrays: true } },
    {
      $project: {
        _id: 0,
        productId: '$_id',
        productName: 1,
        productSlug: '$product.slug',
        vendorName: '$vendor.shopName',
        vendorSlug: '$vendor.slug',
        totalUnits: 1,
        totalRevenue: 1,
      },
    },
  ]);

  return rows;
}

export async function getTopVendors({ startDate, endDate, metric = 'revenue', limit = 10 }) {
  const { start, end } = defaultRange({ startDate, endDate });
  const sortKey = metric === 'orders' ? 'totalOrders' : 'totalRevenue';

  const rows = await Order.aggregate([
    {
      $match: {
        status: { $in: REVENUE_STATUSES },
        createdAt: { $gte: start, $lte: end },
      },
    },
    {
      $group: {
        _id: '$vendorId',
        totalOrders: { $sum: 1 },
        totalRevenue: { $sum: '$total' },
      },
    },
    { $sort: { [sortKey]: -1 } },
    { $limit: limit },
    {
      $lookup: {
        from: 'vendors',
        localField: '_id',
        foreignField: '_id',
        as: 'vendor',
      },
    },
    { $unwind: { path: '$vendor', preserveNullAndEmptyArrays: true } },
    {
      $lookup: {
        from: 'products',
        let: { vid: '$_id' },
        pipeline: [
          { $match: { $expr: { $eq: ['$vendorId', '$$vid'] } } },
          { $count: 'n' },
        ],
        as: 'productCount',
      },
    },
    {
      $project: {
        _id: 0,
        vendorId: '$_id',
        vendorName: '$vendor.shopName',
        vendorSlug: '$vendor.slug',
        totalOrders: 1,
        totalRevenue: 1,
        productsCount: { $ifNull: [{ $arrayElemAt: ['$productCount.n', 0] }, 0] },
      },
    },
  ]);

  return rows;
}
