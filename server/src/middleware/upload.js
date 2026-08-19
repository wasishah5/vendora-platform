import multer from 'multer';
import crypto from 'node:crypto';
import { CloudinaryStorage } from 'multer-storage-cloudinary';
import { cloudinary } from '../config/cloudinary.js';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_FILES = 6; // logo+nic for vendors (2), or up to 5 product images

// Resolve subfolder from the field name OR a per-request override populated by
// route handlers (e.g. product images get nested under productId).
const folderFor = (req, file) => {
  if (req.uploadFolder) return `${env.cloudinary.folder}/${req.uploadFolder}`;
  return `${env.cloudinary.folder}/${file.fieldname}`;
};

const cloudStorage = new CloudinaryStorage({
  cloudinary,
  params: (req, file) => ({
    folder: folderFor(req, file),
    resource_type: 'image',
    allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
    public_id: `${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
  }),
});

// Smoke-test storage. Skips the network entirely and synthesizes the same
// `path` (URL) and `filename` (public_id) shape that CloudinaryStorage emits,
// so controllers don't need to branch on driver.
class MockCloudStorage {
  _handleFile(req, file, cb) {
    const id = `mock_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const folder = folderFor(req, file);
    let size = 0;
    file.stream.on('data', (chunk) => {
      size += chunk.length;
    });
    file.stream.on('end', () =>
      cb(null, {
        path: `https://mock.cdn/${folder}/${id}.${ext(file.mimetype)}`,
        filename: `${folder}/${id}`,
        size,
      }),
    );
    file.stream.on('error', cb);
    file.stream.resume();
  }
  _removeFile(_req, _file, cb) {
    cb(null);
  }
}

const ext = (mime) =>
  mime === 'image/jpeg' ? 'jpg' : mime === 'image/png' ? 'png' : 'webp';

const storage = env.storageDriver === 'memory' ? new MockCloudStorage() : cloudStorage;

const fileFilter = (_req, file, cb) => {
  if (!ALLOWED_MIME.has(file.mimetype)) {
    return cb(
      ApiError.badRequest(
        `Unsupported file type: ${file.mimetype}. Allowed: jpeg, png, webp`,
      ),
    );
  }
  cb(null, true);
};

export const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: MAX_BYTES, files: MAX_FILES },
});

// Wraps a multer middleware so its async errors flow through the centralized
// error handler with a consistent envelope instead of bubbling out as 500.
function wrapMulter(handler) {
  return (req, res, next) => {
    handler(req, res, (err) => {
      if (!err) return next();
      if (err instanceof multer.MulterError) {
        return next(ApiError.badRequest(`Upload error: ${err.message}`));
      }
      if (err instanceof ApiError) return next(err);
      return next(ApiError.badRequest(err.message || 'Upload failed'));
    });
  };
}

export function uploadFields(fields) {
  return wrapMulter(upload.fields(fields));
}

export function uploadArray(field, maxCount) {
  return wrapMulter(upload.array(field, maxCount));
}
