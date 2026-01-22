import express from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { asyncHandler } from '../utils/http.js';
import { signToken } from '../auth.js';
import { householdConfig } from '../config.js';

export const authRouter = express.Router();

const LoginSchema = z.object({
  displayName: z.string().min(1)
});

authRouter.post(
  '/login',
  asyncHandler(async (req, res) => {
    const body = LoginSchema.parse(req.body);
    const displayName = body.displayName.trim();

    if (!householdConfig.members.includes(displayName)) {
      return res.status(400).json({
        error: `Unknown name. Choose one of: ${householdConfig.members.join(', ')}`
      });
    }

    const household = await prisma.household.findFirst();
    if (!household) {
      return res.status(500).json({ error: 'Household not initialized' });
    }

    let user = await prisma.user.findFirst({ where: { displayName } });
    if (!user) {
      user = await prisma.user.create({ data: { displayName } });
    }

    const membership = await prisma.householdMember.findUnique({
      where: { householdId_userId: { householdId: household.id, userId: user.id } }
    });
    if (!membership) {
      await prisma.householdMember.create({
        data: {
          householdId: household.id,
          userId: user.id,
          role: 'member',
          active: true
        }
      });
    }

    const token = signToken({ userId: user.id, householdId: household.id });
    res.json({
      token,
      user: { id: user.id, displayName: user.displayName },
      household: { id: household.id, name: household.name }
    });
  })
);
