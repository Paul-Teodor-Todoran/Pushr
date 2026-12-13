-- An optional stable reference for a user-labelled exercise. No external media or instructions.
ALTER TABLE exercises
  ADD COLUMN exercise_db_id varchar(48) CHECK (exercise_db_id ~ '^[A-Za-z0-9_-]+$'),
  ADD COLUMN association_id uuid,
  ADD FOREIGN KEY (association_id,user_id) REFERENCES trainer_clients(id,client_id),
  ADD CHECK (association_id IS NULL OR (user_id IS NOT NULL AND exercise_db_id IS NOT NULL)),
  DROP CONSTRAINT exercises_type_check,
  ADD CHECK (type IN ('barbell','dumbbell','machine','cable','bodyweight','other'));
CREATE UNIQUE INDEX personal_guide ON exercises(user_id,exercise_db_id) WHERE association_id IS NULL AND exercise_db_id IS NOT NULL;
CREATE UNIQUE INDEX assigned_guide ON exercises(association_id,exercise_db_id) WHERE association_id IS NOT NULL;
