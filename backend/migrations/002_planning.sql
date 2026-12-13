CREATE TABLE trainers (user_id uuid PRIMARY KEY REFERENCES users(id));
CREATE TABLE trainer_clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trainer_id uuid NOT NULL REFERENCES trainers(user_id),
  client_id uuid NOT NULL REFERENCES users(id),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','declined','ended')),
  invited_at timestamptz NOT NULL DEFAULT now(), responded_at timestamptz, ended_at timestamptz,
  CHECK (trainer_id <> client_id), UNIQUE(id,client_id),
  CHECK ((status = 'pending') = (responded_at IS NULL)),
  CHECK ((status = 'ended') = (ended_at IS NOT NULL))
);
CREATE UNIQUE INDEX current_association ON trainer_clients(trainer_id,client_id) WHERE status IN ('pending','active');
CREATE INDEX client_links ON trainer_clients(client_id);

CREATE TABLE programs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  association_id uuid, FOREIGN KEY (association_id,user_id) REFERENCES trainer_clients(id,client_id),
  name varchar(120) NOT NULL CHECK (trim(name) <> ''), description varchar(1000),
  is_template boolean NOT NULL DEFAULT false, UNIQUE(id,user_id),
  CHECK (NOT is_template OR association_id IS NULL)
);
CREATE INDEX programs_owner ON programs(user_id);
CREATE TABLE program_days (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id uuid NOT NULL, user_id uuid NOT NULL,
  FOREIGN KEY (program_id,user_id) REFERENCES programs(id,user_id),
  name varchar(120) NOT NULL CHECK (trim(name) <> ''),
  weekday integer CHECK (weekday BETWEEN 1 AND 7),
  position integer NOT NULL CHECK (position > 0),
  archived_at timestamptz, UNIQUE(id,user_id)
);
CREATE UNIQUE INDEX active_day_position ON program_days(program_id,position) WHERE archived_at IS NULL;
CREATE TABLE planned_exercises (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  program_day_id uuid NOT NULL REFERENCES program_days(id) ON DELETE CASCADE,
  exercise_id uuid NOT NULL REFERENCES exercises(id),
  position integer NOT NULL CHECK (position > 0), UNIQUE(program_day_id,position),
  target_sets integer NOT NULL CHECK (target_sets BETWEEN 1 AND 100),
  target_reps integer NOT NULL CHECK (target_reps BETWEEN 1 AND 1000)
);
CREATE TABLE calendar_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  program_day_id uuid NOT NULL, scheduled_date date NOT NULL, association_id uuid,
  FOREIGN KEY (association_id,user_id) REFERENCES trainer_clients(id,client_id),
  FOREIGN KEY (program_day_id,user_id) REFERENCES program_days(id,user_id),
  UNIQUE(id,user_id,program_day_id)
);
CREATE INDEX calendar_owner_date ON calendar_entries(user_id,scheduled_date);
CREATE INDEX calendar_day ON calendar_entries(program_day_id);

ALTER TABLE workout_sessions
  ADD COLUMN program_day_id uuid,
  ADD COLUMN calendar_entry_id uuid UNIQUE,
  ADD FOREIGN KEY (program_day_id,user_id) REFERENCES program_days(id,user_id),
  ADD FOREIGN KEY (calendar_entry_id,user_id,program_day_id) REFERENCES calendar_entries(id,user_id,program_day_id),
  ADD CHECK (calendar_entry_id IS NULL OR program_day_id IS NOT NULL);
CREATE INDEX session_start ON workout_sessions(user_id,started_at);
CREATE UNIQUE INDEX active_direct_session ON workout_sessions(program_day_id)
  WHERE calendar_entry_id IS NULL AND status='in_progress';
ALTER TABLE session_exercises
  ADD COLUMN target_sets integer CHECK (target_sets BETWEEN 1 AND 100),
  ADD COLUMN target_reps integer CHECK (target_reps BETWEEN 1 AND 1000),
  ADD CHECK ((target_sets IS NULL) = (target_reps IS NULL));
