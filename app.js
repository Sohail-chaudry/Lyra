import { applyAdjustments } from './filters.js';
import { getPresets, getPresetSettings, saveUserPreset, loadUserPresets } from './presets.js';
import { pushState, undo, redo } from './history.js';
import { initializeModel, removeBackground } from './bg-remover.js';

// --- Debounce Utility ---
function debounce(func, delay) {
    let timeout;
    return function(...args) {
        const context = this;
        clearTimeout(timeout);
        timeout = setTimeout(() => func.apply(context, args), delay);
    };
}

// --- DOM Elements ---
const canvasContainer = document.getElementById('canvas-container');
const mainCanvas = document.getElementById('main-canvas');
const openButton = document.getElementById('open-button');
const fileInput = document.getElementById('fileInput');
const dragDropOverlay = document.getElementById('drag-drop-overlay');
const rightSidebar = document.getElementById('right-sidebar');
const undoButton = document.getElementById('undo-button');
const redoButton = document.getElementById('redo-button');
const leftToolbar = document.getElementById('left-toolbar');
const cropControls = document.getElementById('crop-controls');
const applyCropButton = document.getElementById('apply-crop');
const cancelCropButton = document.getElementById('cancel-crop');
const loadingOverlay = document.getElementById('loading-overlay');
const toastContainer = document.getElementById('toast-container');
const contextualOptionsBar = document.getElementById('contextual-options-bar');
const brushOptionsPanel = document.getElementById('brush-options');
const brushSizeSlider = document.getElementById('brush-size');
const brushColorInput = document.getElementById('brush-color');
const textOptionsPanel = document.getElementById('text-options');
const fontFamilySelect = document.getElementById('font-family');
const fontSizeInput = document.getElementById('font-size');
const textColorInput = document.getElementById('text-color');
const textBoldButton = document.getElementById('text-bold');
const textItalicButton = document.getElementById('text-italic');
const shapeOptionsPanel = document.getElementById('shape-options');
const shapeFillInput = document.getElementById('shape-fill');
const shapeStrokeInput = document.getElementById('shape-stroke');
const shapeStrokeWidthSlider = document.getElementById('shape-stroke-width');

// Export Dialog Elements
const exportButton = document.getElementById('export-button');
const exportDialogOverlay = document.getElementById('export-dialog-overlay');
const closeExportDialogButton = document.getElementById('close-export-dialog');
const confirmExportButton = document.getElementById('confirm-export-button');
const exportFormat = document.getElementById('export-format');
const exportQuality = document.getElementById('export-quality');
const exportTransparent = document.getElementById('export-transparent');


// --- App State ---
let fabricCanvas;
let activeImage;
let originalImageSize = { width: 0, height: 0 };
let activeTool = 'select';
let isCropMode = false;
let cropRect = null;
let adjustmentSettings = {
    brightness: 0,
    contrast: 0,
    saturation: 0,
};

// --- Canvas Initialization ---
function setActiveTool(tool) {
    // Don't do anything if the tool is already active
    if (tool === activeTool) return;

    // --- Exit previous tool's mode ---
    if (activeTool === 'crop') {
        exitCropMode();
    }
    // Deactivate brush mode regardless
    fabricCanvas.isDrawingMode = false;
    contextualOptionsBar.classList.add('hidden');
    brushOptionsPanel.classList.add('hidden');
    textOptionsPanel.classList.add('hidden');
    shapeOptionsPanel.classList.add('hidden');
    fabricCanvas.defaultCursor = 'default';
    fabricCanvas.off('mouse:down', addText); // Remove listener if it exists

    // --- Set new tool ---
    activeTool = tool;

    // Update active class on toolbar
    leftToolbar.querySelectorAll('.tool-button').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.tool === tool);
    });

    // --- Enter new tool's mode ---
    if (tool === 'crop') {
        enterCropMode();
    } else if (tool === 'brush') {
        contextualOptionsBar.classList.remove('hidden');
        brushOptionsPanel.classList.remove('hidden');
        fabricCanvas.isDrawingMode = true;
        // Initialize brush with current settings
        fabricCanvas.freeDrawingBrush.width = parseInt(brushSizeSlider.value, 10);
        fabricCanvas.freeDrawingBrush.color = brushColorInput.value;
    } else if (tool === 'text') {
        contextualOptionsBar.classList.remove('hidden');
        textOptionsPanel.classList.remove('hidden');
        fabricCanvas.defaultCursor = 'text';
        fabricCanvas.on('mouse:down', addText);
    } else if (tool === 'shapes') {
        contextualOptionsBar.classList.remove('hidden');
        shapeOptionsPanel.classList.remove('hidden');
        fabricCanvas.defaultCursor = 'crosshair';
        fabricCanvas.on('mouse:down', addShape);
    } else if (tool === 'eraser') {
        contextualOptionsBar.classList.remove('hidden');
        brushOptionsPanel.classList.remove('hidden'); // Reuse brush options for size
        fabricCanvas.isDrawingMode = true;
    }
}

