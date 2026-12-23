import { Request, Response } from 'express';
import { requireUser } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { usageService } from './usage.service';

export const usageController = {
  getSummary: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const summary = await usageService.getQuotaAndSummary(user.id);
    res.status(200).json({ success: true, data: summary });
  }),

  listLogs: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const result = await usageService.listLogs(user.id, Number(req.query.page ?? 1), Number(req.query.limit ?? 20));
    res.status(200).json({ success: true, data: result.items, meta: result.meta });
  }),
};
