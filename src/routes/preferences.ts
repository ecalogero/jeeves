import { Router, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { AuthRequest } from '../middleware/auth.js';

const router = Router();
const prisma = new PrismaClient();

const DEFAULT_WEIGHTS = {
  weatherWeight: 1.1,
  formalityWeight: 1.0,
  comfortWeight: 1.2,
  favoriteWeight: 1.0,
};

// GET /api/preferences
router.get('/', async (req, res: Response) => {
  const { uid } = req as AuthRequest;
  const prefs = await prisma.userPreferences.findUnique({ where: { userId: uid } });
  if (!prefs) {
    // Return defaults — no row created yet
    return res.json({
      warmthLean: 'balanced',
      formalityLean: 0,
      commuteComfortPriority: true,
      rainToleranceThreshold: 30,
      favoriteColors: ['navy', 'charcoal', 'white'],
      dislikedMaterials: ['polyester'],
      feedbackCount: 0,
      weights: DEFAULT_WEIGHTS,
    });
  }
  res.json(prefs);
});

const VALID_GENDERS    = new Set(['women', 'men', 'non_binary']);
const VALID_AGE_GROUPS = new Set(['child', '20s_30s', '40s_50s', '60s_plus']);
const VALID_BUDGETS    = new Set(['under_30', '30_to_60', '60_to_120', 'over_120']);
const VALID_WARMTH     = new Set(['cold', 'balanced', 'warm']);

// PUT /api/preferences — upsert
router.put('/', async (req, res: Response) => {
  const { uid } = req as AuthRequest;
  const b = req.body;

  // Enum validation — reject unrecognised values (M1)
  if (b.gender !== undefined && !VALID_GENDERS.has(b.gender)) {
    return res.status(400).json({ error: 'Invalid gender value' });
  }
  if (b.ageGroup !== undefined && !VALID_AGE_GROUPS.has(b.ageGroup)) {
    return res.status(400).json({ error: 'Invalid ageGroup value' });
  }
  if (b.budgetPerItem !== undefined && !VALID_BUDGETS.has(b.budgetPerItem)) {
    return res.status(400).json({ error: 'Invalid budgetPerItem value' });
  }
  if (b.warmthLean !== undefined && !VALID_WARMTH.has(b.warmthLean)) {
    return res.status(400).json({ error: 'Invalid warmthLean value' });
  }

  const data = {
    warmthLean:              b.warmthLean,
    formalityLean:           typeof b.formalityLean === 'number' ? b.formalityLean : undefined,
    commuteComfortPriority:  typeof b.commuteComfortPriority === 'boolean' ? b.commuteComfortPriority : undefined,
    rainToleranceThreshold:  typeof b.rainToleranceThreshold === 'number' ? b.rainToleranceThreshold : undefined,
    favoriteColors:          Array.isArray(b.favoriteColors) ? b.favoriteColors : undefined,
    dislikedMaterials:       Array.isArray(b.dislikedMaterials) ? b.dislikedMaterials : undefined,
    feedbackCount:           typeof b.feedbackCount === 'number' ? b.feedbackCount : undefined,
    gender:                  b.gender,
    ageGroup:                b.ageGroup,
    dressSize:               typeof b.dressSize === 'string' ? b.dressSize.slice(0, 20) : undefined,
    shoeSize:                typeof b.shoeSize === 'string' ? b.shoeSize.slice(0, 20) : undefined,
    budgetPerItem:           b.budgetPerItem,
    skinTone:                typeof b.skinTone === 'string' ? b.skinTone.slice(0, 50) : undefined,
    hairColor:               typeof b.hairColor === 'string' ? b.hairColor.slice(0, 50) : undefined,
    preferredShops:          Array.isArray(b.preferredShops) ? b.preferredShops : [],
    weights:                 b.weights ?? DEFAULT_WEIGHTS,
  };

  const prefs = await prisma.userPreferences.upsert({
    where: { userId: uid },
    update: data,
    create: { userId: uid, ...data },
  });
  res.json(prefs);
});

export default router;
