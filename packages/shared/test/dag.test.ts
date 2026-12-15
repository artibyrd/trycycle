import { describe, expect, it } from 'vitest';
import {
  type Project,
  type Task,
  type TimeBlock,
  createStatVector,
  detectCycle,
  getEligibleTasks,
  getProjectLastTouchedAt,
  getTaskBlockingStatus,
  hasCycle,
} from '../src/index';

const NOW = '2026-12-06T09:00:00.000Z';

function makeProject(overrides: Partial<Project> & { id: string }): Project {
  return {
    kind: 'project',
    status: 'active',
    title: overrides.id,
    description: '',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: NOW,
    deletedAt: null,
    ...overrides,
  };
}

function makeTask(overrides: Partial<Task> & { id: string; projectId: string }): Task {
  return {
    title: overrides.id,
    notes: '',
    leftOffNote: '',
    size: 'M',
    statProfile: createStatVector({ analytical: -2 }),
    prerequisites: [],
    done: false,
    recurrenceCadence: null,
    customCadenceDays: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: NOW,
    deletedAt: null,
    ...overrides,
  };
}

function makeBlock(overrides: Partial<TimeBlock> & { id: string; date: string }): TimeBlock {
  return {
    label: overrides.id,
    role: 'routine',
    strictness: 'flexible',
    startMinute: 480,
    endMinute: 540,
    status: 'done',
    taskId: null,
    projectId: null,
    statProfile: createStatVector({ physical: -2 }),
    updatedAt: NOW,
    deletedAt: null,
    ...overrides,
  };
}

