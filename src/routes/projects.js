const express = require('express');
const { pool } = require('../db');

const router = express.Router();

// GET /api/projects — lista todos os projetos
router.get('/', async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, name, client, description, critical_gap_threshold, monitor_gap_threshold FROM projects ORDER BY created_at'
    );
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// GET /api/projects/:id/data — dados completos (equipas + sub-equipas + atividades + sazonalidade)
router.get('/:id/data', async (req, res) => {
  const { id } = req.params;
  try {
    const { rows: [project] } = await pool.query(
      'SELECT id, name, client, critical_gap_threshold, monitor_gap_threshold FROM projects WHERE id = $1',
      [id]
    );
    if (!project) return res.status(404).json({ error: 'Projeto não encontrado' });

    // Equipas com sub-equipas e atividades (uma única query com JSON aggregation)
    const { rows: teams } = await pool.query(`
      SELECT
        t.id, t.name, t.leader_name, t.hours_per_fte, t.current_ftes, t.sort_order,
        COALESCE(json_agg(
          json_build_object(
            'id', st.id,
            'name', st.name,
            'sort_order', st.sort_order,
            'activities', (
              SELECT COALESCE(json_agg(
                json_build_object(
                  'id', a.id,
                  'name', a.name,
                  'frequency_label', a.frequency_label,
                  'actual_monthly_hours', a.actual_monthly_hours,
                  'benchmark_monthly_hours', a.benchmark_monthly_hours,
                  'outsourcing_pct', a.outsourcing_pct,
                  'volume_multiplier', a.volume_multiplier,
                  'sort_order', a.sort_order
                ) ORDER BY a.sort_order
              ), '[]')
              FROM activities a WHERE a.subteam_id = st.id
            )
          ) ORDER BY st.sort_order
        ) FILTER (WHERE st.id IS NOT NULL), '[]') AS subteams
      FROM teams t
      LEFT JOIN subteams st ON st.team_id = t.id
      WHERE t.project_id = $1
      GROUP BY t.id
      ORDER BY t.sort_order
    `, [id]);

    // Perfil de sazonalidade padrão
    const { rows: seasonality } = await pool.query(`
      SELECT sm.month_index, sm.month_label, sm.factor
      FROM seasonality_months sm
      JOIN seasonality_profiles sp ON sp.id = sm.profile_id
      WHERE sp.project_id = $1 AND sp.is_default = true
      ORDER BY sm.month_index
    `, [id]);

    res.json({ project, teams, seasonality });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// GET /api/projects/:id/scenarios — lista cenários do projeto
router.get('/:id/scenarios', async (req, res) => {
  const { id } = req.params;
  try {
    const { rows } = await pool.query(`
      SELECT id, name, description, volume_multiplier, outsourcing_pct_global,
             cost_per_hour, seasonality_profile_id, is_base, created_at
      FROM scenarios WHERE project_id = $1
      ORDER BY is_base DESC, created_at ASC
    `, [id]);
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// POST /api/projects/:id/scenarios — criar novo cenário
router.post('/:id/scenarios', async (req, res) => {
  const { id } = req.params;
  const { name, description, volume_multiplier = 1, outsourcing_pct_global = 0,
          cost_per_hour = 35, seasonality, team_overrides = [], activity_overrides = [] } = req.body;

  if (!name) return res.status(400).json({ error: 'O campo name é obrigatório' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    let profileId = null;
    if (seasonality && seasonality.length === 12) {
      const { rows: [prof] } = await client.query(`
        INSERT INTO seasonality_profiles (project_id, name, is_default)
        VALUES ($1, $2, false) RETURNING id
      `, [id, name]);
      profileId = prof.id;
      for (const m of seasonality) {
        await client.query(`
          INSERT INTO seasonality_months (profile_id, month_index, month_label, factor)
          VALUES ($1, $2, $3, $4)
        `, [profileId, m.month_index, m.month_label, m.factor]);
      }
    }

    const { rows: [scenario] } = await client.query(`
      INSERT INTO scenarios (project_id, name, description, volume_multiplier, outsourcing_pct_global, cost_per_hour, seasonality_profile_id, is_base)
      VALUES ($1, $2, $3, $4, $5, $6, $7, false) RETURNING *
    `, [id, name, description, volume_multiplier, outsourcing_pct_global, cost_per_hour, profileId]);

    await insertOverrides(client, scenario.id, team_overrides, activity_overrides);

    await client.query('COMMIT');
    res.status(201).json(scenario);
  } catch (e) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: e.message });
  } finally {
    client.release();
  }
});

async function insertOverrides(client, scenarioId, teamOverrides, activityOverrides) {
  await client.query('DELETE FROM scenario_team_params WHERE scenario_id = $1', [scenarioId]);
  await client.query('DELETE FROM scenario_activity_params WHERE scenario_id = $1', [scenarioId]);

  for (const t of teamOverrides) {
    if (t.team_id) {
      await client.query(`
        INSERT INTO scenario_team_params (scenario_id, team_id, current_ftes_override, hours_per_fte_override)
        VALUES ($1, $2, $3, $4)
      `, [scenarioId, t.team_id, t.current_ftes_override ?? null, t.hours_per_fte_override ?? null]);
    }
  }
  for (const a of activityOverrides) {
    if (a.activity_id) {
      await client.query(`
        INSERT INTO scenario_activity_params (scenario_id, activity_id, actual_monthly_hours_override, benchmark_monthly_hours_override, outsourcing_pct_override, volume_multiplier_override)
        VALUES ($1, $2, $3, $4, $5, $6)
      `, [scenarioId, a.activity_id,
          a.actual_monthly_hours_override ?? null,
          a.benchmark_monthly_hours_override ?? null,
          a.outsourcing_pct_override ?? null,
          a.volume_multiplier_override ?? null]);
    }
  }
}

module.exports = router;
module.exports.insertOverrides = insertOverrides;
