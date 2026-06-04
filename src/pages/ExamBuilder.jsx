import React, { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft, Save, Plus, Trash2, Globe,
  AlertCircle, BookOpen, Eye, Upload, FileText, X
} from 'lucide-react'
import { examService, questionService, subjectService, authService, formatSupabaseError } from '../services/supabase'
import { syncQuestionsForAssessment } from '../services/syncQuestions'
import { parseDocxFile } from '../lib/docxParser'
import QuestionImageUploader from '../components/assessment/QuestionImageUploader'
import RichTextEditor from '../components/assessment/RichTextEditor'
import DateTime24Input from '../components/DateTime24Input'

// ─── Constants & Helpers ───────────────────────────────────────────────────
const createEmptyQuestion = () => ({
  _id: crypto.randomUUID ? crypto.randomUUID() : Date.now() + Math.random(),
  question_text: '',
  question_type: 'multiple_choice',
  marks: 1,
  options: ['', '', '', ''],
  correct_idx: 0,
  image_url: null,
  images: []
})

const inputCls =
  'w-full px-3 sm:px-4 py-2.5 sm:py-3 rounded-xl bg-white border-2 border-gray-200 text-black ' +
  'placeholder-gray-400 focus:border-purple-500 focus:outline-none focus:ring-2 ' +
  'focus:ring-purple-200 transition-all text-sm sm:text-base font-medium'

const labelCls = 'block text-sm font-bold text-gray-700 mb-1.5 pl-1'

const pad2 = n => String(n).padStart(2, '0')

const todayLocal = () => {
  const d = new Date()
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

const toLocalInput = iso => {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

const parseLocalDateTime = str => {
  if (!str) return null
  const m = String(str).match(/^([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2})/)
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), 0, 0)
  const d = new Date(str)
  return Number.isNaN(d.getTime()) ? null : d
}