describe('tasks/dag', () => {
  describe('hasCycle / detectCycle', () => {
    it('accepts valid acyclic multi-level DAGs', () => {
      const tasks = [
        makeTask({ id: 't1', projectId: 'p1', prerequisites: [] }),
        makeTask({ id: 't2', projectId: 'p1', prerequisites: ['t1'] }),
        makeTask({ id: 't3', projectId: 'p1', prerequisites: ['t2'] }),
      ];

      expect(hasCycle(tasks)).toBe(false);
      expect(detectCycle(tasks)).toBeNull();
      expect(hasCycle(tasks, 't4', ['t1', 't3'])).toBe(false);
    });

    it('rejects self-dependencies and multi-hop cycles', () => {
      const tasks = [
        makeTask({ id: 't1', projectId: 'p1', prerequisites: [] }),
        makeTask({ id: 't2', projectId: 'p1', prerequisites: ['t1'] }),
        makeTask({ id: 't3', projectId: 'p1', prerequisites: ['t2'] }),
      ];

      expect(hasCycle(tasks, 't1', ['t1'])).toBe(true);
      expect(hasCycle(tasks, 't1', ['t3'])).toBe(true);

      const cycle = detectCycle(tasks, 't1', ['t3']);
      expect(cycle).not.toBeNull();
      expect(cycle).toContain('t1');
      expect(cycle).toContain('t3');
    });

    it('ignores soft-deleted tasks during cycle checks', () => {
      const tasks = [
        makeTask({ id: 't1', projectId: 'p1', prerequisites: ['t2'] }),
        makeTask({
          id: 't2',
          projectId: 'p1',
          prerequisites: ['t1'],
          deletedAt: NOW,
        }),
      ];

      expect(hasCycle(tasks)).toBe(false);
    });
  });

  describe('getEligibleTasks', () => {
    it('unlocks multi-level DAG stepping stones strictly as prerequisites complete', () => {
      const projects = [makeProject({ id: 'p1', kind: 'project', status: 'active' })];
      const t1 = makeTask({ id: 't1', projectId: 'p1', done: false });
      const t2 = makeTask({ id: 't2', projectId: 'p1', prerequisites: ['t1'], done: false });
      const t3 = makeTask({ id: 't3', projectId: 'p1', prerequisites: ['t2'], done: false });

      expect(getEligibleTasks(projects, [t1, t2, t3], [], '2026-12-06').map((t) => t.id)).toEqual([
        't1',
      ]);

      t1.done = true;
      expect(getEligibleTasks(projects, [t1, t2, t3], [], '2026-12-06').map((t) => t.id)).toEqual([
        't2',
      ]);

      t2.done = true;
      expect(getEligibleTasks(projects, [t1, t2, t3], [], '2026-12-06').map((t) => t.id)).toEqual([
        't3',
      ]);
    });

    it('excludes tasks in paused, backlog, done, or deleted projects', () => {
      const projects = [
        makeProject({ id: 'active', status: 'active' }),
        makeProject({ id: 'paused', status: 'paused' }),
        makeProject({ id: 'backlog', status: 'backlog' }),
        makeProject({ id: 'done', status: 'done' }),
        makeProject({ id: 'deleted', status: 'active', deletedAt: NOW }),
      ];
      const tasks = [
        makeTask({ id: 't-active', projectId: 'active' }),
        makeTask({ id: 't-paused', projectId: 'paused' }),
        makeTask({ id: 't-backlog', projectId: 'backlog' }),
        makeTask({ id: 't-done', projectId: 'done' }),
        makeTask({ id: 't-deleted-proj', projectId: 'deleted' }),
        makeTask({ id: 't-deleted-task', projectId: 'active', deletedAt: NOW }),
      ];

      expect(getEligibleTasks(projects, tasks, [], '2026-12-06').map((t) => t.id)).toEqual([
        't-active',
      ]);
    });

    it('handles per-occurrence recurring tasks across daily, weekly, and custom cadences', () => {
      const projects = [makeProject({ id: 'rec', kind: 'recurring', status: 'active' })];
      const dailyTask = makeTask({
        id: 'daily-walk',
        projectId: 'rec',
        recurrenceCadence: 'daily',
      });
      const weeklyTask = makeTask({
        id: 'weekly-clean',
        projectId: 'rec',
        recurrenceCadence: 'weekly',
      });
      const customTask = makeTask({
        id: 'water-plants',
        projectId: 'rec',
        recurrenceCadence: 'custom',
        customCadenceDays: 3,
      });

      const tasks = [dailyTask, weeklyTask, customTask];

      // Never done yet -> all 3 eligible
      expect(getEligibleTasks(projects, tasks, [], '2026-12-06').map((t) => t.id)).toEqual([
        'daily-walk',
        'weekly-clean',
        'water-plants',
      ]);

      // All completed on 2026-12-06 (plus a skipped block shouldn't count as done)
      const history: TimeBlock[] = [
        makeBlock({ id: 'b1', date: '2026-12-06', taskId: 'daily-walk', status: 'done' }),
        makeBlock({ id: 'b2', date: '2026-12-06', taskId: 'weekly-clean', status: 'done' }),
        makeBlock({ id: 'b3', date: '2026-12-06', taskId: 'water-plants', status: 'done' }),
      ];

      expect(getEligibleTasks(projects, tasks, history, '2026-12-06')).toEqual([]);

      // Next day (2026-12-07): only daily is due
      expect(getEligibleTasks(projects, tasks, history, '2026-12-07').map((t) => t.id)).toEqual([
        'daily-walk',
      ]);

      // +3 days (2026-12-09): daily and 3-day custom are due; weekly still waiting
      expect(getEligibleTasks(projects, tasks, history, '2026-12-09').map((t) => t.id)).toEqual([
        'daily-walk',
        'water-plants',
      ]);

      // +7 days (2026-12-13): all 3 due again
      expect(getEligibleTasks(projects, tasks, history, '2026-12-13').map((t) => t.id)).toEqual([
        'daily-walk',
        'weekly-clean',
        'water-plants',
      ]);
    });

    it('does not treat a skipped block today as completing a recurring task', () => {
      const projects = [makeProject({ id: 'rec', kind: 'recurring', status: 'active' })];
      const task = makeTask({ id: 'stretch', projectId: 'rec', recurrenceCadence: 'daily' });
      const history = [
        makeBlock({ id: 'b1', date: '2026-12-06', taskId: 'stretch', status: 'skipped' }),
      ];

      expect(getEligibleTasks(projects, [task], history, '2026-12-06').map((t) => t.id)).toEqual([
        'stretch',
      ]);
    });
  });

  describe('getTaskBlockingStatus', () => {
    it('returns unmet prerequisites in order, ignores deleted/missing prereqs, and counts live dependents', () => {
      const tasks = [
        makeTask({ id: 't1', projectId: 'p1', done: false }),
        makeTask({ id: 't2', projectId: 'p1', done: true }),
        makeTask({ id: 't3', projectId: 'p1', done: false }),
        makeTask({ id: 't-del', projectId: 'p1', done: false, deletedAt: NOW }),
        makeTask({
          id: 'target',
          projectId: 'p1',
          prerequisites: ['t3', 't2', 't1', 't-del', 'missing'],
        }),
        makeTask({ id: 'dep-1', projectId: 'p1', prerequisites: ['target'] }),
        makeTask({ id: 'dep-2', projectId: 'p1', prerequisites: ['t1', 'target'] }),
        makeTask({ id: 'dep-del', projectId: 'p1', prerequisites: ['target'], deletedAt: NOW }),
      ];

      expect(getTaskBlockingStatus(tasks, 'target')).toEqual({
        isBlocked: true,
        unmetPrereqIds: ['t3', 't1'],
        dependentsCount: 2,
      });

      expect(getTaskBlockingStatus(tasks, 't1')).toEqual({
        isBlocked: false,
        unmetPrereqIds: [],
        dependentsCount: 2,
      });

      expect(getTaskBlockingStatus(tasks, 't-del')).toEqual({
        isBlocked: false,
        unmetPrereqIds: [],
        dependentsCount: 0,
      });

      expect(getTaskBlockingStatus(tasks, 'unknown')).toEqual({
        isBlocked: false,
        unmetPrereqIds: [],
        dependentsCount: 0,
      });
    });

    it('reports unblocked once all live prerequisites are done', () => {
      const tasks = [
        makeTask({ id: 't1', projectId: 'p1', done: true }),
        makeTask({ id: 't2', projectId: 'p1', prerequisites: ['t1'], done: false }),
      ];

      expect(getTaskBlockingStatus(tasks, 't2')).toEqual({
        isBlocked: false,
        unmetPrereqIds: [],
        dependentsCount: 0,
      });
    });
  });

  describe('getProjectLastTouchedAt', () => {
    it('returns the latest date among non-deleted done TimeBlocks for the project, or null', () => {
      const p1 = makeProject({ id: 'p1' });
      const p2 = makeProject({ id: 'p2' });
      const history: TimeBlock[] = [
        makeBlock({ id: 'b1', date: '2026-12-02', projectId: 'p1', status: 'done' }),
        makeBlock({ id: 'b2', date: '2026-12-05', projectId: 'p1', status: 'done' }),
        makeBlock({ id: 'b3', date: '2026-12-08', projectId: 'p1', status: 'planned' }),
        makeBlock({ id: 'b4', date: '2026-12-09', projectId: 'p1', status: 'skipped' }),
        makeBlock({
          id: 'b5',
          date: '2026-12-10',
          projectId: 'p1',
          status: 'done',
          deletedAt: NOW,
        }),
        makeBlock({ id: 'b6', date: '2026-12-11', projectId: 'p2', status: 'done' }),
      ];

      expect(getProjectLastTouchedAt(p1, history)).toBe('2026-12-05');
      expect(getProjectLastTouchedAt(p2, history)).toBe('2026-12-11');
      expect(getProjectLastTouchedAt(makeProject({ id: 'p3' }), history)).toBeNull();
    });
  });
});
