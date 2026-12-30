
import express from "express";
import Database from "better-sqlite3";

const app = express();
const PORT = process.env.PORT || 3000;

// Configuração do servidor
app.use(express.json());
app.use(express.static("public"));

// Banco de dados
const db = new Database("delivery.db");

db.pragma("journal_mode = WAL");

db.exec(`
  CREATE TABLE IF NOT EXISTS drones (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    battery INTEGER NOT NULL,
    status TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer TEXT NOT NULL,
    origin TEXT NOT NULL,
    destination TEXT NOT NULL,
    status TEXT NOT NULL,
    progress INTEGER DEFAULT 0,
    drone_id INTEGER,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (drone_id) REFERENCES drones(id)
  );
`);

// Criar frota inicial
const count = db.prepare(
  "SELECT COUNT(*) AS total FROM drones"
).get().total;

if (count === 0) {
  const insert = db.prepare(`
    INSERT INTO drones (id, name, battery, status)
    VALUES (?, ?, ?, ?)
  `);

  const drones = [
    [1, "DR-01", 94, "Disponível"],
    [2, "DR-02", 82, "Disponível"],
    [3, "DR-03", 76, "Disponível"]
  ];

  for (const drone of drones) {
    insert.run(...drone);
  }
}

// Consultar todos os dados
function getState() {
  return {
    drones: db.prepare(
      "SELECT * FROM drones ORDER BY id"
    ).all(),

    orders: db.prepare(
      "SELECT * FROM orders ORDER BY id DESC"
    ).all()
  };
}

// Rota de teste
app.get("/api/health", (req, res) => {
  res.json({
    status: "online",
    application: "Drone Delivery"
  });
});

// Consultar drones e pedidos
app.get("/api/state", (req, res) => {
  res.json(getState());
});

// Criar nova entrega
app.post("/api/orders", (req, res) => {
  const { customer, origin, destination } = req.body || {};

  const valid = [customer, origin, destination].every(
    value =>
      typeof value === "string" &&
      value.trim().length >= 2 &&
      value.length <= 149
  );

  if (!valid) {
    return res.status(400).json({
      error: "Preencha nome, origem e destino corretamente."
    });
  }

  const createOrder = db.transaction(() => {
    const drone = db.prepare(`
      SELECT * FROM drones
      WHERE status = 'Disponível'
      AND battery >= 30
      ORDER BY battery DESC
      LIMIT 1
    `).get();

    if (!drone) {
      return null;
    }

    db.prepare(`
      UPDATE drones
      SET status = 'Ocupado'
      WHERE id = ?
    `).run(drone.id);

    const result = db.prepare(`
      INSERT INTO orders (
        customer,
        origin,
        destination,
        status,
        progress,
        drone_id
      )
      VALUES (?, ?, ?, 'Em trânsito', 0, ?)
    `).run(
      customer.trim(),
      origin.trim(),
      destination.trim(),
      drone.id
    );

    return Number(result.lastInsertRowid);
  });

  const id = createOrder();

  if (id === null) {
    return res.status(409).json({
      error: "Nenhum drone disponível no momento."
    });
  }

  res.status(201).json({
    id,
    message: "Pedido criado com sucesso!"
  });
});

// Avançar simulação dos drones
app.post("/api/simulate", (req, res) => {
  const simulate = db.transaction(() => {
    const activeOrders = db.prepare(`
      SELECT * FROM orders
      WHERE status = 'Em trânsito'
    `).all();

    for (const order of activeOrders) {
      const progress = Math.min(
        100,
        order.progress + 10
      );

      const status =
        progress === 100 ? "Entregue" : "Em trânsito";

      db.prepare(`
        UPDATE orders
        SET progress = ?, status = ?
        WHERE id = ?
      `).run(progress, status, order.id);

      if (progress === 100) {
        db.prepare(`
          UPDATE drones
          SET
            status = 'Disponível',
            battery = MAX(0, battery - 12)
          WHERE id = ?
        `).run(order.drone_id);
      }
    }
  });

  simulate();

  res.json(getState());
});

// Iniciar servidor
app.listen(PORT, "0.0.0.0", () => {
  console.log(
    `Drone Delivery: http://localhost:${PORT}`
  );
});
