import { Request, Response } from 'express';
import { requireUser } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { goalsService } from './goals.service';

export const goalsController = {
  list: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const result = await goalsService.list(user.id, req.query as Record<string, unknown>);
    res.status(200).json({ success: true, data: result.items, meta: result.meta });
  }),

  getById: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const goal = await goalsService.getById(user.id, String(req.params.id));
    res.status(200).json({ success: true, data: goal });
  }),

  create: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const goal = await goalsService.create(user.id, req.body);
    res.status(201).json({ success: true, data: goal });
  }),

  update: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const goal = await goalsService.update(user.id, String(req.params.id), req.body);
    res.status(200).json({ success: true, data: goal });
  }),

  remove: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const result = await goalsService.remove(user.id, String(req.params.id));
    res.status(200).json({ success: true, data: result });
  }),

  addMilestone: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const milestone = await goalsService.addMilestone(user.id, String(req.params.id), req.body);
    res.status(201).json({ success: true, data: milestone });
  }),

  updateMilestone: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const milestone = await goalsService.updateMilestone(
      user.id,
      String(req.params.id),
      String(req.params.milestoneId),
      req.body
    );
    res.status(200).json({ success: true, data: milestone });
  }),

  removeMilestone: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const result = await goalsService.removeMilestone(
      user.id,
      String(req.params.id),
      String(req.params.milestoneId)
    );
    res.status(200).json({ success: true, data: result });
  }),

  generateAiPlan: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const result = await goalsService.generateAiPlan(user.id, req.body);
    res.status(201).json({ success: true, data: result });
  }),
};
