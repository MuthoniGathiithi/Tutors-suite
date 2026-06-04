import React, { useState, useEffect, useRef, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { Clock, AlertCircle, Send, ChevronLeft, ChevronRight, CheckCircle, Wifi, WifiOff, ShieldAlert, Pen, Maximize } from 'lucide-react'
import QuestionRenderer from '../components/assessment/QuestionRenderer'
import DrawingCanvas from '../components/assessment/DrawingCanvas'
import ImageModal from '../components/ImageModal'
import { ExamMonitor, requestFullscreen, exitFullscreen } from '../services/monitoring'
import {
  studentService,
  examService,
  questionService,
  buildAnswersSnapshot
} from '../services/supabase'

/**
 * Safely render markdown image syntax inside question text.
 * Returns sanitized HTML string.
 */
function renderQuestionHtml(text, imageUrl = null) {
  if (!text) return ''
  let qText = text
  // Remove inline markdown that exactly matches the imageUrl to avoid duplicates
  if (imageUrl) {
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const re = new RegExp('!\\[[^\\]]*\\]\\(' + esc(imageUrl) + '\\)', 'g')
    qText = qText.replace(re, '')
  }
  return (qText || '').replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img src="$2" alt="$1" class="rounded-xl max-w-full mb-2 border border-gray-200 object-contain max-h-64 cursor-pointer hover:opacity-90 transition-opacity" onerror="this.style.display=\'none\'" onclick="window.openImageModal && window.openImageModal(\'$2\', \'$1\')" />') || ''
}

export default function StudentExam() {
  const { attemptId } = useParams()
  const navigate = useNavigate()

  const containerRef = useRef(null)
  const videoRef = useRef(null)
  const monitorRef = useRef(null)
  const timerRef = useRef(null)
  // Debounce ref for short_answer auto-save (avoid saving on every keystroke)
  const saveDebounceRef = useRef({})

  const [exam, setExam] = useState(null)
  const [questions, setQuestions] = useState([])
  const [currentIdx, setCurrentIdx] = useState(0)
  const [answers, setAnswers] = useState({})
  const [restoredState, setRestoredState] = useState(false)
  const [savingQuestion, setSavingQuestion] = useState(null) // which qId is saving
  const [saveError, setSaveError] = useState('')             // save warning message
  const [timeLeft, setTimeLeft] = useState(null)
  const [loading, setLoading] = useState(true)
  const [submitted, setSubmitted] = useState(false)
  const [examStarted, setExamStarted] = useState(false)
  const [warning, setWarning] = useState('')
  const [violations, setViolations] = useState(0)
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false)
  const [alerts, setAlerts] = useState([])
  const [stats, setStats] = useState({ tabSwitches: 0, fullscreenExits: 0, focusLosses: 0 })
  const [showDrawingCanvas, setShowDrawingCanvas] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [examFeedback, setExamFeedback] = useState('')
  const [modalImage, setModalImage] = useState(null)

  useEffect(() => {
    initExam()
    return () => {
      clearInterval(timerRef.current)
      monitorRef.current?.stopMonitoring()
      // Clear any pending debounce timers on unmount
      Object.values(saveDebounceRef.current).forEach(clearTimeout)
    }
  }, [])

  // Expose global helper so images injected via innerHTML can open the modal
  useEffect(() => {
    window.openImageModal = (src, alt) => setModalImage({ src, alt })
    return () => { try { delete window.openImageModal } catch (e) {} }
  }, [])

  // Persist current question index to sessionStorage
  useEffect(() => {
    if (examStarted && !submitted) {
      sessionStorage.setItem(`exam_${attemptId}_currentIdx`, String(currentIdx))
    }
  }, [currentIdx, examStarted, submitted, attemptId])

  // Track fullscreen state
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement)
    }
    document.addEventListener('fullscreenchange', handleFullscreenChange)
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange)
    document.addEventListener('mozfullscreenchange', handleFullscreenChange)
    document.addEventListener('MSFullscreenChange', handleFullscreenChange)
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange)
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange)
      document.removeEventListener('mozfullscreenchange', handleFullscreenChange)
      document.removeEventListener('MSFullscreenChange', handleFullscreenChange)
    }
  }, [])

  const startTimer = useCallback((initial) => {
    let current = initial
    timerRef.current = setInterval(() => {
      current -= 1
      setTimeLeft(current)
      if (current <= 0) {
        clearInterval(timerRef.current)
        handleSubmit(true)
      }
    }, 1000)
  }, [])

  useEffect(() => {
    if (!examStarted) return
    startMonitoring()
    
    // Start timer if not already started and timeLeft is set
    if (timeLeft !== null && !timerRef.current) {
      startTimer(timeLeft)
    }
  }, [examStarted, timeLeft, startTimer])

  const startMonitoring = async () => {
    if (monitorRef.current) return

    const monitor = new ExamMonitor(attemptId, {
      requireFullscreen: false, // Disabled fullscreen requirement
      onViolationAlert: () => {
        setViolations(v => v + 1)
        setStats(monitor.getViolationStats())
      },
      onCriticalTrigger: (type) => {
        // Fullscreen exit no longer triggers critical alert
      }
    })

    monitor.onViolation = () => {
      setViolations(v => v + 1)
      setStats(monitor.getViolationStats())
    }

    monitor.onAlert = (alert) => {
      setAlerts(prev => [alert, ...prev].slice(0, 5))
      setStats(monitor.getViolationStats())
      setTimeout(() => {
        setAlerts(prev => prev.filter(a => a.timestamp !== alert.timestamp))
      }, 6000)
    }

    monitor.onStream = (stream) => {
      if (videoRef.current) videoRef.current.srcObject = stream
    }

    monitorRef.current = monitor
    try {
      await monitor.startMonitoring(videoRef.current)
    } catch {
      setWarning('Webcam is required. Allow camera access and refresh the page.')
    }
  }

  const initExam = async () => {
    try {
      const examId = sessionStorage.getItem('exam_id')
      if (!examId) {
        navigate('/join')
        return
      }

      // Fetch exam, questions, saved answers and attempt metadata (server start_time)
      const [examData, qs, savedAnswers] = await Promise.all([
        examService.getExamById(examId),
        questionService.getQuestions(examId),
        studentService.getAnswers(attemptId).catch(() => [])
      ])
      const attemptMeta = await studentService.getMyResult(attemptId).catch(() => null)

      setExam(examData)
      setQuestions(qs)

      const answerMap = {}
      ;(savedAnswers || []).forEach(a => {
        if (a.question_id && a.answer_text != null) {
          answerMap[a.question_id] = a.answer_text
        }
      })
      if (Object.keys(answerMap).length > 0) {
        setAnswers(answerMap)
      }

      // Restore current question index from sessionStorage
      const savedCurrentIdx = sessionStorage.getItem(`exam_${attemptId}_currentIdx`)
      if (savedCurrentIdx !== null) {
        const idx = parseInt(savedCurrentIdx, 10)
        if (!isNaN(idx) && idx >= 0 && idx < qs.length) {
          setCurrentIdx(idx)
        }
      }
      // Use server-provided start_time from attempt metadata if available, otherwise use sessionStorage
      const attemptStartTime = attemptMeta?.start_time || savedAnswers?.[0]?.attempt?.start_time || sessionStorage.getItem('start_time')
      const startTime = new Date(attemptStartTime || new Date())
      const now = new Date()

      // Check if exam is reopened (late submissions enabled and deadline passed)
      const isReopened = examData.allow_late_submissions && examData.end_time && now > new Date(examData.end_time)

      // Calculate remaining time from exam end_time if available, otherwise use duration
      let endTime
      if (isReopened) {
        // Use the original exam duration for reopened exams
        const reopenedTime = examData.duration_minutes ? examData.duration_minutes * 60 : 600
        setTimeLeft(reopenedTime)
      } else if (examData.end_time) {
        endTime = new Date(examData.end_time)
        const remaining = Math.max(0, Math.floor((endTime - now) / 1000))
        setTimeLeft(remaining)
      } else {
        endTime = new Date(startTime.getTime() + examData.duration_minutes * 60000)
        const remaining = Math.max(0, Math.floor((endTime - now) / 1000))
        setTimeLeft(remaining)
      }

      // If sessionStorage says exam started or server attempt exists or answers were saved, resume exam
      const startedFlag = sessionStorage.getItem(`exam_${attemptId}_started`)
      if ((startedFlag === '1' || attemptMeta?.start_time || Object.keys(answerMap).length > 0) && !examStarted) {
        setExamStarted(true)
        sessionStorage.setItem(`exam_${attemptId}_started`, '1')
        if (attemptStartTime) sessionStorage.setItem('start_time', startTime.toISOString())
      }
    } catch (err) {
      console.error('Failed to init exam:', err)
      setWarning('Could not load exam. Return to join page and try again.')
    } finally {
      setLoading(false)
    }
  }

  const beginExam = async () => {
    setWarning('')

    // Check if exam has already ended before starting
    if (exam?.end_time && !exam.allow_late_submissions) {
      const endTime = new Date(exam.end_time)
      const now = new Date()
      if (now >= endTime) {
        setWarning('This exam has already ended and can no longer be attempted.')
        return
      }
    }

    // Set exam started
    setExamStarted(true)
    sessionStorage.setItem(`exam_${attemptId}_started`, '1')
    const startTime = new Date().toISOString()
    sessionStorage.setItem('start_time', startTime)

    // Start timer - fullscreen no longer required
    startTimer(timeLeft ?? exam?.duration_minutes * 60)
  }

  // Fullscreen return function - no longer needed but kept for reference
  // const returnToFullscreen = async () => {
  //   const ok = await requestFullscreen(containerRef.current || document.documentElement)
  //   if (ok) {
  //     setIsFullscreen(true)
  //     setWarning('')
  //   } else {
  //     setWarning('Could not return to fullscreen. Please try again.')
  //   }
  // }

  // ── Auto-save helper ──────────────────────────────────────────────────────
  const persistAnswer = useCallback(async (questionId, value) => {
    setSavingQuestion(questionId)
    setSaveError('')
    try {
      await studentService.saveAnswer(attemptId, questionId, value)
    } catch (err) {
      console.error('Auto-save failed for question', questionId, err)
      setSaveError('Answer could not be saved — check your connection.')
    } finally {
      setSavingQuestion(null)
    }
  }, [attemptId])

  // ── Handle answer selection / input ───────────────────────────────────────
  const handleAnswer = useCallback((questionId, value, isTyping = false) => {
    setAnswers(prev => ({ ...prev, [questionId]: value }))

    if (isTyping) {
      if (saveDebounceRef.current[questionId]) {
        clearTimeout(saveDebounceRef.current[questionId])
      }
      saveDebounceRef.current[questionId] = setTimeout(() => {
        persistAnswer(questionId, value)
        delete saveDebounceRef.current[questionId]
      }, 800)
    } else {
      persistAnswer(questionId, value)
    }
  }, [persistAnswer])

  // ── Handle drawing save ───────────────────────────────────────────────────
  const handleDrawingSave = (dataUrl) => {
    const currentQ = questions[currentIdx]
    if (!currentQ) return
    
    // Convert data URL to markdown-like format for storage
    const imageMarkdown = `\n![Drawing](${dataUrl})\n`
    const currentAnswer = answers[currentQ.id] || ''
    handleAnswer(currentQ.id, currentAnswer + imageMarkdown, false)
    setShowDrawingCanvas(false)
  }

  // ── Submit ────────────────────────────────────────────────────────────────
  const handleSubmit = async (auto = false) => {
    if (submitted) return
    if (!auto && !showSubmitConfirm) {
      setShowSubmitConfirm(true)
      return
    }
    setShowSubmitConfirm(false)
    setSubmitted(true)
    clearInterval(timerRef.current)

    Object.entries(saveDebounceRef.current).forEach(([qId, timerId]) => {
      clearTimeout(timerId)
      delete saveDebounceRef.current[qId]
    })

    // Clear persisted exam state on submission
    sessionStorage.removeItem(`exam_${attemptId}_currentIdx`)

    try {
      let snapshot = buildAnswersSnapshot(answers, questions)
      try {
        snapshot = await studentService.saveAllAnswers(attemptId, answers, questions)
      } catch (e) {
        console.error('Saving answers to database failed:', e)
        setWarning(
          'Some answers may not have saved. Submitting anyway with a backup copy for your teacher.'
        )
      }

      await studentService.submitExam(
        attemptId,
        new Date().toISOString(),
        sessionStorage.getItem('student_name') || undefined,
        snapshot,
        examFeedback.trim() || undefined
      )
      await exitFullscreen()
      monitorRef.current?.stopMonitoring()

      navigate('/exam-complete', {
        state: {
          examTitle: exam?.title,
          studentName: sessionStorage.getItem('student_name') || 'Student',
          answered: Object.keys(answers).length,
          total: questions.length,
          failedAnswers: 0,
          attemptId,
          portalToken: sessionStorage.getItem('portal_token')
        }
      })
    } catch (err) {
      console.error('Submit failed:', err)
      setWarning(`Failed to submit: ${err?.message || 'Unknown error'}. Please try again.`)
      setSubmitted(false)
    }
  }

  const fmt = (s) => {
    if (s == null) return '--:--'
    const days = Math.floor(s / 86400)
    const hours = Math.floor((s % 86400) / 3600)
    const minutes = Math.floor((s % 3600) / 60)
    const seconds = s % 60
    
    if (days > 0) {
      return `${days}d ${hours}h ${minutes}m ${seconds}s`
    } else if (hours > 0) {
      return `${hours}h ${minutes}m ${seconds}s`
    } else if (minutes > 0) {
      return `${minutes}m ${seconds}s`
    } else {
      return `${seconds}s`
    }
  }

  const timerClass =
    timeLeft != null
      ? timeLeft < 60
        ? 'text-3xl font-bold text-red-600 animate-pulse font-mono tracking-wider'
        : timeLeft < 300
          ? 'text-3xl font-bold text-orange-600 font-mono tracking-wider'
          : 'text-3xl font-bold text-gray-800 font-mono tracking-wider'
      : 'text-3xl font-bold text-gray-700 font-mono'

  const currentQ = questions[currentIdx]

  // ── Loading screen ────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-gray-50 font-sans">
        <div className="text-center p-8 bg-white rounded-lg shadow-sm border border-gray-200 max-w-sm w-full mx-4">
          <div className="w-12 h-12 border-4 border-gray-300 border-t-[#f97316] rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-700 font-semibold text-base">Loading your exam...</p>
        </div>
      </div>
    )
  }

  // ── Pre-exam briefing screen ──────────────────────────────────────────────
  if (!examStarted) {
    return (
      <div ref={containerRef} className="min-h-screen bg-gray-50 flex items-center justify-center p-4 font-sans">
        <div className="bg-white border border-gray-200 rounded-lg shadow-lg max-w-md w-full p-6 sm:p-8 text-center relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#1a2744] to-[#f97316]" />
          
          <div className="w-16 h-16 bg-[#1a2744] rounded-lg flex items-center justify-center mx-auto mb-4">
            <Clock className="w-7 h-7 text-white" />
          </div>
          
          <h1 className="text-2xl font-bold text-[#1a2744] tracking-tight mb-1">{exam?.title}</h1>
          {exam?.subject && <p className="text-gray-500 font-semibold text-xs uppercase tracking-wider mb-6">{exam.subject}</p>}

          {exam?.description && (
            <div className="bg-gray-50 rounded-lg p-4 border border-gray-200 mb-6 text-sm text-gray-700 leading-relaxed text-left font-medium">
              {exam.description}
            </div>
          )}

          {warning && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-start gap-3 text-sm text-red-700 mb-6 text-left">
              <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
              <div className="font-semibold">{warning}</div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4 mb-8">
            <div className="p-4 bg-[#1a2744] rounded-lg border border-[#1a2744]">
              <p className="text-2xl font-bold text-white">{questions.length}</p>
              <p className="text-xs font-semibold text-gray-300 mt-0.5 uppercase tracking-wider">Questions</p>
            </div>
            <div className="p-4 bg-[#f97316] rounded-lg border border-[#f97316]">
              <p className="text-2xl font-bold text-white">{fmt(exam?.duration_minutes * 60)}</p>
              <p className="text-xs font-semibold text-orange-100 mt-0.5 uppercase tracking-wider">Duration</p>
            </div>
          </div>

          <button
            onClick={beginExam}
            className="w-full inline-flex items-center justify-center px-6 py-3 rounded-lg text-base font-bold text-white bg-[#f97316] hover:bg-orange-600 transition shadow-md cursor-pointer"
          >
            Start Exam
          </button>
        </div>
      </div>
    )
  }

  return (
    <div ref={containerRef} className="min-h-screen bg-gray-50 text-gray-800 font-sans flex flex-col antialiased p-3 sm:p-6">
      
      {/* Main Container */}
      <div className="max-w-3xl w-full mx-auto bg-white border border-gray-200 rounded-lg shadow-sm flex flex-col overflow-hidden relative">
        
        {/* Header */}
        <div className="border-b border-gray-200 px-6 py-4 sm:px-8 bg-white flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-[#1a2744] tracking-tight">{exam?.title}</h1>
            <div className="flex items-center gap-3 mt-1">
              {exam?.subject && (
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-widest">
                  {exam.subject}
                </p>
              )}
              <p className="text-xs font-semibold text-gray-500">
                {questions.length} Question{questions.length !== 1 ? 's' : ''}
              </p>
            </div>
          </div>

          {/* Video Monitor */}
          <div className="flex items-center gap-3 self-end sm:self-center">
            <div className="relative flex items-center gap-2 bg-gray-100 border border-gray-200 rounded-lg p-1 shadow-inner">
              <span className="relative flex h-2 w-2 ml-1">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-green-500"></span>
              </span>
              <div className="w-10 h-7 bg-gray-200 rounded overflow-hidden border border-gray-300">
                <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover scale-x-[-1]" />
              </div>
            </div>
          </div>
        </div>

        {/* Timer */}
        <div className="px-6 pt-4 sm:px-8">
          <div className="bg-gray-50 border border-gray-200 rounded-lg p-3 flex flex-col items-center justify-center text-center">
            <span className="text-xs font-semibold uppercase tracking-widest text-gray-500 mb-1 flex items-center gap-1.5 select-none">
              <Clock className="w-3.5 h-3.5 text-gray-500" /> Time Remaining
            </span>
            <div className={timerClass}>
              <span>{fmt(timeLeft)}</span>
            </div>
          </div>
        </div>

        {/* Connection Status */}
        <div className="px-6 sm:px-8 mt-2 flex justify-end">
          {savingQuestion ? (
            <span className="flex items-center gap-1.5 text-xs text-gray-600 font-semibold">
              <Wifi className="w-3.5 h-3.5 animate-pulse text-[#f97316]" /> Saving...
            </span>
          ) : saveError ? (
            <span className="flex items-center gap-1.5 text-xs text-red-600 font-semibold">
              <WifiOff className="w-3.5 h-3.5" /> Offline
            </span>
          ) : (
            <span className="flex items-center gap-1.5 text-xs text-green-600 font-semibold select-none">
              <CheckCircle className="w-3.5 h-3.5" /> Synced
            </span>
          )}
        </div>

        {/* Fullscreen Exit Warning with Return Button - REMOVED */}
        {/* Fullscreen is no longer required */}

        {/* Alerts */}
        {(warning || saveError) && isFullscreen && (
          <div className="px-6 sm:px-8 mt-2">
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 flex items-start gap-2.5 text-amber-900 text-sm font-medium">
              <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
              <span>{saveError || warning}</span>
            </div>
          </div>
        )}

        {alerts.length > 0 && (
          <div className="px-6 sm:px-8 mt-2 space-y-1">
            {alerts.map((alert, idx) => (
              <div key={idx} className="bg-red-50 border border-red-200 rounded-lg p-3 flex items-center gap-2.5 text-red-700 text-sm font-semibold">
                <ShieldAlert className="w-4 h-4 text-red-500 flex-shrink-0" />
                <span>{alert.message}</span>
              </div>
            ))}
          </div>
        )}

        {/* Content */}
        <div className="px-6 py-6 sm:px-8 flex-1 flex flex-col gap-6">
          
          {/* Question Navigation */}
          <div className="border-b border-gray-200 pb-4">
            <div className="flex flex-wrap gap-1.5">
              {questions.map((q, i) => {
                const isCurrent = i === currentIdx
                const isAnswered = !!answers[q.id]
                
                let dotStyles = "w-8 h-8 rounded font-bold text-xs transition-all flex items-center justify-center border cursor-pointer select-none "
                if (isCurrent) {
                  dotStyles += "bg-[#1a2744] text-white border-[#1a2744]"
                } else if (isAnswered) {
                  dotStyles += "bg-[#f97316] text-white border-[#f97316]"
                } else {
                  dotStyles += "bg-gray-100 text-gray-500 border-gray-200 hover:bg-gray-200 hover:text-gray-700"
                }

                return (
                  <button
                    key={q.id}
                    onClick={() => setCurrentIdx(i)}
                    className={dotStyles}
                  >
                    {i + 1}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Document-based exam: Render uploaded document as file */}
          {exam?.doc_html && (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="bg-white border border-gray-200 rounded-lg p-6 overflow-y-auto max-h-[60vh]">
                <div
                  dangerouslySetInnerHTML={{ __html: exam.doc_html }}
                />
              </div>

              {/* Submit button for document-based exams */}
              <div className="mt-6 border-t border-gray-200 pt-6">
                {showSubmitConfirm && (
                  <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 mb-4">
                    <h4 className="font-bold text-gray-900 text-sm">Submit your exam?</h4>
                    <p className="text-xs text-gray-600 mt-0.5 leading-relaxed">
                      Your exam will be submitted immediately.
                    </p>

                    {/* Optional Feedback Section */}
                    <div className="mt-4">
                      <label className="text-xs font-semibold text-gray-700 mb-1.5 block">
                        Exam Feedback (Optional)
                      </label>
                      <textarea
                        value={examFeedback}
                        onChange={(e) => setExamFeedback(e.target.value)}
                        placeholder="Share any comments about the exam, difficulty level, or technical issues you encountered..."
                        rows={3}
                        className="w-full px-3 py-2 border border-gray-300 text-sm text-gray-700 focus:border-[#f97316] focus:outline-none resize-none rounded-lg"
                      />
                      <p className="text-xs text-gray-500 mt-1">This is completely optional and can be left blank.</p>
                    </div>

                    <div className="flex gap-2 mt-4">
                      <button
                        onClick={() => handleSubmit(false)}
                        className="inline-flex items-center gap-1 px-4 py-2 rounded-lg text-xs font-bold text-white bg-[#f97316] hover:bg-orange-600 transition cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" /> Yes, Submit
                      </button>
                      <button
                        onClick={() => setShowSubmitConfirm(false)}
                        className="inline-flex px-4 py-2 rounded-lg text-xs font-bold text-gray-700 bg-white border border-gray-200 hover:bg-gray-50 transition cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex justify-center">
                  <button
                    onClick={() => handleSubmit(false)}
                    disabled={submitted}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-8 py-3 rounded-lg text-base font-bold text-white bg-[#f97316] hover:bg-orange-600 active:bg-orange-700 disabled:opacity-50 disabled:pointer-events-none transition whitespace-nowrap cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    {submitted ? 'Submitting...' : 'Submit Exam'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Question */}
          {currentQ && (
            <div className="flex-1 flex flex-col min-h-0">
              
              {/* Question Title - Scrollable for long questions */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 mb-6 flex-shrink-0">

                <div className="flex gap-2.5 items-start flex-1 min-w-0">
                  <span className="text-lg font-bold text-gray-400 select-none flex-shrink-0">
                    {currentIdx + 1}.
                  </span>
                  <div className="flex-1 min-w-0 overflow-y-auto max-h-[40vh] pr-2">
                    {/* NOTE: image_url is intentionally NOT rendered here.
                        QuestionRenderer already renders question.image_url above the answer input.
                        Rendering it here too caused every question image to appear twice. */}
                    <h2
                      className="text-base font-semibold text-gray-900 leading-relaxed break-words"
                      dangerouslySetInnerHTML={{ __html: renderQuestionHtml(currentQ.question_text, currentQ.image_url) }}
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-shrink-0 self-end sm:self-start select-none">
                  <span className="bg-[#f97316] text-white text-xs font-semibold px-2 py-1 rounded border border-[#f97316]">
                    {currentQ.marks} {currentQ.marks === 1 ? 'Mark' : 'Marks'}
                  </span>
                </div>
              </div>

              {/* Answer Input */}
              <div className="flex-1 relative min-h-0">
                <QuestionRenderer
                  question={currentQ}
                  value={answers[currentQ.id] || ''}
                  onChange={(val, isTyping) => handleAnswer(currentQ.id, val, isTyping)}
                  allowImageUpload={true}
                />
                
                {/* Drawing tool button */}
                <button
                  onClick={() => setShowDrawingCanvas(true)}
                  className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-purple-100 border border-purple-300 text-purple-700 font-semibold text-sm hover:bg-purple-200 transition-all"
                >
                  <Pen className="w-4 h-4" />
                  Draw Answer
                </button>
              </div>

              {/* Navigation */}
              <div className="flex items-center justify-between gap-4 mt-8 pt-5 border-t border-gray-200 flex-shrink-0">
                
                <button
                  onClick={() => setCurrentIdx(i => Math.max(0, i - 1))}
                  disabled={currentIdx === 0}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg font-semibold text-xs text-gray-700 bg-white border border-gray-200 hover:bg-gray-50 active:bg-gray-100 disabled:opacity-30 disabled:pointer-events-none transition cursor-pointer select-none"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> Previous
                </button>
                
                <button
                  onClick={() => setCurrentIdx(i => Math.min(questions.length - 1, i + 1))}
                  disabled={currentIdx === questions.length - 1}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg font-semibold text-xs text-gray-700 bg-white border border-gray-200 hover:bg-gray-50 active:bg-gray-100 disabled:opacity-30 disabled:pointer-events-none transition cursor-pointer select-none"
                >
                  Next <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

            </div>
          )}

          {/* Submit Button - ONLY on last question */}
          {currentIdx === questions.length - 1 && (
            <div className="mt-4 border-t border-gray-200 pt-6">
              {showSubmitConfirm && (
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 mb-4">
                  <h4 className="font-bold text-gray-900 text-sm">Submit your exam?</h4>
                  <p className="text-xs text-gray-600 mt-0.5 leading-relaxed">
                    Your answers will be finalized and submitted immediately.
                  </p>
                  
                  {/* Optional Feedback Section */}
                  <div className="mt-4">
                    <label className="text-xs font-semibold text-gray-700 mb-1.5 block">
                      Exam Feedback (Optional)
                    </label>
                    <textarea
                      value={examFeedback}
                      onChange={(e) => setExamFeedback(e.target.value)}
                      placeholder="Share any comments about the exam, difficulty level, or technical issues you encountered..."
                      rows={3}
                      className="w-full px-3 py-2 border border-gray-300 text-sm text-gray-700 focus:border-[#f97316] focus:outline-none resize-none rounded-lg"
                    />
                    <p className="text-xs text-gray-500 mt-1">This is completely optional and can be left blank.</p>
                  </div>
                  
                  <div className="flex gap-2 mt-4">
                    <button 
                      onClick={() => handleSubmit(false)} 
                      className="inline-flex items-center gap-1 px-4 py-2 rounded-lg text-xs font-bold text-white bg-[#f97316] hover:bg-orange-600 transition cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" /> Yes, Submit
                    </button>
                    <button 
                      onClick={() => setShowSubmitConfirm(false)} 
                      className="inline-flex px-4 py-2 rounded-lg text-xs font-bold text-gray-700 bg-white border border-gray-200 hover:bg-gray-50 transition cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              <div className="flex justify-center">
                <button 
                  onClick={() => handleSubmit(false)} 
                  disabled={submitted} 
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-8 py-3 rounded-lg text-base font-bold text-white bg-[#f97316] hover:bg-orange-600 active:bg-orange-700 disabled:opacity-50 disabled:pointer-events-none transition whitespace-nowrap cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  {submitted ? 'Submitting...' : 'Submit Exam'}
                </button>
              </div>
            </div>
          )}

        </div>

      </div>

      {/* Drawing Canvas Modal */}
      {showDrawingCanvas && (
        <DrawingCanvas
          onSave={handleDrawingSave}
          onClose={() => setShowDrawingCanvas(false)}
        />
      )}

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