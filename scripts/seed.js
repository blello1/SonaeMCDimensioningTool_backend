require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

async function seed() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows: existing } = await client.query("SELECT id FROM projects WHERE name = 'Brand Marketing Analysis' LIMIT 1");
    if (existing.length > 0) {
      console.log('Seed já executado — a ignorar.');
      return;
    }

    // Project
    const { rows: [proj] } = await client.query(`
      INSERT INTO projects (name, client, description, critical_gap_threshold, monitor_gap_threshold)
      VALUES ('Brand Marketing Analysis', 'Sonae MC', 'Projeto Continente — Dimensionamento Equipas Brand Marketing', 2, 0)
      RETURNING id
    `);
    const projId = proj.id;

    // User
    const { rows: [usr] } = await client.query(`
      INSERT INTO users (email, name, role)
      VALUES ('admin@kaizen.com', 'Consultor Kaizen', 'admin')
      RETURNING id
    `);
    const userId = usr.id;

    // ── Teams ──────────────────────────────────────────────────────────
    const teams = [
      { name: 'MKT Development & Services',         leader: 'Eduardo Martins', ftes: 8,  order: 1 },
      { name: 'Strategy & Advertising',             leader: 'Sérgio Soares',   ftes: 4,  order: 2 },
      { name: 'Product Marketing & Client Leads',   leader: 'Sérgio Soares',   ftes: 13, order: 3 },
      { name: 'Brand Engagement',                   leader: 'Nádia Reis',      ftes: 12, order: 4 },
      { name: 'Media & Digital Marketing',          leader: 'Miguel Almeida',  ftes: 19, order: 5 },
      { name: 'Publishing & Design',                leader: 'Flora Magalhaes', ftes: 13, order: 6 },
    ];

    const teamIds = {};
    for (const t of teams) {
      const { rows: [row] } = await client.query(`
        INSERT INTO teams (project_id, name, leader_name, hours_per_fte, current_ftes, sort_order)
        VALUES ($1, $2, $3, 1760, $4, $5) RETURNING id
      `, [projId, t.name, t.leader, t.ftes, t.order]);
      teamIds[t.name] = row.id;
    }

    // ── Helper to insert subteam + activities ──────────────────────────
    async function insertSubteam(teamName, subName, sortOrder, activities) {
      const teamId = teamIds[teamName];
      const { rows: [sub] } = await client.query(`
        INSERT INTO subteams (team_id, name, sort_order) VALUES ($1, $2, $3) RETURNING id
      `, [teamId, subName, sortOrder]);
      const subId = sub.id;
      for (let i = 0; i < activities.length; i++) {
        const a = activities[i];
        await client.query(`
          INSERT INTO activities (subteam_id, name, frequency_label, actual_monthly_hours, benchmark_monthly_hours, outsourcing_pct, volume_multiplier, sort_order)
          VALUES ($1, $2, $3, $4, $5, 0, 1.000, $6)
        `, [subId, a.name, a.freq, a.hrs, a.hrs, i + 1]);
      }
    }

    // ── MKT Development & Services ────────────────────────────────────
    await insertSubteam('MKT Development & Services', 'Campaign Mgmt & Funding', 1, [
      { name: 'Gestão de Campanhas CNT',    freq: '2-3 camp./mês',     hrs: 40 },
      { name: 'Comunicação Promocional',    freq: 'Semanal',            hrs: 32 },
      { name: 'Campanhas Rewards',          freq: '1-2 camp./mês',     hrs: 32 },
      { name: 'Monetização Produtos MKT',   freq: 'Trimestral',         hrs: 4  },
    ]);
    await insertSubteam('MKT Development & Services', 'ROI, Analytics & Insights', 2, [
      { name: 'Gestão Orçamental',          freq: 'Mensal',             hrs: 10 },
      { name: 'Medição MROI',               freq: '2-3 análises/mês',  hrs: 28 },
      { name: 'Processos Financeiros',      freq: 'Semanal',            hrs: 24 },
      { name: 'Pedidos BI e Insights',      freq: '3-5 pedidos/mês',   hrs: 28 },
    ]);
    await insertSubteam('MKT Development & Services', 'Growth MKT', 3, [
      { name: 'Estratégias de Crescimento', freq: '1-2 proj./trim.',   hrs: 16 },
      { name: 'Experimentação Test & Learn',freq: '2-4 testes/mês',    hrs: 16 },
      { name: 'Promoção de Inovação',       freq: 'Trimestral',         hrs: 2  },
      { name: 'Representação Transversal',  freq: '~2x/semana',         hrs: 16 },
    ]);

    // ── Strategy & Advertising ────────────────────────────────────────
    await insertSubteam('Strategy & Advertising', 'Strategy', 1, [
      { name: 'Gestão Estratégica Marca',   freq: 'Contínuo',           hrs: 20 },
      { name: 'Comité Editorial',           freq: 'Quinzenal',          hrs: 6  },
      { name: 'Auscultação Mercado',        freq: 'Mensal',             hrs: 12 },
      { name: 'Diretrizes Estratégicas',    freq: 'Anual',              hrs: 8  },
      { name: 'Suporte Estratégico',        freq: 'Ad-hoc',             hrs: 20 },
    ]);
    await insertSubteam('Strategy & Advertising', 'Advertising', 2, [
      { name: 'Projetos Comunicação',       freq: '1-2 proj./mês',     hrs: 40 },
      { name: 'Arquitetura Marca(s)',        freq: '1-2 proj./ano',     hrs: 12 },
      { name: 'Carta Gráfica Marca Própria',freq: 'Trimestral',         hrs: 6  },
    ]);

    // ── Product Marketing & Client Leads ──────────────────────────────
    await insertSubteam('Product Marketing & Client Leads', 'Own & Retail Brands', 1, [
      { name: 'Planos Comunicação Categoria',freq: 'Mensal',            hrs: 20 },
      { name: 'Gestão Clientes Internos',   freq: 'Semanal',            hrs: 24 },
      { name: 'Novas Marcas',               freq: 'Semestral',          hrs: 8  },
    ]);
    await insertSubteam('Product Marketing & Client Leads', 'Private Label & Food', 2, [
      { name: 'Gestão Frescos/Cozinha',     freq: 'Semanal',            hrs: 24 },
      { name: 'Monitorização Planos',       freq: 'Quinzenal',          hrs: 16 },
    ]);

    // ── Brand Engagement ──────────────────────────────────────────────
    await insertSubteam('Brand Engagement', 'Brand Responsibility', 1, [
      { name: 'Resp. Social Missão CNT',    freq: 'Contínuo',           hrs: 16 },
      { name: 'Relatório Impacto Social',   freq: 'Anual',              hrs: 7  },
      { name: 'Produtos Solidários',        freq: '2-3 camp./mês',     hrs: 24 },
      { name: 'Sustentabilidade',           freq: 'Trimestral',         hrs: 12 },
    ]);
    await insertSubteam('Brand Engagement', 'Brand Experience', 2, [
      { name: 'Plano Ativação Marca',       freq: 'Semestral',          hrs: 20 },
      { name: 'Parceiros e Patrocínios',    freq: 'Trimestral',         hrs: 20 },
      { name: 'Revisão Formatos',           freq: 'Semestral',          hrs: 4  },
    ]);
    await insertSubteam('Brand Engagement', 'Brand Reputation', 3, [
      { name: 'PR e Brand Content',         freq: 'Mensal',             hrs: 16 },
      { name: 'Mancha Noticiosa',           freq: 'Diário',             hrs: 16 },
      { name: 'Relações Institucionais',    freq: 'Mensal',             hrs: 10 },
      { name: 'Gestão de Crises',           freq: 'Ad-hoc',             hrs: 4  },
      { name: 'Conteúdos Patrocinados',     freq: 'Trimestral',         hrs: 16 },
      { name: 'Comité Editorial',           freq: 'Quinzenal',          hrs: 6  },
    ]);

    // ── Media & Digital Marketing ─────────────────────────────────────
    await insertSubteam('Media & Digital Marketing', 'Media', 1, [
      { name: 'Plano Distribuição',         freq: 'Mensal',             hrs: 16 },
      { name: 'Owned & Paid Media',         freq: 'Semanal',            hrs: 40 },
      { name: 'Parcerias Media',            freq: 'Trimestral',         hrs: 8  },
    ]);
    await insertSubteam('Media & Digital Marketing', 'Digital Content', 2, [
      { name: 'Conteúdos Digitais 360',     freq: 'Semanal',            hrs: 32 },
      { name: 'Gestão Redes Sociais',       freq: 'Diário',             hrs: 60 },
      { name: 'Marketing Influência',       freq: '2-4 camp./mês',     hrs: 24 },
    ]);
    await insertSubteam('Media & Digital Marketing', 'Digital Marketing', 3, [
      { name: 'Digital Analytics',          freq: 'Semanal',            hrs: 24 },
      { name: 'Ecossistema Sites',          freq: 'Quinzenal',          hrs: 32 },
      { name: 'Comunicação Personalizada',  freq: 'Mensal',             hrs: 16 },
    ]);

    // ── Publishing & Design ───────────────────────────────────────────
    await insertSubteam('Publishing & Design', 'Publishing', 1, [
      { name: 'Publicações Regulares',      freq: 'Semanal',            hrs: 40 },
    ]);
    await insertSubteam('Publishing & Design', 'Design', 2, [
      { name: 'Design Gráfico',             freq: 'Contínuo',           hrs: 60 },
    ]);
    await insertSubteam('Publishing & Design', 'Trade MKT', 3, [
      { name: 'Campanhas em Loja',          freq: '2-4 camp./mês',     hrs: 32 },
      { name: 'Revisão Processos',          freq: 'Trimestral',         hrs: 4  },
      { name: 'Coordenação MKT Local',      freq: 'Semanal',            hrs: 16 },
    ]);

    // ── Seasonality ───────────────────────────────────────────────────
    const { rows: [prof] } = await client.query(`
      INSERT INTO seasonality_profiles (project_id, name, is_default)
      VALUES ($1, 'Base 2026', true) RETURNING id
    `, [projId]);
    const profId = prof.id;

    const months = [
      [1,'Jan',0.70],[2,'Fev',0.75],[3,'Mar',0.85],[4,'Abr',0.95],
      [5,'Mai',0.90],[6,'Jun',0.85],[7,'Jul',0.80],[8,'Ago',0.70],
      [9,'Set',1.00],[10,'Out',1.10],[11,'Nov',1.30],[12,'Dez',1.25],
    ];
    for (const [idx, label, factor] of months) {
      await client.query(`
        INSERT INTO seasonality_months (profile_id, month_index, month_label, factor)
        VALUES ($1, $2, $3, $4)
      `, [profId, idx, label, factor]);
    }

    // ── Base Scenario ─────────────────────────────────────────────────
    await client.query(`
      INSERT INTO scenarios (project_id, created_by, name, description, volume_multiplier, outsourcing_pct_global, cost_per_hour, seasonality_profile_id, is_base)
      VALUES ($1, $2, 'Base 2026', 'Cenário de referência — valores actuais', 1.000, 0, 35.00, $3, true)
    `, [projId, userId, profId]);

    await client.query('COMMIT');
    console.log('✓ Seed executado com sucesso.');
  } catch (e) {
    await client.query('ROLLBACK');
    console.error('Erro no seed:', e.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

seed();
