/**
 * Visualization Module
 * High-DPI (Retina) Canvas rendering for Spatial, Waveform, and Spike Sorting views.
 */

import { VIEW_CONSTANTS, CA1_GEOMETRY, SIMULATION_CONSTANTS, TISSUE_CONSTANTS } from './Constants.js';

function setupHiDPICanvas(canvas) {
    const dpr = window.devicePixelRatio || 1;
    const wrapper = canvas.parentElement;
    const w = Math.max(100, Math.floor(wrapper.clientWidth));
    const h = Math.max(100, Math.floor(wrapper.clientHeight));
    const targetW = Math.floor(w * dpr);
    const targetH = Math.floor(h * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, width: w, height: h };
}

/**
 * Spatial View - CA1 slice, neurons, field potential, and interactive tetrode/reference
 */
export class SpatialView {
    constructor(canvasId, width, height, callbacks = {}) {
        this.canvas = document.getElementById(canvasId);
        this.callbacks = callbacks;

        this.defaultYMin = VIEW_CONSTANTS.SPATIAL_Y_MIN;
        this.defaultYMax = VIEW_CONSTANTS.SPATIAL_Y_MAX;
        this.defaultXRange = VIEW_CONSTANTS.SPATIAL_X_RANGE;

        this.yMin = this.defaultYMin;
        this.yMax = this.defaultYMax;
        this.xRange = this.defaultXRange;
        this.xCenter = (CA1_GEOMETRY.ML_START + CA1_GEOMETRY.ML_END) / 2;

        this.dragMode = null; // 'tetrode' | 'reference' | 'pan'
        this.lastMouse = { x: 0, y: 0 };
        this.tetrodeScreenPos = null;
        this.refScreenPos = null;

        this.resize();
        this.bindInteraction();
    }

    resetView() {
        this.yMin = this.defaultYMin;
        this.yMax = this.defaultYMax;
        this.xRange = this.defaultXRange;
        this.xCenter = (CA1_GEOMETRY.ML_START + CA1_GEOMETRY.ML_END) / 2;
    }

    resize() {
        const res = setupHiDPICanvas(this.canvas);
        this.ctx = res.ctx;
        this.width = res.width;
        this.height = res.height;
    }

    clear() {
        this.ctx.clearRect(0, 0, this.width, this.height);
    }

    toScreen(x, y) {
        const screenX = ((x - this.xCenter) / this.xRange + 0.5) * this.width;
        const normalizedY = (this.yMin - y) / (this.yMin - this.yMax);
        const screenY = normalizedY * this.height;
        return { x: screenX, y: screenY };
    }

    toWorld(screenX, screenY) {
        const x = (screenX / this.width - 0.5) * this.xRange + this.xCenter;
        const normalizedY = screenY / this.height;
        const y = this.yMin - normalizedY * (this.yMin - this.yMax);
        return { x, y };
    }

    pxPerMicronY() {
        return this.height / (this.yMin - this.yMax);
    }

    pxPerMicronX() {
        return this.width / this.xRange;
    }

