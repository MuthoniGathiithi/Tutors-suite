import React, { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft, Save, Globe, AlertCircle, FileText,
  Loader2, Eye, Plus, X,
  Shield, ShieldOff, Timer, TimerOff, BookOpen, Upload
} from 'lucide-react'
import { examService, questionService, subjectService, authService, formatSupabaseError } from '../services/supabase'
import { normalizeQuestionType, QUESTION_TYPES } from '../lib/questionTypes'
import { syncQuestionsForAssessment, mapDbQuestionToBuilder } from '../services/syncQuestions'
import { parseDocxFile } from '../lib/docxParser'
import QuestionRenderer from '../components/assessment/QuestionRenderer'
import QuestionImageUploader from '../components/assessment/QuestionImageUploader'
import RichTextEditor from '../components/assessment/RichTextEditor'
import DateTime24Input from '../components/DateTime24Input'

// ─── Helpers ──────────────────────────────────────────────────────────────
const inputCls =
  'w-full px-3 sm:px-4 py-2.5 sm:py-3 rounded-xl bg-white border-2 border-gray-200 text-black ' +
  'placeholder-gray-400 focus:border-emerald-500 focus:outline-none focus:ring-2 ' +
  'focus:ring-emerald-200 transition-all text-sm sm:text-base font-medium'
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

