
const $ = id => document.getElementById(id);

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

window.show = section => {
  ["client", "admin"].forEach(id => {
    $(id).hidden = id !== section;
  });
};

async function api(url, options = {}) {
  const response = await fetch(url, options);
  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || "Erro na solicitação.");
  }

  return data;
}

async function refresh() {
  try {
    const { orders, drones } = await api("/api/state");

    $("fleet").innerHTML = drones.map(drone => `
      <div class="panel">
        <h3>${escapeHtml(drone.name)}</h3>
        <p>Status: ${escapeHtml(drone.status)}</p>
        <p>Bateria: ${Number(drone.battery)}%</p>
      </div>
    `).join("");

    $("tracking").innerHTML = orders.length
      ? orders.map(order => {
          const progress = Math.max(
            0, Math.min(100, Number(order.progress) || 0)
          );

          return `
            <div class="panel">
              <h3>Pedido #${order.id}</h3>
              <p>Cliente: ${escapeHtml(order.customer)}</p>
              <p>${escapeHtml(order.origin)} →
                 ${escapeHtml(order.destination)}</p>
              <p>Drone: DR-${String(order.drone_id).padStart(2, "0")}</p>
              <p>Status: ${escapeHtml(order.status)}</p>
              <div class="track">
                <div class="fill" style="width:${progress}%"></div>
              </div>
              <p>${progress}% concluído</p>
            </div>
          `;
        }).join("")
      : "<p>Nenhum pedido ainda.</p>";

    $("orders").innerHTML = orders.map(order => `
      <tr>
        <td>${order.id}</td>
        <td>${escapeHtml(order.customer)}</td>
        <td>${escapeHtml(order.origin)}</td>
        <td>${escapeHtml(order.destination)}</td>
        <td>DR-${String(order.drone_id).padStart(2, "0")}</td>
        <td>${escapeHtml(order.status)}</td>
        <td>${Number(order.progress)}%</td>
      </tr>
    `).join("");

  } catch (error) {
    $("message").textContent = error.message;
  }
}

$("form").addEventListener("submit", async event => {
  event.preventDefault();

  const data = Object.fromEntries(
    new FormData(event.target)
  );

  try {
    const result = await api("/api/orders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(data)
    });

    $("message").textContent =
      `Pedido #${result.id} criado com sucesso!`;

    event.target.reset();
    await refresh();

  } catch (error) {
    $("message").textContent = error.message;
  }
});

let simulating = false;

async function simulate() {
  if (simulating) return;

  simulating = true;

  try {
    await api("/api/simulate", {
      method: "POST"
    });

    await refresh();
  } catch (error) {
    $("message").textContent = error.message;
  } finally {
    simulating = false;
  }
}

$("step").addEventListener("click", simulate);

// Simulação automática a cada 2 segundos
setInterval(() => {
  if ($("auto").checked) {
    simulate();
  }
}, 2000);

// Carregamento inicial
refresh();
