import express from 'express';
import { z } from 'zod';
import { randomBytes } from 'node:crypto';
import { prisma } from '../db.js';
import { signToken } from '../auth.js';
import { env } from '../env.js';
import { asyncHandler } from '../utils/http.js';
import { addDaysISO, isoToDate, todayISO } from '../utils/dates.js';
import { ensureDefaultChore, ensureRotationMembers, ensureScheduledCycle } from '../services/setup.js';

export const householdsRouter = express.Router();

function makeInviteCode(): string {
  // 6 chars, easy to type (0-9A-F)
  return randomBytes(4).toString('hex').slice(0, 6).toUpperCase();
}

async function generateUniqueInviteCode(): Promise<string> {
  for (let i = 0; i < 10; i++) {
    const code = makeInviteCode();
    const exists = await prisma.household.findUnique({ where: { inviteCode: code } });
    if (!exists) return code;
  }
  throw new Error('Could not generate unique invite code');
}

const CreateSchema = z.object({
  householdName: z.string().min(1).max(100),
  displayName: z.string().min(1).max(50),
  // YYYY-MM-DD when the first beurt opens
  firstDueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()
});

householdsRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = CreateSchema.parse(req.body);

    const inviteCode = await generateUniqueInviteCode();

    const user = await prisma.user.create({
      data: { displayName: body.displayName }
    });

    const household = await prisma.household.create({
      data: {
        name: body.householdName,
        inviteCode,
        members: {
          create: {
            userId: user.id,
            role: 'admin'
          }
        }
      }
    });

    const chore = await ensureDefaultChore(household.id);
    const rotation = await ensureRotationMembers(chore.id, household.id);

    const dueIso = body.firstDueDate ?? todayISO(env.TIMEZONE);
    const windowEndIso = addDaysISO(dueIso, chore.graceDays);

    // Create initial cycle if needed
    await prisma.cycle.create({
      data: {
        choreId: chore.id,
        assignedUserId: rotation[0].userId,
        dueDate: isoToDate(dueIso),
        windowEndDate: isoToDate(windowEndIso),
        status: 'scheduled'
      }
    });

    // Ensure it is returned with includes
    const currentCycle = await ensureScheduledCycle({ choreId: chore.id, householdId: household.id, tz: env.TIMEZONE });

    const token = signToken({ userId: user.id, householdId: household.id });

    res.json({
      token,
      inviteCode,
      household: { id: household.id, name: household.name },
      user: { id: user.id, displayName: user.displayName },
      chore: { id: chore.id, name: chore.name },
      currentCycle: {
        id: currentCycle.id,
        assignedUserId: currentCycle.assignedUserId,
        dueDate: currentCycle.dueDate.toISOString().slice(0, 10),
        windowEndDate: currentCycle.windowEndDate.toISOString().slice(0, 10)
      }
    });
  })
);

const JoinSchema = z.object({
  inviteCode: z.string().min(1).max(20),
  displayName: z.string().min(1).max(50)
});

householdsRouter.post(
  '/join',
  asyncHandler(async (req, res) => {
    const body = JoinSchema.parse(req.body);

    const household = await prisma.household.findUnique({ where: { inviteCode: body.inviteCode.toUpperCase() } });
    if (!household) {
      return res.status(404).json({ error: 'Huishouden niet gevonden (invite code klopt niet)' });
    }

    const user = await prisma.user.create({ data: { displayName: body.displayName } });

    try {
      await prisma.householdMember.create({
        data: {
          householdId: household.id,
          userId: user.id,
          role: 'member'
        }
      });
    } catch {
      return res.status(409).json({ error: 'User is al lid van dit huishouden' });
    }

    const chore = await ensureDefaultChore(household.id);
    await ensureRotationMembers(chore.id, household.id);
    await ensureScheduledCycle({ choreId: chore.id, householdId: household.id, tz: env.TIMEZONE });

    const token = signToken({ userId: user.id, householdId: household.id });

    res.json({
      token,
      household: { id: household.id, name: household.name, inviteCode: household.inviteCode },
      user: { id: user.id, displayName: user.displayName }
    });
  })
);
