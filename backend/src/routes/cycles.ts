import express from 'express';
import { prisma } from '../db.js';
import { env } from '../env.js';
import { asyncHandler } from '../utils/http.js';
import { dateToISO, todayISO } from '../utils/dates.js';
import { createNextCycle } from '../services/cycles.js';

export const cyclesRouter = express.Router();

cyclesRouter.post(
  '/:id/complete',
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

    const cycle = await prisma.cycle.findUnique({
      where: { id: req.params.id },
      include: {
        chore: true,
        offer: true
      }
    });

    if (!cycle) {
      return res.status(404).json({ error: 'Cycle not found' });
    }

    if (cycle.chore.householdId !== auth.householdId) {
      return res.status(403).json({ error: 'Cycle does not belong to your household' });
    }

    if (cycle.status !== 'scheduled') {
      return res.status(409).json({ error: 'Cycle is not scheduled (already completed?)' });
    }

    const today = todayISO(env.TIMEZONE);
    const due = dateToISO(cycle.dueDate);

    if (!env.ALLOW_EARLY_COMPLETE && today < due) {
      return res.status(400).json({
        error: 'Te vroeg om dit als "schoongemaakt" te markeren',
        today,
        dueDate: due
      });
    }

    // If there's an accepted offer, only assigned user or accepted user (or admin) can complete.
    if (cycle.offer && cycle.offer.status === 'accepted') {
      const allowed = auth.userId === cycle.assignedUserId || auth.userId === cycle.offer.acceptedByUserId || member.role === 'admin';
      if (!allowed) {
        return res.status(403).json({ error: 'Alleen de betrokkenen kunnen deze beurt afronden' });
      }
    }

    const completedAt = new Date();

    await prisma.cycle.update({
      where: { id: cycle.id },
      data: {
        status: 'completed',
        completedAt,
        completedByUserId: auth.userId
      }
    });

    // Close/carry offer state
    if (cycle.offer) {
      if (cycle.offer.status === 'accepted') {
        await prisma.offer.update({ where: { id: cycle.offer.id }, data: { status: 'fulfilled' } });
      } else if (cycle.offer.status === 'open') {
        await prisma.offer.update({ where: { id: cycle.offer.id }, data: { status: 'cancelled' } });
      }
    }

    const next = await createNextCycle({
      choreId: cycle.choreId,
      currentAssignedUserId: cycle.assignedUserId,
      completedDateIso: today
    });

    const finished = await prisma.cycle.findUnique({
      where: { id: cycle.id },
      include: {
        assignedUser: true,
        completedBy: true
      }
    });

    res.json({
      completed: {
        id: finished!.id,
        assignedUser: { id: finished!.assignedUser.id, displayName: finished!.assignedUser.displayName },
        completedBy: finished!.completedBy ? { id: finished!.completedBy.id, displayName: finished!.completedBy.displayName } : null,
        completedAt: finished!.completedAt,
        dueDate: finished!.dueDate.toISOString().slice(0, 10)
      },
      next: {
        id: next.id,
        assignedUser: { id: next.assignedUser.id, displayName: next.assignedUser.displayName },
        dueDate: next.dueDate.toISOString().slice(0, 10),
        windowEndDate: next.windowEndDate.toISOString().slice(0, 10)
      }
    });
  })
);
