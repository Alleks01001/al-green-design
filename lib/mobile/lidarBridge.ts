export type LiDARBridgeStatus = {
  available: boolean;
  platform: 'ios-native' | 'android-native' | 'web-fallback';
  message: string;
};

export type NativeScanAction = 'start' | 'stop' | 'export';

export type NativeScanRequest = {
  action: NativeScanAction;
  projectId: string;
  requestedOutputs?: Array<'mesh' | 'pointCloud' | 'depth' | 'cameraFrames'>;
};

declare global {
  interface Window {
    webkit?: {
      messageHandlers?: {
        ALGreenLiDAR?: {
          postMessage: (payload: NativeScanRequest) => void;
        };
      };
    };
    ALGreenAndroidLiDAR?: {
      startScan?: (payload: string) => void;
      stopScan?: () => void;
      exportScan?: () => void;
    };
    ALGreenNativeScanResult?: (payload: unknown) => void;
  }
}

export function detectLiDARBridge(): LiDARBridgeStatus {
  if (typeof window === 'undefined') {
    return { available: false, platform: 'web-fallback', message: 'Server-Kontext' };
  }

  if (window.webkit?.messageHandlers?.ALGreenLiDAR) {
    return {
      available: true,
      platform: 'ios-native',
      message: 'Native iOS-/iPadOS-LiDAR-Bridge erkannt.'
    };
  }

  if (window.ALGreenAndroidLiDAR?.startScan) {
    return {
      available: true,
      platform: 'android-native',
      message: 'Native Android-Depth/LiDAR-Bridge erkannt.'
    };
  }

  return {
    available: false,
    platform: 'web-fallback',
    message: 'Keine native LiDAR-/Depth-Bridge erkannt. Nur Kamera-Fallback und Dateiimport verfügbar.'
  };
}

export function sendNativeLiDARAction(action: NativeScanAction, projectId = 'current-project') {
  if (typeof window === 'undefined') return false;

  const payload: NativeScanRequest = {
    action,
    projectId,
    requestedOutputs: ['mesh', 'pointCloud', 'depth', 'cameraFrames']
  };

  if (window.webkit?.messageHandlers?.ALGreenLiDAR) {
    window.webkit.messageHandlers.ALGreenLiDAR.postMessage(payload);
    return true;
  }

  if (action === 'start' && window.ALGreenAndroidLiDAR?.startScan) {
    window.ALGreenAndroidLiDAR.startScan(JSON.stringify(payload));
    return true;
  }

  if (action === 'stop' && window.ALGreenAndroidLiDAR?.stopScan) {
    window.ALGreenAndroidLiDAR.stopScan();
    return true;
  }

  if (action === 'export' && window.ALGreenAndroidLiDAR?.exportScan) {
    window.ALGreenAndroidLiDAR.exportScan();
    return true;
  }

  return false;
}

export function startNativeLiDARScan(projectId: string) {
  return sendNativeLiDARAction('start', projectId);
}

export function stopNativeLiDARScan(projectId = 'current-project') {
  return sendNativeLiDARAction('stop', projectId);
}

export function exportNativeLiDARScan(projectId = 'current-project') {
  return sendNativeLiDARAction('export', projectId);
}
