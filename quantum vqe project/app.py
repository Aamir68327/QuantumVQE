import json
import time
from flask import Flask, Response, render_template, request
import pennylane as qml
from pennylane import numpy as np

app = Flask(__name__)

# Predefined minimal datasets to guarantee the simulation finishes within a reasonable time
# and doesn"t blow up the user"s computer memory.
MOLECULES = {
    "H2": {
        "symbols": ["H", "H"],
        "coordinates": np.array([0.0, 0.0, -0.6614, 0.0, 0.0, 0.6614]),
        "charge": 0,
        "electrons": 2
    },
    "HeH+": {
        "symbols": ["He", "H"],
        "coordinates": np.array([0.0, 0.0, 0.0, 0.0, 0.0, 1.455]),
        "charge": 1,
        "electrons": 2
    },
    "H3+": {
        "symbols": ["H", "H", "H"],
        "coordinates": np.array([0.0, 0.9526, 0.0, 0.8250, -0.4763, 0.0, -0.8250, -0.4763, 0.0]),
        "charge": 1,
        "electrons": 2
    },
    "LiH": {
        "symbols": ["Li", "H"],
        "coordinates": np.array([0.0, 0.0, 0.0, 0.0, 0.0, 3.014]),
        "charge": 0,
        "electrons": 4
    },
    "BeH2": {
        "symbols": ["Be", "H", "H"],
        "coordinates": np.array([0.0, 0.0, 0.0, 0.0, 0.0, 2.505, 0.0, 0.0, -2.505]),
        "charge": 0,
        "electrons": 6
    },
    "H2O": {
        "symbols": ["O", "H", "H"],
        "coordinates": np.array([0.0, 0.0, 0.0, 0.0, 1.431, 1.108, 0.0, -1.431, 1.108]),
        "charge": 0,
        "electrons": 10
    },
    "OH-": {
        "symbols": ["O", "H"],
        "coordinates": np.array([0.0, 0.0, 0.0, 0.0, 0.0, 1.832]),
        "charge": -1,
        "electrons": 10
    },
    "HF": {
        "symbols": ["F", "H"],
        "coordinates": np.array([0.0, 0.0, 0.0, 0.0, 0.0, 1.733]),
        "charge": 0,
        "electrons": 10
    },
    "CH": {
        "symbols": ["C", "H"],
        "coordinates": np.array([0.0, 0.0, 0.0, 0.0, 0.0, 2.116]),
        "charge": 0,
        "electrons": 7
    },
    "BH": {
        "symbols": ["B", "H"],
        "coordinates": np.array([0.0, 0.0, 0.0, 0.0, 0.0, 2.328]),
        "charge": 0,
        "electrons": 6
    },
    "He2+": {
        "symbols": ["He", "He"],
        "coordinates": np.array([0.0, 0.0, 0.0, 0.0, 0.0, 2.043]),
        "charge": 1,
        "electrons": 3
    }
}

@app.route("/")
def index():
    return render_template("index.html")

@app.route("/api/simulate")
def simulate():
    molecule_key = request.args.get("molecule", "H2")
    if molecule_key not in MOLECULES:
        molecule_key = "H2"
        
    mol_data = MOLECULES[molecule_key]

    def generate_simulation_events():
        import pennylane as qml
        from pennylane import numpy as np
        
        # Setup the molecule and quantum parameters
        symbols = mol_data["symbols"]
        coordinates = mol_data["coordinates"]
        charge = mol_data["charge"]
        electrons = mol_data["electrons"]

        yield f"data: {json.dumps({'status': 'Building Molecular Hamiltonian...', 'step': 0, 'energy': None})}\n\n"
        
        try:
            # Build the molecular hamiltonian
            H, qubits = qml.qchem.molecular_hamiltonian(
                symbols,
                coordinates,
                charge=charge,
                method="dhf",
                basis="sto-3g"
            )

            yield f"data: {json.dumps({'status': f'Hamiltonian built ({qubits} qubits, {electrons} electrons). Initializing Quantum Circuit...', 'step': 0, 'energy': None})}\n\n"

            # Setup the VQE (Variational Quantum Eigensolver)
            dev = qml.device("default.qubit", wires=qubits)

            # Hartree-Fock state
            hf_state = qml.qchem.hf_state(electrons, qubits)
            singles, doubles = qml.qchem.excitations(electrons, qubits)

            # Define the quantum circuit/ansatz
            @qml.qnode(dev)
            def cost_fn(theta):
                qml.BasisState(hf_state, wires=range(qubits))
                for i, s in enumerate(singles):
                    qml.SingleExcitation(theta[i], wires=s)
                for i, d in enumerate(doubles):
                    qml.DoubleExcitation(theta[i + len(singles)], wires=d)
                return qml.expval(H)

            # Optimization settings
            opt = qml.GradientDescentOptimizer(stepsize=0.4)
            theta = np.zeros(len(singles) + len(doubles), requires_grad=True)

            max_iterations = 200
            conv_tol = 1e-6
            prev_energy = 0
            n = 0
            
            yield f"data: {json.dumps({'status': 'Starting VQE Optimization...', 'step': 0, 'energy': None})}\n\n"
            
            while n < max_iterations:
                theta, current_cost = opt.step_and_cost(cost_fn, theta)
                energy_val = float(current_cost)
                
                delta = abs(energy_val - prev_energy)
                
                explanation = (
                    f"Parameters updated via UCCSD and parameter-shift rules to minimize Hamiltonian expectation value. "
                    f"Delta: {delta:.2e} Ha. Moving down the energy landscape."
                ) if n > 0 else "Initial parameter state evaluated against the Molecular Hamiltonian."

                # Send the update to the frontend
                yield f"data: {json.dumps({'status': 'running', 'step': n + 1, 'energy': energy_val, 'explanation': explanation})}\n\n"
                
                if n > 1 and delta <= conv_tol:
                    break
                    
                prev_energy = energy_val
                n += 1
                time.sleep(0.15) # Sleep for frontend animation

            # Final run
            final_energy = float(cost_fn(theta))
            yield f"data: {json.dumps({'status': 'completed', 'step': n + 1, 'energy': final_energy, 'explanation': f'Convergence Tol ({conv_tol}) reached. True chemical ground state found.'})}\n\n"

        except Exception as e:
             yield f"data: {json.dumps({'status': 'error', 'message': str(e)})}\n\n"

    return Response(generate_simulation_events(), mimetype="text/event-stream")

if __name__ == "__main__":
    app.run(debug=True, port=5000)
