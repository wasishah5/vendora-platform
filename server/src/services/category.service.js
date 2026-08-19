import mongoose from 'mongoose';
import { Category } from '../models/Category.js';
import { Product } from '../models/Product.js';
import { ApiError } from '../utils/ApiError.js';
import { uniqueSlug } from '../utils/slug.js';
import { cloudinary } from '../config/cloudinary.js';
import { env } from '../config/env.js';

const fileToImage = (file) =>
  file ? { url: file.path, publicId: file.filename } : null;

// Best-effort delete; swallows errors so a Cloudinary blip can't block a save
// flow. Skipped entirely in the memory driver.
async function destroyImage(publicId) {
  if (!publicId || env.storageDriver === 'memory') return;
  try {
    await cloudinary.uploader.destroy(publicId);
  } catch {
    // ignore
  }
}

// Top-level only: a category is "top-level" iff its parent is null. This is
// what enforces the 2-level cap — children can't themselves have children.
async function assertParentIsTopLevel(parentId) {
  if (!parentId) return null;
  if (!mongoose.isValidObjectId(parentId)) {
    throw ApiError.badRequest('Invalid parent id');
  }
  const parent = await Category.findById(parentId);
  if (!parent) throw ApiError.badRequest('Parent category not found');
  if (parent.parent) {
    throw ApiError.badRequest(
      'Categories can only be nested 2 levels deep — parent must be top-level',
    );
  }
  return parent;
}

export async function createCategory({ body, file }) {
  const { name } = body;
  const parentId = body.parent || null;
  await assertParentIsTopLevel(parentId);

  const slug = await uniqueSlug(name, async (candidate) =>
    Boolean(await Category.exists({ slug: candidate })),
  );

  if (await Category.exists({ name })) {
    throw ApiError.conflict(`A category named "${name}" already exists`);
  }

  const created = await Category.create({
    name,
    slug,
    parent: parentId,
    image: fileToImage(file),
    isActive: true,
  });
  return created.toJSON();
}

// Returns a tree: top-level categories with `children` arrays nested.
export async function listCategoriesTree({ isActive } = {}) {
  const filter = {};
  if (typeof isActive === 'boolean') filter.isActive = isActive;

  const all = await Category.find(filter).sort({ name: 1 }).lean();
  const byParent = new Map();
  const topLevel = [];

  for (const cat of all) {
    if (cat.parent) {
      const key = String(cat.parent);
      if (!byParent.has(key)) byParent.set(key, []);
      byParent.get(key).push(cat);
    } else {
      topLevel.push(cat);
    }
  }

  return topLevel.map((cat) => ({
    ...cat,
    children: byParent.get(String(cat._id)) || [],
  }));
}

export async function getCategoryById(id) {
  if (!mongoose.isValidObjectId(id)) throw ApiError.notFound('Category not found');
  const cat = await Category.findById(id).lean();
  if (!cat) throw ApiError.notFound('Category not found');
  return cat;
}

export async function updateCategory(id, { body, file }) {
  if (!mongoose.isValidObjectId(id)) throw ApiError.notFound('Category not found');
  const cat = await Category.findById(id);
  if (!cat) throw ApiError.notFound('Category not found');

  if (body.name && body.name !== cat.name) {
    if (await Category.exists({ name: body.name, _id: { $ne: cat._id } })) {
      throw ApiError.conflict(`A category named "${body.name}" already exists`);
    }
    cat.name = body.name;
    cat.slug = await uniqueSlug(body.name, async (candidate) =>
      Boolean(await Category.exists({ slug: candidate, _id: { $ne: cat._id } })),
    );
  }

  if (body.parent !== undefined) {
    const next = body.parent || null;
    if (next && String(next) === String(cat._id)) {
      throw ApiError.badRequest('Category cannot be its own parent');
    }
    // If this category has children, it must remain top-level.
    if (next) {
      const hasChildren = await Category.exists({ parent: cat._id });
      if (hasChildren) {
        throw ApiError.badRequest(
          'Cannot nest a category that already has children',
        );
      }
      await assertParentIsTopLevel(next);
    }
    cat.parent = next;
  }

  if (body.isActive !== undefined) cat.isActive = body.isActive;

  if (file) {
    const oldId = cat.image?.publicId;
    cat.image = fileToImage(file);
    if (oldId) await destroyImage(oldId);
  }

  await cat.save();
  return cat.toJSON();
}

// Soft delete — flips isActive=false. Rejects if any active products
// reference this category, so deletion is safe by default.
export async function deleteCategory(id) {
  if (!mongoose.isValidObjectId(id)) throw ApiError.notFound('Category not found');
  const cat = await Category.findById(id);
  if (!cat) throw ApiError.notFound('Category not found');

  const productCount = await Product.countDocuments({
    categoryId: cat._id,
    status: 'active',
  });
  if (productCount > 0) {
    throw ApiError.badRequest(
      `Cannot delete: ${productCount} active product(s) reference this category`,
    );
  }

  cat.isActive = false;
  await cat.save();
  return cat.toJSON();
}
