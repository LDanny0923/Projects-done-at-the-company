require('dotenv').config({ override: true });
const express = require('express');
const cors = require('cors');
const auditStandards = require('./knowledge/auditStandards');
const ipDataStore = require('./services/ipDataStore');

const app = express();

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.static('admin-panel'));

// Routes
app.use('/api/audit', require('./routes/audit'));
app.use('/api/comms', require('./routes/comms'));
app.use('/api/ip', require('./routes/ip'));
app.use('/api/admin', require('./routes/admin'));

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Error handler
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(err.status || 500).json({ error: err.message || '服务器内部错误' });
});

const PORT = process.env.PORT || 3000;

async function start() {
  try {
    await auditStandards.load();
    await ipDataStore.load();
    app.listen(PORT, () => {
      console.log(`审核助手后端运行在 http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error('启动失败:', err.message);
    process.exit(1);
  }
}

start();
