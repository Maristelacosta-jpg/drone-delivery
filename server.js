
import express from "express";
import Database from "better-sqlite3";

const app = express();
const db = new Database("delivery.db");

app.use(express.json());
app.use(express.static("public"));

// Banco de dados
db.exec(`
  CREATE TABLE IF NOT EXISTS drones (
    id INTEGER PRIMARY KEY,
    name TEXT,
    battery INTEGER,
    status TEXT
  );

  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer TEXT,
    origin TEXT,
    destination TEXT,
    status TEXT,
    progress REAL DEFAULT 0,
    drone_id INTEGER,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
`);

// Frota inicial
const total = db.prepare(
  "SELECT COUNT(*) AS total FROM drones"
).get().total;

if (total === 0) {
  const insert = db.prepare(
    "INSERT INTO drones (id, name, battery, status) VALUES (?, ?, ?, ?)"
  );

  [
    [1, "DR-01", 94, "Disponível"],
    [2, "DR-02", 82, "Disponível"],
    [3, "DR-03", 76, "Disponível"]
  ].forEach(drone => insert.run(...drone));
}

function getState() {
  return {
    orders: db.prepare(
      "SELECT * FROM orders ORDER BY id DESC"
    ).all(),
    drones: db.prepare(
      "SELECT * FROM drones ORDER BY id"
    ).all()
  };
}

// Consultar pedidos e drones
app.get("/api/state", (req, res) => {
  res.json(getState());
});

// Criar pedido
app.post("/api/orders", (req, res) => {
  const { customer, origin, destination } = req.body || {};

  if (
    ![customer, origin, destination].every(
      value =>
        typeof value === "string" &&
        value.trim().length >= 2 &&
        value.length < 150
    )
  ) {
    return res.status(400).json({
      error: "Preencha todos os campos corretamente."
    });
  }

  const createOrder = db.transaction(() => {
    const drone = db.prepare(`
      SELECT * FROM drones
      WHERE status = 'Disponível' AND battery >= 30
      ORDER BY battery DESC
      LIMIT 1
    `).get();

    if (!drone) return null;

    db.prepare(`
      UPDATE drones SET status = 'Ocupado'
      WHERE id = ?
    `).run(drone.id);

    const result = db.prepare(`
      INSERT INTO orders
      (customer, origin, destination, status, progress, drone_id)
      VALUES (?, ?, ?, 'Em trânsito', 0, ?)
    `).run(
      customer.trim(),
      origin.trim(),
      destination.trim(),
      drone.id
    );

    return result.lastInsertRowid;
  });

  const id = createOrder();

  if (id === null) {
    return res.status(409).json({
      error: "Nenhum drone disponível."
    });
  }

  res.status(201).json({ id: Number(id) });
});

// Simulação de entregas
app.post("/api/simulate", (req, res) => {
  db.transaction(() => {
    const activeOrders = db.prepare(`
      SELECT * FROM orders WHERE status = 'Em trânsito'
    `).all();

    for (const order of activeOrders) {
      const progress = Math.min(100, order.progress + 10);
      const status = progress === 100
        ? "Entregue"
        : "Em trânsito";

      db.prepare(`
        UPDATE orders SET progress = ?, status = ?
        WHERE id = ?
      `).run(progress, status, order.id);

      if (progress === 100) {
        db.prepare(`
          UPDATE drones
          SET status = 'Disponível',
              battery = MAX(0, battery - 12)
          WHERE id = ?
        `).run(order.drone_id);
      }
    }
  })();

  res.json(getState());
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Drone Delivery: http://localhost:${PORT}`);
});
