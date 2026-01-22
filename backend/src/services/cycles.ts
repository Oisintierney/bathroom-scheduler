import { prisma } from '../db.js';
import { addDaysISO, isoToDate } from '../utils/dates.js';
import { getNextAssignedUserId } from './rotation.js';

export async function createNextCycle(params: {
  choreId: string;
  currentAssignedUserId: string;
  completedDateIso: string;
}) {
  const { choreId, currentAssignedUserId, completedDateIso } = params;

  const chore = await prisma.chore.findUnique({ where: { id: choreId } });
  if (!chore) throw new Error('Chore not found');

  const nextUserId = await getNextAssignedUserId(choreId, currentAssignedUserId);
  const dueIso = addDaysISO(completedDateIso, chore.intervalDays);
  const windowEndIso = addDaysISO(dueIso, chore.graceDays);

  return prisma.cycle.create({
    data: {
      choreId,
      assignedUserId: nextUserId,
      dueDate: isoToDate(dueIso),
      windowEndDate: isoToDate(windowEndIso),
      status: 'scheduled'
    },
    include: { assignedUser: true }
  });
}
