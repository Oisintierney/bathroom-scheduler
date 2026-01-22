import { prisma } from '../db.js';

export async function getNextAssignedUserId(choreId: string, currentAssignedUserId: string) {
  const rotation = await prisma.rotationMember.findMany({
    where: { choreId, active: true },
    orderBy: { position: 'asc' }
  });

  if (rotation.length === 0) {
    throw new Error('Rotation is empty');
  }

  const idx = rotation.findIndex((r) => r.userId === currentAssignedUserId);
  const nextIndex = idx >= 0 ? (idx + 1) % rotation.length : 0;
  return rotation[nextIndex].userId;
}
