const path = require('path');
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const multer = require('multer');
const { createServer } = require('http');
const { Server } = require('socket.io');
const XLSX = require('xlsx');

const config = require('./config');
const Project = require('./models/Project');
const Setting = require('./models/Setting');

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, { cors: { origin: '*' } });

app.use(cors());
app.use(express.json());
app.use(express.static(__dirname));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, path.join(__dirname, 'uploads'));
  },
  filename: (req, file, cb) => {
    cb(null, Date.now() + '-' + (file.originalname || 'image'));
  },
});
const upload = multer({ storage });

const ensureUploadsDir = () => {
  const fs = require('fs');
  const dir = path.join(__dirname, 'uploads');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
};
ensureUploadsDir();

const authMiddleware = (req, res, next) => {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.replace('Bearer ', '');
  if (token === config.adminPassword) return next();
  res.status(401).json({ error: 'Unauthorized' });
};

io.on('connection', (socket) => {
  socket.join('public');
});

function broadcastUpdate() {
  io.to('public').emit('content-updated');
}

app.get('/api/projects', async (req, res) => {
  try {
    const setting = await Setting.findOne({ key: 'viewMore' });
    const viewMoreEnabled = setting ? setting.value.enabled : true;
    const limit = setting ? (setting.value.limit || 6) : 6;

    const projects = await Project.find().sort({ order: 1 });
    const payload = {
      projects,
      viewMoreEnabled,
      limit,
    };
    res.json(payload);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/projects/full', authMiddleware, async (req, res) => {
  try {
    const projects = await Project.find().sort({ order: 1 });
    res.json(projects);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/projects', authMiddleware, async (req, res) => {
  try {
    const count = await Project.countDocuments();
    const project = await Project.create({
      ...req.body,
      order: count,
    });
    broadcastUpdate();
    res.json(project);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.put('/api/projects/:id', authMiddleware, async (req, res) => {
  try {
    const project = await Project.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
    });
    if (!project) return res.status(404).json({ error: 'Not found' });
    broadcastUpdate();
    res.json(project);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/projects/:id', authMiddleware, async (req, res) => {
  try {
    const project = await Project.findByIdAndDelete(req.params.id);
    if (!project) return res.status(404).json({ error: 'Not found' });
    broadcastUpdate();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/projects/:id/images', authMiddleware, upload.array('images', 20), async (req, res) => {
  try {
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ error: 'Not found' });
    const urls = (req.files || []).map((f) => '/uploads/' + f.filename);
    project.images = [...(project.images || []), ...urls];
    await project.save();
    broadcastUpdate();
    res.json(project);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/upload', authMiddleware, upload.array('images', 20), (req, res) => {
  const urls = (req.files || []).map((f) => '/uploads/' + f.filename);
  res.json({ urls });
});

app.put('/api/projects/:id/images', authMiddleware, async (req, res) => {
  try {
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ error: 'Not found' });
    project.images = req.body.images || [];
    await project.save();
    broadcastUpdate();
    res.json(project);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/settings', authMiddleware, async (req, res) => {
  try {
    const setting = await Setting.findOne({ key: 'viewMore' });
    const value = setting ? setting.value : { enabled: true, limit: 6 };
    res.json(value);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/settings', authMiddleware, async (req, res) => {
  try {
    const setting = await Setting.findOneAndUpdate(
      { key: 'viewMore' },
      { key: 'viewMore', value: req.body, updatedAt: new Date() },
      { upsert: true, new: true }
    );
    broadcastUpdate();
    res.json(setting.value);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/auth', (req, res) => {
  const { password } = req.body;
  if (password === config.adminPassword) {
    res.json({ token: password });
  } else {
    res.status(401).json({ error: 'Invalid password' });
  }
});

app.get('/api/submissions', authMiddleware, async (req, res) => {
  try {
    const url = config.googleSheetExportUrl;
    const key = config.googleSheetExportKey;
    if (!url || !key) {
      return res.json([]);
    }
    const resp = await fetch(`${url}?key=${encodeURIComponent(key)}&action=export`);
    const data = await resp.json();
    res.json(data.submissions || []);
  } catch (err) {
    res.json([]);
  }
});

app.get('/api/submissions/csv', authMiddleware, async (req, res) => {
  try {
    const url = config.googleSheetExportUrl;
    const key = config.googleSheetExportKey;
    if (!url || !key) {
      return res.status(400).send('Google Sheet export not configured');
    }
    const resp = await fetch(`${url}?key=${encodeURIComponent(key)}&action=export`);
    const data = await resp.json();
    const rows = data.submissions || [];
    const headers = ['Timestamp', 'First Name', 'Last Name', 'Email', 'Phone', 'Message'];
    const csv = [headers.join(','), ...rows.map((r) => headers.map((h) => `"${String(r[h] || '').replace(/"/g, '""')}"`).join(','))].join('\n');
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename=submissions.csv');
    res.send(csv);
  } catch (err) {
    res.status(500).send(err.message);
  }
});

app.get('/api/submissions/xlsx', authMiddleware, async (req, res) => {
  try {
    const url = config.googleSheetExportUrl;
    const key = config.googleSheetExportKey;
    if (!url || !key) {
      return res.status(400).send('Google Sheet export not configured');
    }
    const resp = await fetch(`${url}?key=${encodeURIComponent(key)}&action=export`);
    const data = await resp.json();
    const rows = data.submissions || [];
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, 'Submissions');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename=submissions.xlsx');
    res.send(buf);
  } catch (err) {
    res.status(500).send(err.message);
  }
});

app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'admin.html'));
});

mongoose.connect(config.mongodbUri).then(() => {
  httpServer.listen(config.port, () => {
    console.log(`Server running at http://localhost:${config.port}`);
    console.log(`Admin panel at http://localhost:${config.port}/admin`);
  });
}).catch((err) => {
  console.error('MongoDB connection error:', err);
  process.exit(1);
});
