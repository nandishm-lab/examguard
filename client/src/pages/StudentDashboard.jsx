import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../api/axios';

export default function StudentDashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [exams, setExams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/exams')
      .then((res) => setExams(res.data.exams))
      .catch(() => setError('Failed to load examinations.'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="dashboard">
      <header className="topbar">
        <div>
          <h1 className="brand">EXAMGUARD</h1>
          <span className="role-pill pill-student">Student Portal</span>
        </div>
        <button className="btn-logout" onClick={logout}>
          Logout
        </button>
      </header>

      <main className="dash-content">
        <div className="panel" style={{ marginBottom: '1.5rem' }}>
          <h2>Welcome, {user?.name}</h2>
          <p className="muted">
            Email: {user?.email} {user?.rollNumber ? `| Roll No: ${user.rollNumber}` : ''}
          </p>
        </div>

        <h3 className="section-heading">Available Examinations</h3>

        {error && <div className="error-box">{error}</div>}

        {loading ? (
          <p className="muted">Loading examinations...</p>
        ) : exams.length === 0 ? (
          <div className="panel">
            <p className="muted">
              No active exams found. Run <code>node seed.js</code> in the server folder or create an exam from the Admin Console.
            </p>
          </div>
        ) : (
          <div className="exam-grid">
            {exams.map((exam) => {
              const isCompleted =
                exam.submissionStatus === 'submitted' ||
                exam.submissionStatus === 'auto-submitted';

              return (
                <div key={exam._id} className="exam-card">
                  <div className="exam-card-header">
                    <h4>{exam.title}</h4>
                    <span
                      className={`status-tag ${
                        isCompleted
                          ? 'tag-done'
                          : exam.submissionStatus === 'in-progress'
                          ? 'tag-progress'
                          : 'tag-open'
                      }`}
                    >
                      {isCompleted
                        ? 'Completed'
                        : exam.submissionStatus === 'in-progress'
                        ? 'In Progress'
                        : 'Ready'}
                    </span>
                  </div>

                  <p className="muted">{exam.description}</p>

                  <div className="exam-meta">
                    <span>Duration: {exam.durationMinutes} min</span>
                    <span>Questions: {exam.questionCount}</span>
                  </div>

                  {isCompleted ? (
                    <div className="score-box">
                      MCQ Score: <strong>{exam.score} / {exam.totalMcqMarks}</strong>
                    </div>
                  ) : (
                    <button
                      className="btn"
                      onClick={() =>
                        exam.submissionStatus === 'in-progress'
                          ? navigate(`/exam/${exam._id}/take`)
                          : navigate(`/exam/${exam._id}/instructions`)
                      }
                    >
                      {exam.submissionStatus === 'in-progress'
                        ? 'Resume Examination'
                        : 'View Instructions & Start'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}