import type pg from 'pg';
import { transaction } from './db.js';
const catalog: Record<string, [string, string][]> = {
  'Piept': [['Bench Press','barbell'],['Incline Dumbbell Press','dumbbell'],['Dumbbell Fly','dumbbell'],['Cable Fly','cable'],['Push-up','bodyweight'],['Chest Press','machine']],
  'Spate': [['Deadlift','barbell'],['Barbell Row','barbell'],['Dumbbell Row','dumbbell'],['Lat Pulldown','machine'],['Seated Cable Row','cable'],['Pull-up','bodyweight']],
  'Picioare': [['Squat','barbell'],['Romanian Deadlift','barbell'],['Leg Press','machine'],['Leg Extension','machine'],['Leg Curl','machine'],['Goblet Squat','dumbbell'],['Bodyweight Lunge','bodyweight']],
  'Umeri': [['Overhead Press','barbell'],['Shoulder Press','dumbbell'],['Lateral Raise','dumbbell'],['Face Pull','cable']],
  'Biceps': [['Barbell Curl','barbell'],['Bicep Curl','dumbbell'],['Hammer Curl','dumbbell'],['Cable Curl','cable']],
  'Triceps': [['Triceps Pushdown','cable'],['Skull Crusher','barbell'],['Overhead Triceps Extension','dumbbell'],['Dip','bodyweight']],
  'Abdomen': [['Crunch','bodyweight'],['Cable Crunch','cable'],['Hanging Leg Raise','bodyweight']],
};
export async function seed(pool: pg.Pool) {
  await transaction(pool, async client => {
    for (const [group, exercises] of Object.entries(catalog)) {
      const { rows } = await client.query('INSERT INTO muscle_groups(name) VALUES($1) ON CONFLICT(name) DO UPDATE SET name=EXCLUDED.name RETURNING id', [group]);
      for (const [name, type] of exercises) await client.query('INSERT INTO exercises(muscle_group_id,name,type) VALUES($1,$2,$3) ON CONFLICT(name) WHERE user_id IS NULL DO UPDATE SET muscle_group_id=EXCLUDED.muscle_group_id,type=EXCLUDED.type', [rows[0].id,name,type]);
    }
  });
}
