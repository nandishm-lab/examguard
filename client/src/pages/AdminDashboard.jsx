import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../api/axios';

export default function AdminDashboard() {
  const { user, logout } = useAuth();

  const [stats, setStats] = useState({
    totalStudents: 0,
    totalExams: 0,
    totalSubmissions: 0,
    totalViolations: 0,
  });
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Violation Inspector Modal state
  const [selectedSub, setSelectedSub] = useState(null);
  const [violationLogs, setViolationLogs] = useState([]);
  const [logsLoading, setLogsLoading] = useState(false);

  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [overviewRes, subsRes] = await Promise.all([
        api.get('/admin/overview'),
        api.get('/admin/submissions'),
      ]);
      setStats(overviewRes.data.stats);
      setSubmissions(subsRes.data.submissions || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load admin data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  const handleInspectViolations = async (sub) => {
    setSelectedSub(sub);
    setViolationLogs([]);
    setLogsLoading(true);
    try {
      const res = await api.get(`/admin/submissions/${sub._id}/violations`);
      setViolationLogs(res.data.logs || []);
    } catch {
      setViolationLogs([]);
    } finally {
      setLogsLoading(false);
    }
  };

  const handleResetAttempt = async (subId) => {
    if (!window.confirm('Delete this submission and its violation logs so the student can retake?')) {
      return;
    }
    try {
      await api.delete(`/admin/submissions/${subId}`);
      fetchDashboard();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to reset attempt.');
    }
  };

  return (
    <div className="dashboard">
      <header className="topbar">
        <div>
          <h1 className="brand">EXAMGUARD</h1>
          <span className="role-pill pill-admin">Admin Console</span>
        </div>
        <div className="exam-topbar-right">
          <button className="btn-secondary" onClick={fetchDashboard}>
            Refresh
          </button>
          <button className="btn-logout" onClick={logout}>
            Logout
          </button>
        </div>
      </header>

      <main className="dash-content" style={{ maxWidth: '1150px' }}>
        <div className="panel" style={{ marginBottom: '1.5rem' }}>
          <h2>Proctoring Overview</h2>
          <p className="muted">
            Signed in as {user?.name} ({user?.email})
          </p>
        </div>

        {error && <div className="error-box">{error}</div>}

        {/* KPI Cards */}
        <section className="kpi-grid">
          <div className="kpi-card">
            <span className="kpi-label">Registered Students</span>
            <strong className="kpi-value">{stats.totalStudents}</strong>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">Active Exams</span>
            <strong className="kpi-value">{stats.totalExams}</strong>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">Exam Submissions</span>
            <strong className="kpi-value">{stats.totalSubmissions}</strong>
          </div>
          <div className="kpi-card kpi-card-warn">
            <span className="kpi-label">Total Violations Logged</span>
            <strong className="kpi-value">{stats.totalViolations}</strong>
          </div>
        </section>

        {/* Submissions & Proctoring Table */}
        <section className="panel">
          <h3 className="section-heading">Student Submissions & Proctoring Reports</h3>

          {loading ? (
            <p className="muted">Loading proctoring records...</p>
          ) : submissions.length === 0 ? (
            <p className="muted">No student exam attempts recorded yet.</p>
          ) : (
            <div className="table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Exam</th>
                    <th>Status</th>
                    <th>MCQ Score</th>
                    <th>Violations</th>
                    <th>Submitted</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {submissions.map((sub) => {
                    const maxV = sub.exam?.maxViolations || 5;
                    const flagged = sub.violationCount >= 3;
                    return (
                      <tr key={sub._id}>
                        <td>
                          <strong>{sub.student?.name || 'Unknown'}</strong>
                          <div className="muted" style={{ fontSize: '0.78rem' }}>
                            {sub.student?.email}
                            {sub.student?.rollNumber ? ` • ${sub.student.rollNumber}` : ''}
                          </div>
                        </td>
                        <td>{sub.exam?.title || 'Deleted Exam'}</td>
                        <td>
                          <span
                            className={`status-tag ${
                              sub.status === 'submitted'
                                ? 'tag-done'
                                : sub.status === 'auto-submitted'
                                ? 'tag-danger'
                                : 'tag-progress'
                            }`}
                          >
                            {sub.status}
                          </span>
                        </td>
                        <td>
                          <strong>
                            {sub.score ?? 0} / {sub.totalMcqMarks ?? 0}
                          </strong>
                        </td>
                        <td>
                          <span
                            className={`status-tag ${
                              flagged ? 'tag-danger' : sub.violationCount > 0 ? 'tag-progress' : 'tag-done'
                            }`}
                          >
                            {sub.violationCount} / {maxV}
                          </span>
                        </td>
                        <td style={{ fontSize: '0.82rem', color: '#cbd5e1' }}>
                          {sub.submittedAt
                            ? new Date(sub.submittedAt).toLocaleString()
                            : 'In Progress'}
                        </td>
                        <td>
                          <div className="table-actions">
                            <button
                              className="btn-fs"
                              onClick={() => handleInspectViolations(sub)}
                            >
                              Inspect Logs
                            </button>
                            <button
                              className="btn-danger-sm"
                              onClick={() => handleResetAttempt(sub._id)}
                            >
                              Reset
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      {/* Violation Inspector Modal */}
      {selectedSub && (
        <div className="modal-backdrop" onClick={() => setSelectedSub(null)}>
          <div
            className="card inspector-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="proctor-header" style={{ marginBottom: '1rem' }}>
              <div>
                <h2 style={{ fontSize: '1.15rem' }}>
                  Proctoring Logs — {selectedSub.student?.name}
                </h2>
                <p className="muted" style={{ fontSize: '0.82rem' }}>
                  {selectedSub.exam?.title} • Total Violations: {selectedSub.violationCount}
                </p>
              </div>
              <button
                className="btn-secondary"
                onClick={() => setSelectedSub(null)}
              >
                Close
              </button>
            </div>

            {logsLoading ? (
              <p className="muted">Loading violation timeline...</p>
            ) : violationLogs.length === 0 ? (
              <div className="info-banner">
                No violations recorded for this attempt. Clean session.
              </div>
            ) : (
              <div className="inspector-list">
                {violationLogs.map((log) => (
                  <div key={log._id} className="inspector-item">
                    <div className="inspector-item-top">
                      <span
                        className={`status-tag ${
                          log.source === 'ai' ? 'tag-danger' : 'tag-progress'
                        }`}
                      >
                        {log.source.toUpperCase()} • {log.type}
                      </span>
                      <span className="muted" style={{ fontSize: '0.76rem' }}>
                        {new Date(log.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p style={{ fontSize: '0.88rem', marginTop: '0.4rem' }}>
                      {log.details}
                    </p>
                    {log.snapshot && (
                      <img
                        src={log.snapshot}
                        alt={log.type}
                        className="violation-snapshot"
                      />
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}