    bindInteraction() {
        this.canvas.addEventListener('wheel', (e) => {
            e.preventDefault();
            if (e.ctrlKey || e.metaKey) {
                // Zoom
                const zoomFactor = e.deltaY > 0 ? 1.1 : 0.9;
                const worldBefore = this.toWorld(e.offsetX, e.offsetY);
                const ySpan = (this.yMin - this.yMax) * zoomFactor;
                if (ySpan < 300 || ySpan > 3500) return;

                this.xRange *= zoomFactor;
                const yRatio = e.offsetY / this.height;
                this.yMin = worldBefore.y + yRatio * ySpan;
                this.yMax = this.yMin - ySpan;
            } else {
                // Vertical pan
                const range = this.yMin - this.yMax;
                const shift = e.deltaY * (range / 900);
                this.yMin -= shift;
                this.yMax -= shift;
            }
        }, { passive: false });

        this.canvas.addEventListener('mousedown', (e) => {
            const rect = this.canvas.getBoundingClientRect();
            const mx = e.clientX - rect.left;
            const my = e.clientY - rect.top;
            this.lastMouse = { x: mx, y: my };

            if (this.tetrodeScreenPos && Math.hypot(mx - this.tetrodeScreenPos.x, my - this.tetrodeScreenPos.y) < 24) {
                this.dragMode = 'tetrode';
                this.canvas.style.cursor = 'grabbing';
                return;
            }
            if (this.refScreenPos && Math.hypot(mx - this.refScreenPos.x, my - this.refScreenPos.y) < 18) {
                this.dragMode = 'reference';
                this.canvas.style.cursor = 'grabbing';
                return;
            }

            // Check if user clicked a neuron to fire it
            if (this.callbacks.onCanvasClick) {
                const world = this.toWorld(mx, my);
                this.callbacks.onCanvasClick(world);
            }

            this.dragMode = 'pan';
            this.canvas.style.cursor = 'move';
        });

        window.addEventListener('mousemove', (e) => {
            const rect = this.canvas.getBoundingClientRect();
            const mx = e.clientX - rect.left;
            const my = e.clientY - rect.top;

            if (!this.dragMode) {
                if (this.tetrodeScreenPos && Math.hypot(mx - this.tetrodeScreenPos.x, my - this.tetrodeScreenPos.y) < 24) {
                    this.canvas.style.cursor = 'grab';
                } else if (this.refScreenPos && Math.hypot(mx - this.refScreenPos.x, my - this.refScreenPos.y) < 18) {
                    this.canvas.style.cursor = 'grab';
                } else {
                    this.canvas.style.cursor = 'crosshair';
                }
                return;
            }

            if (this.dragMode === 'tetrode') {
                const world = this.toWorld(mx, my);
                if (this.callbacks.onTetrodeDrag) {
                    this.callbacks.onTetrodeDrag(world.x, world.y);
                }
            } else if (this.dragMode === 'reference') {
                const world = this.toWorld(mx, my);
                if (this.callbacks.onRefDrag) {
                    this.callbacks.onRefDrag(world.y / 1000);
                }
            } else if (this.dragMode === 'pan') {
                const dx = mx - this.lastMouse.x;
                const dy = my - this.lastMouse.y;
                this.xCenter -= dx / this.pxPerMicronX();
                const yShift = dy / this.pxPerMicronY();
                this.yMin += yShift;
                this.yMax += yShift;
            }

            this.lastMouse = { x: mx, y: my };
        });

        window.addEventListener('mouseup', () => {
            if (this.dragMode) {
                this.dragMode = null;
                this.canvas.style.cursor = 'crosshair';
            }
        });
    }

    drawAnatomyBackground() {
        const ctx = this.ctx;
        const bands = [
            { top: -600, bottom: -1120, label: 'Stratum Oriens', color: 'rgba(68, 138, 255, 0.035)' },
            { top: -1120, bottom: -1280, label: 'Stratum Pyramidale', color: 'rgba(100, 255, 218, 0.065)' },
            { top: -1280, bottom: -1850, label: 'Stratum Radiatum', color: 'rgba(255, 215, 64, 0.03)' }
        ];

        for (const band of bands) {
            const pTop = this.toScreen(this.xCenter, band.top);
            const pBot = this.toScreen(this.xCenter, band.bottom);
            const y0 = Math.max(0, pTop.y);
            const y1 = Math.min(this.height, pBot.y);
            if (y1 > y0) {
                ctx.fillStyle = band.color;
                ctx.fillRect(0, y0, this.width, y1 - y0);

                ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
                ctx.font = '500 11px Inter, sans-serif';
                ctx.textAlign = 'right';
                ctx.fillText(band.label, this.width - 12, y0 + 16);
            }
        }

        // Depth ruler on left edge
        ctx.textAlign = 'left';
        ctx.font = '10px monospace';
        const stepUm = 200;
        const startDepth = Math.ceil(this.yMax / stepUm) * stepUm;
        for (let d = startDepth; d <= this.yMin; d += stepUm) {
            const p = this.toScreen(this.xCenter, d);
            if (p.y < 10 || p.y > this.height - 10) continue;
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(0, p.y);
            ctx.lineTo(10, p.y);
            ctx.stroke();

            ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
            ctx.fillText(`${d} µm`, 14, p.y + 3);
        }
    }

