import { Request, Response } from 'express';
import { requireUser } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { tasksService } from './tasks.service';

export const tasksController = {
  list: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const result = await tasksService.list(user.id, req.query as Record<string, unknown>);
    res.status(200).json({ success: true, data: result.items, meta: result.meta });
  }),

  getById: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const task = await tasksService.getById(user.id, String(req.params.id));
    res.status(200).json({ success: true, data: task });
  }),

  create: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const task = await tasksService.create(user.id, req.body);
    res.status(201).json({ success: true, data: task });
  }),

  update: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const task = await tasksService.update(user.id, String(req.params.id), req.body);
    res.status(200).json({ success: true, data: task });
  }),

  remove: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const result = await tasksService.remove(user.id, String(req.params.id));
    res.status(200).json({ success: true, data: result });
  }),
};