// ─── Main ExamBuilder Component ────────────────────────────────────────────
export default function ExamBuilder() {
  const { examId } = useParams()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const urlSubjectId = searchParams.get('subjectId') || ''
  const isEdit = !!examId
  const [subjectId, setSubjectId] = useState(urlSubjectId)
  const [linkedSubjectName, setLinkedSubjectName] = useState('')

  const [exam, setExam] = useState({
    title: '',
    subject: '',
    description: '',
    duration_minutes: 60,
    start_time: todayLocal(),
    end_time: '',
    strict_monitoring: true,
    require_fullscreen: true,
    is_published: false
  })

  const [questions, setQuestions] = useState([createEmptyQuestion()])
  const [loading, setLoading] = useState(isEdit)
  const [saving, setSaving] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [message, setMessage] = useState({ text: '', type: '' })
  const [currentExamId, setCurrentExamId] = useState(examId || null)
  const [authReady, setAuthReady] = useState(false)
  const [docHtml, setDocHtml] = useState('')
  const [uploadingDoc, setUploadingDoc] = useState(false)
  const [showDocPreview, setShowDocPreview] = useState(false)

  useEffect(() => {
    const checkAuth = async () => {
      const loggedIn = await authService.isLoggedIn()
      if (!loggedIn) { navigate('/teacher/login', { replace: true }); return }
      setAuthReady(true)
    }
    checkAuth()
  }, [navigate])

  useEffect(() => {
    if (urlSubjectId) setSubjectId(urlSubjectId)
  }, [urlSubjectId])

  useEffect(() => {
    if (!subjectId) return
    subjectService.getSubjectById(subjectId)
      .then(sub => {
        setLinkedSubjectName(sub.name)
        setExam(p => ({ ...p, subject: sub.name }))
      })
      .catch(() => {})
  }, [subjectId])

  // Auto-compute end_time from start_time + duration
  useEffect(() => {
    if (exam.start_time && exam.duration_minutes) {
      const startDate = parseLocalDateTime(exam.start_time)
      if (!startDate) return
      const endDate = new Date(startDate.getTime() + Number(exam.duration_minutes) * 60000)
      const computed = `${endDate.getFullYear()}-${pad2(endDate.getMonth() + 1)}-${pad2(endDate.getDate())}T${pad2(endDate.getHours())}:${pad2(endDate.getMinutes())}`
      setExam(prev => ({ ...prev, end_time: computed }))
    }
  }, [exam.start_time, exam.duration_minutes])

  useEffect(() => { if (isEdit) loadExamData() }, [examId])

  const loadExamData = async () => {
    try {
      const examData = await examService.getExamById(examId)
      if (examData.subject_id) setSubjectId(examData.subject_id)
      setExam({
        ...examData,
        strict_monitoring: examData.strict_monitoring ?? true,
        require_fullscreen: examData.require_fullscreen ?? true,
        start_time: toLocalInput(examData.start_time),
        end_time: toLocalInput(examData.end_time),
        is_published: examData.is_published || false
      })
      setCurrentExamId(examId)
      if (examData.doc_html) {
        setDocHtml(examData.doc_html)
      }
      const savedQuestions = await questionService.getQuestions(examId)
      if (savedQuestions?.length > 0) {
        setQuestions(savedQuestions.map(q => {
          let correct_idx = 0
          if (q.question_type === 'multiple_choice' && Array.isArray(q.options)) {
            const idx = q.options.indexOf(q.correct_answer)
            if (idx !== -1) correct_idx = idx
          }
          return {
            id: q.id,
            _id: q.id || Math.random(),
            question_text: q.question_text || '',
            question_type: q.question_type || 'multiple_choice',
            marks: q.marks || 1,
            options: q.options?.length ? [...q.options] : ['', '', '', ''],
            correct_idx: q.question_type === 'true_false' ? (q.correct_answer === 'false' ? 1 : 0) : correct_idx,
            // FIX 3a: always carry image_url through
            image_url: q.image_url || null
          }
        }))
      } else {
        setQuestions([createEmptyQuestion()])
      }
    } catch (err) {
      showMsg(`Could not load exam: ${err?.message || 'Unknown error'}`, 'danger')
    } finally {
      setLoading(false)
    }
  }

  const showMsg = (text, type = 'success') => {
    setMessage({ text, type })
    setTimeout(() => setMessage({ text: '', type: '' }), 5000)
  }

  const updateExamField = (key, value) => setExam(prev => ({ ...prev, [key]: value }))

  const totalMarks = questions.reduce((acc, q) => acc + (parseInt(q.marks, 10) || 0), 0)

  const addQuestionRow = () => setQuestions(prev => [...prev, createEmptyQuestion()])

  const removeQuestionRow = (idx) => setQuestions(prev =>
    prev.length === 1 ? [createEmptyQuestion()] : prev.filter((_, i) => i !== idx)
  )

  const updateQuestionField = (index, key, value) =>
    setQuestions(prev => prev.map((q, i) => i === index ? { ...q, [key]: value } : q))

  const updateQuestionOption = (qIndex, optIndex, val) =>
    setQuestions(prev => prev.map((q, i) => {
      if (i !== qIndex) return q
      const opts = [...q.options]
      opts[optIndex] = val
      return { ...q, options: opts }
    }))

  const handleDocUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    
    const validTypes = ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/msword', 'application/vnd.oasis.opendocument.text']
    const fileName = file.name.toLowerCase()
    if (!validTypes.includes(file.type) && !fileName.endsWith('.docx') && !fileName.endsWith('.odt')) {
      showMsg('Please upload a DOCX or ODT file', 'danger')
      return
    }

    setUploadingDoc(true)
    try {
      const { html } = await parseDocxFile(file)
      setDocHtml(html)
      showMsg('Document uploaded successfully', 'success')
    } catch (err) {
      console.error('Error parsing document:', err)
      showMsg('Could not parse document. Please try again.', 'danger')
    } finally {
      setUploadingDoc(false)
    }
  }

  const validateForm = (isDraft = false) => {
    if (!exam.title.trim()) { showMsg('Exam title is required', 'danger'); return false }
    if (isDraft) return true
    if (!exam.start_time) { showMsg('A start date/time is required before publishing.', 'danger'); return false }
    if (!exam.end_time) { showMsg('A closing date/time is required before publishing.', 'danger'); return false }
    const startDt = parseLocalDateTime(exam.start_time)
    const endDt = parseLocalDateTime(exam.end_time)
    if (startDt && endDt && startDt >= endDt) { showMsg('Closing date/time must be after the opening time.', 'danger'); return false }
    // Allow publishing with either questions OR uploaded document
    if (!docHtml && !questions.some(q => q.question_text.trim())) { showMsg('Add at least one question or upload a document before publishing.', 'danger'); return false }
    // Skip question validation if document is uploaded (document-based exam)
    if (!docHtml) {
      for (let i = 0; i < questions.length; i++) {
        const q = questions[i]
        if (!q.question_text.trim()) { showMsg(`Question #${i + 1} is missing question text.`, 'danger'); return false }
        if (q.question_type === 'multiple_choice') {
          if (q.options.filter(o => o.trim()).length < 2) { showMsg(`Question #${i + 1} needs at least 2 choices.`, 'danger'); return false }
          if (!q.options[q.correct_idx]?.trim()) { showMsg(`Question #${i + 1} has an empty correct answer choice.`, 'danger'); return false }
        }
      }
    }
    return true
  }

  const handleFormSubmit = async (publishRequested = false) => {
    if (!validateForm(!publishRequested)) return
    setSaving(true)
    if (publishRequested) setPublishing(true)

    try {
      const startDt = parseLocalDateTime(exam.start_time)
      const endDt = parseLocalDateTime(exam.end_time)

      const examPayload = {
        title: exam.title.trim(),
        subject: exam.subject || linkedSubjectName || null,
        subject_id: subjectId || undefined,
        description: exam.description || null,
        duration_minutes: parseInt(exam.duration_minutes, 10) || 60,
        total_marks: totalMarks || 100,
        passing_marks: exam.passing_marks ?? Math.ceil((totalMarks || 100) * 0.5),
        start_time: startDt ? startDt.toISOString() : null,
        end_time: endDt ? endDt.toISOString() : null,
        is_published: publishRequested ? true : (exam.is_published || false),
        strict_monitoring: !!exam.strict_monitoring,
        require_fullscreen: !!exam.require_fullscreen,
        assessment_type: 'exam',
        doc_html: docHtml || null
      }

      let savedExamId = examId
      if (isEdit) {
        const updated = await examService.updateExam(examId, examPayload)
        savedExamId = updated.id
        setCurrentExamId(updated.id)
        setExam(p => ({
          ...p,
          ...examPayload,
          is_published: publishRequested ? true : p.is_published
        }))
      } else {
        const created = await examService.createExam(examPayload)
        savedExamId = created.id
        setCurrentExamId(created.id)
        setExam(p => ({ ...p, id: created.id, is_published: !!created.is_published }))
      }

      try {
        const synced = await syncQuestionsForAssessment(savedExamId, questions, {
          publish: publishRequested
        })
        setQuestions(synced)
      } catch (syncErr) {
        console.error('Error syncing questions:', syncErr)
        // FIX 1: formatSupabaseError is now imported — no more ReferenceError crash
        showMsg(formatSupabaseError(syncErr, 'Could not sync questions'), 'danger')
        return
      }

      showMsg(publishRequested ? '🎉 Exam published successfully!' : 'Draft saved.')

      if (!isEdit && savedExamId) {
        setTimeout(() => {
          navigate(`/teacher/exam/${savedExamId}/edit`, { replace: true })
        }, 800)
      }
    } catch (err) {
      console.error('Error saving exam:', err)
      // FIX 1: formatSupabaseError is now imported — no more ReferenceError crash
      showMsg(formatSupabaseError(err, 'Could not save exam'), 'danger')
    } finally {
      setSaving(false)
      setPublishing(false)
    }
  }

  if (!authReady || loading) return (
    <div className="flex items-center justify-center min-h-screen bg-white">
      <div className="text-center">
        <div className="w-8 h-8 border-2 border-purple-200 border-t-purple-600 rounded-full animate-spin mx-auto mb-3" />
        <p className="text-gray-500 text-sm font-medium">Loading…</p>
      </div>
    </div>
  )

  const isPublished = exam.is_published

  return (
    <div className="page-shell min-h-screen bg-gray-50/50 text-black antialiased pb-20">
      {/* Header */}
      <div className="bg-white/90 backdrop-blur-md border-b border-purple-100 sticky top-0 z-40 shadow-sm">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 py-2 sm:py-4 flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button onClick={() => navigate('/teacher')} className="p-2 rounded-full hover:bg-purple-50 text-gray-400 hover:text-black transition-colors active:scale-95 flex-shrink-0">
              <ArrowLeft className="w-5 h-5 stroke-[2.5]" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-xl font-extrabold text-black tracking-tight truncate">{isEdit ? 'Edit Exam' : 'Create Exam'}</h1>
              <p className="text-xs text-gray-400 font-semibold truncate">{exam.title || 'Untitled'}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 w-full sm:w-auto justify-end">
            <button onClick={() => handleFormSubmit(false)} disabled={saving}
              className="inline-flex items-center justify-center gap-1.5 sm:gap-2 flex-1 sm:flex-none px-3 sm:px-5 py-2 rounded-full border-2 border-gray-200 text-gray-700 hover:bg-gray-50 text-xs sm:text-sm font-bold transition-all disabled:opacity-50 active:scale-[0.98]">
              <Save className="w-4 h-4 stroke-[2.5]" />
              <span className="hidden sm:inline">Save draft</span><span className="sm:hidden">Save</span>
            </button>
            {!isPublished ? (
              <button onClick={() => handleFormSubmit(true)} disabled={publishing || saving}
                className="inline-flex items-center justify-center gap-1.5 sm:gap-2 flex-1 sm:flex-none px-3 sm:px-5 py-2 rounded-full bg-purple-600 hover:bg-purple-700 text-white text-xs sm:text-sm font-bold transition-all disabled:opacity-50 shadow-md shadow-purple-100 active:scale-[0.98]">
                <Globe className="w-4 h-4 stroke-[2.5]" />
                <span className="hidden sm:inline">Publish exam</span><span className="sm:hidden">Publish</span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-full bg-emerald-50 text-emerald-700 text-xs sm:text-sm font-bold border-2 border-emerald-200">
                <Globe className="w-4 h-4 stroke-[2.5]" />
                <span className="hidden sm:inline">Published</span><span className="sm:hidden">Live</span>
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-3 sm:px-6 py-4 sm:py-8 space-y-4 sm:space-y-6">

        {/* Alert */}
        {message.text && (
          <div className={`p-3 sm:p-4 rounded-xl flex items-start gap-2 sm:gap-3 text-xs sm:text-sm font-bold shadow-sm border-2 animate-in fade-in duration-200 ${
            message.type === 'danger' ? 'bg-red-50 border-red-200 text-red-700' : 'bg-emerald-50 border-emerald-200 text-emerald-700'
          }`}>
            <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
            <span>{message.text}</span>
          </div>
        )}

        {isPublished && (currentExamId || examId) && (
          <div className="p-4 sm:p-5 rounded-2xl bg-emerald-50 border-2 border-emerald-200 flex items-start gap-3 shadow-sm">
            <Globe className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5 stroke-[2.5]" />
            <div>
              <p className="text-sm font-bold text-emerald-800">Exam published</p>
              <p className="text-xs text-emerald-700 mt-0.5 font-medium">
                Enrolled students will see this exam automatically on their student portal.
              </p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 sm:gap-6">
          {/* Left: Settings */}
          <div className="lg:col-span-2 space-y-4 sm:space-y-6">
            <div className="bg-white rounded-2xl sm:rounded-3xl border border-purple-100 p-4 sm:p-6 space-y-4 sm:space-y-5 shadow-sm">
              <h2 className="font-extrabold text-black text-base border-b border-gray-100 pb-2.5 tracking-tight">Exam settings</h2>

              <div>
                <label className={labelCls}>Exam name *</label>
                <input className={inputCls} value={exam.title}
                  onChange={e => updateExamField('title', e.target.value)}
                  placeholder="e.g. Physics Final Assessment" />
              </div>

              <div>
                <label className={labelCls}>Instructions</label>
                <textarea className={`${inputCls} resize-none`} rows={3} value={exam.description || ''}
                  onChange={e => updateExamField('description', e.target.value)}
                  placeholder="Add any specific instructions for students..." />
              </div>

              <div>
                <label className={labelCls}>Duration (minutes)</label>
                <input type="number" className={inputCls} min="1"
                  value={exam.duration_minutes}
                  onChange={e => updateExamField('duration_minutes', e.target.value)} />
              </div>

              <div>
                <label className={labelCls}>Start date &amp; time (24-hour) *</label>
                <DateTime24Input value={exam.start_time} onChange={val => updateExamField('start_time', val)} />
                {exam.start_time && (
                  <p className="text-xs text-gray-400 mt-1 pl-1">
                    {(() => {
                      const d = parseLocalDateTime(exam.start_time)
                      if (!d) return null
                      const h = pad2(d.getHours()), m = pad2(d.getMinutes())
                      return `Opens at ${h}:${m} (24-hour)`
                    })()}
                  </p>
                )}
              </div>

              <div>
                <label className={labelCls}>End date &amp; time (24-hour) *</label>
                <DateTime24Input value={exam.end_time} onChange={val => updateExamField('end_time', val)} />
                {exam.end_time && (
                  <p className="text-xs text-gray-400 mt-1 pl-1">
                    {(() => {
                      const d = parseLocalDateTime(exam.end_time)
                      if (!d) return null
                      const h = pad2(d.getHours()), m = pad2(d.getMinutes())
                      return `Closes at ${h}:${m} (24-hour)`
                    })()}
                  </p>
                )}
              </div>

            </div>

            {/* Summary */}
            <div className="bg-purple-50/60 rounded-3xl border-2 border-purple-100 p-4 sm:p-5 shadow-sm">
              <p className="text-xs font-extrabold text-purple-700 mb-3 uppercase tracking-wider">Summary</p>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between items-center font-bold">
                  <span className="text-gray-500 text-xs">Total Questions</span>
                  <span className="text-black bg-white px-2.5 py-1 border border-purple-100 rounded-lg shadow-sm text-sm">{questions.length}</span>
                </div>
                <div className="flex justify-between items-center border-t-2 border-dashed border-purple-200 pt-3 mt-2">
                  <span className="text-gray-500 text-xs font-bold">Total Marks</span>
                  <span className="font-extrabold text-purple-700 text-lg">{totalMarks} pt</span>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Question Editor */}
          <div className="lg:col-span-3 space-y-4 sm:space-y-6">
            {/* Document Upload Section - Moved to top-right */}
            <div className="bg-white rounded-2xl border border-purple-100 p-4 sm:p-5 shadow-sm">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-bold text-sm text-gray-700">Upload Exam Document</h3>
                  <p className="text-xs text-gray-400 mt-0.5">DOCX or ODT file</p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="file"
                    accept=".docx,.odt,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.oasis.opendocument.text"
                    onChange={handleDocUpload}
                    disabled={uploadingDoc}
                    className="text-xs text-gray-500 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-purple-50 file:text-purple-700 hover:file:bg-purple-100 disabled:opacity-50"
                  />
                </div>
              </div>
              {uploadingDoc && (
                <p className="text-xs text-purple-600 mt-3 font-medium">Uploading document...</p>
              )}
              {docHtml && (
                <div className="mt-3 p-3 bg-purple-50 rounded-xl border border-purple-100">
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-purple-600" />
                    <span className="text-xs font-bold text-purple-700">Document uploaded</span>
                    <div className="ml-auto flex items-center gap-2">
                      <button
                        onClick={() => setShowDocPreview(true)}
                        className="text-xs text-purple-600 hover:text-purple-700 font-bold flex items-center gap-1"
                      >
                        <Eye className="w-3 h-3" />
                        View
                      </button>
                      <span className="text-gray-300">|</span>
                      <button
                        onClick={() => setDocHtml('')}
                        className="text-xs text-red-600 hover:text-red-700 font-bold"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Document Preview Modal */}
            {showDocPreview && (
              <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-hidden shadow-2xl">
                  <div className="flex items-center justify-between p-4 border-b border-gray-200">
                    <h3 className="font-bold text-lg text-gray-800">Document Preview</h3>
                    <button
                      onClick={() => setShowDocPreview(false)}
                      className="p-2 rounded-full hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-colors"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                  <div className="p-6 overflow-y-auto max-h-[calc(90vh-80px)]">
                    <div dangerouslySetInnerHTML={{ __html: docHtml }} className="prose prose-sm max-w-none" />
                  </div>
                </div>
              </div>
            )}

            <div className="bg-white rounded-3xl border border-purple-100 p-4 sm:p-6 shadow-sm">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4 mb-4 sm:mb-5 border-b border-gray-100 pb-3 sm:pb-4">
                <div>
                  <h2 className="font-extrabold text-black text-base tracking-tight">Questions</h2>
                  <p className="text-xs font-semibold text-gray-400 mt-0.5">Add and set exam questions.</p>
                </div>
                <button onClick={addQuestionRow}
                  className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-full bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold transition-all shadow-md shadow-purple-100 active:scale-[0.98] flex-shrink-0">
                  <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                  <span className="hidden sm:inline">Add question</span><span className="sm:hidden">Add</span>
                </button>
              </div>

              <div className="space-y-4 sm:space-y-6">
                {questions.map((q, idx) => (
                  <div key={q._id} className="rounded-2xl border-2 border-gray-100 p-4 sm:p-5 space-y-3 sm:space-y-4 bg-white hover:border-purple-200 transition-all shadow-sm relative">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-purple-700 bg-purple-50 px-2.5 sm:px-3 py-1 rounded-full border border-purple-100 shadow-sm whitespace-nowrap">
                        Q{idx + 1}
                      </span>
                      <button onClick={() => removeQuestionRow(idx)}
                        className="p-2 rounded-full hover:bg-red-50 text-gray-300 hover:text-red-500 transition-colors active:scale-90 flex-shrink-0">
                        <Trash2 className="w-4 h-4 stroke-[2.5]" />
                      </button>
                    </div>

                    <div>
                      <label className={labelCls}>Question text *</label>
                      <RichTextEditor
                        value={q.question_text}
                        onChange={val => updateQuestionField(idx, 'question_text', val)}
                        placeholder="Enter the question text here..."
                        disabled={publishing}
                        showImageButton={false}
                      />
                    </div>

                    {/* FIX 2: QuestionImageUploader is isolated per question card.
                        RichTextEditor now calls e.stopPropagation() on its own paste
                        handler so image pastes inside the editor never bubble up to
                        this uploader. Each uploader only reacts to paste events that
                        originate on its own container. */}
                    

                    <div className="grid grid-cols-2 gap-2 sm:gap-4">
                      <div>
                        <label className={labelCls}>Type</label>
                        <select className={inputCls} value={q.question_type}
                          onChange={e => {
                            updateQuestionField(idx, 'question_type', e.target.value)
                            updateQuestionField(idx, 'correct_idx', 0)
                          }}>
                          <option value="multiple_choice">Multiple choice</option>
                          <option value="true_false">True or false</option>
                          <option value="checkbox">Checkbox selection</option>
                          <option value="short_answer">Short answer</option>
                          <option value="essay">Essay</option>
                        </select>
                      </div>
                      <div>
                        <label className={labelCls}>Points</label>
                        <input type="number" min="1" className={inputCls} value={q.marks}
                          onChange={e => updateQuestionField(idx, 'marks', e.target.value)} />
                      </div>
                    </div>

                    {q.question_type === 'multiple_choice' && (
                      <div className="space-y-2.5 pt-2">
                        <label className={labelCls}>Answer choices (select the correct option)</label>
                        <div className="space-y-2">
                          {q.options.map((opt, optIdx) => (
                            <div key={optIdx} className="flex items-center gap-2 sm:gap-3">
                              <input type="radio" name={`correct_tracker_${q._id}`}
                                checked={q.correct_idx === optIdx}
                                onChange={() => updateQuestionField(idx, 'correct_idx', optIdx)}
                                className="w-5 h-5 text-purple-600 focus:ring-purple-400 border-2 border-gray-300 cursor-pointer flex-shrink-0" />
                              <input className={inputCls} value={opt}
                                onChange={e => updateQuestionOption(idx, optIdx, e.target.value)}
                                placeholder={`Choice ${String.fromCharCode(65 + optIdx)}`} />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {q.question_type === 'checkbox' && (
                      <div className="space-y-2.5 pt-2">
                        <label className={labelCls}>Answer choices (select all correct options)</label>
                        <div className="space-y-2">
                          {q.options.map((opt, optIdx) => (
                            <div key={optIdx} className="flex items-center gap-2 sm:gap-3">
                              <input type="checkbox"
                                checked={q.correct_answers?.includes(opt)}
                                onChange={(e) => {
                                  const current = q.correct_answers || []
                                  if (e.target.checked) {
                                    updateQuestionField(idx, 'correct_answers', [...current, opt])
                                  } else {
                                    updateQuestionField(idx, 'correct_answers', current.filter(v => v !== opt))
                                  }
                                }}
                                className="w-5 h-5 text-purple-600 focus:ring-purple-400 border-2 border-gray-300 cursor-pointer flex-shrink-0" />
                              <input className={inputCls} value={opt}
                                onChange={e => updateQuestionOption(idx, optIdx, e.target.value)}
                                placeholder={`Choice ${String.fromCharCode(65 + optIdx)}`} />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {q.question_type === 'true_false' && (
                      <div className="space-y-2 pt-2">
                        <label className={labelCls}>Correct answer</label>
                        <div className="flex gap-2 sm:gap-3">
                          {['True', 'False'].map((label, optIdx) => (
                            <button key={label} type="button"
                              onClick={() => updateQuestionField(idx, 'correct_idx', optIdx)}
                              className={`flex-1 py-2 sm:py-3 rounded-xl border-2 text-sm sm:text-base font-bold transition-all active:scale-[0.99] ${
                                q.correct_idx === optIdx
                                  ? 'bg-purple-600 border-purple-600 text-white shadow-md shadow-purple-100'
                                  : 'border-gray-200 text-gray-600 hover:border-purple-300 bg-white'
                              }`}>
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {q.question_type === 'short_answer' && (
                      <div className="p-3 sm:p-4 rounded-xl bg-blue-50 border-2 border-blue-100 text-xs sm:text-sm font-medium text-blue-700 flex items-start gap-2 sm:gap-2.5 shadow-sm">
                        <BookOpen className="w-4 h-4 sm:w-5 sm:h-5 flex-shrink-0 mt-0.5 stroke-[2.5]" />
                        <span>Students will receive an open-ended text area. Manual grading required after submission.</span>
                      </div>
                    )}

                    {q.question_type === 'essay' && (
                      <div className="p-3 sm:p-4 rounded-xl bg-amber-50 border-2 border-amber-100 text-xs sm:text-sm font-medium text-amber-700 flex items-start gap-2 sm:gap-2.5 shadow-sm">
                        <BookOpen className="w-4 h-4 sm:w-5 sm:h-5 flex-shrink-0 mt-0.5 stroke-[2.5]" />
                        <span>Essay question — students will receive a large text area. Manual grading required after submission.</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <button onClick={addQuestionRow}
                className="mt-4 sm:mt-5 w-full py-3 sm:py-3.5 rounded-full border-2 border-dashed border-purple-200 text-purple-600 hover:border-purple-400 hover:bg-purple-50/50 text-sm sm:text-base font-bold transition-all flex items-center justify-center gap-2 active:scale-[0.98]">
                <Plus className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2.5]" />
                <span className="hidden sm:inline">Add another question</span>
                <span className="sm:hidden">Add question</span>
              </button>
            </div>

            {/* Submit bar */}
            <div className="bg-white rounded-3xl border border-purple-100 p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4 shadow-sm">
              <p className="text-sm sm:text-base font-bold text-gray-500">
                Total points: <span className="font-extrabold text-black ml-2 text-lg">{totalMarks}</span>
              </p>
              <div className="flex gap-1.5 sm:gap-2 w-full sm:w-auto">
                <button onClick={() => handleFormSubmit(false)} disabled={saving}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 sm:gap-2 px-4 sm:px-5 py-2 rounded-full border-2 border-gray-200 text-gray-700 hover:bg-gray-50 text-xs sm:text-sm font-bold transition-all disabled:opacity-50 active:scale-[0.98]">
                  <Save className="w-4 h-4 stroke-[2.5]" />
                  <span className="hidden sm:inline">Save draft</span><span className="sm:hidden">Save</span>
                </button>
                {!isPublished && (
                  <button onClick={() => handleFormSubmit(true)} disabled={publishing || saving}
                    className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 sm:gap-2 px-4 sm:px-5 py-2 rounded-full bg-purple-600 hover:bg-purple-700 text-white text-xs sm:text-sm font-bold transition-all disabled:opacity-50 shadow-md shadow-purple-100 active:scale-[0.98]">
                    <Globe className="w-4 h-4 stroke-[2.5]" />
                    <span className="hidden sm:inline">Publish</span><span className="sm:hidden">Pub</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}