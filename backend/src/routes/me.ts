import express from 'express';
import { asyncHandler } from '../utils/http.js';
import { prisma } from '../db.js';

export const meRouter = express.Router();

meRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;

    const membership = await prisma.householdMember.findUnique({
      where: {
        householdId_userId: {
          householdId: auth.householdId,
          userId: auth.userId
        }
      },
      include: {
        household: true,
        user: true
      }
    });

    if (!membership || !membership.active) {
      return res.status(401).json({ error: 'Not a member of this household' });
    }

    res.json({
      household: { id: membership.household.id, name: membership.household.name, inviteCode: membership.household.inviteCode },
      user: { id: membership.user.id, displayName: membership.user.displayName },
      role: membership.role
    });
  })
);
