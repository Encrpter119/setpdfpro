/**
 * SetPDF Pro — Advanced Image to PDF Converter
 * Modular ES6 Architecture
 * Made with love by M Suhaib
 */

// ============================================
// Theme Manager
// ============================================
class ThemeManager {
    constructor() {
        this.btn = document.getElementById('theme-btn');
        this.current = localStorage.getItem('setpdf-theme') || 'light';
        this._apply(this.current);
        this.btn.addEventListener('click', () => this.toggle());
    }

    toggle() {
        this.current = this.current === 'light' ? 'dark' : 'light';
        localStorage.setItem('setpdf-theme', this.current);
        this._apply(this.current);
    }

    _apply(theme) {
        this.current = theme;
        document.body.setAttribute('data-theme', theme);
        const icon = this.btn.querySelector('i');
        icon.setAttribute('data-lucide', theme === 'dark' ? 'sun' : 'moon');
        lucide.createIcons();
    }
}

// ============================================
// Toast Notification System
// ============================================
class ToastManager {
    constructor() {
        this.container = document.getElementById('toast-container');
    }

    show(message, type = 'info') {
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        const iconName = type === 'success' ? 'check-circle' : type === 'error' ? 'alert-triangle' : 'info';
        toast.innerHTML = `<i data-lucide="${iconName}"></i> <span>${message}</span>`;
        this.container.appendChild(toast);
        lucide.createIcons();

        setTimeout(() => {
            toast.style.transition = 'opacity 0.3s';
            toast.style.opacity = '0';
            setTimeout(() => toast.remove(), 350);
        }, 3500);
    }
}

// ============================================
// Undo / Redo Manager
// ============================================
class HistoryManager {
    constructor(onRestore) {
        this.undoStack = [];
        this.redoStack = [];
        this.onRestore = onRestore;
        this.undoBtn = document.getElementById('undo-btn');
        this.redoBtn = document.getElementById('redo-btn');

        this.undoBtn.addEventListener('click', () => this.undo());
        this.redoBtn.addEventListener('click', () => this.redo());

        window.addEventListener('keydown', (e) => {
            if (e.ctrlKey && e.key === 'z') { e.preventDefault(); this.undo(); }
            if (e.ctrlKey && e.key === 'y') { e.preventDefault(); this.redo(); }
        });
    }

    /** Save a snapshot before making changes */
    push(stateSnapshot) {
        this.undoStack.push(stateSnapshot);
        this.redoStack = [];
        if (this.undoStack.length > 30) this.undoStack.shift(); // Limit memory
        this._updateButtons();
    }

    undo() {
        if (!this.undoStack.length) return;
        const current = this.onRestore(null, true); // get current state
        this.redoStack.push(current);
        const prev = this.undoStack.pop();
        this.onRestore(prev);
        this._updateButtons();
    }

    redo() {
        if (!this.redoStack.length) return;
        const current = this.onRestore(null, true);
        this.undoStack.push(current);
        const next = this.redoStack.pop();
        this.onRestore(next);
        this._updateButtons();
    }

    _updateButtons() {
        this.undoBtn.disabled = !this.undoStack.length;
        this.redoBtn.disabled = !this.redoStack.length;
    }
}

// ============================================
// Session Persistence (IndexedDB)
// ============================================
class SessionStore {
    constructor() {
        this.db = null;
    }

    async init() {
        return new Promise((resolve, reject) => {
            const req = indexedDB.open('SetPDFPro', 1);
            req.onupgradeneeded = (e) => {
                e.target.result.createObjectStore('session', { keyPath: 'key' });
            };
            req.onsuccess = (e) => { this.db = e.target.result; resolve(); };
            req.onerror = () => resolve(); // Fail silently
        });
    }

    async save(images) {
        if (!this.db) return;
        const tx = this.db.transaction('session', 'readwrite');
        tx.objectStore('session').put({ key: 'images', data: JSON.stringify(images) });
    }

    async load() {
        if (!this.db) return null;
        return new Promise((resolve) => {
            const tx = this.db.transaction('session', 'readonly');
            const req = tx.objectStore('session').get('images');
            req.onsuccess = () => resolve(req.result ? JSON.parse(req.result.data) : null);
            req.onerror = () => resolve(null);
        });
    }
}

// ============================================
// Image Manager — Core State
// ============================================
class ImageManager {
    constructor() {
        this.images = [];
        // Each image: { id, data, originalData, fileName, rotation, brightness, contrast, grayscale, bgRemoved }
    }

    add(imageObj) {
        this.images.push(imageObj);
    }

    remove(index) {
        this.images.splice(index, 1);
    }

