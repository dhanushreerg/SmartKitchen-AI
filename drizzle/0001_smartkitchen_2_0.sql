-- SmartKitchen AI 2.0 — Safe Additive Migration
-- Preserves all existing tables, constraints, and records.

ALTER TABLE pantry_items
  ADD COLUMN IF NOT EXISTS purchase_date date,
  ADD COLUMN IF NOT EXISTS storage_type varchar(40) NOT NULL DEFAULT 'refrigerated',
  ADD COLUMN IF NOT EXISTS purchase_price double precision,
  ADD COLUMN IF NOT EXISTS supplier varchar(120),
  ADD COLUMN IF NOT EXISTS daily_consumption_rate double precision;

ALTER TABLE recipes
  ADD COLUMN IF NOT EXISTS region varchar(80),
  ADD COLUMN IF NOT EXISTS estimated_cost_inr double precision;

ALTER TABLE user_preferences
  ADD COLUMN IF NOT EXISTS health_conditions jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS intolerances jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS health_notes text,
  ADD COLUMN IF NOT EXISTS clinician_restrictions text,
  ADD COLUMN IF NOT EXISTS household_size integer NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS preferred_spice_level integer NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS daily_budget_inr double precision,
  ADD COLUMN IF NOT EXISTS meals_per_day integer NOT NULL DEFAULT 4,
  ADD COLUMN IF NOT EXISTS weekly_plan_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS onboarding_completed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS onboarding_completed_at timestamp;

CREATE TABLE IF NOT EXISTS user_nutrition_profiles (
  id serial PRIMARY KEY,
  user_id integer NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  age integer NOT NULL DEFAULT 28,
  sex varchar(20) NOT NULL DEFAULT 'other',
  height_cm double precision NOT NULL DEFAULT 170,
  weight_kg double precision NOT NULL DEFAULT 68,
  target_weight_kg double precision,
  activity_level varchar(30) NOT NULL DEFAULT 'moderately_active',
  weekly_activity_days integer DEFAULT 3,
  fitness_goal varchar(40) NOT NULL DEFAULT 'maintain_weight',
  bmr integer NOT NULL DEFAULT 1600,
  tdee integer NOT NULL DEFAULT 2100,
  daily_calories integer NOT NULL DEFAULT 2100,
  protein_g integer NOT NULL DEFAULT 110,
  carbs_g integer NOT NULL DEFAULT 230,
  fat_g integer NOT NULL DEFAULT 65,
  fiber_g integer NOT NULL DEFAULT 28,
  water_liters double precision NOT NULL DEFAULT 2.3,
  rationale text,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS meal_plans (
  id serial PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title varchar(160) NOT NULL DEFAULT 'My Weekly Menu',
  start_date date NOT NULL,
  end_date date NOT NULL,
  household_size integer NOT NULL DEFAULT 2,
  daily_calorie_target integer NOT NULL DEFAULT 2000,
  status varchar(30) NOT NULL DEFAULT 'active',
  summary jsonb,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS meal_plans_user_idx ON meal_plans(user_id, created_at);

CREATE TABLE IF NOT EXISTS meal_plan_items (
  id serial PRIMARY KEY,
  meal_plan_id integer NOT NULL REFERENCES meal_plans(id) ON DELETE CASCADE,
  day_of_week varchar(20) NOT NULL,
  day_index integer NOT NULL,
  meal_slot varchar(20) NOT NULL,
  recipe_id integer REFERENCES recipes(id) ON DELETE SET NULL,
  recipe_snapshot jsonb NOT NULL,
  servings integer NOT NULL DEFAULT 2,
  completed boolean NOT NULL DEFAULT false,
  completed_at timestamp
);
CREATE INDEX IF NOT EXISTS meal_plan_items_plan_idx ON meal_plan_items(meal_plan_id, day_index);

CREATE TABLE IF NOT EXISTS inventory_transactions (
  id serial PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pantry_item_id integer REFERENCES pantry_items(id) ON DELETE SET NULL,
  canonical_name varchar(120) NOT NULL,
  item_name varchar(120) NOT NULL,
  transaction_type varchar(24) NOT NULL,
  quantity double precision NOT NULL,
  unit varchar(40) NOT NULL DEFAULT 'count',
  unit_price double precision,
  total_cost double precision,
  notes text,
  occurred_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS inventory_tx_user_idx ON inventory_transactions(user_id, canonical_name, occurred_at);

CREATE TABLE IF NOT EXISTS kitchen_intelligence_feedback (
  id serial PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action_id varchar(120) NOT NULL,
  action_type varchar(40) NOT NULL,
  recommendation_title varchar(200) NOT NULL,
  feedback varchar(40) NOT NULL,
  affected_ingredients jsonb NOT NULL DEFAULT '[]'::jsonb,
  metadata jsonb,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ki_feedback_user_idx ON kitchen_intelligence_feedback(user_id, created_at);

CREATE TABLE IF NOT EXISTS kitchen_intelligence_reports (
  id serial PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  window_days integer NOT NULL DEFAULT 7,
  report_data jsonb NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ki_reports_user_idx ON kitchen_intelligence_reports(user_id, created_at);
