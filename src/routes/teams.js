const express = require('express');
const { pool } = require('../db');

const router = express.Router();

// PUT /api/teams/:id — actualiza dados base de uma equipa
router.put('/:id', async (req, res) => {
  const { id } = req.params;
  const { current_ftes, hours_per_fte, leader_name } = req.body;
  try {
    const { rows: [team] } = await pool.query(`
      UPDATE teams
      SET current_ftes    = COALESCE($1, current_ftes),
          hours_per_fte   = COALESCE($2, hours_per_fte),
          leader_name     = COALESCE($3, leader_name)
      WHERE id = $4
      RETURNING id, name, leader_name, hours_per_fte, current_ftes
    `, [current_ftes ?? null, hours_per_fte ?? null, leader_name ?? null, id]);

    if (!team) return res.status(404).json({ error: 'Equipa não encontrada' });
    res.json(team);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
