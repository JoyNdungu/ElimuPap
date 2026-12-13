import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import Sidebar from '../components/Sidebar';
import FactCheckBadge from '../components/FactCheckBadge';
import { FileText, ShieldCheck, Loader2 } from '../components/Icons';
import { useTheme } from '../context/ThemeContext';
import api from '../api/axios';
import { getPendingUploadById } from '../utils/offlineUploads';
import { extractTextFromFileClient } from '../utils/offlineExtractor';
import { getCachedResponse } from '../utils/offlineCache';
import { detectNonStudyNote, generateOfflineQuiz } from '../utils/offlineAiTools';

export default function QuizPage() {
  const { isDark } = useTheme();
  const location = useLocation();
  const searchParams = new URLSearchParams(location.search);
  const noteId = searchParams.get('noteId');
  const navigate = useNavigate();

  const [quizData, setQuizData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const [showSettings, setShowSettings] = useState(true);
  const [quizType, setQuizType] = useState('multiple_choice');
  const [numQuestions, setNumQuestions] = useState(5);

  const [currentQuestionIdx, setCurrentQuestionIdx] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState({});
  const [quizFinished, setQuizFinished] = useState(false);
  const [verifyingIdx, setVerifyingIdx] = useState(null);

  const fetchQuiz = async () => {
    setLoading(true);
    setError(null);
    setQuizData(null);

    const buildOfflineFallback = async () => {
      let noteObj = null;
      if (noteId?.startsWith('offline_upload_')) {
        const pending = await getPendingUploadById(noteId);
        if (pending) {
          let text = pending.extracted_text || pending.live_transcript || '';
          if (!text && pending.file) {
            text = await extractTextFromFileClient(pending.file);
          }
          noteObj = { ...pending, extracted_text: text };
        }
      } else {
        noteObj = getCachedResponse('get', `/notes/${noteId}`, null);
      }
      if (!noteObj) return null;
      const nonStudyReason = detectNonStudyNote(noteObj);
      if (nonStudyReason) {
        return { __nonStudyError: `Not study-related: ${nonStudyReason}` };
      }
      return generateOfflineQuiz(noteObj, numQuestions);
    };

    if (noteId?.startsWith('offline_upload_') || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      const offlineQuiz = await buildOfflineFallback();
      if (offlineQuiz?.__nonStudyError) {
        setError(offlineQuiz.__nonStudyError);
        setLoading(false);
        return;
      }
      if (offlineQuiz) {
        setQuizData(offlineQuiz);
        setLoading(false);
        return;
      }
    }

    try {
      const token = localStorage.getItem('elimupap_token');
      const response = await api.post('/ai/quiz', {
        note_id: noteId,
        quiz_type: quizType,
        num_questions: numQuestions
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setQuizData(response.data);
    } catch (err) {
      if (!err?.response || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        const offlineQuiz = await buildOfflineFallback();
        if (offlineQuiz?.__nonStudyError) {
          setError(offlineQuiz.__nonStudyError);
          setLoading(false);
          return;
        }
        if (offlineQuiz) {
          setQuizData(offlineQuiz);
          setLoading(false);
          return;
        }
      }
      console.error("Failed to fetch quiz:", err);
      setError(err.response?.data?.detail || "Failed to generate quiz. The note might not contain extractable text.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!noteId) {
      setError("No note selected for the quiz.");
    }
  }, [noteId]);

  const handleStartQuiz = (e) => {
    e.preventDefault();
    setShowSettings(false);
    fetchQuiz();
  };

  const handleSelectOption = (option) => {
    if (quizFinished) return;
    setSelectedAnswers(prev => ({
      ...prev,
      [currentQuestionIdx]: option
    }));
  };

  const handleNext = () => {
    if (currentQuestionIdx < quizData.questions.length - 1) {
      setCurrentQuestionIdx(prev => prev + 1);
    } else {
      setQuizFinished(true);
      // Log quiz completed with score telemetry
      const mcQuestions = quizData.questions.filter(q => q.type === 'multiple_choice');
      const mcScore = mcQuestions.reduce((acc, q) => {
        const origIdx = quizData.questions.indexOf(q);
        return acc + (selectedAnswers[origIdx] === q.correct_answer ? 1 : 0);
      }, 0);
      const token = localStorage.getItem('elimupap_token');
      api.post('/progress/activity', {
        type: 'quiz_completed',
        note_id: noteId,
        metadata: {
          total_questions: quizData.questions.length,
          total_multiple_choice: mcQuestions.length,
          score: mcScore,
        }
      }, {
        headers: { Authorization: `Bearer ${token}` }
      }).catch(() => {});
    }
  };

  const handleRetry = () => {
    setQuizFinished(false);
    setCurrentQuestionIdx(0);
    setSelectedAnswers({});
  };

  const handleNewQuiz = () => {
    setQuizFinished(false);
    setCurrentQuestionIdx(0);
    setSelectedAnswers({});
    setShowSettings(true);
    setQuizData(null);
  };

  const handleVerifyQuestion = async (idx, q) => {
    if (!noteId || verifyingIdx === idx) return;
    setVerifyingIdx(idx);
    try {
      const token = localStorage.getItem('elimupap_token');
      const claim = `Question: ${q.question}\nCorrect Answer: ${q.correct_answer}\nExplanation: ${q.explanation || ''}`;
      const res = await api.post(
        '/ai/verify',
        { note_id: noteId, claim, context_type: 'quiz' },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setQuizData(prev => {
        if (!prev?.questions) return prev;
        const nextQuestions = prev.questions.map((item, qIdx) =>
          qIdx === idx ? { ...item, verification: res.data } : item
        );
        return { ...prev, questions: nextQuestions };
      });
    } catch {
      // ignore if offline without verification backend
    } finally {
      setVerifyingIdx(null);
    }
  };

  const calculateScore = () => {
    if (!quizData) return 0;
    let score = 0;
    quizData.questions.forEach((q, idx) => {
      if (q.type === 'multiple_choice' && selectedAnswers[idx] === q.correct_answer) score++;
    });
    return score;
  };

  const totalMultipleChoice = quizData?.questions.filter(q => q.type === 'multiple_choice').length || 0;

  return (
    <div
      className="flex flex-col lg:flex-row min-h-dvh font-sans transition-colors"
      style={{
        backgroundColor: isDark ? '#17171F' : '#f8fafc',
        color: isDark ? '#ffffff' : '#0f172a',
      }}
    >
      <Sidebar />
      <div className="flex-1 overflow-y-auto pb-28 lg:pb-10 relative min-w-0">
        <main className="max-w-[800px] mx-auto px-4 sm:px-10 py-6 sm:py-10">
          <header className="mb-10">
            <button onClick={() => navigate(-1)} className={`mb-4 flex items-center gap-2 text-sm transition-colors ${isDark ? 'text-gray-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'}`}>
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" /></svg>
              Go Back
            </button>
            <h1 className={`font-display text-3xl sm:text-[2.5rem] leading-tight mb-3 tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
              {quizData?.quiz_title || "AI Generated Quiz"}
            </h1>
          </header>

          {loading ? (
            <div className="flex flex-col items-center justify-center py-20">
              <div className="w-12 h-12 rounded-full border-t-2 border-[#2563EB] animate-spin mb-4"></div>
              <p className={`text-sm ${isDark ? 'text-gray-400' : 'text-slate-600'}`}>Generating your quiz questions...</p>
            </div>
          ) : error ? (
            <div className={`p-6 rounded-xl border ${isDark ? 'bg-red-900/20 border-red-500/30 text-red-400' : 'bg-red-50 border-red-200 text-red-700'}`}>
              {error}
            </div>
          ) : showSettings ? (
            <div className="animate-fade-in max-w-xl mx-auto">
              <div className={`p-6 sm:p-8 rounded-2xl border ${isDark ? 'bg-[#1F1F2A] border-white/5' : 'bg-white border-slate-200 shadow-sm'}`}>
                <h2 className={`text-xl font-semibold mb-6 ${isDark ? 'text-white' : 'text-slate-900'}`}>Configure Your Quiz</h2>
                <form onSubmit={handleStartQuiz} className="space-y-6">
                  <div>
                    <label className={`block text-[10px] font-bold uppercase tracking-[0.1em] mb-3 ${isDark ? 'text-gray-400' : 'text-slate-500'}`}>Question Type</label>
                    <div className="space-y-2">
                      {[
                        { val: 'multiple_choice', label: 'Multiple Choice Only' },
                        { val: 'text_answer', label: 'Text Answers Only' },
                        { val: 'combination', label: 'Combination (Mixed)' },
                      ].map(opt => (
                        <label
                          key={opt.val}
                          className={`flex items-center gap-3 p-4 rounded-xl border cursor-pointer transition-colors ${
                            quizType === opt.val
                              ? (isDark ? 'bg-[#2563EB]/20 border-[#2563EB] text-white' : 'bg-blue-50 border-[#2563EB] text-[#1D4ED8]')
                              : (isDark ? 'border-white/5 hover:border-white/20 text-gray-400' : 'border-slate-200 hover:border-slate-300 text-slate-700 bg-slate-50')
                          }`}
                        >
                          <input type="radio" name="qType" value={opt.val} checked={quizType === opt.val} onChange={() => setQuizType(opt.val)} className="hidden" />
                          <span className="font-medium text-sm">{opt.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className={`block text-[10px] font-bold uppercase tracking-[0.1em] mb-3 ${isDark ? 'text-gray-400' : 'text-slate-500'}`}>Number of Questions</label>
                    <div className="grid grid-cols-4 gap-2">
                      {[5, 10, 15, 20].map(num => (
                        <button key={num} type="button" onClick={() => setNumQuestions(num)}
                          className={`p-3 rounded-xl border text-sm font-medium transition-colors ${
                            numQuestions === num
                              ? (isDark ? 'bg-[#2563EB]/20 border-[#2563EB] text-white' : 'bg-blue-50 border-[#2563EB] text-[#1D4ED8]')
                              : (isDark ? 'border-white/5 hover:border-white/20 text-gray-400' : 'border-slate-200 hover:border-slate-300 text-slate-700 bg-slate-50')
                          }`}>
                          {num}
                        </button>
                      ))}
                    </div>
                  </div>
                  <button type="submit" className="w-full px-6 py-3.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-medium transition-all flex items-center justify-center gap-2 shadow-sm">
                    Generate Quiz
                  </button>
                </form>
              </div>
            </div>
          ) : quizData && !quizFinished ? (
            <div className="animate-fade-in">
              {/* Progress Bar */}
              <div className="mb-8">
                <div className={`flex justify-between text-xs mb-2 font-medium uppercase tracking-wider ${isDark ? 'text-gray-400' : 'text-slate-500'}`}>
                  <span>Question {currentQuestionIdx + 1} of {quizData.questions.length}</span>
                </div>
                <div className={`w-full h-1.5 rounded-full ${isDark ? 'bg-[#2b2b36]' : 'bg-slate-200'}`}>
                  <div
                    className="h-full rounded-full transition-all duration-300 bg-[#2563EB]"
                    style={{ width: `${((currentQuestionIdx + 1) / quizData.questions.length) * 100}%` }}
                  ></div>
                </div>
              </div>

              {/* Question Card */}
              <div className={`p-6 sm:p-8 rounded-2xl border mb-6 ${isDark ? 'bg-[#1F1F2A] border-white/5' : 'bg-white border-slate-200 shadow-sm'}`}>
                <h2 className={`text-lg sm:text-xl font-medium mb-6 leading-relaxed ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  {quizData.questions[currentQuestionIdx].question}
                </h2>

                {quizData.questions[currentQuestionIdx].type === 'text_answer' ? (
                  <textarea
                    className={`w-full h-32 p-4 rounded-xl border focus:outline-none focus:ring-2 focus:ring-[#2563EB] ${
                      isDark
                        ? 'bg-[#11111a] border-white/10 text-white placeholder:text-gray-500'
                        : 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400'
                    }`}
                    placeholder="Type your answer here..."
                    value={selectedAnswers[currentQuestionIdx] || ''}
                    onChange={(e) => handleSelectOption(e.target.value)}
                  />
                ) : (
                  <div className="space-y-3">
                    {quizData.questions[currentQuestionIdx].options?.map((option, idx) => {
                      const isSelected = selectedAnswers[currentQuestionIdx] === option;
                      const optionCls = isSelected
                        ? (isDark ? 'bg-[#2563EB]/20 border-[#2563EB] text-white' : 'bg-blue-50 border-[#2563EB] text-[#1D4ED8] font-medium')
                        : (isDark ? 'bg-[#17171F] hover:bg-white/5 border-white/5 hover:border-white/20 text-gray-300' : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700');

                      return (
                        <button
                          key={idx}
                          onClick={() => handleSelectOption(option)}
                          className={`w-full text-left p-4 rounded-xl border transition-colors ${optionCls}`}
                        >
                          <span>{option}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Controls */}
              <div className="flex justify-end">
                <button
                  onClick={handleNext}
                  disabled={!selectedAnswers[currentQuestionIdx]}
                  className="px-6 py-3 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
                >
                  {currentQuestionIdx < quizData.questions.length - 1 ? 'Next Question' : 'Submit Quiz'}
                </button>
              </div>
            </div>
          ) : quizFinished ? (
            <div className="animate-fade-in space-y-6">
              <div className={`p-6 sm:p-8 rounded-2xl border text-center ${isDark ? 'bg-[#1F1F2A] border-white/5' : 'bg-white border-slate-200 shadow-sm'}`}>

                {totalMultipleChoice > 0 ? (
                  <div className={`w-20 h-20 mx-auto rounded-full flex items-center justify-center mb-4 border-2 border-[#2563EB] ${isDark ? 'bg-[#2563EB]/15' : 'bg-blue-50'}`}>
                    <span className={`text-2xl font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>{calculateScore()}</span>
                    <span className={`text-lg mx-1 ${isDark ? 'text-gray-400' : 'text-slate-400'}`}>/</span>
                    <span className={`text-lg ${isDark ? 'text-gray-400' : 'text-slate-600'}`}>{totalMultipleChoice}</span>
                  </div>
                ) : (
                  <div className={`w-20 h-20 mx-auto rounded-full flex items-center justify-center mb-4 border-2 border-[#2563EB] ${isDark ? 'bg-[#2563EB]/15' : 'bg-blue-50'}`}>
                    <FileText className="w-8 h-8 text-[#2563EB]" />
                  </div>
                )}

                <h2 className={`text-2xl font-bold mb-2 ${isDark ? 'text-white' : 'text-slate-900'}`}>Review Your Answers</h2>
                {totalMultipleChoice < quizData.questions.length && (
                  <p className={`mb-6 text-sm max-w-sm mx-auto ${isDark ? 'text-gray-400' : 'text-slate-600'}`}>
                    Note: Your score only reflects multiple-choice questions. For written answers, compare your response to the correct key points below.
                  </p>
                )}

                <div className="flex justify-center gap-3 flex-wrap mt-4">
                  <button
                    onClick={handleRetry}
                    className={`px-5 py-2.5 rounded-xl text-sm font-semibold transition-all border ${
                      isDark ? 'border-white/15 text-white hover:bg-white/5' : 'border-slate-300 text-slate-700 bg-white hover:bg-slate-50'
                    }`}
                  >
                    Retry Same Quiz
                  </button>
                  <button
                    onClick={handleNewQuiz}
                    className="px-5 py-2.5 rounded-xl text-sm font-semibold transition-all bg-[#2563EB] hover:bg-[#1D4ED8] text-white shadow-sm"
                  >
                    Setup New Quiz
                  </button>
                </div>
              </div>

              <div className="space-y-4">
                {quizData.questions.map((q, idx) => {
                  const userAnswer = selectedAnswers[idx];
                  const isMultipleChoice = q.type === 'multiple_choice';
                  const isCorrect = isMultipleChoice && userAnswer === q.correct_answer;

                  return (
                    <div key={idx} className={`p-5 sm:p-6 rounded-2xl border ${isDark ? 'bg-[#1F1F2A] border-white/5' : 'bg-white border-slate-200 shadow-sm'}`}>
                      <div className="flex items-start gap-3.5 sm:gap-4 mb-4">

                        {isMultipleChoice ? (
                          <div className={`mt-1 w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 ${isCorrect ? 'bg-emerald-600' : 'bg-rose-600'}`}>
                            {isCorrect ? (
                              <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                            ) : (
                              <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
                            )}
                          </div>
                        ) : (
                          <div className="mt-1 w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 bg-[#2563EB]">
                            <svg className="w-3.5 h-3.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
                          </div>
                        )}

                        <div className="w-full min-w-0">
                          <h3 className={`font-medium text-base sm:text-lg leading-snug ${isDark ? 'text-white' : 'text-slate-900'}`}>{q.question}</h3>

                          {isMultipleChoice ? (
                            <div className="mt-3 space-y-1.5">
                              <p className="text-sm">
                                <span className={isDark ? 'text-gray-400' : 'text-slate-500'}>Your Answer: </span>
                                <span className={isCorrect
                                  ? (isDark ? 'text-emerald-400 font-semibold' : 'text-emerald-700 font-semibold')
                                  : (isDark ? 'text-rose-400 font-medium line-through' : 'text-rose-700 font-medium line-through')
                                }>
                                  {userAnswer || 'Skipped'}
                                </span>
                              </p>
                              {!isCorrect && (
                                <p className="text-sm">
                                  <span className={isDark ? 'text-gray-400' : 'text-slate-500'}>Correct Answer: </span>
                                  <span className={isDark ? 'text-emerald-400 font-semibold' : 'text-emerald-700 font-semibold'}>
                                    {q.correct_answer}
                                  </span>
                                </p>
                              )}
                            </div>
                          ) : (
                            <div className="mt-4 grid md:grid-cols-2 gap-4">
                              <div className={`p-4 rounded-xl border ${isDark ? 'bg-[#17171F] border-white/5' : 'bg-slate-50 border-slate-200'}`}>
                                <p className={`text-[10px] font-bold uppercase tracking-wider mb-2 ${isDark ? 'text-gray-400' : 'text-slate-500'}`}>Your Typed Answer</p>
                                <p className={`text-sm whitespace-pre-wrap ${isDark ? 'text-white' : 'text-slate-900'}`}>{userAnswer || 'Skipped'}</p>
                              </div>
                              <div className={`p-4 rounded-xl border ${isDark ? 'bg-[#17171F] border-white/5' : 'bg-emerald-50/50 border-emerald-200'}`}>
                                <p className={`text-[10px] font-bold uppercase tracking-wider mb-2 ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>Ideal Answer / Key Points</p>
                                <p className={`text-sm font-medium whitespace-pre-wrap ${isDark ? 'text-emerald-300' : 'text-emerald-800'}`}>{q.correct_answer}</p>
                              </div>
                            </div>
                          )}

                        </div>
                      </div>
                      <div className={`mt-4 p-4 rounded-xl border ml-0 sm:ml-10 ${isDark ? 'bg-[#17171F] border-white/5' : 'bg-slate-50 border-slate-200'}`}>
                        <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
                          <p className={`text-[11px] font-bold uppercase tracking-wider ${isDark ? 'text-blue-400' : 'text-[#1D4ED8]'}`}>Detailed Explanation</p>
                          {noteId && !noteId.startsWith('offline_upload_') && (
                            <button
                              type="button"
                              onClick={() => handleVerifyQuestion(idx, q)}
                              disabled={verifyingIdx === idx}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition disabled:opacity-50 ${
                                isDark
                                  ? 'bg-blue-500/10 hover:bg-blue-500/20 text-blue-300 border-blue-500/25'
                                  : 'bg-white hover:bg-blue-50 text-[#1D4ED8] border-blue-200 shadow-sm'
                              }`}
                            >
                              {verifyingIdx === idx ? (
                                <><Loader2 className="w-3 h-3" /><span>Verifying…</span></>
                              ) : (
                                <><ShieldCheck className="w-3.5 h-3.5" /><span>{q.verification ? 'Re-verify' : 'Verify vs Note'}</span></>
                              )}
                            </button>
                          )}
                        </div>
                        <p className={`text-sm leading-relaxed ${isDark ? 'text-gray-300' : 'text-slate-700'}`}>{q.explanation}</p>
                        {q.verification && (
                          <FactCheckBadge verification={q.verification} isDark={isDark} />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </main>
      </div>
    </div>
  );
}
