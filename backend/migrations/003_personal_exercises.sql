ALTER TABLE exercises DROP CONSTRAINT exercises_name_key,
  ADD COLUMN user_id uuid REFERENCES users(id),
  ADD CHECK (trim(name) <> '');
CREATE UNIQUE INDEX catalog_name ON exercises(name) WHERE user_id IS NULL;
CREATE UNIQUE INDEX private_name ON exercises(user_id,lower(name)) WHERE user_id IS NOT NULL;

CREATE TABLE achievements (
  user_id uuid NOT NULL REFERENCES users(id),
  code text NOT NULL,
  earned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id,code)
);
-- Include workouts completed before this migration.
INSERT INTO achievements(user_id,code)
SELECT w.user_id,'three_days' FROM workout_sessions w JOIN users u ON u.id=w.user_id
WHERE w.status='completed' GROUP BY w.user_id
HAVING count(DISTINCT (w.completed_at AT TIME ZONE u.timezone)::date)>=3;
