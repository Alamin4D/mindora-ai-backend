import { Router } from 'express';
import { authenticate } from '../../middleware/auth';
import { aiRateLimiter } from '../../middleware/rateLimiter';
import { uploadMiddleware } from '../../middleware/upload';
import { validate } from '../../middleware/validate';
import { documentsController } from './documents.controller';
import {
  createTextDocumentSchema,
  documentIdParamsSchema,
  listDocumentsQuerySchema,
  ragQuerySchema,
  searchDocumentsQuerySchema,
} from './documents.validator';

const router = Router();
router.use(authenticate);

router.get('/', validate({ query: listDocumentsQuerySchema }), documentsController.list);
router.post('/', aiRateLimiter, validate({ body: createTextDocumentSchema }), documentsController.ingestText);
router.post('/upload', aiRateLimiter, uploadMiddleware.single('file'), documentsController.uploadFile);
router.post('/text', aiRateLimiter, validate({ body: createTextDocumentSchema }), documentsController.ingestText);
router.get('/search', aiRateLimiter, validate({ query: searchDocumentsQuerySchema }), documentsController.search);
router.post('/query', aiRateLimiter, validate({ body: ragQuerySchema }), documentsController.queryRag);
router.get('/:id', validate({ params: documentIdParamsSchema }), documentsController.getById);
router.delete('/:id', validate({ params: documentIdParamsSchema }), documentsController.remove);

export const documentsRoutes = router;
