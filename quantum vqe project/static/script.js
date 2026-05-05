// ─── Molecule metadata for UI updates ─────────────────────────────
const MOLECULE_DATA = {
  "H2":   { charge: 0,  electrons: 2  },
  "HeH+": { charge: 1,  electrons: 2  },
  "H3+":  { charge: 1,  electrons: 2  },
  "LiH":  { charge: 0,  electrons: 4  },
  "BeH2": { charge: 0,  electrons: 6  },
  "H2O":  { charge: 0,  electrons: 10 },
  "OH-":  { charge: -1, electrons: 10 },
  "HF":   { charge: 0,  electrons: 10 },
  "CH":   { charge: 0,  electrons: 7  },
  "BH":   { charge: 0,  electrons: 6  },
  "He2+": { charge: 1,  electrons: 3  },
};

// ─── Chart Setup ──────────────────────────────────────────────────
const ctx = document.getElementById("energyChart").getContext("2d");
const energyChart = new Chart(ctx, {
  type: "line",
  data: {
    labels: [],
    datasets: [{
      label: "Energy (Ha)",
      data: [],
      borderColor: "rgba(99,102,241,1)",
      backgroundColor: "rgba(99,102,241,0.06)",
      borderWidth: 2.5,
      pointRadius: 3,
      pointBackgroundColor: "rgba(99,102,241,1)",
      pointBorderColor: "white",
      pointBorderWidth: 1.5,
      tension: 0.45,
      fill: true,
    }]
  },
  options: {
    responsive: true,
    maintainAspectRatio: true,
    animation: { duration: 300 },
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: "rgba(15,15,16,0.9)",
        titleColor: "#a5b4fc",
        bodyColor: "#e0e7ff",
        padding: 12,
        borderColor: "rgba(99,102,241,0.3)",
        borderWidth: 1,
        callbacks: {
          label: ctx => ` ${ctx.parsed.y.toFixed(6)} Ha`
        }
      }
    },
    scales: {
      x: {
        grid: { color: "rgba(0,0,0,0.04)" },
        ticks: { color: "#9ca3af", font: { size: 11, family: "Inter" } },
        title: { display: true, text: "Iteration", color: "#9ca3af", font: { size: 12 } }
      },
      y: {
        grid: { color: "rgba(0,0,0,0.04)" },
        ticks: { color: "#9ca3af", font: { size: 11, family: "Inter" }, callback: v => v.toFixed(4) + " Ha" },
        title: { display: true, text: "Energy (Hartree)", color: "#9ca3af", font: { size: 12 } }
      }
    }
  }
});

// ─── DOM refs ─────────────────────────────────────────────────────
const moleculeSelect = document.getElementById("molecule-select");
const simulateBtn    = document.getElementById("simulate-btn");
const btnText        = document.getElementById("btn-text");
const btnIcon        = document.getElementById("btn-icon");
const btnSpinner     = document.getElementById("btn-spinner");
const feedContainer  = document.getElementById("feed-container");
const energyValue    = document.getElementById("energy-value");
const energyStatus   = document.getElementById("energy-status");
const paramCharge    = document.getElementById("param-charge");
const paramElectrons = document.getElementById("param-electrons");

// ─── Update params when molecule changes ──────────────────────────
moleculeSelect.addEventListener("change", () => {
  const mol = MOLECULE_DATA[moleculeSelect.value];
  if (!mol) return;
  paramCharge.textContent    = mol.charge;
  paramElectrons.textContent = mol.electrons;
  paramCharge.classList.add("param-highlight");
  paramElectrons.classList.add("param-highlight");
  setTimeout(() => {
    paramCharge.classList.remove("param-highlight");
    paramElectrons.classList.remove("param-highlight");
  }, 400);
});

// ─── Navbar scroll effect ─────────────────────────────────────────
const navbar = document.getElementById("navbar");
window.addEventListener("scroll", () => {
  navbar.classList.toggle("scrolled", window.scrollY > 40);
});

// ─── Helpers ──────────────────────────────────────────────────────
function setLoading(state) {
  simulateBtn.disabled = state;
  btnSpinner.classList.toggle("hidden", !state);
  btnIcon.classList.toggle("hidden", state);
  btnText.textContent = state ? "Simulating…" : "Start Quantum Simulation";
}

function clearFeed() {
  feedContainer.innerHTML = "";
}

function addLogCard(icon, step, desc, type = "log-active") {
  const card = document.createElement("div");
  card.className = `log-card ${type}`;
  card.innerHTML = `
    <div class="log-icon">${icon}</div>
    <div class="log-text">
      <div class="log-step">${step}</div>
      <div class="log-desc">${desc}</div>
    </div>`;
  feedContainer.prepend(card);
  return card;
}

function resetChart() {
  energyChart.data.labels = [];
  energyChart.data.datasets[0].data = [];
  energyChart.update("none");
}