function addShape(options) {
    if (options.target) return;

    const pointer = fabricCanvas.getPointer(options.e);
    const rect = new fabric.Rect({
        left: pointer.x,
        top: pointer.y,
        width: 100,
        height: 100,
        fill: shapeFillInput.value,
        stroke: shapeStrokeInput.value,
        strokeWidth: parseInt(shapeStrokeWidthSlider.value, 10),
    });
    fabricCanvas.add(rect);
    pushState(fabricCanvas, adjustmentSettings);
    setActiveTool('select');
}

function addText(options) {
    // Check if target is not the canvas itself to avoid adding text on object clicks
    if (options.target) return;

    const pointer = fabricCanvas.getPointer(options.e);
    const text = new fabric.IText('Type here', {
        left: pointer.x,
        top: pointer.y,
        fontFamily: fontFamilySelect.value,
        fontSize: parseInt(fontSizeInput.value, 10),
        fill: textColorInput.value,
        fontWeight: 'normal',
        fontStyle: 'normal',
    });
    fabricCanvas.add(text);
    fabricCanvas.setActiveObject(text);
    pushState(fabricCanvas, adjustmentSettings);

    // Switch back to select tool
    setActiveTool('select');
}

function updateTextOptions(target) {
    if (!target || target.type !== 'i-text') {
        if (activeTool !== 'text') {
            textOptionsPanel.classList.add('hidden');
            if(!brushOptionsPanel.classList.contains('hidden')){
                //do nothing if brush panel is open
            } else {
                contextualOptionsBar.classList.add('hidden');
            }
        }
        return;
    }

    contextualOptionsBar.classList.remove('hidden');
    textOptionsPanel.classList.remove('hidden');

    fontFamilySelect.value = target.fontFamily;
    fontSizeInput.value = target.fontSize;
    textColorInput.value = target.fill;
    textBoldButton.classList.toggle('active', target.fontWeight === 'bold');
    textItalicButton.classList.toggle('active', target.fontStyle === 'italic');
}

function setupTextControls() {
    const updateActiveTextObject = (prop, value) => {
        const activeObject = fabricCanvas.getActiveObject();
        if (activeObject && activeObject.type === 'i-text') {
            activeObject.set(prop, value);
            fabricCanvas.renderAll();
            // object:modified will handle history push
        }
    };

    fontFamilySelect.addEventListener('change', (e) => updateActiveTextObject('fontFamily', e.target.value));
    fontSizeInput.addEventListener('input', (e) => updateActiveTextObject('fontSize', parseInt(e.target.value, 10)));
    textColorInput.addEventListener('input', (e) => updateActiveTextObject('fill', e.target.value));

    textBoldButton.addEventListener('click', () => {
        const activeObject = fabricCanvas.getActiveObject();
        if (activeObject && activeObject.type === 'i-text') {
            const isBold = activeObject.fontWeight === 'bold';
            activeObject.set('fontWeight', isBold ? 'normal' : 'bold');
            textBoldButton.classList.toggle('active', !isBold);
            fabricCanvas.renderAll();
        }
    });

    textItalicButton.addEventListener('click', () => {
        const activeObject = fabricCanvas.getActiveObject();
        if (activeObject && activeObject.type === 'i-text') {
            const isItalic = activeObject.fontStyle === 'italic';
            activeObject.set('fontStyle', isItalic ? 'normal' : 'italic');
            textItalicButton.classList.toggle('active', !isItalic);
            fabricCanvas.renderAll();
        }
    });
}

