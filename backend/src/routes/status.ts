import express from 'express';
import { prisma } from '../db.js';
import { env } from '../env.js';
import { asyncHandler } from '../utils/http.js';
import { clampToNonNegative, dateToISO, diffDaysISO, todayISO } from '../utils/dates.js';
import { ensureDefaultChore, ensureRotationMembers, ensureScheduledCycle } from '../services/setup.js';

export const statusRouter = express.Router();

statusRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;

    const member = await prisma.householdMember.findUnique({
      where: {
        householdId_userId: { householdId: auth.householdId, userId: auth.userId }
      }
    });
    if (!member || !member.active) {
      return res.status(401).json({ error: 'Not a member of this household' });
    }

    const chore = await ensureDefaultChore(auth.householdId);
    await ensureRotationMembers(chore.id, auth.householdId);

    const cycle = await ensureScheduledCycle({ choreId: chore.id, householdId: auth.householdId, tz: env.TIMEZONE });

    const fullCycle = await prisma.cycle.findUnique({
      where: { id: cycle.id },
      include: {
        assignedUser: true,
        offer: {
          include: {
            createdBy: true,
            acceptedBy: true
          }
        }
      }
    });

    if (!fullCycle) throw new Error('Cycle not found');

    const today = todayISO(env.TIMEZONE);
    const due = dateToISO(fullCycle.dueDate);
    const end = dateToISO(fullCycle.windowEndDate);

    const phase = today < due ? 'tooEarly' : today <= end ? 'open' : 'overdue';
    const canComplete = env.ALLOW_EARLY_COMPLETE || today >= due;

    res.json({
      today,
      chore: {
        id: chore.id,
        name: chore.name,
        intervalDays: chore.intervalDays,
        graceDays: chore.graceDays
      },
      cycle: {
        id: fullCycle.id,
        status: fullCycle.status,
        assignedUser: {
          id: fullCycle.assignedUser.id,
          displayName: fullCycle.assignedUser.displayName
        },
        dueDate: due,
        windowEndDate: end,
        phase,
        canComplete,
        daysUntilOpen: clampToNonNegative(diffDaysISO(today, due)),
        daysLeftInWindow: phase === 'tooEarly' ? null : diffDaysISO(today, end)
      },
      offer: fullCycle.offer
        ? {
            id: fullCycle.offer.id,
            status: fullCycle.offer.status,
            amountCents: fullCycle.offer.amountCents,
            currency: fullCycle.offer.currency,
            note: fullCycle.offer.note,
            createdBy: { id: fullCycle.offer.createdBy.id, displayName: fullCycle.offer.createdBy.displayName },
            acceptedBy: fullCycle.offer.acceptedBy
              ? { id: fullCycle.offer.acceptedBy.id, displayName: fullCycle.offer.acceptedBy.displayName }
              : null
          }
        : null
    });
  })
);
