import { afterEach, describe, expect, it } from 'vitest';
import {
  createStatLevels,
  createStatVector,
  type DailyLog,
  type DayTemplate,
  type Project,
  type Task,
  type TimeBlock,
} from '@trycycle/shared';
import { createApp } from '../src/app';
import type { Env, SessionUser } from '../src/types';
import { createMigratedTestDb, type SqliteD1Database } from './d1Adapter';

const USERS: Record<string, SessionUser> = {
  'user-a': { id: 'user-a', email: 'a@example.com', name: 'User A' },
  'user-b': { id: 'user-b', email: 'b@example.com', name: 'User B' },
};

describe('apps/api multi-tenant delta sync', () => {
  const openDbs: SqliteD1Database[] = [];

  function setup(initialNow = '2026-12-06T12:00:00.000Z') {
    const db = createMigratedTestDb();
    openDbs.push(db);
    let currentNow = initialNow;
    const env: Env = {
      DB: db,
      ENVIRONMENT: 'production',
      DEV_AUTH_BYPASS: 'false',
      BETTER_AUTH_SECRET: 'test-secret-at-least-32-characters-long',
    };
    const app = createApp({
      now: () => new Date(currentNow),
      sessionResolver: async (request) => {
        const userId = request.headers.get('x-test-user');
        return userId ? (USERS[userId] ?? null) : null;
      },
    });
    return {
      app,
      env,
      db,
      setNow: (iso: string) => {
        currentNow = iso;
      },
    };
  }

  afterEach(() => {
    while (openDbs.length > 0) {
      openDbs.pop()?.sqlite.close();
    }
  });

  function pushAs(
    app: ReturnType<typeof createApp>,
    env: Env,
    userKey: string,
    payload: Record<string, unknown>,
  ) {
    return app.fetch(
      new Request('http://localhost/api/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-test-user': userKey,
        },
        body: JSON.stringify(payload),
      }),
      env,
    );
  }

  function pullAs(app: ReturnType<typeof createApp>, env: Env, userKey: string, since?: string) {
    const url = since
      ? `http://localhost/api/sync?since=${encodeURIComponent(since)}`
      : 'http://localhost/api/sync';
    return app.fetch(
      new Request(url, {
        headers: { 'x-test-user': userKey },
      }),
      env,
    );
  }

  it('round-trips all 5 domain tables and isolates tenants sharing the same UUID X', async () => {
    const { app, env } = setup();
    const sharedUuid = '00000000-0000-4000-8000-000000000001';
    const t1 = '2026-12-06T08:00:00.000Z';
    const t2 = '2026-12-06T09:00:00.000Z';

    const projectA: Project = {
      id: sharedUuid,
      kind: 'project',
      status: 'active',
      title: 'Alice Private Project',
      description: 'Secret roadmap',
      createdAt: t1,
      updatedAt: t1,
      deletedAt: null,
    };

    const taskA: Task = {
      id: sharedUuid,
      projectId: sharedUuid,
      title: 'Alice Task',
      notes: 'Details',
      leftOffNote: 'At line 42',
      size: 'M',
      statProfile: createStatVector({ analytical: -2, executive: -1 }),
      prerequisites: [],
      done: false,
      recurrenceCadence: null,
      customCadenceDays: null,
      createdAt: t1,
      updatedAt: t1,
      deletedAt: null,
    };

    const templateA: DayTemplate = {
      id: sharedUuid,
      name: 'Alice Workday',
      weekdays: [1, 2, 3, 4, 5],
      slots: [
        {
          id: 'slot-sleep',
          label: 'Sleep',
          role: 'rest',
          strictness: 'fixed',
          startMinute: 1380,
          endMinute: 420,
          taskId: null,
          projectId: null,
          statProfile: createStatVector({
            analytical: 2,
            creative: 2,
            executive: 2,
            physical: 2,
            social: 2,
          }),
        },
      ],
      updatedAt: t1,
      deletedAt: null,
    };

    const dailyLogA: DailyLog = {
      id: sharedUuid,
      date: '2026-12-06',
      templateId: sharedUuid,
      isTemplateOverride: false,
      morningStats: createStatLevels(90),
      morningCheckedIn: true,
      eveningReconciled: false,
      endingStats: null,
      morningPlanSnapshot: null,
      updatedAt: t1,
      deletedAt: null,
    };

    const timeBlockA: TimeBlock = {
      id: sharedUuid,
      date: '2026-12-06',
      label: 'Deep Work',
      role: 'project',
      strictness: 'flexible',
      startMinute: 540,
      endMinute: 660,
      status: 'planned',
      taskId: sharedUuid,
      projectId: sharedUuid,
      statProfile: createStatVector({ analytical: -3 }),
      updatedAt: t1,
      deletedAt: null,
    };

    const pushARes = await pushAs(app, env, 'user-a', {
      projects: [projectA],
      tasks: [taskA],
      dayTemplates: [templateA],
      dailyLogs: [dailyLogA],
      timeBlocks: [timeBlockA],
    });
    expect(pushARes.status).toBe(200);
    await expect(pushARes.json()).resolves.toEqual({
      applied: 5,
      serverTime: '2026-12-06T12:00:00.000Z',
    });

    // User B pulling must see 0 records across all tables
    const pullBEmpty = await pullAs(app, env, 'user-b');
    expect(pullBEmpty.status).toBe(200);
    await expect(pullBEmpty.json()).resolves.toEqual({
      projects: [],
      tasks: [],
      dayTemplates: [],
      dailyLogs: [],
      timeBlocks: [],
      serverTime: '2026-12-06T12:00:00.000Z',
    });

    // User B pushes with the exact same UUID X AND attempts a spoofed userId field
    const pushBRes = await pushAs(app, env, 'user-b', {
      projects: [
        {
          ...projectA,
          userId: 'user-a',
          user_id: 'user-a',
          title: 'Bob Collision Attempt',
          updatedAt: t2,
        },
      ],
      tasks: [{ ...taskA, title: 'Bob Task', updatedAt: t2 }],
      dayTemplates: [{ ...templateA, name: 'Bob Weekend', weekdays: [0, 6], updatedAt: t2 }],
      dailyLogs: [{ ...dailyLogA, morningCheckedIn: false, updatedAt: t2 }],
      timeBlocks: [{ ...timeBlockA, label: 'Bob Block', status: 'done', updatedAt: t2 }],
    });
    expect(pushBRes.status).toBe(200);
    await expect(pushBRes.json()).resolves.toEqual({
      applied: 5,
      serverTime: '2026-12-06T12:00:00.000Z',
    });

    // Verify User A's records are completely intact and internal synced_at is not leaked
    const pullARes = await pullAs(app, env, 'user-a');
    expect(pullARes.status).toBe(200);
    await expect(pullARes.json()).resolves.toEqual({
      projects: [projectA],
      tasks: [taskA],
      dayTemplates: [templateA],
      dailyLogs: [dailyLogA],
      timeBlocks: [timeBlockA],
      serverTime: '2026-12-06T12:00:00.000Z',
    });

    // Verify User B sees only User B's records
    const pullBRes = await pullAs(app, env, 'user-b');
    expect(pullBRes.status).toBe(200);
    const bodyB = (await pullBRes.json()) as {
      projects: Project[];
      tasks: Task[];
      dayTemplates: DayTemplate[];
      dailyLogs: DailyLog[];
      timeBlocks: TimeBlock[];
    };
    expect(bodyB.projects).toHaveLength(1);
    expect(bodyB.projects[0]?.title).toBe('Bob Collision Attempt');
    expect(bodyB.tasks[0]?.title).toBe('Bob Task');
    expect(bodyB.dayTemplates[0]?.name).toBe('Bob Weekend');
    expect(bodyB.dailyLogs[0]?.morningCheckedIn).toBe(false);
    expect(bodyB.timeBlocks[0]?.label).toBe('Bob Block');
  });

  it('propagates tombstones via ?since and prevents older writes from clobbering newer records (LWW)', async () => {
    const { app, env, setNow } = setup('2026-12-06T09:00:00.000Z');
    const t1 = '2026-12-06T08:00:00.000Z';
    const t2 = '2026-12-06T09:00:00.000Z';
    const t3 = '2026-12-06T10:00:00.000Z';
    const t4 = '2026-12-06T10:00:01.000Z';

    const projectV2: Project = {
      id: 'proj-lww',
      kind: 'project',
      status: 'active',
      title: 'Current Title',
      description: 'Newer state',
      createdAt: t1,
      updatedAt: t2,
      deletedAt: null,
    };

    const res1 = await pushAs(app, env, 'user-a', { projects: [projectV2] });
    expect(res1.status).toBe(200);
    await expect(res1.json()).resolves.toMatchObject({ applied: 1 });

    // Stale offline device pushes an older update (t1 < t2)
    setNow('2026-12-06T09:30:00.000Z');
    const staleRes = await pushAs(app, env, 'user-a', {
      projects: [
        {
          ...projectV2,
          title: 'Stale Clobber Attempt',
          updatedAt: t1,
        },
      ],
    });
    expect(staleRes.status).toBe(200);
    await expect(staleRes.json()).resolves.toMatchObject({ applied: 0 });

    // Confirm newer version survived
    const pullBeforeDelete = await pullAs(app, env, 'user-a');
    const bodyBeforeDelete = (await pullBeforeDelete.json()) as { projects: Project[] };
    expect(bodyBeforeDelete.projects[0]?.title).toBe('Current Title');
    expect(bodyBeforeDelete.projects[0]?.deletedAt).toBeNull();

    // Tombstone deletion at t3
    setNow(t3);
    const tombstoneRes = await pushAs(app, env, 'user-a', {
      projects: [
        {
          ...projectV2,
          updatedAt: t3,
          deletedAt: t3,
        },
      ],
    });
    expect(tombstoneRes.status).toBe(200);
    await expect(tombstoneRes.json()).resolves.toMatchObject({ applied: 1 });

    // Delta pull since t2 returns the tombstone
    const deltaSinceT2 = await pullAs(app, env, 'user-a', t2);
    const deltaBody = (await deltaSinceT2.json()) as { projects: Project[] };
    expect(deltaBody.projects).toHaveLength(1);
    expect(deltaBody.projects[0]?.deletedAt).toBe(t3);

    // Delta pull after t3 (t4) returns empty
    const deltaAfterT3 = await pullAs(app, env, 'user-a', t4);
    const emptyBody = (await deltaAfterT3.json()) as { projects: Project[] };
    expect(emptyBody.projects).toHaveLength(0);
  });

  it('uses server-assigned synced_at cursor so clock-skewed offline edits pushed after lastSyncedAt are still pulled', async () => {
    const deviceACursor = '2026-12-06T12:00:00.000Z';
    const { app, env, setNow } = setup(deviceACursor);

    // Device A pulls at T = 12:00:00.000Z and records lastSyncedAt = 12:00:00.000Z
    const initialPull = await pullAs(app, env, 'user-a');
    expect(initialPull.status).toBe(200);
    const initialBody = (await initialPull.json()) as { serverTime: string };
    expect(initialBody.serverTime).toBe(deviceACursor);

    // Device B made an offline edit with a skewed clock (10s behind: 11:59:50.000Z),
    // then pushes at server time 12:00:05.000Z
    setNow('2026-12-06T12:00:05.000Z');
    const skewedProject: Project = {
      id: 'proj-skewed',
      kind: 'project',
      status: 'active',
      title: 'Clock Skewed Offline Edit',
      description: 'Client updatedAt is older than Device A lastSyncedAt',
      createdAt: '2026-12-06T11:59:50.000Z',
      updatedAt: '2026-12-06T11:59:50.000Z',
      deletedAt: null,
    };
    const pushRes = await pushAs(app, env, 'user-a', { projects: [skewedProject] });
    expect(pushRes.status).toBe(200);
    await expect(pushRes.json()).resolves.toEqual({
      applied: 1,
      serverTime: '2026-12-06T12:00:05.000Z',
    });

    // Device A's next delta pull with ?since=12:00:00.000Z MUST return Device B's record
    const deltaPull = await pullAs(app, env, 'user-a', deviceACursor);
    expect(deltaPull.status).toBe(200);
    const deltaBody = (await deltaPull.json()) as { projects: Project[]; serverTime: string };
    expect(deltaBody.projects).toEqual([skewedProject]);

    // Same-millisecond boundary (?since=12:00:05.000Z) also includes records at synced_at === since
    const sameMsPull = await pullAs(app, env, 'user-a', '2026-12-06T12:00:05.000Z');
    const sameMsBody = (await sameMsPull.json()) as { projects: Project[] };
    expect(sameMsBody.projects).toEqual([skewedProject]);

    // Subsequent pull strictly after serverTime returns empty
    const nextPull = await pullAs(app, env, 'user-a', '2026-12-06T12:00:05.001Z');
    const nextBody = (await nextPull.json()) as { projects: Project[] };
    expect(nextBody.projects).toEqual([]);
  });

  it('rejects malformed sync payloads, out-of-bounds stats, invalid calendar dates, non-ISO timestamps, and empty nullable IDs with 400', async () => {
    const { app, env } = setup();
    const validTs = '2026-12-06T12:00:00.000Z';

    for (const badSince of ['not-a-timestamp', '+010000-01-01T00:00:00.000Z', 'May 5, 2026', '0']) {
      const badSinceRes = await pullAs(app, env, 'user-a', badSince);
      expect(badSinceRes.status).toBe(400);
    }

    const badJson = await app.fetch(
      new Request('http://localhost/api/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-test-user': 'user-a',
        },
        body: '{invalid-json',
      }),
      env,
    );
    expect(badJson.status).toBe(400);

    const badPayloads: Array<Record<string, unknown>> = [
      { projects: [{ id: 'p1', kind: 'invalid-kind' }] },
      // Extended >4-digit year or non-ISO timestamp
      {
        projects: [
          {
            id: 'p1',
            kind: 'project',
            status: 'active',
            title: 'T',
            description: 'D',
            createdAt: validTs,
            updatedAt: '+010000-01-01T00:00:00.000Z',
            deletedAt: null,
          },
        ],
      },
      // Out-of-bounds StatVector (outside [-3, 3])
      {
        tasks: [
          {
            id: 't1',
            projectId: 'p1',
            title: 'Task',
            notes: '',
            leftOffNote: '',
            size: 'S',
            statProfile: createStatVector({ analytical: -4 }),
            prerequisites: [],
            done: false,
            recurrenceCadence: null,
            customCadenceDays: null,
            createdAt: validTs,
            updatedAt: validTs,
            deletedAt: null,
          },
        ],
      },
      // Out-of-bounds StatLevels (outside [0, 100]) & invalid calendar date & empty templateId
      {
        dailyLogs: [
          {
            id: 'dl1',
            date: '2026-02-30',
            templateId: '',
            isTemplateOverride: false,
            morningStats: createStatLevels(100),
            morningCheckedIn: true,
            eveningReconciled: false,
            endingStats: null,
            morningPlanSnapshot: null,
            updatedAt: validTs,
            deletedAt: null,
          },
        ],
      },
      {
        dailyLogs: [
          {
            id: 'dl2',
            date: '2026-12-06',
            templateId: null,
            isTemplateOverride: false,
            morningStats: { ...createStatLevels(100), analytical: 101 },
            morningCheckedIn: true,
            eveningReconciled: false,
            endingStats: null,
            morningPlanSnapshot: null,
            updatedAt: validTs,
            deletedAt: null,
          },
        ],
      },
      // Empty string nullable taskId on TimeBlock
      {
        timeBlocks: [
          {
            id: 'tb1',
            date: '2026-12-06',
            label: 'Block',
            role: 'project',
            strictness: 'flexible',
            startMinute: 540,
            endMinute: 600,
            status: 'planned',
            taskId: '',
            projectId: null,
            statProfile: createStatVector({ analytical: -1 }),
            updatedAt: validTs,
            deletedAt: null,
          },
        ],
      },
    ];

    for (const payload of badPayloads) {
      const res = await pushAs(app, env, 'user-a', payload);
      expect(res.status).toBe(400);
    }
  });
});
