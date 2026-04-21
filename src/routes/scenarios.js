const express = require('express');
const { pool } = require('../db');
const { insertOverrides } = require('./projects');

const router = express.Router();

// GET /api/scenarios/:id — cenário completo com sazonalidade e overrides
router.get('/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const { rows: [scenario] } = await pool.query(
      'SELECT * FROM scenarios WHERE id = $1', [id]
    );
    if (!scenario) return res.status(404).json({ error: 'Cenário não encontrado' });

    // Sazonalidade: do perfil próprio ou do padrão do projeto
    const { rows: seasonality } = await pool.query(`
      SELECT sm.month_index, sm.month_label, sm.factor
      FROM seasonality_months sm
      WHERE sm.profile_id = COALESCE(
        $1,
        (SELECT id FROM seasonality_profiles WHERE project_id = $2 AND is_default = true LIMIT 1)
      )
      ORDER BY sm.month_index
    `, [scenario.seasonality_profile_id, scenario.project_id]);

    const { rows: teamParams } = await pool.query(
      'SELECT team_id, current_ftes_override, hours_per_fte_override FROM scenario_team_params WHERE scenario_id = $1',
      [id]
    );
    const { rows: activityParams } = await pool.query(
      'SELECT activity_id, actual_monthly_hours_override, benchmark_monthly_hours_override, outsourcing_pct_override, volume_multiplier_override FROM scenario_activity_params WHERE scenario_id = $1',
      [id]
    );

    res.json({ ...scenario, seasonality, team_params: teamParams, activity_params: activityParams });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// PUT /api/scenarios/:id — actualiza cenário (global params + overrides)
router.put('/:id', async (req, res) => {
  const { id } = req.params;
  const { name, description, volume_multiplier, outsourcing_pct_global,
          cost_per_hour, seasonality, team_overrides = [], activity_overrides = [] } = req.body;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows: [existing] } = await client.query('SELECT * FROM scenarios WHERE id = $1', [id]);
    if (!existing) return res.status(404).json({ error: 'Cenário não encontrado' });

    let profileId = existing.seasonality_profile_id;

    if (seasonality && seasonality.length === 12) {
      if (profileId && !existing.is_base) {
        // Actualiza perfil existente do cenário
        await client.query('DELETE FROM seasonality_months WHERE profile_id = $1', [profileId]);
      } else {
        // Cria novo perfil (não sobrepõe o padrão)
        const { rows: [prof] } = await client.query(`
          INSERT INTO seasonality_profiles (project_id, name, is_default)
          VALUES ($1, $2, false) RETURNING id
        `, [existing.project_id, name || existing.name]);
        profileId = prof.id;
      }
      for (const m of seasonality) {
        await client.query(`
          INSERT INTO seasonality_months (profile_id, month_index, month_label, factor) VALUES ($1, $2, $3, $4)
        `, [profileId, m.month_index, m.month_label, m.factor]);
      }
    }

    const { rows: [updated] } = await client.query(`
      UPDATE scenarios SET
        name                  = COALESCE($1, name),
        description           = COALESCE($2, description),
        volume_multiplier     = COALESCE($3, volume_multiplier),
        outsourcing_pct_global = COALESCE($4, outsourcing_pct_global),
        cost_per_hour         = COALESCE($5, cost_per_hour),
        seasonality_profile_id = $6
      WHERE id = $7
      RETURNING *
    `, [name, description, volume_multiplier, outsourcing_pct_global, cost_per_hour, profileId, id]);

    await insertOverrides(client, id, team_overrides, activity_overrides);

    await client.query('COMMIT');
    res.json(updated);
  } catch (e) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: e.message });
  } finally {
    client.release();
  }
});

// DELETE /api/scenarios/:id
router.delete('/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const { rows: [s] } = await pool.query('SELECT is_base FROM scenarios WHERE id = $1', [id]);
    if (!s) return res.status(404).json({ error: 'Cenário não encontrado' });
    if (s.is_base) return res.status(400).json({ error: 'Não é possível eliminar o cenário base' });
    await pool.query('DELETE FROM scenarios WHERE id = $1', [id]);
    res.status(204).end();
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
