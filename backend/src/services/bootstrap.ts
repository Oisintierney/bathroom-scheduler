import { prisma } from '../db.js';
import { householdConfig } from '../config.js';
import { env } from '../env.js';
import { addDaysISO, isoToDate } from '../utils/dates.js';
import { ensureDefaultChore, ensureScheduledCycle } from './setup.js';

function nextNameAfter(currentName: string, members: string[]) {
  const idx = members.findIndex((m) => m === currentName);
  if (idx < 0) return members[0];
  return members[(idx + 1) % members.length];
}

export async function bootstrapHousehold() {
  let household = await prisma.household.findFirst();
  if (!household) {
    household = await prisma.household.create({
      data: {
        name: householdConfig.householdName,
        inviteCode: 'TIERNEY'
      }
    });
  } else if (household.name !== householdConfig.householdName) {
    household = await prisma.household.update({
      where: { id: household.id },
      data: { name: householdConfig.householdName }
    });
  }

  const usersByName = new Map<string, { id: string; displayName: string }>();

  for (const displayName of householdConfig.members) {
    let user = await prisma.user.findFirst({ where: { displayName } });
    if (!user) {
      user = await prisma.user.create({ data: { displayName } });
    }

    usersByName.set(displayName, user);

    const membership = await prisma.householdMember.findUnique({
      where: {
        householdId_userId: { householdId: household.id, userId: user.id }
      }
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
    } else if (!membership.active) {
      await prisma.householdMember.update({
        where: { id: membership.id },
        data: { active: true }
      });
    }
  }

  const chore = await ensureDefaultChore(household.id);

  await prisma.$transaction(async (tx) => {
    // Avoid unique (choreId, position) collisions during reordering.
    await tx.rotationMember.updateMany({
      where: { choreId: chore.id },
      data: { position: { increment: 1000 } }
    });

    for (let i = 0; i < householdConfig.members.length; i++) {
      const name = householdConfig.members[i];
      const user = usersByName.get(name)!;
      await tx.rotationMember.upsert({
        where: { choreId_userId: { choreId: chore.id, userId: user.id } },
        update: { position: i, active: true },
        create: { choreId: chore.id, userId: user.id, position: i, active: true }
      });
    }
  });

  const allowedUserIds = householdConfig.members.map((name) => usersByName.get(name)!.id);
  await prisma.householdMember.updateMany({
    where: { householdId: household.id, userId: { notIn: allowedUserIds } },
    data: { active: false }
  });

  await prisma.rotationMember.updateMany({
    where: { choreId: chore.id, userId: { notIn: allowedUserIds } },
    data: { active: false }
  });

  const cycleCount = await prisma.cycle.count({ where: { choreId: chore.id } });
  if (cycleCount === 0) {
    const lastCleaned = householdConfig.initialLastCleaned;
    const lastUser = usersByName.get(lastCleaned.by);
    if (!lastUser) {
      throw new Error(`Unknown initial cleaner: ${lastCleaned.by}`);
    }

    const dueIso = addDaysISO(lastCleaned.date, chore.intervalDays);
    const windowEndIso = addDaysISO(dueIso, chore.graceDays);
    const nextName = nextNameAfter(lastCleaned.by, householdConfig.members);
    const nextUser = usersByName.get(nextName)!;

    await prisma.cycle.create({
      data: {
        choreId: chore.id,
        assignedUserId: lastUser.id,
        dueDate: isoToDate(lastCleaned.date),
        windowEndDate: isoToDate(addDaysISO(lastCleaned.date, chore.graceDays)),
        status: 'completed',
        completedAt: isoToDate(lastCleaned.date),
        completedByUserId: lastUser.id
      }
    });

    await prisma.cycle.create({
      data: {
        choreId: chore.id,
        assignedUserId: nextUser.id,
        dueDate: isoToDate(dueIso),
        windowEndDate: isoToDate(windowEndIso),
        status: 'scheduled'
      }
    });
  } else {
    await ensureScheduledCycle({ choreId: chore.id, householdId: household.id, tz: env.TIMEZONE });
  }

  return household;
}
