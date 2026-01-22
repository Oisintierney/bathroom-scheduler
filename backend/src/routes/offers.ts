import express from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { asyncHandler } from '../utils/http.js';

export const offersRouter = express.Router();

const CreateOfferSchema = z.object({
  amountEuro: z.coerce.number().positive().max(500),
  note: z.string().max(500).optional()
});

offersRouter.post(
  '/cycles/:cycleId/offer',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;

    const member = await prisma.householdMember.findUnique({
      where: { householdId_userId: { householdId: auth.householdId, userId: auth.userId } }
    });
    if (!member || !member.active) {
      return res.status(401).json({ error: 'Not a member of this household' });
    }

    const body = CreateOfferSchema.parse(req.body);

    const cycle = await prisma.cycle.findUnique({
      where: { id: req.params.cycleId },
      include: { chore: true, offer: true }
    });
    if (!cycle) return res.status(404).json({ error: 'Cycle not found' });
    if (cycle.chore.householdId !== auth.householdId) return res.status(403).json({ error: 'Wrong household' });
    if (cycle.status !== 'scheduled') return res.status(409).json({ error: 'Cycle is not scheduled' });

    if (cycle.assignedUserId !== auth.userId && member.role !== 'admin') {
      return res.status(403).json({ error: 'Alleen de persoon die aan de beurt is kan een aanbod plaatsen' });
    }

    if (cycle.offer) {
      return res.status(409).json({ error: 'Er bestaat al een aanbod voor deze beurt' });
    }

    const amountCents = Math.round(body.amountEuro * 100);

    const offer = await prisma.offer.create({
      data: {
        cycleId: cycle.id,
        createdByUserId: auth.userId,
        amountCents,
        currency: 'EUR',
        note: body.note,
        status: 'open'
      },
      include: { createdBy: true }
    });

    res.json({
      offer: {
        id: offer.id,
        status: offer.status,
        amountCents: offer.amountCents,
        currency: offer.currency,
        note: offer.note,
        createdBy: { id: offer.createdBy.id, displayName: offer.createdBy.displayName }
      }
    });
  })
);

offersRouter.post(
  '/offers/:id/accept',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;

    const member = await prisma.householdMember.findUnique({
      where: { householdId_userId: { householdId: auth.householdId, userId: auth.userId } }
    });
    if (!member || !member.active) {
      return res.status(401).json({ error: 'Not a member of this household' });
    }

    const offer = await prisma.offer.findUnique({
      where: { id: req.params.id },
      include: { cycle: { include: { chore: true } }, createdBy: true }
    });
    if (!offer) return res.status(404).json({ error: 'Offer not found' });
    if (offer.cycle.chore.householdId !== auth.householdId) return res.status(403).json({ error: 'Wrong household' });

    if (offer.status !== 'open') {
      return res.status(409).json({ error: 'Offer is not open' });
    }

    if (offer.createdByUserId === auth.userId) {
      return res.status(400).json({ error: 'Je kan je eigen aanbod niet accepteren' });
    }

    const updated = await prisma.offer.update({
      where: { id: offer.id },
      data: {
        status: 'accepted',
        acceptedByUserId: auth.userId,
        acceptedAt: new Date()
      },
      include: { acceptedBy: true }
    });

    res.json({
      offer: {
        id: updated.id,
        status: updated.status,
        acceptedBy: updated.acceptedBy ? { id: updated.acceptedBy.id, displayName: updated.acceptedBy.displayName } : null
      }
    });
  })
);

offersRouter.post(
  '/offers/:id/cancel',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;

    const member = await prisma.householdMember.findUnique({
      where: { householdId_userId: { householdId: auth.householdId, userId: auth.userId } }
    });
    if (!member || !member.active) {
      return res.status(401).json({ error: 'Not a member of this household' });
    }

    const offer = await prisma.offer.findUnique({
      where: { id: req.params.id },
      include: { cycle: { include: { chore: true } } }
    });
    if (!offer) return res.status(404).json({ error: 'Offer not found' });
    if (offer.cycle.chore.householdId !== auth.householdId) return res.status(403).json({ error: 'Wrong household' });

    const allowed = offer.createdByUserId === auth.userId || member.role === 'admin';
    if (!allowed) return res.status(403).json({ error: 'Not allowed' });

    if (offer.status !== 'open') {
      return res.status(409).json({ error: 'Only open offers can be cancelled' });
    }

    await prisma.offer.update({ where: { id: offer.id }, data: { status: 'cancelled' } });

    res.json({ ok: true });
  })
);