    drawField(physics, neurons, simTime) {
        // Fast field potential rendering: only compute if at least one neuron is spiking
        const hasSpiking = neurons.some(n => n.isSpiking);
        if (!hasSpiking) return;

        const resolution = VIEW_CONSTANTS.FIELD_RESOLUTION;
        const cols = Math.ceil(this.width / resolution);
        const rows = Math.ceil(this.height / resolution);
        const maxV = VIEW_CONSTANTS.FIELD_MAX_VOLTAGE;

        for (let i = 0; i < cols; i++) {
            const sx = i * resolution;
            for (let j = 0; j < rows; j++) {
                const sy = j * resolution;
                const worldPos = this.toWorld(sx + resolution * 0.5, sy + resolution * 0.5);
                const V = physics.calculateCleanPotential(
                    { x: worldPos.x, y: worldPos.y, z: 0 },
                    neurons,
                    simTime,
                    false
                );

                if (Math.abs(V) < 0.002) continue;

                const normV = Math.max(-1, Math.min(1, V / maxV));
                const alpha = Math.abs(normV) * 0.55;
                this.ctx.fillStyle = normV > 0
                    ? `rgba(255, 92, 92, ${alpha})`
                    : `rgba(77, 166, 255, ${alpha})`;
                this.ctx.fillRect(sx, sy, resolution, resolution);
            }
        }
    }

    drawNeurons(neurons) {
        for (const neuron of neurons) {
            this.drawCell(neuron);
        }
    }

