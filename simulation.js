/**
 * Simulation Engine for Extracellular Recording
 * Implements 3-compartment dipole neuron models, CA1 theta LFP,
 * UnitMatch exponential spatial decay, and high-res ring buffers.
 */

import { DSP, PinkNoiseGenerator } from './dsp.js';
import {
    NEURON_CONSTANTS,
    TISSUE_CONSTANTS,
    SIMULATION_CONSTANTS,
    CA1_GEOMETRY,
    DSP_CONSTANTS
} from './Constants.js';

/**
 * Neuron with realistic extracellular dipole spike waveform
 */
export class Neuron {
    constructor(id, x, y, z, type = 'pyramidal') {
        this.id = id;
        this.somaPos = { x, y, z };
        this.type = type;

        const params = type === 'interneuron'
            ? NEURON_CONSTANTS.CA1_INTERNEURON
            : NEURON_CONSTANTS.CA1_PYRAMIDAL;

        // Apical dendrite extends DOWN (ventral / Stratum Radiatum)
        this.apicalPos = { x, y: y - params.APICAL_LENGTH, z };
        // Basal dendrites extend UP (dorsal / Stratum Oriens)
        this.basalPos = { x, y: y + params.BASAL_LENGTH, z };

        this.baseFiringRate = params.BASE_FIRING_RATE;
        this.spikeDuration = params.SPIKE_DURATION;
        this.peakCurrent = params.PEAK_CURRENT; // pA
        this.ahpDuration = params.AHP_DURATION;
        this.ahpAmplitude = params.AHP_AMPLITUDE;

        this.time = 0;
        this.isSpiking = false;
        this.spikeTime = 0;

        // Current sources (nA)
        this.somaCurrent = 0;
        this.apicalCurrent = 0;
        this.basalCurrent = 0;
    }

    update(dt, thetaPhase = 0) {
        this.time += dt;

        // Theta-modulated Poisson firing (neurons fire slightly more at theta trough)
        if (!this.isSpiking) {
            const modulation = 1 + 0.35 * Math.cos(thetaPhase);
            const firingProb = this.baseFiringRate * modulation * dt;
            if (Math.random() < firingProb) {
                this.fire();
            }
        }

        if (this.isSpiking) {
            const tRel = this.time - this.spikeTime;
            const totalDuration = this.spikeDuration + this.ahpDuration;

            if (tRel > totalDuration) {
                this.isSpiking = false;
                this.somaCurrent = 0;
                this.apicalCurrent = 0;
                this.basalCurrent = 0;
            } else {
                this.calculateSpikeCurrent(tRel);
            }
        }
    }

    calculateSpikeCurrent(t) {
        let current = 0;

        if (t < this.spikeDuration) {
            const tau = this.spikeDuration / 2.71828;
            const normT = t / tau;
            current = -this.peakCurrent * normT * Math.exp(1 - normT);
        } else {
            const tAhp = t - this.spikeDuration;
            const tauAhp = this.ahpDuration / 3;
            current = this.peakCurrent * this.ahpAmplitude * Math.exp(-tAhp / tauAhp);
        }

        // Convert pA -> nA; conserve current across dipole compartments
        this.somaCurrent = current / 1000;
        this.apicalCurrent = -this.somaCurrent * 0.7;
        this.basalCurrent = -this.somaCurrent * 0.3;
    }

    fire() {
        this.isSpiking = true;
        this.spikeTime = this.time;
    }
}

/**
 * Recording electrode with full-rate ring buffer
 */
export class Electrode {
    constructor(x, y, z, name) {
        this.pos = { x, y, z };
        this.name = name;
        this.voltage = 0;

        const bufLen = Math.floor(
            SIMULATION_CONSTANTS.SAMPLE_RATE * SIMULATION_CONSTANTS.TRACE_BUFFER_SECONDS
        );
        this.traceBuffer = new Float32Array(bufLen);
        this.traceIndex = 0;
        this.pinkNoise = new PinkNoiseGenerator();
    }

    setPosition(x, y, z) {
        this.pos = { x, y, z };
    }

    recordSample(potentialMv) {
        this.voltage = potentialMv;
        this.traceBuffer[this.traceIndex] = potentialMv;
        this.traceIndex = (this.traceIndex + 1) % this.traceBuffer.length;
    }

    /**
     * Get the most recent N samples (unwrapped, oldest -> newest)
     * @param {number} numSamples
     * @returns {Float32Array}
     */
    getRecentTrace(numSamples) {
        const len = this.traceBuffer.length;
        const count = Math.min(numSamples, len);
        const out = new Float32Array(count);
        let start = this.traceIndex - count;
        if (start < 0) start += len;

        for (let i = 0; i < count; i++) {
            out[i] = this.traceBuffer[(start + i) % len];
        }
        return out;
    }

    /**
     * Extract spike snippet centered around recent peak
     */
    getSpikeWaveform(samplesPre, samplesPost) {
        const len = this.traceBuffer.length;
        let startIdx = this.traceIndex - 1 - samplesPost - samplesPre;
        while (startIdx < 0) startIdx += len;

        const total = samplesPre + samplesPost + 1;
        const waveform = new Float32Array(total);
        for (let i = 0; i < total; i++) {
            waveform[i] = this.traceBuffer[(startIdx + i) % len];
        }
        return waveform;
    }
}

/**
 * Spatial Hash Grid for O(1) nearby-neuron queries
 */
