import { Request, Response } from 'express';
import { requireUser } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { projectsService } from './projects.service';

export const projectsController = {
  list: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const result = await projectsService.list(user.id, req.query as Record<string, unknown>);
    res.status(200).json({ success: true, data: result.items, meta: result.meta });
  }),

  getById: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const project = await projectsService.getById(user.id, String(req.params.id));
    res.status(200).json({ success: true, data: project });
  }),

  create: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const project = await projectsService.create(user.id, req.body);
    res.status(201).json({ success: true, data: project });
  }),

  update: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const project = await projectsService.update(user.id, String(req.params.id), req.body);
    res.status(200).json({ success: true, data: project });
  }),

  remove: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const result = await projectsService.remove(user.id, String(req.params.id));
    res.status(200).json({ success: true, data: result });
  }),
};
