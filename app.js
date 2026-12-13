/**
 * Main Application Controller
 * Coordinates 20 kHz physics simulation, Butterworth DSP, multi-channel spike sorting,
 * and interactive High-DPI visualizations.
 */

import { Neuron, Electrode, PhysicsEngine } from './simulation.js';
import { SpatialView, WaveformView, SpikeView } from './view.js';
import { ButterworthBandPassFilter, SpikeDetector } from './dsp.js';
import {
    NEURON_CONSTANTS,
    CA1_GEOMETRY,
    ELECTRODE_CONSTANTS,
    SIMULATION_CONSTANTS,
    DSP_CONSTANTS,
    UI_RANGES
} from './Constants.js';

class App {
    constructor() {
        this.physics = new PhysicsEngine();
        this.neurons = [];
        this.generateNeurons();

        // Tetrode (4 channels in diamond pattern)
        this.tetrodeCenter = {
            x: ELECTRODE_CONSTANTS.TETRODE_DEFAULT_X,
            y: ELECTRODE_CONSTANTS.TETRODE_DEFAULT_Y,
            z: 0
        };
        this.tetrode = [
            new Electrode(0, 0, 0, 'Ch1'),
            new Electrode(0, 0, 0, 'Ch2'),
            new Electrode(0, 0, 0, 'Ch3'),
            new Electrode(0, 0, 0, 'Ch4')
        ];
        this.updateTetrodePosition(
            ELECTRODE_CONSTANTS.TETRODE_DEFAULT_X,
            ELECTRODE_CONSTANTS.TETRODE_DEFAULT_Y
        );

        // Reference electrode
        this.reference = new Electrode(
            ELECTRODE_CONSTANTS.TETRODE_DEFAULT_X + ELECTRODE_CONSTANTS.REFERENCE_X_OFFSET,
            ELECTRODE_CONSTANTS.REFERENCE_DEFAULT_Y,
            0,
            'Ref'
        );

        // Simulation timing
        this.isPlaying = true;
        this.simSpeed = SIMULATION_CONSTANTS.DEFAULT_SPEED;
        this.simulationTime = 0;
        this.sampleRate = SIMULATION_CONSTANTS.SAMPLE_RATE;
        this.dt = SIMULATION_CONSTANTS.DT;

        // Signal processing (default to spike band so spikes & clusters pop immediately)
        this.filterMode = 'spike';
        this.filters = this.tetrode.map(() =>
            new ButterworthBandPassFilter(
                DSP_CONSTANTS.SPIKE_LOW_CUTOFF,
                DSP_CONSTANTS.SPIKE_HIGH_CUTOFF,
                this.sampleRate
            )
        );

        // Multi-channel spike detection + post-peak capture queue
        this.spikeDetector = new SpikeDetector(this.sampleRate, 4);
        this.pendingSpikes = [];
        this.totalSpikeCount = 0;
        this.showField = true;

        // Initialize Views
        this.spatialView = new SpatialView(
            'spatial-canvas',
            0,
            0,
            {
                onTetrodeDrag: (x, y) => this.handleCanvasTetrodeDrag(x, y),
                onRefDrag: (yMm) => this.handleCanvasRefDrag(yMm),
                onCanvasClick: (world) => this.handleCanvasNeuronClick(world)
            }
        );
        this.waveformView = new WaveformView('waveform-canvas');
        this.spikeView = new SpikeView('scatter-canvas');

        this.bindControls();
        this.setupResizeHandling();

        this.lastTime = performance.now();
        this.animate();
    }

    setupResizeHandling() {
        const handleResize = () => {
            this.spatialView.resize();
            this.waveformView.resize();
            this.spikeView.resize();
        };

        window.addEventListener('resize', handleResize);
        if (typeof ResizeObserver !== 'undefined') {
            const ro = new ResizeObserver(() => requestAnimationFrame(handleResize));
            document.querySelectorAll('.canvas-wrapper').forEach(el => ro.observe(el));
        }
    }

