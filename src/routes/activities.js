const express = require('express');
const { pool } = require('../db');

const router = express.Router();

// PUT /api/activities/:id — actualiza dados base de uma atividade
router.put('/:id', async (req, res) => {
  const { id } = req.params;
  const { actual_monthly_hours, benchmark_monthly_hours, outsourcing_pct, volume_multiplier, frequency_label } = req.body;
  try {
    const { rows: [act] } = await pool.query(`
      UPDATE activities
      SET actual_monthly_hours    = COALESCE($1, actual_monthly_hours),
          benchmark_monthly_hours = COALESCE($2, benchmark_monthly_hours),
          outsourcing_pct         = COALESCE($3, outsourcing_pct),
          volume_multiplier       = COALESCE($4, volume_multiplier),
          frequency_label         = COALESCE($5, frequency_label)
      WHERE id = $6
      RETURNING id, name, frequency_label, actual_monthly_hours, benchmark_monthly_hours, outsourcing_pct, volume_multiplier
    `, [
      actual_monthly_hours ?? null,
      benchmark_monthly_hours ?? null,
      outsourcing_pct ?? null,
      volume_multiplier ?? null,
      frequency_label ?? null,
      id,
    ]);

    if (!act) return res.status(404).json({ error: 'Atividade não encontrada' });
    res.json(act);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
