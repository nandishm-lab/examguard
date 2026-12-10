import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api from '../api/axios';
import WebcamProctor from '../components/WebcamProctor';
import useExamSecurity from '../hooks/useExamSecurity';

const formatTime = (totalSeconds) => {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
};

export default function ExamPortal() {
  const { examId } = useParams();
  const navigate = useNavigate();

  const [exam, setExam] = useState(null);
  const [answersMap, setAnswersMap] = useState({});
  const [currentIdx, setCurrentIdx] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(null);
  const [saveStatus, setSaveStatus] = useState('Not saved yet');
  const [violationCount, setViolationCount] = useState(0);
  const [warningToast, setWarningToast] = useState(null);
  const [securityLog, setSecurityLog] = useState([]);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const answersRef = useRef({});
  const hasSubmittedRef = useRef(false);
  const toastTimerRef = useRef(null);

  useEffect(() => {
    answersRef.current = answersMap;
  }, [answersMap]);

  const serializeAnswers = useCallback(() => {
    return Object.entries(answersRef.current).map(([questionId, val]) => ({
      questionId,
      selectedOption: val.selectedOption ?? null,
      textAnswer: val.textAnswer ?? '',
    }));
  }, []);

  const showToast = useCallback((message) => {
    setWarningToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setWarningToast(null), 5000);
  }, []);

  // Unified handler for both Browser Security and AI Webcam violations
  const handleViolation = useCallback(
    async ({ source = 'browser', type, details, snapshot = null }) => {
      if (hasSubmittedRef.current) return;

      const label = details || type;
      const time = new Date().toLocaleTimeString();

      setSecurityLog((prev) => [{ source, type, label, time }, ...prev].slice(0, 8));

      try {
        const res = await api.post(`/exams/${examId}/violations`, {
          source,
          type,
          details: label,
          snapshot,
          answers: serializeAnswers(),
        });

        const { violationCount: count, maxViolations, autoSubmitted } = res.data;
        setViolationCount(count);

        if (autoSubmitted) {
          hasSubmittedRef.current = true;
          if (document.fullscreenElement) {
            document.exitFullscreen().catch(() => {});
          }
          setResult({
            message: res.data.message,
            score: res.data.score,
            totalMcqMarks: res.data.totalMcqMarks,
          });
        } else {
          showToast(`Warning ${count}/${maxViolations}: ${label}`);
        }
      } catch {
        showToast(`Security Warning: ${label}`);
      }
    },
    [examId, serializeAnswers, showToast]
  );

  // Wire up browser security listeners while exam is active
  const examActive = Boolean(exam && !result);
  const { isFullscreen, enterFullscreen } = useExamSecurity({
    active: examActive,
    onViolation: handleViolation,
  });

  // Load or resume exam session
  useEffect(() => {
    api
      .post(`/exams/${examId}/start`)
      .then((res) => {
        setExam(res.data.exam);
        setSecondsLeft(res.data.remainingSeconds);
        setViolationCount(res.data.submission.violationCount || 0);

        const restored = {};
        for (const ans of res.data.submission.answers || []) {
          restored[ans.questionId] = {
            selectedOption: ans.selectedOption,
            textAnswer: ans.textAnswer,
          };
        }
        setAnswersMap(restored);
        answersRef.current = restored;
      })
      .catch((err) => {
        setError(err.response?.data?.message || 'Unable to start exam.');
      })
      .finally(() => setLoading(false));
  }, [examId]);

  const handleSubmit = useCallback(
    async (autoSubmitted = false) => {
      if (hasSubmittedRef.current) return;
      hasSubmittedRef.current = true;
      setShowSubmitModal(false);
      setSubmitting(true);

      try {
        const res = await api.post(`/exams/${examId}/submit`, {
          answers: serializeAnswers(),
          autoSubmitted,
        });
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        }
        setResult(res.data);
      } catch (err) {
        hasSubmittedRef.current = false;
        setError(err.response?.data?.message || 'Submission failed. Please retry.');
      } finally {
        setSubmitting(false);
      }
    },
    [examId, serializeAnswers]
  );

  // Countdown timer
  useEffect(() => {
    if (secondsLeft === null || result) return;

    if (secondsLeft <= 0) {
      handleSubmit(true);
      return;
    }

    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => clearInterval(timer);
  }, [secondsLeft, result, handleSubmit]);

  // 30-second autosave
  useEffect(() => {
    if (!exam || result) return;

    const autosaveInterval = setInterval(async () => {
      if (hasSubmittedRef.current) return;
      try {
        setSaveStatus('Saving...');
        await api.put(`/exams/${examId}/autosave`, {
          answers: serializeAnswers(),
        });
        setSaveStatus(`Saved at ${new Date().toLocaleTimeString()}`);
      } catch {
        setSaveStatus('Autosave failed (retrying...)');
      }
    }, 30000);

    return () => clearInterval(autosaveInterval);
  }, [exam, examId, result, serializeAnswers]);

  const handleAiViolation = useCallback(
    (alertObj) => {
      handleViolation({
        source: 'ai',
        type: alertObj.type,
        details: alertObj.label,
        snapshot: alertObj.snapshot,
      });
    },
    [handleViolation]
  );

  const handleMcqSelect = (questionId, optionIdx) => {
    setAnswersMap((prev) => ({
      ...prev,
      [questionId]: { selectedOption: optionIdx, textAnswer: '' },
    }));
  };

  const handleTextChange = (questionId, value) => {
    setAnswersMap((prev) => ({
      ...prev,
      [questionId]: { selectedOption: null, textAnswer: value },
    }));
  };

  const handleClearAnswer = (questionId) => {
    setAnswersMap((prev) => {
      const updated = { ...prev };
      delete updated[questionId];
      return updated;
    });
  };

  const isAnswered = (questionId) => {
    const ans = answersMap[questionId];
    if (!ans) return false;
    return ans.selectedOption !== null && ans.selectedOption !== undefined
      ? true
      : Boolean(ans.textAnswer && ans.textAnswer.trim().length > 0);
  };

  if (loading) {
    return (
      <div className="auth-wrapper">
        <p className="muted">Preparing exam session...</p>
      </div>
    );
  }

  if (result) {
    return (
      <div className="auth-wrapper">
        <div className="card" style={{ textAlign: 'center' }}>
          <h1 className="title">Exam Submitted</h1>
          <p className="subtitle">{result.message}</p>
          <div className="score-box" style={{ marginBottom: '1.25rem', fontSize: '1.1rem' }}>
            MCQ Score: <strong>{result.score} / {result.totalMcqMarks}</strong>
          </div>
          <p className="muted" style={{ marginBottom: '1.25rem' }}>
            Total Violations Logged: <strong>{violationCount}</strong>
          </p>
          <button className="btn" onClick={() => navigate('/student')}>
            Return to Student Dashboard
          </button>
        </div>
      </div>
    );
  }

  if (error || !exam) {
    return (
      <div className="auth-wrapper">
        <div className="card">
          <div className="error-box">{error || 'Exam could not be loaded.'}</div>
          <button className="btn" onClick={() => navigate('/student')}>
            Back to Dashboard
          </button>
        </div>
      </div>
    );
  }

  const currentQuestion = exam.questions[currentIdx];
  const currentAnswer = answersMap[currentQuestion._id] || {};
  const answeredCount = exam.questions.filter((q) => isAnswered(q._id)).length;
  const maxViolations = exam.maxViolations || 5;

  return (
    <div className="dashboard exam-locked">
      <header className="topbar">
        <div>
          <h1 className="brand">{exam.title}</h1>
          <span className="muted" style={{ fontSize: '0.82rem' }}>
            {saveStatus}
          </span>
        </div>

        <div className="exam-topbar-right">
          <div
            className={`violation-badge ${
              violationCount > 0 ? 'violation-badge-warn' : ''
            }`}
          >
            Warnings: {violationCount} / {maxViolations}
          </div>

          <div className={`timer-badge ${secondsLeft <= 120 ? 'timer-danger' : ''}`}>
            Time Left: {formatTime(secondsLeft)}
          </div>

          <button
            className="btn-submit-exam"
            disabled={submitting}
            onClick={() => setShowSubmitModal(true)}
          >
            {submitting ? 'Submitting...' : 'Submit Exam'}
          </button>
        </div>
      </header>

      {!isFullscreen && (
        <div className="fullscreen-bar">
          <span>Fullscreen mode is recommended for proctored exams.</span>
          <button className="btn-fs" onClick={enterFullscreen}>
            Enter Fullscreen
          </button>
        </div>
      )}

      {warningToast && (
        <div className="warning-toast" role="alert">
          {warningToast}
        </div>
      )}

      <main className="exam-layout">
        <section className="panel question-panel">
          <div className="question-header">
            <span>
              Question {currentIdx + 1} of {exam.questions.length}
            </span>
            <span className="marks-pill">
              {currentQuestion.type.toUpperCase()} • {currentQuestion.marks} Marks
            </span>
          </div>

          <h2 className="question-text">{currentQuestion.questionText}</h2>

          {currentQuestion.type === 'mcq' ? (
            <div className="options-list">
              {currentQuestion.options.map((opt, idx) => (
                <label
                  key={idx}
                  className={`option-item ${
                    currentAnswer.selectedOption === idx ? 'option-selected' : ''
                  }`}
                >
                  <input
                    type="radio"
                    name={`q-${currentQuestion._id}`}
                    checked={currentAnswer.selectedOption === idx}
                    onChange={() => handleMcqSelect(currentQuestion._id, idx)}
                  />
                  <span>{opt}</span>
                </label>
              ))}
            </div>
          ) : (
            <textarea
              className="descriptive-box"
              rows={6}
              placeholder="Type your detailed answer here..."
              value={currentAnswer.textAnswer || ''}
              onChange={(e) => handleTextChange(currentQuestion._id, e.target.value)}
            />
          )}

          <div className="question-nav">
            <button
              className="btn-secondary"
              disabled={currentIdx === 0}
              onClick={() => setCurrentIdx((i) => i - 1)}
            >
              Previous
            </button>

            <button
              className="btn-secondary"
              onClick={() => handleClearAnswer(currentQuestion._id)}
            >
              Clear Response
            </button>

            <button
              className="btn"
              style={{ width: 'auto', marginTop: 0, padding: '0.65rem 1.4rem' }}
              disabled={currentIdx === exam.questions.length - 1}
              onClick={() => setCurrentIdx((i) => i + 1)}
            >
              Next
            </button>
          </div>
        </section>

        <aside className="exam-sidebar">
          <div className="panel">
            <h3 style={{ fontSize: '0.95rem', marginBottom: '0.75rem' }}>
              Question Palette ({answeredCount}/{exam.questions.length})
            </h3>
            <div className="palette-grid">
              {exam.questions.map((q, idx) => (
                <button
                  key={q._id}
                  onClick={() => setCurrentIdx(idx)}
                  className={`palette-btn ${
                    idx === currentIdx
                      ? 'palette-current'
                      : isAnswered(q._id)
                      ? 'palette-answered'
                      : ''
                  }`}
                >
                  {idx + 1}
                </button>
              ))}
            </div>
          </div>

          <WebcamProctor active={examActive} onConfirmedViolation={handleAiViolation} />

          {securityLog.length > 0 && (
            <div className="panel" style={{ padding: '1rem' }}>
              <div className="proctor-log-title" style={{ marginBottom: '0.5rem' }}>
                Security Activity Log ({securityLog.length})
              </div>
              <div className="proctor-log" style={{ borderTop: 'none', paddingTop: 0 }}>
                {securityLog.map((item, idx) => (
                  <div key={idx} className="proctor-log-item">
                    <span>
                      <strong>[{item.source.toUpperCase()}]</strong> {item.label}
                    </span>
                    <span className="muted" style={{ fontSize: '0.7rem', whiteSpace: 'nowrap' }}>
                      {item.time}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>
      </main>

      {showSubmitModal && (
        <div className="modal-backdrop">
          <div className="card" style={{ maxWidth: '400px' }}>
            <h2 style={{ marginBottom: '0.5rem', fontSize: '1.2rem' }}>Submit Examination?</h2>
            <p className="muted" style={{ marginBottom: '1.25rem' }}>
              You have answered {answeredCount} of {exam.questions.length} questions. Once submitted, you cannot edit your responses.
            </p>
            <div className="action-row">
              <button
                className="btn-secondary"
                onClick={() => setShowSubmitModal(false)}
              >
                Continue Exam
              </button>
              <button
                className="btn-submit-exam"
                style={{ flex: 1 }}
                onClick={() => handleSubmit(false)}
              >
                Confirm Submit
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}