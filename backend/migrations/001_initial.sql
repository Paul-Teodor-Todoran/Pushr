CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email varchar(254) NOT NULL UNIQUE CHECK (email = lower(email)),
  password_hash text NOT NULL,
  display_name varchar(80) NOT NULL CHECK (length(trim(display_name)) > 0),
  timezone varchar(80) NOT NULL DEFAULT 'UTC',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE auth_sessions (
  id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL, revoked_at timestamptz,
  csrf_token_hash text NOT NULL
);
CREATE INDEX auth_sessions_user_idx ON auth_sessions(user_id);
CREATE TABLE muscle_groups (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name varchar(80) NOT NULL UNIQUE);
CREATE TABLE exercises (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  muscle_group_id uuid NOT NULL REFERENCES muscle_groups(id),
  name varchar(120) NOT NULL UNIQUE,
  type varchar(30) NOT NULL CHECK (type IN ('barbell', 'dumbbell', 'machine', 'cable', 'bodyweight'))
);
CREATE INDEX exercises_group_idx ON exercises(muscle_group_id);
CREATE TABLE workout_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name_snapshot varchar(120) NOT NULL,
  status varchar(20) NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress','completed')),
  started_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz,
  CHECK ((status = 'completed') = (completed_at IS NOT NULL))
);
CREATE INDEX workout_sessions_user_idx ON workout_sessions(user_id, completed_at DESC);
CREATE TABLE session_exercises (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL REFERENCES workout_sessions(id) ON DELETE CASCADE,
  exercise_id uuid NOT NULL REFERENCES exercises(id), exercise_name_snapshot varchar(120) NOT NULL,
  position integer NOT NULL CHECK (position > 0), UNIQUE(session_id, position)
);
CREATE INDEX session_exercises_exercise_idx ON session_exercises(exercise_id,session_id);
CREATE TABLE performed_sets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_exercise_id uuid NOT NULL REFERENCES session_exercises(id) ON DELETE CASCADE,
  set_number integer NOT NULL CHECK (set_number BETWEEN 1 AND 100),
  weight_kg numeric(8,2) NOT NULL CHECK (weight_kg BETWEEN 0 AND 9999.99),
  reps integer NOT NULL CHECK (reps BETWEEN 1 AND 1000), UNIQUE(session_exercise_id,set_number)
);
CREATE TABLE personal_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  exercise_id uuid NOT NULL REFERENCES exercises(id), best_weight_kg numeric(8,2) NOT NULL CHECK (best_weight_kg >= 0),
  performed_set_id uuid NOT NULL UNIQUE REFERENCES performed_sets(id), achieved_at timestamptz NOT NULL,
  UNIQUE(user_id,exercise_id)
);
CREATE TABLE pr_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL REFERENCES workout_sessions(id) ON DELETE CASCADE,
  exercise_id uuid NOT NULL REFERENCES exercises(id), performed_set_id uuid NOT NULL UNIQUE REFERENCES performed_sets(id),
  previous_weight_kg numeric(8,2), new_weight_kg numeric(8,2) NOT NULL CHECK (new_weight_kg >= 0), achieved_at timestamptz NOT NULL,
  UNIQUE(session_id,exercise_id)
);
