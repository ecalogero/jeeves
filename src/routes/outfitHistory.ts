import { Router, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { AuthRequest } from '../middleware/auth.js';

const router = Router();
const prisma = new PrismaClient();

// POST /api/outfit-history — log an outfit worn to a meeting
router.post('/', async (req, res: Response) => {
  const { uid } = req as AuthRequest;
  const { meetingTitle, meetingLocation, meetingFormality, wornAt, itemIds, feedback } = req.body;

  // Validate wornAt is a parseable date string before storing (L3)
  let wornAtDate: Date;
  if (wornAt !== undefined && wornAt !== null) {
    wornAtDate = new Date(wornAt);
    if (isNaN(wornAtDate.getTime())) {
      return res.status(400).json({ error: 'Invalid wornAt date' });
    }
  } else {
    wornAtDate = new Date();
  }

  const entry = await prisma.outfitHistory.create({
    data: {
      userId: uid,
      meetingTitle,
      meetingLocation,
      meetingFormality,
      wornAt: wornAtDate,
      itemIds: itemIds ?? [],
      feedback: feedback ?? null,
    },
  });
  res.json(entry);
});

// GET /api/outfit-history — recent history for the user
router.get('/', async (req, res: Response) => {
  const { uid } = req as AuthRequest;
  const history = await prisma.outfitHistory.findMany({
    where: { userId: uid },
    orderBy: { wornAt: 'desc' },
    take: 50,
  });
  res.json(history);
});

export default router;
