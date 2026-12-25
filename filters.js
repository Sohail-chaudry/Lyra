/**
 * This module handles the application of image filters and adjustments.
 */

/**
 * Converts a value from a -100 to 100 range to a -1 to 1 range.
 * @param {number} value The input value from a slider.
 * @returns {number} The converted value.
 */
const sliderValueToFilterRange = (value) => {
    return parseFloat(value) / 100;
};

/**
 * Applies a set of adjustments to a Fabric image object.
 * @param {fabric.Image} image The image to apply filters to.
 * @param {object} settings An object containing adjustment values.
 * @param {number} settings.brightness - From -100 to 100.
 * @param {number} settings.contrast - From -100 to 100.
 * @param {number} settings.saturation - From -100 to 100.
 */
export function applyAdjustments(image, settings) {
    if (!image) return;

    // Reset the filters array, but keep a reference if it's null
    image.filters = image.filters || [];
    image.filters.length = 0;

    // --- Add filters based on settings ---

    // Brightness: -1 to 1
    if (settings.brightness && settings.brightness !== 0) {
        image.filters.push(new fabric.Image.filters.Brightness({
            brightness: sliderValueToFilterRange(settings.brightness)
        }));
    }

    // Contrast: -1 to 1
    if (settings.contrast && settings.contrast !== 0) {
        image.filters.push(new fabric.Image.filters.Contrast({
            contrast: sliderValueToFilterRange(settings.contrast)
        }));
    }

    // Saturation: -1 to 1
    if (settings.saturation && settings.saturation !== 0) {
        image.filters.push(new fabric.Image.filters.Saturation({
            saturation: sliderValueToFilterRange(settings.saturation)
        }));
    }

    // If there are any filters, apply them.
    if (image.filters.length > 0) {
        image.applyFilters();
    }
}
