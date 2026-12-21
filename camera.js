/**
 * LuminaTrack Camera Manager
 * Handles camera enumeration, request permissions, and switching camera streams.
 */
export class CameraManager {
  constructor() {
    this.activeStream = null;
  }

  /**
   * Enumerates available video input devices.
   * Prompts for permission first to ensure labels are populated.
   */
  async getCameras() {
    try {
      // Trigger a temporary stream to request camera permission, which populates device labels
      const tempStream = await navigator.mediaDevices.getUserMedia({ video: true });
      // Clean up temporary stream immediately
      tempStream.getTracks().forEach(track => track.stop());
    } catch (e) {
      console.warn("Permission request failed or was denied:", e);
    }

    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices.filter(device => device.kind === 'videoinput');
    } catch (e) {
      console.error("Error enumerating video devices:", e);
      return [];
    }
  }

  /**
   * Starts a webcam stream with the given options.
   * If audio fails, it automatically falls back to video-only stream.
   * @param {string|null} deviceId - The hardware device ID of the selected camera.
   * @param {number} width - Ideal video width.
   * @param {number} height - Ideal video height.
   * @returns {Promise<MediaStream>} The loaded MediaStream.
   */
  async startStream(deviceId = null, width = 1280, height = 720) {
    this.stopActiveStream();

    const constraints = {
      video: {
        width: { ideal: width },
        height: { ideal: height }
      },
      audio: {
        echoCancellation: true,
        noiseSuppression: true
      }
    };

    if (deviceId) {
      constraints.video.deviceId = { exact: deviceId };
    } else {
      // Prefer front-facing camera on mobile devices
      constraints.video.facingMode = "user";
    }

    try {
      // Try requesting video + audio (important for saving videos with sound)
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      this.activeStream = stream;
      return stream;
    } catch (e) {
      console.warn("Could not initialize camera with audio. Retrying video only...", e);
      // Fallback: video only
      const videoOnlyConstraints = { video: constraints.video };
      const stream = await navigator.mediaDevices.getUserMedia(videoOnlyConstraints);
      this.activeStream = stream;
      return stream;
    }
  }

  /**
   * Stops the currently active camera stream.
   */
  stopActiveStream() {
    if (this.activeStream) {
      this.activeStream.getTracks().forEach(track => track.stop());
      this.activeStream = null;
    }
  }
}
