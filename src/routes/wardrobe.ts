import { Router, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { AuthRequest } from '../middleware/auth.js';
import multer from 'multer';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';

const router = Router();
const prisma = new PrismaClient();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Only image files are allowed'));
  },
});

const s3 = new S3Client({
  region: process.env.AWS_REGION,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
  },
});

// Ensure user row exists (upsert on every authenticated request)
async function ensureUser(req: AuthRequest) {
  await prisma.user.upsert({
    where: { firebaseUid: req.uid },
    update: { email: req.userEmail, displayName: req.userDisplayName, photoUrl: req.userPhotoUrl },
    create: { firebaseUid: req.uid, email: req.userEmail, displayName: req.userDisplayName, photoUrl: req.userPhotoUrl },
  });
}

// POST /api/wardrobe/upload-image — upload a photo to S3, return its public URL
router.post('/upload-image', upload.single('image'), async (req, res: Response) => {
  const authReq = req as AuthRequest;
  if (!req.file) return res.status(400).json({ error: 'No image file provided' });

  const bucket = process.env.AWS_S3_BUCKET;
  const region = process.env.AWS_REGION;
  if (!bucket || !region) {
    return res.status(503).json({ error: 'Image upload is not configured (AWS_S3_BUCKET / AWS_REGION missing)' });
  }

  const ext = req.file.mimetype.split('/')[1]?.replace('jpeg', 'jpg') || 'jpg';
  const key = `wardrobe/${authReq.uid}/${Date.now()}.${ext}`;

  await s3.send(new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    Body: req.file.buffer,
    ContentType: req.file.mimetype,
  }));

  const url = `https://${bucket}.s3.${region}.amazonaws.com/${key}`;
  return res.json({ url });
});

/** Extract only the permitted wardrobe fields from client input (M2 — allowlist over blacklist) */
function pickWardrobeFields(body: any) {
  return {
    name:        typeof body.name === 'string'   ? body.name.slice(0, 200)  : undefined,
    category:    typeof body.category === 'string'   ? body.category.slice(0, 50)   : undefined,
    subcategory: typeof body.subcategory === 'string' ? body.subcategory.slice(0, 50) : undefined,
    formality:   typeof body.formality === 'string'  ? body.formality.slice(0, 50)  : undefined,
    color:       typeof body.color === 'string'   ? body.color.slice(0, 50)   : undefined,
    colorHex:    typeof body.colorHex === 'string' ? body.colorHex.slice(0, 10) : undefined,
    material:    typeof body.material === 'string'  ? body.material.slice(0, 200)  : undefined,
    warmth:      typeof body.warmth === 'number'   ? body.warmth   : undefined,
    weatherTags: Array.isArray(body.weatherTags)  ? body.weatherTags  : undefined,
    imageUrl:    typeof body.imageUrl === 'string'  ? body.imageUrl   : undefined,
    brand:       typeof body.brand === 'string'    ? body.brand.slice(0, 100)   : undefined,
    purchaseUrl: typeof body.purchaseUrl === 'string' ? body.purchaseUrl : undefined,
    notes:       typeof body.notes === 'string'   ? body.notes.slice(0, 500)  : undefined,
  };
}

// GET /api/wardrobe
router.get('/', async (req, res: Response) => {
  const authReq = req as AuthRequest;
  await ensureUser(authReq);
  const items = await prisma.wardrobeItem.findMany({
    where: { userId: authReq.uid },
    orderBy: { createdAt: 'desc' },
    take: 500, // L1 — prevent unbounded queries
  });
  res.json(items);
});

// POST /api/wardrobe — create one item
router.post('/', async (req, res: Response) => {
  const authReq = req as AuthRequest;
  await ensureUser(authReq);
  const data = pickWardrobeFields(req.body);
  const item = await prisma.wardrobeItem.create({
    data: { ...data, userId: authReq.uid },
  });
  res.json(item);
});

// POST /api/wardrobe/bulk — migrate localStorage items in one shot
router.post('/bulk', async (req, res: Response) => {
  const authReq = req as AuthRequest;
  await ensureUser(authReq);
  const items: any[] = (req.body.items ?? []).slice(0, 500);
  const created = await Promise.all(
    items.map((item: any) =>
      prisma.wardrobeItem.create({ data: { ...pickWardrobeFields(item), userId: authReq.uid } })
    )
  );
  res.json(created);
});

// PUT /api/wardrobe/:id — update one item
router.put('/:id', async (req, res: Response) => {
  const authReq = req as unknown as AuthRequest;
  const existing = await prisma.wardrobeItem.findFirst({
    where: { id: req.params.id, userId: authReq.uid },
  });
  if (!existing) return res.status(404).json({ error: 'Not found' });
  const data = pickWardrobeFields(req.body);
  const item = await prisma.wardrobeItem.update({
    where: { id: req.params.id },
    data,
  });
  res.json(item);
});

// DELETE /api/wardrobe/:id
router.delete('/:id', async (req, res: Response) => {
  const authReq = req as unknown as AuthRequest;
  const existing = await prisma.wardrobeItem.findFirst({
    where: { id: req.params.id, userId: authReq.uid },
  });
  if (!existing) return res.status(404).json({ error: 'Not found' });
  await prisma.wardrobeItem.delete({ where: { id: req.params.id } });
  res.json({ success: true });
});

export default router;
