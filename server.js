const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

// --- POMOCNÉ FUNKCE (Business logika a Audit) ---
const calculateWinRate = (wins, losses) => {
  const total = wins + losses;
  return total > 0 ? Math.round((wins / total) * 100) : 0;
};

// Implementace
const auditLog = (command, attributes) => {
  const timestamp = new Date().toISOString();
  console.log(`[AUDIT ${timestamp}] Command: ${command} | Params:`, attributes);
};
const db = new sqlite3.Database('./tennis_club.db');

db.serialize(() => {
  // Tabulka Team
  db.run(`CREATE TABLE IF NOT EXISTS team (
    id TEXT PRIMARY KEY,
    name TEXT,
    color TEXT,
    gender TEXT
  )`);

  // Tabulka Player
  db.run(`CREATE TABLE IF NOT EXISTS player (
    id TEXT PRIMARY KEY,
    name TEXT,
    gender TEXT,
    teamId TEXT,
    wins INTEGER DEFAULT 0,
    losses INTEGER DEFAULT 0,
    FOREIGN KEY(teamId) REFERENCES team(id)
  )`);

  // Zkušební data (vloží se jen pokud je tabulka prázdná)
  db.get("SELECT COUNT(*) as count FROM team", (err, row) => {
    if (row && row.count === 0) {
      db.run("INSERT INTO team VALUES ('t1', 'TK Praha (M)', 'hsl(0, 70%, 45%)', 'M')");
      db.run("INSERT INTO team VALUES ('t2', 'Sokol Brno (Ž)', 'hsl(200, 70%, 45%)', 'F')");
      
      db.run("INSERT INTO player VALUES ('852', 'Jan Dvořák', 'M', 't1', 51, 37)");
      db.run("INSERT INTO player VALUES ('853', 'Tomáš Veselý', 'M', 't1', 40, 42)");
      db.run("INSERT INTO player VALUES ('901', 'Petra Nová', 'F', 't2', 60, 10)");
    }
  });
});

//DAO VRSTVA 
const DAO = {
  team: {
    get: (id) => new Promise((res, rej) => {
      db.get("SELECT * FROM team WHERE id = ?", [id], (err, row) => err ? rej(err) : res(row));
    })
  },
  player: {
    get: (id) => new Promise((res, rej) => {
      db.get("SELECT * FROM player WHERE id = ?", [id], (err, row) => err ? rej(err) : res(row));
    }),
    listByTeam: (teamId) => new Promise((res, rej) => {
      db.all("SELECT * FROM player WHERE teamId = ?", [teamId], (err, rows) => err ? rej(err) : res(rows));
    })
  }
};
// Base Route 
app.get('/', (req, res) => {
  res.json({ 
    message: "Tennis Club API běží.", 
    endpoints: ["/player/get?id=852", "/team/getRoster?teamId=t1"] 
  });
});

// player/get
app.get('/player/get', async (req, res) => {
  const { id } = req.query;
  auditLog('player/get', { id });

  // Validace dtoIn
  if (!id) {
    return res.status(400).json({ error: 'invalidDtoIn', message: 'Parametr ID je povinný.' });
  }

  try {
    // Načtení dat z DB
    const player = await DAO.player.get(id);
    if (!player) {
      return res.status(404).json({ error: 'playerNotFound', id });
    }

    // Návrat dtoOut
    res.json({
      ...player,
      winRate: calculateWinRate(player.wins, player.losses)
    });
  } catch (e) {
    console.error("DB Error:", e);
    res.status(500).json({ error: 'databaseError', cause: e.message });
  }
});

// team/getRoster
app.get('/team/getRoster', async (req, res) => {
  const { teamId } = req.query;
  auditLog('team/getRoster', { teamId });

  // Validace dtoIn
  if (!teamId) {
    return res.status(400).json({ error: 'invalidDtoIn', message: 'Parametr teamId je povinný.' });
  }

  try {
    // Kexistence týmu
    const team = await DAO.team.get(teamId);
    if (!team) {
      return res.status(404).json({ error: 'teamNotFound', teamId });
    }

    // soupisky
    const players = await DAO.player.listByTeam(teamId);
    
    // Ošetření prázdné soupisky
    if (players.length === 0) {
      return res.status(200).json({ team, roster: [], warning: 'emptyRoster' });
    }

    //  Výpočet statistik
    const roster = players
      .map(p => ({
        id: p.id,
        name: p.name,
        wins: p.wins,
        losses: p.losses,
        winRate: calculateWinRate(p.wins, p.losses)
      }))
      .sort((a, b) => b.wins - a.wins);

    //  Návrat 
    res.json({ team, roster });
  } catch (e) {
    console.error("DB Error:", e);
    res.status(500).json({ error: 'databaseError', cause: e.message });
  }
});
const PORT = 3000;
app.listen(PORT, () => {
  console.log(`\n======================================`);
  console.log(`Backend úspěšně spuštěn na portu ${PORT}`);
  console.log(`Hlavní adresa: http://localhost:${PORT}`);
  console.log(`Test týmu:     http://localhost:${PORT}/team/getRoster?teamId=t1`);
  console.log(`Test hráče:    http://localhost:${PORT}/player/get?id=852`);
  console.log(`======================================\n`);
});