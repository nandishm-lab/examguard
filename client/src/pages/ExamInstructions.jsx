import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api from '../api/axios';

export default function ExamInstructions() {
  const { examId } = useParams();
  const navigate = useNavigate();

  const [exam, setExam] = useState(null);
  const [agreed, setAgreed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get(`/exams/${examId}`)
      .then((res) => {
        if (
          res.data.submissionStatus === 'submitted' ||
          res.data.submissionStatus === 'auto-submitted'
        ) {
          navigate('/student', { replace: true });
          return;
        }
        setExam(res.data.exam);
      })
      .catch(() => setError('Unable to load exam instructions.'))
      .finally(() => setLoading(false));
  }, [examId, navigate]);

  if (loading) {
    return (
      <div className="auth-wrapper">
        <p className="muted">Loading instructions...</p>
      </div>
    );
  }

  if (error || !exam) {
    return (
      <div className="auth-wrapper">
        <div className="card">
          <div className="error-box">{error || 'Exam not found'}</div>
          <button className="btn" onClick={() => navigate('/student')}>
            Back to Dashboard
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-wrapper">
      <div className="panel" style={{ maxWidth: '640px', width: '100%' }}>
        <h1 className="title">{exam.title}</h1>
        <p className="subtitle">{exam.description}</p>

        <div className="exam-meta" style={{ marginBottom: '1.25rem' }}>
          <span>Duration: {exam.durationMinutes} Minutes</span>
          <span>Questions: {exam.questionCount}</span>
          <span>Max Warnings: {exam.maxViolations}</span>
        </div>

        <h3 style={{ marginBottom: '0.75rem', fontSize: '1rem' }}>
          Examination Rules & Instructions
        </h3>
        <ul className="rules-list">
          {exam.instructions.map((rule, idx) => (
            <li key={idx}>{rule}</li>
          ))}
        </ul>

        <label className="agree-row">
          <input
            type="checkbox"
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
          />
          <span>I have read and agree to follow all ExamGuard proctoring rules.</span>
        </label>

        <div className="action-row">
          <button className="btn-secondary" onClick={() => navigate('/student')}>
            Cancel
          </button>
          <button
            className="btn"
            style={{ marginTop: 0 }}
            disabled={!agreed}
            onClick={() => navigate(`/exam/${examId}/take`)}
          >
            Start Examination Now
          </button>
        </div>
      </div>
    </div>
  );
}