function pushChartPoint(step, energy) {
  energyChart.data.labels.push(step);
  energyChart.data.datasets[0].data.push(energy);
  energyChart.update("none");
}

// ─── Main Simulation ──────────────────────────────────────────────
let activeSource = null;

simulateBtn.addEventListener("click", () => {
  if (activeSource) { activeSource.close(); activeSource = null; }

  const mol = moleculeSelect.value;
  clearFeed();
  resetChart();
  setLoading(true);
  energyValue.textContent  = "— Ha";
  energyStatus.textContent = "Initializing…";

  const stepCards = {};
  let stepCounter = 0;

  const stepConfig = [
    { key: "hamiltonian", icon: "🔬", label: "Step 1 — Hamiltonian Construction",   trigger: "Building Molecular Hamiltonian" },
    { key: "hf",          icon: "⚛️",  label: "Step 2 — Hartree-Fock Initialization", trigger: "Initializing" },
    { key: "uccsd",       icon: "🔗",  label: "Step 3 — UCCSD Circuit Preparation",  trigger: "Initializing Quantum Circuit" },
    { key: "vqe",         icon: "📈",  label: "Step 4 — Variational Optimization",    trigger: "Starting VQE" },
    { key: "converged",   icon: "✅",  label: "Step 5 — Convergence Reached",         trigger: "completed" },
  ];

  addLogCard("⚛", "Connecting to quantum backend…", "Establishing SSE stream", "log-active");

  const source = new EventSource(`/api/simulate?molecule=${mol}`);
  activeSource = source;

  source.onmessage = (event) => {
    let data;
    try { data = JSON.parse(event.data); } catch(e) { return; }

    // Hamiltonian built
    if (data.status && data.status.includes("Hamiltonian built")) {
      clearFeed();
      addLogCard("🔬", "Step 1 — Hamiltonian Construction", data.status, "log-done");
    }
    // Starting VQE
    if (data.status && data.status.includes("Starting VQE")) {
      addLogCard("🔗", "Step 3 — UCCSD Circuit Preparation", "Preparing parameterized quantum circuit", "log-done");
      addLogCard("⚛️",  "Step 2 — Hartree-Fock Initialization", "HF reference state prepared", "log-done");
    }
    // Building Hamiltonian
    if (data.status && data.status.includes("Building Molecular")) {
      clearFeed();
      addLogCard("🔬", "Step 1 — Hamiltonian Construction", "Constructing molecular Hamiltonian (STO-3G)…", "log-active");
    }

    // Running iterations
    if (data.status === "running") {
      const step = data.step;
      const energy = data.energy;
      pushChartPoint(step, energy);
      energyValue.textContent = energy.toFixed(6) + " Ha";
      energyStatus.textContent = `Step ${step} — Δ = ${data.explanation?.match(/Delta: ([\d.e+-]+)/)?.[1] ?? "…"} Ha`;
    }

    // Completed
    if (data.status === "completed") {
      source.close(); activeSource = null;
      setLoading(false);
      energyValue.textContent  = data.energy.toFixed(6) + " Ha";
      energyStatus.textContent = "✓ Simulation Complete";

      // Ensure all steps shown
      clearFeed();
      addLogCard("✅", "Step 5 — Convergence Reached",         `Ground state: ${data.energy.toFixed(6)} Ha`, "log-done");
      addLogCard("📈", "Step 4 — Variational Optimization",    "Gradient descent minimized ⟨Ψ|Ĥ|Ψ⟩", "log-done");
      addLogCard("🔗", "Step 3 — UCCSD Circuit Preparation",  "Parameterized circuit applied", "log-done");
      addLogCard("⚛️",  "Step 2 — Hartree-Fock Initialization","Reference HF state prepared", "log-done");
      addLogCard("🔬", "Step 1 — Hamiltonian Construction",    "Molecular Hamiltonian built (STO-3G)", "log-done");
    }

    // Error
    if (data.status === "error") {
      source.close(); activeSource = null;
      setLoading(false);
      energyStatus.textContent = "⚠ Error occurred";
      clearFeed();
      addLogCard("⚠️", "Simulation Error", data.message || "An unknown error occurred.", "log-error");
    }
  };

  source.onerror = () => {
    source.close(); activeSource = null;
    setLoading(false);
    energyStatus.textContent = "⚠ Connection error";
    addLogCard("⚠️", "Connection Error", "Could not reach the simulation server.", "log-error");
  };
});

// ─── Scroll-reveal animation ──────────────────────────────────────
const observer = new IntersectionObserver((entries) => {
  entries.forEach(e => {
    if (e.isIntersecting) {
      e.target.style.opacity = "1";
      e.target.style.transform = "translateY(0)";
    }
  });
}, { threshold: 0.1 });

document.querySelectorAll(".feature-card, .timeline-step, .trust-pill").forEach(el => {
  el.style.opacity = "0";
  el.style.transform = "translateY(24px)";
  el.style.transition = "opacity 0.5s ease, transform 0.5s ease";
  observer.observe(el);
});