    drawCell(neuron) {
        const ctx = this.ctx;
        const soma = this.toScreen(neuron.somaPos.x, neuron.somaPos.y);
        const pxScale = this.pxPerMicronY();

        if (soma.y < -150 || soma.y > this.height + 150) return;

        const isInterneuron = neuron.type === 'interneuron';
        const baseColor = isInterneuron
            ? VIEW_CONSTANTS.COLORS.INTERNEURON_NORMAL
            : VIEW_CONSTANTS.COLORS.PYRAMIDAL_NORMAL;
        const color = neuron.isSpiking ? VIEW_CONSTANTS.COLORS.NEURON_SPIKING : baseColor;

        // Glow ring when spiking
        if (neuron.isSpiking) {
            ctx.save();
            ctx.strokeStyle = 'rgba(255, 224, 102, 0.55)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(soma.x, soma.y, isInterneuron ? 14 : 18, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
        }

        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        if (isInterneuron) {
            // Interneuron: bright cyan circle with crisp white border + multipolar arbor
            const r = Math.max(5, 11 * pxScale);
            ctx.lineWidth = 1.3;
            ctx.beginPath();
            const spread = 45 * pxScale;
            ctx.moveTo(soma.x - spread, soma.y - spread * 0.6);
            ctx.lineTo(soma.x + spread, soma.y + spread * 0.6);
            ctx.moveTo(soma.x + spread, soma.y - spread * 0.6);
            ctx.lineTo(soma.x - spread, soma.y + spread * 0.6);
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(soma.x, soma.y, r, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.5;
            ctx.stroke();
            return;
        }

        // Pyramidal cell: world-scaled soma + apical/basal dendrites
        const s = Math.max(6, 16 * pxScale);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(soma.x, soma.y + s);
        ctx.bezierCurveTo(soma.x - s, soma.y - s * 0.4, soma.x - s * 0.45, soma.y - s, soma.x, soma.y - s);
        ctx.bezierCurveTo(soma.x + s * 0.45, soma.y - s, soma.x + s, soma.y - s * 0.4, soma.x, soma.y + s);
        ctx.fill();

        // Apical dendrite (downward into Stratum Radiatum)
        const apicalEnd = this.toScreen(neuron.apicalPos.x, neuron.apicalPos.y);
        ctx.lineWidth = Math.max(1.5, 2.2 * pxScale);
        ctx.beginPath();
        ctx.moveTo(soma.x, soma.y + s);
        ctx.lineTo(apicalEnd.x, apicalEnd.y);
        ctx.stroke();

        // Tuft & oblique branches
        ctx.lineWidth = 1.1;
        const branchW = 32 * this.pxPerMicronX();
        const tuftDrop = 45 * pxScale;
        ctx.beginPath();
        ctx.moveTo(apicalEnd.x, apicalEnd.y);
        ctx.lineTo(apicalEnd.x - branchW, apicalEnd.y + tuftDrop);
        ctx.moveTo(apicalEnd.x, apicalEnd.y);
        ctx.lineTo(apicalEnd.x + branchW, apicalEnd.y + tuftDrop);
        ctx.stroke();

        // Basal dendrites (upward into Stratum Oriens)
        const basalEnd = this.toScreen(neuron.basalPos.x, neuron.basalPos.y);
        ctx.beginPath();
        ctx.moveTo(soma.x, soma.y - s);
        ctx.lineTo(basalEnd.x - branchW * 0.7, basalEnd.y);
        ctx.moveTo(soma.x, soma.y - s);
        ctx.lineTo(basalEnd.x + branchW * 0.7, basalEnd.y);
        ctx.stroke();
    }

    drawElectrodes(tetrode, reference) {
        const ctx = this.ctx;
        const chColors = VIEW_CONSTANTS.COLORS.CHANNELS;

        // Calculate tetrode center in screen coords
        let cx = 0, cy = 0;
        tetrode.forEach(e => { cx += e.pos.x; cy += e.pos.y; });
        cx /= tetrode.length;
        cy /= tetrode.length;
        const centerScreen = this.toScreen(cx, cy);
        this.tetrodeScreenPos = centerScreen;

        // Draw UnitMatch d10 = 60 µm sensitivity radius
        const d10Px = TISSUE_CONSTANTS.SPATIAL_DECAY_D10 * this.pxPerMicronX();
        ctx.save();
        ctx.strokeStyle = 'rgba(100, 255, 218, 0.25)';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(centerScreen.x, centerScreen.y, d10Px, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // Draw tetrode shaft from top of viewport to center
        ctx.strokeStyle = 'rgba(160, 180, 210, 0.45)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(centerScreen.x, 0);
        ctx.lineTo(centerScreen.x, centerScreen.y);
        ctx.stroke();

        // Draw 4 channel tips with channel colors
        tetrode.forEach((elec, idx) => {
            const pos = this.toScreen(elec.pos.x, elec.pos.y);
            ctx.fillStyle = chColors[idx];
            ctx.beginPath();
            ctx.arc(pos.x, pos.y, 4.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#0f1115';
            ctx.lineWidth = 1;
            ctx.stroke();
        });

        // Tetrode label
        ctx.fillStyle = '#64ffda';
        ctx.font = '600 11px Inter, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('TETRODE (drag)', centerScreen.x + 14, centerScreen.y + 4);

        // Draw reference electrode
        const refPos = this.toScreen(reference.pos.x, reference.pos.y);
        this.refScreenPos = refPos;

        ctx.strokeStyle = 'rgba(255, 209, 102, 0.35)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(refPos.x, 0);
        ctx.lineTo(refPos.x, refPos.y);
        ctx.stroke();

        ctx.fillStyle = VIEW_CONSTANTS.COLORS.REFERENCE;
        ctx.beginPath();
        ctx.arc(refPos.x, refPos.y, 6, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffd166';
        ctx.font = '600 11px Inter, sans-serif';
        ctx.fillText('REF', refPos.x + 10, refPos.y + 4);
    }
}

/**
 * Waveform View - High-resolution multi-channel oscilloscope
 */
export class WaveformView {
    constructor(canvasId) {
        this.canvas = document.getElementById(canvasId);
        this.colors = VIEW_CONSTANTS.COLORS.CHANNELS;
        this.range = VIEW_CONSTANTS.WAVEFORM_DEFAULT_RANGE; // µV
        this.windowMs = VIEW_CONSTANTS.WAVEFORM_DEFAULT_WINDOW_MS;
        this.resize();
    }

    resize() {
        const res = setupHiDPICanvas(this.canvas);
        this.ctx = res.ctx;
        this.width = res.width;
        this.height = res.height;
    }

    setRange(uV) {
        this.range = uV;
    }

    setWindowMs(ms) {
        this.windowMs = ms;
    }

    clear() {
        this.ctx.clearRect(0, 0, this.width, this.height);
    }

    drawTraces(tetrode, thresholdMv = 0.06, filterMode = 'raw') {
        const ctx = this.ctx;
        const numSamples = Math.floor((this.windowMs / 1000) * SIMULATION_CONSTANTS.SAMPLE_RATE);
        const traces = tetrode.map(elec => elec.getRecentTrace(numSamples));
        const len = traces[0].length;
        if (len < 2) return;

        const leftPad = 44;
        const plotW = this.width - leftPad - 8;
        const numRows = VIEW_CONSTANTS.WAVEFORM_ROWS;
        const rowHeight = this.height / numRows;
        const gain = rowHeight / (2 * (this.range / 1000));
        const labels = ['Ch1', 'Ch2', 'Ch3', 'Ch4', 'Mean'];

        // Downsample min-max envelope per pixel column for fast, alias-free rendering
        const pixelCols = Math.max(1, Math.floor(plotW));

        for (let ch = 0; ch < 4; ch++) {
            const rowCenter = ch * rowHeight + rowHeight / 2;

            // Channel label
            ctx.fillStyle = this.colors[ch];
            ctx.font = '600 11px Inter, sans-serif';
            ctx.textAlign = 'left';
            ctx.fillText(labels[ch], 4, rowCenter + 4);

            // Zero line
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(leftPad, rowCenter);
            ctx.lineTo(leftPad + plotW, rowCenter);
            ctx.stroke();

            // Threshold dashed lines (in raw or spike mode)
            if (filterMode !== 'lfp' && thresholdMv > 0) {
                const tOff = thresholdMv * gain;
                if (tOff < rowHeight * 0.48) {
                    ctx.save();
                    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
                    ctx.setLineDash([3, 4]);
                    ctx.beginPath();
                    ctx.moveTo(leftPad, rowCenter - tOff);
                    ctx.lineTo(leftPad + plotW, rowCenter - tOff);
                    ctx.moveTo(leftPad, rowCenter + tOff);
                    ctx.lineTo(leftPad + plotW, rowCenter + tOff);
                    ctx.stroke();
                    ctx.restore();
                }
            }

            // Trace using min/max vertical envelope per pixel so 1.2ms spikes never disappear!
            ctx.strokeStyle = this.colors[ch];
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            const data = traces[ch];
            const samplesPerPx = len / pixelCols;

            for (let px = 0; px < pixelCols; px++) {
                const s0 = Math.floor(px * samplesPerPx);
                const s1 = Math.min(len, Math.max(s0 + 1, Math.floor((px + 1) * samplesPerPx)));
                let minV = data[s0];
                let maxV = data[s0];
                for (let s = s0 + 1; s < s1; s++) {
                    if (data[s] < minV) minV = data[s];
                    if (data[s] > maxV) maxV = data[s];
                }
                const x = leftPad + px;
                const yMin = rowCenter - maxV * gain;
                const yMax = rowCenter - minV * gain;
                if (px === 0) {
                    ctx.moveTo(x, yMin);
                } else {
                    ctx.lineTo(x, yMin);
                }
                if (Math.abs(yMax - yMin) > 0.5) {
                    ctx.lineTo(x, yMax);
                }
            }
            ctx.stroke();
        }

        // Mean trace (row 4)
        const meanCenter = 4 * rowHeight + rowHeight / 2;
        ctx.fillStyle = '#ffffff';
        ctx.font = '600 11px Inter, sans-serif';
        ctx.fillText(labels[4], 4, meanCenter + 4);

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(leftPad, meanCenter);
        ctx.lineTo(leftPad + plotW, meanCenter);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        const samplesPerPx = len / pixelCols;
        for (let px = 0; px < pixelCols; px++) {
            const s0 = Math.floor(px * samplesPerPx);
            const s1 = Math.min(len, Math.max(s0 + 1, Math.floor((px + 1) * samplesPerPx)));
            let minM = Infinity;
            let maxM = -Infinity;
            for (let s = s0; s < s1; s++) {
                const m = (traces[0][s] + traces[1][s] + traces[2][s] + traces[3][s]) * 0.25;
                if (m < minM) minM = m;
                if (m > maxM) maxM = m;
            }
            const x = leftPad + px;
            const y1 = meanCenter - maxM * gain;
            const y2 = meanCenter - minM * gain;
            if (px === 0) ctx.moveTo(x, y1);
            else ctx.lineTo(x, y1);
            if (Math.abs(y2 - y1) > 0.5) ctx.lineTo(x, y2);
        }
        ctx.stroke();

        // Scale bar label
        ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.font = '10px monospace';
        ctx.textAlign = 'right';
        ctx.fillText(`Window: ${this.windowMs} ms | ±${this.range} µV`, this.width - 6, this.height - 4);
    }
}

/**
 * Spike View - 6-pair cluster scatter plots + Aligned Spike Waveforms mode
 */
export class SpikeView {
    constructor(canvasId) {
        this.canvas = document.getElementById(canvasId);
        this.spikes = []; // { amplitudes: [4], waveforms: [4][N], neuronId: number }
        this.maxSpikes = SIMULATION_CONSTANTS.MAX_SPIKE_BUFFER;
        this.range = VIEW_CONSTANTS.CLUSTER_DEFAULT_RANGE;
        this.mode = 'scatter'; // 'scatter' | 'waveforms'
        this.resize();
    }

    resize() {
        const res = setupHiDPICanvas(this.canvas);
        this.ctx = res.ctx;
        this.width = res.width;
        this.height = res.height;
    }

    setRange(uV) {
        this.range = uV;
    }

    setMode(mode) {
        this.mode = mode;
    }

    addSpike(amplitudes, waveforms = null, neuronId = 0) {
        this.spikes.push({ amplitudes, waveforms, neuronId });
        if (this.spikes.length > this.maxSpikes) {
            this.spikes.shift();
        }
    }

    clearSpikes() {
        this.spikes = [];
    }

    clear() {
        this.ctx.clearRect(0, 0, this.width, this.height);
    }

    getClusterColor(neuronId, alpha = 0.82) {
        const palette = VIEW_CONSTANTS.COLORS.CLUSTER_PALETTE;
        const hex = palette[Math.abs(neuronId) % palette.length];
        const r = parseInt(hex.slice(1, 3), 16);
        const g = parseInt(hex.slice(3, 5), 16);
        const b = parseInt(hex.slice(5, 7), 16);
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }

    draw(thresholdMv) {
        if (this.mode === 'waveforms') {
            this.drawAlignedWaveforms();
        } else {
            this.drawScatter(thresholdMv);
        }
    }

    drawScatter(thresholdMv) {
        const ctx = this.ctx;
        const pairs = [
            [0, 1], [0, 2], [0, 3],
            [1, 2], [1, 3], [2, 3]
        ];

        const cols = VIEW_CONSTANTS.CLUSTER_GRID_COLS;
        const rows = VIEW_CONSTANTS.CLUSTER_GRID_ROWS;
        const w = this.width / cols;
        const h = this.height / rows;
        const padding = 6;
        const maxAmpMv = this.range / 1000;
        const showThreshold = thresholdMv && thresholdMv > 0;

        pairs.forEach((pair, index) => {
            const col = index % cols;
            const row = Math.floor(index / cols);
            const x0 = col * w + padding;
            const y0 = row * h + padding;
            const plotW = w - 2 * padding;
            const plotH = h - 2 * padding;

            // Plot background + border
            ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
            ctx.fillRect(x0, y0, plotW, plotH);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
            ctx.lineWidth = 1;
            ctx.strokeRect(x0, y0, plotW, plotH);

            // Threshold lines
            if (showThreshold) {
                const tx = (thresholdMv / maxAmpMv) * plotW;
                const ty = (thresholdMv / maxAmpMv) * plotH;
                ctx.save();
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
                ctx.setLineDash([3, 3]);
                ctx.beginPath();
                if (tx >= 0 && tx <= plotW) {
                    ctx.moveTo(x0 + tx, y0);
                    ctx.lineTo(x0 + tx, y0 + plotH);
                }
                if (ty >= 0 && ty <= plotH) {
                    ctx.moveTo(x0, y0 + plotH - ty);
                    ctx.lineTo(x0 + plotW, y0 + plotH - ty);
                }
                ctx.stroke();
                ctx.restore();
            }

            // Scatter points (cluster-colored by source unit)
            for (const spike of this.spikes) {
                const valX = spike.amplitudes[pair[0]];
                const valY = spike.amplitudes[pair[1]];
                const px = x0 + (valX / maxAmpMv) * plotW;
                const py = y0 + plotH - (valY / maxAmpMv) * plotH;

                if (px >= x0 && px <= x0 + plotW && py >= y0 && py <= y0 + plotH) {
                    ctx.fillStyle = this.getClusterColor(spike.neuronId, 0.85);
                    ctx.beginPath();
                    ctx.arc(px, py, VIEW_CONSTANTS.CLUSTER_POINT_RADIUS, 0, Math.PI * 2);
                    ctx.fill();
                }
            }

            // Subplot label
            ctx.fillStyle = 'rgba(230, 241, 255, 0.65)';
            ctx.font = '500 10px Inter, sans-serif';
            ctx.textAlign = 'left';
            ctx.fillText(`Ch${pair[0] + 1} vs Ch${pair[1] + 1}`, x0 + 6, y0 + 14);
        });
    }

    drawAlignedWaveforms() {
        const ctx = this.ctx;
        const cols = 4;
        const w = this.width / cols;
        const padding = 8;
        const maxAmpMv = this.range / 1000;
        const chColors = VIEW_CONSTANTS.COLORS.CHANNELS;
        const recent = this.spikes.slice(-80); // Last 80 spikes for crisp overlay

        for (let ch = 0; ch < 4; ch++) {
            const x0 = ch * w + padding;
            const y0 = padding;
            const plotW = w - 2 * padding;
            const plotH = this.height - 2 * padding;
            const midY = y0 + plotH / 2;

            ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
            ctx.fillRect(x0, y0, plotW, plotH);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
            ctx.strokeRect(x0, y0, plotW, plotH);

            // Zero line
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
            ctx.beginPath();
            ctx.moveTo(x0, midY);
            ctx.lineTo(x0 + plotW, midY);
            ctx.stroke();

            for (const spike of recent) {
                if (!spike.waveforms || !spike.waveforms[ch]) continue;
                const wf = spike.waveforms[ch];
                ctx.strokeStyle = this.getClusterColor(spike.neuronId, 0.45);
                ctx.lineWidth = 1.1;
                ctx.beginPath();
                for (let i = 0; i < wf.length; i++) {
                    const px = x0 + (i / (wf.length - 1)) * plotW;
                    const py = midY - (wf[i] / maxAmpMv) * (plotH * 0.48);
                    const clampedY = Math.max(y0, Math.min(y0 + plotH, py));
                    if (i === 0) ctx.moveTo(px, clampedY);
                    else ctx.lineTo(px, clampedY);
                }
                ctx.stroke();
            }

            ctx.fillStyle = chColors[ch];
            ctx.font = '600 11px Inter, sans-serif';
            ctx.textAlign = 'left';
            ctx.fillText(`Ch${ch + 1} (1.8 ms)`, x0 + 6, y0 + 16);
        }
    }
}
