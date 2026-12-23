import { Request, Response } from 'express';
import { requireUser } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { resumesService } from './resumes.service';

export const resumesController = {
  list: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const result = await resumesService.list(user.id, Number(req.query.page ?? 1), Number(req.query.limit ?? 20));
    res.status(200).json({ success: true, data: result.items, meta: result.meta });
  }),

  getById: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const resume = await resumesService.getById(user.id, String(req.params.id));
    res.status(200).json({ success: true, data: resume });
  }),

  create: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const resume = await resumesService.create(user.id, req.body);
    res.status(201).json({ success: true, data: resume });
  }),

  remove: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const result = await resumesService.remove(user.id, String(req.params.id));
    res.status(200).json({ success: true, data: result });
  }),

  analyze: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const updated = await resumesService.analyze(user.id, String(req.params.id));
    res.status(200).json({ success: true, data: updated });
  }),

  matchJob: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const match = await resumesService.matchJob(user.id, String(req.params.id), req.body);
    res.status(201).json({ success: true, data: match });
  }),
};
