import React, { useState, useEffect, useMemo } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  ArrowLeft, Download, AlertCircle, Save, Loader,
  FileText, MessageSquare, X, Pen
} from 'lucide-react'
import { examService, resultsService, subjectService, formatSupabaseError } from '../services/supabase'
// FIX 1: Import parseServerDate so late detection uses timezone-safe comparison
import { parseServerDate } from '../utils/helpers'
import RedPenMarker from '../components/assessment/RedPenMarker'
import TeacherSidebar from '../components/TeacherSidebar'

// Grace period (ms) – submissions within 60 s of deadline are NOT marked late.
// Accounts for network latency and minor server/client clock drift.
const LATE_GRACE_MS = 60_000

function getTotalAwarded(marksObj) {
  if (!marksObj || typeof marksObj !== 'object') return null
  const vals = Object.values(marksObj)
  if (!vals.length) return null
  return vals.reduce((a, b) => a + (Number(b) || 0), 0)
}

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
  return qText.replace(
    /!\[([^\]]*)\]\(([^)]+)\)/g,
    '<img src="$2" alt="$1" class="rounded-xl max-w-full mb-2 border border-gray-200 object-contain max-h-64" onerror="this.style.display=\'none\'" />'
  )
}

// ─── ExamBooklet ──────────────────────────────────────────────────────────────
function ExamBooklet({ submission, exam, onSave, saving, onBack, onReleaseToggle, releasing }) {
  const [marks,       setMarks]       = useState({})
  const [comments,    setComments]    = useState({})
  const [openComment, setOpenComment] = useState({})
  // Single drawing state keyed by question id, shared across the whole booklet
  const [drawings,    setDrawings]    = useState({})
  const [dirtyDrawings, setDirtyDrawings] = useState({})

  // Global pen toggle - when active, can mark any question in the booklet
  const [globalPenActive, setGlobalPenActive] = useState(false)

  const answers = submission?.answers || []

  // Initialise state from submission data whenever the submission changes
  useEffect(() => {
    const raw = submission?.marks_awarded
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      const normalized = {}
      for (const [k, v] of Object.entries(raw)) normalized[String(k)] = v
      setMarks(normalized)
    } else {
      setMarks({})
    }

    setComments(
      submission?.question_comments && typeof submission.question_comments === 'object'
        ? { ...submission.question_comments } : {}
    )
    setOpenComment({})

    // Load saved drawings from DB
    setDrawings(
      submission?.question_drawings && typeof submission.question_drawings === 'object'
        ? { ...submission.question_drawings } : {}
    )
    setDirtyDrawings({})
    setGlobalPenActive(false)
  }, [submission?.id, submission?.marks_awarded, submission?.question_comments, submission?.question_drawings])

  const totalAwarded = useMemo(
    () => Object.values(marks).reduce((s, m) => s + (Number(m) || 0), 0),
    [marks]
  )
  const examTotal = exam?.total_marks || 100
  const pct = examTotal > 0 ? ((totalAwarded / examTotal) * 100).toFixed(1) : 0

  const handleMark = (qId, value, max) => {
    const key = qId == null ? '' : String(qId)
    const n = value === '' ? '' : Math.min(Math.max(Number(value) || 0, 0), max)
    setMarks(prev => ({ ...prev, [key]: n }))
  }

  /**
   * FIX 2: Called by each question's RedPenMarker when a stroke ends.
   * Merges into shared drawings state; marks as dirty (unsaved).
   */
  const handleDrawingSave = (qId, drawingData) => {
    const key = qId == null ? '' : String(qId)
    setDrawings(prev => ({ ...prev, [key]: drawingData }))
    setDirtyDrawings(prev => ({ ...prev, [key]: true }))
  }

  const handleSave = () => {
    setDirtyDrawings({})
    onSave({
      marks_awarded: marks,
      question_comments: comments,
      // FIX 2: Include question_drawings so they persist to DB
      question_drawings: drawings,
      graded_at: new Date().toISOString()
    })
  }

  return (
    <div className="page-shell min-h-screen bg-gray-50">
      {/* Sticky top bar */}
      <div className="sticky top-0 z-30 bg-white border-b border-gray-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <button onClick={onBack} className="flex items-center gap-1.5 text-sm font-semibold text-gray-600 hover:text-gray-900">
            <ArrowLeft className="w-4 h-4" /> Back
          </button>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto">
            <button
              onClick={() => setGlobalPenActive(!globalPenActive)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border-2 text-xs font-bold transition-all ${
                globalPenActive
                  ? 'bg-red-50 border-red-400 text-red-700'
                  : 'border-gray-200 text-gray-600 hover:border-red-300 hover:text-red-600'
              }`}
            >
              <Pen className="w-3.5 h-3.5" />
              {globalPenActive ? 'Close pen' : 'Red pen'}
            </button>
            <span className="text-sm text-gray-700">
              <strong>{totalAwarded} / {examTotal}</strong> <span className="text-gray-500">({pct}%)</span>
            </span>
            {Object.keys(dirtyDrawings).length > 0 && (
              <span className="text-xs font-semibold text-amber-600 bg-amber-50 border border-amber-200 px-2 py-1 rounded-lg">
                Unsaved annotations
              </span>
            )}
            <button
              onClick={() => onReleaseToggle?.(submission)}
              disabled={releasing}
              className={`inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg font-semibold text-sm disabled:opacity-50 ${
                submission.results_released
                  ? 'border border-gray-300 text-gray-700 hover:bg-gray-50'
                  : 'bg-[#f97316] text-white hover:bg-orange-600'
              }`}
            >
              {submission.results_released ? 'Revoke' : 'Release'}
            </button>
            <button
              onClick={handleSave}
              disabled={saving}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#1a2744] hover:bg-[#0f1829] text-white font-semibold text-sm disabled:opacity-50"
            >
              {saving ? <><Loader className="w-4 h-4 animate-spin" /> Saving…</> : <><Save className="w-4 h-4" /> Save</>}
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 overflow-hidden">
        <div className="bg-white border border-gray-200 rounded-lg shadow-sm overflow-hidden">
          {/* Header */}
          <div className="border-b border-gray-200 px-6 py-6">
            <div className="flex flex-col sm:flex-row items-start justify-between gap-6">
              <div>
                <h1 className="text-2xl font-bold text-gray-900 mb-4">{exam?.title}</h1>
                <div className="space-y-2 text-sm">
                  <div className="flex gap-4">
                    <span className="text-gray-500">Student:</span>
                    <span className="font-semibold text-gray-900">{submission.student?.full_name || '—'}</span>
                  </div>
                  <div className="flex gap-4">
                    <span className="text-gray-500">Questions:</span>
                    <span className="font-semibold text-gray-900">{answers.length}</span>
                  </div>
                  <div className="flex gap-4">
                    <span className="text-gray-500">Submitted:</span>
                    <span className="font-semibold text-gray-900">
                      {submission.submitted_at ? new Date(submission.submitted_at).toLocaleString() : 'Pending'}
                    </span>
                  </div>
                </div>
              </div>
              <div className="border border-gray-300 px-6 py-4 text-center rounded-lg bg-gray-50">
                <p className="text-xs font-bold uppercase tracking-wide text-gray-500 mb-2">Total Marks</p>
                <p className="text-3xl font-bold text-gray-900">{totalAwarded}</p>
                <p className="text-xs text-gray-500 mt-2">of {examTotal}</p>
              </div>
            </div>
          </div>

          {/* Document-based exam: Render uploaded document as file */}
          {exam?.doc_html && (
            <div className="border-b border-gray-200 px-6 py-6">
              <div className="bg-gray-50 border border-gray-200 rounded-lg p-6 overflow-y-auto max-h-[60vh]">
                <div dangerouslySetInnerHTML={{ __html: exam.doc_html }} />
              </div>
            </div>
          )}

          {/* Questions */}
          {answers.length === 0 ? (
            <div className="px-6 py-12 text-center text-gray-500">
              <FileText className="w-8 h-8 mx-auto mb-2 text-gray-300" />
              <p className="font-semibold">No questions in this exam</p>
            </div>
          ) : (
            answers.map((answer, idx) => {
              const qId = answer.question_id != null ? String(answer.question_id) : `q-${idx}`
              const max = Number(answer.max_marks || 0)
              const awarded = marks[qId] ?? ''
              const isOpen = openComment[qId]
              const isLast = idx === answers.length - 1
              const existingDrawing = drawings[qId] || null
              const hasUnsaved = !!dirtyDrawings[qId]

              return (
                <div key={qId} className={`flex flex-col sm:flex-row ${!isLast ? 'border-b border-gray-200' : ''} min-w-0 overflow-hidden`}>
                  <div className="flex-1 px-6 py-6 min-w-0 overflow-hidden">
                    <div className="flex gap-3 mb-4">
                      <span className="text-sm font-bold text-gray-400 flex-shrink-0">{idx + 1}.</span>
                      <div className="flex-1 min-w-0 overflow-hidden">
                        {/* Question image */}
                        {answer.image_url && (
                          <img
                            src={answer.image_url}
                            alt="Question"
                            className="rounded-lg max-w-full mb-3 border border-gray-200 object-contain max-h-48"
                            onError={e => { e.target.style.display = 'none' }}
                          />
                        )}
                        {/* Question text with inline images */}
                        <p
                          className="text-sm font-semibold text-gray-900 leading-relaxed whitespace-pre-wrap break-words w-full"
                          dangerouslySetInnerHTML={{ __html: renderQuestionHtml(answer.question_text, answer.image_url) }}
                        />
                      </div>
                    </div>

                    <div className="ml-7 min-w-0 overflow-hidden">
                      <p className="text-xs font-bold uppercase tracking-wide text-gray-500 mb-2">Student Answer</p>

                      {/*
                        RedPenMarker wraps each answer independently.
                        globalPenActive allows marking any question in the booklet
                        without having to activate/deactivate per question.
                      */}
                      <RedPenMarker
                        onSave={(drawingData) => handleDrawingSave(qId, drawingData)}
                        existingDrawing={existingDrawing}
                        disabled={false}
                        forceActive={globalPenActive}
                        onActivate={() => setGlobalPenActive(true)}
                        onDeactivate={() => setGlobalPenActive(false)}
                      >
                        <div className="border border-gray-200 bg-gray-50 px-4 py-3 min-h-24 rounded-lg w-full min-w-0 overflow-hidden">
                          {/* FIX 3: Render student answer with image markdown support */}
                          {answer.student_answer != null && String(answer.student_answer).length > 0 ? (
                            <div
                              className="text-sm text-gray-800 whitespace-pre-wrap break-words overflow-wrap-anywhere max-w-full"
                              dangerouslySetInnerHTML={{
                                __html: String(answer.student_answer)
                                  .replace(/!\[([^\]]*)\]\(([^)]+)\)/g,
                                    '<img src="$2" alt="$1" class="rounded-lg max-w-full mt-2 mb-2 border border-gray-200 object-contain max-h-48" onerror="this.style.display=\'none\'" />')
                                  .replace(/\n/g, '<br/>')
                              }}
                            />
                          ) : (
                            <p className="text-sm text-gray-400 italic">No answer provided</p>
                          )}
                        </div>
                      </RedPenMarker>

                      {hasUnsaved && (
                        <p className="text-xs text-amber-600 mt-1 font-semibold">
                          ● Annotation not yet saved — click Save above
                        </p>
                      )}

                      {/* Comment toggle */}
                      <div className="mt-3">
                        <button
                          onClick={() => setOpenComment(prev => ({ ...prev, [qId]: !isOpen }))}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-gray-600 hover:text-[#f97316] transition-colors"
                        >
                          <MessageSquare className="w-3 h-3" />
                          {isOpen ? 'Hide' : 'Comment'} {comments[qId] && <span className="text-orange-500">●</span>}
                        </button>
                        {isOpen && (
                          <textarea
                            value={comments[qId] || ''}
                            onChange={e => setComments(prev => ({ ...prev, [qId]: e.target.value }))}
                            rows={2}
                            placeholder="Add feedback…"
                            className="mt-2 w-full px-3 py-2 border border-gray-200 text-sm text-gray-700 focus:border-[#f97316] focus:outline-none resize-none rounded-lg"
                          />
                        )}
                        {!isOpen && comments[qId] && (
                          <p className="mt-2 text-xs text-gray-600 border-l-2 border-orange-300 pl-2">{comments[qId]}</p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Marks input column */}
                  <div className="w-full sm:w-24 border-t sm:border-t-0 sm:border-l border-gray-200 flex flex-row sm:flex-col items-center justify-between sm:justify-start gap-2 pt-4 sm:pt-6 px-6 pb-4">
                    <p className="text-xs font-bold uppercase tracking-wide text-gray-500">Marks</p>
                    <input
                      type="number" min={0} max={max} step={0.5} value={awarded}
                      onChange={e => handleMark(qId, e.target.value, max)}
                      className="w-14 text-center text-2xl font-bold text-gray-900 border-b-2 border-gray-300 focus:border-[#f97316] focus:outline-none bg-transparent"
                      placeholder="—"
                    />
                    <p className="text-xs text-gray-500">/ {max}</p>
                    {awarded !== '' && max > 0 && (
                      <p className="text-xs font-semibold text-[#f97316]">{((Number(awarded) / max) * 100).toFixed(0)}%</p>
                    )}
                  </div>
                </div>
              )
            })
          )}

          {/* Footer totals */}
          {answers.length > 0 && (
            <div className="border-t border-gray-200 px-6 py-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 bg-gray-50">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-gray-500 mb-1">Total</p>
                <p className="text-xl font-bold text-gray-900">
                  {totalAwarded} <span className="text-sm font-semibold text-gray-500">/ {examTotal}</span>
                  <span className="ml-3 text-lg font-bold text-[#f97316]">{pct}%</span>
                </p>
              </div>
              <button onClick={handleSave} disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1a2744] hover:bg-[#0f1829] text-white font-semibold text-sm disabled:opacity-50">
                {saving ? <><Loader className="w-4 h-4 animate-spin" /> Saving…</> : <><Save className="w-4 h-4" /> Save</>}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ─── SubmissionList ────────────────────────────────────────────────────────────
function SubmissionList({ exam, submissions, students, onSelect, onExportCSV, onRelease, onRevoke, onReleaseAll, releasingId }) {
  const gradedCount = submissions.filter(
    s => s.marks_awarded && Object.keys(s.marks_awarded).length > 0
  ).length

  const submissionMap = new Map()
  submissions.forEach(sub => { if (sub.student_id) submissionMap.set(String(sub.student_id), sub) })

  const allStudents = (students || []).map(student => {
    const submission = submissionMap.get(String(student.id))
    const total = submission ? getTotalAwarded(submission.marks_awarded) : null
    const graded = total !== null
    const submitted = !!submission

    /*
     * FIX 1 — Late submission detection:
     * Use parseServerDate() for timezone-safe comparison (Supabase returns UTC ISO
     * strings with 'Z'; DateTime24Input stores them correctly as UTC via .toISOString()).
     * Apply a LATE_GRACE_MS tolerance so submissions within 60 s of the deadline
     * (due to network latency or minor clock drift) are never flagged as late.
     */
    let isLate = false
    if (submitted && exam?.end_time && submission?.submitted_at) {
      const endAt = parseServerDate(exam.end_time)
      const submittedAt = parseServerDate(submission.submitted_at)
      if (endAt && submittedAt) {
        isLate = submittedAt.getTime() > endAt.getTime() + LATE_GRACE_MS
      }
    }

    return { ...student, submission, total, graded, submitted, results_released: submission?.results_released || false, isLate }
  })

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 sticky top-0 z-30">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-gray-900">{exam?.title || 'Submissions'}</h1>
            <p className="text-xs text-gray-500 mt-1">
              <span className="text-[#f97316] font-semibold">{gradedCount} graded</span>
              <span className="mx-2 text-gray-300">·</span>
              <span className="text-gray-600">{submissions.length - gradedCount} pending</span>
            </p>
          </div>
          <div className="flex gap-2 w-full sm:w-auto">
            <button
              onClick={onReleaseAll}
              disabled={!submissions.some(s => s.marks_awarded && Object.keys(s.marks_awarded).length > 0)}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#f97316] text-white font-semibold text-sm disabled:opacity-40 hover:bg-orange-600 transition-colors"
            >
              Release all
            </button>
            <button
              onClick={onExportCSV}
              disabled={!submissions.length}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#1a2744] text-white font-semibold text-sm disabled:opacity-40 hover:bg-[#0f1829] transition-colors"
            >
              <Download className="w-4 h-4" /> Export
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-6">
        {allStudents.length === 0 ? (
          <div className="bg-white rounded-lg border border-gray-200 p-12 text-center">
            <FileText className="w-8 h-8 text-gray-300 mx-auto mb-3" />
            <p className="font-semibold text-gray-700">No students</p>
          </div>
        ) : (
          <div className="space-y-2">
            {allStudents.map((student, i) => {
              const notSubmitted = !student.submitted
              return (
                <div key={student.id} className="bg-white rounded-lg border border-gray-200 px-4 py-3 flex items-center gap-3 hover:border-gray-300 transition-colors">
                  <span className="text-sm font-semibold text-gray-400 w-6 text-right shrink-0">{i + 1}.</span>
                  <div className="w-9 h-9 rounded-full bg-[#1a2744] flex items-center justify-center font-bold text-white text-xs shrink-0">
                    {(student.full_name || 'S')[0].toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-gray-900 text-sm truncate">{student.full_name || 'Unknown'}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="flex items-center gap-1.5">
                      {notSubmitted ? (
                        <span className="text-xs font-semibold text-gray-500 bg-gray-100 px-2 py-1 rounded-full">Not submitted</span>
                      ) : student.isLate ? (
                        <>
                          <span className="text-xs font-semibold text-purple-700 bg-purple-50 px-2 py-1 rounded-full">Late Submission</span>
                          {student.graded && (
                            <span className="text-xs font-semibold text-gray-600 bg-gray-100 px-2 py-1 rounded-full">{student.total} / {exam?.total_marks}</span>
                          )}
                        </>
                      ) : student.graded ? (
                        <>
                          <span className="text-xs font-semibold text-[#f97316] bg-orange-50 px-2 py-1 rounded-full">Graded</span>
                          <span className="text-xs font-semibold text-gray-600 bg-gray-100 px-2 py-1 rounded-full">{student.total} / {exam?.total_marks}</span>
                        </>
                      ) : (
                        <span className="text-xs font-semibold text-amber-700 bg-amber-50 px-2 py-1 rounded-full">Submitted</span>
                      )}
                    </div>

                    {!notSubmitted && (
                      <>
                        {student.results_released ? (
                          <button onClick={() => onRevoke?.(student.submission)} disabled={releasingId === student.submission.id}
                            className="px-2 py-1 text-xs font-semibold rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50 transition-colors">
                            Revoke
                          </button>
                        ) : student.graded ? (
                          <button onClick={() => onRelease?.(student.submission)} disabled={releasingId === student.submission.id}
                            className="px-2 py-1 text-xs font-semibold rounded-lg bg-[#f97316] text-white hover:bg-orange-600 disabled:opacity-50 transition-colors">
                            Release
                          </button>
                        ) : null}
                        <button onClick={() => onSelect?.(student.submission)}
                          className="px-3 py-1 text-xs font-semibold rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 transition-colors">
                          Grade
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </main>
    </div>
  )
}

// ─── Root ExamResults ─────────────────────────────────────────────────────────
export default function ExamResults() {
  const { examId } = useParams()
  const navigate   = useNavigate()

  const [exam,        setExam]        = useState(null)
  const [submissions, setSubmissions] = useState([])
  const [students,    setStudents]    = useState([])
  const [loading,     setLoading]     = useState(true)
  const [error,       setError]       = useState('')
  const [selected,    setSelected]    = useState(null)
  const [saving,      setSaving]      = useState(false)
  const [releasingId, setReleasingId] = useState(null)

  useEffect(() => { loadData() }, [examId])

  const updateSubmissionRelease = (id, released) => {
    setSubmissions(prev => prev.map(s => (s.id === id ? { ...s, results_released: released } : s)))
    setSelected(prev => (prev?.id === id ? { ...prev, results_released: released } : prev))
  }

  const handleRelease = async (sub) => {
    setReleasingId(sub.id)
    try {
      if (!sub.marks_awarded || Object.keys(sub.marks_awarded || {}).length === 0) {
        setError('Cannot release results: no marks saved. Save marks first.')
        setReleasingId(null)
        return
      }
      await resultsService.releaseResults(sub.id)
      updateSubmissionRelease(sub.id, true)
      setError('')
    } catch (err) {
      setError(formatSupabaseError(err, 'Could not release results'))
    } finally {
      setReleasingId(null)
    }
  }

  const handleRevoke = async (sub) => {
    setReleasingId(sub.id)
    try {
      await resultsService.revokeResults(sub.id)
      updateSubmissionRelease(sub.id, false)
      setError('')
    } catch (err) {
      setError(formatSupabaseError(err, 'Could not revoke results'))
    } finally {
      setReleasingId(null)
    }
  }

  const handleReleaseAll = async () => {
    const graded = submissions.filter(
      s => s.marks_awarded && Object.keys(s.marks_awarded).length > 0 && !s.results_released
    )
    for (const sub of graded) {
      try {
        await resultsService.releaseResults(sub.id)
        updateSubmissionRelease(sub.id, true)
      } catch (err) {
        setError(formatSupabaseError(err, 'Could not release all results'))
        return
      }
    }
    setError('')
  }

  const handleReleaseToggle = (sub) => {
    if (sub.results_released) handleRevoke(sub)
    else handleRelease(sub)
  }

  const loadData = async () => {
    try {
      const examData = await examService.getExamById(examId)
      setExam(examData)
      const [data, subjectStudents] = await Promise.all([
        resultsService.getExamSubmissions(examId),
        subjectService.getSubjectStudents(examData?.subject_id)
      ])
      setSubmissions(data || [])
      setStudents(subjectStudents || [])
    } catch (err) {
      setError(err.message || 'Failed to load submissions.')
    } finally {
      setLoading(false)
    }
  }

  const handleSelectSubmission = async (sub) => {
    setError('')
    setSelected(sub)
  }

  /**
   * FIX 2: Save marks + comments + drawings to DB.
   * question_drawings is now included in the DB update (see supabase.js fix).
   * Students see these drawings when they open their marked booklet.
   */
  const handleSaveMarks = async (markData) => {
    if (!selected) return
    setSaving(true)
    try {
      const saved = await resultsService.saveSubmissionMarks(selected.id, markData)
      const merged = {
        ...markData,
        marks_awarded: saved.marks_awarded ?? markData.marks_awarded,
        graded_at: saved.graded_at ?? markData.graded_at,
        // Always use the drawings from markData (what we just saved) to ensure persistence
        question_drawings: markData.question_drawings
      }
      setSubmissions(prev => prev.map(s => s.id === selected.id ? { ...s, ...merged } : s))
      setSelected(prev => ({ ...prev, ...merged }))
      setError('')
    } catch (err) {
      setError(err.message || 'Failed to save marks.')
    } finally {
      setSaving(false)
    }
  }

  const handleExportCSV = () => {
    const headers = ['Name', 'Marks', 'Total', 'Percent', 'Submitted', 'Graded at']
    const rows = submissions.map(sub => {
      const awarded = getTotalAwarded(sub.marks_awarded)
      const pct = typeof awarded === 'number' && exam?.total_marks
        ? ((awarded / exam.total_marks) * 100).toFixed(1) + '%' : ''
      return [sub.student?.full_name, awarded ?? '', exam?.total_marks, pct,
        sub.submitted_at ? new Date(sub.submitted_at).toLocaleString() : '',
        sub.graded_at ? new Date(sub.graded_at).toLocaleString() : '']
    })
    let csv = headers.join(',') + '\n'
    rows.forEach(r => { csv += r.map(c => `"${c ?? ''}"`).join(',') + '\n' })
    const a = document.createElement('a')
    a.href = 'data:text/csv;charset=utf-8,' + encodeURIComponent(csv)
    a.download = `${exam?.title || 'results'}-grades.csv`
    a.click()
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-gray-200 border-t-[#f97316] rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#f8f9fc] flex antialiased overflow-x-hidden" style={{ fontFamily: "'Inter', sans-serif" }}>
      <TeacherSidebar />

      <div className="flex-1 flex flex-col lg:pl-60 min-w-0">
        {error && (
          <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 max-w-md w-full mx-4 p-4 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm font-medium flex gap-2 shadow-lg">
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
            <span>{error}</span>
            <button onClick={() => setError('')} className="ml-auto text-red-400 hover:text-red-700 font-bold">✕</button>
          </div>
        )}
        {selected ? (
          <ExamBooklet
            submission={selected} exam={exam} onSave={handleSaveMarks} saving={saving}
            onBack={() => setSelected(null)} onReleaseToggle={handleReleaseToggle}
            releasing={releasingId === selected?.id}
          />
        ) : (
          <SubmissionList
            exam={exam} submissions={submissions} students={students}
            onSelect={handleSelectSubmission} onExportCSV={handleExportCSV}
            onRelease={handleRelease} onRevoke={handleRevoke}
            onReleaseAll={handleReleaseAll} releasingId={releasingId}
          />
        )}
      </div>
    </div>
  )
}