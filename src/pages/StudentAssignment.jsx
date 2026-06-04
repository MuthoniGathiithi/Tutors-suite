import React, { useState, useEffect, useRef, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { Clock, AlertCircle, Send, CheckCircle, Save } from 'lucide-react'
import QuestionRenderer from '../components/assessment/QuestionRenderer'
import ImageModal from '../components/ImageModal'
import {
  studentService,
  examService,
  questionService,
  buildAnswersSnapshot,
  formatSupabaseError
} from '../services/supabase'
import { parseServerDate } from '../utils/helpers'

export default function StudentAssignment() {
  const { attemptId } = useParams()
  const navigate = useNavigate()

  const timerRef = useRef(null)
  const autoSaveRef = useRef(null)
  const saveDebounceRef = useRef({})
  const answersRef = useRef({})

  const [exam, setExam] = useState(null)
  const [questions, setQuestions] = useState([])
  const [answers, setAnswers] = useState({})
  const [savingQuestion, setSavingQuestion] = useState(null)
  const [saveError, setSaveError] = useState('')
  const [timeLeft, setTimeLeft] = useState(null)
  const [elapsed, setElapsed] = useState(0)
  const [loading, setLoading] = useState(true)
  const [submitted, setSubmitted] = useState(false)
  const [warning, setWarning] = useState('')
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false)
  const [manualSaved, setManualSaved] = useState(false)
  const [savingAll, setSavingAll] = useState(false)
  const [modalImage, setModalImage] = useState(null)
  const [assignmentFeedback, setAssignmentFeedback] = useState('')
   
  const dueDate = exam?.end_time ? parseServerDate(exam.end_time) : null
  // Only consider deadline passed if allow_late_submissions is explicitly false
  const deadlinePassed = dueDate && exam?.allow_late_submissions === false && new Date() > dueDate

  useEffect(() => {
    answersRef.current = answers
  }, [answers])

  useEffect(() => {
    initExam()
    return () => {
      clearInterval(timerRef.current)
      clearInterval(autoSaveRef.current)
      Object.values(saveDebounceRef.current).forEach(clearTimeout)
    }
  }, [])

  // Expose a global helper so images injected via innerHTML can open the modal
  useEffect(() => {
    window.openImageModal = (src, alt) => setModalImage({ src, alt })
    return () => { try { delete window.openImageModal } catch (e) {} }
  }, [])

  const initExam = async () => {
    try {
      const examId = sessionStorage.getItem('exam_id')
      if (!examId) {
        navigate('/assignment')
        return
      }

      const [examData, qs, savedAnswers] = await Promise.all([
        examService.getExamById(examId),
        questionService.getQuestions(examId),
        studentService.getAnswers(attemptId).catch(() => [])
      ])

      setExam(examData)
      setQuestions(qs)

      const answerMap = {}
      ;(savedAnswers || []).forEach(a => {
        if (a.question_id && a.answer_text != null) {
          answerMap[a.question_id] = a.answer_text
        }
      })
      if (Object.keys(answerMap).length > 0) setAnswers(answerMap)
    } catch (err) {
      setWarning(formatSupabaseError(err, 'Could not load assignment'))
    } finally {
      setLoading(false)
    }
  }

  const persistAnswer = useCallback(
    async (questionId, value) => {
      if (deadlinePassed) return
      setSavingQuestion(questionId)
      setSaveError('')
      try {
        await studentService.saveAnswer(attemptId, questionId, value)
      } catch (err) {
        setSaveError(formatSupabaseError(err, 'Answer could not be saved'))
      } finally {
        setSavingQuestion(null)
      }
    },
    [attemptId, deadlinePassed]
  )

  const handleAnswer = useCallback(
    (questionId, value, isTyping = false) => {
      if (deadlinePassed) return
      setAnswers(prev => ({ ...prev, [questionId]: value }))

      if (isTyping) {
        if (saveDebounceRef.current[questionId]) {
          clearTimeout(saveDebounceRef.current[questionId])
        }
        saveDebounceRef.current[questionId] = setTimeout(() => {
          persistAnswer(questionId, value)
          delete saveDebounceRef.current[questionId]
        }, 800)
        return
      }

      persistAnswer(questionId, value)
    },
    [persistAnswer, deadlinePassed]
  )

  const handleSubmit = async (auto = false) => {
    if (submitted || deadlinePassed) return
    if (!auto && !showSubmitConfirm) {
      setShowSubmitConfirm(true)
      return
    }
    setShowSubmitConfirm(false)
    setSubmitted(true)
    clearInterval(timerRef.current)
    clearInterval(autoSaveRef.current)

    Object.entries(saveDebounceRef.current).forEach(([qId, timerId]) => {
      clearTimeout(timerId)
      delete saveDebounceRef.current[qId]
    })

    try {
      let snapshot = buildAnswersSnapshot(answers, questions)
      try {
        snapshot = await studentService.saveAllAnswers(attemptId, answers, questions)
      } catch (e) {
        console.error('Saving answers failed:', e)
      }

      await studentService.submitExam(
        attemptId,
        new Date().toISOString(),
        sessionStorage.getItem('student_name') || undefined,
        snapshot,
        assignmentFeedback?.trim() || undefined
      )

      // Navigate to Student Portal or Subject Details instead of Home
      const portalToken = sessionStorage.getItem('portal_token')
      const examSubjectId = exam?.subject_id
      
      if (portalToken && examSubjectId) {
        navigate(`/student/portal/${portalToken}/subject/${examSubjectId}`, {
          state: {
            submissionSuccess: true,
            examTitle: exam?.title,
            answered: Object.keys(answers).length,
            total: questions.length
          }
        })
      } else if (portalToken) {
        navigate(`/student/portal/${portalToken}`, {
          state: {
            submissionSuccess: true,
            examTitle: exam?.title,
            answered: Object.keys(answers).length,
            total: questions.length
          }
        })
      } else {
        navigate('/exam-complete', {
          state: {
            examTitle: exam?.title,
            studentName: sessionStorage.getItem('student_name') || 'Student',
            answered: Object.keys(answers).length,
            total: questions.length,
            failedAnswers: 0,
            attemptId
          }
        })
      }
    } catch (err) {
      setWarning(formatSupabaseError(err, 'Failed to submit'))
      setSubmitted(false)
    }
  }

  const fmt = s => {
    if (s == null) return '--:--'
    const days = Math.floor(s / 86400)
    const hours = Math.floor((s % 86400) / 3600)
    const minutes = Math.floor((s % 3600) / 60)
    const seconds = s % 60

    if (days > 0) return `${days}d ${hours}h ${minutes}m ${seconds}s`
    if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`
    if (minutes > 0) return `${minutes}m ${seconds}s`
    return `${seconds}s`
  }

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-slate-100">
        <div className="w-8 h-8 border-2 border-purple-100 border-t-purple-600 rounded-full animate-spin" />
      </div>
    )
  }

  const studentName = sessionStorage.getItem('student_name') || 'Student'

  return (
    <div className="min-h-screen bg-slate-100 text-slate-800 font-sans flex flex-col antialiased p-3 sm:p-6">
      <div className="max-w-3xl w-full mx-auto bg-white border-2 border-slate-300 rounded-2xl shadow-md flex flex-col overflow-hidden">

        {/* Header */}
        <div className="sticky top-0 z-20 bg-white border-b border-slate-200 px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl font-black text-slate-900 truncate">{exam?.title}</h1>
            <div className="flex items-center gap-3 mt-0.5">
              <p className="text-xs text-slate-500 font-semibold">{studentName}</p>
              <p className="text-xs text-slate-500 font-semibold">
                {questions.length} Question{questions.length !== 1 ? 's' : ''}
              </p>
            </div>
            {dueDate && (
              <p className="text-xs text-slate-500 mt-0.5">
                Due: {dueDate.toLocaleString()}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {dueDate ? (
              <div className="flex items-center gap-1.5 text-sm font-bold text-slate-700">
                <Clock className="w-4 h-4" />
                {deadlinePassed ? 'Deadline passed' : fmt(timeLeft)}
              </div>
            ) : (
              <div className="flex items-center gap-1.5 text-sm font-bold text-slate-500">
                <Clock className="w-4 h-4" />
                {fmt(elapsed)} elapsed
              </div>
            )}
            <button
              type="button"
              onClick={() => saveAllProgress(false)}
              disabled={deadlinePassed || savingAll}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 font-bold text-xs hover:bg-emerald-100 disabled:opacity-50"
            >
              {manualSaved ? (
                <>
                  <CheckCircle className="w-3.5 h-3.5" /> Saved
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5" />
                  {savingAll ? 'Saving…' : 'Save progress'}
                </>
              )}
            </button>
          </div>
        </div>

        {/* Alerts */}
        {deadlinePassed && (
          <div className="mx-4 sm:mx-6 mt-4 p-4 bg-red-50 border border-red-200 rounded-xl text-red-800 text-sm font-semibold">
            The deadline for this assignment has passed. Your answers have been recorded.
          </div>
        )}

        {(warning || saveError) && (
          <div className="mx-4 sm:mx-6 mt-4 p-3 bg-amber-50 border border-amber-200 rounded-xl flex gap-2 text-amber-900 text-sm">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{saveError || warning}</span>
          </div>
        )}

        {savingQuestion && (
          <p className="text-xs text-slate-400 font-medium px-6 pt-2">Auto-saving answer…</p>
        )}

        {/* Questions */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6 space-y-10">
          {questions.map((q, idx) => (
            <div key={q.id} className="border-b border-slate-100 pb-8 last:border-0">
              <div className="flex gap-3 mb-4">
                <span className="text-lg font-black text-slate-400 select-none flex-shrink-0">{idx + 1}.</span>
                <h2
                  className="text-base font-bold text-slate-900 leading-relaxed flex-1"
                  dangerouslySetInnerHTML={{
                    __html: (() => {
                      let qText = q.question_text || ''
                      // Remove inline markdown that exactly matches the question.image_url to avoid duplicates
                      if (q.image_url) {
                        const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
                        const re = new RegExp('!\\[[^\\]]*\\]\\(' + esc(q.image_url) + '\\)', 'g')
                        qText = qText.replace(re, '')
                      }
                      return (qText || '').replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img src="$2" alt="$1" class="rounded-xl max-w-full mb-2 border border-gray-200 object-contain max-h-64 cursor-pointer hover:opacity-90 transition-opacity" onerror="this.style.display=\'none\'" onload="this.style.display=\'block\'" onclick="window.openImageModal && window.openImageModal(\'$2\', \'$1\')" />') || ''
                    })()
                  }}
                />
                <span className="text-xs font-bold text-slate-500 bg-slate-100 px-2 py-1 rounded border shrink-0 whitespace-nowrap">
                  {q.marks} {q.marks === 1 ? 'Mark' : 'Marks'}
                </span>
              </div>
              <div className="pl-8">
                <QuestionRenderer
                  question={q}
                  value={answers[q.id] || ''}
                  onChange={(val, isTyping) => handleAnswer(q.id, val, isTyping)}
                  readOnly={deadlinePassed}
                  allowImageUpload={true}
                />
              </div>

              {/* Submit button only on last question */}
              {idx === questions.length - 1 && !deadlinePassed && (
                <div className="mt-6 pt-6 border-t border-slate-200">
                  {showSubmitConfirm && (
                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-4">
                      <h4 className="font-bold text-sm">Submit assignment?</h4>
                      <p className="text-xs text-slate-600 mt-1">You cannot change answers after submitting.</p>
                      <div className="mt-3">
                        <label className="text-xs font-semibold text-gray-700 mb-1.5 block">Comments / Feedback (optional)</label>
                        <textarea
                          value={assignmentFeedback}
                          onChange={(e) => setAssignmentFeedback(e.target.value)}
                          rows={3}
                          placeholder="Leave any comments or feedback about this assignment..."
                          className="w-full px-3 py-2 border border-gray-200 text-sm text-gray-700 focus:border-emerald-600 focus:outline-none resize-none rounded-lg"
                        />
                        <p className="text-xs text-gray-500 mt-1">This is optional and can be left blank.</p>
                      </div>
                      <div className="flex gap-2 mt-3">
                        <button
                          onClick={() => handleSubmit(false)}
                          className="px-4 py-2 rounded-lg bg-emerald-600 text-white font-bold text-sm"
                        >
                          Yes, submit
                        </button>
                        <button
                          onClick={() => setShowSubmitConfirm(false)}
                          className="px-4 py-2 rounded-lg border font-bold text-sm"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                  <button
                    onClick={() => handleSubmit(false)}
                    disabled={submitted}
                    className="w-full inline-flex items-center justify-center gap-2 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50"
                  >
                    <Send className="w-4 h-4" />
                    {submitted ? 'Submitting…' : 'Submit assignment'}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>

      </div>

      {/* Image Modal */}
      {modalImage && (
        <ImageModal
          src={modalImage.src}
          alt={modalImage.alt}
          onClose={() => setModalImage(null)}
        />
      )}
    </div>
  )
}