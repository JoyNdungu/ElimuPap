import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import Sidebar from '../components/Sidebar';
import { useAuth } from '../context/AuthContext';
import api from '../api/axios';

const YEARS = ['Year 1', 'Year 2', 'Year 3', 'Year 4', 'Postgraduate', 'Alumni'];
const LANGUAGES = [
  { value: 'english', label: 'English' },
  { value: 'swahili', label: 'Swahili' },
];

export default function ProfilePage() {
  const { user, setUser, token } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: user?.name || '',
    university: user?.university || '',
    course: user?.course || '',
    year_of_study: user?.year_of_study || 'Year 1',
    language: user?.language || 'english',
  });
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');

  // Supervisor / Researcher Analytics Report state
  const [report, setReport] = useState(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [adminKey, setAdminKey] = useState('');
  const [reportError, setReportError] = useState('');
  const [loadingReport, setLoadingReport] = useState(false);
  const [downloadingCsv, setDownloadingCsv] = useState('');

  const fetchReport = useCallback(async (overrideKey = '') => {
    setLoadingReport(true);
    setReportError('');
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const keyToUse = (overrideKey || adminKey).trim();
      if (keyToUse) headers['X-Admin-Key'] = keyToUse;
      const res = await api.get('/analytics/report', { headers });
      setReport(res.data);
      setReportOpen(true);
    } catch (err) {
      if (overrideKey || adminKey.trim()) {
        setReportError(err?.response?.data?.detail || 'Invalid admin key or unauthorized.');
      }
    } finally {
      setLoadingReport(false);
    }
  }, [token, adminKey]);

  useEffect(() => {
    if (token) {
      fetchReport();
    }
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleDownloadCsv = async (dataset) => {
    setDownloadingCsv(dataset);
    try {
      const headers = { Authorization: `Bearer ${token}` };
      if (adminKey.trim()) headers['X-Admin-Key'] = adminKey.trim();
      const baseUrl = (api.defaults.baseURL || import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000').replace(/\/+$/, '');
      const res = await fetch(`${baseUrl}/analytics/export.csv?dataset=${encodeURIComponent(dataset)}`, { headers });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `elimupap_${dataset}_report.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setReportError('Could not download CSV right now.');
    } finally {
      setDownloadingCsv('');
    }
  };

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
    setSuccess('');
    setError('');
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setSuccess('');
    setError('');
    try {
      const res = await api.put('/auth/profile', { ...form, token });
      // Update stored user data and context state
      localStorage.setItem('elimupap_user', JSON.stringify(res.data.user));
      setUser(res.data.user);
      setSuccess('Profile updated successfully! Your changes are saved.');
    } catch (err) {
      setError(err?.response?.data?.detail || 'Failed to save changes.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col lg:flex-row min-h-dvh font-sans" style={{ backgroundColor: '#13131f' }}>
      <Sidebar />
      <div className="flex-1 overflow-y-auto pb-28 lg:pb-10 min-w-0">
        <main className="max-w-[680px] mx-auto px-4 sm:px-10 py-6 sm:py-10">

          {/* Header */}
          <header className="mb-8 sm:mb-10 animate-fade-in">
            <h1 className="font-display text-2xl sm:text-[2.5rem] text-white leading-tight mb-2 sm:mb-3 tracking-tight">
              My Profile
            </h1>
            <p className="text-[14px] leading-relaxed" style={{ color: '#9ca3af' }}>
              Update your academic details. Change your year of study here when you progress to a new year — your notes and history are always preserved.
            </p>
          </header>

          {/* Avatar + Email (non-editable) */}
          <div className="flex items-center gap-4 mb-8 p-5 rounded-2xl animate-slide-up"
            style={{ backgroundColor: '#1F1F2A', border: '1px solid rgba(255,255,255,0.05)' }}>
            <div className="w-16 h-16 rounded-full flex items-center justify-center text-2xl font-bold text-white flex-shrink-0"
              style={{ background: 'linear-gradient(135deg, #5B57FF, #9b59ff)' }}>
              {(user?.name || 'U')[0].toUpperCase()}
            </div>
            <div>
              <p className="text-white font-semibold text-lg">{user?.name}</p>
              <p className="text-sm" style={{ color: '#6b7280' }}>{user?.email}</p>
              <span className="inline-block mt-1 text-xs px-2 py-0.5 rounded-full font-medium"
                style={{ backgroundColor: 'rgba(91,87,255,0.15)', color: '#a5a3ff' }}>
                {form.year_of_study}
              </span>
            </div>
          </div>

          {/* Form */}
          <form onSubmit={handleSave} className="space-y-5 animate-slide-up" style={{ animationDelay: '80ms' }}>

            {success && (
              <div className="p-4 rounded-xl flex items-center gap-3 text-sm"
                style={{ backgroundColor: 'rgba(45,212,191,0.1)', border: '1px solid rgba(45,212,191,0.2)', color: '#2dd4bf' }}>
                <svg className="w-5 h-5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                {success}
              </div>
            )}
            {error && (
              <div className="p-4 rounded-xl text-sm" style={{ backgroundColor: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.2)', color: '#f87171' }}>
                {error}
              </div>
            )}

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-[0.1em] mb-2" style={{ color: '#9898c0' }}>Full Name</label>
              <input name="name" value={form.name} onChange={handleChange} type="text"
                className="w-full px-4 py-2.5 rounded-lg text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#5B57FF]"
                style={{ backgroundColor: '#11111a', border: '1px solid #2d2d4a' }} />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-[0.1em] mb-2" style={{ color: '#9898c0' }}>University</label>
              <input name="university" value={form.university} onChange={handleChange} type="text"
                className="w-full px-4 py-2.5 rounded-lg text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#5B57FF]"
                style={{ backgroundColor: '#11111a', border: '1px solid #2d2d4a' }} />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-[0.1em] mb-2" style={{ color: '#9898c0' }}>Course / Programme</label>
              <input name="course" value={form.course} onChange={handleChange} type="text"
                className="w-full px-4 py-2.5 rounded-lg text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#5B57FF]"
                style={{ backgroundColor: '#11111a', border: '1px solid #2d2d4a' }} />
            </div>

            <div className="flex gap-4">
              <div className="flex-1">
                <label className="block text-[10px] font-bold uppercase tracking-[0.1em] mb-2" style={{ color: '#9898c0' }}>
                  Year of Study
                </label>
                <select name="year_of_study" value={form.year_of_study} onChange={handleChange}
                  className="w-full px-4 py-2.5 rounded-lg text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#5B57FF]"
                  style={{ backgroundColor: '#11111a', border: '1px solid #2d2d4a' }}>
                  {YEARS.map(y => <option key={y} value={y}>{y}</option>)}
                </select>

              </div>
              <div className="flex-1">
                <label className="block text-[10px] font-bold uppercase tracking-[0.1em] mb-2" style={{ color: '#9898c0' }}>
                  Language
                </label>
                <select name="language" value={form.language} onChange={handleChange}
                  className="w-full px-4 py-2.5 rounded-lg text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#5B57FF]"
                  style={{ backgroundColor: '#11111a', border: '1px solid #2d2d4a' }}>
                  {LANGUAGES.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}
                </select>
              </div>
            </div>

            <button type="submit" disabled={saving}
              className="w-full py-3 rounded-xl text-sm font-semibold transition-all mt-4"
              style={{ backgroundColor: '#5B57FF', color: '#fff' }}
              onMouseEnter={e => !saving && (e.currentTarget.style.backgroundColor = '#7571ff')}
              onMouseLeave={e => !saving && (e.currentTarget.style.backgroundColor = '#5B57FF')}>
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </form>

          {/* ── Interactive App Guide ── */}
          <section
            className="mt-10 p-5 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-slide-up"
            style={{ backgroundColor: '#1F1F2A', border: '1px solid rgba(255,255,255,0.05)' }}
            aria-labelledby="app-guide-title"
          >
            <div>
              <h2 id="app-guide-title" className="text-white font-semibold text-base">Need a quick refresher?</h2>
              <p className="text-xs mt-1 leading-relaxed" style={{ color: '#9ca3af' }}>
                Replay the interactive tour to learn how to upload notes, use AI study tools, chat with the tutor, and plan your revision.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/dashboard?tour=1')}
              className="px-4 py-2.5 rounded-xl text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] transition-colors whitespace-nowrap"
            >
              Replay App Guide
            </button>
          </section>

          {/* ── Supervisor / Researcher Analytics Report ── */}
          <section className="mt-10 pt-6 border-t border-white/10">
            {report ? (
              <div className="p-5 sm:p-6 rounded-2xl space-y-5 animate-fade-in" style={{ backgroundColor: '#1F1F2A', border: '1px solid rgba(255,255,255,0.08)' }}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-widest text-blue-400">Researcher Telemetry</p>
                    <h2 className="text-lg font-bold text-white">Supervisor Usage &amp; Evaluation Report</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => fetchReport()}
                    disabled={loadingReport}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/5 hover:bg-white/10 text-gray-200 border border-white/10"
                  >
                    {loadingReport ? 'Refreshing…' : 'Refresh Live Data'}
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    { label: 'Signed Up', val: report.overview?.total_registered_users ?? 0 },
                    { label: 'Total Logins', val: report.overview?.total_logins ?? 0 },
                    { label: 'Notes Uploaded', val: report.overview?.total_notes_uploaded ?? 0 },
                    { label: 'Audio Lectures', val: report.overview?.total_audio_lectures ?? 0 },
                    { label: 'Tutor Messages', val: report.overview?.total_tutor_messages ?? 0 },
                    { label: 'Quizzes Done', val: report.overview?.total_quizzes_completed ?? 0 },
                    { label: 'Study Plans', val: report.overview?.total_study_plans_generated ?? 0 },
                    { label: 'Fact Checks', val: report.overview?.total_fact_verifications ?? 0 },
                  ].map((item) => (
                    <div key={item.label} className="p-3 rounded-xl border border-white/5" style={{ backgroundColor: '#11111a' }}>
                      <p className="text-[10px] uppercase tracking-wider text-gray-400">{item.label}</p>
                      <p className="text-xl font-bold text-white mt-0.5 font-mono">{item.val}</p>
                    </div>
                  ))}
                </div>

                {report.overview?.average_quiz_score_pct !== null && (
                  <p className="text-xs text-emerald-300">
                    Average Recorded Quiz Score: <span className="font-bold font-mono">{report.overview.average_quiz_score_pct}%</span>
                  </p>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={Boolean(downloadingCsv)}
                    onClick={() => handleDownloadCsv('users')}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#2563EB] hover:bg-[#1D4ED8] text-white transition"
                  >
                    {downloadingCsv === 'users' ? 'Exporting…' : 'Download Users CSV'}
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(downloadingCsv)}
                    onClick={() => handleDownloadCsv('daily')}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-white/5 hover:bg-white/10 text-gray-200 border border-white/10 transition"
                  >
                    {downloadingCsv === 'daily' ? 'Exporting…' : 'Download Daily CSV'}
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(downloadingCsv)}
                    onClick={() => handleDownloadCsv('events')}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-white/5 hover:bg-white/10 text-gray-200 border border-white/10 transition"
                  >
                    {downloadingCsv === 'events' ? 'Exporting…' : 'Download Event Log CSV'}
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <button
                  type="button"
                  onClick={() => setReportOpen(v => !v)}
                  className="text-xs text-gray-500 hover:text-gray-300 transition"
                >
                  {reportOpen ? 'Hide Researcher Analytics' : 'Researcher / Supervisor Analytics Export'}
                </button>
                {reportOpen && (
                  <div className="mt-3 p-4 rounded-xl border border-white/10 space-y-3" style={{ backgroundColor: '#1F1F2A' }}>
                    <p className="text-xs text-gray-400">
                      Enter your configured <code className="text-blue-300">ANALYTICS_ADMIN_KEY</code> (or add your email to <code className="text-blue-300">ANALYTICS_ADMIN_EMAILS</code> on Render) to load live student usage data.
                    </p>
                    <div className="flex gap-2">
                      <input
                        type="password"
                        value={adminKey}
                        onChange={(e) => setAdminKey(e.target.value)}
                        placeholder="Admin key…"
                        className="flex-1 px-3 py-2 rounded-lg text-xs text-white border focus:outline-none focus:ring-1 focus:ring-[#2563EB]"
                        style={{ backgroundColor: '#11111a', border: '1px solid #2d2d4a' }}
                      />
                      <button
                        type="button"
                        onClick={() => fetchReport(adminKey)}
                        disabled={loadingReport || !adminKey.trim()}
                        className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#2563EB] text-white disabled:opacity-50"
                      >
                        {loadingReport ? 'Loading…' : 'Unlock'}
                      </button>
                    </div>
                    {reportError && <p className="text-xs text-rose-400">{reportError}</p>}
                  </div>
                )}
              </div>
            )}
          </section>

        </main>
      </div>
    </div>
  );
}