function updateShapeOptions(target) {
    if (!target || !target.isType('rect', 'circle')) { // Add other shapes later
        if (activeTool !== 'shapes') {
            shapeOptionsPanel.classList.add('hidden');
        }
        return;
    }
    contextualOptionsBar.classList.remove('hidden');
    shapeOptionsPanel.classList.remove('hidden');

    shapeFillInput.value = target.fill;
    shapeStrokeInput.value = target.stroke;
    shapeStrokeWidthSlider.value = target.strokeWidth;
    shapeStrokeWidthSlider.nextElementSibling.textContent = target.strokeWidth;
}

function setupShapesControls() {
    const updateActiveShapeObject = (prop, value) => {
        const activeObject = fabricCanvas.getActiveObject();
        if (activeObject && activeObject.isType('rect', 'circle')) {
            activeObject.set(prop, value);
            fabricCanvas.renderAll();
        }
    };

    shapeFillInput.addEventListener('input', (e) => updateActiveShapeObject('fill', e.target.value));
    shapeStrokeInput.addEventListener('input', (e) => updateActiveShapeObject('stroke', e.target.value));
    shapeStrokeWidthSlider.addEventListener('input', (e) => {
        const value = parseInt(e.target.value, 10);
        updateActiveShapeObject('strokeWidth', value);
        e.target.nextElementSibling.textContent = value;
    });
}

function enterCropMode() {
    if (!activeImage || isCropMode) return;
    isCropMode = true;

    // Show crop controls and lock image
    cropControls.classList.remove('hidden');
    activeImage.selectable = false;
    activeImage.hoverCursor = 'default';

    // Create crop rectangle
    const imageBounds = activeImage.getBoundingRect();
    cropRect = new fabric.Rect({
        left: imageBounds.left + imageBounds.width * 0.1,
        top: imageBounds.top + imageBounds.height * 0.1,
        width: imageBounds.width * 0.8,
        height: imageBounds.height * 0.8,
        fill: 'rgba(0,0,0,0.3)',
        stroke: '#D0BCFF',
        strokeWidth: 2,
        strokeDashArray: [5, 5],
        cornerColor: '#D0BCFF',
        transparentCorners: false,
    });

    fabricCanvas.add(cropRect);
    fabricCanvas.setActiveObject(cropRect);
    fabricCanvas.renderAll();
}

function exitCropMode(applyChanges = false) {
    if (!isCropMode) return;
    isCropMode = false;

    // Hide controls and unlock image
    cropControls.classList.add('hidden');
    if(activeImage) {
      activeImage.selectable = true;
    }

    if (cropRect) {
        if (applyChanges) {
            // The apply logic will be here
        }
        fabricCanvas.remove(cropRect);
        cropRect = null;
    }

    fabricCanvas.renderAll();
}

function applyCrop() {
    if (!cropRect || !activeImage) return;

    // Get the crop rectangle's properties
    const crop = {
        left: cropRect.left,
        top: cropRect.top,
        width: cropRect.getScaledWidth(),
        height: cropRect.getScaledHeight(),
    };

    // Calculate the crop area relative to the image's coordinates
    // This needs to account for the image's own position and scale
    const imgBounds = activeImage.getBoundingRect();

    // Calculate the top-left corner of the crop box relative to the image's top-left corner
    const relativeLeft = crop.left - imgBounds.left;
    const relativeTop = crop.top - imgBounds.top;

    // Convert these canvas-based coordinates to the image's native resolution
    // by figuring out the scale factor
    const scaleFactor = originalImageSize.width / imgBounds.width;

    const finalCropX = relativeLeft * scaleFactor;
    const finalCropY = relativeTop * scaleFactor;
    const finalCropWidth = crop.width * scaleFactor;
    const finalCropHeight = crop.height * scaleFactor;

    // Update the image's properties
    activeImage.set({
        cropX: finalCropX,
        cropY: finalCropY,
        width: finalCropWidth,
        height: finalCropHeight,
    });

    // After cropping, we need to resize and re-center the image object on the canvas
    activeImage.set({
        left: imgBounds.left + relativeLeft,
        top: imgBounds.top + relativeTop,
    });

    fitImageToCanvas();
    pushState(fabricCanvas, adjustmentSettings);
}

