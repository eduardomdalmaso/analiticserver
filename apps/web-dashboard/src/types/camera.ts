export type AnalyticsType = 'forbidden_zone' | 'absence' | 'crowd' | 'loitering';

export interface Point {
  x: number; // Normalized 0.0 - 1.0
  y: number; // Normalized 0.0 - 1.0
}

export interface ROIZone {
  id: string;
  name: string;
  type: string;
  points: Point[];
  enabled: boolean;
  color: string;
  threshold?: number; // duration threshold
  classes?: string[];
  crowdLimit?: number;
  absenceTimeout?: number;
  scheduleDays?: string[];
  scheduleStart?: string;
  scheduleEnd?: string;
}

export interface Camera {
  id: string;
  name: string;
  location: string;
  rtspUrl: string;
  sourceType?: 'rtsp' | 'webcam';
  status: 'online' | 'offline' | 'error';
  fps: number;
  resolution: 'Sub-stream (360p)' | 'Main-stream (1080p)';
  recording: boolean;
  rois: ROIZone[];
  confidence?: number;
  buffer?: number;
  classes?: string[];
  posterUrl?: string;
  streamUrl?: string;
  lastEventAt?: string;
}

export interface SecurityAlert {
  id: string;
  cameraId: string;
  cameraName: string;
  location: string;
  type: AnalyticsType;
  severity: 'low' | 'medium' | 'high' | 'critical';
  timestamp: string;
  snapshotUrl: string;
  detectedObject: string;
  confidence: number;
  roiName: string;
  acknowledged: boolean;
}

export type GridLayout = '1x1' | '2x2' | '3x3' | '4x4' | 'focus';
