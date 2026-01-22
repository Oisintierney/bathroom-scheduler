import express from 'express';
import { prisma } from '../db.js';
import { asyncHandler } from '../utils/http.js';

export const historyRouter = express.Router();

historyRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;

    const member = await prisma.householdMember.findUnique({
      where: { householdId_userId: { householdId: auth.householdId, userId: auth.userId } }
    });
    if (!member || !member.active) return res.status(401).json({ error: 'Not a member of this household' });

    const chore = await prisma.chore.findFirst({ where: { householdId: auth.householdId } });
    if (!chore) return res.json({ items: [] });

    const cycles = await prisma.cycle.findMany({
      where: { choreId: chore.id },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        assignedUser: true,
        completedBy: true,
        offer: {
          include: { createdBy: true, acceptedBy: true }
        }
      }
    });

    res.json({
      items: cycles.map((c) => ({
        id: c.id,
        status: c.status,
        dueDate: c.dueDate.toISOString().slice(0, 10),
        windowEndDate: c.windowEndDate.toISOString().slice(0, 10),
        assignedUser: { id: c.assignedUser.id, displayName: c.assignedUser.displayName },
        completedAt: c.completedAt,
        completedBy: c.completedBy ? { id: c.completedBy.id, displayName: c.completedBy.displayName } : null,
        offer: c.offer
          ? {
              id: c.offer.id,
              status: c.offer.status,
              amountCents: c.offer.amountCents,
              note: c.offer.note,
              createdBy: { id: c.offer.createdBy.id, displayName: c.offer.createdBy.displayName },
              acceptedBy: c.offer.acceptedBy ? { id: c.offer.acceptedBy.id, displayName: c.offer.acceptedBy.displayName } : null
            }
          : null
      }))
    });
  })
);