function downloadDataURL(dataURL, filename) {
    const link = document.createElement('a');
    link.href = dataURL;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

function exportImage() {
    if (!activeImage) return;

    const format = exportFormat.value;
    const quality = parseInt(exportQuality.value, 10) / 100;
    const scale = parseFloat(document.getElementById('export-scale').value);

    // Calculate multiplier to achieve desired scale from original resolution
    const multiplier = (originalImageSize.width * scale) / activeImage.getScaledWidth();

    const options = {
        format: format,
        quality: quality,
        multiplier: multiplier,
    };

    const originalBackgroundColor = fabricCanvas.backgroundColor;
    if (format === 'jpeg' || (format !== 'jpeg' && !exportTransparent.checked)) {
        fabricCanvas.backgroundColor = '#FFFFFF';
        fabricCanvas.renderAll();
    }

    const dataURL = fabricCanvas.toDataURL(options);

    // Restore background color
    fabricCanvas.backgroundColor = originalBackgroundColor;
    fabricCanvas.renderAll();

    downloadDataURL(dataURL, `edited-image.${format}`);
    exportDialogOverlay.classList.add('hidden');
    showToast(`Exported ${format.toUpperCase()} image.`);
}

function setupExportControls() {
    exportButton.addEventListener('click', () => {
        if (activeImage) {
            exportDialogOverlay.classList.remove('hidden');
        } else {
            showToast("Please open an image first.");
        }
    });

    const closeDialog = () => exportDialogOverlay.classList.add('hidden');
    closeExportDialogButton.addEventListener('click', closeDialog);
    exportDialogOverlay.addEventListener('click', (e) => {
        if (e.target === exportDialogOverlay) {
            closeDialog();
        }
    });

    confirmExportButton.addEventListener('click', exportImage);

    exportFormat.addEventListener('change', () => {
        const qualityOption = document.getElementById('quality-option');
        if (exportFormat.value === 'png') {
            qualityOption.style.display = 'none';
            exportTransparent.disabled = false;
            exportTransparent.checked = true;
        } else {
            qualityOption.style.display = 'flex';
            exportTransparent.disabled = true;
            exportTransparent.checked = false;
        }
    });

    exportQuality.addEventListener('input', (e) => {
        const valueSpan = e.target.nextElementSibling;
        if (valueSpan) valueSpan.textContent = e.target.value;
    });
}


function setupBrushControls() {
    brushSizeSlider.addEventListener('input', (e) => {
        const size = e.target.value;
        fabricCanvas.freeDrawingBrush.width = parseInt(size, 10);
        brushSizeSlider.nextElementSibling.textContent = size;
    });

    brushColorInput.addEventListener('input', (e) => {
        fabricCanvas.freeDrawingBrush.color = e.target.value;
    });
}

function initializeCanvas() {
    fabricCanvas = new fabric.Canvas(mainCanvas, {
        preserveObjectStacking: true,
    });
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    // --- History Event Listeners ---
    fabricCanvas.on('object:modified', () => {
        pushState(fabricCanvas, adjustmentSettings);
    });

    fabricCanvas.on('path:created', (e) => {
        if (activeTool === 'eraser') {
            const eraserPath = e.path;
            const target = fabricCanvas.getActiveObject() || activeImage;

            if (!target) return;

            // Remove the path from canvas, we only use it for clipping
            fabricCanvas.remove(eraserPath);

            if (!target.clipPath) {
                // If no clip path exists, create one
                eraserPath.absolutePositioned = true;
                target.clipPath = eraserPath;
            } else {
                // If a clip path exists, add the new path to it
                // We need to group them.
                if (target.clipPath.type === 'path') {
                    // Convert existing single path to a group
                    const existingPath = target.clipPath;
                    const clipGroup = new fabric.Group([existingPath, eraserPath], {
                        absolutePositioned: true
                    });
                    target.clipPath = clipGroup;
                } else if (target.clipPath.type === 'group') {
                    // Add new path to existing group
                    target.clipPath.addWithUpdate(eraserPath);
                }
            }
            fabricCanvas.renderAll();
        }
        pushState(fabricCanvas, adjustmentSettings);
    });

    fabricCanvas.on({
        'selection:created': (e) => {
            updateTextOptions(e.target);
            updateShapeOptions(e.target);
        },
        'selection:updated': (e) => {
            updateTextOptions(e.target);
            updateShapeOptions(e.target);
        },
        'selection:cleared': () => {
            updateTextOptions(null);
            updateShapeOptions(null);
        }
    });

    undoButton.addEventListener('click', () => {
        undo(fabricCanvas, (restoredSettings) => {
            updateAllSliders(restoredSettings);
        });
    });

    redoButton.addEventListener('click', () => {
        redo(fabricCanvas, (restoredSettings) => {
            updateAllSliders(restoredSettings);
        });
    });

    // --- Tool Selection Listener ---
    leftToolbar.addEventListener('click', async (e) => {
        const button = e.target.closest('.tool-button');
        if (button) {
            const tool = button.dataset.tool;
            if (tool === 'remove-bg') {
                await handleRemoveBackground();
            } else {
                setActiveTool(tool);
            }
        }
    });

    // --- Crop Controls Listeners ---
    applyCropButton.addEventListener('click', () => {
        applyCrop();
        setActiveTool('select');
    });

    cancelCropButton.addEventListener('click', () => {
        exitCropMode();
        setActiveTool('select');
    });
}

function resizeCanvas() {
    const { width, height } = canvasContainer.getBoundingClientRect();
    fabricCanvas.setWidth(width);
    fabricCanvas.setHeight(height);
    fabricCanvas.renderAll();

    // If there's an image, re-center and fit it
    if (activeImage) {
        fitImageToCanvas();
    }
}

// --- Image Loading ---
function loadImage(url) {
    fabric.Image.fromURL(url, (img) => {
        // Store original dimensions
        originalImageSize = { width: img.width, height: img.height };

        // Clear canvas and add new image
        fabricCanvas.clear();
        fabricCanvas.setBackgroundColor('#211F26'); // Match canvas container bg

        activeImage = img;
        fabricCanvas.add(activeImage);
        fitImageToCanvas();

        resetAdjustments();
        pushState(fabricCanvas, adjustmentSettings);

    }, {
        // Needed to load images from other domains if necessary (e.g. URLs)
        crossOrigin: 'anonymous'
    });
}

function fitImageToCanvas() {
    if (!activeImage) return;

    const canvasWidth = fabricCanvas.getWidth();
    const canvasHeight = fabricCanvas.getHeight();
    const imageAspectRatio = activeImage.width / activeImage.height;
    const canvasAspectRatio = canvasWidth / canvasHeight;

    let newWidth, newHeight;

    if (imageAspectRatio > canvasAspectRatio) {
        // Image is wider than canvas
        newWidth = canvasWidth * 0.9; // Add some padding
        newHeight = newWidth / imageAspectRatio;
    } else {
        // Image is taller than or same aspect as canvas
        newHeight = canvasHeight * 0.9; // Add some padding
        newWidth = newHeight * imageAspectRatio;
    }

    activeImage.scaleToWidth(newWidth);
    activeImage.scaleToHeight(newHeight);
    fabricCanvas.centerObject(activeImage);
    fabricCanvas.renderAll();
}

function handleFileSelect(file) {
    if (file && file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onload = (e) => {
            loadImage(e.target.result);
        };
        reader.readAsDataURL(file);
    } else {
        // TODO: Show a toast notification for invalid file type
        console.warn('Invalid file type selected.');
    }
}


// --- Event Listeners ---
openButton.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
        handleFileSelect(e.target.files[0]);
    }
});

