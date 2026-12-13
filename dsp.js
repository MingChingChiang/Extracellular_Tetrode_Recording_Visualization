/**
 * Digital Signal Processing Module
 * Implements true cascaded Butterworth IIR filters (Low-Pass + High-Pass biquads),
 * 1/f pink noise + Gaussian thermal noise, and multi-channel spike detection.
 */

import { DSP_CONSTANTS } from './Constants.js';

export class DSP {
    /**
     * Generate Gaussian noise using Box-Muller transform
     * @param {number} amplitude - Standard deviation
     * @returns {number}
     */
    static generateNoise(amplitude) {
        if (amplitude <= 0) return 0;
        const u1 = Math.max(1e-12, Math.random());
        const u2 = Math.random();
        return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2) * amplitude;
    }

    static calculateMedian(arr) {
        if (arr.length === 0) return 0;
        const sorted = [...arr].sort((a, b) => a - b);
        const mid = Math.floor(sorted.length / 2);
        return sorted.length % 2 === 0
            ? (sorted[mid - 1] + sorted[mid]) / 2
            : sorted[mid];
    }

    static calculateNoiseThreshold(signal, factor = DSP_CONSTANTS.SPIKE_THRESHOLD_FACTOR) {
        const absSignal = signal.map(v => Math.abs(v));
        const median = DSP.calculateMedian(absSignal);
        return (factor * median) / DSP_CONSTANTS.MEDIAN_MAD_FACTOR;
    }
}

/**
 * 2nd-Order Biquad Filter (Low-Pass or High-Pass Butterworth, Q = 1/sqrt(2))
 */
class BiquadSection {
    constructor(type, cutoffHz, sampleRate, Q = Math.SQRT1_2) {
        this.x1 = 0; this.x2 = 0;
        this.y1 = 0; this.y2 = 0;
        this.setParams(type, cutoffHz, sampleRate, Q);
    }

    setParams(type, cutoffHz, sampleRate, Q = Math.SQRT1_2) {
        const nyquist = sampleRate * 0.49;
        const fc = Math.max(0.1, Math.min(cutoffHz, nyquist));
        const w0 = (2 * Math.PI * fc) / sampleRate;
        const cosW0 = Math.cos(w0);
        const sinW0 = Math.sin(w0);
        const alpha = sinW0 / (2 * Q);
        const a0 = 1 + alpha;

        if (type === 'lowpass') {
            this.b0 = ((1 - cosW0) / 2) / a0;
            this.b1 = (1 - cosW0) / a0;
            this.b2 = ((1 - cosW0) / 2) / a0;
        } else {
            // highpass
            this.b0 = ((1 + cosW0) / 2) / a0;
            this.b1 = -(1 + cosW0) / a0;
            this.b2 = ((1 + cosW0) / 2) / a0;
        }
        this.a1 = (-2 * cosW0) / a0;
        this.a2 = (1 - alpha) / a0;
    }

    process(x) {
        const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2
            - this.a1 * this.y1 - this.a2 * this.y2;
        this.x2 = this.x1;
        this.x1 = x;
        this.y2 = this.y1;
        this.y1 = y;
        return y;
    }

    reset() {
        this.x1 = this.x2 = this.y1 = this.y2 = 0;
    }
}

/**
 * 4th-Order Butterworth Band-Pass Filter
 * Built by cascading 2nd-order High-Pass and 2nd-order Low-Pass biquads
 * with exact Butterworth Q factors for flat passband and -24 dB/oct roll-off.
 */
export class ButterworthBandPassFilter {
    constructor(lowCutoff, highCutoff, sampleRate) {
        this.fs = sampleRate;
        this.lowCutoff = lowCutoff;
        this.highCutoff = highCutoff;
        this.sections = [];
        this.buildSections();
    }

    buildSections() {
        // 4th-order Butterworth pole Q values: 0.5412 and 1.3066
        const qValues = [0.5411961, 1.3065630];
        this.sections = [
            new BiquadSection('highpass', this.lowCutoff, this.fs, qValues[0]),
            new BiquadSection('highpass', this.lowCutoff, this.fs, qValues[1]),
            new BiquadSection('lowpass', this.highCutoff, this.fs, qValues[0]),
            new BiquadSection('lowpass', this.highCutoff, this.fs, qValues[1])
        ];
    }

    process(sample) {
        let out = sample;
        for (let i = 0; i < this.sections.length; i++) {
            out = this.sections[i].process(out);
        }
        return out;
    }

    reset() {
        this.sections.forEach(s => s.reset());
    }

    setFrequencies(lowCutoff, highCutoff) {
        this.lowCutoff = lowCutoff;
        this.highCutoff = highCutoff;
        this.buildSections();
    }
}

/**
 * Pink (1/f) noise generator using Paul Kellet's 3-pole Voss-McCartney approximation
 * Models realistic neural background / LFP 1/f spectrum.
 */
export class PinkNoiseGenerator {
    constructor() {
        this.b0 = 0;
        this.b1 = 0;
        this.b2 = 0;
    }

    next(amplitude) {
        if (amplitude <= 0) return 0;
        const white = (Math.random() * 2 - 1);
        this.b0 = 0.99765 * this.b0 + white * 0.0990460;
        this.b1 = 0.96300 * this.b1 + white * 0.2965164;
        this.b2 = 0.57000 * this.b2 + white * 1.0526913;
        return (this.b0 + this.b1 + this.b2 + white * 0.1848) * 0.15 * amplitude;
    }
}

/**
 * Multi-Channel Tetrode Spike Detector
 * Triggers when ANY of the 4 channels crosses the threshold and reaches a local extremum,
 * respecting the refractory period.
 */
export class SpikeDetector {
    constructor(sampleRate, numChannels = 4) {
        this.sampleRate = sampleRate;
        this.numChannels = numChannels;
        this.threshold = 0.06; // 60 µV = 0.06 mV
        this.lastSpikeTime = -1;
        this.prevMaxAbs = 0;
        this.prevPrevMaxAbs = 0;
    }

    setThreshold(thresholdMv) {
        this.threshold = thresholdMv;
    }

    /**
     * Detect spike across all 4 tetrode channels simultaneously
     * @param {number[]} samples - Array of 4 channel voltages (mV)
     * @param {number} time - Current simulation time (s)
     * @returns {boolean}
     */
    detect(samples, time) {
        let maxAbs = 0;
        for (let i = 0; i < samples.length; i++) {
            const a = Math.abs(samples[i]);
            if (a > maxAbs) maxAbs = a;
        }

        const isPeak =
            this.prevMaxAbs >= this.threshold &&
            this.prevMaxAbs >= maxAbs &&
            this.prevMaxAbs > this.prevPrevMaxAbs;

        this.prevPrevMaxAbs = this.prevMaxAbs;
        this.prevMaxAbs = maxAbs;

        if (!isPeak) return false;

        if (time - this.lastSpikeTime < DSP_CONSTANTS.REFRACTORY_PERIOD) {
            return false;
        }

        this.lastSpikeTime = time;
        return true;
    }

    reset() {
        this.lastSpikeTime = -1;
        this.prevMaxAbs = 0;
        this.prevPrevMaxAbs = 0;
    }
}
