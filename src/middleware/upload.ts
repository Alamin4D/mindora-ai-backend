import path from 'path';
import multer from 'multer';
import { env } from '../config/env';
import { AppError } from '../errors/AppError';

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'text/plain',
  'text/markdown',
  'application/json',
  'text/csv',
]);

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.txt', '.md', '.json', '.csv']);

export function sanitizeFilename(originalName: string): string {
  const base = path.basename(originalName).replace(/[^a-zA-Z0-9._-]/g, '_');
  return base.slice(0, 120) || 'upload.txt';
}

export const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.UPLOAD_MAX_FILE_SIZE_MB * 1024 * 1024,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_MIME_TYPES.has(file.mimetype) && !ALLOWED_EXTENSIONS.has(ext)) {
      cb(AppError.badRequest(`Unsupported file type. Allowed extensions: ${Array.from(ALLOWED_EXTENSIONS).join(', ')}`));
      return;
    }
    cb(null, true);
  },
});