export class SpatialHash {
    constructor(cellSize = TISSUE_CONSTANTS.SPATIAL_HASH_CELL_SIZE) {
        this.cellSize = cellSize;
        this.grid = new Map();
    }

    buildGrid(neurons) {
        this.grid.clear();
        for (const neuron of neurons) {
            const key = this.getKey(neuron.somaPos.x, neuron.somaPos.y);
            if (!this.grid.has(key)) this.grid.set(key, []);
            this.grid.get(key).push(neuron);
        }
    }

    getKey(x, y) {
        return `${Math.floor(x / this.cellSize)},${Math.floor(y / this.cellSize)}`;
    }

    getNearby(point, radius = TISSUE_CONSTANTS.SPATIAL_SEARCH_RADIUS) {
        const nearby = [];
        const cellRadius = Math.ceil(radius / this.cellSize);
        const cx = Math.floor(point.x / this.cellSize);
        const cy = Math.floor(point.y / this.cellSize);

        for (let dx = -cellRadius; dx <= cellRadius; dx++) {
            for (let dy = -cellRadius; dy <= cellRadius; dy++) {
                const list = this.grid.get(`${cx + dx},${cy + dy}`);
                if (list) nearby.push(...list);
            }
        }
        return nearby;
    }
}

/**
 * Volume Conduction Physics Engine + CA1 LFP
 */
export class PhysicsEngine {
    constructor() {
        this.sigma = TISSUE_CONSTANTS.CONDUCTIVITY;
        this.k = 1 / (4 * Math.PI * this.sigma);
        this.spatialDecayLambda = TISSUE_CONSTANTS.SPATIAL_DECAY_D10 / Math.log(10);
        this.noiseLevel = DSP_CONSTANTS.DEFAULT_NOISE_LEVEL; // µV
        this.lfpAmplitudeMv = 0.14; // ~140 µV theta LFP peak in radiatum
        this.thetaFreq = 7.0; // Hz
        this.spatialHash = new SpatialHash();
    }

    /**
     * Depth-dependent CA1 theta LFP (reverses phase across Stratum Pyramidale)
     */
    calculateLFP(point, simTime) {
        const thetaPhase = 2 * Math.PI * this.thetaFreq * simTime;
        // Depth profile: 0 in oriens/surface, reverses across -1200 µm into radiatum
        const relDepth = (CA1_GEOMETRY.PYRAMIDAL_LAYER - point.y) / 250;
        const depthGain = Math.tanh(relDepth);
        return this.lfpAmplitudeMv * depthGain * Math.sin(thetaPhase);
    }

    /**
     * Pure noiseless extracellular potential (used for both electrodes and field heatmap)
     */
    calculateCleanPotential(point, neurons, simTime = 0, includeLFP = true) {
        let totalPotential = includeLFP ? this.calculateLFP(point, simTime) : 0;
        const relevantNeurons = this.spatialHash.getNearby(point);
        const minR = TISSUE_CONSTANTS.MIN_DISTANCE;

        for (let i = 0; i < relevantNeurons.length; i++) {
            const neuron = relevantNeurons[i];
            if (!neuron.isSpiking && neuron.somaCurrent === 0) continue;

            const rSoma = this.distance(point, neuron.somaPos);
            const rApical = this.distance(point, neuron.apicalPos);
            const rBasal = this.distance(point, neuron.basalPos);

            let vSoma = (this.k * neuron.somaCurrent) / Math.max(rSoma, minR);
            let vApical = (this.k * neuron.apicalCurrent) / Math.max(rApical, minR);
            let vBasal = (this.k * neuron.basalCurrent) / Math.max(rBasal, minR);

            vSoma *= Math.exp(-rSoma / this.spatialDecayLambda);
            vApical *= Math.exp(-rApical / this.spatialDecayLambda);
            vBasal *= Math.exp(-rBasal / this.spatialDecayLambda);

            totalPotential += vSoma + vApical + vBasal;
        }

        return totalPotential;
    }

    /**
     * Electrode potential including biological 1/f pink noise + Gaussian thermal noise
     */
    calculateElectrodePotential(electrode, neurons, simTime) {
        let v = this.calculateCleanPotential(electrode.pos, neurons, simTime, true);
        if (this.noiseLevel > 0) {
            const noiseMv = this.noiseLevel / 1000;
            v += DSP.generateNoise(noiseMv * 0.75) + electrode.pinkNoise.next(noiseMv * 0.65);
        }
        return v;
    }

    /**
     * Identify which currently-spiking neuron contributed most to a detected spike
     */
    identifySourceNeuron(point, neurons) {
        const nearby = this.spatialHash.getNearby(point);
        let bestNeuron = null;
        let bestScore = 0;

        for (const n of nearby) {
            if (!n.isSpiking) continue;
            const r = Math.max(this.distance(point, n.somaPos), TISSUE_CONSTANTS.MIN_DISTANCE);
            const score = (Math.abs(n.somaCurrent) / r) * Math.exp(-r / this.spatialDecayLambda);
            if (score > bestScore) {
                bestScore = score;
                bestNeuron = n;
            }
        }
        return bestNeuron;
    }

    distance(p1, p2) {
        const dx = p1.x - p2.x;
        const dy = p1.y - p2.y;
        const dz = p1.z - p2.z;
        return Math.sqrt(dx * dx + dy * dy + dz * dz);
    }

    updateSpatialHash(neurons) {
        this.spatialHash.buildGrid(neurons);
    }
}
