import { type Project, type Task, type TimeBlock } from '../models/types';

function parseIsoDateUtcMs(dateStr: string): number {
  const parts = dateStr.split('-');
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    throw new Error(`Invalid YYYY-MM-DD date string: ${dateStr}`);
  }
  return Date.UTC(year, month - 1, day);
}

export function diffCalendarDays(earlierDate: string, laterDate: string): number {
  const msPerDay = 86_400_000;
  return Math.round((parseIsoDateUtcMs(laterDate) - parseIsoDateUtcMs(earlierDate)) / msPerDay);
}

/**
 * Detects cycles in the task prerequisite DAG.
 * When candidateTaskId and candidatePrereqs are provided, evaluates the graph with
 * candidateTaskId's prerequisites overridden to candidatePrereqs.
 * Returns the cycle path if a cycle exists, or null when the graph is acyclic.
 */
export function detectCycle(
  tasks: readonly Task[],
  candidateTaskId?: string,
  candidatePrereqs?: readonly string[],
): string[] | null {
  const prereqsOf = new Map<string, readonly string[]>();

  for (const task of tasks) {
    if (task.deletedAt !== null) {
      continue;
    }
    prereqsOf.set(task.id, task.prerequisites);
  }

  if (candidateTaskId !== undefined && candidatePrereqs !== undefined) {
    prereqsOf.set(candidateTaskId, [...candidatePrereqs]);
  }

  // 0 = unvisited, 1 = visiting (on current stack), 2 = visited (acyclic)
  const state = new Map<string, 0 | 1 | 2>();
  const stack: string[] = [];

  function dfs(nodeId: string): string[] | null {
    const currentState = state.get(nodeId) ?? 0;
    if (currentState === 2) {
      return null;
    }
    if (currentState === 1) {
      const cycleStart = stack.indexOf(nodeId);
      return cycleStart >= 0 ? [...stack.slice(cycleStart), nodeId] : [nodeId];
    }

    state.set(nodeId, 1);
    stack.push(nodeId);

    const neighbors = prereqsOf.get(nodeId) ?? [];
    for (const prereqId of neighbors) {
      const found = dfs(prereqId);
      if (found !== null) {
        return found;
      }
    }

    stack.pop();
    state.set(nodeId, 2);
    return null;
  }

  if (candidateTaskId !== undefined) {
    const candidateCycle = dfs(candidateTaskId);
    if (candidateCycle !== null) {
      return candidateCycle;
    }
  }

  for (const taskId of prereqsOf.keys()) {
    if ((state.get(taskId) ?? 0) === 0) {
      const cycle = dfs(taskId);
      if (cycle !== null) {
        return cycle;
      }
    }
  }

  return null;
}

/**
 * Returns true if adding/updating `candidateTaskId` with `candidatePrereqs`
 * (or the existing task list when omitted) contains a dependency cycle.
 */
export function hasCycle(
  tasks: readonly Task[],
  candidateTaskId?: string,
  candidatePrereqs?: readonly string[],
): boolean {
  return detectCycle(tasks, candidateTaskId, candidatePrereqs) !== null;
}

/**
 * Returns tasks eligible to be worked on `todayDate`:
 * - Belong to a non-deleted, active Project
 * - Not soft-deleted (`deletedAt === null`)
 * - All prerequisite tasks exist (non-deleted) and have `done === true`
 * - For `project` projects: `task.done === false`
 * - For `recurring` projects: `!task.done`, not already completed (`status === 'done'`) on `todayDate`,
 *   and due based on `recurrenceCadence` ('daily' | 'weekly' | 'custom') and `blocksHistory`.
 */
