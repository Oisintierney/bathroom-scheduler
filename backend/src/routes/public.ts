import express from 'express';
import { prisma } from '../db.js';
import { env } from '../env.js';
import { asyncHandler } from '../utils/http.js';
import { dateToISO, todayISO } from '../utils/dates.js';
import { ensureDefaultChore, ensureRotationMembers, ensureScheduledCycle } from '../services/setup.js';

export const publicRouter = express.Router();

publicRouter.get(
  '/public/state',
  asyncHandler(async (_req, res) => {
    const household = await prisma.household.findFirst();
    if (!household) {
      return res.status(500).json({ error: 'Household not initialized' });
    }

    const chore = await ensureDefaultChore(household.id);
    const rotation = await ensureRotationMembers(chore.id, household.id);
    const cycle = await ensureScheduledCycle({ choreId: chore.id, householdId: household.id, tz: env.TIMEZONE });

    const fullCycle = await prisma.cycle.findUnique({
      where: { id: cycle.id },
      include: { assignedUser: true }
    });

    if (!fullCycle) {
      return res.status(500).json({ error: 'Cycle not found' });
    }

    const today = todayISO(env.TIMEZONE);
    const due = dateToISO(fullCycle.dueDate);
    const end = dateToISO(fullCycle.windowEndDate);
    const phase = today < due ? 'tooEarly' : today <= end ? 'open' : 'overdue';
    const canComplete = env.ALLOW_EARLY_COMPLETE || today >= due;

    res.json({
      household: { id: household.id, name: household.name },
      rotation: rotation.map((r) => ({
        id: r.user.id,
        displayName: r.user.displayName,
        position: r.position
      })),
      cycle: {
        id: fullCycle.id,
        assignedUser: { id: fullCycle.assignedUser.id, displayName: fullCycle.assignedUser.displayName },
        dueDate: due,
        windowEndDate: end,
        phase,
        canComplete
      }
    });
  })
);
