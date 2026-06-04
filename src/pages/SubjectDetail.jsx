import React, { useState, useEffect, useCallback } from 'react'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft, Plus, Users, FileText, BookOpen, BookMarked,
  AlertCircle, X, BarChart3, Eye, Edit, Copy, Check, ShieldAlert,
  GraduationCap, ChevronRight, Clock, Trash2, Upload,
  Video, StickyNote, Save, Link as LinkIcon, Edit2, File
} from 'lucide-react'
import { subjectService, examService, authService, formatSupabaseError, supabase } from '../services/supabase'
import TeacherSidebar from '../components/TeacherSidebar'

export default function SubjectDetail() {
  const { subjectId } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()

  const [subject, setSubject] = useState(null)
  const [students, setStudents] = useState([])
  const [assessments, setAssessments] = useState([])
  const [notes, setNotes] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showCreateAssessment, setShowCreateAssessment] = useState(false)
  const [copied, setCopied] = useState(null)
  const [showAddStudentDropdown, setShowAddStudentDropdown] = useState(false)
  const [availableStudents, setAvailableStudents] = useState([])
  const [addingStudentId, setAddingStudentId] = useState('')
  const [addingStudent, setAddingStudent] = useState(false)
  const [showClassLinkModal, setShowClassLinkModal] = useState(false)
  const [showNoteModal, setShowNoteModal] = useState(false)
  const [editingNote, setEditingNote] = useState(null)
  const [classLinkInput, setClassLinkInput] = useState('')
  const [noteTitle, setNoteTitle] = useState('')
  const [noteContent, setNoteContent] = useState('')
  const [noteFile, setNoteFile] = useState(null)
  const [noteFileName, setNoteFileName] = useState('')
  const [deleteConfirm, setDeleteConfirm] = useState(null)
  const [saving, setSaving] = useState(false)
  const [successMessage, setSuccessMessage] = useState('')

  const load = useCallback(async () => {
    try {
      setError('')
      const [sub, roster, exams, notesData] = await Promise.all([
        subjectService.getSubjectById(subjectId),
        subjectService.getSubjectStudents(subjectId),
        examService.getExams(subjectId),
        subjectService.getNotes(subjectId).catch(() => [])
      ])
      setSubject(sub)
      setClassLinkInput(sub.class_link || '')
      setStudents(roster)
      setAssessments(exams || [])
      setNotes(notesData || [])
      return roster
    } catch (err) {
      setError(formatSupabaseError(err, 'Failed to load subject data'))
      return []
    } finally {
      setLoading(false)
    }
  }, [subjectId])

  useEffect(() => {
    const init = async () => {
      const loggedIn = await authService.isLoggedIn()
      if (!loggedIn) {
        navigate('/teacher/login')
        return
      }
      await load()
    }
    init()
  }, [load, navigate, searchParams, setSearchParams])

  const handleRemoveStudent = async (studentId, name) => {
    if (!window.confirm(`Remove ${name} from this course?`)) return
    try {
      await subjectService.removeStudent(subjectId, studentId)
      setStudents(s => s.filter(st => st.id !== studentId))
    } catch (err) {
      setError(formatSupabaseError(err, 'Could not remove student'))
    }
  }

  const loadAvailableStudents = async () => {
    try {
      const assigned = await subjectService.getTutorAssignedStudents()
      const currentSubjectStudents = await subjectService.getSubjectStudents(subjectId)
      const enrolledIds = new Set(currentSubjectStudents.map(st => st.id))
      const available = assigned.filter(s => !enrolledIds.has(s.id))
      setAvailableStudents(available)
    } catch (err) {
      setError(formatSupabaseError(err, 'Could not load available students'))
    }
  }

  const handleAddStudentFromDropdown = async () => {
    if (!addingStudentId) return
    setAddingStudent(true)
    try {
      const student = availableStudents.find(s => s.id === addingStudentId)
      if (!student) throw new Error('Student not found')
      await subjectService.enrollStudent(subjectId, { full_name: student.full_name, admission_number: student.admission_number })
      const roster = await subjectService.getSubjectStudents(subjectId)
      setStudents(roster)
      setAddingStudentId('')
      setShowAddStudentDropdown(false)
      setAvailableStudents([])
    } catch (err) {
      setError(formatSupabaseError(err, 'Could not add student'))
    } finally {
      setAddingStudent(false)
    }
  }

  const copyLink = (assessment) => {
    const base = assessment.assessment_type === 'assignment' ? '/assignment' : '/join'
    navigator.clipboard
      .writeText(`${window.location.origin}${base}?exam=${assessment.id}`)
      .catch(() => {})
    setCopied(assessment.id)
    setTimeout(() => setCopied(null), 2500)
  }

  const toggleLateSubmissions = async (assessment) => {
    try {
      const newValue = !assessment.allow_late_submissions
      await examService.updateExam(assessment.id, { allow_late_submissions: newValue })
      setAssessments(prev => prev.map(a => 
        a.id === assessment.id ? { ...a, allow_late_submissions: newValue } : a
      ))
    } catch (err) {
      setError(formatSupabaseError(err, 'Could not update late submissions setting'))
    }
  }

  const handleDeleteAssessment = async (assessment) => {
    const isAssignment = assessment.assessment_type === 'assignment'
    const confirmMessage = isAssignment
      ? `Delete assignment "${assessment.title}"?\n\nThis action is permanent and cannot be undone. All student submissions will also be deleted.`
      : `Delete exam "${assessment.title}"?\n\nThis action is permanent and cannot be undone. All student attempts and submissions will also be deleted.`
    
    if (!window.confirm(confirmMessage)) return
    
    try {
      await examService.deleteExam(assessment.id)
      setAssessments(prev => prev.filter(a => a.id !== assessment.id))
    } catch (err) {
      setError(formatSupabaseError(err, 'Could not delete assessment'))
    }
  }

  const handlePublishAssessment = async (assessment) => {
    try {
      await examService.updateExam(assessment.id, { is_published: true })
      setAssessments(prev => prev.map(a => 
        a.id === assessment.id ? { ...a, is_published: true } : a
      ))
    } catch (err) {
      setError(formatSupabaseError(err, 'Could not publish assessment'))
    }
  }

  const openCreateAssessment = () => {
    if (students.length === 0) {
      setError('Please add at least one student to this course before setting up an assessment.')
      return
    }
    setShowCreateAssessment(true)
  }

  const handleSaveClassLink = async () => {
    setSaving(true)
    try {
      await subjectService.updateClassLink(subjectId, classLinkInput)
      setSubject(prev => ({ ...prev, class_link: classLinkInput }))
      setShowClassLinkModal(false)
    } catch (err) {
      setError(formatSupabaseError(err, 'Could not save class link'))
    } finally {
      setSaving(false)
    }
  }

  const handleSaveNote = async () => {
    if (!noteTitle.trim()) {
      setError('Title is required')
      return
    }
    if (!noteContent.trim() && !noteFile) {
      setError('Either content or file attachment is required')
      return
    }
    setSaving(true)
    try {
      let fileUrl = editingNote?.file_url || null
      let fileName = editingNote?.file_name || null

      if (noteFile) {
        const fileExt = noteFile.name.split('.').pop()
        const storageFileName = `${Date.now()}_${Math.random().toString(36).substring(7)}.${fileExt}`
        const { data: uploadData, error: uploadError } = await supabase.storage
          .from('note-files')
          .upload(storageFileName, noteFile)

        if (uploadError) throw uploadError

        const { data: { publicUrl } } = supabase.storage
          .from('note-files')
          .getPublicUrl(storageFileName)

        fileUrl = publicUrl
        fileName = noteFile.name
      }

      if (editingNote) {
        const updated = await subjectService.updateNote(editingNote.id, {
          title: noteTitle,
          content: noteContent,
          file_url: fileUrl,
          file_name: fileName
        })
        setNotes(prev => prev.map(n => n.id === editingNote.id ? updated : n))
      } else {
        const created = await subjectService.createNote(subjectId, {
          title: noteTitle,
          content: noteContent,
          file_url: fileUrl,
          file_name: fileName
        })
        setNotes(prev => [created, ...prev])
      }
      setShowNoteModal(false)
      setEditingNote(null)
      setNoteTitle('')
      setNoteContent('')
      setNoteFile(null)
      setNoteFileName('')
      setSuccessMessage(editingNote ? 'Note updated successfully!' : 'Note published successfully!')
      setTimeout(() => setSuccessMessage(''), 3000)
    } catch (err) {
      setError(formatSupabaseError(err, 'Could not save note'))
    } finally {
      setSaving(false)
    }
  }

  const handleEditNote = (note) => {
    setEditingNote(note)
    setNoteTitle(note.title)
    setNoteContent(note.content)
    setNoteFileName(note.file_name || '')
    setShowNoteModal(true)
  }

  const handleDeleteNote = async (noteId) => {
    setSaving(true)
    try {
      await subjectService.deleteNote(noteId)
      setNotes(prev => prev.filter(n => n.id !== noteId))
      setDeleteConfirm(null)
    } catch (err) {
      setError(formatSupabaseError(err, 'Could not delete note'))
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 gap-3">
        <div className="w-12 h-12 border-4 border-purple-200 border-t-purple-600 rounded-full animate-spin" />
        <p className="text-sm text-slate-500 font-bold tracking-wide">Gathering classroom records...</p>
      </div>
    )
  }

  if (!subject) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 p-6 text-center">
        <div className="w-16 h-16 rounded-2xl bg-rose-50 text-rose-500 flex items-center justify-center mb-4 shadow-sm">
          <ShieldAlert className="w-8 h-8" />
        </div>
        <p className="text-slate-800 font-black text-xl">{error || 'Course records not found'}</p>
        <button
          onClick={() => navigate('/teacher')}
          className="mt-5 px-6 py-3 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-sm shadow-md shadow-purple-200 transition-all"
        >
          Return to Dashboard
        </button>
      </div>
    )
  }

  const q = `subjectId=${subjectId}`

  return (
    <div className="min-h-screen bg-[#f8f9fc] flex antialiased overflow-x-hidden" style={{ fontFamily: "'Inter', sans-serif" }}>
      <TeacherSidebar />

      <div className="flex-1 flex flex-col lg:pl-60 min-w-0">

        {/* HEADER */}
        <div className="bg-white border-b border-gray-200 sticky top-0 z-40 shadow-sm transition-all">
          <div className="max-w-6xl mx-auto px-6 h-20 flex items-center gap-4">
            <button
              onClick={() => navigate('/teacher')}
              className="p-2.5 rounded-xl border border-gray-200 hover:border-orange-300 bg-white hover:bg-orange-50 text-gray-600 hover:text-orange-600 transition-all shadow-sm flex items-center justify-center"
              title="Back to Dashboard"
            >
              <ArrowLeft className="w-4 h-4 stroke-[2.5]" />
            </button>
            <div className="flex-1 min-w-0">
              <h1 className="text-xl font-black text-[#1a2744] tracking-tight truncate">{subject.name}</h1>
            </div>
          </div>
        </div>

        {/* MAIN CONTENT */}
        <div className="max-w-6xl mx-auto px-6 mt-8 pb-12 space-y-8 w-full">

          {error && (
            <div className="p-4 rounded-2xl bg-red-50 border border-red-100 flex gap-3 text-red-900 text-sm font-bold items-center shadow-sm">
              <AlertCircle className="w-5 h-5 flex-shrink-0 text-red-500" />
              <span className="flex-1">{error}</span>
              <button
                onClick={() => setError('')}
                className="p-1 hover:bg-red-100 rounded-lg text-red-400 hover:text-red-600 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {successMessage && (
            <div className="p-4 rounded-2xl bg-green-50 border border-green-100 flex gap-3 text-green-900 text-sm font-bold items-center shadow-sm">
              <Check className="w-5 h-5 flex-shrink-0 text-green-500" />
              <span className="flex-1">{successMessage}</span>
              <button
                onClick={() => setSuccessMessage('')}
                className="p-1 hover:bg-green-100 rounded-lg text-green-400 hover:text-green-600 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* TWO COLUMN GRID */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">

            {/* LEFT COLUMN - Students, Notes, Class Link */}
            <div className="space-y-8 lg:col-span-1">

              {/* STUDENTS COLUMN */}
              <section className="bg-white rounded-3xl shadow-sm overflow-hidden border border-gray-200">
                <div className="px-5 py-4 border-b border-gray-100 flex justify-between items-center gap-3 bg-gray-50/50">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-orange-100 flex items-center justify-center text-orange-700">
                      <Users className="w-4 h-4 stroke-[2.5]" />
                    </div>
                    <h2 className="font-extrabold text-sm text-[#1a2744] tracking-tight">Enrolled Students</h2>
                  </div>
                  <button
                    onClick={() => {
                      setShowAddStudentDropdown(true)
                      loadAvailableStudents()
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#f97316] hover:bg-[#ea6c0a] text-white font-bold text-xs shadow-sm transition-all"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add
                  </button>
                </div>

                {showAddStudentDropdown && (
                  <div className="px-5 py-3 bg-gray-50 border-b border-gray-100">
                    <div className="space-y-3">
                      <div className="flex gap-2">
                        <select
                          value={addingStudentId}
                          onChange={(e) => setAddingStudentId(e.target.value)}
                          className="flex-1 px-3 py-2 rounded-lg border border-gray-200 text-xs font-semibold focus:outline-none focus:border-orange-500"
                        >
                          <option value="">Select student to add</option>
                          {availableStudents.map(s => (
                            <option key={s.id} value={s.id}>{s.full_name}</option>
                          ))}
                        </select>
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={handleAddStudentFromDropdown}
                          disabled={!addingStudentId || addingStudent}
                          className="flex-1 px-4 py-2 rounded-lg bg-[#f97316] text-white text-xs font-bold hover:bg-[#ea6c0a] disabled:opacity-50"
                        >
                          {addingStudent ? 'Adding...' : 'Add Student'}
                        </button>
                        <button
                          onClick={() => {
                            setShowAddStudentDropdown(false)
                            setAddingStudentId('')
                            setAvailableStudents([])
                          }}
                          className="px-3 py-2 rounded-lg border border-gray-200 text-gray-600 text-xs font-bold hover:bg-gray-100"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                    {availableStudents.length === 0 && !addingStudent && (
                      <p className="text-[11px] text-gray-500 mt-2">No available students. Ask admin to assign students to you first.</p>
                    )}
                  </div>
                )}

                {students.length === 0 ? (
                  <div className="p-8 text-center bg-white">
                    <h3 className="font-bold text-[#1a2744] text-sm">No students enrolled</h3>
                    <p className="text-xs text-gray-400 mt-1 leading-relaxed max-w-[200px] mx-auto">Add students assigned to you by admin</p>
                  </div>
                ) : (
                  <ul className="divide-y divide-gray-100 max-h-[520px] overflow-y-auto">
                    {students.map((st, i) => (
                      <li key={st.id} className="px-5 py-3.5 flex justify-between items-center gap-3 hover:bg-gray-50/50 transition-colors group">
                        <div className="min-w-0 flex items-center gap-3">
                          <div className="w-7 h-7 rounded-full bg-gray-100 text-gray-600 text-xs font-bold flex items-center justify-center shrink-0 group-hover:bg-orange-100 group-hover:text-orange-700 transition-colors">
                            {i + 1}
                          </div>
                          <p className="font-bold text-[#1a2744] text-xs truncate">{st.full_name}</p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            onClick={() => handleRemoveStudent(st.id, st.full_name)}
                            className="p-1 rounded-lg hover:bg-red-50 text-gray-300 hover:text-red-600 border border-transparent hover:border-red-100 transition-all"
                            title="Remove Student"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* CLASS LINK SECTION */}
              <section className="bg-white rounded-3xl shadow-sm overflow-hidden border border-gray-200">
                <div className="px-5 py-4 border-b border-gray-100 flex justify-between items-center gap-3 bg-gray-50/50">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-blue-100 flex items-center justify-center text-blue-700">
                      <Video className="w-4 h-4 stroke-[2.5]" />
                    </div>
                    <h2 className="font-extrabold text-sm text-[#1a2744] tracking-tight">Class Link</h2>
                  </div>
                  <button
                    onClick={() => setShowClassLinkModal(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#f97316] hover:bg-[#ea6c0a] text-white font-bold text-xs shadow-sm transition-all"
                  >
                    <Edit2 className="w-3.5 h-3.5" /> Edit
                  </button>
                </div>
                <div className="p-5">
                  {subject.class_link ? (
                    <div className="flex items-center gap-2">
                      <LinkIcon className="w-4 h-4 text-blue-600 shrink-0" />
                      <a
                        href={subject.class_link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-bold text-blue-600 hover:text-blue-700 truncate"
                      >
                        {subject.class_link}
                      </a>
                    </div>
                  ) : (
                    <p className="text-xs text-gray-400 font-medium">No class link set</p>
                  )}
                </div>
              </section>

              {/* NOTES SECTION */}
              <section className="bg-white rounded-3xl shadow-sm overflow-hidden border border-gray-200">
                <div className="px-5 py-4 border-b border-gray-100 flex justify-between items-center gap-3 bg-gray-50/50">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-yellow-100 flex items-center justify-center text-yellow-700">
                      <StickyNote className="w-4 h-4 stroke-[2.5]" />
                    </div>
                    <h2 className="font-extrabold text-sm text-[#1a2744] tracking-tight">Notes</h2>
                  </div>
                  <button
                    onClick={() => { setEditingNote(null); setNoteTitle(''); setNoteContent(''); setShowNoteModal(true) }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#f97316] hover:bg-[#ea6c0a] text-white font-bold text-xs shadow-sm transition-all"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add
                  </button>
                </div>
                {notes.length === 0 ? (
                  <div className="p-8 text-center bg-white">
                    <h3 className="font-bold text-[#1a2744] text-sm">No notes yet</h3>
                  </div>
                ) : (
                  <div className="divide-y divide-gray-100 max-h-[400px] overflow-y-auto">
                    {notes.map(note => (
                      <div key={note.id} className="px-5 py-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            <p className="font-bold text-[#1a2744] text-sm">{note.title}</p>
                            <p className="text-xs text-gray-600 mt-1 line-clamp-2">{note.content}</p>
                            {note.file_url && (
                              <a
                                href={note.file_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:text-blue-700 mt-2"
                              >
                                <File className="w-3 h-3" /> {note.file_name}
                              </a>
                            )}
                            <p className="text-[10px] text-gray-400 mt-2">
                              {new Date(note.created_at).toLocaleDateString()}
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              onClick={() => handleEditNote(note)}
                              className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500 hover:text-gray-700 transition-all"
                              title="Edit note"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => setDeleteConfirm({ type: 'note', id: note.id, title: note.title })}
                              className="p-1.5 rounded-lg hover:bg-red-50 text-gray-500 hover:text-red-600 transition-all"
                              title="Delete note"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

            </div>

            {/* ASSESSMENTS COLUMN */}
            <section className="bg-white rounded-3xl shadow-sm overflow-hidden lg:col-span-2 border border-gray-200">
              <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center gap-3">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-orange-100 flex items-center justify-center text-orange-700">
                    <FileText className="w-4 h-4 stroke-[2.5]" />
                  </div>
                  <h2 className="font-extrabold text-sm text-[#1a2744] tracking-tight">Subject Assessments</h2>
                </div>
                <button
                  onClick={openCreateAssessment}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#f97316] hover:bg-[#ea6c0a] text-white font-bold text-xs shadow-sm transition-all shrink-0"
                >
                  <Plus className="w-4 h-4 stroke-[2.5]" /> Create Assessment
                </button>
              </div>

              {assessments.length === 0 ? (
                <div className="py-24 px-6 text-center">
                  <div className="w-14 h-14 rounded-2xl bg-gray-50 border border-gray-100 flex items-center justify-center mx-auto mb-4 text-gray-400">
                    <FileText className="w-6 h-6 stroke-[1.5]" />
                  </div>
                  <h3 className="font-extrabold text-[#1a2744] text-base">No assessments posted yet</h3>
                  <p className="text-xs text-gray-400 mt-1 mb-6 max-w-sm mx-auto leading-relaxed"> </p>
                  
                </div>
              ) : (
                <ul className="divide-y divide-gray-100">
                  {assessments.map(a => {
                    const isAssignment = a.assessment_type === 'assignment'
                    return (
                      <li key={a.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-gray-50/30 transition-colors">
                        <div className="space-y-2 min-w-0">
                          <p className="font-bold text-[#1a2744] text-sm tracking-tight truncate">{a.title}</p>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-lg uppercase tracking-wider border ${
                              isAssignment
                                ? 'bg-orange-50 border-orange-200/60 text-orange-700'
                                : 'bg-[#1a2744] border-[#1a2744]/60 text-white'
                            }`}>
                              {isAssignment ? 'Assignment' : 'Exam'}
                            </span>
                            {!a.is_published && (
                              <span className="text-[10px] font-extrabold bg-amber-50 border border-amber-200/60 text-amber-700 px-2 py-0.5 rounded-lg uppercase tracking-wider">
                                Draft Mode
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center flex-wrap gap-1.5 pt-1 sm:pt-0 shrink-0">
                          <button
                            onClick={() => navigate(`/teacher/${isAssignment ? 'assignment' : 'exam'}/${a.id}/edit`)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-[11px] font-bold text-gray-600 transition-all shadow-sm"
                          >
                            <Edit className="w-3 h-3 text-gray-400" /> Edit
                          </button>

                          {!a.is_published && (
                            <button
                              onClick={() => handlePublishAssessment(a)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-[11px] font-bold text-emerald-700 transition-all shadow-sm"
                            >
                              <Upload className="w-3 h-3" /> Publish
                            </button>
                          )}

                          {!isAssignment && a.is_published && (
                            <button
                              onClick={() => navigate(`/teacher/exam/${a.id}/monitor`)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-orange-200 bg-orange-50/50 hover:bg-orange-50 text-[11px] font-bold text-orange-700 transition-all shadow-sm"
                            >
                              <Eye className="w-3 h-3" /> Monitor
                            </button>
                          )}

                          {a.is_published && (
                            <button
                              onClick={() => navigate(`/teacher/exam/${a.id}/results`)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-[11px] font-bold text-gray-600 transition-all shadow-sm"
                            >
                              <BarChart3 className="w-3 h-3 text-gray-400" /> Gradebook
                            </button>
                          )}

                          

                          {a.is_published && (
                            <button
                              onClick={() => toggleLateSubmissions(a)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border transition-all shadow-sm text-[11px] font-bold ${
                                a.allow_late_submissions
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                  : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                              }`}
                              title={a.allow_late_submissions ? 'Late submissions allowed' : 'Late submissions not allowed'}
                            >
                              <Clock className="w-3 h-3" />
                              <span>{a.allow_late_submissions ? 'Late: ON' : 'Late: OFF'}</span>
                            </button>
                          )}

                          <button
                            onClick={() => handleDeleteAssessment(a)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-[11px] font-bold text-red-700 transition-all shadow-sm"
                            title="Delete assessment"
                          >
                            <Trash2 className="w-3 h-3" /> Delete
                          </button>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>

          </div>
        </div>

        {/* CLASS LINK MODAL */}
        {showClassLinkModal && (
          <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6">
              <h3 className="text-lg font-black text-[#1a2744] mb-4 flex items-center gap-2">
                <Video className="w-5 h-5 text-[#f97316]" /> Edit Class Link
              </h3>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-2">Meeting Link (Zoom, Google Meet, etc.)</label>
                  <input
                    type="url"
                    value={classLinkInput}
                    onChange={(e) => setClassLinkInput(e.target.value)}
                    placeholder="https://zoom.us/j/..."
                    className="w-full px-4 py-3 rounded-xl border-2 border-gray-200 focus:border-[#f97316] focus:outline-none text-sm"
                  />
                </div>
                <div className="flex gap-3 pt-2">
                  <button
                    onClick={() => setShowClassLinkModal(false)}
                    className="flex-1 px-4 py-3 rounded-xl border-2 border-gray-200 text-gray-700 font-bold text-sm hover:bg-gray-50 transition-all"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleSaveClassLink}
                    disabled={saving}
                    className="flex-1 px-4 py-3 rounded-xl bg-[#f97316] hover:bg-[#ea6c0a] text-white font-bold text-sm disabled:opacity-50 transition-all flex items-center justify-center gap-2"
                  >
                    {saving ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <><Save className="w-4 h-4" /> Save</>}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* NOTE MODAL */}
        {showNoteModal && (
          <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6">
              <h3 className="text-lg font-black text-[#1a2744] mb-4 flex items-center gap-2">
                <StickyNote className="w-5 h-5 text-[#f97316]" /> {editingNote ? 'Edit Note' : 'Add Note'}
              </h3>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-2">Title *</label>
                  <input
                    type="text"
                    value={noteTitle}
                    onChange={(e) => setNoteTitle(e.target.value)}
                    placeholder="Note title..."
                    className="w-full px-4 py-3 rounded-xl border-2 border-gray-200 focus:border-[#f97316] focus:outline-none text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-2">Content (Optional if file attached)</label>
                  <textarea
                    value={noteContent}
                    onChange={(e) => setNoteContent(e.target.value)}
                    placeholder="Write your note here..."
                    rows={4}
                    className="w-full px-4 py-3 rounded-xl border-2 border-gray-200 focus:border-[#f97316] focus:outline-none text-sm resize-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-2">Attachment (Optional)</label>
                  <div className="border-2 border-dashed border-gray-200 rounded-xl p-4 hover:border-[#f97316] transition-colors">
                    <input
                      type="file"
                      onChange={(e) => {
                        const file = e.target.files[0]
                        if (file) {
                          setNoteFile(file)
                          setNoteFileName(file.name)
                        }
                      }}
                      className="w-full text-xs text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-[#f97316] file:text-white hover:file:bg-[#ea6c0a]"
                    />
                    {noteFileName && (
                      <p className="text-xs text-gray-600 mt-2 flex items-center gap-1">
                        <File className="w-3 h-3" /> {noteFileName}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex gap-3 pt-2">
                  <button
                    onClick={() => {
                      setShowNoteModal(false)
                      setEditingNote(null)
                      setNoteTitle('')
                      setNoteContent('')
                      setNoteFile(null)
                      setNoteFileName('')
                    }}
                    className="flex-1 px-4 py-3 rounded-xl border-2 border-gray-200 text-gray-700 font-bold text-sm hover:bg-gray-50 transition-all"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleSaveNote}
                    disabled={saving}
                    className="flex-1 px-4 py-3 rounded-xl bg-[#f97316] hover:bg-[#ea6c0a] text-white font-bold text-sm disabled:opacity-50 transition-all flex items-center justify-center gap-2"
                  >
                    {saving ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <><Upload className="w-4 h-4" /> Publish</>}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* DELETE CONFIRMATION MODAL */}
        {deleteConfirm && (
          <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-12 h-12 rounded-full bg-red-100 flex items-center justify-center">
                  <AlertCircle className="w-6 h-6 text-red-600" />
                </div>
                <h3 className="text-lg font-black text-[#1a2744]">Delete Note?</h3>
              </div>
              <p className="text-sm text-gray-600 mb-6">
                Are you sure you want to delete <span className="font-bold text-gray-900">"{deleteConfirm.title}"</span>? This action cannot be undone.
              </p>
              <div className="flex gap-3">
                <button
                  onClick={() => setDeleteConfirm(null)}
                  disabled={saving}
                  className="flex-1 px-4 py-3 rounded-xl border-2 border-gray-200 text-gray-700 font-bold text-sm hover:bg-gray-50 transition-all disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  onClick={() => handleDeleteNote(deleteConfirm.id)}
                  disabled={saving}
                  className="flex-1 px-4 py-3 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-sm disabled:opacity-50 transition-all flex items-center justify-center gap-2"
                >
                  {saving ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <><Trash2 className="w-4 h-4" /> Delete</>}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODAL */}
        {showCreateAssessment && (
          <div className="fixed inset-0 z-50 bg-gray-900/40 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl shadow-xl max-w-md w-full overflow-hidden border border-gray-100/80">
              <div className="px-6 py-5 border-b border-gray-50 flex justify-between items-center">
                <div>
                  <h3 className="text-base font-black text-[#1a2744] tracking-tight">Select Assessment Type</h3>
                  <p className="text-xs text-gray-400 font-medium mt-0.5">Choose an assessment type.</p>
                </div>
                <button
                  onClick={() => setShowCreateAssessment(false)}
                  className="p-1.5 rounded-xl hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-3">
                <button
                  onClick={() => navigate(`/teacher/exam/create?${q}`)}
                  className="w-full p-4 rounded-2xl border border-gray-200/80 hover:border-orange-300 hover:bg-orange-50/40 text-left transition-all focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                >
                  <p className="font-extrabold text-[#1a2744] text-sm tracking-tight">Exams</p>
                </button>

                <button
                  onClick={() => navigate(`/teacher/assignment/create?${q}`)}
                  className="w-full p-4 rounded-2xl border border-gray-200/80 hover:border-orange-300 hover:bg-orange-50/40 text-left transition-all focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                >
                  <p className="font-extrabold text-[#1a2744] text-sm tracking-tight">Assignments</p>
                </button>
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  )
}