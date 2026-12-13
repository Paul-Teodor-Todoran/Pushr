export interface User { isTrainer: boolean; id: string; email: string; displayName: string; timezone: string }
export interface Exercise { exerciseDbId?: string | null; personal: boolean; id: string; name: string; type: string; muscleGroup: string; muscleGroupId: string }
export type ExerciseOption = Pick<Exercise,'id'|'name'|'type'|'exerciseDbId'>;
export interface Page<T> { items: T[]; total: number; page: number; pageSize: number }
export interface SetEntry { id: string; setNumber: number; weightKg: string; reps: number }
export interface SessionSummary { exerciseCount: number; volume: string; id: string; name: string; status: 'in_progress' | 'completed'; startedAt: string; completedAt: string | null }
export interface Session extends Omit<SessionSummary,'exerciseCount'> { exercises: { exerciseDbId?: string | null; targetSets: number | null; targetReps: number | null; id: string; exerciseId: string; name: string; sets: SetEntry[] }[]; newRecords: { id: string; name: string; previousWeightKg: string | null; newWeightKg: string }[]; volume: string }
export interface PersonalRecord { exerciseDbId?: string | null; id: string; exerciseId: string; name: string; bestWeightKg: string; achievedAt: string; reps: number }
export interface ProgressDay { day: string; maxWeightKg: string; volume: string; sessions: number }
export const equipment: Record<string,string> = { barbell: 'Bară', dumbbell: 'Gantere', machine: 'Aparat', cable: 'Cablu', bodyweight: 'Greutatea corpului', other: 'Alt echipament' };
export const number = (value: string | number) => Number(value).toLocaleString('ro-RO', { maximumFractionDigits: 2 });
export const date = (value: string, timezone = 'UTC') => new Intl.DateTimeFormat('ro-RO', { dateStyle: 'medium', timeZone: timezone }).format(new Date(value));
export interface Target { exerciseDbId?: string | null; exerciseId: string; name: string; targetSets: number; targetReps: number }
export interface Day { id: string; name: string; weekday: number | null; exercises: Target[]; sessionId: string | null }
export interface Program { id: string; name: string; description: string | null; days: Day[]; isTemplate: boolean }
export interface Summary { sessions: number; volume: string; maxWeightKg: string | null }
export const today = (timeZone: string) => new Date().toLocaleDateString('sv-SE',{timeZone});
export function shiftDay(day: string, delta: number) {
  const d = new Date(day+'T00:00:00Z');
  d.setUTCDate(d.getUTCDate()+delta);
  return d.toISOString().slice(0,10);
}
