require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');

const app = express();

app.use(cors({ origin: process.env.CORS_ORIGIN || '*' }));
app.use(express.json());

// Rotas da API
app.use('/api/projects',   require('./routes/projects'));
app.use('/api/teams',      require('./routes/teams'));
app.use('/api/activities', require('./routes/activities'));
app.use('/api/scenarios',  require('./routes/scenarios'));

app.get('/api/health', (req, res) => res.json({ ok: true }));

// Em produção, servir o build do frontend
if (process.env.NODE_ENV === 'production') {
  const dist = path.join(__dirname, '..', '..', 'frontend', 'dist');
  app.use(express.static(dist));
  app.get('*', (req, res) => res.sendFile(path.join(dist, 'index.html')));
}

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => console.log(`Backend iniciado em http://localhost:${PORT}`));