// Drag and Drop
canvasContainer.addEventListener('dragenter', (e) => {
    e.preventDefault();
    dragDropOverlay.classList.remove('hidden');
});

canvasContainer.addEventListener('dragleave', (e) => {
    e.preventDefault();
    // Check if the leave target is outside the container
    if (!canvasContainer.contains(e.relatedTarget)) {
        dragDropOverlay.classList.add('hidden');
    }
});

canvasContainer.addEventListener('dragover', (e) => {
    e.preventDefault(); // Necessary to allow drop
});

canvasContainer.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDropOverlay.classList.add('hidden');
    if (e.dataTransfer.files.length > 0) {
        handleFileSelect(e.dataTransfer.files[0]);
    }
});


function resetAdjustments() {
    // Reset state object
    adjustmentSettings = {
        brightness: 0,
        contrast: 0,
        saturation: 0,
    };

    // Reset sliders and their value displays
    rightSidebar.querySelectorAll('input[type="range"]').forEach(slider => {
        slider.value = 0;
        const valueSpan = slider.nextElementSibling;
        if (valueSpan && valueSpan.classList.contains('slider-value')) {
            valueSpan.textContent = '0';
        }
    });

    // Apply the reset to the image if one exists
    if (activeImage) {
        applyAdjustments(activeImage, adjustmentSettings);
        fabricCanvas.renderAll();
    }
}