    generateNeurons() {
        this.neurons = [];
        const mlStart = CA1_GEOMETRY.ML_START;
        const mlEnd = CA1_GEOMETRY.ML_END;
        const spacing = NEURON_CONSTANTS.SPACING;
        const count = Math.floor((mlEnd - mlStart) / spacing);

        for (let i = 0; i < count; i++) {
            const x = mlStart + i * spacing + spacing / 2;
            const type = Math.random() < NEURON_CONSTANTS.INTERNEURON_RATIO
                ? 'interneuron'
                : 'pyramidal';

            const params = type === 'interneuron'
                ? NEURON_CONSTANTS.CA1_INTERNEURON
                : NEURON_CONSTANTS.CA1_PYRAMIDAL;

            const y = params.SOMA_DEPTH + (Math.random() - 0.5) * params.POSITION_JITTER;
            this.neurons.push(new Neuron(i, x, y, 0, type));
        }

        this.physics.updateSpatialHash(this.neurons);
    }

    updateTetrodePosition(newOffset, newDepth) {
        if (newOffset !== null) this.tetrodeCenter.x = newOffset;
        if (newDepth !== null) this.tetrodeCenter.y = newDepth;

        const cx = this.tetrodeCenter.x;
        const cy = this.tetrodeCenter.y;
        const d = ELECTRODE_CONSTANTS.TETRODE_SPACING;

        const offsets = [
            { x: 0, y: d },   // Ch1: Dorsal
            { x: d, y: 0 },   // Ch2: Right
            { x: 0, y: -d },  // Ch3: Ventral
            { x: -d, y: 0 }   // Ch4: Left
        ];

        this.tetrode.forEach((elec, i) => {
            elec.setPosition(cx + offsets[i].x, cy + offsets[i].y, 0);
        });
    }

    handleCanvasTetrodeDrag(x, y) {
        const clampedX = Math.max(UI_RANGES.OFFSET.MIN, Math.min(UI_RANGES.OFFSET.MAX, x));
        const clampedDepth = Math.max(-UI_RANGES.DEPTH.MAX, Math.min(-UI_RANGES.DEPTH.MIN, y));

        this.updateTetrodePosition(clampedX, clampedDepth);

        const depthSlider = document.getElementById('depth-slider');
        const depthValue = document.getElementById('depth-value');
        const offsetSlider = document.getElementById('offset-slider');
        const offsetValue = document.getElementById('offset-value');

        if (depthSlider) depthSlider.value = Math.round(-clampedDepth);
        if (depthValue) depthValue.textContent = Math.round(clampedDepth);
        if (offsetSlider) offsetSlider.value = Math.round(clampedX);
        if (offsetValue) offsetValue.textContent = Math.round(clampedX);
    }

    handleCanvasRefDrag(yMm) {
        const clampedMm = Math.max(UI_RANGES.REFERENCE.MIN, Math.min(UI_RANGES.REFERENCE.MAX, yMm));
        this.reference.setPosition(
            this.tetrodeCenter.x + ELECTRODE_CONSTANTS.REFERENCE_X_OFFSET,
            clampedMm * 1000,
            0
        );

        const refSlider = document.getElementById('ref-slider');
        const refValue = document.getElementById('ref-value');
        if (refSlider) refSlider.value = clampedMm.toFixed(2);
        if (refValue) refValue.textContent = clampedMm.toFixed(1);
    }

    handleCanvasNeuronClick(world) {
        let closest = null;
        let minDist = 35; // µm click radius
        for (const n of this.neurons) {
            const d = Math.hypot(world.x - n.somaPos.x, world.y - n.somaPos.y);
            if (d < minDist) {
                minDist = d;
                closest = n;
            }
        }
        if (closest) {
            closest.fire();
        }
    }

    processSpikeDetection(voltages) {
        // Advance pending spike countdowns so we capture full post-peak waveforms
        for (let i = this.pendingSpikes.length - 1; i >= 0; i--) {
            const pending = this.pendingSpikes[i];
            pending.countdown--;
            if (pending.countdown <= 0) {
                const waveforms = this.tetrode.map(ch =>
                    ch.getSpikeWaveform(
                        DSP_CONSTANTS.SPIKE_WINDOW_PRE,
                        DSP_CONSTANTS.SPIKE_WINDOW_POST
                    )
                );
                const amplitudes = waveforms.map(wf => {
                    let maxAbs = 0;
                    for (let k = 0; k < wf.length; k++) {
                        const a = Math.abs(wf[k]);
                        if (a > maxAbs) maxAbs = a;
                    }
                    return maxAbs;
                });

                this.spikeView.addSpike(amplitudes, waveforms, pending.neuronId);
                this.totalSpikeCount++;
                const countEl = document.getElementById('spike-count');
                if (countEl) countEl.textContent = this.totalSpikeCount;

                this.pendingSpikes.splice(i, 1);
            }
        }

        // Detect new spike across all 4 channels
        if (this.spikeDetector.detect(voltages, this.simulationTime)) {
            const sourceNeuron = this.physics.identifySourceNeuron(this.tetrodeCenter, this.neurons);
            this.pendingSpikes.push({
                countdown: DSP_CONSTANTS.SPIKE_WINDOW_POST,
                neuronId: sourceNeuron ? sourceNeuron.id : 0
            });
        }
    }

