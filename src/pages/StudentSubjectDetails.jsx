import React, { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  AlertCircle, BookOpen, BookMarked, Clock, CheckCircle,
  ChevronRight, FileText, LogIn, ArrowLeft, Calendar, Lock,
  Video, StickyNote, Star, File
} from 'lucide-react'
import { studentService, formatSupabaseError } from '../services/supabase'
import { parseServerDate } from '../utils/helpers'

function fmtDate(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

function getStatus(exam) {
  const now = new Date()
  const notOpenYet = exam.start_time && parseServerDate(exam.start_time) > now
  const isOverdue = exam.end_time && new Date(exam.end_time) < now && !exam.submitted_at
  const isLateAllowed = exam.allow_late_submissions && isOverdue
  if (exam.submitted_at) return 'done'
  if (notOpenYet) return 'locked'
  // Check late submissions BEFORE overdue - if late submissions allowed, show as late
  if (isLateAllowed) return 'late'
  if (isOverdue) return 'overdue'
  if (exam.attempt_id) return 'inprogress'
  return 'available'
}

// ── Single assessment row ──────────────────────────────────────────────────────
function AssessmentRow({ exam, onStart, isAssignment }) {
  const status = getStatus(exam)
  const marksTotal = exam.marks_awarded && typeof exam.marks_awarded === 'object'
    ? Object.values(exam.marks_awarded).reduce((s, n) => s + (Number(n) || 0), 0)
    : null

  const statusConfig = {
    available:  { dot: 'bg-emerald-400',  label: 'Ready',       labelCls: 'text-emerald-700 bg-emerald-50 border-emerald-200', btnBg: 'bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700' },
    inprogress: { dot: 'bg-amber-400 animate-pulse', label: 'In Progress', labelCls: 'text-amber-700 bg-amber-50 border-amber-200', btnBg: 'bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700' },
    done:       { dot: 'bg-blue-400',     label: 'Done',        labelCls: 'text-blue-700 bg-blue-50 border-blue-200', btnBg: 'bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700' },
    locked:     { dot: 'bg-gray-300',     label: 'Not open yet',labelCls: 'text-gray-500 bg-gray-50 border-gray-200', btnBg: 'bg-gray-300' },
    overdue:    { dot: 'bg-red-400',      label: 'Overdue',     labelCls: 'text-red-700 bg-red-50 border-red-200', btnBg: 'bg-gray-300' },
    late:       { dot: 'bg-purple-400',   label: 'Late',        labelCls: 'text-purple-700 bg-purple-50 border-purple-200', btnBg: 'bg-gradient-to-r from-purple-500 to-purple-600 hover:from-purple-600 hover:to-purple-700' },
  }

  const cfg = statusConfig[status]

  return (
    <div className={`flex items-center gap-4 px-6 py-5 rounded-3xl border-2 transition-all
      ${status === 'inprogress' ? 'border-amber-300 bg-amber-50/50' :
        status === 'done'       ? 'border-blue-200 bg-blue-50/50' :
        status === 'overdue'    ? 'border-red-200 bg-red-50/50' :
        status === 'late'       ? 'border-purple-200 bg-purple-50/50' :
        status === 'locked'     ? 'border-gray-200 bg-white opacity-60' :
        'border-gray-200 bg-white hover:border-orange-300 hover:shadow-lg'}`}
    >
      {/* Status dot */}
      <span className={`w-3 h-3 rounded-full shrink-0 ${cfg.dot}`} />

      {/* Title + meta */}
      <div className="flex-1 min-w-0">
        <p className="font-black text-[#1a2744] text-base leading-snug truncate">{exam.title}</p>
        <div className="flex items-center gap-3 mt-1.5 flex-wrap">
          {exam.duration_minutes && !exam.is_optional_duration && (
            <span className="flex items-center gap-1.5 text-sm text-gray-500 font-bold">
              <Clock className="w-4 h-4" />{exam.duration_minutes} min
            </span>
          )}
          {exam.end_time && status !== 'done' && (
            <span className={`text-sm font-bold ${new Date(exam.end_time) < new Date(Date.now() + 86400000) ? 'text-red-500' : 'text-gray-500'}`}>
              Due {fmtDate(exam.end_time)}
            </span>
          )}
          {status === 'done' && exam.submitted_at && (
            <span className="text-sm text-gray-500 font-bold">Submitted {fmtDate(exam.submitted_at)}</span>
          )}
        </div>
      </div>

      {/* Status pill */}
      <span className={`text-xs font-extrabold uppercase tracking-wide px-3 py-1.5 rounded-full border shrink-0 hidden sm:inline ${cfg.labelCls}`}>
        {cfg.label}
      </span>

      {/* Action */}
      <div className="shrink-0 ml-2">
        {status === 'done' ? (
          exam.results_released && marksTotal !== null ? (
            <div className="flex items-center gap-3">
              <span className="text-lg font-extrabold text-emerald-600">{marksTotal} pts</span>
              {exam.attempt_id && (
                <button
                  onClick={() => onStart(exam, true)}
                  className="px-4 py-2.5 rounded-2xl bg-emerald-100 hover:bg-emerald-200 text-emerald-700 text-sm font-bold transition-all"
                >
                  View script
                </button>
              )}
            </div>
          ) : (
            <span className="text-sm text-gray-400 font-bold">Awaiting results</span>
          )
        ) : status === 'locked' ? (
          <Lock className="w-5 h-5 text-gray-300" />
        ) : status === 'overdue' ? (
          <span className="text-sm text-red-400 font-bold">Closed</span>
        ) : (
          <button
            onClick={() => onStart(exam)}
            className={`flex items-center gap-2 px-6 py-3 rounded-2xl text-sm font-bold text-white transition-all active:scale-95 shadow-md ${cfg.btnBg}`}
          >
            {status === 'inprogress' ? 'Continue' : isAssignment ? 'Start Assignment' : 'Start Exam'}
            <ChevronRight className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  )
}

// ── Section block ──────────────────────────────────────────────────────────────
function AssessmentSection({ title, icon: Icon, color, items, onStart, isAssignment, emptyText }) {
  const colorMap = {
    orange: { header: 'from-orange-500 to-orange-400', icon: 'bg-orange-100 text-orange-600', border: 'border-orange-200' },
    emerald: { header: 'from-emerald-500 to-emerald-400', icon: 'bg-emerald-100 text-emerald-600', border: 'border-emerald-200' },
  }
  const c = colorMap[color]

  return (
    <div className={`rounded-3xl border-2 ${c.border} overflow-hidden bg-white shadow-lg`}>
      {/* Section header */}
      <div className={`bg-gradient-to-r ${c.header} px-6 py-5 flex items-center gap-4`}>
        <div className={`w-12 h-12 rounded-2xl ${c.icon} flex items-center justify-center shadow-md`}>
          <Icon className="w-6 h-6" />
        </div>
        <div>
          <h2 className="text-white font-extrabold text-lg tracking-tight">{title}</h2>
          <p className="text-white/80 text-sm font-bold">{items.length} {items.length === 1 ? 'item' : 'items'}</p>
        </div>
      </div>

      {/* Items */}
      <div className="p-5 space-y-4">
        {items.length === 0 ? (
          <div className="py-12 text-center">
            <FileText className="w-12 h-12 text-gray-200 mx-auto mb-3" />
            <p className="text-base text-gray-400 font-bold">{emptyText}</p>
          </div>
        ) : (
          items.map(exam => (
            <AssessmentRow
              key={exam.id}
              exam={exam}
              onStart={onStart}
              isAssignment={isAssignment}
            />
          ))
        )}
      </div>
    </div>
  )
}

// ── Main ───────────────────────────────────────────────────────────────────────
export default function StudentSubjectDetails() {
  const { token, subjectId } = useParams()
  const navigate = useNavigate()

  const [loading, setLoading] = useState(true)
  const [starting, setStarting] = useState(false)
  const [startError, setStartError] = useState('')
  const [error, setError] = useState('')
  const [student, setStudent] = useState(null)
  const [subjectData, setSubjectData] = useState(null)
  const [successMessage, setSuccessMessage] = useState('')

  useEffect(() => {
    if (!token || !subjectId) { setError('Invalid portal link.'); setLoading(false); return }
    loadSubjectDetails()
    
    // Check for submission success from navigation state
    const locationState = window.history.state?.state
    if (locationState?.submissionSuccess) {
      setSuccessMessage(`"${locationState.examTitle}" submitted successfully! (${locationState.answered}/${locationState.total} questions answered)`)
      // Clear the state after showing the message
      setTimeout(() => setSuccessMessage(''), 5000)
    }
  }, [token, subjectId])

  const loadSubjectDetails = async () => {
    setLoading(true)
    try {
      const data = await studentService.getPortalData(token)
      setStudent(data.student)
      const found = data.subjects.find(s => s.subject.id === subjectId)
      if (!found) { setError('Subject not found.'); setLoading(false); return }
      setSubjectData(found)
      sessionStorage.setItem('student_name', data.student.full_name)
      sessionStorage.setItem('portal_token', token)
    } catch (err) {
      setError(formatSupabaseError(err, 'Could not load subject details'))
    } finally {
      setLoading(false)
    }
  }

  const handleStartExam = async (exam, viewOnly = false) => {
    const isAssignment = exam.assessment_type === 'assignment'
    setStartError('')

    if (viewOnly && exam.attempt_id) {
      navigate(`/student/portal/${token}/booklet/${exam.attempt_id}`)
      return
    }

    if (exam.attempt_id) {
      sessionStorage.setItem('exam_id', exam.id)
      sessionStorage.setItem('start_time', exam.attempt?.start_time || new Date().toISOString())
      if (isAssignment) navigate(`/assignment/take/${exam.attempt_id}`)
      else navigate(`/join?exam=${exam.id}&from_portal=1`)
      return
    }

    setStarting(true)
    try {
      const result = await studentService.startAttemptFromPortal(token, exam.id)
      sessionStorage.setItem('exam_id', result.examId)
      sessionStorage.setItem('start_time', result.startTime)
      sessionStorage.setItem('student_name', result.studentName)
      if (isAssignment) navigate(`/assignment/take/${result.attemptId}`)
      else {
        sessionStorage.setItem('portal_attempt_id', result.attemptId)
        navigate(`/join?exam=${exam.id}&from_portal=1`)
      }
    } catch (err) {
      setStartError(formatSupabaseError(err, 'Could not start assessment'))
    } finally {
      setStarting(false)
    }
  }

  // ── Loading ────────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="min-h-screen bg-[#f8f9fc] flex items-center justify-center">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-orange-200 border-t-[#f97316] rounded-full animate-spin mx-auto mb-3" />
          <p className="text-gray-500 text-sm font-bold">Loading…</p>
        </div>
      </div>
    )
  }

  // ── Error ──────────────────────────────────────────────────────────────────
  if (error || !subjectData) {
    return (
      <div className="min-h-screen bg-[#f8f9fc] flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl border border-gray-200 p-8 max-w-md w-full text-center shadow-sm">
          <AlertCircle className="w-12 h-12 text-red-400 mx-auto mb-4" />
          <h2 className="font-bold text-[#1a2744] mb-2">{error || 'Subject not found'}</h2>
          <button
            onClick={() => navigate(`/student/portal/${token}`)}
            className="mt-2 px-6 py-2 rounded-xl bg-[#f97316] text-white font-bold text-sm"
          >
            Back to Portal
          </button>
        </div>
      </div>
    )
  }

  const { subject, upcoming = [], available = [], inProgress = [], completed = [], notes = [] } = subjectData
  const allExams = [...inProgress, ...available, ...upcoming, ...completed].filter(e => e.assessment_type !== 'assignment')
  const allAssignments = [...inProgress, ...available, ...upcoming, ...completed].filter(e => e.assessment_type === 'assignment')

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-purple-50 to-pink-50">

      {/* Starting overlay */}
      {starting && (
        <div className="fixed inset-0 bg-white/80 backdrop-blur-sm z-50 flex items-center justify-center">
          <div className="text-center">
            <div className="w-8 h-8 border-2 border-orange-200 border-t-[#f97316] rounded-full animate-spin mx-auto mb-3" />
            <p className="text-gray-500 text-sm font-bold">Opening assessment…</p>
          </div>
        </div>
      )}

      {/* Header */}
      <header className="bg-white/80 backdrop-blur-md border-b-2 border-purple-200 sticky top-0 z-30 shadow-sm">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-5 flex items-center gap-4">
          <button
            onClick={() => navigate(`/student/portal/${token}`)}
            className="p-3 rounded-2xl border-2 border-purple-200 hover:border-purple-400 hover:bg-purple-50 text-purple-600 hover:text-purple-700 transition-all shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl sm:text-3xl font-black text-[#1a2744] truncate">{subject.name}</h1>
            <p className="text-sm text-purple-600 font-bold mt-0.5">
              Teacher: {subjectData.tutor?.full_name || subjectData.tutor?.email || 'Not assigned'}
            </p>
          </div>
        </div>
      </header>

      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-8">

        {/* Class Link Button */}
        {subject.class_link && (
          <a
            href={subject.class_link}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-2 px-6 py-4 rounded-2xl bg-gradient-to-r from-blue-500 to-purple-500 text-white font-black text-lg shadow-lg hover:shadow-xl transition-all"
          >
            <Video className="w-6 h-6" /> Join Class
          </a>
        )}

        {/* Notes Section */}
        {notes && notes.length > 0 && (
          <div className="bg-white rounded-3xl border-2 border-yellow-300 shadow-lg overflow-hidden">
            <div className="bg-gradient-to-r from-yellow-400 to-yellow-500 px-6 py-5 flex items-center gap-4">
              <div className="w-12 h-12 bg-white/20 rounded-2xl flex items-center justify-center shadow-md">
                <StickyNote className="w-6 h-6 text-white" />
              </div>
              <div>
                <h2 className="text-white font-extrabold text-lg">Teacher's Notes</h2>
                <p className="text-yellow-100 font-bold text-sm">{notes.length} {notes.length === 1 ? 'note' : 'notes'}</p>
              </div>
            </div>
            <div className="p-5 space-y-4">
              {notes.map(note => (
                <div key={note.id} className="bg-yellow-50 rounded-2xl p-5 border-2 border-yellow-200">
                  <h3 className="font-black text-[#1a2744] text-lg mb-2 flex items-center gap-2">
                    <Star className="w-5 h-5 text-yellow-500" />
                    {note.title}
                  </h3>
                  {note.content && (
                    <p className="text-gray-700 font-bold text-base whitespace-pre-wrap">{note.content}</p>
                  )}
                  {note.file_url && (
                    <a
                      href={note.file_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 text-sm font-bold text-blue-600 hover:text-blue-700 mt-3 bg-blue-100 px-4 py-2 rounded-xl"
                    >
                      <File className="w-4 h-4" /> Download {note.file_name}
                    </a>
                  )}
                  <p className="text-xs text-gray-400 font-bold mt-3">
                    {new Date(note.created_at).toLocaleDateString()}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Success message */}
        {successMessage && (
          <div className="p-5 rounded-3xl flex items-start gap-3 text-base font-bold border-2 bg-emerald-50 border-emerald-300 text-emerald-700 shadow-md">
            <CheckCircle className="w-6 h-6 shrink-0 mt-0.5" />
            <span>{successMessage}</span>
          </div>
        )}

        {/* Start error */}
        {startError && (
          <div className="p-5 rounded-3xl flex items-start gap-3 text-base font-bold border-2 bg-red-50 border-red-300 text-red-700 shadow-md">
            <AlertCircle className="w-6 h-6 shrink-0 mt-0.5" />
            <span>{startError}</span>
          </div>
        )}

        {allExams.length === 0 && allAssignments.length === 0 ? (
          <div className="bg-white rounded-3xl border-2 border-gray-200 p-20 text-center shadow-lg">
            <FileText className="w-16 h-16 text-gray-200 mx-auto mb-4" />
            <p className="font-black text-2xl text-gray-400">No assessments yet</p>
            <p className="text-base text-gray-300 mt-2 font-bold">Check back later!</p>
          </div>
        ) : (
          <>
            <AssessmentSection
              title="Exams"
              icon={BookOpen}
              color="orange"
              items={allExams}
              onStart={handleStartExam}
              isAssignment={false}
              emptyText="No exams posted yet"
            />
            <AssessmentSection
              title="Assignments"
              icon={BookMarked}
              color="emerald"
              items={allAssignments}
              onStart={handleStartExam}
              isAssignment={true}
              emptyText="No assignments posted yet"
            />
          </>
        )}
      </div>
    </div>
  )
}