// ─── Toggle Switch ────────────────────────────────────────────────────────
function Toggle({ checked, onChange, label, sublabel, icon: Icon, activeColor = 'bg-emerald-500' }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={`w-full flex items-center gap-4 p-4 rounded-2xl border-2 transition-all duration-300 text-left active:scale-[0.98] cursor-pointer ${
        checked
          ? 'border-emerald-300 bg-emerald-50'
          : 'border-gray-200 bg-gray-50/50 opacity-70 hover:opacity-90'
      }`}
    >
      <div className={`flex-shrink-0 w-10 h-10 rounded-xl flex items-center justify-center ${checked ? 'bg-emerald-100' : 'bg-gray-100'}`}>
        <Icon className={`w-5 h-5 ${checked ? 'text-emerald-600' : 'text-gray-400'}`} />
      </div>
      <div className="flex-1 min-w-0">
        <p className={`font-bold text-sm ${checked ? 'text-emerald-900' : 'text-gray-600'}`}>{label}</p>
        {sublabel && <p className="text-xs text-gray-500 mt-0.5">{sublabel}</p>}
      </div>
      <div className={`relative flex-shrink-0 w-11 h-6 rounded-full transition-colors duration-300 ${checked ? activeColor : 'bg-gray-300'}`}>
        <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-md transition-transform duration-300 ${checked ? 'translate-x-5' : 'translate-x-0'}`} />
      </div>
    </button>
  )
}

// ─── Question preview card ────────────────────────────────────────────────
function QuestionPreviewCard({ q, idx }) {
  const [answer, setAnswer] = useState('')
  const previewQ = {
    id: q._id || `preview-${idx}`,
    question_text: q.question_text,
    question_type: normalizeQuestionType(q.question_type),
    options: q.options || [],
    image_url: q.image_url || null
  }
  return (
    <div className="rounded-2xl border-2 border-gray-100 p-4 sm:p-5 bg-white space-y-3 hover:border-emerald-200 transition-all">
      <div className="flex items-start gap-3">
        <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-100 flex-shrink-0">Q{idx + 1}</span>
        <p className="text-sm font-semibold text-gray-800">{q.question_text}</p>
      </div>
      {q.image_url && (
        <img
          src={q.image_url}
          alt="Question"
          className="rounded-xl max-w-full border border-gray-200 object-contain max-h-48"
          onError={e => { e.target.style.display = 'none' }}
          onLoad={e => { e.target.style.display = 'block' }}
        />
      )}
      <QuestionRenderer question={previewQ} value={answer} onChange={val => setAnswer(val)} />
    </div>
  )
}

// ─── Main AssignmentBuilder ───────────────────────────────────────────────
export default function AssignmentBuilder() {
  const { assignmentId } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const urlSubjectId = searchParams.get('subjectId') || ''
  const isEdit = !!assignmentId
  const [subjectId, setSubjectId] = useState(urlSubjectId)

  const [form, setForm] = useState({
    title: '',
    subject: '',
    instructions: '',
    due_date: '',
    monitoring_enabled: false,
    duration_enabled: false,
    duration_hours: 1,
    start_time: todayLocal(),
    end_time: '',
    is_published: false
  })

  const [questions, setQuestions] = useState([])
  const [loading, setLoading] = useState(isEdit)
  const [saving, setSaving] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [message, setMessage] = useState({ text: '', type: '' })
  const [authReady, setAuthReady] = useState(false)
  const [currentId, setCurrentId] = useState(assignmentId || null)
  const [showStudentPreview, setShowStudentPreview] = useState(false)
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
      .then(sub => setForm(f => ({ ...f, subject: sub.name })))
      .catch(() => {})
  }, [subjectId])

  useEffect(() => { if (isEdit) loadData() }, [assignmentId])

  const loadData = async () => {
    try {
      const data = await examService.getExamById(assignmentId)
      if (data.subject_id) setSubjectId(data.subject_id)
      setForm({
        title: data.title || '',
        subject: data.subject || '',
        instructions: data.description || data.instructions || '',
        monitoring_enabled: data.monitoring_enabled ?? false,
        duration_enabled: !!data.duration_minutes,
        duration_hours: (data.duration_minutes || 60) / 60,
        due_date: toLocalInput(data.end_time),
        start_time: toLocalInput(data.start_time) || todayLocal(),
        end_time: toLocalInput(data.end_time) || '',
        is_published: data.is_published || false
      })
      setCurrentId(assignmentId)
      if (data.doc_html) {
        setDocHtml(data.doc_html)
      }
      const dbQuestions = await questionService.getQuestions(assignmentId)
      if (dbQuestions?.length) {
        setQuestions(dbQuestions.map(mapDbQuestionToBuilder))
      } else if (data.parsed_questions_json) {
        try {
          const parsed = JSON.parse(data.parsed_questions_json)
          setQuestions(
            (parsed || []).map(q => ({
              ...q,
              question_type: normalizeQuestionType(q.question_type),
              // FIX 3b: migrate old `images` array format → image_url so images
              // appear correctly in student view and the marking screen
              image_url: q.image_url || (Array.isArray(q.images) && q.images[0]) || null
            }))
          )
        } catch { /* ignore */ }
      }
    } catch (err) {
      showMsg(`Could not load assignment: ${err.message}`, 'danger')
    } finally {
      setLoading(false)
    }
  }

  const showMsg = (text, type = 'success') => {
    setMessage({ text, type })
    setTimeout(() => setMessage({ text: '', type: '' }), 5000)
  }

  const setField = (key, val) => setForm(prev => ({ ...prev, [key]: val }))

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

  const isPublished = form.is_published

  const handleSave = async (publish = false) => {
    if (!form.title.trim()) { showMsg('Assignment title is required', 'danger'); return }
    if (publish && !form.due_date) { showMsg('Due date is required before publishing.', 'danger'); return }
    // Allow publishing with either questions OR uploaded document
    if (publish && !docHtml && !questions.length) { showMsg('Add at least one question or upload a document before publishing.', 'danger'); return }

    setSaving(true)
    if (publish) setPublishing(true)

    try {
      const startDt = parseLocalDateTime(form.start_time)
      const dueDt = parseLocalDateTime(form.due_date)

      const payload = {
        title: form.title.trim(),
        subject: form.subject || null,
        subject_id: subjectId || undefined,
        description: form.instructions || null,
        assessment_type: 'assignment',
        monitoring_enabled: form.monitoring_enabled,
        is_optional_duration: !form.duration_enabled,
        duration_minutes: form.duration_enabled ? (parseInt(form.duration_hours, 10) * 60 || null) : null,
        start_time: startDt ? startDt.toISOString() : null,
        end_time: dueDt ? dueDt.toISOString() : null,
        is_published: publish ? true : (isPublished || false),
        parsed_questions_json: questions.length ? JSON.stringify(questions) : null,
        doc_html: docHtml || null
      }

      let savedId = currentId
      if (isEdit) {
        await examService.updateExam(assignmentId, payload)
        savedId = assignmentId
      } else {
        const created = await examService.createExam(payload)
        savedId = created.id
        setCurrentId(created.id)
      }

      if (publish) setForm(f => ({ ...f, is_published: true }))

      if (questions.length) {
        try {
          const synced = await syncQuestionsForAssessment(savedId, questions, { publish })
          setQuestions(synced)
        } catch (syncErr) {
          console.error('Error syncing questions:', syncErr)
          showMsg(formatSupabaseError(syncErr, 'Could not sync questions'), 'danger')
          return
        }
      }

      showMsg(publish ? '🎉 Assignment published!' : 'Draft saved.')

      if (!isEdit && savedId) {
        setTimeout(() => {
          navigate(`/teacher/assignment/${savedId}/edit`, { replace: true })
        }, 800)
      }
    } catch (err) {
      showMsg(formatSupabaseError(err, 'Could not save assignment'), 'danger')
    } finally {
      setSaving(false)
      setPublishing(false)
    }
  }

  if (!authReady || loading) return (
    <div className="flex items-center justify-center min-h-screen bg-white">
      <div className="text-center">
        <div className="w-8 h-8 border-2 border-emerald-200 border-t-emerald-600 rounded-full animate-spin mx-auto mb-3" />
        <p className="text-gray-500 text-sm font-medium">Loading…</p>
      </div>
    </div>
  )

  return (
    <div className="page-shell min-h-screen bg-gray-50/50 text-black antialiased pb-20">
      {/* Header */}
      <div className="bg-white/90 backdrop-blur-md border-b border-emerald-100 sticky top-0 z-40 shadow-sm">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 py-2 sm:py-4 flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button onClick={() => navigate('/teacher')} className="p-2 rounded-full hover:bg-emerald-50 text-gray-400 hover:text-black transition-colors active:scale-95 flex-shrink-0">
              <ArrowLeft className="w-5 h-5 stroke-[2.5]" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-xl font-extrabold text-black tracking-tight truncate">{isEdit ? 'Edit Assignment' : 'Create Assignment'}</h1>
              <p className="text-xs text-gray-400 font-semibold truncate">{form.title || 'Untitled'}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 w-full sm:w-auto justify-end">
            <button onClick={() => handleSave(false)} disabled={saving}
              className="inline-flex items-center justify-center gap-1.5 sm:gap-2 flex-1 sm:flex-none px-3 sm:px-5 py-2 rounded-full border-2 border-gray-200 text-gray-700 hover:bg-gray-50 text-xs sm:text-sm font-bold transition-all disabled:opacity-50 active:scale-[0.98]">
              <Save className="w-4 h-4 stroke-[2.5]" />
              <span className="hidden sm:inline">Save draft</span><span className="sm:hidden">Save</span>
            </button>
            {!isPublished ? (
              <button onClick={() => handleSave(true)} disabled={publishing || saving}
                className="inline-flex items-center justify-center gap-1.5 sm:gap-2 flex-1 sm:flex-none px-3 sm:px-5 py-2 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold transition-all disabled:opacity-50 shadow-md shadow-emerald-100 active:scale-[0.98]">
                <Globe className="w-4 h-4 stroke-[2.5]" />
                <span className="hidden sm:inline">Publish</span><span className="sm:hidden">Publish</span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-full bg-emerald-50 text-emerald-700 text-xs sm:text-sm font-bold border-2 border-emerald-200">
                <Globe className="w-4 h-4 stroke-[2.5]" /><span>Live</span>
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

        {isPublished && currentId && (
          <div className="p-4 sm:p-5 rounded-2xl bg-emerald-50 border-2 border-emerald-200 flex items-start gap-3 shadow-sm">
            <Globe className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5 stroke-[2.5]" />
            <div>
              <p className="text-sm font-bold text-emerald-800">Assignment published</p>
              <p className="text-xs text-emerald-700 mt-0.5 font-medium">
                Enrolled students will see this assignment automatically on their student portal.
              </p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 sm:gap-6">
          {/* Left: Settings */}
          <div className="lg:col-span-2 space-y-4 sm:space-y-6">

            {/* Basic details */}
            <div className="bg-white rounded-2xl sm:rounded-3xl border border-emerald-100 p-4 sm:p-6 space-y-4 sm:space-y-5 shadow-sm">
              <h2 className="font-extrabold text-black text-base border-b border-gray-100 pb-2.5 tracking-tight">Assignment details</h2>

              <div>
                <label className={labelCls}>Assignment name *</label>
                <input className={inputCls} value={form.title}
                  onChange={e => setField('title', e.target.value)}
                  placeholder="e.g. Chapter 5 Review Questions" />
              </div>

              <div>
                <label className={labelCls}>Subject</label>
                <input className={inputCls} value={form.subject}
                  onChange={e => setField('subject', e.target.value)}
                  placeholder="e.g. Biology, English" />
              </div>

              <div>
                <label className={labelCls}>Instructions</label>
                <textarea className={`${inputCls} resize-none`} rows={4} value={form.instructions}
                  onChange={e => setField('instructions', e.target.value)}
                  placeholder="Any instructions or notes for students..." />
              </div>

              <div>
                <label className={labelCls}>Due Date / Time (24-hour) *</label>
                <DateTime24Input value={form.due_date} onChange={val => setField('due_date', val)} />
                {form.due_date && (
                  <p className="text-xs text-gray-400 mt-1 pl-1">
                    {(() => {
                      const d = parseLocalDateTime(form.due_date)
                      if (!d) return null
                      const h = pad2(d.getHours()), m = pad2(d.getMinutes())
                      return `Due at ${h}:${m} (24-hour)`
                    })()}
                  </p>
                )}
              </div>

            </div>

            {/* Optional settings */}
            <div className="bg-white rounded-2xl sm:rounded-3xl border border-emerald-100 p-4 sm:p-6 space-y-3 shadow-sm">
              <h2 className="font-extrabold text-black text-base border-b border-gray-100 pb-2.5 tracking-tight">Options</h2>

              <Toggle
                checked={form.duration_enabled}
                onChange={v => setField('duration_enabled', v)}
                label="Set Time Limit"
                sublabel={form.duration_enabled ? `${form.duration_hours} hour${form.duration_hours !== 1 ? 's' : ''} allowed` : 'No time limit — students can take as long as needed'}
                icon={form.duration_enabled ? Timer : TimerOff}
              />

              {form.duration_enabled && (
                <div className="pt-1">
                  <label className={labelCls}>Duration (hours)</label>
                  <input type="number" min="1" max="24" step="0.5" className={inputCls}
                    value={form.duration_hours}
                    onChange={e => setField('duration_hours', e.target.value)} />
                </div>
              )}
            </div>

            {/* Summary */}
            <div className="bg-emerald-50/60 rounded-3xl border-2 border-emerald-100 p-4 sm:p-5 shadow-sm">
              <p className="text-xs font-extrabold text-emerald-700 mb-3 uppercase tracking-wider">Summary</p>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between items-center font-bold">
                  <span className="text-gray-500 text-xs">Questions</span>
                  <span className="text-black bg-white px-2.5 py-1 border border-emerald-100 rounded-lg shadow-sm text-sm">{questions.length}</span>
                </div>
                <div className="flex justify-between items-center font-bold">
                  <span className="text-gray-500 text-xs">Time Limit</span>
                  <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${form.duration_enabled ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-500'}`}>
                    {form.duration_enabled ? `${form.duration_hours} hr` : 'None'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Questions */}
          <div className="lg:col-span-3 space-y-4 sm:space-y-6">
            {/* Document Upload Section - Moved to top-right */}
            <div className="bg-white rounded-2xl border border-emerald-100 p-4 sm:p-5 shadow-sm">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-bold text-sm text-gray-700">Upload Assignment Document</h3>
                  <p className="text-xs text-gray-400 mt-0.5">DOCX or ODT file</p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="file"
                    accept=".docx,.odt,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.oasis.opendocument.text"
                    onChange={handleDocUpload}
                    disabled={uploadingDoc}
                    className="text-xs text-gray-500 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-emerald-50 file:text-emerald-700 hover:file:bg-emerald-100 disabled:opacity-50"
                  />
                </div>
              </div>
              {uploadingDoc && (
                <p className="text-xs text-emerald-600 mt-3 font-medium">Uploading document...</p>
              )}
              {docHtml && (
                <div className="mt-3 p-3 bg-emerald-50 rounded-xl border border-emerald-100">
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-emerald-600" />
                    <span className="text-xs font-bold text-emerald-700">Document uploaded</span>
                    <div className="ml-auto flex items-center gap-2">
                      <button
                        onClick={() => setShowDocPreview(true)}
                        className="text-xs text-emerald-600 hover:text-emerald-700 font-bold flex items-center gap-1"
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

            <div className="bg-white rounded-3xl border border-emerald-100 p-4 sm:p-6 shadow-sm">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4 mb-4 sm:mb-5 border-b border-gray-100 pb-3 sm:pb-4">
                <div>
                  <h2 className="font-extrabold text-black text-base tracking-tight">Questions</h2>
                  <p className="text-xs font-semibold text-gray-400 mt-0.5">
                    {questions.length > 0 ? `${questions.length} question${questions.length !== 1 ? 's' : ''}` : 'No questions yet'}
                  </p>
                </div>
                {questions.length > 0 && (
                  <button
                    onClick={() => setShowStudentPreview(v => !v)}
                    className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-full bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold transition-all border border-emerald-200 flex-shrink-0"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    {showStudentPreview ? 'Hide' : 'Student view'}
                  </button>
                )}
              </div>

              {questions.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-center space-y-4">
                  <div className="w-16 h-16 bg-emerald-50 rounded-2xl flex items-center justify-center mb-4 border border-emerald-100">
                    <FileText className="w-8 h-8 text-emerald-400" />
                  </div>
                  <div>
                    <p className="text-gray-500 font-semibold text-sm">No questions yet</p>
                    <p className="text-gray-400 text-xs mt-1">Add a question manually to get started</p>
                  </div>
                  <button
                    onClick={() => setQuestions(prev => [...prev, {
                      _id: crypto.randomUUID?.() || Date.now() + Math.random(),
                      question_text: '', question_type: 'short_answer',
                      marks: 1, options: ['', '', '', ''], correct_idx: 0, image_url: null, images: []
                    }])}
                    className="py-2.5 px-6 rounded-xl border-2 border-dashed border-emerald-300 text-emerald-600 hover:border-emerald-500 hover:bg-emerald-50 text-xs font-bold transition-all flex items-center justify-center gap-2"
                  >
                    <Plus className="w-4 h-4 stroke-[2.5]" /> Add a question manually
                  </button>
                </div>
              ) : showStudentPreview ? (
                <div className="space-y-4">
                  {questions.map((q, i) => <QuestionPreviewCard key={q._id} q={q} idx={i} />)}
                </div>
              ) : (
                <div className="space-y-4">
                  {questions.map((q, i) => {
                    const qType = normalizeQuestionType(q.question_type)
                    const updateQ = (key, val) =>
                      setQuestions(prev => prev.map((item, idx) => idx === i ? { ...item, [key]: val } : item))
                    const updateOpt = (oi, val) =>
                      setQuestions(prev => prev.map((item, idx) => {
                        if (idx !== i) return item
                        const opts = [...item.options]; opts[oi] = val; return { ...item, options: opts }
                      }))
                    return (
                      <div key={q._id} className="rounded-xl border-2 border-gray-100 p-3 sm:p-4 space-y-3 hover:border-emerald-200 transition-all">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-100 flex-shrink-0">Q{i + 1}</span>
                          <div className="flex items-center gap-2 flex-1 justify-end">
                            <select
                              className="text-xs font-bold px-2 py-1 rounded-lg border border-gray-200 bg-white text-gray-700 focus:outline-none focus:border-emerald-400"
                              value={qType}
                              onChange={e => { updateQ('question_type', e.target.value); updateQ('correct_idx', 0) }}
                            >
                              <option value="multiple_choice">Multiple Choice</option>
                              <option value="true_false">True / False</option>
                              <option value="checkbox">Checkbox Selection</option>
                              <option value="short_answer">Short Answer</option>
                              <option value="essay">Essay</option>
                            </select>
                            <input
                              type="number" min="1"
                              className="w-16 text-xs font-bold px-2 py-1 rounded-lg border border-gray-200 bg-white text-gray-700 focus:outline-none focus:border-emerald-400"
                              value={q.marks || 1}
                              onChange={e => updateQ('marks', e.target.value)}
                              title="Marks"
                            />
                            <button
                              onClick={() => setQuestions(prev => prev.length === 1 ? prev : prev.filter((_, idx) => idx !== i))}
                              className="p-1.5 rounded-full hover:bg-red-50 text-gray-300 hover:text-red-500 transition-colors"
                              title="Remove question"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <RichTextEditor
                          value={q.question_text}
                          onChange={val => updateQ('question_text', val)}
                          placeholder="Question text…"
                          disabled={publishing}
                          showImageButton={false}
                        />

                        {/* FIX 2: Each QuestionImageUploader is scoped to its own
                            question card. RichTextEditor stops paste propagation
                            internally so image pastes in the editor never leak into
                            this uploader. */}
                        <QuestionImageUploader
                          imageUrl={q.image_url}
                          onImageChange={url => updateQ('image_url', url)}
                          disabled={publishing}
                        />

                        {qType === QUESTION_TYPES.MULTIPLE_CHOICE && (
                          <div className="space-y-2">
                            {(q.options || ['', '', '', '']).map((opt, oi) => (
                              <div key={oi} className="flex items-center gap-2">
                                <input type="radio" name={`correct_${q._id}`}
                                  checked={q.correct_idx === oi}
                                  onChange={() => updateQ('correct_idx', oi)}
                                  className="w-4 h-4 text-emerald-600 border-2 border-gray-300 cursor-pointer flex-shrink-0" />
                                <input className={inputCls} value={opt}
                                  onChange={e => updateOpt(oi, e.target.value)}
                                  placeholder={`Choice ${String.fromCharCode(65 + oi)}`} />
                              </div>
                            ))}
                          </div>
                        )}

                        {qType === QUESTION_TYPES.CHECKBOX && (
                          <div className="space-y-2">
                            {(q.options || ['', '', '', '']).map((opt, oi) => (
                              <div key={oi} className="flex items-center gap-2">
                                <input type="checkbox"
                                  checked={q.correct_answers?.includes(opt)}
                                  onChange={(e) => {
                                    const current = q.correct_answers || []
                                    if (e.target.checked) {
                                      updateQ('correct_answers', [...current, opt])
                                    } else {
                                      updateQ('correct_answers', current.filter(v => v !== opt))
                                    }
                                  }}
                                  className="w-4 h-4 text-emerald-600 border-2 border-gray-300 cursor-pointer flex-shrink-0" />
                                <input className={inputCls} value={opt}
                                  onChange={e => updateOpt(oi, e.target.value)}
                                  placeholder={`Choice ${String.fromCharCode(65 + oi)}`} />
                              </div>
                            ))}
                          </div>
                        )}

                        {qType === QUESTION_TYPES.TRUE_FALSE && (
                          <div className="flex gap-2">
                            {['True', 'False'].map((label, oi) => (
                              <button key={label} type="button"
                                onClick={() => updateQ('correct_idx', oi)}
                                className={`flex-1 py-2 rounded-xl border-2 text-sm font-bold transition-all ${
                                  q.correct_idx === oi
                                    ? 'bg-emerald-600 border-emerald-600 text-white'
                                    : 'border-gray-200 text-gray-600 hover:border-emerald-300 bg-white'
                                }`}>{label}</button>
                            ))}
                          </div>
                        )}

                        {(qType === QUESTION_TYPES.SHORT_ANSWER || qType === QUESTION_TYPES.ESSAY) && (
                          <div className={`p-3 rounded-xl border-2 text-xs font-medium flex items-start gap-2 ${
                            qType === QUESTION_TYPES.ESSAY
                              ? 'bg-amber-50 border-amber-100 text-amber-700'
                              : 'bg-blue-50 border-blue-100 text-blue-700'
                          }`}>
                            <BookOpen className="w-4 h-4 flex-shrink-0 mt-0.5 stroke-[2.5]" />
                            <span>{qType === QUESTION_TYPES.ESSAY ? 'Essay — large text area, manual grading.' : 'Short answer — open text area, manual grading.'}</span>
                          </div>
                        )}
                      </div>
                    )
                  })}

                  <button
                    onClick={() => setQuestions(prev => [...prev, {
                      _id: crypto.randomUUID?.() || Date.now() + Math.random(),
                      question_text: '', question_type: 'short_answer',
                      marks: 1, options: ['', '', '', ''], correct_idx: 0, image_url: null, images: []
                    }])}
                    className="w-full py-3 rounded-xl border-2 border-dashed border-emerald-200 text-emerald-600 hover:border-emerald-400 hover:bg-emerald-50/50 text-sm font-bold transition-all flex items-center justify-center gap-2"
                  >
                    <Plus className="w-4 h-4 stroke-[2.5]" /> Add question manually
                  </button>
                </div>
              )}
            </div>

            {/* Bottom action bar */}
            <div className="bg-white rounded-3xl border border-emerald-100 p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4 shadow-sm">
              <p className="text-sm sm:text-base font-bold text-gray-500">
                {questions.length} question{questions.length !== 1 ? 's' : ''} ready
              </p>
              <div className="flex gap-1.5 sm:gap-2 w-full sm:w-auto">
                <button onClick={() => handleSave(false)} disabled={saving}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 sm:gap-2 px-4 sm:px-5 py-2 rounded-full border-2 border-gray-200 text-gray-700 hover:bg-gray-50 text-xs sm:text-sm font-bold transition-all disabled:opacity-50 active:scale-[0.98]">
                  <Save className="w-4 h-4 stroke-[2.5]" />
                  <span className="hidden sm:inline">Save draft</span><span className="sm:hidden">Save</span>
                </button>
                {!isPublished && (
                  <button onClick={() => handleSave(true)} disabled={publishing || saving}
                    className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 sm:gap-2 px-4 sm:px-5 py-2 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold transition-all disabled:opacity-50 shadow-md shadow-emerald-100 active:scale-[0.98]">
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