    refreshClusters() {
        this.generateNeurons();
        this.spikeView.clearSpikes();
        this.pendingSpikes = [];
        this.totalSpikeCount = 0;
        this.spikeDetector.reset();
        const countEl = document.getElementById('spike-count');
        if (countEl) countEl.textContent = '0';
    }

    bindControls() {
        // Play/Pause
        const playBtn = document.getElementById('play-pause-btn');
        playBtn.addEventListener('click', () => {
            this.isPlaying = !this.isPlaying;
            playBtn.innerHTML = this.isPlaying
                ? '<span class="icon">⏸</span> Pause'
                : '<span class="icon">▶</span> Resume';
            playBtn.classList.toggle('paused', !this.isPlaying);
        });

        // Simulation Speed Segmented Control
        const speedControl = document.getElementById('speed-control');
        speedControl?.addEventListener('click', (e) => {
            const btn = e.target.closest('.seg-btn');
            if (!btn) return;
            speedControl.querySelectorAll('.seg-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            this.simSpeed = parseFloat(btn.dataset.speed);
        });

        // Reset Camera View
        document.getElementById('reset-view-btn')?.addEventListener('click', () => {
            this.spatialView.resetView();
        });

        // Refresh Clusters & Hotkey 'C'
        document.getElementById('refresh-clusters-btn')?.addEventListener('click', () => {
            this.refreshClusters();
        });
        window.addEventListener('keydown', (e) => {
            if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
            if (e.key.toLowerCase() === 'c') {
                this.refreshClusters();
            } else if (e.key === ' ') {
                e.preventDefault();
                playBtn.click();
            }
        });

        // Trigger Population Burst
        document.getElementById('burst-btn')?.addEventListener('click', () => {
            const count = Math.min(8, this.neurons.length);
            for (let i = 0; i < count; i++) {
                const idx = Math.floor(Math.random() * this.neurons.length);
                this.neurons[idx].fire();
            }
        });

        // Waveform Range & Time Window
        const waveRangeInput = document.getElementById('waveform-range');
        waveRangeInput?.addEventListener('input', (e) => {
            const v = parseFloat(e.target.value);
            if (v > 0) this.waveformView.setRange(v);
        });

        const windowControl = document.getElementById('window-control');
        windowControl?.addEventListener('click', (e) => {
            const btn = e.target.closest('.seg-btn');
            if (!btn) return;
            windowControl.querySelectorAll('.seg-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            this.waveformView.setWindowMs(parseFloat(btn.dataset.window));
        });

        // Spike Sorting Mode & Range
        const sortModeControl = document.getElementById('sort-mode-control');
        sortModeControl?.addEventListener('click', (e) => {
            const btn = e.target.closest('.seg-btn');
            if (!btn) return;
            sortModeControl.querySelectorAll('.seg-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            this.spikeView.setMode(btn.dataset.mode);
        });

        const scatterRangeInput = document.getElementById('scatter-range');
        scatterRangeInput?.addEventListener('input', (e) => {
            const v = parseFloat(e.target.value);
            if (v > 0) this.spikeView.setRange(v);
        });

        // Depth Slider
        const depthSlider = document.getElementById('depth-slider');
        const depthValue = document.getElementById('depth-value');
        depthSlider.addEventListener('input', (e) => {
            const depth = -parseFloat(e.target.value);
            depthValue.textContent = depth;
            this.updateTetrodePosition(null, depth);
        });

        // Offset Slider
        const offsetSlider = document.getElementById('offset-slider');
        const offsetValue = document.getElementById('offset-value');
        offsetSlider.addEventListener('input', (e) => {
            const offset = parseFloat(e.target.value);
            offsetValue.textContent = offset;
            this.updateTetrodePosition(offset, null);
        });

        // Reference Slider
        const refSlider = document.getElementById('ref-slider');
        const refValue = document.getElementById('ref-value');
        refSlider.addEventListener('input', (e) => {
            const distMm = parseFloat(e.target.value);
            refValue.textContent = distMm.toFixed(1);
            this.reference.setPosition(
                this.tetrodeCenter.x + ELECTRODE_CONSTANTS.REFERENCE_X_OFFSET,
                distMm * 1000,
                0
            );
        });

        // Noise Slider
        const noiseSlider = document.getElementById('noise-slider');
        const noiseValue = document.getElementById('noise-value');
        noiseSlider.addEventListener('input', (e) => {
            const val = parseInt(e.target.value, 10);
            this.physics.noiseLevel = val;
            noiseValue.textContent = val;
        });

        // Threshold Slider
        const threshSlider = document.getElementById('threshold-slider');
        const threshValue = document.getElementById('threshold-value');
        threshSlider.addEventListener('input', (e) => {
            const val = parseInt(e.target.value, 10);
            this.spikeDetector.setThreshold(val / 1000);
            threshValue.textContent = val;
        });

        // Filter Mode Selector
        const filterSelect = document.getElementById('filter-select');
        filterSelect.addEventListener('change', (e) => {
            this.filterMode = e.target.value;
            if (this.filterMode === 'lfp') {
                this.filters.forEach(f => f.setFrequencies(DSP_CONSTANTS.LFP_LOW_CUTOFF, DSP_CONSTANTS.LFP_HIGH_CUTOFF));
            } else if (this.filterMode === 'spike') {
                this.filters.forEach(f => f.setFrequencies(DSP_CONSTANTS.SPIKE_LOW_CUTOFF, DSP_CONSTANTS.SPIKE_HIGH_CUTOFF));
            } else {
                this.filters.forEach(f => f.reset());
            }
        });

        // Show Field Checkbox
        document.getElementById('show-field')?.addEventListener('change', (e) => {
            this.showField = e.target.checked;
        });

        // Firing Rate Slider
        const freqSlider = document.getElementById('freq-slider');
        const freqValue = document.getElementById('freq-value');
        freqSlider.addEventListener('input', (e) => {
            const freq = parseFloat(e.target.value);
            freqValue.textContent = freq.toFixed(1);
            this.neurons.forEach(n => {
                if (n.type !== 'interneuron') {
                    n.baseFiringRate = freq;
                }
            });
        });
    }

    animate() {
        const now = performance.now();
        const frameDt = Math.min(0.05, (now - this.lastTime) / 1000);
        this.lastTime = now;

        if (this.isPlaying) {
            const steps = Math.max(1, Math.round(frameDt * this.simSpeed * this.sampleRate));

            for (let step = 0; step < steps; step++) {
                this.simulationTime += this.dt;
                const thetaPhase = 2 * Math.PI * this.physics.thetaFreq * this.simulationTime;

                for (let i = 0; i < this.neurons.length; i++) {
                    this.neurons[i].update(this.dt, thetaPhase);
                }

                const refPotential = this.physics.calculateElectrodePotential(
                    this.reference,
                    this.neurons,
                    this.simulationTime
                );

                const voltages = new Array(4);
                for (let ch = 0; ch < 4; ch++) {
                    const elec = this.tetrode[ch];
                    const potential = this.physics.calculateElectrodePotential(
                        elec,
                        this.neurons,
                        this.simulationTime
                    );

                    let signal = potential - refPotential;
                    if (this.filterMode !== 'raw') {
                        signal = this.filters[ch].process(signal);
                    }

                    elec.recordSample(signal);
                    voltages[ch] = signal;
                }

                this.processSpikeDetection(voltages);
            }
        }

        this.render();
        requestAnimationFrame(() => this.animate());
    }

    render() {
        this.spatialView.clear();
        this.spatialView.drawAnatomyBackground();
        if (this.showField) {
            this.spatialView.drawField(this.physics, this.neurons, this.simulationTime);
        }
        this.spatialView.drawNeurons(this.neurons);
        this.spatialView.drawElectrodes(this.tetrode, this.reference);

        this.waveformView.clear();
        this.waveformView.drawTraces(this.tetrode, this.spikeDetector.threshold, this.filterMode);

        this.spikeView.clear();
        this.spikeView.draw(this.spikeDetector.threshold);
    }
}

window.addEventListener('DOMContentLoaded', () => {
    new App();
});
