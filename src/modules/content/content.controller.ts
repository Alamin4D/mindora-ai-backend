import { Request, Response } from 'express';
import { requireUser } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { contentService } from './content.service';

export const contentController = {
  list: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const result = await contentService.list(user.id, req.query as Record<string, unknown>);
    res.status(200).json({ success: true, data: result.items, meta: result.meta });
  }),

  generate: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const created = await contentService.generate(user.id, req.body);
    res.status(201).json({ success: true, data: created });
  }),

  remove: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const result = await contentService.remove(user.id, String(req.params.id));
    res.status(200).json({ success: true, data: result });
  }),
};
