/**
 * Constants.js
 * Physiological, physical, and visualization constants for the Tetrode Simulator.
 *
 * References:
 * [1] Harris et al. (2000) J Neurophysiol - Tetrode spike separation accuracy
 * [2] Gold et al. (2006) J Neurophysiol - Origin of extracellular action potentials
 * [3] Henze et al. (2000) J Neurophysiol - Simultaneous intra/extracellular recordings
 * [4] Windolf et al. (2024) Nature Methods - UnitMatch spatial decay
 * [5] Quiroga et al. (2004) Neural Computation - Unsupervised spike detection
 */

// ==================== Neuron Parameters ====================
export const NEURON_CONSTANTS = {
    CA1_PYRAMIDAL: {
        SOMA_DEPTH: -1200,              // µm (stratum pyramidale)
        APICAL_LENGTH: 320,             // µm (towards stratum radiatum / ventral)
        BASAL_LENGTH: 110,              // µm (towards stratum oriens / dorsal)
        POSITION_JITTER: 50,            // µm (cell body depth variability)
        BASE_FIRING_RATE: 5,            // Hz (spontaneous rate)
        SPIKE_DURATION: 0.0012,         // s (1.2 ms trough-to-peak, Harris 2000)
        PEAK_CURRENT: 260000,           // pA (effective dipole current ~260 nA)
        AHP_DURATION: 0.003,            // s (afterhyperpolarization)
        AHP_AMPLITUDE: 0.22             // Ratio to peak (22%)
    },
    CA1_INTERNEURON: {
        SOMA_DEPTH: -1200,              // µm (interspersed in pyramidal layer)
        APICAL_LENGTH: 90,              // µm (compact multipolar morphology)
        BASAL_LENGTH: 60,               // µm
        POSITION_JITTER: 24,            // µm (tightly packed near pyramidal layer)
        BASE_FIRING_RATE: 20,           // Hz (fast-spiking PV+ basket cell)
        SPIKE_DURATION: 0.00045,        // s (0.45 ms, narrow fast spike)
        PEAK_CURRENT: 340000,           // pA (~340 nA)
        AHP_DURATION: 0.0018,           // s (shorter AHP)
        AHP_AMPLITUDE: 0.18             // Ratio to peak
    },
    SPACING: 28,                        // µm (cell spacing along ML axis)
    INTERNEURON_RATIO: 0.2              // 20% interneurons, 80% pyramidal
};

// ==================== Tissue Physics ====================
export const TISSUE_CONSTANTS = {
    CONDUCTIVITY: 0.3,                  // S/m (extracellular medium)
    SPATIAL_DECAY_D10: 60,              // µm (UnitMatch 2024: distance to 10% amplitude)
    MIN_DISTANCE: 10,                   // µm (avoid singularity in 1/r)
    SPATIAL_HASH_CELL_SIZE: 60,         // µm
    SPATIAL_SEARCH_RADIUS: 220          // µm
};

// ==================== CA1 Layer Geometry ====================
export const CA1_GEOMETRY = {
    ML_START: 1000,                     // µm
    ML_END: 1500,                       // µm
    PYRAMIDAL_LAYER: -1200,             // µm (Stratum Pyramidale center)
    ORIENS_TOP: -850,                   // µm (Stratum Oriens upper boundary)
    RADIATUM_BOTTOM: -1750,             // µm (Stratum Radiatum lower boundary)
    SURFACE: 0,                         // µm (Pia surface)
    MAX_DEPTH: -2500                    // µm (Deep boundary)
};

// ==================== Electrode Configuration ====================
export const ELECTRODE_CONSTANTS = {
    TETRODE_SPACING: 14,                // µm (wire separation in diamond pattern)
    TETRODE_DEFAULT_X: 1250,            // µm (center of ML range)
    TETRODE_DEFAULT_Y: -1160,           // µm (near pyramidal layer for immediate signal)
    REFERENCE_X_OFFSET: 220,            // µm (lateral offset from tetrode)
    REFERENCE_DEFAULT_Y: -500,          // µm (default depth in cortex/oriens)
    WIRE_DIAMETER: 12                   // µm
};