    get(index) {
        return this.images[index];
    }

    reorder(oldIdx, newIdx) {
        const [item] = this.images.splice(oldIdx, 1);
        this.images.splice(newIdx, 0, item);
    }

    get count() { return this.images.length; }

    clear() { this.images = []; }

    serialize() {
        return JSON.stringify(this.images);
    }

    deserialize(json) {
        this.images = JSON.parse(json);
    }

    /** Read a File object and return an image data object */
    static readFile(file) {
        return new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                resolve({
                    id: Date.now() + Math.random(),
                    data: e.target.result,
                    originalData: e.target.result,
                    fileName: file.name,
                    rotation: 0,
                    brightness: 100,
                    contrast: 100,
                    grayscale: false,
                    bgRemoved: false
                });
            };
            reader.readAsDataURL(file);
        });
    }
}

// ============================================
// PDF Generator Engine
// ============================================
class PDFEngine {
    constructor() {
        this.overlay = document.getElementById('progress-overlay');
        this.fill = document.getElementById('progress-fill');
        this.text = document.getElementById('progress-text');
    }

    async generate(images, settings) {
        this._showProgress(true);
        const { jsPDF } = window.jspdf;

        try {
            // Determine first page orientation
            const firstOri = this._getOrientation(images[0], settings.orientation);
            const doc = new jsPDF({
                orientation: firstOri,
                unit: 'mm',
                format: settings.pageSize === 'auto' ? 'a4' : settings.pageSize
            });

            for (let i = 0; i < images.length; i++) {
                const img = images[i];
                const ori = this._getOrientation(img, settings.orientation);

                if (i > 0) doc.addPage(settings.pageSize === 'auto' ? 'a4' : settings.pageSize, ori);

                this._updateProgress(
                    Math.round(((i + 1) / images.length) * 100),
                    `Processing image ${i + 1} of ${images.length}...`
                );

                // Render image to canvas with rotation + filters
                const canvas = await this._renderToCanvas(img, settings.quality);

                const pW = doc.internal.pageSize.getWidth();
                const pH = doc.internal.pageSize.getHeight();
                const m = settings.margins;

                // Fit to page with margins
                const imgRatio = canvas.width / canvas.height;
                const availW = pW - (m * 2);
                const availH = pH - (m * 2);
                let printW, printH;

                if (imgRatio > availW / availH) {
                    printW = availW;
                    printH = printW / imgRatio;
                } else {
                    printH = availH;
                    printW = printH * imgRatio;
                }

                const x = (pW - printW) / 2;
                const y = (pH - printH) / 2;

                const compressed = canvas.toDataURL('image/jpeg', settings.quality);
                doc.addImage(compressed, 'JPEG', x, y, printW, printH, undefined, 'FAST');

                // Watermark
                if (settings.watermark) {
                    doc.saveGraphicsState();
                    doc.setGState(new doc.GState({ opacity: 0.15 }));
                    doc.setTextColor(150, 150, 150);
                    doc.setFontSize(48);
                    doc.text(settings.watermark, pW / 2, pH / 2, { angle: 45, align: 'center' });
                    doc.restoreGraphicsState();
                }

                // Page numbers
                if (settings.pageNumbers) {
                    doc.setFontSize(9);
                    doc.setTextColor(120);
                    doc.text(`Page ${i + 1} of ${images.length}`, pW - m - 5, pH - 8, { align: 'right' });
                }

                // Yield for UI updates
                await new Promise(r => setTimeout(r, 80));
            }

            // Post-process with pdf-lib for metadata
            const pdfBytes = doc.output('arraybuffer');
            const pdfDoc = await PDFLib.PDFDocument.load(pdfBytes);
            pdfDoc.setTitle(settings.fileName);
            pdfDoc.setAuthor('SetPDF Pro');
            pdfDoc.setSubject('Image to PDF Conversion');
            pdfDoc.setCreator('SetPDF Pro by M Suhaib');

            const finalBytes = await pdfDoc.save();

            // Trigger download
            const blob = new Blob([finalBytes], { type: 'application/pdf' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${settings.fileName}.pdf`;
            a.click();
            URL.revokeObjectURL(url);

            this._showProgress(false);
            return true;
        } catch (err) {
            console.error('PDF Generation Error:', err);
            this._showProgress(false);
            throw err;
        }
    }

    /** Render an image object to a canvas, applying rotation and filters */
    async _renderToCanvas(img, quality) {
        const tempImg = new Image();
        await new Promise((resolve) => {
            tempImg.onload = resolve;
            tempImg.src = img.data;
        });

        const isRotated = img.rotation === 90 || img.rotation === 270;
        const w = isRotated ? tempImg.height : tempImg.width;
        const h = isRotated ? tempImg.width : tempImg.height;

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');

        // Apply CSS-like filters via canvas
        let filterStr = `brightness(${img.brightness}%) contrast(${img.contrast}%)`;
        if (img.grayscale) filterStr += ' grayscale(100%)';
        if (img.bgRemoved) filterStr += ' saturate(120%) contrast(110%)';
        ctx.filter = filterStr;

        ctx.translate(w / 2, h / 2);
        ctx.rotate((img.rotation * Math.PI) / 180);
        ctx.drawImage(tempImg, -tempImg.width / 2, -tempImg.height / 2);

        return canvas;
    }

    /** Auto-detect orientation from image aspect ratio */
    _getOrientation(img, setting) {
        if (setting !== 'auto') return setting;
        // Parse image dimensions from data
        const tempImg = new Image();
        tempImg.src = img.data;
        return tempImg.width > tempImg.height ? 'l' : 'p';
    }

    _showProgress(show) {
        this.overlay.style.display = show ? 'flex' : 'none';
        if (show) {
            this.fill.style.width = '0%';
            this.text.textContent = 'Initializing...';
        }
    }

    _updateProgress(percent, message) {
        this.fill.style.width = `${percent}%`;
        this.text.textContent = message;
    }
}

// ============================================
// Application Controller
// ============================================
class App {
    constructor() {
        this.imgManager = new ImageManager();
        this.toast = new ToastManager();
        this.pdfEngine = new PDFEngine();
        this.session = new SessionStore();
        this.cropper = null;
        this.editingIndex = null;
    }

    async init() {
        // Initialize subsystems
        await this.session.init();
        this.theme = new ThemeManager();
        this.history = new HistoryManager((state, justGet) => {
            if (justGet) return this.imgManager.serialize();
            this.imgManager.deserialize(state);
            this._render();
            this._updateStats();
            this.session.save(this.imgManager.images);
            return null;
        });

        this._bindEvents();
        await this._restoreSession();

        // Remove loader
        setTimeout(() => {
            const loader = document.getElementById('loader');
            loader.style.opacity = '0';
            setTimeout(() => loader.remove(), 500);
        }, 600);

        lucide.createIcons();
    }

    // ---- Event Binding ----
    _bindEvents() {
        const dropZone = document.getElementById('drop-zone');
        const fileInput = document.getElementById('file-input');

        // Drag & drop
        ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(evt =>
            dropZone.addEventListener(evt, (e) => e.preventDefault())
        );
        dropZone.addEventListener('dragover', () => dropZone.classList.add('drag-over'));
        dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
        dropZone.addEventListener('drop', (e) => {
            dropZone.classList.remove('drag-over');
            this._handleFiles(e.dataTransfer.files);
        });

        // File input
        fileInput.addEventListener('change', (e) => {
            this._handleFiles(e.target.files);
            e.target.value = ''; // Reset for re-upload
        });

        // Clear all
        document.getElementById('clear-all-btn').addEventListener('click', () => {
            if (!this.imgManager.count) return;
            this.history.push(this.imgManager.serialize());
            this.imgManager.clear();
            this._render();
            this._updateStats();
            this.session.save(this.imgManager.images);
            this.toast.show('All images cleared', 'info');
        });

        // Generate PDF
        document.getElementById('generate-btn').addEventListener('click', () => this._generate());

        // Margin slider label
        document.getElementById('margins').addEventListener('input', (e) => {
            document.getElementById('margin-val').textContent = e.target.value;
        });

        // Compression change updates estimate
        document.getElementById('compression').addEventListener('change', () => this._updateStats());

        // Sortable grid
        new Sortable(document.getElementById('sortable-grid'), {
            animation: 200,
            ghostClass: 'neo-inset',
            onEnd: (evt) => {
                this.imgManager.reorder(evt.oldIndex, evt.newIndex);
                this.session.save(this.imgManager.images);
            }
        });

        // Editor modal buttons
        document.getElementById('close-editor-btn').addEventListener('click', () => this._closeEditor());

        document.getElementById('filter-brightness').addEventListener('input', (e) => {
            document.getElementById('brightness-val').textContent = e.target.value;
            this._updateEditorPreview();
        });

        document.getElementById('filter-contrast').addEventListener('input', (e) => {
            document.getElementById('contrast-val').textContent = e.target.value;
            this._updateEditorPreview();
        });

        document.getElementById('rotate-left-btn').addEventListener('click', () => this._editorRotate(-90));
        document.getElementById('rotate-right-btn').addEventListener('click', () => this._editorRotate(90));

        document.getElementById('grayscale-btn').addEventListener('click', () => {
            if (this.editingIndex === null) return;
            const img = this.imgManager.get(this.editingIndex);
            img.grayscale = !img.grayscale;
            this._updateEditorPreview();
        });

        document.getElementById('bg-filter-btn').addEventListener('click', () => {
            if (this.editingIndex === null) return;
            const img = this.imgManager.get(this.editingIndex);
            img.bgRemoved = !img.bgRemoved;
            this._updateEditorPreview();
            this.toast.show(img.bgRemoved ? 'Background filter applied' : 'Background filter removed', 'info');
        });

        document.getElementById('apply-edits-btn').addEventListener('click', () => this._applyEdits());

        // Contact popup
        const contactModal = document.getElementById('contact-modal');
        document.getElementById('contact-btn').addEventListener('click', () => {
            contactModal.style.display = 'flex';
            lucide.createIcons();
        });
        document.getElementById('close-contact-btn').addEventListener('click', () => {
            contactModal.style.display = 'none';
        });
        contactModal.addEventListener('click', (e) => {
            if (e.target === contactModal) contactModal.style.display = 'none';
        });

        // Login coming-soon popup
        const loginModal = document.getElementById('login-modal');
        document.getElementById('login-btn').addEventListener('click', () => {
            loginModal.style.display = 'flex';
            lucide.createIcons();
        });
        document.getElementById('close-login-btn').addEventListener('click', () => {
            loginModal.style.display = 'none';
        });
        loginModal.addEventListener('click', (e) => {
            if (e.target === loginModal) loginModal.style.display = 'none';
        });
    }

    // ---- File Handling ----
    async _handleFiles(fileList) {
        const validFiles = Array.from(fileList).filter(f =>
            ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(f.type)
        );

        if (!validFiles.length) {
            this.toast.show('No valid images selected (PNG, JPG, WEBP only)', 'error');
            return;
        }

        this.history.push(this.imgManager.serialize());
        this.toast.show(`Loading ${validFiles.length} image(s)...`, 'info');

        for (const file of validFiles) {
            const imgObj = await ImageManager.readFile(file);
            this.imgManager.add(imgObj);
        }

        this._render();
        this._updateStats();
        this.session.save(this.imgManager.images);
        this.toast.show(`${validFiles.length} image(s) added successfully`, 'success');
    }

    // ---- Rendering ----
    _render() {
        const grid = document.getElementById('sortable-grid');
        grid.innerHTML = this.imgManager.images.map((img, idx) => {
            const filterCSS = `brightness(${img.brightness}%) contrast(${img.contrast}%)${img.grayscale ? ' grayscale(1)' : ''}${img.bgRemoved ? ' saturate(1.2) contrast(1.1)' : ''}`;
            return `
                <div class="img-card neo-flat glass" data-id="${img.id}">
                    <img src="${img.data}" alt="${img.fileName}" style="filter: ${filterCSS}; transform: rotate(${img.rotation}deg);" loading="lazy">
                    <div class="card-overlay">
                        <button class="overlay-btn" data-action="edit" data-idx="${idx}" title="Edit"><i data-lucide="edit-3"></i></button>
                        <button class="overlay-btn" data-action="delete" data-idx="${idx}" title="Delete"><i data-lucide="trash"></i></button>
                    </div>
                </div>`;
        }).join('');

        // Attach overlay button events via delegation
        grid.querySelectorAll('.overlay-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const idx = parseInt(btn.dataset.idx);
                if (btn.dataset.action === 'edit') this._openEditor(idx);
                if (btn.dataset.action === 'delete') this._deleteImage(idx);
            });
        });

        lucide.createIcons();
        document.getElementById('generate-btn').disabled = this.imgManager.count === 0;
    }

    _updateStats() {
        document.getElementById('page-count').textContent = `${this.imgManager.count} Page${this.imgManager.count !== 1 ? 's' : ''}`;

        const quality = parseFloat(document.getElementById('compression').value);
        const estKB = Math.round(this.imgManager.count * 180 * quality);
        document.getElementById('est-size').textContent = this.imgManager.count
            ? `Estimated Size: ~${estKB > 1024 ? (estKB / 1024).toFixed(1) + ' MB' : estKB + ' KB'}`
            : 'Estimated Size: —';
    }

    _deleteImage(index) {
        this.history.push(this.imgManager.serialize());
        this.imgManager.remove(index);
        this._render();
        this._updateStats();
        this.session.save(this.imgManager.images);
    }

    // ---- Image Editor ----
    _openEditor(index) {
        this.editingIndex = index;
        const img = this.imgManager.get(index);
        const modal = document.getElementById('editor-modal');
        const preview = document.getElementById('edit-preview');

        // Reset sliders to image state
        document.getElementById('filter-brightness').value = img.brightness;
        document.getElementById('brightness-val').textContent = img.brightness;
        document.getElementById('filter-contrast').value = img.contrast;
        document.getElementById('contrast-val').textContent = img.contrast;

        preview.src = img.originalData;
        modal.style.display = 'flex';

        // Initialize Cropper
        if (this.cropper) this.cropper.destroy();
        this.cropper = new Cropper(preview, {
            aspectRatio: NaN,
            viewMode: 1,
            background: false,
            autoCropArea: 1
        });
    }

    _closeEditor() {
        document.getElementById('editor-modal').style.display = 'none';
        if (this.cropper) { this.cropper.destroy(); this.cropper = null; }
        this.editingIndex = null;
    }

    _editorRotate(degrees) {
        if (this.editingIndex === null) return;
        const img = this.imgManager.get(this.editingIndex);
        img.rotation = (img.rotation + degrees + 360) % 360;
        if (this.cropper) this.cropper.rotateTo(img.rotation);
    }

    _updateEditorPreview() {
        if (this.editingIndex === null) return;
        const img = this.imgManager.get(this.editingIndex);
        const brightness = document.getElementById('filter-brightness').value;
        const contrast = document.getElementById('filter-contrast').value;

        // Apply visual preview on the cropper container image
        const previewEl = document.querySelector('.cropper-canvas img, #edit-preview');
        if (previewEl) {
            let f = `brightness(${brightness}%) contrast(${contrast}%)`;
            if (img.grayscale) f += ' grayscale(100%)';
            if (img.bgRemoved) f += ' saturate(120%) contrast(110%)';
            previewEl.style.filter = f;
        }
    }

    async _applyEdits() {
        if (this.editingIndex === null || !this.cropper) return;

        this.history.push(this.imgManager.serialize());
        const img = this.imgManager.get(this.editingIndex);

        // Get cropped canvas
        const croppedCanvas = this.cropper.getCroppedCanvas();
        if (!croppedCanvas) {
            this.toast.show('Crop area not valid', 'error');
            return;
        }

        // Apply filters to canvas
        const brightness = parseInt(document.getElementById('filter-brightness').value);
        const contrast = parseInt(document.getElementById('filter-contrast').value);

        const finalCanvas = document.createElement('canvas');
        finalCanvas.width = croppedCanvas.width;
        finalCanvas.height = croppedCanvas.height;
        const ctx = finalCanvas.getContext('2d');

        let filterStr = `brightness(${brightness}%) contrast(${contrast}%)`;
        if (img.grayscale) filterStr += ' grayscale(100%)';
        if (img.bgRemoved) filterStr += ' saturate(120%) contrast(110%)';
        ctx.filter = filterStr;
        ctx.drawImage(croppedCanvas, 0, 0);

        // Save processed data
        img.data = finalCanvas.toDataURL('image/jpeg', 0.92);
        img.brightness = brightness;
        img.contrast = contrast;

        this._closeEditor();
        this._render();
        this.session.save(this.imgManager.images);
        this.toast.show('Edits applied successfully', 'success');
    }

    // ---- PDF Generation ----
    async _generate() {
        if (!this.imgManager.count) return;

        const settings = {
            fileName: document.getElementById('pdf-filename').value || 'setpdf-export',
            pageSize: document.getElementById('page-size').value,
            orientation: document.getElementById('orientation').value,
            margins: parseInt(document.getElementById('margins').value),
            quality: parseFloat(document.getElementById('compression').value),
            watermark: document.getElementById('watermark-text').value.trim(),
            pageNumbers: document.getElementById('add-page-numbers').checked,
            password: document.getElementById('pdf-password').value
        };

        const startTime = performance.now();

        try {
            await this.pdfEngine.generate(this.imgManager.images, settings);
            const elapsed = ((performance.now() - startTime) / 1000).toFixed(1);
            this.toast.show(`PDF generated in ${elapsed}s — ${this.imgManager.count} pages`, 'success');
        } catch (err) {
            this.toast.show('Generation failed. Check console for details.', 'error');
        }
    }

    // ---- Session Restore ----
    async _restoreSession() {
        const saved = await this.session.load();
        if (saved && saved.length) {
            this.imgManager.images = saved;
            this._render();
            this._updateStats();
            this.toast.show(`Restored ${saved.length} image(s) from last session`, 'info');
        }
    }
}

// ============================================
// Bootstrap
// ============================================
const app = new App();
window.addEventListener('DOMContentLoaded', () => app.init());
