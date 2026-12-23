import { Request, Response } from 'express';
import { requireUser } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { copilotService } from './copilot.service';

export const copilotController = {
  listSessions: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const sessions = await copilotService.listSessions(user.id);
    res.status(200).json(sessions);
  }),

  createSession: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const session = await copilotService.createSession(user.id, req.body?.title);
    res.status(201).json(session);
  }),

  getSessionMessages: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const messages = await copilotService.getSessionMessages(user.id, String(req.params.sessionId));
    res.status(200).json(messages);
  }),

  deleteSession: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    await copilotService.deleteSession(user.id, String(req.params.sessionId));
    res.status(204).send();
  }),

  chat: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    if (req.body.stream) {
      await copilotService.streamChat(user.id, req.body, req, res);
      return;
    }
    const result = await copilotService.chat(user.id, req.body);
    res.status(200).json(result);
  }),

  streamChat: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    await copilotService.streamChat(user.id, req.body, req, res);
  }),

  executeAction: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const result = await copilotService.executeAction(
      user.id,
      req.body.tool,
      req.body.args,
      req.body.sessionId
    );
    res.status(200).json(result);
  }),
};
