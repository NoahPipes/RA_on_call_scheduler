-- AI comment scoring: for each stored schedule, what the model made of every RA's comment
-- (satisfaction, importance, points, a one-line reason), or why it could not score them.
alter table public.schedules add column comment_analysis jsonb;
