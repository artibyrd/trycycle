import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import { Hono } from 'hono';
import type {
  BlockRole,
  BlockStatus,
  DailyLog,
  DayTemplate,
  Project,
  ProjectKind,
  ProjectStatus,
  RecurrenceCadence,
  StatLevels,
  StatVector,
  Strictness,
  Task,
  TaskSize,
  TemplateSlot,
  TimeBlock,
} from '@trycycle/shared';
import type { AppVariables, Env } from '../types';
import { normalizeIsoTimestamp, validateSyncPayload, ValidationError } from './validation';

interface ProjectRow {
  id: string;
  kind: ProjectKind;
  status: ProjectStatus;
  title: string;
  description: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

interface TaskRow {
  id: string;
  project_id: string;
  title: string;
  notes: string;
  left_off_note: string;
  size: TaskSize;
  stat_profile_json: string;
  prerequisites_json: string;
  done: number;
  recurrence_cadence: RecurrenceCadence | null;
  custom_cadence_days: number | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

interface DayTemplateRow {
  id: string;
  name: string;
  weekdays_json: string;
  slots_json: string;
  updated_at: string;
  deleted_at: string | null;
}

interface DailyLogRow {
  id: string;
  date: string;
  template_id: string | null;
  is_template_override: number;
  morning_stats_json: string;
  morning_checked_in: number;
  evening_reconciled: number;
  ending_stats_json: string | null;
  morning_plan_snapshot_json: string | null;
  updated_at: string;
  deleted_at: string | null;
}

interface TimeBlockRow {
  id: string;
  date: string;
  label: string;
  role: BlockRole;
  strictness: Strictness;
  start_minute: number;
  end_minute: number;
  status: BlockStatus;
  task_id: string | null;
  project_id: string | null;
  stat_profile_json: string;
  updated_at: string;
  deleted_at: string | null;
}

const BATCH_CHUNK_SIZE = 50;

function mapProjectRow(row: ProjectRow): Project {
  return {
    id: row.id,
    kind: row.kind,
    status: row.status,
    title: row.title,
    description: row.description,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

function mapTaskRow(row: TaskRow): Task {
  return {
    id: row.id,
    projectId: row.project_id,
    title: row.title,
    notes: row.notes,
    leftOffNote: row.left_off_note,
    size: row.size,
    statProfile: JSON.parse(row.stat_profile_json) as StatVector,
    prerequisites: JSON.parse(row.prerequisites_json) as string[],
    done: Boolean(row.done),
    recurrenceCadence: row.recurrence_cadence,
    customCadenceDays: row.custom_cadence_days,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

function mapDayTemplateRow(row: DayTemplateRow): DayTemplate {
  return {
    id: row.id,
    name: row.name,
    weekdays: JSON.parse(row.weekdays_json) as number[],
    slots: JSON.parse(row.slots_json) as TemplateSlot[],
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

function mapDailyLogRow(row: DailyLogRow): DailyLog {
  return {
    id: row.id,
    date: row.date,
    templateId: row.template_id,
    isTemplateOverride: Boolean(row.is_template_override),
    morningStats: JSON.parse(row.morning_stats_json) as StatLevels,
    morningCheckedIn: Boolean(row.morning_checked_in),
    eveningReconciled: Boolean(row.evening_reconciled),
    endingStats: row.ending_stats_json ? (JSON.parse(row.ending_stats_json) as StatLevels) : null,
    morningPlanSnapshot: row.morning_plan_snapshot_json
      ? (JSON.parse(row.morning_plan_snapshot_json) as TimeBlock[])
      : null,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

function mapTimeBlockRow(row: TimeBlockRow): TimeBlock {
  return {
    id: row.id,
    date: row.date,
    label: row.label,
    role: row.role,
    strictness: row.strictness,
    startMinute: row.start_minute,
    endMinute: row.end_minute,
    status: row.status,
    taskId: row.task_id,
    projectId: row.project_id,
    statProfile: JSON.parse(row.stat_profile_json) as StatVector,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

async function queryUserTable<TRow>(
  db: D1Database,
  sqlAll: string,
  sqlSince: string,
  userId: string,
  since: string | null,
): Promise<TRow[]> {
  const stmt = since ? db.prepare(sqlSince).bind(userId, since) : db.prepare(sqlAll).bind(userId);
  const result = await stmt.all<TRow>();
  return result.results ?? [];
}

export function createSyncRoutes(now: () => Date = () => new Date()) {
  const router = new Hono<{ Bindings: Env; Variables: AppVariables }>();

  router.get('/', async (c) => {
    const rawSince = c.req.query('since');
    let since: string | null = null;
    if (rawSince !== undefined && rawSince.trim() !== '') {
      try {
        since = normalizeIsoTimestamp(rawSince, 'since');
      } catch (err) {
        if (err instanceof ValidationError) {
          return c.json({ error: err.message }, 400);
        }
        throw err;
      }
    }

    const userId = c.get('sessionUser').id;
    const db = c.env.DB;
    const serverTime = now().toISOString();

    const [projectRows, taskRows, templateRows, dailyLogRows, timeBlockRows] = await Promise.all([
      queryUserTable<ProjectRow>(
        db,
        `SELECT "id", "kind", "status", "title", "description", "created_at", "updated_at", "deleted_at"
         FROM "projects" WHERE "user_id" = ?1 ORDER BY "synced_at" ASC, "id" ASC`,
        `SELECT "id", "kind", "status", "title", "description", "created_at", "updated_at", "deleted_at"
         FROM "projects" WHERE "user_id" = ?1 AND "synced_at" >= ?2 ORDER BY "synced_at" ASC, "id" ASC`,
        userId,
        since,
      ),
      queryUserTable<TaskRow>(
        db,
        `SELECT "id", "project_id", "title", "notes", "left_off_note", "size", "stat_profile_json",
                "prerequisites_json", "done", "recurrence_cadence", "custom_cadence_days",
                "created_at", "updated_at", "deleted_at"
         FROM "tasks" WHERE "user_id" = ?1 ORDER BY "synced_at" ASC, "id" ASC`,
        `SELECT "id", "project_id", "title", "notes", "left_off_note", "size", "stat_profile_json",
                "prerequisites_json", "done", "recurrence_cadence", "custom_cadence_days",
                "created_at", "updated_at", "deleted_at"
         FROM "tasks" WHERE "user_id" = ?1 AND "synced_at" >= ?2 ORDER BY "synced_at" ASC, "id" ASC`,
        userId,
        since,
      ),
      queryUserTable<DayTemplateRow>(
        db,
        `SELECT "id", "name", "weekdays_json", "slots_json", "updated_at", "deleted_at"
         FROM "day_templates" WHERE "user_id" = ?1 ORDER BY "synced_at" ASC, "id" ASC`,
        `SELECT "id", "name", "weekdays_json", "slots_json", "updated_at", "deleted_at"
         FROM "day_templates" WHERE "user_id" = ?1 AND "synced_at" >= ?2 ORDER BY "synced_at" ASC, "id" ASC`,
        userId,
        since,
      ),
      queryUserTable<DailyLogRow>(
        db,
        `SELECT "id", "date", "template_id", "is_template_override", "morning_stats_json",
                "morning_checked_in", "evening_reconciled", "ending_stats_json",
                "morning_plan_snapshot_json", "updated_at", "deleted_at"
         FROM "daily_logs" WHERE "user_id" = ?1 ORDER BY "synced_at" ASC, "id" ASC`,
        `SELECT "id", "date", "template_id", "is_template_override", "morning_stats_json",
                "morning_checked_in", "evening_reconciled", "ending_stats_json",
                "morning_plan_snapshot_json", "updated_at", "deleted_at"
         FROM "daily_logs" WHERE "user_id" = ?1 AND "synced_at" >= ?2 ORDER BY "synced_at" ASC, "id" ASC`,
        userId,
        since,
      ),
      queryUserTable<TimeBlockRow>(
        db,
        `SELECT "id", "date", "label", "role", "strictness", "start_minute", "end_minute",
                "status", "task_id", "project_id", "stat_profile_json", "updated_at", "deleted_at"
         FROM "time_blocks" WHERE "user_id" = ?1 ORDER BY "synced_at" ASC, "id" ASC`,
        `SELECT "id", "date", "label", "role", "strictness", "start_minute", "end_minute",
                "status", "task_id", "project_id", "stat_profile_json", "updated_at", "deleted_at"
         FROM "time_blocks" WHERE "user_id" = ?1 AND "synced_at" >= ?2 ORDER BY "synced_at" ASC, "id" ASC`,
        userId,
        since,
      ),
    ]);

    return c.json({
      projects: projectRows.map(mapProjectRow),
      tasks: taskRows.map(mapTaskRow),
      dayTemplates: templateRows.map(mapDayTemplateRow),
      dailyLogs: dailyLogRows.map(mapDailyLogRow),
      timeBlocks: timeBlockRows.map(mapTimeBlockRow),
      serverTime,
    });
  });

  router.post('/', async (c) => {
    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON request body' }, 400);
    }

    let payload;
    try {
      payload = validateSyncPayload(rawBody);
    } catch (err) {
      if (err instanceof ValidationError) {
        return c.json({ error: err.message }, 400);
      }
      throw err;
    }

    const userId = c.get('sessionUser').id;
    const db = c.env.DB;
    const serverTime = now().toISOString();
    const statements: D1PreparedStatement[] = [];

    for (const project of payload.projects) {
      statements.push(
        db
          .prepare(
            `INSERT INTO "projects" (
               "user_id", "id", "kind", "status", "title", "description",
               "created_at", "updated_at", "deleted_at", "synced_at"
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
             ON CONFLICT("user_id", "id") DO UPDATE SET
               "kind" = excluded."kind",
               "status" = excluded."status",
               "title" = excluded."title",
               "description" = excluded."description",
               "created_at" = excluded."created_at",
               "updated_at" = excluded."updated_at",
               "deleted_at" = excluded."deleted_at",
               "synced_at" = excluded."synced_at"
             WHERE excluded."updated_at" >= "projects"."updated_at"`,
          )
          .bind(
            userId,
            project.id,
            project.kind,
            project.status,
            project.title,
            project.description,
            project.createdAt,
            project.updatedAt,
            project.deletedAt,
            serverTime,
          ),
      );
    }

    for (const task of payload.tasks) {
      statements.push(
        db
          .prepare(
            `INSERT INTO "tasks" (
               "user_id", "id", "project_id", "title", "notes", "left_off_note",
               "size", "stat_profile_json", "prerequisites_json", "done",
               "recurrence_cadence", "custom_cadence_days", "created_at",
               "updated_at", "deleted_at", "synced_at"
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)
             ON CONFLICT("user_id", "id") DO UPDATE SET
               "project_id" = excluded."project_id",
               "title" = excluded."title",
               "notes" = excluded."notes",
               "left_off_note" = excluded."left_off_note",
               "size" = excluded."size",
               "stat_profile_json" = excluded."stat_profile_json",
               "prerequisites_json" = excluded."prerequisites_json",
               "done" = excluded."done",
               "recurrence_cadence" = excluded."recurrence_cadence",
               "custom_cadence_days" = excluded."custom_cadence_days",
               "created_at" = excluded."created_at",
               "updated_at" = excluded."updated_at",
               "deleted_at" = excluded."deleted_at",
               "synced_at" = excluded."synced_at"
             WHERE excluded."updated_at" >= "tasks"."updated_at"`,
          )
          .bind(
            userId,
            task.id,
            task.projectId,
            task.title,
            task.notes,
            task.leftOffNote,
            task.size,
            JSON.stringify(task.statProfile),
            JSON.stringify(task.prerequisites),
            task.done ? 1 : 0,
            task.recurrenceCadence,
            task.customCadenceDays,
            task.createdAt,
            task.updatedAt,
            task.deletedAt,
            serverTime,
          ),
      );
    }

    for (const template of payload.dayTemplates) {
      statements.push(
        db
          .prepare(
            `INSERT INTO "day_templates" (
               "user_id", "id", "name", "weekdays_json", "slots_json",
               "updated_at", "deleted_at", "synced_at"
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
             ON CONFLICT("user_id", "id") DO UPDATE SET
               "name" = excluded."name",
               "weekdays_json" = excluded."weekdays_json",
               "slots_json" = excluded."slots_json",
               "updated_at" = excluded."updated_at",
               "deleted_at" = excluded."deleted_at",
               "synced_at" = excluded."synced_at"
             WHERE excluded."updated_at" >= "day_templates"."updated_at"`,
          )
          .bind(
            userId,
            template.id,
            template.name,
            JSON.stringify(template.weekdays),
            JSON.stringify(template.slots),
            template.updatedAt,
            template.deletedAt,
            serverTime,
          ),
      );
    }

    for (const log of payload.dailyLogs) {
      statements.push(
        db
          .prepare(
            `INSERT INTO "daily_logs" (
               "user_id", "id", "date", "template_id", "is_template_override",
               "morning_stats_json", "morning_checked_in", "evening_reconciled",
               "ending_stats_json", "morning_plan_snapshot_json",
               "updated_at", "deleted_at", "synced_at"
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
             ON CONFLICT("user_id", "id") DO UPDATE SET
               "date" = excluded."date",
               "template_id" = excluded."template_id",
               "is_template_override" = excluded."is_template_override",
               "morning_stats_json" = excluded."morning_stats_json",
               "morning_checked_in" = excluded."morning_checked_in",
               "evening_reconciled" = excluded."evening_reconciled",
               "ending_stats_json" = excluded."ending_stats_json",
               "morning_plan_snapshot_json" = excluded."morning_plan_snapshot_json",
               "updated_at" = excluded."updated_at",
               "deleted_at" = excluded."deleted_at",
               "synced_at" = excluded."synced_at"
             WHERE excluded."updated_at" >= "daily_logs"."updated_at"`,
          )
          .bind(
            userId,
            log.id,
            log.date,
            log.templateId,
            log.isTemplateOverride ? 1 : 0,
            JSON.stringify(log.morningStats),
            log.morningCheckedIn ? 1 : 0,
            log.eveningReconciled ? 1 : 0,
            log.endingStats ? JSON.stringify(log.endingStats) : null,
            log.morningPlanSnapshot ? JSON.stringify(log.morningPlanSnapshot) : null,
            log.updatedAt,
            log.deletedAt,
            serverTime,
          ),
      );
    }

    for (const block of payload.timeBlocks) {
      statements.push(
        db
          .prepare(
            `INSERT INTO "time_blocks" (
               "user_id", "id", "date", "label", "role", "strictness",
               "start_minute", "end_minute", "status", "task_id", "project_id",
               "stat_profile_json", "updated_at", "deleted_at", "synced_at"
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)
             ON CONFLICT("user_id", "id") DO UPDATE SET
               "date" = excluded."date",
               "label" = excluded."label",
               "role" = excluded."role",
               "strictness" = excluded."strictness",
               "start_minute" = excluded."start_minute",
               "end_minute" = excluded."end_minute",
               "status" = excluded."status",
               "task_id" = excluded."task_id",
               "project_id" = excluded."project_id",
               "stat_profile_json" = excluded."stat_profile_json",
               "updated_at" = excluded."updated_at",
               "deleted_at" = excluded."deleted_at",
               "synced_at" = excluded."synced_at"
             WHERE excluded."updated_at" >= "time_blocks"."updated_at"`,
          )
          .bind(
            userId,
            block.id,
            block.date,
            block.label,
            block.role,
            block.strictness,
            block.startMinute,
            block.endMinute,
            block.status,
            block.taskId,
            block.projectId,
            JSON.stringify(block.statProfile),
            block.updatedAt,
            block.deletedAt,
            serverTime,
          ),
      );
    }

    let applied = 0;
    for (let i = 0; i < statements.length; i += BATCH_CHUNK_SIZE) {
      const chunk = statements.slice(i, i + BATCH_CHUNK_SIZE);
      const results = await db.batch(chunk);
      for (const result of results) {
        applied += result.meta?.changes ?? 0;
      }
    }

    return c.json({ applied, serverTime });
  });

  return router;
}