function handleAdjustmentChange(adjustment, value) {
    if (!activeImage) return;

    adjustmentSettings[adjustment] = value;

    // Debounced application of filters
    const debouncedApply = debounce(() => {
        applyAdjustments(activeImage, adjustmentSettings);
        fabricCanvas.renderAll();
        pushState(fabricCanvas, adjustmentSettings);
    }, 250); // 250ms debounce delay

    debouncedApply();
}

function setupSidebarControls() {
    // Accordion and Preset Button Logic
    rightSidebar.addEventListener('click', (e) => {
        const target = e.target;
        if (target.classList.contains('accordion-header')) {
            const panel = target.closest('.accordion-panel');
            panel.classList.toggle('open');
            const content = panel.querySelector('.accordion-content');
            content.style.display = panel.classList.contains('open') ? 'flex' : 'none';
        }

        if (target.matches('.preset-button')) {
            applyPreset(target.dataset.preset);
        }
    });

    // Slider Logic
    rightSidebar.addEventListener('input', (e) => {
        if (e.target.type === 'range') {
            const adjustment = e.target.id.split('-')[0];
            const value = e.target.value;

            // Update the value display next to the slider
            const valueSpan = e.target.nextElementSibling;
            if (valueSpan && valueSpan.classList.contains('slider-value')) {
                valueSpan.textContent = value;
            }

            handleAdjustmentChange(adjustment, value);
        }
    });
}


function updateAllSliders(settings) {
    // Update the master settings object
    Object.assign(adjustmentSettings, settings);

    // Update the UI sliders to reflect the settings
    for (const [key, value] of Object.entries(settings)) {
        const slider = document.getElementById(`${key}-slider`);
        if (slider) {
            slider.value = value;
            const valueSpan = slider.nextElementSibling;
            if (valueSpan && valueSpan.classList.contains('slider-value')) {
                valueSpan.textContent = value;
            }
        }
    }
}

function applyPreset(presetName) {
    if (!activeImage) return; // TODO: Toast message?

    const settings = getPresetSettings(presetName);
    if (!settings) return;

    updateAllSliders(settings);

    // Apply the adjustments to the image
    applyAdjustments(activeImage, adjustmentSettings);
    fabricCanvas.renderAll();
    pushState(fabricCanvas, adjustmentSettings);
}

function populatePresets() {
    const container = document.getElementById('presets-container');
    container.innerHTML = ''; // Clear existing
    const presets = getPresets();
    for (const name of presets.keys()) {
        const button = document.createElement('button');
        button.textContent = name;
        button.classList.add('preset-button');
        button.dataset.preset = name;
        container.appendChild(button);
    }
}


