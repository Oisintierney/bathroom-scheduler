import express from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { asyncHandler } from '../utils/http.js';
import { ensureDefaultChore, ensureRotationMembers } from '../services/setup.js';

export const rotationRouter = express.Router();

rotationRouter.get(
  '/members',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;

    const membership = await prisma.householdMember.findUnique({
      where: { householdId_userId: { householdId: auth.householdId, userId: auth.userId } }
    });
    if (!membership || !membership.active) return res.status(401).json({ error: 'Not a member of this household' });

    const chore = await ensureDefaultChore(auth.householdId);
    const rotation = await ensureRotationMembers(chore.id, auth.householdId);

    const members = await prisma.householdMember.findMany({
      where: { householdId: auth.householdId, active: true },
      include: { user: true },
      orderBy: { joinedAt: 'asc' }
    });

    res.json({
      members: members.map((m) => ({ id: m.user.id, displayName: m.user.displayName, role: m.role })),
      rotation: rotation.map((r) => ({ id: r.user.id, displayName: r.user.displayName, position: r.position }))
    });
  })
);

const UpdateRotationSchema = z.object({
  userIds: z.array(z.string().min(1)).min(1)
});

rotationRouter.put(
  '/rotation',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;

    const membership = await prisma.householdMember.findUnique({
      where: { householdId_userId: { householdId: auth.householdId, userId: auth.userId } }
    });
    if (!membership || !membership.active) return res.status(401).json({ error: 'Not a member of this household' });
    if (membership.role !== 'admin') return res.status(403).json({ error: 'Admin only' });

    const body = UpdateRotationSchema.parse(req.body);

    // unique check
    const unique = new Set(body.userIds);
    if (unique.size !== body.userIds.length) {
      return res.status(400).json({ error: 'userIds must be unique' });
    }

    const chore = await ensureDefaultChore(auth.householdId);
    const rotation = await ensureRotationMembers(chore.id, auth.householdId);

    const existingUserIds = new Set(rotation.map((r) => r.userId));
    const inputUserIds = new Set(body.userIds);

    if (existingUserIds.size !== inputUserIds.size) {
      return res.status(400).json({ error: 'userIds must contain exactly the same members as the current rotation' });
    }
    for (const id of existingUserIds) {
      if (!inputUserIds.has(id)) {
        return res.status(400).json({ error: 'userIds must contain exactly the same members as the current rotation' });
      }
    }

    // Two-pass update to avoid unique constraint collisions on (choreId, position)
    await prisma.$transaction(async (tx) => {
      for (let i = 0; i < body.userIds.length; i++) {
        const userId = body.userIds[i];
        await tx.rotationMember.update({
          where: { choreId_userId: { choreId: chore.id, userId } },
          data: { position: 1000 + i }
        });
      }

      for (let i = 0; i < body.userIds.length; i++) {
        const userId = body.userIds[i];
        await tx.rotationMember.update({
          where: { choreId_userId: { choreId: chore.id, userId } },
          data: { position: i }
        });
      }
    });

    const updated = await txSafeRotation(chore.id);

    res.json({
      rotation: updated.map((r) => ({ id: r.user.id, displayName: r.user.displayName, position: r.position }))
    });
  })
);

async function txSafeRotation(choreId: string) {
  return prisma.rotationMember.findMany({
    where: { choreId, active: true },
    orderBy: { position: 'asc' },
    include: { user: true }
  });
}
