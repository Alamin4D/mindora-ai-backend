import { Request, Response } from 'express';
import { requireUser } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { interviewsService } from './interviews.service';

export const interviewsController = {
  list: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const result = await interviewsService.list(user.id, Number(req.query.page ?? 1), Number(req.query.limit ?? 20));
    res.status(200).json({ success: true, data: result.items, meta: result.meta });
  }),

  getById: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const session = await interviewsService.getById(user.id, String(req.params.id));
    res.status(200).json({ success: true, data: session });
  }),

  start: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const session = await interviewsService.start(user.id, req.body);
    res.status(201).json({ success: true, data: session });
  }),

  submitAnswer: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const session = await interviewsService.submitAnswer(user.id, String(req.params.id), req.body);
    res.status(200).json({ success: true, data: session });
  }),

  complete: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const session = await interviewsService.complete(user.id, String(req.params.id));
    res.status(200).json({ success: true, data: session });
  }),
};