// ==================== Simulation Parameters ====================
export const SIMULATION_CONSTANTS = {
    SAMPLE_RATE: 20000,                 // Hz (20 kHz standard ephys sampling)
    DT: 1 / 20000,                      // s (50 µs physics step)
    DEFAULT_SPEED: 0.15,                // 0.15x real-time (lets human eye see spikes & waves)
    TRACE_BUFFER_SECONDS: 1.0,          // 1 second high-res ring buffer (20,000 samples)
    MAX_SPIKE_BUFFER: 300               // Max spikes retained in scatter plot
};

// ==================== Signal Processing ====================
export const DSP_CONSTANTS = {
    LFP_LOW_CUTOFF: 1,                  // Hz
    LFP_HIGH_CUTOFF: 300,               // Hz
    SPIKE_LOW_CUTOFF: 300,              // Hz
    SPIKE_HIGH_CUTOFF: 6000,            // Hz

    SPIKE_THRESHOLD_FACTOR: 4.5,
    MEDIAN_MAD_FACTOR: 0.6745,
    REFRACTORY_PERIOD: 0.002,           // s (2 ms)
    SPIKE_WINDOW_PRE: 12,               // samples before peak (0.6 ms @ 20kHz)
    SPIKE_WINDOW_POST: 24,              // samples after peak (1.2 ms @ 20kHz)
    DEFAULT_NOISE_LEVEL: 35             // µV
};

// ==================== Visualization ====================
export const VIEW_CONSTANTS = {
    SPATIAL_X_RANGE: 680,               // µm (viewport width)
    SPATIAL_Y_MIN: -600,                // µm (default top of view)
    SPATIAL_Y_MAX: -1900,               // µm (default bottom of view)
    FIELD_RESOLUTION: 12,               // CSS pixels per field grid cell
    FIELD_MAX_VOLTAGE: 0.08,            // mV (for heatmap color saturation)

    WAVEFORM_ROWS: 5,                   // Ch1-4 + Mean
    WAVEFORM_DEFAULT_RANGE: 600,        // µV (±600 µV default so spikes are clearly visible)
    WAVEFORM_DEFAULT_WINDOW_MS: 200,    // ms

    CLUSTER_GRID_COLS: 3,
    CLUSTER_GRID_ROWS: 2,
    CLUSTER_POINT_RADIUS: 2.5,
    CLUSTER_DEFAULT_RANGE: 600,         // µV

    COLORS: {
        CHANNELS: ['#ff5c5c', '#4da6ff', '#4ce0a0', '#ffd166'],
        TETRODE: '#64ffda',
        REFERENCE: '#ffd166',
        PYRAMIDAL_NORMAL: 'rgba(226, 234, 248, 0.78)',
        INTERNEURON_NORMAL: 'rgba(0, 229, 255, 0.9)',
        NEURON_SPIKING: '#ffe066',
        CLUSTER_PALETTE: [
            '#64ffda', '#ff6b6b', '#4dabf7', '#ffd43b',
            '#da77f2', '#69db7c', '#ffa94d', '#f783ac'
        ]
    }
};

// ==================== UI Control Ranges ====================
export const UI_RANGES = {
    DEPTH: { MIN: 600, MAX: 2000, DEFAULT: 1160 },
    OFFSET: { MIN: 1000, MAX: 1500, DEFAULT: 1250 },
    REFERENCE: { MIN: -2.0, MAX: 0.0, DEFAULT: -0.5 },   // mm (0 = surface, -2.0 = deep)
    NOISE: { MIN: 0, MAX: 150, DEFAULT: 35 },            // µV
    THRESHOLD: { MIN: 20, MAX: 300, DEFAULT: 60 },       // µV
    FREQUENCY: { MIN: 0.5, MAX: 30, DEFAULT: 5 },        // Hz
    WAVEFORM_RANGE: { MIN: 100, MAX: 5000, DEFAULT: 600 },
    SCATTER_RANGE: { MIN: 100, MAX: 5000, DEFAULT: 600 }
};