// --- App Entry Point ---
async function applyAlphaMask(mask) {
    if (!activeImage || !mask) return;

    const originalEl = activeImage.getElement();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    canvas.width = originalEl.naturalWidth;
    canvas.height = originalEl.naturalHeight;

    // Draw original image
    ctx.drawImage(originalEl, 0, 0);
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);

    // The mask from bg-remover should be the same size
    // We apply the mask's grayscale value to the alpha channel of the original image
    for (let i = 0; i < imageData.data.length; i += 4) {
        imageData.data[i + 3] = mask.data[i]; // Use the red channel of the mask as alpha
    }

    ctx.putImageData(imageData, 0, 0);
    const newImageURL = canvas.toDataURL();

    // Create a new fabric.Image with the background removed
    fabric.Image.fromURL(newImageURL, (newImg) => {
        // Match properties of the old image
        newImg.set({
            left: activeImage.left,
            top: activeImage.top,
            scaleX: activeImage.scaleX,
            scaleY: activeImage.scaleY,
            angle: activeImage.angle,
            cropX: activeImage.cropX,
            cropY: activeImage.cropY,
            width: activeImage.width,
            height: activeImage.height,
        });

        fabricCanvas.remove(activeImage);
        fabricCanvas.add(newImg);
        fabricCanvas.setActiveObject(newImg);
        activeImage = newImg;

        pushState(fabricCanvas, adjustmentSettings);
        fabricCanvas.renderAll();
    });
}


async function handleRemoveBackground() {
    if (!activeImage) {
        console.log("Please open an image first.");
        return;
    }

    loadingOverlay.classList.remove('hidden');
    try {
        const mask = await removeBackground(activeImage.getElement());
        if (mask) {
            await applyAlphaMask(mask);
        } else {
            console.error("Background removal failed to produce a mask.");
        }
    } catch (error) {
        console.error("An error occurred during background removal:", error);
    } finally {
        loadingOverlay.classList.add('hidden');
    }
}

function showToast(message) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    toastContainer.appendChild(toast);
    setTimeout(() => {
        toast.remove();
    }, 3000);
}

function setupKeyboardShortcuts() {
    window.addEventListener('keydown', (e) => {
        // Don't trigger shortcuts if user is typing in a text input
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable) {
            return;
        }

        const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
        const isModifier = isMac ? e.metaKey : e.ctrlKey;

        if (isModifier) {
            switch(e.key.toLowerCase()) {
                case 'z':
                    e.preventDefault();
                    if (e.shiftKey) {
                        redoButton.click();
                    } else {
                        undoButton.click();
                    }
                    break;
                case 'y':
                    e.preventDefault();
                    redoButton.click();
                    break;
                case 'o':
                    e.preventDefault();
                    openButton.click();
                    break;
                case 'e':
                    e.preventDefault();
                    exportButton.click();
                    break;
            }
        } else {
             switch(e.key.toLowerCase()) {
                case 'v':
                    setActiveTool('select');
                    break;
                case 'c':
                    setActiveTool('crop');
                    break;
                case 'b':
                     setActiveTool('brush');
                    break;
                case 't':
                    setActiveTool('text');
                    break;
                // TODO: Add zoom shortcuts
            }
        }
    });
}

function setupPresetControls() {
    const savePresetButton = document.getElementById('save-preset-button');
    savePresetButton.addEventListener('click', () => {
        const name = prompt("Enter a name for your preset:");
        if (name) {
            saveUserPreset(name, adjustmentSettings);
            populatePresets();
            showToast(`Preset "${name}" saved.`);
        }
    });
}

document.addEventListener('DOMContentLoaded', () => {
    initializeCanvas();
    setupSidebarControls();
    setupExportControls();
    setupBrushControls();
    setupTextControls();
    setupShapesControls();
    loadUserPresets();
    populatePresets();
    setupPresetControls();
    initializeModel(); // Pre-load the AI model
    setupKeyboardShortcuts();

    // Initially open the first accordion panel
    const firstPanel = rightSidebar.querySelector('.accordion-panel');
    if(firstPanel) {
        firstPanel.classList.add('open');
        firstPanel.querySelector('.accordion-content').style.display = 'flex';
    }
});