export function getEligibleTasks(
  projects: readonly Project[],
  tasks: readonly Task[],
  blocksHistory: readonly TimeBlock[],
  todayDate: string,
): Task[] {
  const activeProjects = new Map<string, Project>();
  for (const project of projects) {
    if (project.deletedAt === null && project.status === 'active') {
      activeProjects.set(project.id, project);
    }
  }

  const activeTasksById = new Map<string, Task>();
  for (const task of tasks) {
    if (task.deletedAt === null) {
      activeTasksById.set(task.id, task);
    }
  }

  // Track most recent completion date (<= todayDate) per taskId for recurring cadence checks.
  const lastDoneDateByTaskId = new Map<string, string>();
  for (const block of blocksHistory) {
    if (
      block.deletedAt !== null ||
      block.status !== 'done' ||
      block.taskId === null ||
      block.date > todayDate
    ) {
      continue;
    }
    const existing = lastDoneDateByTaskId.get(block.taskId);
    if (!existing || block.date > existing) {
      lastDoneDateByTaskId.set(block.taskId, block.date);
    }
  }

  const eligible: Task[] = [];

  for (const task of tasks) {
    if (task.deletedAt !== null || task.done) {
      continue;
    }
    const project = activeProjects.get(task.projectId);
    if (!project) {
      continue;
    }

    // All direct prerequisites must exist and be complete.
    // (Since prerequisites themselves can't be skipped until done, incomplete upstream tasks
    // naturally keep multi-level downstream tasks blocked until every ancestor is done.)
    const allPrereqsDone = task.prerequisites.every((prereqId) => {
      const prereq = activeTasksById.get(prereqId);
      return prereq !== undefined && prereq.done === true;
    });
    if (!allPrereqsDone) {
      continue;
    }

    if (project.kind === 'project') {
      eligible.push(task);
      continue;
    }

    // Recurring project eligibility via per-occurrence TimeBlock completion history
    const lastDoneDate = lastDoneDateByTaskId.get(task.id);
    if (lastDoneDate === undefined) {
      eligible.push(task);
      continue;
    }
    if (lastDoneDate === todayDate) {
      continue;
    }

    const daysSinceLastDone = diffCalendarDays(lastDoneDate, todayDate);
    let requiredIntervalDays = 1;
    if (task.recurrenceCadence === 'weekly') {
      requiredIntervalDays = 7;
    } else if (task.recurrenceCadence === 'custom') {
      requiredIntervalDays = Math.max(1, task.customCadenceDays ?? 1);
    }

    if (daysSinceLastDone >= requiredIntervalDays) {
      eligible.push(task);
    }
  }

  return eligible;
}

export interface TaskBlockingStatus {
  isBlocked: boolean;
  unmetPrereqIds: string[];
  dependentsCount: number;
}

export function getTaskBlockingStatus(tasks: readonly Task[], taskId: string): TaskBlockingStatus {
  const liveTasksById = new Map<string, Task>();
  for (const task of tasks) {
    if (task.deletedAt === null) {
      liveTasksById.set(task.id, task);
    }
  }

  const target = liveTasksById.get(taskId);
  if (!target) {
    return {
      isBlocked: false,
      unmetPrereqIds: [],
      dependentsCount: 0,
    };
  }

  const unmetPrereqIds: string[] = [];
  for (const prereqId of target.prerequisites) {
    const prereq = liveTasksById.get(prereqId);
    if (prereq !== undefined && !prereq.done) {
      unmetPrereqIds.push(prereqId);
    }
  }

  let dependentsCount = 0;
  for (const other of liveTasksById.values()) {
    if (other.id !== taskId && other.prerequisites.includes(taskId)) {
      dependentsCount++;
    }
  }

  return {
    isBlocked: unmetPrereqIds.length > 0,
    unmetPrereqIds,
    dependentsCount,
  };
}

export function getProjectLastTouchedAt(
  project: Project,
  blocksHistory: readonly TimeBlock[],
): string | null {
  let latestDate: string | null = null;

  for (const block of blocksHistory) {
    if (block.deletedAt !== null || block.status !== 'done' || block.projectId !== project.id) {
      continue;
    }
    if (latestDate === null || block.date > latestDate) {
      latestDate = block.date;
    }
  }

  return latestDate;
}
