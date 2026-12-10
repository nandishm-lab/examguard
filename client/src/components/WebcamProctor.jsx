import { useEffect, useRef, useState } from 'react';
import axios from 'axios';

const AI_BASE_URL = import.meta.env.VITE_AI_URL || 'http://localhost:8000';
const AI_API_URL = `${AI_BASE_URL}/analyze`;
const FRAME_INTERVAL_MS = 200; // 5 FPS max
const PERSISTENCE_MS = 2000;   // Violation must persist 2 seconds to trigger alert

const VIOLATION_LABELS = {
  NO_FACE: 'No face detected in frame',
  MULTIPLE_FACES: 'Multiple faces detected',
  HEAD_TURNED_LEFT: 'Head turned left away from screen',
  HEAD_TURNED_RIGHT: 'Head turned right away from screen',
  HEAD_LOOKING_UP: 'Looking upward away from screen',
  HEAD_LOOKING_DOWN: 'Looking downward away from screen',
  GAZE_LOOKING_LEFT: 'Eye gaze shifted left',
  GAZE_LOOKING_RIGHT: 'Eye gaze shifted right',
};

export default function WebcamProctor({ active = true, onConfirmedViolation }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const inFlightRef = useRef(false);
  const streakRef = useRef({ type: null, since: 0, fired: false });

  const [cameraState, setCameraState] = useState('Starting camera...');
  const [aiStatus, setAiStatus] = useState({
    status: 'CONNECTING',
    faceCount: 0,
    violations: [],
    headPose: { yaw: 0, pitch: 0 },
    gaze: 'CENTER',
  });
  const [recentAlerts, setRecentAlerts] = useState([]);

  // 1. Start and cleanly tear down webcam stream
  useEffect(() => {
    if (!active) return;

    let stream = null;
    let cancelled = false;

    const startCamera = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 640, height: 480, facingMode: 'user' },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraState('LIVE');
      } catch {
        setCameraState('Camera blocked or unavailable. Allow webcam access.');
      }
    };

    startCamera();

    return () => {
      cancelled = true;
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [active]);

  // 2. Capture 640x480 JPEG frames at 5 FPS and send to Python AI service
  useEffect(() => {
    if (!active || cameraState !== 'LIVE') return;

    const interval = setInterval(async () => {
      if (inFlightRef.current) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2) return;

      inFlightRef.current = true;

      try {
        canvas.width = 640;
        canvas.height = 480;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(video, 0, 0, 640, 480);

        const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.6);
        const res = await axios.post(
          AI_API_URL,
          { image: jpegDataUrl },
          { timeout: 2000 }
        );

        const data = res.data;
        setAiStatus(data);

        // 2-second persistence debounce to filter out quick blinks
        const primaryViolation = data.violations?.[0] || null;
        const now = Date.now();

        if (!primaryViolation) {
          streakRef.current = { type: null, since: 0, fired: false };
        } else if (streakRef.current.type !== primaryViolation) {
          streakRef.current = { type: primaryViolation, since: now, fired: false };
        } else if (
          !streakRef.current.fired &&
          now - streakRef.current.since >= PERSISTENCE_MS
        ) {
          streakRef.current.fired = true;
          const label = VIOLATION_LABELS[primaryViolation] || primaryViolation;
          const alertObj = {
            type: primaryViolation,
            label,
            time: new Date().toLocaleTimeString(),
            snapshot: jpegDataUrl,
          };

          setRecentAlerts((prev) => [alertObj, ...prev].slice(0, 5));
          if (onConfirmedViolation) {
            onConfirmedViolation(alertObj);
          }
        }
      } catch {
        setAiStatus((prev) => ({ ...prev, status: 'OFFLINE' }));
      } finally {
        inFlightRef.current = false;
      }
    }, FRAME_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [active, cameraState, onConfirmedViolation]);

  const isWarning = aiStatus.status === 'WARNING';
  const isOffline = aiStatus.status === 'OFFLINE';

  return (
    <div className={`panel proctor-panel ${isWarning ? 'proctor-alert-border' : ''}`}>
      <div className="proctor-header">
        <span className="proctor-title">AI Proctor Feed</span>
        <span
          className={`status-tag ${
            isOffline
              ? 'tag-danger'
              : isWarning
              ? 'tag-progress'
              : 'tag-done'
          }`}
        >
          {isOffline ? 'AI Offline' : isWarning ? 'Warning' : 'Monitoring'}
        </span>
      </div>

      <div className="webcam-box">
        <video ref={videoRef} muted playsInline className="webcam-video" />
        <canvas ref={canvasRef} style={{ display: 'none' }} />
        {cameraState !== 'LIVE' && (
          <div className="webcam-overlay">{cameraState}</div>
        )}
      </div>

      <div className="proctor-telemetry">
        <span>Faces: <strong>{aiStatus.faceCount}</strong></span>
        <span>Gaze: <strong>{aiStatus.gaze}</strong></span>
        <span>
          Pose: <strong>Y:{aiStatus.headPose?.yaw ?? 0}° P:{aiStatus.headPose?.pitch ?? 0}°</strong>
        </span>
      </div>

      {isWarning && aiStatus.violations?.length > 0 && (
        <div className="proctor-live-warning">
          {VIOLATION_LABELS[aiStatus.violations[0]] || aiStatus.violations[0]}
        </div>
      )}

      {isOffline && (
        <div className="proctor-live-warning">
          AI service unreachable on port 8000. Start uvicorn in /ai-engine.
        </div>
      )}

      {recentAlerts.length > 0 && (
        <div className="proctor-log">
          <div className="proctor-log-title">Confirmed Alerts ({recentAlerts.length})</div>
          {recentAlerts.map((a, idx) => (
            <div key={idx} className="proctor-log-item">
              <span>{a.label}</span>
              <span className="muted" style={{ fontSize: '0.72rem' }}>{a.time}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}