/**
 * This module handles the AI background removal using ONNX Runtime.
 */

let session;

/**
 * Initializes the ONNX model.
 */
export async function initializeModel() {
    try {
        if (session) return;
        console.log("Loading AI model...");
        const modelPath = './models/u2net-p.onnx';
        session = await ort.InferenceSession.create(modelPath, {
            executionProviders: ['wasm', 'webgl'],
        });
        console.log("AI Model loaded successfully.");
    } catch (e) {
        console.error(`Failed to load the ONNX model: ${e}`);
    }
}

/**
 * Preprocesses the image for the U²Net model.
 * @param {HTMLImageElement} imageElement The image to process.
 * @returns {ort.Tensor} The preprocessed tensor.
 */
function preprocess(imageElement) {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 320;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(imageElement, 0, 0, 320, 320);
    const imageData = ctx.getImageData(0, 0, 320, 320);
    const { data } = imageData;

    const float32Data = new Float32Array(3 * 320 * 320);
    const mean = [0.485, 0.456, 0.406];
    const std = [0.229, 0.224, 0.225];

    for (let i = 0; i < 320 * 320; i++) {
        const r = data[i * 4] / 255;
        const g = data[i * 4 + 1] / 255;
        const b = data[i * 4 + 2] / 255;

        float32Data[i] = (r - mean[0]) / std[0];
        float32Data[i + 320 * 320] = (g - mean[1]) / std[1];
        float32Data[i + 2 * 320 * 320] = (b - mean[2]) / std[2];
    }

    return new ort.Tensor('float32', float32Data, [1, 3, 320, 320]);
}

/**
 * Postprocesses the model output to create an alpha mask.
 * @param {ort.Tensor} outputTensor The output from the model.
 * @param {number} originalWidth The original width of the image.
 * @param {number} originalHeight The original height of the image.
 * @returns {ImageData} The alpha mask as an ImageData object.
 */
function postprocess(outputTensor, originalWidth, originalHeight) {
    const outputData = outputTensor.data;
    let min = Infinity, max = -Infinity;
    for (let i = 0; i < outputData.length; i++) {
        if (outputData[i] < min) min = outputData[i];
        if (outputData[i] > max) max = outputData[i];
    }

    const range = max - min;
    const scaledData = new Uint8ClampedArray(outputData.length);
    for (let i = 0; i < outputData.length; i++) {
        scaledData[i] = ((outputData[i] - min) / range) * 255;
    }

    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = 320;
    tempCanvas.height = 320;
    const tempCtx = tempCanvas.getContext('2d');
    const maskImageData = tempCtx.createImageData(320, 320);
    for (let i = 0; i < scaledData.length; i++) {
        maskImageData.data[i * 4] = scaledData[i];
        maskImageData.data[i * 4 + 1] = scaledData[i];
        maskImageData.data[i * 4 + 2] = scaledData[i];
        maskImageData.data[i * 4 + 3] = 255;
    }
    tempCtx.putImageData(maskImageData, 0, 0);

    const finalCanvas = document.createElement('canvas');
    finalCanvas.width = originalWidth;
    finalCanvas.height = originalHeight;
    const finalCtx = finalCanvas.getContext('2d');
    finalCtx.drawImage(tempCanvas, 0, 0, originalWidth, originalHeight);

    return finalCtx.getImageData(0, 0, originalWidth, originalHeight);
}


/**
 * Removes the background from a given image element.
 * @param {HTMLImageElement} imageElement The image to process.
 * @returns {Promise<ImageData|null>} A promise that resolves with the alpha mask.
 */
export async function removeBackground(imageElement) {
    if (!session) {
        await initializeModel();
        if (!session) return null;
    }

    console.log("Processing image for background removal...");

    const inputTensor = preprocess(imageElement);
    const feeds = { [session.inputNames[0]]: inputTensor };
    const results = await session.run(feeds);
    const outputTensor = results[session.outputNames[0]];

    const mask = postprocess(outputTensor, imageElement.naturalWidth, imageElement.naturalHeight);

    console.log("Background removal complete.");
    return mask;
}
