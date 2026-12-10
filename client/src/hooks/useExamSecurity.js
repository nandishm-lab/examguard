import { useCallback, useEffect, useRef, useState } from 'react';

const FOCUS_COOLDOWN_MS = 2500;    // Prevents visibilitychange + blur double-counting
const SHORTCUT_COOLDOWN_MS = 2500; // Prevents rapid key spamming

export default function useExamSecurity({ active, onViolation }) {
  const [isFullscreen, setIsFullscreen] = useState(
    Boolean(document.fullscreenElement)
  );

  const onViolationRef = useRef(onViolation);
  const lastFocusAlertRef = useRef(0);
  const lastShortcutAlertRef = useRef(0);
  const hasEnteredFullscreenRef = useRef(Boolean(document.fullscreenElement));
  const mountTimeRef = useRef(Date.now());

  useEffect(() => {
    onViolationRef.current = onViolation;
  }, [onViolation]);

  const enterFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
        hasEnteredFullscreenRef.current = true;
        setIsFullscreen(true);
      }
    } catch {
      // Browser requires a direct user click to enter fullscreen
    }
  }, []);

  useEffect(() => {
    if (!active) return;
    mountTimeRef.current = Date.now();

    const triggerFocusViolation = (type, details) => {
      const now = Date.now();
      if (now - lastFocusAlertRef.current < FOCUS_COOLDOWN_MS) return;
      lastFocusAlertRef.current = now;
      onViolationRef.current?.({ source: 'browser', type, details });
    };

    const triggerShortcutViolation = (type, details) => {
      const now = Date.now();
      if (now - lastShortcutAlertRef.current < SHORTCUT_COOLDOWN_MS) return;
      lastShortcutAlertRef.current = now;
      onViolationRef.current?.({ source: 'browser', type, details });
    };

    // 1. Tab switching or browser minimizing
    const handleVisibilityChange = () => {
      if (document.hidden) {
        triggerFocusViolation(
          'TAB_SWITCH',
          'Switched browser tab or minimized exam window'
        );
      }
    };

    // 2. Switching to another app (Alt+Tab / taskbar)
    const handleWindowBlur = () => {
      // Ignore first 3 seconds so camera permission popup does not false-trigger
      if (Date.now() - mountTimeRef.current < 3000) return;
      if (!document.hidden) {
        triggerFocusViolation(
          'WINDOW_BLUR',
          'Exam window lost focus (switched application)'
        );
      }
    };

    // 3. Fullscreen exit detection
    const handleFullscreenChange = () => {
      const inFs = Boolean(document.fullscreenElement);
      setIsFullscreen(inFs);
      if (inFs) {
        hasEnteredFullscreenRef.current = true;
      } else if (hasEnteredFullscreenRef.current) {
        triggerFocusViolation('FULLSCREEN_EXIT', 'Exited fullscreen exam mode');
      }
    };

    // 4. Block right-click menu
    const handleContextMenu = (e) => {
      e.preventDefault();
      triggerShortcutViolation('RIGHT_CLICK', 'Right-click is disabled during the exam');
    };

    // 5. Block copy, cut, and paste
    const handleClipboard = (e) => {
      e.preventDefault();
      triggerShortcutViolation(
        'COPY_PASTE_ATTEMPT',
        `${e.type.toUpperCase()} action is disabled during the exam`
      );
    };

    // 6. Block DevTools and restricted keyboard shortcuts
    const handleKeyDown = (e) => {
      const key = e.key.toLowerCase();
      const ctrlOrMeta = e.ctrlKey || e.metaKey;

      const isDevTools =
        e.key === 'F12' ||
        (ctrlOrMeta && e.shiftKey && ['i', 'j', 'c'].includes(key)) ||
        (ctrlOrMeta && key === 'u');

      const isClipboardKey = ctrlOrMeta && ['c', 'v', 'x'].includes(key);

      if (isDevTools) {
        e.preventDefault();
        triggerShortcutViolation(
          'DEVTOOLS_SHORTCUT',
          'Developer tools shortcut blocked'
        );
      } else if (isClipboardKey) {
        e.preventDefault();
        triggerShortcutViolation(
          'COPY_PASTE_ATTEMPT',
          'Copy/paste keyboard shortcut blocked'
        );
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('contextmenu', handleContextMenu);
    document.addEventListener('copy', handleClipboard);
    document.addEventListener('cut', handleClipboard);
    document.addEventListener('paste', handleClipboard);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('contextmenu', handleContextMenu);
      document.removeEventListener('copy', handleClipboard);
      document.removeEventListener('cut', handleClipboard);
      document.removeEventListener('paste', handleClipboard);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [active]);

  return { isFullscreen, enterFullscreen };
}