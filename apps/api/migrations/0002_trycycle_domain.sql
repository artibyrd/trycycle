-- Trycycle v2 multi-tenant domain schema
-- Composite PRIMARY KEY (user_id, id) prevents cross-tenant UUID collisions or hijacking.
-- synced_at is server-assigned on POST /api/sync for clock-skew-safe delta pulls.

CREATE TABLE IF NOT EXISTS "projects" (
  "user_id" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "created_at" TEXT NOT NULL,
  "updated_at" TEXT NOT NULL,
  "deleted_at" TEXT,
  "synced_at" TEXT NOT NULL,
  PRIMARY KEY ("user_id", "id")
);

CREATE INDEX IF NOT EXISTS "idx_projects_user_updated"
  ON "projects" ("user_id", "updated_at");

CREATE INDEX IF NOT EXISTS "idx_projects_user_synced"
  ON "projects" ("user_id", "synced_at");

CREATE TABLE IF NOT EXISTS "tasks" (
  "user_id" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "notes" TEXT NOT NULL,
  "left_off_note" TEXT NOT NULL,
  "size" TEXT NOT NULL,
  "stat_profile_json" TEXT NOT NULL,
  "prerequisites_json" TEXT NOT NULL,
  "done" INTEGER NOT NULL DEFAULT 0,
  "recurrence_cadence" TEXT,
  "custom_cadence_days" INTEGER,
  "created_at" TEXT NOT NULL,
  "updated_at" TEXT NOT NULL,
  "deleted_at" TEXT,
  "synced_at" TEXT NOT NULL,
  PRIMARY KEY ("user_id", "id")
);

CREATE INDEX IF NOT EXISTS "idx_tasks_user_updated"
  ON "tasks" ("user_id", "updated_at");

CREATE INDEX IF NOT EXISTS "idx_tasks_user_synced"
  ON "tasks" ("user_id", "synced_at");

CREATE INDEX IF NOT EXISTS "idx_tasks_user_project"
  ON "tasks" ("user_id", "project_id");

CREATE TABLE IF NOT EXISTS "day_templates" (
  "user_id" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "weekdays_json" TEXT NOT NULL,
  "slots_json" TEXT NOT NULL,
  "updated_at" TEXT NOT NULL,
  "deleted_at" TEXT,
  "synced_at" TEXT NOT NULL,
  PRIMARY KEY ("user_id", "id")
);

CREATE INDEX IF NOT EXISTS "idx_day_templates_user_updated"
  ON "day_templates" ("user_id", "updated_at");

CREATE INDEX IF NOT EXISTS "idx_day_templates_user_synced"
  ON "day_templates" ("user_id", "synced_at");

CREATE TABLE IF NOT EXISTS "daily_logs" (
  "user_id" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "date" TEXT NOT NULL,
  "template_id" TEXT,
  "is_template_override" INTEGER NOT NULL DEFAULT 0,
  "morning_stats_json" TEXT NOT NULL,
  "morning_checked_in" INTEGER NOT NULL DEFAULT 0,
  "evening_reconciled" INTEGER NOT NULL DEFAULT 0,
  "ending_stats_json" TEXT,
  "morning_plan_snapshot_json" TEXT,
  "updated_at" TEXT NOT NULL,
  "deleted_at" TEXT,
  "synced_at" TEXT NOT NULL,
  PRIMARY KEY ("user_id", "id")
);

CREATE INDEX IF NOT EXISTS "idx_daily_logs_user_updated"
  ON "daily_logs" ("user_id", "updated_at");

CREATE INDEX IF NOT EXISTS "idx_daily_logs_user_synced"
  ON "daily_logs" ("user_id", "synced_at");

CREATE INDEX IF NOT EXISTS "idx_daily_logs_user_date"
  ON "daily_logs" ("user_id", "date");

CREATE TABLE IF NOT EXISTS "time_blocks" (
  "user_id" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "date" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "role" TEXT NOT NULL,
  "strictness" TEXT NOT NULL,
  "start_minute" INTEGER NOT NULL,
  "end_minute" INTEGER NOT NULL,
  "status" TEXT NOT NULL,
  "task_id" TEXT,
  "project_id" TEXT,
  "stat_profile_json" TEXT NOT NULL,
  "updated_at" TEXT NOT NULL,
  "deleted_at" TEXT,
  "synced_at" TEXT NOT NULL,
  PRIMARY KEY ("user_id", "id")
);

CREATE INDEX IF NOT EXISTS "idx_time_blocks_user_updated"
  ON "time_blocks" ("user_id", "updated_at");

CREATE INDEX IF NOT EXISTS "idx_time_blocks_user_synced"
  ON "time_blocks" ("user_id", "synced_at");

CREATE INDEX IF NOT EXISTS "idx_time_blocks_user_date"
  ON "time_blocks" ("user_id", "date");
