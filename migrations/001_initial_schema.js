exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.sql(`
    CREATE EXTENSION IF NOT EXISTS "pgcrypto";

    CREATE TABLE IF NOT EXISTS projects (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name TEXT NOT NULL,
      client TEXT NOT NULL,
      description TEXT,
      critical_gap_threshold NUMERIC(4,1) NOT NULL DEFAULT 2,
      monitor_gap_threshold  NUMERIC(4,1) NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS users (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'analyst',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS teams (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      leader_name TEXT,
      hours_per_fte INTEGER NOT NULL DEFAULT 1760,
      current_ftes NUMERIC(5,1) NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS subteams (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS activities (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      subteam_id UUID NOT NULL REFERENCES subteams(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      frequency_label TEXT,
      actual_monthly_hours NUMERIC(8,2) NOT NULL,
      benchmark_monthly_hours NUMERIC(8,2) NOT NULL,
      outsourcing_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
      volume_multiplier NUMERIC(5,3) NOT NULL DEFAULT 1.000,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS seasonality_profiles (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      is_default BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS seasonality_months (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      profile_id UUID NOT NULL REFERENCES seasonality_profiles(id) ON DELETE CASCADE,
      month_index INTEGER NOT NULL CHECK (month_index BETWEEN 1 AND 12),
      month_label TEXT NOT NULL,
      factor NUMERIC(5,3) NOT NULL CHECK (factor > 0),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(profile_id, month_index)
    );

    CREATE TABLE IF NOT EXISTS scenarios (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      created_by UUID REFERENCES users(id),
      name TEXT NOT NULL,
      description TEXT,
      volume_multiplier NUMERIC(5,3) NOT NULL DEFAULT 1.000,
      outsourcing_pct_global NUMERIC(5,2) NOT NULL DEFAULT 0,
      cost_per_hour NUMERIC(8,2) NOT NULL DEFAULT 35.00,
      seasonality_profile_id UUID REFERENCES seasonality_profiles(id),
      is_base BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS scenario_team_params (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      scenario_id UUID NOT NULL REFERENCES scenarios(id) ON DELETE CASCADE,
      team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      current_ftes_override NUMERIC(5,1),
      hours_per_fte_override INTEGER,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(scenario_id, team_id)
    );

    CREATE TABLE IF NOT EXISTS scenario_activity_params (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      scenario_id UUID NOT NULL REFERENCES scenarios(id) ON DELETE CASCADE,
      activity_id UUID NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
      actual_monthly_hours_override NUMERIC(8,2),
      benchmark_monthly_hours_override NUMERIC(8,2),
      outsourcing_pct_override NUMERIC(5,2),
      volume_multiplier_override NUMERIC(5,3),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(scenario_id, activity_id)
    );

    CREATE OR REPLACE FUNCTION update_updated_at()
    RETURNS TRIGGER AS \$\$
    BEGIN
      NEW.updated_at = NOW();
      RETURN NEW;
    END;
    \$\$ LANGUAGE plpgsql;

    DO \$trg\$
    DECLARE t TEXT;
    BEGIN
      FOREACH t IN ARRAY ARRAY[
        'projects','users','teams','subteams','activities',
        'seasonality_profiles','seasonality_months','scenarios',
        'scenario_team_params','scenario_activity_params'
      ] LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS trg_updated_at ON %I', t);
        EXECUTE format(
          'CREATE TRIGGER trg_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION update_updated_at()', t
        );
      END LOOP;
    END;
    \$trg\$;
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    DROP TABLE IF EXISTS scenario_activity_params CASCADE;
    DROP TABLE IF EXISTS scenario_team_params CASCADE;
    DROP TABLE IF EXISTS scenarios CASCADE;
    DROP TABLE IF EXISTS seasonality_months CASCADE;
    DROP TABLE IF EXISTS seasonality_profiles CASCADE;
    DROP TABLE IF EXISTS activities CASCADE;
    DROP TABLE IF EXISTS subteams CASCADE;
    DROP TABLE IF EXISTS teams CASCADE;
    DROP TABLE IF EXISTS users CASCADE;
    DROP TABLE IF EXISTS projects CASCADE;
    DROP FUNCTION IF EXISTS update_updated_at CASCADE;
  `);
};
