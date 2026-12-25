/**
 * This module manages the undo/redo history stack for the canvas.
 * It stores both the canvas state and the corresponding adjustment settings.
 */

let historyStack = [];
let historyIndex = -1; // Points to the current state in the stack
const HISTORY_MAX_DEPTH = 50;
let isUndoingOrRedoing = false; // A flag to prevent cycles

/**
 * Pushes a new state entry onto the history stack.
 * @param {object} entry The history entry, containing canvas state and settings.
 */
function push(entry) {
    if (isUndoingOrRedoing) return;

    // Discard 'redo' history if a new change is made after undoing.
    if (historyIndex < historyStack.length - 1) {
        historyStack = historyStack.slice(0, historyIndex + 1);
    }

    historyStack.push(entry);
    historyIndex++;

    // Enforce max history depth
    if (historyStack.length > HISTORY_MAX_DEPTH) {
        historyStack.shift();
        historyIndex--;
    }
}

/**
 * Saves the current canvas and settings state to the history stack.
 * @param {fabric.Canvas} canvas The fabric canvas instance.
 * @param {object} settings The current adjustment settings object.
 */
export function pushState(canvas, settings) {
    const canvasState = canvas.toJSON();
    const lastEntry = historyStack[historyIndex];

    // Throttle by not pushing identical states.
    if (lastEntry && JSON.stringify(canvasState) === JSON.stringify(lastEntry.canvasState)) {
        return;
    }

    push({ canvasState, settings: JSON.parse(JSON.stringify(settings)) }); // Push a deep copy of settings
}

/**
 * Loads a previous state from the history stack into the canvas.
 * @param {fabric.Canvas} canvas The fabric canvas instance.
 * @param {function} onComplete A callback function that receives the settings of the loaded state.
 */
export function undo(canvas, onComplete) {
    if (historyIndex > 0) {
        isUndoingOrRedoing = true;
        historyIndex--;
        const historyEntry = historyStack[historyIndex];
        canvas.loadFromJSON(historyEntry.canvasState, () => {
            canvas.renderAll();
            isUndoingOrRedoing = false;
            if (onComplete) onComplete(historyEntry.settings);
        });
    }
}

/**
 * Loads a future state from the history stack into the canvas.
 * @param {fabric.Canvas} canvas The fabric canvas instance.
 *@param {function} onComplete A callback function that receives the settings of the loaded state.
 */
export function redo(canvas, onComplete) {
    if (historyIndex < historyStack.length - 1) {
        isUndoingOrRedoing = true;
        historyIndex++;
        const historyEntry = historyStack[historyIndex];
        canvas.loadFromJSON(historyEntry.canvasState, () => {
            canvas.renderAll();
            isUndoingOrRedoing = false;
            if (onComplete) onComplete(historyEntry.settings);
        });
    }
}
