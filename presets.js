/**
 * This module manages Lightroom-style presets.
 */

// A map of default presets with their corresponding adjustment settings.
const defaultPresets = new Map([
    ['B&W', {
        brightness: 0,
        contrast: 10,
        saturation: -100,
    }],
    ['Vintage Pop', {
        brightness: 5,
        contrast: 15,
        saturation: 25,
        // Later, this could include sepia or a color tint
    }],
    ['Cool Tone', {
        brightness: -5,
        contrast: 5,
        saturation: -10,
        // Later, this could include a temperature/tint adjustment
    }],
    ['Reset', {
        brightness: 0,
        contrast: 0,
        saturation: 0,
    }]
]);

const USER_PRESETS_KEY = 'pwp-user-presets';
let userPresets = new Map();

/**
 * Loads user-saved presets from localStorage.
 */
export function loadUserPresets() {
    const saved = localStorage.getItem(USER_PRESETS_KEY);
    if (saved) {
        try {
            const parsed = JSON.parse(saved);
            userPresets = new Map(Object.entries(parsed));
        } catch (e) {
            console.error("Could not parse user presets from localStorage", e);
            userPresets = new Map();
        }
    }
}

/**
 * Returns a map of all available presets (default and user).
 * @returns {Map<string, object>} A map of preset names to settings objects.
 */
export function getPresets() {
    return new Map([...defaultPresets, ...userPresets]);
}

/**
 * Saves a new user preset to localStorage.
 * @param {string} name The name of the preset.
 * @param {object} settings The adjustment settings object.
 */
export function saveUserPreset(name, settings) {
    if (!name) return;
    userPresets.set(name, settings);
    try {
        localStorage.setItem(USER_PRESETS_KEY, JSON.stringify(Object.fromEntries(userPresets)));
    } catch (e) {
        console.error("Could not save user presets to localStorage", e);
    }
}

/**
 * Retrieves the settings for a specific preset.
 * @param {string} name The name of the preset.
 * @returns {object|undefined} The settings object for the preset, or undefined if not found.
 */
export function getPresetSettings(name) {
    return getPresets().get(name);
}

// TODO: Implement functions for saving and deleting user presets from localStorage.
// export function saveUserPreset(name, settings) { ... }
// export function deleteUserPreset(name) { ... }
