import { asyncHandler } from '../utils/asyncHandler.js';
import {
  createCategory,
  listCategoriesTree,
  getCategoryById,
  updateCategory,
  deleteCategory,
} from '../services/category.service.js';

export const create = asyncHandler(async (req, res) => {
  const category = await createCategory({ body: req.body, file: req.file });
  res.status(201).json({ success: true, data: { category } });
});

export const list = asyncHandler(async (req, res) => {
  const categories = await listCategoriesTree(req.query);
  res.json({ success: true, data: { categories } });
});

export const getOne = asyncHandler(async (req, res) => {
  const category = await getCategoryById(req.params.id);
  res.json({ success: true, data: { category } });
});

export const update = asyncHandler(async (req, res) => {
  const category = await updateCategory(req.params.id, {
    body: req.body,
    file: req.file,
  });
  res.json({ success: true, data: { category } });
});

export const remove = asyncHandler(async (req, res) => {
  const category = await deleteCategory(req.params.id);
  res.json({ success: true, data: { category } });
});
