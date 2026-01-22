import { prisma } from '../db.js';
import { addDaysISO, isoToDate, todayISO } from '../utils/dates.js';
import { getNextAssignedUserId } from './rotation.js';

export async function ensureDefaultChore(householdId: string) {
  let chore = await prisma.chore.findFirst({ where: { householdId } });
  if (!chore) {
    chore = await prisma.chore.create({
      data: {
        householdId,
        name: 'Badkamer',
        intervalDays: 7,
        graceDays: 7
      }
    });
  }
  return chore;
}

export async function ensureRotationMembers(choreId: string, householdId: string) {
  const members = await prisma.householdMember.findMany({
    where: { householdId, active: true },
    orderBy: { joinedAt: 'asc' }
  });

  const rotation = await prisma.rotationMember.findMany({
    where: { choreId },
    orderBy: { position: 'asc' }
  });

  const existingUserIds = new Set(rotation.map((r) => r.userId));
  const nextPos = rotation.length ? Math.max(...rotation.map((r) => r.position)) + 1 : 0;
  let pos = nextPos;

  for (const m of members) {
    if (!existingUserIds.has(m.userId)) {
      await prisma.rotationMember.create({
        data: {
          choreId,
          userId: m.userId,
          position: pos++
        }
      });
    }
  }

  return prisma.rotationMember.findMany({
    where: { choreId, active: true },
    orderBy: { position: 'asc' },
    include: { user: true }
  });
}

export async function ensureScheduledCycle(params: {
  choreId: string;
  householdId: string;
  tz: string;
}) {
  const { choreId, householdId, tz } = params;

  const chore = await prisma.chore.findUnique({ where: { id: choreId } });
  if (!chore) throw new Error('Chore not found');

  // Ensure there is a rotation
  const rotation = await ensureRotationMembers(choreId, householdId);
  if (rotation.length === 0) {
    throw new Error('No rotation members; add at least one household member');
  }

  // There should be exactly one scheduled cycle.
  const existing = await prisma.cycle.findFirst({
    where: { choreId, status: 'scheduled' },
    orderBy: { createdAt: 'asc' },
    include: { assignedUser: true }
  });
  if (existing) return existing;

  const lastCompleted = await prisma.cycle.findFirst({
    where: { choreId, status: 'completed', completedAt: { not: null } },
    orderBy: { completedAt: 'desc' }
  });

  const baseIso = lastCompleted?.completedAt ? lastCompleted.completedAt.toISOString().slice(0, 10) : todayISO(tz);
  const dueIso = lastCompleted?.completedAt ? addDaysISO(baseIso, chore.intervalDays) : baseIso;
  const windowEndIso = addDaysISO(dueIso, chore.graceDays);

  const assignedUserId = lastCompleted
    ? await getNextAssignedUserId(choreId, lastCompleted.assignedUserId)
    : rotation[0].userId;

  const created = await prisma.cycle.create({
    data: {
      choreId,
      assignedUserId,
      dueDate: isoToDate(dueIso),
      windowEndDate: isoToDate(windowEndIso),
      status: 'scheduled'
    },
    include: { assignedUser: true }
  });

  return created;
}
